#!/usr/bin/env python3
"""
Gera os dados do mundo explorável (web/public/world/):

  manifest.json            parâmetros do mundo, grade de tiles, bairros, referências
  terrain.bin              grade de altitude 10 m (uint16, h = base + v*0.05) — área urbana
  horizon.bin              grade de altitude 250 m (uint16) — serras no horizonte (80x80 km)
  regions/r_<i>_<j>.json   pacotes de 4x4 tiles (500 m) com dados vetoriais:
       b: edifícios vizinhos  [estilo, altura_dm, telhado, cor, [x,y,...]] (dm, relativo ao canto SO do tile)
       r: vias                [classe, largura_dm, [x,y,...]]
       l: uso do solo / água  [classe, [[anel],[buraco],...]]
       t: árvores             [x, y, tipo, escala_cm, fonte]   fonte: 1=OSM, 0=estimada
       p: postes de luz       [x, y, rot_cdeg, fonte]
       f: mobiliário          [x, y, rot_cdeg, tipo]  tipo: 0=banco 1=ponto de ônibus 2=semáforo
       m: faixas de sinalização (eixo) [x,y,...]

Geometrias do OpenStreetMap (ODbL) via Overture; contornos sem OSM vêm de Google/Microsoft
(Overture). Alturas de edifícios sem tag são ESTIMADAS (ver docs/metodologia.md).
"""
import hashlib
import json
import math
import os
import random
import sys
import warnings

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np
from shapely import STRtree, prepared
from shapely.geometry import shape, box, Point, LineString, Polygon, MultiPolygon, mapping
from shapely.ops import unary_union, transform as shp_ops_transform
from shapely import transform as shp_transform

from geo import ROOT, RAW, to_local, to_lonlat, osm_ids, primary_name, ORIGIN_LAT, ORIGIN_LON
from dem import DEM

OUT = os.path.join(ROOT, "web", "public", "world")
WORLD_LL = (-45.625, -23.072, -45.505, -23.005)
TILE = 500.0
REGION = 4  # tiles por lado em cada pacote

ROAD_W = {  # largura total da pista (m)
    "motorway": 11.0, "trunk": 11.0, "primary": 12.0, "secondary": 10.0, "tertiary": 8.5,
    "residential": 7.0, "unclassified": 6.5, "living_street": 5.5, "service": 4.5, "pedestrian": 6.0,
    "footway": 2.2, "path": 1.6, "cycleway": 2.5, "steps": 2.0, "track": 3.5, "unknown": 6.0,
    "standard_gauge": 3.2,
}
ROAD_CODE = {k: i for i, k in enumerate(ROAD_W)}
LU_CODE = {  # classe de uso do solo -> código de pintura no app
    "park": 1, "grass": 1, "village_green": 1, "garden": 1, "recreation_ground": 1, "dog_park": 1, "flowerbed": 1,
    "pitch": 2, "track": 3, "playground": 4, "plaza": 5, "pedestrian": 5,
    "parking": 6, "cemetery": 7, "school": 8, "university": 8, "college": 8, "kindergarten": 8, "hospital": 8,
    "religious": 8, "industrial": 9, "retail": 10, "commercial": 10, "residential": 11,
    "meadow": 12, "farmland": 13, "forest": 14, "wood": 14, "scrub": 15, "wetland": 16, "water": 20,
    "river": 21, "pond": 20, "reservoir": 20, "basin": 20, "stream": 21, "canal": 21, "drain": 21, "ditch": 21,
}
PALETTE_N = 12  # cores de fachada (definidas no app)


def h01(s, salt=""):
    return int(hashlib.md5((s + salt).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def lg(g):
    return shp_transform(g, lambda c: np.array([to_local(x, y) for x, y in c]))


def main():
    os.makedirs(os.path.join(OUT, "regions"), exist_ok=True)
    x0, y0 = to_local(WORLD_LL[0], WORLD_LL[1])
    x1, y1 = to_local(WORLD_LL[2], WORLD_LL[3])
    X0, Y0 = math.floor(x0 / TILE) * TILE, math.floor(y0 / TILE) * TILE
    NX, NY = math.ceil((x1 - X0) / TILE), math.ceil((y1 - Y0) / TILE)
    NX = math.ceil(NX / REGION) * REGION
    NY = math.ceil(NY / REGION) * REGION
    print(f"mundo: origem ({X0},{Y0}) {NX}x{NY} tiles de {TILE} m", file=sys.stderr)
    world_local = box(X0, Y0, X0 + NX * TILE, Y0 + NY * TILE)
    lon_a, lat_a = to_lonlat(X0 - 600, Y0 - 600)
    lon_b, lat_b = to_lonlat(X0 + NX * TILE + 600, Y0 + NY * TILE + 600)
    in_ll = box(lon_a, lat_a, lon_b, lat_b)

    dem = DEM(bbox=(-46.0 + 0.0001, -23.98, -45.0 - 0.0001, -22.02))

    # ---------------- terreno ----------------
    RES = 10.0
    tx0, ty0 = X0 - 500, Y0 - 500
    tw, th = int((NX * TILE + 1000) / RES) + 1, int((NY * TILE + 1000) / RES) + 1
    xs = tx0 + np.arange(tw) * RES
    ys = ty0 + np.arange(th) * RES
    gx, gy = np.meshgrid(xs, ys)
    lon, lat = np.vectorize(to_lonlat)(gx, gy)
    hgt = dem.sample(lon.ravel(), lat.ravel()).reshape(gy.shape).astype(np.float64)
    hbase = math.floor(hgt.min()) - 2
    q = np.clip(np.round((hgt - hbase) / 0.05), 0, 65535).astype("<u2")
    q.tofile(os.path.join(OUT, "terrain.bin"))
    print(f"terreno {tw}x{th}, {hgt.min():.1f}..{hgt.max():.1f} m", file=sys.stderr)

    def terrain_at(x, y):
        fx = (x - tx0) / RES
        fy = (y - ty0) / RES
        i = min(max(int(fx), 0), tw - 2)
        j = min(max(int(fy), 0), th - 2)
        ax, ay = fx - i, fy - j
        return float(hgt[j, i] * (1 - ax) * (1 - ay) + hgt[j, i + 1] * ax * (1 - ay) +
                     hgt[j + 1, i] * (1 - ax) * ay + hgt[j + 1, i + 1] * ax * ay)

    HR, HN = 250.0, 321  # horizonte 80 km
    hx = (np.arange(HN) - (HN - 1) / 2) * HR
    hgx, hgy = np.meshgrid(hx, hx)
    hlon, hlat = np.vectorize(to_lonlat)(hgx, hgy)
    hh = dem.sample(hlon.ravel(), hlat.ravel()).reshape(hgx.shape)
    hb2 = math.floor(hh.min()) - 2
    np.clip(np.round((hh - hb2) / 0.5), 0, 65535).astype("<u2").tofile(os.path.join(OUT, "horizon.bin"))

    # ---------------- camadas ----------------
    def load(name, filt=None):
        feats = []
        with open(os.path.join(RAW, name)) as fh:
            for line in fh:
                f = json.loads(line)
                if filt and not filt(f):
                    continue
                g = shape(f["geometry"])
                if not g.intersects(in_ll):
                    continue
                f["_g"] = g
                f["_l"] = lg(g)
                feats.append(f)
        return feats

    landmarks = json.load(open(os.path.join(ROOT, "data", "landmarks.json")))
    lm_polys = []
    for r in landmarks["referencias"]:
        if "contorno" in r and r["id"] not in ("parque-vale-do-itaim",):
            lm_polys.append(lg(shape(r["contorno"])).buffer(1.0))
    lm_union = prepared.prep(unary_union(lm_polys))

    print("carregando edifícios...", file=sys.stderr)
    blds = load("buildings.ndjson")
    print(f"  {len(blds)}", file=sys.stderr)
    roads = load("segments.ndjson")
    landuse = load("land_use.ndjson")
    land = load("land.ndjson")
    water = load("water.ndjson")
    infra = load("infrastructure.ndjson")
    divs = load("divisions_area.ndjson", lambda f: f["properties"]["subtype"] in ("macrohood",))
    centro = unary_union([d["_l"] for d in divs if primary_name(d["properties"]) == "Centro"])
    centro_p = prepared.prep(centro.buffer(250))

    # ---------------- edifícios ----------------
    tiles = {}

    def tile_of(x, y):
        i, j = int((x - X0) // TILE), int((y - Y0) // TILE)
        if 0 <= i < NX and 0 <= j < NY:
            return i, j
        return None

    def T(i, j):
        return tiles.setdefault((i, j), dict(b=[], r=[], l=[], t=[], p=[], f=[], m=[]))

    def q_ring(coords, ox, oy):
        out = []
        for x, y in coords[:-1] if coords[0] == coords[-1] else coords:
            out += [int(round((x - ox) * 10)), int(round((y - oy) * 10))]
        return out

    bstats = dict(osm_h=0, osm_floors=0, estimada=0, excluidas=0)
    bld_geoms_by_tile = {}
    for f in blds:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type == "MultiPolygon":
            g = max(g.geoms, key=lambda a: a.area)
        if g.area < 6:
            continue
        c = g.centroid
        t = tile_of(c.x, c.y)
        if not t:
            continue
        if lm_union.intersects(g):
            bstats["excluidas"] += 1
            continue
        bid = p["id"]
        area = g.area
        cls = p.get("class")
        src = (p.get("sources") or [{}])[0].get("dataset")
        in_c = centro_p.contains(c)
        r = h01(bid)
        if p.get("height"):
            hgt_b = float(p["height"]); bstats["osm_h"] += 1
        elif p.get("num_floors"):
            hgt_b = p["num_floors"] * 3.1 + 0.8; bstats["osm_floors"] += 1
        else:
            bstats["estimada"] += 1
            if cls in ("industrial", "warehouse"):
                hgt_b = 7.5 + 3 * r
            elif cls in ("church",):
                hgt_b = 11 + 4 * r
            elif cls in ("apartments",):
                hgt_b = 4 * 3.1 + 0.8
            elif area < 45:
                hgt_b = 2.7 + 0.5 * r
            elif area < 260:
                floors = 1 + (1 if r < (0.45 if in_c else 0.22) else 0)
                hgt_b = floors * 3.0 + 0.6 + 0.4 * h01(bid, "x")
            elif area < 900:
                floors = 2 if r < 0.6 else (1 if not in_c else 3)
                hgt_b = floors * 3.2 + 0.8
            elif area < 4000:
                hgt_b = (7.0 + 4 * r) if not in_c else (2 + int(2 * r)) * 3.3 + 1
            else:
                hgt_b = 9.0 + 4 * r
        floors = max(1, int(round((hgt_b - 0.6) / 3.1)))
        # estilo: 0 residencial, 1 comercial (térreo com lojas), 2 galpão/industrial, 3 prédio alto
        if floors >= 5:
            style = 3
        elif cls in ("industrial", "warehouse") or (area >= 900 and not in_c and floors <= 2):
            style = 2
        elif in_c and area >= 90:
            style = 1
        else:
            style = 0
        rect = g.area / max(g.minimum_rotated_rectangle.area, 1e-6)
        if style == 2:
            roof = 3  # metálico baixo
        elif style in (0, 1) and area <= 380 and rect > 0.82 and h01(bid, "roof") < (0.55 if in_c else 0.8):
            roof = 1  # quatro águas cerâmico
        else:
            roof = 0  # laje plana com platibanda
        color = int(h01(bid, "cor") * PALETTE_N)
        i, j = t
        ox, oy = X0 + i * TILE, Y0 + j * TILE
        T(i, j)["b"].append([style, int(round(hgt_b * 10)), roof, color, q_ring(list(g.exterior.coords), ox, oy)])
        bld_geoms_by_tile.setdefault(t, []).append(g)
    print(f"edifícios: {bstats}", file=sys.stderr)

    # ---------------- vias ----------------
    tile_boxes = {(i, j): box(X0 + i * TILE, Y0 + j * TILE, X0 + (i + 1) * TILE, Y0 + (j + 1) * TILE)
                  for i in range(NX) for j in range(NY)}
    tb_tree = STRtree(list(tile_boxes.values()))
    tb_keys = list(tile_boxes.keys())
    road_buf_by_tile = {}
    lamp_lines = []
    for f in roads:
        p = f["properties"]
        cls = p.get("class") or "unknown"
        if p.get("subtype") == "rail":
            cls = "standard_gauge"
        if cls not in ROAD_W:
            continue
        lvl = 0
        for lr in p.get("level_rules") or []:
            lvl = lr.get("value") or 0
        if lvl < 0:  # túneis
            continue
        w = ROAD_W[cls]
        g = f["_l"]
        if not g.intersects(world_local):
            continue
        for k in tb_tree.query(g.buffer(40)):
            i, j = tb_keys[k]
            bx = tile_boxes[(i, j)].buffer(40, join_style=2)
            part = g.intersection(bx)
            if part.is_empty:
                continue
            parts = list(getattr(part, "geoms", [part]))
            ox, oy = X0 + i * TILE, Y0 + j * TILE
            for ln in parts:
                if ln.geom_type != "LineString" or ln.length < 0.5:
                    continue
                T(i, j)["r"].append([ROAD_CODE[cls], int(round(w * 10)),
                                     [v for x, y in ln.coords for v in (int(round((x - ox) * 10)), int(round((y - oy) * 10)))]])
        if cls not in ("footway", "path", "steps", "track", "standard_gauge", "cycleway"):
            road_buf = g.buffer(w / 2 + (2.6 if cls not in ("service", "motorway", "trunk") else 0.5))
            c = g.centroid
            t = tile_of(c.x, c.y)
            if t:
                road_buf_by_tile.setdefault(t, []).append(road_buf)
        if cls in ("primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "trunk"):
            lamp_lines.append((g, w, cls, p["id"]))
        if cls in ("primary", "secondary", "tertiary", "trunk", "motorway") and g.length > 40:
            # faixa central (aparada 18 m nas pontas, onde ficam os cruzamentos)
            L = g.length
            if L > 36:
                from shapely.ops import substring
                mid = substring(g, 18, L - 18)
                if mid.geom_type == "LineString":
                    c = mid.interpolate(0.5, normalized=True)
                    t = tile_of(c.x, c.y)
                    if t:
                        i, j = t
                        ox, oy = X0 + i * TILE, Y0 + j * TILE
                        T(i, j)["m"].append([v for x, y in mid.coords for v in (int(round((x - ox) * 10)), int(round((y - oy) * 10)))])

    # ---------------- uso do solo / água ----------------
    def add_poly(g, code, src_id=""):
        if g.is_empty:
            return
        for k in tb_tree.query(g):
            i, j = tb_keys[k]
            part = g.intersection(tile_boxes[(i, j)].buffer(2, join_style=2))
            if part.is_empty:
                continue
            ox, oy = X0 + i * TILE, Y0 + j * TILE
            for pg in getattr(part, "geoms", [part]):
                if pg.geom_type != "Polygon" or pg.area < 4:
                    continue
                pg = pg.simplify(0.3)
                rings = [q_ring(list(pg.exterior.coords), ox, oy)] + [q_ring(list(h.coords), ox, oy) for h in pg.interiors]
                T(i, j)["l"].append([code, rings])

    for f in landuse + land:
        p = f["properties"]
        code = LU_CODE.get(p.get("class")) or LU_CODE.get(p.get("subtype"))
        g = f["_l"]
        if code and g.geom_type in ("Polygon", "MultiPolygon") and g.intersects(world_local):
            add_poly(g, code)
    for f in water:
        p = f["properties"]
        g = f["_l"]
        if not g.intersects(world_local):
            continue
        if g.geom_type in ("Polygon", "MultiPolygon"):
            add_poly(g, 20)
        elif g.geom_type in ("LineString", "MultiLineString"):
            w = 6.0 if p.get("class") == "river" else 2.5
            add_poly(g.buffer(w / 2, cap_style=1), 21)

    # ---------------- árvores ----------------
    rnd = random.Random(42)
    nt_osm = nt_est = 0
    tree_lines = []
    for f in land:
        p = f["properties"]
        g = f["_l"]
        if p.get("class") == "tree" and g.geom_type == "Point":
            t = tile_of(g.x, g.y)
            if t:
                i, j = t
                T(i, j)["t"].append([round(g.x - X0 - i * TILE, 1), round(g.y - Y0 - j * TILE, 1), 0,
                                     int(80 + 50 * h01(p["id"])), 1])
                nt_osm += 1
        elif p.get("class") == "tree_row" and g.geom_type == "LineString":
            n = max(2, int(g.length / 9))
            for k in range(n + 1):
                q = g.interpolate(k / n, normalized=True)
                t = tile_of(q.x, q.y)
                if t:
                    i, j = t
                    T(i, j)["t"].append([round(q.x - X0 - i * TILE, 1), round(q.y - Y0 - j * TILE, 1), 0,
                                         int(85 + 40 * rnd.random()), 1])
                    nt_osm += 1

    bcache, rcache = {}, {}

    def bld_prep(t):
        if t not in bcache:
            gs = bld_geoms_by_tile.get(t, [])
            # inclui vizinhos (edifícios que cruzam a borda do tile)
            i, j = t
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if (di or dj):
                        gs = gs + [g for g in bld_geoms_by_tile.get((i + di, j + dj), []) if g.area > 400]
            bcache[t] = prepared.prep(unary_union(gs).buffer(0.8)) if gs else None
        return bcache[t]

    def road_prep(t):
        if t not in rcache:
            gs = road_buf_by_tile.get(t, [])
            i, j = t
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if (di or dj):
                        gs = gs + road_buf_by_tile.get((i + di, j + dj), [])
            rcache[t] = prepared.prep(unary_union(gs)) if gs else None
        return rcache[t]

    def blocked(x, y, roads_too=True):
        t = tile_of(x, y)
        if not t:
            return True
        pt = Point(x, y)
        b = bld_prep(t)
        if b and b.contains(pt):
            return True
        if roads_too:
            r = road_prep(t)
            if r and r.contains(pt):
                return True
        return False

    def scatter(g, spacing, types, scale=(85, 130), max_n=4000):
        nonlocal nt_est
        minx, miny, maxx, maxy = g.bounds
        pg = prepared.prep(g)
        n = 0
        y = miny + rnd.random() * spacing
        while y < maxy and n < max_n:
            x = minx + rnd.random() * spacing
            while x < maxx and n < max_n:
                jx, jy = x + (rnd.random() - 0.5) * spacing * 0.8, y + (rnd.random() - 0.5) * spacing * 0.8
                if pg.contains(Point(jx, jy)) and not blocked(jx, jy):
                    t = tile_of(jx, jy)
                    if t:
                        i, j = t
                        ty_ = rnd.choices(range(len(types)), weights=types)[0]
                        T(i, j)["t"].append([round(jx - X0 - i * TILE, 1), round(jy - Y0 - j * TILE, 1), ty_,
                                             int(rnd.uniform(*scale)), 0])
                        n += 1
                        nt_est += 1
                x += spacing
            y += spacing

    for f in landuse + land:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type not in ("Polygon", "MultiPolygon") or not g.intersects(world_local):
            continue
        cls = p.get("class")
        g = g.intersection(world_local)
        if cls in ("park", "village_green", "garden", "recreation_ground", "dog_park"):
            scatter(g, 17.0, [0.62, 0.22, 0.10, 0.06])
        elif cls in ("forest", "wood"):
            scatter(g, 7.5, [0.85, 0.05, 0.05, 0.05], scale=(90, 150), max_n=12000)
        elif cls in ("scrub",):
            scatter(g, 12.0, [0.9, 0.0, 0.1, 0.0], scale=(50, 80))
        elif cls in ("cemetery", "school", "university", "religious", "hospital"):
            scatter(g, 26.0, [0.6, 0.3, 0.1, 0.0])
    # arborização de calçadas (estimada): ruas residenciais/terciárias
    for g, w, cls, sid in lamp_lines:
        if cls not in ("residential", "tertiary", "secondary", "living_street"):
            continue
        if h01(sid, "arb") > 0.55:
            continue
        L = g.length
        sp = 16.0
        k = sp * h01(sid, "o")
        side = 1
        while k < L:
            a = g.interpolate(k)
            b = g.interpolate(min(L, k + 1))
            dx, dy = b.x - a.x, b.y - a.y
            n = math.hypot(dx, dy) or 1
            off = w / 2 + 1.6
            px, py = a.x - dy / n * off * side, a.y + dx / n * off * side
            t = tile_of(px, py)
            if t and not blocked(px, py, roads_too=False):
                i, j = t
                T(i, j)["t"].append([round(px - X0 - i * TILE, 1), round(py - Y0 - j * TILE, 1),
                                     0 if rnd.random() < 0.8 else 2, int(rnd.uniform(60, 95)), 0])
                nt_est += 1
            side = -side
            k += sp * (0.8 + 0.5 * rnd.random())
    print(f"árvores: OSM {nt_osm}, estimadas {nt_est}", file=sys.stderr)

    # ---------------- postes / mobiliário ----------------
    np_osm = np_est = 0
    for f in infra:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type != "Point":
            continue
        t = tile_of(g.x, g.y)
        if not t:
            continue
        i, j = t
        lx, ly = round(g.x - X0 - i * TILE, 1), round(g.y - Y0 - j * TILE, 1)
        c = p.get("class")
        if c == "street_lamp":
            T(i, j)["p"].append([lx, ly, 0, 1]); np_osm += 1
        elif c == "bench":
            T(i, j)["f"].append([lx, ly, int(36000 * h01(p["id"])), 0])
        elif c == "bus_stop":
            T(i, j)["f"].append([lx, ly, 0, 1])
        elif c == "traffic_signals":
            T(i, j)["f"].append([lx, ly, 0, 2])
    for g, w, cls, sid in lamp_lines:
        L = g.length
        sp = 34.0 if cls in ("primary", "secondary", "trunk") else 40.0
        k = sp * 0.5 * h01(sid, "lamp")
        side = 1
        while k < L:
            a = g.interpolate(k)
            b = g.interpolate(min(L, k + 1))
            dx, dy = b.x - a.x, b.y - a.y
            n = math.hypot(dx, dy) or 1
            off = w / 2 + 0.6
            px, py = a.x - dy / n * off * side, a.y + dx / n * off * side
            t = tile_of(px, py)
            if t and not blocked(px, py, roads_too=False):
                i, j = t
                # rotação (graus matemáticos, x=leste): braço do poste aponta para o eixo da via
                ang = math.degrees(math.atan2(a.y - py, a.x - px))
                T(i, j)["p"].append([round(px - X0 - i * TILE, 1), round(py - Y0 - j * TILE, 1), int(ang * 100) % 36000, 0])
                np_est += 1
            if cls in ("primary", "secondary", "trunk"):
                side = -side
            k += sp
    print(f"postes: OSM {np_osm}, estimados {np_est}", file=sys.stderr)

    # ---------------- gravação dos pacotes ----------------
    regions = []
    for ri in range(NX // REGION):
        for rj in range(NY // REGION):
            pack = {}
            for di in range(REGION):
                for dj in range(REGION):
                    k = (ri * REGION + di, rj * REGION + dj)
                    if k in tiles:
                        pack[f"{k[0]}_{k[1]}"] = tiles[k]
            if not pack:
                continue
            fn = f"r_{ri}_{rj}.json"
            with open(os.path.join(OUT, "regions", fn), "w") as fh:
                json.dump(pack, fh, separators=(",", ":"))
            regions.append(dict(i=ri, j=rj, file=f"regions/{fn}", tiles=len(pack)))

    # bairros (rótulos)
    labels = []
    for d in load("divisions_area.ndjson", lambda f: f["properties"]["subtype"] in ("macrohood", "neighborhood")):
        g = d["_l"]
        if d["properties"]["subtype"] != "macrohood":
            continue
        c = g.representative_point()
        if world_local.contains(c):
            labels.append(dict(nome=primary_name(d["properties"]), x=round(c.x, 1), y=round(c.y, 1),
                               z=round(terrain_at(c.x, c.y), 1), area_km2=round(g.area / 1e6, 2)))

    manifest = dict(
        versao=1, origem=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON),
        tile=TILE, region=REGION, x0=X0, y0=Y0, nx=NX, ny=NY, regioes=regions,
        terreno=dict(arquivo="terrain.bin", x0=tx0, y0=ty0, res=RES, w=tw, h=th, base=hbase, escala=0.05),
        horizonte=dict(arquivo="horizon.bin", res=HR, n=HN, base=hb2, escala=0.5),
        classes_via=list(ROAD_W.keys()), larguras_via=ROAD_W,
        bairros=labels,
        estatisticas=dict(edificios=bstats, arvores_osm=nt_osm, arvores_estimadas=nt_est,
                          postes_osm=np_osm, postes_estimados=np_est),
        atribuicao="© colaboradores do OpenStreetMap (ODbL) via Overture Maps; contornos complementares Google Open "
                   "Buildings (CC BY 4.0) e Microsoft ML Buildings (ODbL); relevo Copernicus DEM GLO-30 © DLR/Airbus/ESA",
    )
    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), ensure_ascii=False, indent=1)
    tot = sum(os.path.getsize(os.path.join(OUT, r["file"])) for r in regions)
    print(f"OK: {len(tiles)} tiles em {len(regions)} pacotes, {tot / 1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
