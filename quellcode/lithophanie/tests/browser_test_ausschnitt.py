# -*- coding: utf-8 -*-
"""Ausschnitt aufziehen und Bildrechte im echten Chrome: Rahmen mit der Maus aufziehen, an Ecke und Kante anfassen, verschieben,
feste Formen, zurück zum ganzen Foto; in der Kundenversion dasselbe mit dem Finger und das Häkchen vor „Auftrag abschicken“.

Aufruf:  python3 lithophanie/tests/browser_test_ausschnitt.py INTERN/lithophanie.html KUNDE/lithophanie.html
"""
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


def photo(name, w, h):
    """Foto mit vier verschieden hellen Vierteln: So sieht man am Modell, welcher Teil zu sehen ist."""
    y, x = np.mgrid[0:h, 0:w]
    a = np.where(y < h / 2, np.where(x < w / 2, 40, 100), np.where(x < w / 2, 160, 220)) + 8 * np.sin(x / 5)
    p = os.path.join(TMP, name)
    Image.fromarray(np.clip(np.stack([a] * 3, -1), 0, 255).astype(np.uint8)).save(p, quality=95)
    return p


FOTO, FOTO2 = photo('quer.jpg', 1200, 900), photo('hoch.jpg', 900, 1200)
RECT = """(() => { const c = S.cropGeom.cr; return [c.x0 / S.gray.w, c.y0 / S.gray.h, (c.x0 + c.cw) / S.gray.w, (c.y0 + c.ch) / S.gray.h]; })()"""


class Page:
    def __init__(self, b, html, var, inp, canvas, **kw):
        self.ctx = b.new_context(accept_downloads=True, **(kw or {'viewport': {'width': 1400, 'height': 900}}))
        self.pg, self.S, self.inp, self.cv = self.ctx.new_page(), var, inp, canvas
        self.touch = bool(kw)
        self.cdp = self.ctx.new_cdp_session(self.pg)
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
        self.pg.wait_for_timeout(600)

    def act(self, fn):
        self.pg.evaluate(f'() => {{ window.__prev = {self.S}.model; }}')
        fn()
        t0 = time.time()
        while self.pg.evaluate(f'() => {self.S}.model === window.__prev') and time.time() - t0 < 30:
            self.pg.wait_for_timeout(100)
        self.settle()

    def get(self, js):
        return self.pg.evaluate(f'() => {{ const S = {self.S}; return {js}; }}')

    def rect(self):
        return [round(v, 3) for v in self.get(RECT)]

    def pull(self, a, b, mid=None):
        """Im Foto von a nach b ziehen, Orte als Anteil am Foto (0 … 1); mid: Prüfung kurz vor dem Loslassen."""
        self.pg.evaluate(f"() => document.querySelector('{self.cv}').scrollIntoView({{ block: 'center' }})")
        self.pg.wait_for_timeout(250)
        box = self.pg.locator(self.cv).bounding_box()
        g = self.get('[S.cropGeom.ox, S.cropGeom.oy, S.cropGeom.k * S.gray.w, S.cropGeom.k * S.gray.h]')
        pt = lambda q: (box['x'] + g[0] + q[0] * g[2], box['y'] + g[1] + q[1] * g[3])
        (x0, y0), (x1, y1) = pt(a), pt(b)
        res = None
        if self.touch:
            send = lambda t, p: self.cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': p})
            send('touchStart', [{'x': x0, 'y': y0}])
            for i in range(1, 9):
                send('touchMove', [{'x': x0 + (x1 - x0) * i / 8, 'y': y0 + (y1 - y0) * i / 8}])
                self.pg.wait_for_timeout(25)
            res = mid() if mid else None
            send('touchEnd', [])
        else:
            self.pg.mouse.move(x0, y0)
            self.pg.mouse.down()
            self.pg.mouse.move(x1, y1, steps=8)
            self.pg.wait_for_timeout(60)
            res = mid() if mid else None
            self.pg.mouse.up()
        return res


def near(a, b, e=0.02):
    return all(abs(x - y) <= e for x, y in zip(a, b))


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # ---------------------------------------------------------------- interne Fassung mit der Maus
    i = Page(b, INTERN, 'window.__litho', '#fileInput', '#cropCanvas')
    i.act(lambda: i.pg.set_input_files('#fileInput', FOTO))
    check(near(i.rect(), [0, 0, 1, 1]) and i.get('[S.p.width, S.p.height]') == [120, 92], f"nach dem Laden: ganzes Foto, {i.get('[S.p.width, S.p.height]')} mm")
    still = {}
    i.act(lambda: still.update(m=i.pull((0.3, 0.2), (0.7, 0.9), lambda: i.get('[!!S.draft, S.draft && S.draft.label, S.model === window.__prev]'))))
    r = i.rect()
    check(near(r, [0.3, 0.2, 0.7, 0.9]) and i.get('S.p.width') == 120 and i.get('S.p.height') == round(114 / (0.4 * 1200 / (0.7 * 900)) + 6), f"aufgezogen: {r}, Breite bleibt {i.get('S.p.width')} mm, Höhe folgt mit {i.get('S.p.height')} mm")
    check(still['m'][0] and still['m'][1] == '120 × 156 mm' and still['m'][2], f"beim Ziehen steht die Größe im Rahmen ({still['m'][1]}), das Modell wartet bis zum Loslassen")
    i.act(lambda: i.pull((0.7, 0.55), (0.95, 0.6)))
    r = i.rect()
    check(near(r, [0.3, 0.2, 0.95, 0.9]) and i.get('S.p.height') < 100, f"rechte Kante gezogen: {r}, jetzt {i.get('[S.p.width, S.p.height]')} mm")
    i.act(lambda: i.pull((0.3, 0.2), (0.45, 0.35)))
    check(near(i.rect(), [0.45, 0.35, 0.95, 0.9]), f'Ecke oben links gezogen: {i.rect()}')
    h = i.get('S.p.height')
    i.act(lambda: i.pull((0.7, 0.6), (0.5, 0.45)))
    check(near(i.rect(), [0.25, 0.2, 0.75, 0.75]) and i.get('S.p.height') == h, f'verschoben: {i.rect()}, Größe bleibt')
    # das Modell zeigt den Ausschnitt: links oben dunkel (dick), rechts unten hell (dünn)
    t = i.get('(() => { const [a, b, c, d] = S.model.layout.imageRect, T = S.model.thickness; return [T(a + 6, d - 6), T(b - 6, c + 6)]; })()')
    check(t[0] > t[1] + 0.8, f'das Modell zeigt den Ausschnitt: oben links {t[0]:.2f} mm, unten rechts {t[1]:.2f} mm')
    i.pull((0.9, 0.1), (0.903, 0.102))
    i.settle()
    check(near(i.rect(), [0.25, 0.2, 0.75, 0.75]) and not i.get('S.draft'), 'nur angeklickt: nichts ändert sich')
    # neuer Rahmen neben dem alten
    i.act(lambda: i.pull((0.8, 0.95), (0.2, 0.05)))
    check(near(i.rect(), [0.2, 0.05, 0.8, 0.95]) and 'sichtbar' not in i.pg.inner_text('#facts'), f'neuer Rahmen von unten rechts nach oben links: {i.rect()}, kein Hinweis zum Beschnitt')
    # Halterung und Form wechseln: Verhältnis bleibt, Herz hat seines
    i.act(lambda: i.pg.evaluate("() => document.querySelector('#contourTiles button[data-v=herz]').click()"))
    a0 = i.get('S.model.layout.aspect')
    i.act(lambda: i.pull((0.02, 0.02), (0.5, 0.98)))
    r = i.rect()
    ar = (r[2] - r[0]) * 1200 / ((r[3] - r[1]) * 900)
    check(abs(ar / a0 - 1) < 0.03 and i.get('S.model.layout.aspect') == a0, f'Herz: Rahmen behält sein Verhältnis ({ar:.2f}), Größe bleibt')
    i.act(lambda: i.pg.evaluate("() => document.querySelector('#contourTiles button[data-v=rechteck]').click()"))
    check(abs(i.get('S.model.layout.aspect') - i.get('S.ratio')) < 0.03, 'zurück zum Rechteck: Höhe wieder nach dem aufgezogenen Rahmen')
    i.act(lambda: i.pg.evaluate("() => document.getElementById('btnResetCrop').click()"))
    check(near(i.rect(), [0, 0, 1, 1]) and i.get('S.p.height') == 92 and i.get('S.ratio') is None, '„Ausschnitt zurücksetzen“: wieder das ganze Foto')
    # am Bildrand angefangen: gerade nach innen zieht die Kante, schräg zieht einen neuen Rahmen auf
    i.act(lambda: i.pull((0.35, 0.01), (0.36, 0.3)))
    check(near(i.rect(), [0, 0.3, 1, 1]), f'obere Kante gerade nach unten gezogen: {i.rect()}')
    i.act(lambda: i.pg.evaluate("() => document.getElementById('btnResetCrop').click()"))
    i.act(lambda: i.pull((0.2, 0.02), (0.7, 0.9)))
    check(near(i.rect(), [0.2, 0.02, 0.7, 0.9]), f'dicht am oberen Rand angefangen und schräg gezogen: neuer Rahmen {i.rect()}')
    i.act(lambda: i.pg.evaluate("() => document.getElementById('btnResetCrop').click()"))
    i.act(lambda: i.pg.evaluate("() => document.querySelector('#shapeSeg button[data-v=zylinder]').click()"))
    a1 = i.get('S.model.layout.aspect')
    hz = i.get('S.p.height')
    i.act(lambda: i.pull((0.02, 0.1) if a1 < 4 / 3 else (0.1, 0.02), (0.6, 0.6)))
    check(i.get('S.p.height') == hz and i.get('S.model.layout.aspect') == a1, 'Lampe: Größe bleibt, nur der Ausschnitt ändert sich')

    # ---------------------------------------------------------------- Kundenversion mit dem Finger
    k = Page(b, KUNDE, 'window.__kunde.S', '#datei', '#crop', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    k.act(lambda: k.pg.set_input_files('#datei', FOTO2))
    check(k.pg.is_hidden('#btn-ganz') and 'Rahmen über das Foto' in k.pg.inner_text('#foto-info'), f"Kundenversion: {k.pg.inner_text('#foto-info')!r}")
    w0, h0 = k.get('[S.p.width, S.p.height]')
    k.act(lambda: k.pull((0.25, 0.3), (0.8, 0.7)))
    r = k.rect()
    want = round((w0 - 6) / (0.55 * 900 / (0.4 * 1200)) + 6)
    check(near(r, [0.25, 0.3, 0.8, 0.7], 0.03) and k.get('S.p.width') == w0 and abs(k.get('S.p.height') - want) <= 4, f"mit dem Finger aufgezogen: {r}, {k.get('[S.p.width, S.p.height]')} mm")
    k.act(lambda: k.pull((0.79, 0.69), (0.95, 0.9)))
    check(near(k.rect(), [0.25, 0.3, 0.95, 0.9], 0.035), f'Ecke mit dem Finger gezogen: {k.rect()}')
    ratio = k.get('S.ratio')
    k.act(lambda: k.pg.tap('#groessen .opt[data-v=L]'))
    check(k.get('S.p.width') == 170 and abs(k.get('S.model.layout.aspect') - ratio) < 0.03 and near(k.rect(), [0.25, 0.3, 0.95, 0.9], 0.035), 'andere Größe: derselbe Ausschnitt')
    check(k.pg.is_visible('#btn-ganz'), '„Ganzes Foto“ steht zur Wahl')
    check(k.pg.evaluate("() => document.getElementById('btn-ganz').getBoundingClientRect().right <= document.getElementById('crop').getBoundingClientRect().right + 0.5"), 'Zoom, „Drehen“ und „Ganzes Foto“ passen in eine Zeile')
    k.act(lambda: k.pg.tap('#btn-ganz'))
    check(near(k.rect(), [0, 0, 1, 1]) and k.pg.is_hidden('#btn-ganz') and k.get('S.ratio') is None, 'Ganzes Foto: wieder alles zu sehen')
    k.act(lambda: k.pull((0.15, 0.03), (0.8, 0.8)))
    check(near(k.rect(), [0.15, 0.03, 0.8, 0.8], 0.03), f'Finger dicht am Bildrand angesetzt: neuer Rahmen {k.rect()}')
    k.act(lambda: k.pg.tap('#btn-ganz'))
    k.act(lambda: k.pull((0.2, 0.2), (0.8, 0.8)))
    y0 = k.pg.evaluate('() => scrollY')
    check(k.pg.evaluate('() => document.documentElement.scrollWidth <= innerWidth'), 'Handy: kein seitliches Scrollen')
    # Bildrechte
    k.pg.tap('#btn-weiter')
    k.pg.wait_for_selector('#pruefen:not([hidden])')
    k.settle()
    k.pg.tap('#btn-weiter')
    k.pg.wait_for_timeout(1200)
    check(not k.get('S.busy') and k.pg.query_selector('#fertig[open]') is None and 'Rechte' in k.pg.inner_text('#toast') and k.pg.evaluate("() => document.getElementById('s-rechte').classList.contains('fehlt')"), f"ohne Häkchen geht nichts raus: {k.pg.inner_text('#toast')!r}")
    vis = k.pg.evaluate("() => { const r = document.getElementById('rechte').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }")
    check(vis and k.pg.evaluate("() => document.querySelector('label[for=rechte]').getBoundingClientRect().height") >= 44, 'das Häkchen steht im Bild und ist groß genug zum Tippen')
    k.pg.tap('label[for=rechte]')
    check(k.pg.is_checked('#rechte') and not k.pg.evaluate("() => document.getElementById('s-rechte').classList.contains('fehlt')"), 'Häkchen gesetzt, Markierung weg')
    with k.pg.expect_download(timeout=120000) as d:
        k.pg.tap('#btn-weiter')
    z = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    j, txt = json.loads(z.read('auftrag.json')), z.read('LIESMICH.txt').decode()
    br = j['auftrag'].get('bildrechte') or {}
    check(br.get('bestaetigt') is True and br.get('text') == 'Ich habe die Rechte an diesem Foto' and br.get('foto') == 'hoch.jpg' and br.get('am', '').startswith('20'), f'auftrag.json: {br}')
    check('vom Kunden bestätigt am' in txt, 'LIESMICH.txt nennt die Bestätigung')
    f = os.path.join(TMP, 'auftrag.json')
    json.dump(j, open(f, 'w'))
    k.pg.wait_for_selector('#fertig[open]')
    k.pg.tap('#fertig-ok')
    k.act(lambda: k.pg.set_input_files('#datei', FOTO))
    check(not k.pg.is_checked('#rechte'), 'neues Foto: die Bestätigung ist wieder offen')
    i.act(lambda: i.pg.set_input_files('#settingsInput', f))
    check(near(i.rect(), [0.2, 0.2, 0.8, 0.8], 0.035) and i.get('S.auftrag && S.auftrag.bildrechte && S.auftrag.bildrechte.bestaetigt') is True, f'Auftrag intern geöffnet: derselbe Ausschnitt {i.rect()}, Bestätigung ist dabei')
    check('Rechte am Foto vom Kunden bestätigt' in i.pg.inner_text('#kunde-box'), 'der Kasten „Kundenauftrag“ nennt die bestätigten Rechte')
    b.close()

errs = [q for q in logs if 'WebGL' not in q]
print('\nKonsole:', len(errs), 'Fehler', errs[:4])
print('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler')
sys.exit(1 if fails or errs else 0)
