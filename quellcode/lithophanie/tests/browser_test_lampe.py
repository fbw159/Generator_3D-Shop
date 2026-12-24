# -*- coding: utf-8 -*-
"""Lampe seit 3.10 im echten Chrome: Foto passend oft ringsum, Höhe nach dem Durchmesser begrenzt, weißer Deckel, Wechsel zum
Kopfring, Einstellungen aus 3.9, Projektdatei. In der Kundenversion ist sie zu sehen (seit 3.11); ob sie sich dort ausblenden
lässt, prüft der Test mit __kunde.lampe(false).

Aufruf:  python3 lithophanie/tests/browser_test_lampe.py INTERN/lithophanie.html KUNDE/lithophanie.html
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


HOCH, QUER, PANO = photo('hoch.jpg', 900, 1200), photo('quer.jpg', 1500, 1000), photo('pano.jpg', 3000, 900)


class Page:
    def __init__(self, b, html, var, store=None, **kw):
        self.ctx = b.new_context(accept_downloads=True, **(kw or {'viewport': {'width': 1400, 'height': 900}}))
        self.pg, self.S = self.ctx.new_page(), var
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


LAGE = '[S.p.diameter, S.p.height, S.p.repeats]'
TEILE = "S.model.parts.map((q) => q.key).join()"
DECKEL = '(() => { let n = 0; S.viewer.scene.traverse((o) => { if (o.isMesh && o.material === S.viewer.lidMat) n++; }); return n; })()'

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # ---------------------------------------------------------------- interne Fassung
    i = Page(b, INTERN, 'window.__litho')
    i.act(lambda: i.pg.set_input_files('#fileInput', QUER))
    i.pg.evaluate("() => document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    i.act(lambda: i.pg.click('#shapeSeg button[data-v=zylinder]'))
    facts = i.pg.inner_text('#facts')
    d, h, n = i.get(LAGE)
    check(n == 2 and h <= 1.35 * d + 1 and '2× ringsum' in facts and 'Deckel' in facts and 'abgeschnitten' not in facts and i.get(TEILE) == 'litho,halter,deckel',
          f'Querformat: Ø {d} × {h} mm, {n}× ringsum, mit Deckel')
    check(i.pg.evaluate("() => [document.getElementById('repeatSelect').selectedOptions[0].textContent, document.getElementById('topSelect').value]") == ['automatisch (2×)', 'deckel'] and 'höchstens 122 mm' in i.pg.inner_text('#repeatHint'),
          f"Auswahl „automatisch (2×)“ und Deckel, Hinweis nennt die Höhe: {i.pg.inner_text('#repeatHint')[-75:]!r}")
    check(i.get(DECKEL) == 1 and abs(i.get('S.model.parts[0].assembly[0]')) < 1e-6, 'Vorschau: leuchtender Deckel, bei zwei Bildern eine Vierteldrehung, damit vorn eine Bildmitte ist')
    i.act(lambda: i.pg.set_input_files('#fileInput', HOCH))
    d, h, n = i.get(LAGE)
    check(n == 3 and h == 120 and '3× ringsum' in i.pg.inner_text('#facts') and 'abgeschnitten' not in i.pg.inner_text('#facts'), f'Hochformat 3:4: Ø {d} × {h} mm, {n}× ringsum, ganz zu sehen')
    i.act(lambda: i.pg.set_input_files('#fileInput', PANO))
    check(i.get('S.p.repeats') == 1 and i.pg.is_hidden('#repeatHint') is False, f'Panorama: einmal ringsum, {i.get(LAGE)[1]} mm hoch')
    i.act(lambda: i.pg.set_input_files('#fileInput', HOCH))
    mit = i.get('S.model.field.top')
    i.act(lambda: i.pg.select_option('#topSelect', 'ring'))
    check(i.get(TEILE) == 'litho,halter,ring' and i.get('S.model.field.top') < 0.6 * mit and i.get(DECKEL) == 0, f"offener Kopfring: oben {100 * i.get('S.model.field.top'):.0f} statt {100 * mit:.0f} % des hellsten Lichts")
    i.act(lambda: i.pg.select_option('#topSelect', 'offen'))
    check(i.get(TEILE) == 'litho,halter', 'nichts oben drauf: zwei Teile')
    i.act(lambda: i.pg.select_option('#topSelect', 'deckel'))
    check(i.get(TEILE) == 'litho,halter,deckel' and abs(i.get('S.model.field.top') - mit) < 1e-9, 'wieder mit Deckel')
    i.act(lambda: i.pg.select_option('#repeatSelect', '1'))
    check(i.get('S.p.repeats === 1 && !S.p.repeatAuto') and i.get('S.p.height') == 122 and 'Drittel' in i.pg.inner_text('#repeatHint') and 'automatisch' in i.pg.inner_text('#facts'), 'von Hand einmal: Höhe begrenzt, Hinweis zum Beschnitt nennt „automatisch“')
    i.act(lambda: i.pg.select_option('#repeatSelect', '0'))
    i.act(lambda: i.pg.evaluate("() => { const e = document.querySelector('input[data-p=height]'); e.value = 200; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }"))
    check(i.get('S.p.height') == 200 and 'Oben kommen nur noch' in i.pg.inner_text('#facts') and '12,2 cm' in i.pg.inner_text('#facts'), 'von Hand 200 mm hoch: geht, mit Hinweis auf höchstens 12,2 cm')
    i.act(lambda: i.pg.click('#btnFitAspect'))
    check(i.get(LAGE) == [90, 120, 3], '„Höhe ans Bild anpassen“: wieder 120 mm')
    feld = "([k, v]) => { const e = document.querySelector(`input[data-p=${k}]`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }"
    i.act(lambda: i.pg.evaluate(feld, ['diameter', 80]))
    klein = [i.get(LAGE), i.pg.input_value('input[data-p=height]'), i.pg.inner_text('#facts')]
    i.act(lambda: i.pg.evaluate(feld, ['diameter', 120]))
    check(klein[0] == [80, 107, 3] and klein[1] == '107' and 'abgeschnitten' not in klein[2] and 'Oben kommen' not in klein[2] and i.get(LAGE) == [120, 162, 3], f'anderer Durchmesser: Die Höhe folgt von selbst ({klein[0]}, {i.get(LAGE)})')
    i.act(lambda: i.pg.evaluate(feld, ['diameter', 90]))
    # Druckplatten und Projektdatei
    i.pg.click('#viewSeg button[data-v=plates]')
    i.pg.wait_for_timeout(700)
    i.pg.click('#viewSeg button[data-v=assembled]')
    with i.pg.expect_download(timeout=120000) as dl:
        i.pg.click('#btn3mf')
    z = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
    cfg = z.read('Metadata/model_settings.config').decode()
    objs = {re.search(r'key="name" value="([^"]+)"', o).group(1): re.search(r'key="extruder" value="(\d)"', o).group(1) for o in re.findall(r'<object .*?</object>', cfg, re.S)}
    check(cfg.count('<plate>') == 3 and objs.get('Deckel') == '1' and objs.get('Lampensockel') == '2', f'Projektdatei: 3 Platten, Filamente {objs}')
    # Einstellungen sichern und laden, danach eine Datei aus 3.9
    with i.pg.expect_download() as dl:
        i.pg.evaluate("() => document.getElementById('btnSaveSettings').click()")
    f = os.path.join(TMP, 'lampe.json')
    dl.value.save_as(f)
    netze = i.get('S.model.parts.map((q) => q.mesh.idx.length)')
    i.act(lambda: i.pg.click('#shapeSeg button[data-v=flach]'))
    check(i.pg.is_hidden('#repeatHint') and i.pg.is_hidden('#topSelect') and i.get("S.p.shape === 'flach' && S.model.parts.length") == 2, 'flach: nichts von der Lampe zu sehen')
    i.act(lambda: i.pg.set_input_files('#settingsInput', f))
    check(i.get('S.model.parts.map((q) => q.mesh.idx.length)') == netze and i.get(LAGE) == [90, 120, 3], 'Einstellungen geladen: dieselbe Lampe')
    alt = json.load(open(f))
    for key in ('lid', 'repeatAuto'):
        alt['params'].pop(key)
    alt['params'].update(repeats=1, seamBar=False, height=160)
    g = os.path.join(TMP, 'lampe_39.json')
    json.dump(alt, open(g, 'w'))
    i.act(lambda: i.pg.set_input_files('#settingsInput', g))
    check(i.get(LAGE) == [90, 160, 1] and i.get(TEILE) == 'litho,halter,ring' and i.pg.evaluate("() => [document.getElementById('repeatSelect').value, document.getElementById('topSelect').value]") == ['1', 'ring'],
          'Einstellungen aus 3.9: wie damals 160 mm hoch, einmal ringsum, mit Kopfring')

    # ---------------------------------------------------------------- Kundenversion
    k = Page(b, KUNDE, 'window.__kunde.S', store=('kunde.lithophanie.v1', {'shape': 'zylinder', 'contour': 'rechteck', 'holder': 'lampensockel', 'size': 'M'}),
             viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    knopf = '#formen .opt[data-v=zylinder]'
    breiten = lambda *vs: [round(k.pg.locator(f'#formen .opt[data-v={v}]').bounding_box()['width']) for v in vs]
    check(k.get('S.p.shape') == 'zylinder' and k.get('S.p.holder') == 'lampensockel' and k.get(TEILE) == 'litho,halter,deckel' and k.pg.get_attribute(knopf, 'aria-pressed') == 'true',
          'Kundenversion: Die zuletzt gewählte Lampe ist wieder da, mit Deckel')
    drei = breiten('flach', 'bogen', 'zylinder')
    check(max(drei) - min(drei) <= 1 and drei[0] > 100, f'drei Formen füllen die Zeile (je {drei[0]} px)')
    k.pg.evaluate('() => window.__kunde.lampe(false)')
    zwei = breiten('flach', 'bogen')
    check(k.pg.is_hidden(knopf) and abs(zwei[0] - zwei[1]) <= 1 and zwei[0] > 150, f'ausblenden geht: zwei Formen füllen die Zeile (je {zwei[0]} px)')
    k.pg.evaluate('() => window.__kunde.lampe(true)')
    k.act(lambda: k.pg.tap('#formen .opt[data-v=flach]'))
    k.act(lambda: k.pg.set_input_files('#datei', QUER))
    k.act(lambda: k.pg.tap(knopf))
    d, h, n = k.get(LAGE)
    check([d, n] == [100, 2] and h <= 135 and '2-mal ringsum' in k.pg.inner_text('#groesse-info') and 'Deckel in Weiß' in k.pg.inner_text('#halter'), f'Lampe gewählt: Ø {d} × {h} mm, Foto {n}-mal ringsum')
    check(k.pg.evaluate('() => document.documentElement.scrollWidth <= innerWidth'), 'Handy: kein seitliches Scrollen')
    groessen = []
    for v in 'SML':
        k.act(lambda: k.pg.tap(f'#groessen .opt[data-v={v}]')) if v != k.get('S.size') else None
        groessen.append(k.get(LAGE))
    check(all(q[1] <= 1.35 * q[0] + 1 and q[2] == 2 for q in groessen), f'Größen: {groessen}')
    k.act(lambda: k.pg.tap('#groessen .opt[data-v=S]'))
    k.pg.tap('#btn-weiter')
    k.pg.wait_for_selector('#pruefen:not([hidden])')
    s = k.pg.inner_text('#zusammenfassung')
    check('Foto 2-mal ringsum' in s and 'Deckel in Weiß' in s, 'Zusammenfassung nennt Bilder ringsum und Deckel')
    k.pg.tap('#rechte')
    with k.pg.expect_download(timeout=120000) as dl:
        k.pg.tap('#btn-weiter')
    z = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
    a = os.path.join(TMP, 'auftrag.json')
    open(a, 'wb').write(z.read('auftrag.json'))
    check('Deckel der Lampe in Weiß auf Platte 3' in z.read('LIESMICH.txt').decode(), 'Auftrag: Druckhinweise nennen den weißen Deckel')
    i.act(lambda: i.pg.set_input_files('#settingsInput', a))
    check(i.get(LAGE) == k.get(LAGE) and i.get(TEILE) == k.get(TEILE) == 'litho,halter,deckel' and i.get('S.p.repeatAuto && S.p.seamBar && S.p.lid'), f'Auftrag intern geöffnet: dieselbe Lampe {i.get(LAGE)}')
    b.close()

errs = [q for q in logs if 'WebGL' not in q]
print('\nKonsole:', len(errs), 'Fehler', errs[:4])
print('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler')
sys.exit(1 if fails or errs else 0)
