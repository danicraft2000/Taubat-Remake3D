#!/usr/bin/env python3
"""
Luzes noturnas do chão (web/public/world/ground_night.jpg): brilho dos postes de iluminação (OSM +
estimados nos pacotes regionais) e das fachadas comerciais, 8 m/px, mesma área de ground.jpg. Usada como
mapa emissivo do terreno distante à noite; perto da câmera o app pinta o mesmo brilho em 0,5–2 m/px.

    python tools/build_night.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import ROOT  # noqa: E402

WORLD = os.path.join(ROOT, "web", "public", "world")


def main():
    man = json.load(open(os.path.join(WORLD, "manifest.json"), encoding="utf-8"))
    g = man["chao"]
    MPP = 8.0
    W, H = int((g["x1"] - g["x0"]) / MPP), int((g["y1"] - g["y0"]) / MPP)
    lamps = np.zeros((H, W), np.float32)
    shops = np.zeros((H, W), np.float32)
    n_l = n_s = 0
    for r in man["regioes"]:
        pack = json.load(open(os.path.join(WORLD, r["file"]), encoding="utf-8"))
        for k, t in pack.items():
            i, j = map(int, k.split("_"))
            ox, oy = man["x0"] + i * man["tile"], man["y0"] + j * man["tile"]
            for p in t.get("p", []):
                px = int((ox + p[0] - g["x0"]) / MPP)
                py = int((g["y1"] - (oy + p[1])) / MPP)
                if 0 <= px < W and 0 <= py < H:
                    lamps[py, px] += 1.0
                    n_l += 1
            for b in t.get("b", []):
                if b[0] not in (1, 3):
                    continue
                pts = np.array(b[4], dtype=np.float64).reshape(-1, 2) / 10.0 + (ox, oy)
                cx, cy = pts.mean(axis=0)
                px = int((cx - g["x0"]) / MPP)
                py = int((g["y1"] - cy) / MPP)
                if 0 <= px < W and 0 <= py < H:
                    shops[py, px] += 0.35
                    n_s += 1
    to_im = lambda a: Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8))
    a = np.asarray(to_im(lamps * 0.9).filter(ImageFilter.GaussianBlur(1.3)), np.float32) / 255.0
    b = np.asarray(to_im(shops).filter(ImageFilter.GaussianBlur(2.0)), np.float32) / 255.0
    halo = np.asarray(to_im(lamps * 0.25 + shops * 0.5).filter(ImageFilter.GaussianBlur(9.0)), np.float32) / 255.0
    v = 1.0 - np.exp(-(a * 6.0 + b * 3.0 + halo * 4.0))
    out = os.path.join(WORLD, "ground_night.jpg")
    Image.fromarray(np.clip(v * 255.0, 0, 255).astype(np.uint8), "L").save(out, quality=82, optimize=True)
    g["noite"] = dict(arquivo="ground_night.jpg", m_por_px=MPP, postes=n_l, fachadas_comerciais=n_s)
    json.dump(man, open(os.path.join(WORLD, "manifest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{out}: {W}x{H}, {os.path.getsize(out) / 1e6:.2f} MB, {n_l} postes, {n_s} fachadas", file=sys.stderr)


if __name__ == "__main__":
    main()
