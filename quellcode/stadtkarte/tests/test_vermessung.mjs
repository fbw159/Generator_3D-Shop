// Tests für die Daten weiterer Länder (seit 3.2; Node, ohne Netz):
//   1. Koordinaten der neuen Länder gegen pyproj
//   2. Ausschnitte aus großen GeoTIFF-Dateien (cog.js) gegen GDAL, mit Zahl der gelesenen Bytes
//   3. PMTiles (Kachelnummern, Verzeichnis, ganze Abfrage)
//   4. Antworten der Dienste: mehrteilige WCS-Antwort, Ausschnitt der ArcGIS-Dienste, britische Blätter
//   5. Gebiete: Welche Dienste werden wo gefragt? In Deutschland keine neuen
//   6. Häuser vermessen: künstliche Altstadt mit bekannten Dächern (Formen, Höhen, Versatz, falsches Raster)
//   7. Häuser vermessen: Campus Rostock gegen die amtlichen 3D-Gebäude (LoD2)
//   8. Modell mit vermessenen Häusern: Netze, Quellenvermerk, Gelände, Auftragsdatei hin und zurück
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_vermessung.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { setup, TESTS } from './lib.mjs';
import { city } from './altstadt.mjs';
import { projector } from '../src/core/geodesy.js';
import { tiffPart } from '../src/core/tiff.js';
import { openCog, readWindow } from '../src/core/cog.js';
import { tileId, parseDirectory, PMTiles } from '../src/core/pmtiles.js';
import { loadArcgis, loadTerrain, candidates } from '../src/core/laserdata.js';
import { makeSampler } from '../src/core/terrain.js';
import { SURFACE_SOURCES, surfaceCandidates, osgbSquare, sheetBox, mosaic } from '../src/core/oberflaeche.js';
import { mapterhornSources, mapterhornLabel, mapterhornCredit } from '../src/core/mapterhorn.js';
import { DE_INNEN, within } from '../src/core/umrisse.js';
import * as HF from '../src/core/hausform.js';
import { parseOverpass, OVERPASS_SERVERS } from '../src/core/osm.js';
import { extractFeatures } from '../src/core/features.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { makeReport } from '../src/core/export.js';
import { orderJson, applyOrder } from '../src/ui/engine.js';
import { freeAll } from '../src/core/geo.js';

const FIX = path.join(TESTS, 'fixtures');
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const box = (la, lo, r = 750) => { const d = r / 111000, c = Math.cos((la * Math.PI) / 180); return [la - d, lo - d / c, la + d, lo + d / c]; };

// ---------------------------------------------------------------------------
console.log('1. Koordinaten der neuen Länder');
const REF = [ // [EPSG, lat, lon, x, y] aus pyproj 3.8
  [3035, 47.268, 11.393, 4426488.4183, 2684815.4709], [3035, 48.2085, 16.373, 4794218.5593, 2808767.5296], [3035, 47.5, 9.7, 4298381.495, 2709644.3833],
  [27700, 51.507, -0.128, 530016.0056, 180335.2579], [27700, 53.4808, -2.2426, 383997.4338, 398258.3158], [27700, 50.37, -4.14, 247911.0228, 54423.1446], [27700, 55.95, -3.19, 325784.748, 673635.7681],
  [31370, 51.0543, 3.7174, 104330.9348, 193993.7401], [31370, 51.22, 4.4, 152182.7862, 212228.6561], [31370, 50.88, 4.7, 173311.7625, 174456.1107],
  [3301, 59.437, 24.7536, 542763.3691, 6589036.2754], [3301, 58.38, 26.72, 659081.5524, 6474284.1847],
  [3979, 43.6532, -79.3832, 1277388.7006, -443573.344], [3979, 49.28, -123.12, -1977901.1455, 475595.603],
  [3042, 39.5696, 2.6502, 985462.8938, 4395264.2499], [3042, 28.4636, -16.2518, -803684.7103, 3221249.2996],
];
{
  const worst = {};
  for (const [e, la, lo, x, y] of REF) { const [a, b] = projector(e)(la, lo); worst[e] = Math.max(worst[e] || 0, Math.hypot(a - x, b - y)); }
  for (const [e, d] of Object.entries(worst)) ok(d < 0.02, `EPSG:${e} größte Abweichung ${(d * 100).toFixed(1)} cm`);
}

// ---------------------------------------------------------------------------
console.log('2. Ausschnitte aus großen GeoTIFF-Dateien');
{
  const ref = JSON.parse(fs.readFileSync(path.join(FIX, 'cog/ref.json'), 'utf8'));
  const pool = async (items, n, fn) => { for (const i of items) await fn(i); };
  let bytes = 0, req = 0;
  const getRange = async (f, from, len) => { const b = fs.readFileSync(f); req++; const s = b.subarray(from, Math.min(b.length, from + len)); bytes += s.length; return s.buffer.slice(s.byteOffset, s.byteOffset + s.length); };
  for (const [name, R] of Object.entries(ref)) {
    const file = path.join(FIX, `cog/${name}.tif`);
    const cog = await openCog(file, getRange);
    ok(cog.epsg === R.epsg && cog.x0 === R.x0 && cog.y1 === R.y1 && cog.levels.map((l) => l.w).join() === R.stufen.map((s) => s.w).join(), `${name}: Lage und Stufen ${cog.levels.map((l) => l.w).join(' / ')}`);
    let bad = 0, nan = 0;
    for (const s of R.stufen) {
      const g = await readWindow(cog, [R.x0, R.y1 - s.h * s.dx, R.x0 + s.w * s.dx - 1e-6, R.y1 - 1e-6], s.dx, { getRange, pool });
      if (g.nx !== s.w || g.ny !== s.h) bad += 100;
      for (const [r, c, v] of s.werte) { const q = g.data[r * g.nx + c]; if (v === -9999) { if (Number.isNaN(q)) nan++; else bad++; } else if (Math.abs(q - v) > 1e-4) bad++; }
    }
    ok(bad === 0 && nan > 0, `${name}: Werte wie GDAL in allen Stufen (${nan} Punkte ohne Daten)`);
    // kleiner Ausschnitt: nur eine Kachel, richtige Lage
    const w = await readWindow(cog, [R.x0 + 70, R.y1 - 50, R.x0 + 100, R.y1 - 20], 1, { getRange, pool });
    const full = await readWindow(cog, [R.x0, R.y1 - 180, R.x0 + 200, R.y1], 1, { getRange, pool });
    let diff = 0;
    for (let y = 0; y < w.ny; y++) for (let x = 0; x < w.nx; x++) if (w.data[y * w.nx + x] !== full.data[(y + Math.round(full.y1 - w.y1)) * full.nx + x + Math.round(w.x0 - full.x0)]) diff++;
    ok(diff === 0 && w.x0 === R.x0 + 70 && w.y1 === R.y1 - 20, `${name}: Ausschnitt ${w.nx} × ${w.ny} an der richtigen Stelle`);
    ok(await readWindow(cog, [0, 0, 10, 10], 1, { getRange, pool }) === null, `${name}: außerhalb der Datei nichts`);
  }
  // Mosaik zweier Teile mit Überlappung
  const part = (x0, v) => ({ kind: 'grid', epsg: 3035, x0, y1: 100, dx: 1, dy: 1, nx: 6, ny: 4, data: new Float32Array(24).fill(v) });
  const m = mosaic([part(0, 1), part(4, 2)]);
  ok(m.nx === 10 && m.ny === 4 && m.data[5] === 1 && m.data[6] === 2, 'zwei Dateien nebeneinander werden zusammengesetzt');
}

// ---------------------------------------------------------------------------
console.log('3. PMTiles');
{
  const T = [[0, 0, 0, 0], [1, 0, 0, 1], [1, 0, 1, 2], [1, 1, 1, 3], [1, 1, 0, 4], [2, 0, 0, 5], [12, 3423, 1763, 19078479]];
  ok(T.every(([z, x, y, id]) => tileId(z, x, y) === id), 'Kachelnummern wie in der Beschreibung des Formats');
  // kleines Archiv von Hand: Wurzel -> Unterverzeichnis -> zwei Kacheln
  const vi = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return o; };
  const dir = (e) => { let last = 0; return Uint8Array.from([...vi(e.length), ...e.flatMap((x) => { const d = x.id - last; last = x.id; return vi(d); }), ...e.flatMap((x) => vi(x.run)), ...e.flatMap((x) => vi(x.len)), ...e.flatMap((x) => vi(x.off + 1))]); };
  const id = tileId(12, 2177, 1430);
  const t1 = zlib.gzipSync(Buffer.from('{"at1":{"resolution":1}}')), t2 = zlib.gzipSync(Buffer.from('{}'));
  const leaf = zlib.gzipSync(dir([{ id, run: 1, len: t1.length, off: 0 }, { id: id + 1, run: 3, len: t2.length, off: t1.length }]));
  const root = zlib.gzipSync(dir([{ id, run: 0, len: leaf.length, off: 0 }]));
  const head = Buffer.alloc(127);
  head.write('PMTiles', 0); head[7] = 3;
  const leaves = 20000, data = leaves + leaf.length; // Unterverzeichnis und Kacheln hinter dem ersten Stück
  for (const [o, v] of [[8, 127], [16, root.length], [40, leaves], [48, leaf.length], [56, data], [64, t1.length + t2.length]]) head.writeBigUInt64LE(BigInt(v), o);
  head[97] = 2; head[98] = 2; head[100] = 12; head[101] = 12;
  const file = Buffer.concat([head, root, Buffer.alloc(leaves - 127 - root.length), leaf, t1, t2]);
  let n = 0;
  const P = new PMTiles('x', async (u, from, len) => { n++; const s = file.subarray(from, from + len); return s.buffer.slice(s.byteOffset, s.byteOffset + s.length); });
  const text = async (z, x, y) => { const b = await P.tile(z, x, y); return b && new TextDecoder().decode(b); };
  ok(await text(12, 2177, 1430) === '{"at1":{"resolution":1}}', 'Kachel über Wurzel und Unterverzeichnis gefunden');
  const before = n;
  await text(12, 2177, 1430);
  ok(n === before + 1, 'Verzeichnisse werden nur einmal geladen');
  ok(await text(12, 0, 0) === null, 'fehlende Kachel ergibt null');
  ok(parseDirectory(dir([{ id: 300, run: 2, len: 70000, off: 0 }, { id: 90000, run: 1, len: 5, off: 70000 }])).map((e) => [e.id, e.run, e.len, e.off]).join('|') === '300,2,70000,0|90000,1,5,70000', 'Verzeichnis mit großen Zahlen');
}

// ---------------------------------------------------------------------------
console.log('4. Antworten der Dienste');
{
  const tif = fs.readFileSync(path.join(FIX, 'tiff/ohne.tif')); // unkomprimiert, EPSG 25833
  for (const [nl, name] of [['\r\n', 'GeoServer'], ['\n', 'MapServer (Flandern)']]) {
    const b = Buffer.concat([Buffer.from(['--wcs', 'Content-Type: application/gml+xml', '', '<gml:RectifiedGridCoverage/>', '--wcs', 'Content-Type: image/tiff', '', ''].join(nl)), tif, Buffer.from(`${nl}--wcs--`)]);
    const r = Buffer.from(tiffPart(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
    ok(r.subarray(0, tif.length).equals(tif), `mehrteilige Antwort (${name}): Bild gefunden`);
  }
  // ArcGIS (Tschechien, Norwegen, USA): Ausschnitt unverzerrt anfordern, Lage aus der Datei
  let asked = '';
  const real = globalThis.fetch;
  const deg = fs.readFileSync(path.join(FIX, 'tiff/ohne.tif'));
  globalThis.fetch = async (u) => { asked = String(u); return new Response(deg, { status: 200 }); };
  const bb = [50.08, 14.40, 50.09, 14.43];
  const g = await loadArcgis({ url: 'https://dienst.test/exportImage', res: 2, country: 'Test' }, bb, 3, {});
  globalThis.fetch = real;
  ok(/adjustAspectRatio=false/.test(asked) && /bboxSR=4326/.test(asked), 'ArcGIS: Ausschnitt wird unverzerrt angefordert (bis 3.1 in Prag um 55 % gedehnt)');
  ok(g.x0 === bb[1] && g.y1 === bb[2] && Math.abs(g.dx * g.nx - 0.03) < 1e-9 && Math.abs(g.dy * g.ny - 0.01) < 1e-9, 'ArcGIS: ohne brauchbare Lage in der Datei gilt der angefragte Ausschnitt');
  // Blattnetz des Ordnance Survey
  ok([['NT27', 325900, 673500], ['NS56', 259000, 665500], ['TQ38', 533000, 180500], ['HY41', 344800, 1010900], ['SH57', 258000, 372000], ['NN17', 210500, 774200]].every(([n, x, y]) => osgbSquare(x, y)[0] === n), 'Blätter Edinburgh, Glasgow, London, Kirkwall, Bangor, Fort William');
  ok(sheetBox('NT27SE_50CM_DSM_PHASE3.tif', 300000, 600000).join() === '325000,670000,5000' && sheetBox('NO5116_50cm_DSM.tif', 300000, 700000).join() === '351000,716000,1000' && sheetBox('NJ90_1M_DSM_PHASE1.tif', 300000, 800000).join() === '390000,800000,10000', 'Lage der Blätter nach ihrem Namen');
}

// ---------------------------------------------------------------------------
console.log('5. Gebiete');
{
  const ORTE = [
    ['Rostock', 54.0887, 12.1405, ''], ['Warnemünde', 54.18, 12.08, ''], ['Berlin', 52.52, 13.4, ''], ['München', 48.137, 11.575, ''], ['Dresden', 51.05, 13.74, ''], ['Zürich', 47.377, 8.54, ''], ['Amsterdam', 52.373, 4.893, ''], ['Paris', 48.857, 2.352, ''], ['New York', 40.707, -74.011, ''],
    ['Wien', 48.2085, 16.373, 'bev-als'], ['Innsbruck', 47.268, 11.393, 'bev-als'], ['Bregenz', 47.503, 9.747, 'bev-als'], ['Bozen', 46.498, 11.354, 'bz-dom'], ['Prag', 50.0876, 14.412, 'cuzk-dmp1g'], ['Oslo', 59.912, 10.745, 'kartverket-dom'],
    ['London', 51.5007, -0.1246, 'ea-lidar'], ['Cardiff', 51.4816, -3.181, 'wales-lidar'], ['Edinburgh', 55.95, -3.192, 'scot-lidar'], ['Brügge', 51.2085, 3.225, 'dhmv'], ['Brüssel', 50.8467, 4.3525, 'dhmv'], ['Palma', 39.569, 2.649, 'cnig-mdsn'], ['Tallinn', 59.437, 24.745, 'ee-ndsm'], ['Toronto', 43.6426, -79.3871, 'hrdem'], ['Vancouver', 49.2827, -123.1207, 'hrdem'],
    ['Seattle', 47.6062, -122.3321, ''], ['Chicago', 41.8781, -87.6298, ''], ['Boston', 42.3601, -71.0589, ''], ['Minneapolis', 44.9778, -93.265, ''],
  ];
  const bad = ORTE.filter(([, la, lo, id]) => surfaceCandidates(box(la, lo)).map((s) => s.id).join() !== id).map(([n, la, lo]) => `${n}: ${surfaceCandidates(box(la, lo)).map((s) => s.id).join('+') || 'keine'}`);
  ok(!bad.length, `Oberflächenmodell je Ort (${ORTE.length} Orte) ${bad.join(', ')}`);
  ok(SURFACE_SOURCES.every((s) => s.credit && s.license && s.label && s.area.length), 'jede Quelle mit Vermerk, Lizenz und Gebiet');
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('kein Netz'); };
  const inland = [['Rostock', 54.0887, 12.1405], ['Warnemünde', 54.18, 12.08], ['Berlin', 52.52, 13.4], ['Köln', 50.94, 6.96], ['München', 48.137, 11.575], ['Helgoland', 54.18, 7.89]];
  for (const [, la, lo] of inland) if ((await mapterhornSources(box(la, lo))).length) calls += 100;
  ok(calls === 0, `Deutschland: Mapterhorn wird nicht gefragt (${inland.map((x) => x[0]).join(', ')})`);
  globalThis.fetch = real;
  ok(['Lindau,47.546,9.684', 'Passau,48.574,13.46', 'Salzburg,47.8,13.04', 'Görlitz,51.15,14.99', 'Flensburg,54.78,9.43'].every((t) => { const [, la, lo] = t.split(','); return !within(DE_INNEN, box(+la, +lo)); }), 'an den Grenzen (Lindau, Passau, Salzburg, Görlitz, Flensburg) schon');
  // Mapterhorn-Quellen: Länder mit eigenem Dienst nicht doppelt, grobe Modelle zählen nicht
  const at = { id: 'at1', res: 1, name: 'ALS DTM', producer: 'BEV', license: 'Creative Commons Attribution 4.0 (CC BY 4.0)' }, de = { id: 'debayern', res: 1, name: 'DGM1', producer: 'LDBV', license: 'CC BY 4.0' }, glo = { id: 'glo30', res: 30, name: 'GLO-30', producer: 'DLR', license: 'frei' };
  ok(/^Geländemodell 1 m aus dem Laserscan \(BEV/.test(mapterhornLabel([at, glo], [])) && mapterhornLabel([glo], []) === null && mapterhornLabel([de, glo], [{ flag: 'DE' }]) === null && /BEV/.test(mapterhornLabel([at, de, glo], [{ flag: 'DE' }])), 'Mapterhorn nur für Länder, deren eigener Dienst nichts geliefert hat');
  ok(mapterhornCredit([at, glo]).kurz === 'BEV, Copernicus (über Mapterhorn)' && /ALS DTM \[CC BY 4\.0\]/.test(mapterhornCredit([at]).lang), 'Quellenvermerk kurz und ausführlich');
  const deutsch = (la, lo) => { const c = candidates(box(la, lo)); return c.terrain.some((s) => s.id === 'basemap-de-dgm5') && c.buildings.some((s) => s.id === 'basemap-de'); };
  const drin = [['Rostock', 54.0887, 12.1405], ['Warnemünde', 54.18, 12.08], ['Kap Arkona', 54.68, 13.43], ['Sylt', 54.91, 8.31], ['Borkum', 53.59, 6.67], ['Helgoland', 54.18, 7.89], ['Lindau', 47.546, 9.684], ['Berchtesgaden', 47.63, 13.0], ['Passau', 48.574, 13.46], ['Görlitz', 51.15, 14.99], ['Aachen', 50.775, 6.083], ['Basel', 47.56, 7.59]].filter(([, la, lo]) => !deutsch(la, lo)).map((q) => q[0]);
  ok(!drin.length, `deutsche Dienste in ganz Deutschland, bis zu den Inseln und Grenzen ${drin.join(', ')}`);
  ok(!deutsch(47.268, 11.393) && !deutsch(50.0876, 14.412) && !deutsch(48.2085, 16.373), 'nicht mehr in Innsbruck, Prag, Wien (spart Abfragen)');
  ok(OVERPASS_SERVERS.map((s) => new URL(s.url).host).join() === 'overpass.private.coffee,overpass-api.de', 'Kartenserver: private.coffee, dann overpass-api.de');
}

{
  // USA: erst die gesammelten Modelle, der langsame Dienst des USGS nur, wenn sie nichts haben. Topografie wie bisher
  const real = globalThis.fetch, bb = box(37.7955, -122.4058, 400), asked = [];
  globalThis.fetch = async (u) => { asked.push(new URL(u).host); throw new Error('kein Netz'); };
  const dem = { kind: 'grid', epsg: 4326, x0: bb[1] - 0.01, y1: bb[2] + 0.01, dx: 0.001, dy: 0.001, nx: 40, ny: 40, data: Float32Array.from({ length: 1600 }, (_, i) => 20 + i / 50), source: 'mapterhorn', label: 'Test', credits: ['USGS (über Mapterhorn)'] };
  const a = await loadTerrain(bb, 2, { makeSampler, more: async () => ({ ...dem }) });
  ok(a.source === 'mapterhorn' && !asked.length && a.credits.join() === 'USGS (über Mapterhorn)', 'USA: Gelände aus den gesammelten Modellen, ohne den langsamen Dienst');
  const b = await loadTerrain(bb, 2, { makeSampler, more: async () => null });
  ok(b === null && asked.includes('elevation.nationalmap.gov'), '… haben sie nichts, wird er gefragt');
  asked.length = 0;
  await loadTerrain(bb, 2, { makeSampler });
  ok(asked.includes('elevation.nationalmap.gov'), 'Topografie (ohne die neuen Daten): Dienst des USGS wie bisher');
  globalThis.fetch = real;
}

// ---------------------------------------------------------------------------
await setup();
console.log('6. Häuser vermessen: künstliche Altstadt');
const C = city(260);
const params = { name: 'Altstadt', center: C.center, groundWidth: 520, terrain: { enabled: false }, text: { top: 'ALTSTADT' } };
const measure = (osm, prm, surf) => {
  const plan = planGeometry(prm), sc = plan.scale, w = plan.dims.innerW / 2, h = plan.dims.innerH / 2, L = plan.params.layers;
  const list = extractFeatures(osm, plan.proj, [-w - 2, -h - 2, w + 2, h + 2], { ...plan.params.include, defaultHeight: 10 }).buildings;
  const before = list.map((b) => b.h);
  const F = HF.surfaceField(surf, plan.proj, [-w - 6, -h - 6, w + 6, h + 6]);
  const shift = HF.findShift(list.filter((b) => !b.part), F, 2.5);
  const st = HF.measureHouses(list, F, { scale: sc, vz: sc * L.bldScale, bldMin: L.bldMin, bldMax: L.bldMax, minF: plan.params.minFeature, roofs: plan.params.roofs });
  return { plan, list, before, F, shift, st };
};
{
  const osm = parseOverpass(C.json);
  const r = measure(osm, params, C.surface());
  // Wahrheit: mittlere Höhe des Hauses über dem Boden, aus der bekannten Dachform
  const truth = new Map();
  for (const h of C.houses) {
    const [cx, cy] = [0, 1].map((k) => h.p.reduce((s, q) => s + q[k], 0) / h.p.length);
    let s = 0, n = 0;
    const xs = h.p.map((q) => q[0]), ys = h.p.map((q) => q[1]);
    const inn = (x, y) => { let k = false; for (let i = 0, j = h.p.length - 1; i < h.p.length; j = i++) { const a = h.p[i], b = h.p[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) k = !k; } return k; };
    for (let x = Math.min(...xs) + 0.25; x < Math.max(...xs); x += 0.5) for (let y = Math.min(...ys) + 0.25; y < Math.max(...ys); y += 0.5) if (inn(x, y)) { s += h.h(x, y); n++; }
    truth.set(`${Math.round(cx)}/${Math.round(cy)}`, s / n);
  }
  let e1 = 0, e0 = 0, n = 0, worst = 0;
  r.list.forEach((b, i) => {
    const o = b.outer[0], c = [0, 1].map((k) => o.reduce((s, q) => s + q[k], 0) / o.length / r.plan.scale);
    let t;
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) t = t ?? truth.get(`${Math.round(c[0]) + dx}/${Math.round(c[1]) + dy}`);
    if (t === undefined || !b.laser) return;
    n++; e1 += Math.abs(b.h - t); e0 += Math.abs(r.before[i] - t); worst = Math.max(worst, Math.abs(b.h - t));
  });
  ok(r.st.measured > 0.98 * r.st.houses, `${r.st.measured} von ${r.st.houses} Häusern vermessen (Satteldach ${r.st.gabled}, flach ${r.st.flat}, Ebenen ${r.st.planes}, Stufen ${r.st.steps})`);
  ok(n > 500 && e1 / n < 0.35 && e0 / n > 2, `mittlere Haushöhe: Fehler ${(e1 / n).toFixed(2)} m statt ${(e0 / n).toFixed(2)} m aus OpenStreetMap (${n} Häuser, größter ${worst.toFixed(1)} m)`);
  ok(!r.shift.dx && !r.shift.dy, 'kein Versatz, wo keiner ist');
  const v = measure(osm, params, C.surface(2, -1));
  ok(v.shift.dx === 2 && v.shift.dy === -1, `Versatz von 2 / -1 m gefunden: ${v.shift.dx} / ${v.shift.dy}`);
  // Raster an falscher Stelle (in Prag lag es bis zur Korrektur um 55 % gestreckt)
  const wrong = C.surface(37, 37);
  const w = measure(osm, params, wrong);
  ok(r.shift.fit > 0.9 && w.shift.fit < HF.MIN_FIT, `falsch liegendes Raster fällt auf: Übereinstimmung ${w.shift.fit.toFixed(2)} statt ${r.shift.fit.toFixed(2)} (Grenze ${HF.MIN_FIT})`);
  const m = buildModel(osm, params, () => {}, { surface: wrong });
  ok(m.meta.surface === null && !m.meta.counts.measured && m.warnings.some((t) => /passen hier nicht/.test(t)), 'dann bleiben die Höhen aus OpenStreetMap, mit Hinweis');
  freeAll();
}

// ---------------------------------------------------------------------------
console.log('7. Häuser vermessen: Campus Rostock gegen die amtlichen 3D-Gebäude');
{
  const dir = path.join(FIX, 'laserscan_campus');
  const osm = parseOverpass(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'osm_campus.json.gz'))).toString('utf8'));
  const lod2 = JSON.parse(fs.readFileSync(path.join(dir, 'lod2_browser.json'), 'utf8'));
  const gh = JSON.parse(fs.readFileSync(path.join(dir, 'dgm_25833_2m.json'), 'utf8'));
  const gb = zlib.gunzipSync(fs.readFileSync(path.join(dir, 'dgm_25833_2m.f32.gz')));
  const dtm = { kind: 'grid', epsg: 25833, x0: gh.x0, y1: gh.y1, dx: gh.dx, dy: gh.dy, nx: gh.nx, ny: gh.ny, data: new Float32Array(gb.buffer.slice(gb.byteOffset, gb.byteOffset + gb.byteLength)) };
  // Oberflächenmodell aus den LoD2-Dachflächen: je Zelle die höchste Fläche, sonst der Boden
  const f = projector(25833), nx = Math.floor(dtm.nx * dtm.dx), ny = Math.floor(dtm.ny * dtm.dy), roof = new Float32Array(nx * ny).fill(NaN);
  const ground = (X, Y) => dtm.data[Math.min(dtm.ny - 1, Math.max(0, Math.floor((dtm.y1 - Y) / dtm.dy))) * dtm.nx + Math.min(dtm.nx - 1, Math.max(0, Math.floor((X - dtm.x0) / dtm.dx)))];
  for (const b of lod2.buildings) {
    const all = b.faces.flatMap((fc) => fc[0]);
    let sx = 0, sy = 0;
    for (let k = 0; k < all.length; k += 3) { const [X, Y] = f(all[k], all[k + 1]); sx += X; sy += Y; }
    const up = ground(sx / (all.length / 3), sy / (all.length / 3)) - b.base;
    for (const fc of b.faces) {
      const rings = fc.map((r) => { const o = []; for (let k = 0; k < r.length; k += 3) { const [X, Y] = f(r[k], r[k + 1]); o.push([X - dtm.x0, dtm.y1 - Y, r[k + 2] + up]); } return o; });
      const o = rings[0], n = o.length, [mx, my, mz] = [0, 1, 2].map((k) => o.reduce((s, p) => s + p[k], 0) / n);
      let a = 0, bb = 0, c = 0, e = 0, h = 0;
      for (const p of o) { const x = p[0] - mx, y = p[1] - my, z = p[2] - mz; a += x * x; bb += x * y; c += y * y; e += x * z; h += y * z; }
      const D = a * c - bb * bb, A = Math.abs(D) < 1e-9 ? 0 : (e * c - h * bb) / D, B = Math.abs(D) < 1e-9 ? 0 : (h * a - e * bb) / D;
      const ys = o.map((p) => p[1]);
      for (let j = Math.max(0, Math.ceil(Math.min(...ys) - 0.5)); j <= Math.min(ny - 1, Math.floor(Math.max(...ys) - 0.5)); j++) {
        const y = j + 0.5, xs = [];
        for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i][1] > y) !== (r[k][1] > y)) xs.push(r[i][0] + ((y - r[i][1]) * (r[k][0] - r[i][0])) / (r[k][1] - r[i][1]));
        xs.sort((p, q) => p - q);
        for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil(xs[q] - 0.5)); i <= Math.min(nx - 1, Math.floor(xs[q + 1] - 0.5)); i++) { const z = mz + A * (i + 0.5 - mx) + B * (y - my), k = j * nx + i; if (!(roof[k] > z)) roof[k] = z; }
      }
    }
  }
  const dsm = { kind: 'grid', epsg: 25833, x0: dtm.x0, y1: dtm.y1, dx: 1, dy: 1, nx, ny, data: Float32Array.from(roof, (v, k) => { const g = ground(dtm.x0 + (k % nx) + 0.5, dtm.y1 - Math.floor(k / nx) - 0.5); return v === v ? Math.max(v, g) : g; }) };
  const surf = { sources: ['test'], label: 'Test', credits: ['© Test'], layers: [{ source: 'test', label: 'Test', credit: '© Test', cell: 1, shift: 2.5, heightsOnly: false, dsm, dtm }] };
  const prm = { name: 'Campus', center: { lat: 54.0754494, lon: 12.0969399 }, groundWidth: 665, terrain: { enabled: false } };
  const r = measure(osm, prm, surf);
  let e1 = 0, e0 = 0, n = 0;
  r.list.forEach((b, i) => {
    if (b.part) return;
    let s = 0, m = 0;
    HF._test.cellsIn(r.F, b.outer.concat(b.inner), (p, q) => {
      const [la, lo] = r.plan.proj.toLatLon(r.F.x0 + (p + 0.5) * r.F.c, r.F.y0 + (q + 0.5) * r.F.c), [X, Y] = f(la, lo);
      const z = roof[Math.floor(dtm.y1 - Y) * nx + Math.floor(X - dtm.x0)];
      if (z === z) { s += z - r.F.g[q * r.F.nx + p]; m++; }
    });
    if (m < 4) return;
    n++; e1 += Math.abs(b.h - s / m); e0 += Math.abs(r.before[i] - s / m);
  });
  ok(n > 350 && e1 / n < 0.3, `${n} Häuser: mittlerer Fehler der Höhe ${(e1 / n).toFixed(2)} m (nur OpenStreetMap: ${(e0 / n).toFixed(2)} m)`);
}

// ---------------------------------------------------------------------------
console.log('8. Modell mit vermessenen Häusern');
{
  const osm = parseOverpass(C.json), dem = { ...C.dtm, source: 'test-dgm', label: 'Test-Gelände', credits: ['© Testgelände'] };
  const flat = buildModel(osm, params, () => {}, { surface: C.surface() });
  const rep = makeReport(flat);
  ok(!rep.issues.length, `eben: Prüfbericht ohne Fehler ${rep.issues.join('; ')}`);
  ok(flat.meta.counts.measured > 500 && flat.meta.surface.measured >= flat.meta.counts.measured, `${flat.meta.counts.measured} von ${flat.meta.counts.buildings} Häusern vermessen`);
  ok(flat.meta.credits.some((c) => /^Gebäudehöhen: © Test/.test(c)), 'Quellenvermerk „Gebäudehöhen“');
  const top = (r) => { const P = r.assembled.find((q) => q.key === 'buildings').arrays.positions; let m = 0; for (let i = 2; i < P.length; i += 3) m = Math.max(m, P[i]); return m; };
  const plain = buildModel(osm, params, () => {}, {});
  makeReport(plain);
  ok(plain.meta.surface === null && !plain.meta.counts.measured && top(flat) > top(plain) + 1.5, `Kirchtürme stehen heraus: höchster Punkt ${top(flat).toFixed(1)} mm (ohne Vermessung ${top(plain).toFixed(1)} mm)`);
  freeAll();
  const hill = buildModel(osm, { ...params, terrain: { enabled: true } }, () => {}, { surface: C.surface(), dem });
  const r2 = makeReport(hill);
  ok(!r2.issues.length && hill.meta.terrain.levels > 3, `mit Gelände (${hill.meta.terrain && hill.meta.terrain.levels} Stufen): Prüfbericht ohne Fehler ${r2.issues.join('; ')}`);
  freeAll();
  // Kreis mit Rahmen und Markierung: Häuser am Rand und unter dem Herz
  const kreis = buildModel(osm, { ...params, shape: 'circle', width: 190, frame: { mode: 'separate' }, marker: { enabled: true, kind: 'heart' }, terrain: { enabled: true } }, () => {}, { surface: C.surface(), dem });
  const r3 = makeReport(kreis);
  ok(!r3.issues.length, `Kreis mit Herz: Prüfbericht ohne Fehler ${r3.issues.join('; ')}`);
  freeAll();
  // kleiner Maßstab: Blöcke aus OpenStreetMap, keine Vermessung
  const wide = buildModel(osm, { ...params, groundWidth: 2600 }, () => {}, { surface: C.surface() });
  ok(wide.meta.surface === null && !wide.meta.counts.measured, `1:${wide.meta.ratio}: Blöcke aus OpenStreetMap`);
  freeAll();
  // Auftragsdatei: Höhen als ganze Zahlen (5 cm), dasselbe Modell danach
  const S = { osm: { bbox: [0, 0, 1, 1], text: JSON.stringify(C.json), server: 'x', bytes: 1 }, surf: { bbox: [0, 0, 1, 1], data: C.surface() }, lod2: null, ldem: null, dem: null };
  const text = orderJson(S, { ...params, laser: { enabled: true } }, true);
  const T = { params: {} };
  applyOrder(T, JSON.parse(text));
  const a = S.surf.data.layers[0].dsm.data, b = T.surf.data.layers[0].dsm.data;
  let mx = 0;
  for (let i = 0; i < a.length; i++) mx = Math.max(mx, Math.abs(a[i] - b[i]));
  ok(b instanceof Float32Array && b.length === a.length && mx <= 0.0251, `Auftragsdatei: Höhen auf ${(mx * 100).toFixed(1)} cm genau, ${(text.length / 1e6).toFixed(1)} MB`);
  const again = buildModel(osm, params, () => {}, { surface: T.surf.data });
  const st = again.meta.surface;
  ok(Math.abs(again.meta.counts.measured - flat.meta.counts.measured) <= 3 && Math.abs(st.gabled - flat.meta.surface.gabled) <= 12, `aus dem Auftrag dasselbe Ergebnis (${again.meta.counts.measured} statt ${flat.meta.counts.measured} vermessen)`);
  freeAll();
}

console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Prüfungen der Vermessung in Ordnung');
process.exit(fails ? 1 : 0);
