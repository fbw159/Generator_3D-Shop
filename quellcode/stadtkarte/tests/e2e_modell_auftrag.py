# Browser-Test (Chrome, Playwright) für die Fehler, die am 12.12.2026 behoben wurden:
#   1. Abbrechen während der Berechnung: Downloads werden gesperrt (vorher: Fehler „Cannot read properties of null“)
#   2. Abbrechen während des Kartenabrufs: das vorige Modell bleibt und lässt sich weiter herunterladen
#   3. „Auftrag öffnen“ nach einem erzeugten Modell: altes Modell, Vorschau und Downloads werden verworfen,
#      „Auftrag speichern“ sichert die Einstellungen des geöffneten Auftrags (vorher: die des alten Modells)
#   4. „Auftrag speichern“ sichert die aktuellen Einstellungen, „Alles (.zip)“ die des erzeugten Modells
# Seit 3.5 (Stadtkarte und Topografie):
#   5. Auftrag über die Startseite öffnen: Die Hintergrundkarte zeigt den Ort des Auftrags (vorher: den zuletzt benutzten)
# Netz nachgebildet wie in e2e.py (Overpass -> Testdaten, Kacheln leer, Laserscan-Dienste 404).
# Aufruf (im Ordner quellcode, nach node build.mjs <ziel>): python3 stadtkarte/tests/e2e_modell_auftrag.py <ziel>
import io, json, os, sys, time, zipfile
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import e2e  # noqa: E402  (Testdaten, nachgebildete Dienste, kleiner Webserver)

OUT = os.path.join(HERE, 'tmp', 'modell_auftrag')
os.makedirs(OUT, exist_ok=True)
ok = []
# Lage des Ausschnitts auf der Hintergrundkarte: Abstand der Mitte (Anteil der Kartengröße) und wie viel er davon füllt
KARTE = """() => { const { S, mapView } = window.__app, m = mapView.map, s = m.getSize(), P = (p) => m.latLngToContainerPoint(p);
    const c = P([S.params.center.lat, S.params.center.lon]), b = mapView.inner.getBounds(), a = P(b.getNorthWest()), e = P(b.getSouthEast());
    return { weg: Math.max(Math.abs(c.x / s.x - 0.5), Math.abs(c.y / s.y - 0.5)), voll: Math.max((e.x - a.x) / s.x, (e.y - a.y) / s.y), mitte: m.getCenter(), zoom: m.getZoom() }; }"""


def check(cond, text):
    print(('  ok  ' if cond else '  FEHLER  ') + text)
    ok.append(bool(cond))


def main():
    httpd = e2e.serve()
    port = httpd.server_address[1]
    errors, logs = [], []
    held = {'on': False, 'routes': []}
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
                if held['on']:                      # Antwort zurückhalten (Abbruch während des Abrufs)
                    held['routes'].append(r)
                    return
                return r.fulfill(status=200, body=e2e.FIXTURE, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'nominatim' in u:
                return r.fulfill(status=200, body=e2e.NOMI, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
            if 'tile.openstreetmap' in u or ('geodatenzentrum' in u and 'gdz_basemapde_3d' not in u):
                return r.fulfill(status=200, body=e2e.PNG, headers={'Content-Type': 'image/png'})
            if u.startswith(f'http://127.0.0.1:{port}') or u.startswith('blob:') or u.startswith('data:'):
                return r.continue_()
            return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
        page.route('**/*', route)
        page.goto(f'http://127.0.0.1:{port}/stadtkarte.html')
        page.wait_for_function('window.__app !== undefined', timeout=30000)
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.fill('#q', 'Rostock')
        page.click('#btn-search')
        page.wait_for_selector('#results li[data-i]', timeout=10000)
        page.click('#results li[data-i="0"]')
        dl_state = "[...document.querySelectorAll('#downloads button')].map(b => !b.disabled)"

        def build():
            page.click('#btn-build')
            page.wait_for_function('window.__app.S.built && !window.__app.S.busy', timeout=120000)

        print('1. Abbrechen während der Berechnung')
        build()
        check(all(page.evaluate(dl_state)), 'nach dem Erzeugen sind die Downloads frei')
        page.click('#btn-build')
        page.wait_for_function("/Rechenkern|Gebäude|Straßen|Netze|Gelände|Wasser|Platte/.test(document.querySelector('#busy-text').textContent)", timeout=30000)
        page.click('#busy-cancel')
        time.sleep(0.5)
        check(not any(page.evaluate(dl_state)), 'Downloads gesperrt (das alte Modell ist mit dem Rechenprozess beendet)')
        check('Abgebrochen' in page.inner_text('#status'), 'Status: ' + page.inner_text('#status'))
        check(not page.evaluate('window.__app.S.busy') and page.is_enabled('#btn-build'), '„Modell erzeugen“ wieder bereit')

        print('2. Abbrechen während des Kartenabrufs')
        build()
        page.evaluate("document.querySelector('[data-p=\"groundWidth\"]').value = '3000'; window.__app.paramsChanged(true, true)")
        held['on'] = True
        page.click('#btn-build')
        page.wait_for_function("/Kartendaten laden/.test(document.querySelector('#busy-text').textContent)", timeout=30000)
        page.click('#busy-cancel')
        held['on'] = False
        for r in held['routes']:
            try:
                r.abort()
            except Exception:
                pass
        time.sleep(0.8)
        check(all(page.evaluate(dl_state)), 'voriges Modell bleibt herunterladbar')
        with page.expect_download(timeout=30000) as d:
            page.click('#dl-3mf')
        check(d.value.suggested_filename.endswith('.3mf'), 'Download nach Abbruch: ' + d.value.suggested_filename)
        page.wait_for_function("document.querySelector('#busy').classList.contains('hidden')", timeout=30000)

        print('3. „Auftrag speichern“ und „Alles (.zip)“ nach geänderten Einstellungen')
        page.evaluate("document.querySelector('[data-p=\"groundWidth\"]').value = '1500'; window.__app.paramsChanged(true, true)")
        build()
        page.evaluate("document.querySelector('[data-p=\"text.top\"]').value = 'GEAENDERT'; window.__app.paramsChanged(true, true)")
        with page.expect_download(timeout=10000) as d:
            page.click('#btn-save')
        saved = json.loads(open(d.value.path(), encoding='utf-8').read())
        check(saved['params']['text']['top'] == 'GEAENDERT', 'Auftrag speichern: aktuelle Einstellungen (Text „%s“)' % saved['params']['text']['top'])
        with page.expect_download(timeout=60000) as d:
            page.click('#dl-all')
        z = zipfile.ZipFile(d.value.path())
        aj = json.loads(z.read([n for n in z.namelist() if n.endswith('auftrag.json')][0]))
        check(aj['params']['text']['top'] != 'GEAENDERT', 'Alles (.zip): Einstellungen des erzeugten Modells (Text „%s“)' % aj['params']['text']['top'])
        lies = z.read('LIESMICH.txt').decode('utf-8')
        mz = zipfile.ZipFile(io.BytesIO(z.read([n for n in z.namelist() if n.endswith('.3mf')][0])))
        cfg = mz.read('Metadata/model_settings.config').decode('utf-8')
        n_obj = cfg.count('<object id=')
        check('Drucken:' in lies and 'Arachne' in lies and 'Reinigungsturm' in lies and 'Projekt öffnen' in lies,
              'Alles (.zip): LIESMICH.txt mit Abschnitt „Drucken“ (Arachne, Reinigungsturm)')
        check(n_obj > 0 and cfg.count('key="wall_generator" value="arachne"') == n_obj and cfg.count('key="layer_height" value="0.2"') == n_obj,
              f'Projektdatei: Arachne und 0,20 mm für alle {n_obj} Objekte')
        page.wait_for_function("document.querySelector('#busy').classList.contains('hidden')", timeout=30000)

        print('4. „Auftrag öffnen“ nach einem erzeugten Modell')
        order = json.loads(page.evaluate("""(() => { const S = window.__app.S; return JSON.stringify({ app: 'Stadtkarten-Generator', version: '2',
            params: { ...S.params, name: 'Kundenort', text: { ...S.params.text, top: 'KUNDE' }, groundWidth: 900 },
            osm: { ...S.osm }, auftrag: { nummer: 'SK-261212-TEST', eingang: new Date().toISOString(), kommentar: 'Bitte mit Herz' } }); })()"""))
        p = os.path.join(OUT, 'auftrag_test.json')
        json.dump(order, open(p, 'w', encoding='utf-8'))
        page.set_input_files('#auftraglink-datei', p)
        page.wait_for_function("!document.querySelector('#kunde-box').hidden", timeout=10000)
        check(not any(page.evaluate(dl_state)), 'Downloads gesperrt, bis das Modell des Auftrags erzeugt ist')
        check(not page.evaluate('window.__app.S.built'), 'altes Modell verworfen')
        check('SK-261212-TEST' in page.inner_text('#kunde-box'), 'Kasten zeigt den Auftrag')
        with page.expect_download(timeout=10000) as d:
            page.click('#btn-save')
        saved = json.loads(open(d.value.path(), encoding='utf-8').read())
        check(saved['params']['text']['top'] == 'KUNDE' and saved['params']['groundWidth'] == 900
              and saved.get('auftrag', {}).get('nummer') == 'SK-261212-TEST',
              'Auftrag speichern sichert den geöffneten Auftrag (Text „%s“, %s m)' % (saved['params']['text']['top'], saved['params']['groundWidth']))
        build()
        check(all(page.evaluate(dl_state)) and page.evaluate('window.__app.S.builtParams.text.top') == 'KUNDE', 'Modell des Auftrags erzeugt, Downloads frei')

        print('5. Auftrag über die Startseite: Die Karte zeigt den Ort des Auftrags')
        basis = f'http://127.0.0.1:{port}'
        for seite, app, zuletzt, ort in [
                ('stadtkarte', 'Stadtkarten-Generator', {'center': {'lat': 54.0887, 'lon': 12.1405}, 'groundWidth': 1500}, {'center': {'lat': 53.5503, 'lon': 9.992}, 'groundWidth': 2000}),
                ('topografie', 'Topografie-Generator', {'center': {'lat': 47.42, 'lon': 10.99}, 'groundWidth': 12000}, {'center': {'lat': 46.378, 'lon': 13.837}, 'groundWidth': 8000})]:
            page.goto(f'{basis}/{seite}.html')
            page.wait_for_function('window.__app !== undefined', timeout=30000)
            std = page.evaluate('window.__app.S.params')
            page.evaluate('([k, v]) => localStorage.setItem(k, v)', [f'{seite}.params', json.dumps({**std, **zuletzt})])
            p = os.path.join(OUT, f'auftrag_{seite}.json')
            json.dump({'app': app, 'version': '3.4', 'params': {**std, **ort, 'name': 'Auftragsort'}}, open(p, 'w', encoding='utf-8'))
            page.goto(f'{basis}/index.html')
            with page.expect_navigation(timeout=30000):
                page.set_input_files('#auftrag-datei', p)
            page.wait_for_function("window.__app !== undefined && window.__app.S.params.name === 'Auftragsort'", timeout=30000)
            page.wait_for_timeout(900)
            k = page.evaluate(KARTE)
            check(k['weg'] < 0.03 and 0.3 < k['voll'] <= 1, f"{seite}: Mitte der Karte bei {k['mitte']['lat']:.3f}, {k['mitte']['lng']:.3f} (Auftrag {ort['center']['lat']}, {ort['center']['lon']}), Ausschnitt füllt {100 * k['voll']:.0f} %")
            page.screenshot(path=f'{OUT}/5_{seite}.png')
            # neu geladen ohne Auftrag: der zuletzt benutzte Ort
            page.goto(f'{basis}/{seite}.html')
            page.wait_for_function('window.__app !== undefined', timeout=30000)
            page.wait_for_timeout(600)
            k = page.evaluate(KARTE)
            check(k['weg'] < 0.03 and 0.3 < k['voll'] <= 1, f"{seite}: ohne Auftrag steht die Karte auf dem gespeicherten Ausschnitt ({k['mitte']['lat']:.3f}, {k['mitte']['lng']:.3f}, füllt {100 * k['voll']:.0f} %)")
        br.close()
    httpd.shutdown()
    print('Seitenfehler:', errors or 'keine')
    bad = [x for x in logs if x.startswith('error') and '404' not in x]
    print('Konsolenfehler:', bad[:8] or 'keine')
    good = all(ok) and not errors and not bad
    print('\nalle Prüfungen bestanden' if good else '\nFEHLER')
    return 0 if good else 1


if __name__ == '__main__':
    sys.exit(main())
