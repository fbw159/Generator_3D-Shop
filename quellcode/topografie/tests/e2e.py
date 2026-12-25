# Ende-zu-Ende-Test der Topografie (Reliefkarte) in beiden Fassungen in Chrome (Playwright). Das Netz ist
# nachgebildet (pylib/netz.py): Suche, Hintergrundkarte, Höhenkacheln aus den Testdaten (Tirol), Gewässer aus
# OpenStreetMap und Natural Earth.
#   1. Kundenversion am Rechner: Startseite, Suche (Breite aus dem Umriss des Treffers), Ausschnitt per Regler
#      (1 km bis 6.000 km, Rahmen auf der Webkarte verzerrt gezeichnet), Karte ziehen und zoomen, Form, Größe,
#      Halterung (Kreis nur zum Aufhängen), Beschriftung, Markierung, eigene Strecke (GPX, roter Streifen auf eigener Platte),
#      3D-Ansicht, Relief-Regler (rechnet neu, Ansicht bleibt), Flüsse und Seen aus und an, Auftrag abschicken, Auftragspaket und
#      Projektdatei
#   2. Interne Fassung: Auftrag über die Startseite öffnen, Kundenwunsch, Modell ohne neuen Abruf, beide Regler,
#      gerade Farbgrenzen, Prüfbericht, alle Downloads, Auftrag speichern, Landmassen (Insel), Farbvorlage
#   3. Kundenversion am Handy (Touch): Karte mit einem Finger ziehen, mit zwei Fingern zoomen, alles tippen,
#      3D-Ansicht drehen, Flüsse ausschalten, abschicken; dazu kleines Handy, quer und Tablet
#   4. Karten ohne Rahmen, mehrere nebeneinander: Kundenversion am Handy (+ und × antippen, 3D-Ansicht, abschicken, neu laden,
#      andere Form), interne Fassung (derselbe Auftrag, Karten ändern, Klammern aus, Passprobe, Gewässer in Stücken)
#   5. Gewässer-Dienste fallen aus: Die Kundenversion rechnet nicht und sagt es, die interne Fassung rechnet
#      ohne Gewässer und weist darauf hin
# Aufruf (im Ordner quellcode):
#   node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
#   python3 topografie/tests/e2e.py /tmp/kunde /tmp/intern [kunde/repo/bilder] [--schnell]
#   (--schnell: ohne Teil 3 und 5, --karten: nur Teil 4; mit Bilder-Ordner entstehen die Bildschirmfotos für das README der Kundenversion)
import io, json, os, re, shutil, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.abspath(os.path.join(HERE, '..', '..'))
SCHNELL, NUR_KARTEN = '--schnell' in sys.argv, '--karten' in sys.argv
sys.argv = [a for a in sys.argv if a not in ('--schnell', '--karten')]
sys.path.insert(0, os.path.join(HERE, 'pylib'))
sys.path.insert(0, os.path.join(Q, 'kunde', 'tests'))
sys.path.insert(0, os.path.join(Q, 'stadtkarte', 'tests', 'pylib'))
import netz  # noqa: E402
import kunde_e2e as K  # noqa: E402  (Finger, Layout-Prüfungen)
from lib import verify3mf, lib3mf_check  # noqa: E402
from PIL import Image  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

KUNDE, INTERN = K.KUNDE, K.INTERN
VERSION = '.'.join(json.load(open(os.path.join(Q, 'package.json'), encoding='utf-8'))['version'].split('.')[:2])
OUT = os.path.join(HERE, 'tmp', 'e2e')
os.makedirs(OUT, exist_ok=True)
check, fails = K.check, K.fails
GRAU, ROT = '#9B9EA0', '#C12E1F'  # Rot (PLA Basic): die Strecke zum Einschieben
abrufe = lambda z: {k: v for k, v in z.items() if k != 'mapterhorn_verzeichnis'}   # ohne die Anfrage für die Anzeige in Schritt 3
FERTIG = "document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')"


def pruefe_3mf(pfad, wo):
    errs, warns, info = verify3mf.verify(pfad, verbose=False)
    ok3 = lib3mf_check.check(pfad, verbose=False)[0]
    check(not errs and ok3, f'{wo}: Projektdatei besteht die Prüfungen (verify3mf, lib3mf){" – " + str(errs[:3]) if errs else ""}')


def regler(page, sel, wert):
    page.evaluate("""([s, v]) => { const r = document.querySelector(s); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }""", [sel, wert])


def kunde_rechner(br, base, z, errors):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, device_scale_factor=1)
    netz.routen(ctx, base, z)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('Kunde: ' + str(e)))
    page.on('console', lambda m: errors.append('Kunde Konsole: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

    # ---------------------------------------------------------------- Startseite
    page.goto(f'{base}/kunde/index.html')
    page.wait_for_timeout(400)
    karten = page.evaluate("[...document.querySelectorAll('.produkt')].map(a => a.getAttribute('href'))")
    check('topografie.html' in karten and page.inner_text('#go-topografie h2').startswith('3D-Reliefkarte'), f'Kunde Startseite: Kachel „3D-Reliefkarte“ ({karten})')
    page.screenshot(path=f'{OUT}/t01_kunde_start.png')
    page.click('#go-topografie')
    page.wait_for_function('window.__kunde !== undefined', timeout=30000)
    page.wait_for_timeout(900)
    p = page.evaluate('window.__kunde.S.params')
    check(p['name'] == 'Zugspitze' and p['groundWidth'] == 40000 and p['palette'] == 'auto' and [f['color'] for f in p['filaments']] == ['#FFFFFF', '#0078BF', GRAU, '#61C680'],
          'Kunde: Start mit Zugspitze 40 km, Farben Weiß, Marineblau, Grau, Grün')
    check(p['mount']['keyholes'] and not p['mount']['feet'] and p['frame']['width'] == 12 and p['relief']['adjust'] == 0 and p['relief']['factor'] == 0 and p['zones'] == {'rock': True, 'snow': True, 'shift': 0, 'natural': True, 'blend': 50, 'rockAt': None, 'snowAt': None} and p['gpx']['style'] == 'insert',
          'Kunde: Automatik für Relief und Höhenfarben, zum Aufhängen')
    check('grauem' in page.inner_text('#farb-text') and page.locator('#farb-spulen i').count() == 4, 'Kunde: Farbhinweis nennt Weiß, Blau, Grün, Grau')
    page.screenshot(path=f'{OUT}/t02_kunde_seite.png')

    # ---------------------------------------------------------------- Suche
    page.fill('#q', 'Karwendel')
    page.click('#btn-suche')
    page.wait_for_selector('#treffer li[data-i]', timeout=10000)
    page.click('#treffer li[data-i="0"]')
    page.wait_for_timeout(500)
    p = page.evaluate('window.__kunde.S.params')
    check(p['name'] == 'Karwendel' and p['text']['top'] == 'KARWENDEL' and abs(p['center']['lat'] - 47.27) < 1e-4, f"Kunde: Suche übernimmt Gebiet und Überschrift ({p['name']}, {p['text']['top']})")
    check(28000 <= p['groundWidth'] <= 36000, f"Kunde: Breite aus dem Umriss des Treffers ({p['groundWidth']} m)")
    gwS = page.evaluate('window.__kunde.sucher().gw')
    check(abs(gwS - p['groundWidth']) < 0.01 * p['groundWidth'], f'Kunde: Sucher zeigt denselben Ausschnitt ({gwS:.0f} m)')

    # ---------------------------------------------------------------- Regler: 1 km bis 6.000 km, Rahmen verzerrt gezeichnet
    kanten = """() => { const d = document.querySelector('svg.sucher .kante').getAttribute('d'); const pts = d.slice(1, -1).split('L').map(s => s.trim().split(' ').map(Number));
      const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); const y0 = Math.min(...ys), y1 = Math.max(...ys);
      const oben = pts.filter(q => q[1] < y0 + (y1 - y0) * 0.08).map(q => q[0]), unten = pts.filter(q => q[1] > y1 - (y1 - y0) * 0.08).map(q => q[0]);
      const b = document.querySelector('#buehne').getBoundingClientRect(), a = document.querySelector('svg.sucher .band').getBBox();
      return { w: Math.max(...xs) - Math.min(...xs), h: y1 - y0, oben: Math.max(...oben) - Math.min(...oben), unten: Math.max(...unten) - Math.min(...unten),
        passt: a.x >= 0 && a.y >= 0 && a.x + a.width <= b.width + 0.5 && a.y + a.height <= b.height + 0.5, aussen: [Math.round(a.width), Math.round(a.height)], buehne: [Math.round(b.width), Math.round(b.height)] }; }"""
    k0 = page.evaluate(kanten)
    check(abs(k0['w'] - k0['h']) < 0.02 * k0['w'] and abs(k0['oben'] - k0['unten']) < 0.02 * k0['w'] and k0['passt'], f"Kunde: kleiner Ausschnitt – Rahmen quadratisch ({k0['w']:.0f} × {k0['h']:.0f} px)")
    regler(page, '#gw', 1000)
    page.wait_for_timeout(500)
    p = page.evaluate('window.__kunde.S.params')
    k1 = page.evaluate(kanten)
    check(p['groundWidth'] == 6000000, f"Kunde: Regler ganz rechts = 6.000 km ({p['groundWidth']})")
    check(k1['w'] > 1.6 * k1['unten'] and k1['passt'], f"Kunde: großer Ausschnitt – Rahmen zeigt die Verzerrung der Webkarte (unten {k1['unten']:.0f} px, oben bis {k1['w']:.0f} px breit) und passt ganz ins Bild ({k1['aussen']} in {k1['buehne']})")
    gwS = page.evaluate('window.__kunde.sucher().sectionWidth()')
    check(abs(gwS / 6000000 - 1) < 0.01, f'Kunde: Ausschnitt und Zoomstufe der Karte passen zusammen ({gwS / 1000:.0f} km)')
    check('6.000 km' in page.inner_text('#gw-out') and '1:' in page.inner_text('#massstab'), f"Kunde: Anzeige ({page.inner_text('#gw-out')} · {page.inner_text('#massstab')[:60]})")
    page.screenshot(path=f'{OUT}/t03_kunde_europa.png')
    regler(page, '#gw', 837)   # etwa 1.450 km
    page.wait_for_timeout(400)
    gwR = page.evaluate('window.__kunde.S.params.groundWidth')
    b = page.locator('#buehne').bounding_box()
    page.mouse.move(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.5)
    page.mouse.down()
    page.mouse.move(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.62, steps=6)   # Karte nach unten: Ausschnitt nach Norden
    page.mouse.up()
    page.wait_for_timeout(500)
    st = page.evaluate("() => { const k = window.__kunde; return { p: k.S.params, s: k.sucher().sectionWidth(), c: k.sucher().sectionCenter() }; }")
    k2 = page.evaluate(kanten)
    check(st['p']['center']['lat'] > 48.5 and st['p']['groundWidth'] < gwR and abs(st['s'] / st['p']['groundWidth'] - 1) < 0.01 and k2['passt'],
          f"Kunde: großen Ausschnitt nach Norden schieben – die Webkarte zeigt dort weniger ({gwR / 1000:.0f} -> {st['p']['groundWidth'] / 1000:.0f} km), Anzeige und Rahmen bleiben stimmig")
    page.screenshot(path=f'{OUT}/t03b_kunde_norden.png')
    regler(page, '#gw', 0)
    page.wait_for_timeout(400)
    check(page.evaluate('window.__kunde.S.params.groundWidth') == 1000, 'Kunde: Regler ganz links = 1 km')
    page.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Karwendel, Tirol', short: 'Karwendel', bbox: [47.14, 11.27, 47.40, 11.63] })")
    page.wait_for_timeout(500)

    # ---------------------------------------------------------------- Karte ziehen und zoomen
    b = page.locator('#buehne').bounding_box()
    c0 = page.evaluate('window.__kunde.S.params.center')
    page.mouse.move(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.5)
    page.mouse.down()
    page.mouse.move(b['x'] + b['width'] * 0.44, b['y'] + b['height'] * 0.46, steps=6)
    page.mouse.up()
    page.wait_for_timeout(500)
    c1 = page.evaluate('window.__kunde.S.params.center')
    check(abs(c1['lat'] - c0['lat']) > 1e-3 and abs(c1['lon'] - c0['lon']) > 1e-3, f"Kunde: Karte ziehen verschiebt den Ausschnitt ({c0['lat']:.4f}, {c0['lon']:.4f} -> {c1['lat']:.4f}, {c1['lon']:.4f})")
    gw0 = page.evaluate('window.__kunde.S.params.groundWidth')
    page.mouse.wheel(0, 240)
    page.wait_for_timeout(900)
    gw1 = page.evaluate('window.__kunde.S.params.groundWidth')
    check(gw1 > gw0 * 1.2, f'Kunde: Mausrad zoomt den Ausschnitt ({gw0} -> {gw1} m)')
    page.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Karwendel, Tirol', short: 'Karwendel', bbox: [47.14, 11.27, 47.40, 11.63] })")
    page.wait_for_timeout(400)

    # ---------------------------------------------------------------- Form, Größe, Halterung
    page.click('#formen .opt[data-v="hex"]')
    page.click('#groessen .opt[data-v="L"]')
    page.click('#halt .opt[data-v="stehen"]')
    p = page.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'hex' and p['width'] == 230 and p['mount']['feet'] and not p['mount']['keyholes'] and p['frame']['width'] == 12, 'Kunde: Sechseck groß mit Standfüßen (Rahmen 12 mm, keine Schlüssellöcher)')
    page.click('#formen .opt[data-v="circle"]')
    page.wait_for_timeout(200)
    p = page.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'circle' and p['width'] == 210 and not p['mount']['feet'] and p['mount']['keyholes'] and p['frame']['width'] == 13 and page.is_disabled('#halt .opt[data-v="stehen"]') and 'Kreis' in page.inner_text('#toast'),
          f"Kunde: Kreis nur zum Aufhängen, Rahmen 13 mm für die Schlüssellöcher ({page.inner_text('#toast')[:50]})")
    page.click('#formen .opt[data-v="rect"]')
    page.click('#groessen .opt[data-v="M"]')
    p = page.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'rect' and p['width'] == 180 and p['height'] == 144 and p['mount']['keyholes'] and p['frame']['width'] == 12 and not page.is_disabled('#halt .opt[data-v="stehen"]'), 'Kunde: Rechteck mittel 18 × 14,4 cm zum Aufhängen')
    check(page.inner_text('#fuss-was') == 'Rechteck, 18 × 14,4 cm' and 'Karwendel' in page.inner_text('#fuss-wo'), f"Kunde: Fußzeile ({page.inner_text('#fuss-was')} · {page.inner_text('#fuss-wo')})")

    # ---------------------------------------------------------------- Eigene Strecke (GPX)
    gpx = os.path.join(OUT, 'testtour.gpx')
    open(gpx, 'w', encoding='utf-8').write(netz.GPX)
    page.set_input_files('#gpx-datei', gpx)
    page.wait_for_function('window.__kunde.S.track !== null', timeout=10000)
    page.wait_for_timeout(500)
    st = page.evaluate("() => { const k = window.__kunde, p = k.S.params; return { p, km: k.S.trackKm, linie: k.sucher().line.getLatLngs().flat().length, text: document.querySelector('#farb-text').textContent, name: document.querySelector('#strecke-name').textContent, laenge: document.querySelector('#strecke-laenge').textContent }; }")
    p = st['p']
    check(p['gpx']['enabled'] and p['gpx']['name'] == 'Testtour Nordkette' and st['linie'] == 60 and 9 < st['km'] < 14, f"Kunde: Strecke geladen ({st['name']}, {st['laenge']}, {st['linie']} Punkte)")
    check([f['color'] for f in p['filaments']] == ['#FFFFFF', '#0078BF', GRAU, '#61C680', ROT] and p['slots']['track'] == 5 and p['slots']['rock'] == 3 and 'Rot' in st['text'] and page.locator('#farb-spulen i').count() == 5,
          'Kunde: mit Strecke kommt Rot dazu, der Fels bleibt grau, Hinweis nennt Rot')
    check('einzeln gedruckt' in page.inner_text('#strecke-hinweis') and 'Nut' in page.inner_text('#strecke-hinweis'), 'Kunde: Hinweis erklärt den Streifen zum Einsetzen')
    check(p['text']['top'] == 'TESTTOUR NORDKETTE' and 7000 <= p['groundWidth'] <= 16000 and abs(p['center']['lat'] - 47.30) < 0.03, f"Kunde: Ausschnitt an die Strecke angepasst ({p['groundWidth']} m), Tourname als Überschrift")
    page.screenshot(path=f'{OUT}/t04_kunde_strecke.png')
    page.click('#btn-gpx-weg')
    p = page.evaluate('window.__kunde.S.params')
    check(not p['gpx']['enabled'] and [f['color'] for f in p['filaments']][2] == GRAU and page.is_hidden('#strecke-info') and page.evaluate('window.__kunde.sucher().line.getLatLngs().flat().length') == 0, 'Kunde: Strecke entfernen – wieder Grau')
    page.set_input_files('#gpx-datei', gpx)
    page.wait_for_function('window.__kunde.S.track !== null', timeout=10000)

    # ---------------------------------------------------------------- Beschriftung und Markierung
    page.fill('#t-oben', 'Unsere Nordkette')
    page.click('#btn-koord')
    p = page.evaluate('window.__kunde.S.params')
    check(p['text']['top'] == 'Unsere Nordkette' and p['text']['topManual'] and '°' in p['text']['bottom'] and 'N' in p['text']['bottom'], f"Kunde: Überschrift von Hand, Koordinaten unten ({p['text']['bottom']})")
    page.click('#schriften .opt[data-v="archivo"]')
    page.click('#markierung .opt[data-v="heart"]')
    page.wait_for_timeout(300)
    mk = page.locator('.mk').bounding_box()
    page.mouse.move(mk['x'] + mk['width'] / 2, mk['y'] + mk['height'] / 2)
    page.mouse.down()
    page.mouse.move(mk['x'] + mk['width'] / 2 + 70, mk['y'] + mk['height'] / 2 - 50, steps=6)
    page.mouse.up()
    page.wait_for_timeout(400)
    p = page.evaluate('window.__kunde.S.params')
    check(p['mark']['enabled'] and p['mark']['shape'] == 'heart' and p['mark']['lat'] is not None and p['mark']['lat'] > p['center']['lat'] and p['mark']['lon'] > p['center']['lon'] and p['text']['font'] == 'archivo',
          f"Kunde: Herz an eine eigene Stelle gezogen ({p['mark']['lat']}, {p['mark']['lon']}), Schrift Archivo")
    schrift = page.evaluate("[...document.querySelectorAll('svg.sucher text')].map(t => t.textContent)")
    check(schrift[0] == 'Unsere Nordkette' and '°' in schrift[1], f'Kunde: Sucher zeigt die Beschriftung auf dem Rahmen ({schrift})')
    page.screenshot(path=f'{OUT}/t05_kunde_gestaltet.png')

    # ---------------------------------------------------------------- 3D-Ansicht
    page.click('#btn-weiter')
    page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
    page.wait_for_timeout(1500)
    r = page.evaluate("() => { const b = window.__kunde.S.built, bp = window.__kunde.S.builtParams; return { m: b.meta, issues: b.report.issues, warn: b.warnings, swaps: b.report.plates.map(x => x.swaps), tower: b.report.plates[0].primeTower, slots: bp.slots, fil: bp.filaments.map(f => f.color), detail: bp.detail, parts: b.plates[0].objects[0].parts.map(q => [q.name, q.slot]), platten: b.plates.map(q => [q.name, q.objects.flatMap(o => o.parts.map(t => t.slot))]) }; }")
    m = r['m']
    check(not r['issues'] and r['tower'] and all('Farbwechsel' in w for w in r['warn']), f"Kunde: Modell ohne Fehler, Reinigungsturm an ({r['swaps']} Farbwechsel, {m['ms'] / 1000:.1f} s; Hinweise: {r['warn']})")
    check(m['gpx'] and 9 < m['gpx']['distKm'] < 14 and r['fil'][4] == ROT and not any('Strecke' in n or s == 5 for n, s in r['parts']) and r['platten'][-1] == ['Strecke', [5]] and r['swaps'][-1] == 0 and m['insert']['pieces'] >= 1 and m['insert']['play'] == 0.2,
          f"Kunde: Strecke als roter Streifen auf eigener Platte, auf der Karte nur die Nut ({m['gpx']['distKm']:.1f} km, {m['insert']}, Teile {r['parts']})")
    check(m['zones']['look'] == 2 and m['zones']['rock'] and page.is_visible('#s-fels') and 'Fels ab' in page.inner_text('#fels-info') and page.inner_text('#fels-wert') == 'Automatik', f"Kunde: Regler für Fels und Schnee ({page.inner_text('#fels-info')[:60]})")
    check(m['keyholes'] == 2 and m['heights']['frame'] == 7 and m['mark'] and m['relief']['adjust'] == 0 and not m['relief']['fixed'], f"Kunde: Schlüssellöcher, Rahmen 7 mm, Herz, Relief-Automatik ({m['reliefMM']:.1f} mm, {m['exaggeration']}-fach, Regel {m['relief']['rule']})")
    check(4 <= m['reliefMM'] <= 0.16 * 156, f"Kunde: Relief in vernünftiger Höhe ({m['reliefMM']:.1f} mm bei 156 mm Geländebreite)")
    zus = page.inner_text('#zusammenfassung')
    check(all(t in zus for t in ['3D-Reliefkarte', 'Rechteck, 18 × 14,4 cm', 'Schlüssellöcher', 'Unsere Nordkette', 'mm hoch', 'Grau (Fels', 'Rot (Strecke, einzeln gedruckt und eingesetzt)', 'Herz bei', 'Testtour Nordkette']), 'Kunde: Zusammenfassung vollständig')
    check('mm hoch' in page.inner_text('#relief-info') and page.inner_text('#relief-wert') == 'Automatik', f"Kunde: Relief-Hinweis ({page.inner_text('#relief-info')[:70]})")
    page.screenshot(path=f'{OUT}/t06_kunde_3d.png')

    # ---------------------------------------------------------------- Relief-Regler: rechnet neu, Ansicht bleibt
    cam = "() => { const p = window.__kunde.preview(); const c = p.camera.position; return [c.x, c.y, c.z]; }"
    v = page.locator('#view3d').bounding_box()
    page.mouse.move(v['x'] + v['width'] * 0.4, v['y'] + v['height'] * 0.5)
    page.mouse.down()
    page.mouse.move(v['x'] + v['width'] * 0.6, v['y'] + v['height'] * 0.56, steps=6)
    page.mouse.up()
    page.wait_for_timeout(1800)   # die Drehung läuft noch kurz nach
    cam0 = page.evaluate(cam)
    mm0, ab0 = m['reliefMM'], abrufe(z)
    regler(page, '#relief', 40)
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.relief.adjust === 40', timeout=300000)
    page.wait_for_timeout(1200)
    r2 = page.evaluate("() => ({ m: window.__kunde.S.built.meta, stale: window.__kunde.stale(), phase: window.__kunde.S.phase, issues: window.__kunde.S.built.report.issues })")
    cam1 = page.evaluate(cam)
    check(abs(r2['m']['reliefMM'] / mm0 - 1.4) < 0.06 and not r2['stale'] and r2['phase'] == 'ansehen' and not r2['issues'], f"Kunde: Regler +40 % – Relief {mm0:.1f} -> {r2['m']['reliefMM']:.1f} mm")
    check(max(abs(a - b) for a, b in zip(cam0, cam1)) < 8, f'Kunde: Die gedrehte Ansicht bleibt nach dem Neuberechnen ({[round(v) for v in cam0]} -> {[round(v) for v in cam1]})')
    check(abrufe(z) == ab0, f'Kunde: Neuberechnen ohne neuen Abruf ({abrufe(z)})')
    check('+40 %' in page.inner_text('#relief-wert') and 'Regler +40 %' in page.inner_text('#zusammenfassung'), 'Kunde: Regler steht in Überschrift und Zusammenfassung')
    page.screenshot(path=f'{OUT}/t07_kunde_relief_hoeher.png')

    # ---------------------------------------------------------------- Regler für Fels und Schnee: sofort zu sehen, beim Loslassen gerechnet
    page.evaluate("() => { const e = document.querySelector('#fels'); e.value = 20; e.dispatchEvent(new Event('input', { bubbles: true })); }")
    page.wait_for_function('window.__kunde.preview().live === true', timeout=10000)
    check(page.inner_text('#fels-wert') == 'mehr' and page.evaluate('window.__kunde.S.built.meta.zones.shift') == 0, f"Kunde: Fels und Schnee sofort in der Ansicht ({page.inner_text('#fels-info')[:60]})")
    sofort = page.inner_text('#fels-info')
    page.evaluate("document.querySelector('#fels').dispatchEvent(new Event('change', { bubbles: true }))")
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.zones.shift === 20', timeout=300000)
    page.wait_for_timeout(800)
    r3 = page.evaluate("() => ({ m: window.__kunde.S.built.meta, stale: window.__kunde.stale(), live: window.__kunde.preview().live, issues: window.__kunde.S.built.report.issues })")
    check(r3['m']['zones']['lines']['rock'] < r2['m']['zones']['lines']['rock'] - 50 and not r3['stale'] and not r3['live'] and not r3['issues'] and page.inner_text('#fels-info') == sofort, f"Kunde: Regler „mehr“ – Fels ab {r3['m']['zones']['lines']['rock']} statt {r2['m']['zones']['lines']['rock']} m, Angaben wie in der Sofortansicht")
    check('mehr als vorgeschlagen' in page.inner_text('#zusammenfassung'), 'Kunde: Fels und Schnee in der Zusammenfassung')
    r2 = r3

    # ---------------------------------------------------------------- Flüsse aus- und wieder einschalten (hier fließt der Inn)
    w0 = page.evaluate("() => ({ r: window.__kunde.S.built.meta.rivers, l: window.__kunde.S.built.meta.lakes, c: window.__kunde.S.built.meta.riverColor })")
    check(w0['r'] and not w0['l'] and w0['c']['colored'] >= 60 and page.is_visible('#s-wasser') and page.inner_text('#wasser-titel') == 'Flüsse' and page.is_checked('#w-rivers') and page.is_hidden('label:has(#w-lakes)'),
          f"Kunde: Schalter „Flüsse“ (nur, was es auf der Karte gibt; der Inn ist zu {w0['c']['colored']} % blau)")
    page.click('label:has(#w-rivers)')
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.rivers === false', timeout=300000)
    page.wait_for_timeout(600)
    w1 = page.evaluate("() => ({ p: window.__kunde.S.params.water, b: window.__kunde.S.builtParams.water, i: window.__kunde.S.built.report.issues, phase: window.__kunde.S.phase, stale: window.__kunde.stale() })")
    check(w1['p']['rivers'] == 'off' and w1['b']['rivers'] == 'off' and w1['p']['lakes'] and not w1['i'] and not w1['stale'] and w1['phase'] == 'ansehen' and not page.is_checked('#w-rivers') and page.is_visible('label:has(#w-rivers)') and abrufe(z) == ab0,
          'Kunde: Flüsse aus – neu gerechnet, ohne Abruf, der Schalter bleibt da')
    zus = page.inner_text('#zusammenfassung')
    check('ohne Flüsse' in zus and 'Marineblau (Schrift, Markierung)' in zus, 'Kunde: „ohne Flüsse“ in der Zusammenfassung, Marineblau nur noch für Schrift und Markierung')
    page.screenshot(path=f'{OUT}/t07b_kunde_ohne_fluesse.png')
    page.click('label:has(#w-rivers)')
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.rivers === true', timeout=300000)
    page.wait_for_timeout(600)
    r2 = page.evaluate("() => ({ m: window.__kunde.S.built.meta })")
    check('ohne Flüsse' not in page.inner_text('#zusammenfassung') and r2['m']['riverColor'] == w0['c'] and page.evaluate("window.__kunde.S.params.water.rivers") == 'color', 'Kunde: Flüsse wieder an, wie vorher')

    # ---------------------------------------------------------------- Auftrag abschicken
    page.fill('#wunsch', 'Bitte als Geschenk verpacken – das Herz genau auf die Hütte.')
    with page.expect_download(timeout=300000) as d:
        page.click('#btn-weiter')
    zk = os.path.join(OUT, d.value.suggested_filename)
    d.value.save_as(zk)
    page.wait_for_selector('#fertig[open]', timeout=30000)
    page.wait_for_timeout(400)
    page.screenshot(path=f'{OUT}/t08_kunde_fertig.png')
    zf = zipfile.ZipFile(zk)
    namen = zf.namelist()
    j = json.loads(zf.read('auftrag.json'))
    a = j['auftrag']
    mf = [n for n in namen if n.endswith('.3mf')]
    check(len(mf) == 1 and mf[0].startswith(a['nummer'] + '_Topografie_Testtour_Nordkette') and {'auftrag.json', 'vorschau.png', 'LIESMICH.txt'} <= set(namen), f'Kunde: Auftragspaket vollständig ({namen})')
    check(a['nummer'].startswith('TO-') and a['produkt'] == '3D-Reliefkarte' and 'Geschenk' in a['kommentar'] and a['quelle'].startswith('Kundenversion'), f"Kunde: Auftragsnummer {a['nummer']}, Wunsch im Auftrag")
    check(j['app'] == 'Topografie-Generator' and j['params']['relief']['adjust'] == 40 and j['params']['zones']['shift'] == 20 and j['dem']['dem']['look'] == 3 and j['params']['gpx']['enabled'] and j.get('track') and j.get('dem') and j.get('water'), 'Kunde: Auftragsdatei mit Einstellungen, Höhendaten, Gewässern und Strecke')
    lies = zf.read('LIESMICH.txt').decode('utf-8')
    check(all(t in lies for t in ['3D-Reliefkarte', 'Relief:', 'Regler +40 %', 'Fels und Schnee: mehr als vorgeschlagen', 'Rot (Strecke, einzeln', 'Reinigungsturm an', 'Geschenk', 'Geländemodelle über Mapterhorn', '5 Rot (PLA Basic)', 'Strecke von oben in die Nut drücken']), 'Kunde: LIESMICH mit Zusammenfassung, Wunsch, Druckhinweisen und Quellen')
    pfad = os.path.join(OUT, 'kunde.3mf')
    open(pfad, 'wb').write(zf.read(mf[0]))
    pruefe_3mf(pfad, 'Kunde')
    open(os.path.join(OUT, 't09_kunde_vorschau.png'), 'wb').write(zf.read('vorschau.png'))
    page.click('#fertig-ok')
    check(page.evaluate("window.__kunde.S.phase") == 'gestalten', 'Kunde: „Weiter gestalten“ führt zurück zur Karte')

    # ---------------------------------------------------------------- Seite neu laden: Stand bleibt, Strecke nicht
    page.wait_for_timeout(600)
    page.reload()
    page.wait_for_function('window.__kunde !== undefined', timeout=30000)
    page.wait_for_timeout(600)
    p = page.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'rect' and p['text']['top'] == 'Unsere Nordkette' and p['relief']['adjust'] == 40 and p['mark']['enabled'] and not p['gpx']['enabled'] and [f['color'] for f in p['filaments']][2] == GRAU,
          'Kunde: Nach dem Neuladen steht die Gestaltung wieder da (ohne Strecke, wieder Grau)')
    check(page.evaluate("localStorage.getItem('topografie.params')") is None, 'Kunde: eigener Speicherplatz im Browser (die interne Fassung bleibt unberührt)')

    # ---------------------------------------------------------------- Flüsse und Seen: Achensee und Inn, beide aus; der Stand bleibt
    page.evaluate("window.__kunde.pick({ lat: 47.43, lon: 11.735, name: 'Achensee, Tirol', short: 'Achensee', bbox: [47.35, 11.62, 47.51, 11.85] })")
    page.wait_for_timeout(300)
    page.click('#btn-weiter')
    page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
    page.wait_for_timeout(800)
    w2 = page.evaluate("() => ({ m: window.__kunde.S.built.meta, i: window.__kunde.S.built.report.issues })")
    check(w2['m']['rivers'] and w2['m']['lakes'] == 1 and not w2['i'] and page.inner_text('#wasser-titel') == 'Flüsse und Seen' and page.is_visible('label:has(#w-rivers)') and page.is_visible('label:has(#w-lakes)') and 'Meer' not in page.inner_text('#wasser-info'),
          f"Kunde: am Achensee beide Schalter ({page.inner_text('#wasser-info')})")
    page.screenshot(path=f'{OUT}/t08b_kunde_achensee.png')
    page.click('label:has(#w-lakes)')
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.lakes === 0', timeout=300000)
    page.wait_for_timeout(300)
    check(page.evaluate('window.__kunde.S.built.meta.rivers') and 'ohne Seen' in page.inner_text('#zusammenfassung') and 'Gewässer' in page.inner_text('#zusammenfassung'), 'Kunde: Seen aus, die Flüsse bleiben')
    page.click('label:has(#w-rivers)')
    page.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.rivers === false', timeout=300000)
    page.wait_for_timeout(600)
    check('ohne Flüsse und Seen' in page.inner_text('#zusammenfassung') and not page.is_checked('#w-rivers') and not page.is_checked('#w-lakes') and page.is_visible('label:has(#w-lakes)'), 'Kunde: beides aus, beide Schalter bleiben')
    page.reload()
    page.wait_for_function('window.__kunde !== undefined', timeout=30000)
    w3 = page.evaluate('window.__kunde.S.params.water')
    check(w3['rivers'] == 'off' and w3['lakes'] is False and w3['sea'] is True, f'Kunde: Nach dem Neuladen bleiben die Schalter, wie sie waren ({w3})')
    ctx.close()
    return zk, a, r2['m']


def intern(br, base, z, errors, zk, a, mk):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, device_scale_factor=1)
    netz.routen(ctx, base, z)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('Intern: ' + str(e)))
    page.on('console', lambda m: errors.append('Intern Konsole: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

    # ---------------------------------------------------------------- Auftrag öffnen (Startseite)
    page.goto(f'{base}/intern/index.html')
    page.wait_for_timeout(300)
    check(page.is_visible('#go-topografie') and 'Topografie' in page.inner_text('.kopf nav'), 'Intern Startseite: Kachel und Kopfzeile „Topografie“')
    page.screenshot(path=f'{OUT}/t10_intern_start.png')
    with page.expect_navigation(timeout=30000):
        page.set_input_files('#auftrag-datei', zk)
    page.wait_for_function('window.__app !== undefined && window.__app.S.auftrag', timeout=30000)
    page.wait_for_timeout(700)
    check(page.url.endswith('/intern/topografie.html'), f'Intern: Startseite öffnet die Topografie ({page.url})')
    ip = page.evaluate('() => ({ p: window.__app.S.params, track: !!window.__app.S.track, dem: !!window.__app.S.dem, water: !!window.__app.S.water })')
    p = ip['p']
    check(p['shape'] == 'rect' and p['text']['top'] == 'Unsere Nordkette' and p['relief']['adjust'] == 40 and p['mark']['enabled'] and p['gpx']['enabled'] and ip['track'] and ip['dem'] and ip['water'],
          'Intern: Einstellungen, Höhendaten, Gewässer und Strecke aus dem Auftrag übernommen')
    box = page.inner_text('#kunde-box')
    check(page.is_visible('#kunde-box') and 'Geschenk' in box and a['nummer'] in box, 'Intern: Kasten „Kundenauftrag“ mit Wunsch')
    check(page.input_value('[data-p="relief.adjust"]') == '40' and '+40 %' in page.inner_text('#adjust-out'), 'Intern: Relief-Regler zeigt +40 %')
    ab0 = abrufe(z)
    page.click('#btn-build')
    page.wait_for_function(FERTIG, timeout=300000)
    page.wait_for_timeout(1200)
    r = page.evaluate("() => ({ m: window.__app.S.built.meta, issues: window.__app.S.built.report.issues, swaps: window.__app.S.built.report.plates[0].swaps })")
    check('Modell fertig' in page.inner_text('#status') and abrufe(z) == ab0, f"Intern: Modell ohne neuen Abruf ({page.inner_text('#status')})")
    check(abs(r['m']['reliefMM'] - mk['reliefMM']) < 0.6 and not r['issues'], f"Intern: dasselbe Relief wie in der Kundenversion ({r['m']['reliefMM']:.1f} / {mk['reliefMM']:.1f} mm)")
    check(r['m']['zones']['lines'] == mk['zones']['lines'] and r['m']['zones']['shift'] == 20 and r['m']['insert'] == mk['insert'], f"Intern: dieselben Farbgrenzen und derselbe Streifen ({r['m']['zones']['lines']})")
    page.screenshot(path=f'{OUT}/t11_intern_auftrag.png')

    # ---------------------------------------------------------------- Passprobe für die Nut
    page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
    with page.expect_download(timeout=120000) as d:
        page.click('#btn-passprobe')
    pfad = os.path.join(OUT, 'passprobe.3mf')
    d.value.save_as(pfad)
    check(d.value.suggested_filename == 'Passprobe_Strecke.3mf' and page.evaluate('window.__app.S.built !== null'), 'Intern: Passprobe geladen, das Modell bleibt')
    pruefe_3mf(pfad, 'Passprobe')

    # ---------------------------------------------------------------- Strecke weg: Fels grau; Regler für Schnee, Fels und Übergang
    page.click('#btn-gpx-del')
    page.click('#btn-zones-auto')
    page.evaluate("""() => { const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      set('#gw-km', '45'); set('[data-p="width"]', 200); set('[data-p="relief.adjust"]', 0); }""")
    page.locator('#shape-seg button[data-shape="square"]').dispatch_event('click')
    page.evaluate("window.__app.S.params.center = { lat: 47.27, lon: 11.45 }; window.__app.writeForm(); window.__app.paramsChanged(true, true);")
    page.click('#btn-build')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && !window.__app.S.built.meta.gpx", timeout=300000)
    page.wait_for_timeout(800)
    BAU = "() => ({ m: window.__app.S.built.meta, swaps: window.__app.S.built.report.plates[0].swaps, fil: window.__app.S.builtParams.filaments.map(f => f.color), issues: window.__app.S.built.report.issues })"
    b0 = page.evaluate(BAU)
    m0 = b0['m']
    check(b0['fil'][2] == GRAU and len(b0['fil']) == 4 and m0['zones']['rock'] and 1900 < m0['zones']['rock']['m'] < 2400 and not b0['issues'], f"Intern: ohne Strecke vier Farben, Fels in Grau ab {m0['zones']['rock']['m']} m ({m0['zones']['rock']['share']} % der Fläche)")
    check(m0['relief']['auto'] >= 1 and 0.04 * 176 <= m0['reliefMM'] <= 0.15 * 176, f"Intern: Automatik – Relief {m0['reliefMM']:.1f} mm ({m0['exaggeration']}-fach, Regel {m0['relief']['rule']})")
    check('Fels' in page.inner_text('#zones-info') and '(Automatik)' in page.inner_text('#snow-out') and 'mm hoch' in page.inner_text('#relief-info'), f"Intern: Ergebnis der Automatik unter den Reglern ({page.inner_text('#snow-out')}, {page.inner_text('#zones-info')[:60]})")
    page.screenshot(path=f'{OUT}/t12_intern_automatik.png')
    # Schneeregler ziehen: Die Vorschau färbt sofort um, das Modell bleibt vorerst
    page.evaluate("""() => { const e = document.querySelector('#snow-at'); e.value = 2100; e.dispatchEvent(new Event('input', { bubbles: true })); }""")
    page.wait_for_function('window.__app.preview.live === true', timeout=10000)
    st = page.evaluate("() => ({ stale: window.__app.zonesStale(), m: window.__app.S.built.meta.zones.lines.snow, on: window.__app.preview.uni.zOn.value })")
    check(st['stale'] and st['on'] == 1 and st['m'] > 2300 and page.inner_text('#snow-out') == '2.100 m' and 'statt' in page.inner_text('#zones-info'), f"Intern: Schneeregler färbt die Vorschau sofort um ({page.inner_text('#zones-info')})")
    schaetzung = int(re.search(r'Etwa (\d+) Farbwechsel', page.inner_text('#zones-info')).group(1))
    page.screenshot(path=f'{OUT}/t12b_intern_sofort.png')
    page.evaluate("document.querySelector('#snow-at').dispatchEvent(new Event('change', { bubbles: true }))")
    with page.expect_download(timeout=300000) as d:
        page.click('#dl-3mf')
    b1 = page.evaluate(BAU)
    check(abs(b1['m']['zones']['lines']['snow'] - 2100) <= 1 and not page.evaluate('window.__app.zonesStale()') and abs(b1['swaps'] - schaetzung) <= 4, f"Intern: Herunterladen rechnet das Modell mit den neuen Farben (Schnee ab {b1['m']['zones']['lines']['snow']} m, {b1['swaps']} Farbwechsel, geschätzt {schaetzung})")
    page.click('#btn-zones-auto')
    page.wait_for_timeout(600)
    check('(Automatik)' in page.inner_text('#snow-out') and page.is_hidden('#zones-auto-row'), 'Intern: „Zurück zur Automatik“')
    page.evaluate("""() => { const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      set('[data-p="relief.adjust"]', -50); set('#rock-at', 1600); }""")
    page.click('#btn-build')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && window.__app.S.built.meta.relief.adjust === -50", timeout=300000)
    b1 = page.evaluate(BAU)
    m1 = b1['m']
    check(abs(m1['reliefMM'] / m0['reliefMM'] - 0.5) < 0.05, f"Intern: Relief-Regler −50 % halbiert das Relief ({m0['reliefMM']:.1f} -> {m1['reliefMM']:.1f} mm)")
    check(m1['zones']['lines']['rock'] == 1600 and m1['zones']['rock']['share'] > m0['zones']['rock']['share'] * 1.3, f"Intern: Felsregler – Fels ab {m1['zones']['rock']['m']} statt {m0['zones']['rock']['m']} m ({m1['zones']['rock']['share']} % statt {m0['zones']['rock']['share']} %)")
    page.click('#btn-zones-auto')
    page.evaluate("""() => { const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      set('[data-p="relief.adjust"]', 0); set('[data-p="zones.blend"]', 0); }""")
    page.click('#btn-build')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && window.__app.S.built.meta.zones.blend === 0", timeout=300000)
    b2 = page.evaluate(BAU)
    check(b2['swaps'] < b0['swaps'] - 15 and b2['m']['zones']['layers'] <= 2, f"Intern: gerade Farbgrenzen sparen Farbwechsel ({b0['swaps']} natürlich, {b2['swaps']} gerade)")

    # ---------------------------------------------------------------- Prüfbericht und Downloads
    page.click('[data-tab="report"]')
    page.wait_for_timeout(300)
    rep = page.inner_text('#report')
    check(all(t in rep for t in ['Prüfbericht', 'Filamentwechsel', 'Reinigungsturm', 'Höhenfarben', 'Sockel bis', 'So geht es weiter']), 'Intern: Prüfbericht mit Relief, Höhenfarben, Aufbau, Platte und Anleitung')
    page.screenshot(path=f'{OUT}/t13_intern_bericht.png')
    with page.expect_download(timeout=300000) as d:
        page.click('#dl-3mf')
    pfad = os.path.join(OUT, 'intern.3mf')
    d.value.save_as(pfad)
    check(d.value.suggested_filename == 'Topografie_Testtour_Nordkette.3mf', f'Intern: Projektdatei heißt {d.value.suggested_filename}')
    pruefe_3mf(pfad, 'Intern')
    with page.expect_download(timeout=300000) as d:
        page.click('#dl-stl')
    stl = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read())).namelist()
    check(sum(1 for n in stl if n.endswith('.stl')) >= 4, f'Intern: STL-Einzelteile ({len(stl)} Dateien: {stl[:6]})')
    with page.expect_download(timeout=300000) as d:
        page.click('#dl-all')
    alles = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    an = alles.namelist()
    check({'vorschau.png', 'pruefbericht.json', 'auftrag.json', 'LIESMICH.txt'} <= set(an) and any(n.endswith('.3mf') for n in an) and any(n.endswith('_STL_Einzelteile.zip') for n in an), f'Intern: „Alles (.zip)“ vollständig ({an})')
    lies = alles.read('LIESMICH.txt').decode('utf-8')
    check(all(t in lies for t in [f'Topografie-Generator {VERSION}', 'Relief', 'Höhenfarben', 'Drucken:', 'Quellen']), 'Intern: LIESMICH mit Relief, Höhenfarben, Drucken und Quellen')
    ja = json.loads(alles.read('auftrag.json'))
    check(ja['auftrag']['nummer'] == a['nummer'] and ja['params']['zones']['blend'] == 0, 'Intern: Auftragsdatei im Paket gehört zum erzeugten Modell und behält die Kundenangaben')
    page.click('#btn-zones-auto')
    with page.expect_download(timeout=60000) as d:
        page.click('#btn-save')
    js = json.load(open(d.value.path(), encoding='utf-8'))
    check(js.get('auftrag', {}).get('nummer') == a['nummer'] and js['params']['zones']['blend'] == 50, 'Intern: „Auftrag speichern“ behält die Kundenangaben und nimmt die aktuellen Einstellungen')

    # ---------------------------------------------------------------- Auftrag von früher (ohne dem.look): behält seine Farbgrenzen
    alt = json.loads(zipfile.ZipFile(zk).read('auftrag.json'))
    alt['dem']['dem'].pop('look', None)
    alt['params']['zones'] = {'rock': True, 'snow': True, 'shift': 10, 'natural': True}
    alt['params']['gpx'].pop('insert', None)
    alt['params']['gpx']['style'] = 'color'
    alt.pop('auftrag', None)
    page.evaluate('(j) => { window.__app.openOrder(j); return window.__app.generate(false); }', alt)
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built", timeout=300000)
    al = page.evaluate("() => ({ z: window.__app.S.built.meta.zones, platten: window.__app.S.built.plates.map(q => q.name), fil: window.__app.S.builtParams.filaments.map(f => f.color), live: !!window.__app.S.live })")
    check(al['z']['look'] == 1 and al['z']['shift'] == 10 and al['platten'] == ['Topografie'] and al['fil'] == ['#FFFFFF', '#0078BF', '#DE4343', '#61C680'] and not al['live'], f"Intern: alter Auftrag – Strecke aufgedruckt, Farbgrenzen wie damals ({al['platten']})")
    check(page.is_visible('.zonen-alt') and page.is_hidden('.zonen-neu'), 'Intern: alter Auftrag zeigt die alten Regler')
    page.click('#btn-zones-neu')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && window.__app.S.built.meta.zones.look === 2", timeout=300000)
    page.wait_for_timeout(400)
    check(page.is_hidden('.zonen-alt') and page.is_visible('.zonen-neu') and page.evaluate('window.__app.S.params.zones.shift') == 0, 'Intern: „Auf die neuen Übergänge umstellen“')
    page.click('#btn-gpx-del')

    # ---------------------------------------------------------------- Insel: Landmassen, nur die Mitte
    page.evaluate("window.__app.S.params.center = { lat: 49.4, lon: 1.1 }; window.__app.S.params.name = 'Insel'; window.__app.S.params.text.top = 'INSEL'; window.__app.writeForm();")
    page.evaluate("""() => { const e = document.querySelector('#gw-km'); e.value = '400'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }""")
    page.click('[data-tab="map"]')
    page.evaluate("document.querySelector('#btn-land').scrollIntoView()")
    page.click('#btn-land')
    page.wait_for_function('window.__app.S.lands !== null && !window.__app.S.busy', timeout=120000)
    L0 = page.evaluate('window.__app.S.lands.comps.map(c => ({ id: c.id, whole: c.whole, dropped: c.dropped }))')
    check(len(L0) == 2 and sum(1 for c in L0 if c['whole']) == 1, f'Intern: Landmassen im Ausschnitt – Insel ganz auf der Karte, Festland angeschnitten ({L0})')
    page.screenshot(path=f'{OUT}/t14_intern_landmassen.png')
    page.click('#btn-land-main')
    page.wait_for_function('window.__app.S.lands !== null && !window.__app.S.busy && window.__app.S.params.land.keepOnly', timeout=120000)
    L1 = page.evaluate('window.__app.S.lands.comps.map(c => ({ whole: c.whole, dropped: c.dropped }))')
    check(all(c['dropped'] != c['whole'] for c in L1), f'Intern: „Nur Landmasse in der Mitte“ – die Insel bleibt, das angeschnittene Festland wird Meer ({L1})')
    page.click('#btn-build')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && window.__app.S.built.params.name === 'Insel'", timeout=300000)
    page.wait_for_timeout(1200)
    bi = page.evaluate("() => ({ m: window.__app.S.built.meta, issues: window.__app.S.built.report.issues, swaps: window.__app.S.built.report.plates[0].swaps, warn: window.__app.S.built.warnings })")
    mi = bi['m']
    check(mi['land'] and mi['land']['dropped'] == 1 and mi['land']['total'] == 2 and not bi['issues'], f"Intern: Insel ohne Festland gebaut ({mi['land']}, {bi['swaps']} Farbwechsel)")
    check(mi['relief']['auto'] > 3 and mi['relief']['rule'] == 'ziel' and 0.03 * 176 <= mi['reliefMM'] <= 0.11 * 176, f"Intern: flache Insel auf 400 km wird überhöht ({mi['exaggeration']}-fach, {mi['reliefMM']:.1f} mm)")
    check(z.get('naturalearth', 0) >= 3, f"Intern: ab 60 km Kartenbreite Gewässer aus Natural Earth ({z.get('naturalearth', 0)} Abrufe)")
    page.screenshot(path=f'{OUT}/t15_intern_insel.png')

    # ---------------------------------------------------------------- Farbvorlage
    page.evaluate("document.querySelector('#preset').scrollIntoView()")
    vor = page.evaluate("[...document.querySelectorAll('#preset option')].map(o => o.value)")
    page.select_option('#preset', vor[1])
    p = page.evaluate('window.__app.S.params')
    check(p['palette'] == 'manual' and len(vor) >= 4, f"Intern: Farbvorlage „{vor[1]}“ schaltet auf eigene Farben ({[f['label'] for f in p['filaments']]})")
    page.select_option('#preset', vor[0])
    p = page.evaluate('window.__app.S.params')
    check(p['palette'] == 'auto' and [f['color'] for f in p['filaments']] == ['#FFFFFF', '#0078BF', GRAU, '#61C680'], 'Intern: zurück auf Standard – Weiß, Marineblau, Grau, Grün')
    # Seite neu: eigener Speicherplatz, Stand bleibt
    page.wait_for_timeout(600)
    page.reload()
    page.wait_for_function('window.__app !== undefined', timeout=30000)
    check(page.evaluate('window.__app.S.params.name') == 'Insel' and page.evaluate("localStorage.getItem('kunde.topografie.v1')") is None, 'Intern: Stand bleibt nach dem Neuladen (eigener Speicherplatz, die Kundenversion bleibt unberührt)')
    ctx.close()


def kunde_handy(br, base, z, errors):
    m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    netz.routen(m, base, z)
    mp = m.new_page()
    mp.on('pageerror', lambda e: errors.append('Handy: ' + str(e)))
    finger = K.Finger(m, mp)
    mp.goto(f'{base}/kunde/index.html')
    mp.wait_for_timeout(400)
    K.pruefe_layout(mp, 'Handy Startseite (drei Kacheln)')
    mp.screenshot(path=f'{OUT}/t20_handy_start.png', full_page=True)
    mp.goto(f'{base}/kunde/topografie.html')
    mp.wait_for_function('window.__kunde !== undefined', timeout=30000)
    mp.wait_for_timeout(900)
    K.pruefe_layout(mp, 'Handy Reliefkarte')
    mp.screenshot(path=f'{OUT}/t21_handy_karte.png')
    mp.tap('#q')
    mp.keyboard.type('Karwendel')
    mp.tap('#btn-suche')
    mp.wait_for_selector('#treffer li[data-i]', timeout=10000)
    mp.tap('#treffer li[data-i="0"]')
    mp.wait_for_timeout(500)
    check(mp.evaluate('window.__kunde.S.params.name') == 'Karwendel', 'Handy: Suche per Tippen')
    mp.evaluate('window.scrollTo(0, 0)')
    mp.wait_for_timeout(300)
    b = mp.locator('#buehne').bounding_box()
    c0 = mp.evaluate('window.__kunde.S.params.center')
    finger.ziehen(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.55, b['x'] + b['width'] * 0.4, b['y'] + b['height'] * 0.45)
    c1 = mp.evaluate('window.__kunde.S.params.center')
    check(abs(c1['lat'] - c0['lat']) + abs(c1['lon'] - c0['lon']) > 1e-3, f"Handy: Karte mit einem Finger verschieben ({c0['lat']:.4f} -> {c1['lat']:.4f})")
    gw0 = mp.evaluate('window.__kunde.S.params.groundWidth')
    finger.spreizen(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.5, 60, 200)
    gw1 = mp.evaluate('window.__kunde.S.params.groundWidth')
    check(gw1 < gw0 * 0.8, f'Handy: Karte mit zwei Fingern zoomen ({gw0} -> {gw1} m)')
    mp.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Karwendel, Tirol', short: 'Karwendel', bbox: [47.14, 11.27, 47.40, 11.63] })")
    for sel in ['#formen .opt[data-v="square"]', '#groessen .opt[data-v="S"]', '#halt .opt[data-v="stehen"]', '#schriften .opt[data-v="pacifico"]', '#markierung .opt[data-v="pin"]']:
        mp.tap(sel)
        mp.wait_for_timeout(150)
    p = mp.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'square' and p['width'] == 150 and p['mount']['feet'] and p['text']['font'] == 'pacifico' and p['mark']['shape'] == 'pin', 'Handy: Form, Größe, Füße, Schrift, Pin per Tippen')
    K.fuss_frei(mp, 'Handy Reliefkarte')
    mp.screenshot(path=f'{OUT}/t22_handy_gestaltet.png', full_page=True)
    mp.tap('#btn-weiter')
    mp.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
    mp.wait_for_timeout(1000)
    r = mp.evaluate("() => ({ d: window.__kunde.S.builtParams.detail, m: window.__kunde.S.built.meta, issues: window.__kunde.S.built.report.issues, platten: window.__kunde.S.built.plates.length })")
    check(r['d'] == 'mid' and not r['issues'] and r['platten'] == 2 and r['m']['stand'] == 'feet' and r['m']['heights']['frame'] == 4, f"Handy: Modell mit etwas gröberem Raster (schont den Speicher), Standfüße auf eigener Platte, Rahmen 4 mm ({r['m']['ms'] / 1000:.1f} s)")
    K.pruefe_layout(mp, 'Handy Reliefkarte 3D-Ansicht')
    mp.screenshot(path=f'{OUT}/t23_handy_3d.png')  # fürs README: Ansicht, wie sie nach dem Rechnen erscheint
    cam = "() => { const p = window.__kunde.preview(); const c = p.camera.position, t = p.controls.target; return { x: c.x, y: c.y, z: c.z, d: c.distanceTo(t) }; }"
    v = mp.locator('#view3d').bounding_box()
    k0 = mp.evaluate(cam)
    finger.ziehen(v['x'] + v['width'] * 0.35, v['y'] + v['height'] * 0.5, v['x'] + v['width'] * 0.7, v['y'] + v['height'] * 0.55)
    k1 = mp.evaluate(cam)
    check(abs(k1['x'] - k0['x']) + abs(k1['y'] - k0['y']) > 5, 'Handy: 3D-Modell mit einem Finger drehen')
    finger.spreizen(v['x'] + v['width'] * 0.5, v['y'] + v['height'] * 0.5, 60, 200)
    k2 = mp.evaluate(cam)
    check(k2['d'] < k1['d'] - 1, f"Handy: 3D-Modell mit zwei Fingern zoomen ({k1['d']:.0f} -> {k2['d']:.0f} mm)")
    mp.screenshot(path=f'{OUT}/t23b_handy_3d_gedreht.png')
    rb = mp.locator('#relief').bounding_box()
    check(rb['height'] >= 28 and rb['width'] > 180, f"Handy: Relief-Regler gut greifbar ({rb['width']:.0f} × {rb['height']:.0f} px)")
    regler(mp, '#relief', -30)
    mp.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.relief.adjust === -30', timeout=300000)
    check(abs(mp.evaluate('window.__kunde.S.built.meta.reliefMM') / r['m']['reliefMM'] - 0.7) < 0.06, 'Handy: Relief-Regler −30 % rechnet neu')
    # Schalter „Flüsse“: ganze Zeile antippbar, die 3D-Ansicht bleibt daneben stehen
    mp.locator('#s-wasser').scroll_into_view_if_needed()
    mp.wait_for_timeout(400)
    sb = mp.locator('label:has(#w-rivers)').bounding_box()
    check(sb and sb['height'] >= 40 and sb['width'] >= 90 and mp.evaluate('document.documentElement.scrollWidth') <= 390, f"Handy: Schalter „Flüsse“ gut antippbar ({sb['width']:.0f} × {sb['height']:.0f} px)")
    K.pruefe_layout(mp, 'Handy Reliefkarte Schalter')
    mp.screenshot(path=f'{OUT}/t23c_handy_schalter.png')
    mp.tap('label:has(#w-rivers)')
    mp.wait_for_function('!window.__kunde.S.busy && window.__kunde.S.built && window.__kunde.S.built.meta.rivers === false', timeout=300000)
    check(not mp.is_checked('#w-rivers') and 'ohne Flüsse' in mp.inner_text('#zusammenfassung'), 'Handy: Flüsse per Tippen aus')
    mp.tap('#wunsch')
    mp.keyboard.type('Bitte gut verpacken.')
    K.fuss_frei(mp, 'Handy Reliefkarte 3D-Ansicht')
    with mp.expect_download(timeout=300000) as d:
        mp.tap('#btn-weiter')
    zh = os.path.join(OUT, 'handy_' + d.value.suggested_filename)
    d.value.save_as(zh)
    mp.wait_for_selector('#fertig[open]', timeout=30000)
    mp.wait_for_timeout(500)
    mp.screenshot(path=f'{OUT}/t24_handy_fertig.png')
    j = json.loads(zipfile.ZipFile(zh).read('auftrag.json'))
    check(j['auftrag']['kommentar'] == 'Bitte gut verpacken.' and j['params']['mount']['feet'] and j['params']['relief']['adjust'] == -30 and j['params']['detail'] == 'mid' and j['params']['water']['rivers'] == 'off' and j['params']['water']['lakes'],
          'Handy: Auftrag vollständig (Wunsch, Standfüße, Regler, Schalter, Detailgrad wie gerechnet)')
    mh = mp.evaluate("() => ({ m: window.__kunde.S.built.meta, swaps: window.__kunde.S.built.report.plates[0].swaps })")
    lies = zipfile.ZipFile(zh).read('LIESMICH.txt').decode('utf-8')
    check('Platte 2 (Standfüße' in lies and 'Standfüße links und rechts' in lies, 'Handy: LIESMICH nennt die Platte mit den Standfüßen')
    m.close()
    for (w, h, name) in [(320, 568, 'klein'), (844, 390, 'quer'), (768, 1024, 'tablet')]:
        c = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        netz.routen(c, base, z)
        pg = c.new_page()
        pg.on('pageerror', lambda e: errors.append(f'{name}: ' + str(e)))
        pg.goto(f'{base}/kunde/topografie.html')
        pg.wait_for_function('window.__kunde', timeout=60000)
        pg.wait_for_timeout(700)
        K.pruefe_layout(pg, f'{name} {w}×{h} Reliefkarte')
        hb = pg.locator('.buehne').bounding_box()
        fb = pg.locator('.leiste-fuss').bounding_box()
        check(hb['height'] >= 290 and fb['y'] + fb['height'] <= h + 1, f"{name}: Bühne {hb['height']:.0f} px hoch, Fußzeile im Bild")
        pg.screenshot(path=f'{OUT}/t25_{name}.png')
        c.close()
    return zh, mh


def intern_handy(br, base, z, errors, zh, mh):
    """Auftrag vom Handy am Rechner öffnen: dasselbe Modell (gleiches Raster), ohne neuen Abruf."""
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, device_scale_factor=1)
    netz.routen(ctx, base, z)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('Intern (Handy-Auftrag): ' + str(e)))
    page.goto(f'{base}/intern/index.html')
    page.wait_for_timeout(300)
    with page.expect_navigation(timeout=30000):
        page.set_input_files('#auftrag-datei', zh)
    page.wait_for_function('window.__app !== undefined && window.__app.S.auftrag', timeout=30000)
    page.wait_for_timeout(700)
    ab0 = abrufe(z)
    page.click('#btn-build')
    page.wait_for_function(FERTIG, timeout=300000)
    page.wait_for_timeout(800)
    r = page.evaluate("() => ({ d: window.__app.S.builtParams.detail, m: window.__app.S.built.meta, issues: window.__app.S.built.report.issues, swaps: window.__app.S.built.report.plates[0].swaps, platten: window.__app.S.built.plates.length })")
    check(abrufe(z) == ab0, 'Intern: Auftrag vom Handy ohne neuen Abruf erzeugt')
    check(r['d'] == 'mid' and abs(r['m']['reliefMM'] - mh['m']['reliefMM']) < 0.05 and r['m']['exaggeration'] == mh['m']['exaggeration'] and r['swaps'] == mh['swaps'] and r['platten'] == 2 and not r['issues'],
          f"Intern: Auftrag vom Handy ergibt dasselbe Modell (Relief {r['m']['reliefMM']:.2f} / {mh['m']['reliefMM']:.2f} mm, {r['swaps']} / {mh['swaps']} Farbwechsel, Raster wie am Handy)")
    ctx.close()


def kunde_karten(br, base, z, errors):
    """Kundenversion am Handy: ohne Rahmen, drei Waben nebeneinander."""
    m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    netz.routen(m, base, z)
    mp = m.new_page()
    mp.on('pageerror', lambda e: errors.append('Karten Handy: ' + str(e)))
    mp.goto(f'{base}/kunde/topografie.html')
    mp.wait_for_function('window.__kunde !== undefined', timeout=30000)
    mp.wait_for_timeout(700)
    mp.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Karwendel, Tirol', short: 'Karwendel', bbox: [47.20, 11.36, 47.34, 11.54] })")
    check(mp.is_hidden('#mehrere') and mp.is_hidden('#text-frei'), 'Karten: mit Rahmen kein Knopf zum Anfügen')
    for sel in ['#formen .opt[data-v="hex"]', '#groessen .opt[data-v="S"]', '#halt .opt[data-v="frei"]']:
        mp.tap(sel)
        mp.wait_for_timeout(150)
    p0 = mp.evaluate('window.__kunde.S.params')
    check(not p0['frame']['enabled'] and p0['mount']['hanger'] and not p0['mount']['keyholes'] and p0['filaments'][-1]['label'] == 'Jadeweiß' and mp.is_visible('#mehrere') and mp.is_visible('#t-name') and mp.is_hidden('#t-oben') and mp.input_value('#t-name') == 'Karwendel',
          'Karten: ohne Rahmen – Aufhänger, Name nur auf der Rückseite, „Karten anfügen“')
    K.pruefe_layout(mp, 'Handy ohne Rahmen')
    mp.tap('#btn-mehr')
    mp.wait_for_timeout(900)
    lage = """() => { const b = document.querySelector('#buehne').getBoundingClientRect(); return [...document.querySelectorAll('.plaetze > button')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.className, w: r.width, h: r.height, drin: r.left >= b.left && r.right <= b.right + 0.5 && r.top >= b.top && r.bottom <= b.bottom + 0.5, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); }"""
    k = mp.evaluate(lage)
    check(sum(1 for q in k if 'plus' in q['t']) == 6 and all(q['drin'] and min(q['w'], q['h']) >= 44 for q in k) and mp.evaluate('scrollY') < 5, f'Karten: sechs + rund um die Wabe, alle im Bild und mindestens 44 px groß, die Seite springt zur Karte ({len(k)} Knöpfe)')
    mp.screenshot(path=f'{OUT}/t30_handy_anfuegen.png')
    mp.locator('.platz-plus').nth(0).tap()
    mp.wait_for_timeout(300)
    mp.locator('.platz-plus').nth(4).tap()
    mp.wait_for_timeout(400)
    p = mp.evaluate('window.__kunde.S.params')
    k = mp.evaluate(lage)
    d = min(((a['x'] - b['x']) ** 2 + (a['y'] - b['y']) ** 2) ** 0.5 for i, a in enumerate(k) for b in k[i + 1:])
    check(len(p['fields']['list']) == 3 and p['center'] == p0['center'] and p['groundWidth'] == p0['groundWidth'] and abs(mp.evaluate('window.__kunde.sucher().sectionWidth()') / p0['groundWidth'] - 1) < 0.01, f"Karten: zwei angefügt ({p['fields']['list']}), Ausschnitt und Maßstab der ersten bleiben")
    check(all(q['drin'] for q in k) and d >= 40, f'Karten: alle Knöpfe liegen frei im Bild (kleinster Abstand der Mitten {d:.0f} px)')
    mp.screenshot(path=f'{OUT}/t31_handy_drei.png')
    mp.locator('.platz-name.weg').nth(2).tap()
    mp.wait_for_timeout(300)
    check(len(mp.evaluate('window.__kunde.S.params.fields.list')) == 2, 'Karten: × nimmt eine Karte weg')
    mp.locator('.platz-plus').nth(0).tap()
    mp.wait_for_timeout(300)
    # drei Waben um einen Punkt, wie sie Lennart wollte
    mp.evaluate("() => { const k = window.__kunde, p = k.S.params; p.fields.list = [[0, 0], [1, 0], [1, -1]]; p.center = { lat: 47.27, lon: 11.40 }; p.mark = { ...p.mark, enabled: true, shape: 'star', lat: null, lon: null }; k.fieldsChanged(); }")
    mp.tap('.platz-fertig')
    mp.wait_for_timeout(300)
    check(mp.locator('.plaetze > button').count() == 0 and mp.locator('.platz-name').count() == 3 and '3 ×' in mp.inner_text('#fuss-was') and '3 Karten' in mp.inner_text('#mehr-info') and 'zusammen' in mp.inner_text('#mehr-info'), f"Karten: „Fertig“ räumt die Knöpfe weg ({mp.inner_text('#fuss-was')} · {mp.inner_text('#mehr-info')[:50]})")
    mp.screenshot(path=f'{OUT}/t32_handy_waben.png')
    mp.evaluate("document.querySelector('#halt').scrollIntoView()")
    mp.wait_for_timeout(200)
    mp.screenshot(path=f'{OUT}/t33_handy_waben_leiste.png')
    K.pruefe_layout(mp, 'Handy drei Karten')
    mp.tap('#btn-weiter')
    mp.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=400000)
    mp.wait_for_timeout(1000)
    r = mp.evaluate("() => ({ d: window.__kunde.S.builtParams.detail, m: window.__kunde.S.built.meta, issues: window.__kunde.S.built.report.issues, warn: window.__kunde.S.built.warnings, platten: window.__kunde.S.built.plates.map((q) => q.name) })")
    mm = r['m']
    check(r['d'] == 'mid' and not r['issues'] and not r['warn'] and r['platten'] == ['Topografie A', 'Topografie B', 'Topografie C', 'Klammern und Aufhänger'] and mm['clips'] == 6 and len(mm['hangers']) == 2 and mm['base'] == 5.6, f"Karten: je Karte eine Platte, 6 Klammern, 2 Aufhänger ({r['platten']}, {mm['ms'] / 1000:.1f} s)")
    mp.screenshot(path=f'{OUT}/t34_handy_waben_3d.png')
    z0 = mp.inner_text('#zusammenfassung')
    check(all(t in z0 for t in ['3 Karten nebeneinander', 'zusammen', 'mit Klammern auf der Rückseite', 'ohne Rahmen, zum Aufhängen', 'nur auf der Rückseite', 'in der Mitte von Karte']) and 'Schrift' not in z0, 'Karten: Zusammenfassung nennt Zahl, Maße, Verbindung und Halterung')
    with mp.expect_download(timeout=300000) as dl:
        mp.tap('#btn-weiter')
    zk = os.path.join(OUT, 'karten_' + dl.value.suggested_filename)
    dl.value.save_as(zk)
    mp.wait_for_selector('#fertig[open]', timeout=30000)
    zf = zipfile.ZipFile(zk)
    lies = zf.read('LIESMICH.txt').decode('utf-8')
    check(all(t in lies for t in ['Platte 4 (Klammern und Aufhänger): einfarbig', 'Jadeweiß (PLA Basic) wird nur für Platte 4', 'Lageplan auf der Rückseite', 'bis sie einklicken', '„OBEN“', 'Schrauben, von vorn gesehen und von A aus gemessen: B']), 'Karten: LIESMICH mit Zusammensetzen, Aufhängen und Lage der Schrauben')
    pfad = os.path.join(OUT, 'karten.3mf')
    open(pfad, 'wb').write(zf.read([n for n in zf.namelist() if n.endswith('.3mf')][0]))
    pruefe_3mf(pfad, 'Karten')
    mp.tap('#fertig-ok')
    mp.wait_for_timeout(600)
    mp.reload()
    mp.wait_for_function('window.__kunde !== undefined', timeout=30000)
    mp.wait_for_timeout(500)
    p = mp.evaluate('window.__kunde.S.params')
    check(p['fields']['list'] == [[0, 0], [1, 0], [1, -1]] and not p['frame']['enabled'] and p['mount']['hanger'] and mp.locator('.platz-name').count() == 3, 'Karten: Nach dem Neuladen liegen sie wieder nebeneinander')
    mp.tap('#verbunden .opt[data-v="nein"]')
    check(mp.evaluate('window.__kunde.S.params.fields.clips') is False and mp.is_visible('#btn-eine'), 'Karten: einzeln statt verbunden')
    mp.tap('#formen .opt[data-v="circle"]')
    mp.wait_for_timeout(200)
    check(mp.evaluate('window.__kunde.S.params.fields.list') == [] and mp.is_hidden('#mehrere') and not mp.evaluate('window.__kunde.S.params.frame.enabled'), 'Karten: Kreis – nur eine Karte, weiter ohne Rahmen')
    mp.tap('#halt .opt[data-v="wand"]')
    mp.wait_for_timeout(200)
    p = mp.evaluate('window.__kunde.S.params')
    check(p['frame']['enabled'] and p['mount']['keyholes'] and not p['mount']['hanger'] and len(p['filaments']) == 4 and mp.is_visible('#t-oben'), 'Karten: zurück zum Rahmen mit Schlüssellöchern und Beschriftung')
    m.close()
    return zk, mm


def intern_karten(br, base, z, errors, zk, mk):
    """Interne Fassung: Kundenauftrag mit drei Karten, dann selbst Karten anfügen und wegnehmen."""
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True, device_scale_factor=1)
    netz.routen(ctx, base, z)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('Karten intern: ' + str(e)))
    page.goto(f'{base}/intern/topografie.html')
    page.wait_for_function('window.__app !== undefined', timeout=30000)
    page.wait_for_timeout(500)
    daten = lambda: {k: v for k, v in abrufe(z).items() if k != 'karte'}  # ohne die Hintergrundkarte
    vorher = daten()
    j = zipfile.ZipFile(zk).read('auftrag.json').decode('utf-8')
    page.evaluate('(t) => window.__app.openOrder(JSON.parse(t))', j)
    page.click('#btn-build')
    page.wait_for_function(FERTIG, timeout=400000)
    r = page.evaluate("() => ({ m: window.__app.S.built.meta, issues: window.__app.S.built.report.issues, swaps: window.__app.S.built.report.plates.map((q) => q.swaps), text: document.querySelector('#report').innerText })")
    # (die Auftragsdatei speichert Höhen auf einen Viertelmeter genau)
    abw = {k: (r['m'][k], mk[k]) for k in ('reliefMM', 'exaggeration', 'zTop', 'volume') if abs(r['m'][k] / mk[k] - 1) > 1e-4}
    if r['m']['fields'] != mk['fields']: abw['fields'] = (r['m']['fields'], mk['fields'])
    check(daten() == vorher and not r['issues'] and not abw, f"Karten intern: dasselbe Modell wie beim Kunden, ohne neuen Abruf (Relief {r['m']['reliefMM']:.1f} mm{', anders: ' + str(abw) if abw else ''}{'' if daten() == vorher else f', Abrufe {vorher} -> {daten()}'})")
    check(f"{sum(r['swaps'])} Farbwechsel" in page.inner_text('#status') and '6 Klammern verbinden' in r['text'] and '2 Aufhänger' in r['text'] and '3 Karten (A, B, C)' in r['text'], f"Karten intern: Prüfbericht nennt Karten, Klammern und Aufhänger ({page.inner_text('#status')})")
    page.wait_for_timeout(500)
    page.screenshot(path=f'{OUT}/t35_intern_waben.png')
    # Fels und Schnee sofort: ein Regler für alle Karten
    page.evaluate("() => { const e = document.querySelector('#rock-at'); e.value = 1700; e.dispatchEvent(new Event('input', { bubbles: true })); }")
    page.wait_for_function('window.__app.preview.live === true', timeout=10000)
    page.wait_for_timeout(400)
    page.screenshot(path=f'{OUT}/t36_intern_waben_fels.png')
    check('statt' in page.inner_text('#zones-info'), f"Karten intern: Farbgrenzen sofort auf allen Karten ({page.inner_text('#zones-info')[:80]})")
    page.evaluate("document.querySelector('#btn-zones-auto').click()")
    # Karten ändern
    page.evaluate("document.querySelector('#btn-fields').click()")
    page.wait_for_timeout(700)
    plus = page.locator('.fplus').count()
    check(plus == 9 and page.locator('.fname.weg').count() == 3 and page.is_visible('#btn-fields-done') and page.is_hidden('#mapinfo'), f'Karten intern: neun freie Plätze um drei Waben ({plus})')
    page.screenshot(path=f'{OUT}/t37_intern_anfuegen.png')
    page.locator('.fplus').nth(0).click()
    page.wait_for_timeout(500)
    n4 = page.evaluate('window.__app.S.params.fields.list')
    page.locator('.fname.weg').first.click()
    page.wait_for_timeout(500)
    n3 = page.evaluate('window.__app.S.params.fields.list')
    page.click('#btn-fields-done')
    check(len(n4) == 4 and len(n3) < 4 and page.locator('.fplus').count() == 0, f'Karten intern: + fügt an, × nimmt weg ({len(n4)} -> {len(n3)})')
    page.evaluate("document.querySelector('#btn-fields-one').click()")
    p = page.evaluate('window.__app.S.params')
    check(p['fields']['list'] == [] and not p['frame']['enabled'] and p['mount']['hanger'], 'Karten intern: „Nur eine Karte“ (weiter ohne Rahmen, mit Aufhänger)')
    # Rahmen an und aus: Der Aufhänger kommt und geht
    schalter = "(s) => { const e = document.querySelector(s); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); }"
    page.evaluate(schalter, '[data-p="frame.enabled"]')
    an = page.evaluate('[window.__app.S.params.frame.enabled, window.__app.S.params.mount.hanger, window.__app.S.params.filaments.length]')
    page.evaluate(schalter, '[data-p="frame.enabled"]')
    aus = page.evaluate('[window.__app.S.params.frame.enabled, window.__app.S.params.mount.hanger, window.__app.S.params.filaments.length]')
    check(an == [True, False, 4] and aus == [False, True, 5], f'Karten intern: Rahmen an {an}, aus {aus}')
    # Wellen: Schalter
    page.evaluate(schalter, '#waves-on')
    check(page.evaluate('window.__app.S.params.water.waves') is False, 'Karten intern: Wellen abschalten')
    page.evaluate(schalter, '#waves-on')
    with page.expect_download(timeout=120000) as d:
        page.evaluate("document.querySelector('#btn-passprobe-klick').click()")
    pfad = os.path.join(OUT, 'passprobe_klammern.3mf')
    d.value.save_as(pfad)
    check(d.value.suggested_filename == 'Passprobe_Klammern.3mf', 'Karten intern: Passprobe für Klammern und Aufhänger')
    pruefe_3mf(pfad, 'Passprobe Klammern')
    # drei Karten zu je 55 km: Die Gewässer kommen in Stücken vom Kartenserver
    o0 = z.get('overpass', 0)
    page.evaluate("() => { const p = window.__app.S.params; p.groundWidth = 55000; p.fields.list = [[0, 0], [1, 0], [1, -1]]; window.__app.fieldsChanged(); }")
    page.click('#btn-build')
    page.wait_for_function("!window.__app.S.busy && window.__app.S.built && window.__app.S.built.params.groundWidth === 55000", timeout=400000)
    r = page.evaluate("() => ({ m: window.__app.S.built.meta, issues: window.__app.S.built.report.issues, warn: window.__app.S.built.warnings, seen: window.__app.S.water.lakes.length })")
    check(z.get('overpass', 0) - o0 == 4 and not r['issues'] and r['m']['maps'] == 3, f"Karten intern: 96 km breite Gruppe – Gewässer in {z.get('overpass', 0) - o0} Abfragen, jeder See einmal ({r['seen']})")
    ctx.close()


def ausfall(br, base, errors):
    """Die Gewässer-Dienste antworten nicht (beide Overpass-Server ausgelastet)."""
    z = netz.Zaehler()
    ctx = br.new_context(viewport={'width': 1280, 'height': 860})
    netz.routen(ctx, base, z, gewaesser=False)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('Ausfall: ' + str(e)))
    page.goto(f'{base}/kunde/topografie.html')
    page.wait_for_function('window.__kunde !== undefined', timeout=30000)
    page.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Karwendel, Tirol', short: 'Karwendel', bbox: [47.14, 11.27, 47.40, 11.63] })")
    page.click('#btn-weiter')
    page.wait_for_function("document.querySelector('#busy-text').textContent.includes('ausgelastet')", timeout=60000)
    check(True, f"Ausfall Kunde: Wartehinweis „{page.inner_text('#busy-text')[:60]}“")
    page.wait_for_function('!window.__kunde.S.busy', timeout=240000)
    page.wait_for_timeout(300)
    t = page.inner_text('#toast')
    check('nicht erreichbar' in t and page.evaluate("window.__kunde.S.phase") == 'gestalten' and page.evaluate('window.__kunde.S.built') is None, f'Ausfall Kunde: kein Modell ohne Gewässer, verständliche Meldung („{t[:60]}“)')
    page.goto(f'{base}/intern/topografie.html')
    page.wait_for_function('window.__app !== undefined', timeout=30000)
    page.evaluate("window.__app.S.params.center = { lat: 47.27, lon: 11.45 }; window.__app.S.params.groundWidth = 32000; window.__app.writeForm(); window.__app.paramsChanged(true, true);")
    page.click('#btn-build')
    page.wait_for_function(FERTIG, timeout=300000)
    w = page.evaluate('window.__app.S.built ? window.__app.S.built.warnings : null')
    check('Modell fertig' in page.inner_text('#status') and w and 'Gewässer fehlen' in w[0], f'Ausfall intern: Modell ohne Gewässer mit deutlichem Hinweis ({(w or [""])[0][:70]})')
    check(z.get('overpass', 0) == 24, f"Ausfall: je sechs Runden über beide Server ({z.get('overpass', 0)} Versuche)")
    ctx.close()


def main():
    root = tempfile.mkdtemp(prefix='topo_e2e_')
    shutil.copytree(KUNDE, os.path.join(root, 'kunde'))
    shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = netz.serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    z = netz.Zaehler()
    errors = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        if not NUR_KARTEN:
            zk, a, mk = kunde_rechner(br, base, z, errors)
            intern(br, base, z, errors, zk, a, mk)
        if not SCHNELL and not NUR_KARTEN:
            zh, mh = kunde_handy(br, base, z, errors)
            intern_handy(br, base, z, errors, zh, mh)
        zg, mg = kunde_karten(br, base, z, errors)
        intern_karten(br, base, z, errors, zg, mg)
        if not SCHNELL and not NUR_KARTEN:
            ausfall(br, base, errors)
        br.close()
    httpd.shutdown()
    check(not errors, f'Keine Fehler in den Seiten ({errors[:4]})')
    check(not z.get('fremd'), f"Keine Abrufe außerhalb der nachgebildeten Dienste ({z.get('fremd_urls', [])[:4]})")
    print(f"\nAbrufe: { {k: v for k, v in z.items() if k != 'fremd_urls'} }")
    if K.BILDER:
        # Bildschirmfotos für das README der Kundenversion (quellcode/kunde/repo/bilder)
        os.makedirs(K.BILDER, exist_ok=True)
        for src, dst in [('t05_kunde_gestaltet', 'reliefkarte'), ('t06_kunde_3d', 'reliefkarte_3d'), ('t23_handy_3d', 'handy_reliefkarte'), ('t31_handy_drei', 'handy_karten')]:
            if os.path.exists(f'{OUT}/{src}.png'):
                Image.open(f'{OUT}/{src}.png').convert('RGB').save(os.path.join(K.BILDER, dst + '.png'), optimize=False)
    print(f'\n{len(fails)} Fehler' if fails else '\nAlle Prüfungen bestanden')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
