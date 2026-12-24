# Bilder für ANLEITUNG_Topografie.md und README.md (Ordner bilder/topografie im Repository): die interne Seite mit
# einem Relief aus den Testdaten (echte Höhen aus Tirol), dazu die Regler der Automatik und die Übergänge im Vergleich.
# Das Netz ist nachgebildet wie im Browser-Test (pylib/netz.py; Gewässer ungefähr nachgezeichnet).
# Aufruf (im Ordner quellcode): node build.mjs /tmp/intern && python3 topografie/tests/anleitung_bilder.py /tmp/intern [Ziel]
import base64, io, os, shutil, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
Q = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(HERE, 'pylib'))
import netz  # noqa: E402
from PIL import Image, ImageChops, ImageDraw, ImageFont  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

INTERN = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/intern')
ZIEL = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(Q, '..', 'bilder', 'topografie'))
os.makedirs(ZIEL, exist_ok=True)
FONT = os.path.join(Q, 'stadtkarte', 'src', 'fonts', 'fira-b.ttf')
BG = (241, 244, 246)

SET = """([p, v]) => { const e = document.querySelector(p); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }"""
SNAP = """async ([w, h, mode]) => { const png = await window.__app.preview.snapshot('product', w, h, null, mode, 0xf1f4f6); let s = ''; for (let i = 0; i < png.length; i += 0x8000) s += String.fromCharCode.apply(null, png.subarray(i, i + 0x8000)); return btoa(s); }"""


def reihe(bilder, texte, pfad, breite=1500):
    """Bilder nebeneinander mit Unterschrift."""
    n = len(bilder)
    w = (breite - 12 * (n - 1)) // n
    klein = [b.resize((w, round(b.height * w / b.width)), Image.LANCZOS) for b in bilder]
    h = klein[0].height
    out = Image.new('RGB', (breite, h + 46), (255, 255, 255))
    f = ImageFont.truetype(FONT, 21)
    d = ImageDraw.Draw(out)
    for i, (b, t) in enumerate(zip(klein, texte)):
        x = i * (w + 12)
        out.paste(b, (x, 0))
        d.text((x + w / 2, h + 23), t, font=f, fill=(22, 32, 42), anchor='mm')
    out.save(pfad)
    print(os.path.basename(pfad), out.size)


def mittig(b, seiten=900 / 620, rand=1.06):
    """Ausschnitt um das Modell herum, Modell in der Mitte."""
    x0, y0, x1, y1 = ImageChops.difference(b, Image.new('RGB', b.size, b.getpixel((2, 2)))).convert('L').point(lambda v: 255 if v > 6 else 0).getbbox()
    h = max((y1 - y0) * rand, (x1 - x0) * rand / seiten)
    cx, cy, w = (x0 + x1) / 2, (y0 + y1) / 2, h * seiten
    out = Image.new('RGB', (round(w), round(h)), b.getpixel((2, 2)))
    out.paste(b, (round(w / 2 - cx), round(h / 2 - cy)))
    return out


def main():
    root = tempfile.mkdtemp(prefix='topo_bilder_')
    shutil.copytree(INTERN, os.path.join(root, 'intern'))
    httpd = netz.serve(root)
    base = f'http://127.0.0.1:{httpd.server_address[1]}'
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        netz.routen(ctx, base)
        page = ctx.new_page()
        # Startseite der internen Fassung (bilder/startseite.png im README)
        page.goto(f'{base}/intern/index.html')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(ZIEL, '..', 'startseite.png'))
        page.goto(f'{base}/intern/topografie.html')
        page.wait_for_function('window.__app !== undefined', timeout=30000)
        page.evaluate("""() => { const p = window.__app.S.params; p.center = { lat: 47.27, lon: 11.45 }; p.groundWidth = 45000; p.name = 'Innsbruck'; p.text.top = 'INNSBRUCK'; p.text.bottom = 'TIROL';
          window.__app.writeForm(); window.__app.paramsChanged(true, true); }""")

        def bauen(warte):
            page.click('#btn-build')
            page.wait_for_function('!window.__app.S.busy && window.__app.S.built && (' + warte + ')', timeout=300000)
            page.wait_for_timeout(600)
            return page.evaluate('window.__app.S.built.meta')

        def bild(w=900, h=675, mode='persp'):
            return Image.open(io.BytesIO(base64.b64decode(page.evaluate(SNAP, [w, h, mode])))).convert('RGB')

        de = lambda v: f'{v:.1f}'.replace('.', ',')
        tsd = lambda v: f'{round(v / 10) * 10:,}'.replace(',', '.')

        # ---- Übersicht: interne Seite mit 3D-Vorschau, Schritt 3 offen
        m0 = bauen("window.__app.S.built.params.name === 'Innsbruck'")
        page.evaluate("""() => { document.querySelectorAll('details.step').forEach((d, i) => { d.open = i === 2; }); document.querySelector('[data-p="relief.adjust"]').scrollIntoView({ block: 'center' }); }""")
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(ZIEL, 'uebersicht.png'))
        print('uebersicht.png', de(m0['reliefMM']), m0['exaggeration'], m0['zones']['rock'], m0['zones']['snow'])
        auto = bild()

        # ---- Regler Reliefhöhe
        bilder, texte = [], []
        for v in (-50, 0, 50):
            page.evaluate(SET, ['[data-p="relief.adjust"]', v])
            m = bauen(f'window.__app.S.built.meta.relief.adjust === {v}') if v else m0
            bilder.append(bild() if v else auto)
            texte.append(('Automatik' if not v else f'Regler {"+" if v > 0 else "–"}{abs(v)} %') + f': {de(m["reliefMM"])} mm hoch')
        reihe(bilder, texte, os.path.join(ZIEL, 'relief_regler.png'))
        page.evaluate(SET, ['[data-p="relief.adjust"]', 0])

        # ---- Fels und Schnee: Regler der Kundenversion (intern gibt es je einen für Schnee und Fels)
        ZONEN = '(z) => { Object.assign(window.__app.S.params.zones, z); window.__app.writeForm(); window.__app.paramsChanged(true, true); }'
        bilder, texte = [], []
        for v in (-50, 0, 50):
            page.evaluate(ZONEN, {'shift': v})
            m = bauen(f'window.__app.S.built.meta.zones.shift === {v} && window.__app.S.built.meta.relief.adjust === 0')
            z = m['zones']
            bilder.append(bild(900, 675, 'top'))
            was = ', '.join(t for t in [z['rock'] and f"Fels ab {tsd(z['rock']['m'])} m", z['snow'] and f"Schnee ab {tsd(z['snow']['m'])} m"] if t) or 'alles grün'
            texte.append(('Automatik' if not v else ('weniger' if v < 0 else 'mehr') + f' ({"+" if v > 0 else "–"}{abs(v)} %)') + f': {was}')
        reihe(bilder, texte, os.path.join(ZIEL, 'fels_regler.png'))
        page.evaluate(ZONEN, {'shift': 0})

        # ---- Übergang: gerade, Standard und stark, Ausschnitt von oben
        bilder, texte = [], []
        for v, name in ((0, 'gerade'), (50, 'natürlich (Standard)'), (100, 'stark verzahnt')):
            page.evaluate(SET, ['[data-p="zones.blend"]', v])
            bauen(f'window.__app.S.built.meta.zones.blend === {v} && window.__app.S.built.meta.zones.shift === 0')
            bilder.append(bild(1800, 1350, 'top').crop((960, 660, 1360, 1060)))
            texte.append(f"{name}: {page.evaluate('window.__app.S.built.report.plates[0].swaps')} Farbwechsel")
        page.evaluate(SET, ['[data-p="zones.blend"]', 50])
        reihe(bilder, texte, os.path.join(ZIEL, 'uebergaenge.png'), 1500)

        # ---- Karten ohne Rahmen: drei Waben, vorn und hinten
        def hinten(w, h):
            # umgedreht, die kleinen Teile zur Verdeutlichung blau (gedruckt werden sie weiß)
            farbe = page.evaluate("() => { const a = window.__app, k = a.S.builtParams.slots.clip - 1, c = a.preview.data.colors, was = c[k]; c[k] = '#0078BF'; a.preview.root.rotation.y = Math.PI; return [k, was]; }")
            try: return bild(w, h, 'top')
            finally: page.evaluate("([k, was]) => { const a = window.__app; a.preview.data.colors[k] = was; a.preview.root.rotation.y = 0; }", farbe)
        page.evaluate("""() => { const a = window.__app, p = a.S.params; p.shape = 'hex'; p.width = 180; p.groundWidth = 17000; p.center = { lat: 47.27, lon: 11.40 }; p.frame.enabled = false; p.mount.hanger = true; p.fields.list = [[0, 0], [1, 0], [1, -1]]; a.fieldsChanged(); }""")
        bauen('window.__app.S.built.meta.maps === 3')
        reihe([mittig(bild(1200, 900)), mittig(hinten(1500, 1125))], ['drei Karten, das Relief läuft über die Fugen', 'von hinten: Klammern, Aufhänger (hier blau), Lageplan'], os.path.join(ZIEL, 'karten_nebeneinander.png'))
        page.evaluate("document.querySelectorAll('details.step').forEach((d, i) => { d.open = i < 2; }); document.querySelector('#fields-box').scrollIntoView({ block: 'center' })")
        page.click('#btn-fields')
        page.wait_for_timeout(900)
        page.screenshot(path=os.path.join(ZIEL, 'karten_anfuegen.png'))
        page.click('#btn-fields-done')

        # ---- Wellen: Küste der Testinsel, ohne und mit
        page.evaluate("""() => { const a = window.__app, p = a.S.params; p.shape = 'square'; p.width = 200; p.groundWidth = 250000; p.center = { lat: 49.4, lon: 1.1 }; p.fields.list = []; a.fieldsChanged(); }""")
        bilder = []
        for an in (False, True):
            page.evaluate('(v) => { window.__app.S.params.water.waves = v; window.__app.writeForm(); }', an)
            bauen(f'window.__app.S.built.params.water.waves === {str(an).lower()} && window.__app.S.built.meta.maps === 1')
            bilder.append(bild(2400, 1800).crop((900, 760, 2020, 1600)))
        reihe(bilder, ['ohne Wellen', 'mit Wellen (Standard)'], os.path.join(ZIEL, 'wellen.png'))
        br.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
