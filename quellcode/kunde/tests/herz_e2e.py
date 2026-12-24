# Stadtkarte in Herzform (seit 3.13) in Chrome (Playwright), Netz nachgebildet wie in kunde_e2e.py:
#   Kundenversion
#   1. Herz wählen: Größen, Ständer statt Füße, Felder „Links“ und „Rechts“, rechts von selbst die Koordinaten
#   2. Die Koordinaten wandern mit der Karte, bis dort jemand etwas einträgt; geleert kommen sie zurück; ohne Text
#      links bleibt das Herz ohne Schrift; andere Formen bekommen nichts von selbst
#   3. Sucher: Schrift auf den beiden Bögen im Rahmen, gleich hoch, Größe wie im Modell
#   4. Markierung in der Kerbe oder neben der Spitze liegt außerhalb und springt in die Mitte zurück
#   5. 3D-Ansicht im Ständer, Zusammenfassung, Auftrag
#   6. Handy: fünf Formen nebeneinander, nichts abgeschnitten, kein seitliches Scrollen
#   Interne Fassung
#   7. Auftrag öffnen: dasselbe Herz, dieselben Texte; Bilderrahmen und Ausblenden der Ecken; gespeicherter Stand
# Aufruf (im Ordner quellcode):
#   node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
#   python3 kunde/tests/herz_e2e.py /tmp/kunde /tmp/intern
import json, os, re, shutil, sys, tempfile, zipfile
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kunde_e2e as K

OUT, check = K.OUT, K.check

# Schrift im Sucher: je Text die Mitten der Zeichen (halbe Versalhöhe) in mm um die Herzmitte, Versalhöhe in mm
SCHRIFT = """() => {
  const s = window.__kunde.sucher(), L = s.L, ratio = { 'fira-xb': 0.695, archivo: 0.688, pacifico: 0.84 }[s.p.text.font];
  return ['top', 'bottom'].map((k) => {
    const t = s.texts[k], n = t.getNumberOfChars(), cap = parseFloat(t.getAttribute('font-size')) * ratio / L.s;
    const z = [];
    for (let i = 0; i < n; i++) {
      const a = t.getStartPositionOfChar(i), b = t.getEndPositionOfChar(i), w = t.getRotationOfChar(i) * Math.PI / 180;
      const x = (a.x + b.x) / 2 + Math.sin(w) * cap / 2 * L.s, y = (a.y + b.y) / 2 - Math.cos(w) * cap / 2 * L.s;
      z.push([(x - L.cx) / L.s, (L.cy - y) / L.s]);
    }
    return { text: t.textContent, cap: n ? cap : 0, z };
  });
}"""


def main():
    root = tempfile.mkdtemp(prefix='herz_e2e_')
    shutil.copytree(K.KUNDE, os.path.join(root, 'kunde'))
    shutil.copytree(K.INTERN, os.path.join(root, 'intern'))
    httpd = K.serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    errors, fremd = [], []

    def route(r):
        u = r.request.url
        cors = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}
        if 'overpass' in u or 'interpreter' in u:
            return r.fulfill(status=200, body=K.FIXTURE, headers=cors)
        if 'nominatim' in u:
            return r.fulfill(status=200, body=K.NOMI, headers=cors)
        if 'gdz_basemapde_3d' in u:
            return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
        m = re.search(r'elevation-tiles-prod/terrarium/(\d+)/(\d+)/(\d+)\.png', u)
        if m:
            return r.fulfill(status=200, body=K.terrarium_tile(*map(int, m.groups())), headers={'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*'})
        if 'tile.openstreetmap' in u or 'geodatenzentrum' in u:
            return r.fulfill(status=200, body=K.TILE, headers={'Content-Type': 'image/png'})
        if u.startswith(base) or u.startswith('blob:') or u.startswith('data:'):
            return r.continue_()
        fremd.append(u)
        return r.abort()

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        ctx.route('**/*', route)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(f'{base}/kunde/stadtkarte.html')
        pg.wait_for_function('window.__kunde !== undefined', timeout=30000)
        pg.wait_for_timeout(600)
        P = lambda: pg.evaluate('window.__kunde.S.params')
        schieben = "(c) => { const k = window.__kunde, s = k.sucher(); s.setSection(c, k.S.params.groundWidth); s._moved(true); }"

        # ------------------------------------------------------------ 1. Herz wählen
        unten0 = P()['text']['bottom']
        pg.click('#formen .opt[data-v="heart"]')
        pg.wait_for_timeout(200)
        p = P()
        check(unten0 == '' and p['shape'] == 'heart' and p['text']['bottom'] == "54°05'N 12°08'O" and pg.input_value('#t-unten') == p['text']['bottom'] and not p['text']['bottomManual'],
              f"Herz gewählt: rechts stehen von selbst die Koordinaten ({p['text']['bottom']})")
        check(pg.inner_text('#t-oben-titel') == 'Links' and pg.inner_text('#t-unten-titel') == 'Rechts' and 'Koordinaten' in pg.inner_text('#t-hinweis'), 'Felder heißen „Links“ und „Rechts“, mit Hinweis')
        check('15 cm breit' in pg.inner_text('#groessen') and '18 cm breit' in pg.inner_text('#groessen') and '23 cm breit' in pg.inner_text('#groessen'), f"Größen {pg.inner_text('#groessen')!r}")
        pg.click('#halt .opt[data-v="stehen"]')
        check(pg.inner_text('#stehen-text') == 'Mit Ständer' and pg.inner_text('#fussfarbe-titel') == 'Farbe des Ständers', 'Zum Hinstellen: „Mit Ständer“, Farbe des Ständers')
        pg.click('#groessen .opt[data-v="L"]')
        check(P()['width'] == 230 and P()['height'] == 230, 'Groß: 23 cm breit')
        pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/h01_herz_gestalten.png')

        # ------------------------------------------------------------ 2. Koordinaten von selbst, bis jemand etwas einträgt
        pg.evaluate(schieben, {'lat': 54.10, 'lon': 12.10})
        pg.wait_for_timeout(300)
        check(P()['text']['bottom'] == "54°06'N 12°06'O" and pg.input_value('#t-unten') == "54°06'N 12°06'O", f"Karte verschoben: Koordinaten wandern mit ({P()['text']['bottom']})")
        pg.evaluate("() => { const k = window.__kunde, m = k.S.params.marker; m.enabled = true; m.lat = 54.102; m.lon = 12.109; document.querySelector('#gw').dispatchEvent(new Event('change')); }")
        check(P()['text']['bottom'] == "54°06'N 12°07'O", f"Markierung an eigener Stelle: ihre Koordinaten ({P()['text']['bottom']})")
        pg.evaluate(schieben, {'lat': 54.15, 'lon': 12.20})
        pg.wait_for_timeout(300)
        check(P()['marker']['lat'] is None and P()['text']['bottom'] == "54°09'N 12°12'O" and pg.input_value('#t-unten') == "54°09'N 12°12'O", f"Karte weit weg geschoben: Markierung in der Mitte, Koordinaten auch ({P()['text']['bottom']})")
        pg.click('#t-unten')
        pg.fill('#t-unten', '12.06.2026')
        pg.evaluate(schieben, {'lat': 54.0887, 'lon': 12.1405})
        pg.wait_for_timeout(300)
        check(P()['text']['bottom'] == '12.06.2026' and P()['text']['bottomManual'], 'Eigener Text bleibt beim Verschieben')
        pg.click('#formen .opt[data-v="square"]')
        check(P()['text']['bottom'] == '12.06.2026' and pg.inner_text('#t-unten-titel').startswith('Unten') and pg.inner_text('#t-hinweis') == '', 'Zum Quadrat gewechselt: eigener Text bleibt, Felder heißen wieder oben und unten')
        pg.click('#formen .opt[data-v="heart"]')
        pg.click('#t-unten')
        pg.fill('#t-unten', '')
        s = pg.evaluate(SCHRIFT)
        pg.click('#t-oben')
        pg.wait_for_timeout(150)
        check(s[1]['text'].startswith('54°') and pg.input_value('#t-unten').startswith('54°') and not P()['text']['bottomManual'], 'Feld geleert: die Koordinaten kommen zurück')
        pg.click('#formen .opt[data-v="circle"]')
        check(P()['text']['bottom'] == '' and pg.input_value('#t-unten') == '', 'Kreis: unten steht nichts von selbst')
        pg.click('#formen .opt[data-v="heart"]')
        pg.fill('#t-oben', '')
        pg.wait_for_timeout(150)
        s = pg.evaluate(SCHRIFT)
        check(P()['text']['bottom'] == '' and not s[0]['text'] and not s[1]['text'], 'Links geleert: Herz ganz ohne Schrift')
        pg.fill('#t-oben', 'ANNA & BEN')
        pg.fill('#t-unten', '12.06.2026')

        # ------------------------------------------------------------ 3. Sucher: Schrift auf den Bögen
        a, fw = 230 / 3.6 * 0.8, 14
        r_mitte = 230 / 3.6 - fw / 2
        yc = pg.evaluate("window.__kunde.sucher().L.d.outerH") / 2 - 230 / 3.6
        caps = {}
        for font in ('fira-xb', 'archivo', 'pacifico'):
            pg.click(f'#schriften .opt[data-v="{font}"]')
            pg.wait_for_timeout(200)
            s = pg.evaluate(SCHRIFT)
            ab = [max(abs(((x - sg * a) ** 2 + (y - yc) ** 2) ** 0.5 - r_mitte) for x, y in t['z']) for t, sg in zip(s, (-1, 1))]
            caps[font] = [t['cap'] for t in s]
            links, rechts = [sum(x for x, y in t['z']) / len(t['z']) for t in s]
            check(max(ab) < 0.6 and links < -30 and rechts > 30, f"{font}: Zeichenmitten auf der Mitte des Rahmens ({max(ab):.2f} mm daneben), links und rechts ({links:.0f} / {rechts:.0f} mm), {caps[font][0]:.1f} und {caps[font][1]:.1f} mm hoch")
        pg.click('#schriften .opt[data-v="fira-xb"]')

        # ------------------------------------------------------------ 4. Markierung außerhalb des Herzens
        for name, x, y in (('in der Kerbe', 0, 78), ('links neben der Spitze', -60, -70)):
            pg.evaluate("""([x, y]) => { const k = window.__kunde, s = k.sucher(), L = s.L, ll = s.map.containerPointToLatLng([L.cx + x * L.s, L.cy - y * L.s]);
              k.S.params.marker.enabled = true; s.onMarker(ll, true); }""", [x, y])
            pg.wait_for_timeout(150)
            check(P()['marker']['lat'] is None and 'außerhalb' in pg.inner_text('#toast'), f'Markierung {name}: zurück in die Mitte')
        pg.evaluate("""() => { const k = window.__kunde, s = k.sucher(), L = s.L; s.onMarker(s.map.containerPointToLatLng([L.cx - 45 * L.s, L.cy - 40 * L.s]), true); }""")
        check(P()['marker']['lat'] is not None, 'Markierung im linken Bogen bleibt')
        pg.evaluate("() => { const m = window.__kunde.S.params.marker; m.lat = null; m.lon = null; }")
        pg.evaluate(schieben, {'lat': 54.0887, 'lon': 12.1405})

        # ------------------------------------------------------------ 5. 3D-Ansicht und Auftrag
        pg.click('#btn-weiter')
        pg.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=240000)
        pg.wait_for_timeout(900)
        pg.screenshot(path=f'{OUT}/h02_herz_3d.png')
        b = pg.evaluate('() => ({ issues: window.__kunde.S.built.report.issues, m: window.__kunde.S.built.meta, plates: window.__kunde.S.built.report.plates.map((q) => [q.name, q.primeTower, q.towerGap]) })')
        m = b['m']
        check(not b['issues'] and m['stand'] == 'cradle' and m['keyholes'] == 2 and b['plates'][0][1] and b['plates'][0][2] >= 5, f"Modell ohne Fehler, mit Ständer, zwei Schlüssellöchern und Reinigungsturm ({b['plates']})")
        check(abs(m['text']['top'] / caps['fira-xb'][0] - 1) < 0.04 and abs(m['text']['bottom'] / caps['fira-xb'][1] - 1) < 0.04, f"Schrift im Modell so groß wie im Sucher ({m['text']['top']:.2f} / {m['text']['bottom']:.2f} mm)")
        st = pg.evaluate(K.FUESSE_3D)
        check(st['n'] == 1 and st['steht'] and st['sichtbar'] == 1, f'3D-Ansicht zeigt das Herz im Ständer ({json.dumps(st)})')
        z = pg.inner_text('#zusammenfassung')
        check('Herz, 23 cm breit' in z and 'mit Ständer' in z and 'links „ANNA & BEN“, rechts „12.06.2026“' in z, 'Zusammenfassung: Herz, Ständer, Texte links und rechts')
        with pg.expect_download(timeout=120000) as d:
            pg.click('#btn-weiter')
        paket = os.path.join(root, 'auftrag.zip')
        d.value.save_as(paket)
        with zipfile.ZipFile(paket) as zf:
            j = json.loads(zf.read('auftrag.json'))
            lies = zf.read('LIESMICH.txt').decode('utf8')
        check(j['params']['shape'] == 'heart' and j['params']['text']['bottom'] == '12.06.2026' and 'Ständer' in lies and 'Herz' in lies, 'Auftrag: Herzform, Texte, Ständer in LIESMICH.txt')

        # ------------------------------------------------------------ 6. Handy
        for w, h in ((390, 844), (360, 740), (320, 640), (768, 1024)):
            c = br.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2)
            c.route('**/*', route)
            hp = c.new_page()
            hp.on('pageerror', lambda e: errors.append(str(e)))
            hp.goto(f'{base}/kunde/stadtkarte.html')
            hp.wait_for_function('window.__kunde !== undefined', timeout=30000)
            hp.wait_for_timeout(400)
            hp.tap('#formen .opt[data-v="heart"]')
            hp.wait_for_timeout(300)
            zu_breit = hp.evaluate("""() => [...document.querySelectorAll('#formen .opt')].filter((b) => {
              const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width > b.clientWidth + 0.5; }).map((b) => b.textContent)""")
            check(not zu_breit and hp.evaluate("document.querySelectorAll('#formen .opt').length") == 5, f'{w} × {h}: fünf Formen, keine Beschriftung ragt heraus {zu_breit}')
            K.pruefe_layout(hp, f'{w} × {h} mit Herz')
            hp.screenshot(path=f'{OUT}/h03_handy_{w}.png')
            hp.evaluate("document.querySelector('#formen').scrollIntoView({ block: 'center' })")
            hp.wait_for_timeout(200)
            hp.screenshot(path=f'{OUT}/h03_handy_{w}_formen.png')
            c.close()

        # ------------------------------------------------------------ 7. Interne Fassung
        ip = ctx.new_page()
        ip.on('pageerror', lambda e: errors.append(str(e)))
        ip.goto(f'{base}/intern/stadtkarte.html')
        ip.wait_for_function('window.__app !== undefined', timeout=30000)
        ip.set_input_files('#auftraglink-datei', paket)
        ip.wait_for_function("window.__app.S.params.shape === 'heart'", timeout=30000)
        ip.wait_for_timeout(500)
        q = ip.evaluate('window.__app.S.params')
        check(q['text']['top'] == 'ANNA & BEN' and q['text']['bottom'] == '12.06.2026' and q['mount']['feet'] and ip.evaluate("document.querySelector('#shape-seg button.on').textContent") == 'Herz', 'Intern: Auftrag öffnen zeigt das Herz mit seinen Texten')
        sicht = ip.evaluate("""() => ({ ecken: document.querySelector('.has-corner').classList.contains('hidden'), links: document.querySelector('#top-label').textContent, rechts: document.querySelector('#bottom-label').textContent,
          fuss: document.querySelector('#feet-label').textContent, summe: document.querySelector('[data-sum="shape"]').textContent, halt: document.querySelector('#feet-hint').textContent })""")
        check(sicht['ecken'] and sicht['links'] == 'Text links' and sicht['rechts'] == 'Text rechts' and sicht['fuss'] == 'Ständer zum Hinstellen' and 'Herz, 230 × 211 mm' in sicht['summe'], f"Intern: Beschriftung passt zum Herz ({sicht['summe']}, „{sicht['halt'][:40]}…“)")
        ip.screenshot(path=f'{OUT}/h04_intern_herz.png')
        ip.evaluate('window.__app.generate()')
        ip.wait_for_function('window.__app.S.built && !window.__app.S.busy', timeout=240000)
        ip.wait_for_timeout(500)
        im = ip.evaluate('window.__app.S.built.meta')
        check(im['dims'] == m['dims'] and im['text'] == m['text'] and im['heights'] == m['heights'] and im['standFront'] == m['standFront'] and not ip.evaluate('window.__app.S.built.report.issues'),
              f"Intern gerechnet: dasselbe Herz ({im['dims']['outerW']} × {im['dims']['outerH']} mm, Rahmen {im['heights']['frame']} mm)")
        ip.evaluate("window.__app.showTab('report')")
        check('Ständer fürs Herz' in ip.inner_text('#report'), 'Prüfbericht beschreibt den Ständer')
        ip.evaluate("window.__app.showTab('preview')")
        ip.wait_for_timeout(500)
        ip.screenshot(path=f'{OUT}/h05_intern_3d.png')
        # Text rechts von Hand geleert: Koordinaten; Koordinaten-Knopf: genau und fest
        ip.evaluate("""() => { const f = document.querySelector('[data-p="text.bottom"]'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); }""")
        check(ip.evaluate('window.__app.S.params.text.bottom') == "54°05'N 12°08'O" and ip.input_value('[data-p="text.bottom"]') == "54°05'N 12°08'O", 'Intern: Feld geleert, rechts stehen die Koordinaten')
        # Eigener Punkt der Markierung, dann die Karte weggeschoben: Markierung und Koordinaten kommen in die Mitte
        ip.evaluate("() => { const a = window.__app; a.S.params.marker.enabled = true; a.writeForm(); a.mapView.onMarker({ lat: 54.0921, lng: 12.1352 }, true); }")
        eigen = ip.evaluate('window.__app.S.params.text.bottom')
        ip.evaluate("() => { window.__app.mapView.onCenter({ lat: 54.18, lng: 12.09 }, true); }")
        q = ip.evaluate('window.__app.S.params')
        check(eigen == "54°06'N 12°08'O" and q['marker']['lat'] is None and q['text']['bottom'] == "54°11'N 12°05'O" and ip.input_value('[data-p="text.bottom"]') == "54°11'N 12°05'O",
              f"Intern: eigener Punkt {eigen}, nach dem Wegschieben die Kartenmitte ({q['text']['bottom']})")
        # knapp am Rand: Die Oberfläche setzt die Markierung schon zurück, die Koordinaten gehen mit
        ip.evaluate("() => { const a = window.__app, p = a.S.params, g = a.planGeometry(p), ll = g.proj.toLatLon(-g.dims.innerW / 2 + 1.5, 36); a.mapView.onMarker({ lat: ll[0], lng: ll[1] }, true); }")
        q = ip.evaluate('window.__app.S.params')
        check(q['marker']['lat'] is None and q['text']['bottom'] == "54°11'N 12°05'O", f"Intern: Markierung am Rand springt in die Mitte, Koordinaten auch ({q['text']['bottom']})")
        ip.evaluate("() => { window.__app.mapView.onCenter({ lat: 54.0887, lng: 12.1405 }, true); }")
        ip.evaluate("document.querySelector('#btn-coords').click()")
        t = ip.evaluate('window.__app.S.params.text')
        check(t['bottom'] == '54°05\'19"N 12°08\'26"O' and t['bottomManual'], f"Knopf „Koordinaten“: genau und fest ({t['bottom']})")
        # Gespeicherter Stand aus 3.12 (ohne Merker): Text unten bleibt, auch beim Wechsel zum Herz
        c = br.new_context(viewport={'width': 1280, 'height': 800})
        c.route('**/*', route)
        c.add_init_script("try { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('stadtkarte.params', JSON.stringify({ name: 'Rostock', shape: 'circle', text: { top: 'ROSTOCK', bottom: 'Seit 2019' } })); } } catch (e) {}")
        o = c.new_page()
        o.goto(f'{base}/intern/stadtkarte.html')
        o.wait_for_function('window.__app !== undefined', timeout=30000)
        o.evaluate("document.querySelector('#shape-seg [data-shape=\"heart\"]').click()")
        check(o.evaluate('window.__app.S.params.text.bottom') == 'Seit 2019', 'Gespeicherter Stand aus 3.12: Text unten bleibt und steht auf dem Herz rechts')
        c.close()
        br.close()
    httpd.shutdown()
    print('Seitenfehler:', errors or 'keine', '| fremde Adressen:', sorted({re.sub(r'^(https?://[^/]+).*', r'\1', u) for u in fremd})[:6] or 'keine')
    if errors:
        K.fails.append('Seitenfehler')
    print('\n' + ('alle Prüfungen bestanden' if not K.fails else f'{len(K.fails)} Prüfungen fehlgeschlagen: {K.fails}'))
    return 1 if K.fails else 0


if __name__ == '__main__':
    sys.exit(main())
