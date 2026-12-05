"""Taubaté Shopping — OSM w505412781 (área comercial w124616653). Base fotográfica: foto do usuário
(fachada curva com pano de vidro verde, faixa laranja com o nome e pilares revestidos de tijolo).
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "taubate-shopping"
ESTIMADO = [
    "fachadas além da entrada principal (sem foto): painéis lisos",
    "altura do volume (~15 m) e do pano de vidro por proporção na foto",
    "raio da fachada curva ajustado à frente do contorno OSM",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range(step=10.0)
    zf = min(0.0, gmin) - 1.5
    main = Part("shopping_volumes", lod=1)
    det = Part("shopping_detalhes", lod=0)
    H, ze = 15.0, 0.9
    # a frente do contorno OSM é uma poligonal em arco: círculo ajustado aos seus vértices
    cxa, cya, R0 = -0.35, 66.7, 67.07
    arc = lambda x: cya - math.sqrt(R0 * R0 - (x - cxa) ** 2)
    pts = list(c.poly_local)
    i0 = min(range(len(pts)), key=lambda i: (pts[i][0] + 29.1) ** 2 + (pts[i][1] - 6.1) ** 2)
    i1 = min(range(len(pts)), key=lambda i: (pts[i][0] - 28.4) ** 2 + (pts[i][1] - 6.1) ** 2)
    xa_, xb_ = pts[i0][0], pts[i1][0]
    xs = [xa_ + (xb_ - xa_) * i / 20 for i in range(21)]
    front = [(x, arc(x)) for x in xs]
    ring = pts[:i0] + front + pts[i1 + 1:]
    on_arc = lambda p: abs(math.hypot(p.x - cxa, p.y - cya) - R0) < 0.4 and p.y < 12.0
    for F in ak.frames_of(ring):
        if on_arc(F.P(F.L / 2)):
            continue
        wall(main, F, (0, zf, F.L, H), "concreto", [], dpart=det)
        relief(det, F, sbox(0, H - 1.2, F.L, H - 0.9), 0, 0.08, "concreto_branco")
    main.flat(ak.ccw(ring), H, "laje")
    # fachada curva: vidro verde com portas no térreo central + faixa laranja com o nome
    for (x0, y0), (x1, y1) in zip(front[:-1], front[1:]):
        F = Frame((x0, y0), (x1, y1))
        wall(main, F, (0, zf, F.L, ze), "concreto", [], dpart=det)
        ak.curtain_wall(main, det, F, 0.0, F.L, ze, 10.4, "vidro_verde", "metal_cinza", dx=1.45, dz=1.3)
        wall(main, F, (0, 10.4, F.L, H + 0.6), "cal_laranja", [], dpart=det)
        relief(det, F, sbox(0, H + 0.2, F.L, H + 0.6), 0, 0.15, "concreto_branco")
        if abs((x0 + x1) / 2) < 8.0:
            relief(det, F, sbox(0.15, ze, F.L - 0.15, ze + 2.6), 0.0, 0.02, "vidro")
            relief(det, F, sbox(0.0, ze + 2.6, F.L, ze + 2.75), 0.0, 0.1, "metal_cinza")
    main.flat(ak.ccw([(x, y) for x, y in front] + [(xb_ - 0.5, front[-1][1] + 3.0), (xa_ + 0.5, front[0][1] + 3.0)]),
              H + 0.6, "laje")
    # marquise sobre o acesso central
    xm = [x for x in xs if abs(x) <= 9.0]
    for x0, x1 in zip(xm[:-1], xm[1:]):
        y0, y1 = arc(x0), arc(x1)
        Fq = Frame((x0, y0), (x1, y1))
        det.box(0.0, 0.0, ze + 3.6, Fq.L, 3.2, ze + 3.85, "concreto_branco", M=Fq.M(), skip=("s",))
    objs_extra = [ak.text_on_path("shopping_txt", "TAUBATÉ SHOPPING", 1.7, "letreiro_branco", front, 11.9, w=0.02,
                                  depth=0.15)]
    # pilares revestidos de tijolo nas extremidades do arco, com faixas laranja e logotipo "T"
    for x, xi in ((xa_ - 0.5, 0), (xb_ + 0.5, 1)):
        y0 = front[0 if xi == 0 else -1][1] - 1.6
        main.box(x - 3.5, y0, zf, x + 3.5, y0 + 6.0, H + 2.2, "tijolo", skip=("bottom",))
        Fp = Frame((x - 3.5, y0), (x + 3.5, y0))
        for k in range(5):
            z = ze + 1.2 + k * 2.4
            relief(det, Fp, sbox(0.0, z, 7.0, z + 0.7), 0, 0.06, "cal_laranja")
        relief(det, Fp, sbox(1.9, H - 2.2, 5.1, H + 1.4), 0.0, 0.05, "cal_laranja")
        objs_extra.append(ak.text_object(f"logo_T_{xi}", "T", 2.6, "letreiro_branco", Fp, 3.5, 0.05, H - 1.75,
                                         depth=0.15))
    # escadaria de acesso (6 degraus até o piso do térreo)
    yc = arc(0.0)
    for k in range(6):
        det.box(-7.0, yc - 5.4 + k * 0.9, zf, 7.0, yc + 0.3, 0.15 * (k + 1), "concreto")
    objs = [main.to_object(), det.to_object()] + objs_extra
    common.place(objs, c.B)
    cam = dict(cam_az=c.az, cam_el=14, lens=28, dist=95, alvo=(0.0, 20.0, 6.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w505412781", "foto do usuário (entrada principal)"])
