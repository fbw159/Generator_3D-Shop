// build.mjs – baut den Generator 3D-Shop: die interne Fassung (Startseite und beide Werkzeuge) und die
// Kundenversion (eigene, schlichte Oberfläche auf demselben Rechenkern). Jede Seite ist eine einzige
// HTML-Datei mit allem, was sie braucht (Programm, Rechenkern als WASM, Schriften).
//
//   npm install                  (einmalig, im Ordner quellcode)
//   node build.mjs               -> interne Fassung nach ..  (index.html, lithophanie.html, stadtkarte.html)
//                                   und Kundenversion nach ../../3D-Shop_Kundenversion, falls der Ordner existiert
//   node build.mjs <ziel>        -> nur die interne Fassung, in einen anderen Ordner (für die Tests)
//   node build.mjs --kunde [<ziel>]  -> nur die Kundenversion (Standard: ../../3D-Shop_Kundenversion)
//
// Die Stadtkarte braucht zum Laden der Kartendaten Internet, die Lithophanie nicht.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)); // auch unter Windows
const r = (...p) => path.join(here, ...p);
const safeJs = (s) => s.replace(/<\/script/gi, '<\\/script');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
const pkg = JSON.parse(fs.readFileSync(r('package.json'), 'utf8'));
const KUNDE_STANDARD = path.join(here, '..', '..', '3D-Shop_Kundenversion');

/** Platzhalter ersetzen; fehlt einer, bricht der Bau ab. */
function fill(html, pairs, what) {
  for (const [marker, content] of pairs) {
    const i = html.indexOf(marker);
    if (i < 0) throw new Error(`${what}: Platzhalter fehlt: ${marker}`);
    html = html.slice(0, i) + content + html.slice(i + marker.length);
  }
  return html;
}

// ---------------------------------------------------------------------------
// Gemeinsame Teile
// ---------------------------------------------------------------------------
// Rücksprung zur Startseite und Knopf „Auftrag öffnen“ (interne Fassung, beide Werkzeuge)
const homeLink = fs.readFileSync(r('start/heimlink.html'), 'utf8');

let stadtCache = null;
/** Stadtkarte: Rechenprozess, Leaflet-CSS, WASM, Draco-Dekoder, Schriften – für beide Fassungen gleich. */
async function stadtAssets() {
  if (stadtCache) return stadtCache;
  const S = (...p) => r('stadtkarte', ...p);
  const worker = await esbuild.build({ ...stadtCommon, entryPoints: [S('src/worker/worker.js')] });
  let leafletCss = fs.readFileSync(r('node_modules/leaflet/dist/leaflet.css'), 'utf8');
  leafletCss = leafletCss.replace(/url\((images\/[^)]+)\)/g, (m, p) => {
    const f = r('node_modules/leaflet/dist/' + p);
    return fs.existsSync(f) ? `url(data:image/png;base64,${b64(f)})` : m;
  });
  const wasm = b64(r('node_modules/manifold-3d-stadt/manifold.wasm'));
  // Draco-Dekoder (für die 3D-Kacheln der Schweiz), aus three.js; wird erst bei Bedarf gestartet
  const dracoDir = r('node_modules/three/examples/jsm/libs/draco/gltf');
  const draco = b64(path.join(dracoDir, 'draco_decoder.wasm'));
  const dracoJs = fs.readFileSync(path.join(dracoDir, 'draco_wasm_wrapper.js'), 'utf8');
  const fontsMeta = JSON.parse(fs.readFileSync(S('src/fonts/fonts.json'), 'utf8'));
  const kern = JSON.parse(fs.readFileSync(S('src/fonts/kern.json'), 'utf8'));
  const fonts = { fonts: fontsMeta.map((f) => ({ id: f.id, label: f.label, b64: b64(S(`src/fonts/${f.id}.ttf`)) })), kern };
  stadtCache = { worker: worker.outputFiles[0].text, leafletCss, wasm, draco, dracoJs, fontsJson: JSON.stringify(fonts).replace(/<\//g, '<\\/') };
  return stadtCache;
}

const stadtCommon = {
  bundle: true, format: 'iife', platform: 'browser', target: ['es2020'], minify: true, write: false, legalComments: 'none',
  define: { 'import.meta.url': '"https://localhost/manifold.js"' },
  // Der Stadtkarten-Rechenkern ist mit manifold-3d 3.5.5 geprüft und bleibt dabei
  alias: { 'manifold-3d': 'manifold-3d-stadt' },
  external: ['node:*', 'module', 'fs', 'path', 'crypto', 'url', 'worker_threads'],
  logLevel: 'warning',
};

/** Stadtkarten-Seite aus Vorlage und Oberfläche (main.js intern, kunde/stadtkarte.js). */
async function stadtPage(template, entry, extra = []) {
  const a = await stadtAssets();
  const main = await esbuild.build({ ...stadtCommon, entryPoints: [entry] });
  const html = fill(fs.readFileSync(template, 'utf8'), [
    ...extra,
    ['/*LEAFLET_CSS*/', a.leafletCss],
    ['/*WASM_B64*/', a.wasm],
    ['/*DRACO_B64*/', a.draco],
    ['/*DRACO_JS*/', safeJs(a.dracoJs)],
    ['/*FONTS_JSON*/', a.fontsJson],
    ['/*WORKER_JS*/', safeJs(a.worker)],
    ['/*MAIN_JS*/', safeJs(main.outputFiles[0].text)],
  ], path.basename(template));
  return { html, info: `Rechenprozess ${kb(a.worker.length)}, Oberfläche ${kb(main.outputFiles[0].text.length)}, WASM ${kb(a.wasm.length)}, Draco ${kb(a.draco.length)}` };
}

let lithoCache = null;
/** Lithophanie: Bibliotheken (three.js, Manifold) als VENDOR, WASM. */
async function lithoAssets() {
  if (lithoCache) return lithoCache;
  const L = (...p) => r('lithophanie', ...p);
  const vendor = await esbuild.build({
    entryPoints: [L('src/vendor.js')], bundle: true, format: 'iife', globalName: 'VENDOR',
    platform: 'browser', minify: true, write: false, legalComments: 'eof', target: 'es2020',
    external: ['node:module'], define: { 'import.meta.url': '"file:///manifold.js"' }, logLevel: 'warning',
  });
  lithoCache = { vendor: vendor.outputFiles[0].text, wasm: b64(r('node_modules/manifold-3d/manifold.wasm')) };
  return lithoCache;
}

const vendorShim = {
  name: 'vendor-shim',
  setup(b) {
    b.onResolve({ filter: /^(three|three\/addons\/controls\/OrbitControls\.js|manifold-3d)$/ }, (a) => ({ path: a.path, namespace: 'vendor' }));
    b.onLoad({ filter: /.*/, namespace: 'vendor' }, (a) => ({
      loader: 'js',
      contents: a.path === 'three' ? 'module.exports = window.VENDOR.THREE;'
        : a.path === 'manifold-3d' ? 'module.exports = window.VENDOR.ManifoldModule;'
          : 'module.exports = { OrbitControls: window.VENDOR.OrbitControls };',
    }));
  },
};

async function lithoApp(entry, banner) {
  const app = await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser',
    minify: false, write: false, charset: 'utf8', target: 'es2020', plugins: [vendorShim], logLevel: 'warning',
    banner: { js: banner },
  });
  return app.outputFiles[0].text;
}

/** Fira Sans als eingebettete Webschrift (woff2), Gewichte nach Wahl. */
function firaCss(weights) {
  const dir = r('node_modules/@fontsource/fira-sans/files');
  return weights.map((w) => `@font-face{font-family:"Fira Sans";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(path.join(dir, `fira-sans-latin-${w}-normal.woff2`))}) format("woff2");}`).join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Interne Fassung
// ---------------------------------------------------------------------------
async function buildLithophanie(outDir) {
  const L = (...p) => r('lithophanie', ...p);
  const a = await lithoAssets();
  const app = await lithoApp(L('src/ui/app.js'), '// Lithophanie-Generator – eigener Code (Quelle: quellcode/lithophanie/src)');
  const css = fs.readFileSync(L('src/ui/styles.css'), 'utf8');
  const html = fill(fs.readFileSync(L('src/ui/index.html'), 'utf8'), [
    ['<!--__HEIMLINK__-->', homeLink],
    ['/*__FONTS__*/', firaCss([400, 500, 600])],
    ['/*__CSS__*/', css],
    ['/*__WASM__*/', a.wasm],
    ['/*__VENDOR__*/', safeJs(a.vendor)],
    ['/*__APP__*/', safeJs(app)],
  ], 'Lithophanie');
  fs.writeFileSync(path.join(outDir, 'lithophanie.html'), html);
  console.log(`lithophanie.html  ${(html.length / 1e6).toFixed(2)} MB (Bibliotheken ${kb(a.vendor.length)}, eigener Code ${kb(app.length)}, WASM ${kb(a.wasm.length)})`);
}

async function buildStadtkarte(outDir) {
  const { html, info } = await stadtPage(r('stadtkarte/src/ui/index.html'), r('stadtkarte/src/ui/main.js'), [
    ['<!--__HEIMLINK__-->', homeLink],
    ['/*APP_CSS*/', fs.readFileSync(r('stadtkarte/src/ui/style.css'), 'utf8')],
  ]);
  fs.writeFileSync(path.join(outDir, 'stadtkarte.html'), html);
  console.log(`stadtkarte.html   ${(html.length / 1e6).toFixed(2)} MB (${info})`);
}

async function buildStart(outDir) {
  const font = b64(r('node_modules/@fontsource/fira-sans/files/fira-sans-latin-600-normal.woff2'));
  const js = await esbuild.build({ entryPoints: [r('start/start.js')], bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: true, write: false, logLevel: 'warning' });
  let html = fs.readFileSync(r('start/index.html'), 'utf8');
  html = fill(html, [['/*__FONT__*/', font], ['/*__START_JS__*/', safeJs(js.outputFiles[0].text)]], 'Startseite').replace(/__VERSION__/g, pkg.version);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log(`index.html        ${(html.length / 1024).toFixed(0)} KB (Startseite mit „Auftrag öffnen“)`);
}

async function buildIntern(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  await buildLithophanie(outDir);
  await buildStadtkarte(outDir);
  await buildStart(outDir);
  // Start unter Windows: Webserver nur für diesen Rechner (öffnet die Startseite)
  for (const f of ['Generator starten.bat', 'server.ps1']) fs.copyFileSync(r('start', f), path.join(outDir, f));
  console.log('Generator starten.bat, server.ps1');
}

// ---------------------------------------------------------------------------
// Kundenversion
// ---------------------------------------------------------------------------
const kundeSrc = fs.readFileSync(r('kunde/auftrag.js'), 'utf8');
const SHOP = (kundeSrc.match(/export const SHOP = '([^']+)'/) || [])[1] || '3D-Druckservice Rostock';
const KVERSION = (kundeSrc.match(/export const KUNDEN_VERSION = '([^']+)'/) || [])[1] || '1.0';
// Zeichen: Leuchtturm (Warnemünde) mit Licht – Platzhalter, bis es ein Logo gibt
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0a2989"/><path d="M19.6 8.4 28 5.6v6.4z" fill="#ffb44a" opacity=".5"/><path d="M13.1 12h5.8l1.7 14H11.4z" fill="#fff"/><path d="M12.4 17.6h7.2M11.9 22h8.2" stroke="#0a2989" stroke-width="1.7"/><rect x="13" y="8" width="6" height="3.6" rx=".6" fill="#ffb44a"/><path d="M12.2 8 16 5l3.8 3z" fill="#fff"/><path d="M7 27.2h18" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg>';
const ICON = 'data:image/svg+xml,' + encodeURIComponent(LOGO.replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'));

function kundeCommon() {
  const archivo = b64(r('stadtkarte/src/fonts/archivo.ttf'));
  const fonts = firaCss([400, 500, 600]) + `@font-face{font-family:"Archivo Black";font-style:normal;font-weight:400;font-display:swap;src:url(data:font/ttf;base64,${archivo}) format("truetype");}\n`;
  const css = fs.readFileSync(r('kunde/kunde.css'), 'utf8');
  return [['/*__FONTS__*/', fonts], ['/*__KUNDE_CSS__*/', css]];
}

function kundeText(html) {
  return html.replace(/__SHOP__/g, SHOP).replace(/__KVERSION__/g, KVERSION).replace(/__LOGO__/g, LOGO).replace(/__ICON__/g, ICON);
}

async function buildKunde(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const K = (...p) => r('kunde', ...p);
  // Startseite
  let html = kundeText(fill(fs.readFileSync(K('index.html'), 'utf8'), kundeCommon(), 'Kunde Startseite'));
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  console.log(`Kunde index.html        ${(html.length / 1024).toFixed(0)} KB (Startseite)`);
  // Stadtkarte
  const st = await stadtPage(K('stadtkarte.html'), K('stadtkarte.js'), kundeCommon());
  html = kundeText(st.html);
  fs.writeFileSync(path.join(dir, 'stadtkarte.html'), html);
  console.log(`Kunde stadtkarte.html   ${(html.length / 1e6).toFixed(2)} MB (${st.info})`);
  // Lithophanie
  const a = await lithoAssets();
  const app = await lithoApp(K('lithophanie.js'), '// Lithophanie – Kundenversion (Quelle: quellcode/kunde, Rechenkern quellcode/lithophanie/src)');
  html = kundeText(fill(fs.readFileSync(K('lithophanie.html'), 'utf8'), [
    ...kundeCommon(),
    ['/*__WASM__*/', a.wasm],
    ['/*__VENDOR__*/', safeJs(a.vendor)],
    ['/*__APP__*/', safeJs(app)],
  ], 'Kunde Lithophanie'));
  fs.writeFileSync(path.join(dir, 'lithophanie.html'), html);
  console.log(`Kunde lithophanie.html  ${(html.length / 1e6).toFixed(2)} MB (eigener Code ${kb(app.length)})`);
  // Dateien des Repositorys (README, GitHub Pages ohne Jekyll) und Lizenzen (aus LIZENZEN.txt der internen Fassung)
  fs.cpSync(K('repo'), dir, { recursive: true });
  const lic = fs.readFileSync(r('..', 'LIZENZEN.txt'), 'utf8');
  const cut = lic.indexOf('  Bibliothek / Schrift');
  if (cut < 0) throw new Error('LIZENZEN.txt: Tabelle nicht gefunden');
  fs.writeFileSync(path.join(dir, 'LIZENZEN.txt'), `${SHOP} – Kundenversion ${KVERSION}: Lizenzen der eingebetteten Bibliotheken und Schriften\n`
    + '='.repeat(78) + '\n\n'
    + 'Programm: eigene Entwicklung für den 3D-Druckservice Rostock (Quellcode: github.com/fbw159/Generator_3D-Shop,\n'
    + 'Ordner quellcode/kunde). Die Dateien index.html, lithophanie.html und stadtkarte.html enthalten (verkleinert)\n'
    + 'die folgenden Bibliotheken und Schriften; Archivo Black und Fira Sans dienen auch als Schrift der Oberfläche.\n'
    + 'Ihre Lizenzen erlauben die Nutzung, auch gewerblich, wenn diese Hinweise mitgegeben werden.\n\n' + lic.slice(cut));
  console.log(`Kunde: ${[...fs.readdirSync(K('repo')), 'LIZENZEN.txt'].join(', ')}`);
}

// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
if (args[0] === '--kunde') {
  const dir = path.resolve(args[1] || KUNDE_STANDARD);
  await buildKunde(dir);
  console.log(`Kundenversion -> ${dir}`);
} else if (args[0]) {
  await buildIntern(path.resolve(args[0]));
} else {
  await buildIntern(path.join(here, '..'));
  if (fs.existsSync(KUNDE_STANDARD)) {
    await buildKunde(KUNDE_STANDARD);
    console.log(`Kundenversion -> ${KUNDE_STANDARD}`);
  } else {
    console.log(`Kundenversion nicht gebaut: Ordner ${KUNDE_STANDARD} fehlt (node build.mjs --kunde <ziel>).`);
  }
}
