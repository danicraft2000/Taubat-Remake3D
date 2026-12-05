"""Via Vale Garden Shopping — contorno de edifício (Overture/OSM) do shopping na Av. Dom Pedro I.

Base fotográfica: foto do usuário (entrada com marquise branca em dois níveis sobre pilares, jardineira
com plantas, pavimento superior envidraçado recuado, letreiro "VIA VALE" e letras vermelhas "♥TAUBATÉ"
no gramado em frente). Terreno desce ~10 m para os fundos: as paredes descem até a cota do terreno.
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "via-vale-garden-shopping"
BR = "concreto_branco"

ESTIMADO = [
    "fachadas além da entrada fotografada: painéis lisos de concreto (sem foto)",
    "altura do volume principal (~19 m na frente) e da marquise (6,5–9,5 m) por proporção na foto",
    "posição da entrada no ponto do registro do shopping; letras '♥TAUBATÉ' ~13 m à frente, no gramado",
]


def build():
    c = common.ctx(ID)
    gmin, gmax = c.ground_range(step=10.0)
    zf = min(0.0, gmin) - 1.5
    main = Part("viavale_volumes", lod=1)
    det = Part("viavale_detalhes", lod=0)
    ring = ak.ccw(c.poly_local)
    H = 19.0
    xe = max(-55.0, min(30.0, c.local_of(0.0, 0.0)[0]))  # entrada centrada na âncora
    W2 = 25.0
    for F in ak.frames_of(ring):
        mid = F.P(F.L / 2)
        if mid.y < 0.5 and abs(F.t.y) < 0.05:
            continue  # fachada frontal: tratada abaixo
        wall(main, F, (0, zf, F.L, H), "concreto", [], dpart=det)
        for z in (6.0, 12.5):
            relief(det, F, sbox(0, z, F.L, z + 0.25), 0, 0.06, BR)
        relief(det, F, sbox(0, H - 0.6, F.L, H), 0, 0.1, BR)
    main.flat(ring, H, "laje")
    # fachada frontal (y = 0): trechos laterais em concreto + bloco de entrada
    front = [p for p in ring if abs(p[1]) < 0.5]
    xa, xb = min(p[0] for p in front), max(p[0] for p in front)
    Ff = Frame((xa, 0.0), (xb, 0.0))
    ue0, ue1 = xe - W2 - xa, xe + W2 - xa
    wall(main, Ff, (0, zf, ue0, H), "concreto", [], dpart=det)
    wall(main, Ff, (ue1, zf, Ff.L, H), "concreto", [], dpart=det)
    for z in (6.0, 12.5):
        relief(det, Ff, sbox(0, z, ue0, z + 0.25), 0, 0.06, BR)
        relief(det, Ff, sbox(ue1, z, Ff.L, z + 0.25), 0, 0.06, BR)
    # térreo da entrada: vitrines, portas e trecho em cerâmica terracota
    ops = []
    for k in range(10):
        u = ue0 + 2.5 + k * 3.0
        ops.append(Op(u, 2.6, 0.0, 3.6 if k in (2, 3) else 3.2, kind="porta" if k in (2, 3) else "janela", depth=0.15,
                      fill="vidro", frame="metal_cinza", cols=2, rows=2, sill=False))
    wall(main, Ff, (ue0, zf, ue1, 6.5), BR, ops, dpart=det)
    wall(main, Ff, (ue0, 6.5, ue1, H), "concreto", [], dpart=det)
    relief(det, Ff, sbox(ue0, H - 0.6, ue1, H), 0, 0.1, BR)
    relief(det, Ff, sbox(ue0 + 31.0, 0.0, ue1 - 4.5, 5.6), 0, 0.05, "tijolo")
    relief(det, Ff, sbox(ue1 - 4.0, 2.6, ue1 - 0.6, 5.0), 0, 0.03, "vidro")
    # marquise inferior (faixa branca espessa) sobre pilares quadrados, com jardineira
    dm = 9.0
    main.box(ue0, 0.0, 6.5, ue1, dm, 9.4, BR, M=Ff.M(), skip=("s",))
    for k in range(7):
        u = ue0 + 2.0 + (ue1 - ue0 - 4.0) * k / 6
        g = c.ground_at(*Ff.P(u, dm - 0.6)[:2])
        det.box(u - 0.35, dm - 0.95, g - 0.5, u + 0.35, dm - 0.25, 6.5, BR, M=Ff.M())
    import random
    rnd = random.Random(7)
    for k in range(60):
        u = ue0 + 0.8 + (ue1 - ue0 - 1.6) * k / 59
        h = rnd.uniform(0.5, 1.1)
        p = Ff.P(u, dm - 0.7, 9.4)
        det.lathe([(0.32, 0.0), (0.05, h)], 5, "grama", center=(p.x, p.y, p.z), smooth=False, phase=rnd.random())
    # pavimento superior envidraçado recuado e laje de cobertura em balanço
    zg0, zg1 = 9.4, 13.4
    Fg = Frame(tuple(Ff.P(ue0 + 1.0, 3.0)[:2]), tuple(Ff.P(ue1 - 1.0, 3.0)[:2]))
    ak.curtain_wall(main, det, Fg, 0.0, Fg.L, zg0, zg1, "vidro", "metal_branco", dx=2.2, dz=4.0)
    main.box(ue0 + 1.0, 0.0, zg0, ue1 - 1.0, 3.0, zg1, BR, M=Ff.M(), skip=("s", "n", "top", "bottom"))
    main.box(ue0 - 0.5, 0.0, zg1, ue1 + 0.5, dm - 0.5, zg1 + 0.7, BR, M=Ff.M(), skip=("s",))
    for k in range(6):
        u = ue0 + 1.5 + (ue1 - ue0 - 3.0) * k / 5
        det.box(u - 0.09, dm - 1.4, zg0, u + 0.09, dm - 1.2, zg1, "metal_branco", M=Ff.M())
    # letreiro "VIA VALE" no volume branco à direita da entrada
    det.box(ue1 + 0.5, 0.0, 5.2, ue1 + 9.5, 1.2, 9.4, BR, M=Ff.M(), skip=("s",))
    Fl = Frame(tuple(Ff.P(ue1 + 0.5, 1.2)[:2]), tuple(Ff.P(ue1 + 9.5, 1.2)[:2]))
    txt = [ak.text_object("viavale_txt", "VIA VALE", 1.2, "letreiro_vermelho", Fl, 4.5, 0.0, 6.6, depth=0.12)]
    # gramado com as letras "♥TAUBATÉ" (vermelhas, ~2,3 m de altura)
    yl = -13.0
    gl = c.ground_at(xe - 2.0, yl)
    Ft = Frame((xe - 20.0, yl), (xe + 16.0, yl))
    txt.append(ak.text_object("viavale_taubate", "♥TAUBATÉ", 2.6, "letreiro_vermelho", Ft, 18.0, -0.25, gl,
                              depth=0.5))
    c.draped(det, xe - 22.0, yl - 3.0, xe + 18.0, yl + 1.5, 0.05, "grama", zf, step=5.0, side_mat="concreto")
    objs = [main.to_object(), det.to_object()] + txt
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 12, cam_el=9, lens=28, dist=85, alvo=(xe, 4.0, 7.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno de edifício do shopping (Overture/OSM)", "foto do usuário (entrada principal)"])
