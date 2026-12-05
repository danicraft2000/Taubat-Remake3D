"""Modelo digital de elevação (Copernicus DEM GLO-30) para Taubaté.

O Copernicus GLO-30 é um modelo de SUPERFÍCIE (DSM): em áreas urbanas inclui
parte da altura de edifícios e árvores. Para usar como terreno aplicamos um filtro
morfológico simples (abertura de cinza 3x3 ~ 90 m seguida de suavização gaussiana),
que remove saliências isoladas de prédios e copas, aproximando um modelo de terreno
(DTM). O resultado continua sendo uma aproximação de ~30 m de resolução.
"""
import os

import numpy as np
import tifffile
from scipy import ndimage

from geo import ROOT

DEM_DIR = os.path.join(ROOT, "data", "raw", "dem")
TILES = {  # (lat_topo, lon_esq) -> arquivo
    (-22.0, -46.0): "Copernicus_DSM_COG_10_S23_00_W046_00_DEM.tif",
    (-23.0, -46.0): "Copernicus_DSM_COG_10_S24_00_W046_00_DEM.tif",
}
RES = 1.0 / 3600.0


class DEM:
    def __init__(self, bbox=(-45.75, -23.25, -45.25, -22.90), dtm_filter=True):
        xmin, ymin, xmax, ymax = bbox
        # Mosaico vertical das duas folhas (mesma longitude)
        top = tifffile.imread(os.path.join(DEM_DIR, TILES[(-22.0, -46.0)]))
        bot = tifffile.imread(os.path.join(DEM_DIR, TILES[(-23.0, -46.0)]))
        full = np.vstack([top, bot])  # linhas: lat -22 -> -24
        self.lat0, self.lon0 = -22.0, -46.0
        r0 = int((self.lat0 - ymax) / RES) - 2
        r1 = int((self.lat0 - ymin) / RES) + 2
        c0 = int((xmin - self.lon0) / RES) - 2
        c1 = int((xmax - self.lon0) / RES) + 2
        r0, c0 = max(r0, 0), max(c0, 0)
        r1, c1 = min(r1, full.shape[0]), min(c1, full.shape[1])
        a = full[r0:r1, c0:c1].astype(np.float32)
        self.raw = a.copy()
        if dtm_filter:
            a = ndimage.grey_opening(a, size=(3, 3))
            a = ndimage.gaussian_filter(a, 0.8)
        self.h = a
        # coordenadas do centro do pixel (0,0) do recorte
        self.top_lat = self.lat0 - r0 * RES - RES / 2
        self.left_lon = self.lon0 + c0 * RES + RES / 2

    def sample(self, lon, lat, raw=False):
        a = self.raw if raw else self.h
        r = (self.top_lat - np.asarray(lat)) / RES
        c = (np.asarray(lon) - self.left_lon) / RES
        return ndimage.map_coordinates(a, [np.atleast_1d(r), np.atleast_1d(c)], order=1, mode="nearest")

    def height(self, lon, lat, raw=False):
        return float(self.sample(lon, lat, raw)[0])
