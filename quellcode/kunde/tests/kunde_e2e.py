# Ende-zu-Ende-Test der Kundenversion in Chrome (Playwright), Netz nachgebildet wie in stadtkarte/tests/e2e.py:
#   1. Startseite (Kacheln aus der Generator-Liste)
#   2. Stadtkarte gestalten (Suche, Form, Größe, Beschriftung, Herz, Wunsch) – keine Farbauswahl, immer
#      Weiß, Marineblau, Schwarz, Grün (PLA Matte), nur die Standfüße weiß oder schwarz; Gelände immer an (Höhendaten nachgebildet); Fuß- und Radwege immer an, aber
#      nur bis 1:8.000 (Text unter dem Regler, Modell, Zusammenfassung) –, 3D-Vorschau, abschicken
#   3. Lithophanie gestalten (Foto, Herz-Umriss, Größe, Leuchtsockel, Farbe der Halterung, Wunsch), abschicken
#   4. Beide Auftragspakete prüfen (3MF, auftrag.json mit Kundenangaben, vorschau.png, LIESMICH.txt)
#   5. Im internen Generator über „Auftrag öffnen“ laden (Startseite und Kopfzeile), Kundenwunsch sichtbar,
#      Stadtkarte ohne neuen Kartenabruf neu erzeugen
#   6. Handy (Touch): beide Produkte vollständig gestalten und abschicken – Karte und 3D-Ansicht mit einem
#      Finger ziehen und mit zwei Fingern zoomen, Bildausschnitt ziehen; kein seitliches Scrollen, Felder mit
#      16 px Schrift (iOS zoomt sonst), große Tippflächen; dazu kleines Handy, quer und Tablet
# Aufruf (im Ordner quellcode):
#   node build.mjs /tmp/intern && node build.mjs --kunde /tmp/kunde
#   python3 kunde/tests/kunde_e2e.py /tmp/kunde /tmp/intern [bilder-ordner]
import functools, http.server, io, json, os, re, shutil, signal, socketserver, subprocess, sys, tempfile, threading, time, zipfile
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
STANDARD = ['#FFFFFF', '#0078BF', '#000000', '#61C680']   # Weiß, Marineblau, Schwarz, Grün (Standardpalette, PLA Matte)
# Seit 3.0.2: Standfüße bzw. Ständer in der 3D-Ansicht – aus dem Rechenprozess (n), aufgestellt (steht), als Netz in der
# Szene (sichtbar) und in welcher Farbe
FUESSE_3D = """() => { const p = window.__kunde.preview(); const f = p.data.meshes.filter(m => m.view === 'product' && m.key === 'foot');
  const n3 = p.meshes.filter(m => f.some(q => q.positions === m.geometry.attributes.position.array)).length;
  return { n: f.length, steht: !!p._stand(), sichtbar: n3, farbe: f.length ? p.colorFor(f[0].slot) : null }; }"""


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


def terrarium_tile(z, x, y):
    # künstliches Gelände (wie stadtkarte/tests/e2e.py und synth_dem.mjs): Hügel nordwestlich der Mitte, Hang nach Norden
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
    buf = io.BytesIO()
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), 'RGB').save(buf, 'PNG')
    return buf.getvalue()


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


# ---------------------------------------------------------------------------- Handy
class Finger:
    """Berührungen über das Chrome-Protokoll (echte Touch-Ereignisse, wie auf dem Handy)."""

    def __init__(self, ctx, page):
        self.page = page
        self.cdp = ctx.new_cdp_session(page)

    def _send(self, kind, pts):
        self.cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': pts})

    def ziehen(self, x0, y0, x1, y1, steps=10):
        self._send('touchStart', [{'x': x0, 'y': y0, 'id': 1}])
        for i in range(1, steps + 1):
            t = i / steps
            self._send('touchMove', [{'x': x0 + (x1 - x0) * t, 'y': y0 + (y1 - y0) * t, 'id': 1}])
            self.page.wait_for_timeout(16)
        self._send('touchEnd', [])
        self.page.wait_for_timeout(400)

    def spreizen(self, cx, cy, d0, d1, steps=10):
        pts = lambda d: [{'x': cx - d / 2, 'y': cy, 'id': 1}, {'x': cx + d / 2, 'y': cy, 'id': 2}]
        self._send('touchStart', pts(d0))
        for i in range(1, steps + 1):
            self._send('touchMove', pts(d0 + (d1 - d0) * i / steps))
            self.page.wait_for_timeout(16)
        self._send('touchEnd', [])
        self.page.wait_for_timeout(600)


LAYOUT = """() => {
  const vw = innerWidth, vh = innerHeight;
  const sel = '.opt, .btn, .swatch, .buehne-werkzeug button, .buehne-knoepfe button, .umschalter button, .kopf nav a';
  const klein = [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null).map(e => [e, e.getBoundingClientRect()])
    .filter(([e, r]) => r.height < 39.5).map(([e, r]) => (e.id || e.className) + ' ' + Math.round(r.height));
  const felder = [...document.querySelectorAll('input:not([type=range]):not([type=file]):not([type=hidden]), textarea, select')]
    .filter(e => e.offsetParent !== null && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.className);
  const nav = [...document.querySelectorAll('.kopf nav a')].map(a => a.getBoundingClientRect()).filter(r => r.right > vw + 0.5 || r.left < -0.5).length;
  return { breit: document.documentElement.scrollWidth - vw, klein, felder, nav };
}"""


def pruefe_layout(page, wo):
    L = page.evaluate(LAYOUT)
    check(L['breit'] <= 0 and L['nav'] == 0, f"{wo}: kein seitliches Scrollen, Kopfzeile passt (Überstand {L['breit']} px)")
    check(not L['felder'], f"{wo}: Eingabefelder mit mindestens 16 px Schrift (sonst zoomt iOS) {L['felder'][:4]}")
    check(not L['klein'], f"{wo}: Tippflächen mindestens 40 px hoch {L['klein'][:4]}")


def fuss_frei(page, wo):
    """Feste Fußzeile verdeckt nichts: das letzte Element der Leiste lässt sich darüber scrollen."""
    page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
    page.wait_for_timeout(300)
    r = page.evaluate("""() => { const f = document.querySelector('.leiste-fuss').getBoundingClientRect();
      const inh = [...document.querySelectorAll('.leiste-inhalt')].find(e => !e.hidden);
      const last = inh.lastElementChild.getBoundingClientRect();
      const b = document.querySelector('#btn-weiter').getBoundingClientRect();
      return { fussOben: f.top, letztesUnten: last.bottom, knopfUnten: b.bottom, vh: innerHeight }; }""")
    check(r['letztesUnten'] <= r['fussOben'] + 1 and r['knopfUnten'] <= r['vh'], f"{wo}: Fußzeile mit Knopf sichtbar und verdeckt nichts ({r})")
    page.evaluate('window.scrollTo(0, 0)')
    page.wait_for_timeout(200)


def handy(br, route, base, foto, errors):
    m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    m.route('**/*', route)
    mp = m.new_page()
    mp.on('pageerror', lambda e: errors.append('Handy: ' + str(e)))
    finger = Finger(m, mp)
    mp.goto(f'{base}/kunde/index.html')
    mp.wait_for_timeout(400)
    mp.screenshot(path=f'{OUT}/k14_handy_start.png', full_page=True)
    pruefe_layout(mp, 'Handy Startseite')

    # --- Stadtkarte
    mp.goto(f'{base}/kunde/stadtkarte.html')
    mp.wait_for_function('window.__kunde !== undefined', timeout=30000)
    mp.wait_for_timeout(900)
    mp.screenshot(path=f'{OUT}/k15_handy_karte.png')
    pruefe_layout(mp, 'Handy Stadtkarte')
    mp.tap('#q')
    mp.keyboard.type('Rostock')
    mp.tap('#btn-suche')
    mp.wait_for_selector('#treffer li[data-i]', timeout=10000)
    mp.tap('#treffer li[data-i="0"]')
    mp.wait_for_timeout(500)
    st = mp.evaluate('window.__kunde.S.params')
    check(st['name'] == 'Rostock', 'Handy: Suche per Tippen')
    mp.evaluate('window.scrollTo(0, 0)')
    mp.wait_for_timeout(300)
    b = mp.locator('#buehne').bounding_box()
    c0 = mp.evaluate('window.__kunde.S.params.center')
    finger.ziehen(b['x'] + b['width'] * 0.45, b['y'] + b['height'] * 0.5, b['x'] + b['width'] * 0.3, b['y'] + b['height'] * 0.35)
    c1 = mp.evaluate('window.__kunde.S.params.center')
    check(abs(c1['lat'] - c0['lat']) + abs(c1['lon'] - c0['lon']) > 1e-5, f"Handy: Karte mit einem Finger verschieben ({c0['lat']:.5f} -> {c1['lat']:.5f})")
    gw0 = mp.evaluate('window.__kunde.S.params.groundWidth')
    finger.spreizen(b['x'] + b['width'] * 0.5, b['y'] + b['height'] * 0.5, 60, 220)
    gw1 = mp.evaluate('window.__kunde.S.params.groundWidth')
    check(gw1 < gw0 * 0.8, f'Handy: Karte mit zwei Fingern zoomen ({gw0} -> {gw1} m)')
    for sel in ['#formen .opt[data-v="hex"]', '#groessen .opt[data-v="S"]', '#halt .opt[data-v="stehen"]', '#schriften .opt[data-v="pacifico"]', '#markierung .opt[data-v="star"]']:
        mp.tap(sel)
        mp.wait_for_timeout(150)
    p = mp.evaluate('window.__kunde.S.params')
    check(p['shape'] == 'hex' and p['width'] == 150 and p['mount']['feet'] and p['text']['font'] == 'pacifico' and p['marker']['kind'] == 'star', 'Handy: Form, Größe, Füße, Schrift, Stern per Tippen')
    fuss_frei(mp, 'Handy Stadtkarte')
    mp.tap('#btn-weiter')
    mp.wait_for_function("window.__kunde.S.phase === 'ansehen' && window.__kunde.S.built && !window.__kunde.S.busy", timeout=240000)
    mp.wait_for_timeout(900)
    mp.screenshot(path=f'{OUT}/k15b_handy_karte_3d.png')
    st3d = mp.evaluate(FUESSE_3D)
    check(st3d['n'] == 2 and st3d['steht'] and st3d['sichtbar'] == 2, f"Handy: 3D-Ansicht zeigt die Karte auf zwei Standfüßen ({json.dumps(st3d)})")
    cam = "() => { const p = window.__kunde.preview(); const c = p.camera.position, t = p.controls.target; return { x: c.x, y: c.y, z: c.z, d: c.distanceTo(t) }; }"
    v = mp.locator('#view3d').bounding_box()
    k0 = mp.evaluate(cam)
    finger.ziehen(v['x'] + v['width'] * 0.35, v['y'] + v['height'] * 0.5, v['x'] + v['width'] * 0.7, v['y'] + v['height'] * 0.55)
    k1 = mp.evaluate(cam)
    check(abs(k1['x'] - k0['x']) + abs(k1['y'] - k0['y']) > 5, 'Handy: 3D-Modell mit einem Finger drehen')
    finger.spreizen(v['x'] + v['width'] * 0.5, v['y'] + v['height'] * 0.5, 60, 200)
    k2 = mp.evaluate(cam)
    check(k2['d'] < k1['d'] - 1, f"Handy: 3D-Modell mit zwei Fingern zoomen ({k1['d']:.0f} -> {k2['d']:.0f} mm)")
    pruefe_layout(mp, 'Handy Stadtkarte 3D-Ansicht')
    mp.tap('#wunsch')
    mp.keyboard.type('Bitte gut verpacken.')
    fuss_frei(mp, 'Handy Stadtkarte 3D-Ansicht')
    with mp.expect_download(timeout=240000) as d:
        mp.tap('#btn-weiter')
    zk = os.path.join(OUT, 'handy_' + d.value.suggested_filename)
    d.value.save_as(zk)
    mp.wait_for_selector('#fertig[open]', timeout=30000)
    mp.wait_for_timeout(500)
    mp.screenshot(path=f'{OUT}/k15c_handy_fertig.png')
    dl = mp.evaluate("() => { const r = document.querySelector('#fertig').getBoundingClientRect(); const k = document.querySelector('#fertig-ok').getBoundingClientRect(); return [r.left, r.right, innerWidth, k.bottom <= innerHeight || document.querySelector('#fertig').scrollHeight > document.querySelector('#fertig').clientHeight]; }")
    check(dl[0] >= 0 and dl[1] <= dl[2] and dl[3], f'Handy: Bestätigung passt ins Bild ({dl})')
    j = json.loads(zipfile.ZipFile(zk).read('auftrag.json'))
    check(j['auftrag']['kommentar'] == 'Bitte gut verpacken.' and [f['color'] for f in j['params']['filaments']] == STANDARD and j['params']['shape'] == 'hex', 'Handy: Stadtkarten-Auftrag vollständig (Wunsch, Standardfarben, Sechseck)')
    mp.tap('#fertig-ok')

    # --- Lithophanie
    mp.goto(f'{base}/kunde/lithophanie.html')
    mp.wait_for_function('window.__kunde !== undefined && window.__kunde.S.model', timeout=60000)
    mp.wait_for_timeout(900)
    mp.screenshot(path=f'{OUT}/k16_handy_litho.png')
    pruefe_layout(mp, 'Handy Lithophanie')
    mp.set_input_files('#datei', foto)
    mp.wait_for_function('window.__kunde.S.srcPhoto === true', timeout=30000)
    mp.wait_for_timeout(700)
    mp.locator('#crop').scroll_into_view_if_needed()
    mp.wait_for_timeout(300)
    cb = mp.locator('#crop').bounding_box()
    z0 = mp.evaluate('window.__kunde.S.p.image.zoom')
    finger.spreizen(cb['x'] + cb['width'] * 0.5, cb['y'] + cb['height'] * 0.5, 40, 160)
    z1 = mp.evaluate('window.__kunde.S.p.image.zoom')
    check(z1 > z0 * 1.5, f'Handy: Bildausschnitt mit zwei Fingern zoomen ({z0:.2f} -> {z1:.2f})')
    pan0 = mp.evaluate('[window.__kunde.S.p.image.panX, window.__kunde.S.p.image.panY]')
    finger.ziehen(cb['x'] + cb['width'] * 0.5, cb['y'] + cb['height'] * 0.5, cb['x'] + cb['width'] * 0.3, cb['y'] + cb['height'] * 0.35)
    pan1 = mp.evaluate('[window.__kunde.S.p.image.panX, window.__kunde.S.p.image.panY]')
    check(abs(pan1[0] - pan0[0]) + abs(pan1[1] - pan0[1]) > 0.05, f'Handy: Bildausschnitt mit dem Finger verschieben ({pan0} -> {pan1})')
    for sel in ['#formen .opt[data-v="bogen"]', '#groessen .opt[data-v="M"]', '#halter .opt[data-v="bogenfuss_licht"]', '#farben .swatch[data-hex="#A3D8E1"]']:
        mp.tap(sel)
        mp.wait_for_timeout(500)
    lp = mp.evaluate('window.__kunde.S.p')
    check(lp['shape'] == 'bogen' and lp['holder'] == 'bogenfuss_licht' and lp['holderColor'] == '#A3D8E1', 'Handy: Form, Größe, Halterung und ihre Farbe per Tippen')
    fuss_frei(mp, 'Handy Lithophanie')
    mp.tap('#btn-weiter')
    mp.wait_for_function("window.__kunde.S.phase === 'ansehen'", timeout=30000)
    mp.wait_for_timeout(900)
    lcam = "() => { const v = window.__kunde.S.viewer; const c = v.camera.position; return { x: c.x, y: c.y, z: c.z, d: c.distanceTo(v.controls.target) }; }"
    v = mp.locator('#view3d').bounding_box()
    l0 = mp.evaluate(lcam)
    finger.ziehen(v['x'] + v['width'] * 0.35, v['y'] + v['height'] * 0.5, v['x'] + v['width'] * 0.65, v['y'] + v['height'] * 0.5)
    l1 = mp.evaluate(lcam)
    check(abs(l1['x'] - l0['x']) + abs(l1['z'] - l0['z']) > 3, 'Handy: Lithophanie mit einem Finger drehen')
    mp.tap('#licht')
    mp.wait_for_timeout(300)
    check(mp.evaluate('window.__kunde.S.light.on') is False, 'Handy: Licht per Tippen aus')
    mp.screenshot(path=f'{OUT}/k16b_handy_litho_3d.png')
    mp.check('#rechte')                     # ohne die Rechte am Foto geht nichts raus (seit 3.8)
    with mp.expect_download(timeout=240000) as d:
        mp.tap('#btn-weiter')
    zl = os.path.join(OUT, 'handy_' + d.value.suggested_filename)
    d.value.save_as(zl)
    mp.wait_for_selector('#fertig[open]', timeout=30000)
    j2 = json.loads(zipfile.ZipFile(zl).read('auftrag.json'))
    check(j2['params']['holder'] == 'bogenfuss_licht' and j2['params']['holderColor'] == '#A3D8E1' and j2['image'].startswith('data:image/jpeg'), 'Handy: Lithophanie-Auftrag mit Foto und Farbe der Halterung')
    m.close()

    # --- weitere Bildschirme: kleines Handy, Android, quer, Tablet
    for (w, h, name) in [(320, 568, 'klein'), (360, 740, 'android'), (844, 390, 'quer'), (768, 1024, 'tablet')]:
        c = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        c.route('**/*', route)
        pg = c.new_page()
        pg.on('pageerror', lambda e: errors.append(f'{name}: ' + str(e)))
        for url, wait in [('index.html', None), ('stadtkarte.html', 'window.__kunde'), ('lithophanie.html', 'window.__kunde && window.__kunde.S.model')]:
            pg.goto(f'{base}/kunde/{url}')
            if wait:
                pg.wait_for_function(wait, timeout=60000)
            pg.wait_for_timeout(700)
            pruefe_layout(pg, f'{name} {w}×{h} {url}')
            if wait:
                hb = pg.locator('.buehne').bounding_box()
                fb = pg.locator('.leiste-fuss').bounding_box()
                check(hb['height'] >= 290 and fb['y'] + fb['height'] <= h + 1, f"{name} {url}: Bühne {hb['height']:.0f} px hoch, Fußzeile im Bild")
        pg.screenshot(path=f'{OUT}/k18_{name}.png')
        c.close()


def kill_renderers(user_dir):
    """Renderer-Prozesse dieses Browserprofils hart beenden – wie wenn das System die Seite wegen vollem
    Arbeitsspeicher schließt: Die Seite bekommt kein pagehide mehr."""
    out = subprocess.run(['ps', '-eo', 'pid=,args='], capture_output=True, text=True).stdout
    n = 0
    for line in out.splitlines():
        pid, _, args = line.strip().partition(' ')
        if '--type=renderer' in args and f'--user-data-dir={user_dir}' in args:
            try:
                os.kill(int(pid), signal.SIGKILL)
                n += 1
            except ProcessLookupError:
                pass
    return n


def speicher(pw, route, base):
    """Arbeitsspeicher reicht nicht: (1) Seite wird mitten in der Berechnung beendet, (2) der Rechenkern
    bekommt keinen Speicher mehr (WebAssembly-Speicher auf 600 Seiten = 37,5 MB begrenzt)."""
    TOAST = "document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent"
    MARK = "localStorage.getItem('kunde.stadtkarte.laeuft')"

    def open_page(ctx):
        pg = ctx.new_page()
        pg.goto(f'{base}/kunde/stadtkarte.html')
        pg.wait_for_function('window.__kunde !== undefined', timeout=30000)
        pg.wait_for_timeout(600)
        return pg

    prof = tempfile.mkdtemp(prefix='kunde_absturz_')
    ctx = pw.chromium.launch_persistent_context(prof, executable_path='/usr/bin/google-chrome', headless=True, viewport={'width': 1280, 'height': 800})
    ctx.route('**/*', route)
    pg = open_page(ctx)
    pg.click('#btn-weiter')
    pg.wait_for_timeout(300)
    mark = pg.evaluate(MARK)
    n = kill_renderers(prof)
    time.sleep(0.5)
    check(mark is not None and n > 0, f'Absturz nachgestellt: Vermerk „Berechnung läuft“ gesetzt, Seite hart beendet ({n} Prozesse)')
    pg2 = open_page(ctx)
    t = pg2.evaluate(TOAST)
    check('nicht fertig geworden' in t and 'Arbeitsspeicher' in t and 'PC' in t and pg2.evaluate(MARK) is None, f'Nach dem Absturz: Hinweis auf Arbeitsspeicher und PC („{t[:80]}…“)')
    pg2.screenshot(path=f'{OUT}/k20_absturz_hinweis.png')
    pg2.reload()
    pg2.wait_for_function('window.__kunde !== undefined', timeout=30000)
    pg2.wait_for_timeout(500)
    check(pg2.evaluate(TOAST) == '', 'Hinweis nur einmal')
    pg2.click('#btn-weiter')
    pg2.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=120000)
    m1 = pg2.evaluate(MARK)
    pg2.reload()
    pg2.wait_for_function('window.__kunde !== undefined', timeout=30000)
    pg2.wait_for_timeout(500)
    t1 = pg2.evaluate(TOAST)
    pg2.click('#btn-weiter')
    pg2.wait_for_timeout(300)
    m2 = pg2.evaluate(MARK)
    pg2.goto(f'{base}/kunde/index.html')
    pg2.wait_for_timeout(300)
    pg2.goto(f'{base}/kunde/stadtkarte.html')
    pg2.wait_for_function('window.__kunde !== undefined', timeout=30000)
    pg2.wait_for_timeout(500)
    t2 = pg2.evaluate(TOAST)
    check(m1 is None and t1 == '' and m2 is not None and t2 == '', f'Kein Hinweis nach fertiger Berechnung oder wenn man die Seite mitten in der Berechnung verlässt ({m1}, „{t1}“, „{t2}“)')
    ctx.close()

    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--js-flags=--wasm-max-mem-pages=600'])
    c = br.new_context(viewport={'width': 1280, 'height': 800})
    c.route('**/*', route)
    pg = open_page(c)
    pg.click('#btn-weiter')
    pg.wait_for_function('!window.__kunde.S.busy', timeout=120000)
    pg.wait_for_timeout(300)
    t = pg.evaluate(TOAST)
    st = pg.evaluate("({ phase: window.__kunde.S.phase, worker: !!window.__kunde.S.worker, mark: localStorage.getItem('kunde.stadtkarte.laeuft') })")
    check('Arbeitsspeicher' in t and 'PC' in t and 'ließ sich nicht' not in t and st['phase'] == 'gestalten' and not st['worker'] and st['mark'] is None,
          f'Speicherfehler im Rechenkern: verständliche Meldung statt Technik, Rechenprozess beendet ({t[:70]}…, {st})')
    br.close()


def alter_stand(br, route, base):
    """Ein gespeicherter Stand von Version 2.5 mit der Markierung „Punkt“ wird beim Laden zum Pin; einer ohne Fuß- und Radwege (bis 2.6) bekommt sie."""
    c = br.new_context(viewport={'width': 1280, 'height': 800})
    c.route('**/*', route)
    c.add_init_script("try { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('kunde.stadtkarte.v1', JSON.stringify({ params: { marker: { enabled: true, kind: 'dot', lat: null, lon: null }, include: { footways: false } }, size: 'M', wide: false })); } } catch (e) {}")
    pg = c.new_page()
    pg.goto(f'{base}/kunde/stadtkarte.html')
    pg.wait_for_function('window.__kunde !== undefined', timeout=30000)
    pg.wait_for_timeout(500)
    st = pg.evaluate("() => ({ kind: window.__kunde.S.params.marker.kind, on: window.__kunde.S.params.marker.enabled, knopf: document.querySelector('#markierung .opt[aria-pressed=\"true\"]').dataset.v })")
    check(st == {'kind': 'pin', 'on': True, 'knopf': 'pin'}, f'Gespeicherter Stand mit „Punkt“ (2.5) wird zum Pin ({st})')
    check(pg.evaluate('window.__kunde.S.params.include.footways') is True, 'Gespeicherter Stand ohne Fuß- und Radwege (bis 2.6) bekommt sie')
    c.close()


def main():
    root = tempfile.mkdtemp(prefix='kunde_e2e_')
    shutil.copytree(KUNDE, os.path.join(root, 'kunde'))
    shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    stats = {'overpass': 0, 'nominatim': 0, 'tiles': 0, 'terrain': 0, 'laser404': 0, 'other': []}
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
        if 'gdz_basemapde_3d' in u:
            stats['laser404'] += 1
            return r.fulfill(status=404, body='', headers={'Access-Control-Allow-Origin': '*'})
        m = re.search(r'elevation-tiles-prod/terrarium/(\d+)/(\d+)/(\d+)\.png', u)
        if m:
            stats['terrain'] += 1
            return r.fulfill(status=200, body=terrarium_tile(*map(int, m.groups())), headers={'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*'})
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
        karten = page.evaluate("[...document.querySelectorAll('.produkt')].map(a => a.getAttribute('href'))")
        nav = page.evaluate("[...document.querySelectorAll('.kopf nav a')].map(a => a.getAttribute('href'))")
        check(karten == ['lithophanie.html', 'stadtkarte.html', 'topografie.html'] and nav == karten, f'Kacheln und Kopfzeile aus der Generator-Liste ({karten})')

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
        # Größter Ausschnitt je nach Größe (Maßstab höchstens 1:10.000): Quadrat groß 1,8 km, klein 1,2 km;
        # mit „Größeren Ausschnitt erlauben“ bis etwa 1:27.500 (groß 5 km, klein 3,3 km), Häuser dann als Blöcke
        regler_max = "() => { const r = document.querySelector('#gw'); r.value = 1000; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }"
        page.click('#formen .opt[data-v="square"]')
        page.click('#groessen .opt[data-v="L"]')
        page.evaluate(regler_max)
        page.wait_for_timeout(300)
        gw_l = page.evaluate('window.__kunde.S.params.groundWidth')
        txt = page.inner_text('#massstab')
        check(gw_l == 1800 and 'bis 1,8 km' in txt and '1:9.890' in txt and 'Größeren Ausschnitt erlauben' in txt, f'Groß: Regler ganz rechts = 1,8 km, Text nennt den Haken ({gw_l} m, „{txt}“)')
        check('Fuß- und Radwege nur bis etwa 1,5 km' in txt and page.evaluate('window.__kunde.S.params.include.footways') is True,
              'Fuß- und Radwege immer an; bei 1,8 km nennt der Text ihre Grenze (Groß: bis etwa 1,5 km)')
        regler_auf = "(gw) => { const k = window.__kunde; k.S.params.groundWidth = gw; k.sucher().setSection(k.S.params.center, gw); document.querySelector('#gw').dispatchEvent(new Event('change')); }"
        page.evaluate(regler_auf, 1450)
        page.wait_for_timeout(200)
        t1450 = page.inner_text('#massstab')
        page.evaluate(regler_auf, 1460)
        page.wait_for_timeout(200)
        t1460 = page.inner_text('#massstab')
        check('1:7.967, mit Fuß- und Radwegen' in t1450 and '1:8.022, Fuß- und Radwege nur bis etwa 1,5 km' in t1460,
              f'Grenze genau bei 1:8.000: 1,45 km „{t1450[:40]}…“, 1,46 km „{t1460[:60]}…“')
        check(not page.is_checked('#gross') and 'bis 5 km' in page.inner_text('label.haken') and page.inner_text('#gross-hinweis') == '', f"Haken „Größeren Ausschnitt erlauben“ aus, „{page.inner_text('label.haken')}“")
        page.click('label.haken')
        page.wait_for_timeout(300)
        page.evaluate(regler_max)
        page.wait_for_timeout(400)
        st = page.evaluate("({ gw: window.__kunde.S.params.groundWidth, max: window.__kunde.sucher().gwMax, sec: window.__kunde.sucher().sectionWidth() })")
        hw = page.inner_text('#gross-hinweis')
        check(st['gw'] == 5000 and st['max'] == 5000 and abs(st['sec'] - 5000) < 2 and 'Blöcke' in page.inner_text('#massstab'), f'Mit Haken: Regler ganz rechts = 5 km, Karte zeigt 5 km, Häuser als Blöcke ({st})')
        check('ab etwa 2 km' in hw and 'Häuserblöcken' in hw and 'Probieren Sie es gerne aus' in hw and '3D-Ansicht' in hw, f'Hinweis unter dem Haken lädt zum Ausprobieren ein („{hw[:70]}…“)')
        page.click('#groessen .opt[data-v="S"]')
        page.wait_for_timeout(300)
        gw_s = page.evaluate('window.__kunde.S.params.groundWidth')
        check(gw_s == 3300 and 'höchstens 3,3 km' in page.inner_text('#toast') and 'bis 3,3 km' in page.inner_text('label.haken'), f'Mit Haken auf „Klein“: auf 3,3 km verkleinert, mit Hinweis ({gw_s} m)')
        page.click('label.haken')
        page.wait_for_timeout(300)
        gw_s = page.evaluate('window.__kunde.S.params.groundWidth')
        sec = page.evaluate('window.__kunde.sucher().gw')
        check(gw_s == 1200 and abs(sec - 1200) < 1 and 'Ohne größeren Ausschnitt' in page.inner_text('#toast') and 'höchstens 1,2 km' in page.inner_text('#toast'), f'Haken ab: auf 1,2 km verkleinert, mit Hinweis, Karte folgt ({gw_s} m, Karte {sec:.0f} m)')
        page.evaluate("document.querySelector('#toast').hidden = true")   # Hinweis nicht in den späteren Bildern
        page.mouse.move(700, 450)
        page.mouse.wheel(0, 1200)   # weit herauszoomen: die Karte bleibt beim größten Ausschnitt
        page.wait_for_timeout(900)
        gw_z = page.evaluate('window.__kunde.S.params.groundWidth')
        check(gw_z <= 1200, f'Herauszoomen geht nicht über 1,2 km ({gw_z} m)')
        page.click('#groessen .opt[data-v="M"]')
        page.wait_for_timeout(200)
        page.click('#formen .opt[data-v="circle"]')
        page.click('#groessen .opt[data-v="L"]')
        page.click('#halt .opt[data-v="stehen"]')
        page.click('#btn-koord')
        page.click('#schriften .opt[data-v="archivo"]')
        page.click('#markierung .opt[data-v="heart"]')
        p = page.evaluate('window.__kunde.S.params')
        check(p['shape'] == 'circle' and p['width'] == 210 and p['mount']['feet'] and p['text']['font'] == 'archivo', 'Form, Größe, Ständer und Schrift gesetzt')
        check(p['text']['bottom'].startswith('54°'), f"Koordinaten unten: {p['text']['bottom']}")
        check(p['marker']['enabled'] and p['marker']['kind'] == 'heart', 'Herz gesetzt')
        check(page.locator('#farben').count() == 0 and page.locator('#s-farben').count() == 0, 'Keine Farbauswahl in der Stadtkarte')
        check([f['color'] for f in p['filaments']] == STANDARD and all(f.get('kind') == 'PLA-Matte' for f in p['filaments']),
              f"Standardfarben Weiß, Marineblau, Schwarz, Grün in PLA Matte ({[(f['color'], f.get('kind')) for f in p['filaments']]})")
        # Farbe des Ständers (seit 3.0): Weiß vorgewählt, Schwarz wählbar -> Slot der Füße zeigt auf Schwarz
        check(page.is_visible('#fussfarbe-box') and 'Ständer' in page.inner_text('#fussfarbe-titel')
              and page.get_attribute('#fussfarbe .opt[data-v="weiss"]', 'aria-pressed') == 'true' and p['slots']['feet'] == 1,
              f"Farbe des Ständers sichtbar, Weiß vorgewählt (Slot {p['slots']['feet']})")
        page.click('#fussfarbe .opt[data-v="schwarz"]')
        page.wait_for_timeout(300)
        p = page.evaluate('window.__kunde.S.params')
        check(p['mount']['feetColor'] == 'schwarz' and p['filaments'][p['slots']['feet'] - 1]['color'] == '#000000'
              and page.get_attribute('#fussfarbe .opt[data-v="schwarz"]', 'aria-pressed') == 'true', f"Ständer schwarz gewählt (Slot {p['slots']['feet']})")
        check('Weiß' in page.inner_text('#farb-info') and 'Schwarz' in page.inner_text('#farb-info'), 'Hinweis auf die festen Farben sichtbar')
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
        # Ausschnitt 1,2 km um die Mitte der Testdaten (1:6.593): dort liegen Fußwege und eine Parkplatzgasse
        page.evaluate("() => { const k = window.__kunde, s = k.sucher(); s.setSection({ lat: 54.0887, lon: 12.1405 }, 1200); s._moved(true); }")
        page.wait_for_timeout(300)
        check(page.evaluate('window.__kunde.S.params.groundWidth') == 1200 and 'mit Fuß- und Radwegen' in page.inner_text('#massstab'),
              f"1,2 km: Text sagt „mit Fuß- und Radwegen“ („{page.inner_text('#massstab')[:60]}…“)")
        # Herz auf einen festen Punkt ziehen
        page.evaluate("() => { const k = window.__kunde; const m = k.S.params.marker; const c = k.S.params.center; m.lat = c.lat + 0.0012; m.lon = c.lon - 0.002; k.sucher().setMarker(m, {marker:'#000000'}); }")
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
        st3d = page.evaluate(FUESSE_3D)
        check(st3d['n'] == 1 and st3d['steht'] and st3d['sichtbar'] == 1 and (st3d['farbe'] or '').upper() == STANDARD[2],
              f"3D-Ansicht zeigt die Karte im Ständer, Ständer schwarz ({json.dumps(st3d)})")
        wege = page.evaluate('() => ({ on: window.__kunde.S.params.include.footways, paths: window.__kunde.S.built.meta.counts.paths, ratio: window.__kunde.S.built.meta.ratio })')
        check(wege['on'] and wege['paths'] > 0, f"Modell mit Fuß- und Radwegen ({wege['paths']} Wege bei 1:{wege['ratio']})")
        check('mit Fuß- und Radwegen' in page.inner_text('#zusammenfassung'), 'Zusammenfassung: mit Fuß- und Radwegen')
        ter = page.evaluate('() => ({ p: window.__kunde.S.params.terrain, t: window.__kunde.S.built.meta.terrain, src: window.__kunde.S.built.meta.demSource, h: window.__kunde.S.built.meta.heights, sw: window.__kunde.S.built.report.plates[0].swaps })')
        print('  Gelände:', json.dumps(ter, ensure_ascii=False), '| Höhenkacheln', stats['terrain'])
        check(ter['p']['enabled'] and ter['t'] and ter['t']['levels'] > 0 and ter['h']['terrainMax'] > 0 and stats['terrain'] > 0,
              f"Gelände immer an: {ter['t'] and ter['t']['levels']} Stufen, Relief bis {ter['h']['terrainMax']} mm, {ter['sw']} Wechsel")
        check(not any('Gelände' in w or 'Höhendaten' in w or 'Filamentwechsel' in w for w in page.evaluate("[...document.querySelectorAll('#toast')].map(e => e.hidden ? '' : e.textContent)")),
              'Keine Hinweise zu Gelände oder Filamentwechseln für die Kundschaft')
        check(page.is_visible('#view3d') and page.is_hidden('#pane-karte') and page.is_visible('#zusammenfassung') and page.is_hidden('#gestalten'), '3D-Ansicht: Modell, Zusammenfassung, Gestaltung ausgeblendet')
        check(page.inner_text('#btn-weiter') == 'Auftrag abschicken' and page.is_visible('#btn-zurueck'), 'Erst jetzt: „Auftrag abschicken“ und „Zurück“')
        check('Rostock' in page.inner_text('#zusammenfassung') and 'Kreis' in page.inner_text('#zusammenfassung'), 'Zusammenfassung zeigt Ort und Form')
        lm = page.evaluate("window.__kunde.S.built.meta.landmarks.map((x) => x.name)")
        summ = page.inner_text('#zusammenfassung')
        check('Auf Ihrer Karte' in summ and lm and lm[0] in summ and page.is_hidden('#mk-wahrzeichen'), f"Zusammenfassung nennt die Wahrzeichen ({lm}), kein Hinweis zur Markierung")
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
        # Pin statt Herz (seit 2.6 statt „Punkt“), Spitze auf der Kartenmitte
        page.click('#markierung .opt[data-v="pin"]')
        page.evaluate("() => { const k = window.__kunde; const m = k.S.params.marker; m.lat = null; m.lon = null; k.sucher().setMarker(m, { marker: '#000000' }); }")
        pin = page.evaluate("() => { const mk = window.__kunde.sucher().marker; const el = mk.getElement(); return { kind: window.__kunde.S.params.marker.kind, svg: !!(el && el.querySelector('.mk svg')), anchor: mk.options.icon.options.iconAnchor, hint: document.querySelector('#mk-hinweis').textContent, knopf: document.querySelector('#markierung .opt[data-v=\"pin\"]').getAttribute('aria-pressed'), punkt: !!document.querySelector('#markierung .opt[data-v=\"dot\"]') }; }")
        check(pin['kind'] == 'pin' and pin['svg'] and pin['anchor'] == [16, 32] and 'Spitze' in pin['hint'] and pin['knopf'] == 'true' and not pin['punkt'],
              f"Pin statt Punkt: Bild auf der Karte, Spitze auf dem Ort ({pin['anchor']}), Hinweis „{pin['hint'][:40]}…“")
        check(page.evaluate('window.__kunde.stale()'), 'Änderung: Modell gilt als veraltet')
        key_before = page.evaluate('window.__kunde.S.builtKey')
        page.evaluate('window.__kunde.submit()')
        page.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=240000)
        page.wait_for_timeout(800)
        check(not downloads and page.evaluate('window.__kunde.S.builtKey') != key_before, 'Abschicken nach einer Änderung zeigt erst das neue Modell (kein Download)')
        check('MEIN ROSTOCK' in page.inner_text('#zusammenfassung'), 'Zusammenfassung mit neuem Titel')
        mk2 = page.evaluate("() => ({ pos: window.__kunde.S.built.meta.marker, warn: window.__kunde.S.built.warnings.filter(w => /Markierung/.test(w)) })")
        check('Pin in der Kartenmitte' in page.inner_text('#zusammenfassung') and mk2['pos'] is not None and not mk2['warn'],
              f"Pin im Modell und in der Zusammenfassung ({mk2})")
        check('Weiß, Marineblau' in page.inner_text('#zusammenfassung'), 'Zusammenfassung nennt die festen Farben')
        check('mit Ständer zum Hinstellen (schwarz)' in page.inner_text('#zusammenfassung'), 'Zusammenfassung nennt die Farbe des Ständers')
        ph = page.get_attribute('#wunsch', 'placeholder') or ''
        check('Pin' in ph and 'Gold' not in ph and 'Schrift' not in ph, f'Wunschfeld: Beispiel ohne Farbwunsch ({ph})')
        page.fill('#wunsch', 'Den Pin bitte genau auf die Uni.\nEs ist ein Geschenk – bitte ohne Rechnung im Paket.')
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
        check(a.get('kommentar', '').startswith('Den Pin bitte') and a.get('nummer', '').startswith('SK-'), f"Kundenangaben in auftrag.json ({a.get('nummer')})")
        check(j['params']['text']['top'] == 'MEIN ROSTOCK' and j['params']['marker']['kind'] == 'pin', 'auftrag.json hat den neuen Titel und den Pin')
        check(j['params']['include']['footways'] is True and 'mit Fuß- und Radwegen' in z.read('LIESMICH.txt').decode('utf-8'), 'auftrag.json und LIESMICH.txt: mit Fuß- und Radwegen')
        check([f['color'] for f in j['params']['filaments']] == STANDARD and j['params']['slots']['text'] == 3 and j['params']['slots']['water'] == 2, 'auftrag.json: Standardfarben und Zuordnung')
        hd = j.get('dem') or ((j.get('laser') or {}).get('dem'))
        check(j['params']['terrain']['enabled'] and hd, f"auftrag.json: Gelände an und Höhendaten dabei ({'dem' if j.get('dem') else 'laser.dem' if hd else 'keine'})")
        mz = zipfile.ZipFile(io.BytesIO(z.read(mf[0])))
        model = [n for n in mz.namelist() if n.endswith('.model')]
        check('Metadata/project_settings.config' in mz.namelist() and model, f'3MF ist ein Bambu-Projekt ({len(mz.namelist())} Dateien)')
        readme = z.read('LIESMICH.txt').decode('utf-8')
        check('Wunsch der Kundin' in readme and 'Geschenk' in readme and 'OpenStreetMap' in readme, 'LIESMICH.txt mit Wunsch und Quellen')
        check('Höhendaten' in readme or 'EU-DEM' in readme, 'LIESMICH.txt nennt die Quelle der Höhendaten')
        cfg = mz.read('Metadata/model_settings.config').decode('utf-8')
        n_obj = cfg.count('<object id=')
        check(n_obj > 0 and cfg.count('key="wall_generator" value="arachne"') == n_obj and cfg.count('key="layer_height" value="0.2"') == n_obj,
              f'Projektdatei: Arachne und 0,20 mm für alle {n_obj} Objekte (Karte und Ständer)')
        dr = readme.split('Drucken:')[1].split('Bearbeiten:')[0] if 'Drucken:' in readme else ''
        check('Projekt öffnen' in dr and 'Arachne' in dr and 'Reinigungsturm' in dr and '1 Weiß' in dr,
              'LIESMICH.txt: Abschnitt „Drucken“ (öffnen, Arachne, Filamente, Reinigungsturm)')
        print('  Drucken:', ' | '.join(x.strip() for x in dr.strip().splitlines()[2:]))
        # Ständer schwarz (seit 3.0): im Auftrag, in der Projektdatei (Filament des Ständers) und in LIESMICH.txt
        fs = j['params']['slots']['feet']
        check(j['params']['mount']['feetColor'] == 'schwarz' and j['params']['filaments'][fs - 1]['color'] == '#000000', f'auftrag.json: Ständer schwarz (Slot {fs})')
        ps = json.loads(mz.read('Metadata/project_settings.config'))
        sts = re.search(r'<object id="\d+">\s*<metadata key="name" value="Ständer"/>\s*<metadata key="extruder" value="(\d+)"/>', cfg)
        check(ps['filament_colour'][fs - 1].upper() == '#000000' and sts and int(sts.group(1)) == fs
              and all(x.startswith('Bambu PLA Matte') for x in ps['filament_settings_id']),
              f"Projektdatei: Ständer mit Filament {sts.group(1) if sts else '?'} (Schwarz), alle Filamente PLA Matte ({ps['filament_settings_id']})")
        check('(Ständer, Schwarz)' in dr and 'Weiß (PLA Matte)' in dr, 'LIESMICH.txt: Ständer in Schwarz, Filamente PLA Matte')
        check(len(downloads) == 1, f'Genau ein Download: das Auftragspaket ({downloads})')
        page.click('#fertig-ok')
        page.wait_for_timeout(400)
        check(page.evaluate('window.__kunde.S.phase') == 'gestalten', '„Weiter gestalten“ führt zurück zur Gestaltung')
        # Markierung genau auf der Marienkirche (seit 3.3.1): Sie steht direkt daneben, die Kirche bleibt ganz und weiß,
        # Hinweis und Zusammenfassung sagen es
        for art, wer in (('pin', 'Ihr Pin'), ('heart', 'Ihr Herz')):
            page.evaluate("(art) => { const k = window.__kunde; const m = k.S.params.marker; m.kind = art; m.lat = 54.08955; m.lon = 12.1386; k.sucher().setMarker(m, { marker: '#000000' }); }", art)
            page.click('#btn-weiter')
            page.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=240000)
            page.wait_for_timeout(800)
            page.screenshot(path=f'{OUT}/k05b_karte_{art}_neben_wahrzeichen.png')
            wz = page.evaluate("() => { const b = window.__kunde.S.built; return { neben: b.meta.beside, issues: b.report.issues, teile: b.meshes.filter((q) => q.view === 'product').map((q) => [q.key, q.slot]) }; }")
            hinweis = page.inner_text('#mk-wahrzeichen')
            schwarz = [k for k, slot in wz['teile'] if k in ('buildings', 'landmark', 'landmarkOn') and slot != 1]
            check(wz['neben'] and wz['neben']['move'] and wz['neben']['at'][0]['name'] == 'Marienkirche' and not wz['issues'] and not schwarz
                  and any(k == 'markerCap' for k, _ in wz['teile'])
                  and '54.08955, 12.13860, direkt neben dem Wahrzeichen (Marienkirche)' in page.inner_text('#zusammenfassung')
                  and page.is_visible('#mk-wahrzeichen') and hinweis.startswith(f'{wer} steht direkt neben dem Wahrzeichen (Marienkirche), damit das Bauwerk ganz zu sehen bleibt.'),
                  f"{wer} auf der Marienkirche: {wz['neben'] and wz['neben']['mm']} mm weiter direkt daneben, Kirche weiß, Hinweis „{hinweis[:70]}…“")
            page.click('#btn-zurueck')
            page.wait_for_timeout(500)
        page.evaluate("() => { const k = window.__kunde; const m = k.S.params.marker; m.kind = 'pin'; m.lat = null; m.lon = null; k.sucher().setMarker(m, { marker: '#000000' }); }")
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
        page.click('#farben .swatch[data-hex="#AE835B"]')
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
        check(lp['contour'] == 'herz' and lp['width'] == 170 and lp['holder'] == 'leuchtsockel' and lp['holderColor'] == '#AE835B', f"Herz, groß, Leuchtsockel, Braun ({lp['width']} × {lp['height']} mm)")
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
        page.check('#rechte')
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
        check(ip['shape'] == 'circle' and ip['text']['top'] == 'MEIN ROSTOCK' and ip['marker']['enabled'] and ip['marker']['kind'] == 'pin' and ip['text']['font'] == 'archivo', 'Einstellungen im internen Generator übernommen (mit Pin)')
        box = page.inner_text('#kunde-box')
        check(page.is_visible('#kunde-box') and 'Geschenk' in box and a['nummer'] in box, 'Kasten „Kundenauftrag“ mit Wunsch sichtbar')
        check([f['color'] for f in ip['filaments']] == STANDARD, 'Intern: Farben des Auftrags (Standard) übernommen und änderbar')
        # Farbe des Ständers (seit 3.0): Schwarz aus dem Auftrag, Umschalter in Schritt 3 zeigt es; umschalten und zurück
        jsf = ('() => ({ c: window.__app.S.params.mount.feetColor, s: window.__app.S.params.slots.feet, '
               'on: [...document.querySelectorAll(\'[data-seg="mount.feetColor"] button\')].filter((b) => b.classList.contains(\'on\')).map((b) => b.dataset.v), '
               'vis: !document.querySelector(\'#feet-color\').classList.contains(\'hidden\'), '
               'txt: document.querySelector(\'[data-seg="mount.feetColor"] button[data-v="schwarz"]\').textContent, '
               'sel: document.querySelector(\'#slot-grid [data-p="slots.feet"]\').value })')
        ifc = page.evaluate(jsf)
        check(ifc['c'] == 'schwarz' and ifc['s'] == 3 and ifc['on'] == ['schwarz'] and ifc['vis'] and ifc['txt'] == 'Ständer schwarz',
              f"Intern: Ständer schwarz aus dem Auftrag, Umschalter zeigt es ({ifc})")
        page.locator('[data-seg="mount.feetColor"] button[data-v="weiss"]').dispatch_event('click')
        page.wait_for_timeout(300)
        ifw = page.evaluate(jsf)
        page.locator('[data-seg="mount.feetColor"] button[data-v="schwarz"]').dispatch_event('click')
        page.wait_for_timeout(300)
        ifs = page.evaluate(jsf)
        check(ifw['c'] == 'weiss' and ifw['s'] == 1 and ifw['on'] == ['weiss'] and ifs['c'] == 'schwarz' and ifs['s'] == 3,
              f"Intern: Umschalter Weiß/Schwarz setzt das Filament des Ständers (weiß {ifw['s']}, schwarz {ifs['s']}, Auswahl in „Bauteile“ {ifw['sel']}/{ifs['sel']})")
        check(page.is_visible('#auftraglink') and page.is_visible('#heimlink'), 'Intern: Kopfzeile mit „Auftrag öffnen“ und Rücksprung')
        page.screenshot(path=f'{OUT}/k11_intern_karte_geladen.png')
        before, before_t = stats['overpass'], stats['terrain']
        page.click('#btn-build')
        page.wait_for_function("document.querySelector('#status').textContent.includes('Modell fertig') || document.querySelector('#status').textContent.includes('Fehler')", timeout=240000)
        check('Modell fertig' in page.inner_text('#status') and stats['overpass'] == before, f"Neu erzeugt ohne neuen Kartenabruf ({page.inner_text('#status')})")
        it = page.evaluate('() => ({ on: window.__app.S.params.terrain.enabled, t: window.__app.S.built.meta.terrain })')
        check(it['on'] and it['t'] and it['t']['levels'] == ter['t']['levels'] and stats['terrain'] == before_t,
              f"Intern: Gelände übernommen ({it['t'] and it['t']['levels']} Stufen), ohne neue Höhenkacheln ({before_t} -> {stats['terrain']})")
        iw = page.evaluate('() => ({ on: window.__app.S.params.include.footways, paths: window.__app.S.built.meta.counts.paths, chip: document.querySelector(\'[data-p="include.footways"]\').checked })')
        check(iw['on'] and iw['chip'] and iw['paths'] == wege['paths'], f"Intern: Fuß- und Radwege übernommen, Schalter an, dieselben {iw['paths']} Wege")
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

        # ---------------------------------------------------------------- 5. Größerer Ausschnitt im Auftrag
        gp = ctx.new_page()
        gp.on('pageerror', lambda e: errors.append(str(e)))
        gp.goto(f'{base}/kunde/stadtkarte.html')
        gp.wait_for_function('window.__kunde !== undefined', timeout=30000)
        gp.wait_for_timeout(600)
        gp.click('#formen .opt[data-v="square"]')
        gp.click('#groessen .opt[data-v="L"]')
        if not gp.is_checked('#gross'):
            gp.click('label.haken')
        gp.evaluate("() => { const k = window.__kunde, s = k.sucher(); s.setSection(k.S.params.center, 3000); s._moved(true); }")
        gp.wait_for_timeout(300)
        check(gp.evaluate('window.__kunde.S.params.groundWidth') == 3000 and 'Blöcke' in gp.inner_text('#massstab'), f"3 km mit Haken eingestellt ({gp.inner_text('#massstab')})")
        gp.click('#btn-weiter')
        gp.wait_for_function("window.__kunde.S.phase === 'ansehen' && !window.__kunde.S.busy", timeout=240000)
        gp.wait_for_timeout(500)
        zs = gp.inner_text('#zusammenfassung')
        check('größerer Ausschnitt gewählt, Häuser als Blöcke' in zs, 'Zusammenfassung nennt den größeren Ausschnitt')
        gw3 = gp.evaluate('() => ({ paths: window.__kunde.S.built.meta.counts.paths, detail: window.__kunde.S.osm.detail })')
        check('ohne Fuß- und Radwege' in zs and 'ohne Fuß- und Radwege' in gp.evaluate("document.querySelector('#massstab').textContent") and not gw3['paths'] and gw3['detail'] != 'full',
              f"3 km: ohne Fuß- und Radwege (Text, Zusammenfassung, Modell; Datenabruf „{gw3['detail']}“ ohne Wege)")
        with gp.expect_download(timeout=240000) as d2:
            gp.click('#btn-weiter')
        zp = os.path.join(OUT, 'gross_' + d2.value.suggested_filename)
        d2.value.save_as(zp)
        z2 = zipfile.ZipFile(zp)
        j2 = json.loads(z2.read('auftrag.json'))
        r2 = z2.read('LIESMICH.txt').decode('utf-8')
        check(j2['auftrag'].get('grosserAusschnitt') is True and j2['params']['groundWidth'] == 3000 and 'größerer Ausschnitt gewählt' in r2, 'auftrag.json und LIESMICH.txt: größerer Ausschnitt bewusst gewählt')
        gp.wait_for_selector('#fertig[open]', timeout=30000)
        gp.click('#fertig-ok')
        gp.wait_for_timeout(300)
        gp.click('label.haken')
        gp.wait_for_timeout(300)
        check(gp.evaluate('window.__kunde.S.params.groundWidth') == 1800 and not gp.is_checked('#gross'), 'Haken ab: zurück auf 1,8 km')
        gp.close()

        # ---------------------------------------------------------------- 6. Handy (Touch)
        handy(br, route, base, foto, errors)
        alter_stand(br, route, base)
        br.close()

        # ---------------------------------------------------------------- 7. Arbeitsspeicher reicht nicht
        speicher(pw, route, base)
    httpd.shutdown()
    if BILDER:
        os.makedirs(BILDER, exist_ok=True)
        for src, dst in [('k01_start', 'startseite'), ('k03_karte_gestaltet', 'stadtkarte'), ('k04_karte_3d', 'stadtkarte_3d'),
                         ('k06_litho_start', 'lithophanie'), ('k07b_litho_3d', 'lithophanie_3d'), ('k15b_handy_karte_3d', 'handy'), ('k05_karte_fertig', 'fertig'),
                         ('k15_handy_karte', 'handy_karte'), ('k16b_handy_litho_3d', 'handy_lithophanie')]:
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
