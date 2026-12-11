# Ende-zu-Ende-Test der Kundenversion in Chrome (Playwright), Netz nachgebildet wie in stadtkarte/tests/e2e.py:
#   1. Startseite (Rechner und Handy)
#   2. Stadtkarte gestalten (Suche, Form, Größe, Beschriftung, Farben, Herz, Wunsch), 3D-Vorschau, abschicken
#   3. Lithophanie gestalten (Foto, Herz-Umriss, Größe, Leuchtsockel, Farbe, Wunsch), abschicken
#   4. Beide Auftragspakete prüfen (3MF, auftrag.json mit Kundenangaben, vorschau.png, LIESMICH.txt)
#   5. Im internen Generator über „Auftrag öffnen“ laden (Startseite und Kopfzeile), Kundenwunsch sichtbar,
#      Stadtkarte ohne neuen Kartenabruf neu erzeugen
# Aufruf (im Ordner quellcode):
#   node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
#   python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern [bilder-ordner]
import functools, http.server, io, json, os, re, shutil, socketserver, sys, tempfile, threading, time, zipfile
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.abspath(os.path.join(HERE, '..', '..'))
KUNDE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/kunde')
INTERN = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else '/tmp/intern')
BILDER = sys.argv[3] if len(sys.argv) > 3 else None
OUT = os.path.join(HERE, 'tmp')
os.makedirs(OUT, exist_ok=True)
FIXTURE = open(os.path.join(Q, 'stadtkarte', 'tests', 'fixtures', 'synth_rostock.json'), 'rb').read()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                    '1f15c4890000000d49444154789c63f8cfc0f01f0005040201a3c2a4ad0000000049454e44ae426082')
NOMI = json.dumps([{"lat": "54.0887", "lon": "12.1405", "display_name": "Rostock, Mecklenburg-Vorpommern, Deutschland",
                    "name": "Rostock", "type": "city", "address": {"city": "Rostock", "state": "Mecklenburg-Vorpommern"}}])
fails = []


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


def tile_png():
    # helle Kachel mit etwas Struktur, damit der Sucher auf Bildschirmfotos erkennbar ist
    im = Image.new('RGB', (256, 256), (236, 234, 226))
    a = np.array(im)
    a[100:112, :] = (255, 255, 255)
    a[:, 140:150] = (255, 255, 255)
    a[180:256, 0:256] = (170, 211, 223)
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, 'PNG')
    return buf.getvalue()


TILE = tile_png()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root):
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def photo(path):
    im = Image.new('RGB', (1600, 1200), (60, 90, 140))
    a = np.array(im).astype(np.float32)
    yy, xx = np.mgrid[0:1200, 0:1600]
    a[..., 0] += 120 * np.exp(-((xx - 800) ** 2 + (yy - 520) ** 2) / (2 * 260 ** 2))
    a[..., 1] += 100 * np.exp(-((xx - 800) ** 2 + (yy - 520) ** 2) / (2 * 260 ** 2))
    a[900:, :, :] = (30, 40, 60)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, quality=92)


def main():
    root = tempfile.mkdtemp(prefix='kunde_e2e_')
    shutil.copytree(KUNDE, os.path.join(root, 'kunde'))
    shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    stats = {'overpass': 0, 'nominatim': 0, 'tiles': 0, 'laser404': 0, 'other': []}
    errors, logs = [], []
    foto = os.path.join(root, 'urlaub_rostock.jpg')
    photo(foto)

    def route(r):
        u = r.request.url
        if 'overpass' in u or 'interpreter' in u:
            stats['overpass'] += 1
            return r.fulfill(status=200, body=FIXTURE, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
        if 'nominatim' in u:
            stats['nominatim'] += 1
            return r.fulfill(status=200, body=NOMI, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'})
        if 'gdz_basemapde_3d' in u or 'elevation-tiles-prod' in u:
            stats['laser404'] += 1
            return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
        if 'tile.openstreetmap' in u or 'geodatenzentrum' in u:
            stats['tiles'] += 1
            return r.fulfill(status=200, body=TILE, headers={'Content-Type': 'image/png'})
        if u.startswith(base) or u.startswith('blob:') or u.startswith('data:'):
            return r.continue_()
        stats['other'].append(u)
        return r.abort()

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, device_scale_factor=1)
        ctx.route('**/*', route)
        page = ctx.new_page()
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: errors.append(str(e)))

        # ---------------------------------------------------------------- 1. Startseite
        page.goto(f'{base}/kunde/index.html')
        page.wait_for_timeout(400)
        page.screenshot(path=f'{OUT}/k01_start.png')
        check(page.locator('h1').inner_text().startswith('Was dürfen wir'), 'Startseite: Überschrift')

        # ---------------------------------------------------------------- 2. Stadtkarte
        page.goto(f'{base}/kunde/stadtkarte.html')
        page.wait_for_function('window.__kunde !== undefined', timeout=30000)
        page.wait_for_timeout(800)
        page.screenshot(path=f'{OUT}/k02_karte_start.png')
        page.fill('#q', 'Rostock')
        page.click('#btn-suche')
        page.wait_for_selector('#treffer li[data-i]', timeout=10000)
        page.click('#treffer li[data-i="0"]')
        p = page.evaluate('window.__kunde.S.params')
        check(p['text']['top'] == 'ROSTOCK' and p['name'] == 'Rostock', f"Suche übernimmt Ort und Titel ({p['name']}, {p['text']['top']})")
        page.click('#formen .opt[data-v="circle"]')
        page.click('#groessen .opt[data-v="L"]')
        page.click('#halt .opt[data-v="stehen"]')
        page.click('#btn-koord')
        page.click('#schriften .opt[data-v="archivo"]')
        page.click('#farben .opt[data-v="nacht"]')
        page.click('#markierung .opt[data-v="heart"]')
        p = page.evaluate('window.__kunde.S.params')
        check(p['shape'] == 'circle' and p['width'] == 210 and p['mount']['feet'] and p['text']['font'] == 'archivo', 'Form, Größe, Ständer und Schrift gesetzt')
        check(p['text']['bottom'].startswith('54°'), f"Koordinaten unten: {p['text']['bottom']}")
        check(p['marker']['enabled'] and p['marker']['kind'] == 'heart' and p['filaments'][0]['color'] == '#000000', 'Herz und Farben „Nacht“')
        # Karte zoomen und verschieben: Ausschnitt folgt
        gw0 = p['groundWidth']
        page.mouse.move(700, 500)
        page.mouse.wheel(0, -300)
        page.wait_for_timeout(700)
        gw1 = page.evaluate('window.__kunde.S.params.groundWidth')
        check(gw1 < gw0, f'Zoomen verkleinert den Ausschnitt ({gw0} -> {gw1} m)')
        page.mouse.move(600, 450)
        page.mouse.down()
        page.mouse.move(560, 430, steps=6)
        page.mouse.up()
        page.wait_for_timeout(500)
        c = page.evaluate('window.__kunde.S.params.center')
        check(abs(c['lat'] - 54.0887) > 1e-5 or abs(c['lon'] - 12.1405) > 1e-5, f"Verschieben ändert die Mitte ({c['lat']:.5f}, {c['lon']:.5f})")
        # Herz auf einen festen Punkt ziehen
        page.evaluate("() => { const k = window.__kunde; const m = k.S.params.marker; const c = k.S.params.center; m.lat = c.lat + 0.0012; m.lon = c.lon - 0.002; k.sucher().setMarker(m, {marker:'#E4BD68'}); }")
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/k03_karte_gestaltet.png')
        # Gestalten: es gibt noch keinen Knopf zum Abschicken, nur „Weiter zur 3D-Ansicht“
        downloads = []
        page.on('download', lambda d: downloads.append(d.suggested_filename))
        check(page.inner_text('#btn-weiter') == 'Weiter zur 3D-Ansicht' and page.is_hidden('#btn-zurueck'), 'Gestalten: Knopf „Weiter zur 3D-Ansicht“, kein „Auftrag abschicken“')
        check(page.is_hidden('#wunsch'), 'Wunschfeld erst im Schritt „Ansehen“')
        # 3D-Ansicht
        t0 = time.time()
        page.click('#btn-weiter')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=240000)
        page.wait_for_timeout(900)
        print('  3D-Ansicht nach', round(time.time() - t0, 1), 's, Overpass-Abrufe', stats['overpass'])
        page.screenshot(path=f'{OUT}/k04_karte_3d.png')
        built = page.evaluate('() => ({ issues: window.__kunde.S.built.report.issues, warnings: window.__kunde.S.built.warnings, stand: window.__kunde.S.built.meta.stand, marker: window.__kunde.S.built.meta.marker })')
        check(not built['issues'] and built['stand'] == 'cradle' and built['marker'] is not None, f"Modell ohne Fehler, mit Ständer und Herz ({json.dumps(built['warnings'], ensure_ascii=False)})")
        check(page.is_visible('#view3d') and page.is_hidden('#pane-karte') and page.is_visible('#zusammenfassung') and page.is_hidden('#gestalten'), '3D-Ansicht: Modell, Zusammenfassung, Gestaltung ausgeblendet')
        check(page.inner_text('#btn-weiter') == 'Auftrag abschicken' and page.is_visible('#btn-zurueck'), 'Erst jetzt: „Auftrag abschicken“ und „Zurück“')
        check('Rostock' in page.inner_text('#zusammenfassung') and 'Kreis' in page.inner_text('#zusammenfassung'), 'Zusammenfassung zeigt Ort und Form')
        cam = "() => { const p = window.__kunde.preview(); const c = p.camera.position, t = p.controls.target; return { x: c.x, y: c.y, z: c.z, d: c.distanceTo(t) }; }"
        c0 = page.evaluate(cam)
        box = page.locator('#view3d').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.5)
        page.mouse.down()
        page.mouse.move(box['x'] + box['width'] * 0.5 + 160, box['y'] + box['height'] * 0.5 + 30, steps=8)
        page.mouse.up()
        page.wait_for_timeout(700)
        c1 = page.evaluate(cam)
        check(abs(c1['x'] - c0['x']) + abs(c1['y'] - c0['y']) > 5, f"Ziehen dreht das Modell (Kamera {c0['x']:.0f}/{c0['y']:.0f} -> {c1['x']:.0f}/{c1['y']:.0f})")
        page.mouse.wheel(0, -400)
        page.wait_for_timeout(700)
        c2 = page.evaluate(cam)
        check(c2['d'] < c1['d'] - 1, f"Mausrad zoomt ({c1['d']:.0f} -> {c2['d']:.0f} mm)")
        page.click('#zoom-raus')
        page.wait_for_timeout(500)
        c3 = page.evaluate(cam)
        check(c3['d'] > c2['d'] + 1, f"Knopf − zoomt heraus ({c2['d']:.0f} -> {c3['d']:.0f} mm)")
        page.click('#zoom-rein')
        page.wait_for_timeout(500)
        c4 = page.evaluate(cam)
        check(c4['d'] < c3['d'] - 1, f"Knopf + zoomt heran ({c3['d']:.0f} -> {c4['d']:.0f} mm)")
        page.click('#ansicht-reset')
        page.wait_for_timeout(500)
        c5 = page.evaluate(cam)
        check(abs(c5['d'] - c0['d']) < 1, f"Ansicht zurücksetzen ({c5['d']:.0f} mm, Start {c0['d']:.0f} mm)")
        check(not downloads, 'Ansehen lädt nichts herunter')
        page.screenshot(path=f'{OUT}/k04b_karte_3d_gedreht.png')
        # Zurück, Titel ändern: Abschicken ohne neue Ansicht geht nicht
        page.click('#btn-zurueck')
        page.wait_for_timeout(500)
        check(page.evaluate('window.__kunde.S.phase') == 'gestalten' and page.is_visible('#pane-karte'), 'Zurück zur Gestaltung zeigt wieder die Karte')
        page.click('#t-oben')
        page.fill('#t-oben', 'MEIN ROSTOCK')
        check(page.evaluate('window.__kunde.stale()'), 'Änderung: Modell gilt als veraltet')
        key_before = page.evaluate('window.__kunde.S.builtKey')
        page.evaluate('window.__kunde.submit()')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=240000)
        page.wait_for_timeout(800)
        check(not downloads and page.evaluate('window.__kunde.S.builtKey') != key_before, 'Abschicken nach einer Änderung zeigt erst das neue Modell (kein Download)')
        check('MEIN ROSTOCK' in page.inner_text('#zusammenfassung'), 'Zusammenfassung mit neuem Titel')
        page.fill('#wunsch', 'Das Herz bitte genau auf die Uni.\nUnd die Schrift lieber in Gold.')
        # Abschicken
        with page.expect_download(timeout=240000) as d:
            page.click('#btn-weiter')
        zk = os.path.join(OUT, d.value.suggested_filename)
        d.value.save_as(zk)
        page.wait_for_selector('#fertig[open]', timeout=30000)
        page.wait_for_timeout(500)
        page.screenshot(path=f'{OUT}/k05_karte_fertig.png')
        check(re.match(r'Auftrag_SK-\d{6}-[A-Z2-9]{4}\.zip$', os.path.basename(zk)) is not None, f'Dateiname {os.path.basename(zk)}')
        z = zipfile.ZipFile(zk)
        names = z.namelist()
        print('  ZIP:', [(i.filename, i.file_size) for i in z.infolist()])
        mf = [n for n in names if n.endswith('.3mf')]
        check(len(mf) == 1 and 'auftrag.json' in names and 'vorschau.png' in names and 'LIESMICH.txt' in names, 'Paket vollständig (3MF, auftrag.json, vorschau.png, LIESMICH.txt)')
        j = json.loads(z.read('auftrag.json'))
        a = j.get('auftrag', {})
        check(j['app'] == 'Stadtkarten-Generator' and j['osm'] and j['osm'].get('text'), 'auftrag.json mit Kartendaten')
        check(a.get('kommentar', '').startswith('Das Herz bitte') and a.get('nummer', '').startswith('SK-'), f"Kundenangaben in auftrag.json ({a.get('nummer')})")
        check(j['params']['text']['top'] == 'MEIN ROSTOCK', 'auftrag.json hat den neuen Titel')
        mz = zipfile.ZipFile(io.BytesIO(z.read(mf[0])))
        model = [n for n in mz.namelist() if n.endswith('.model')]
        check('Metadata/project_settings.config' in mz.namelist() and model, f'3MF ist ein Bambu-Projekt ({len(mz.namelist())} Dateien)')
        readme = z.read('LIESMICH.txt').decode('utf-8')
        check('Wunsch der Kundin' in readme and 'Gold' in readme and 'OpenStreetMap' in readme, 'LIESMICH.txt mit Wunsch und Quellen')
        check(len(downloads) == 1, f'Genau ein Download: das Auftragspaket ({downloads})')
        page.click('#fertig-ok')
        page.wait_for_timeout(400)
        check(page.evaluate('window.__kunde.S.phase') == 'gestalten', '„Weiter gestalten“ führt zurück zur Gestaltung')
        sk_overpass = stats['overpass']

        # ---------------------------------------------------------------- 3. Lithophanie
        page.goto(f'{base}/kunde/lithophanie.html')
        page.wait_for_function('window.__kunde !== undefined && window.__kunde.S.model', timeout=60000)
        page.wait_for_timeout(900)
        page.screenshot(path=f'{OUT}/k06_litho_start.png')
        # Ohne eigenes Foto geht es nicht zur 3D-Ansicht (und damit nicht zum Abschicken)
        check(page.inner_text('#btn-weiter') == 'Weiter zur 3D-Ansicht', 'Lithophanie: Knopf „Weiter zur 3D-Ansicht“')
        page.click('#btn-weiter')
        page.wait_for_timeout(300)
        check('Foto' in page.inner_text('#toast') and page.evaluate('window.__kunde.S.phase') == 'gestalten', 'Ohne Foto: Hinweis statt 3D-Ansicht')
        # Gebogen, groß: 4 Teelichter passen – bei „Klein“ nicht mehr, dann gilt wieder die Empfehlung
        page.click('#formen .opt[data-v="bogen"]')
        page.click('#groessen .opt[data-v="L"]')
        page.wait_for_timeout(700)
        page.click('#tl-opts .opt[data-v="4"]')
        page.wait_for_timeout(500)
        l4 = page.evaluate('window.__kunde.S.p.lights')
        page.click('#groessen .opt[data-v="S"]')
        page.wait_for_timeout(700)
        st = page.evaluate("() => [window.__kunde.S.p.lights, document.querySelector('#tl-opts .opt[data-v=\\'4\\']').disabled, document.querySelector('#tl-opts .opt[aria-pressed=\\'true\\']').dataset.v]")
        check(l4 == 4 and st[0] == 0 and st[1] and st[2] == '1' and 'zu eng' in page.inner_text('#toast'), f'Gebogen: 4 Teelichter, bei „Klein“ zurück zur Empfehlung ({st})')
        page.click('#formen .opt[data-v="flach"]')
        page.wait_for_timeout(500)
        page.set_input_files('#datei', foto)
        page.wait_for_function('window.__kunde.S.srcPhoto === true', timeout=30000)
        page.wait_for_timeout(600)
        page.click('#umrisse .opt[data-v="herz"]')
        page.wait_for_timeout(500)
        page.click('#groessen .opt[data-v="L"]')
        page.wait_for_timeout(500)
        page.click('#halter .opt[data-v="leuchtsockel"]')
        page.wait_for_timeout(500)
        page.click('#farben .swatch[data-hex="#9D6B3F"]')
        page.wait_for_timeout(900)
        # Anzahl der Teelichter: Empfehlung vorgewählt, 3 wählen
        tl = page.evaluate("""() => [...document.querySelectorAll('#tl-opts .opt')].map(b => ({ n: +b.dataset.v, on: b.getAttribute('aria-pressed') === 'true', off: b.disabled, t: b.innerText.replace(/\\s+/g, ' ') }))""")
        auto = [x for x in tl if x['on']]
        check(page.is_visible('#teelichter') and len(tl) == 4 and len(auto) == 1 and 'empfohlen' in auto[0]['t'], f"Teelicht-Auswahl sichtbar, Empfehlung vorgewählt ({auto[0]['n'] if auto else '-'})")
        page.evaluate('() => { window.__prevModel = window.__kunde.S.model; }')
        page.click('#tl-opts .opt[data-v="3"]')
        page.wait_for_function('window.__kunde.S.model !== window.__prevModel', timeout=30000)
        page.wait_for_timeout(600)
        nl = page.evaluate('() => [window.__kunde.S.p.lights, window.__kunde.S.model.lights.length]')
        check(nl == [3, 3], f'3 Teelichter gewählt: Modell hat {nl[1]} Mulden')
        page.click('#halter .opt[data-v="standfuss"]')
        page.wait_for_timeout(700)
        check(page.is_hidden('#teelichter'), 'Standfuß: keine Teelicht-Auswahl')
        page.click('#halter .opt[data-v="leuchtsockel"]')
        page.wait_for_timeout(900)
        lp = page.evaluate('window.__kunde.S.p')
        check(lp['contour'] == 'herz' and lp['width'] == 170 and lp['holder'] == 'leuchtsockel' and lp['holderColor'] == '#9D6B3F', f"Herz, groß, Leuchtsockel, Holzbraun ({lp['width']} × {lp['height']} mm)")
        page.screenshot(path=f'{OUT}/k07_litho_gestaltet.png')
        page.click('#licht')
        page.wait_for_timeout(500)
        page.screenshot(path=f'{OUT}/k08_litho_ohne_licht.png')
        ldl = []
        page.on('download', lambda d: ldl.append(d.suggested_filename))
        page.click('#btn-weiter')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen'", timeout=30000)
        page.wait_for_timeout(900)
        check(page.evaluate('window.__kunde.S.light.on') and page.inner_text('#btn-weiter') == 'Auftrag abschicken', '3D-Ansicht: Licht an, erst jetzt „Auftrag abschicken“')
        check('Herz' in page.inner_text('#zusammenfassung') and 'Leuchtsockel' in page.inner_text('#zusammenfassung') and '3 LED-Teelichter' in page.inner_text('#zusammenfassung'), 'Zusammenfassung der Lithophanie (mit 3 Teelichtern)')
        lcam = "() => { const v = window.__kunde.S.viewer; return v.camera.position.distanceTo(v.controls.target); }"
        d0 = page.evaluate(lcam)
        page.click('#zoom-rein')
        page.wait_for_timeout(400)
        d1 = page.evaluate(lcam)
        check(d1 < d0 - 1, f'Lithophanie: Knopf + zoomt heran ({d0:.0f} -> {d1:.0f} mm)')
        page.screenshot(path=f'{OUT}/k07b_litho_3d.png')
        page.fill('#wunsch', 'Bitte etwas heller drucken.')
        check(not ldl, 'Lithophanie: Ansehen lädt nichts herunter')
        with page.expect_download(timeout=240000) as d:
            page.click('#btn-weiter')
        zl = os.path.join(OUT, d.value.suggested_filename)
        d.value.save_as(zl)
        page.wait_for_selector('#fertig[open]', timeout=30000)
        page.wait_for_timeout(500)
        page.screenshot(path=f'{OUT}/k09_litho_fertig.png')
        z2 = zipfile.ZipFile(zl)
        print('  ZIP:', [(i.filename, i.file_size) for i in z2.infolist()])
        j2 = json.loads(z2.read('auftrag.json'))
        check(j2['app'] == 'Lithophanie-Generator' and j2['image'].startswith('data:image/jpeg;base64,'), 'auftrag.json mit Foto')
        check(j2['auftrag']['kommentar'] == 'Bitte etwas heller drucken.' and j2['auftrag']['nummer'].startswith('LI-'), f"Kundenangaben ({j2['auftrag']['nummer']})")
        check(j2['params']['lights'] == 3, 'auftrag.json: 3 Teelichter')
        mf2 = [n for n in z2.namelist() if n.endswith('.3mf')]
        mz2 = zipfile.ZipFile(io.BytesIO(z2.read(mf2[0])))
        check('Metadata/project_settings.config' in mz2.namelist(), '3MF der Lithophanie ist ein Bambu-Projekt')
        page.click('#fertig-ok')

        # ---------------------------------------------------------------- 4. Interner Generator: Auftrag öffnen
        page.goto(f'{base}/intern/index.html')
        page.wait_for_timeout(300)
        page.screenshot(path=f'{OUT}/k10_intern_start.png')
        with page.expect_navigation(timeout=30000):
            page.set_input_files('#auftrag-datei', zk)
        page.wait_for_function('window.__app !== undefined && window.__app.S.auftrag', timeout=30000)
        page.wait_for_timeout(600)
        check(page.url.endswith('/intern/stadtkarte.html'), f'Startseite öffnet die Stadtkarte ({page.url})')
        ip = page.evaluate('window.__app.S.params')
        check(ip['shape'] == 'circle' and ip['text']['top'] == 'MEIN ROSTOCK' and ip['marker']['enabled'] and ip['text']['font'] == 'archivo', 'Einstellungen im internen Generator übernommen')
        box = page.inner_text('#kunde-box')
        check(page.is_visible('#kunde-box') and 'Gold' in box and a['nummer'] in box, 'Kasten „Kundenauftrag“ mit Wunsch sichtbar')
        page.screenshot(path=f'{OUT}/k11_intern_karte_geladen.png')
        before = stats['overpass']
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=240000)
        check('Modell fertig' in page.inner_text('#status') and stats['overpass'] == before, f"Neu erzeugt ohne neuen Kartenabruf ({page.inner_text('#status')})")
        page.wait_for_timeout(600)
        page.screenshot(path=f'{OUT}/k12_intern_karte_erzeugt.png')
        # Auftrag speichern behält die Kundenangaben
        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        with page.expect_download(timeout=60000) as d:
            page.click('#btn-save')
        js = os.path.join(OUT, 'wieder_gespeichert.json')
        d.value.save_as(js)
        check(json.load(open(js, encoding='utf-8')).get('auftrag', {}).get('nummer') == a['nummer'], 'Erneut gespeicherter Auftrag behält die Kundenangaben')
        # Lithophanie-Auftrag über den Knopf in der Kopfzeile der Stadtkarte -> wechselt zur Lithophanie
        with page.expect_navigation(timeout=30000):
            page.set_input_files('#auftraglink-datei', zl)
        page.wait_for_function('window.__litho && window.__litho.auftrag && window.__litho.model', timeout=60000)
        page.wait_for_timeout(1200)
        check(page.url.endswith('/intern/lithophanie.html'), f'Kopfzeile wechselt zur Lithophanie ({page.url})')
        st = page.evaluate('() => ({ p: window.__litho.p, photo: window.__litho.srcPhoto, name: window.__litho.srcName })')
        check(st['p']['contour'] == 'herz' and st['p']['holder'] == 'leuchtsockel' and st['photo'], f"Lithophanie mit Foto geladen ({st['name']}, {st['p']['width']} × {st['p']['height']} mm)")
        il = page.evaluate("() => { const b = [...document.querySelectorAll('#lightCount button')].find(x => x.getAttribute('aria-pressed') === 'true'); return [window.__litho.p.lights, window.__litho.model.lights.length, b ? b.dataset.v : null]; }")
        check(il[0] == 3 and il[1] == 3 and il[2] == '3', f'Intern: 3 Teelichter übernommen ({il})')
        check('heller' in page.inner_text('#kunde-box'), 'Wunsch in der Lithophanie sichtbar')
        page.screenshot(path=f'{OUT}/k13_intern_litho_geladen.png')
        # Direkt im Werkzeug: Einstellungen laden nimmt auch die ZIP
        page.set_input_files('#settingsInput', zl)
        page.wait_for_timeout(1200)
        check('Kundenauftrag' in page.inner_text('#toast'), f"„Einstellungen laden“ nimmt die ZIP ({page.inner_text('#toast')})")

        # ---------------------------------------------------------------- 5. Handy
        m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
        m.route('**/*', route)
        mp = m.new_page()
        mp.on('pageerror', lambda e: errors.append('Handy: ' + str(e)))
        mp.goto(f'{base}/kunde/index.html')
        mp.wait_for_timeout(400)
        mp.screenshot(path=f'{OUT}/k14_handy_start.png', full_page=True)
        mp.goto(f'{base}/kunde/stadtkarte.html')
        mp.wait_for_function('window.__kunde !== undefined', timeout=30000)
        mp.wait_for_timeout(900)
        mp.screenshot(path=f'{OUT}/k15_handy_karte.png')
        mp.evaluate('window.__kunde.toView()')
        mp.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=240000)
        mp.wait_for_timeout(900)
        mp.screenshot(path=f'{OUT}/k15b_handy_karte_3d.png')
        mp.goto(f'{base}/kunde/lithophanie.html')
        mp.wait_for_function('window.__kunde !== undefined && window.__kunde.S.model', timeout=60000)
        mp.wait_for_timeout(900)
        mp.screenshot(path=f'{OUT}/k16_handy_litho.png')
        mp.evaluate('window.scrollTo(0, 700)')
        mp.wait_for_timeout(300)
        mp.screenshot(path=f'{OUT}/k17_handy_litho_unten.png')
        m.close()
        br.close()
    httpd.shutdown()
    if BILDER:
        os.makedirs(BILDER, exist_ok=True)
        for src, dst in [('k01_start', 'startseite'), ('k03_karte_gestaltet', 'stadtkarte'), ('k04_karte_3d', 'stadtkarte_3d'),
                         ('k06_litho_start', 'lithophanie'), ('k07b_litho_3d', 'lithophanie_3d'), ('k15b_handy_karte_3d', 'handy'), ('k05_karte_fertig', 'fertig')]:
            Image.open(f'{OUT}/{src}.png').convert('RGB').save(os.path.join(BILDER, dst + '.png'), optimize=False)
    print('Netzwerk:', {k: v for k, v in stats.items() if k != 'other'}, '| fremde Adressen:', stats['other'][:5] or 'keine')
    print('Seitenfehler:', errors or 'keine')
    bad = [l for l in logs if l.startswith('error') and '404' not in l]
    print('Konsolenfehler:', bad[:8] or 'keine')
    if errors:
        fails.append('Seitenfehler')
    print('\n' + ('alle Prüfungen bestanden' if not fails else f'{len(fails)} Prüfungen fehlgeschlagen: {fails}'))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
