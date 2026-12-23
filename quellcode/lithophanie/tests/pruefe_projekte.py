# -*- coding: utf-8 -*-
"""Prüft alle Projektdateien (.3mf) eines Ordners wie Bambu Studio beim Öffnen (verify3mf.py:
Aufbau, Netze, Platten, System-Presets, Objekt-Einstellungen gegen bambu_optionen.json) und zeigt die
wirksamen Druckeinstellungen je Objekt: System-Prozess + Projektwerte + Objekt-Einstellungen.

Aufruf:  python3 lithophanie/tests/pruefe_projekte.py <ordner oder datei.3mf> [resources/profiles/BBL]
         (Profile aus dem Bambu-Studio-Repository; ohne sie entfallen Preset-Prüfung und Tabelle)
"""
import glob
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "stadtkarte", "tests", "pylib"))
from lib.verify3mf import verify, effective_settings  # noqa: E402

KEYS = [
    ("layer_height", "Schicht"), ("wall_loops", "Wände"), ("sparse_infill_density", "Füllung"),
    ("wall_generator", "Wandgen."), ("min_bead_width", "Bahn ab"), ("wall_transition_angle", "Winkel"), ("seam_position", "Naht"), ("brim_width", "Rand"),
    ("outer_wall_speed", "v außen"), ("inner_wall_speed", "v innen"), ("sparse_infill_speed", "v Füll."),
    ("enable_height_slowdown", "langsamer"), ("default_acceleration", "a"), ("outer_wall_acceleration", "a außen"),
]

target = sys.argv[1]
profiles = sys.argv[2] if len(sys.argv) > 2 else None
files = sorted(glob.glob(os.path.join(target, "*.3mf"))) if os.path.isdir(target) else [target]
bad = 0
for f in files:
    errs, warns, info = verify(f, profiles, verbose=True)
    bad += bool(errs)
    if profiles and not errs:
        process, rows = effective_settings(f, profiles, [k for k, _ in KEYS])
        print(f"     Prozess: {process}")
        for name, eff in rows:
            cells = []
            for k, label in KEYS:
                v, src = eff[k]
                if v is None:
                    continue
                v = v.split(",")[0]          # Werte je Düsenvariante: Standard-Düse zeigen
                cells.append(f"{label} {v}{'*' if src == 'Objekt' else ''}")
            print(f"     {name}: " + " · ".join(cells))
print(f"\n{len(files) - bad}/{len(files)} Projektdateien ohne Fehler" + ("  (* = Objekt-Einstellung)" if profiles else ""))
sys.exit(1 if bad else 0)
