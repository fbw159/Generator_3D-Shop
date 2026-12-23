// build.mjs – baut den Generator 3D-Shop in zwei Fassungen aus einem Quellcode:
//   interne Fassung  – Startseite (mit „Auftrag öffnen“) und je Generator eine Seite mit allen Einstellungen
//   Kundenversion    – Startseite und je Generator eine schlichte Seite mit „Auftrag abschicken“
// Welche Generatoren es gibt, steht in gemeinsam/produkte.js; wie ihre Seiten entstehen, unten in BAU.
// Beide Fassungen teilen sich Gestaltung (gemeinsam/design.css, intern zusätzlich gemeinsam/intern.css),
// Kopfzeile, Schriften, Rechenkerne und Auftragsdatei. Jede Seite ist eine einzige HTML-Datei mit allem,
// was sie braucht (Programm, Rechenkern als WASM, Schriften).
//
//   npm install                        (einmalig, im Ordner quellcode)
//   node build.mjs <ziel>              -> interne Fassung in den Ordner <ziel> (Repository Generator_3D-Shop: ..)
//   node build.mjs --kunde <ziel>      -> Kundenversion in den Ordner <ziel> (Repository 3D-Shop_Kundenversion)
//   node build.mjs                     -> interne Fassung nach .. und, falls der Ordner ../../3D-Shop_Kundenversion
//                                         existiert, die Kundenversion dorthin
//
// Stadtkarte und Topografie brauchen zum Laden der Karten- und Höhendaten Internet, die Lithophanie nicht.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUKTE } from './gemeinsam/produkte.js';

const here = path.dirname(fileURLToPath(import.meta.url)); // auch unter Windows
const r = (...p) => path.join(here, ...p);
const read = (...p) => fs.readFileSync(r(...p), 'utf8');
const safeJs = (s) => s.replace(/<\/script/gi, '<\\/script');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const kb = (n) => (n / 1024).toFixed(0) + ' KB';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pkg = JSON.parse(read('package.json'));
const KUNDE_STANDARD = path.join(here, '..', '..', '3D-Shop_Kundenversion');
const KUNDE_URL = 'https://fbw159.github.io/3D-Shop_Kundenversion/';

const kundeSrc = read('kunde/auftrag.js');
const SHOP = (kundeSrc.match(/export const SHOP = '([^']+)'/) || [])[1] || '3D-Druckservice Rostock';
const KVERSION = (kundeSrc.match(/export const KUNDEN_VERSION = '([^']+)'/) || [])[1] || '1.0';
// interne Fassung: Version aus package.json ohne „.0“ am Ende (2.9.0 -> 2.9), wie die Kundenversion
const IVERSION = pkg.version.replace(/\.0$/, '');

// Eine Versionsnummer für alles: package.json, Kundenversion (kunde/auftrag.js) und die Rechenkerne von
// Stadtkarte und Topografie (stehen in Prüfbericht, Auftragsdatei und LIESMICH). Weicht eine ab, bricht der Bau ab.
for (const [wo, datei, muster] of [['Stadtkarte', 'stadtkarte/src/core/model.js', /export const VERSION = '([^']+)'/], ['Topografie', 'topografie/src/core/proj.js', /export const VERSION = '([^']+)'/]]) {
  const v = (read(datei).match(muster) || [])[1];
  if (v !== IVERSION) throw new Error(`build.mjs: Version ${v} in ${datei} (${wo}) passt nicht zu ${IVERSION} in package.json`);
}
if (KVERSION !== IVERSION) throw new Error(`build.mjs: KUNDEN_VERSION ${KVERSION} (kunde/auftrag.js) passt nicht zu ${IVERSION} in package.json`);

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
// Gemeinsam für alle Seiten: Zeichen, Kopfzeile, Schriften, Gestaltung
// ---------------------------------------------------------------------------
// Zeichen: Leuchtturm (Warnemünde) mit Licht – Platzhalter, bis es ein Logo gibt
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0a2989"/><path d="M19.6 8.4 28 5.6v6.4z" fill="#ffb44a" opacity=".5"/><path d="M13.1 12h5.8l1.7 14H11.4z" fill="#fff"/><path d="M12.4 17.6h7.2M11.9 22h8.2" stroke="#0a2989" stroke-width="1.7"/><rect x="13" y="8" width="6" height="3.6" rx=".6" fill="#ffb44a"/><path d="M12.2 8 16 5l3.8 3z" fill="#fff"/><path d="M7 27.2h18" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg>';
const ICON = 'data:image/svg+xml,' + encodeURIComponent(LOGO.replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'));
const ORDNER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18V9.5A1.5 1.5 0 0 0 18.5 8h-7L9.6 5.5H5.5A1.5 1.5 0 0 0 4 7Z"/><path d="M12 11.2v5.3M9.6 13.6 12 11.2l2.4 2.4"/></svg>';

/**
 * Generatoren einer Fassung: intern alle, in der Kundenversion ohne die mit kunde.aktiv === false
 * (ausgeblendet, weil noch nicht im Shop – produkte.js).
 */
const produkteFuer = (fassung) => (fassung === 'kunde' ? PRODUKTE.filter((p) => p.kunde.aktiv !== false) : PRODUKTE);
/** „A, B und C“ bzw. „A, B oder C“. */
const reihe = (teile, wort) => (teile.length < 2 ? teile.join('') : `${teile.slice(0, -1).join(', ')} ${wort} ${teile[teile.length - 1]}`);

/**
 * Kopfzeile: Zeichen und Name (zur Startseite), Navigation zu allen Generatoren der Liste; intern
 * zusätzlich das Etikett „Intern“ und der Knopf „Auftrag öffnen“. aktiv: id der Seite (null = Startseite).
 */
function kopf(fassung, aktiv) {
  const nav = produkteFuer(fassung).map((p) => `<a href="${p.datei}"${p.id === aktiv ? ' aria-current="page"' : ''}>${esc((fassung === 'kunde' && p.kunde.nav) || p.name)}</a>`).join('');
  const start = aktiv ? '' : ' aria-current="page"';
  if (fassung === 'kunde') {
    return `<header class="kopf">\n  <a class="marke" href="index.html"${start}>${LOGO}<b>${esc(SHOP)}</b></a>\n  <nav aria-label="Produkte">${nav}</nav>\n</header>`;
  }
  return `<header class="kopf">\n  <a class="marke" id="heimlink" href="index.html"${start} title="Zur Startseite">${LOGO}<b>${esc(SHOP)}</b><span class="etikett">Intern</span></a>\n`
    + `  <nav aria-label="Generatoren">${nav}</nav>\n`
    + `  <button type="button" class="btn small" id="auftraglink" title="Kundenauftrag (ZIP aus der Kundenversion) oder gespeicherten Auftrag öffnen – der passende Generator wird gewählt">${ORDNER}<span>Auftrag öffnen</span></button>`
    + '<input type="file" id="auftraglink-datei" accept=".zip,.json,application/zip,application/json" hidden>\n</header>';
}

/** Kacheln der Startseite aus der Liste der Generatoren. */
function karten(fassung) {
  return produkteFuer(fassung).map((p) => {
    const t = p[fassung];
    const etikett = t.etikett ? ` <span class="etikett">${esc(t.etikett)}</span>` : '';
    const punkte = t.punkte ? `<ul>${t.punkte.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    return `    <a class="produkt" href="${p.datei}" id="go-${p.id}">\n      <div class="bild" aria-hidden="true">${p.bild}</div>\n`
      + `      <div class="text"><h2>${esc(t.titel)}${etikett}</h2><p>${esc(t.text)}</p>${punkte}<span class="btn primary">${esc(t.knopf)}</span></div>\n    </a>`;
  }).join('\n');
}

let fontCache = null;
/** Fira Sans (Text) und Archivo Black (Überschriften) als eingebettete Webschriften. */
function fontsCss() {
  if (fontCache) return fontCache;
  const dir = r('node_modules/@fontsource/fira-sans/files');
  const fira = [400, 500, 600].map((w) => `@font-face{font-family:"Fira Sans";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(path.join(dir, `fira-sans-latin-${w}-normal.woff2`))}) format("woff2");}`).join('\n');
  const archivo = `@font-face{font-family:"Archivo Black";font-style:normal;font-weight:400;font-display:swap;src:url(data:font/ttf;base64,${b64(r('stadtkarte/src/fonts/archivo.ttf'))}) format("truetype");}`;
  fontCache = fira + '\n' + archivo + '\n';
  return fontCache;
}

/** Textmarken der Vorlagen (vor dem Einsetzen der Programme, damit deren Code unberührt bleibt). */
function marken(html, fassung) {
  return html.replace(/__SHOP__/g, SHOP).replace(/__LOGO__/g, LOGO).replace(/__ICON__/g, ICON)
    .replace(/__KVERSION__/g, KVERSION).replace(/__VERSION__/g, fassung === 'kunde' ? KVERSION : IVERSION)
    .replace(/__KUNDE_URL__/g, KUNDE_URL);
}

/** Eine Seite aus Vorlage, gemeinsamen Teilen (Kopfzeile, Schriften, Gestaltung) und eigenen Teilen. */
function seite(vorlage, fassung, aktiv, teile) {
  const html = marken(fs.readFileSync(vorlage, 'utf8'), fassung);
  return fill(html, [
    ['<!--__KOPF__-->', kopf(fassung, aktiv)],
    ['/*__FONTS__*/', fontsCss()],
    ['/*__DESIGN_CSS__*/', read('gemeinsam/design.css')],
    ...(fassung === 'intern' ? [['/*__INTERN_CSS__*/', read('gemeinsam/intern.css')]] : []),
    ...teile,
  ], `${fassung}/${path.basename(vorlage)}`);
}

// ---------------------------------------------------------------------------
// Bausteine der Generatoren
// ---------------------------------------------------------------------------
/**
 * Kundenversion: Die Liste der Wahrzeichen kommt ohne Rechtetexte in die Seite, geschützte Namen (m, a) durch „Bauwerk“
 * ersetzt – sie dürfen dort nirgends stehen, auch nicht im Quelltext (seit 3.9). Am Modell ändert das nichts.
 */
const listeKunde = {
  name: 'wahrzeichen-kunde',
  setup(b) {
    b.onLoad({ filter: /wahrzeichen_liste\.js$/ }, async () => {
      const { LISTE } = await import('./stadtkarte/src/core/wahrzeichen_liste.js');
      const rows = LISTE.map(([k, name, ort, lat, lon, h, , x]) => [k, x && (x.m || x.a) ? 'Bauwerk' : name, ort, lat, lon, h, '', ...(x ? [x] : [])]);
      return { contents: `export const LISTE = ${JSON.stringify(rows)};`, loader: 'js' };
    });
  },
};

let stadtCache = null, kundeWorker = null;
/** Stadtkarte: Rechenprozess, Leaflet-CSS, WASM, Draco-Dekoder, Schriften – für beide Fassungen gleich. */
async function stadtAssets() {
  if (stadtCache) return stadtCache;
  const S = (...p) => r('stadtkarte', ...p);
  const worker = await esbuild.build({ ...stadtCommon, entryPoints: [S('src/worker/worker.js')] });
  let leafletCss = read('node_modules/leaflet/dist/leaflet.css');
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
async function stadtPage(fassung, template, entry, extra = []) {
  const a = await stadtAssets();
  let worker = a.worker;
  if (fassung === 'kunde') {
    if (!kundeWorker) kundeWorker = (await esbuild.build({ ...stadtCommon, entryPoints: [r('stadtkarte/src/worker/worker.js')], plugins: [listeKunde] })).outputFiles[0].text;
    worker = kundeWorker;
    if (/Neuschwanstein|Heinrich-Hertz|EU-Marke/.test(worker)) throw new Error('build.mjs: geschützte Namen in der Kundenversion');
  }
  const main = await esbuild.build({ ...stadtCommon, entryPoints: [entry] });
  const html = seite(template, fassung, 'stadtkarte', [
    ...extra,
    ['/*LEAFLET_CSS*/', a.leafletCss],
    ['/*WASM_B64*/', a.wasm],
    ['/*DRACO_B64*/', a.draco],
    ['/*DRACO_JS*/', safeJs(a.dracoJs)],
    ['/*FONTS_JSON*/', a.fontsJson],
    ['/*WORKER_JS*/', safeJs(worker)],
    ['/*MAIN_JS*/', safeJs(main.outputFiles[0].text)],
  ]);
  return { html, info: `Rechenprozess ${kb(worker.length)}, Oberfläche ${kb(main.outputFiles[0].text.length)}, WASM ${kb(a.wasm.length)}, Draco ${kb(a.draco.length)}` };
}

let topoWorker = null;
/**
 * Topografie-Seite aus Vorlage und Oberfläche (topografie/src/ui/main.js intern, kunde/topografie.js).
 * Rechenkern (WASM), Schriften und Leaflet sind dieselben wie bei der Stadtkarte; der Rechenprozess ist ein eigener.
 */
async function topoPage(fassung, template, entry, extra = []) {
  const a = await stadtAssets();
  if (!topoWorker) topoWorker = (await esbuild.build({ ...stadtCommon, entryPoints: [r('topografie/src/worker/worker.js')] })).outputFiles[0].text;
  const main = await esbuild.build({ ...stadtCommon, entryPoints: [entry] });
  const html = seite(template, fassung, 'topografie', [
    ...extra,
    ['/*LEAFLET_CSS*/', a.leafletCss],
    ['/*WASM_B64*/', a.wasm],
    ['/*FONTS_JSON*/', a.fontsJson],
    ['/*WORKER_JS*/', safeJs(topoWorker)],
    ['/*MAIN_JS*/', safeJs(main.outputFiles[0].text)],
  ]);
  return { html, info: `Rechenprozess ${kb(topoWorker.length)}, Oberfläche ${kb(main.outputFiles[0].text.length)}, WASM ${kb(a.wasm.length)}` };
}

let lithoCache = null;
/** Lithophanie: Bibliotheken (three.js, Manifold) als VENDOR, WASM. */
async function lithoAssets() {
  if (lithoCache) return lithoCache;
  const vendor = await esbuild.build({
    entryPoints: [r('lithophanie/src/vendor.js')], bundle: true, format: 'iife', globalName: 'VENDOR',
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

async function lithoPage(fassung, template, entry, banner, extra = []) {
  const a = await lithoAssets();
  const app = await lithoApp(entry, banner);
  const html = seite(template, fassung, 'lithophanie', [
    ...extra,
    ['/*__WASM__*/', a.wasm],
    ['/*__VENDOR__*/', safeJs(a.vendor)],
    ['/*__APP__*/', safeJs(app)],
  ]);
  return { html, info: `Bibliotheken ${kb(a.vendor.length)}, eigener Code ${kb(app.length)}, WASM ${kb(a.wasm.length)}` };
}

// ---------------------------------------------------------------------------
// BAU – je Generator aus produkte.js: wie die interne Seite und die Kundenseite entstehen.
// Neuer Generator: hier unter seiner id eintragen (Muster wie unten), Seiten liegen dann unter p.datei.
// ---------------------------------------------------------------------------
const BAU = {
  lithophanie: {
    intern: () => lithoPage('intern', r('lithophanie/src/ui/index.html'), r('lithophanie/src/ui/app.js'),
      '// Lithophanie – Generator 3D-Shop, interne Fassung (Quelle: quellcode/lithophanie/src)',
      [['/*__CSS__*/', read('lithophanie/src/ui/styles.css')]]),
    kunde: () => lithoPage('kunde', r('kunde/lithophanie.html'), r('kunde/lithophanie.js'),
      '// Lithophanie – Kundenversion (Quelle: quellcode/kunde, Rechenkern quellcode/lithophanie/src)'),
  },
  stadtkarte: {
    intern: () => stadtPage('intern', r('stadtkarte/src/ui/index.html'), r('stadtkarte/src/ui/main.js'),
      [['/*APP_CSS*/', read('stadtkarte/src/ui/style.css')]]),
    kunde: () => stadtPage('kunde', r('kunde/stadtkarte.html'), r('kunde/stadtkarte.js')),
  },
  topografie: {
    // sieht aus wie die Stadtkarte: deren style.css, dazu das Wenige, was die Topografie zusätzlich braucht
    intern: () => topoPage('intern', r('topografie/src/ui/index.html'), r('topografie/src/ui/main.js'),
      [['/*APP_CSS*/', read('stadtkarte/src/ui/style.css') + '\n' + read('topografie/src/ui/style.css')]]),
    kunde: () => topoPage('kunde', r('kunde/topografie.html'), r('kunde/topografie.js')),
  },
};

for (const p of PRODUKTE) {
  if (!BAU[p.id] || !BAU[p.id].intern || !BAU[p.id].kunde) throw new Error(`build.mjs: für „${p.id}“ (produkte.js) fehlt der Eintrag in BAU (intern und kunde)`);
  for (const k of ['mehrzahl', 'beschreibung', 'wahl']) if (!p.kunde || !p.kunde[k]) throw new Error(`build.mjs: für „${p.id}“ fehlt kunde.${k} in produkte.js (Texte der Kunden-Startseite)`);
}

const groesse = (html) => (html.length > 1e6 ? `${(html.length / 1e6).toFixed(2)} MB` : kb(html.length));

// ---------------------------------------------------------------------------
// Interne Fassung
// ---------------------------------------------------------------------------
async function buildIntern(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of PRODUKTE) {
    const { html, info } = await BAU[p.id].intern();
    fs.writeFileSync(path.join(outDir, p.datei), html);
    console.log(`${p.datei.padEnd(22)} ${groesse(html)} (${info})`);
  }
  const js = await esbuild.build({ entryPoints: [r('start/start.js')], bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: true, write: false, logLevel: 'warning' });
  const html = seite(r('start/index.html'), 'intern', null, [
    ['<!--__PRODUKTKARTEN__-->', karten('intern')],
    ['/*__START_JS__*/', safeJs(js.outputFiles[0].text)],
  ]);
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log(`${'index.html'.padEnd(22)} ${groesse(html)} (Startseite mit „Auftrag öffnen“)`);
  // Start unter Windows ohne Internetseite: Webserver nur für diesen Rechner (öffnet die Startseite)
  for (const f of ['Generator starten.bat', 'server.ps1']) fs.copyFileSync(r('start', f), path.join(outDir, f));
  console.log('Generator starten.bat, server.ps1');
}

// ---------------------------------------------------------------------------
// Kundenversion
// ---------------------------------------------------------------------------
async function buildKunde(dir) {
  fs.mkdirSync(dir, { recursive: true });
  // Titel, Beschreibung und Ablauf der Startseite nennen genau die Generatoren, die es in der Kundenversion gibt
  const da = produkteFuer('kunde').map((p) => p.kunde);
  const start = seite(r('kunde/index.html'), 'kunde', null, [['<!--__PRODUKTKARTEN__-->', karten('kunde')]])
    .replace(/__PRODUKTE_MEHRZAHL__/g, esc(reihe(da.map((k) => k.mehrzahl), 'und')))
    .replace(/__PRODUKTE_BESCHREIBUNG__/g, esc(reihe(da.map((k) => k.beschreibung), 'oder')))
    .replace(/__PRODUKTE_WAHL__/g, esc(reihe(da.map((k, i) => (i ? k.wahl : k.wahl[0].toUpperCase() + k.wahl.slice(1))), 'oder')));
  fs.writeFileSync(path.join(dir, 'index.html'), start);
  console.log(`Kunde ${'index.html'.padEnd(18)} ${groesse(start)} (Startseite)`);
  for (const p of PRODUKTE) {
    if (p.kunde.aktiv === false) {
      // ausgeblendet: Eine Seite aus einem früheren Bau darf nicht online stehen bleiben
      fs.rmSync(path.join(dir, p.datei), { force: true });
      console.log(`Kunde ${p.datei.padEnd(18)} ausgeblendet (kunde.aktiv: false in produkte.js)`);
      continue;
    }
    const { html, info } = await BAU[p.id].kunde();
    fs.writeFileSync(path.join(dir, p.datei), html);
    console.log(`Kunde ${p.datei.padEnd(18)} ${groesse(html)} (${info})`);
  }
  // Dateien des Repositorys (README, GitHub Pages ohne Jekyll) und Lizenzen (aus LIZENZEN.txt der internen Fassung)
  fs.cpSync(r('kunde/repo'), dir, { recursive: true });
  const lic = fs.readFileSync(r('..', 'LIZENZEN.txt'), 'utf8');
  const cut = lic.indexOf('  Bibliothek / Schrift');
  if (cut < 0) throw new Error('LIZENZEN.txt: Tabelle nicht gefunden');
  fs.writeFileSync(path.join(dir, 'LIZENZEN.txt'), `${SHOP} – Kundenversion ${KVERSION}: Lizenzen der eingebetteten Bibliotheken und Schriften\n`
    + '='.repeat(78) + '\n\n'
    + 'Programm: eigene Entwicklung für den 3D-Druckservice Rostock (Quellcode: github.com/fbw159/Generator_3D-Shop,\n'
    + 'Ordner quellcode). Die HTML-Dateien enthalten (verkleinert) die folgenden Bibliotheken und Schriften;\n'
    + 'Archivo Black und Fira Sans dienen auch als Schrift der Oberfläche.\n'
    + 'Ihre Lizenzen erlauben die Nutzung, auch gewerblich, wenn diese Hinweise mitgegeben werden.\n\n' + lic.slice(cut));
  console.log(`Kunde: ${[...fs.readdirSync(r('kunde/repo')), 'LIZENZEN.txt'].join(', ')}`);
}

// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
if (args[0] === '--kunde') {
  const dir = path.resolve(args[1] || KUNDE_STANDARD);
  await buildKunde(dir);
  console.log(`Kundenversion ${KVERSION} -> ${dir}`);
} else if (args[0]) {
  await buildIntern(path.resolve(args[0]));
  console.log(`Interne Fassung ${IVERSION} -> ${path.resolve(args[0])}`);
} else {
  await buildIntern(path.join(here, '..'));
  if (fs.existsSync(KUNDE_STANDARD)) {
    await buildKunde(KUNDE_STANDARD);
    console.log(`Kundenversion -> ${KUNDE_STANDARD}`);
  } else {
    console.log(`Kundenversion nicht gebaut: Ordner ${KUNDE_STANDARD} fehlt (node build.mjs --kunde <ziel>).`);
  }
}
