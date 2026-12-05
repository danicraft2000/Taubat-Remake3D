"""Estátua de Monteiro Lobato com a boneca Emília — obra de arte OSM n11780378334.

Base fotográfica: foto do usuário (escritor de pé, de terno e gravata, com a Emília à direita).
Altura da escultura estimada (~7 m) pela escala aparente da foto.
"""
import math

import archkit as ak
from archkit import Part
import common
from monumentos import estatuas

ID = "estatua-monteiro-lobato"
M_ = "estatua_cimento"

ESTIMADO = [
    "altura da escultura (~7 m) e do pedestal (~1,6 m) estimadas",
    "costas da escultura (não fotografadas)",
]


def build():
    c = common.ctx(ID)
    c.anchor_frame()
    sqr = [(-3, -3), (3, -3), (3, 3), (-3, 3)]
    gmin, _ = c.ground_range(sqr, step=1.5)
    zf = gmin - 0.8
    main = Part("lobato_volumes", lod=1)
    det = Part("lobato_detalhes", lod=0)
    # pedestal: base escalonada + bloco
    main.box(-2.4, -2.4, zf, 2.4, 2.4, 0.35, "pedra")
    main.box(-1.9, -1.9, 0.35, 1.9, 1.9, 1.6, "concreto")
    det.box(-2.0, -2.0, 1.45, 2.0, 2.0, 1.66, "pedra")
    estatuas.lobato(main, (0.25, 0.0, 1.66), 7.0, M_)
    estatuas.emilia(main, (-1.25, -0.25, 1.66), 2.4, M_)
    objs = [main.to_object(), det.to_object()]
    common.place(objs, c.B)
    cam = dict(cam_az=c.az + 20, cam_el=4, lens=35, dist=16, alvo=(0.0, 0.0, 5.0))
    return dict(id=ID, objs=objs, estimado=ESTIMADO, preview=cam, ctx=c,
                fontes=["obra de arte OSM n11780378334", "foto do usuário"])
