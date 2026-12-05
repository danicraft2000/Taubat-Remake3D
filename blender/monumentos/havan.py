"""Havan Taubaté — OSM w479940216. Base fotográfica: foto do usuário (fachada neoclássica branca
com frontão "HAVAN" e colunata). Loja de volume único; frente regularizada (o recuo do OSM é preenchido).
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "havan"
B = "cal_branca"
ESTIMADO = [
    "laterais e fundos (sem foto): painéis lisos de loja de grande porte",
    "frente regularizada em linha reta (o contorno OSM tem um recuo central)",
    "alturas (colunata ~9 m, frontão ~14,5 m) por proporção na foto; painéis publicitários genéricos",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.2
    main = Part("havan_volumes", lod=1)
    det = Part("havan_detalhes", lod=0)
    xa, xb = -23.7, 29.2
    fill = Polygon([(xa, 0.0), (xb, 0.0), (xb, 4.1), (14.5, 9.5), (0.1, 7.5)])
    P = Polygon(c.poly_local).union(fill).buffer(0)
    poly = ak.ccw(ak.ring_pts(ak.polys_of(P)[0].exterior))
    H = 10.5
    for F in ak.frames_of(poly):
        if abs(F.o.y) < 0.3 and F.t.x > 0.9:
            continue
        wall(main, F, (0, zf, F.L, H), "concreto_branco", [], dpart=det)
    main.flat(poly, H, "laje")
    F = Frame((xa, 0.0), (xb, 0.0))
    L = F.L
    um = L / 2
    ops = [Op(um + k * 3.6, 3.0, 0.0, 3.2, kind="porta", fill="vidro", frame="metal_cinza", depth=0.2, cols=2, rows=1,
              sill=False) for k in (-1, 0, 1)]
    ops += [Op(um + s * k, 3.2, 0.6, 2.6, fill="vidro", frame="metal_cinza", depth=0.15, cols=2, rows=1, sill=False)
            for s in (-1, 1) for k in (9.0, 13.5, 18.0)]
    wall(main, F, (0, zf, L, H), B, ops, dpart=det)
    # colunata (pórtico) com entablamento
    Wp = 4.2
    ncol = 14
    for i in range(ncol):
        u = 0.9 + (L - 1.8) * i / (ncol - 1)
        p = F.P(u, Wp - 0.6, 0.0)
        ak.column(det, (p.x, p.y, p.z), 9.0, 0.42, B, segs=14)
    main.box(0.2, 0.0, 9.0, L - 0.2, Wp, H, B, M=F.M(), skip=("s",))
    sweep(det, [tuple(F.P(0.2, Wp)[:2]), tuple(F.P(L - 0.2, Wp)[:2])], H - 0.1, "cornija_pequena", B, closed=False)
    relief(main, F, sbox(0.2, H, L - 0.2, H + 0.9), -0.3, Wp - 0.2, B, front=True, back=False)
    # frontão central
    tri = Polygon([(um - 10.0, H + 0.9), (um + 10.0, H + 0.9), (um, H + 4.3)])
    relief(main, F, tri, 0.0, Wp, B, back=True)
    main.box(0.0, 0.0, zf, L, Wp + 0.4, 0.05, "concreto_branco", M=F.M(), skip=("s",))  # piso do pórtico
    relief(det, F, LineString([(um - 10.3, H + 0.85), (um, H + 4.5), (um + 10.3, H + 0.85)]).buffer(0.25, cap_style=2,
                                                                                                    join_style=2),
           Wp - 0.1, Wp + 0.25, B)
    relief(det, F, sbox(um - 10.3, H + 0.75, um + 10.3, H + 1.05), Wp - 0.1, Wp + 0.25, B)
    objs_extra = [ak.text_object("havan_txt", "HAVAN", 1.7, "letreiro_azul", F, um, Wp + 0.02, H + 1.25, depth=0.14)]
    # painéis publicitários entre colunas (genéricos)
    for k, mat in ((-14.0, "lona_verde"), (-6.5, "lona_azul"), (6.5, "lona_azul"), (14.0, "lona_verde")):
        relief(det, F, sbox(um + k - 1.6, 3.6, um + k + 1.6, 7.6), 0.0, 0.05, mat)
    objs = [main.to_object(), det.to_object()] + objs_extra
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 10, cam_el=8, lens=28, dist=70, alvo=(2.0, 5.0, 6.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w479940216", "foto do usuário (fachada)"])
