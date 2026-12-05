"""Avenida do Povo — cobertura para eventos ao longo da Av. Prof. Walter Thaumaturgo. OSM w473910486
(building=roof, ~250 x 27 m).

SEM REFERÊNCIA FOTOGRÁFICA: cobertura metálica em arco sobre pilares, conforme o contorno OSM.
Fidelidade baixa (pendente de fotos).
"""
import math

from shapely.geometry import LineString, Polygon

import archkit as ak
from archkit import Part
import common

ID = "avenida-do-povo"
ESTIMADO = ["estrutura da cobertura (arco metálico sobre pilares a cada ~10 m), alturas e piso: sem referência"]


def build():
    ref = common.ref(ID)
    ax = ref["dimensoes"]["eixo_azimute"]
    c = common.ctx(ID, az=(ax + 90.0) % 360)  # eixo x local ao longo da faixa
    gmin, gmax = c.ground_range(step=8.0)
    zf = min(0.0, gmin) - 0.8
    main = Part("avpovo_volumes", lod=1)
    det = Part("avpovo_detalhes", lod=0)
    P = Polygon(c.poly_local)
    x0, y0, x1, y1 = P.bounds

    def span(x):
        s = LineString([(x, y0 - 5), (x, y1 + 5)]).intersection(P)
        if s.is_empty:
            return None
        ys = [p[1] for g in getattr(s, "geoms", [s]) for p in g.coords]
        return min(ys), max(ys)

    full = span((x0 + x1) / 2)
    Wm = full[1] - full[0]
    xs = []
    x = x0 + 0.5
    while x < x1:
        sp = span(x)
        if sp and sp[1] - sp[0] > 0.85 * Wm:
            xs.append(x)
        x += 2.0
    xa, xb = xs[0], xs[-1]
    n = max(2, int(round((xb - xa) / 10.0)))
    frames = [xa + (xb - xa) * k / n for k in range(n + 1)]
    zs = max(0.0, gmax) + 6.5
    rise, N, th = 5.0, 14, 0.18

    def arch(x, dz=0.0):
        ya, yb = span(x)
        ya, yb = ya + 0.3, yb - 0.3
        return [(x, ya + (yb - ya) * j / N, zs + rise * (1 - (2 * j / N - 1) ** 2) - dz) for j in range(N + 1)]

    tops = [arch(x) for x in frames]
    bots = [arch(x, th) for x in frames]
    main.grid([list(reversed(r)) for r in tops], "telha_metal", smooth=True)
    main.grid(bots, "estrutura_escura", smooth=True)
    for k, sgn in ((0, -1), (len(frames) - 1, 1)):
        for a, b, a2, b2 in zip(tops[k][:-1], tops[k][1:], bots[k][:-1], bots[k][1:]):
            main.face([a2, b2, b, a], "metal_branco", out=(sgn, 0, 0))
    for side in (0, N):
        pts_t = [r[side] for r in tops]
        pts_b = [r[side] for r in bots]
        for a, b, a2, b2 in zip(pts_t[:-1], pts_t[1:], pts_b[:-1], pts_b[1:]):
            main.face([a2, b2, b, a], "metal_branco", out=(0, 1 if side == N else -1, 0))
    for x, r in zip(frames, bots):
        for p in (r[0], r[-1]):
            g = c.ground_at(p[0], p[1])
            main.cylinder((p[0], p[1], g - 0.3), 0.28, p[2] - g + 0.3, "metal_cinza", segs=10)
            main.box(p[0] - 0.5, p[1] - 0.5, g - 0.4, p[0] + 0.5, p[1] + 0.5, g + 0.25, "concreto")
        tube = [(p[0], p[1], p[2] - 0.25) for p in r]
        for a, b in zip(tube[:-1], tube[1:]):
            det.strut(a, b, 0.14, "metal_cinza", segs=6)
        det.strut(tube[0], tube[-1], 0.08, "metal_cinza", segs=5)
    c.draped(det, xa, full[0] + 0.3, xb, full[1] - 0.3, 0.06, "piso_intertravado", zf, step=8.0)
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 55, cam_el=16, lens=28, dist=150, alvo=((xa + xb) / 2, Wm / 2, 4.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c, fontes=["contorno OSM w473910486"])
