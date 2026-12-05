"""TV Vanguarda — estação transmissora no Alto São Pedro. OSM w471255082 (a torre, nó n8907256655,
é gerada em torres.py na posição do nó).

Base fotográfica: foto do usuário (muro branco com portão escuro; bloco escuro com o letreiro
"VANGUARDA" na base da torre; plataforma com guarda-corpo e antena parabólica).
"""
import math

from mathutils import Matrix
from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief
import common

ID = "tv-vanguarda"
ESC = "estrutura_escura"
ESTIMADO = [
    "edifício da emissora (2 pavimentos, ~7 m) na parte posterior do contorno OSM: sem foto",
    "muro frontal (~3,2 m acima do ponto mais alto) no alinhamento do contorno; portão à esquerda (pela foto)",
    "bloco escuro do letreiro centrado na base da torre; dimensões e antena parabólica por proporção na foto",
]


def build():
    c = common.ctx(ID)
    gmin, gmax = c.ground_range()
    zf = min(0.0, gmin) - 1.0
    main = Part("vanguarda_volumes", lod=1)
    det = Part("vanguarda_detalhes", lod=0)
    tw = [t for t in common.landmarks()["torres_alto_sao_pedro"]["torres"] if t["osm"]["id"] == 8907256655][0]
    tx, ty = c.local_of(tw["coordenadas"]["local_x_m"] - c.ax, tw["coordenadas"]["local_y_m"] - c.ay)
    # edifício (parte posterior do contorno)
    P = Polygon(c.poly_local)
    yb0 = ty + 4.5
    Bp = P.intersection(sbox(-60, yb0, 60, 60))
    ring = ak.ccw(ak.ring_pts(ak.polys_of(Bp)[0].exterior))
    gb = max(c.ground_at(x, y) for x, y in ring)
    Hb = gb + 7.0
    ak.generic_walls(main, det, ring, zf, Hb, "cal_branca", win=(1.6, 1.4, 1.0 + gb, "metal_cinza"), floors=2, fh=3.3,
                     spacing=3.6)
    main.flat(ring, Hb, "laje")
    for F in ak.frames_of(ring):
        ak.railing(det, F, 0.0, F.L, 0.0, Hb, 0.6, "cal_branca", kind="alvenaria")
    # pátio da torre
    c.draped(det, -8.6, 0.25, 12.7, yb0, 0.05, "concreto", zf, step=4.0)
    # muro frontal (topo nivelado), com a extremidade junto ao portão em rampa
    g0 = max(c.ground_at(x, 0.0) for x in (-8.7, 0.0, 6.0, 12.8))
    zt = g0 + 3.2
    Fm = Frame((-8.7, 0.0), (12.8, 0.0))
    ak.free_wall(main, Fm, [(0, zf), (Fm.L, zf), (Fm.L, zt), (2.4, zt), (0.0, zt - 1.3)], 0.25, "cal_branca")
    relief(det, Fm, sbox(0, zf, Fm.L, c.ground_at(2.0, 0.0) + 0.35), 0, 0.03, "cal_cinza")
    # portão de correr escuro e trecho de muro à esquerda
    Fg = Frame((-12.6, 0.0), (-8.9, 0.0))
    gg = c.ground_at(-10.7, 0.0)
    ak.free_wall(det, Fg, [(0.05, gg - 0.3), (Fg.L - 0.05, gg - 0.3), (Fg.L - 0.05, gg + 3.0), (0.05, gg + 3.0)], 0.08,
                 ESC)
    Fl = Frame((-16.5, 0.0), (-12.6, 0.0))
    ak.free_wall(main, Fl, [(0, zf), (Fl.L, zf), (Fl.L, gg + 3.3), (0, gg + 3.3)], 0.3, "cal_branca")
    # bloco escuro do letreiro na base da torre, plataforma e antena
    zb_top = zt + 3.4
    x0, x1, y0, y1 = tx - 4.9, tx + 4.9, 1.2, ty + 3.2
    main.box(x0, y0, zf, x1, y1, zb_top, ESC)
    Fs = Frame((x0, y0), (x1, y0))
    txt = ak.text_object("vanguarda_txt", "VANGUARDA", 1.05, "aco", Fs, Fs.L / 2, 0.0, zt + 0.75, depth=0.12)
    relief(det, Fs, sbox(0.3, zt + 0.45, Fs.L - 0.3, zt + 0.55), 0, 0.03, "metal_cinza")
    det.box(x0 - 0.4, y0 - 0.4, zb_top, x1 + 0.4, y1 + 0.4, zb_top + 0.12, "aco_galvanizado")
    for F in ak.frames_of([(x0 - 0.4, y0 - 0.4), (x1 + 0.4, y0 - 0.4), (x1 + 0.4, y1 + 0.4), (x0 - 0.4, y1 + 0.4)]):
        ak.railing(det, F, 0.1, F.L - 0.1, -0.05, zb_top + 0.12, 1.1, "aco_galvanizado", kind="grade", spacing=0.9)
    # escada marinheiro na lateral esquerda
    for s in (-0.25, 0.25):
        det.box(x0 - 0.12, y0 + 1.5 + s - 0.03, c.ground_at(x0, y0 + 1.5), x0 - 0.06, y0 + 1.5 + s + 0.03, zb_top + 1.1,
                "aco_galvanizado")
    for k in range(int((zb_top - gb) / 0.3)):
        z = c.ground_at(x0, y0 + 1.5) + 0.3 * (k + 1)
        det.box(x0 - 0.12, y0 + 1.22, z, x0 - 0.06, y0 + 1.78, z + 0.04, "aco_galvanizado")
    # antena parabólica (inclinada para o horizonte)
    dish = Matrix.Translation((tx + 2.2, y0 + 2.0, zb_top + 1.8)) @ Matrix.Rotation(math.radians(60), 4, "X")
    det.lathe([(0.0, 0.0), (0.6, 0.06), (1.1, 0.22), (1.45, 0.42)], 20, "metal_branco", M=dish, cap_top=False)
    det.lathe([(1.44, 0.4), (0.0, 0.0)], 20, "metal_cinza", M=dish @ Matrix.Translation((0, 0, -0.03)))
    det.cylinder((tx + 2.2, y0 + 2.5, zb_top + 0.12), 0.12, 1.4, "aco_galvanizado", segs=8)
    det.strut((tx + 2.2, y0 + 2.0, zb_top + 1.8), (tx + 2.2, y0 + 2.0 - 0.9, zb_top + 1.8 + 0.5), 0.03, "aco", segs=4)
    # piso intertravado do estacionamento em frente ao muro
    c.draped(det, -16.5, -6.5, 12.8, -0.15, 0.04, "piso_intertravado", zf, step=4.0)
    objs = [main.to_object(), det.to_object(), txt]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 15, cam_el=8, lens=30, dist=38, alvo=(0.0, 4.0, 5.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w471255082", "torre OSM n8907256655", "foto do usuário (muro e letreiro)"])
