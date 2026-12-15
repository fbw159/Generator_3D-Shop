# -*- coding: utf-8 -*-
"""
bambu_optionen.py – liest aus dem Quellcode von Bambu Studio, welche Einstellungen eine
Projektdatei pro Objekt setzen darf, welchen Typ sie haben und welche Werte erlaubt sind.
Ergebnis: bambu_optionen.json neben dieser Datei (verify3mf.py prüft damit die
Objekt-Einstellungen in Metadata/model_settings.config).

Grundlage (Bambu Studio, src/libslic3r):
  PrintConfig.hpp  – PrintObjectConfig und PrintRegionConfig sind pro Objekt erlaubt
                     (PrintObject.cpp: apply_to_print_region_config), alles andere gilt nur
                     für das ganze Projekt (PrintConfig, GCodeConfig, MachineEnvelopeConfig …)
  PrintConfig.cpp  – erlaubte Werte der Auswahlfelder (s_keys_map_…) und die Liste
                     print_options_with_variant: Werte je Düsenvariante (beim P1S zwei:
                     „Direct Drive Standard“ und „Direct Drive High Flow“)

Aufruf:  python -m lib.bambu_optionen [tag] [ordner mit PrintConfig.hpp/.cpp]
         ohne Ordner werden die Dateien von raw.githubusercontent.com geladen (Tag z. B. v02.08.02.61)
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request

RAW = "https://raw.githubusercontent.com/bambulab/BambuStudio/{tag}/src/libslic3r/{name}"
PER_OBJECT = ("PrintObjectConfig", "PrintRegionConfig")


def _read(tag, folder, name):
    if folder:
        with open(os.path.join(folder, name), encoding="utf-8") as f:
            return f.read()
    with urllib.request.urlopen(RAW.format(tag=tag, name=name), timeout=60) as r:
        return r.read().decode("utf-8")


def _classes(hpp):
    """{Klasse: [(Typ, Schlüssel), …]} aus den PRINT_CONFIG_CLASS…DEFINE-Blöcken."""
    marks = [(m.start(), m.group(1)) for m in re.finditer(r"PRINT_CONFIG_CLASS(?:_DERIVED)?_DEFINE\(\s*(\w+)\s*,", hpp)]
    marks.append((len(hpp), None))
    out = {}
    for (s, name), (e, _) in zip(marks, marks[1:]):
        out[name] = re.findall(r"\(\(\s*(Config\w+(?:<\w+>)?)\s*,\s*(\w+)\s*\)\)", hpp[s:e])
    return out


def _enum_maps(cpp):
    """{EnumName: [Schlüssel, …]} aus static t_config_enum_values s_keys_map_EnumName = { … };"""
    out = {}
    for m in re.finditer(r"t_config_enum_values\s+s_keys_map_(\w+)\s*=?\s*\{(.*?)\};", cpp, re.S):
        out[m.group(1)] = re.findall(r'\{\s*"([^"]+)"\s*,', m.group(2))
    return out


def _variant_keys(cpp):
    m = re.search(r"print_options_with_variant\s*=\s*\{(.*?)\};", cpp, re.S)
    return sorted(set(re.findall(r'"(\w+)"', m.group(1)))) if m else []


def build(tag="master", folder=None):
    hpp = _read(tag, folder, "PrintConfig.hpp")
    cpp = _read(tag, folder, "PrintConfig.cpp")
    classes = _classes(hpp)
    enums = _enum_maps(cpp)
    variant = set(_variant_keys(cpp))
    per_object, global_keys = {}, set()
    for cls, opts in classes.items():
        for typ, key in opts:
            if cls in PER_OBJECT:
                m = re.match(r"ConfigOption(\w+?)(Nullable)?(?:<(\w+)>)?$", typ)
                base = m.group(1) if m else typ
                entry = {"type": base, "class": cls}
                if m and m.group(3):
                    entry["enum"] = enums.get(m.group(3), [])
                if base.endswith("s") and base not in ("Points",):
                    entry["vector"] = True
                if key in variant:
                    entry["variant"] = True
                per_object[key] = entry
            else:
                global_keys.add(key)
    global_keys -= set(per_object)
    return {
        "quelle": f"Bambu Studio {tag}: src/libslic3r/PrintConfig.hpp und PrintConfig.cpp",
        "pro_objekt": dict(sorted(per_object.items())),
        "nur_projekt": sorted(global_keys),
    }


if __name__ == "__main__":
    tag = sys.argv[1] if len(sys.argv) > 1 else "master"
    folder = sys.argv[2] if len(sys.argv) > 2 else None
    data = build(tag, folder)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bambu_optionen.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"{out}: {len(data['pro_objekt'])} Einstellungen pro Objekt, {len(data['nur_projekt'])} nur fürs Projekt ({data['quelle']})")
