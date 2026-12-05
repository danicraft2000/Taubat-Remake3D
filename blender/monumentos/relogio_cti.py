"""Relógio da CTI — torre com relógios no topo. OSM w245064623 ("Edifício Félix Guisard", 10 pav.).

Identificação por correspondência (ver docs/identificacao-geografica.md). Base fotográfica:
foto do usuário (torre clara com malha de janelas e relógios nas quatro faces do coroamento).
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "relogio-cti"
CR, CL = "cal_creme", "cal_gelo"

ESTIMADO = [
    "altura total (~42 m: 10 pavimentos + coroamento) a partir do número de pavimentos do OSM",
    "faces não fotografadas: mesma malha de janelas",
    "coroamento com relógios: quadrado centrado na torre (proporção da foto)",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.0
    main = Part("relogio_volumes", lod=1)
    det = Part("relogio_detalhes", lod=0)
    X, D = 6.5, 6.0
    sq = [(-X, 0.0), (X, 0.0), (X, D), (-X, D)]
    h0, hf, nf = 4.4, 3.2, 10
    Hs = h0 + hf * (nf - 1)
    for F in ak.frames_of(sq):
        L = F.L
        ncol = 5 if L > 10 else 2
        ops = []
        for k in range(ncol):
            u = L * (k + 0.5) / ncol
            if L > 10 and F.n.y < -0.5:
                ops.append(Op(u, 1.9, 0.0, 3.2, kind="porta" if k == 2 else "janela", depth=0.25, fill=None,
                              frame="estrutura_escura", cols=2, rows=2, sill=k != 2))
            else:
                ops.append(Op(u, 1.5, 1.1, 2.2, depth=0.22, frame="estrutura_escura", cols=2, rows=2))
            for f in range(1, nf):
                z = h0 + hf * (f - 1) + 0.9
                ops.append(Op(u, 1.35 if L > 10 else 1.15, z, 1.55, depth=0.22, frame="estrutura_escura", cols=2, rows=2,
                              sill=False))
        wall(main, F, (0, zf, L, Hs), CR, ops, dpart=det)
        # montantes verticais (faixas claras entre colunas de janelas) e faixas por pavimento
        for k in range(ncol + 1):
            u = min(max(L * k / ncol, 0.3), L - 0.3)
            relief(main, F, sbox(u - 0.3, 0.5, u + 0.3, Hs - 0.2), 0, 0.14, CL)
        for f in range(1, nf):
            z = h0 + hf * (f - 1) + 0.6
            relief(det, F, sbox(0, z, L, z + 0.18), 0, 0.08, CL)
        relief(det, F, sbox(0, zf, L, 0.6), 0, 0.06, "pedra")
    sweep(main, sq, Hs - 0.2, "cornija_pequena", CL, scale=1.3)
    main.face([(-X, 0, Hs + 0.06), (X, 0, Hs + 0.06), (X, D, Hs + 0.06), (-X, D, Hs + 0.06)], "laje", out=(0, 0, 1))
    for F in ak.frames_of(sq):
        ak.railing(det, F, 0.2, F.L - 0.2, -0.15, Hs + 0.06, 1.0, CR, kind="alvenaria")
    # coroamento com relógios (quadrado de 5,6 m)
    a = 2.8
    cq = [(-a, D / 2 - a), (a, D / 2 - a), (a, D / 2 + a), (-a, D / 2 + a)]
    Hc0, Hc1 = Hs + 0.06, Hs + 7.0
    for F in ak.frames_of(cq):
        wall(main, F, (0, Hc0, F.L, Hc1), CR, [], dpart=det)
        ak.clock(det, F, F.L / 2, 0.02, Hc0 + 3.3, 2.05, frame_mat=CL, hour=10.1)
        for u in (0.25, F.L - 0.25):
            relief(main, F, sbox(u - 0.25, Hc0, u + 0.25, Hc1 - 0.3), 0, 0.12, CL)
    sweep(main, cq, Hc1 - 0.35, "cornija_pequena", CL, scale=1.5)
    main.face([(x, y, Hc1 - 0.05) for x, y in cq], "laje", out=(0, 0, 1))
    # mastro e bandeira
    det.cylinder((0.0, D / 2, Hc1 - 0.05), 0.07, 7.0, "metal_branco", segs=8)
    flag = Frame((0.0, D / 2), (0.0, D / 2 + 1.0))
    det.face([(0.0, D / 2 + 0.05, Hc1 + 6.8), (0.0, D / 2 + 2.3, Hc1 + 6.6), (0.0, D / 2 + 2.3, Hc1 + 5.3),
              (0.0, D / 2 + 0.05, Hc1 + 5.4)], "bandeira", out=(1, 0, 0))

    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 30, cam_el=12, lens=30, dist=70, alvo=(0.0, 3.0, 22.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w245064623 (building:levels=10)", "foto do usuário (torre do relógio)"])
