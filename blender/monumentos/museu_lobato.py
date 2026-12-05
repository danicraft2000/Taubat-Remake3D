"""Museu Histórico, Folclórico e Pedagógico Monteiro Lobato (Sítio do Picapau Amarelo / Chácara do Visconde).

Contorno do edifício no parque OSM w665724964. Base fotográfica: foto do usuário (casarão térreo branco,
telhado colonial de quatro águas, janelas e portas em madeira escura; cruzeiro de madeira sobre base
escalonada branca em frente).
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief, sweep
import common

ID = "museu-monteiro-lobato"
B, ESC = "cal_branca", "madeira_escura"

ESTIMADO = [
    "alas laterais e posterior em torno de pátio interno: ocupação do contorno OSM, sem foto",
    "pé-direito (~4,6 m) e inclinação do telhado (~28°) por proporção na foto",
    "posição do cruzeiro (~10 m à frente, à esquerda da fachada) pela perspectiva da foto",
]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 0.8
    main = Part("museu_lobato_volumes", lod=1)
    det = Part("museu_lobato_detalhes", lod=0)
    H = 4.6
    pts = c.poly_local
    xl0, xr0 = -23.1, 25.0
    dF, dS, dB = 9.5, 8.0, 8.5
    yb = min(p[1] for p in pts if p[1] > 20)
    ybk = max(p[1] for p in pts)
    outer = ak.ccw(pts)
    court = [(xl0 + 1.2 + dS, dF), (xr0 - 0.3 - dS, dF), (xr0 - 0.3 - dS, yb - dB), (xl0 + 1.6 + dS, yb - dB)]

    def ops_for(F, front=False):
        L = F.L
        n = max(1, int(L / 4.3))
        out = []
        for i in range(n):
            u = L * (i + 0.5) / n
            if front and i in (2, n - 4):
                out.append(Op(u, 1.6, 0.0, 2.7, kind="porta", depth=0.3, fill=ESC, frame=ESC, sill=False,
                              surround=dict(w=0.12, d=0.03, mat=ESC)))
            else:
                out.append(Op(u, 1.25, 0.9, 1.85, depth=0.3, fill="vidro", frame=ESC, cols=2, rows=3,
                              surround=dict(w=0.12, d=0.03, mat=ESC), sill=True, shutters=None))
        return out

    for k, F in enumerate(ak.frames_of(outer)):
        front = F.P(F.L / 2).y < 1.0
        wall(main, F, (0, zf, F.L, H), B, ops_for(F, front), dpart=det)
        relief(det, F, sbox(0, zf, F.L, 0.45), 0, 0.05, "cal_cinza")
    cw = list(reversed(ak.ccw(court)))  # pátio: paredes voltadas para dentro do pátio
    for F in [Frame(cw[i], cw[(i + 1) % len(cw)]) for i in range(len(cw))]:
        wall(main, F, (0, zf, F.L, H), B, ops_for(F), dpart=det)
        relief(det, F, sbox(0, zf, F.L, 0.45), 0, 0.05, "cal_cinza")
    # telhados de quatro águas (alas frontal, posterior e laterais) — beiral branco
    pitch = 28
    yF = dF / 2
    ak.hip_roof_rect(main, (xl0 + xr0) / 2, yF, xr0 - xl0, dF, 0.0, H, pitch, "telha", overhang=0.8,
                     soffit="madeira_branca")
    ak.hip_roof_rect(main, 0.0, (yb - dB + ybk) / 2, 50.0, ybk - (yb - dB), 0.0, H, pitch, "telha", overhang=0.8,
                     soffit="madeira_branca")
    for xs in ((-24.4, court[0][0]), (court[1][0], xr0 - 0.3)):
        ak.hip_roof_rect(main, (xs[0] + xs[1]) / 2, (dF + yb - dB) / 2, xs[1] - xs[0], yb - dB - dF + 2.0, 0.0,
                         H, pitch, "telha", overhang=0.8, soffit="madeira_branca")
    main.flat(court, 0.05, "grama")
    # cruzeiro de madeira sobre base escalonada branca
    cx, cy = -15.0, -10.5
    g = c.ground_at(cx, cy)
    main.box(cx - 2.6, cy - 2.6, g - 0.6, cx + 2.6, cy + 2.6, g + 0.2, "concreto_branco")
    main.lathe([(2.0, 0.2), (2.0, 0.45), (1.55, 0.45), (1.55, 0.7), (1.05, 0.7), (0.95, 1.0), (0.7, 1.25),
                (0.75, 1.4), (0.42, 1.55), (0.3, 1.75), (0.0, 1.78)], 24, B, center=(cx, cy, g), smooth=False)
    main.box(cx - 0.16, cy - 0.16, g + 1.7, cx + 0.16, cy + 0.16, g + 8.0, ESC)
    main.box(cx - 1.35, cy - 0.15, g + 6.4, cx + 1.35, cy + 0.15, g + 6.75, ESC)
    # canteiros baixos junto à fachada
    for xp in (-9.0, 4.5, 14.0):
        gg = c.ground_at(xp, -2.8)
        det.box(xp - 1.6, -3.6, gg - 0.3, xp + 1.6, -2.0, gg + 0.35, "pedra")
        det.box(xp - 1.45, -3.45, gg + 0.35, xp + 1.45, -2.15, gg + 0.75, "grama")
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 5, cam_el=8, lens=30, dist=55, alvo=(-2.0, 4.0, 3.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno do edifício no parque OSM w665724964", "foto do usuário (fachada e cruzeiro)"])
