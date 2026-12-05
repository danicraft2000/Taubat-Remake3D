#!/usr/bin/env python3
"""
Textura do chão do mundo 3D (web/public/world/ground.jpg): o mesmo desenho dos pacotes regionais com
cores realistas (asfalto, calçada, grama, solo), 4 m/px, cobrindo toda a grade de terreno. É usada nos
trechos de terreno distantes; perto da câmera o app pinta tiles de 0,5 m/px com os mesmos dados.

    python tools/build_ground.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import ROOT  # noqa: E402
from build_basemap import load_world  # noqa: E402

GROUND = (128, 122, 104)
LU = {1: (88, 122, 62), 2: (74, 128, 64), 3: (160, 92, 72), 4: (176, 160, 128), 5: (168, 164, 156),
      6: (96, 96, 98), 7: (104, 124, 86), 8: (140, 132, 112), 9: (126, 122, 116), 10: (134, 130, 124),
      11: (136, 128, 114), 12: (118, 136, 72), 13: (126, 130, 78), 14: (52, 80, 44), 15: (96, 110, 62),
      16: (84, 104, 82), 20: (62, 88, 104), 21: (64, 90, 102)}
ORDER = [11, 10, 9, 8, 13, 12, 15, 14, 16, 1, 7, 2, 3, 4, 5, 6, 20, 21]
URBAN = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "trunk"}
ROAD = {"footway": (164, 158, 148), "path": (150, 132, 104), "cycleway": (120, 64, 60), "steps": (160, 156, 150),
        "track": (138, 112, 82), "pedestrian": (168, 164, 156), "standard_gauge": (92, 86, 80)}
ASPHALT = (84, 85, 88)  # asfalto gasto (albedo ~0,09); mais escuro, em perspectiva a via parecia sombra
SIDEWALK = (158, 154, 146)
BLD = (92, 88, 84)


def main():
    man, tiles = load_world()
    t = man["terreno"]
    x0, y0 = t["x0"], t["y0"]
    x1, y1 = x0 + (t["w"] - 1) * t["res"], y0 + (t["h"] - 1) * t["res"]
    MPP, SS = 4.0, 2
    W, H = int((x1 - x0) / MPP), int((y1 - y0) / MPP)
    im = Image.new("RGB", (W * SS, H * SS), GROUND)
    dr = ImageDraw.Draw(im)
    s = SS / MPP
    tf = lambda a: [tuple(p) for p in np.c_[(a[:, 0] - x0) * s, (y1 - a[:, 1]) * s]]
    allt = list(tiles.values())
    for code in ORDER:
        for tt in allt:
            for c, rings in tt["l"]:
                if c == code and len(rings[0]) >= 3:
                    dr.polygon(tf(rings[0]), fill=LU[code])
                    for h in rings[1:]:
                        if len(h) >= 3:
                            dr.polygon(tf(h), fill=GROUND)
    for tt in allt:
        for b in tt["b"]:
            if len(b) >= 3:
                dr.polygon(tf(b), fill=BLD)
    roads = [r for tt in allt for r in tt["r"]]
    for cls, w, pts in roads:
        if cls in URBAN:
            dr.line(tf(pts), fill=SIDEWALK, width=max(1, int((w + 4.0) * s)), joint="curve")
    for cls, w, pts in roads:
        dr.line(tf(pts), fill=ROAD.get(cls, ASPHALT), width=max(1, int(w * s)), joint="curve")
    im = im.resize((W, H), Image.LANCZOS)
    noise = np.random.default_rng(3).normal(0, 4.0, (H, W, 1))
    arr = np.clip(np.asarray(im, dtype=np.float32) + noise, 0, 255).astype(np.uint8)
    out = os.path.join(ROOT, "web", "public", "world", "ground.jpg")
    Image.fromarray(arr).save(out, quality=84, optimize=True, progressive=True)
    noite = man.get("chao", {}).get("noite")  # gerado por tools/build_night.py
    man["chao"] = dict(arquivo="ground.jpg", x0=x0, y0=y0, x1=x1, y1=y1, m_por_px=MPP,
                       cores=dict(chao=GROUND, uso_do_solo=LU, asfalto=ASPHALT, calcada=SIDEWALK, vias=ROAD))
    if noite:
        man["chao"]["noite"] = noite
    json.dump(man, open(os.path.join(ROOT, "web", "public", "world", "manifest.json"), "w"), ensure_ascii=False,
              indent=1)
    print(f"{out}: {W}x{H}, {os.path.getsize(out) / 1e6:.1f} MB", file=sys.stderr)


if __name__ == "__main__":
    main()
