"""Câmara Municipal de Taubaté — OSM w1354037012 (building=civic), junto à Avenida do Povo.

SEM REFERÊNCIA FOTOGRÁFICA. O contorno OSM tem um trecho frontal em semicírculo (R ~12,7 m), lido aqui
como o plenário envidraçado; o restante é o bloco administrativo (3 pavimentos). Fidelidade baixa.
"""
import math

from shapely.geometry import Point, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "camara-municipal"
ESTIMADO = [
    "toda a arquitetura (sem referência fotográfica): alturas, materiais e aberturas estimados",
    "plenário envidraçado no trecho semicircular do contorno OSM (interpretação da planta)",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 0.8
    main = Part("camara_volumes", lod=1)
    det = Part("camara_detalhes", lod=0)
    ring = ak.ccw(c.poly_local)
    cx, cy, R = -12.4, 12.4, 12.7
    H = 11.6
    on_curve = lambda p: abs(math.hypot(p.x - cx, p.y - cy) - R) < 1.3 and p.y < cy + 0.5
    entry = None
    for F in ak.frames_of(ring):
        mid = F.P(F.L / 2)
        if on_curve(mid):
            wall(main, F, (0, zf, F.L, 0.6), "pedra", [], dpart=det)
            ak.curtain_wall(main, det, F, 0.0, F.L, 0.6, H - 1.6, "vidro_azul", "metal_branco", dx=1.6, dz=3.5)
            wall(main, F, (0, H - 1.6, F.L, H), "concreto_branco", [], dpart=det)
            if entry is None or abs(mid.x - cx) < abs(entry.P(entry.L / 2).x - cx):
                entry = F
            continue
        ops = []
        for f in range(3):
            z = 1.0 + f * 3.5
            if F.L > 3.0:
                ops.append(Op(F.L / 2, F.L - 1.2, z, 1.6, depth=0.2, fill="vidro_azul", frame="metal_cinza",
                              cols=max(1, int((F.L - 1.2) / 1.5)), rows=1, sill=False))
        wall(main, F, (0, zf, F.L, H), "concreto_branco", ops, dpart=det)
        for f in range(3):
            relief(det, F, sbox(0, 0.6 + f * 3.5, F.L, 0.85 + f * 3.5), 0, 0.12, "concreto")
    main.flat(ring, H, "laje")
    sweep(det, ring, H - 0.25, "platibanda", "concreto_branco")
    # acesso envidraçado no centro do plenário com marquise
    if entry is not None:
        relief(det, entry, sbox(0.2, 0.6, entry.L - 0.2, 3.4), 0.0, 0.06, "vidro")
        det.box(-1.5, 0.0, 3.6, entry.L + 1.5, 4.0, 3.9, "concreto_branco", M=entry.M(), skip=("s",))
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 20, cam_el=12, lens=30, dist=70, alvo=(-2.0, 14.0, 5.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c, fontes=["contorno OSM w1354037012"])
