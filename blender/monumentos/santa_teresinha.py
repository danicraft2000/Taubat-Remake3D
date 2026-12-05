"""Santuário de Santa Teresinha (neogótico) — OSM w472390099, de frente para a Praça Santa Terezinha.

Base fotográfica: foto do usuário (fachada e lateral esquerda). Planta: retângulo de 11,7 x 46,5 m
inscrito no contorno OSM (a aresta frontal do OSM é oblíqua; regularizada).
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep, pinnacle, buttress, wimperg
import common

ID = "santuario-santa-teresinha"
C = "cal_marfim"

ESTIMADO = [
    "lateral direita e fundos (sem foto): repetição da lateral esquerda fotografada",
    "alturas (naves 8,5/14 m, torre 30 m, flecha ~42 m) estimadas por proporção na foto",
    "planta regularizada em retângulo (aresta frontal oblíqua no OSM)",
    "coberturas das naves (ocultas na foto): duas águas na nave central e meia-água nas laterais",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.2
    X, xn, D = 5.85, 3.0, 46.5
    Ha, Hc = 8.5, 14.0
    xt, Ht, Hs = 2.3, 30.0, 42.5
    tw = 2 * xt
    main = Part("teresinha_volumes", lod=1)
    det = Part("teresinha_detalhes", lod=0)

    # ------------------------------------------------------------- fachada: corpos laterais
    for side in (-1, 1):
        F = Frame((-X, 0.0), (-xt, 0.0)) if side < 0 else Frame((xt, 0.0), (X, 0.0))
        L = F.L
        zo, zi = Ha + 1.6, Hc + 1.2           # topo inclinado: borda externa / junto à torre
        outline = [(0, zf), (L, zf), (L, zi), (0, zo)] if side < 0 else [(0, zf), (L, zf), (L, zo), (0, zi)]
        win = Op(L / 2, 1.45, 2.7, 3.5, arch="pointed", rise=1.25, depth=0.35, fill="vidro_vitral", cols=2, rows=4,
                 surround=dict(w=0.13, d=0.06, mat=C))
        wall(main, F, outline, C, [win], dpart=det)
        acima = Polygon(outline).intersection(sbox(-1, Ha - 0.2, L + 1, Hc + 5))
        relief(main, F, acima, -0.35, 0.0, C, front=False, back=True, sides=True)
        wimperg(det, F, L / 2 - 1.05, L / 2 + 1.05, win.top + 0.12, 2.0, C)
        # arcada cega sob a janela
        for k in range(4):
            uu = L / 2 - 1.2 + 0.8 * k
            sh = Polygon(ak.opening_shape(uu - 0.28, uu + 0.28, 0.95, 1.55, "pointed", 0.3, 8))
            relief(det, F, sh.buffer(0.07, join_style=2).difference(sh), 0, 0.06, C)
        det.box(L / 2 - 1.75, 0, 0.8, L / 2 + 1.75, 0.18, 0.95, C, M=F.M(), skip=("s",))
        # coroamento inclinado com crochês
        a, b = outline[-1], outline[-2]
        relief(main, F, LineString([outline[3], outline[2]]).buffer(0.17, cap_style=2), 0, 0.26, C)
        p0, p1 = outline[3], outline[2]
        for i in range(1, 6):
            f = i / 6
            uu, zz = p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f
            det.box(uu - 0.07, 0, zz + 0.1, uu + 0.07, 0.3, zz + 0.3, C, M=F.M(), skip=("s",))

    # ------------------------------------------------------------- torre central
    sq = [(-xt, 0.0), (xt, 0.0), (xt, tw), (-xt, tw)]
    for k, F in enumerate(ak.frames_of(sq)):
        ops = [Op(u, 0.72, Ht - 6.6, 3.4, kind="vazio", arch="pointed", rise=0.75, depth=0.5,
                  surround=dict(w=0.12, d=0.06, mat=C)) for u in (F.L / 2 - 0.75, F.L / 2 + 0.75)]
        if k == 0:
            portal = Op(F.L / 2, 3.0, 0.0, 4.6, kind="furo", arch="pointed", rise=1.65, depth=0.01, segs=16, sill=False)
            jan = Op(F.L / 2, 1.4, 10.4, 3.7, arch="pointed", rise=1.2, depth=0.4, fill="vidro_vitral", cols=2, rows=5,
                     surround=dict(w=0.14, d=0.07, mat=C))
            nicho = Op(F.L / 2, 1.7, 19.6, 1.5, kind="cego", arch="pointed", rise=0.9, depth=0.3, fill=C, sill=True,
                       surround=dict(w=0.12, d=0.05, mat=C))
            ops += [portal, jan, nicho]
        wall(main, F, (0, zf, F.L, Ht), C, ops, dpart=det)
        if k == 0:
            ak.archivolt_portal(main, F, F.L / 2, 3.0, 0.0, 4.6, 1.65, 1.1, 4, C, fill="madeira_escura")
            wimperg(det, F, F.L / 2 - 1.75, F.L / 2 + 1.75, 6.55, 3.1, C)
            wimperg(det, F, F.L / 2 - 1.15, F.L / 2 + 1.15, jan.top + 0.15, 2.4, C)
            ak.clock(det, F, F.L / 2, -0.25, 20.95, 0.5, frame_mat=C)
            for i in range(5):  # balaustrada sob a janela
                uu = F.L / 2 - 0.8 + 0.4 * i
                sh = Polygon(ak.opening_shape(uu - 0.13, uu + 0.13, 9.55, 10.0, "pointed", 0.18, 6))
                relief(det, F, sh.buffer(0.05, join_style=2).difference(sh), 0, 0.06, C)
            det.box(F.L / 2 - 1.1, 0, 9.35, F.L / 2 + 1.1, 0.22, 9.55, C, M=F.M(), skip=("s",))
            det.box(F.L / 2 - 1.1, 0, 10.2, F.L / 2 + 1.1, 0.22, 10.35, C, M=F.M(), skip=("s",))
    sweep(main, sq, Ht - 0.5, "cornija_pequena", C, scale=1.4)
    main.face([(-xt, 0, Ht - 0.22), (xt, 0, Ht - 0.22), (xt, tw, Ht - 0.22), (-xt, tw, Ht - 0.22)], "laje", out=(0, 0, 1))
    sweep(det, sq, Ht - 7.2, "friso_fino", C)
    sweep(det, sq, Hc + 1.3, "friso_fino", C)
    # flecha octogonal com crochês e lucarnas
    r8 = xt * 0.92
    z0 = Ht - 0.22
    main.lathe([(r8, 0.0), (0.0, Hs - z0)], 8, C, center=(0, tw / 2, z0), smooth=False, phase=math.pi / 8)
    for i in range(8):
        a = 2 * math.pi * i / 8 + math.pi / 8
        for j in range(1, 9):
            f = j / 9.5
            rr = r8 * (1 - f)
            zz = z0 + (Hs - z0) * f
            p = (rr * math.cos(a), tw / 2 + rr * math.sin(a), zz)
            det.box(p[0] - 0.06, p[1] - 0.06, zz, p[0] + 0.06, p[1] + 0.06, zz + 0.16, C)
    for k, F in enumerate(ak.frames_of(sq)):
        Fi = Frame(tuple(F.P(0.95)[:2]), tuple(F.P(F.L - 0.95)[:2]))
        wimperg(det, Fi, 0.15, Fi.L - 0.15, Ht - 0.2, 2.6, C, band=0.18, d=0.12)
    det.sphere((0, tw / 2, Hs + 0.15), 0.18, "dourado", segs=10, rings=6)
    ak.finial_cross(det, (0, tw / 2, Hs + 0.3), 1.5, "dourado")
    for px in (-xt + 0.4, xt - 0.4):
        for py in (0.4, tw - 0.4):
            pinnacle(det, (px, py, Ht - 0.22), 0.75, 4.6, C)

    # ------------------------------------------------------------- contrafortes da fachada
    Ff = Frame((-X, 0.0), (X, 0.0))
    for u, steps, pin in ((0.45, [(9.0, 0.95), (15.5, 0.65)], (0.72, 5.2)),
                          (2 * X - 0.45, [(9.0, 0.95), (15.5, 0.65)], (0.72, 5.2)),
                          (X - xt, [(12.0, 0.9), (22.0, 0.65), (Ht - 0.6, 0.45)], (0.62, 4.6)),
                          (X + xt, [(12.0, 0.9), (22.0, 0.65), (Ht - 0.6, 0.45)], (0.62, 4.6))):
        buttress(main, Ff, u, 0.9, [(zf, 0.95)] + steps if False else steps, C, z0=zf, pin=None)
        ztop, dep = steps[-1]
        cpt = Ff.P(u, dep / 2, ztop)
        pinnacle(det, (cpt.x, cpt.y, cpt.z), pin[0], pin[1], C)

    # ------------------------------------------------------------- laterais (naves)
    bays = 12
    bay = D / bays
    for side in (-1, 1):
        F = Frame((-X, D), (-X, 0.0)) if side < 0 else Frame((X, 0.0), (X, D))
        ops = []
        for i in range(bays):
            u = bay * (i + 0.5)
            if (side < 0 and i == 1) or (side > 0 and i == bays - 2):
                continue
            ops.append(Op(u, 1.1, 2.6, 3.3, arch="pointed", rise=0.85, depth=0.3, fill="vidro_vitral", cols=2, rows=3,
                          surround=dict(w=0.12, d=0.05, mat=C)))
        wall(main, F, (0, zf, F.L, Ha), C, ops, dpart=det)
        for i in range(bays + 1):
            u = bay * i
            if u < 0.5 or u > F.L - 0.5:
                continue
            buttress(main, F, u, 0.62, [(Ha - 0.2, 0.7)], C, z0=zf)
            cpt = F.P(u, 0.35, Ha - 0.2)
            pinnacle(det, (cpt.x, cpt.y, cpt.z), 0.5, 3.2, C, crockets=False)
        sweep(det, [(F.P(0)[0], F.P(0)[1]), (F.P(F.L)[0], F.P(F.L)[1])], Ha - 0.35, "cornija_pequena", C, closed=False)
        # clerestório
        Fc = Frame((-xn, D), (-xn, tw)) if side < 0 else Frame((xn, tw), (xn, D))
        ops = [Op(bay * (i + 0.5) - (tw if side > 0 else 0) + (0 if side > 0 else 0), 0.8, 10.1, 2.2, arch="pointed",
                  rise=0.55, depth=0.25, fill="vidro_vitral", cols=1, rows=2, sill=False,
                  surround=dict(w=0.1, d=0.04, mat=C)) for i in range(bays - 1)]
        ops = [o for o in ops if 0.6 < (o.u0 + o.u1) / 2 < Fc.L - 0.6]
        wall(main, Fc, (0, Ha, Fc.L, Hc), C, ops, dpart=det)
        sweep(det, [tuple(Fc.P(0)[:2]), tuple(Fc.P(Fc.L)[:2])], Hc - 0.3, "cornija_pequena", C, closed=False)
        for i in range(bays):
            u = bay * i + (0 if side < 0 else -tw) + (bay if side < 0 else 0)
            if 0.8 < u < Fc.L - 0.3:
                cpt = Fc.P(u, 0.1, Hc - 0.1)
                pinnacle(det, (cpt.x, cpt.y, cpt.z), 0.42, 2.4, C, crockets=False)
        # meia-água da nave lateral
        x_out, x_in = side * X, side * xn
        y0, y1 = 0.3, D
        main.face([(x_out + side * 0.35, y0, Ha - 0.05), (x_out + side * 0.35, y1, Ha - 0.05), (x_in, y1, Ha + 1.0),
                   (x_in, y0, Ha + 1.0)], "telha", out=(side * 0.3, 0, 1))
    # nave central
    ak.gable_roof(main, Frame((-xn, 0.0), (xn, 0.0)), 0.0, 2 * xn, -D, -tw + 0.3, Hc, 45, "telha", overhang=0.3,
                  ridge="w", soffit=C, gable_mat=C, gables=("a", "b"))
    # fundos
    Fb = Frame((X, D), (-X, D))
    outline = [(0, zf), (2 * X, zf), (2 * X, Ha), (X + xn, Ha + 1.0), (X + xn, Hc), (X, Hc + xn), (X - xn, Hc),
               (X - xn, Ha + 1.0), (0, Ha)]
    rosa = Op(X, 1.8, 9.6, 1.8, forma="circulo", kind="vitral", depth=0.3, cols=1, rows=1, sill=False,
              surround=dict(w=0.16, d=0.06, mat=C))
    jans = [Op(u, 1.0, 2.8, 3.0, arch="pointed", rise=0.8, depth=0.3, fill="vidro_vitral", cols=2, rows=3,
               surround=dict(w=0.12, d=0.05, mat=C)) for u in (1.5, 2 * X - 1.5)]
    wall(main, Fb, outline, C, [rosa] + jans, dpart=det)
    for u in (0.35, 2 * X - 0.35):
        buttress(main, Fb, u, 0.7, [(Ha - 0.2, 0.7)], C, z0=zf)
    # embasamento
    sweep(det, [(-X, 0), (X, 0), (X, D), (-X, D)], 0.9, "friso", C)

    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 40, cam_el=8, lens=24, dist=58, alvo=(0.0, 14.0, 16.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w472390099", "foto do usuário (fachada e lateral esquerda)"])
