"""
Dados de cada referência para os scripts de modelagem: contorno OSM no referencial do
modelo, referencial da fachada (a partir do azimute calculado em data/landmarks.json),
cotas do terreno sob a planta (Copernicus DEM) e montagem/exportação.

Referenciais
- "modelo": origem no ponto da referência (coordenadas.local_x_m/local_y_m), z = 0 na
  altitude do terreno nesse ponto; X = leste, Y = norte.
- "fachada" (local): x ao longo da fachada principal, crescendo para a direita de quem a
  olha de fora; y para dentro do edifício (y = 0 no plano da fachada); z para cima.
  Matriz B leva local -> modelo.
"""
import json
import math
import os
import sys

import bpy  # noqa: F401  (bmesh/mathutils dependem do bpy carregado)
from mathutils import Matrix, Vector
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "blender"))

from geo import to_local  # noqa: E402

_LM = None
_DEM = None


def landmarks():
    global _LM
    if _LM is None:
        _LM = json.load(open(os.path.join(ROOT, "data", "landmarks.json"), encoding="utf-8"))
    return _LM


def dem():
    global _DEM
    if _DEM is None:
        from dem import DEM
        _DEM = DEM()
    return _DEM


class Ctx:
    def __init__(self, ref, az=None, poly_override=None):
        self.ref = ref
        c = ref["coordenadas"]
        self.ax, self.ay = c["local_x_m"], c["local_y_m"]
        self.alt = c["altitude_terreno_m"]
        self.lon, self.lat = c["lon"], c["lat"]
        fa = ref.get("fachada_principal") or {}
        self.az = az if az is not None else fa.get("azimute", 0.0)
        a = math.radians(self.az)
        self.n = Vector((math.sin(a), math.cos(a), 0))          # normal externa da fachada
        self.t = Vector((-math.cos(a), math.sin(a), 0))         # u -> direita de quem olha de fora
        self.poly_model = None
        geom = poly_override or (ref.get("contorno") or {})
        if geom and geom.get("type") == "Polygon":
            ring = geom["coordinates"][0]
            pts = [to_local(lon, lat) for lon, lat in ring]
            pts = [(x - self.ax, y - self.ay) for x, y in pts]
            self.poly_model = [tuple(p) for p in orient(Polygon(pts), 1.0).exterior.coords][:-1]
        # retângulo alinhado à fachada
        if self.poly_model:
            xs = [Vector(p + (0,)).dot(self.t) for p in self.poly_model]
            ys = [-Vector(p + (0,)).dot(self.n) for p in self.poly_model]
            self.W = max(xs) - min(xs)
            self.D = max(ys) - min(ys)
            self.ox = (max(xs) + min(xs)) / 2
            self.oy = min(ys)
        else:
            self.W = self.D = 0.0
            self.ox = self.oy = 0.0
        # B: local -> modelo
        org = self.t * self.ox - self.n * self.oy
        B = Matrix((self.t, -self.n, Vector((0, 0, 1)))).transposed().to_4x4()
        B.translation = org
        self.B = B
        self.Binv = B.inverted()
        self.poly_local = None
        if self.poly_model:
            pl = [tuple((self.Binv @ Vector((x, y, 0)))[:2]) for x, y in self.poly_model]
            self.poly_local = [tuple(p) for p in orient(Polygon(pl), 1.0).exterior.coords][:-1]

    # ----------------------------------------------------------------- terreno
    def terrain_rel(self, pts_model):
        """Altura do terreno (DEM filtrado) relativa a z=0 do modelo nos pontos (x, y) do modelo."""
        from geo import to_lonlat
        d = dem()
        out = []
        for x, y in pts_model:
            lon, lat = to_lonlat(x + self.ax, y + self.ay)
            out.append(d.height(lon, lat) - self.alt)
        return out

    def ground_range(self, poly_local=None, step=6.0):
        """(mín, máx) do terreno relativo sob a planta (amostragem em grade)."""
        P = Polygon(poly_local or self.poly_local)
        x0, y0, x1, y1 = P.bounds
        pts = []
        import numpy as np
        for x in np.arange(x0, x1 + step, step):
            for y in np.arange(y0, y1 + step, step):
                pts.append((x, y))
        pts += list(P.exterior.coords)
        pm = [tuple((self.B @ Vector((x, y, 0)))[:2]) for x, y in pts]
        h = self.terrain_rel(pm)
        return min(h), max(h)

    def info(self):
        return dict(id=self.ref["id"], W=round(self.W, 2), D=round(self.D, 2), az=self.az, alt=self.alt,
                    n_vert=len(self.poly_local or []))


def ref(id_):
    for r in landmarks()["referencias"]:
        if r["id"] == id_:
            return r
    raise KeyError(id_)


def ctx(id_, **kw):
    return Ctx(ref(id_), **kw)


def place(objs, M):
    """Aplica a matriz M (local -> modelo) na malha de cada objeto."""
    for o in objs:
        if o.type == "MESH":
            o.data.transform(M)
            if M.to_3x3().determinant() < 0:
                o.data.flip_normals()
    return objs


def _ground_at(self, xl, yl):
    """Terreno relativo (m) no ponto (x, y) do referencial local."""
    p = self.B @ Vector((xl, yl, 0))
    return self.terrain_rel([(p.x, p.y)])[0]


def _anchor_frame(self, az=None):
    """Referencial local centrado no ponto da referência (sem usar o contorno), orientado pelo azimute."""
    a = math.radians(self.az if az is None else az)
    n = Vector((math.sin(a), math.cos(a), 0))
    t = Vector((-math.cos(a), math.sin(a), 0))
    M = Matrix((t, -n, Vector((0, 0, 1)))).transposed().to_4x4()
    self.B = M
    self.Binv = M.inverted()
    return M


Ctx.ground_at = _ground_at
Ctx.anchor_frame = _anchor_frame


def azimuth_to_center(c):
    """Azimute (graus) do ponto da referência para a Praça Dom Epaminondas (origem do sistema local)."""
    return math.degrees(math.atan2(-c.ax, -c.ay)) % 360


def _draped(self, part, x0, y0, x1, y1, dz, mat, zf, step=6.0, side_mat=None):
    """Laje que acompanha o terreno (topo = terreno + dz) sobre o retângulo local, com saia até zf."""
    nx = max(1, int(math.ceil((x1 - x0) / step)))
    ny = max(1, int(math.ceil((y1 - y0) / step)))
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    ys = [y0 + (y1 - y0) * j / ny for j in range(ny + 1)]
    pm = [tuple((self.B @ Vector((x, y, 0)))[:2]) for y in ys for x in xs]
    h = self.terrain_rel(pm)
    rows = [[(xs[i], ys[j], h[j * (nx + 1) + i] + dz) for i in range(nx + 1)] for j in range(ny + 1)]
    part.grid(rows, mat, closed=False, smooth=False)
    sm = side_mat or mat
    edges = [[rows[0][i] for i in range(nx + 1)], [rows[j][nx] for j in range(ny + 1)],
             [rows[ny][i] for i in range(nx, -1, -1)], [rows[j][0] for j in range(ny, -1, -1)]]
    for e in edges:
        for a, b in zip(e[:-1], e[1:]):
            part.face([(a[0], a[1], zf), (b[0], b[1], zf), (b[0], b[1], b[2]), (a[0], a[1], a[2])], sm,
                      out=(b[1] - a[1], -(b[0] - a[0]), 0.0))
    return rows


def _local_of(self, xm, ym):
    """Ponto do referencial do modelo (leste, norte relativos à âncora) -> referencial local."""
    p = self.Binv @ Vector((xm, ym, 0))
    return p.x, p.y


Ctx.draped = _draped
Ctx.local_of = _local_of
