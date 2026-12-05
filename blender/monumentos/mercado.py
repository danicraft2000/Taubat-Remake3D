"""Mercado Municipal de Taubaté — OSM w472390109 (building=roof), Praça Dr. Paula de Toledo.

Base fotográfica: duas fotos do usuário — fachada art déco com letreiro "MERCADO MUNICIPAL"
e a grande cobertura metálica azul escalonada sobre as bancas.
Contorno OSM (7.217 m², ~138 x 76 m) usado integralmente para a cobertura; o bloco art déco
ocupa a frente voltada para a praça. O terreno varia ~7 m sob a planta: blocos e pilares seguem o DEM.
"""
import math

import numpy as np
from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "mercado-municipal"
CR = "cal_creme"

ESTIMADO = [
    "posição do bloco art déco ao longo da frente da praça (centro do letreiro no meio da frente OSM)",
    "alturas da cobertura (11 a 15,5 m) e sentido do escalonamento: estimados a partir da foto",
    "fachadas para as ruas laterais e fundos (sem foto)",
    "bancas internas: disposição ilustrativa",
]


def build():
    c = common.ctx(ID)
    P = Polygon(c.poly_local)
    main = Part("mercado_volumes", lod=1)
    det = Part("mercado_detalhes", lod=0)
    objs_extra = []

    # ------------------------------------------------------------- bloco art déco (frente)
    xa, xb = -50.0, 68.8
    dep = 12.0
    xcen = (xa + xb) / 2
    blocks = [(xa, xcen - 6.8), (xcen - 6.8, xcen + 6.8), (xcen + 6.8, xb)]
    for bi, (x0, x1) in enumerate(blocks):
        g = min(c.ground_at((x0 + x1) / 2, 0.0), c.ground_at(x0, 0.0), c.ground_at(x1, 0.0))
        zf = g - 1.5
        central = bi == 1
        Ht = g + (8.7 if central else 6.3)
        F = Frame((x0, 0.0), (x1, 0.0))
        L = F.L
        ops = []
        if central:
            ops.append(Op(L / 2, 5.2, g, 3.7, kind="vazio", depth=6.0, sill=False,
                          surround=dict(w=0.35, d=0.12, mat="cal_gelo")))
            ops += [Op(L / 2 + s * 4.0, 1.2, g + 4.3, 1.1, depth=0.2, cols=3, rows=1, sill=True,
                       surround=dict(w=0.12, d=0.05, mat="cal_gelo")) for s in (-1, 1)]
        else:
            n = int(L / 4.6)
            for i in range(n):
                u = L * (i + 0.5) / n
                ops.append(Op(u, 3.3, g, 3.05, kind="enrolar", depth=0.2, sill=False))
        wall(main, F, (0, zf, L, Ht), CR, ops, dpart=det)
        # parapeito com arcadas cegas (art déco) e faixas
        nb = max(1, int(L / 4.6))
        for i in range(nb):
            u = L * (i + 0.5) / nb
            if central:
                break
            sh = Polygon(ak.opening_shape(u - 1.9, u + 1.9, g + 4.25, g + 4.75, "segment", 0.75, 12))
            relief(det, F, sh.buffer(0.12, join_style=2).difference(sh), 0, 0.07, "cal_gelo")
            relief(det, F, sh, -0.06, -0.06, CR, sides=False)
        relief(main, F, sbox(0, Ht - 0.35, L, Ht), 0, 0.18, "cal_gelo")
        relief(det, F, sbox(0, g + 3.9, L, g + 4.1), 0, 0.1, "cal_gelo")
        if central:
            # frontão escalonado com o letreiro
            relief(main, F, sbox(0.5, Ht - 1.9, L - 0.5, Ht - 0.35), 0, 0.12, CR)
            for s in (-1, 1):
                for k in range(3):
                    uu = L / 2 + s * (L / 2 - 0.4 - k * 0.45)
                    relief(det, F, sbox(uu - 0.18, g + 3.9, uu + 0.18, Ht + 0.4 - k * 0.35), 0, 0.22 + 0.06 * k, "cal_gelo")
            objs_extra.append(ak.text_object("letreiro_mercado", "MERCADO MUNICIPAL", 0.78, "letreiro_dourado", F, L / 2,
                                             0.13, Ht - 1.55, depth=0.06, font="dejavu/DejaVuSans-Bold.ttf"))
            det.box(L / 2 - 0.8, 0, Ht - 0.35, L / 2 + 0.8, 0.25, Ht + 0.55, "cal_gelo", M=F.M(), skip=("s",))
        # marquise metálica contínua
        if not central:
            Mf = F.M()
            for i in range(int(L / 2.3) + 1):
                u = min(L - 0.05, 0.05 + i * 2.3)
                det.beam(F.P(u, 0.0, g + 3.55), F.P(u, 1.9, g + 3.25), 0.06, 0.08, "estrutura_escura")
            main.face([F.P(0, 0.0, g + 3.6), F.P(L, 0.0, g + 3.6), F.P(L, 2.0, g + 3.3), F.P(0, 2.0, g + 3.3)],
                      "telha_metal", out=(0, 0, 1))
            main.face([F.P(0, 0.0, g + 3.52), F.P(L, 0.0, g + 3.52), F.P(L, 2.0, g + 3.22), F.P(0, 2.0, g + 3.22)],
                      "estrutura_escura", out=(0, 0, -1))
            main.face([F.P(0, 2.0, g + 3.15), F.P(L, 2.0, g + 3.15), F.P(L, 2.0, g + 3.33), F.P(0, 2.0, g + 3.33)],
                      "estrutura_escura", out=F.n)
        # fundos e cabeceiras do bloco
        Fb = Frame((x1, dep), (x0, dep))
        wall(main, Fb, (0, zf, L, Ht), CR, [], dpart=det)
        main.face([(x0, 0, Ht), (x1, 0, Ht), (x1, dep, Ht), (x0, dep, Ht)], "laje", out=(0, 0, 1))
        for xe, sgn in ((x0, -1), (x1, 1)):
            main.face([(xe, 0, zf), (xe, dep, zf), (xe, dep, Ht), (xe, 0, Ht)], CR, out=(sgn, 0, 0))

    # ------------------------------------------------------------- cobertura metálica escalonada
    R = P.difference(sbox(-200, -200, 200, dep - 0.5))
    xs = [-70.0, -36.0, -2.0, 33.0, 70.0]
    tops = [15.5, 14.0, 12.5, 11.0]
    fasc = 3.2
    for i in range(4):
        S = R.intersection(sbox(xs[i], -10, xs[i + 1], 120))
        for pg in ak.polys_of(S):
            if pg.area < 30:
                continue
            ctd = pg.centroid
            g = c.ground_at(ctd.x, ctd.y)
            zt = g + tops[i]
            zb = zt - fasc
            ring = ak.ring_pts(pg.exterior)
            main.prism(ring, zb, zt, "telha_metal_azul", mat_top="telha_metal", top=True, bottom=True,
                       mat_bot="estrutura_escura")
            # pilares em "árvore" numa malha de 12 m
            x0, y0, x1, y1 = pg.bounds
            inner = pg.buffer(-3.0)
            for x in np.arange(x0 + 6, x1, 12.0):
                for y in np.arange(y0 + 6, y1, 12.0):
                    from shapely.geometry import Point
                    if not inner.contains(Point(x, y)):
                        continue
                    gz = c.ground_at(x, y)
                    det.cylinder((x, y, gz - 0.5), 0.28, zb - gz - 2.4, "estrutura_escura", segs=10)
                    main.cylinder((x, y, gz - 0.5), 0.3, 0.5 + 0.6, "concreto", segs=8)
                    for a in (0, math.pi / 2, math.pi, 1.5 * math.pi):
                        det.strut((x, y, zb - 2.9), (x + 3.6 * math.cos(a), y + 3.6 * math.sin(a), zb), 0.14,
                                  "estrutura_escura", segs=6)
            # treliças sob a cobertura (direção x)
            for y in np.arange(y0 + 3, y1, 6.0):
                seg = LineString([(x0 - 1, y), (x1 + 1, y)]).intersection(pg.buffer(-0.5))
                for ln in getattr(seg, "geoms", [seg]):
                    if ln.is_empty or ln.length < 3:
                        continue
                    (ax_, ay_), (bx_, by_) = list(ln.coords)[0], list(ln.coords)[-1]
                    det.beam((ax_, ay_, zb - 0.45), (bx_, by_, zb - 0.45), 0.12, 0.3, "estrutura_escura")
    # degraus entre níveis (faixas verticais entre segmentos)
    # bancas (ilustrativas) sob a cobertura
    rng = np.random.default_rng(3)
    lonas = ["lona_verde", "lona_azul", "lona_laranja", "lona_branca"]
    for x in np.arange(-48, 66, 7.0):
        for y in (dep + 6.0, dep + 14.0):
            from shapely.geometry import Point
            if not R.buffer(-2).contains(Point(x, y)):
                continue
            gz = c.ground_at(x, y)
            det.box(x - 2.6, y - 1.4, gz, x + 2.6, y + 1.4, gz + 1.0, "madeira")
            lona = lonas[int(rng.integers(0, 4))]
            det.box(x - 2.9, y - 1.8, gz + 2.3, x + 2.9, y + 1.8, gz + 2.38, lona)
            for sx in (-2.7, 2.7):
                for sy in (-1.6, 1.6):
                    det.cylinder((x + sx, y + sy, gz), 0.04, 2.3, "metal_cinza", segs=6, cap=False)

    objs = [main.to_object(), det.to_object()] + objs_extra
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 25, cam_el=14, lens=28, dist=120, alvo=(10.0, 20.0, 6.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w472390109", "fotos do usuário (fachada art déco; cobertura azul)"])
