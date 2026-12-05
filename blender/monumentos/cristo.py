"""Alto do Cristo (Morro de São Pedro) — mirante OSM n5077763433, na Praça OSM w214343836.

Base fotográfica: foto do usuário (Cristo de braços abertos sobre rotunda cilíndrica envidraçada,
escadaria frontal com corrimãos). A orientação da estátua (voltada para o centro histórico) é
estimada: o OSM não registra para onde ela olha.
"""
import math

from shapely.geometry import Polygon, box as sbox

import archkit as ak
from archkit import Part, Frame, Op, relief, sweep
import common
from monumentos import estatuas

ID = "alto-do-cristo"
B = "concreto_branco"

ESTIMADO = [
    "orientação da estátua: voltada para o centro histórico (Praça Dom Epaminondas)",
    "dimensões (rotunda Ø13 m, estátua ~7,5 m) por proporção na foto",
    "lados e fundos da rotunda: repetição do pano de vidro fotografado",
]


def build():
    c = common.ctx(ID)
    az = common.azimuth_to_center(c)
    c.az = az
    c.anchor_frame(az)
    sqr = [(-9, -16), (9, -16), (9, 9), (-9, 9)]
    gmin, gmax = c.ground_range(sqr, step=3.0)
    zf = gmin - 1.0
    main = Part("cristo_volumes", lod=1)
    det = Part("cristo_detalhes", lod=0)
    R, z0, z1 = 6.5, 2.2, 5.6
    # embasamento (talude revestido) e piso
    main.lathe([(R + 7.5, zf), (R + 6.0, 0.0), (R + 2.2, z0 - 0.35), (R + 1.2, z0 - 0.2)], 32, "grama", smooth=True)
    main.lathe([(R + 1.2, z0 - 0.2), (R + 0.95, z0)], 32, "pedra", smooth=False, cap_top=True)
    # rotunda: pilares brancos e pano de vidro
    n = 16
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        p0 = (R * math.cos(a0), R * math.sin(a0))
        p1 = (R * math.cos(a1), R * math.sin(a1))
        F = Frame(p1, p0)  # anti-horário visto de cima -> normal para fora
        front = abs(((a0 + a1) / 2) - 1.5 * math.pi) < 0.45
        ops = [Op(F.L / 2, F.L - 0.45, z0, 3.0, kind="porta" if front else "janela", fill="vidro", frame="metal_branco",
                  depth=0.08, cols=2 if front else 1, rows=2, sill=False)]
        ak.wall(main, F, (0, z0, F.L, z1), B, ops, dpart=det)
        det.box(-0.22, -0.22, z0, 0.22, 0.22, z1, B, M=_at(p0, a0))
    # laje em balanço e guarda-corpo
    main.lathe([(R + 0.9, z1), (R + 0.9, z1 + 0.55), (0.0, z1 + 0.55)], 32, B, smooth=False)
    main.lathe([(R, z1 - 0.01), (R + 0.9, z1 - 0.01)], 32, B, smooth=False)
    m = 40
    for i in range(m):
        a = 2 * math.pi * i / m
        r = R + 0.7
        det.cylinder((r * math.cos(a), r * math.sin(a), z1 + 0.55), 0.03, 1.05, "metal_branco", segs=6, cap=False)
    det.lathe([(R + 0.66, z1 + 1.55), (R + 0.74, z1 + 1.55), (R + 0.74, z1 + 1.62), (R + 0.66, z1 + 1.62)], 40,
              "metal_branco", smooth=False)
    # pedestal e estátua
    zp = z1 + 0.55
    main.lathe([(1.55, 0.0), (1.55, 0.5), (1.25, 0.7), (1.15, 2.2), (1.35, 2.35), (1.35, 2.6)], 8, B,
               center=(0.0, 0.0, zp), smooth=False, cap_top=True, phase=math.pi / 8)
    estatuas.cristo(main, (0.0, 0.0, zp + 2.6), 7.5)
    # escadaria frontal (para -y) com corrimãos
    ys, ye = -R - 1.2, -R - 1.2 - 0.52 * 13
    for k in range(13):
        zz = z0 - 0.17 * (k + 1)
        ya = ys - 0.52 * k
        det.box(-2.6, ya - 0.52, zf, 2.6, ya, zz + 0.17, "pedra")
    for sx in (-2.75, 2.75):
        for k in range(0, 14, 3):
            ya = ys - 0.52 * k
            det.cylinder((sx, ya, z0 - 0.17 * k), 0.035, 0.95, "metal_cinza", segs=6, cap=False)
        det.strut((sx, ys, z0 + 0.95), (sx, ye, z0 - 0.17 * 13 + 0.95), 0.04, "metal_cinza", segs=6)
    # postes de iluminação laterais (como na foto)
    for sx in (-9.0, 9.0):
        det.cylinder((sx, -6.0, zf), 0.12, 10.5 - zf, "metal_cinza", segs=8)
        det.box(sx - 0.25, -6.9, 10.2, sx + 0.25, -5.6, 10.45, "metal_cinza")
        det.box(sx - 0.22, -6.85, 10.1, sx + 0.22, -5.65, 10.2, "lampada")
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=az, cam_el=6, lens=30, dist=42, alvo=(0.0, -2.0, 7.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["mirante OSM n5077763433 / praça w214343836", "foto do usuário"])


def _at(p, a):
    from mathutils import Matrix
    M = Matrix.Rotation(a, 4, "Z")
    M.translation = (p[0], p[1], 0.0)
    return M
