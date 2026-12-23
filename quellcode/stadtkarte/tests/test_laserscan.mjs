// Tests für den Laserscan-Teil der Stadtkarte (Node, ohne Netz):
//   1. Koordinaten (UTM, RD, LV95, Lambert, ECEF) gegen pyproj-Werte
//   2. GeoTIFF-Leser: alle Kompressionen und Prädiktoren
//   3. Dachflächen aus Dreiecken zusammensetzen
//   4. 3D-Tiles: echte basemap.de-Kacheln (Campus AUF Rostock) über den vollen Ablauf von
//      loadBuildings (Tileset durchsuchen, glb lesen, Dächer bilden) – Ergebnis wie im Browser
//   5. Gelände: Raster in Landeskoordinaten, Stapel mit Lückenfüller, RGB-Kodierungen
//   6. Modell: Campus mit amtlichen 3D-Gebäuden und DGM, Prüfung der Netze, Vergleich mit dem
//      Experiment vom 11.12.2026 (386 LoD2-Gebäude, 56 aus OSM ergänzt, 86 Wechsel)
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_laserscan.mjs [ausgabeordner]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { setup, TESTS } from './lib.mjs';
import { projector, ecefToGeo, geoToEcef } from '../src/core/geodesy.js';
import { readGeoTiff } from '../src/core/tiff.js';
import { mergeRoofFaces } from '../src/core/roofs.js';
import { loadBuildings, inpaint, fillHoles, coverage, BUILDING_SOURCES, _test as LT } from '../src/core/laserdata.js';
import { makeSampler } from '../src/core/terrain.js';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel } from '../src/core/model.js';
import { makeReport, make3mf, makeStlFiles } from '../src/core/export.js';
import { freeAll } from '../src/core/geo.js';

const FIX = path.join(TESTS, 'fixtures');
const OUT = process.argv[2] || path.join(TESTS, 'tmp', 'laserscan');
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------------------------------------------------------------------------
console.log('1. Koordinaten');
const REF = [ // [EPSG, lat, lon, x, y] aus pyproj (ETRS89/WGS84)
  [25833, 54.07545, 12.09694, 310075.3001, 5995814.0758],
  [25832, 52.3731, 4.8932, 220476.7322, 5810476.7976],
  [28992, 52.3731, 4.8932, 121358.6130, 487361.8119],
  [2056, 47.3779, 8.5402, 2683189.0609, 1248035.2078],
  [2154, 48.8566, 2.3522, 652469.0227, 6862035.2594],
  [3812, 51.05, 3.72, 604506.3012, 693508.6012],
  [3857, 54.07545, 12.09694, 1346625.2010, 7184458.5903],
];
for (const [epsg, la, lo, x, y] of REF) {
  const [px, py] = projector(epsg)(la, lo);
  ok(Math.hypot(px - x, py - y) < 0.5, `EPSG:${epsg} Abweichung ${Math.hypot(px - x, py - y).toFixed(3)} m`);
}
const e = geoToEcef(54.07545, 12.09694, 33.3), g = ecefToGeo(...e);
ok(near(g[0], 54.07545, 1e-9) && near(g[1], 12.09694, 1e-9) && near(g[2], 33.3, 1e-6), 'ECEF hin und zurück');

// ---------------------------------------------------------------------------
console.log('2. GeoTIFF');
const tref = JSON.parse(fs.readFileSync(path.join(FIX, 'tiff/ref.json'), 'utf8'));
for (const c of tref.faelle) {
  const b = fs.readFileSync(path.join(FIX, `tiff/${c}.tif`));
  const t = readGeoTiff(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  let maxErr = 0, nan = 0;
  const k = c.startsWith('int16') ? 100 : 1;
  for (let i = 0; i < tref.werte.length; i++) {
    const want = tref.werte[i];
    if (want < -1000) { if (Number.isNaN(t.data[i])) nan++; continue; }
    maxErr = Math.max(maxErr, Math.abs(t.data[i] / k - (k === 1 ? want : Math.round(want * 100) / 100)));
  }
  const geoOk = c.includes('punkt') ? near(t.x0, 309999, 1e-6) && near(t.y1, 6000001, 1e-6) : near(t.x0, 310000, 1e-6) && near(t.y1, 6000000, 1e-6);
  // Ganzzahl-Variante: Zentimeter (Rundung des Erzeugers: halbe Werte zur geraden Zahl)
  ok(t.width === tref.w && t.height === tref.h && maxErr < (k > 1 ? 0.0101 : 1e-4) && (k > 1 || nan === 12) && geoOk && t.epsg === 25833, `${c}: Fehler ${maxErr.toExponential(1)}, NoData ${nan}, Ecke ${t.x0}/${t.y1}`);
}

// ---------------------------------------------------------------------------
console.log('3. Dachflächen');
{
  // Walmdach 10 × 6 m, First 4 m lang, jede Fläche aus zwei Dreiecken (wie in 3D Tiles)
  const lat0 = 54.0, lon0 = 12.0, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
  const P = (x, y, z) => [lat0 + y / ky, lon0 + x / kx, z];
  const A = P(0, 0, 3), B = P(10, 0, 3), C = P(10, 6, 3), D = P(0, 6, 3), E = P(3, 3, 6), F = P(7, 3, 6), M = P(5, 0, 3), N = P(5, 6, 3);
  const tri = (...ps) => ps.flat();
  const tris = [
    ...tri(A, M, E), ...tri(M, F, E), ...tri(M, B, F), // Süden (Trapez in drei Dreiecken)
    ...tri(B, C, F), // Osten
    ...tri(C, N, F), ...tri(N, E, F), ...tri(N, D, E), // Norden
    ...tri(D, A, E), // Westen
  ];
  const faces = mergeRoofFaces(tris);
  ok(faces.length === 4, `Walmdach: ${faces.length} Dachflächen aus 8 Dreiecken (erwartet 4)`);
  ok(faces.every((f) => f.length === 1), 'keine Löcher');
  // Flachdach mit Innenhof: Ring aus 8 Dreiecken
  const Q = (x, y) => P(x, y, 9);
  const o = [Q(0, 0), Q(12, 0), Q(12, 12), Q(0, 12)], i = [Q(4, 4), Q(8, 4), Q(8, 8), Q(4, 8)];
  const ring = [];
  for (let k = 0; k < 4; k++) {
    const a = o[k], b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k];
    ring.push(...tri(a, b, c), ...tri(a, c, d));
  }
  const f2 = mergeRoofFaces(ring);
  ok(f2.length === 1 && f2[0].length === 2, `Flachdach mit Innenhof: ${f2.length} Fläche, ${f2[0] ? f2[0].length : 0} Ringe (Umriss + Loch)`);
  // beidseitig gespeichertes Dach (swisstopo: jede Fläche vorn und hinten): addMeshes nimmt jedes Dreieck einmal
  const ecef = [], idx = [];
  const add = (p) => { const q = geoToEcef(p[0], p[1], p[2] + 400); ecef.push(...q); return ecef.length / 3 - 1; };
  for (let t = 0; t < tris.length; t += 9) {
    const a = add(tris.slice(t, t + 3)), b = add(tris.slice(t + 3, t + 6)), c = add(tris.slice(t + 6, t + 9));
    idx.push(a, b, c); // Vorderseite
    const a2 = add(tris.slice(t, t + 3)), b2 = add(tris.slice(t + 3, t + 6)), c2 = add(tris.slice(t + 6, t + 9));
    idx.push(a2, c2, b2); // Rückseite (umgekehrter Umlauf)
  }
  // Boden des Gebäudes (Grundfläche), damit die Bodenhöhe bekannt ist
  const g0 = add(P(0, 0, 0)), g1 = add(P(10, 0, 0)), g2 = add(P(10, 6, 0));
  idx.push(g0, g2, g1);
  const all = new Map(), st = { triangles: 0, roofTriangles: 0 };
  LT.addMeshes(BUILDING_SOURCES.find((x) => x.id === 'swisstopo'), [{ pos: new Float64Array(ecef), idx: new Uint32Array(idx), fid: null, props: null, node: 'n' }], 0, all, st);
  const bd = [...all.values()][0];
  const f3 = mergeRoofFaces(bd.tris);
  ok(bd.tris.length === tris.length && f3.length === 4, `beidseitiges Walmdach: ${bd.tris.length / 9} Dreiecke (statt 16), ${f3.length} Dachflächen`);
}

// ---------------------------------------------------------------------------
console.log('4. 3D-Tiles (echte basemap.de-Kacheln, Campus AUF Rostock)');
const D2R = Math.PI / 180;
const CONTENT = {
  '10_695_894': [12.0883, 54.0656, 12.0971, 54.073, 0, 14.18],
  '10_695_895': [12.0883, 54.0732, 12.0977, 54.08, 0, 17.87],
  '10_696_895': [12.0972, 54.0729, 12.1063, 54.0806, 0, 21.97],
  '11_1392_1789': [12.0971, 54.0691, 12.1018, 54.073, 0, 11.91],
  '11_1393_1789': [12.1017, 54.0691, 12.1061, 54.073, 0, 4.06],
};
const rad = (r) => [r[0] * D2R, r[1] * D2R, r[2] * D2R, r[3] * D2R, r[4], r[5]];
// verkleinertes Tileset mit dem echten Wurzel-Bezugspunkt (ECEF-Verschiebung)
const TILESET = {
  asset: { version: '1.0' },
  geometricError: 1000,
  root: {
    transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3941416, 726944.625, 4944959.5, 1],
    boundingVolume: { region: rad([5.8, 47.2, 15.1, 55.1, 0, 9000]) }, geometricError: 1000, refine: 'ADD',
    children: [{ boundingVolume: { region: rad([12.08, 54.06, 12.11, 54.09, 0, 30]) }, geometricError: 30, content: { uri: 'lod2_4326_null_data/t_test.json' } }],
  },
};
const SUB = { asset: { version: '1.0' }, geometricError: 30, root: { boundingVolume: { region: rad([12.08, 54.06, 12.11, 54.09, 0, 30]) }, geometricError: 30, refine: 'ADD', children: Object.entries(CONTENT).map(([k, r]) => ({ boundingVolume: { region: rad(r) }, geometricError: 30, content: { uri: `content/${k}.glb` } })) } };
const realFetch = globalThis.fetch;
const served = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  served.push(u);
  const body = (b, type) => new Response(b, { status: 200, headers: { 'Content-Type': type } });
  if (u.endsWith('lod2_4326_null.json')) return body(JSON.stringify(TILESET), 'application/json');
  if (u.endsWith('t_test.json')) return body(JSON.stringify(SUB), 'application/json');
  const m = u.match(/content\/([\d_]+)\.glb$/);
  if (m) return body(zlib.gunzipSync(fs.readFileSync(path.join(FIX, `laserscan_campus/basemap_de/${m[1]}.glb.gz`))), 'model/gltf-binary');
  return new Response('nicht im Test', { status: 404 });
};
const BBOX = [54.0725, 12.092, 54.0785, 12.102]; // wie der Browserlauf am 11.12.2026
const lod2 = await loadBuildings(BBOX, {});
globalThis.fetch = realFetch;
const browser = JSON.parse(fs.readFileSync(path.join(FIX, 'laserscan_campus/lod2_browser.json'), 'utf8'));
ok(lod2 && lod2.sources.join() === 'basemap-de', `Quelle ${lod2 && lod2.sources}`);
ok(lod2.buildings.length === browser.buildings.length, `${lod2.buildings.length} Gebäude (Browser: ${browser.buildings.length})`);
const fc = (d) => d.buildings.reduce((s, b) => s + b.faces.length, 0);
ok(fc(lod2) === fc(browser), `${fc(lod2)} Dachflächen (Browser: ${fc(browser)})`);
const ids = new Set(browser.buildings.map((b) => b.id));
ok(lod2.buildings.every((b) => ids.has(b.id)), 'dieselben Gebäude-IDs wie im Browser');
ok(lod2.stats.tiles === 5 && served.some((u) => u.includes('11_1393_1789')), `${lod2.stats.tiles} Kacheln gelesen, ${(lod2.stats.bytes / 1e6).toFixed(1)} MB`);
const tops = lod2.buildings.map((b) => Math.max(...b.faces.flatMap((f) => f[0].filter((_, k) => k % 3 === 2))) - b.base).sort((a, b) => a - b);
ok(tops[tops.length - 1] > 15 && tops[tops.length - 1] < 25, `höchstes Gebäude ${tops[tops.length - 1].toFixed(1)} m über Boden`);

// ---------------------------------------------------------------------------
console.log('5. Gelände');
const gh = JSON.parse(fs.readFileSync(path.join(FIX, 'laserscan_campus/dgm_25833_2m.json'), 'utf8'));
const gb = zlib.gunzipSync(fs.readFileSync(path.join(FIX, 'laserscan_campus/dgm_25833_2m.f32.gz')));
const grid = { kind: 'grid', epsg: 25833, x0: gh.x0, y1: gh.y1, dx: gh.dx, dy: gh.dy, nx: gh.nx, ny: gh.ny, data: new Float32Array(gb.buffer, gb.byteOffset, gb.byteLength / 4) };
const gs = makeSampler(grid);
{
  // Zellmitte (i, j) muss genau den Rasterwert ergeben
  const fwdInv = (E, N) => { // Newton-Schritte über die Vorwärtsabbildung
    let la = 54.07, lo = 12.09;
    const f = projector(25833);
    for (let k = 0; k < 6; k++) {
      const [x, y] = f(la, lo), [x2] = f(la, lo + 1e-5), [, y2] = f(la + 1e-5, lo);
      lo += ((E - x) / (x2 - x)) * 1e-5; la += ((N - y) / (y2 - y)) * 1e-5;
    }
    return [la, lo];
  };
  const i = 200, j = 150;
  const [la, lo] = fwdInv(gh.x0 + (i + 0.5) * gh.dx, gh.y1 - (j + 0.5) * gh.dy);
  ok(near(gs(la, lo), grid.data[j * gh.nx + i], 0.01), `Raster EPSG:25833: ${gs(la, lo).toFixed(3)} = ${grid.data[j * gh.nx + i].toFixed(3)} m`);
  ok(Number.isNaN(gs(54.2, 12.3)), 'außerhalb des Rasters: keine Höhe (NaN)');
  const fallback = { kind: 'grid', epsg: 4326, x0: 11, y1: 55, dx: 0.01, dy: 0.01, nx: 300, ny: 300, data: new Float32Array(90000).fill(7) };
  const st = makeSampler({ kind: 'stack', layers: [grid, fallback] });
  ok(near(st(la, lo), gs(la, lo), 1e-9) && st(54.2, 12.3) === 7, 'Stapel: Laserscan zuerst, Lücken aus der zweiten Ebene');
  ok(near(LT.decodePixel('mapbox', 1, 135, 210, 255), 30.6, 1e-6) && Number.isNaN(LT.decodePixel('mapbox', 0, 0, 0, 255)), 'Kodierung Mapbox (basemap.de DGM5)');
  ok(near(LT.decodePixel('gsi', 0, 0x0f, 0xa0, 255), 40, 1e-9) && Number.isNaN(LT.decodePixel('gsi', 128, 0, 0, 255)) && near(LT.decodePixel('gsi', 255, 255, 156, 255), -1, 1e-9), 'Kodierung GSI (Japan)');
  // Lücken füllen: Loch (Gebäude) wird geschlossen, Rand weiter als die Grenze bleibt leer
  const nx = 60, ny = 40, d = new Float32Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) d[y * nx + x] = x < 45 ? 10 + 0.1 * x : NaN; // ab Spalte 45: Ausland
  for (let y = 15; y < 22; y++) for (let x = 10; x < 18; x++) d[y * nx + x] = NaN; // Gebäude ohne Höhe
  const filled = inpaint(d, nx, ny, 5);
  const hole = d[18 * nx + 14];
  ok(near(hole, 11.4, 0.3) && Number.isFinite(d[5 * nx + 49]) && Number.isNaN(d[5 * nx + 50]) && filled === 56 + 5 * ny, `Lücken füllen: Loch ${hole.toFixed(2)} m, Rand nur 5 Zellen weit (${filled} Zellen)`);
  // fillHoles: großes Loch innen ganz (Gebäudeblock 30 Zellen), Lücke am Rand nur 3 Zellen weit
  const d2 = new Float32Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) d2[y * nx + x] = x < 45 ? 20 : NaN;
  for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) d2[y * nx + x] = NaN;
  const f2 = fillHoles(d2, nx, ny, 3);
  ok(near(d2[20 * nx + 20], 20, 1e-6) && Number.isFinite(d2[20 * nx + 47]) && Number.isNaN(d2[20 * nx + 48]) && f2 === 900 + 3 * ny, `Löcher füllen: innen ganz, am Rand 3 Zellen (${f2} Zellen)`);
  // einfarbiges Raster (Dienst ohne Daten liefert überall 0 m) zählt als leer
  const flat0 = { kind: 'grid', epsg: 4326, x0: 8, y1: 48, dx: 0.001, dy: 0.001, nx: 100, ny: 100, data: new Float32Array(10000) };
  const c0 = coverage(flat0, [47.92, 8.01, 47.99, 8.09], makeSampler(flat0)), c1 = coverage(grid, [54.0725, 12.092, 54.0785, 12.102], gs);
  ok(c0 === 0 && c1 > 0.99, `einfarbiges Raster gilt als leer (${c0}), echtes Gelände nicht (${c1.toFixed(2)})`);
}

// ---------------------------------------------------------------------------
console.log('6. Modell Campus AUF mit amtlichen 3D-Gebäuden und Gelände');
await setup();
const osm = parseOverpass(zlib.gunzipSync(fs.readFileSync(path.join(FIX, 'laserscan_campus/osm_campus.json.gz'))).toString('utf8'));
const PARAMS = { name: 'Campus AUF Rostock', center: { lat: 54.0754494, lon: 12.0969399 }, groundWidth: 665, text: { top: 'CAMPUS AUF', bottom: 'Justus-von-Liebig-Weg · Rostock' }, terrain: { enabled: true } };
const credit = '© GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0';
const t0 = Date.now();
const res = buildModel(osm, PARAMS, () => {}, { lod2: browser, dem: { ...grid, credits: [credit], source: 'test', label: 'DGM (Test)' } });
const rep = makeReport(res);
const m = res.meta, c = m.counts;
console.log(`     ${Date.now() - t0} ms, ${c.buildings} Gebäude (${c.lod2} LoD2, ${c.buildingsOsm} aus OSM), ${m.lod2.faces} Dachflächen, ${rep.plates[0].swaps} Wechsel, ~${rep.plates[0].material_g} g`);
ok(rep.issues.length === 0, `Prüfbericht ohne Fehler ${rep.issues.join('; ')}`);
ok(c.lod2 >= 380 && c.lod2 <= 395, `${c.lod2} amtliche Gebäude (Experiment: 386)`);
ok(c.buildingsOsm >= 50 && c.buildingsOsm <= 62, `${c.buildingsOsm} Gebäude aus OSM ergänzt (Experiment: 56)`);
ok(m.terrain && m.terrain.range >= 11 && m.terrain.range <= 15, `Gelände ${m.terrain && m.terrain.range} m Höhenunterschied (Experiment: 13 m)`);
ok(m.credits.length === 2 && /^Lizenztexte: CC BY 4\.0: creativecommons/.test(m.credits[1]) && m.credits[0] === `Gebäude und Gelände: ${credit}`, `Quellenvermerk: ${m.credits.join(' | ')}`);
fs.mkdirSync(path.join(OUT, 'stl'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'Campus_Laserscan.3mf'), make3mf(res).bytes);
for (const [fn, b] of Object.entries(makeStlFiles(res))) fs.writeFileSync(path.join(OUT, 'stl', fn), b);
fs.writeFileSync(path.join(OUT, 'pruefbericht.json'), JSON.stringify({ ...rep, meta: m }, null, 1));
freeAll();

// Ohne Laserscan-Daten bleibt alles wie bisher (Gebäude aus OSM)
const res2 = buildModel(osm, { ...PARAMS, terrain: { enabled: false } }, () => {}, {});
ok(!res2.meta.lod2 && res2.meta.counts.buildings > 400 && makeReport(res2).issues.length === 0, `ohne Laserscan: ${res2.meta.counts.buildings} OSM-Gebäude, ohne Fehler`);
freeAll();

console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Laserscan-Prüfungen in Ordnung');
process.exit(fails ? 1 : 0);
