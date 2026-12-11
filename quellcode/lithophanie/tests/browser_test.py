# -*- coding: utf-8 -*-
"""Oberflächentest im echten Chrome (headless): Laden, Formen umschalten, Screenshots, Export."""
import os
import sys
import time
from playwright.sync_api import sync_playwright

html = sys.argv[1]
outdir = sys.argv[2]
os.makedirs(outdir, exist_ok=True)
logs = []


def wait_model(pg, prev=None, timeout=60):
    t0 = time.time()
    while time.time() - t0 < timeout:
        ok = pg.evaluate("""(prev) => { const S = window.__litho; return !!(S && S.model && S.model !== prev); }""", prev)
        if ok:
            pg.wait_for_timeout(700)
            return
        pg.wait_for_timeout(200)
    raise RuntimeError("Modell wurde nicht gebaut")


def model_id(pg):
    return pg.evaluate("() => { const m = window.__litho.model; window.__lastModel = m; return m ? m.info.tris : 0; }")


def shot(pg, name):
    pg.wait_for_timeout(500)
    pg.screenshot(path=os.path.join(outdir, name))
    print("Bild", name)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome",
                          args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True, device_scale_factor=1)
    pg = ctx.new_page()
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
    pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
    pg.goto("file://" + html)
    wait_model(pg)
    # alle Bereiche aufklappen (Bedienelemente sonst verdeckt)
    pg.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
    shot(pg, "01_flach_licht_an.png")

    pg.click("#lightSwitch")
    shot(pg, "02_flach_licht_aus.png")
    pg.click("#lightSwitch")

    pg.click("#viewSeg button[data-v=plates]")
    shot(pg, "03_druckplatten.png")
    pg.click("#viewSeg button[data-v=assembled]")

    def switch(sel):
        pg.evaluate("() => { window.__prevModel = window.__litho.model; }")
        pg.click(sel)
        t0 = time.time()
        while pg.evaluate("() => window.__litho.model === window.__prevModel") and time.time() - t0 < 60:
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(900)

    switch("#shapeSeg button[data-v=zylinder]")
    shot(pg, "04_lampe.png")
    switch("#shapeSeg button[data-v=bogen]")
    shot(pg, "05_bogen.png")
    switch("#shapeSeg button[data-v=flach]")
    switch("#contourTiles button[data-v=herz]")
    switch("#holderList input[value=leuchtsockel]")
    shot(pg, "06_herz_leuchtsockel.png")
    switch("#btnTest")
    shot(pg, "07_testbild.png")

    # Export Projektdatei
    switch("#contourTiles button[data-v=rechteck]")
    with pg.expect_download(timeout=180000) as dl:
        pg.click("#btn3mf")
    d = dl.value
    target = os.path.join(outdir, d.suggested_filename)
    d.save_as(target)
    print("Download", target, os.path.getsize(target))
    with pg.expect_download(timeout=180000) as dl:
        pg.click("#btnStl")
    d = dl.value
    target = os.path.join(outdir, d.suggested_filename)
    d.save_as(target)
    print("Download", target, os.path.getsize(target))
    shot(pg, "08_nach_export.png")

    # Schmales Fenster (Handy)
    pg.set_viewport_size({"width": 400, "height": 860})
    pg.wait_for_timeout(1200)
    shot(pg, "09_handy.png")
    b.close()

errs = [l for l in logs if l.startswith(("error", "PAGEERROR"))]
print("Konsole:", len(logs), "Meldungen,", len(errs), "Fehler")
for l in logs[:30]:
    print("  ", l[:300])
