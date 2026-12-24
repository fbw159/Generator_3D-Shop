# -*- coding: utf-8 -*-
"""Bilderrahmen für LED-Platten im echten Chrome: Auswahl, Größen, hoch und quer, LED-Maße, Wechsel zurück, Vorschau, Projektdatei.
In der Kundenversion ist er zu sehen (seit 3.11); ob er sich dort ausblenden lässt, prüft der Test mit __kunde.rahmen(false).

Aufruf:  python3 lithophanie/tests/browser_test_rahmen.py INTERN/lithophanie.html KUNDE/lithophanie.html
"""
import io
import json
import os
import re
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


def photo(name, w, h):
    y, x = np.mgrid[0:h, 0:w].astype(float)
    p = os.path.join(TMP, name)
    Image.fromarray(np.clip(np.stack([135 + 100 * np.sin(x / 9) * np.sin(y / 9)] * 3, -1), 0, 255).astype(np.uint8)).save(p, quality=95)
    return p


HOCH, QUER = photo('hoch.jpg', 900, 1200), photo('quer.jpg', 1200, 900)


class Page:
    def __init__(self, b, html, var, inp, store=None, **kw):
        self.ctx = b.new_context(accept_downloads=True, **(kw or {'viewport': {'width': 1400, 'height': 900}}))
        self.pg, self.S, self.inp = self.ctx.new_page(), var, inp
        if store:
            self.pg.add_init_script("if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem(%s, %s); }" % (json.dumps(store[0]), json.dumps(json.dumps(store[1]))))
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


SIZE = '[S.p.width, S.p.height]'
OUTER = 'S.model.info.frame && S.model.info.frame.outer.map((v) => Math.round(v))'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # ---------------------------------------------------------------- interne Fassung
    i = Page(b, INTERN, 'window.__litho', '#fileInput')
    i.act(lambda: i.pg.set_input_files('#fileInput', HOCH))
    i.pg.evaluate("() => document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    i.act(lambda: i.pg.click('#contourTiles button[data-v=herz]'))
    vorher = i.get('[S.p.width, S.p.frameW, S.p.frameT, S.p.contour]')
    i.act(lambda: i.pg.click('#holderList input[value=bilderrahmen]'))
    check(i.get(SIZE) == [106, 156] and i.get('!S.p.quer') and i.get("S.p.contour === 'rechteck'") and i.get(OUTER) == [111, 161, 33], f"Hochformat-Foto: {i.get(SIZE)} mm, außen {i.get(OUTER)}")
    check(i.get("S.model.parts.map((q) => q.key).join()") == 'litho,kasten,rahmen,rueckwand,fuss' and i.get('S.model.boards.length') == 2, 'fünf Teile und zwei LED-Platten in der Vorschau')
    check(i.pg.is_disabled('input[data-p=width]') and i.pg.is_disabled('input[data-p=frameT]') and i.pg.is_hidden('#btnFitAspect') and i.pg.is_hidden('#moreFit') and i.pg.is_hidden('#lightCount'), 'Maße und Rand sind fest, Schlitz und Teelichter ausgeblendet')
    check('KC009' in i.pg.inner_text('#frameHint') and 'ohne LED' in i.pg.inner_text('#frameHint') and i.pg.inner_text('#slotInfo') == '', f"Hinweis: {i.pg.inner_text('#frameHint')!r}")
    check(i.pg.evaluate("() => { const s = document.getElementById('lightSource'); return s.selectedOptions[0].textContent + '/' + document.getElementById('lightColor').value; }") == 'LED-Platten/neutral', 'Vorschau mit dem Licht der LED-Platten, neutralweiß')
    px = i.get("""(() => { const I = S.viewer.tex.image, D = I.data, m = (u, v) => { let a = [0, 0, 0], n = 0; for (let y = -30; y <= 30; y += 2) for (let x = -30; x <= 30; x += 2) { const o = ((Math.round(v * I.height) + y) * I.width + Math.round(u * I.width) + x) * 4; for (let c = 0; c < 3; c++) a[c] += D[o + c]; n++; } return a.map((q) => Math.round(q / n)); }; return [m(.5, .5), m(.06, .05), m(.94, .95)]; })()""")
    check(px[0][0] > 120 and 0.4 * px[0][0] < px[1][0] < 0.95 * px[0][0] and abs(px[1][0] - px[2][0]) < 12, f'Mitte {px[0]}, Ecken {px[1]} und {px[2]}: gleichmäßig, zum Rand etwas dunkler')
    i.act(lambda: i.pg.click('#frameSize button[data-v=L]'))
    check(i.get(SIZE) == [156, 207] and i.get('S.model.boards.length') == 4, f'Groß: {i.get(SIZE)} mm, 4 Platten')
    i.act(lambda: i.pg.click('#frameTurn button[data-v="1"]'))
    check(i.get(SIZE) == [207, 156] and i.get(OUTER) == [212, 161, 33], f'quer: {i.get(SIZE)} mm')
    i.act(lambda: i.pg.click('#frameSize button[data-v=M]'))
    check(i.get(SIZE) == [156, 156] and i.pg.is_disabled('#frameTurn button[data-v="0"]'), 'quadratisch: hoch oder quer gesperrt')
    i.act(lambda: i.pg.uncheck('input[data-p=rahmenFuss]'))
    check(i.get("S.model.parts.length") == 4 and i.get('Math.abs(S.model.parts[2].assembly[14])') > 70, 'ohne Fuß: vier Teile')
    i.act(lambda: i.pg.evaluate("() => { const e = document.querySelector('input[data-p=ledT]'); e.value = 3.6; e.dispatchEvent(new Event('input', { bubbles: true })); }"))
    check(i.get(OUTER)[2] == 35, f'dickere LED-Platte: Rahmen {i.get(OUTER)[2]} mm tief')
    # Druckplatten und Projektdatei
    i.pg.click('#viewSeg button[data-v=plates]')
    i.pg.wait_for_timeout(700)
    i.pg.click('#viewSeg button[data-v=assembled]')
    with i.pg.expect_download(timeout=120000) as d:
        i.pg.click('#btn3mf')
    z = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    cfg = z.read('Metadata/model_settings.config').decode()
    objs = {re.search(r'key="name" value="([^"]+)"', o).group(1): re.search(r'key="extruder" value="(\d)"', o).group(1) for o in re.findall(r'<object .*?</object>', cfg, re.S)}
    check(cfg.count('<plate>') == 4 and objs.get('Lichtkasten') == '1' and objs.get('Vorderrahmen') == '2' and objs.get('Rueckwand') == '2', f'Projektdatei: 4 Platten, Filamente {objs}')
    # Einstellungen sichern und laden
    with i.pg.expect_download() as d:
        i.pg.evaluate("() => document.getElementById('btnSaveSettings').click()")
    f = os.path.join(TMP, 'rahmen.json')
    d.value.save_as(f)
    vol = i.get('S.model.parts.map((q) => q.mesh.idx.length)')
    # anderer Umriss: Rahmen weg, alte Maße wieder da
    i.act(lambda: i.pg.click('#contourTiles button[data-v=herz]'))
    check(i.get('S.p.holder') == 'standfuss' and i.get('[S.p.width, S.p.frameW, S.p.frameT, S.p.contour]') == vorher and not i.pg.is_disabled('input[data-p=width]') and i.pg.evaluate("() => document.getElementById('lightColor').value") == 'warm', f"Herz gewählt: Standfuß, wieder {i.get(SIZE)} mm mit Rand {i.get('S.p.frameW')} mm")
    i.act(lambda: i.pg.set_input_files('#settingsInput', f))
    check(i.get("S.p.holder === 'bilderrahmen' && S.p.ledT === 3.6 && !S.p.rahmenFuss") and i.get('S.model.parts.map((q) => q.mesh.idx.length)')[1:] == vol[1:], 'Einstellungen geladen: derselbe Rahmen')
    i.act(lambda: i.pg.click('#frameSize button[data-v=S]'))
    i.act(lambda: i.pg.set_input_files('#fileInput', QUER))
    check(i.get(SIZE) == [156, 106] and i.get('S.p.quer'), 'Querformat-Foto: der Rahmen dreht sich mit')
    i.act(lambda: i.pg.click('#shapeSeg button[data-v=bogen]'))
    check(i.get("S.p.shape === 'bogen' && S.p.holder === 'bogenfuss_licht' && S.p.frameW === 3 && S.p.frameT === 4"), 'Wechsel zum Bogen: normale Werte')

    # ---------------------------------------------------------------- Kundenversion
    k = Page(b, KUNDE, 'window.__kunde.S', '#datei', store=('kunde.lithophanie.v1', {'shape': 'flach', 'contour': 'rechteck', 'holder': 'bilderrahmen', 'size': 'M'}),
             viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    check(k.get("S.p.holder") == 'bilderrahmen' and k.get(SIZE) == [156, 156] and k.pg.get_attribute('#halter .opt[data-v=bilderrahmen]', 'aria-pressed') == 'true', 'Kundenversion: Der zuletzt gewählte Bilderrahmen ist wieder da')
    k.pg.evaluate('() => window.__kunde.rahmen(false)')
    check(k.pg.query_selector('#halter .opt[data-v=bilderrahmen]') is None, 'ausblenden geht')
    k.pg.evaluate('() => window.__kunde.rahmen(true)')
    k.act(lambda: k.pg.tap('#halter .opt[data-v=standfuss]'))
    k.act(lambda: k.pg.set_input_files('#datei', QUER))
    k.act(lambda: k.pg.tap('#halter .opt[data-v=bilderrahmen]'))
    k.act(lambda: k.pg.tap('#groessen .opt[data-v=S]'))
    check(k.get(SIZE) == [156, 106] and 'Quadratisch' in k.pg.inner_text('#groessen') and k.pg.is_hidden('#teelichter'), f'Bilderrahmen gewählt: {k.get(SIZE)} mm, drei Rahmengrößen')
    check(k.pg.evaluate('() => document.documentElement.scrollWidth <= innerWidth'), 'Handy: kein seitliches Scrollen')
    k.act(lambda: k.pg.tap('#umrisse .opt[data-v=oval]'))
    check(k.get("S.p.holder === 'standfuss' && S.p.contour === 'oval' && S.p.frameW === 3 && S.p.frameT === 4"), 'anderer Umriss: Standfuß, normaler Rand')
    k.act(lambda: k.pg.tap('#halter .opt[data-v=bilderrahmen]'))
    k.pg.tap('#btn-weiter')
    k.pg.wait_for_selector('#pruefen:not([hidden])')
    s = k.pg.inner_text('#zusammenfassung')
    check('quer' in s and 'ohne Leuchtplatten' in s, 'Zusammenfassung nennt Lage und „ohne Leuchtplatten“')
    haken = k.pg.query_selector('#rechte')
    if haken:
        haken.tap()
    with k.pg.expect_download(timeout=120000) as d:
        k.pg.tap('#btn-weiter')
    z = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    a = os.path.join(TMP, 'auftrag.json')
    open(a, 'wb').write(z.read('auftrag.json'))
    check('Lichtkasten in Weiß' in z.read('LIESMICH.txt').decode(), 'Auftrag: Druckhinweise nennen den weißen Lichtkasten')
    i.act(lambda: i.pg.set_input_files('#settingsInput', a))
    check(i.get(SIZE) == [156, 106] and i.get(OUTER) == k.get(OUTER) and i.get("S.p.holder") == 'bilderrahmen', 'Auftrag intern geöffnet: derselbe Rahmen')
    b.close()

errs = [q for q in logs if 'WebGL' not in q]
print('\nKonsole:', len(errs), 'Fehler', errs[:4])
print('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler')
sys.exit(1 if fails or errs else 0)
