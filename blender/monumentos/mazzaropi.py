"""Museu Mazzaropi — OSM w363289192 (Estr. Amácio Mazzaropi, 249).

SEM REFERÊNCIA FOTOGRÁFICA: volumetria pelo contorno OSM (62 x 16 m) com linguagem de sede de fazenda
do Vale do Paraíba (térreo, alpendre frontal, telhado colonial). Fidelidade baixa: pendente de fotos.
Nenhum letreiro ou elemento identificador é inventado.
"""
from shapely.geometry import box as sbox

import archkit as ak
from archkit import Part, Frame, Op, wall, relief
import common

ID = "museu-mazzaropi"
B, ESC = "cal_branca", "madeira_escura"
ESTIMADO = ["toda a arquitetura (sem referência fotográfica): alpendre, aberturas, cores e telhado estimados"]


def build():
    c = common.ctx(ID)
    gmin, _ = c.ground_range()
    zf = min(0.0, gmin) - 0.8
    main = Part("mazzaropi_volumes", lod=1)
    det = Part("mazzaropi_detalhes", lod=0)
    X, D, H, da = 31.0, 16.1, 4.4, 3.0
    body = [(-X, da), (X, da), (X, D), (-X, D)]
    for F in ak.frames_of(body):
        n = max(1, int(F.L / 3.6))
        ops = []
        for i in range(n):
            u = F.L * (i + 0.5) / n
            if F.n.y < -0.5 and i % 4 == 2:
                ops.append(Op(u, 1.5, 0.0, 2.6, kind="porta", depth=0.3, fill=ESC, frame=ESC, sill=False))
            else:
                ops.append(Op(u, 1.2, 0.95, 1.6, depth=0.3, fill="vidro", frame=ESC, cols=2, rows=2, sill=True,
                              shutters="madeira_verde" if F.L > 20 else None))
        wall(main, F, (0, zf, F.L, H), B, ops, dpart=det)
        relief(det, F, sbox(0, zf, F.L, 0.5), 0, 0.05, "cal_cinza")
    # alpendre: piso, esteios de madeira e guarda-corpo baixo
    c.draped(det, -X, 0.0, X, da, 0.3, "piso_portugues", zf, step=5.0, side_mat="pedra")
    g = c.ground_at(0.0, 0.0) + 0.3
    for i in range(16):
        x = -X + 0.3 + (2 * X - 0.6) * i / 15
        det.box(x - 0.12, 0.18, g, x + 0.12, 0.42, H - 0.2, "madeira")
    det.box(-X, 0.1, H - 0.45, X, 0.5, H - 0.2, "madeira")
    ak.hip_roof_rect(main, 0.0, D / 2, 2 * X, D, 0.0, H, 27, "telha", overhang=0.7, soffit="madeira")
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 20, cam_el=10, lens=30, dist=60, alvo=(0.0, 6.0, 2.5))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c, fontes=["contorno OSM w363289192"])
