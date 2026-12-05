#!/usr/bin/env python3
"""
Mapa base próprio, desenhado a partir dos pacotes do mundo (web/public/world/regions), para funcionar
sem serviços externos:

  web/public/map/tiles/{z}/{x}/{y}.png   tiles XYZ Web Mercator (z12–z16) usados pelo CesiumJS
  web/public/map/overview.png            visão geral no plano local (minimapa do modo 3D)
  web/public/map/overview.json           enquadramento da visão geral (x0, y0, m/px)

    python tools/build_basemap.py
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import ROOT, to_lonlat, to_local  # noqa: E402

WORLD = os.path.join(ROOT, "web", "public", "world")
OUT = os.path.join(ROOT, "web", "public", "map")
ZMIN, ZMAX = 12, 16

BG = (236, 233, 222)
LU = {1: (196, 226, 168), 2: (170, 214, 150), 3: (222, 170, 150), 4: (222, 236, 196), 5: (226, 222, 214),
      6: (214, 212, 208), 7: (184, 208, 176), 8: (240, 230, 206), 9: (228, 216, 222), 10: (240, 216, 214),
      11: (226, 224, 220), 12: (214, 232, 176), 13: (234, 236, 196), 14: (150, 196, 132), 15: (188, 210, 156),
      16: (196, 220, 210), 20: (160, 196, 232), 21: (160, 196, 232)}
LU_ORDER = [11, 10, 9, 8, 13, 12, 15, 14, 16, 1, 7, 2, 3, 4, 5, 6, 20, 21]
ROAD_STYLE = {  # classe -> (cor, casing, prioridade, zoom mínimo)
    "motorway": ((240, 160, 110), (190, 110, 70), 9, 12), "trunk": ((246, 186, 120), (196, 130, 80), 8, 12),
    "primary": ((252, 214, 140), (200, 160, 90), 7, 12), "secondary": ((250, 238, 170), (190, 170, 110), 6, 12),
    "tertiary": ((255, 255, 255), (180, 175, 165), 5, 13), "residential": ((255, 255, 255), (190, 186, 178), 4, 14),
    "unclassified": ((255, 255, 255), (190, 186, 178), 4, 14), "living_street": ((250, 250, 250), (200, 196, 190), 3, 15),
    "service": ((252, 252, 252), (205, 200, 194), 2, 15), "pedestrian": ((236, 232, 240), (200, 196, 205), 3, 15),
    "footway": ((246, 220, 214), None, 1, 16), "path": ((236, 210, 190), None, 1, 16),
    "cycleway": ((200, 210, 250), None, 1, 16), "steps": ((246, 200, 200), None, 1, 16),
    "track": ((210, 190, 150), None, 1, 15), "unknown": ((255, 255, 255), (190, 186, 178), 2, 15),
    "standard_gauge": ((150, 150, 150), None, 0, 12),
}
BLD = (217, 208, 201)
BLD_EDGE = (196, 186, 178)
LMK = (200, 110, 90)


def load_world():
    man = json.load(open(os.path.join(WORLD, "manifest.json"), encoding="utf-8"))
    classes = man["classes_via"]
    tiles = {}
    for r in man["regioes"]:
        pack = json.load(open(os.path.join(WORLD, r["file"])))
        for k, t in pack.items():
            i, j = map(int, k.split("_"))
            ox, oy = man["x0"] + i * man["tile"], man["y0"] + j * man["tile"]
            pts = lambda a: np.array(a, dtype=np.float64).reshape(-1, 2) / 10.0 + (ox, oy)
            tiles[(i, j)] = dict(
                b=[pts(b[4]) for b in t.get("b", [])],
                r=[(classes[r_[0]], r_[1] / 10.0, pts(r_[2])) for r_ in t.get("r", [])],
                l=[(l[0], [pts(ring) for ring in l[1]]) for l in t.get("l", [])],
            )
    return man, tiles


def landmark_rings():
    lm = json.load(open(os.path.join(ROOT, "web", "public", "data", "landmarks.json"), encoding="utf-8"))
    return [np.array(r["contorno"]) for r in lm["referencias"] if r.get("contorno")]


def draw_features(dr, tf, tiles_sel, scale_px_per_m, z, lmk):
    """Desenha uso do solo, vias e edifícios. tf: (N,2) local -> (N,2) px."""
    for code in LU_ORDER:
        for t in tiles_sel:
            for c, rings in t["l"]:
                if c != code:
                    continue
                outer = [tuple(p) for p in tf(rings[0])]
                if len(outer) >= 3:
                    dr.polygon(outer, fill=LU[code])
                for h in rings[1:]:
                    hh = [tuple(p) for p in tf(h)]
                    if len(hh) >= 3:
                        dr.polygon(hh, fill=BG)
    if z >= 14:
        for t in tiles_sel:
            for b in t["b"]:
                pp = [tuple(p) for p in tf(b)]
                if len(pp) >= 3:
                    dr.polygon(pp, fill=BLD, outline=BLD_EDGE if z >= 16 else None)
    roads = [r for t in tiles_sel for r in t["r"] if ROAD_STYLE.get(r[0], ROAD_STYLE["unknown"])[3] <= z]
    roads.sort(key=lambda r: ROAD_STYLE.get(r[0], ROAD_STYLE["unknown"])[2])
    for cls, w, pts in roads:
        col, cas, _, _ = ROAD_STYLE.get(cls, ROAD_STYLE["unknown"])
        wp = max(1.0, w * scale_px_per_m)
        if cas is not None:
            dr.line([tuple(p) for p in tf(pts)], fill=cas, width=int(round(wp + 2)), joint="curve")
    for cls, w, pts in roads:
        col, cas, _, _ = ROAD_STYLE.get(cls, ROAD_STYLE["unknown"])
        wp = max(1.0, w * scale_px_per_m)
        dr.line([tuple(p) for p in tf(pts)], fill=col, width=int(round(wp)), joint="curve")
    for ring in lmk:
        pp = [tuple(p) for p in tf(ring)]
        if len(pp) < 3:
            continue
        x, y = ring[:, 0], ring[:, 1]
        area = 0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))
        if area > 15000:  # parques e áreas grandes: só o contorno
            dr.line(pp + [pp[0]], fill=LMK, width=max(2, int(3 * scale_px_per_m)), joint="curve")
        else:
            dr.polygon(pp, fill=LMK, outline=(120, 50, 40))


def merc(lon, lat, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n * 256
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n * 256
    return x, y


def save_overview(q, path, border=4):
    """Grava a visão geral (paleta) com uma moldura transparente: o CesiumJS estica a borda da imagem além do
    seu retângulo; com a borda transparente, nada aparece fora da área mapeada."""
    a = np.array(q)
    a[:border, :] = 255
    a[-border:, :] = 255
    a[:, :border] = 255
    a[:, -border:] = 255
    pal = (q.getpalette() + [0] * 768)[:768]
    out = Image.fromarray(a, mode="P")
    out.putpalette(pal)
    out.save(path, transparency=bytes([255] * 255 + [0]))


def main():
    man, tiles = load_world()
    lmk = landmark_rings()
    X0, Y0, T = man["x0"], man["y0"], man["tile"]
    X1, Y1 = X0 + man["nx"] * T, Y0 + man["ny"] * T
    lon0, lat0 = to_lonlat(X0, Y0)
    lon1, lat1 = to_lonlat(X1, Y1)
    count = 0
    for z in range(ZMIN, ZMAX + 1):
        ax, ay = merc(lon0, lat1, z)
        bx, by = merc(lon1, lat0, z)
        for tx in range(int(ax // 256), int(bx // 256) + 1):
            for ty in range(int(ay // 256), int(by // 256) + 1):
                SS = 2
                # pontos de controle: canto local -> px (afim exata o bastante dentro de um tile)
                n = 2 ** z

                def px_to_ll(px, py):
                    lon = px / (n * 256) * 360.0 - 180.0
                    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * py / (n * 256)))))
                    return lon, lat
                c0 = to_local(*px_to_ll(tx * 256, ty * 256 + 256))
                c1 = to_local(*px_to_ll(tx * 256 + 256, ty * 256 + 256))
                c2 = to_local(*px_to_ll(tx * 256, ty * 256))
                L = np.array([[c0[0], c0[1], 1], [c1[0], c1[1], 1], [c2[0], c2[1], 1]])
                Pp = np.array([[0, 256 * SS], [256 * SS, 256 * SS], [0, 0]], dtype=np.float64)
                A = np.linalg.solve(L, Pp)
                tf = lambda a, A=A: np.c_[a, np.ones(len(a))] @ A
                xs = [c0[0], c1[0], c2[0]]
                ys = [c0[1], c1[1], c2[1]]
                sel = [t for (i, j), t in tiles.items()
                       if X0 + (i + 1) * T > min(xs) - 60 and X0 + i * T < max(xs) + 60
                       and Y0 + (j + 1) * T > min(ys) - 60 and Y0 + j * T < max(ys) + 60]
                if not sel:
                    continue
                im = Image.new("RGB", (256 * SS, 256 * SS), BG)
                dr = ImageDraw.Draw(im)
                mpp = (max(xs) - min(xs)) / (256 * SS)
                draw_features(dr, tf, sel, 1.0 / mpp, z, lmk)
                im = im.resize((256, 256), Image.LANCZOS).quantize(colors=96, method=Image.Quantize.MEDIANCUT)
                d = os.path.join(OUT, "tiles", str(z), str(tx))
                os.makedirs(d, exist_ok=True)
                im.save(os.path.join(d, f"{ty}.png"), optimize=True)
                count += 1
        print(f"z{z}: ok ({count} tiles até aqui)", file=sys.stderr)
    # visão geral (plano local, norte para cima)
    MPP = 6.0
    W, H = int((X1 - X0) / MPP), int((Y1 - Y0) / MPP)
    im = Image.new("RGB", (W, H), BG)
    dr = ImageDraw.Draw(im)
    tf = lambda a: np.c_[(a[:, 0] - X0) / MPP, (Y1 - a[:, 1]) / MPP]
    draw_features(dr, tf, list(tiles.values()), 1.0 / MPP, 14, lmk)
    save_overview(im.quantize(colors=128, method=Image.Quantize.MEDIANCUT), os.path.join(OUT, "overview.png"))
    json.dump(dict(x0=X0, y0=Y0, x1=X1, y1=Y1, m_por_px=MPP, w=W, h=H,
                   tiles=dict(zmin=ZMIN, zmax=ZMAX, ret=[lon0, lat0, lon1, lat1])),
              open(os.path.join(OUT, "overview.json"), "w"), indent=1)
    print(f"OK: {count} tiles; visão geral {W}x{H}", file=sys.stderr)


if __name__ == "__main__":
    main()
