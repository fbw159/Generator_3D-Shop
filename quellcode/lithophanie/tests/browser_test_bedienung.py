# -*- coding: utf-8 -*-
"""Bedienung im echten Chrome: aufklappbare Bereiche (mit Kurzinfo, Zustand bleibt nach dem Neuladen),
Auswahl der Teelicht-Anzahl für Leuchtsockel, Bogenfuß und Lampe, einklappbare Maße,
Druckeinstellungen (Zeile „Druck“, Innenaufbau, hohe flache Bilder).

Aufruf:  python3 tests/browser_test_bedienung.py dist/Lithophanie_Generator.html
"""
import sys
import time
from playwright.sync_api import sync_playwright

html = sys.argv[1]
logs, fails = [], []


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


def settle(pg):
    t0 = time.time()
    while time.time() - t0 < 60:
        pg.wait_for_timeout(250)
        if pg.evaluate('() => document.getElementById("busy").hidden'):
            break
    pg.wait_for_timeout(500)


def act(pg, fn):
    pg.evaluate('() => { window.__prev = window.__litho.model; }')
    fn()
    t0 = time.time()
    while pg.evaluate('() => window.__litho.model === window.__prev') and time.time() - t0 < 30:
        pg.wait_for_timeout(120)
    settle(pg)


def number(pg, key, value):
    def f():
        pg.fill(f'input[data-p={key}]', str(value))
        pg.press(f'input[data-p={key}]', 'Enter')
    act(pg, f)


def is_open(pg, i):
    return pg.evaluate(f"() => document.getElementById('{i}').open")


def buttons(pg):
    return pg.evaluate("""() => Object.fromEntries([...document.querySelectorAll('#lightCount button')]
        .map(b => [b.dataset.v, {on: b.getAttribute('aria-pressed') === 'true', off: b.disabled}]))""")


def lights(pg):
    return pg.evaluate('() => window.__litho.model.lights.length')


with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome',
                          args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 900})
    pg = ctx.new_page()
    pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
    pg.goto('file://' + html)
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)
    settle(pg)

    # 1) Bereiche: Foto und Form offen, Rest zu; jede Kopfzeile hat eine Kurzinfo
    ids = ['accFoto', 'accForm', 'accHalter', 'accFein', 'accAuftrag']
    states = [is_open(pg, i) for i in ids]
    check(states == [True, True, False, False, False], f'Start: offen {states}')
    sums = [pg.evaluate(f"() => document.getElementById('{i.replace('acc', 'sum')}').textContent") for i in ids]
    check(all(sums), f'Kurzinfos: {sums}')

    # 2) Zustand bleibt nach dem Neuladen
    pg.click('#accForm > summary')
    pg.click('#accHalter > summary')
    pg.wait_for_timeout(300)
    pg.reload()
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)
    settle(pg)
    states = [is_open(pg, i) for i in ids]
    check(states == [True, False, True, False, False], f'nach Neuladen: offen {states}')
    pg.click('#accForm > summary')

    # 3) Leuchtsockel: Auto, dann 2 Teelichter; schmales Bild -> Hinweis zum breiteren Sockel
    act(pg, lambda: pg.check('#holderList input[value=leuchtsockel]'))
    check(pg.is_visible('#lightCount'), 'Teelicht-Auswahl sichtbar beim Leuchtsockel')
    check(buttons(pg)['0']['on'] and 'Automatisch ein Teelicht' in pg.inner_text('#lightHint'), f"Auto: {pg.inner_text('#lightHint')!r}")
    act(pg, lambda: pg.click('#lightCount button[data-v="2"]'))
    head = pg.evaluate("() => document.getElementById('sumHalter').textContent")      # im offenen Bereich ausgeblendet
    check(lights(pg) == 2 and '2 Teelichter' in head, f"2 gewählt: {lights(pg)} Teelichter, Kopf {head!r}")
    number(pg, 'width', 60)
    check(lights(pg) == 2 and 'breiter als das Bild' in pg.inner_text('#lightHint'), f"60 mm breit: {pg.inner_text('#lightHint')!r}")
    act(pg, lambda: pg.check('#holderList input[value=standfuss]'))
    check(not pg.is_visible('#lightCount'), 'Standfuß: keine Teelicht-Auswahl')

    # 4) Bogen: 3 und 4 passen nicht, 2 schon; zu eng -> Hinweis
    act(pg, lambda: pg.click('#shapeSeg button[data-v=bogen]'))
    number(pg, 'width', 120)
    number(pg, 'angle', 100)
    act(pg, lambda: pg.check('#holderList input[value=bogenfuss_licht]'))
    bt = buttons(pg)
    check(bt['3']['off'] and bt['4']['off'] and not bt['1']['off'], f'Bogen 120 mm/100°: 3 und 4 gesperrt ({bt})')
    act(pg, lambda: pg.click('#lightCount button[data-v="2"]'))
    check(lights(pg) == 2, f'Bogen mit 2 Teelichtern: {lights(pg)}')
    number(pg, 'angle', 240)
    number(pg, 'width', 60)
    facts = pg.inner_text('#facts')
    check(lights(pg) == 0 and 'zu eng' in facts and 'zu eng' in pg.inner_text('#lightHint'), f"zu enger Bogen: {lights(pg)} Teelichter, Hinweis {pg.inner_text('#lightHint')!r}")

    # 5) Lampe: Ø 150 mit 3; Ø 90 nur eines (Hinweis), 2 und 4 gesperrt
    act(pg, lambda: pg.click('#shapeSeg button[data-v=zylinder]'))
    number(pg, 'diameter', 150)
    act(pg, lambda: pg.click('#lightCount button[data-v="3"]'))
    check(lights(pg) == 3, f'Lampe Ø 150 mit 3: {lights(pg)}')
    number(pg, 'diameter', 90)
    bt = buttons(pg)
    check(lights(pg) == 1 and 'zu schmal' in pg.inner_text('#facts') and bt['2']['off'] and bt['4']['off'] and bt['3']['on'],
          f"Lampe Ø 90 mit 3 gewählt: {lights(pg)} Teelicht, Knöpfe {bt}")

    # 6) Maße einklappen, bleibt nach dem Neuladen eingeklappt
    pg.click('#factsToggle')
    pg.wait_for_timeout(300)
    short = pg.inner_text('#facts')
    check('ca.' in short and 'Bildfläche' not in short, f'Maße eingeklappt: {short!r}')
    pg.reload()
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)
    settle(pg)
    check('Bildfläche' not in pg.inner_text('#facts'), 'nach Neuladen weiter eingeklappt')
    pg.click('#factsToggle')
    pg.wait_for_timeout(300)
    check('Bildfläche' in pg.inner_text('#facts'), 'wieder ausgeklappt')

    # 7) Druck: Zeile „Druck“ unter den Maßen, Innenaufbau wählbar (bleibt nach dem Neuladen),
    #    hohe flache Bilder: breiterer Rand und langsamer mit der Höhe
    act(pg, lambda: pg.click('#shapeSeg button[data-v=flach]'))
    act(pg, lambda: pg.click('#contourTiles button[data-v=rechteck]'))
    number(pg, 'width', 120)
    number(pg, 'height', 90)
    pg.evaluate("() => { document.getElementById('accFein').open = true; }")
    druck = [l for l in pg.inner_text('#facts').splitlines() if l.startswith('Druck')]
    check(bool(druck) and 'nur Wände' in druck[0] and 'Rand 5 mm' in druck[0], f'Zeile Druck: {druck}')
    act(pg, lambda: pg.select_option('#fillSelect', 'fuellung'))
    druck = [l for l in pg.inner_text('#facts').splitlines() if l.startswith('Druck')]
    kopf = pg.evaluate("() => document.getElementById('sumFein').textContent")
    walls = pg.evaluate("() => window.__litho.model.info.print.settings.wall_loops")
    check(bool(druck) and '2 Wände + Füllung' in druck[0] and kopf.endswith('Füllung') and walls == '2',
          f'Füllung gewählt: {druck}, Kopf {kopf!r}, wall_loops {walls}')
    pg.reload()
    pg.wait_for_function('() => window.__litho && window.__litho.model', timeout=90000)
    settle(pg)
    check(pg.input_value('#fillSelect') == 'fuellung', 'Innenaufbau bleibt nach dem Neuladen')
    act(pg, lambda: pg.select_option('#fillSelect', 'waende'))
    number(pg, 'height', 200)
    pr = pg.evaluate("() => { const p = window.__litho.model.info.print; return { tall: p.tall, slow: p.slowdown, brim: p.brim, walls: p.settings.wall_loops }; }")
    facts = pg.inner_text('#facts')
    check(pr['tall'] and pr['slow'] and pr['brim'] == 8 and pr['walls'] == '5' and 'langsamer' in facts and 'Hohe flache Lithophanie' in facts,
          f'hoch und flach (120 × 200 mm): {pr}')
    b.close()

print('\nKonsole:', len(logs), 'Fehler', logs[:5])
print('alle Prüfungen bestanden' if not fails and not logs else f'{len(fails)} Fehler')
sys.exit(1 if fails or logs else 0)
