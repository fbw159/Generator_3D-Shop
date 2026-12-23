# Ende-zu-Ende-Test der Stadtkarte in Chrome (Playwright), Standardweg ohne Laserscan-Daten.
# Netzwerk wird nachgebildet: Kartenkacheln -> leeres Bild, Overpass -> Testdaten, Nominatim -> feste Treffer,
# Laserscan-Dienste (basemap.de 3D/DGM5) -> 404: der Generator muss dann wie bisher mit OSM und Terrain Tiles arbeiten.
# Aufruf (im Ordner quellcode, nach node build.mjs <ziel>): python3 stadtkarte/tests/e2e.py [<ziel>]
import json, os, sys, threading, time, zipfile, io, http.server, socketserver, functools, math, re, urllib.parse
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'tmp', 'e2e')
os.makedirs(OUT, exist_ok=True)
FIXTURE = open(os.path.join(HERE, 'fixtures', 'synth_rostock.json'), 'rb').read()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
NOMI = json.dumps([{"lat": "54.0887", "lon": "12.1405", "display_name": "Rostock, Mecklenburg-Vorpommern, Deutschland",
                    "name": "Rostock", "type": "city", "address": {"city": "Rostock", "state": "Mecklenburg-Vorpommern"}}])
# Seit 3.0.2: Standfüße bzw. Ständer in der Produktansicht – aus dem Rechenprozess (n), aufgestellt (steht), als Netz in
# der Szene (sichtbar)
FUESSE_3D = """() => { const p = window.__app.preview; const f = p.data.meshes.filter(m => m.view === 'product' && m.key === 'foot');
  return { n: f.length, steht: !!p._stand(), sichtbar: p.meshes.filter(m => f.some(q => q.positions === m.geometry.attributes.position.array)).length }; }"""


def terrarium_tile(z, x, y):
    # künstliches Gelände: Hügel nordwestlich der Mitte und Hang nach Norden (wie tests/synth_dem.mjs)
    n = 2 ** z
    px = x * 256 + np.arange(256) + 0.5
    py = y * 256 + np.arange(256) + 0.5
    lon = px / (256 * n) * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / (256 * n)))))
    LON, LAT = np.meshgrid(lon, lat)
    E = (LON - 12.1405) * 65500
    N = (LAT - 54.0887) * 111200
    h = 5 + 30 * np.exp(-((E + 200) ** 2 + (N - 150) ** 2) / (2 * 350 ** 2)) + 8 * N / 1000
    v = h + 32768
    r = np.floor(v / 256)
    g = np.floor(v) - r * 256
    b = np.floor((v - np.floor(v)) * 256)
    img = np.stack([r, g, b], axis=-1).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(img, 'RGB').save(buf, 'PNG')
    return buf.getvalue()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    port = httpd.server_address[1]
    errors, logs = [], []
    stats = {'overpass': 0, 'tiles': 0, 'nominatim': 0, 'terrain': 0, 'laser404': 0, 'queries': []}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
        page = ctx.new_page()
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: errors.append(str(e)))

        def route(r):
            u = r.request.url
            if 'overpass' in u or 'interpreter' in u:
                stats['overpass'] += 1
                if stats.get('fail', 0) > 0:
                    stats['fail'] -= 1
                    return r.fulfill(status=504, body='busy', headers={'Access-Control-Allow-Origin': '*'})
                body = r.request.post_data or ''
                stats['query'] = body[:300]
                stats['queries'].append(urllib.parse.unquote_plus(body))
                return r.fulfill(status=200, body=FIXTURE, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'nominatim' in u:
                stats['nominatim'] += 1
                return r.fulfill(status=200, body=NOMI, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'elevation-tiles-prod' in u:
                stats['terrain'] += 1
                m = re.search(r'/(\d+)/(\d+)/(\d+)\.png', u)
                return r.fulfill(status=200, body=terrarium_tile(*map(int, m.groups())), headers={'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*'})
            if 'gdz_basemapde_3d' in u:
                stats['laser404'] += 1
                return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
            if 'tile.openstreetmap' in u or 'geodatenzentrum' in u:
                stats['tiles'] += 1
                return r.fulfill(status=200, body=PNG, headers={'Content-Type': 'image/png'})
            if u.startswith(f'http://127.0.0.1:{port}') or u.startswith('blob:') or u.startswith('data:'):
                return r.continue_()
            stats.setdefault('other', []).append(u)
            return r.abort()
        page.route('**/*', route)
        t0 = time.time()
        page.goto(f'http://127.0.0.1:{port}/stadtkarte.html')
        page.wait_for_function('window.__app !== undefined', timeout=30000)
        print('geladen in', round(time.time() - t0, 1), 's')
        page.screenshot(path=f'{OUT}/01_start.png')
        # Suche
        page.fill('#q', 'Rostock')
        page.click('#btn-search')
        page.wait_for_selector('#results li[data-i]', timeout=10000)
        page.click('#results li[data-i="0"]')
        # Einstellungen
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        # Seit 2.5 ist Gelände Standard (wie in der Kundenversion) – die folgenden Schritte prüfen erst die flache Karte
        assert page.evaluate("window.__app.S.params.terrain.enabled") is True and page.is_checked('[data-p="terrain.enabled"]'), 'Gelände nicht standardmäßig an'
        page.click('label.switch:has([data-p="terrain.enabled"])')
        assert page.evaluate("window.__app.S.params.terrain.enabled") is False
        # Seit 2.7 sind Fuß- und Radwege Standard (wie in der Kundenversion), gezeichnet nur bis 1:8.000: beim
        # Standardausschnitt (1,5 km auf 172 mm = 1:8.721) sagt der Hinweis, dass sie entfallen
        assert page.evaluate("window.__app.S.params.include.footways") is True and page.is_checked('[data-p="include.footways"]'), 'Fuß- und Radwege nicht standardmäßig an'
        lod0 = page.inner_text('#lod-info')
        print('Hinweis Standardausschnitt:', lod0)
        assert 'Fuß- und Radwege entfallen (gibt es bis 1:8.000)' in lod0, lod0
        # Seit 3.3 sind Wahrzeichen und Kirchen Standard
        assert page.evaluate("window.__app.S.params.landmarks.enabled") is True and page.is_checked('[data-p="landmarks.enabled"]'), 'Wahrzeichen nicht standardmäßig an'
        page.fill('[data-p="text.bottom"]', '')
        page.click('#btn-coords')
        page.click('label.chip:has([data-p="mount.feet"])')
        assert page.is_checked('[data-p="mount.feet"]')
        # Herz wählen schaltet die Markierung ein (sie steht dann in der Kartenmitte)
        page.click('[data-seg="marker.kind"] button[data-v="heart"]')
        assert page.is_checked('[data-p="marker.enabled"]'), 'Markierung nicht eingeschaltet'
        assert page.evaluate("window.__app.S.params.marker.lat") is None
        page.click('#btn-marker-center')
        # Markierung etwas verschieben (wie Ziehen auf der Karte)
        page.evaluate("""() => { const a = window.__app; a.S.params.marker.lat = 54.0875; a.S.params.marker.lon = 12.1360; }""")
        page.screenshot(path=f'{OUT}/02_einstellungen.png')
        # Erzeugen
        t1 = time.time()
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=240000)
        status = page.inner_text('#status')
        print('Status:', status, '| Dauer', round(time.time() - t1, 1), 's')
        assert not page.evaluate('window.__app.S.built.meta.counts.paths'), 'über 1:8.000 keine Fuß- und Radwege'
        page.wait_for_timeout(800)
        page.screenshot(path=f'{OUT}/03_vorschau_produkt.png')
        f3d = page.evaluate(FUESSE_3D)
        print('3D-Vorschau (Produkt) mit Füßen:', f3d)
        assert f3d['n'] == 2 and f3d['steht'] and f3d['sichtbar'] == 2, f3d
        page.click('#view-seg button[data-view="plates"]')
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/04_vorschau_platten.png')
        page.click('#view-seg button[data-view="product"]')
        page.click('#btn-top')
        page.wait_for_timeout(500)
        page.screenshot(path=f'{OUT}/05_draufsicht.png')
        page.click('.tabs button[data-tab="report"]')
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/06_pruefbericht.png', full_page=True)
        rep_text = page.inner_text('#report')
        rows = page.locator('#wahrzeichen tbody tr').all_inner_texts()
        print('Wahrzeichen im Prüfbericht:', rows)
        assert 'Wahrzeichen auf der Karte' in rep_text and any('Marienkirche' in r and 'aus OpenStreetMap' in r for r in rows), rows
        # Downloads
        with page.expect_download(timeout=180000) as d1:
            page.click('#dl-3mf')
        p3 = f'{OUT}/{d1.value.suggested_filename}'
        d1.value.save_as(p3)
        with page.expect_download(timeout=180000) as d2:
            page.click('#dl-all')
        pz = f'{OUT}/{d2.value.suggested_filename}'
        d2.value.save_as(pz)
        with page.expect_download(timeout=60000) as d3:
            page.click('#btn-save')
        pj = f'{OUT}/{d3.value.suggested_filename}'
        d3.value.save_as(pj)
        print('Downloads:', os.path.basename(p3), os.path.getsize(p3), '|', os.path.basename(pz), os.path.getsize(pz), '|', os.path.basename(pj), os.path.getsize(pj))
        z = zipfile.ZipFile(pz)
        print('ZIP-Inhalt:', [(i.filename, i.file_size) for i in z.infolist()])
        # Auftrag wieder laden (ohne neuen Datenabruf) und erneut erzeugen
        before = stats['overpass']
        page.click('.tabs button[data-tab="map"]')
        page.set_input_files('#file-load', pj)
        page.wait_for_timeout(500)
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        print('Nach Laden des Auftrags neu erzeugt, Overpass-Abrufe:', before, '->', stats['overpass'])
        page.screenshot(path=f'{OUT}/07_nach_laden.png')
        # Auftrag aus Version 3.2 (kennt keine Wahrzeichen): Schalter aus, Modell wie damals; eingeschaltet kommen sie dazu
        alt = json.load(open(pj))
        alt['version'] = '3.2'
        del alt['params']['landmarks']
        pa = f'{OUT}/auftrag_3_2.json'
        json.dump(alt, open(pa, 'w'), ensure_ascii=False)
        page.click('.tabs button[data-tab="map"]')
        page.set_input_files('#file-load', pa)
        page.wait_for_timeout(500)
        assert not page.is_checked('[data-p="landmarks.enabled"]'), 'Auftrag aus 3.2: Wahrzeichen müssen aus sein'
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        assert page.evaluate("window.__app.S.built.meta.landmarks") is None and page.locator('#wahrzeichen').count() == 0, 'Auftrag aus 3.2 mit Wahrzeichen gebaut'
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.click('label.switch:has([data-p="landmarks.enabled"])')
        # Herz genau auf der Marienkirche (seit 3.3.1): steht direkt daneben, der Prüfbericht sagt es
        page.evaluate("() => { const m = window.__app.S.params.marker; m.lat = 54.08955; m.lon = 12.1386; }")
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        lm = page.evaluate("window.__app.S.built.meta.landmarks.map((x) => x.name)")
        print('Auftrag aus 3.2: erst ohne, nach dem Einschalten mit', lm)
        assert 'Marienkirche' in lm
        page.click('.tabs button[data-tab="report"]')
        page.wait_for_timeout(300)
        rep_text, rows = page.inner_text('#report'), page.locator('#wahrzeichen tbody tr').all_inner_texts()
        neben = page.evaluate("window.__app.S.built.meta.beside")
        print('Herz auf der Marienkirche:', neben, [r for r in rows if 'Marienkirche' in r])
        assert neben and neben['move'] and 'Die Markierung hätte ein Wahrzeichen (Marienkirche) verdeckt. Sie steht deshalb direkt daneben' in rep_text, rep_text[:600]
        assert any('Marienkirche' in r and 'Markierung steht daneben' in r for r in rows), rows
        page.screenshot(path=f'{OUT}/07b_herz_neben_wahrzeichen.png', full_page=True)
        # Variante: Bilderrahmen, Kreis
        page.click('.tabs button[data-tab="map"]')
        page.click('[data-seg="frame.mode"] button[data-v="separate"]')
        page.click('#shape-seg button[data-shape="circle"]')
        assert page.inner_text('#feet-label') == 'Ständer zum Hinstellen'
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/08_kreis_bilderrahmen.png')
        f3d = page.evaluate(FUESSE_3D)
        print('3D-Vorschau (Produkt) mit Ständer:', f3d)
        assert f3d['n'] == 1 and f3d['steht'] and f3d['sichtbar'] == 1, f3d
        page.click('#view-seg button[data-view="plates"]')
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/09_kreis_platten.png')
        info = page.evaluate("() => ({ issues: window.__app.S.built.report.issues, warnings: window.__app.S.built.warnings, stand: window.__app.S.built.meta.stand, plates: window.__app.S.built.report.plates.map(p => [p.name, p.material_g, p.swaps]) })")
        print('Kreis/Bilderrahmen:', json.dumps(info, ensure_ascii=False))
        assert info['stand'] == 'cradle' and not info['issues']

        # Fehlerbild aus der Praxis: Herz auf festem Punkt, danach Ausschnitt verschoben
        page.click('.tabs button[data-tab="map"]')
        page.evaluate("""() => { const a = window.__app; a.S.params.marker.lat = 54.0887; a.S.params.marker.lon = 12.1405; a.writeForm(); a.paramsChanged(); }""")
        page.evaluate("""() => { const a = window.__app; a.S.params.center = { lat: 54.1030, lon: 12.1405 }; a.paramsChanged(true, true); }""")
        ml = page.evaluate("window.__app.S.params.marker.lat")
        toast = page.inner_text('#toast')
        print('Markierung nach Verschieben:', ml, '|', toast)
        assert ml is None and 'Kartenmitte' in toast
        page.evaluate("() => { const a = window.__app; a.S.params.center = { lat: 54.0887, lon: 12.1405 }; a.writeForm(); a.paramsChanged(); }")
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=240000)
        mk = page.evaluate("() => ({ pos: window.__app.S.built.meta.marker, warnings: window.__app.S.built.warnings })")
        print('Markierung im Modell:', json.dumps(mk, ensure_ascii=False))
        assert mk['pos'] is not None and not any('Markierung' in w for w in mk['warnings'])

        # Gelände (Höhendaten nachgebildet)
        page.click('.tabs button[data-tab="map"]')
        page.click('label.switch:has([data-p="terrain.enabled"])')
        assert page.is_visible('[data-p="terrain.exaggeration"]')
        page.screenshot(path=f'{OUT}/10_gelaende_einstellungen.png')
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=300000)
        page.wait_for_timeout(800)
        page.screenshot(path=f'{OUT}/11_gelaende_vorschau.png')
        tr = page.evaluate("() => ({ terrain: window.__app.S.built.meta.terrain, issues: window.__app.S.built.report.issues, warnings: window.__app.S.built.warnings, plates: window.__app.S.built.report.plates.map(p => [p.name, p.material_g, p.swaps]) })")
        print('Gelände:', json.dumps(tr, ensure_ascii=False), '| Kacheln', stats['terrain'])
        assert tr['terrain'] and tr['terrain']['levels'] > 0 and not tr['issues']
        page.click('.tabs button[data-tab="report"]')
        page.wait_for_timeout(300)
        assert 'Gelände:' in page.inner_text('#report')
        # Auftrag mit Höhendaten speichern und wieder laden: kein neuer Abruf nötig
        with page.expect_download(timeout=60000) as d4:
            page.click('#btn-save')
        pj2 = f'{OUT}/mit_gelaende.json'
        d4.value.save_as(pj2)
        tiles_before = stats['terrain']
        page.click('.tabs button[data-tab="map"]')
        page.evaluate("() => { window.__app.S.dem = null; }")
        page.set_input_files('#file-load', pj2)
        page.wait_for_timeout(500)
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=300000)
        print('Auftrag mit Gelände geladen, Höhenkacheln:', tiles_before, '->', stats['terrain'])
        assert stats['terrain'] == tiles_before
        page.click('label.switch:has([data-p="terrain.enabled"])')

        # Sehr großer Ausschnitt: gröbere Abfrage, danach wieder fein
        page.click('.tabs button[data-tab="map"]')
        page.click('#shape-seg button[data-shape="square"]')
        page.fill('[data-p="groundWidth"]', '9000')
        page.dispatch_event('[data-p="groundWidth"]', 'input')
        lod = page.inner_text('#lod-info')
        print('Hinweis großer Ausschnitt:', lod)
        q_before = len(stats['queries'])
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=300000)
        qs = stats['queries'][q_before:]
        print('Abfragen großer Ausschnitt:', len(qs), '| enthält building:', any('building' in q for q in qs), '| landuse:', any('landuse' in q for q in qs))
        assert qs and not any('"building"' in q or '[building]' in q for q in qs)
        page.fill('[data-p="groundWidth"]', '1600')
        page.dispatch_event('[data-p="groundWidth"]', 'input')
        q_before = len(stats['queries'])
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=300000)
        print('Danach kleiner Ausschnitt, neue Abfragen:', len(stats['queries']) - q_before)
        assert len(stats['queries']) - q_before == 1
        # 1,2 km (1:6.977): Fuß- und Radwege im Modell, Hinweis ohne „entfallen“, Prüfbericht nennt sie
        page.fill('[data-p="groundWidth"]', '1200')
        page.dispatch_event('[data-p="groundWidth"]', 'input')
        assert 'Fuß- und Radwege' not in page.inner_text('#lod-info')
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig')", timeout=300000)
        wege = page.evaluate("() => ({ paths: window.__app.S.built.meta.counts.paths, ratio: window.__app.S.built.meta.ratio, issues: window.__app.S.built.report.issues.length })")
        page.click('.tabs button[data-tab="report"]')
        rep_txt = page.inner_text('#tab-report')
        print('Fuß- und Radwege bei 1:%d: %d Wege, %d Fehler' % (wege['ratio'], wege['paths'], wege['issues']))
        assert wege['paths'] > 0 and not wege['issues'] and 'Fuß- und Radwege)' in rep_txt, wege
        page.click('.tabs button[data-tab="map"]')

        # Alle Kartenserver überlastet: nach einer Pause neuer Versuch
        stats['fail'] = 3
        n_before = stats['overpass']
        t_retry = time.time()
        page.click('#btn-refetch')
        page.wait_for_function("document.querySelector('#busy-text').textContent.includes('neuer Versuch')", timeout=60000)
        retry_text = page.inner_text('#busy-text')
        page.wait_for_function("!window.__app.S.busy", timeout=300000)
        print('Erneuter Versuch:', retry_text, '|', page.inner_text('#status'), '| Abrufe', stats['overpass'] - n_before, '| Dauer', round(time.time() - t_retry, 1), 's')
        assert stats['overpass'] - n_before == 4 and 'Modell fertig' in page.inner_text('#status')

        # Gespeicherter Stand von vor 2.7 (Fuß- und Radwege aus): bekommt sie einmal eingeschaltet, danach gilt
        # die eigene Wahl
        c2 = br.new_context(viewport={'width': 1400, 'height': 900})
        c2.route('**/*', route)
        c2.add_init_script("try { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('stadtkarte.params', JSON.stringify({ groundWidth: 1100, include: { footways: false } })); localStorage.setItem('stadtkarte.gelaende-standard', '2.5'); localStorage.removeItem('stadtkarte.wege-standard'); } } catch (e) {}")
        p2 = c2.new_page()
        p2.goto(f'http://127.0.0.1:{port}/stadtkarte.html')
        p2.wait_for_function('window.__app !== undefined', timeout=30000)
        st = p2.evaluate("() => ({ on: window.__app.S.params.include.footways, gw: window.__app.S.params.groundWidth, flag: localStorage.getItem('stadtkarte.wege-standard') })")
        assert st == {'on': True, 'gw': 1100, 'flag': '2.7'}, st
        p2.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        p2.click('label.chip:has([data-p="include.footways"])')
        p2.wait_for_timeout(700)
        p2.reload()
        p2.wait_for_function('window.__app !== undefined', timeout=30000)
        st2 = p2.evaluate("() => window.__app.S.params.include.footways")
        print('Gespeicherter Stand von vor 2.7: Fuß- und Radwege einmal an', st, '| danach abgewählt und neu geladen:', st2)
        assert st2 is False
        c2.close()
        br.close()
    httpd.shutdown()
    print('Netzwerk:', {k: v for k, v in stats.items() if k not in ('query', 'queries')})
    print('Overpass-Abfrage (Anfang):', stats.get('query', '')[:160])
    print('Seitenfehler:', errors or 'keine')
    bad = [l for l in logs if l.startswith('error')]
    print('Konsolenfehler:', bad[:10] or 'keine')
    print('Prüfbericht (Anfang):', rep_text[:600].replace('\n', ' | '))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
