"""Igreja do Convento de Santa Clara — OSM w1148080882 (convento: relação r15514062).

Base fotográfica: foto aérea frontal do usuário (fachada com frontão, rosácea, arcada tripla e
campanário). Planta e largura da fachada (14,9 m) do contorno OSM; alturas por proporção na foto.
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "convento-santa-clara"
B, T = "cal_branca", "cal_marrom"     # parede branca, molduras marrom-escuras

ESTIMADO = [
    "laterais e fundos da igreja (não visíveis na foto): paredes caiadas com janelas regulares",
    "alturas (arcada ~2,8 m, cornija ~6,4 m, frontão ~11 m) por proporção na foto aérea",
    "alas do convento são representadas pelos edifícios vizinhos do OSM (volumetria genérica)",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.0
    xa, xb, xc, xd = -8.5, -4.7, 2.9, 6.4         # campanário | nave | ala direita
    D = 49.7
    He, Hp = 6.4, 11.0
    main = Part("santaclara_volumes", lod=1)
    det = Part("santaclara_detalhes", lod=0)
    trims = []

    # ------------------------------------------------------------- fachada central (nave)
    F = Frame((xb, 0.0), (xc, 0.0))
    L = F.L
    um = L / 2
    outline = [(0, zf), (L, zf), (L, He), (um, Hp), (0, He)]
    arcos = [Op(um + k * 2.15, 1.55, 0.0, 2.0, kind="porta", arch="semi", depth=0.9, fill="madeira_verde",
                frame="madeira_verde", sill=False, surround=dict(w=0.2, d=0.05, mat=T)) for k in (-1, 0, 1)]
    jan = [Op(um + k * 2.15, 0.95, 3.95, 1.45, arch="segment", rise=0.22, depth=0.3, cols=2, rows=3,
              frame="madeira_branca", surround=dict(w=0.16, d=0.05, mat=T), sill=True) for k in (-1, 0, 1)]
    rosa = Op(um, 1.9, 7.1, 1.9, forma="circulo", kind="vitral", depth=0.25, cols=1, rows=1, sill=False,
              surround=dict(w=0.2, d=0.07, mat=T))
    wall(main, F, outline, B, arcos + jan + [rosa], dpart=det)
    # rosácea: raios e anel
    cx_, cz_ = um, 8.05
    spokes = None
    for i in range(8):
        a = math.pi * i / 8
        ln = LineString([(cx_ - 0.95 * math.cos(a), cz_ - 0.95 * math.sin(a)), (cx_ + 0.95 * math.cos(a), cz_ + 0.95 * math.sin(a))])
        g = ln.buffer(0.04)
        spokes = g if spokes is None else spokes.union(g)
    ring = Polygon([(cx_ + 0.45 * math.cos(2 * math.pi * i / 20), cz_ + 0.45 * math.sin(2 * math.pi * i / 20)) for i in range(20)])
    spokes = spokes.union(ring.exterior.buffer(0.05)).intersection(rosa.shape)
    relief(det, F, spokes, -0.25, -0.18, T)
    # moldura do frontão, faixas e pilastras escuras
    relief(main, F, LineString([(0, He), (um, Hp), (L, He)]).buffer(0.22, cap_style=2, join_style=2), 0, 0.22, T)
    relief(main, F, sbox(0, He - 0.25, L, He + 0.05), 0, 0.2, T)
    relief(det, F, sbox(0, 3.15, L, 3.4), 0, 0.12, T)
    for u in (0.2, L - 0.2):
        relief(main, F, sbox(u - 0.2, 0.0, u + 0.2, He), 0, 0.1, T)
    # cruz em relevo no tímpano
    relief(det, F, sbox(um - 0.06, 9.45, um + 0.06, 10.25).union(sbox(um - 0.3, 9.9, um + 0.3, 10.02)), 0, 0.06, T)
    # coroamento: cruz no vértice, estátuas nos cantos
    ak.cross_oriented(det, F, um, 0.1, Hp + 0.15, 1.5, B)
    for u in (0.35, L - 0.35):
        det.box(u - 0.3, 0.0, He + 0.05, u + 0.3, 0.45, He + 0.45, B, M=F.M(), skip=("s",))
        p = F.P(u, 0.22, He + 0.45)
        ak.figure(det, (p.x, p.y, p.z), 1.25, B)
    # alpendre: piso e fundo da arcada
    det.box(0.6, 0.0, -0.15, L - 0.6, 0.6, 0.05, "pedra", M=F.M())

    # ------------------------------------------------------------- campanário (esquerda)
    Fl = Frame((xa, 0.0), (xb, 0.0))
    Ll = Fl.L
    Hb = He + 3.3
    ul = Ll / 2
    bell_top = [(ul + 1.35 * math.cos(math.pi * i / 10) * (1 if i else 1), Hb + 0.9 * math.sin(math.pi * i / 10)) for i in range(11)]
    outline = [(0, zf), (Ll, zf), (Ll, He), (ul + 1.45, He), (ul + 1.45, Hb)] + bell_top + [(ul - 1.45, Hb), (ul - 1.45, He),
                                                                                            (0, He)]
    outline = [(round(u, 3), round(z, 3)) for u, z in outline]
    porta = Op(ul, 1.35, 0.0, 2.55, kind="porta", depth=0.3, fill="madeira_verde", frame="madeira_verde", sill=False,
               surround=dict(w=0.18, d=0.05, mat=T), cap="cornija")
    jl = [Op(ul + k * 0.85, 0.75, 4.05, 1.3, arch="segment", rise=0.18, depth=0.25, cols=2, rows=3,
             surround=dict(w=0.14, d=0.04, mat=T)) for k in (-1, 1)]
    sinos = [Op(ul + k * 0.68, 0.85, He + 0.6, 1.45, kind="vazio", arch="semi", depth=1.0, sill=False,
                surround=dict(w=0.13, d=0.05, mat=T)) for k in (-1, 1)]
    wall(main, Fl, outline, B, [porta] + jl + sinos, dpart=det)
    relief(main, Fl, sbox(0, He - 0.25, Ll, He + 0.05), 0, 0.2, T)
    relief(det, Fl, sbox(0, 3.15, Ll, 3.4), 0, 0.12, T)
    relief(det, Fl, LineString(bell_top).buffer(0.14, cap_style=2), 0, 0.16, T)
    relief(main, Fl, sbox(0, 0, 0.35, He), 0, 0.1, T)
    for k in (-1, 1):
        p = Fl.P(ul + k * 0.68, -0.5, He + 0.75)
        det.lathe([(0.0, 0.0), (0.38, 0.0), (0.34, 0.1), (0.26, 0.45), (0.2, 0.7), (0.0, 0.74)], 10, "bronze",
                  center=(p.x, p.y, p.z))
    for u in (ul - 1.45, ul + 1.45):
        p = Fl.P(u, 0.05, Hb + 0.02)
        det.sphere((p.x, p.y, p.z + 0.2), 0.16, B, segs=8, rings=5)
    ak.cross_oriented(det, Fl, ul, 0.05, Hb + 0.9, 1.0, B)
    # volume do campanário (espessura e fundo acima do telhado)
    Fb_ = Frame((xb - 0.6, 1.2), (xa + 0.6, 1.2))
    relief(main, Fl, Polygon(outline).intersection(sbox(-1, He - 0.3, Ll + 1, Hb + 2)), -1.2, 0.0, B, front=False, back=True)

    # ------------------------------------------------------------- ala direita da fachada
    Fr = Frame((xc, 0.0), (xd, 0.0))
    Lr = Fr.L
    portao = Op(Lr / 2, 2.1, 0.0, 2.55, kind="porta", depth=0.25, fill="porta_metal", frame="metal_cinza", sill=False,
                surround=dict(w=0.16, d=0.04, mat=T))
    jr = [Op(Lr / 2 + k * 0.85, 0.75, 4.05, 1.3, arch="segment", rise=0.18, depth=0.25, cols=2, rows=3,
             surround=dict(w=0.14, d=0.04, mat=T)) for k in (-1, 1)]
    wall(main, Fr, (0, zf, Lr, He), B, [portao] + jr, dpart=det)
    relief(main, Fr, sbox(0, He - 0.25, Lr, He + 0.05), 0, 0.2, T)
    relief(det, Fr, sbox(0, 3.15, Lr, 3.4), 0, 0.12, T)
    relief(main, Fr, sbox(Lr - 0.35, 0, Lr, He), 0, 0.1, T)

    # ------------------------------------------------------------- corpo da igreja (laterais e fundos estimados)
    poly = [(xa, 0.0), (xd, 0.0), (xd, 26.3), (8.5, 26.3), (8.5, D), (xa, D)]
    frs = ak.frames_of(poly)
    for k, Fk in enumerate(frs):
        if k == 0:
            continue
        n = max(1, int(Fk.L / 4.2))
        ops = []
        for i in range(n):
            u = Fk.L * (i + 0.5) / n
            ops.append(Op(u, 0.95, 3.9, 1.4, arch="segment", rise=0.18, depth=0.25, cols=2, rows=3,
                          surround=dict(w=0.12, d=0.04, mat=T)))
            if Fk.L > 8:
                ops.append(Op(u, 0.95, 1.0, 1.4, depth=0.25, cols=2, rows=3, surround=dict(w=0.12, d=0.04, mat=T)))
        wall(main, Fk, (0, zf, Fk.L, He), B, ops, dpart=det)
        relief(det, Fk, sbox(0, zf, Fk.L, 0.45), 0, 0.05, "cal_cinza")
    sweep(main, [(xd, 0.0), (xd, 26.3), (8.5, 26.3), (8.5, D), (xa, D), (xa, 0.0)], He - 0.25, "cornija_pequena", B,
          closed=False)
    # telhados: nave (duas águas atrás do frontão), corpos laterais e capela-mor
    ak.gable_roof(main, Frame((xb, 0.0), (xc, 0.0)), 0.0, xc - xb, -26.3, -0.5, He, 38, "telha",
                  overhang=0.5, ridge="w", soffit="madeira_escura", gable_mat=B, gables=("b",))
    ak.hip_roof_rect(main, (xa + xb) / 2, 13.4, xb - xa, 26.0, 0.0, He, 30, "telha", overhang=0.5,
                     soffit="madeira_escura")
    ak.hip_roof_rect(main, (xc + xd) / 2, 13.2, xd - xc, 26.0, 0.0, He, 30, "telha", overhang=0.5,
                     soffit="madeira_escura")
    ak.hip_roof_rect(main, (xa + 8.5) / 2, (26.3 + D) / 2, 8.5 - xa, D - 26.3, 0.0, He, 30, "telha",
                     overhang=0.55, soffit="madeira_escura")

    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 5, cam_el=18, lens=30, dist=36, alvo=(-1.0, 6.0, 5.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w1148080882", "foto aérea do usuário (fachada)"])
