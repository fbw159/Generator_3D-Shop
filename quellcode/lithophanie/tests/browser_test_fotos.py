# -*- coding: utf-8 -*-
"""Fotos laden im echten Chrome (headless): Formate, Seitenverhältnisse, Fehlermeldungen, Eingaben.

Aufruf:  python3 tests/browser_test_fotos.py dist/Lithophanie_Generator.html ORDNER_MIT_TESTBILDERN [ausgabe]
Die Testbilder erzeugt tests/testbilder.py.
"""
import json
import os
import sys
import time
from playwright.sync_api import sync_playwright

html, bilder = sys.argv[1], sys.argv[2]
out = sys.argv[3] if len(sys.argv) > 3 else None
logs, fails = [], []

# Erwartung je Datei: ok (lädt), info (Teil des Formattextes), msg (Teil der Meldung bei Fehler)
CASES = [
    ('quer_4zu3.jpg', dict(ok=True, info='Querformat 4:3', w=1600, h=1200, height=92)),
    ('handy_hochformat_exif6.jpg', dict(ok=True, info='Hochformat 3:4', w=1200, h=1600, height=158)),
    ('quadratisch.png', dict(ok=True, info='quadratisch', height=120)),
    ('transparent.png', dict(ok=True, info='Querformat 3:2')),
    ('bild.webp', dict(ok=True, info='Querformat 3:2')),
    ('bild.gif', dict(ok=True, info='Querformat 4:3')),
    ('bild.bmp', dict(ok=True, info='Querformat 4:3')),
    ('bild.avif', dict(ok=True, info='Querformat 4:3')),
    ('bild.svg', dict(ok=True, info='Querformat 4:3')),
    ('grau_1kanal.jpg', dict(ok=True, info='Querformat 4:3')),
    ('cmyk.jpg', dict(ok=True, info='Querformat 4:3')),
    ('panorama_5zu1.jpg', dict(ok=True, info='Querformat 5:1', height=30)),
    ('sehr_hoch_1zu5.jpg', dict(ok=True, info='Hochformat 1:5', width=51, height=230, toast='Breite auf 51 mm')),
    ('winzig_40x30.png', dict(ok=True, info='Querformat 4:3', note='wenig Pixel')),
    ('riesig_8000x6000.jpg', dict(ok=True, info='Querformat 4:3', w=8000, h=6000)),
    ('kaputt.jpg', dict(ok=False, msg='lässt sich nicht als Bild öffnen')),
    ('iphone.heic', dict(ok=False, msg='HEIC')),
    ('scan.tif', dict(ok=False, msg='TIFF')),
    ('kamera.NEF', dict(ok=False, msg='RAW')),
    ('text.txt', dict(ok=False, msg='lässt sich nicht als Bild öffnen')),
]


def state(pg):
    return pg.evaluate("""() => { const S = window.__litho; return {
        model: S.model ? S.model.info.tris : 0, name: S.srcName, photo: S.srcPhoto, w: S.srcW, h: S.srcH,
        width: S.p.width, height: S.p.height, shape: S.p.shape, contour: S.p.contour,
        info: document.getElementById('fileInfo').textContent,
        toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent,
        facts: document.getElementById('facts').innerText, busy: !document.getElementById('busy').hidden }; }""")


def wait_idle(pg, timeout=90):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if pg.evaluate("() => document.getElementById('busy').hidden && !window.__busyRun"):
            pg.wait_for_timeout(500)
            if pg.evaluate("() => document.getElementById('busy').hidden"):
                return
        pg.wait_for_timeout(200)
    raise RuntimeError('Seite bleibt beschäftigt')


def load(pg, path, use_button=False):
    pg.evaluate("() => { window.__prev = window.__litho.model; document.getElementById('toast').hidden = true; }")
    if use_button:
        with pg.expect_file_chooser() as fc:
            pg.click('#btnOpenImage')
        fc.value.set_files(path)
    else:
        pg.set_input_files('#fileInput', path)
    t0 = time.time()
    while time.time() - t0 < 90:
        done = pg.evaluate("() => window.__litho.model !== window.__prev || !document.getElementById('toast').hidden")
        if done:
            break
        pg.wait_for_timeout(200)
    wait_idle(pg)
    pg.wait_for_timeout(600)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
    pg.goto('file://' + html)
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)
    # alle Bereiche aufklappen (Bedienelemente sonst verdeckt)
    pg.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
    wait_idle(pg)

    # 1) Knopf am Bild öffnet die Dateiauswahl
    for i, (fname, exp) in enumerate(CASES):
        path = os.path.join(bilder, fname)
        before = state(pg)
        load(pg, path, use_button=(i < 3))
        st = state(pg)
        prob = []
        if exp['ok']:
            if st['name'] != fname: prob.append(f"Name {st['name']!r}")
            if not st['photo']: prob.append('nicht als Foto erkannt')
            if exp['info'] not in st['info']: prob.append(f"Info {st['info']!r}")
            for k in ('w', 'h', 'width', 'height'):
                if k in exp and abs(st[k] - exp[k]) > 0.6: prob.append(f"{k} = {st[k]} (erwartet {exp[k]})")
            if 'toast' in exp and exp['toast'] not in st['toast']: prob.append(f"Meldung {st['toast']!r}")
            if 'note' in exp and exp['note'] not in st['facts']: prob.append(f"Hinweis fehlt: {st['facts']!r}")
            if 'Fehler' in st['facts']: prob.append('Fehler in den Kennzahlen')
        else:
            if exp['msg'] not in st['toast']: prob.append(f"Meldung {st['toast']!r}")
            if st['name'] != before['name']: prob.append('altes Bild wurde ersetzt')
        if prob:
            fails.append(f'{fname}: ' + '; '.join(prob))
        print(f"{'OK    ' if not prob else 'FEHLER'} {fname:28s} {st['info'] or '-':24s} {st['width']:>5} × {st['height']:<5} "
              f"{('Meldung: ' + st['toast'][:110]) if st['toast'] else ''}")
        if prob:
            print('         ' + '; '.join(prob))
        if out and fname in ('handy_hochformat_exif6.jpg', 'sehr_hoch_1zu5.jpg', 'winzig_40x30.png'):
            pg.screenshot(path=os.path.join(out, 'foto_' + fname.split('.')[0] + '.png'))

    # 2) Hochformat-Foto auf der Lampe: ganz zu sehen und mehrmals ringsum; von Hand „einmal“: Hinweis zum Beschnitt mit Tipp
    load(pg, os.path.join(bilder, 'handy_hochformat_exif6.jpg'))
    pg.evaluate("() => { window.__prev = window.__litho.model; }")
    pg.click('#shapeSeg button[data-v=zylinder]')
    pg.wait_for_function('() => window.__litho.model !== window.__prev', timeout=90000)
    wait_idle(pg)
    facts = state(pg)['facts']
    n, h, d = pg.evaluate('() => [window.__litho.p.repeats, window.__litho.p.height, window.__litho.p.diameter]')
    ok = 'abgeschnitten' not in facts and f'{n}× ringsum' in facts and n in (3, 4) and h <= 1.36 * d and f'({n}×)' in pg.locator('#repeatSelect option').first.text_content()
    print(f"{'OK    ' if ok else 'FEHLER'} Lampe mit Hochformat-Foto: {n}× ringsum, Ø {d} × {h} mm")
    if not ok: fails.append('Lampe/Hochformat: nicht ganz zu sehen')
    if out: pg.screenshot(path=os.path.join(out, 'foto_lampe_hochformat.png'))
    pg.evaluate("() => { window.__prev = window.__litho.model; document.querySelectorAll('details').forEach((x) => { x.open = true; }); }")
    pg.select_option('#repeatSelect', '1')
    pg.wait_for_function('() => window.__litho.model !== window.__prev', timeout=90000)
    wait_idle(pg)
    facts = state(pg)['facts']
    ok = 'abgeschnitten' in facts and 'automatisch' in facts and pg.evaluate('() => window.__litho.p.repeats === 1 && !window.__litho.p.repeatAuto')
    print(f"{'OK    ' if ok else 'FEHLER'} Lampe von Hand einmal ringsum: {' '.join(facts.split())[-170:]}")
    if not ok: fails.append('Lampe/Hochformat: Hinweis fehlt')
    pg.select_option('#repeatSelect', '0')
    wait_idle(pg)

    # 3) Leeres Zahlenfeld: alter Wert bleibt
    pg.click('#shapeSeg button[data-v=flach]')
    wait_idle(pg)
    w0 = state(pg)['width']
    pg.fill('input[data-p=width]', '')
    pg.press('input[data-p=width]', 'Enter')
    pg.wait_for_timeout(800)
    st = state(pg)
    shown = pg.input_value('input[data-p=width]')
    ok = st['width'] == w0 and shown != ''
    print(f"{'OK    ' if ok else 'FEHLER'} leeres Breitenfeld: Breite {st['width']} (vorher {w0}), Feld zeigt {shown!r}")
    if not ok: fails.append('leeres Zahlenfeld')
    # zu großer Wert wird auf das Feld-Maximum begrenzt
    pg.fill('input[data-p=width]', '999')
    pg.press('input[data-p=width]', 'Enter')
    pg.wait_for_timeout(800)
    wait_idle(pg)
    st = state(pg)
    ok = st['width'] == 240
    print(f"{'OK    ' if ok else 'FEHLER'} Breite 999 eingegeben -> {st['width']}")
    if not ok: fails.append('Feld-Maximum')

    # 4) Kreis: Höhe folgt der Breite; Höhe ändern ändert die Breite
    pg.evaluate("() => { window.__prev = window.__litho.model; }")
    pg.click('#contourTiles button[data-v=kreis]')
    pg.wait_for_function('() => window.__litho.model !== window.__prev', timeout=90000)
    wait_idle(pg)
    st = state(pg)
    ok1 = abs(st['height'] - st['width'] * 0.85) < 0.11
    pg.fill('input[data-p=height]', '102')
    pg.press('input[data-p=height]', 'Enter')
    pg.wait_for_timeout(900)
    wait_idle(pg)
    st2 = state(pg)
    ok2 = st2['width'] == 120 and abs(st2['height'] - 102) < 0.11
    print(f"{'OK    ' if ok1 and ok2 else 'FEHLER'} Kreis: {st['width']} × {st['height']} -> Höhe 102 eingegeben: {st2['width']} × {st2['height']}")
    if not (ok1 and ok2): fails.append('Kreis-Maße')

    # 5) Einstellungsdatei mit unsinnigen Werten
    bad = {'params': {'shape': 'zylinder', 'diameter': 'abc', 'height': -5, 'holder': 'quatsch', 'name': 12345,
                      'holderColor': 'rot', 'image': {'zoom': 'x', 'panX': 99, 'rotate': 7.4, 'gamma': None}},
           'image': 'http://example.com/x.jpg', 'imageName': None}
    fn = '/tmp/einstellungen_kaputt.json'
    with open(fn, 'w') as f:
        json.dump(bad, f)
    pg.evaluate("() => { window.__prev = window.__litho.model; }")
    pg.set_input_files('#settingsInput', fn)
    pg.wait_for_function('() => window.__litho.model !== window.__prev', timeout=90000)
    wait_idle(pg)
    st = state(pg)
    pv = pg.evaluate('() => window.__litho.p')
    ok = st['shape'] == 'zylinder' and pv['diameter'] == 90 and pv['holder'] == 'lampensockel' and pv['image']['zoom'] == 1 \
        and pv['image']['panX'] == 1 and pv['image']['rotate'] == 3 and pv['image']['gamma'] == 1 and pv['holderColor'] == '#0078BF' and 'Fehler' not in st['facts']
    print(f"{'OK    ' if ok else 'FEHLER'} unsinnige Einstellungsdatei: {st['toast']!r}, Lampe Ø{pv['diameter']}, Halter {pv['holder']}, "
          f"Zoom {pv['image']['zoom']}, Name {pv['name']!r}")
    if not ok: fails.append('Einstellungsdatei')
    if out: pg.screenshot(path=os.path.join(out, 'foto_ende.png'))
    b.close()

errs = [l for l in logs if 'PAGEERROR' in l or ('error' in l and 'WebGL' not in l)]
print('\nKonsole:', len(errs), 'Fehler')
for l in errs[:20]:
    print('  ', l[:300])
print('\n' + ('alle Prüfungen bestanden' if not fails and not errs else f'{len(fails)} Fehler: ' + ' | '.join(fails)))
sys.exit(1 if fails or errs else 0)
