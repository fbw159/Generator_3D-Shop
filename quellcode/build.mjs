// build.mjs – baut den Generator 3D-Shop: Startseite und beide Werkzeuge als je eine HTML-Datei.
//
//   npm install          (einmalig, im Ordner quellcode)
//   node build.mjs       -> ../index.html (Startseite), ../lithophanie.html, ../stadtkarte.html
//   node build.mjs <ziel>   schreibt die drei Dateien in einen anderen Ordner
//
// Jede Werkzeugseite enthält alles, was sie braucht (Programm, Rechenkern als WASM, Schriften) und
// läuft auch ohne Webserver per Doppelklick. Die Stadtkarte braucht zum Laden der Kartendaten Internet.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)); // auch unter Windows
const r = (...p) => path.join(here, ...p);
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '..');
fs.mkdirSync(outDir, { recursive: true });
const safeJs = (s) => s.replace(/<\/script/gi, '<\\/script');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
const pkg = JSON.parse(fs.readFileSync(r('package.json'), 'utf8'));

// ---------------------------------------------------------------------------
// Gemeinsamer Kopf: Rücksprung zur Startseite (beide Werkzeuge)
// ---------------------------------------------------------------------------
const homeLink = fs.readFileSync(r('start/heimlink.html'), 'utf8');

// ---------------------------------------------------------------------------
// 1) Lithophanie-Generator (unverändert übernommen, eigener Code lesbar)
// ---------------------------------------------------------------------------
async function buildLithophanie() {
  const L = (...p) => r('lithophanie', ...p);
  const vendor = await esbuild.build({
    entryPoints: [L('src/vendor.js')], bundle: true, format: 'iife', globalName: 'VENDOR',
    platform: 'browser', minify: true, write: false, legalComments: 'eof', target: 'es2020',
    external: ['node:module'], define: { 'import.meta.url': '"file:///manifold.js"' }, logLevel: 'warning',
  });
  const shim = {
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
  const app = await esbuild.build({
    entryPoints: [L('src/ui/app.js')], bundle: true, format: 'iife', platform: 'browser',
    minify: false, write: false, charset: 'utf8', target: 'es2020', plugins: [shim], logLevel: 'warning',
    banner: { js: '// Lithophanie-Generator – eigener Code (Quelle: quellcode/lithophanie/src)' },
  });
  const fontDir = r('node_modules/@fontsource/fira-sans/files');
  let fonts = '';
  for (const w of [400, 500, 600]) {
    fonts += `@font-face{font-family:"Fira Sans";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(path.join(fontDir, `fira-sans-latin-${w}-normal.woff2`))}) format("woff2");}\n`;
  }
  const wasm = b64(r('node_modules/manifold-3d/manifold.wasm'));
  const tpl = fs.readFileSync(L('src/ui/index.html'), 'utf8');
  const css = fs.readFileSync(L('src/ui/styles.css'), 'utf8');
  const html = tpl
    .replace('<!--__HEIMLINK__-->', () => homeLink)
    .replace('/*__FONTS__*/', () => fonts)
    .replace('/*__CSS__*/', () => css)
    .replace('/*__WASM__*/', () => wasm)
    .replace('/*__VENDOR__*/', () => safeJs(vendor.outputFiles[0].text))
    .replace('/*__APP__*/', () => safeJs(app.outputFiles[0].text));
  if (html.includes('<!--__HEIMLINK__-->') || !html.includes('id="heimlink"')) throw new Error('Lithophanie: Platzhalter für den Rücksprung fehlt');
  const target = path.join(outDir, 'lithophanie.html');
  fs.writeFileSync(target, html);
  console.log(`lithophanie.html  ${(html.length / 1e6).toFixed(2)} MB (Bibliotheken ${kb(vendor.outputFiles[0].text.length)}, eigener Code ${kb(app.outputFiles[0].text.length)}, WASM ${kb(wasm.length)})`);
}

// ---------------------------------------------------------------------------
// 2) Stadtkarten-Generator (mit Laserscan / amtlichen 3D-Gebäuden)
// ---------------------------------------------------------------------------
async function buildStadtkarte() {
  const S = (...p) => r('stadtkarte', ...p);
  const common = {
    bundle: true, format: 'iife', platform: 'browser', target: ['es2020'], minify: true, write: false, legalComments: 'none',
    define: { 'import.meta.url': '"https://localhost/manifold.js"' },
    // Der Stadtkarten-Rechenkern ist mit manifold-3d 3.5.5 geprüft und bleibt dabei
    alias: { 'manifold-3d': 'manifold-3d-stadt' },
    external: ['node:*', 'module', 'fs', 'path', 'crypto', 'url', 'worker_threads'],
    logLevel: 'warning',
  };
  const worker = await esbuild.build({ ...common, entryPoints: [S('src/worker/worker.js')] });
  const main = await esbuild.build({ ...common, entryPoints: [S('src/ui/main.js')] });
  const js = (res) => safeJs(res.outputFiles[0].text);
  let leafletCss = fs.readFileSync(r('node_modules/leaflet/dist/leaflet.css'), 'utf8');
  leafletCss = leafletCss.replace(/url\((images\/[^)]+)\)/g, (m, p) => {
    const f = r('node_modules/leaflet/dist/' + p);
    return fs.existsSync(f) ? `url(data:image/png;base64,${b64(f)})` : m;
  });
  const appCss = fs.readFileSync(S('src/ui/style.css'), 'utf8');
  const wasm = b64(r('node_modules/manifold-3d-stadt/manifold.wasm'));
  // Draco-Dekoder (für die 3D-Kacheln der Schweiz), aus three.js; wird erst bei Bedarf gestartet
  const dracoDir = r('node_modules/three/examples/jsm/libs/draco/gltf');
  const draco = b64(path.join(dracoDir, 'draco_decoder.wasm'));
  const dracoJs = fs.readFileSync(path.join(dracoDir, 'draco_wasm_wrapper.js'), 'utf8');
  const fontsMeta = JSON.parse(fs.readFileSync(S('src/fonts/fonts.json'), 'utf8'));
  const kern = JSON.parse(fs.readFileSync(S('src/fonts/kern.json'), 'utf8'));
  const fonts = { fonts: fontsMeta.map((f) => ({ id: f.id, label: f.label, b64: b64(S(`src/fonts/${f.id}.ttf`)) })), kern };
  let html = fs.readFileSync(S('src/ui/index.html'), 'utf8');
  const put = (marker, content) => {
    const i = html.indexOf(marker);
    if (i < 0) throw new Error('Stadtkarte: Platzhalter fehlt: ' + marker);
    html = html.slice(0, i) + content + html.slice(i + marker.length);
  };
  put('<!--__HEIMLINK__-->', homeLink);
  put('/*LEAFLET_CSS*/', leafletCss);
  put('/*APP_CSS*/', appCss);
  put('/*WASM_B64*/', wasm);
  put('/*DRACO_B64*/', draco);
  put('/*DRACO_JS*/', safeJs(dracoJs));
  put('/*FONTS_JSON*/', JSON.stringify(fonts).replace(/<\//g, '<\\/'));
  put('/*WORKER_JS*/', js(worker));
  put('/*MAIN_JS*/', js(main));
  const target = path.join(outDir, 'stadtkarte.html');
  fs.writeFileSync(target, html);
  console.log(`stadtkarte.html   ${(html.length / 1e6).toFixed(2)} MB (Rechenprozess ${kb(worker.outputFiles[0].text.length)}, Oberfläche ${kb(main.outputFiles[0].text.length)}, WASM ${kb(wasm.length)}, Draco ${kb(draco.length)})`);
}

// ---------------------------------------------------------------------------
// 3) Startseite
// ---------------------------------------------------------------------------
function buildStart() {
  let html = fs.readFileSync(r('start/index.html'), 'utf8');
  const font = b64(r('node_modules/@fontsource/fira-sans/files/fira-sans-latin-600-normal.woff2'));
  html = html.replace('/*__FONT__*/', () => font).replace(/__VERSION__/g, pkg.version);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log(`index.html        ${(html.length / 1024).toFixed(0)} KB (Startseite)`);
}

await buildLithophanie();
await buildStadtkarte();
buildStart();
// Start unter Windows: Webserver nur für diesen Rechner (öffnet die Startseite)
for (const f of ['Generator starten.bat', 'server.ps1']) fs.copyFileSync(r('start', f), path.join(outDir, f));
console.log('Generator starten.bat, server.ps1');
