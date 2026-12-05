"""Teatro Metrópole — Rua Duque de Caxias, 312 (calçadão). POSIÇÃO PROVISÓRIA.

O edifício não tem nome no OSM: usa-se o contorno real (Google Open Buildings via Overture)
mais próximo do endereço do registro POI. Base fotográfica: foto do usuário (fachada eclética
vermelha e branca, nº 312, marquise metálica). Alturas por proporção na foto.
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "teatro-metropole"
V, B = "cal_vermelha", "cal_branca"

ESTIMADO = [
    "POSIÇÃO PROVISÓRIA: contorno sem nome no OSM associado ao endereço Rua Duque de Caxias, 312",
    "laterais e fundos (geminados/sem foto): paredes lisas",
    "alturas (térreo 5,2 m; pavimento superior 4,8 m; platibanda até ~11,6 m) por proporção na foto",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 1.0
    poly = c.poly_local
    X = 11.4
    H1, H2, Hc = 5.2, 10.0, 11.6
    main = Part("teatro_volumes", lod=1)
    det = Part("teatro_detalhes", lod=0)

    F = Frame((-X, 0.0), (X, 0.0))
    L = F.L
    nb = 7
    bw = L / nb
    ops = []
    for i in range(nb):
        u = bw * (i + 0.5)
        # térreo: portas altas em arco pleno com bandeira
        ops.append(Op(u, 1.75, 0.0, 3.4, kind="porta", arch="semi", depth=0.35, fill="madeira",
                      frame="madeira_branca" if i % 2 else "madeira", cols=2, rows=3, sill=False,
                      surround=dict(w=0.2, d=0.06, mat=B), keystone=True))
        # superior: portas-janela com frontões alternados e sacadas
        cap = "frontao" if i in (1, 5) else ("arco" if i == 3 else "cornija")
        bal = dict(d=0.55, ext=0.15, mat="ferro", h=1.0) if i in (0, 1, 5, 6) else None
        ops.append(Op(u, 1.25, H1 + 0.9, 2.6, depth=0.3, cols=2, rows=4, sill=bal is None, cap=cap,
                      surround=dict(w=0.16, d=0.06, mat=B), balcony=bal, frame="madeira_branca"))
    wall(main, F, (0, zf, L, Hc), V, ops, dpart=det)
    # sacada corrida central (3 vãos)
    u0, u1 = bw * 2 + 0.15, bw * 5 - 0.15
    det.box(u0, 0, H1 + 0.76, u1, 0.85, H1 + 0.9, B, M=F.M(), skip=("s",))
    for k in range(7):
        uu = u0 + (u1 - u0) * k / 6
        det.box(uu - 0.08, 0, H1 + 0.36, uu + 0.08, 0.62, H1 + 0.76, B, M=F.M(), skip=("s",))
    ak.railing(det, F, u0 + 0.03, u1 - 0.03, 0.82, H1 + 0.9, 1.0, "ferro", returns=0.8)
    # pilastras brancas, faixas, embasamento
    for i in range(nb + 1):
        u = min(max(bw * i, 0.3), L - 0.3)
        ak.pilaster(main, F, u, 0.55, 0.0, H1 - 0.2, B, d=0.12)
        ak.pilaster(det, F, u, 0.48, H1 + 0.35, H2 - 0.1, B, d=0.1)
    relief(main, F, sbox(0, H1 - 0.25, L, H1 + 0.35), 0, 0.2, B)
    relief(det, F, sbox(0, zf, L, 0.55), 0, 0.06, "pedra")
    sweep(main, [(-X, 0.0), (X, 0.0)], H2 - 0.05, "cornija", B, closed=False)
    # platibanda com balaústres, pedestais e pinhas
    zt = H2 + 0.43
    for i in range(nb):
        ua, ub = bw * i + 0.35, bw * (i + 1) - 0.35
        ak.railing(det, F, ua, ub, 0.0, zt, 0.9, B, kind="balaustre")
        relief(main, F, sbox(ua, zt, ub, zt + 0.15), -0.12, 0.0, B, front=False)
    for i in range(nb + 1):
        u = min(max(bw * i, 0.3), L - 0.3)
        det.box(u - 0.3, -0.05, zt, u + 0.3, 0.35, Hc + 0.05, B, M=F.M())
        p = F.P(u, 0.15, Hc + 0.05)
        det.lathe([(0.17, 0), (0.2, 0.1), (0.12, 0.2), (0.22, 0.45), (0.12, 0.7), (0.05, 0.85), (0.0, 0.95)], 10, B,
                  center=(p.x, p.y, p.z))
    # coroamento central
    um = L / 2
    det.box(um - 1.6, 0.0, zt, um + 1.6, 0.3, Hc + 0.3, B, M=F.M(), skip=("s",))
    relief(det, F, Polygon(ak.arch_pts(um - 1.6, um + 1.6, Hc + 0.3, "segment", 0.8, 12)), 0.0, 0.3, B)
    relief(det, F, Polygon([(um + 0.5 * math.cos(2 * math.pi * k / 16), Hc + 0.25 + 0.36 * math.sin(2 * math.pi * k / 16))
                            for k in range(16)]), 0.3, 0.38, V)
    # marquise metálica com vidro sobre o térreo (estrutura do calçadão)
    zm = H1 - 0.9
    for i in range(nb + 1):
        u = bw * i if 0 < i < nb else (0.2 if i == 0 else L - 0.2)
        det.beam(F.P(u, 0.0, zm + 0.5), F.P(u, 2.3, zm), 0.06, 0.12, "estrutura_escura")
        det.beam(F.P(u, 0.0, zm - 0.4), F.P(u, 1.2, zm + 0.25), 0.04, 0.05, "estrutura_escura")
    main.face([F.P(0.0, 0.0, zm + 0.5), F.P(L, 0.0, zm + 0.5), F.P(L, 2.3, zm), F.P(0.0, 2.3, zm)], "vidro_claro",
              out=(0, 0, 1))
    main.face([F.P(0.0, 2.3, zm - 0.18), F.P(L, 2.3, zm - 0.18), F.P(L, 2.3, zm + 0.02), F.P(0.0, 2.3, zm + 0.02)],
              "estrutura_escura", out=F.n)
    for i in range(nb):
        p = F.P(bw * (i + 1) - 0.05 if i < nb - 1 else bw * i + 0.4, 0.25, 3.0)
        det.lathe([(0.0, 0.0), (0.13, 0.05), (0.15, 0.35), (0.1, 0.48), (0.0, 0.52)], 8, "lampada",
                  center=(p.x, p.y, p.z))
    # número 312
    objs_extra = [ak.text_object("numero_312", "312", 0.22, "letreiro_preto", F, L - 0.35, 0.13, 3.7, depth=0.02)]

    # laterais e fundos (planta OSM)
    frs = ak.frames_of(poly)
    for k, Fk in enumerate(frs):
        if abs(Fk.n.y + 1) < 0.05 and abs(Fk.o.y) < 0.5:
            continue  # fachada
        wall(main, Fk, (0, zf, Fk.L, H2 + 0.4), "cal_rosa", [], dpart=det)
    main.prism(poly, H2 + 0.4, H2 + 0.45, "laje", top=True)
    main.face([(p[0], p[1], H2 + 0.45) for p in poly], "laje", out=(0, 0, 1))

    objs = [main.to_object(), det.to_object()] + objs_extra
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 35, cam_el=6, lens=26, dist=30, alvo=(0.0, 4.0, 5.5))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno de edifício (Google Open Buildings/Overture) junto ao endereço do POI",
                        "foto do usuário (fachada)"])
