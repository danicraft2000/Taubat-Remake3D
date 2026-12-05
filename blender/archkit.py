"""
archkit — biblioteca de modelagem arquitetônica procedural para Blender (bpy).

Usada pelos scripts de cada monumento (blender/monumentos/*.py). Gera geometria
limpa para jogo (sem booleanos): paredes com vãos reais (recuo, ombreiras,
vergas, arcos plenos/abatidos/ogivais), esquadrias com caixilhos, cornijas por
varredura de perfil, colunas e cúpulas por revolução, telhados, balaústres,
gradis, letreiros e torres treliçadas.

Convenções
- Unidades em metros. Eixos do Blender: X = leste, Y = norte, Z = cima.
  O exportador glTF (Y-up) converte para (x, z, -y), o mesmo referencial do app web.
- Polígonos de planta em sentido anti-horário (CCW). Em cada aresta, a normal
  externa fica à DIREITA do sentido de percurso e a coordenada u da parede cresce
  para a direita de quem olha a fachada de fora.
- Coordenadas de fachada: (u, w, z) = (ao longo da parede, para fora, para cima).
- UV: projeção planar por face em metros / tamanho do ladrilho da textura
  (material['tile_m']); telhados ficam com v subindo a água.
"""
import math
import os

import bpy
import bmesh
import numpy as np
import mapbox_earcut as earcut
from mathutils import Vector, Matrix
from shapely.geometry import Polygon, MultiPolygon, box as sbox, LineString
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "web", "public", "textures")
OUT = os.path.join(ROOT, "web", "public", "models")
FONTS = "/usr/share/fonts/truetype"

TEX_TILE = {"plaster": 2.5, "brick": 1.0, "roof_tile": 2.0, "metal_sheet": 1.2, "concrete": 3.0,
            "granite": 1.2, "pavers": 1.0, "portuguese_pavement": 2.0, "asphalt": 4.0, "grass": 4.0,
            "soil": 3.0, "wood": 1.2, "painted_metal": 1.0, "water": 6.0, "roof_flat": 3.0, "bark": 1.0}


# ======================================================================= materiais
def lin(c):
    """sRGB (0-1) -> linear."""
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


# Paleta (cores sRGB amostradas das fotos de referência quando disponíveis)
PRESETS = {
    # rebocos / pinturas a cal
    "cal_branca": dict(tex="plaster", color="#f1efe8"),
    "cal_gelo": dict(tex="plaster", color="#e9e4d6"),
    "cal_creme": dict(tex="plaster", color="#eadcb8"),
    "cal_marfim": dict(tex="plaster", color="#f1e8cf"),
    "cal_marrom": dict(tex="plaster", color="#4b3b31"),
    "cal_verde_claro": dict(tex="plaster", color="#9fb5a6"),
    "cal_amarela": dict(tex="plaster", color="#efd795"),
    "cupula": dict(tex="metal_sheet", color="#a3b9c6", metal=0.3),
    "cal_amarela_forte": dict(tex="plaster", color="#f2c230"),
    "cal_ocre": dict(tex="plaster", color="#d9a441"),
    "cal_vermelha": dict(tex="plaster", color="#d4532f"),
    "cal_azul": dict(tex="plaster", color="#2f63b8"),
    "cal_azul_claro": dict(tex="plaster", color="#9fc0e6"),
    "cal_laranja": dict(tex="plaster", color="#e0753a"),
    "cal_cinza": dict(tex="plaster", color="#b9b6ae"),
    "cal_verde": dict(tex="plaster", color="#7d9a6a"),
    "cal_rosa": dict(tex="plaster", color="#e3b7a6"),
    "concreto": dict(tex="concrete", color="#d8d6d0"),
    "concreto_escuro": dict(tex="concrete", color="#8f8c86"),
    "concreto_branco": dict(tex="concrete", color="#f4f3ef"),
    "pedra": dict(tex="granite", color="#d2d0cb"),
    "pedra_escura": dict(tex="granite", color="#8e8a84"),
    "tijolo": dict(tex="brick", color="#ffffff"),
    "tijolo_velho": dict(tex="brick", color="#d8c2b4"),
    "telha": dict(tex="roof_tile", color="#ffffff"),
    "telha_escura": dict(tex="roof_tile", color="#b49c90"),
    "laje": dict(tex="roof_flat", color="#cfcac0"),
    "telha_metal": dict(tex="metal_sheet", color="#c9ccd0"),
    "telha_metal_azul": dict(tex="metal_sheet", color="#6f9fd0"),
    "telha_metal_branca": dict(tex="metal_sheet", color="#f0f0ee"),
    "telha_metal_verde": dict(tex="metal_sheet", color="#6d8f6b"),
    "metal_branco": dict(tex="painted_metal", color="#f2f2f0"),
    "metal_azul": dict(tex="painted_metal", color="#2a5db0"),
    "metal_azul_escuro": dict(tex="painted_metal", color="#1d3f8a"),
    "metal_laranja": dict(tex="painted_metal", color="#e8602c"),
    "metal_vermelho": dict(tex="painted_metal", color="#c8202a"),
    "metal_cinza": dict(tex="painted_metal", color="#8d9196"),
    "metal_verde": dict(tex="painted_metal", color="#2f6b45"),
    "metal_amarelo": dict(tex="painted_metal", color="#f1c232"),
    "aco": dict(color="#a9adb2", rough=0.35, metal=1.0),
    "aco_galvanizado": dict(tex="painted_metal", color="#b8bcbf", metal=0.8),
    "ferro": dict(color="#1c1d1f", rough=0.55, metal=0.6),
    "ferro_verde": dict(color="#1f3b2b", rough=0.5, metal=0.5),
    "madeira": dict(tex="wood", color="#a87a55"),
    "madeira_escura": dict(tex="wood", color="#6e4a33"),
    "madeira_verde": dict(tex="wood", color="#4d7a58"),
    "madeira_azul": dict(tex="wood", color="#3d67a8"),
    "madeira_branca": dict(tex="wood", color="#f2f0ea"),
    "madeira_vermelha": dict(tex="wood", color="#9a3b2a"),
    "porta_metal": dict(tex="metal_sheet", color="#9aa0a6"),
    "vidro": dict(color="#1b2630", rough=0.06, metal=0.55),
    "vidro_aceso": dict(color="#1b2630", rough=0.06, metal=0.55, emit="#ffd9a0", emit_str=0.0),
    "vidro_verde": dict(color="#2c6a5e", rough=0.05, metal=0.6),
    "vidro_azul": dict(color="#2a4d6e", rough=0.05, metal=0.6),
    "vidro_claro": dict(color="#6f8794", rough=0.05, metal=0.5),
    "vidro_vitral": dict(color="#3a2c5a", rough=0.15, metal=0.2, emit="#c89a5a", emit_str=0.0),
    "vao_escuro": dict(color="#121212", rough=0.9),
    "dourado": dict(color="#c9a43a", rough=0.3, metal=1.0),
    "bronze": dict(color="#6b4f33", rough=0.45, metal=0.9),
    "pedra_sabao": dict(tex="concrete", color="#e8e6df"),
    "estatua_cimento": dict(tex="concrete", color="#a29d93"),
    "grama": dict(tex="grass", color="#ffffff"),
    "terra": dict(tex="soil", color="#ffffff"),
    "piso_portugues": dict(tex="portuguese_pavement", color="#ffffff"),
    "piso_intertravado": dict(tex="pavers", color="#ffffff"),
    "asfalto": dict(tex="asphalt", color="#ffffff"),
    "agua": dict(tex="water", color="#ffffff", rough=0.05),
    "letreiro_vermelho": dict(color="#d0161e", rough=0.4, emit="#ff2a2a", emit_str=0.0),
    "letreiro_branco": dict(color="#f5f5f5", rough=0.4, emit="#ffffff", emit_str=0.0),
    "letreiro_azul": dict(color="#1f4fa8", rough=0.4, emit="#3c7bff", emit_str=0.0),
    "letreiro_laranja": dict(color="#f07a1a", rough=0.4, emit="#ff8a2a", emit_str=0.0),
    "letreiro_preto": dict(color="#1a1a1a", rough=0.5),
    "letreiro_dourado": dict(color="#b8913a", rough=0.35, metal=0.9),
    "relogio": dict(img="clock_face_albedo.png", color="#ffffff", rough=0.5, uv_fixed=True,
                    emit="#fff3d6", emit_str=0.0),
    "lampada": dict(color="#fff6e0", rough=0.3, emit="#ffe2b0", emit_str=0.0),
    "luz_aviacao": dict(color="#ff2a1a", rough=0.3, emit="#ff1a0a", emit_str=0.0),
    "borracha": dict(color="#2a2a2a", rough=0.9),
    "lona_branca": dict(color="#f4f4f2", rough=0.8, double=True),
    "lona_verde": dict(color="#5d8a68", rough=0.8, double=True),
    "letreiro_verde": dict(color="#2f7d3a", rough=0.5),
    "cal_amarela_itaim": dict(tex="plaster", color="#e6b62e"),
    "bandeira": dict(color="#1f3f8f", rough=0.8, double=True),
    "lona_azul": dict(color="#3d6fb0", rough=0.8, double=True),
    "lona_laranja": dict(color="#d97a3a", rough=0.8, double=True),
    "porta_enrolar": dict(tex="metal_sheet", color="#e6dcc2"),
    "estrutura_escura": dict(tex="painted_metal", color="#3a3d42", metal=0.6),
}


def _gltf_output_group():
    g = bpy.data.node_groups.get("glTF Material Output")
    if g is None:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return g


def _img(nodes, fname, noncolor=False):
    im = bpy.data.images.load(os.path.join(TEX, fname), check_existing=True)
    if noncolor:
        im.colorspace_settings.name = "Non-Color"
    t = nodes.new("ShaderNodeTexImage")
    t.image = im
    return t


def material(name):
    """Material PBR do preset `name` (criado uma vez por cena)."""
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    p = PRESETS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not p.get("double", False)
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    bsdf = N.get("Principled BSDF")
    col = p.get("color", "#ffffff")
    col = hexrgb(col) if isinstance(col, str) else col
    lc = lin(col) + (1.0,)
    tex = p.get("tex")
    m["tile_m"] = p.get("tile", TEX_TILE.get(tex, 2.0))
    m["uv_fixed"] = bool(p.get("uv_fixed", False))
    if tex:
        a = _img(N, f"{tex}_albedo.jpg" if os.path.exists(os.path.join(TEX, f"{tex}_albedo.jpg")) else f"{tex}_albedo.png")
        n = _img(N, f"{tex}_normal.jpg", True)
        o = _img(N, f"{tex}_orm.jpg", True)
        mix = N.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        mix.inputs[7].default_value = lc
        L.new(a.outputs["Color"], mix.inputs[6])
        L.new(mix.outputs[2], bsdf.inputs["Base Color"])
        nm = N.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = p.get("nstr", 1.0)
        L.new(n.outputs["Color"], nm.inputs["Color"])
        L.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
        sep = N.new("ShaderNodeSeparateColor")
        L.new(o.outputs["Color"], sep.inputs["Color"])
        L.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        if "metal" in p:
            bsdf.inputs["Metallic"].default_value = p["metal"]
        else:
            L.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        g = N.new("ShaderNodeGroup")
        g.node_tree = _gltf_output_group()
        L.new(sep.outputs["Red"], g.inputs["Occlusion"])
    elif p.get("img"):
        a = _img(N, p["img"])
        L.new(a.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = p.get("rough", 0.5)
        bsdf.inputs["Metallic"].default_value = p.get("metal", 0.0)
    else:
        bsdf.inputs["Base Color"].default_value = lc
        bsdf.inputs["Roughness"].default_value = p.get("rough", 0.5)
        bsdf.inputs["Metallic"].default_value = p.get("metal", 0.0)
    if p.get("emit"):
        # intensidade 0 no arquivo: o app web acende à noite (materiais 'lit')
        e = hexrgb(p["emit"])
        bsdf.inputs["Emission Color"].default_value = lin(e) + (1.0,)
        bsdf.inputs["Emission Strength"].default_value = max(p.get("emit_str", 0.0), 0.0) or 1.0
        m["noturno"] = True
    m.diffuse_color = lc
    return m


# ======================================================================= geometria base
def newell(pts):
    n = Vector((0.0, 0.0, 0.0))
    k = len(pts)
    for i in range(k):
        a, b = pts[i], pts[(i + 1) % k]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def tri2d(outer, holes=()):
    """Triangulação (earcut) de polígono 2D com furos -> (verts, tris)."""
    outer = [tuple(p) for p in outer]
    if len(outer) > 1 and outer[0] == outer[-1]:
        outer = outer[:-1]
    hs = []
    for h in holes:
        h = [tuple(p) for p in h]
        if len(h) > 1 and h[0] == h[-1]:
            h = h[:-1]
        if len(h) >= 3:
            hs.append(h)
    verts = outer + [p for h in hs for p in h]
    rings = [len(outer)]
    c = len(outer)
    for h in hs:
        c += len(h)
        rings.append(c)
    idx = earcut.triangulate_float64(np.asarray(verts, dtype=np.float64).reshape(-1, 2),
                                     np.asarray(rings, dtype=np.uint32))
    return verts, np.asarray(idx).reshape(-1, 3)


def polys_of(geom):
    """Lista de Polygons (orientados: externo CCW, furos CW) de qualquer geometria shapely."""
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [orient(geom, 1.0)] if geom.area > 1e-6 else []
    if hasattr(geom, "geoms"):
        out = []
        for g in geom.geoms:
            out += polys_of(g)
        return out
    return []


def ring_pts(ring):
    c = list(ring.coords)
    return c[:-1] if c[0] == c[-1] else c


class Part:
    """Acumula geometria (bmesh) com materiais; vira um objeto do Blender."""

    def __init__(self, name, lod=0):
        self.name = name
        self.lod = lod          # 0 = detalhe (só LOD0); 1 = volume principal (LOD0 e LOD1)
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.fix = self.bm.faces.layers.int.new("fixuv")
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    # -- faces
    def face(self, pts, mat, out=None, uvs=None, smooth=False):
        pts = [Vector(p) for p in pts]
        if out is not None and len(pts) >= 3:
            if newell(pts).dot(Vector(out)) < 0:
                pts.reverse()
                if uvs:
                    uvs = list(reversed(uvs))
        vs = [self.bm.verts.new(p) for p in pts]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.mi(mat)
        f.smooth = smooth
        if uvs:
            for l, uv in zip(f.loops, uvs):
                l[self.uv].uv = uv
            f[self.fix] = 1
        return f

    def poly(self, outer2d, holes2d, to3d, mat, out, uvfn=None):
        """Polígono plano (com furos) triangulado; to3d(x, y) -> Vector."""
        verts, tris = tri2d(outer2d, holes2d)
        if len(tris) == 0:
            return
        V = [self.bm.verts.new(to3d(*p)) for p in verts]
        mi = self.mi(mat)
        o = Vector(out)
        for a, b, c in tris:
            vv = [V[a], V[b], V[c]]
            n = (vv[1].co - vv[0].co).cross(vv[2].co - vv[0].co)
            if n.dot(o) < 0:
                vv = [vv[0], vv[2], vv[1]]
            try:
                f = self.bm.faces.new(vv)
            except ValueError:
                continue
            f.material_index = mi
            f.smooth = False
            if uvfn:
                for l in f.loops:
                    l[self.uv].uv = uvfn(l.vert.co)
                f[self.fix] = 1

    def flat(self, ring, z, mat, out=(0, 0, 1), holes=()):
        """Polígono horizontal (côncavo ou com furos) triangulado na cota z."""
        self.poly([tuple(p) for p in ring], [list(h) for h in holes], lambda x, y: Vector((x, y, z)), mat, out)

    def grid(self, rows, mat, closed=False, smooth=True, cap0=False, cap1=False):
        """Malha de linhas de pontos (rows[k][j]); faces com normal pela regra da mão direita
        (j cresce no sentido anti-horário visto de fora, k cresce para cima)."""
        mi = self.mi(mat)
        V = []
        for row in rows:
            V.append([self.bm.verts.new(p) for p in row])
        n = len(rows[0])
        jm = n if closed else n - 1
        for k in range(len(rows) - 1):
            for j in range(jm):
                j2 = (j + 1) % n
                q = [V[k][j], V[k][j2], V[k + 1][j2], V[k + 1][j]]
                # remove vértices repetidos (polos)
                qq = []
                for v in q:
                    if not qq or (v.co - qq[-1].co).length > 1e-7:
                        qq.append(v)
                if len(qq) > 1 and (qq[0].co - qq[-1].co).length < 1e-7:
                    qq.pop()
                if len(qq) < 3:
                    continue
                try:
                    f = self.bm.faces.new(qq)
                except ValueError:
                    continue
                f.material_index = mi
                f.smooth = smooth
        if cap0:
            self.face([v.co.copy() for v in V[0]], mat, out=(0, 0, -1))
        if cap1:
            self.face([v.co.copy() for v in V[-1]], mat, out=(0, 0, 1))
        return V

    # -- sólidos simples
    def box(self, x0, y0, z0, x1, y1, z1, mat, M=None, skip=(), mat_top=None):
        M = M or Matrix.Identity(4)
        P = lambda x, y, z: M @ Vector((x, y, z))
        R = M.to_3x3()
        c = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0),
             P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]
        F = {"bottom": ([0, 3, 2, 1], (0, 0, -1)), "top": ([4, 5, 6, 7], (0, 0, 1)),
             "s": ([0, 1, 5, 4], (0, -1, 0)), "e": ([1, 2, 6, 5], (1, 0, 0)),
             "n": ([2, 3, 7, 6], (0, 1, 0)), "w": ([3, 0, 4, 7], (-1, 0, 0))}
        for k, (idx, o) in F.items():
            if k in skip:
                continue
            self.face([c[i] for i in idx], mat_top if (k == "top" and mat_top) else mat, out=R @ Vector(o))

    def prism(self, poly, z0, z1, mat, mat_top=None, top=True, bottom=False, holes=(), M=None, mat_bot=None):
        """Extrusão vertical de polígono 2D (CCW) com furos opcionais."""
        M = M or Matrix.Identity(4)
        R = M.to_3x3()
        poly = [tuple(p) for p in poly]
        rings = [poly] + [list(h) for h in holes]
        for ri, ring in enumerate(rings):
            k = len(ring)
            for i in range(k):
                a, b = ring[i], ring[(i + 1) % k]
                e = Vector((b[0] - a[0], b[1] - a[1], 0))
                if e.length < 1e-6:
                    continue
                o = Vector((e.y, -e.x, 0))  # direita do percurso
                if ri > 0:
                    pass  # furos: chamar com orientação CW -> direita aponta para dentro do furo
                self.face([M @ Vector((a[0], a[1], z0)), M @ Vector((b[0], b[1], z0)),
                           M @ Vector((b[0], b[1], z1)), M @ Vector((a[0], a[1], z1))], mat, out=R @ o)
        if top:
            self.poly(poly, holes, lambda x, y: M @ Vector((x, y, z1)), mat_top or mat, R @ Vector((0, 0, 1)))
        if bottom:
            self.poly(poly, holes, lambda x, y: M @ Vector((x, y, z0)), mat_bot or mat, R @ Vector((0, 0, -1)))

    def lathe(self, profile, segs, mat, center=(0, 0, 0), smooth=True, cap_top=False, cap_bot=False,
              phase=0.0, sx=1.0, sy=1.0, arc=None, M=None):
        """Sólido de revolução. profile: [(r, z)] de baixo para cima."""
        M = M or Matrix.Identity(4)
        cx, cy, cz = center
        closed = arc is None
        a0, a1 = (0.0, 2 * math.pi) if arc is None else arc
        n = segs if closed else segs + 1
        rows = []
        for r, z in profile:
            row = []
            for j in range(n):
                t = a0 + (a1 - a0) * j / segs + phase
                row.append(M @ Vector((cx + r * sx * math.cos(t), cy + r * sy * math.sin(t), cz + z)))
            rows.append(row)
        V = self.grid(rows, mat, closed=closed, smooth=smooth)
        if cap_bot and profile[0][0] > 1e-6:
            self.face([v.co.copy() for v in V[0]], mat, out=M.to_3x3() @ Vector((0, 0, -1)))
        if cap_top and profile[-1][0] > 1e-6:
            self.face([v.co.copy() for v in V[-1]], mat, out=M.to_3x3() @ Vector((0, 0, 1)))
        return V

    def cylinder(self, c, r, h, mat, segs=16, cap=True, smooth=True, r2=None):
        self.lathe([(r, 0), (r if r2 is None else r2, h)], segs, mat, center=c, smooth=smooth,
                   cap_top=cap, cap_bot=False)

    def sphere(self, c, r, mat, segs=16, rings=8, sz=1.0, lower=True):
        prof = []
        k0 = 0 if lower else rings // 2
        for k in range(k0, rings + 1):
            t = -math.pi / 2 + math.pi * k / rings
            prof.append((r * math.cos(t), r * math.sin(t) * sz))
        self.lathe(prof, segs, mat, center=c)

    def strut(self, a, b, r, mat, segs=6, cap=False):
        """Barra cilíndrica entre dois pontos (treliças, cabos, gradis)."""
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        if L < 1e-6:
            return
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        M = Matrix.Translation(a) @ q.to_matrix().to_4x4()
        self.lathe([(r, 0), (r, L)], segs, mat, M=M, smooth=True, cap_top=cap, cap_bot=cap)

    def beam(self, a, b, w, h, mat, up=(0, 0, 1)):
        """Barra de seção retangular entre dois pontos."""
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        if L < 1e-6:
            return
        x = d / L
        upv = Vector(up)
        if abs(x.dot(upv)) > 0.99:
            upv = Vector((1, 0, 0))
        y = upv.cross(x).normalized()
        z = x.cross(y)
        M = Matrix((x, y, z)).transposed().to_4x4()
        M.translation = a
        self.box(0, -w / 2, -h / 2, L, w / 2, h / 2, mat, M=M)

    # -- finalização
    def to_object(self, coll=None):
        bm = self.bm
        # Faces criadas com faces.new() ficam com normal (0, 0, 0) até normal_update(): sem isto a
        # projeção UV abaixo pulava todas as faces (UV constante = textura de um texel só).
        bm.normal_update()
        # UV planar por face (metros / ladrilho)
        mats = [material(m) for m in self.mats]
        for f in bm.faces:
            if f[self.fix]:
                continue
            mat = mats[f.material_index]
            tile = float(mat.get("tile_m", 2.0))
            n = f.normal
            if n.length < 1e-9:
                continue
            if abs(n.z) > 0.999:
                t, b = Vector((1, 0, 0)), Vector((0, 1, 0))
            else:
                t = Vector((0, 0, 1)).cross(n).normalized()
                b = n.cross(t).normalized()
            for l in f.loops:
                p = l.vert.co
                l[self.uv].uv = (p.dot(t) / tile, p.dot(b) / tile)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.normal_update()
        # arestas vivas entre faces suaves com ângulo grande
        for e in bm.edges:
            if len(e.link_faces) == 2:
                f1, f2 = e.link_faces
                if f1.smooth and f2.smooth and f1.normal.angle(f2.normal, 0) > math.radians(38):
                    e.smooth = False
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        ob["lod"] = self.lod
        (coll or bpy.context.scene.collection).objects.link(ob)
        return ob


# ======================================================================= planta e referenciais
def ccw(poly):
    p = Polygon(poly)
    return ring_pts(orient(p, 1.0).exterior)


def offset_path(path, d, closed=True):
    """Desloca uma polilinha (CCW) para fora (direita) por d, com esquadrias em meia-esquadria."""
    k = len(path)
    P = [Vector((p[0], p[1])) for p in path]
    out = []
    for i in range(k):
        if not closed and i == 0:
            e = (P[1] - P[0]).normalized()
            out.append(P[0] + Vector((e.y, -e.x)) * d)
            continue
        if not closed and i == k - 1:
            e = (P[-1] - P[-2]).normalized()
            out.append(P[-1] + Vector((e.y, -e.x)) * d)
            continue
        a = (P[i] - P[i - 1]).normalized()
        b = (P[(i + 1) % k] - P[i]).normalized()
        na, nb = Vector((a.y, -a.x)), Vector((b.y, -b.x))
        s = 1 + na.dot(nb)
        if s < 0.15:
            s = 0.15
        out.append(P[i] + (na + nb) * (d / s))
    return [(v.x, v.y) for v in out]


class Frame:
    """Referencial de fachada: origem em p0 (2D), u ao longo de p0->p1, w para fora (direita), z para cima."""

    def __init__(self, p0, p1, z=0.0):
        self.o = Vector((p0[0], p0[1], z))
        d = Vector((p1[0] - p0[0], p1[1] - p0[1], 0.0))
        self.L = d.length
        self.t = d / self.L
        self.n = Vector((self.t.y, -self.t.x, 0.0))
        self.Z = Vector((0, 0, 1))

    def P(self, u, w=0.0, z=0.0):
        return self.o + self.t * u + self.n * w + self.Z * z

    def dir(self, du, dw, dz):
        return self.t * du + self.n * dw + self.Z * dz

    def M(self, u=0.0, w=0.0, z=0.0):
        """Matriz local (x=u, y=w, z) -> mundo (pode ser espelhada; use 'out' nas faces)."""
        m = Matrix((self.t, self.n, self.Z)).transposed().to_4x4()
        m.translation = self.P(u, w, z)
        return m

    def rot(self, u=0.0, w=0.0, z=0.0):
        """Matriz de rotação própria (x = u, y = -w para dentro, z): sem espelhamento."""
        m = Matrix((self.t, -self.n, self.Z)).transposed().to_4x4()
        m.translation = self.P(u, w, z)
        return m


def frames_of(poly, z=0.0):
    poly = ccw(poly)
    return [Frame(poly[i], poly[(i + 1) % len(poly)], z) for i in range(len(poly))]


# ======================================================================= vãos e relevos
def arch_pts(u0, u1, zs, kind="semi", rise=None, segs=12):
    """Curva do arco da ombreira esquerda (u0, zs) até a direita (u1, zs)."""
    w = u1 - u0
    um = (u0 + u1) / 2
    if kind == "semi":
        r = w / 2
        return [(um - r * math.cos(math.pi * i / segs), zs + r * math.sin(math.pi * i / segs)) for i in range(segs + 1)]
    if kind == "segment":
        h = rise if rise else w * 0.18
        R = (h * h + w * w / 4) / (2 * h)
        cz = zs + h - R
        a = math.asin((w / 2) / R)
        return [(um + R * math.sin(-a + 2 * a * i / segs), cz + R * math.cos(-a + 2 * a * i / segs)) for i in range(segs + 1)]
    if kind == "pointed":
        h = rise if rise else w * 0.87
        R = (h * h + w * w / 4) / w
        cl = u0 + R
        ta = math.acos(max(-1.0, min(1.0, (um - cl) / R)))
        half = max(2, segs // 2)
        left = []
        for i in range(half + 1):
            th = math.pi - (math.pi - ta) * i / half
            left.append((cl + R * math.cos(th), zs + R * math.sin(th)))
        right = [(u0 + u1 - x, z) for x, z in reversed(left[:-1])]
        return left + right
    if kind == "trefoil":
        pts = arch_pts(u0, u1, zs, "pointed", rise, segs)
        return pts
    return [(u0, zs), (u1, zs)]


def opening_shape(u0, u1, z0, z1, arch=None, rise=None, segs=12):
    """Polígono (u, z) de um vão: retângulo de z0 a z1 (nascença) + arco opcional."""
    if not arch:
        return [(u0, z0), (u1, z0), (u1, z1), (u0, z1)]
    a = arch_pts(u0, u1, z1, arch, rise, segs)
    return [(u0, z0), (u1, z0)] + list(reversed(a))


def relief(part, F, geom, w0, w1, mat, front=True, back=False, sides=True, mat_side=None):
    """Extrusão no plano da fachada: polígono(s) shapely em (u, z) entre w0 e w1."""
    for pg in polys_of(geom):
        ext = ring_pts(pg.exterior)
        hol = [ring_pts(h) for h in pg.interiors]
        if front:
            part.poly(ext, hol, lambda u, z: F.P(u, w1, z), mat, F.n)
        if back:
            part.poly(ext, hol, lambda u, z: F.P(u, w0, z), mat, -F.n)
        if sides:
            for ring in [ext] + hol:
                k = len(ring)
                for i in range(k):
                    a, b = ring[i], ring[(i + 1) % k]
                    eu, ez = b[0] - a[0], b[1] - a[1]
                    if abs(eu) + abs(ez) < 1e-7:
                        continue
                    o = F.dir(ez, 0, -eu)
                    part.face([F.P(a[0], w0, a[1]), F.P(b[0], w0, b[1]), F.P(b[0], w1, b[1]), F.P(a[0], w1, a[1])],
                              mat_side or mat, out=o)


class Op:
    """Especificação de vão. kind: 'janela', 'porta', 'cego' (nicho), 'vazio' (abertura escura), 'vitral'."""

    def __init__(self, u, w, z0, h, kind="janela", arch=None, rise=None, depth=0.22, fill=None,
                 frame="madeira_branca", cols=2, rows=2, transom=True, surround=None, sill=True,
                 keystone=False, cap=None, shutters=None, balcony=None, grille=False, lit=None, segs=12,
                 forma=None):
        self.forma = forma
        if forma == "circulo":
            h = w
        self.u0, self.u1 = u - w / 2, u + w / 2
        self.z0, self.z1 = z0, z0 + h
        self.kind, self.arch, self.rise, self.depth = kind, arch, rise, depth
        self.fill = fill
        self.frame, self.cols, self.rows, self.transom = frame, cols, rows, transom
        self.surround, self.sill, self.keystone, self.cap = surround, sill, keystone, cap
        self.shutters, self.balcony, self.grille, self.lit, self.segs = shutters, balcony, grille, lit, segs

    @property
    def shape(self):
        if self.forma == "circulo":
            r = (self.u1 - self.u0) / 2
            cu, cz = (self.u0 + self.u1) / 2, (self.z0 + self.z1) / 2
            return Polygon([(cu + r * math.cos(2 * math.pi * i / 20), cz + r * math.sin(2 * math.pi * i / 20)) for i in range(20)])
        if self.forma == "quadrifolio":
            r = (self.u1 - self.u0) / 2
            cu, cz = (self.u0 + self.u1) / 2, (self.z0 + self.z1) / 2
            g = None
            for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
                c = Polygon([(cu + 0.45 * r * math.cos(a) + 0.55 * r * math.cos(2 * math.pi * i / 16),
                              cz + 0.45 * r * math.sin(a) + 0.55 * r * math.sin(2 * math.pi * i / 16)) for i in range(16)])
                g = c if g is None else g.union(c)
            return g.simplify(0.01)
        return Polygon(opening_shape(self.u0, self.u1, self.z0, self.z1, self.arch, self.rise, self.segs))

    @property
    def top(self):
        return self.shape.bounds[3]


_rng = np.random.default_rng(7)


def wall(part, F, outline, mat, ops=(), depth=None, dpart=None):
    """Parede plana com vãos. outline: polígono (u, z) ou (u0, z0, u1, z1).
    dpart: Part para os detalhes (caixilhos, molduras); por padrão a própria part."""
    dpart = dpart or part
    if isinstance(outline, tuple) and len(outline) == 4 and not isinstance(outline[0], (tuple, list)):
        u0, z0, u1, z1 = outline
        outline = [(u0, z0), (u1, z0), (u1, z1), (u0, z1)]
    W = Polygon(outline)
    holes = unary_union([o.shape for o in ops]) if ops else None
    body = W.difference(holes) if holes is not None else W
    relief(part, F, body, -0.0, 0.0, mat, front=True, sides=False)
    for o in ops:
        sh = o.shape.intersection(W)
        if sh.is_empty:
            continue
        d = o.depth
        if o.kind == "furo":      # só o recorte (o vão é construído por outra função)
            deco_opening(dpart, F, o, mat)
            continue
        # ombreiras/vergas (faces internas do vão)
        for pg in polys_of(sh):
            ring = ring_pts(pg.exterior)
            k = len(ring)
            for i in range(k):
                a, b = ring[i], ring[(i + 1) % k]
                eu, ez = b[0] - a[0], b[1] - a[1]
                if abs(eu) + abs(ez) < 1e-7:
                    continue
                inward = F.dir(-ez, 0, eu)  # esquerda do percurso CCW = para dentro do vão
                part.face([F.P(a[0], 0, a[1]), F.P(b[0], 0, b[1]), F.P(b[0], -d, b[1]), F.P(a[0], -d, a[1])],
                          mat, out=inward)
        fill_opening(part, dpart, F, o, sh)
        deco_opening(dpart, F, o, mat)


def fill_opening(part, dpart, F, o, sh):
    d = o.depth
    kind = o.kind
    if kind == "cego":
        relief(part, F, sh, -d, -d, o.fill or "cal_branca", sides=False)
        return
    if kind == "vazio":
        relief(part, F, sh, -d, -d, o.fill or "vao_escuro", sides=False)
        return
    if kind == "veneziana":  # janela fechada com venezianas de madeira
        x0, z0, x1, z1 = sh.bounds
        relief(part, F, sh, -d, -d, o.fill or "madeira", sides=False)
        sl = None
        k = 0.0
        while z0 + 0.08 + k < z1 - 0.05:
            r = sbox(x0, z0 + 0.06 + k, x1, z0 + 0.1 + k)
            sl = r if sl is None else sl.union(r)
            k += 0.09
        if sl is not None:
            relief(dpart, F, sl.intersection(sh), -d, -d + 0.035, o.fill or "madeira")
        relief(dpart, F, sh.difference(sh.buffer(-0.07, join_style=2)).union(
            sbox((x0 + x1) / 2 - 0.03, z0, (x0 + x1) / 2 + 0.03, z1).intersection(sh)), -d, -d + 0.05, o.frame)
        return
    if kind == "enrolar":   # porta de enrolar (comércio): chapa + caixa do rolo
        relief(part, F, sh, -d, -d, o.fill or "porta_enrolar", sides=False)
        x0, z0, x1, z1 = sh.bounds
        relief(dpart, F, sbox(x0, z1 - 0.28, x1, z1), -d, -d + 0.12, "metal_cinza")
        return
    if kind == "porta":
        fill = o.fill or "madeira_escura"
    elif kind == "vitral":
        fill = o.fill or "vidro_vitral"
    else:
        lit = o.lit if o.lit is not None else (_rng.random() < 0.35)
        fill = o.fill or ("vidro_aceso" if lit else "vidro")
    relief(part, F, sh, -d, -d, fill, sides=False)
    # caixilhos
    fw = 0.06 if kind != "porta" else 0.09
    inner = sh.buffer(-fw, join_style=2)
    bars = sh.difference(inner)
    x0, z0, x1, z1 = sh.bounds
    zs = o.z1
    bw = 0.045 if kind != "porta" else 0.07
    if o.cols > 1:
        for i in range(1, o.cols):
            u = x0 + (x1 - x0) * i / o.cols
            bars = bars.union(sbox(u - bw / 2, z0, u + bw / 2, z1).intersection(sh))
    if o.rows > 1:
        top = zs if (o.arch and o.transom) else z1
        for i in range(1, o.rows):
            z = z0 + (top - z0) * i / o.rows
            bars = bars.union(sbox(x0, z - bw / 2, x1, z + bw / 2).intersection(sh))
    if o.arch and o.transom:
        bars = bars.union(sbox(x0, zs - bw / 2, x1, zs + bw / 2).intersection(sh))
    if kind == "porta":
        # almofadas da porta (duas folhas)
        um = (x0 + x1) / 2
        bars = bars.union(sbox(um - 0.03, z0, um + 0.03, zs).intersection(sh))
        for zz in (z0 + 0.25 * (zs - z0), z0 + 0.62 * (zs - z0)):
            for a, b in ((x0 + fw + 0.08, um - 0.11), (um + 0.11, x1 - fw - 0.08)):
                if b - a > 0.1:
                    pn = sbox(a, zz - 0.0, b, zz + 0.28 * (zs - z0)).boundary.buffer(0.03, join_style=2)
                    relief(dpart, F, pn.intersection(sh), -d, -d + 0.025, o.frame if o.frame != "madeira_branca" else fill)
    relief(dpart, F, bars, -d, -d + 0.05, o.frame)
    if o.grille:
        g = None
        for i in range(1, int((x1 - x0) / 0.12)):
            u = x0 + i * 0.12
            r = sbox(u - 0.012, z0, u + 0.012, z1)
            g = r if g is None else g.union(r)
        if g is not None:
            relief(dpart, F, g.intersection(sh), -0.06, -0.03, "ferro")


def deco_opening(part, F, o, wallmat):
    s = o.surround
    if s:
        mat = s.get("mat", "cal_branca")
        wdt = s.get("w", 0.14)
        dep = s.get("d", 0.04)
        sh = o.shape
        ring = sh.buffer(wdt, join_style=2).difference(sh)
        if o.sill and o.kind != "porta":
            ring = ring.difference(sbox(o.u0 - wdt - 0.01, o.z0 - wdt - 0.01, o.u1 + wdt + 0.01, o.z0 + 0.001))
        relief(part, F, ring, 0, dep, mat)
        if o.keystone and o.arch:
            um = (o.u0 + o.u1) / 2
            zt = o.top
            ks = Polygon([(um - 0.10, zt - 0.05), (um + 0.10, zt - 0.05), (um + 0.14, zt + wdt + 0.12), (um - 0.14, zt + wdt + 0.12)])
            relief(part, F, ks, 0, dep + 0.04, mat)
    if o.sill and o.kind not in ("porta", "vazio"):
        mat = (s or {}).get("mat", "cal_branca")
        part.box(o.u0 - 0.12, 0, o.z0 - 0.09, o.u1 + 0.12, 0.1, o.z0, mat, M=F.M(), skip=("s",))
    if o.cap:
        mat = (s or {}).get("mat", "cal_branca")
        zt = o.top + ((s or {}).get("w", 0.14) if s else 0.0)
        u0, u1 = o.u0 - 0.22, o.u1 + 0.22
        if o.cap == "cornija":
            part.box(u0, 0, zt, u1, 0.16, zt + 0.14, mat, M=F.M(), skip=("s",))
        elif o.cap == "frontao":
            part.box(u0, 0, zt, u1, 0.16, zt + 0.1, mat, M=F.M(), skip=("s",))
            tri = Polygon([(u0, zt + 0.1), (u1, zt + 0.1), ((u0 + u1) / 2, zt + 0.1 + 0.32 * (u1 - u0) / 2)])
            relief(part, F, tri, 0, 0.13, mat)
        elif o.cap == "arco":
            pts = arch_pts(u0, u1, zt + 0.1, "segment", (u1 - u0) * 0.22, 10)
            part.box(u0, 0, zt, u1, 0.16, zt + 0.1, mat, M=F.M(), skip=("s",))
            relief(part, F, Polygon(pts), 0, 0.13, mat)
    if o.shutters:
        mat = o.shutters
        h = o.z1 - o.z0
        wv = (o.u1 - o.u0) / 2
        for side in (-1, 1):
            ua = o.u0 - wv - 0.02 if side < 0 else o.u1 + 0.02
            sh = sbox(ua, o.z0, ua + wv, o.z1)
            relief(part, F, sh, 0.0, 0.045, mat)
            slats = None
            for i in range(int(h / 0.09)):
                zz = o.z0 + 0.06 + i * 0.09
                r = sbox(ua + 0.05, zz, ua + wv - 0.05, zz + 0.035)
                slats = r if slats is None else slats.union(r)
            if slats is not None:
                relief(part, F, slats, 0.045, 0.06, mat)
    if o.balcony:
        b = o.balcony
        dep = b.get("d", 0.7)
        ext = b.get("ext", 0.25)
        u0, u1 = o.u0 - ext, o.u1 + ext
        z = o.z0
        part.box(u0, 0, z - 0.14, u1, dep, z, b.get("laje", "cal_branca"), M=F.M(), skip=("s",))
        if b.get("misulas", True):
            M = F.M()
            for uu in (u0 + 0.05, u1 - 0.12):
                part.box(uu, 0, z - 0.45, uu + 0.07, dep * 0.7, z - 0.14, b.get("laje", "cal_branca"), M=M,
                         skip=("s",))
        railing(part, F, u0 + 0.03, u1 - 0.03, dep - 0.04, z, b.get("h", 1.0), b.get("mat", "ferro"),
                kind=b.get("tipo", "grade"), returns=dep - 0.04)


def railing(part, F, u0, u1, w, z, h, mat, kind="grade", spacing=0.12, returns=0.0):
    """Guarda-corpo ao longo de u (grade de ferro, balaústres ou alvenaria)."""
    M = F.M()
    if kind == "alvenaria":
        part.box(u0, w - 0.12, z, u1, w, z + h, mat, M=M, skip=("bottom",))
        return
    if kind == "balaustre":
        part.box(u0, w - 0.14, z, u1, w + 0.02, z + 0.12, mat, M=M, skip=("bottom",))
        part.box(u0 - 0.02, w - 0.16, z + h - 0.12, u1 + 0.02, w + 0.04, z + h, mat, M=M)
        n = max(2, int((u1 - u0) / 0.24))
        for i in range(n):
            u = u0 + (u1 - u0) * (i + 0.5) / n
            c = F.P(u, w - 0.06, z + 0.12)
            baluster(part, (c.x, c.y, c.z), h - 0.24, mat)
        return
    # grade metálica: corrimão + montantes
    part.beam(F.P(u0, w, z + h), F.P(u1, w, z + h), 0.05, 0.04, mat)
    part.beam(F.P(u0, w, z + 0.08), F.P(u1, w, z + 0.08), 0.03, 0.03, mat)
    n = max(2, int((u1 - u0) / spacing))
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n
        part.beam(F.P(u, w, z), F.P(u, w, z + h), 0.018, 0.018, mat)
    if returns > 0:
        for u in (u0, u1):
            part.beam(F.P(u, w, z + h), F.P(u, w - returns, z + h), 0.05, 0.04, mat)
            m = max(2, int(returns / spacing))
            for i in range(1, m):
                ww = w - returns * i / m
                part.beam(F.P(u, ww, z), F.P(u, ww, z + h), 0.018, 0.018, mat)


def baluster(part, c, h, mat, segs=8):
    s = h / 0.7
    prof = [(0.055, 0), (0.055, 0.04), (0.04, 0.06), (0.05, 0.12), (0.075, 0.25), (0.07, 0.33), (0.035, 0.46),
            (0.03, 0.52), (0.045, 0.6), (0.055, 0.64), (0.055, 0.7)]
    part.lathe([(r * min(s, 1.3), z * s) for r, z in prof], segs, mat, center=c, cap_top=True)


# ======================================================================= perfis e varreduras
PROFILES = {
    "cornija": [(0, 0), (0.04, 0.0), (0.04, 0.06), (0.10, 0.10), (0.12, 0.16), (0.22, 0.2), (0.24, 0.27),
                (0.34, 0.33), (0.36, 0.42), (0.36, 0.48), (0, 0.48)],
    "cornija_pequena": [(0, 0), (0.03, 0), (0.03, 0.05), (0.09, 0.09), (0.12, 0.15), (0.12, 0.2), (0, 0.2)],
    "friso": [(0, 0), (0.06, 0), (0.06, 0.16), (0, 0.16)],
    "friso_fino": [(0, 0), (0.04, 0), (0.04, 0.08), (0, 0.08)],
    "embasamento": [(0, 0), (0.1, 0), (0.1, 0.55), (0.05, 0.62), (0.05, 0.68), (0, 0.72)],
    "beiral": [(0, 0), (0.06, 0.0), (0.06, 0.08), (0.5, 0.2), (0.5, 0.3), (0, 0.3)],
    "platibanda": [(0, 0), (0.08, 0), (0.08, 0.06), (0.14, 0.12), (0.14, 0.22), (0.06, 0.26), (0.06, 0.32), (0, 0.32)],
}


def sweep(part, path, z, profile, mat, closed=True, scale=1.0):
    """Varre um perfil [(d, h)] ao longo de uma polilinha 2D (CCW, d>0 para fora) na cota z."""
    if isinstance(profile, str):
        profile = PROFILES[profile]
    prof = [(d * scale, h * scale) for d, h in profile]
    rings = []
    for d, h in prof:
        off = offset_path(path, d, closed)
        rings.append([Vector((x, y, z + h)) for x, y in off])
    k = len(path)
    P = [Vector((p[0], p[1], 0)) for p in path]
    m = k if closed else k - 1
    for j in range(len(prof) - 1):
        dd = prof[j + 1][0] - prof[j][0]
        dh = prof[j + 1][1] - prof[j][1]
        for i in range(m):
            i2 = (i + 1) % k
            e = (P[i2] - P[i])
            if e.length < 1e-7:
                continue
            ne = Vector((e.y, -e.x, 0)).normalized()
            o = ne * dh + Vector((0, 0, -dd))
            q = [rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]]
            part.face(q, mat, out=o)
    if not closed:
        for idx, sgn in ((0, -1), (k - 1, 1)):
            e = (P[1] - P[0]) if idx == 0 else (P[-1] - P[-2])
            t = e.normalized()
            n2 = Vector((t.y, -t.x, 0))
            base = Vector((path[idx][0], path[idx][1], z))
            to3 = lambda d, h, base=base, n2=n2: base + n2 * d + Vector((0, 0, h))
            part.poly([(d, h) for d, h in prof], [], to3, mat, t * sgn)


# ======================================================================= telhados
def hip_roof_rect(part, cx, cy, L, W, az_deg, z, pitch_deg, mat, overhang=0.6, thick=0.12, soffit="madeira",
                  M=None, gable=False):
    """Telhado de quatro águas (ou duas, se gable=True) sobre retângulo L (eixo x local) x W.
    az_deg: rotação do eixo x local em graus (anti-horário a partir do leste)."""
    a = math.radians(az_deg)
    R = Matrix.Rotation(a, 4, "Z")
    T = Matrix.Translation((cx, cy, 0))
    Mx = (M or Matrix.Identity(4)) @ T @ R
    if L < W:
        Mx = Mx @ Matrix.Rotation(math.pi / 2, 4, "Z")
        L, W = W, L
    t = math.tan(math.radians(pitch_deg))
    hl, hw = L / 2 + overhang, W / 2 + overhang
    ze = z - overhang * t
    hr = W / 2 * t
    zr = z + hr
    rl = (L - W) / 2 if not gable else hl
    P = lambda x, y, zz: Mx @ Vector((x, y, zz))
    R3 = Mx.to_3x3()
    e = [P(-hl, -hw, ze), P(hl, -hw, ze), P(hl, hw, ze), P(-hl, hw, ze)]
    r0, r1 = P(-rl, 0, zr), P(rl, 0, zr)
    up = R3 @ Vector((0, 0, 1))
    part.face([e[0], e[1], r1, r0], mat, out=up)
    part.face([e[2], e[3], r0, r1], mat, out=up)
    if not gable:
        part.face([e[1], e[2], r1], mat, out=up)
        part.face([e[3], e[0], r0], mat, out=up)
    # espessura (testeira) e forro do beiral
    dz = Vector((0, 0, -thick))
    for i in range(4):
        a_, b_ = e[i], e[(i + 1) % 4]
        if gable and i in (1, 3):
            continue
        mid = (a_ + b_) / 2
        part.face([a_ + dz, b_ + dz, b_, a_], soffit, out=(mid - (Mx @ Vector((0, 0, ze)))) * Vector((1, 1, 0)))
    if soffit:
        inner = [P(-L / 2, -W / 2, ze), P(L / 2, -W / 2, ze), P(L / 2, W / 2, ze), P(-L / 2, W / 2, ze)]
        for i in range(4):
            if gable and i in (1, 3):
                continue
            a_, b_ = e[i] + dz, e[(i + 1) % 4] + dz
            c_, d_ = inner[(i + 1) % 4] + dz * 0.5, inner[i] + dz * 0.5
            part.face([a_, b_, c_, d_], soffit, out=-up)
    if gable:
        # tímpanos: triângulos nas empenas
        for sx in (-1, 1):
            tri = [P(sx * L / 2, -W / 2, z), P(sx * L / 2, W / 2, z), P(sx * L / 2, 0, z + hr)]
            part.face(tri, "cal_branca" if soffit else mat, out=R3 @ Vector((sx, 0, 0)))
    return zr


def gable_roof(part, F, u0, u1, d0, d1, z, pitch_deg, mat, overhang=0.5, thick=0.12, soffit="madeira",
               gable_mat=None, ridge="u", gables=("a", "b")):
    """Telhado de duas águas no referencial F: retângulo u0..u1 (ao longo) x d0..d1 (profundidade, w negativo
    para dentro). ridge='u' -> cumeeira paralela à fachada; 'w' -> perpendicular (empena na fachada)."""
    t = math.tan(math.radians(pitch_deg))
    pts = lambda u, w, zz: F.P(u, w, zz)
    if ridge == "w":
        W = u1 - u0
        um = (u0 + u1) / 2
        hr = W / 2 * t
        ze = z - overhang * t
        a0, a1 = d1 + overhang, d0 - overhang  # w de frente (0+) para trás (negativo)
        L = [pts(u0 - overhang, a0, ze), pts(u0 - overhang, a1, ze)]
        Rr = [pts(u1 + overhang, a0, ze), pts(u1 + overhang, a1, ze)]
        r = [pts(um, a0, z + hr), pts(um, a1, z + hr)]
        part.face([L[0], L[1], r[1], r[0]], mat, out=(0, 0, 1))
        part.face([Rr[1], Rr[0], r[0], r[1]], mat, out=(0, 0, 1))
        dz = Vector((0, 0, -thick))
        part.face([L[0] + dz, L[1] + dz, L[1], L[0]], soffit or mat, out=-F.t)
        part.face([Rr[0] + dz, Rr[1] + dz, Rr[1], Rr[0]], soffit or mat, out=F.t)
        for wv, sgn in ((a0, 1), (a1, -1)):
            p = [pts(u0 - overhang, wv, ze), pts(um, wv, z + hr), pts(u1 + overhang, wv, ze)]
            part.face([p[0] + dz, p[1] + dz, p[1], p[0]], soffit or mat, out=F.n * sgn)
            part.face([p[1] + dz, p[2] + dz, p[2], p[1]], soffit or mat, out=F.n * sgn)
        if gable_mat:
            for wv, sgn, g in ((d1, 1, "a"), (d0, -1, "b")):
                if g in gables:
                    part.face([pts(u0, wv, z), pts(u1, wv, z), pts(um, wv, z + hr)], gable_mat, out=F.n * sgn)
        return z + hr
    D = d1 - d0
    dm = (d0 + d1) / 2
    hr = D / 2 * t
    ze = z - overhang * t
    f0, f1 = d1 + overhang, d0 - overhang
    A = [pts(u0 - overhang, f0, ze), pts(u1 + overhang, f0, ze)]
    B = [pts(u0 - overhang, f1, ze), pts(u1 + overhang, f1, ze)]
    r = [pts(u0 - overhang, dm, z + hr), pts(u1 + overhang, dm, z + hr)]
    part.face([A[0], A[1], r[1], r[0]], mat, out=(0, 0, 1))
    part.face([B[1], B[0], r[0], r[1]], mat, out=(0, 0, 1))
    dz = Vector((0, 0, -thick))
    part.face([A[0] + dz, A[1] + dz, A[1], A[0]], soffit or mat, out=F.n)
    part.face([B[1] + dz, B[0] + dz, B[0], B[1]], soffit or mat, out=-F.n)
    for uv, sgn in ((u0 - overhang, -1), (u1 + overhang, 1)):
        p = [pts(uv, f0, ze), pts(uv, dm, z + hr), pts(uv, f1, ze)]
        part.face([p[0] + dz, p[1] + dz, p[1], p[0]], soffit or mat, out=F.t * sgn)
        part.face([p[1] + dz, p[2] + dz, p[2], p[1]], soffit or mat, out=F.t * sgn)
    if gable_mat:
        for uv, sgn, g in ((u0, -1, "a"), (u1, 1, "b")):
            if g in gables:
                part.face([pts(uv, d1, z), pts(uv, d0, z), pts(uv, dm, z + hr)], gable_mat, out=F.t * sgn)
    return z + hr


def hip_roof_poly(part, poly, z, pitch_deg, mat, overhang=0.6, soffit="madeira", tol=0.88):
    """Telhado de quatro águas para planta qualquer: retângulo mínimo quando a planta é quase
    retangular; senão decomposição em retângulos (telhados que se interpenetram)."""
    P = Polygon(poly)
    mrr = P.minimum_rotated_rectangle
    pieces = []
    if P.area / mrr.area >= tol:
        pieces = [mrr]
    else:
        pieces = rect_decompose(P)
    for r in pieces:
        c = list(r.exterior.coords)[:4]
        e0 = Vector((c[1][0] - c[0][0], c[1][1] - c[0][1]))
        e1 = Vector((c[2][0] - c[1][0], c[2][1] - c[1][1]))
        L, W = e0.length, e1.length
        if L < 1.5 or W < 1.5:
            continue
        az = math.degrees(math.atan2(e0.y, e0.x))
        cx, cy = r.centroid.x, r.centroid.y
        hip_roof_rect(part, cx, cy, L, W, az, z, pitch_deg, mat, overhang=overhang, soffit=soffit)


def rect_decompose(P, max_pieces=6):
    """Decompõe uma planta em até N retângulos orientados pelo eixo principal (gulosa)."""
    mrr = P.minimum_rotated_rectangle
    c = list(mrr.exterior.coords)[:4]
    ang = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])
    from shapely import affinity
    Q = affinity.rotate(P, -ang, origin=(0, 0), use_radians=True)
    rest = Q
    out = []
    for _ in range(max_pieces):
        if rest.is_empty or rest.area < 0.06 * Q.area:
            break
        best = None
        for pg in polys_of(rest):
            x0, y0, x1, y1 = pg.bounds
            # retângulo maximal simples: encolhe a caixa até cobrir >= 92% de material
            cand = sbox(x0, y0, x1, y1)
            for _k in range(40):
                inter = cand.intersection(pg).area
                if inter >= 0.92 * cand.area:
                    break
                bx0, by0, bx1, by1 = cand.bounds
                best_s, best_c = -1, None
                for nb in ((bx0 + 0.5, by0, bx1, by1), (bx0, by0 + 0.5, bx1, by1), (bx0, by0, bx1 - 0.5, by1),
                           (bx0, by0, bx1, by1 - 0.5)):
                    cc = sbox(*nb)
                    s = cc.intersection(pg).area / max(cc.area, 1e-6)
                    if s > best_s:
                        best_s, best_c = s, cc
                cand = best_c
            if best is None or cand.area > best.area:
                best = cand
        if best is None or best.area < 4:
            break
        out.append(affinity.rotate(best, ang, origin=(0, 0), use_radians=True))
        rest = rest.difference(best.buffer(0.01))
    return out or [mrr]


# ======================================================================= elementos
def column(part, c, h, r, mat, segs=16, order="toscana", base=True, cap_mat=None):
    """Coluna clássica com êntase; ordem 'toscana' ou 'jonica' (simplificada)."""
    x, y, z = c
    cap_mat = cap_mat or mat
    zb = 0.0
    if base:
        part.box(x - r * 1.35, y - r * 1.35, z, x + r * 1.35, y + r * 1.35, z + r * 0.35, mat)
        part.lathe([(r * 1.25, r * 0.35), (r * 1.25, r * 0.5), (r * 1.08, r * 0.62), (r * 1.05, r * 0.72)], segs, mat,
                   center=(x, y, z), cap_top=False)
        zb = r * 0.72
    hs = h - zb - r * 0.9
    prof = [(r * (1.0 - 0.13 * max(0, (t - 0.33) / 0.67) ** 1.5), zb + hs * t) for t in np.linspace(0, 1, 7)]
    part.lathe(prof, segs, mat, center=(x, y, z))
    zt = zb + hs
    rt = prof[-1][0]
    part.lathe([(rt, zt), (rt * 1.12, zt + r * 0.08), (rt * 1.12, zt + r * 0.16), (rt * 0.95, zt + r * 0.2),
                (rt * 1.25, zt + r * 0.5)], segs, cap_mat, center=(x, y, z))
    part.box(x - r * 1.4, y - r * 1.4, z + zt + r * 0.5, x + r * 1.4, y + r * 1.4, z + h, cap_mat)
    if order == "jonica":
        for s in (-1, 1):
            part.lathe([(r * 0.28, 0), (r * 0.28, r * 2.4)], 10, cap_mat,
                       M=Matrix.Translation((x - r * 1.2, y + s * 0, z + zt + r * 0.34)) @ Matrix.Rotation(
                           math.pi / 2, 4, "Y"), cap_top=True, cap_bot=True)


def pilaster(part, F, u, w, z0, z1, mat, d=0.1, cap=True, base=True):
    """Pilastra no plano da fachada (u centro, w largura)."""
    M = F.M()
    part.box(u - w / 2, 0, z0, u + w / 2, d, z1, mat, M=M, skip=("s", "bottom"))
    if base:
        part.box(u - w / 2 - 0.05, 0, z0, u + w / 2 + 0.05, d + 0.05, z0 + 0.35, mat, M=M, skip=("s", "bottom"))
    if cap:
        part.box(u - w / 2 - 0.06, 0, z1 - 0.18, u + w / 2 + 0.06, d + 0.06, z1, mat, M=M, skip=("s",))


def pyramid(part, c, w, d, h, mat, rot=0.0, sides=4, r=None):
    """Pirâmide/cone facetado (coruchéus, pináculos). Com sides != 4 usa raio r."""
    x, y, z = c
    if sides == 4:
        R = Matrix.Rotation(rot, 3, "Z")
        b = [Vector((x, y, z)) + R @ Vector(v) for v in ((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0))]
        apex = Vector((x, y, z + h))
        for i in range(4):
            a_, b_ = b[i], b[(i + 1) % 4]
            mid = (a_ + b_) / 2 - Vector((x, y, z))
            part.face([a_, b_, apex], mat, out=mid + Vector((0, 0, 0.3)))
    else:
        part.lathe([(r, 0), (0.0, h)], sides, mat, center=c, smooth=False, phase=rot)


def finial_cross(part, c, h, mat, w=None):
    """Cruz latina (igrejas)."""
    x, y, z = c
    w = w or h * 0.55
    t = h * 0.09
    part.box(x - t / 2, y - t / 2, z, x + t / 2, y + t / 2, z + h, mat)
    part.box(x - w / 2, y - t / 2, z + h * 0.62, x + w / 2, y + t / 2, z + h * 0.62 + t, mat)


def cross_oriented(part, F, u, w, z, h, mat):
    t = h * 0.09
    M = F.M()
    part.box(u - t / 2, w - t / 2, z, u + t / 2, w + t / 2, z + h, mat, M=M)
    part.box(u - h * 0.28, w - t / 2, z + h * 0.62, u + h * 0.28, w + t / 2, z + h * 0.62 + t, mat, M=M)


def clock(part, F, u, w, z, r, frame_mat="cal_branca", hands_mat="ferro", hour=10.15):
    """Mostrador de relógio (textura) com moldura e ponteiros, centrado em (u, z), plano w."""
    segs = 32
    pts = [F.P(u + r * math.cos(2 * math.pi * i / segs), w, z + r * math.sin(2 * math.pi * i / segs)) for i in range(segs)]
    uvs = [(0.5 + 0.5 * math.cos(2 * math.pi * i / segs), 0.5 + 0.5 * math.sin(2 * math.pi * i / segs)) for i in range(segs)]
    part.face(pts, "relogio", out=F.n, uvs=uvs)
    ring = Polygon([(u + (r + 0.18) * math.cos(2 * math.pi * i / segs), z + (r + 0.18) * math.sin(2 * math.pi * i / segs)) for i in range(segs)])
    hole = Polygon([(u + r * math.cos(2 * math.pi * i / segs), z + r * math.sin(2 * math.pi * i / segs)) for i in range(segs)])
    relief(part, F, ring.difference(hole), w - 0.02, w + 0.08, frame_mat)
    hh, mm = divmod(hour, 1)
    for ang, L, wd in ((math.pi / 2 - 2 * math.pi * (hh % 12 + mm) / 12, r * 0.55, 0.09),
                       (math.pi / 2 - 2 * math.pi * mm, r * 0.85, 0.06)):
        a = Vector((u, z))
        b = a + Vector((math.cos(ang), math.sin(ang))) * L
        line = LineString([tuple(a), tuple(b)]).buffer(wd / 2, cap_style=2)
        relief(part, F, line, w + 0.01, w + 0.04, hands_mat)


def text_object(name, text, size, mat, F, u, w, z, depth=0.05, font="dejavu/DejaVuSans-Bold.ttf",
                align="CENTER", coll=None, spacing=1.0, lod=0):
    """Letreiro em relevo (texto convertido em malha) no plano da fachada; u é o centro (ou início)."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = text
    cu.font = bpy.data.fonts.load(os.path.join(FONTS, font), check_existing=True)
    cu.size = size
    cu.extrude = depth / 2
    cu.align_x = align
    cu.align_y = "BOTTOM"
    cu.space_character = spacing
    cu.resolution_u = 4
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    (coll or bpy.context.scene.collection).objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    me.materials.clear()
    me.materials.append(material(mat))
    # texto no plano XY (normal +Z) -> fachada: X->t, Y->Z, Z->n
    R = Matrix((F.t, F.Z, F.n)).transposed().to_4x4()
    R.translation = F.P(u, w + depth / 2, z)
    me.transform(R)
    if R.to_3x3().determinant() < 0:
        me.flip_normals()
    ob = bpy.data.objects.new(name, me)
    ob["lod"] = lod
    for p in me.polygons:
        p.use_smooth = False
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def text_on_path(name, text, size, mat, path, z, w=0.02, depth=0.05, s_center=None, coll=None, lod=0, **kw):
    """Letreiro que acompanha uma poligonal em planta (fachada curva): cada vértice do texto é levado
    ao ponto da poligonal na sua abscissa, deslocado pela normal externa (direita do percurso)."""
    ob = text_object(name, text, size, mat, Frame((0.0, 0.0), (1.0, 0.0)), 0.0, w, z, depth=depth, coll=coll,
                     lod=lod, **kw)
    P = [Vector((p[0], p[1], 0.0)) for p in path]
    cum = [0.0]
    for a, b in zip(P[:-1], P[1:]):
        cum.append(cum[-1] + (b - a).length)
    sc = cum[-1] / 2 if s_center is None else s_center

    def at(sv):
        sv = min(max(sv, 0.0), cum[-1])
        for i in range(len(P) - 1):
            if sv <= cum[i + 1] or i == len(P) - 2:
                t = (P[i + 1] - P[i]).normalized()
                return P[i] + t * (sv - cum[i]), Vector((t.y, -t.x, 0.0))
    for v in ob.data.vertices:
        along, out = v.co.x, -v.co.y
        p, n = at(sc + along)
        v.co = Vector((p.x + n.x * out, p.y + n.y * out, v.co.z))
    ob.data.update()
    return ob


def lattice_tower(part, c, h, base_w, top_w, mat_a, mat_b=None, bands=7, legs=4, section=4.0, rot=0.0,
                  leg_r=None, brace_r=None, platforms=(), antennas=True, lights="luz_aviacao"):
    """Torre treliçada (autoportante) com pintura de balizamento em faixas alternadas."""
    x, y, z = c
    leg_r = leg_r or max(0.08, base_w * 0.025)
    brace_r = brace_r or leg_r * 0.45
    nsec = max(3, int(h / section))
    zs = [z + h * i / nsec for i in range(nsec + 1)]

    def width(zz):
        return base_w + (top_w - base_w) * (zz - z) / h

    def corners(zz):
        wd = width(zz) / 2
        if legs == 3:
            return [Vector((x + wd * 1.15 * math.cos(rot + a), y + wd * 1.15 * math.sin(rot + a), zz))
                    for a in (math.pi / 2, math.pi / 2 + 2 * math.pi / 3, math.pi / 2 + 4 * math.pi / 3)]
        R = Matrix.Rotation(rot, 3, "Z")
        return [Vector((x, y, 0)) + R @ Vector((sx * wd, sy * wd, 0)) + Vector((0, 0, zz))
                for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def mat_at(zz):
        if mat_b is None:
            return mat_a
        k = int((zz - z) / h * bands)
        return mat_a if k % 2 == 0 else mat_b

    for i in range(nsec):
        za, zb = zs[i], zs[i + 1]
        m = mat_at((za + zb) / 2)
        ca, cb = corners(za), corners(zb)
        n = len(ca)
        for k in range(n):
            part.strut(ca[k], cb[k], leg_r, m, segs=6)
            k2 = (k + 1) % n
            part.strut(ca[k], cb[k2], brace_r, m, segs=4)
            part.strut(ca[k2], cb[k], brace_r, m, segs=4)
            part.strut(cb[k], cb[k2], brace_r, m, segs=4)
    for pz in platforms:
        cs = corners(z + pz)
        wd = width(z + pz) / 2 + 0.6
        part.box(x - wd, y - wd, z + pz, x + wd, y + wd, z + pz + 0.08, "aco_galvanizado")
        for k in range(len(cs)):
            pass
    if antennas:
        zt = z + h
        tw = top_w / 2
        # mastro e antenas painel
        part.strut((x, y, zt), (x, y, zt + h * 0.12), leg_r * 0.9, mat_at(z + h * 0.99), segs=8)
        for k, a in enumerate((0, math.pi / 2, math.pi, 3 * math.pi / 2)):
            ax, ay = x + (tw + 0.25) * math.cos(a + rot), y + (tw + 0.25) * math.sin(a + rot)
            part.box(ax - 0.15, ay - 0.15, zt - 3.0, ax + 0.15, ay + 0.15, zt - 0.6, "metal_branco")
        part.lathe([(0.6, 0), (0.6, 0.25), (0.0, 0.35)], 12, "metal_cinza",
                   M=Matrix.Translation((x + tw + 0.4, y, z + h * 0.8)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    if lights:
        for frac in (0.5, 1.0):
            zz = z + h * frac
            part.sphere((x, y, zz + (h * 0.12 if frac == 1.0 else 0.3)), 0.18, lights, segs=8, rings=4)


# ======================================================================= cena, LOD e exportação
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _rng.bit_generator.state = np.random.default_rng(7).bit_generator.state


def tri_count(objs):
    n = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type != "MESH":
            continue
        me = o.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        n += len(me.loop_triangles)
        o.evaluated_get(dg).to_mesh_clear()
    return n


def export(model_id, objs, lod1=True, extra=None):
    """Exporta LOD0 (tudo) e LOD1 (só volumes, lod>=1) em glTF separado com texturas compartilhadas."""
    os.makedirs(OUT, exist_ok=True)
    info = {"id": model_id}
    sets = [("", objs)]
    if lod1:
        sets.append((".lod1", [o for o in objs if o.get("lod", 0) >= 1]))
    for suf, group in sets:
        if not group:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        path = os.path.join(OUT, f"{model_id}{suf}.gltf")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLTF_SEPARATE", use_selection=True,
                                  export_keep_originals=True, export_yup=True, export_apply=True,
                                  export_materials="EXPORT", export_cameras=False, export_lights=False,
                                  export_extras=True)
        info["arquivo" + suf.replace(".", "_")] = f"models/{model_id}{suf}.gltf"
        info["triangulos" + suf.replace(".", "_")] = tri_count(group)
    xs = [(o.matrix_world @ Vector(c)) for o in objs if o.type == "MESH" for c in o.bound_box]
    if xs:
        info["bbox"] = [[round(min(v[i] for v in xs), 2) for i in range(3)],
                        [round(max(v[i] for v in xs), 2) for i in range(3)]]
    if extra:
        info.update(extra)
    return info


def preview(path, objs=None, cam_az=200.0, cam_el=18.0, dist=None, target=None, res=(900, 600), samples=24,
            sun_az=135.0, sun_el=50.0, lens=35.0, debug_backfaces=False, ground=None):
    """Render de conferência (Cycles CPU). ground: função (x, y) -> z do terreno (senão, plano na base)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
    objs = objs or [o for o in sc.objects if o.type == "MESH"]
    xs = [(o.matrix_world @ Vector(c)) for o in objs for c in o.bound_box]
    lo = Vector([min(v[i] for v in xs) for i in range(3)])
    hi = Vector([max(v[i] for v in xs) for i in range(3)])
    ctr = Vector(target) if target else (lo + hi) / 2
    rad = (hi - lo).length / 2
    dist = dist or rad * 2.4
    a, e = math.radians(cam_az), math.radians(cam_el)
    # azimute geográfico (0 = norte, horário)
    pos = ctr + Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))) * dist
    cam = bpy.data.cameras.new("cam")
    cam.lens = lens
    cam.clip_end = 10000
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co)
    co.location = pos
    co.rotation_euler = (ctr - pos).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 4.0
    sun.angle = math.radians(1.0)
    so = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(so)
    sa, se = math.radians(sun_az), math.radians(sun_el)
    sdir = Vector((math.sin(sa) * math.cos(se), math.cos(sa) * math.cos(se), math.sin(se)))
    so.rotation_euler = sdir.to_track_quat("Z", "Y").to_euler()
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.68, 0.85, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sc.world = w
    # chão
    gp = Part("_chao")
    if ground is None:
        s = rad * 6
        gp.face([(ctr.x - s, ctr.y - s, lo.z - 0.02), (ctr.x + s, ctr.y - s, lo.z - 0.02),
                 (ctr.x + s, ctr.y + s, lo.z - 0.02), (ctr.x - s, ctr.y + s, lo.z - 0.02)], "concreto", out=(0, 0, 1))
    else:
        s = max(rad * 1.6, 40.0)
        n = 90
        cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
        xs = [cx - s + 2 * s * i / n for i in range(n + 1)]
        ys = [cy - s + 2 * s * j / n for j in range(n + 1)]
        zz = ground([(x, y) for y in ys for x in xs])
        rows = [[(xs[i], ys[j], zz[j * (n + 1) + i] - 0.03) for i in range(n + 1)] for j in range(n + 1)]
        gp.grid(rows, "grama", closed=False, smooth=True)
    g = gp.to_object()
    if debug_backfaces:
        for m in bpy.data.materials:
            if not m.use_nodes:
                continue
            nt = m.node_tree
            out = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"][0]
            bs = out.inputs["Surface"].links[0].from_node
            geo = nt.nodes.new("ShaderNodeNewGeometry")
            em = nt.nodes.new("ShaderNodeEmission")
            em.inputs[0].default_value = (1, 0, 0, 1)
            mx = nt.nodes.new("ShaderNodeMixShader")
            nt.links.new(geo.outputs["Backfacing"], mx.inputs[0])
            nt.links.new(bs.outputs[0], mx.inputs[1])
            nt.links.new(em.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], out.inputs["Surface"])
    saved = {}
    for m in bpy.data.materials:
        if m.get("noturno") and m.use_nodes:
            b = m.node_tree.nodes.get("Principled BSDF")
            if b:
                saved[m.name] = b.inputs["Emission Strength"].default_value
                b.inputs["Emission Strength"].default_value = 0.0
    hidden = [o for o in sc.objects if o.type == "MESH" and o not in objs and o is not g]
    for o in hidden:
        o.hide_render = True
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    for k, v in saved.items():
        bpy.data.materials[k].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = v
    for o in (co, so, g):
        bpy.data.objects.remove(o)


# ======================================================================= gótico
def pinnacle(part, c, w, h, mat, crockets=True, finial="dourado"):
    """Pináculo gótico: fuste quadrado, gabletes nas quatro faces, agulha com crochês e florão."""
    x, y, z = c
    hs = h * 0.40
    part.box(x - w / 2, y - w / 2, z, x + w / 2, y + w / 2, z + hs, mat, skip=("bottom",))
    gh = w * 0.75
    sq = [(x - w / 2, y - w / 2), (x + w / 2, y - w / 2), (x + w / 2, y + w / 2), (x - w / 2, y + w / 2)]
    for F in frames_of(sq):
        tri = Polygon([(0, z + hs - 0.01), (F.L, z + hs - 0.01), (F.L / 2, z + hs + gh)])
        relief(part, F, tri, 0, 0.04, mat)
    hp = h - hs
    pyramid(part, (x, y, z + hs), w * 0.82, w * 0.82, hp, mat)
    if crockets:
        n = 3
        for i in range(1, n + 1):
            f = i / (n + 1)
            zz = z + hs + hp * f
            r = w * 0.41 * (1 - f)
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                cx_, cy_ = x + sx * (r + 0.03), y + sy * (r + 0.03)
                part.box(cx_ - 0.05, cy_ - 0.05, zz, cx_ + 0.05, cy_ + 0.05, zz + 0.1, mat)
    if finial:
        part.sphere((x, y, z + h + 0.06), max(0.05, w * 0.09), finial, segs=8, rings=4)


def buttress(part, F, u, wdt, steps, mat, z0=0.0, pin=None, cap_mat=None):
    """Contraforte escalonado no plano da fachada. steps: [(z_topo, profundidade)] de baixo p/ cima.
    pin: (largura, altura) do pináculo no topo."""
    M = F.M()
    zb = z0
    for ztop, dep in steps:
        part.box(u - wdt / 2, 0.0, zb, u + wdt / 2, dep, ztop, mat, M=M, skip=("s", "bottom"))
        zb = ztop
    # chanfro (pingadeira) no topo de cada degrau
    for i, (ztop, dep) in enumerate(steps):
        nxt = steps[i + 1][1] if i + 1 < len(steps) else 0.0
        if dep - nxt > 0.05:
            a = [F.P(u - wdt / 2, dep, ztop), F.P(u + wdt / 2, dep, ztop), F.P(u + wdt / 2, nxt, ztop + (dep - nxt) * 0.8),
                 F.P(u - wdt / 2, nxt, ztop + (dep - nxt) * 0.8)]
            part.face(a, cap_mat or mat, out=F.dir(0, 1, 1))
            for su in (-1, 1):
                uu = u + su * wdt / 2
                part.face([F.P(uu, dep, ztop), F.P(uu, nxt, ztop), F.P(uu, nxt, ztop + (dep - nxt) * 0.8)], cap_mat or mat,
                          out=F.dir(su, 0, 0))
    if pin:
        pw, ph = pin
        ztop, dep = steps[-1]
        c = F.P(u, dep / 2, ztop)
        pinnacle(part, (c.x, c.y, c.z), pw, ph, mat)


def wimperg(part, F, u0, u1, z, h, mat, band=0.22, d=0.16, crockets=True, finial=True, hole=None):
    """Gablete (wimperg) triangular sobre um vão, com crochês nas bordas e florão."""
    um = (u0 + u1) / 2
    outer = Polygon([(u0, z), (u1, z), (um, z + h)])
    inner = outer.buffer(-band, join_style=2)
    g = outer.difference(inner) if not inner.is_empty else outer
    relief(part, F, g, 0, d, mat)
    if inner is not None and not inner.is_empty:
        relief(part, F, inner, 0, d * 0.35, mat)
    if crockets:
        n = max(2, int(math.hypot(um - u0, h) / 0.55))
        for side in (-1, 1):
            for i in range(1, n):
                f = i / n
                uu = (u0 if side < 0 else u1) + (um - (u0 if side < 0 else u1)) * f
                zz = z + h * f
                part.box(uu - 0.07, -0.0, zz, uu + 0.07, d + 0.06, zz + 0.16, mat, M=F.M(), skip=("s",))
    if finial:
        c = F.P(um, d / 2, z + h - 0.05)
        part.lathe([(0.09, 0), (0.14, 0.25), (0.05, 0.45), (0.0, 0.6)], 6, mat, center=(c.x, c.y, c.z), smooth=False)


def archivolt_portal(part, F, u, w, z0, hr, rise, depth, rings, mat, fill="madeira_escura", step=None, tympanum=None):
    """Portal gótico profundo: arquivoltas ogivais concêntricas recuando até a porta."""
    step = step or depth / rings
    shapes = []
    for i in range(rings + 1):
        s = i * (w * 0.32 / rings)
        shapes.append(Polygon(opening_shape(u - w / 2 + s, u + w / 2 - s, z0, z0 + hr, "pointed", max(0.2, rise - s * 0.9), 16)))
    for i in range(rings):
        band = shapes[i].difference(shapes[i + 1])
        relief(part, F, band, -(i + 1) * step, -i * step, mat)
        # colunelo em cada degrau
        for sgn in (-1, 1):
            uu = u + sgn * (w / 2 - (i + 0.5) * (w * 0.32 / rings))
            c = F.P(uu, -(i + 0.5) * step, z0)
            part.lathe([(0.07, 0), (0.07, hr)], 8, mat, center=(c.x, c.y, c.z))
    last = shapes[-1]
    door = last.intersection(sbox(-1e4, z0, 1e4, z0 + hr * 0.92))
    relief(part, F, door, -depth, -depth, fill, sides=False)
    tym = last.difference(door)
    relief(part, F, tym, -depth, -depth + 0.02, tympanum or mat, sides=False)
    # ombreiras do último degrau
    ring = ring_pts(orient(last, 1.0).exterior)
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        eu, ez = b[0] - a[0], b[1] - a[1]
        if abs(eu) + abs(ez) < 1e-7:
            continue
        part.face([F.P(a[0], -rings * step, a[1]), F.P(b[0], -rings * step, b[1]), F.P(b[0], -depth, b[1]), F.P(a[0], -depth, a[1])],
                  mat, out=F.dir(-ez, 0, eu))


def figure(part, c, h, mat="pedra_sabao", arms="baixo"):
    """Figura humana de vestes longas (estátuas de fachada): volumetria simplificada."""
    x, y, z = c
    s = h / 1.7
    part.box(x - 0.3 * s, y - 0.24 * s, z, x + 0.3 * s, y + 0.24 * s, z + 0.12 * s, mat)
    part.lathe([(0.27 * s, 0.12 * s), (0.24 * s, 0.6 * s), (0.19 * s, 1.15 * s), (0.21 * s, 1.3 * s), (0.16 * s, 1.42 * s),
                (0.07 * s, 1.47 * s)], 10, mat, center=(x, y, z))
    part.sphere((x, y, z + 1.56 * s), 0.11 * s, mat, segs=10, rings=6)
    for sx in (-1, 1):
        if arms == "baixo":
            part.strut((x + sx * 0.2 * s, y, z + 1.32 * s), (x + sx * 0.12 * s, y - 0.22 * s, z + 0.95 * s), 0.055 * s, mat,
                       segs=6, cap=True)
        else:
            part.strut((x + sx * 0.2 * s, y, z + 1.32 * s), (x + sx * 0.5 * s, y - 0.1 * s, z + 1.55 * s), 0.055 * s, mat,
                       segs=6, cap=True)


def free_wall(part, F, outline, thick, mat, ops=(), dpart=None, both=True):
    """Muro/pórtico isolado com espessura: faces frontal e posterior, topo, cabeceiras e vãos vazados."""
    dpart = dpart or part
    W = Polygon(outline)
    holes = unary_union([o.shape for o in ops]) if ops else None
    body = W.difference(holes) if holes is not None else W
    relief(part, F, body, -thick, 0.0, mat, front=True, back=True, sides=True)
    for o in ops:
        deco_opening(dpart, F, o, mat)
        if both:
            # mesma moldura na face posterior (referencial espelhado)
            Fb = Frame(tuple(F.P(F.L, -thick)[:2]), tuple(F.P(0, -thick)[:2]))
            ob = Op((F.L - (o.u0 + o.u1) / 2), o.u1 - o.u0, o.z0, o.z1 - o.z0, kind=o.kind, arch=o.arch, rise=o.rise,
                    surround=o.surround, sill=False, keystone=o.keystone, segs=o.segs)
            deco_opening(dpart, Fb, ob, mat)


def grade(part, F, shape, w, mat="ferro", spacing=0.14, bar=0.025):
    """Grade/portão de ferro (barras verticais + travessas) recortada no formato do vão."""
    x0, z0, x1, z1 = shape.bounds
    g = None
    n = int((x1 - x0) / spacing)
    for i in range(1, n):
        u = x0 + (x1 - x0) * i / n
        r = sbox(u - bar / 2, z0, u + bar / 2, z1)
        g = r if g is None else g.union(r)
    for zz in (z0 + 0.15, z0 + (z1 - z0) * 0.55):
        r = sbox(x0, zz - bar, x1, zz + bar)
        g = r if g is None else g.union(r)
    g = g.union(shape.exterior.buffer(bar * 1.4)).intersection(shape.buffer(0.001))
    relief(part, F, g, w - 0.03, w + 0.03, mat)


def curtain_wall(part, dpart, F, u0, u1, z0, z1, glass="vidro_verde", mull="metal_cinza", dx=1.5, dz=1.2, w=0.0):
    """Pano de vidro com caixilharia em grade."""
    relief(part, F, sbox(u0, z0, u1, z1), w - 0.05, w, glass, front=True, sides=True, mat_side=mull)
    g = None
    n = max(1, int(round((u1 - u0) / dx)))
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n
        r = sbox(u - 0.04, z0, u + 0.04, z1)
        g = r if g is None else g.union(r)
    m = max(1, int(round((z1 - z0) / dz)))
    for j in range(m + 1):
        z = z0 + (z1 - z0) * j / m
        g = g.union(sbox(u0, z - 0.04, u1, z + 0.04))
    relief(dpart, F, g.intersection(sbox(u0, z0, u1, z1)), w, w + 0.08, mull)


def generic_walls(part, dpart, poly, zf, H, mat, skip_front=False, win=None, floors=1, fh=3.2, z0=0.0, spacing=3.2):
    """Paredes de um volume simples com janelas regulares por pavimento (fachadas sem foto)."""
    for k, F in enumerate(frames_of(poly)):
        if skip_front and k == skip_front - 1:
            continue
        ops = []
        if win and F.L > 2.5:
            n = max(1, int(F.L / spacing))
            for f in range(floors):
                for i in range(n):
                    u = F.L * (i + 0.5) / n
                    ops.append(Op(u, win[0], z0 + f * fh + win[2], win[1], depth=0.2, cols=2, rows=2,
                                  frame=win[3] if len(win) > 3 else "madeira_branca",
                                  surround=win[4] if len(win) > 4 else None, sill=True))
        wall(part, F, (0, zf, F.L, H), mat, ops, dpart=dpart)
