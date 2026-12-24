# -*- coding: utf-8 -*-
"""Teelicht auf der Säule und Vorschau im echten Chrome, beide Fassungen: neue Fotos bekommen die Säule und „NUR LED“ in der
Schale, alte Aufträge behalten den Sockel mit Mulde ohne Prägung, Regler unter „Licht einstellen“, Hinweis bei hohen Bildern,
Helligkeit der Vorschau oben und unten, Auftrag der Kundenversion öffnet sich intern mit demselben Modell.

Aufruf:  python3 lithophanie/tests/browser_test_licht.py INTERN/lithophanie.html KUNDE/lithophanie.html
"""
import base64
import io
import json
import os
import sys
import tempfile
import time
import zipfile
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


# Überall gleich helles Muster: Was in der Vorschau heller oder dunkler ist, kommt vom Licht
y, x = np.mgrid[0:1200, 0:900].astype(float)
FOTO = os.path.join(TMP, 'muster.jpg')
Image.fromarray(np.clip(np.stack([135 + 100 * np.sin(x / 9) * np.sin(y / 9)] * 3, -1), 0, 255).astype(np.uint8)).save(FOTO, quality=95)

# mittlere Helligkeit der Vorschau (0–255) in fünf waagerechten Streifen von unten nach oben, Mitte des Bildes
STREIFEN = """(() => { const I = S.viewer.tex.image, L = S.model.layout, [u0, u1, a, b] = L.imageRect, H = L.totalH, D = I.data, out = [];
    for (let k = 0; k < 5; k++) { let s = 0, n = 0; const j0 = Math.round((a + (b - a) * (0.04 + 0.19 * k)) / H * I.height), j1 = Math.round((a + (b - a) * (0.16 + 0.19 * k)) / H * I.height);
        for (let j = j0; j < j1; j++) for (let i = Math.round(I.width * .35); i < I.width * .65; i++) { const o = (j * I.width + i) * 4; s += (D[o] + D[o + 1] + D[o + 2]) / 3; n++; }
        out.push(Math.round(s / n)); } return out; })()"""


class Page:
    def __init__(self, b, html, var, inp, **kw):
        self.ctx = b.new_context(accept_downloads=True, **(kw or {'viewport': {'width': 1400, 'height': 900}}))
        self.pg, self.S, self.inp = self.ctx.new_page(), var, inp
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

    def get(self, js):
        return self.pg.evaluate(f'() => {{ const S = {self.S}; return {js}; }}')

    def slide(self, key, value):
        self.act(lambda: self.pg.evaluate("([k, v]) => { const e = document.querySelector(`input[data-p=${k}]`); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }", [key, value]))


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # ---------------------------------------------------------------- interne Fassung
    i = Page(b, INTERN, 'window.__litho', '#fileInput')
    i.act(lambda: i.pg.set_input_files('#fileInput', FOTO))
    i.pg.evaluate("() => { document.getElementById('accHalter').open = true; document.getElementById('moreLight').open = true; }")
    i.act(lambda: i.pg.click('#holderList input[value=leuchtsockel]'))
    li = i.get('S.model.info.light')
    hint = i.pg.inner_text('#flameHint')
    check(i.get("S.p.stand === 'saeule' && S.p.lightComp === 0.5") and i.pg.input_value('#standSelect') == 'saeule' and i.pg.is_visible('#standSelect') and li['tilt'] == 45, f'neues Foto: Teelicht auf der Säule, {hint!r}')
    check(f"{li['d']:.0f} mm hinter dem Bild" in hint and f"{li['z']:.0f} mm über dem Tisch" in hint, 'Hinweis nennt Abstand und Höhe der Flamme')
    # „NUR LED“ (seit 3.12): beim neuen Foto an, abwählbar, ohne Halterung nicht zu sehen
    LED, vl = 'input[data-p=nurLed]', i.get('S.model.info.holders[0].volume')
    check(i.pg.is_visible(LED) and i.pg.is_checked(LED) and i.get('S.model.info.ledMark') == {'where': 'schale', 'cap': 9}, f"neues Foto: „NUR LED“ in der Schale {i.get('S.model.info.ledMark')}")
    i.act(lambda: i.pg.uncheck(LED))
    check(i.get('S.model.info.ledMark') is None and i.get('S.model.info.holders[0].volume') > vl + 150, 'abgewählt: glatter Boden')
    i.act(lambda: i.pg.check(LED))
    check(abs(i.get('S.model.info.holders[0].volume') - vl) < 1, 'wieder angewählt: derselbe Sockel')
    i.act(lambda: i.pg.click('#holderList input[value=standfuss]'))
    check(i.get('S.model.info.ledMark.where') == 'fuss', 'Standfuß: „NUR LED“ hinter dem Bild')
    i.act(lambda: i.pg.click('#holderList input[value=keine]'))
    check(i.pg.is_hidden(LED) and i.get('S.model.info.ledMark') is None, 'ohne Halterung: kein Häkchen, keine Prägung')
    i.act(lambda: i.pg.click('#holderList input[value=leuchtsockel]'))
    neu = i.get(STREIFEN)
    i.act(lambda: i.pg.select_option('#standSelect', 'mulde'))
    alt = i.get(STREIFEN)
    check(alt[4] < 0.35 * alt[0] and alt[4] < 35, f'alter Sockel: Vorschau unten {alt[0]}, oben {alt[4]} von 255 – oben fast schwarz')
    check(min(neu) > 0.6 * max(neu) and min(neu) > 80, f'Säule: Streifen von unten nach oben {neu} – gleichmäßig')
    check(i.pg.is_hidden('input[data-p=tilt]') and i.pg.is_visible('input[data-p=lightComp]'), 'Mulde: Regler für die Säule sind weg, der Lichtausgleich bleibt')
    i.act(lambda: i.pg.select_option('#standSelect', 'saeule'))
    low = i.get('S.model.info.light.low')
    i.slide('tilt', 0)
    check(i.get('S.model.info.light.tilt') == 0 and i.get('S.model.info.light.low') < 0.65 * low, f"ohne Neigung wird es unten dunkel ({100 * low:.0f} -> {100 * i.get('S.model.info.light.low'):.0f} %)")
    i.slide('tilt', 45)
    vol = i.get('S.model.info.holders[0].volume')
    i.slide('flameUp', 0.7)
    check(i.get('S.model.info.holders[0].volume') > 1.05 * vol, 'höhere Flamme: höhere Säule')
    i.slide('flameUp', 0.5)
    i.slide('flameDist', 90)
    check(abs(i.get('S.model.info.light.d') - 90) < 0.01 and '90 mm' in i.pg.inner_text('#flameHint'), 'Abstand von Hand: 90 mm')
    i.slide('flameDist', 0)
    check(abs(i.get('S.model.info.holders[0].volume') - vol) < 1, 'zurückgestellt: wieder derselbe Sockel')
    warn = i.pg.inner_text('#facts')
    i.act(lambda: (i.pg.fill('input[data-p=height]', '200'), i.pg.press('input[data-p=height]', 'Enter')))
    check('kommt oben nur noch' not in warn and 'Bei 20 cm Höhe kommt oben nur noch' in i.pg.inner_text('#facts'), 'Hinweis bei 20 cm Höhe')
    i.act(lambda: (i.pg.fill('input[data-p=height]', '150'), i.pg.press('input[data-p=height]', 'Enter')))
    # Einstellungen speichern und wieder laden
    with i.pg.expect_download() as d:
        i.pg.evaluate("() => document.getElementById('btnSaveSettings').click()")
    f = os.path.join(TMP, 'stand.json')
    d.value.save_as(f)
    js = json.load(open(f))
    v0 = i.get('S.model.info.volume')
    i.act(lambda: i.pg.click('#shapeSeg button[data-v=zylinder]'))
    check(i.pg.is_hidden('#standSelect') and i.pg.is_visible('input[data-p=podest]'), 'Lampe: kein Säulen-Feld, dafür „Teelicht erhöht“')
    i.act(lambda: i.pg.set_input_files('#settingsInput', f))
    check(js['params']['stand'] == 'saeule' and js['params']['lightComp'] == 0.5 and abs(i.get('S.model.info.volume') - v0) < 1e-4 * v0, 'Einstellungen gespeichert und geladen: dasselbe Modell (das Foto liegt als JPEG darin)')
    # Testbild: kein Ausgleich
    i.act(lambda: i.pg.click('#btnTest'))
    check(i.get('S.p.lightComp') == 0, 'Testbild ohne Lichtausgleich')
    i.act(lambda: i.pg.set_input_files('#fileInput', FOTO))
    check(i.get('S.p.lightComp') == 0.5, 'nächstes Foto wieder mit Ausgleich')
    # alter Auftrag: Felder fehlen
    img = 'data:image/jpeg;base64,' + base64.b64encode(open(FOTO, 'rb').read()).decode()
    old = {'app': 'Lithophanie-Generator', 'version': '1.0', 'params': {'shape': 'flach', 'contour': 'rechteck', 'width': 120, 'height': 157, 'holder': 'leuchtsockel', 'image': {'zoom': 1, 'auto': True}}, 'imageName': 'muster.jpg', 'image': img}
    g = os.path.join(TMP, 'alt.json')
    json.dump(old, open(g, 'w'))
    i.act(lambda: i.pg.set_input_files('#settingsInput', g))
    check(i.get("S.p.stand === 'mulde' && S.p.lightComp === 0 && S.model.lights[0][2] < 30") and i.pg.input_value('#standSelect') == 'mulde', 'alter Auftrag: Teelicht im Sockel, kein Ausgleich')
    check(not i.pg.is_checked(LED) and i.get('S.model.info.ledMark') is None, 'alter Auftrag: ohne „NUR LED“, das Häkchen ist frei')
    i.act(lambda: i.pg.click('#shapeSeg button[data-v=bogen]'))
    i.act(lambda: i.pg.select_option('#standSelect', 'saeule'))
    bo = i.get('S.model.info.light')
    check(i.get('S.model.lights.length') >= 1 and bo['z'] > 60 and bo['low'] > 0.1, f"Bogen: Flamme {bo['z']:.0f} mm hoch, dunkelste Stelle {100 * bo['low']:.0f} %")

    # ---------------------------------------------------------------- Kundenversion am Handy
    k = Page(b, KUNDE, 'window.__kunde.S', '#datei', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    k.act(lambda: k.pg.set_input_files('#datei', FOTO))
    k.act(lambda: k.pg.tap('#halter .opt[data-v=leuchtsockel]'))
    st = k.get(STREIFEN)
    check(k.get("S.p.stand === 'saeule' && S.p.lightComp === 0.5"), f'Kundenversion: Säule und Ausgleich, Vorschau von unten nach oben {st}')
    check(min(st) > 0.6 * max(st) and min(st) > 80, 'Kundenversion: gleichmäßig hell')
    k.act(lambda: k.pg.tap('#groessen .opt[data-v=L]'))
    check('leuchtet das Bild oben etwas schwächer' in k.pg.inner_text('#tl-hint'), f"Kundenversion Groß: {k.pg.inner_text('#tl-hint')!r}")
    k.act(lambda: k.pg.tap('#groessen .opt[data-v=S]'))
    check('oben etwas schwächer' not in k.pg.inner_text('#tl-hint'), f"Kundenversion Klein ({k.get('S.p.height'):.0f} mm hoch): kein Hinweis")
    check(k.pg.evaluate('() => document.documentElement.scrollWidth <= innerWidth'), 'Kundenversion am Handy: kein seitliches Scrollen')
    k.pg.tap('#btn-weiter')
    k.pg.wait_for_selector('#pruefen:not([hidden])')
    check('Platz für ein LED-Teelicht, „NUR LED“ eingeprägt' in k.pg.inner_text('#zusammenfassung'), 'Kundenversion: Zusammenfassung nennt Teelicht und Prägung')
    haken = k.pg.query_selector('#rechte')
    if haken:
        haken.tap()
    with k.pg.expect_download(timeout=120000) as d:
        k.pg.tap('#btn-weiter')
    z = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    auf = json.loads(z.read('auftrag.json'))
    check(auf['params']['stand'] == 'saeule' and auf['params']['lightComp'] == 0.5 and auf['params']['nurLed'] is True, 'Auftrag enthält Säule, Ausgleich und „NUR LED“')
    a = os.path.join(TMP, 'auftrag.json')
    json.dump(auf, open(a, 'w'))
    kv = k.get('[S.model.info.light.top, S.model.info.light.z, S.model.info.holders[0].volume]')
    i.act(lambda: i.pg.set_input_files('#settingsInput', a))
    iv = i.get('[S.model.info.light.top, S.model.info.light.z, S.model.info.holders[0].volume]')
    check(all(abs(q - w) < 1e-6 * abs(q) for q, w in zip(kv, iv)) and i.get('S.model.info.ledMark.cap') == 9, 'Auftrag intern geöffnet: gleicher Sockel mit „NUR LED“, gleiches Licht')
    b.close()

errs = [q for q in logs if 'WebGL' not in q]
print('\nKonsole:', len(errs), 'Fehler', errs[:4])
print('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler')
sys.exit(1 if fails or errs else 0)
