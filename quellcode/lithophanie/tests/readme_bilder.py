# -*- coding: utf-8 -*-
"""Bilder für die README neu aufnehmen (headless Chrome).

Aufruf:  python3 lithophanie/tests/readme_bilder.py INTERN/lithophanie.html ZIELORDNER
"""
import os
import sys
import time
from playwright.sync_api import sync_playwright

html, out = os.path.abspath(sys.argv[1]), sys.argv[2]
os.makedirs(out, exist_ok=True)
logs = []
DIR = "{x: %g, y: %g, z: %g, normalize() { const l = Math.hypot(this.x, this.y, this.z); this.x /= l; this.y /= l; this.z /= l; return this; }}"
BEHIND, SIDE = DIR % (0.25, 1, 1.15), DIR % (-1, -0.55, 0.45)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1400, 'height': 860}, device_scale_factor=1)
    pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.goto('file://' + html)
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)

    def settle():
        t0 = time.time()
        while time.time() - t0 < 60:
            pg.wait_for_timeout(300)
            if pg.evaluate('() => document.getElementById("busy").hidden'):
                break
        pg.wait_for_timeout(900)

    def wait_new(action):
        pg.evaluate('() => { window.__prev = window.__litho.model; }')
        action()
        t0 = time.time()
        while pg.evaluate('() => window.__litho.model === window.__prev') and time.time() - t0 < 60:
            pg.wait_for_timeout(150)
        settle()

    def number(name, value):
        def f():
            pg.fill(f'input[data-p={name}]', str(value))
            pg.press(f'input[data-p={name}]', 'Enter')
        wait_new(f)

    settle()
    pg.screenshot(path=f'{out}/oberflaeche_flach.png')
    pg.evaluate("() => document.querySelectorAll('details.acc').forEach(d => d.open = true)")
    pg.click('#factsToggle')                # Maße zuklappen, sonst verdecken sie die Halterung
    wait_new(lambda: pg.click('#shapeSeg button[data-v=zylinder]'))
    pg.locator('#view3d').screenshot(path=f'{out}/lampe.png')
    wait_new(lambda: pg.click('#shapeSeg button[data-v=bogen]'))
    pg.locator('#view3d').screenshot(path=f'{out}/bogen.png')
    # breiter Bogen mit drei Teelichtern, von hinten oben
    number('width', 240)
    number('angle', 120)
    pg.evaluate(f'() => window.__litho.viewer.frame({BEHIND})')
    pg.wait_for_timeout(900)
    pg.locator('#view3d').screenshot(path=f'{out}/teelichter.png')
    wait_new(lambda: pg.click('#shapeSeg button[data-v=flach]'))
    wait_new(lambda: pg.click('#contourTiles button[data-v=herz]'))
    number('width', 130)                    # Herz: Höhe folgt der Breite
    wait_new(lambda: pg.click('#holderList input[value=leuchtsockel]'))
    pg.locator('#view3d').screenshot(path=f'{out}/herz_leuchtsockel.png')
    pg.click('#lightSwitch')
    pg.wait_for_timeout(900)
    pg.locator('#view3d').screenshot(path=f'{out}/herz_relief.png')
    pg.click('#lightSwitch')
    pg.wait_for_timeout(500)
    pg.click('#viewSeg button[data-v=plates]')
    pg.wait_for_timeout(1200)
    pg.locator('#view3d').screenshot(path=f'{out}/druckplatten.png')
    # Bilderrahmen: zusammengebaut im Licht, dann seine Teile auseinandergezogen
    pg.click('#viewSeg button[data-v=assembled]')
    wait_new(lambda: pg.click('#contourTiles button[data-v=rechteck]'))
    wait_new(lambda: pg.click('#holderList input[value=bilderrahmen]'))
    pg.locator('#view3d').screenshot(path=f'{out}/bilderrahmen.png')
    pg.click('#lightSwitch')
    pg.evaluate(f"""() => {{ const v = window.__litho.viewer, off = {{ litho: -70, rahmen: -140, kasten: 0, rueckwand: 90, fuss: 0 }};
      const shift = (o, d) => {{ o.matrix.elements[13] += d; o.matrixWorldNeedsUpdate = true; }};
      for (const {{ part, mesh }} of v.parts) shift(mesh, off[part.key] || 0);
      for (const o of v.root.children) if (o.material === v.boardMat) shift(o, 45);
      v.frame({SIDE}); }}""")
    pg.wait_for_timeout(1200)
    pg.locator('#view3d').screenshot(path=f'{out}/bilderrahmen_teile.png')
    b.close()
print('Bilder in', out, '| Fehler:', logs)
