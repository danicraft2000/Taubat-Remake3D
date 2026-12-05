"""Portal do Parque Municipal Vale do Itaim — no limite do parque (OSM w325368108),
no cruzamento da via de acesso com o contorno do parque (R. José de Lima, 450).

Base fotográfica: foto do usuário (portal branco e amarelo com arco central e dois portões).
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, relief
import common

ID = "parque-vale-do-itaim"
W_, Y = "cal_branca", "cal_amarela_itaim"

ESTIMADO = [
    "dimensões do portal (~26 m de largura, ~7,6 m no frontão) por proporção na foto",
    "face posterior (voltada para o parque): igual à frontal",
    "posição: ponto de acesso no limite OSM do parque (o portal em si não está mapeado no OSM)",
]


def build():
    c = common.ctx(ID, az=common.ref(ID)["portal"]["azimute_frente"])
    c.anchor_frame()
    sqr = [(-14, -3), (14, -3), (14, 3), (-14, 3)]
    gmin, gmax = c.ground_range(sqr, step=3.0)
    zf = gmin - 0.8
    main = Part("itaim_volumes", lod=1)
    det = Part("itaim_detalhes", lod=0)
    T = 0.6
    F = Frame((-13.0, 0.0), (13.0, 0.0))
    um = 13.0
    # contorno (u, z) simétrico
    half = [(0.0, 3.55), (0.7, 3.55), (0.7, 3.15), (3.0, 3.15), (3.0, 3.75), (5.0, 3.75), (5.0, 4.75), (9.75, 4.75),
            (9.75, 5.65)]
    ped = []
    for i in range(13):
        s = i / 12
        f = math.sin(math.pi / 2 * s) ** 1.6
        ped.append((9.75 + (um - 9.75) * s, 5.65 + (7.45 - 5.65) * f))
    top = half + ped[1:] + [(26 - u, z) for u, z in reversed(ped[:-1])] + [(26 - u, z) for u, z in reversed(half)]
    outline = [(0.0, zf), (26.0, zf)] + list(reversed(top))
    outline = [(26.0 - u, z) if False else (u, z) for u, z in outline]
    poly = Polygon([(0.0, zf), (26.0, zf)] + [(u, z) for u, z in reversed(top)])
    if not poly.is_valid:
        poly = poly.buffer(0)
    arco = Op(um, 4.2, 0.0, 3.1, kind="furo", arch="semi", segs=16, sill=False,
              surround=dict(w=0.38, d=0.08, mat=Y))
    portoes = [Op(u, 2.5, 0.0, 2.2, kind="furo", arch="semi", segs=14, sill=False, surround=dict(w=0.32, d=0.07, mat=Y))
               for u in (7.4, 18.6)]
    ops = [arco] + portoes
    holes = None
    for o in ops:
        holes = o.shape if holes is None else holes.union(o.shape)
    relief(main, F, poly.difference(holes), -T, 0.0, W_, front=True, back=True, sides=True)
    for face_w, Ff in ((0.0, F), (-T, Frame(tuple(F.P(26.0, -T)[:2]), tuple(F.P(0.0, -T)[:2])))):
        mirror = face_w != 0.0
        for o in ops:
            uo = (o.u0 + o.u1) / 2
            ob = Op(26.0 - uo if mirror else uo, o.u1 - o.u0, o.z0, o.z1 - o.z0, kind="furo", arch="semi", segs=o.segs,
                    sill=False, surround=o.surround)
            ak.deco_opening(det, Ff, ob, W_)
        # embasamento, pilastras e coroamento amarelos
        relief(main, Ff, sbox(0, zf, 26.0, 0.8).difference(holes if not mirror else _mirror(holes)), 0, 0.06, Y)
        for u in (0.35, 5.0, 9.75, 16.25, 21.0, 25.65):
            ub = 26.0 - u if mirror else u
            ztop = max(z for uu, z in top if abs(uu - u) < 0.75) if True else 4.0
            relief(main, Ff, sbox(ub - 0.35, 0.0, ub + 0.35, ztop - 0.05), 0, 0.1, Y)
        line = LineString([(26.0 - u, z) if mirror else (u, z) for u, z in top])
        relief(main, Ff, line.buffer(0.16, cap_style=2, join_style=2).intersection(poly.buffer(0.2)), 0, 0.14, Y)
    # medalhão no frontão e remate
    relief(det, F, Polygon([(um + 0.55 * math.cos(2 * math.pi * k / 20), 6.45 + 0.35 * math.sin(2 * math.pi * k / 20))
                            for k in range(20)]).exterior.buffer(0.07), 0, 0.08, Y)
    for s in (-1, 1):
        relief(det, F, LineString([(um + s * 0.6, 6.45), (um + s * 1.4, 6.2), (um + s * 1.9, 6.0)]).buffer(0.06), 0, 0.06, Y)
    # portões de ferro nos arcos laterais
    for o in portoes:
        ak.grade(det, F, o.shape, -T / 2, "ferro_verde", spacing=0.16)
    # letreiro (texto verde à direita do arco)
    objs_extra = [
        ak.text_object("itaim_txt1", "Parque Municipal", 0.2, "letreiro_verde", F, 16.0, 0.02, 4.42, depth=0.02,
                       align="LEFT"),
        ak.text_object("itaim_txt2", "VALE DO ITAIM", 0.3, "letreiro_verde", F, 16.0, 0.02, 3.98, depth=0.03,
                       align="LEFT"),
    ]
    objs = [main.to_object(), det.to_object()] + objs_extra
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 8, cam_el=6, lens=30, dist=30, alvo=(0.0, 0.0, 3.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                posicao={"tipo": "portal"},
                fontes=["limite do parque OSM w325368108 + via de acesso", "foto do usuário (portal)"])


def _mirror(g):
    from shapely import affinity
    return affinity.scale(g, xfact=-1, yfact=1, origin=(13.0, 0.0))
