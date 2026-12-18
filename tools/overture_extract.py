#!/usr/bin/env python3
"""
Extrai dados do OpenStreetMap (redistribuídos pelo Overture Maps no AWS Open Data)
para uma caixa geográfica, usando apenas leituras HTTP por faixa (range requests).

Por que Overture e não Overpass?
  O ambiente onde este projeto foi gerado não tem acesso à Overpass API nem ao
  Nominatim. O Overture Maps publica, em GeoParquet, os edifícios, vias, uso do
  solo, infraestrutura e divisões administrativas derivados do OSM, preservando o
  identificador original de cada objeto OSM (campo sources[].record_id, ex.:
  "w123456789@7" = way 123456789, versão 7). Assim cada elemento continua
  rastreável até o OpenStreetMap.

Uso:
  python tools/overture_extract.py --theme buildings --type building \
      --bbox=-45.72,-23.16,-45.40,-22.88 --out data/raw/buildings.ndjson

Com --clip arquivo.geojson (polígono em lon/lat) só ficam as feições que tocam o polígono
(ex.: o corredor da rota da caminhada, em vez da caixa inteira).
"""
import argparse
import concurrent.futures as cf
import io
import json
import re
import sys
import threading
import time

import pyarrow.parquet as pq
import requests
from shapely import wkb, prepared
from shapely.geometry import mapping, shape

BUCKET = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com"
DEFAULT_RELEASE = "2026-11-18.0"

_local = threading.local()


def session():
    s = getattr(_local, "s", None)
    if s is None:
        s = requests.Session()
        _local.s = s
    return s


def http_get(url, headers=None, retries=5):
    for attempt in range(retries):
        try:
            r = session().get(url, headers=headers or {}, timeout=120)
            if r.status_code in (200, 206):
                return r
            if r.status_code in (429, 503):
                time.sleep(2 + attempt * 3)
                continue
            r.raise_for_status()
        except requests.RequestException:
            if attempt == retries - 1:
                raise
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"falha ao baixar {url}")


def list_files(release, theme, typ):
    prefix = f"release/{release}/theme={theme}/type={typ}/"
    keys, token = [], None
    while True:
        url = f"{BUCKET}/?list-type=2&prefix={prefix}"
        if token:
            url += "&continuation-token=" + requests.utils.quote(token, safe="")
        t = http_get(url).text
        for k, size in re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>", t):
            if k.endswith(".parquet"):
                keys.append((k, int(size)))
        m = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", t)
        if not m:
            break
        token = m.group(1)
    return keys


class RangeFile(io.RawIOBase):
    """Arquivo somente-leitura sobre HTTP com cache de blocos."""

    BLOCK = 1 << 20

    def __init__(self, url, size):
        self.url, self.size, self.pos = url, size, 0
        self.cache = {}

    def readable(self):
        return True

    def seekable(self):
        return True

    def seek(self, off, whence=0):
        if whence == 0:
            self.pos = off
        elif whence == 1:
            self.pos += off
        else:
            self.pos = self.size + off
        return self.pos

    def tell(self):
        return self.pos

    def _fetch(self, start, end):
        r = http_get(self.url, {"Range": f"bytes={start}-{end - 1}"})
        return r.content

    def read(self, n=-1):
        if n is None or n < 0:
            n = self.size - self.pos
        n = max(0, min(n, self.size - self.pos))
        if n == 0:
            return b""
        start, end = self.pos, self.pos + n
        if n > 4 * self.BLOCK:  # leitura grande: direto
            data = self._fetch(start, end)
        else:
            b0, b1 = start // self.BLOCK, (end - 1) // self.BLOCK
            missing = [b for b in range(b0, b1 + 1) if b not in self.cache]
            if missing:
                s = missing[0] * self.BLOCK
                e = min(self.size, (missing[-1] + 1) * self.BLOCK)
                blob = self._fetch(s, e)
                for b in missing:
                    off = b * self.BLOCK - s
                    self.cache[b] = blob[off: off + self.BLOCK]
            data = b"".join(self.cache[b] for b in range(b0, b1 + 1))
            data = data[start - b0 * self.BLOCK: start - b0 * self.BLOCK + n]
        self.pos = end
        return data

    def readinto(self, b):
        d = self.read(len(b))
        b[: len(d)] = d
        return len(d)


def rowgroups_in_bbox(pf, bbox):
    xmin, ymin, xmax, ymax = bbox
    md = pf.metadata
    names = [md.schema.column(i).path for i in range(md.num_columns)]
    idx = {n: i for i, n in enumerate(names)}
    need = ["bbox.xmin", "bbox.xmax", "bbox.ymin", "bbox.ymax"]
    if not all(n in idx for n in need):
        return list(range(md.num_row_groups))
    out = []
    for g in range(md.num_row_groups):
        rg = md.row_group(g)
        st = {n: rg.column(idx[n]).statistics for n in need}
        if any(s is None or not s.has_min_max for s in st.values()):
            out.append(g)
            continue
        if st["bbox.xmax"].max < xmin or st["bbox.xmin"].min > xmax:
            continue
        if st["bbox.ymax"].max < ymin or st["bbox.ymin"].min > ymax:
            continue
        out.append(g)
    return out


def to_jsonable(v):
    if isinstance(v, dict):
        return {k: to_jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [to_jsonable(x) for x in v]
    if isinstance(v, bytes):
        return v.hex()
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


def process_file(key, size, bbox, stats, clip=None):
    url = f"{BUCKET}/{key}"
    f = RangeFile(url, size)
    pf = pq.ParquetFile(f)
    groups = rowgroups_in_bbox(pf, bbox)
    stats["files"] += 1
    if not groups:
        return []
    feats = []
    xmin, ymin, xmax, ymax = bbox
    for g in groups:
        tbl = pf.read_row_group(g)
        stats["rowgroups"] += 1
        for row in tbl.to_pylist():
            bb = row.get("bbox")
            if bb and (bb["xmax"] < xmin or bb["xmin"] > xmax or bb["ymax"] < ymin or bb["ymin"] > ymax):
                continue
            geom = wkb.loads(row.pop("geometry"))
            if clip is not None and not clip.intersects(geom):
                continue
            row.pop("bbox", None)
            feats.append({"type": "Feature", "geometry": mapping(geom), "properties": to_jsonable(row)})
    return feats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", default=DEFAULT_RELEASE)
    ap.add_argument("--theme", required=True)
    ap.add_argument("--type", required=True)
    ap.add_argument("--bbox", required=True, help="xmin,ymin,xmax,ymax (lon/lat)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--clip", help="GeoJSON (lon/lat) com o polígono de recorte (opcional)")
    a = ap.parse_args()
    bbox = [float(x) for x in a.bbox.split(",")]
    clip = None
    if a.clip:
        gj = json.load(open(a.clip))
        g = gj["features"][0]["geometry"] if gj.get("type") == "FeatureCollection" else gj.get("geometry", gj)
        clip = prepared.prep(shape(g))
    files = list_files(a.release, a.theme, a.type)
    print(f"{a.theme}/{a.type}: {len(files)} arquivos", file=sys.stderr)
    stats = {"files": 0, "rowgroups": 0}
    n = 0
    with open(a.out, "w") as out, cf.ThreadPoolExecutor(a.workers) as ex:
        futs = {ex.submit(process_file, k, s, bbox, stats, clip): k for k, s in files}
        for fut in cf.as_completed(futs):
            for feat in fut.result():
                out.write(json.dumps(feat, ensure_ascii=False) + "\n")
                n += 1
            if stats["files"] % 20 == 0:
                print(f"  {stats['files']}/{len(files)} arquivos, {stats['rowgroups']} row groups, {n} feições",
                      file=sys.stderr)
    meta = {"release": a.release, "theme": a.theme, "type": a.type, "bbox": bbox, "clip": a.clip, "features": n,
            "source": f"{BUCKET}/release/{a.release}/theme={a.theme}/type={a.type}/"}
    with open(a.out + ".meta.json", "w") as m:
        json.dump(meta, m, indent=2)
    print(f"OK: {n} feições -> {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
