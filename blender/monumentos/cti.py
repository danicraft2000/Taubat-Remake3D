"""Fábricas da CTI (Companhia Taubaté Industrial) — OSM w543912605 (~12.100 m²).

Base fotográfica: foto do usuário (fachada de tijolos aparentes em dois pavimentos, pilastras que
ultrapassam a platibanda, janelas com venezianas e portão de passagem). A fachada fotografada é
aplicada à frente voltada para a Rua Benjamin Constant; o miolo é coberto por galpões em shed.
"""
import math

import numpy as np
from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "fabricas-cti"
TJ = "tijolo_velho"

ESTIMADO = [
    "galpões internos em shed (dente de serra): tipologia usual das tecelagens da época; não fotografados",
    "repetição do módulo da fachada fotografada ao longo de toda a frente (125 m)",
    "fachadas laterais e de fundos: alvenaria de tijolo com janelas regulares (sem foto)",
    "alturas (9,2 m na frente; galpões 6,5–10 m) estimadas",
]


def build():
    c = common.ctx(ID)
    P = Polygon(c.poly_local)
    gmin, gmax = c.ground_range()
    zf = min(0.0, gmin) - 1.2
    main = Part("cti_volumes", lod=1)
    det = Part("cti_detalhes", lod=0)
    xa, xb, dep = -54.2, 70.8, 10.0
    H1, Hp, Hpi = 4.6, 9.2, 10.3

    # ------------------------------------------------------------- fachada principal (2 pav.)
    F = Frame((xa, 0.0), (xb, 0.0))
    L = F.L
    nb = int(L / 6.25)
    bw = L / nb
    gate_bays = {nb // 2 - 3, nb // 2 + 5}
    ops = []
    for i in range(nb):
        u = bw * (i + 0.5)
        if i in gate_bays:
            ops.append(Op(u, 4.2, 0.0, 4.1, kind="vazio", depth=dep, sill=False,
                          surround=dict(w=0.18, d=0.05, mat="concreto")))
            continue
        ops.append(Op(u, 1.5, 5.6, 1.7, kind="veneziana", depth=0.18, fill="madeira", frame="madeira_escura",
                      surround=dict(w=0.12, d=0.03, mat="concreto"), sill=True))
        if i % 3 != 1:
            ops.append(Op(u, 1.5, 1.2, 1.9, kind="veneziana", depth=0.18, fill="madeira", frame="madeira_escura",
                          surround=dict(w=0.12, d=0.03, mat="concreto"), sill=True))
        else:
            ops.append(Op(u, 1.5, 1.2, 1.9, kind="cego", depth=0.06, fill=TJ, sill=False,
                          surround=dict(w=0.1, d=0.02, mat=TJ)))
    wall(main, F, (0, zf, L, Hp), TJ, ops, dpart=det)
    for i in sorted(gate_bays):
        u = bw * (i + 0.5)
        sh = Polygon(ak.opening_shape(u - 2.1, u + 2.1, 0.0, 4.1))
        ak.grade(det, F, sh, -0.6, "metal_branco", spacing=0.18)
    # pilastras que sobem acima da platibanda, com remate escalonado
    for i in range(nb + 1):
        u = min(max(bw * i, 0.45), L - 0.45)
        det.box(u - 0.45, 0.0, zf, u + 0.45, 0.38, Hpi, TJ, M=F.M(), skip=("s",))
        det.box(u - 0.35, 0.0, Hpi, u + 0.35, 0.3, Hpi + 0.35, TJ, M=F.M(), skip=("s",))
        det.box(u - 0.22, 0.0, Hpi + 0.35, u + 0.22, 0.22, Hpi + 0.6, "concreto", M=F.M(), skip=("s",))
    # faixas de concreto, quadros rebaixados da platibanda e cimalha
    relief(main, F, sbox(0, H1 - 0.12, L, H1 + 0.12), 0, 0.14, "concreto")
    relief(main, F, sbox(0, Hp - 1.3, L, Hp - 1.1), 0, 0.16, "concreto")
    for i in range(nb):
        u0, u1 = bw * i + 0.75, bw * (i + 1) - 0.75
        relief(det, F, sbox(u0, Hp - 0.95, u1, Hp - 0.2).exterior.buffer(0.06, join_style=2), 0, 0.05, TJ)
    relief(main, F, sbox(0, Hp - 0.12, L, Hp + 0.1), -0.25, 0.08, "concreto", front=True)
    relief(det, F, sbox(0, zf, L, 0.45), 0, 0.05, "concreto_escuro")
    # painel pintado (antigo letreiro, apagado)
    i_sign = nb // 2 - 2
    relief(det, F, sbox(bw * i_sign + 0.6, 1.0, bw * (i_sign + 1) - 0.6, 3.4), 0, 0.01, "cal_gelo")
    # fundos e cabeceiras do bloco frontal
    Fb = Frame((xb, dep), (xa, dep))
    wall(main, Fb, (0, zf, Fb.L, Hp), TJ, [], dpart=det)
    main.face([(xa, 0, Hp), (xb, 0, Hp), (xb, dep, Hp), (xa, dep, Hp)], "laje", out=(0, 0, 1))
    for xe, sgn in ((xa, -1), (xb, 1)):
        main.face([(xe, 0, zf), (xe, dep, zf), (xe, dep, Hp), (xe, 0, Hp)], TJ, out=(sgn, 0, 0))

    # ------------------------------------------------------------- galpões em shed
    R = P.difference(sbox(-300, -300, 300, dep))
    Hl, Hh, tooth = 6.6, 10.2, 9.0
    y = dep
    ymax = R.bounds[3]
    while y < ymax - 1:
        band = R.intersection(sbox(-300, y, 300, min(y + tooth, ymax)))
        for pg in ak.polys_of(band):
            if pg.area < 20:
                continue
            ymid = y + tooth / 2
            seg = LineString([(-300, ymid), (300, ymid)]).intersection(pg)
            for ln in getattr(seg, "geoms", [seg]):
                if ln.is_empty:
                    continue
                cs = list(ln.coords)
                x0, x1 = min(cs[0][0], cs[-1][0]), max(cs[0][0], cs[-1][0])
                y1 = min(y + tooth, ymax)
                hh = Hl + (Hh - Hl) * (y1 - y) / tooth
                main.face([(x0, y, Hl), (x1, y, Hl), (x1, y1, hh), (x0, y1, hh)], "telha_metal", out=(0, -0.4, 1))
                main.face([(x0, y1, Hl), (x1, y1, Hl), (x1, y1, hh), (x0, y1, hh)], "vidro", out=(0, 1, 0))
                n = max(1, int((x1 - x0) / 1.5))
                for k in range(n + 1):
                    xx = x0 + (x1 - x0) * k / n
                    det.box(xx - 0.04, y1, Hl, xx + 0.04, y1 + 0.08, hh, "estrutura_escura")
                det.box(x0, y1, hh - 0.05, x1, y1 + 0.3, hh + 0.08, "telha_metal")
                for xe, sgn in ((x0, -1), (x1, 1)):
                    main.face([(xe, y, Hl), (xe, y1, Hl), (xe, y1, hh)], TJ, out=(sgn, 0, 0))
        y += tooth
    # paredes perimetrais dos galpões (exceto a frente)
    for Fk in ak.frames_of(c.poly_local):
        if Fk.o.y < 0.5 and abs(Fk.t.y) < 0.05:
            continue
        L2 = Fk.L
        g = c.ground_at(*Fk.P(L2 / 2)[:2])
        ops = []
        n = int(L2 / 6.0)
        for i in range(n):
            ops.append(Op(L2 * (i + 0.5) / n, 2.4, g + 2.2, 2.6, depth=0.2, cols=4, rows=3, frame="estrutura_escura",
                          fill="vidro", sill=True, surround=dict(w=0.1, d=0.03, mat="concreto")))
        wall(main, Fk, (0, zf, L2, Hl + 0.9), TJ, ops, dpart=det)
        sweep(det, [tuple(Fk.P(0)[:2]), tuple(Fk.P(L2)[:2])], Hl + 0.75, "friso", "concreto", closed=False)
    # chaminé (marco das tecelagens) — estimada
    cx, cy = 20.0, 55.0
    main.lathe([(1.6, 0.0), (1.45, 4.0), (1.0, 28.0), (1.15, 28.6), (1.15, 29.4), (0.95, 29.6)], 16, TJ,
               center=(cx, cy, zf), cap_top=True)
    main.box(cx - 2.2, cy - 2.2, zf, cx + 2.2, cy + 2.2, 3.0 - zf if False else 3.0, TJ)

    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 20, cam_el=16, lens=30, dist=120, alvo=(5.0, 25.0, 4.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO + ["chaminé de tijolos: elemento típico, posição estimada"],
                preview=cam, ctx=c, fontes=["contorno OSM w543912605", "foto do usuário (fachada de tijolos)"])
