"""Terminal Rodoviário de Taubaté — OSM w480748833 ("Terminal Rodoviário Urbano de Passageiros de Taubaté
João Francisco dos Santos"). Base fotográfica: foto do usuário (grande cobertura em estrutura espacial
branca com platibanda azul inclinada e o letreiro "TERMINAL RODOVIÁRIO DE TAUBATÉ"; pilares brancos com
braços curvos).
"""
import math

from mathutils import Matrix
from shapely.geometry import Point, Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief
import common

ID = "terminal-rodoviario"
AZ = "metal_azul"

ESTIMADO = [
    "altura livre (~7 m) e platibanda azul (~3,4 m, inclinada) por proporção na foto",
    "malha dos pilares (14,5 x 21,6 m) e módulo da estrutura espacial (4,5 m) estimados",
    "plataformas, bloco de bilheterias e quiosques sob a cobertura: disposição estimada (sem foto do interior)",
    "faces laterais e posterior da platibanda: iguais à frontal, sem letreiro",
]


def build():
    c = common.ctx(ID)
    gmin, gmax = c.ground_range()
    zf = min(0.0, gmin) - 0.8
    main = Part("rodoviaria_volumes", lod=1)
    det = Part("rodoviaria_detalhes", lod=0)
    ring = ak.ccw(c.poly_local)
    P = Polygon(ring)
    Hc, Hf, lean = 7.2 + max(0.0, gmax), 10.6 + max(0.0, gmax), 0.9
    Hr = Hf - 0.8
    top_out = ak.offset_path(ring, lean)
    top_in = ak.offset_path(ring, lean - 0.3)
    roof_in = ak.offset_path(ring, -0.3)
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        a, b = ring[i], ring[j]
        e = (b[0] - a[0], b[1] - a[1])
        o = (e[1], -e[0], 0.0)
        main.face([(a[0], a[1], Hc), (b[0], b[1], Hc), (top_out[j][0], top_out[j][1], Hf),
                   (top_out[i][0], top_out[i][1], Hf)], AZ, out=o)
        main.face([(top_out[i][0], top_out[i][1], Hf), (top_out[j][0], top_out[j][1], Hf),
                   (top_in[j][0], top_in[j][1], Hf), (top_in[i][0], top_in[i][1], Hf)], "metal_branco", out=(0, 0, 1))
        main.face([(top_in[i][0], top_in[i][1], Hf), (top_in[j][0], top_in[j][1], Hf),
                   (roof_in[j][0], roof_in[j][1], Hr), (roof_in[i][0], roof_in[i][1], Hr)], AZ,
                  out=(-o[0], -o[1], 0.0))
        # friso branco na aresta inferior da platibanda
        det.face([(a[0], a[1], Hc - 0.25), (b[0], b[1], Hc - 0.25), (b[0], b[1], Hc), (a[0], a[1], Hc)],
                 "metal_branco", out=o)
    main.flat(roof_in, Hr, "telha_metal_branca")
    main.flat(ring, Hc - 0.25, "metal_cinza", out=(0, 0, -1))
    # letreiro na platibanda frontal (inclinado junto com ela)
    F = Frame((-72.0, 0.0), (73.3, 0.1))
    txt = ak.text_object("rodoviaria_txt", "TERMINAL RODOVIÁRIO DE TAUBATÉ", 1.75, "letreiro_branco", F, F.L * 0.5,
                         0.04, Hc + 0.8, depth=0.1)
    p0 = F.P(0, 0, Hc)
    txt.data.transform(Matrix.Translation(p0) @ Matrix.Rotation(math.atan2(lean, Hf - Hc), 4, F.t) @
                       Matrix.Translation(-p0))
    # estrutura espacial (banzo superior na cota Hc-0.25, inferior 1,2 m abaixo, defasado meio módulo)
    m = 4.5
    zt, zb = Hc - 0.3, Hc - 1.5
    x0 = max(p[0] for p in ring if p[0] < 0) + 0.6
    x1 = min(p[0] for p in ring if p[0] > 0) - 0.6
    y0 = max(p[1] for p in ring if p[1] < 35) + 0.6
    y1 = min(p[1] for p in ring if p[1] > 35) - 0.6
    nx, ny = int((x1 - x0) / m), int((y1 - y0) / m)
    ox, oy = (x1 - x0 - nx * m) / 2 + x0, (y1 - y0 - ny * m) / 2 + y0
    for i in range(nx + 1):
        x = ox + i * m
        det.beam((x, oy, zt), (x, oy + ny * m, zt), 0.1, 0.1, "metal_branco")
    for j in range(ny + 1):
        y = oy + j * m
        det.beam((ox, y, zt), (ox + nx * m, y, zt), 0.1, 0.1, "metal_branco")
    for i in range(nx):
        x = ox + (i + 0.5) * m
        det.beam((x, oy + 0.5 * m, zb), (x, oy + (ny - 0.5) * m, zb), 0.12, 0.12, "metal_branco")
    for j in range(ny):
        y = oy + (j + 0.5) * m
        det.beam((ox + 0.5 * m, y, zb), (ox + (nx - 0.5) * m, y, zb), 0.12, 0.12, "metal_branco")
    for i in range(nx):
        for j in range(ny):
            cx, cy = ox + (i + 0.5) * m, oy + (j + 0.5) * m
            for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                det.strut((cx, cy, zb), (cx + dx * m / 2, cy + dy * m / 2, zt), 0.05, "metal_branco", segs=3)
    # pilares brancos com braços curvos ("árvores")
    cols_x = [ox + m * (k + 0.5) for k in range(0, nx, 3)]
    cols_y = [oy + m * (k + 0.5) for k in (0, 5, 10, ny - 1)]
    for x in cols_x:
        for y in cols_y:
            g = c.ground_at(x, y)
            zc = zb - 2.0
            for dx, dy in ((m, 0), (-m, 0), (0, m), (0, -m)):
                pts = [(x, y, zc)]
                for s in (0.3, 0.6, 1.0):
                    pts.append((x + dx * s, y + dy * s, zc + 2.0 * math.sin(s * math.pi / 2)))
                for a, b in zip(pts[:-1], pts[1:]):
                    det.strut(a, b, 0.16, "metal_branco", segs=8, cap=True)
            main.cylinder((x, y, g - 0.3), 0.42, zc - g + 0.3, "metal_branco", segs=12)
    # piso: calçada frontal, plataformas e pistas (acompanham o terreno)
    y_end = max(p[1] for p in ring)
    c.draped(det, -70.5, 0.6, 70.5, 10.0, 0.18, "piso_intertravado", zf, step=7.0, side_mat="concreto")
    for ya, yb in ((24.0, 30.0), (40.0, 46.0), (y_end - 8.0, y_end - 0.6)):
        c.draped(det, -66.0, ya, 66.0, yb, 0.3, "concreto", zf, step=7.0)
    for ya, yb in ((10.0, 24.0), (46.0, y_end - 8.0)):
        c.draped(det, -70.0, ya, 70.0, yb, 0.04, "asfalto", zf, step=7.0)
    # bloco de bilheterias / lojas entre as plataformas centrais
    gb = c.ground_at(0.0, 35.0) + 0.3
    rect = [(-48.0, 30.0), (48.0, 30.0), (48.0, 40.0), (-48.0, 40.0)]
    ak.generic_walls(main, det, rect, zf, gb + 4.2, "cal_branca", win=(2.6, 2.3, 0.4 + gb, "metal_cinza"),
                     spacing=4.0)
    main.flat(rect, gb + 4.2, "laje")
    # quiosques brancos sob a cobertura (como na foto)
    for xk in (-52.0, -18.0, 26.0):
        g = c.ground_at(xk, 6.0) + 0.18
        kr = [(xk - 2.8, 4.2), (xk + 2.8, 4.2), (xk + 2.8, 7.6), (xk - 2.8, 7.6)]
        for Fk in ak.frames_of(kr):
            ops = [Op(Fk.L / 2, Fk.L - 1.2, g + 0.9, 1.3, depth=0.1, fill="vidro", frame="metal_cinza", cols=3, rows=1,
                      sill=False)] if Fk.L > 4 else []
            wall(det, Fk, (0, g - 0.2, Fk.L, g + 2.8), "metal_branco", ops)
        det.flat(kr, g + 2.8, "metal_branco")
    objs = [main.to_object(), det.to_object(), txt]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az - 28, cam_el=5, lens=28, dist=80, alvo=(-15.0, 10.0, 5.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["contorno OSM w480748833", "foto do usuário (cobertura e letreiro)"])
