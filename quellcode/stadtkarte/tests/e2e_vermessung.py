# Ende-zu-Ende-Test in Chrome (Playwright): Stadtkarte in Österreich mit vermessenen Häusern (seit 3.2).
# Das Netz wird nachgebildet: eine künstliche Altstadt in Innsbruck (altstadt.mjs) als OpenStreetMap-Daten, als
# Laserscan-Dateien des BEV (je 50 × 50 km groß, gelesen werden nur Teilstücke) und als Gelände von Mapterhorn.
#   1. Interne Fassung: Anzeige der Datenquellen, erster Kartenserver defekt (wie private.coffee am 22.12.2026),
#      Modell, Quellenvermerke, Auftragsdatei hin und zurück ohne neuen Abruf, Laserscan aus, großer Ausschnitt
#   2. Kundenversion: Koordinaten eingeben, 3D-Ansicht, Ladeanzeige ohne Dienste, Auftrag abschicken
#   3. BEV nicht erreichbar: Karte entsteht aus OpenStreetMap; keine Höhendienste: flache Karte mit Hinweis (Kundenversion)
# Aufruf (im Ordner quellcode, nach node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde):
#   python3 stadtkarte/tests/e2e_vermessung.py /tmp/kunde /tmp/intern
import array, functools, http.server, json, os, re, shutil, socketserver, struct, subprocess, sys, tempfile, threading, time, zipfile, zlib
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
KUNDE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/kunde')
INTERN = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else '/tmp/intern')
OUT = os.path.join(HERE, 'tmp', 'e2e_vermessung')
os.makedirs(OUT, exist_ok=True)
DATEN = os.path.join(OUT, 'dienste')
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
KAPUTT = '<html><body><strong style="color:#FF0000">Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base</body></html>'
fails = []


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


def bigtiff(raster, x0, y1, n, tx, ty, size=50000, kachel=512):
    """Sehr große GeoTIFF-Datei (BigTIFF, EPSG 3035, 1 m), in der nur die Kacheln mit Daten stehen."""
    across = (size + kachel - 1) // kachel
    ox, oy = x0 - tx, ty + size - y1                    # linke obere Ecke der Daten in der Datei
    tiles = {}
    for r in range(oy // kachel, (oy + n - 1) // kachel + 1):
        for c in range(ox // kachel, (ox + n - 1) // kachel + 1):
            t = array.array('f', [-9999.0]) * (kachel * kachel)
            for y in range(kachel):
                j = r * kachel + y - oy
                if not 0 <= j < n:
                    continue
                a = max(0, ox - c * kachel); b = min(kachel, ox + n - c * kachel)
                if a < b:
                    i = c * kachel + a - ox
                    t[y * kachel + a:y * kachel + b] = raster[j * n + i:j * n + i + b - a]
            tiles[r * across + c] = zlib.compress(t.tobytes(), 6)
    count = across * across
    tags = []                                           # (Nummer, Typ, Anzahl, Bytes)
    def tag(nr, typ, werte, fmt):
        tags.append((nr, typ, len(werte), struct.pack('<' + fmt * len(werte), *werte)))
    tag(256, 4, [size], 'I'); tag(257, 4, [size], 'I'); tag(258, 3, [32], 'H'); tag(259, 3, [8], 'H'); tag(277, 3, [1], 'H'); tag(284, 3, [1], 'H'); tag(317, 3, [1], 'H')
    tag(322, 3, [kachel], 'H'); tag(323, 3, [kachel], 'H'); tag(324, 16, [0] * count, 'Q'); tag(325, 4, [0] * count, 'I'); tag(339, 3, [3], 'H')
    tag(33550, 12, [1.0, 1.0, 0.0], 'd'); tag(33922, 12, [0, 0, 0, tx, ty + size, 0], 'd'); tag(34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3035], 'H')
    tags.append((42113, 2, 6, b'-9999\0'))
    ifd = 16; body = ifd + 8 + len(tags) * 20 + 8
    pos = {}
    for nr, typ, k, b in tags:
        if len(b) > 8:
            pos[nr] = body; body += (len(b) + 7) // 8 * 8
    offs, cnts = [0] * count, [0] * count
    data = b''
    for k in sorted(tiles):
        offs[k] = body + len(data); cnts[k] = len(tiles[k]); data += tiles[k]
    out = bytearray(struct.pack('<2sHHHQ', b'II', 43, 8, 0, ifd) + struct.pack('<Q', len(tags)))
    for nr, typ, k, b in tags:
        if nr == 324: b = struct.pack('<%dQ' % count, *offs)
        if nr == 325: b = struct.pack('<%dI' % count, *cnts)
        out += struct.pack('<HHQ', nr, typ, k) + (struct.pack('<Q', pos[nr]) if nr in pos else b.ljust(8, b'\0'))
    out += struct.pack('<Q', 0)
    for nr, typ, k, b in tags:
        if nr == 324: b = struct.pack('<%dQ' % count, *offs)
        if nr == 325: b = struct.pack('<%dI' % count, *cnts)
        if nr in pos:
            out += b.ljust((len(b) + 7) // 8 * 8, b'\0')
    return bytes(out) + data


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    subprocess.run(['node', os.path.join(HERE, 'altstadt_dienste.mjs'), DATEN, '330'], check=True, stdout=subprocess.DEVNULL)
    info = json.load(open(os.path.join(DATEN, 'dienste.json')))
    lies = lambda n: open(os.path.join(DATEN, n), 'rb').read()
    f32 = lambda n: array.array('f', lies(n))
    TX, TY = info['x0'] // 50000 * 50000, info['y1'] // 50000 * 50000
    BEV = {k: bigtiff(f32(f'{k.lower()}.f32'), info['x0'], info['y1'], info['n'], TX, TY) for k in ('DSM', 'DTM')}
    OSM, INDEX = lies('osm.json'), lies('index.pmtiles')
    root = tempfile.mkdtemp(prefix='verm_e2e_')
    shutil.copytree(KUNDE, os.path.join(root, 'kunde')); shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    leer = lambda: {'coffee': 0, 'overpass': 0, 'bev': 0, 'bev_bytes': 0, 'mh': 0, 'index': 0, 'terrarium': 0, 'other': []}
    st = leer()
    zustand = {'coffee_kaputt': True, 'bev_weg': False, 'hoehen_weg': False}

    def teil(r, data):
        m = re.match(r'bytes=(\d+)-(\d+)', r.request.headers.get('range', ''))
        if not m:
            return r.fulfill(status=200, body=data, headers=CORS)
        a, b = int(m.group(1)), min(int(m.group(2)), len(data) - 1)
        return r.fulfill(status=206, body=data[a:b + 1], headers={**CORS, 'Content-Range': f'bytes {a}-{b}/{len(data)}', 'Accept-Ranges': 'bytes'})

    def route(r):
        u = r.request.url
        if u.startswith(base) or u.startswith('blob:') or u.startswith('data:'):
            return r.continue_()
        if r.request.method == 'OPTIONS':
            return r.fulfill(status=204, headers=CORS)
        if 'overpass.private.coffee' in u:
            st['coffee'] += 1
            if zustand['coffee_kaputt']:
                return r.fulfill(status=200, body=KAPUTT, headers={**CORS, 'Content-Type': 'text/html'})
            return r.fulfill(status=200, body=OSM, headers={**CORS, 'Content-Type': 'application/json'})
        if 'overpass-api.de' in u:
            st['overpass'] += 1
            return r.fulfill(status=200, body=OSM, headers={**CORS, 'Content-Type': 'application/json'})
        m = re.search(r'data\.bev\.gv\.at/download/ALS/(DSM|DTM)/\d+/ALS_\1_CRS3035RES50000mN(\d+)E(\d+)\.tif', u)
        if m:
            st['bev'] += 1
            if zustand['bev_weg']:
                return r.abort()
            if (int(m.group(2)), int(m.group(3))) != (TY, TX):
                return r.fulfill(status=404, body='', headers=CORS)
            h = re.match(r'bytes=(\d+)-(\d+)', r.request.headers.get('range', 'bytes=0-0'))
            st['bev_bytes'] += int(h.group(2)) - int(h.group(1)) + 1
            return teil(r, BEV[m.group(1)])
        if zustand['hoehen_weg'] and ('mapterhorn.com' in u or 'elevation-tiles-prod' in u):
            return r.abort()
        if 'download.mapterhorn.com/coverage-index' in u:
            st['index'] += 1
            return teil(r, INDEX)
        m = re.search(r'tiles\.mapterhorn\.com/(\d+)/(\d+)/(\d+)\.webp', u)
        if m:
            f = os.path.join(DATEN, 'mh_%s_%s_%s.png' % m.groups())
            if not os.path.exists(f):
                return r.fulfill(status=404, body='', headers=CORS)
            st['mh'] += 1
            return r.fulfill(status=200, body=open(f, 'rb').read(), headers={**CORS, 'Content-Type': 'image/webp'})
        if 'elevation-tiles-prod' in u:
            st['terrarium'] += 1
            return r.fulfill(status=404, body='', headers=CORS)
        if 'gdz_basemapde_3d' in u:                       # deutsche Dienste: hier keine Daten
            return r.fulfill(status=404, body='', headers=CORS)
        if 'nominatim.openstreetmap.org/reverse' in u:
            return r.fulfill(status=200, body=json.dumps({'lat': str(info['lat']), 'lon': str(info['lon']), 'name': 'Innsbruck', 'address': {'city': 'Innsbruck', 'state': 'Tirol', 'country': 'Österreich'}}), headers={**CORS, 'Content-Type': 'application/json'})
        if 'tile.openstreetmap' in u or 'geodatenzentrum' in u or 'basemap' in u:
            return r.fulfill(status=200, body=PNG, headers={'Content-Type': 'image/png'})
        st['other'].append(u)
        return r.abort()

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
        ctx.route('**/*', route)
        errors = []
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('intern: ' + str(e)))

        def fertig(p=page, ms=300000):
            p.wait_for_function("/Modell fertig|Fehler/.test(document.querySelector('#status').textContent)", timeout=ms)
            p.wait_for_function('!window.__app.S.busy', timeout=ms)
        META = "() => { const b = window.__app.S.built; return { c: b.meta.counts, s: b.meta.surface, credits: b.meta.credits, dem: b.meta.demLabel, terrain: b.meta.terrain, issues: b.report.issues, warnings: b.warnings, osm: window.__app.S.osm.server }; }"

        # ------------------------------------------------------------ 1. Interne Fassung
        print('Interne Fassung')
        page.goto(f'{base}/intern/stadtkarte.html')
        page.wait_for_function('window.__app !== undefined', timeout=60000)
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        setze = """(p) => { const a = window.__app; Object.assign(a.S.params, { name: 'Innsbruck', center: { lat: p.lat, lon: p.lon }, groundWidth: p.w });
            a.S.params.text.top = 'INNSBRUCK'; a.S.params.text.topManual = true; a.S.params.nameManual = true; a.S.params.terrain.enabled = true; a.writeForm(); a.paramsChanged(true, true); }"""
        page.evaluate(setze, {'lat': info['lat'], 'lon': info['lon'], 'w': 560})
        page.wait_for_function("/Mapterhorn/.test(document.querySelector('#laser-info').textContent)", timeout=30000)
        t = page.inner_text('#laser-info')
        check('Häuser vermessen: Laserscan 1 m (BEV)' in t and 'Geländemodell 1 m aus dem Laserscan (BEV, über Mapterhorn)' in t, f"Schritt 6 nennt BEV für Häuser und Gelände ({t.strip()[:150]!r})")
        page.locator('.field.laser').screenshot(path=f'{OUT}/01_schritt6.png')
        t0 = time.time()
        page.click('#btn-build')
        fertig()
        m = page.evaluate(META)
        print('  ', page.inner_text('#status'), '| Dauer', round(time.time() - t0, 1), 's |', {k: v for k, v in st.items() if k != 'other'})
        check(st['coffee'] == 1 and st['overpass'] == 1 and 'overpass-api.de' in m['osm'], f"private.coffee zuerst, liefert eine Fehlerseite, dann overpass-api.de ({st['coffee']} / {st['overpass']})")
        check(m['c'].get('measured', 0) > 0.97 * m['c']['buildings'] > 800, f"{m['c'].get('measured')} von {m['c']['buildings']} Häusern vermessen")
        check(m['s']['shift']['dx'] == 0 and m['s']['shift']['dy'] == 0 and m['s']['shift']['fit'] > 0.8, f"Laserscan liegt richtig (Übereinstimmung {m['s']['shift']['fit']:.2f}, Versatz {m['s']['shift']['dx']} / {m['s']['shift']['dy']} m)")
        check(not m['issues'], f"Prüfbericht ohne Fehler {m['issues']}")
        check(any(c.startswith('Gebäudehöhen: © BEV') and 'data.bev.gv.at' in c for c in m['credits']) and any('mapterhorn.com' in c and 'Eich- und Vermessungswesen' in c for c in m['credits']), f"Quellenvermerke für Höhen und Gelände {m['credits']}")
        check('BEV' in m['dem'] and m['terrain'] and m['terrain']['levels'] > 4, f"Gelände: {m['dem']}, {m['terrain'] and m['terrain']['levels']} Stufen")
        check(st['bev_bytes'] < 12e6 and st['bev'] < 40, f"Aus den BEV-Dateien gelesen: {st['bev_bytes'] / 1e6:.1f} MB in {st['bev']} Anfragen")
        page.wait_for_timeout(1000)
        page.screenshot(path=f'{OUT}/02_innsbruck.png')
        page.click('.tabs button[data-tab="report"]')
        rep = page.inner_text('#report')
        check('BEV' in rep and ('vermessen' in rep or 'Laserscan' in rep), 'Prüfbericht nennt die Vermessung und die Quelle')
        page.screenshot(path=f'{OUT}/03_pruefbericht.png', full_page=True)
        with page.expect_download(timeout=240000) as d:
            page.click('#dl-all')
        pz = f'{OUT}/{d.value.suggested_filename}'; d.value.save_as(pz)
        z = zipfile.ZipFile(pz); order = json.loads(z.read('auftrag.json')); lm = z.read('LIESMICH.txt').decode('utf-8')
        check('BEV' in lm and 'Mapterhorn' in lm, 'LIESMICH nennt die Quellen')
        check(order.get('laser', {}).get('surface', {}).get('data', {}).get('layers') is not None, f'Auftragsdatei enthält die gemessenen Höhen ({os.path.getsize(pz) / 1e6:.1f} MB)')
        vor = json.dumps(st)
        page.reload()
        page.wait_for_function('window.__app !== undefined', timeout=60000)
        page.set_input_files('#file-load', pz)
        page.wait_for_timeout(1500)
        n0 = {k: st[k] for k in ('coffee', 'overpass', 'bev', 'mh')}
        page.click('#btn-build')
        fertig()
        m2 = page.evaluate(META)
        check({k: st[k] for k in n0} == n0, 'Auftrag geöffnet: Modell ohne neuen Abruf')
        check(abs(m2['c'].get('measured', 0) - m['c']['measured']) <= 3 and not m2['issues'] and m2['dem'] == m['dem'], f"… und dasselbe Ergebnis ({m2['c'].get('measured')} vermessen)")
        # Laserscan aus
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.click('.tabs button[data-tab="map"]')
        page.click('label.switch:has([data-p="laser.enabled"])')
        page.click('#btn-build')
        fertig()
        m3 = page.evaluate(META)
        check(m3['s'] is None and not m3['c'].get('measured') and not any('BEV' in c for c in m3['credits']), 'Laserscan aus: Gebäude wie bisher aus OpenStreetMap, kein Vermerk')
        page.click('label.switch:has([data-p="laser.enabled"])')
        # großer Ausschnitt: Blöcke, keine Vermessung, kein Abruf beim BEV
        b0 = st['bev']
        page.evaluate(setze, {'lat': info['lat'], 'lon': info['lon'], 'w': 3500})
        page.wait_for_function("/Blöcken zusammengefasst/.test(document.querySelector('#laser-info').textContent)", timeout=30000)
        page.wait_for_timeout(1500)
        page.click('#btn-build')
        fertig()
        m4 = page.evaluate(META)
        check(m4['s'] is None and st['bev'] == b0, f"3,5 km: Häuserblöcke aus OpenStreetMap, nichts beim BEV geladen ({st['bev'] - b0})")
        page.close()

        # ------------------------------------------------------------ 2. Kundenversion
        print('Kundenversion')
        st.update(leer()); zustand['coffee_kaputt'] = False
        k = ctx.new_page()
        k.on('pageerror', lambda e: errors.append('kunde: ' + str(e)))
        k.goto(f'{base}/kunde/stadtkarte.html')
        k.wait_for_function('window.__kunde !== undefined', timeout=30000)
        k.wait_for_timeout(500)
        k.fill('#q', f"{info['lat']}, {info['lon']}")
        k.click('#btn-suche')
        k.wait_for_function(f"Math.abs(window.__kunde.S.params.center.lat - {info['lat']}) < 0.001 && window.__kunde.S.params.name === 'Innsbruck'", timeout=8000)
        k.wait_for_timeout(1200)
        k.evaluate("(c) => { const s = window.__kunde.sucher(); s.setSection(c, 560); s._moved(true); }", {'lat': info['lat'], 'lon': info['lon']})
        k.wait_for_timeout(1500)
        breite = k.evaluate('window.__kunde.S.params.groundWidth')
        k.evaluate("""() => { window.__busy = []; const el = document.querySelector('#busy-text');
          new MutationObserver(() => window.__busy.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); }""")
        k.click('#btn-weiter')
        k.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
        texte = sorted(set(k.evaluate('window.__busy')))
        km = k.evaluate("() => { const b = window.__kunde.S.built; return { c: b.meta.counts, credits: b.meta.credits, issues: b.report.issues, s: b.meta.surface, terrain: b.meta.terrain }; }")
        check(st['coffee'] == 1 and st['overpass'] == 0, 'private.coffee antwortet: overpass-api.de wird nicht gefragt')
        check(km['c'].get('measured', 0) > 0.9 * km['c']['buildings'] and not km['issues'], f"{km['c'].get('measured')} von {km['c']['buildings']} Häusern vermessen (Kartenbreite {breite:.0f} m), Prüfung ohne Fehler {km['issues']}")
        verraten = [x for x in texte if re.search(r'overpass|coffee|BEV|Laserscan|Österreich|Mapterhorn|Gebäudehöhen|\bMB\b|\(', x, re.I)]
        check(not verraten and 'Kartendaten laden …' in texte, f'Ladeanzeige nennt keine Dienste und Quellen {verraten[:3]}')
        k.wait_for_timeout(800)
        k.screenshot(path=f'{OUT}/04_kunde_3d.png')
        with k.expect_download(timeout=240000) as d:
            k.click('#btn-weiter')
        zk = f'{OUT}/{d.value.suggested_filename}'; d.value.save_as(zk)
        z = zipfile.ZipFile(zk); lm = z.read('LIESMICH.txt').decode('utf-8')
        check('BEV' in lm and json.loads(z.read('auftrag.json')).get('laser', {}).get('surface') is not None, f'Auftragspaket mit Quellen und Höhen ({os.path.getsize(zk) / 1e6:.1f} MB)')
        k.close()

        # ------------------------------------------------------------ 3. BEV nicht erreichbar
        print('BEV nicht erreichbar')
        st.update(leer()); zustand['bev_weg'] = True
        p3 = ctx.new_page()
        p3.on('pageerror', lambda e: errors.append('intern 3: ' + str(e)))
        p3.goto(f'{base}/intern/stadtkarte.html')
        p3.wait_for_function('window.__app !== undefined', timeout=60000)
        p3.evaluate(setze, {'lat': info['lat'], 'lon': info['lon'], 'w': 560})
        p3.click('#btn-build')
        fertig(p3)
        m5 = p3.evaluate(META)
        check(m5['s'] is None and m5['c']['buildings'] > 800 and not m5['issues'] and 'BEV' in m5['dem'], f"Karte entsteht trotzdem: {m5['c']['buildings']} Gebäude aus OpenStreetMap, Gelände {m5['dem']}")
        p3.close()

        # Kundenversion ohne jeden Höhendienst: flache Karte mit Hinweis, „Noch einmal laden“ holt die Höhen nach
        st.update(leer()); zustand.update(bev_weg=False, hoehen_weg=True)
        k = ctx.new_page()
        k.on('pageerror', lambda e: errors.append('kunde 3: ' + str(e)))
        k.goto(f'{base}/kunde/stadtkarte.html')
        k.wait_for_function('window.__kunde !== undefined', timeout=30000)
        k.wait_for_timeout(500)
        k.fill('#q', f"{info['lat']}, {info['lon']}")
        k.click('#btn-suche')
        k.wait_for_function(f"Math.abs(window.__kunde.S.params.center.lat - {info['lat']}) < 0.001 && window.__kunde.S.params.name === 'Innsbruck'", timeout=8000)
        k.wait_for_timeout(1200)
        k.evaluate("(c) => { const s = window.__kunde.sucher(); s.setSection(c, 560); s._moved(true); }", {'lat': info['lat'], 'lon': info['lon']})
        k.wait_for_timeout(1500)
        k.click('#btn-weiter')
        da = "window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy"
        k.wait_for_function(da, timeout=300000)
        t = k.inner_text('#daten-hinweis')
        flach = k.evaluate('window.__kunde.S.built.meta.terrain')
        intern = k.evaluate('window.__kunde.S.built.notes.intern')
        check(flach is None and t.startswith('Die Höhen waren gerade nicht erreichbar. Die Karte ist deshalb flach.') and 'Noch einmal laden' in t, f'Kundenversion ohne Höhendienste: flache Karte, mit Hinweis ({t[:90]!r})')
        check(len(intern) == 1 and 'Mapterhorn' in intern[0] and 'deshalb flach' in intern[0], f'… für LIESMICH.txt und Prüfbericht mit dem Grund ({intern})')
        zustand['hoehen_weg'] = False
        k.click('#daten-neu')
        k.wait_for_function(f"({da}) && window.__kunde.S.built.meta.terrain", timeout=120000)
        k.wait_for_timeout(500)
        check(k.is_hidden('#daten-hinweis') and st['mh'] > 0 and st['coffee'] == 1, '„Noch einmal laden“: Das Gelände ist da, der Hinweis weg, die Kartendaten nicht neu geladen')
        k.close()
        fremd = [u for u in st['other']]
        br.close()
        check(not errors, f'keine Fehler auf den Seiten {errors[:3]}')
        check(not fremd, f'keine unerwarteten Abrufe {fremd[:3]}')
    httpd.shutdown()
    shutil.rmtree(root, ignore_errors=True)
    print()
    print(f'{len(fails)} Fehler' if fails else 'alles in Ordnung')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
