# -*- coding: utf-8 -*-
"""Simuliert die claude.ai-Umgebung (window.claude.use('downloads')) und prüft die ZIP-Ausgabe."""
import base64
import io
import os
import sys
import zipfile
from playwright.sync_api import sync_playwright

html = sys.argv[1]
outdir = sys.argv[2] if len(sys.argv) > 2 else None   # optional: gespeicherte Dateien ablegen
NOGL = os.environ.get("NOGL") == "1"                    # Browser ohne WebGL simulieren
ARGS = (["--disable-webgl", "--disable-3d-apis"] if NOGL
        else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
INIT = """
window.__saved = [];
window.claude = { use: async (name) => name === 'downloads' ? {
  save: async ({ filename, data }) => {
    const buf = new Uint8Array(await data.arrayBuffer());
    let s = ''; const CH = 0x8000;
    for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
    window.__saved.push({ filename, b64: btoa(s) });
    return { status: 'saved' };
  } } : null };
"""
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=ARGS)
    pg = b.new_page(viewport={"width": 1280, "height": 820})
    pg.add_init_script(INIT)
    pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    pg.goto("file://" + html)
    pg.wait_for_function("() => window.__litho && window.__litho.model && window.__litho.dl", timeout=90000)
    # alle Bereiche aufklappen (Bedienelemente sonst verdeckt)
    pg.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
    print("Ordner-Knopf:", pg.inner_text("#btnFolder"), "sichtbar:", pg.is_visible("#btnFolder"))
    print("ohne WebGL:", pg.evaluate("() => document.getElementById('stage').classList.contains('nogl')"),
          "| Hinweis sichtbar:", pg.is_visible(".nogl-note"))
    print("Angaben:", " ".join(pg.inner_text("#facts").split())[:200])
    if outdir:
        os.makedirs(outdir, exist_ok=True)
        pg.screenshot(path=os.path.join(outdir, "start.png"))
    for btn, n in (("#btn3mf", 1), ("#btnStl", 2), ("#btnFolder", 3), ("#btnSaveSettings", 4)):
        pg.click(btn)
        pg.wait_for_function(f"() => window.__saved.length >= {n}", timeout=240000)
    saved = pg.evaluate("() => window.__saved")
    for s in saved:
        data = base64.b64decode(s["b64"])
        info = ""
        if s["filename"].endswith(".zip"):
            z = zipfile.ZipFile(io.BytesIO(data))
            info = ", ".join(f"{i.filename} ({i.file_size // 1024} kB)" for i in z.infolist())
            assert z.testzip() is None
        print(f"  {s['filename']}: {len(data) // 1024} kB  {info}")
        if outdir:
            with open(os.path.join(outdir, s["filename"]), "wb") as f:
                f.write(data)
    b.close()
print("Fehler:", logs)
