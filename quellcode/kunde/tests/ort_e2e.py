# Ort, Überschrift und Ladeanzeige (seit 2.9) – Chrome (Playwright), Netz nachgebildet:
#   Kundenversion
#   1. Adresse wählen: Ort und Überschrift folgen ihr – auch nach dem Neuladen der Seite (bis 2.8 blieb ein
#      früherer Ort wie „Wismar“ stehen, Fehlerbild vom 16.12.2026: Karte in Hamburg, Ort „Wismar“)
#   2. Überschrift von Hand: bleibt bei neuen Adressen und nach dem Neuladen; geleert: wieder automatisch
#   3. Karte von Hand in einen anderen Ort geschoben bzw. Koordinaten eingegeben: Ort aus der Kartenmitte
#      (eine Rückwärtssuche, erst wenn die Karte steht)
#   4. Gespeicherter Stand von 2.8 (Ort „Wismar“, Überschrift „HAMBURG“ von Hand, Karte in Hamburg):
#      Ort wird beim Laden „Hamburg“, die Überschrift bleibt; Zusammenfassung und Auftrag mit „Hamburg“
#   5. Ladeanzeige: beim Laden nur „Kartendaten laden …“ (keine Server, Quellen, MB), ausgelastete
#      Kartenserver werden weiter gemeldet
#   6. Koordinaten eingegeben und sofort „Weiter“: Die Berechnung wartet auf den Ort (bis 3.6 standen in Zusammenfassung
#      und Auftrag „Hamburg“ für eine Karte von Rostock, Fehlerbild vom 23.12.2026)
#   7. Ortsabfrage nicht erreichbar: lieber kein Ort als der falsche, mit Hinweis; zurück in der Gestaltung kommt er von
#      selbst, sobald wieder jemand antwortet; ein gespeicherter Stand behält seinen Ort
#   Interne Fassung
#   8. gespeicherter Stand von 2.8: Ort aus der Kartenmitte, von Hand eingegebener Name und Überschrift bleiben
#   9. „Modell erzeugen“ wartet auf den Ort wie 6; ein Auftrag ohne Überschrift bleibt beim Öffnen ohne
# Aufruf (im Ordner quellcode):
#   node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
#   python3 kunde/tests/ort_e2e.py /tmp/kunde /tmp/intern
import functools, http.server, io, json, os, re, shutil, socketserver, sys, tempfile, threading, time, zipfile
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.abspath(os.path.join(HERE, '..', '..'))
KUNDE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/kunde')
INTERN = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else '/tmp/intern')
OUT = os.path.join(HERE, 'tmp')
os.makedirs(OUT, exist_ok=True)
FIXTURE = open(os.path.join(Q, 'stadtkarte', 'tests', 'fixtures', 'synth_rostock.json'), 'rb').read()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
fails = []

ORTE = {
    'wismar': {'lat': '53.8925', 'lon': '11.4651', 'display_name': 'Wismar, Nordwestmecklenburg, Mecklenburg-Vorpommern, Deutschland',
               'name': 'Wismar', 'type': 'town', 'address': {'town': 'Wismar', 'county': 'Nordwestmecklenburg', 'state': 'Mecklenburg-Vorpommern'}},
    'hamburg': {'lat': '53.6699707', 'lon': '9.9925722', 'display_name': 'Berkenbusch, Langenhorn, Hamburg-Nord, Hamburg, 22417, Deutschland',
                'name': 'Berkenbusch', 'type': 'residential',
                'address': {'road': 'Berkenbusch', 'suburb': 'Langenhorn', 'city_district': 'Hamburg-Nord', 'city': 'Hamburg', 'state': 'Hamburg', 'postcode': '22417'}},
    'rostock': {'lat': '54.0887', 'lon': '12.1405', 'display_name': 'Rostock, Mecklenburg-Vorpommern, Deutschland',
                'name': 'Rostock', 'type': 'city', 'address': {'city': 'Rostock', 'state': 'Mecklenburg-Vorpommern'}},
}


def ort_bei(lat, lon):
    if lat > 53.8 and lon > 11.0 and lon < 11.8:
        return 'wismar'
    if 53.4 < lat < 53.8 and 9.7 < lon < 10.4:
        return 'hamburg'
    return 'rostock'


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def warte(page, js, timeout=8000):
    page.wait_for_function(js, timeout=timeout)


def main():
    root = tempfile.mkdtemp(prefix='ort_e2e_')
    shutil.copytree(KUNDE, os.path.join(root, 'kunde'))
    shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    stats = {'overpass': 0, 'overpass_fail': 0, 'search': 0, 'reverse': [], 'other': []}
    ueberlastet = {'n': 0}   # so viele Overpass-Anfragen hintereinander mit 429 beantworten
    ortsabfrage = {'art': 'da', 'offen': []}   # da, aus (nicht erreichbar), warten (Antwort erst mit beantworten())
    json_h = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}

    def route(r):
        u = r.request.url
        if 'overpass' in u or 'interpreter' in u:
            stats['overpass'] += 1
            if ueberlastet['n'] > 0:
                ueberlastet['n'] -= 1
                stats['overpass_fail'] += 1
                return r.fulfill(status=429, body='rate_limited', headers={'Access-Control-Allow-Origin': '*'})
            return r.fulfill(status=200, body=FIXTURE, headers=json_h)
        if 'nominatim.openstreetmap.org/reverse' in u:
            q = parse_qs(urlparse(u).query)
            lat, lon = float(q['lat'][0]), float(q['lon'][0])
            stats['reverse'].append((round(lat, 4), round(lon, 4)))
            if ortsabfrage['art'] == 'aus':
                return r.fulfill(status=503, body='', headers={'Access-Control-Allow-Origin': '*'})
            o = ORTE[ort_bei(lat, lon)]
            antwort = {'status': 200, 'body': json.dumps({'lat': o['lat'], 'lon': o['lon'], 'name': o['name'], 'address': o['address']}), 'headers': json_h}
            if ortsabfrage['art'] == 'warten':
                ortsabfrage['offen'].append((r, antwort))
                return None
            return r.fulfill(**antwort)
        if 'nominatim.openstreetmap.org/search' in u:
            stats['search'] += 1
            q = parse_qs(urlparse(u).query)['q'][0].lower()
            key = 'wismar' if 'wismar' in q else 'hamburg' if ('hamburg' in q or 'berkenbusch' in q) else 'rostock'
            return r.fulfill(status=200, body=json.dumps([ORTE[key]]), headers=json_h)
        if 'gdz_basemapde_3d' in u or 'elevation-tiles-prod' in u or 'photon.komoot' in u:
            return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
        if 'tile.openstreetmap' in u or 'geodatenzentrum' in u:
            return r.fulfill(status=200, body=PNG, headers={'Content-Type': 'image/png'})
        if u.startswith(base) or u.startswith('blob:') or u.startswith('data:'):
            return r.continue_()
        stats['other'].append(u)
        return r.abort()

    def beantworten():
        ortsabfrage['art'] = 'da'
        for r, antwort in ortsabfrage['offen']:
            r.fulfill(**antwort)
        ortsabfrage['offen'] = []

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        ctx.route('**/*', route)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        P = 'window.__kunde.S.params'

        def suche(q):
            page.fill('#q', q)
            page.click('#btn-suche')
            page.wait_for_selector('#treffer li[data-i]', timeout=10000)
            page.click('#treffer li[data-i="0"]')
            page.wait_for_timeout(300)
            return page.evaluate(P)

        def laden():
            page.goto(f'{base}/kunde/stadtkarte.html')
            page.wait_for_function('window.__kunde !== undefined', timeout=30000)
            page.wait_for_timeout(500)

        # ------------------------------------------------------------ 1. Adresse wählen, auch nach dem Neuladen
        laden()
        n0 = len(stats['reverse'])
        page.wait_for_timeout(1500)
        check(len(stats['reverse']) == n0, 'Neuer Besuch: keine Rückwärtssuche (Rostock ist bekannt)')
        p = suche('Wismar')
        check(p['name'] == 'Wismar' and p['text']['top'] == 'WISMAR' and p['text']['topManual'] is False, f"Wismar gewählt: Ort {p['name']}, Überschrift {p['text']['top']}")
        page.wait_for_timeout(600)   # gespeichert wird nach 400 ms
        laden()
        p = suche('Berkenbusch Hamburg')
        check(p['name'] == 'Hamburg' and p['text']['top'] == 'HAMBURG', f"Nach dem Neuladen Adresse in Hamburg: Ort {p['name']}, Überschrift {p['text']['top']} (bis 2.8: Wismar)")
        check(page.input_value('#t-oben') == 'HAMBURG', 'Feld „Oben“ zeigt HAMBURG')
        check('Hamburg' in page.inner_text('#fuss-wo'), f"Fußzeile nennt Hamburg („{page.inner_text('#fuss-wo')}“)")

        # ------------------------------------------------------------ 2. Überschrift von Hand
        page.fill('#t-oben', 'UNSER ZUHAUSE')
        page.wait_for_timeout(600)
        p = suche('Wismar')
        check(p['name'] == 'Wismar' and p['text']['top'] == 'UNSER ZUHAUSE' and p['text']['topManual'] is True, f"Überschrift von Hand bleibt bei neuer Adresse ({p['text']['top']}), Ort {p['name']}")
        page.wait_for_timeout(600)
        laden()
        p = suche('Berkenbusch Hamburg')
        check(p['name'] == 'Hamburg' and p['text']['top'] == 'UNSER ZUHAUSE', f"… auch nach dem Neuladen ({p['text']['top']}), Ort {p['name']}")
        page.fill('#t-oben', '')
        page.wait_for_timeout(200)
        p = suche('Wismar')
        check(p['text']['top'] == 'WISMAR' and p['text']['topManual'] is False, f"Feld geleert: wieder automatisch ({p['text']['top']})")

        # ------------------------------------------------------------ 3. Karte verschieben, Koordinaten
        n0 = len(stats['reverse'])
        page.evaluate("() => { const k = window.__kunde, s = k.sucher(); s.setSection({ lat: 53.6700, lon: 9.9926 }, k.S.params.groundWidth); s._moved(true); }")
        page.wait_for_timeout(300)
        check(page.evaluate(P)['name'] == 'Wismar', 'Ort ändert sich nicht, solange die Karte noch nicht steht (erst nach 1 s)')
        warte(page, f"{P}.name === 'Hamburg'", 5000)
        p = page.evaluate(P)
        check(p['name'] == 'Hamburg' and p['text']['top'] == 'HAMBURG' and len(stats['reverse']) == n0 + 1, f"Karte nach Hamburg geschoben: Ort {p['name']}, Überschrift {p['text']['top']}, {len(stats['reverse']) - n0} Rückwärtssuche")
        n0 = len(stats['reverse'])
        page.evaluate("() => { const k = window.__kunde, s = k.sucher(); s.setSection({ lat: 53.6730, lon: 9.9950 }, k.S.params.groundWidth); s._moved(true); }")
        page.wait_for_timeout(1600)
        check(len(stats['reverse']) == n0, 'kleine Verschiebung (unter 500 m): keine neue Rückwärtssuche')
        page.fill('#q', '53.8925, 11.4651')
        page.click('#btn-suche')
        warte(page, f"{P}.name === 'Wismar'", 5000)
        p = page.evaluate(P)
        check(p['name'] == 'Wismar' and p['text']['top'] == 'WISMAR', f"Koordinaten eingegeben: Ort {p['name']}, Überschrift {p['text']['top']}")

        # ------------------------------------------------------------ 4. Gespeicherter Stand von 2.8 (Fehlerbild)
        alt = page.evaluate("JSON.parse(localStorage.getItem('kunde.stadtkarte.v1'))")
        alt['params']['name'] = 'Wismar'
        alt['params']['center'] = {'lat': 54.0887, 'lon': 12.1405}   # Testdaten liegen in „Rostock“
        alt['params']['text'] = {'top': 'HAMBURG', 'bottom': 'BERKENBUSCH', 'font': 'fira-xb', 'cap': 0, 'spacing': 0.3}
        alt['params'].pop('nameManual', None)
        alt['params']['groundWidth'] = 1200
        page.evaluate("(s) => localStorage.setItem('kunde.stadtkarte.v1', JSON.stringify(s))", alt)
        n0 = len(stats['reverse'])
        laden()
        p = page.evaluate(P)
        check(p['name'] == 'Wismar' and p['text']['topManual'] is True, f"Stand von 2.8 geladen: Überschrift HAMBURG gilt als von Hand ({p['text']['topManual']})")
        warte(page, f"{P}.name === 'Rostock'", 5000)
        p = page.evaluate(P)
        check(p['name'] == 'Rostock' and p['text']['top'] == 'HAMBURG' and len(stats['reverse']) == n0 + 1, f"… Ort beim Laden aus der Kartenmitte ({p['name']}), Überschrift bleibt ({p['text']['top']})")

        # ------------------------------------------------------------ 5. Ladeanzeige
        page.evaluate("""() => { window.__busy = []; const el = document.querySelector('#busy-text');
          new MutationObserver(() => window.__busy.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); }""")
        ueberlastet['n'] = 3   # beide Server antworten zuerst mit 429, nach der Pause der erste noch einmal
        t0 = time.time()
        page.click('#btn-weiter')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=240000)
        texte = page.evaluate('window.__busy')
        print('  3D-Ansicht nach', round(time.time() - t0, 1), 's; Anzeigen:', sorted(set(texte))[:12])
        i = next((k for k, t in enumerate(texte) if t.startswith('Rechenkern')), len(texte))
        laden_t = [t for t in texte[:i] if t]
        warte_t = [t for t in laden_t if t.startswith('Die Kartenserver sind gerade ausgelastet')]
        check(laden_t and all(t == 'Kartendaten laden …' or re.fullmatch(r'Die Kartenserver sind gerade ausgelastet – neuer Versuch in \d+ s …', t) for t in laden_t),
              f"Beim Laden nur „Kartendaten laden …“ ({sorted(set(laden_t))})")
        check(len(warte_t) >= 3 and stats['overpass_fail'] == 3, f"Ausgelastete Kartenserver werden gemeldet ({len(warte_t)} × „neuer Versuch in … s“)")
        verraten = [t for t in texte if re.search(r'overpass|coffee|mail\.ru|basemap|Laserscan|amtlich|Höhendaten|3D-Gebäude|\bMB\b|\(', t, re.I)]
        check(not verraten, f'Keine Dienste, Quellen oder Datenmengen in der Anzeige {verraten[:3]}')
        summ = page.inner_text('#zusammenfassung')
        check('Rostock (' in summ and 'oben „HAMBURG“' in summ, 'Zusammenfassung: Ort aus der Kartenmitte, Überschrift von Hand')
        page.screenshot(path=f'{OUT}/o01_kunde_3d.png')

        # ------------------------------------------------------------ 6. Koordinaten und sofort „Weiter“
        fertig = "window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy"
        page.click('#btn-zurueck')
        page.fill('#t-oben', '')
        page.fill('#t-unten', '')
        p = suche('Berkenbusch Hamburg')
        check(p['name'] == 'Hamburg' and p['text']['top'] == 'HAMBURG', f"Vorher Hamburg gewählt: Ort {p['name']}, Überschrift {p['text']['top']}")
        ortsabfrage['art'] = 'warten'
        n0 = stats['overpass']
        page.fill('#q', '54.0887, 12.1405')
        page.click('#btn-suche')
        page.click('#btn-weiter')
        page.wait_for_timeout(1500)
        check(page.evaluate('window.__kunde.S.busy') and stats['overpass'] == n0 and len(ortsabfrage['offen']) == 1, 'Koordinaten und sofort „Weiter“: Die Berechnung wartet auf den Ort')
        beantworten()
        page.wait_for_function(fertig, timeout=240000)
        summ = page.inner_text('#zusammenfassung')
        b = page.evaluate('window.__kunde.S.builtParams')
        check('Rostock (54.08870' in summ and 'oben „ROSTOCK“' in summ and 'amburg' not in summ.lower(), f"… Zusammenfassung: {[z for z in summ.splitlines() if '54.08' in z or 'oben' in z]}")
        check(b['name'] == 'Rostock' and b['text']['top'] == 'ROSTOCK' and not page.evaluate('window.__kunde.stale()'), f"… Modell mit Ort {b['name']} und Überschrift {b['text']['top']}, 3D-Ansicht nicht veraltet")

        # ------------------------------------------------------------ 7. Ortsabfrage nicht erreichbar
        page.click('#btn-zurueck')
        suche('Berkenbusch Hamburg')
        ortsabfrage['art'] = 'aus'
        page.fill('#q', '54.0887, 12.1405')
        page.click('#btn-suche')
        warte(page, f"{P}.name === ''", 6000)
        p = page.evaluate(P)
        check(p['text']['top'] == '' and page.input_value('#t-oben') == '' and page.inner_text('#fuss-wo').startswith('Ihr Ort'), f"Ortsabfrage nicht erreichbar: Ort und Überschrift leer statt Hamburg („{page.inner_text('#fuss-wo')}“)")
        check('Überschrift selbst' in page.inner_text('#toast'), f"… mit Hinweis („{page.inner_text('#toast')}“)")
        page.screenshot(path=f'{OUT}/o02_kunde_ort_unbekannt.png')
        page.click('#btn-weiter')
        page.wait_for_function(fertig, timeout=240000)
        summ = page.inner_text('#zusammenfassung')
        check('54.08870, 12.14050' in summ and 'amburg' not in summ.lower() and page.evaluate("window.__kunde.S.builtParams.name") == '', f"… Zusammenfassung nur mit Koordinaten {[z for z in summ.splitlines() if '54.08' in z]}")
        page.screenshot(path=f'{OUT}/o03_kunde_ort_unbekannt_3d.png')
        ortsabfrage['art'] = 'da'
        page.click('#btn-zurueck')
        warte(page, f"{P}.name === 'Rostock'", 6000)
        check(page.input_value('#t-oben') == 'ROSTOCK', 'Zurück in der Gestaltung: Ort und Überschrift kommen, sobald wieder jemand antwortet')
        page.wait_for_timeout(600)
        ortsabfrage['art'] = 'aus'
        n0 = len(stats['reverse'])
        laden()
        page.wait_for_timeout(2500)
        p = page.evaluate(P)
        check(p['name'] == 'Rostock' and p['text']['top'] == 'ROSTOCK' and len(stats['reverse']) > n0, f"Neu geladen ohne Ortsabfrage: Der gespeicherte Ort bleibt ({p['name']})")
        ortsabfrage['art'] = 'da'

        # ------------------------------------------------------------ 8. Interne Fassung
        page.close()   # sonst fragt die Kundenseite im Hintergrund weiter nach dem Ort (Punkt 7) und zählt in Punkt 9 mit
        ip = ctx.new_page()
        ip.on('pageerror', lambda e: errors.append('intern: ' + str(e)))
        ip.goto(f'{base}/intern/stadtkarte.html')
        ip.wait_for_function('window.__app !== undefined', timeout=30000)
        alt_i = {'name': 'Wismar', 'center': {'lat': 53.6699707, 'lon': 9.9925722}, 'text': {'top': 'HAMBURG', 'bottom': 'BERKENBUSCH'}, 'groundWidth': 1360}
        ip.evaluate("(s) => localStorage.setItem('stadtkarte.params', JSON.stringify(s))", alt_i)
        n0 = len(stats['reverse'])
        ip.reload()
        ip.wait_for_function('window.__app !== undefined', timeout=30000)
        ip.wait_for_function("window.__app.S.params.name === 'Hamburg'", timeout=6000)
        name = ip.input_value('[data-p="name"]')
        top = ip.input_value('[data-p="text.top"]')
        check(name == 'Hamburg' and top == 'HAMBURG' and len(stats['reverse']) == n0 + 1, f'Intern, Stand von 2.8: Name des Auftrags {name}, Text oben {top}')
        # Felder stecken in eingeklappten Schritten: wie eine Eingabe von Hand setzen
        tippe = "([sel, v]) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }"
        ip.evaluate(tippe, ['[data-p="name"]', 'Hjördis'])
        ip.evaluate(tippe, ['[data-p="text.top"]', ''])
        ip.fill('#q', 'Wismar')
        ip.click('#btn-search')
        ip.wait_for_selector('#results li[data-i]', timeout=10000)
        ip.click('#results li[data-i="0"]')
        ip.wait_for_timeout(300)
        st = ip.evaluate('window.__app.S.params')
        check(st['name'] == 'Hjördis' and st['nameManual'] is True and st['text']['top'] == 'WISMAR', f"Intern: Name von Hand bleibt ({st['name']}), geleerter Text oben folgt dem Ort ({st['text']['top']})")
        check(ip.input_value('[data-p="text.top"]') == 'WISMAR', 'Intern: Feld „Text oben“ zeigt WISMAR')

        # ------------------------------------------------------------ 9. Interne Fassung: „Modell erzeugen“ wartet auf den Ort
        ip.evaluate(tippe, ['[data-p="name"]', ''])
        ortsabfrage['art'] = 'warten'
        n0 = stats['overpass']
        ip.fill('#q', '54.0887, 12.1405')
        ip.click('#btn-search')
        ip.click('#btn-build')
        ip.wait_for_timeout(1500)
        check(ip.evaluate('window.__app.S.busy') and stats['overpass'] == n0 and len(ortsabfrage['offen']) == 1, 'Intern, Koordinaten und sofort „Modell erzeugen“: Die Berechnung wartet auf den Ort')
        beantworten()
        ip.wait_for_function('window.__app.S.built && !window.__app.S.busy', timeout=240000)
        b = ip.evaluate('window.__app.S.builtParams')
        check(b['name'] == 'Rostock' and b['text']['top'] == 'ROSTOCK', f"… Modell mit Ort {b['name']} und Text oben {b['text']['top']}")
        # Auftrag ohne Ort und Überschrift (Fall 7): Der Name kommt beim Öffnen dazu, der Rahmen bleibt, wie er bestellt wurde
        ip.evaluate("(p) => window.__app.openOrder({ version: '3.7', params: p })", {**b, 'name': '', 'text': {**b['text'], 'top': '', 'topManual': False}})
        ip.wait_for_function("window.__app.S.params.name === 'Rostock'", timeout=6000)
        check(ip.evaluate('window.__app.S.params.text.top') == '' and ip.input_value('[data-p="text.top"]') == '', 'Intern, Auftrag ohne Überschrift: Der Name kommt dazu, der Rahmen bleibt ohne Schrift')

        check(not errors, f'keine Fehler auf den Seiten {errors[:3]}')
        check(not stats['other'], f"keine unerwarteten Abrufe {stats['other'][:3]}")
        print('  Rückwärtssuchen insgesamt:', len(stats['reverse']))
        br.close()
    httpd.shutdown()
    print()
    print(f'{len(fails)} Fehler' if fails else 'alles in Ordnung')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
