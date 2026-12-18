#!/usr/bin/env python3
"""
Dados do jogo "Caminhada Center Vale" (web/public/caminhada/).

Etapas (rodar da raiz do repositório, com o ambiente de tools/requirements):

  1) python tools/build_caminhada.py rota
       Rota a pé (vias OSM sem rodovias de pista dupla) pelos pontos de tools/caminhada_spec.py,
       rota do ônibus de volta (Center Vale -> Taubaté, pode usar a Via Dutra) e o polígono do
       corredor usado para recortar as extrações (data/raw/caminhada/corredor.geojson).

  2) extrações do Overture recortadas pelo corredor (ver README, seção do jogo)

  3) python tools/build_caminhada.py mundo
       Relevo (Copernicus GLO-30), tiles de 500 m ao longo da rota no MESMO formato dos pacotes
       do app Taubaté 3D (b, r, l, t, p, f, m), terreno do corredor (10 m), relevo regional
       (250 m, serras no horizonte) e rota.json (rotas, paradas, perfil, bairros de Taubaté).

O sistema de coordenadas é o mesmo do app (plano local com origem na Praça Dom Epaminondas,
x = leste, y = norte, metros), então o modelo do Taubaté Shopping entra na posição de sempre.
"""
import argparse
import heapq
import json
import math
import os
import random
import sys
import warnings
from collections import defaultdict

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np
from shapely import STRtree, prepared
from shapely.geometry import shape, box, Point, LineString, Polygon, mapping
from shapely.ops import unary_union, substring
from shapely import transform as shp_transform

from geo import ROOT, to_local, to_lonlat, osm_ids, primary_name, ORIGIN_LAT, ORIGIN_LON
from caminhada_spec import PONTOS, PASSAGENS, TAUBATE_BAIRROS_BBOX

RAW = os.path.join(ROOT, "data", "raw", "caminhada")
OUT = os.path.join(ROOT, "web", "public", "caminhada")
ROTA_GEOJSON = os.path.join(ROOT, "data", "caminhada_rota.geojson")
TILE = 500.0
TILE_BUFFER = 320.0     # tiles que tocam a rota alargada por esta distância
CLIP_BUFFER = 1100.0    # corredor das extrações (cobre os tiles inteiros)

# custo por classe para caminhar (multiplica o comprimento); rodovias de pista dupla ficam de fora
WALK_FACTOR = {
    "trunk": 1.6, "primary": 1.12, "secondary": 1.04, "tertiary": 1.0, "residential": 1.0,
    "living_street": 1.0, "unclassified": 1.12, "service": 1.7, "track": 1.6, "path": 1.5,
    "footway": 1.05, "pedestrian": 1.0, "cycleway": 1.1, "steps": 2.5, "unknown": 1.8,
}
WALK_PUBLIC = {"trunk", "primary", "secondary", "tertiary", "residential", "living_street", "unclassified", "pedestrian"}
# velocidade do ônibus por classe (km/h)
BUS_SPEED = {"motorway": 90, "trunk": 70, "primary": 50, "secondary": 40, "tertiary": 35, "residential": 25,
             "unclassified": 25, "living_street": 15, "service": 12}


def lg(g):
    return shp_transform(g, lambda c: np.array([to_local(x, y) for x, y in c]))


def read_ndjson(name, filt=None):
    path = os.path.join(RAW, name)
    out = []
    with open(path) as fh:
        for line in fh:
            f = json.loads(line)
            if filt is None or filt(f):
                out.append(f)
    return out


# ----------------------------------------------------------------------------------- grafo de vias
class Graph:
    def __init__(self):
        self.edges = []          # (a, b, comprimento_m, custo, coords_lonlat, classe, nome, sentido)
        self.adj = defaultdict(list)
        self.xy = {}

    def add(self, a, b, L, w, coords, cls, name, oneway=0):
        e = len(self.edges)
        self.edges.append((a, b, L, w, coords, cls, name))
        if oneway >= 0:
            self.adj[a].append((b, e))
        if oneway <= 0:
            self.adj[b].append((a, e))
        self.xy[a] = to_local(*coords[0])
        self.xy[b] = to_local(*coords[-1])

    def main_component(self):
        comp, best = {}, None
        und = defaultdict(set)
        for a, b, *_ in self.edges:
            und[a].add(b)
            und[b].add(a)
        for n0 in self.xy:
            if n0 in comp:
                continue
            stack, size = [n0], 0
            comp[n0] = n0
            while stack:
                n = stack.pop()
                size += 1
                for m in und[n]:
                    if m not in comp:
                        comp[m] = n0
                        stack.append(m)
            if best is None or size > best[1]:
                best = (n0, size)
        self.comp = comp
        self.main = best[0]

    def nearest(self, lon, lat, allowed=None):
        p = to_local(lon, lat)
        bn, bd = None, 1e18
        for n, q in self.xy.items():
            if self.comp.get(n) != self.main or (allowed is not None and n not in allowed):
                continue
            d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2
            if d < bd:
                bn, bd = n, d
        return bn, math.sqrt(bd)

    def route(self, s, t, hmin=1.0):
        dist, prev = {s: 0.0}, {}
        tx, ty = self.xy[t]
        pq = [(0.0, 0.0, s)]
        while pq:
            _, g, n = heapq.heappop(pq)
            if n == t:
                break
            if g > dist.get(n, 1e18):
                continue
            for m, e in self.adj[n]:
                ng = g + self.edges[e][3]
                if ng < dist.get(m, 1e18):
                    dist[m] = ng
                    prev[m] = (n, e)
                    mx, my = self.xy[m]
                    heapq.heappush(pq, (ng + math.hypot(mx - tx, my - ty) * hmin, ng, m))
        if t not in prev and s != t:
            raise RuntimeError("sem caminho entre os pontos")
        path, n = [], t
        while n != s:
            pn, e = prev[n]
            path.append((pn, n, e))
            n = pn
        path.reverse()
        return path

    def coords_of(self, path):
        coords, names = [], []
        for a, b, e in path:
            ea, eb, L, w, sub, cls, name = self.edges[e]
            seq = sub if ea == a else list(reversed(sub))
            if coords and coords[-1] == list(seq[0]):
                seq = seq[1:]
            start = len(coords)
            coords.extend([list(c) for c in seq])
            names.append((start, len(coords), name, cls))
        return coords, names


def oneway_of(p):
    """+1 só no sentido da geometria, -1 só no contrário, 0 nos dois (regras de acesso do Overture)."""
    fwd = bwd = True
    for r in p.get("access_restrictions") or []:
        if r.get("access_type") != "denied":
            continue
        when = r.get("when") or {}
        modes = when.get("mode")
        if modes and not any(m in ("vehicle", "motor_vehicle", "car", "bus", "hgv") for m in modes):
            continue
        if when.get("heading") == "backward":
            bwd = False
        elif when.get("heading") == "forward":
            fwd = False
    if fwd and not bwd:
        return 1
    if bwd and not fwd:
        return -1
    return 0


def build_graphs():
    walk, bus = Graph(), Graph()
    n = 0
    for f in read_ndjson("segments.ndjson"):
        p = f["properties"]
        if p.get("subtype") != "road":
            continue
        g = f["geometry"]
        if g["type"] != "LineString":
            continue
        cls = p.get("class") or "unknown"
        ll = g["coordinates"]
        pts = [to_local(*c) for c in ll]
        cum = [0.0]
        for i in range(len(pts) - 1):
            cum.append(cum[-1] + math.dist(pts[i], pts[i + 1]))
        total = cum[-1]
        cons = sorted(p.get("connectors") or [], key=lambda c: c["at"])
        if total <= 0 or len(cons) < 2:
            continue
        name = primary_name(p) or ""
        lvl = 0
        for lr in p.get("level_rules") or []:
            lvl = lr.get("value") or 0

        def point_at(d):
            for i in range(len(cum) - 1):
                if cum[i + 1] >= d:
                    t = 0 if cum[i + 1] == cum[i] else (d - cum[i]) / (cum[i + 1] - cum[i])
                    return i, (ll[i][0] + (ll[i + 1][0] - ll[i][0]) * t, ll[i][1] + (ll[i + 1][1] - ll[i][1]) * t)
            return len(ll) - 2, tuple(ll[-1])

        ow = oneway_of(p)
        for k in range(len(cons) - 1):
            a, b = cons[k], cons[k + 1]
            da, db = a["at"] * total, b["at"] * total
            if db - da < 0.01:
                continue
            ia, pa = point_at(da)
            ib, pb = point_at(db)
            sub = [pa] + [tuple(ll[j]) for j in range(ia + 1, ib + 1)] + [pb]
            L = db - da
            if cls in WALK_FACTOR and lvl >= 0:
                walk.add(a["connector_id"], b["connector_id"], L, L * WALK_FACTOR[cls], sub, cls, name)
            if cls in BUS_SPEED:
                bus.add(a["connector_id"], b["connector_id"], L, L / (BUS_SPEED[cls] / 3.6), sub, cls, name, ow)
            n += 1
    walk.main_component()
    bus.main_component()
    print(f"grafo: {n} trechos; a pé {len(walk.edges)} arestas, ônibus {len(bus.edges)}", file=sys.stderr)
    return walk, bus


def cmd_rota():
    walk, bus = build_graphs()
    public = set()
    for a, b, L, w, sub, cls, name in walk.edges:
        if cls in WALK_PUBLIC:
            public.update((a, b))
    fixed = [p for p in PONTOS if not p.get("snap_rota")]
    nodes = []
    for p in fixed:
        nd, d = walk.nearest(p["lon"], p["lat"], public)
        nodes.append(nd)
        print(f"  {p['id']}: nó a {d:.0f} m", file=sys.stderr)
    coords, names = [], []
    for i in range(len(nodes) - 1):
        c, nm = walk.coords_of(walk.route(nodes[i], nodes[i + 1]))
        off = len(coords) - (1 if coords and c and coords[-1] == c[0] else 0)
        if coords and c and coords[-1] == c[0]:
            c = c[1:]
        coords.extend(c)
        names.extend((s + off, e + off, n, k) for s, e, n, k in nm)
    # ônibus de volta: Center Vale -> largada (Taubaté)
    b0, d0 = bus.nearest(PONTOS[-1]["lon"], PONTOS[-1]["lat"])
    b1, d1 = bus.nearest(PONTOS[0]["lon"], PONTOS[0]["lat"])
    bc, bnm = bus.coords_of(bus.route(b0, b1, hmin=1 / 25.0))
    blen = sum(math.dist(to_local(*bc[i]), to_local(*bc[i + 1])) for i in range(len(bc) - 1))
    print(f"rota a pé: {len(coords)} vértices; ônibus: {blen / 1000:.1f} km", file=sys.stderr)
    walk_ls = LineString(coords)
    corridor = lg(walk_ls).buffer(CLIP_BUFFER)
    corridor_ll = shp_transform(corridor, lambda c: np.array([to_lonlat(x, y) for x, y in c]))
    os.makedirs(RAW, exist_ok=True)
    json.dump({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"buffer_m": CLIP_BUFFER}, "geometry": mapping(corridor_ll.simplify(0.0002))}]},
        open(os.path.join(RAW, "corredor.geojson"), "w"))
    vias = [dict(i0=s, i1=e, nome=n, classe=k) for s, e, n, k in names]
    bvias = [dict(i0=s, i1=e, nome=n, classe=k) for s, e, n, k in bnm]
    gj = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"id": "rota-a-pe", "vias": vias}, "geometry": {"type": "LineString", "coordinates": coords}},
        {"type": "Feature", "properties": {"id": "rota-onibus", "vias": bvias}, "geometry": {"type": "LineString", "coordinates": bc}},
    ]}
    json.dump(gj, open(ROTA_GEOJSON, "w"), ensure_ascii=False)
    b = corridor_ll.bounds
    print(f"corredor: {RAW}/corredor.geojson  bbox={b[0]:.3f},{b[1]:.3f},{b[2]:.3f},{b[3]:.3f}", file=sys.stderr)


# ----------------------------------------------------------------------------------- mundo
def cmd_mundo():
    from build_world import ROAD_W, ROAD_CODE, LU_CODE, PALETTE_N, h01
    from dem import DEM

    os.makedirs(os.path.join(OUT, "tiles"), exist_ok=True)
    gj = json.load(open(ROTA_GEOJSON))
    walk_ll = gj["features"][0]["geometry"]["coordinates"]
    bus_ll = gj["features"][1]["geometry"]["coordinates"]
    walk_vias = gj["features"][0]["properties"]["vias"]
    bus_vias = gj["features"][1]["properties"]["vias"]
    W = [to_local(*c) for c in walk_ll]
    route = LineString(W)
    # vértices a cada ~4 m no máximo (simplificação leve, preserva as curvas)
    simp = route.simplify(0.6)
    R = list(simp.coords)
    cum = [0.0]
    for i in range(len(R) - 1):
        cum.append(cum[-1] + math.dist(R[i], R[i + 1]))
    total = cum[-1]
    print(f"rota: {total / 1000:.2f} km, {len(R)} vértices", file=sys.stderr)

    def proj(x, y):
        return simp.project(Point(x, y))

    # ---------------- relevo
    dem = DEM(bbox=(-46.0 + 1e-4, -23.6, -45.0 - 1e-4, -22.5))
    # regional (horizonte): 250 m
    RX0, RY0, RX1, RY1 = -46000.0, -48000.0, 32000.0, 42000.0
    RR = 250.0
    rw, rh = int((RX1 - RX0) / RR) + 1, int((RY1 - RY0) / RR) + 1
    gx, gy = np.meshgrid(RX0 + np.arange(rw) * RR, RY0 + np.arange(rh) * RR)
    lon, lat = np.vectorize(to_lonlat)(gx, gy)
    hreg = dem.sample(lon.ravel(), lat.ravel()).reshape(gx.shape).astype(np.float64)
    rbase = math.floor(hreg.min()) - 2
    np.clip(np.round((hreg - rbase) / 0.5), 0, 65535).astype("<u2").tofile(os.path.join(OUT, "relevo_regional.bin"))
    print(f"relevo regional {rw}x{rh}: {hreg.min():.0f}..{hreg.max():.0f} m", file=sys.stderr)
    # cobertura do solo na mesma grade (cor da paisagem ao longe): Overture base/land_cover, nível mais detalhado
    cob_codes = {"forest": 1, "shrub": 2, "grass": 3, "crop": 4, "urban": 5, "barren": 6, "wetland": 7, "mangrove": 7}
    cob = np.zeros(rw * rh, dtype=np.uint8)
    lc_path = os.path.join(RAW, "land_cover.ndjson")
    if os.path.exists(lc_path):
        from shapely import points as shp_points
        lc_g, lc_c = [], []
        for f in read_ndjson("land_cover.ndjson"):
            p = f["properties"]
            if (p.get("cartography") or {}).get("min_zoom") != 8 or p.get("subtype") not in cob_codes:
                continue
            lc_g.append(shape(f["geometry"]))
            lc_c.append(cob_codes[p["subtype"]])
        if lc_g:
            pi, gi = STRtree(lc_g).query(shp_points(lon.ravel(), lat.ravel()), predicate="within")
            cob[pi] = np.array(lc_c, dtype=np.uint8)[gi]
    cob.tofile(os.path.join(OUT, "cobertura_regional.bin"))
    print(f"cobertura regional: {np.bincount(cob, minlength=8).tolist()}", file=sys.stderr)

    # tiles ao longo da rota
    near = route.buffer(TILE_BUFFER)
    minx, miny, maxx, maxy = near.bounds
    X0 = math.floor(minx / TILE) * TILE
    Y0 = math.floor(miny / TILE) * TILE
    keys = []
    for i in range(int(math.ceil((maxx - X0) / TILE))):
        for j in range(int(math.ceil((maxy - Y0) / TILE))):
            bx = box(X0 + i * TILE, Y0 + j * TILE, X0 + (i + 1) * TILE, Y0 + (j + 1) * TILE)
            if bx.intersects(near):
                keys.append((i, j))
    keyset = set(keys)
    print(f"tiles: {len(keys)}", file=sys.stderr)
    tile_boxes = {k: box(X0 + k[0] * TILE, Y0 + k[1] * TILE, X0 + (k[0] + 1) * TILE, Y0 + (k[1] + 1) * TILE) for k in keys}
    tb_list = [tile_boxes[k] for k in keys]
    tb_tree = STRtree(tb_list)
    tiles_union = prepared.prep(unary_union(tb_list).buffer(60))

    # terreno 10 m por tile (51x51) num único arquivo
    TRES, TN = 10.0, 51
    tbase = 1e9
    grids = {}
    for k in keys:
        ox, oy = X0 + k[0] * TILE, Y0 + k[1] * TILE
        xs, ys = np.meshgrid(ox + np.arange(TN) * TRES, oy + np.arange(TN) * TRES)
        lo, la = np.vectorize(to_lonlat)(xs, ys)
        grids[k] = dem.sample(lo.ravel(), la.ravel()).reshape(xs.shape).astype(np.float64)
        tbase = min(tbase, grids[k].min())
    tbase = math.floor(tbase) - 2
    order = sorted(keys)
    with open(os.path.join(OUT, "relevo_corredor.bin"), "wb") as fh:
        for k in order:
            np.clip(np.round((grids[k] - tbase) / 0.05), 0, 65535).astype("<u2").tofile(fh)

    def height(x, y):
        k = (int((x - X0) // TILE), int((y - Y0) // TILE))
        g = grids.get(k)
        if g is None:
            lo_, la_ = to_lonlat(x, y)
            return float(dem.sample(lo_, la_)[0])
        fx = (x - X0 - k[0] * TILE) / TRES
        fy = (y - Y0 - k[1] * TILE) / TRES
        i0, j0 = min(int(fx), TN - 2), min(int(fy), TN - 2)
        ax, ay = fx - i0, fy - j0
        return float(g[j0, i0] * (1 - ax) * (1 - ay) + g[j0, i0 + 1] * ax * (1 - ay) +
                     g[j0 + 1, i0] * (1 - ax) * ay + g[j0 + 1, i0 + 1] * ax * ay)

    # ---------------- camadas recortadas
    def load(name):
        out = []
        p = os.path.join(RAW, name)
        if not os.path.exists(p):
            print(f"  (sem {name})", file=sys.stderr)
            return out
        for f in read_ndjson(name):
            g = lg(shape(f["geometry"]))
            if not tiles_union.intersects(g):
                continue
            f["_l"] = g
            out.append(f)
        print(f"  {name}: {len(out)}", file=sys.stderr)
        return out

    blds = load("buildings.ndjson")
    landuse = load("land_use.ndjson")
    land = load("land.ndjson")
    water = load("water.ndjson")
    infra = load("infrastructure.ndjson")
    roads = load("segments.ndjson")

    tiles = {}

    def T(k):
        return tiles.setdefault(k, dict(b=[], r=[], l=[], t=[], p=[], f=[], m=[]))

    def tile_of(x, y):
        k = (int((x - X0) // TILE), int((y - Y0) // TILE))
        return k if k in keyset else None

    def q(coords, ox, oy):
        cs = coords[:-1] if coords[0] == coords[-1] else coords
        return [v for x, y in cs for v in (int(round((x - ox) * 10)), int(round((y - oy) * 10)))]

    # exclusão: o modelo 3D do Taubaté Shopping substitui os contornos dele
    lm = json.load(open(os.path.join(ROOT, "data", "landmarks.json")))
    lm_polys = []
    for r in lm["referencias"]:
        if r["id"] == "taubate-shopping" and "contorno" in r:
            lm_polys.append(lg(shape(r["contorno"])).buffer(1.0))
    lm_union = prepared.prep(unary_union(lm_polys)) if lm_polys else None

    # centros urbanos (mais prédios comerciais e de 2+ pavimentos)
    centros = [to_local(-45.5559, -23.0267), to_local(-45.70832, -23.10161), to_local(-45.8865, -23.1865)]

    def in_center(x, y):
        return any(math.hypot(x - cx, y - cy) < 900 for cx, cy in centros)

    bstats = dict(osm_h=0, osm_floors=0, estimada=0, excluidas=0)
    bld_by_tile = defaultdict(list)
    big = []  # contornos grandes (shoppings, fábricas) para os rótulos
    for f in blds:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type == "MultiPolygon":
            g = max(g.geoms, key=lambda a: a.area)
        if g.geom_type != "Polygon" or g.area < 6:
            continue
        c = g.centroid
        k = tile_of(c.x, c.y)
        if not k:
            continue
        if lm_union and lm_union.intersects(g):
            bstats["excluidas"] += 1
            continue
        bid = p["id"]
        area = g.area
        cls = p.get("class")
        in_c = in_center(c.x, c.y)
        r = h01(bid)
        if p.get("height"):
            hb = float(p["height"]); bstats["osm_h"] += 1
        elif p.get("num_floors"):
            hb = p["num_floors"] * 3.1 + 0.8; bstats["osm_floors"] += 1
        else:
            bstats["estimada"] += 1
            if cls in ("industrial", "warehouse"):
                hb = 7.5 + 3 * r
            elif cls in ("church",):
                hb = 11 + 4 * r
            elif cls in ("apartments",):
                hb = 4 * 3.1 + 0.8
            elif cls in ("retail", "commercial") and area > 8000:
                hb = 12 + 4 * r
            elif area < 45:
                hb = 2.7 + 0.5 * r
            elif area < 260:
                floors = 1 + (1 if r < (0.45 if in_c else 0.22) else 0)
                hb = floors * 3.0 + 0.6 + 0.4 * h01(bid, "x")
            elif area < 900:
                floors = 2 if r < 0.6 else (1 if not in_c else 3)
                hb = floors * 3.2 + 0.8
            elif area < 4000:
                hb = (7.0 + 4 * r) if not in_c else (2 + int(2 * r)) * 3.3 + 1
            else:
                hb = 9.0 + 4 * r
        floors = max(1, int(round((hb - 0.6) / 3.1)))
        if floors >= 5:
            style = 3
        elif cls in ("industrial", "warehouse") or (area >= 900 and not in_c and floors <= 2 and cls not in ("retail", "commercial")):
            style = 2
        elif (in_c and area >= 90) or cls in ("retail", "commercial"):
            style = 1
        else:
            style = 0
        rect = g.area / max(g.minimum_rotated_rectangle.area, 1e-6)
        if style == 2:
            roof = 3
        elif style in (0, 1) and area <= 380 and rect > 0.82 and h01(bid, "roof") < (0.55 if in_c else 0.8):
            roof = 1
        else:
            roof = 0
        color = int(h01(bid, "cor") * PALETTE_N)
        ox, oy = X0 + k[0] * TILE, Y0 + k[1] * TILE
        T(k)["b"].append([style, int(round(hb * 10)), roof, color, q(list(g.exterior.coords), ox, oy)])
        bld_by_tile[k].append(g)
        if area > 6000:
            big.append((area, g, p))
    print(f"edifícios: {bstats}", file=sys.stderr)

    # ---------------- vias
    road_buf_by_tile = defaultdict(list)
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
        if lvl < 0:
            continue
        w = ROAD_W[cls]
        g = f["_l"]
        for idx in tb_tree.query(g.buffer(40)):
            k = keys[idx]
            part = g.intersection(tile_boxes[k].buffer(40, join_style=2))
            if part.is_empty:
                continue
            ox, oy = X0 + k[0] * TILE, Y0 + k[1] * TILE
            for ln in getattr(part, "geoms", [part]):
                if ln.geom_type != "LineString" or ln.length < 0.5:
                    continue
                T(k)["r"].append([ROAD_CODE[cls], int(round(w * 10)),
                                  [v for x, y in ln.coords for v in (int(round((x - ox) * 10)), int(round((y - oy) * 10)))]])
        if cls not in ("footway", "path", "steps", "track", "standard_gauge", "cycleway"):
            c = g.centroid
            k = tile_of(c.x, c.y)
            if k:
                road_buf_by_tile[k].append(g.buffer(w / 2 + (2.6 if cls not in ("service", "motorway", "trunk") else 0.5)))
        if cls in ("primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "trunk"):
            lamp_lines.append((g, w, cls, p["id"]))
        if cls in ("primary", "secondary", "tertiary", "trunk", "motorway") and g.length > 40:
            mid = substring(g, 18, g.length - 18)
            if mid.geom_type == "LineString":
                c = mid.interpolate(0.5, normalized=True)
                k = tile_of(c.x, c.y)
                if k:
                    ox, oy = X0 + k[0] * TILE, Y0 + k[1] * TILE
                    T(k)["m"].append([v for x, y in mid.coords for v in (int(round((x - ox) * 10)), int(round((y - oy) * 10)))])

    # ---------------- uso do solo / água
    def add_poly(g, code):
        if g.is_empty:
            return
        for idx in tb_tree.query(g):
            k = keys[idx]
            part = g.intersection(tile_boxes[k].buffer(2, join_style=2))
            if part.is_empty:
                continue
            ox, oy = X0 + k[0] * TILE, Y0 + k[1] * TILE
            for pg in getattr(part, "geoms", [part]):
                if pg.geom_type != "Polygon" or pg.area < 4:
                    continue
                pg = pg.simplify(0.3)
                T(k)["l"].append([code, [q(list(pg.exterior.coords), ox, oy)] + [q(list(h.coords), ox, oy) for h in pg.interiors]])

    for f in landuse + land:
        p = f["properties"]
        code = LU_CODE.get(p.get("class")) or LU_CODE.get(p.get("subtype"))
        g = f["_l"]
        if code and g.geom_type in ("Polygon", "MultiPolygon"):
            add_poly(g, code)
    for f in water:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type in ("Polygon", "MultiPolygon"):
            add_poly(g, 20)
        elif g.geom_type in ("LineString", "MultiLineString"):
            add_poly(g.buffer((6.0 if p.get("class") == "river" else 2.5) / 2, cap_style=1), 21)

    # ---------------- árvores e postes (mesmas regras do app; estimados onde o OSM não tem)
    rnd = random.Random(42)
    bcache, rcache = {}, {}

    def prep_near(cache, src, k, minarea=0):
        if k not in cache:
            gs = list(src.get(k, []))
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if di or dj:
                        gs += [g for g in src.get((k[0] + di, k[1] + dj), []) if g.area > minarea]
            cache[k] = prepared.prep(unary_union(gs).buffer(0.8 if minarea else 0)) if gs else None
        return cache[k]

    def blocked(x, y, roads_too=True):
        k = tile_of(x, y)
        if not k:
            return True
        pt = Point(x, y)
        b = prep_near(bcache, bld_by_tile, k, 400)
        if b and b.contains(pt):
            return True
        if roads_too:
            r = prep_near(rcache, road_buf_by_tile, k)
            if r and r.contains(pt):
                return True
        # a faixa da rota fica livre (barracas e caminhantes)
        return False

    nt = [0, 0]

    def add_tree(x, y, typ, sc, src):
        k = tile_of(x, y)
        if k:
            T(k)["t"].append([round(x - X0 - k[0] * TILE, 1), round(y - Y0 - k[1] * TILE, 1), typ, int(sc), src])
            nt[src] += 1

    for f in land:
        p = f["properties"]
        g = f["_l"]
        if p.get("class") == "tree" and g.geom_type == "Point":
            add_tree(g.x, g.y, 0, 80 + 50 * h01(p["id"]), 1)
        elif p.get("class") == "tree_row" and g.geom_type == "LineString":
            n = max(2, int(g.length / 9))
            for i in range(n + 1):
                pt = g.interpolate(i / n, normalized=True)
                add_tree(pt.x, pt.y, 0, 85 + 40 * rnd.random(), 1)

    def scatter(g, spacing, types, scale=(85, 130), max_n=5000):
        minx_, miny_, maxx_, maxy_ = g.bounds
        pg = prepared.prep(g)
        n = 0
        y = miny_ + rnd.random() * spacing
        while y < maxy_ and n < max_n:
            x = minx_ + rnd.random() * spacing
            while x < maxx_ and n < max_n:
                jx, jy = x + (rnd.random() - 0.5) * spacing * 0.8, y + (rnd.random() - 0.5) * spacing * 0.8
                if pg.contains(Point(jx, jy)) and not blocked(jx, jy):
                    add_tree(jx, jy, rnd.choices(range(len(types)), weights=types)[0], rnd.uniform(*scale), 0)
                    n += 1
                x += spacing
            y += spacing

    area_tiles = unary_union(tb_list)
    for f in landuse + land:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type not in ("Polygon", "MultiPolygon"):
            continue
        cls = p.get("class")
        if cls not in ("park", "village_green", "garden", "recreation_ground", "dog_park", "forest", "wood", "scrub",
                       "cemetery", "school", "university", "religious", "hospital"):
            continue
        g = g.intersection(area_tiles)
        if g.is_empty:
            continue
        if cls in ("park", "village_green", "garden", "recreation_ground", "dog_park"):
            scatter(g, 17.0, [0.62, 0.22, 0.10, 0.06])
        elif cls in ("forest", "wood"):
            scatter(g, 8.5, [0.8, 0.04, 0.04, 0.12], scale=(90, 150), max_n=9000)
        elif cls == "scrub":
            scatter(g, 12.0, [0.9, 0.0, 0.1, 0.0], scale=(50, 80))
        else:
            scatter(g, 26.0, [0.6, 0.3, 0.1, 0.0])
    for g, w, cls, sid in lamp_lines:
        if cls not in ("residential", "tertiary", "secondary", "living_street") or h01(sid, "arb") > 0.55:
            continue
        L = g.length
        kk = 16.0 * h01(sid, "o")
        side = 1
        while kk < L:
            a = g.interpolate(kk)
            b = g.interpolate(min(L, kk + 1))
            dx, dy = b.x - a.x, b.y - a.y
            nn = math.hypot(dx, dy) or 1
            off = w / 2 + 1.6
            px, py = a.x - dy / nn * off * side, a.y + dx / nn * off * side
            if tile_of(px, py) and not blocked(px, py, roads_too=False):
                add_tree(px, py, 0 if rnd.random() < 0.8 else 2, rnd.uniform(60, 95), 0)
            side = -side
            kk += 16.0 * (0.8 + 0.5 * rnd.random())
    # eucaliptos e árvores esparsas na zona rural às margens da rota (pastos do Vale do Paraíba)
    for i in range(0, len(R) - 1):
        (xa, ya), (xb, yb) = R[i], R[i + 1]
        L = math.hypot(xb - xa, yb - ya)
        kk = rnd.random() * 30
        while kk < L:
            x = xa + (xb - xa) * kk / L
            y = ya + (yb - ya) * kk / L
            k = tile_of(x, y)
            if k and len(bld_by_tile.get(k, [])) < 40:
                for side in (-1, 1):
                    off = rnd.uniform(14, 120)
                    px, py = x - (yb - ya) / L * off * side, y + (xb - xa) / L * off * side
                    if rnd.random() < 0.55 and not blocked(px, py):
                        typ = 3 if rnd.random() < 0.35 else 0
                        add_tree(px, py, typ, rnd.uniform(80, 140), 0)
            kk += rnd.uniform(18, 45)
    print(f"árvores: OSM {nt[1]}, estimadas {nt[0]}", file=sys.stderr)

    npost = [0, 0]
    for f in infra:
        p = f["properties"]
        g = f["_l"]
        if g.geom_type != "Point":
            continue
        k = tile_of(g.x, g.y)
        if not k:
            continue
        lx, ly = round(g.x - X0 - k[0] * TILE, 1), round(g.y - Y0 - k[1] * TILE, 1)
        c = p.get("class")
        if c == "street_lamp":
            T(k)["p"].append([lx, ly, 0, 1]); npost[1] += 1
        elif c == "bench":
            T(k)["f"].append([lx, ly, int(36000 * h01(p["id"])), 0])
        elif c == "bus_stop":
            T(k)["f"].append([lx, ly, 0, 1])
        elif c == "traffic_signals":
            T(k)["f"].append([lx, ly, 0, 2])
    for g, w, cls, sid in lamp_lines:
        L = g.length
        sp = 34.0 if cls in ("primary", "secondary", "trunk") else 40.0
        kk = sp * 0.5 * h01(sid, "lamp")
        side = 1
        while kk < L:
            a = g.interpolate(kk)
            b = g.interpolate(min(L, kk + 1))
            dx, dy = b.x - a.x, b.y - a.y
            nn = math.hypot(dx, dy) or 1
            off = w / 2 + 0.6
            px, py = a.x - dy / nn * off * side, a.y + dx / nn * off * side
            k = tile_of(px, py)
            if k and not blocked(px, py, roads_too=False):
                ang = math.degrees(math.atan2(a.y - py, a.x - px))
                T(k)["p"].append([round(px - X0 - k[0] * TILE, 1), round(py - Y0 - k[1] * TILE, 1), int(ang * 100) % 36000, 0])
                npost[0] += 1
            if cls in ("primary", "secondary", "trunk"):
                side = -side
            kk += sp
    print(f"postes: OSM {npost[1]}, estimados {npost[0]}", file=sys.stderr)

    # ---------------- gravação: pacotes por trecho de 2 km da rota
    PACK_KM = 2.0
    packs = defaultdict(dict)
    tile_meta = []
    for k in order:
        c = tile_boxes[k].centroid
        s = proj(c.x, c.y)
        pk = int(min(s, total - 1) // (PACK_KM * 1000))
        packs[pk][f"{k[0]}_{k[1]}"] = tiles.get(k, dict(b=[], r=[], l=[], t=[], p=[], f=[], m=[]))
        tile_meta.append([k[0], k[1], pk])
    pack_files = []
    for pk in sorted(packs):
        fn = f"tiles/trecho_{pk:02d}.json"
        with open(os.path.join(OUT, fn), "w") as fh:
            json.dump(packs[pk], fh, separators=(",", ":"))
        pack_files.append(dict(id=pk, arquivo=fn, km0=pk * PACK_KM, km1=min(total / 1000, (pk + 1) * PACK_KM),
                               tiles=len(packs[pk])))

    # ---------------- rota (perfil, vias), paradas, bairros
    route_alt = [round(height(x, y), 1) for x, y in R]
    vias_s = []
    for v in walk_vias:
        a = W[v["i0"]]
        b = W[max(v["i0"], v["i1"] - 1)]
        s0, s1 = proj(*a), proj(*b)
        if s1 - s0 > 15:
            vias_s.append([round(s0), round(s1), v["nome"] or "", v["classe"]])
    merged = []
    for v in sorted(vias_s):
        if merged and merged[-1][2] == v[2] and v[0] - merged[-1][1] < 60:
            merged[-1][1] = max(merged[-1][1], v[1])
        else:
            merged.append(v)
    pontos = []
    for p in PONTOS:
        x, y = to_local(p["lon"], p["lat"])
        s = proj(x, y)
        on = simp.interpolate(s)
        pontos.append(dict(id=p["id"], tipo=p["tipo"], nome=p["nome"], curto=p["curto"], cidade=p["cidade"],
                           s=round(s, 1), km=round(s / 1000, 2), x=round(on.x, 1), y=round(on.y, 1),
                           ref=[round(x, 1), round(y, 1)], alt=round(height(on.x, on.y), 1),
                           descricao=p["descricao"], evidencia=p["evidencia"]))
    pontos[0]["s"], pontos[0]["km"] = 0.0, 0.0
    pontos[-1]["s"], pontos[-1]["km"] = round(total, 1), round(total / 1000, 2)
    passagens = []
    for p in PASSAGENS:
        x, y = to_local(p["lon"], p["lat"])
        s = proj(x, y)
        passagens.append(dict(id=p["id"], nome=p["nome"], s=round(s, 1), km=round(s / 1000, 2), evidencia=p["evidencia"]))

    # rótulos de contornos grandes perto da rota (shoppings, fábricas): só os com nome no OSM
    marcos = []
    for area, g, p in sorted(big, key=lambda t: -t[0]):
        nm = primary_name(p)
        if not nm:
            continue
        c = g.representative_point()
        d = route.distance(c)
        if d < 600:
            marcos.append(dict(nome=nm, x=round(c.x, 1), y=round(c.y, 1), area=round(area), osm=osm_ids(p)[:1]))

    # arenas da largada e da chegada: retângulo livre de prédios (concentração/plateia) com o palco no fundo,
    # de frente para a rota; prefere gramados/praças e evita vias principais
    green_cls = {"park", "pitch", "grass", "recreation_ground", "village_green", "playground", "garden", "meadow",
                 "plaza", "pedestrian", "sports_centre", "stadium"}
    greens = [f["_l"] for f in landuse + land if (f["properties"].get("class") in green_cls or
                                                  f["properties"].get("subtype") in ("park", "recreation", "grass"))]
    green_u = unary_union([g.buffer(0) for g in greens]) if greens else None
    major = [f["_l"].buffer(ROAD_W.get(f["properties"].get("class"), 8) / 2 + 1.5) for f in roads
             if f["properties"].get("class") in ("motorway", "trunk", "primary")]
    major_u = unary_union(major) if major else None

    def arena(s_anchor, W=44.0, D=32.0):
        A = simp.interpolate(s_anchor)
        ax, ay = A.x, A.y
        near_b = [g for k in keys if math.hypot(X0 + (k[0] + 0.5) * TILE - ax, Y0 + (k[1] + 0.5) * TILE - ay) < 900
                  for g in bld_by_tile.get(k, [])]
        near_r = [g for k in keys if math.hypot(X0 + (k[0] + 0.5) * TILE - ax, Y0 + (k[1] + 0.5) * TILE - ay) < 900
                  for g in road_buf_by_tile.get(k, [])]
        bu = unary_union(near_b) if near_b else None
        ru = unary_union(near_r) if near_r else None
        best = None
        for r in range(14, 150, 4):
            for deg in range(0, 360, 8):
                th = math.radians(deg)
                ux, uy = math.cos(th), math.sin(th)
                cx, cy = ax + ux * (r + D / 2), ay + uy * (r + D / 2)
                vx, vy = -uy, ux

                def rect(cx, cy, d, w):
                    return Polygon([(cx + ux * a * d / 2 + vx * b * w / 2, cy + uy * a * d / 2 + vy * b * w / 2)
                                    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
                crowd = rect(cx, cy, D, W)
                sx, sy = cx + ux * (D / 2 + 5), cy + uy * (D / 2 + 5)
                stage = rect(sx, sy, 9, 16)
                both = crowd.union(stage)
                if bu is not None and bu.intersects(both.buffer(1.5)):
                    continue
                if major_u is not None and major_u.intersects(stage.buffer(2)):
                    continue
                road_f = ru.intersection(crowd).area / crowd.area if ru is not None else 0
                green_f = green_u.intersection(crowd).area / crowd.area if green_u is not None else 0
                major_f = major_u.intersection(crowd).area / crowd.area if major_u is not None else 0
                score = r + road_f * 60 + major_f * 400 - green_f * 70
                if best is None or score < best[0]:
                    best = (score, dict(x=round(cx, 1), y=round(cy, 1), ux=round(ux, 4), uy=round(uy, 4), w=W, d=D,
                                        palco=dict(x=round(sx, 1), y=round(sy, 1)), ancora=dict(x=round(ax, 1), y=round(ay, 1), s=round(s_anchor, 1)),
                                        alt=round(height(cx, cy), 1), gramado=round(green_f, 2), via=round(road_f, 2)))
        return best[1] if best else None

    arenas = dict(largada=arena(70.0), chegada=arena(total - 35.0))
    print(f"arenas: {arenas}", file=sys.stderr)

    # bairros de Taubaté (formulário de inscrição): divisões cuja hierarquia inclui a cidade de Taubaté
    bairros = set()
    man = json.load(open(os.path.join(ROOT, "web", "public", "world", "manifest.json")))
    for b in man.get("bairros", []):
        bairros.add(b["nome"])
    for f in read_ndjson("divisions.ndjson"):
        p = f["properties"]
        if p.get("subtype") not in ("macrohood", "neighborhood", "microhood"):
            continue
        hs = p.get("hierarchies") or []
        if not any(any(h.get("subtype") == "locality" and h.get("name") == "Taubaté" for h in hh) for hh in hs):
            continue
        nm = primary_name(p)
        if nm and not any(ch.isdigit() for ch in nm[:3]):
            bairros.add(nm)
    # um nome por bairro: grafias que só diferem em acento/caixa viram uma (prefere a acentuada e com maiúsculas)
    import unicodedata

    def chave(s):
        s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
        return " ".join(s.replace("alto de ", "alto ").split())

    def nota(s):
        return (sum(1 for ch in s if ord(ch) > 127), sum(1 for w in s.split() if w[:1].isupper()))

    # correções de grafia vistas nos dados e praças que não são bairros
    corrige = {"Jardim Santa Catari": "Jardim Santa Catarina", "Chacára Flórida": "Chácara Flórida",
               "Granjas Santa Terzinha": "Granjas Santa Terezinha"}
    bairros = {corrige.get(b, b) for b in bairros if not b.startswith("Praça ")}
    if "Jardim Gurilândia" in bairros:
        bairros.discard("Gurilândia")
    escolha = {}
    for b in bairros:
        k = chave(b)
        if k not in escolha or nota(b) > nota(escolha[k]):
            escolha[k] = b
    bairros = sorted(escolha.values(), key=lambda s: chave(s).replace("jardim ", ""))

    B = [to_local(*c) for c in bus_ll]
    bsimp = LineString(B).simplify(1.5)
    bus_pts = [[round(x, 1), round(y, 1)] for x, y in bsimp.coords]
    bus_len = bsimp.length
    bus_names = []
    for v in bus_vias:
        if v["nome"] and (not bus_names or bus_names[-1] != v["nome"]):
            bus_names.append(v["nome"])

    out = dict(
        versao=1,
        origem=dict(lat=ORIGIN_LAT, lon=ORIGIN_LON),
        rota=dict(comprimento_m=round(total, 1), pontos=[[round(x, 1), round(y, 1)] for x, y in R],
                  s=[round(d, 1) for d in cum], alt=route_alt, vias=merged),
        onibus=dict(comprimento_m=round(bus_len, 1), pontos=bus_pts, vias=bus_names[:12],
                    descricao="Center Vale -> Via Dutra -> Taubaté (largada no Jardim Gurilândia)"),
        paradas=pontos, passagens=passagens, marcos=marcos[:20], arenas=arenas,
        tiles=dict(tam=TILE, x0=X0, y0=Y0, lista=tile_meta, pacotes=pack_files,
                   relevo=dict(arquivo="relevo_corredor.bin", res=TRES, n=TN, base=tbase, escala=0.05, ordem="lista")),
        regional=dict(arquivo="relevo_regional.bin", x0=RX0, y0=RY0, res=RR, w=rw, h=rh, base=rbase, escala=0.5,
                      cobertura=dict(arquivo="cobertura_regional.bin",
                                     classes=["sem dado", "floresta", "arbustos/pasto", "campo", "lavoura", "urbano",
                                              "solo exposto", "várzea"])),
        bairros_taubate=bairros,
        estatisticas=dict(edificios=bstats, arvores_osm=nt[1], arvores_estimadas=nt[0], postes_osm=npost[1],
                          postes_estimados=npost[0], tiles=len(keys)),
        atribuicao="© colaboradores do OpenStreetMap (ODbL) via Overture Maps (release 2026-11-18.0); contornos "
                   "complementares Google Open Buildings (CC BY 4.0) e Microsoft ML Buildings (ODbL); relevo "
                   "Copernicus DEM GLO-30 © DLR/Airbus/ESA",
    )
    # mesma lista do app (o app usa a ordem de "lista" para achar cada tile no arquivo de relevo)
    out["tiles"]["lista"] = [[k[0], k[1], next(m[2] for m in tile_meta if m[0] == k[0] and m[1] == k[1])] for k in order]
    json.dump(out, open(os.path.join(OUT, "rota.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    tot = sum(os.path.getsize(os.path.join(OUT, p["arquivo"])) for p in pack_files)
    print(f"OK: {len(keys)} tiles em {len(pack_files)} pacotes ({tot / 1e6:.1f} MB), {len(bairros)} bairros, "
          f"ônibus {bus_len / 1000:.1f} km", file=sys.stderr)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("etapa", choices=["rota", "mundo"])
    a = ap.parse_args()
    cmd_rota() if a.etapa == "rota" else cmd_mundo()
