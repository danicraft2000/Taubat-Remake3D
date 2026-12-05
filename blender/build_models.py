#!/usr/bin/env python3
"""
Gera os modelos 3D dos monumentos (Blender como módulo Python: pip install bpy).

    python blender/build_models.py                 # todos
    python blender/build_models.py catedral teatro # alguns
    python blender/build_models.py --preview catedral   # também renderiza conferência (Cycles)

Saída: web/public/models/<id>.gltf (+ .bin), <id>.lod1.gltf e web/public/models/index.json
(posição, altitude, arquivos, contagem de triângulos e partes estimadas de cada modelo).
"""
import importlib
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402,F401
import archkit as ak  # noqa: E402
import common  # noqa: E402

MODULOS = ["catedral", "santa_teresinha", "santa_clara", "mercado", "teatro", "cti", "relogio_cti",
           "itaim", "cristo", "lobato", "havan", "taubate_shopping", "prefeitura", "rodoviaria",
           "museu_lobato", "via_vale", "tv_vanguarda", "torres", "mazzaropi", "camara", "avenida_povo"]

PREVIEW_DIR = os.environ.get("PREVIEW_DIR", "/tmp/previews")


def main(argv):
    prev = "--preview" in argv
    debug = "--debug" in argv
    names = [a for a in argv if not a.startswith("--")] or MODULOS
    idx_path = os.path.join(ak.OUT, "index.json")
    index = json.load(open(idx_path, encoding="utf-8")) if os.path.exists(idx_path) else {}
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    for name in names:
        t0 = time.time()
        ak.reset()
        mod = importlib.import_module("monumentos." + name)
        res = mod.build()
        items = res if isinstance(res, list) else [res]
        for r in items:
            c = r.get("ctx")
            extra = {"modulo": name, "partes_estimadas": r.get("estimado", []), "fontes": r.get("fontes", [])}
            if c is not None:
                extra.update({"local_x_m": round(c.ax, 2), "local_y_m": round(c.ay, 2), "altitude_m": round(c.alt, 2),
                              "azimute_fachada": c.az})
            if r.get("posicao"):
                extra.update(r["posicao"])
            info = ak.export(r["id"], r["objs"], lod1=r.get("lod1", True), extra=extra)
            index[r["id"]] = info
            print(f"[{name}] {r['id']}: {info.get('triangulos')} tri (LOD1 {info.get('triangulos_lod1')}) "
                  f"{time.time() - t0:.1f}s", flush=True)
            if (prev or debug) and r.get("preview") is not None:
                kw = dict(r.get("preview", {}))
                if "alvo" in kw:
                    from mathutils import Vector
                    kw["target"] = tuple(c.B @ Vector(kw.pop("alvo")))
                gfun = None
                if c is not None and "--flat" not in argv:
                    gfun = c.terrain_rel
                ak.preview(os.path.join(PREVIEW_DIR, f"{r['id']}.png"), objs=r["objs"], debug_backfaces=debug,
                           ground=gfun, **kw)
        json.dump(index, open(idx_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1:])
