#!/usr/bin/env python3
"""
Gera web/public/data/landmarks.json: a versão do cadastro de referências (data/landmarks.json) usada pelo
app, com o contorno em coordenadas locais (m), os arquivos e triângulos de cada modelo
(web/public/models/index.json) e as partes estimadas do cadastro somadas às do modelo.

    python tools/export_web_data.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import ROOT, to_local  # noqa: E402

FLATTEN_MAX_M2 = 2500.0  # contornos menores que isto recebem terreno nivelado no app
# modelos com pisos que acompanham o relevo original (Ctx.draped): o terreno não é nivelado sob eles
SEM_NIVELAR = {"tv-vanguarda", "museu-mazzaropi"}


def main():
    lm = json.load(open(os.path.join(ROOT, "data", "landmarks.json"), encoding="utf-8"))
    models = json.load(open(os.path.join(ROOT, "web", "public", "models", "index.json"), encoding="utf-8"))
    out = dict(projeto=lm.get("projeto"), gerado_em=lm.get("gerado_em"), sistema_local=lm.get("sistema_local"),
               fontes=lm.get("fontes"), referencias=[], torres=[],
               emissoras_pendentes=lm["torres_alto_sao_pedro"].get("emissoras_pendentes", []))
    for r in lm["referencias"]:
        c = r["coordenadas"]
        ring = None
        g = r.get("contorno") or {}
        if g.get("type") == "Polygon":
            ring = [[round(v, 2) for v in to_local(lon, lat)] for lon, lat in g["coordinates"][0][:-1]]
        m = models.get(r["id"])
        area = (r.get("dimensoes") or {}).get("area_m2") or 0
        item = dict(
            id=r["id"], nome=r["nome"], nome_na_lista=r.get("nome_na_lista"), categoria=r.get("categoria"),
            status=r["status"], confianca=r.get("confianca"),
            osm=r.get("osm"), osm_relacionados=r.get("osm_relacionados", []),
            lat=c["lat"], lon=c["lon"], alt=c["altitude_terreno_m"], x=c["local_x_m"], y=c["local_y_m"],
            endereco=r.get("endereco"), registros_poi=[dict(nome=p.get("name"), endereco=p.get("address"),
                                                            distancia_m=p.get("distancia_ao_marco_m"))
                                                       for p in r.get("registros_poi", [])][:3],
            fachada_azimute=(r.get("fachada_principal") or {}).get("azimute"),
            dimensoes=r.get("dimensoes"), contorno=ring,
            nivelar_terreno=bool(ring) and area <= FLATTEN_MAX_M2 and r["id"] not in SEM_NIVELAR,
            fotos=[dict(arquivo=f.get("arquivo"), descricao=f.get("descricao")) for f in r.get("referencia_fotografica", [])],
            evidencias=r.get("evidencias", []), pendencias=r.get("pendencias", []),
            fidelidade=r.get("fidelidade_planejada"),
            partes_estimadas=list(dict.fromkeys((m or {}).get("partes_estimadas", []) + r.get("partes_estimadas", []))),
            modelo=None,
        )
        if m:
            item["modelo"] = dict(arquivo=m["arquivo"], arquivo_lod1=m.get("arquivo_lod1"), triangulos=m["triangulos"],
                                  triangulos_lod1=m.get("triangulos_lod1"), bbox=m.get("bbox"),
                                  x=m["local_x_m"], y=m["local_y_m"], alt=m["altitude_m"], fontes=m.get("fontes", []))
        out["referencias"].append(item)
    for t in lm["torres_alto_sao_pedro"]["torres"]:
        c = t["coordenadas"]
        m = models.get(t["id"]) or {}
        out["torres"].append(dict(
            id=t["id"], osm=t["osm"], emissora=t.get("emissora"), confianca_emissora=t.get("confianca_emissora"),
            candidatos=t.get("candidatos_por_proximidade", []), lat=c["lat"], lon=c["lon"], alt=c["altitude_terreno_m"],
            x=c["local_x_m"], y=c["local_y_m"], altura_estimada_m=m.get("altura_estimada_m"),
            partes_estimadas=m.get("partes_estimadas", []),
            modelo=dict(arquivo=m["arquivo"], triangulos=m["triangulos"], bbox=m.get("bbox")) if m else None))
    os.makedirs(os.path.join(ROOT, "web", "public", "data"), exist_ok=True)
    p = os.path.join(ROOT, "web", "public", "data", "landmarks.json")
    json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{p}: {len(out['referencias'])} referências, {len(out['torres'])} torres", file=sys.stderr)


if __name__ == "__main__":
    main()
