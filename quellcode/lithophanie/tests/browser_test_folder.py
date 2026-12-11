# -*- coding: utf-8 -*-
"""Test 'In Ordner speichern' (über das private Dateisystem des Browsers) und Einstellungen sichern/laden."""
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

dist = sys.argv[1]           # Ordner mit Lithophanie_Generator.html
outdir = sys.argv[2]
os.makedirs(outdir, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "--bind", "127.0.0.1"], cwd=dist,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)
logs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome",
                              args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = b.new_context(viewport={"width": 1280, "height": 820}, accept_downloads=True)
        pg = ctx.new_page()
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        pg.goto("http://127.0.0.1:8765/Lithophanie_Generator.html")
        pg.wait_for_function("() => window.__litho && window.__litho.model", timeout=90000)
        # alle Bereiche aufklappen (Bedienelemente sonst verdeckt)
        pg.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
        pg.wait_for_timeout(800)
        # Lampe mit Kopfring, Name mit Umlauten
        pg.click("#shapeSeg button[data-v=zylinder]")
        pg.wait_for_timeout(2500)
        pg.fill("[data-p=name]", "Auftrag 4711 Müller")
        pg.dispatch_event("[data-p=name]", "change")
        # Ordnerauswahl durch das private Dateisystem ersetzen
        pg.evaluate("() => { window.showDirectoryPicker = async () => navigator.storage.getDirectory(); }")
        pg.evaluate("() => { const b = document.getElementById('btnFolder'); b.hidden = false; }")
        pg.click("#btnFolder")
        pg.wait_for_function("() => !document.getElementById('toast').hidden && document.getElementById('toast').textContent.includes('Ordner')", timeout=240000)
        print("Toast:", pg.inner_text("#toast"))
        listing = pg.evaluate("""async () => {
            const root = await navigator.storage.getDirectory();
            const out = [];
            async function walk(d, pre) {
              for await (const [name, h] of d.entries()) {
                if (h.kind === 'directory') await walk(h, pre + name + '/');
                else { const f = await h.getFile(); out.push([pre + name, f.size]); }
              }
            }
            await walk(root, '');
            return out;
        }""")
        for n, s in listing:
            print(f"  {n}: {s} Bytes")
        readme = pg.evaluate("""async () => {
            const root = await navigator.storage.getDirectory();
            const d = await root.getDirectoryHandle('Auftrag_4711_Mueller');
            const f = await (await d.getFileHandle('README.md')).getFile();
            return await f.text();
        }""")
        open(os.path.join(outdir, "README_Auftrag.md"), "w", encoding="utf-8").write(readme)
        png = pg.evaluate("""async () => {
            const root = await navigator.storage.getDirectory();
            const d = await root.getDirectoryHandle('Auftrag_4711_Mueller');
            const f = await (await d.getFileHandle('vorschau.png')).getFile();
            const b = new Uint8Array(await f.arrayBuffer());
            let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
            return btoa(s);
        }""")
        import base64
        open(os.path.join(outdir, "vorschau_aus_ordner.png"), "wb").write(base64.b64decode(png))
        proj = pg.evaluate("""async () => {
            const root = await navigator.storage.getDirectory();
            const d = await root.getDirectoryHandle('Auftrag_4711_Mueller');
            const f = await (await d.getFileHandle('Auftrag_4711_Mueller.3mf')).getFile();
            const b = new Uint8Array(await f.arrayBuffer());
            let s = ''; const CH = 0x8000;
            for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
            return btoa(s);
        }""")
        open(os.path.join(outdir, "Auftrag_4711_Mueller.3mf"), "wb").write(base64.b64decode(proj))

        # Einstellungen sichern und wieder laden
        with pg.expect_download() as dl:
            pg.click("#btnSaveSettings")
        path = os.path.join(outdir, dl.value.suggested_filename)
        dl.value.save_as(path)
        data = json.load(open(path, encoding="utf-8"))
        print("Einstellungen:", os.path.basename(path), data["params"]["shape"], data["params"]["name"], "Bild:", bool(data.get("image")))
        pg.click("#shapeSeg button[data-v=flach]")
        pg.wait_for_timeout(2000)
        pg.set_input_files("#settingsInput", path)
        pg.wait_for_timeout(3000)
        print("nach Laden:", pg.evaluate("() => [window.__litho.p.shape, window.__litho.p.name, window.__litho.p.diameter]"))
        b.close()
finally:
    srv.terminate()
errs = [l for l in logs if l.startswith(("error", "PAGEERROR"))]
print("Konsole:", len(logs), "Meldungen,", len(errs), "Fehler")
for l in errs[:10]:
    print("  ", l[:300])
