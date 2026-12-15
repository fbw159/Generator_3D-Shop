# Ende-zu-Ende-Test in Chrome (Playwright): Startseite -> Stadtkarte mit Laserscan.
# Das Netz wird nachgebildet: basemap.de 3D-Gebäude (echte Kacheln vom Campus AUF Rostock) und
# DGM5-Gelände (echte Kacheln), Overpass (echte OSM-Daten des Campus), Kartenkacheln leer.
# Aufruf (im Ordner quellcode, nach node build.mjs <ziel>): python3 stadtkarte/tests/e2e_laserscan.py <ziel>
import functools, gzip, http.server, json, os, re, socketserver, sys, threading, time, zipfile
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures', 'laserscan_campus')
ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'tmp', 'e2e_laserscan')
os.makedirs(OUT, exist_ok=True)
OSM = gzip.open(os.path.join(FIX, 'osm_campus.json.gz')).read()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
D2R = 3.141592653589793 / 180
CONTENT = {
    '10_695_894': [12.0883, 54.0656, 12.0971, 54.073, 0, 14.18],
    '10_695_895': [12.0883, 54.0732, 12.0977, 54.08, 0, 17.87],
    '10_696_895': [12.0972, 54.0729, 12.1063, 54.0806, 0, 21.97],
    '11_1392_1789': [12.0971, 54.0691, 12.1018, 54.073, 0, 11.91],
    '11_1393_1789': [12.1017, 54.0691, 12.1061, 54.073, 0, 4.06],
}
rad = lambda r: [r[0] * D2R, r[1] * D2R, r[2] * D2R, r[3] * D2R, r[4], r[5]]
TILESET = {'asset': {'version': '1.0'}, 'geometricError': 1000, 'root': {
    'transform': [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3941416, 726944.625, 4944959.5, 1],
    'boundingVolume': {'region': rad([5.8, 47.2, 15.1, 55.1, 0, 9000])}, 'geometricError': 1000, 'refine': 'ADD',
    'children': [{'boundingVolume': {'region': rad([12.08, 54.06, 12.11, 54.09, 0, 30])}, 'geometricError': 30, 'content': {'uri': 'lod2_4326_null_data/t_test.json'}}]}}
SUB = {'asset': {'version': '1.0'}, 'geometricError': 30, 'root': {'boundingVolume': {'region': rad([12.08, 54.06, 12.11, 54.09, 0, 30])}, 'geometricError': 30, 'refine': 'ADD',
       'children': [{'boundingVolume': {'region': rad(r)}, 'geometricError': 30, 'content': {'uri': f'content/{k}.glb'}} for k, r in CONTENT.items()]}}
CAMPUS = {'lat': 54.0754494, 'lon': 12.0969399}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    port = httpd.server_address[1]
    stats = {'overpass': 0, 'lod2_json': 0, 'lod2_glb': 0, 'dgm5': 0, 'dgm5_404': 0, 'terrarium': 0, 'other': []}
    errors, logs = [], []
    fails = []
    check = lambda cond, msg: (print(('  ok ' if cond else '  !! ') + msg), None if cond else fails.append(msg))
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
        page = ctx.new_page()
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: errors.append(str(e)))
        cors = {'Access-Control-Allow-Origin': '*'}

        def route(r):
            u = r.request.url
            if u.startswith(f'http://127.0.0.1:{port}') or u.startswith('blob:') or u.startswith('data:'):
                return r.continue_()
            if 'interpreter' in u:
                stats['overpass'] += 1
                return r.fulfill(status=200, body=OSM, headers={'Content-Type': 'application/json', **cors})
            if 'gdz_basemapde_3d_gebaeude' in u:
                if u.endswith('lod2_4326_null.json'):
                    stats['lod2_json'] += 1
                    return r.fulfill(status=200, body=json.dumps(TILESET), headers={'Content-Type': 'application/json', **cors})
                if u.endswith('t_test.json'):
                    stats['lod2_json'] += 1
                    return r.fulfill(status=200, body=json.dumps(SUB), headers={'Content-Type': 'application/json', **cors})
                m = re.search(r'content/([\d_]+)\.glb$', u)
                if m:
                    stats['lod2_glb'] += 1
                    return r.fulfill(status=200, body=gzip.open(os.path.join(FIX, 'basemap_de', m.group(1) + '.glb.gz')).read(), headers={'Content-Type': 'model/gltf-binary', **cors})
                return r.fulfill(status=404, body='', headers=cors)
            m = re.search(r'dgm5_rgb_tiles/(\d+)/(\d+)/(\d+)\.png', u)
            if m:
                f = os.path.join(FIX, 'dgm5', '_'.join(m.groups()) + '.webp')
                if os.path.exists(f):
                    stats['dgm5'] += 1
                    return r.fulfill(status=200, body=open(f, 'rb').read(), headers={'Content-Type': 'image/png', **cors})
                stats['dgm5_404'] += 1
                return r.fulfill(status=404, body='', headers=cors)
            if 'elevation-tiles-prod' in u:
                stats['terrarium'] += 1
                return r.fulfill(status=404, body='', headers=cors)
            if 'tile.openstreetmap' in u or 'geodatenzentrum' in u or 'basemap' in u:
                return r.fulfill(status=200, body=PNG, headers={'Content-Type': 'image/png'})
            stats['other'].append(u)
            return r.abort()
        page.route('**/*', route)

        # 1. Startseite
        page.goto(f'http://127.0.0.1:{port}/index.html')
        page.wait_for_selector('#go-stadtkarte')
        page.screenshot(path=f'{OUT}/01_startseite.png')
        check(page.get_attribute('#go-lithophanie', 'href') == 'lithophanie.html' and page.get_attribute('#go-stadtkarte', 'href') == 'stadtkarte.html', 'Startseite verlinkt beide Generatoren')
        # 2. Lithophanie öffnen und über „Start“ zurück
        page.click('#go-lithophanie')
        page.wait_for_selector('#heimlink', timeout=30000)
        page.wait_for_timeout(1500)
        page.screenshot(path=f'{OUT}/02_lithophanie.png')
        check('lithophanie.html' in page.url and page.is_visible('#heimlink'), 'Lithophanie-Generator lädt, Rücksprung sichtbar')
        page.click('#heimlink')
        page.wait_for_selector('#go-stadtkarte')
        check(page.url.endswith('/index.html'), 'zurück auf der Startseite')
        # 3. Stadtkarte
        page.click('#go-stadtkarte')
        page.wait_for_function('window.__app !== undefined', timeout=60000)
        check(page.is_visible('#heimlink'), 'Stadtkarte: Rücksprung zur Startseite sichtbar')
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.evaluate("""(c) => { const a = window.__app; Object.assign(a.S.params, { name: 'Campus AUF', center: c, groundWidth: 665 });
            a.S.params.text.top = 'CAMPUS AUF'; a.S.params.text.bottom = 'Justus-von-Liebig-Weg'; a.S.params.terrain.enabled = true;
            a.writeForm(); a.paramsChanged(true, true); }""", CAMPUS)
        check(page.is_checked('[data-p="laser.enabled"]'), 'Laserscan ist eingeschaltet (Standard)')
        page.wait_for_function("document.querySelector('#laser-info').textContent.includes('3D-Gebäude:')", timeout=30000)
        info = page.inner_text('#laser-info')
        print('     Verfügbarkeit:', info.replace('\n', ' | '))
        check('basemap.de' in info and 'DGM5' in info, 'Verfügbarkeit zeigt basemap.de-Gebäude und DGM5')
        page.locator('.field.laser').screenshot(path=f'{OUT}/03_laserscan_schritt6.png')
        # 4. Erzeugen
        t1 = time.time()
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=300000)
        print('     Status:', page.inner_text('#status'), '| Dauer', round(time.time() - t1, 1), 's')
        page.wait_for_timeout(1200)
        page.screenshot(path=f'{OUT}/04_vorschau_produkt.png')
        page.click('#btn-top')
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/05_draufsicht.png')
        meta = page.evaluate("() => { const b = window.__app.S.built; return { lod2: b.meta.lod2, counts: b.meta.counts, credits: b.meta.credits, demSource: b.meta.demSource, demLabel: b.meta.demLabel, terrain: b.meta.terrain, issues: b.report.issues, warnings: b.warnings, plates: b.report.plates.map(p => [p.name, p.material_g, p.swaps]) }; }")
        print('     Ergebnis:', json.dumps({k: meta[k] for k in ('counts', 'demSource', 'terrain', 'plates', 'credits')}, ensure_ascii=False))
        check(meta['lod2'] is not None and 380 <= meta['counts']['lod2'] <= 395, f"{meta['counts'].get('lod2')} amtliche 3D-Gebäude")
        check(50 <= meta['counts'].get('buildingsOsm', 0) <= 62, f"{meta['counts'].get('buildingsOsm')} Gebäude aus OSM ergänzt")
        check(meta['demSource'] == 'basemap-de-dgm5' and meta['terrain'] and meta['terrain']['levels'] > 3, f"Gelände aus {meta['demSource']}, {meta['terrain'] and meta['terrain']['levels']} Stufen")
        check(not meta['issues'], 'Prüfbericht ohne Fehler ' + '; '.join(meta['issues']))
        if meta['warnings']: print('     Hinweise:', ' | '.join(meta['warnings']))
        check(any('GeoBasis-DE / BKG' in c for c in meta['credits']), 'Quellenvermerk basemap.de')
        page.click('.tabs button[data-tab="report"]')
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/06_pruefbericht.png', full_page=True)
        rep = page.inner_text('#report')
        check('Amtliche 3D-Gebäude' in rep and 'GeoBasis-DE' in rep, 'Prüfbericht nennt amtliche Gebäude und Quelle')
        # 5. Downloads
        with page.expect_download(timeout=240000) as d2:
            page.click('#dl-all')
        pz = f'{OUT}/{d2.value.suggested_filename}'
        d2.value.save_as(pz)
        z = zipfile.ZipFile(pz)
        order = json.loads(z.read('auftrag.json'))
        readme = z.read('LIESMICH.txt').decode('utf-8')
        check(order.get('laser') and order['laser'].get('lod2') and order['laser'].get('dem'), 'Auftragsdatei enthält Laserscan-Gebäude und -Gelände')
        check('GeoBasis-DE' in readme, 'LIESMICH nennt die Quelle')
        with page.expect_download(timeout=60000) as d3:
            page.click('#btn-save')
        pj = f'{OUT}/auftrag_campus.json'
        d3.value.save_as(pj)
        print('     Auftrag', round(os.path.getsize(pj) / 1e6, 2), 'MB, ZIP', round(os.path.getsize(pz) / 1e6, 2), 'MB')
        # 6. Auftrag neu laden: kein neuer Abruf
        before = dict(stats)
        page.reload()
        page.wait_for_function('window.__app !== undefined', timeout=60000)
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.set_input_files('#file-load', pj)
        page.wait_for_timeout(800)
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=300000)
        m2 = page.evaluate("() => ({ c: window.__app.S.built.meta.counts, d: window.__app.S.built.meta.demSource })")
        check(stats['lod2_glb'] == before['lod2_glb'] and stats['dgm5'] == before['dgm5'] and stats['overpass'] == before['overpass'], f"Auftrag geladen: keine neuen Abrufe (Kacheln {before['lod2_glb']} -> {stats['lod2_glb']})")
        check(m2['c'].get('lod2') == meta['counts']['lod2'] and m2['d'] == meta['demSource'], 'gleiches Ergebnis aus dem Auftrag')
        # 7. Laserscan aus: wie bisher
        page.click('.tabs button[data-tab="map"]')
        page.click('label.switch:has([data-p="laser.enabled"])')
        check(not page.is_checked('[data-p="laser.enabled"]'), 'Laserscan ausgeschaltet')
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=300000)
        m3 = page.evaluate("() => ({ lod2: window.__app.S.built.meta.lod2, c: window.__app.S.built.meta.counts, d: window.__app.S.built.meta.demSource, credits: window.__app.S.built.meta.credits })")
        check(m3['lod2'] is None and m3['c']['buildings'] > 400, f"ohne Laserscan: {m3['c']['buildings']} OSM-Gebäude")
        check(m3['d'] == 'terrain-tiles' or m3['d'] is None, f"ohne Laserscan: Gelände aus {m3['d']}")
        page.wait_for_timeout(800)
        page.click('.tabs button[data-tab="preview"]')
        page.click('#btn-persp')
        page.wait_for_timeout(800)
        page.screenshot(path=f'{OUT}/07_ohne_laserscan.png')
        br.close()
    httpd.shutdown()
    print('Netz:', {k: (v if k != 'other' else v[:5]) for k, v in stats.items()})
    print('Seitenfehler:', errors or 'keine')
    bad = [l for l in logs if l.startswith('error')]
    print('Konsolenfehler:', bad[:8] or 'keine')
    if errors:
        fails.append('Seitenfehler')
    print('\n' + (f'{len(fails)} Prüfung(en) fehlgeschlagen: {fails}' if fails else 'Ende-zu-Ende-Test Laserscan in Ordnung'))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
