# -*- coding: utf-8 -*-
"""Testschnitt mit PrusaSlicer und dem P1S-Prüfprofil des Generators (wie proj._prusa_slice).
Lithophanien mit 0,12 mm Schichten, 100 % Füllung, Rand 5 mm; Halterungen mit dem Standardprofil.
Aufruf: python3 slice_check.py <ordner mit stl> <p1s_pruefprofil.ini>"""
import glob
import os
import re
import subprocess
import sys
import tempfile

folder, ini = sys.argv[1], sys.argv[2]
LITHO = ["--layer-height", "0.12", "--first-layer-height", "0.2", "--fill-density", "100%",
         "--fill-pattern", "rectilinear", "--brim-width", "5", "--perimeter-generator", "arachne",
         "--seam-position", "rear"]


def parse(gcode):
    with open(gcode, "r", errors="ignore") as f:
        f.seek(0, 2)
        f.seek(max(0, f.tell() - 80000))
        tail = f.read()
    t = None
    m = re.search(r"; estimated printing time \(normal mode\) = (.+)", tail)
    if m:
        t = 0
        for val, unit in re.findall(r"(\d+)([dhms])", m.group(1)):
            t += int(val) * {"d": 86400, "h": 3600, "m": 60, "s": 1}[unit]
    g = re.search(r"; total filament used \[g\] = ([\d.]+)", tail)
    return t, float(g.group(1)) if g else None


def fmt(s):
    s = int(round(s / 60.0))
    return f"{s // 60} h {s % 60:02d} min" if s >= 60 else f"{s} min"


ok = True
for stl in sorted(glob.glob(os.path.join(folder, "*.stl"))):
    name = os.path.basename(stl)
    litho = "__Lithophanie__" in name
    with tempfile.TemporaryDirectory() as td:
        out = os.path.join(td, "p.gcode")
        cmd = ["prusa-slicer", "--export-gcode", "--load", ini, "--center", "128,128", "--output", out]
        cmd += (LITHO if litho else []) + [stl]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=1700)
        log = (r.stdout + r.stderr)
        if r.returncode != 0 or not os.path.exists(out):
            ok = False
            print(f"FEHLER {name}: {log[-600:]}")
            continue
        t, g = parse(out)
        warn = [l for l in log.splitlines() if re.search(r"(?i)warn|error|empty|leer", l)]
        print(f"OK  {name}: {fmt(t) if t else '?'} · {g:.1f} g" + (f"  Hinweise: {warn[:3]}" if warn else ""))
sys.exit(0 if ok else 1)
