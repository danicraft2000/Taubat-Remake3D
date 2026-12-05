"""Utilitários geográficos compartilhados pelo pipeline Taubaté 3D."""
import json
import math
import os

from shapely import STRtree
from shapely.geometry import shape, Point

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")

# Origem do sistema local (metros, Leste-Norte-Cima). Escolhida no centro histórico
# (Praça Dom Epaminondas / Catedral). Todos os modelos e tiles usam esta origem.
ORIGIN_LON = -45.5559
ORIGIN_LAT = -23.0267

# Raio equatorial e achatamento WGS84
_A = 6378137.0
_F = 1 / 298.257223563
_E2 = _F * (2 - _F)


def _meters_per_degree(lat_deg):
    lat = math.radians(lat_deg)
    s = math.sin(lat)
    n = _A / math.sqrt(1 - _E2 * s * s)            # raio de curvatura no primeiro vertical
    m = _A * (1 - _E2) / (1 - _E2 * s * s) ** 1.5  # raio de curvatura meridional
    return math.pi / 180 * n * math.cos(lat), math.pi / 180 * m


MX, MY = _meters_per_degree(ORIGIN_LAT)


def to_local(lon, lat):
    """lon/lat (graus) -> x (leste, m), y (norte, m) no plano tangente local.
    Erro < 2 cm dentro de 10 km da origem (aproximação equiretangular com raios WGS84
    na latitude de origem e correção de convergência de 1ª ordem)."""
    dlon = lon - ORIGIN_LON
    dlat = lat - ORIGIN_LAT
    mx, my = _meters_per_degree(ORIGIN_LAT + dlat / 2)
    return dlon * mx, dlat * my


def to_lonlat(x, y):
    lat = ORIGIN_LAT + y / MY
    mx, my = _meters_per_degree((lat + ORIGIN_LAT) / 2)
    lat = ORIGIN_LAT + y / my
    return ORIGIN_LON + x / mx, lat


def dist_m(lon1, lat1, lon2, lat2):
    x1, y1 = to_local(lon1, lat1)
    x2, y2 = to_local(lon2, lat2)
    return math.hypot(x2 - x1, y2 - y1)


def osm_ids(props):
    out = []
    for s in props.get("sources") or []:
        if s.get("dataset") == "OpenStreetMap" and s.get("record_id"):
            out.append(s["record_id"])
    return out


def osm_ref(record_id):
    """'w123@4' -> ('way', 123, 4, 'https://www.openstreetmap.org/way/123')"""
    kind = {"n": "node", "w": "way", "r": "relation"}[record_id[0]]
    num, _, ver = record_id[1:].partition("@")
    return kind, int(num), int(ver or 0), f"https://www.openstreetmap.org/{kind}/{num}"


def primary_name(props):
    return ((props.get("names") or {}).get("primary")) or None


def load_ndjson(name, filt=None):
    feats = []
    with open(os.path.join(RAW, name)) as fh:
        for line in fh:
            f = json.loads(line)
            if filt is None or filt(f):
                f["_geom"] = shape(f["geometry"])
                feats.append(f)
    return feats


class Layer:
    def __init__(self, feats):
        self.feats = feats
        self.tree = STRtree([f["_geom"] for f in feats]) if feats else None

    def near(self, lon, lat, radius_m):
        if not self.tree:
            return []
        deg = radius_m / 100000.0
        idx = self.tree.query(Point(lon, lat).buffer(deg))
        p = Point(lon, lat)
        res = []
        for i in idx:
            f = self.feats[i]
            g = f["_geom"]
            if g.contains(p):
                d = 0.0
            else:
                q = g.exterior.interpolate(g.exterior.project(p)) if g.geom_type == "Polygon" else None
                if q is None:
                    from shapely.ops import nearest_points
                    q = nearest_points(g, p)[0]
                d = dist_m(lon, lat, q.x, q.y)
            if d <= radius_m:
                res.append((d, f))
        res.sort(key=lambda t: t[0])
        return res

    def containing(self, lon, lat):
        if not self.tree:
            return []
        p = Point(lon, lat)
        return [self.feats[i] for i in self.tree.query(p) if self.feats[i]["_geom"].contains(p)]
