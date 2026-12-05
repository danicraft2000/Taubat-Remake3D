#!/usr/bin/env python3
"""
Gera o cadastro georreferenciado das referências de Taubaté:
  data/landmarks.json        (cadastro completo, consumido pelo app e pelo Blender)
  data/landmarks.geojson     (para abrir em QGIS / geojson.io)
  docs/identificacao-geografica.md (relatório)

Todas as coordenadas vêm das geometrias do OSM (Overture 2026-11-18.0) ou, nos casos
provisórios, de contornos reais de edifícios + registros de endereço.
"""
import datetime
import json
import math
import os
import sys
import warnings

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np
from shapely import transform as shp_transform
from shapely.geometry import Point, mapping, LineString
from shapely.ops import unary_union, nearest_points

from geo import (ROOT, Layer, load_ndjson, osm_ids, osm_ref, primary_name, to_local, to_lonlat, dist_m,
                 ORIGIN_LAT, ORIGIN_LON)
from dem import DEM
from landmarks_spec import LANDMARKS, TORRES, FOTOS

OUT_JSON = os.path.join(ROOT, "data", "landmarks.json")
OUT_GEOJSON = os.path.join(ROOT, "data", "landmarks.geojson")
OUT_MD = os.path.join(ROOT, "docs", "identificacao-geografica.md")
RELEASE = "2026-11-18.0"


def local_geom(g):
    return shp_transform(g, lambda c: np.array([to_local(x, y) for x, y in c]))


def dims(g):
    lg = local_geom(g)
    if lg.area == 0:
        return dict(area_m2=0, comprimento_m=0, largura_m=0, eixo_azimute=None)
    r = lg.minimum_rotated_rectangle
    xs = list(r.exterior.coords)
    e0, e1 = math.dist(xs[0], xs[1]), math.dist(xs[1], xs[2])
    if e0 >= e1:
        dx, dy = xs[1][0] - xs[0][0], xs[1][1] - xs[0][1]
    else:
        dx, dy = xs[2][0] - xs[1][0], xs[2][1] - xs[1][1]
    az = math.degrees(math.atan2(dx, dy)) % 180.0
    return dict(area_m2=round(lg.area, 1), comprimento_m=round(max(e0, e1), 1),
                largura_m=round(min(e0, e1), 1), eixo_azimute=round(az, 1))


def outward_edges(poly_ll):
    """Arestas em coordenadas locais com normal externa (unitária)."""
    lg = local_geom(poly_ll)
    if lg.geom_type == "MultiPolygon":
        lg = max(lg.geoms, key=lambda p: p.area)
    ring = lg.exterior
    cs = list(ring.coords)
    ccw = ring.is_ccw
    edges = []
    for i in range(len(cs) - 1):
        (x0, y0), (x1, y1) = cs[i], cs[i + 1]
        L = math.hypot(x1 - x0, y1 - y0)
        if L < 0.5:
            continue
        tx, ty = (x1 - x0) / L, (y1 - y0) / L
        nx, ny = (ty, -tx) if ccw else (-ty, tx)  # normal à direita para anel anti-horário = externa
        edges.append(dict(i=i, L=L, mid=((x0 + x1) / 2, (y0 + y1) / 2), n=(nx, ny), a=(x0, y0), b=(x1, y1)))
    return edges


def facade_runs(edges, max_turn=25.0):
    """Agrupa arestas consecutivas com normais parecidas em 'trechos de fachada'."""
    if not edges:
        return []
    runs = [[edges[0]]]
    for e in edges[1:]:
        r = runs[-1]
        nx = sum(x["n"][0] * x["L"] for x in r)
        ny = sum(x["n"][1] * x["L"] for x in r)
        ang = math.degrees(math.atan2(nx * e["n"][1] - ny * e["n"][0], nx * e["n"][0] + ny * e["n"][1]))
        if abs(ang) <= max_turn and e["i"] == r[-1]["i"] + 1:
            r.append(e)
        else:
            runs.append([e])
    if len(runs) > 1 and runs[0][0]["i"] == 0:
        a, b = runs[-1], runs[0]
        na = (sum(x["n"][0] * x["L"] for x in a), sum(x["n"][1] * x["L"] for x in a))
        nb = (sum(x["n"][0] * x["L"] for x in b), sum(x["n"][1] * x["L"] for x in b))
        ang = math.degrees(math.atan2(na[0] * nb[1] - na[1] * nb[0], na[0] * nb[0] + na[1] * nb[1]))
        if abs(ang) <= max_turn:
            runs[0] = a + b
            runs.pop()
    out = []
    for r in runs:
        L = sum(x["L"] for x in r)
        nx = sum(x["n"][0] * x["L"] for x in r)
        ny = sum(x["n"][1] * x["L"] for x in r)
        nn = math.hypot(nx, ny) or 1
        mx = sum(x["mid"][0] * x["L"] for x in r) / L
        my = sum(x["mid"][1] * x["L"] for x in r) / L
        out.append(dict(i=r[0]["i"], L=L, mid=(mx, my), n=(nx / nn, ny / nn), a=r[0]["a"], b=r[-1]["b"]))
    return out


def facade_towards(poly_ll, target_local, road_local=None, axis_mode=False):
    """Escolhe a aresta da fachada principal.
    - axis_mode (igrejas): a fachada é uma das extremidades do eixo maior; escolhe a extremidade
      cujo sentido do eixo aponta para o alvo.
    - road_local: escolhe as arestas mais próximas da via cuja normal aponta para ela.
    - senão: aresta cuja normal aponta para o alvo (ponderada por comprimento e distância)."""
    tx, ty = target_local
    edges = outward_edges(poly_ll)
    best, bs = None, -1e9
    if axis_mode:
        d = dims(poly_ll)
        ax = math.radians(d["eixo_azimute"])
        lg = local_geom(poly_ll)
        cx, cy = lg.centroid.x, lg.centroid.y
        bearing = math.atan2(tx - cx, ty - cy)
        cand = [ax, ax + math.pi]
        az = min(cand, key=lambda a: abs(math.atan2(math.sin(a - bearing), math.cos(a - bearing))))
        ux, uy = math.sin(az), math.cos(az)
        for e in edges:
            dot = e["n"][0] * ux + e["n"][1] * uy
            proj = (e["mid"][0] - cx) * ux + (e["mid"][1] - cy) * uy
            s = dot * 2 + proj / max(d["comprimento_m"], 1) + e["L"] / max(d["largura_m"], 1) * 0.3
            if dot > 0.7 and s > bs:
                bs, best = s, e
        if best is None:
            return None
        res_az = math.degrees(az) % 360
    else:
        for e in facade_runs(edges):
            mx, my = e["mid"]
            if road_local is not None:
                q = nearest_points(road_local, Point(mx, my))[0]
                vx, vy = q.x - mx, q.y - my
            else:
                vx, vy = tx - mx, ty - my
            dd = math.hypot(vx, vy) or 1e-6
            dot = (e["n"][0] * vx + e["n"][1] * vy) / dd
            if dot <= 0.3 or e["L"] < 3:
                continue
            s = e["L"] * dot / (1 + dd / 15.0)
            if s > bs:
                bs, best = s, e
        if best is None:
            return None
        res_az = math.degrees(math.atan2(best["n"][0], best["n"][1])) % 360
    a_ll = to_lonlat(*best["a"])
    b_ll = to_lonlat(*best["b"])
    return dict(azimute=round(res_az, 1), largura_m=round(best["L"], 1),
                aresta=[[round(a_ll[0], 7), round(a_ll[1], 7)], [round(b_ll[0], 7), round(b_ll[1], 7)]])


def main():
    print("carregando camadas...", file=sys.stderr)
    B = Layer(load_ndjson("buildings.ndjson"))
    S = Layer(load_ndjson("segments.ndjson", lambda f: f["properties"].get("subtype") == "road"))
    LU = Layer(load_ndjson("land_use.ndjson"))
    INF = Layer(load_ndjson("infrastructure.ndjson"))
    DIV = Layer(load_ndjson("divisions_area.ndjson",
                            lambda f: f["properties"]["subtype"] in ("neighborhood", "macrohood", "microhood")))
    places = json.load(open(os.path.join(ROOT, "data", "processed", "places_evidence.json")))
    dem = DEM()

    index = {}
    for lname, layer in (("buildings", B), ("land_use", LU), ("infrastructure", INF)):
        for f in layer.feats:
            for rid in osm_ids(f["properties"]):
                index.setdefault(rid.split("@")[0], (lname, f))

    def osm_obj(rid):
        lname, f = index[rid]
        rec = [r for r in osm_ids(f["properties"]) if r.split("@")[0] == rid][0]
        kind, num, ver, url = osm_ref(rec)
        p = f["properties"]
        return f, dict(tipo=kind, id=num, versao=ver, url=url, nome=primary_name(p), camada_overture=lname,
                       subtipo=p.get("subtype"), classe=p.get("class"),
                       altura=p.get("height"), pavimentos=p.get("num_floors"))

    def road_target(name, near_ll):
        segs = [s for d, s in S.near(near_ll[0], near_ll[1], 400) if primary_name(s["properties"]) == name]
        if not segs:
            return None
        u = unary_union([s["_geom"] for s in segs])
        q = nearest_points(u, Point(*near_ll))[0]
        return to_local(q.x, q.y), local_geom(u)

    def address(lon, lat):
        seen, roads = set(), []
        for d, s in S.near(lon, lat, 70):
            n = primary_name(s["properties"])
            if n and n not in seen:
                seen.add(n)
                roads.append(dict(via=n, classe=s["properties"]["class"], distancia_m=round(d, 1)))
        bairros = {}
        for f in DIV.containing(lon, lat):
            bairros[f["properties"]["subtype"]] = primary_name(f["properties"])
        return roads[:4], bairros

    out = []
    for L in LANDMARKS:
        rec = dict(id=L["id"], nome=L["nome"], nome_na_lista=L["nome_lista"], categoria=L["categoria"],
                   status=L["status"], confianca=L["confianca"])
        geom = None
        osm_main = None
        if "osm" in L:
            f, osm_main = osm_obj(L["osm"])
            geom = f["_geom"]
        elif "footprint_mais_proximo" in L:
            fp = L["footprint_mais_proximo"]
            segs = [s for d, s in S.near(fp["lon"], fp["lat"], 200) if primary_name(s["properties"]) == fp["via"]]
            road = local_geom(unary_union([s["_geom"] for s in segs]))
            cands = []
            for d, f in B.near(fp["lon"], fp["lat"], 90):
                lg = local_geom(f["_geom"])
                if lg.area < fp.get("area_min", 0):
                    continue
                cands.append((d + 2 * lg.distance(road), f))
            cands.sort(key=lambda t: t[0])
            f = cands[0][1]
            geom = f["_geom"]
            src = (f["properties"].get("sources") or [{}])[0]
            rec["contorno_fonte"] = dict(dataset=src.get("dataset"), overture_id=f["properties"]["id"],
                                         licenca=src.get("license"))
        rel = []
        for rid in L.get("relacionados", []):
            if rid in index:
                rel.append(osm_obj(rid)[1])
        rec["osm"] = osm_main
        rec["osm_relacionados"] = rel

        if geom.geom_type in ("Polygon", "MultiPolygon"):
            c = geom.representative_point() if not geom.centroid.within(geom) else geom.centroid
            rec["geometria"] = "poligono"
            rec["contorno"] = mapping(geom)
            rec["dimensoes"] = dims(geom)
        else:
            c = geom if geom.geom_type == "Point" else geom.centroid
            rec["geometria"] = "ponto"
        lon, lat = c.x, c.y
        # parque: o "ponto" do marco é o portal (cruzamento da via de acesso com o limite)
        if "portal" in L:
            pt = Point(L["portal"]["lon"], L["portal"]["lat"])
            bd = geom.boundary
            best = None
            for d, s in S.near(pt.x, pt.y, 60):
                inter = s["_geom"].intersection(bd)
                if not inter.is_empty:
                    q = inter if inter.geom_type == "Point" else list(getattr(inter, "geoms", [inter]))[0]
                    dd = dist_m(pt.x, pt.y, q.x, q.y)
                    if best is None or dd < best[0]:
                        best = (dd, q, s)
            q = best[1] if best else bd.interpolate(bd.project(pt))
            # orientação do portal: normal externa do limite no ponto
            pq = local_geom(geom).exterior if geom.geom_type == "Polygon" else None
            lq = to_local(q.x, q.y)
            s0 = pq.project(Point(lq))
            p1, p2 = pq.interpolate(max(0, s0 - 3)), pq.interpolate(s0 + 3)
            tx, ty = p2.x - p1.x, p2.y - p1.y
            n = math.hypot(tx, ty)
            nx, ny = (ty / n, -tx / n) if pq.is_ccw else (-ty / n, tx / n)
            rec["portal"] = dict(lon=round(q.x, 7), lat=round(q.y, 7),
                                 azimute_frente=round(math.degrees(math.atan2(nx, ny)) % 360, 1),
                                 metodo="cruzamento da via de acesso com o limite OSM do parque, junto ao endereço R. José de Lima, 450",
                                 via_de_acesso=primary_name(best[2]["properties"]) if best else None)
            lon_pt, lat_pt = q.x, q.y
        else:
            lon_pt, lat_pt = lon, lat
        alt = dem.height(lon_pt, lat_pt)
        x, y = to_local(lon_pt, lat_pt)
        rec["coordenadas"] = dict(lat=round(lat_pt, 7), lon=round(lon_pt, 7), altitude_terreno_m=round(alt, 1),
                                  local_x_m=round(x, 2), local_y_m=round(y, 2))
        if rec["geometria"] == "poligono" and "portal" in rec:
            rec["coordenadas_centroide"] = dict(lat=round(lat, 7), lon=round(lon, 7))
        roads, bairros = address(lon_pt, lat_pt)
        rec["endereco"] = dict(vias_osm_proximas=roads, bairro=bairros.get("macrohood"),
                               subdistrito=bairros.get("neighborhood"), microbairro=bairros.get("microhood"))
        regs = [p for p in places if p["name"] in L.get("places", [])]
        for p in regs:
            p["distancia_ao_marco_m"] = round(dist_m(lon_pt, lat_pt, p["lon"], p["lat"]), 1)
        rec["registros_poi"] = regs
        # fachada
        fa = L.get("fachada")
        if fa and rec["geometria"] == "poligono":
            tgt, road_l = None, None
            if "para_via" in fa:
                rt = road_target(fa["para_via"], (lon, lat))
                if rt:
                    tgt, road_l = rt
                metodo = f"aresta do contorno voltada para {fa['para_via']} (via OSM)"
            elif "para_landuse" in fa:
                g2, o2 = osm_obj(fa["para_landuse"])
                cc = g2["_geom"].centroid
                tgt = to_local(cc.x, cc.y)
                metodo = f"aresta voltada para {o2['nome'] or 'área OSM ' + fa['para_landuse']} ({o2['url']})"
            fr = facade_towards(geom, tgt, road_l, fa.get("eixo", False)) if tgt else None
            if fr and fa.get("eixo"):
                metodo += "; fachada numa extremidade do eixo maior (igreja)"
            if fr:
                fr["metodo"] = metodo
            rec["fachada_principal"] = fr
        elif fa and "para_via" in fa:
            rt = road_target(fa["para_via"], (lon, lat))
            tgt = rt[0] if rt else None
            if tgt:
                az = math.degrees(math.atan2(tgt[0] - x, tgt[1] - y)) % 360
                rec["fachada_principal"] = dict(azimute=round(az, 1),
                                                metodo=f"voltada para {fa['para_via']} (via OSM)")
        rec["referencia_fotografica"] = [dict(arquivo=a, descricao=FOTOS[a]) for a in L.get("fotos", [])]
        rec["evidencias"] = L.get("evidencias", [])
        rec["pendencias"] = L.get("pendencias", [])
        rec["partes_estimadas"] = L.get("estimado", [])
        rec["fidelidade_planejada"] = ("alta" if len(L.get("fotos", [])) >= 1 and L["status"] != "pendente" else "baixa")
        rec["modelo"] = dict(arquivo=f"models/{L['id']}.glb")
        out.append(rec)

    # ---------------- torres do Alto São Pedro ----------------
    T = TORRES
    cx, cy = T["centro"]["lon"], T["centro"]["lat"]
    sites = []
    for s in T["sites_nomeados"]:
        if "osm" in s:
            f, o = osm_obj(s["osm"])
            c = f["_geom"].centroid
            sites.append(dict(nome=s["nome"], lon=c.x, lat=c.y, fonte=o["url"], geom=f["_geom"]))
        else:
            p = [p for p in places if p["name"] == s["place"]][0]
            sites.append(dict(nome=s["nome"], lon=p["lon"], lat=p["lat"],
                              fonte=f"registro POI ({p['address']})", geom=Point(p["lon"], p["lat"])))
    torres = []
    for f in INF.feats:
        p = f["properties"]
        if p["subtype"] != "communication" or p["class"] not in ("communication_tower", "mobile_phone_tower"):
            continue
        g = f["_geom"]
        if dist_m(g.x, g.y, cx, cy) > T["raio_m"]:
            continue
        rid = osm_ids(p)[0]
        kind, num, ver, url = osm_ref(rid)
        key = rid.split("@")[0]
        tr = dict(id=f"torre-{key}", osm=dict(tipo=kind, id=num, versao=ver, url=url, classe=p["class"]),
                  coordenadas=dict(lat=round(g.y, 7), lon=round(g.x, 7),
                                   altitude_terreno_m=round(dem.height(g.x, g.y), 1),
                                   local_x_m=round(to_local(g.x, g.y)[0], 2), local_y_m=round(to_local(g.x, g.y)[1], 2)),
                  altura_osm=p.get("height"))
        if key in T["atribuicoes"]:
            a = T["atribuicoes"][key]
            tr.update(emissora=a["emissora"], confianca_emissora=a["confianca"], motivo=a["motivo"])
        else:
            cands = sorted(((dist_m(g.x, g.y, s["lon"], s["lat"]) if not s["geom"].geom_type.endswith("Polygon")
                             else dist_m(g.x, g.y, *nearest_points(s["geom"], g)[0].coords[0]), s) for s in sites),
                           key=lambda t: t[0])
            near = [dict(site=s["nome"], distancia_m=round(d, 1), fonte=s["fonte"]) for d, s in cands if d < 45]
            tr.update(emissora="não identificada", confianca_emissora="—", candidatos_por_proximidade=near)
        torres.append(tr)
    torres.sort(key=lambda t: (t.get("emissora") == "não identificada", t["coordenadas"]["lon"]))

    doc = dict(
        projeto="Taubaté 3D — reconstrução de monumentos e edifícios reais",
        gerado_em=datetime.date.today().isoformat(),
        fontes=dict(
            osm=f"OpenStreetMap © colaboradores do OSM (ODbL 1.0), via Overture Maps release {RELEASE} (AWS Open Data). "
                "Overpass API e Nominatim não estavam acessíveis no ambiente de geração.",
            contornos_complementares="Google Open Buildings (CC BY 4.0 / ODbL) e Microsoft ML Buildings (ODbL) via Overture",
            registros_poi="Overture Places (Meta/Microsoft/Foursquare — CDLA-Permissive-2.0), usados só como evidência de endereço",
            elevacao="Copernicus DEM GLO-30 © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, "
                     "fornecido no âmbito do COPERNICUS pela União Europeia e ESA",
        ),
        sistema_local=dict(descricao="plano tangente local (Leste-Norte), metros", origem_lat=ORIGIN_LAT,
                           origem_lon=ORIGIN_LON, origem_altitude_m=round(dem.height(ORIGIN_LON, ORIGIN_LAT), 1)),
        referencias=out,
        torres_alto_sao_pedro=dict(torres=torres, emissoras_pendentes=T["pendentes"],
                                   observacao="Posições = nós OSM de torre de comunicação. Altura sem tag no OSM: estimada no modelo."),
    )
    with open(OUT_JSON, "w") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)

    feats = []
    for r in out:
        props = {k: v for k, v in r.items() if k not in ("contorno",)}
        feats.append(dict(type="Feature", geometry=dict(type="Point", coordinates=[r["coordenadas"]["lon"], r["coordenadas"]["lat"]]),
                          properties=dict(id=r["id"], nome=r["nome"], status=r["status"], confianca=r["confianca"],
                                          osm=(r["osm"] or {}).get("url"))))
        if "contorno" in r:
            feats.append(dict(type="Feature", geometry=r["contorno"],
                              properties=dict(id=r["id"] + "-contorno", nome=r["nome"], status=r["status"])))
    for t in torres:
        feats.append(dict(type="Feature", geometry=dict(type="Point", coordinates=[t["coordenadas"]["lon"], t["coordenadas"]["lat"]]),
                          properties=dict(id=t["id"], nome="Torre — " + t["emissora"], osm=t["osm"]["url"])))
    json.dump(dict(type="FeatureCollection", features=feats), open(OUT_GEOJSON, "w"), ensure_ascii=False)
    write_report(doc)
    print(f"OK: {len(out)} referências, {len(torres)} torres", file=sys.stderr)


STATUS_TXT = {"confirmada": "✅ confirmada", "confirmada_por_correspondencia": "✅ confirmada (correspondência)",
              "provisoria": "⚠️ provisória", "pendente": "⛔ pendente"}


def write_report(doc):
    L = []
    w = L.append
    w("# Identificação geográfica — Taubaté 3D\n")
    w(f"Gerado em {doc['gerado_em']} por `tools/build_landmarks.py` a partir de `tools/landmarks_spec.py`.\n")
    w("## Fontes e método\n")
    w("- **OpenStreetMap** (© colaboradores do OSM, ODbL) obtido do **Overture Maps release "
      f"{RELEASE}** (GeoParquet no AWS Open Data), que preserva o ID original de cada objeto OSM. "
      "**A Overpass API e o Nominatim estavam bloqueados pela política de rede do ambiente**, por isso a consulta foi "
      "feita por leitura direta dos arquivos (`tools/overture_extract.py`). Limitação: o Overture não redistribui nós de "
      "POI do OSM (ex.: `amenity=theatre` sem edifício), então referências mapeadas só como nó podem existir no OSM e "
      "não aparecer aqui — elas estão marcadas como provisórias para conferência na Overpass.")
    w("- **Registros POI** (Overture Places: Meta/Microsoft/Foursquare) usados apenas como evidência de nome e endereço — "
      "as coordenadas desses registros às vezes estão deslocadas e **nunca** são usadas como posição final de um edifício.")
    w("- **Altitude do terreno**: Copernicus DEM GLO-30 com filtro morfológico para remover prédios/árvores (aprox. DTM).")
    w("- Cada passo do roteiro foi seguido: busca por nome no OSM → identificação do objeto → nome oficial → "
      "lat/lon calculada da geometria → endereço pelas vias OSM e registros POI → verificação de vizinhança → comparação "
      "com as fotos → grau de confiança.\n")
    w("Sistema local do mundo 3D: plano tangente com origem em "
      f"lat {doc['sistema_local']['origem_lat']}, lon {doc['sistema_local']['origem_lon']} (Praça Dom Epaminondas).\n")
    w("## Resumo\n")
    w("| # | Referência | Status | Confiança | OSM | Lat, Lon | Alt. (m) | Bairro |")
    w("|---|---|---|---|---|---|---|---|")
    for i, r in enumerate(doc["referencias"], 1):
        o = r["osm"]
        osm = f"[{o['tipo']} {o['id']}]({o['url']})" if o else "— (contorno não OSM)"
        c = r["coordenadas"]
        w(f"| {i} | {r['nome_na_lista']} | {STATUS_TXT[r['status']]} | {r['confianca']} | {osm} | "
          f"{c['lat']:.6f}, {c['lon']:.6f} | {c['altitude_terreno_m']:.0f} | {r['endereco']['bairro'] or '—'} |")
    t = doc["torres_alto_sao_pedro"]
    w(f"| {len(doc['referencias']) + 1} | Torres retransmissoras do Alto São Pedro | ✅ {len(t['torres'])} torres OSM | "
      "posições: alta; emissoras: ver tabela | nós OSM | ver abaixo | — | Alto de São Pedro |")
    w("")
    w("**Não posicionadas (pendentes):** " + "; ".join(f"{p['emissora']} — {p['motivo']}" for p in t["emissoras_pendentes"]) + ".\n")
    w("## Fichas\n")
    for r in doc["referencias"]:
        w(f"### {r['nome_na_lista']} — {r['nome']}\n")
        w(f"- **ID:** `{r['id']}` · **Status:** {STATUS_TXT[r['status']]} · **Confiança:** {r['confianca']}")
        if r["osm"]:
            o = r["osm"]
            w(f"- **OSM:** [{o['tipo']} {o['id']} v{o['versao']}]({o['url']}) — nome no OSM: *{o['nome'] or '(sem nome)'}*"
              + (f", {o['subtipo']}/{o['classe']}" if o['subtipo'] or o['classe'] else "")
              + (f", {o['pavimentos']} pavimentos" if o['pavimentos'] else ""))
        if r.get("contorno_fonte"):
            cf = r["contorno_fonte"]
            w(f"- **Contorno (não OSM):** {cf['dataset']} ({cf['licenca']}), id Overture `{cf['overture_id']}`")
        for o in r["osm_relacionados"]:
            w(f"- Relacionado: [{o['tipo']} {o['id']}]({o['url']}) *{o['nome'] or ''}*")
        c = r["coordenadas"]
        w(f"- **Coordenadas:** {c['lat']:.7f}, {c['lon']:.7f} · altitude do terreno ≈ {c['altitude_terreno_m']:.0f} m · "
          f"local ({c['local_x_m']:.1f}, {c['local_y_m']:.1f}) m")
        if r.get("portal"):
            p = r["portal"]
            w(f"- **Portal (estimado):** {p['lat']:.7f}, {p['lon']:.7f}, frente para azimute {p['azimute_frente']}° — {p['metodo']}")
        if r.get("dimensoes"):
            d = r["dimensoes"]
            w(f"- **Planta:** {d['area_m2']:.0f} m², {d['comprimento_m']} × {d['largura_m']} m, eixo maior a {d['eixo_azimute']}°")
        if r.get("fachada_principal"):
            f = r["fachada_principal"]
            w(f"- **Fachada principal:** azimute {f['azimute']}° — {f['metodo']}")
        e = r["endereco"]
        vias = ", ".join(f"{v['via']} ({v['distancia_m']:.0f} m)" for v in e["vias_osm_proximas"])
        w(f"- **Endereço (vias OSM):** {vias or '—'} · bairro {e['bairro'] or '—'} · {e['subdistrito'] or ''}")
        for p in r["registros_poi"]:
            w(f"- Registro POI: *{p['name']}* — {p['address'] or 's/ endereço'} (conf. {p['confidence']}, "
              f"ponto a {p['distancia_ao_marco_m']:.0f} m do marco)")
        if r["referencia_fotografica"]:
            w("- **Fotos do usuário:** " + "; ".join(f"`{f['arquivo']}` ({f['descricao']})" for f in r["referencia_fotografica"]))
        else:
            w("- **Fotos do usuário:** nenhuma — modelo será de baixa fidelidade até receber referências.")
        for ev in r["evidencias"]:
            w(f"  - {ev}")
        if r["partes_estimadas"]:
            w("- **Partes estimadas:** " + "; ".join(r["partes_estimadas"]))
        if r["pendencias"]:
            w("- **Pendências:** " + "; ".join(r["pendencias"]))
        w("")
    w("### Torres retransmissoras do Alto São Pedro\n")
    w("Todas as torres de comunicação mapeadas no OSM num raio de 650 m do topo do morro. Posições confirmadas (nós OSM); "
      "a emissora só é atribuída quando há evidência.\n")
    w("| Torre (OSM) | Classe | Lat, Lon | Alt. terreno | Emissora | Candidatos por proximidade (< 45 m) |")
    w("|---|---|---|---|---|---|")
    for tr in t["torres"]:
        o = tr["osm"]
        cand = "; ".join(f"{c['site']} ({c['distancia_m']:.0f} m)" for c in tr.get("candidatos_por_proximidade", [])) or "—"
        w(f"| [{o['tipo']} {o['id']}]({o['url']}) | {o['classe']} | {tr['coordenadas']['lat']:.6f}, "
          f"{tr['coordenadas']['lon']:.6f} | {tr['coordenadas']['altitude_terreno_m']:.0f} m | {tr['emissora']} | {cand} |")
    w("")
    w("**Emissoras pendentes:**")
    for p in t["emissoras_pendentes"]:
        w(f"- {p['emissora']}: {p['motivo']}. Para posicionar, enviar foto da torre/placa ou link do objeto no OSM.")
    w("")
    w("## O que preciso de você para fechar as pendências\n")
    w("1. **Teatro Metrópole** e **Prefeitura**: confirmar o lote (link do Google Maps/OSM ou foto aérea).")
    w("2. **Terminal Rodoviário**: a foto é da Rodoviária Nova (intermunicipal) ou da Rodoviária Velha (urbana)?")
    w("3. **Havan**: a foto é da loja do Centro (Rua Visconde do Rio Branco) ou de outra unidade?")
    w("4. **Relógio da CTI**: confirmar que é o *Edifício Félix Guisard* (Praça Félix Guisard).")
    w("5. **SBT, Band e demais emissoras**: fotos das torres ou da placa de identificação.")
    w("6. **Museu Mazzaropi, Câmara Municipal, Avenida do Povo**: fotos das fachadas (hoje modelados com baixa fidelidade).")
    w("7. Liberar `overpass-api.de` e `nominatim.openstreetmap.org` no ambiente permite conferir nós de POI do OSM.\n")
    with open(OUT_MD, "w") as fh:
        fh.write("\n".join(L))


if __name__ == "__main__":
    main()
