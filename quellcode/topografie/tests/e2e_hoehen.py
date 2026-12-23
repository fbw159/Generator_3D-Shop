# Ende-zu-Ende-Test in Chrome (Playwright): Höhendaten der Reliefkarte (seit 3.4: Geländemodelle weiterer Länder über
# Mapterhorn) in beiden Fassungen. Das Netz ist nachgebildet (pylib/netz.py): Mapterhorn zeigt dieselbe Landschaft wie
# die Terrain Tiles, nur 50 m höher – daran sieht der Test, woher die Höhen kommen.
#   1. Interne Fassung: Anzeige der Quelle in Schritt 3 (Tirol, Budapest, Harz, über 25 km, Schalter aus), Karte in
#      Tirol mit Quellenvermerk (Rückseite, Prüfbericht, LIESMICH.txt), Schalter aus = Terrain Tiles, Lofoten 25 km,
#      Schottland ohne die frühere Warnung „All rights reserved“ (seit 3.9), leere Kacheln
#   2. Auftrag einer früheren Version öffnen: gleiches Gelände ohne neuen Abruf, „Daten neu laden“ holt die neuen Höhen
#   3. Kundenversion: Karte in Tirol, Auftrag abschicken, intern öffnen
#   4. Mapterhorn fällt aus: Karte aus den Terrain Tiles; der Hinweis steht intern im Prüfbericht, auch wenn der Auftrag
#      aus der Kundenversion kommt, aber nie bei den Kund:innen
# Aufruf (im Ordner quellcode, nach node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde):
#   python3 topografie/tests/e2e_hoehen.py /tmp/kunde /tmp/intern
import io, json, os, shutil, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.abspath(os.path.join(HERE, '..', '..'))
KUNDE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/kunde')
INTERN = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else '/tmp/intern')
sys.path.insert(0, os.path.join(HERE, 'pylib'))
sys.path.insert(0, os.path.join(Q, 'stadtkarte', 'tests', 'pylib'))
import netz  # noqa: E402
from lib import verify3mf, lib3mf_check  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

OUT = os.path.join(HERE, 'tmp', 'e2e_hoehen')
os.makedirs(OUT, exist_ok=True)
fails = []
FERTIG = "!window.__app.S.busy && /Modell fertig|Fehler/.test(document.querySelector('#status').textContent)"
STAND = """() => { const S = window.__app.S, b = S.built; return { m: b.meta, warn: b.warnings, issues: b.report.issues, swaps: b.report.plates[0].swaps, quelle: S.dem.source, art: S.dem.kind, key: S.demKey, z: S.dem.z }; }"""


def check(ok, text):
    print(('OK     ' if ok else 'FEHLER ') + text)
    if not ok:
        fails.append(text)


def seite(br, base, z, zustand, errors, pfad, wo):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    netz.routen(ctx, base, z, zustand=zustand)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'{wo}: {e}'))
    page.on('console', lambda m: errors.append(f'{wo} Konsole: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    page.goto(f'{base}/{pfad}')
    page.wait_for_function('window.__app !== undefined || window.__kunde !== undefined', timeout=30000)
    page.wait_for_timeout(300)
    return ctx, page


def ort(page, name, lat, lon, km, amtlich=True, klein=True):
    """Ausschnitt einstellen (kleine Karte: rechnet schneller)."""
    page.evaluate("""([n, la, lo, km, a, w]) => { const A = window.__app, p = A.S.params; p.name = n; p.nameManual = true; p.text.top = n.toUpperCase(); p.text.topManual = true; p.center = { lat: la, lon: lo };
      p.groundWidth = km * 1000; p.width = w; p.relief.official = a; A.writeForm(); A.paramsChanged(true, true); }""", [name, lat, lon, km, amtlich, 120 if klein else 200])


def anzeige(page, warten=True):
    if warten:
        page.wait_for_function("!document.querySelector('#official-info').textContent.startsWith('Prüfe')", timeout=15000)
        page.wait_for_timeout(900)
    return page.text_content('#official-info')


def bauen(page, knopf='#btn-build'):
    page.evaluate("document.querySelector('#status').textContent = ''")
    page.evaluate(f"document.querySelector('{knopf}').click()")
    page.wait_for_function(FERTIG, timeout=300000)
    page.wait_for_timeout(300)
    return page.evaluate(STAND)


def abrufe(z):
    """Abrufe ohne die Anfrage für die Anzeige in Schritt 3."""
    return {k: v for k, v in z.items() if k not in ('mapterhorn_verzeichnis', 'karte')}


def intern(br, base, errors):
    z, zustand = netz.Zaehler(), {}
    ctx, page = seite(br, base, z, zustand, errors, 'intern/topografie.html', 'Intern')
    # ---------------------------------------------------------------- Anzeige der Quelle
    ort(page, 'Innsbruck', 47.27, 11.45, 8)
    t0 = anzeige(page, warten=False)
    t1 = anzeige(page)
    check(t0 == 'Prüfe Geländemodelle …' and t1 == 'Für diesen Ausschnitt: Geländemodell 1 m aus dem Laserscan (BEV, über Mapterhorn).', f'Anzeige Tirol: „{t0}“ -> „{t1}“')
    ort(page, 'Budapest', 47.45, 19.05, 15)
    check(anzeige(page) == 'Für diesen Ort gibt es keine amtlichen Laserscan-Höhen – es bleiben die freien Terrain Tiles.', 'Anzeige Budapest: nichts Genaueres')
    v0 = z.get('mapterhorn_verzeichnis', 0)
    ort(page, 'Harz', 51.8, 10.6, 20)
    t = anzeige(page)
    check('DGM5' in t and 'Mapterhorn' not in t and z.get('mapterhorn_verzeichnis', 0) == v0, f'Anzeige Harz: „{t}“, Mapterhorn wird nicht gefragt')
    ort(page, 'Innsbruck', 47.27, 11.45, 26)
    check('bis 25 km' in anzeige(page) and z.get('mapterhorn_verzeichnis', 0) == v0, 'Anzeige bei 26 km: Terrain Tiles reichen')
    ort(page, 'Innsbruck', 47.27, 11.45, 8, amtlich=False)
    check(anzeige(page).startswith('Aus:'), 'Anzeige mit ausgeschaltetem Schalter')

    # ---------------------------------------------------------------- Karte in Tirol
    a = bauen(page)
    check(a['quelle'] == 'terrain-tiles' and a['key'] == 'tiles' and not z.get('mapterhorn') and not a['issues'], f"Schalter aus: Terrain Tiles ({a['m']['lo']:.0f}–{a['m']['hi']:.0f} m)")
    ort(page, 'Innsbruck', 47.27, 11.45, 8)
    n = bauen(page)
    m = n['m']
    check(n['quelle'] == 'mapterhorn' and n['key'] == 'amtlich' and z.get('mapterhorn', 0) > 0 and abs(m['hi'] - a['m']['hi'] - netz.PLUS) < 8 and abs(m['lo'] - a['m']['lo'] - netz.PLUS) < 8 and not n['issues'],
          f"Schalter an: Mapterhorn, 50 m höher ({m['lo']:.0f}–{m['hi']:.0f} m, {z.get('mapterhorn')} Kacheln)")
    back = '\n'.join(m['back'])
    check('Höhen: BEV, Copernicus (über Mapterhorn)' in m['back'] and 'object' not in back and 'Terrain Tiles' not in back, f"Rückseite: {[x for x in m['back'] if x.startswith('Höhen: ')]}")
    page.click('[data-tab="report"]')
    rep = page.inner_text('#report')
    check('Höhen: Geländemodell 1 m aus dem Laserscan (BEV, über Mapterhorn).' in rep and 'Bundesamt für Eich- und Vermessungswesen – ALS DTM [CC BY 4.0]' in rep and 'object' not in rep and 'Terrain Tiles' not in rep, 'Prüfbericht nennt Geländemodell, Amt und Lizenz')
    page.screenshot(path=f'{OUT}/h01_bericht_tirol.png')
    with page.expect_download(timeout=300000) as d:
        page.click('#dl-all')
    alles = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    lies = alles.read('LIESMICH.txt').decode('utf-8')
    check('Geländemodelle über Mapterhorn (mapterhorn.com), Daten verändert: Bundesamt für Eich- und Vermessungswesen' in lies and 'object' not in lies, 'LIESMICH.txt nennt die Quelle ausführlich')
    pfad = os.path.join(OUT, 'tirol.3mf')
    open(pfad, 'wb').write(alles.read([x for x in alles.namelist() if x.endswith('.3mf')][0]))
    errs = verify3mf.verify(pfad, verbose=False)[0]
    check(not errs and lib3mf_check.check(pfad, verbose=False)[0], f'Projektdatei besteht die Prüfungen {errs[:2]}')
    auftrag = json.loads(alles.read('auftrag.json'))
    check(auftrag['dem']['key'] == 'amtlich' and auftrag['dem']['dem']['credits'][0]['kurz'] == 'BEV, Copernicus (über Mapterhorn)', f"Auftragsdatei: Höhen mit Quellenvermerk, {len(alles.read('auftrag.json')) / 1e6:.2f} MB")
    ab = abrufe(z)
    bauen(page)
    check(abrufe(z) == ab, 'noch einmal erzeugen: kein neuer Abruf')

    # ---------------------------------------------------------------- Lofoten, Schottland, leere Kacheln
    ort(page, 'Lofoten', 68.25, 14.6, 25)
    v0 = z.get('mapterhorn_verzeichnis', 0)
    l = bauen(page)
    check(l['quelle'] == 'mapterhorn' and not l['issues'] and z.get('mapterhorn_verzeichnis', 0) - v0 <= 6, f"Lofoten 25 km: Geländemodell ({l['m']['demLabel']}), {z.get('mapterhorn_verzeichnis', 0) - v0} Anfragen ans Verzeichnis")
    ort(page, 'Ben Nevis', 56.8, -5.0, 10)
    s = bauen(page)
    ort(page, 'Ben Nevis', 56.8, -5.0, 10, amtlich=False)
    s2 = bauen(page)
    warnt = lambda r: any('rights reserved' in w or 'vor dem Verkauf' in w.lower() for w in r['warn'])
    check(s['quelle'] == 'mapterhorn' and s2['quelle'] == 'terrain-tiles' and not warnt(s) and not warnt(s2), 'Schottland: keine Warnung vor dem Verkauf, mit Mapterhorn und mit Terrain Tiles')
    ort(page, 'Scafell Pike', 54.454, -3.212, 10, amtlich=False)
    e = bauen(page)
    agentur = lambda r: any('© Environment Agency copyright and/or database right 2015' in c and 'Open Government Licence' in c for c in r['m']['credits'])
    check(agentur(e) and not agentur(s2) and not warnt(e), '… der vorgeschriebene Vermerk der Environment Agency steht nur in England, mit Lizenz')
    ort(page, 'Voll', 47.0, 15.0, 4, amtlich=False)
    voll = bauen(page)
    zustand['leer'] = lambda zz, x, y: zz == 14 and x in (8873, 8875)
    leer = bauen(page, '#btn-refetch')
    zustand['leer'] = None
    check(voll['z'] == 14 and abs(voll['m']['lo'] - leer['m']['lo']) < 3 and abs(voll['m']['hi'] - leer['m']['hi']) < 3 and leer['m']['lo'] > 100, f"leere Kacheln: Gelände {leer['m']['lo']:.0f}–{leer['m']['hi']:.0f} m wie ohne Lücke ({voll['m']['lo']:.0f}–{voll['m']['hi']:.0f} m)")

    # ---------------------------------------------------------------- Auftrag einer früheren Version
    ort(page, 'Alt', 47.27, 11.45, 8, amtlich=False)
    ref = bauen(page)
    with page.expect_download(timeout=60000) as d:
        page.evaluate("document.querySelector('#btn-save').click()")
    j = json.load(open(d.value.path(), encoding='utf-8'))
    j['version'] = '3.3.1'; j['params']['relief']['official'] = True   # so sahen sie aus: Schalter an, aber kein Dienst für Tirol
    check(j['dem']['key'] == 'tiles', 'Auftrag mit Terrain Tiles gespeichert')
    page.evaluate('(j) => window.__app.openOrder(j)', j)
    page.wait_for_timeout(1200)
    ab = abrufe(z)
    alt = bauen(page)
    check(abrufe(z) == ab and alt['quelle'] == 'terrain-tiles' and abs(alt['m']['hi'] - ref['m']['hi']) < 0.3 and alt['swaps'] == ref['swaps'], f"Auftrag aus 3.3.1: gleiches Gelände ohne neuen Abruf ({alt['m']['lo']:.0f}–{alt['m']['hi']:.0f} m, {alt['swaps']} Farbwechsel)")
    check(all(t in alt['m']['back'] for t in ['Höhen: Terrain Tiles (Mapzen) – EU-DEM (Copernicus),']), '… Rückseite nennt die Terrain Tiles')
    neu = bauen(page, '#btn-refetch')
    check(neu['quelle'] == 'mapterhorn' and abs(neu['m']['hi'] - ref['m']['hi'] - netz.PLUS) < 8, f"… „Daten neu laden“ holt die neuen Höhen ({neu['m']['lo']:.0f}–{neu['m']['hi']:.0f} m)")
    check(not z.get('fremd'), f"keine fremden Adressen {z.get('fremd_urls', [])[:3]}")
    ctx.close()


def kunde(br, base, errors, aus):
    """Kundenversion: Karte in Tirol gestalten und abschicken; aus: Mapterhorn antwortet nicht."""
    z, zustand = netz.Zaehler(), {'mapterhorn_aus': aus}
    wo = 'Kunde (Ausfall)' if aus else 'Kunde'
    ctx, page = seite(br, base, z, zustand, errors, 'kunde/topografie.html', wo)
    page.evaluate("window.__kunde.pick({ lat: 47.27, lon: 11.45, name: 'Innsbruck, Tirol', short: 'Innsbruck', bbox: [47.238, 11.40, 47.302, 11.50] })")
    page.wait_for_timeout(400)
    page.click('#groessen .opt[data-v="S"]')
    gw = page.evaluate('window.__kunde.S.params.groundWidth')
    page.click('#btn-weiter')
    page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
    r = page.evaluate("() => ({ q: window.__kunde.S.dem.source, m: window.__kunde.S.built.meta, issues: window.__kunde.S.built.report.issues })")
    check(gw <= 25000 and r['q'] == ('terrain-tiles' if aus else 'mapterhorn') and not r['issues'], f"{wo}: Karte {gw / 1000:.1f} km aus {'den Terrain Tiles' if aus else 'dem Geländemodell'}")
    text = page.inner_text('body')
    for t in page.query_selector_all('.testbetrieb'):   # dort stehen die Datenquellen allgemein
        if t.is_visible():
            text = text.replace(t.inner_text(), '')
    # Seit 3.9 sagt die Seite einfach, dass etwas fehlt, und bietet einen neuen Versuch an – Dienste nennt sie nicht
    hin = lambda: page.inner_text('#daten-hinweis') if page.is_visible('#daten-hinweis') else ''
    check('Mapterhorn' not in text and 'Terrain Tiles' not in text, f'{wo}: keine Namen von Diensten auf der Seite (Quellen eingeklappt)')
    check(('Die genauen Höhen waren gerade nicht erreichbar' in hin() and 'Noch einmal laden' in hin()) if aus else not hin(), f'{wo}: Hinweis „{hin()}“' if aus else f'{wo}: kein Hinweis')
    page.click('#quellen summary')
    page.wait_for_timeout(200)
    check(('Terrain Tiles' if aus else 'mapterhorn.com') in page.inner_text('#quellen'), f"{wo}: aufgeklappt stehen die Quellen da („{page.inner_text('#quellen')[:160]} …“)")
    page.screenshot(path=f"{OUT}/h02_kunde{'_ausfall' if aus else ''}.png")
    page.click('#quellen summary')
    with page.expect_download(timeout=300000) as d:
        page.click('#btn-weiter')
    zk = os.path.join(OUT, f"{'ausfall_' if aus else ''}{d.value.suggested_filename}")
    d.value.save_as(zk)
    lies = zipfile.ZipFile(zk).read('LIESMICH.txt').decode('utf-8')
    check(('Terrain Tiles' in lies) if aus else ('Geländemodelle über Mapterhorn' in lies and 'object' not in lies), f'{wo}: LIESMICH.txt nennt die Quelle')
    if aus:
        # „Noch einmal laden“: Der Dienst ist wieder da
        page.click('#fertig-ok')
        page.click('#btn-weiter')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=300000)
        zustand['mapterhorn_aus'] = False
        page.click('#daten-neu')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy && window.__kunde.S.dem.source === 'mapterhorn'", timeout=300000)
        page.wait_for_timeout(300)
        check(not hin(), f'{wo}: „Noch einmal laden“ holt die genauen Höhen, der Hinweis ist weg')
    ctx.close()
    # intern öffnen
    z2 = netz.Zaehler()
    ctx, page = seite(br, base, z2, {}, errors, 'intern/topografie.html', 'Intern (Auftrag)')
    page.evaluate('(j) => window.__app.openOrder(j)', json.loads(zipfile.ZipFile(zk).read('auftrag.json')))
    page.wait_for_timeout(1200)
    ab = abrufe(z2)
    i = bauen(page)
    check(abrufe(z2) == ab and abs(i['m']['hi'] - r['m']['hi']) < 0.3 and abs(i['m']['reliefMM'] - r['m']['reliefMM']) < 0.05, f"{wo}: Auftrag intern geöffnet – dasselbe Relief ohne neuen Abruf ({i['m']['reliefMM']:.1f} mm)")
    hinweis = [w for w in i['warn'] if 'Genauere Höhen waren beim Laden nicht erreichbar' in w]
    if aus:
        page.click('[data-tab="report"]')
        check(hinweis and hinweis[0] in page.inner_text('#report'), f'{wo}: Prüfbericht intern: „{(hinweis or [""])[0]}“')
        page.screenshot(path=f'{OUT}/h03_bericht_ausfall.png')
        n = bauen(page, '#btn-refetch')
        check(n['quelle'] == 'mapterhorn' and not any('Genauere Höhen' in w for w in n['warn']), f'{wo}: „Daten neu laden“ holt die genauen Höhen, der Hinweis ist weg')
    else:
        check(not hinweis, f'{wo}: kein Hinweis im Prüfbericht')
    ctx.close()


def ausfall_intern(br, base, errors):
    z, zustand = netz.Zaehler(), {'mapterhorn_aus': True}
    ctx, page = seite(br, base, z, zustand, errors, 'intern/topografie.html', 'Intern (Ausfall)')
    ort(page, 'Innsbruck', 47.27, 11.45, 8)
    page.wait_for_function("document.querySelector('#official-info').textContent.includes('nicht abfragen')", timeout=15000)
    check(True, f"Ausfall intern: Anzeige „{page.text_content('#official-info')}“")
    r = bauen(page)
    h = [w for w in r['warn'] if 'Genauere Höhen waren beim Laden nicht erreichbar' in w]
    check(r['quelle'] == 'terrain-tiles' and h and 'mapterhorn.com antwortet mit 503' in h[0], f'Ausfall intern: Karte aus den Terrain Tiles mit Hinweis „{(h or [""])[0]}“')
    ctx.close()


root = tempfile.mkdtemp(prefix='hoehen_e2e_')
shutil.copytree(KUNDE, os.path.join(root, 'kunde')); shutil.copytree(INTERN, os.path.join(root, 'intern'))
httpd = netz.serve(root)
base = f'http://127.0.0.1:{httpd.server_address[1]}'
errors = []
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    intern(br, base, errors)
    kunde(br, base, errors, aus=False)
    kunde(br, base, errors, aus=True)
    ausfall_intern(br, base, errors)
    br.close()
httpd.shutdown()
shutil.rmtree(root, ignore_errors=True)
check(not errors, f'keine Skriptfehler {errors[:3]}')
print(f"\n{'alle Prüfungen bestanden' if not fails else str(len(fails)) + ' Prüfung(en) fehlgeschlagen: ' + '; '.join(fails)}")
sys.exit(1 if fails else 0)
