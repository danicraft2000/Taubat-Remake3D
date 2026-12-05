"""Figuras humanas para as estátuas (volumetria esculpida por primitivas suaves).

As proporções seguem as fotos do usuário; não há levantamento métrico das esculturas.
Referencial: figura de frente para -y local, eixo vertical em (x, y) do pé.
"""
import math

from mathutils import Vector
from shapely.geometry import Polygon

import archkit as ak


def cristo(part, base, H, mat="pedra_sabao"):
    """Cristo de braços abertos (silhueta em T com mangas pendentes). H = altura sem o pedestal."""
    x, y, z = base
    s = H / 7.5
    # túnica: seção elíptica que se alarga na barra e marca os ombros
    prof = [(1.05, 0.0), (1.0, 0.35), (0.86, 1.6), (0.7, 3.0), (0.62, 3.9), (0.66, 4.6), (0.7, 5.15), (0.66, 5.5),
            (0.42, 5.82), (0.18, 5.95)]
    part.lathe([(r * s, h * s) for r, h in prof], 20, mat, center=(x, y, z), sy=0.72)
    # dobras verticais da túnica
    for i in range(10):
        a = math.pi * (0.15 + 0.7 * i / 9) + math.pi
        for k in range(5):
            h0, h1 = 0.2 + k * 0.7, 0.2 + (k + 1) * 0.7
            r0 = (1.0 - 0.06 * k) * s
            p0 = (x + r0 * math.cos(a), y + 0.72 * r0 * math.sin(a), z + h0 * s)
            p1 = (x + (r0 - 0.08 * s) * math.cos(a), y + 0.72 * (r0 - 0.08 * s) * math.sin(a), z + h1 * s)
            part.strut(p0, p1, 0.07 * s, mat, segs=5)
    # braços abertos com mangas
    for sx in (-1, 1):
        sh = Vector((x + sx * 0.62 * s, y, z + 5.42 * s))
        el = Vector((x + sx * 1.9 * s, y - 0.02 * s, z + 5.48 * s))
        wr = Vector((x + sx * 3.05 * s, y - 0.06 * s, z + 5.5 * s))
        part.lathe([(0.27 * s, 0.0), (0.24 * s, (el - sh).length)], 10, mat,
                   M=_along(sh, el), cap_top=False, cap_bot=False)
        part.lathe([(0.24 * s, 0.0), (0.16 * s, (wr - el).length)], 10, mat, M=_along(el, wr), cap_top=True)
        part.sphere(tuple(wr + Vector((sx * 0.12 * s, 0, -0.02 * s))), 0.14 * s, mat, segs=8, rings=5)
        # manga pendente (pano sob o braço): lâmina vertical no plano x-z
        F = ak.Frame((x, y + 0.13 * s), (x + 1.0, y + 0.13 * s))
        pts = [(0.55 * s, 5.25 * s), (2.65 * s, 5.3 * s), (2.55 * s, 4.75 * s), (1.9 * s, 4.25 * s), (1.15 * s, 3.85 * s),
               (0.6 * s, 3.75 * s)]
        poly = Polygon([(sx * u, z + zz) for u, zz in pts]).buffer(0)
        ak.relief(part, F, poly, 0.0, 0.26 * s, mat, back=True)
    # pescoço, cabeça, cabelo e barba
    part.cylinder((x, y, z + 5.85 * s), 0.17 * s, 0.4 * s, mat, segs=10, cap=False)
    part.sphere((x, y - 0.02 * s, z + 6.55 * s), 0.34 * s, mat, segs=14, rings=9, sz=1.22)
    part.sphere((x, y + 0.08 * s, z + 6.5 * s), 0.38 * s, mat, segs=12, rings=8, sz=1.25)
    part.sphere((x, y - 0.2 * s, z + 6.22 * s), 0.2 * s, mat, segs=10, rings=6, sz=1.3)
    # pés sob a barra
    for sx in (-1, 1):
        part.box(x + sx * 0.25 * s - 0.12 * s, y - 0.95 * s, z, x + sx * 0.25 * s + 0.12 * s, y - 0.6 * s, z + 0.15 * s, mat)


def lobato(part, base, H, mat="estatua_cimento"):
    """Monteiro Lobato de pé, terno com colete e gravata, braços ao longo do corpo."""
    x, y, z = base
    s = H / 1.78
    # sapatos e pernas (calça)
    for sx in (-1, 1):
        px = x + sx * 0.11 * s
        part.box(px - 0.06 * s, y - 0.17 * s, z, px + 0.06 * s, y + 0.08 * s, z + 0.08 * s, mat)
        part.lathe([(0.085 * s, 0.0), (0.09 * s, 0.35 * s), (0.095 * s, 0.6 * s), (0.105 * s, 0.82 * s)], 12, mat,
                   center=(px, y - 0.02 * s, z + 0.07 * s))
    # paletó (seção elíptica), aberto embaixo
    prof = [(0.22, 0.78), (0.2, 0.92), (0.19, 1.05), (0.205, 1.22), (0.215, 1.36), (0.2, 1.44), (0.12, 1.5), (0.07, 1.52)]
    part.lathe([(r * s, h * s) for r, h in prof], 18, mat, center=(x, y, z), sy=0.62)
    # lapelas e gravata (relevo frontal)
    F = ak.Frame((x - 1.0, y - 0.127 * s), (x + 1.0, y - 0.127 * s))
    um = 1.0
    tie = Polygon([(um - 0.025 * s, z + 1.43 * s), (um + 0.025 * s, z + 1.43 * s), (um + 0.04 * s, z + 1.05 * s),
                   (um, z + 1.0 * s), (um - 0.04 * s, z + 1.05 * s)])
    ak.relief(part, F, tie, 0.0, 0.02 * s, mat)
    for sx in (-1, 1):
        lap = Polygon([(um + sx * 0.03 * s, z + 1.45 * s), (um + sx * 0.12 * s, z + 1.42 * s), (um + sx * 0.13 * s, z + 1.2 * s),
                       (um + sx * 0.05 * s, z + 1.02 * s)])
        ak.relief(part, F, lap, 0.0, 0.015 * s, mat)
    for k in range(3):
        ak.relief(part, F, Polygon([(um + 0.012 * s * math.cos(2 * math.pi * i / 8), z + (1.12 - 0.08 * k) * s +
                                     0.012 * s * math.sin(2 * math.pi * i / 8)) for i in range(8)]), 0.0, 0.02 * s, mat)
    # ombros e braços
    for sx in (-1, 1):
        sh = Vector((x + sx * 0.2 * s, y, z + 1.4 * s))
        el = Vector((x + sx * 0.25 * s, y + 0.01 * s, z + 1.1 * s))
        wr = Vector((x + sx * 0.235 * s, y - 0.04 * s, z + 0.85 * s))
        part.sphere(tuple(sh), 0.075 * s, mat, segs=10, rings=6)
        part.lathe([(0.07 * s, 0.0), (0.063 * s, (el - sh).length)], 10, mat, M=_along(sh, el))
        part.lathe([(0.063 * s, 0.0), (0.055 * s, (wr - el).length)], 10, mat, M=_along(el, wr), cap_top=True)
        part.sphere(tuple(wr + Vector((0, -0.005 * s, -0.06 * s))), 0.05 * s, mat, segs=8, rings=5, sz=1.4)
    # pescoço, cabeça (rosto alongado), cabelo penteado para trás
    part.cylinder((x, y, z + 1.48 * s), 0.055 * s, 0.09 * s, mat, segs=10, cap=False)
    part.sphere((x, y - 0.01 * s, z + 1.64 * s), 0.1 * s, mat, segs=14, rings=9, sz=1.25)
    part.sphere((x, y + 0.025 * s, z + 1.68 * s), 0.098 * s, mat, segs=12, rings=8, sz=1.1)
    for sx in (-1, 1):  # sobrancelhas marcantes
        part.box(x + sx * 0.045 * s - 0.03 * s, y - 0.105 * s, z + 1.665 * s, x + sx * 0.045 * s + 0.03 * s,
                 y - 0.085 * s, z + 1.68 * s, mat)
    part.box(x - 0.012 * s, y - 0.12 * s, z + 1.6 * s, x + 0.012 * s, y - 0.095 * s, z + 1.65 * s, mat)  # nariz


def emilia(part, base, H, mat="estatua_cimento"):
    """Boneca Emília (Sítio do Picapau Amarelo): vestido rodado, cabelo em cachos volumosos."""
    x, y, z = base
    s = H / 1.0
    for sx in (-1, 1):
        part.cylinder((x + sx * 0.06 * s, y, z), 0.035 * s, 0.32 * s, mat, segs=8)
    part.lathe([(0.24 * s, 0.3 * s), (0.2 * s, 0.4 * s), (0.12 * s, 0.6 * s), (0.1 * s, 0.68 * s), (0.06 * s, 0.72 * s)], 14, mat,
               center=(x, y, z + 0.0))
    part.sphere((x, y, z + 0.8 * s), 0.09 * s, mat, segs=12, rings=8)
    import random
    rnd = random.Random(5)
    for i in range(16):
        a = 2 * math.pi * i / 16
        rr = 0.1 * s
        part.sphere((x + rr * math.cos(a), y + 0.4 * rr * math.sin(a) + 0.03 * s, z + 0.82 * s + rnd.uniform(-0.06, 0.06) * s),
                    0.045 * s, mat, segs=6, rings=4)
    for sx in (-1, 1):
        part.strut((x + sx * 0.08 * s, y, z + 0.66 * s), (x + sx * 0.16 * s, y - 0.04 * s, z + 0.5 * s), 0.025 * s, mat,
                   segs=6, cap=True)


def _along(a, b):
    from mathutils import Matrix
    d = (b - a)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return Matrix.Translation(a) @ q.to_matrix().to_4x4()
