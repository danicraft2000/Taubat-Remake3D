"""Catedral Diocesana de São Francisco das Chagas — Praça Dom Epaminondas (OSM w679362332).

Base fotográfica: foto do usuário (fachada + lateral esquerda, vista da praça).
Planta: corpo principal e capela-mor ajustados ao contorno OSM; alturas por proporção na foto.
"""
import math

from shapely.geometry import LineString, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "catedral-sao-francisco-das-chagas"

ESTIMADO = [
    "lateral direita, anexo da sacristia e fundos (sem foto): mesma linguagem da lateral fotografada",
    "alturas (nave ~12,8 m, torres ~20,5 m até a cornija, ~30 m até a cruz) obtidas por proporção na foto",
    "planta regularizada: nave 18,7 x 40 m + capela-mor 15,8 x 12,5 m inscritas no contorno OSM",
    "interior não modelado; vitrais representados por vidro colorido",
]

AMARELO, BRANCO, GRANITO = "cal_amarela", "cal_branca", "pedra_escura"


def build():
    c = common.ctx(ID)
    gmin, gmax = c.ground_range()
    zf = min(0.0, gmin) - 1.2

    xL, xR = -14.7, 4.0          # corpo principal (OSM)
    W = xR - xL
    tw = 5.0                     # torres 5 x 5 m
    yN, yC = 40.0, 52.5          # fim da nave / fim da capela-mor
    xC0 = -11.8                  # capela-mor (lado esquerdo, OSM)
    Hn, Ht, Hc = 12.8, 20.5, 10.6
    base = 1.25                  # embasamento de granito

    main = Part("catedral_volumes", lod=1)
    det = Part("catedral_detalhes", lod=0)

    # ------------------------------------------------------------- fachada central
    xc0, xc1 = xL + tw, xR - tw
    Wc = xc1 - xc0
    Ff = Frame((xc0, 0.0), (xc1, 0.0))
    Hp = 18.0
    top = []
    n = 14
    for i in range(n + 1):
        s = i / n
        u = Wc / 2 * s
        f = 3 * min(1, s / 0.82) ** 2 - 2 * min(1, s / 0.82) ** 3
        top.append((u, Hn + 0.55 + (Hp - Hn - 0.55) * f))
    pts = [(0, zf), (Wc, zf), (Wc, Hn + 0.55)] + [(Wc - u, z) for u, z in top[1:-1]] + [(Wc / 2, Hp)] + \
          [(u, z) for u, z in reversed(top[1:-1])] + [(0, Hn + 0.55)]
    um = Wc / 2
    door = Op(um, 2.4, 0.0, 3.5, kind="porta", arch="pointed", rise=1.35, depth=0.6, fill="madeira_escura",
              frame="madeira_escura", sill=False, surround=dict(w=0.32, d=0.07, mat=BRANCO))
    sacada = Op(um, 1.35, 6.35, 2.5, kind="janela", arch="semi", depth=0.35, fill="vidro_vitral", frame="madeira_branca",
                cols=2, rows=3, sill=False, surround=dict(w=0.18, d=0.05, mat=BRANCO),
                balcony=dict(d=0.85, ext=0.35, tipo="balaustre", mat=AMARELO, h=0.95))
    nicho = Op(um, 0.95, 10.15, 1.25, kind="cego", arch="semi", depth=0.45, fill=BRANCO,
               surround=dict(w=0.14, d=0.05, mat=BRANCO), sill=True)
    jan = [Op(um + s * 2.75, 1.05, 6.4, 2.35, arch="semi", depth=0.3, fill="vidro_vitral", cols=2, rows=3,
              surround=dict(w=0.16, d=0.05, mat=BRANCO), keystone=True) for s in (-1, 1)]
    wall(main, Ff, pts, AMARELO, [door, sacada, nicho] + jan, dpart=det)
    # portada: pilastras + entablamento + frontão curvo sobre a porta
    for s in (-1, 1):
        ak.pilaster(det, Ff, um + s * 1.75, 0.42, 0.0, 5.6, BRANCO, d=0.18)
    det.box(um - 2.1, 0, 5.6, um + 2.1, 0.32, 5.95, BRANCO, M=Ff.M(), skip=("s",))
    relief(det, Ff, Polygon(ak.arch_pts(um - 1.6, um + 1.6, 5.95, "segment", 0.55, 10)), 0, 0.24, BRANCO)
    # cornija central em arco e moldura do frontão
    cline = [(0, Hn)] + [(um - 2.2 + 4.4 * i / 10, Hn + 0.95 * math.sin(math.pi * i / 10)) for i in range(11)] + [(Wc, Hn)]
    relief(main, Ff, LineString(cline).buffer(0.22, cap_style=2, join_style=2), 0, 0.42, BRANCO)
    relief(det, Ff, LineString(cline).buffer(0.1, cap_style=2, join_style=2).buffer(0).difference(
        sbox(-1, Hn - 0.4, Wc + 1, Hn - 0.05)), 0.42, 0.52, BRANCO)
    tline = [(0, Hn + 0.55)] + top[1:-1] + [(Wc / 2, Hp)] + [(Wc - u, z) for u, z in reversed(top[1:-1])] + [(Wc, Hn + 0.55)]
    relief(main, Ff, LineString(tline).buffer(0.2, cap_style=2, join_style=2), 0, 0.3, BRANCO)
    # pilastras laterais do corpo central e relógio no frontão
    for u in (0.35, Wc - 0.35):
        ak.pilaster(main, Ff, u, 0.7, base, Hn, BRANCO, d=0.12)
    ak.clock(det, Ff, um, 0.05, 15.35, 0.62)
    for s in (-1, 1):
        det.box(um + s * 2.35 - 0.25, 0, Hn + 1.4, um + s * 2.35 + 0.25, 0.25, Hn + 1.55, BRANCO, M=Ff.M())
        ak.pyramid(det, tuple(Ff.P(um + s * 2.35, 0.12, Hn + 1.55)), 0.3, 0.3, 1.0, BRANCO)
    ak.cross_oriented(det, Ff, um, 0.15, Hp, 2.2, BRANCO)
    # estátua de São Francisco no nicho (volumetria simplificada)
    p = Ff.P(um, -0.2, 10.15)
    statue(det, (p.x, p.y, p.z), 1.45)
    # escadaria de granito diante da porta
    for k in range(4):
        det.box(xc0 + 1.2 - k * 0.3, -1.6 + k * 0.38, -0.6, xc1 - 1.2 + k * 0.3, 0.0, 0.17 * (k + 1) - 0.17 * 4 + 0.68 - 0.0,
                GRANITO)

    # ------------------------------------------------------------- torres
    for side, (x0, x1) in (("e", (xL, xL + tw)), ("d", (xR - tw, xR))):
        sq = [(x0, 0.0), (x1, 0.0), (x1, tw), (x0, tw)]
        fr = ak.frames_of(sq)
        for k, F in enumerate(fr):  # 0 frente, 1 direita, 2 fundos, 3 esquerda
            ops = [Op(u, 1.05, Ht - 4.85, 2.5, kind="vazio", arch="semi", depth=0.5, sill=True,
                      surround=dict(w=0.16, d=0.06, mat=BRANCO), keystone=True) for u in (1.45, 3.55)]
            externa = (k == 0) or (side == "e" and k == 3) or (side == "d" and k == 1)
            if externa:
                ops.append(Op(2.5, 0.85, 6.8, 3.6, arch="semi", depth=0.3, fill="vidro_vitral", cols=1, rows=4,
                              surround=dict(w=0.15, d=0.05, mat=BRANCO)))
                ops.append(Op(2.5, 0.95, 2.35, 0.95, forma="quadrifolio", kind="vitral", depth=0.25, cols=1, rows=1,
                              sill=False, surround=dict(w=0.14, d=0.06, mat=BRANCO)))
            wall(main, F, (0, zf, F.L, Ht), AMARELO, ops, dpart=det)
            for u in (0.3, F.L - 0.3):
                ak.pilaster(main, F, u, 0.6, base, Ht - 0.4, BRANCO, d=0.12, cap=False)
            # embasamento
            band = sbox(0, zf, F.L, base)
            for o in ops:
                band = band.difference(o.shape)
            relief(main, F, band, 0, 0.08, GRANITO)
        # cornijas da torre e laje de cobertura
        sweep(main, sq, Ht - 0.55, "cornija", BRANCO, scale=1.35)
        main.face([(x0, 0.0, Ht + 0.098), (x1, 0.0, Ht + 0.098), (x1, tw, Ht + 0.098), (x0, tw, Ht + 0.098)], "laje",
                  out=(0, 0, 1))
        sweep(det, sq, Hn - 0.2, "friso", BRANCO)
        sweep(det, sq, Ht - 5.25, "friso_fino", BRANCO)
        cx, cy = (x0 + x1) / 2, tw / 2
        # bloco do coroamento + pináculos nos cantos
        main.box(x0 + 0.35, 0.35, Ht + 0.1, x1 - 0.35, tw - 0.35, Ht + 1.35, AMARELO, skip=("bottom",))
        sweep(det, [(x0 + 0.35, 0.35), (x1 - 0.35, 0.35), (x1 - 0.35, tw - 0.35), (x0 + 0.35, tw - 0.35)], Ht + 1.15,
              "cornija_pequena", BRANCO)
        for px in (x0 + 0.3, x1 - 0.3):
            for py in (0.3, tw - 0.3):
                det.box(px - 0.22, py - 0.22, Ht + 0.1, px + 0.22, py + 0.22, Ht + 0.75, BRANCO)
                ak.pyramid(det, (px, py, Ht + 0.75), 0.26, 0.26, 1.25, BRANCO)
                det.sphere((px, py, Ht + 2.05), 0.09, "dourado", segs=8, rings=4)
        # tambor octogonal, cúpula bulbosa, lanterna e cruz
        z = Ht + 1.35
        main.lathe([(1.95, 0), (1.95, 1.3)], 8, AMARELO, center=(cx, cy, z), smooth=False, phase=math.pi / 8)
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8 + math.pi / 8
            det.box(cx + 1.88 * math.cos(a) - 0.2, cy + 1.88 * math.sin(a) - 0.2, z + 0.35,
                    cx + 1.88 * math.cos(a) + 0.2, cy + 1.88 * math.sin(a) + 0.2, z + 0.95, "vidro_vitral")
        sweep(det, [(cx + 2.02 * math.cos(2 * math.pi * i / 8 + math.pi / 8), cy + 2.02 * math.sin(2 * math.pi * i / 8 + math.pi / 8))
                    for i in range(8)], z + 1.3, "cornija_pequena", BRANCO)
        z += 1.5
        dome = [(2.0, 0.0), (2.12, 0.45), (2.08, 1.0), (1.85, 1.6), (1.45, 2.25), (0.95, 2.85), (0.55, 3.25), (0.42, 3.45)]
        main.lathe(dome, 16, "cupula", center=(cx, cy, z))
        for i in range(8):
            a = 2 * math.pi * i / 8 + math.pi / 8
            ribs = [(cx + (r + 0.05) * math.cos(a), cy + (r + 0.05) * math.sin(a), z + h) for r, h in dome]
            for p0, p1 in zip(ribs[:-1], ribs[1:]):
                det.strut(p0, p1, 0.07, BRANCO, segs=4)
        z += 3.45
        main.lathe([(0.42, 0), (0.48, 0.1), (0.48, 0.95), (0.6, 1.05), (0.3, 1.45), (0.12, 1.75)], 8, BRANCO,
                   center=(cx, cy, z))
        det.sphere((cx, cy, z + 1.95), 0.22, "dourado", segs=10, rings=6)
        ak.finial_cross(det, (cx, cy, z + 2.1), 1.6, "dourado")
        # sino
        det.lathe([(0.0, 0.0), (0.55, 0.0), (0.5, 0.15), (0.38, 0.6), (0.3, 0.95), (0.0, 1.0)], 12, "bronze",
                  center=(cx, cy, Ht - 4.0))

    # ------------------------------------------------------------- nave (laterais e fundos)
    bays = 6
    for side in ("e", "d"):
        if side == "e":
            F = Frame((xL, yN), (xL, tw))
        else:
            F = Frame((xR, tw), (xR, yN))
        L = F.L
        ops = []
        for i in range(bays):
            u = L * (i + 0.5) / bays
            ops.append(Op(u, 1.55, 6.3, 2.9, arch="semi", depth=0.35, fill="vidro_vitral", cols=2, rows=4,
                          surround=dict(w=0.18, d=0.05, mat=BRANCO), keystone=True))
            yy = F.P(u).y
            if side == "e" and i in (1, 4):
                ops.append(Op(u, 1.9, 0.0, 2.7, kind="porta", arch="semi", depth=0.45, sill=False,
                              surround=dict(w=0.22, d=0.06, mat=BRANCO), fill="madeira_escura", frame="madeira_escura"))
            elif not (side == "d" and 19.0 < yy < 27.0):
                ops.append(Op(u, 0.9, 2.6, 1.6, arch="semi", depth=0.3, fill="vidro_vitral", cols=1, rows=2,
                              surround=dict(w=0.12, d=0.04, mat=BRANCO)))
        wall(main, F, (0, zf, L, Hn), AMARELO, ops, dpart=det)
        for i in range(bays + 1):
            u = L * i / bays
            if 0.2 < u < L - 0.2:
                ak.pilaster(main, F, u, 0.7, base, Hn - 0.4, BRANCO, d=0.12)
        band = sbox(0, zf, L, base)
        for o in ops:
            band = band.difference(o.shape)
        relief(main, F, band, 0, 0.08, GRANITO)
    sweep(main, [(xR, tw), (xR, yN), (xL, yN), (xL, tw)], Hn - 0.48, "cornija", BRANCO, closed=False)
    # parede de fundo da nave (acima da capela-mor) + oitão
    Fb = Frame((xR, yN), (xL, yN))
    hr = W / 2 * math.tan(math.radians(25))
    wall(main, Fb, [(0, zf), (W, zf), (W, Hn), (W / 2, Hn + hr), (0, Hn)], AMARELO,
         [Op(W / 2, 1.0, Hn + 0.8, 1.0, forma="circulo", kind="vitral", depth=0.25, cols=1, rows=1, sill=False,
             surround=dict(w=0.12, d=0.04, mat=BRANCO))], dpart=det)
    # telhado da nave
    ak.gable_roof(main, Frame((xL, 0.0), (xR, 0.0)), 0.0, W, -yN, -1.0, Hn, 25, "telha", overhang=0.45,
                  ridge="w", soffit="madeira_escura", gable_mat=AMARELO, gables=("a",))

    # ------------------------------------------------------------- capela-mor (estimada)
    cm = [(xC0, yN), (xR, yN), (xR, yC), (xC0, yC)]
    for k, F in enumerate(ak.frames_of(cm)):
        if k == 0:
            continue
        ops = []
        if k in (1, 3):
            ops = [Op(F.L * f, 1.3, 5.6, 2.5, arch="semi", depth=0.3, fill="vidro_vitral", cols=2, rows=3,
                      surround=dict(w=0.16, d=0.05, mat=BRANCO)) for f in (0.3, 0.7)]
        wall(main, F, (0, zf, F.L, Hc), AMARELO, ops, dpart=det)
        band = sbox(0, zf, F.L, base)
        for o in ops:
            band = band.difference(o.shape)
        relief(main, F, band, 0, 0.08, GRANITO)
        for u in (0.3, F.L - 0.3):
            ak.pilaster(main, F, u, 0.6, base, Hc - 0.3, BRANCO, d=0.12, cap=False)
    sweep(main, [(xR, yN), (xR, yC), (xC0, yC), (xC0, yN)], Hc - 0.48, "cornija", BRANCO, closed=False)
    Wcm = xR - xC0
    Fcm = Frame((xC0, yN), (xR, yN))
    ak.hip_roof_rect(main, (xC0 + xR) / 2, (yN + yC) / 2 + 0.2, Wcm, yC - yN + 0.4, 0, Hc, 28, "telha", overhang=0.4,
                     soffit="madeira_escura")

    # ------------------------------------------------------------- anexo lateral direito (sacristia, estimado)
    ax0, ax1, ay0, ay1, Ha = xR, 14.7, 19.5, 26.5, 6.2
    an = [(ax0, ay0), (ax1, ay0), (ax1, ay1), (ax0, ay1)]
    for k, F in enumerate(ak.frames_of(an)):
        if k == 3:
            continue
        ops = [Op(F.L * f, 1.1, 2.0, 1.7, arch="segment", rise=0.25, depth=0.25, cols=2, rows=2,
                  surround=dict(w=0.12, d=0.04, mat=BRANCO)) for f in ((0.3, 0.7) if F.L > 8 else (0.5,))]
        wall(main, F, (0, zf, F.L, Ha), AMARELO, ops, dpart=det)
        band = sbox(0, zf, F.L, 0.9)
        for o in ops:
            band = band.difference(o.shape)
        relief(main, F, band, 0, 0.06, GRANITO)
    sweep(main, [(ax0, ay0), (ax1, ay0), (ax1, ay1), (ax0, ay1)], Ha - 0.2, "cornija_pequena", BRANCO, closed=False)
    ak.hip_roof_rect(main, (ax0 + ax1) / 2 - 0.2, (ay0 + ay1) / 2, ax1 - ax0 + 0.4, ay1 - ay0, 0, Ha, 28, "telha",
                     overhang=0.45, soffit="madeira_escura")

    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 38, cam_el=6, lens=24, dist=50)
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w679362332", "foto do usuário (fachada e lateral esquerda)"])


def statue(part, c, h, mat="pedra_sabao"):
    """Figura religiosa de hábito (volumetria): túnica, braços, cabeça."""
    x, y, z = c
    s = h / 1.7
    part.box(x - 0.32 * s, y - 0.25 * s, z, x + 0.32 * s, y + 0.25 * s, z + 0.12 * s, mat)
    part.lathe([(0.28 * s, 0.12 * s), (0.25 * s, 0.6 * s), (0.2 * s, 1.15 * s), (0.22 * s, 1.3 * s), (0.17 * s, 1.42 * s),
                (0.07 * s, 1.47 * s)], 10, mat, center=(x, y, z))
    part.sphere((x, y, z + 1.56 * s), 0.11 * s, mat, segs=10, rings=6)
    for sx in (-1, 1):
        part.strut((x + sx * 0.2 * s, y - 0.05 * s, z + 1.3 * s), (x + sx * 0.1 * s, y - 0.25 * s, z + 0.95 * s), 0.06 * s,
                   mat, segs=6, cap=True)
