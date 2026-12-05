"""Prefeitura Municipal de Taubaté (Palácio Bom Conselho) — Av. Tiradentes, 520. POSIÇÃO PROVISÓRIA.

Contorno real (Google Open Buildings via Overture, 754 m²) sem nome no OSM, associado ao endereço do
registro POI. Base fotográfica: foto do usuário (sobrado colonial branco e azul com varanda superior).
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "prefeitura"
B, A = "cal_branca", "cal_azul"
ESTIMADO = [
    "POSIÇÃO PROVISÓRIA (contorno sem nome no OSM associado ao endereço Av. Tiradentes, 520)",
    "alas posteriores e fachadas laterais (sem foto): mesma linguagem da fachada fotografada",
    "alturas (térreo 4,2 m; superior 3,8 m) e telhado de quatro águas estimados",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.0
    main = Part("prefeitura_volumes", lod=1)
    det = Part("prefeitura_detalhes", lod=0)
    poly = c.poly_local
    H1, H2 = 4.2, 8.0
    X = 16.1
    win = lambda u, z: Op(u, 1.15, z, 2.0, depth=0.25, cols=2, rows=3, frame="madeira_azul",
                          surround=dict(w=0.14, d=0.05, mat=A), sill=True)
    # fachada principal com varanda no pavimento superior (recuada 2,4 m)
    F = Frame((-X, 0.0), (X, 0.0))
    L = F.L
    nb = 9
    bw = L / nb
    ops = []
    for i in range(nb):
        u = bw * (i + 0.5)
        if i == nb // 2:
            ops.append(Op(u, 1.8, 0.0, 3.0, kind="porta", arch="segment", rise=0.3, depth=0.3, fill="madeira_azul",
                          frame="madeira_azul", sill=False, surround=dict(w=0.18, d=0.05, mat=A)))
        else:
            ops.append(win(u, 0.95))
    wall(main, F, (0, zf, L, H1), B, ops, dpart=det)
    for i in range(nb + 1):
        u = min(max(bw * i, 0.25), L - 0.25)
        relief(main, F, sbox(u - 0.25, 0.0, u + 0.25, H1 - 0.2), 0, 0.12, A)
    relief(det, F, sbox(0, zf, L, 0.6), 0, 0.06, A)
    # varanda: laje, parede recuada, pilares e balaustrada
    dv = 2.4
    main.box(-X, 0.0, H1 - 0.2, X, dv + 0.2, H1 + 0.05, B)
    sweep(det, [(-X, 0.0), (X, 0.0)], H1 - 0.35, "friso", A, closed=False)
    Fv = Frame((-X, dv), (X, dv))
    ops = [Op(bw * (i + 0.5), 1.25, H1 + 0.05, 2.6, kind="porta", depth=0.2, fill="vidro", frame="madeira_azul", cols=2,
              rows=3, sill=False, surround=dict(w=0.12, d=0.04, mat=A)) for i in range(nb)]
    wall(main, Fv, (0, H1, L, H2), B, ops, dpart=det)
    main.box(-X, 0.0, H2 - 0.5, X, dv, H2, B)  # arquitrave e forro da varanda
    for i in range(nb + 1):
        u = min(max(bw * i, 0.3), L - 0.3)
        p = F.P(u, -0.3, H1 + 0.05)
        det.box(p.x - 0.2, p.y - 0.2, p.z, p.x + 0.2, p.y + 0.2, H2 - 0.5, A)
        det.box(p.x - 0.27, p.y - 0.27, H2 - 0.75, p.x + 0.27, p.y + 0.27, H2 - 0.5, B)
        det.box(p.x - 0.27, p.y - 0.27, p.z, p.x + 0.27, p.y + 0.27, p.z + 0.2, B)
    for i in range(nb):
        ak.railing(det, F, bw * i + 0.45, bw * (i + 1) - 0.45, -0.3, H1 + 0.05, 0.95, B, kind="balaustre")
    # demais fachadas (planta OSM em "H")
    for Fk in ak.frames_of(poly):
        mid = Fk.P(Fk.L / 2)
        if mid.y < 0.3 and Fk.t.x > 0.9:
            continue
        ops = []
        n = max(1, int(Fk.L / 3.4))
        for i in range(n):
            u = Fk.L * (i + 0.5) / n
            ops.append(win(u, 0.95))
            if not (abs(Fk.t.y) > 0.9 and min(Fk.P(u).y, 99) < dv + 0.6):
                ops.append(win(u, H1 + 0.9))
        wall(main, Fk, (0, zf, Fk.L, H2), B, ops, dpart=det)
        relief(det, Fk, sbox(0, zf, Fk.L, 0.6), 0, 0.06, A)
        relief(det, Fk, sbox(0, H1 - 0.3, Fk.L, H1 - 0.1), 0, 0.08, A)
    sweep(det, ak.ccw(poly), H2 - 0.5, "friso", B)
    # telhados de quatro águas: ala frontal, ala posterior e ligação
    ak.hip_roof_rect(main, 0.0, 4.95, 2 * X, 9.9, 0.0, H2, 30, "telha", overhang=0.7, soffit="madeira_branca")
    ak.hip_roof_rect(main, 0.0, 20.95, 2 * X, 12.1, 0.0, H2, 30, "telha", overhang=0.7, soffit="madeira_branca")
    ak.hip_roof_rect(main, 1.65, 12.4, 9.1, 5.0, 0.0, H2 - 0.6, 30, "telha", overhang=0.5, soffit="madeira_branca")
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 35, cam_el=10, lens=28, dist=45, alvo=(0.0, 6.0, 4.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno de edifício (Google Open Buildings/Overture) junto ao endereço do POI",
                        "foto do usuário (fachada)"])
