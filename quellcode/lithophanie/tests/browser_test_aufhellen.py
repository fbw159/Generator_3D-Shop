# -*- coding: utf-8 -*-
"""Aufhellen im echten Chrome, beide Fassungen: Regler, Vergleich vorher/nachher, Hinweise, Ziehen im Ausschnitt ohne
Flackern, Testbild und alte Einstellungsdatei unverändert, Druckdatei immer mit aufgehelltem Foto.

Aufruf:  python3 lithophanie/tests/browser_test_aufhellen.py INTERN/lithophanie.html KUNDE/lithophanie.html
"""
import base64
import io
import json
import os
import sys
import tempfile
import time
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

INTERN, KUNDE = (os.path.abspath(p) for p in sys.argv[1:3])
TMP = tempfile.mkdtemp()
logs, fails = [], []


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


def photo(name, dark):
    """Kunstfoto: Verlauf mit Kreis. dunkel: nur rechts oben ein helles Fenster; hell: nur unten ein dunkler Balken."""
    y, x = np.mgrid[0:900, 0:1200].astype(float)
    a = 60 + 50 * x / 1200 + 60 * np.exp(-((x - 500) ** 2 + (y - 420) ** 2) / (2 * 180 ** 2)) + 6 * np.sin(x / 7)
    if dark:
        a = a * 0.45
        a[40:240, 1000:1150] = 250
    else:
        a = a + 90
        a[820:880, 100:1100] = 12
    p = os.path.join(TMP, name)
    Image.fromarray(np.clip(np.stack([a] * 3, -1), 0, 255).astype(np.uint8)).save(p, quality=92)
    return p


DARK, BRIGHT = photo('dunkel.jpg', True), photo('hell.jpg', False)


class Page:
    def __init__(self, b, html, var, inp):
        self.pg, self.S, self.inp = b.new_page(viewport={'width': 1400, 'height': 900}), var, inp
        self.pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
        self.pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
        self.pg.goto('file://' + html)
        self.pg.wait_for_function(f"() => {var.split('.S')[0]} && {var}.model", timeout=90000)
        self.settle()

    def settle(self):
        for _ in range(300):
            self.pg.wait_for_timeout(150)
            if self.pg.evaluate("() => document.getElementById('busy').hidden"):
                break
        self.pg.wait_for_timeout(500)

    def act(self, fn):
        self.pg.evaluate(f'() => {{ window.__prev = {self.S}.model; }}')
        fn()
        t0 = time.time()
        while self.pg.evaluate(f'() => {self.S}.model === window.__prev') and time.time() - t0 < 40:
            self.pg.wait_for_timeout(100)
        self.settle()

    def load(self, path):
        self.act(lambda: self.pg.set_input_files(self.inp, path))

    def get(self, js):
        return self.pg.evaluate(f'() => {{ const S = {self.S}; return {js}; }}')


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # ---------------------------------------------------------------- interne Fassung
    i = Page(b, INTERN, 'window.__litho', '#fileInput')
    i.load(BRIGHT)
    check(not i.get('S.gray.tone.lifted') and 'hell genug' in i.pg.inner_text('#liftHint') and i.pg.is_hidden('#beforeRow'), f"helles Foto: {i.pg.inner_text('#liftHint')!r}")
    i.load(DARK)
    m = i.get('S.model.info.thick.mean')
    check(1.8 < m < 1.95 and 'aufgehellt' in i.pg.inner_text('#liftHint') and i.get('S.p.image.lift') == 1, f"dunkles Foto: im Mittel {m:.2f} mm, {i.pg.inner_text('#liftHint')!r}")
    check('im Mittel' in i.pg.inner_text('#facts'), 'Zeile „Dicke im Bild“ unter den Maßen')
    i.act(lambda: i.pg.click('#beforeSeg button[data-v="1"]'))
    v = i.get('S.model.info.thick.mean')
    check(v > m + 0.3 and i.pg.get_attribute('#beforeSeg button[data-v="1"]', 'aria-pressed') == 'true', f'Vorher: {v:.2f} mm')
    # Druckdatei: auch bei „Vorher“ mit dem aufgehellten Foto (Größe der STL-Netze ist gleich, deshalb das Modell selbst prüfen)
    i.pg.evaluate("() => { const a = HTMLAnchorElement.prototype.click; window.__dl = []; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); else a.call(this); }; }")
    with_before = i.pg.evaluate("""async () => { const S = window.__litho; const old = S.viewer.plateThumbnails; let m = null;
        S.viewer.plateThumbnails = async (pl) => { m = pl[0].objects[0].parts[0].mesh; return null; };
        document.getElementById('btn3mf').click(); for (let k = 0; k < 200 && !m; k++) await new Promise(r => setTimeout(r, 100));
        S.viewer.plateThumbnails = old; let v = 0; const q = m.pos, x = m.idx;
        for (let t = 0; t < x.length; t += 3) { const a = x[t] * 3, b = x[t + 1] * 3, c = x[t + 2] * 3; v += q[a] * (q[b + 1] * q[c + 2] - q[b + 2] * q[c + 1]) - q[a + 1] * (q[b] * q[c + 2] - q[b + 2] * q[c]) + q[a + 2] * (q[b] * q[c + 1] - q[b + 1] * q[c]); }
        return v / 6; }""")
    i.settle()
    vor = i.get('S.model.info.volume')
    i.act(lambda: i.pg.click('#beforeSeg button[data-v="0"]'))
    nach = i.get('S.model.info.volume')
    check(abs(with_before - nach) < 0.01 * nach and vor > 1.05 * nach, f'Druckdatei bei „Vorher“: {with_before / 1000:.1f} cm³ wie nachher {nach / 1000:.1f}, nicht wie vorher {vor / 1000:.1f}')
    i.act(lambda: i.pg.evaluate("() => { const e = document.getElementById('lift'); e.value = 0.5; e.dispatchEvent(new Event('input', { bubbles: true })); }"))
    half = i.get('S.model.info.thick.mean')
    check(m + 0.1 < half < v - 0.1, f'Stärke 50 %: {half:.2f} mm, dazwischen')
    i.act(lambda: i.pg.evaluate("() => { const e = document.getElementById('lift'); e.value = 1; e.dispatchEvent(new Event('input', { bubbles: true })); }"))
    # Ziehen im Ausschnitt: solange gezogen wird, bleibt das bearbeitete Foto dasselbe, nach dem Loslassen wird neu gemessen
    i.act(lambda: i.pg.click('#contourTiles button[data-v=kreis]'))
    i.pg.evaluate("() => document.getElementById('cropCanvas').scrollIntoView({ block: 'center' })")
    box = i.pg.locator('#cropCanvas').bounding_box()
    cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    i.pg.evaluate('() => { window.__g = window.__litho.gray; }')
    i.pg.mouse.move(cx, cy)
    i.pg.mouse.down()
    i.pg.mouse.move(cx + 25, cy, steps=6)
    i.pg.wait_for_timeout(900)
    same, moved = i.get('S.gray === window.__g'), i.get('S.p.image.panX')
    i.pg.mouse.up()
    i.pg.wait_for_timeout(1200)
    check(same and abs(moved) > 0.05 and i.get('S.gray !== window.__g'), f'Ziehen: Foto bleibt beim Ziehen gleich, neu gemessen erst nach dem Loslassen (Verschiebung {moved:.2f})')
    # Testbild
    i.act(lambda: i.pg.click('#btnTest'))
    check(i.get('!S.gray.tone && S.p.image.lift === 0') and i.pg.is_disabled('#lift') and 'Testbild' in i.pg.inner_text('#liftHint'), f"Testbild: {i.pg.inner_text('#liftHint')!r}")
    i.load(DARK)
    check(i.get('S.p.image.lift === 1 && S.p.image.auto && S.gray.tone.lifted') and not i.pg.is_disabled('#lift'), 'nach dem Testbild wird das nächste Foto wieder aufgehellt')
    # alte Einstellungsdatei: Felder fehlen -> wie bisher
    img = 'data:image/jpeg;base64,' + base64.b64encode(open(DARK, 'rb').read()).decode()
    old = {'app': 'Lithophanie-Generator', 'version': '1.0', 'params': {'shape': 'flach', 'contour': 'rechteck', 'width': 120, 'height': 92, 'holder': 'standfuss', 'image': {'zoom': 1, 'auto': True}}, 'imageName': 'dunkel.jpg', 'image': img}
    f = os.path.join(TMP, 'alt.json')
    json.dump(old, open(f, 'w'))
    i.act(lambda: i.pg.set_input_files('#settingsInput', f))
    o = i.get('S.model.info.thick.mean')
    check(i.get('!S.gray.tone') and o > m + 0.3 and 'älteren Aufträgen' in i.pg.inner_text('#liftHint'), f"alte Einstellungsdatei: {o:.2f} mm, {i.pg.inner_text('#liftHint')!r}")
    i.act(lambda: i.pg.evaluate("() => { const e = document.getElementById('lift'); e.value = 1; e.dispatchEvent(new Event('input', { bubbles: true })); }"))
    check(1.8 < i.get('S.model.info.thick.mean') < 1.95, 'der Regler schaltet das Aufhellen dort ein')
    # ausgeblendete Felder sind wirklich weg
    check(i.pg.evaluate("() => [...document.querySelectorAll('[data-show]')].filter(e => e.hidden && getComputedStyle(e).display !== 'none').length") == 0, 'ausgeblendete Felder sind nicht zu sehen')

    # ---------------------------------------------------------------- Kundenversion
    k = Page(b, KUNDE, 'window.__kunde.S', '#datei')
    check(k.pg.is_hidden('#hell-info'), 'Kundenversion: ohne eigenes Foto kein Hinweis')
    k.load(BRIGHT)
    check(k.pg.is_hidden('#hell-info') and not k.get('S.gray.tone.lifted'), 'Kundenversion: helles Foto, kein Hinweis')
    k.load(DARK)
    km = k.get('S.model.info.thick.mean')
    check(1.8 < km < 1.95 and 'aufgehellt' in k.pg.inner_text('#hell-info'), f"Kundenversion: dunkles Foto {km:.2f} mm, {k.pg.inner_text('#hell-info')!r}")
    k.pg.click('#btn-weiter')
    k.pg.wait_for_selector('#pruefen:not([hidden])')
    check('aufgehellt' in k.pg.inner_text('#zusammenfassung'), 'Kundenversion: steht in der Zusammenfassung')
    b.close()

errs = [x for x in logs if 'WebGL' not in x]
print('\nKonsole:', len(errs), 'Fehler', errs[:4])
print('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler')
sys.exit(1 if fails or errs else 0)
