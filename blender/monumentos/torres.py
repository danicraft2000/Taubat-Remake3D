"""Torres de comunicação do Alto São Pedro — uma por nó OSM (communication_tower / mobile_phone_tower).

As alturas não estão no OSM: são estimadas (registradas como tal no índice). A torre da TV Vanguarda
(n8907256655) segue a foto do usuário (pintura de balizamento laranja e branca, base larga).
Emissoras sem objeto OSM localizável (SBT, TV Band Vale) ficam pendentes e não são posicionadas.
"""
import math

import archkit as ak
from archkit import Part
import common

VANGUARDA = 8907256655


def build():
    out = []
    for t in common.landmarks()["torres_alto_sao_pedro"]["torres"]:
        oid = t["osm"]["id"]
        com = t["osm"]["classe"] == "communication_tower"
        c = common.Ctx(t)
        c.anchor_frame(az=0.0)
        part = Part(f"torre_{oid}", lod=1)
        if oid == VANGUARDA:
            h, bw, tw_, legs, bands, plats = 72.0, 7.2, 1.8, 4, 9, (24.0, 48.0, 64.0)
            mats = ("metal_laranja", "metal_branco")
            est = ["altura (~72 m) estimada: não há tag de altura no OSM; foto mostra só a base",
                   "pintura laranja/branca em 9 faixas (balizamento) conforme a foto"]
        elif com:
            h, bw, tw_, legs, bands, plats = 55.0, 5.0, 1.4, 4, 7, (30.0, 46.0)
            mats = ("metal_laranja", "metal_branco")
            est = ["altura (~55 m) e pintura de balizamento estimadas (sem foto; sem tag de altura)"]
        else:
            h = 30.0 + (oid % 13)
            bw, tw_, legs, bands, plats = 3.2, 0.9, 3 if oid % 2 else 4, 1, (h - 6.0,)
            mats = ("aco_galvanizado", None)
            est = [f"altura (~{h:.0f} m) estimada (sem tag de altura no OSM); aço galvanizado típico de telefonia"]
        s = bw / 2 + 0.6
        gmin, gmax = c.ground_range([(-s, -s), (s, -s), (s, s), (-s, s)], step=1.0)
        ak.lattice_tower(part, (0.0, 0.0, 0.0), h, bw, tw_, mats[0], mats[1], bands=bands, legs=legs,
                         section=4.5 if bw > 4 else 3.0, platforms=plats)
        # sapatas de concreto sob os montantes
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            if legs == 3 and (sx, sy) == (1, 1):
                continue
            px, py = sx * bw / 2, sy * bw / 2
            part.box(px - 0.6, py - 0.6, gmin - 0.8, px + 0.6, py + 0.6, 0.3, "concreto")
        objs = [part.to_object()]
        common.place(objs, c.B)
        cam = dict(cam_az=200.0, cam_el=12, lens=30, dist=h * 1.9, alvo=(0.0, 0.0, h * 0.45)) if oid == VANGUARDA else None
        out.append(dict(id=t["id"], objs=objs, estimado=est, preview=cam, ctx=c, lod1=False,
                        posicao={"tipo": "torre", "emissora": t["emissora"], "classe_osm": t["osm"]["classe"],
                                 "altura_estimada_m": round(h, 1)},
                        fontes=[f"nó OSM n{oid} ({t['osm']['classe']})"]))
    return out
