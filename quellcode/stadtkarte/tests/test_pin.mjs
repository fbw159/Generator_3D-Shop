// Pin: Im Loch des Pin-Kopfs steht nichts (seit 2.8) – Node, ohne Netz, mit kleinen künstlichen Karten:
//   A. Gebäude unter dem Pin-Kopf: im Loch kein Gebäude, man sieht die Landfläche
//   B. Park mit Fußweg quer durch den Kopf: im Loch keine Straße; Park ohne Weg: im Loch kein Grün
//   C. Pin im See: im Loch bleibt Wasser (das Loch zeigt den Untergrund)
//   D. Herz über dem Gebäude: wie bisher kein Gebäude unter der Markierung
//   E. Amtliche 3D-Gebäude (Campus AUF Rostock): Pin-Kopf über dem größten Gebäude, im Loch nichts
// In allen Fällen behält die Markierung selbst ihr Loch.
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_pin.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { makeReport } from '../src/core/export.js';
import { freeAll, meshArrays } from '../src/core/geo.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };

await setup();

// Kleine Karte: 300 m auf 200 mm (Kartenfläche 172 mm), Pin in der Mitte, ohne Gelände und Schrift
const lat0 = 54.0887, lon0 = 12.1405, R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), ky = (Math.PI / 180) * R;
const ll = (x, y) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx });
let id = 1;
const way = (pts, tags, closed = true) => { const g = pts.map(([x, y]) => ll(x, y)); if (closed) g.push(g[0]); return { type: 'way', id: id++, tags, geometry: g }; };
const sq = (cx, cy, a) => [[cx - a / 2, cy - a / 2], [cx + a / 2, cy - a / 2], [cx + a / 2, cy + a / 2], [cx - a / 2, cy + a / 2]];
const params = (kind) => ({
  name: 'Pin', center: { lat: lat0, lon: lon0 }, groundWidth: 300, terrain: { enabled: false }, text: { top: '', bottom: '' },
  marker: { enabled: true, kind, lat: lat0, lon: lon0, size: 7 },
});
const build = (els, kind = 'pin') => buildModel(parseOverpass(JSON.stringify({ version: 0.6, elements: els })), params(kind), () => {});

// Pin (Größe 7 mm): Spitze auf dem Ort, Kopf mit r = 3,5 mm um (0 | 6,65 mm), Loch r = 1,47 mm
const head = [0, 6.65];
const probes = [[0, 0], [0, 1.0], [0, -1.0], [1.0, 0], [-1.0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([dx, dy]) => [head[0] + dx, head[1] + dy]);
const greenProbes = [[0, 1.15], [0, -1.15]].map(([dx, dy]) => [head[0] + dx, head[1] + dy]);

/** Wie viele Prüfpunkte liegen (von oben gesehen) auf einem Teil mit diesem Schlüssel? */
function hits(res, key, pts) {
  let n = 0;
  const seen = new Set();
  for (const q of res.assembled) {
    if (q.key !== key) continue;
    const { positions: P, indices: I } = meshArrays(q.mesh);
    const o = q.offset || [0, 0, 0];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a] + o[0], ay = P[a + 1] + o[1], bx = P[b] + o[0], by = P[b + 1] + o[1], cx = P[c] + o[0], cy = P[c + 1] + o[1];
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-9) continue; // senkrechte Wände
      pts.forEach((p, k) => {
        if (seen.has(k)) return;
        const l1 = ((by - cy) * (p[0] - cx) + (cx - bx) * (p[1] - cy)) / d;
        const l2 = ((cy - ay) * (p[0] - cx) + (ax - cx) * (p[1] - cy)) / d;
        if (l1 >= -1e-9 && l2 >= -1e-9 && 1 - l1 - l2 >= -1e-9) { seen.add(k); n++; }
      });
    }
  }
  return n;
}

// Gebäude 40 × 40 m über dem ganzen Pin-Kopf (Kopf-Mitte bei 6,65 mm = 11,6 m nördlich des Orts)
const yHead = 6.65 / (172 / 300);
console.log('A. Gebäude unter dem Pin-Kopf');
const a = build([way(sq(0, yHead, 40), { building: 'yes', 'building:levels': '3' })]);
ok(hits(a, 'buildings', probes) === 0, `im Loch kein Gebäude (${hits(a, 'buildings', probes)} von ${probes.length} Prüfpunkten auf einem Gebäude)`);
ok(hits(a, 'buildings', [[head[0] + 6, head[1]], [head[0] - 6, head[1]]]) === 2, 'neben dem Pin steht das Gebäude weiter');
ok(hits(a, 'land', probes) === probes.length, 'im Loch sieht man die Landfläche');
ok(hits(a, 'marker', probes) === 0 && hits(a, 'marker', [[head[0], head[1] + 2.5], [head[0], head[1] - 2.5]]) === 2, 'die Markierung hat ihr Loch, der Ring um das Loch ist da');
ok(!makeReport(a).issues.length, 'Prüfbericht ohne Fehler');
freeAll();

console.log('B. Park mit Fußweg quer durch den Pin-Kopf');
const b = build([way(sq(0, 0, 150), { leisure: 'park' }), way([[-70, yHead], [70, yHead]], { highway: 'footway' }, false)]);
ok(hits(b, 'roads', [[head[0] + 8, head[1]], [head[0] - 8, head[1]]]) === 2, 'der Fußweg ist neben dem Pin da');
ok(hits(b, 'roads', probes) === 0, `im Loch keine Straße (${hits(b, 'roads', probes)} Treffer)`);
ok(hits(b, 'green', [[head[0] + 8, head[1] + 5], [head[0] - 8, head[1] - 5]]) === 2, 'der Park ist neben dem Pin grün');
ok(hits(b, 'green', probes.concat(greenProbes)) === 0, `im Loch kein Grün (${hits(b, 'green', probes.concat(greenProbes))} Treffer)`);
ok(hits(b, 'land', probes.concat(greenProbes)) === probes.length + greenProbes.length, 'im Loch nur die Landfläche');
freeAll();
const b2 = build([way(sq(0, 0, 150), { leisure: 'park' })]);
ok(hits(b2, 'green', probes) === 0 && hits(b2, 'land', probes) === probes.length, `Park ohne Weg: im Loch kein Grün, nur Land (${hits(b2, 'green', probes)} Treffer)`);
ok(hits(b2, 'green', [[head[0] + 6, head[1]], [head[0], head[1] + 6]]) === 2, 'Park ohne Weg: rund um den Pin grün');
freeAll();

console.log('C. Pin im See');
const c = build([way(sq(0, 0, 120), { natural: 'water' })]);
ok(hits(c, 'water', probes) === probes.length, 'im Loch bleibt Wasser');
ok(hits(c, 'marker', probes) === 0, 'die Markierung hat ihr Loch');
freeAll();

console.log('D. Herz über dem Gebäude (wie bisher)');
const d = build([way(sq(0, 0, 40), { building: 'yes', 'building:levels': '3' })], 'heart');
const heartProbes = [[0, 0], [1.5, 0.5], [-1.5, 0.5], [0, -1.5]];
ok(hits(d, 'buildings', heartProbes) === 0 && hits(d, 'marker', heartProbes) === heartProbes.length, 'unter dem Herz kein Gebäude, das Herz ist voll');
freeAll();

console.log('E. Amtliche 3D-Gebäude (Campus AUF Rostock)');
{
  const FIX = path.join(TESTS, 'fixtures', 'laserscan_campus');
  const osmC = parseOverpass(zlib.gunzipSync(fs.readFileSync(path.join(FIX, 'osm_campus.json.gz'))).toString('utf8'));
  const lod2 = JSON.parse(fs.readFileSync(path.join(FIX, 'lod2_browser.json'), 'utf8'));
  const base = { name: 'Campus', center: { lat: 54.0754494, lon: 12.0969399 }, groundWidth: 665, terrain: { enabled: false }, text: { top: '', bottom: '' } };
  const proj = planGeometry(base).proj;
  // Stelle auf einem großen Gebäude suchen, an der Pin-Kopf samt Umgebung ganz auf dem Gebäude liegt
  const e0 = buildModel(osmC, base, () => {}, { lod2 });
  const boxes = lod2.buildings.map((bd) => {
    const pts = [];
    for (const f of bd.faces) for (const ring of f) for (let i = 0; i < ring.length; i += 3) pts.push(proj.toMM(ring[i], ring[i + 1]));
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }).filter((b) => Math.abs((b[0] + b[2]) / 2) < 60 && Math.abs((b[1] + b[3]) / 2) < 50).sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const around = (c) => probes.map(([x, y]) => [x - head[0] + c[0], y - head[1] + c[1]]).concat([[c[0] + 6, c[1]], [c[0] - 6, c[1]]]);
  let hc = null, box = null;
  for (const b of boxes.slice(0, 40)) {
    for (const f of [[0.5, 0.5], [0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7]]) {
      const c = [b[0] + f[0] * (b[2] - b[0]), b[1] + f[1] * (b[3] - b[1])];
      if (hits(e0, 'buildings', around(c)) === around(c).length) { hc = c; box = b; break; }
    }
    if (hc) break;
  }
  freeAll();
  ok(!!hc, hc ? `Stelle auf einem amtlichen Gebäude gefunden (${(box[2] - box[0]).toFixed(0)} × ${(box[3] - box[1]).toFixed(0)} mm)` : 'keine passende Stelle auf einem Gebäude');
  const [mlat, mlon] = proj.toLatLon(hc[0], hc[1] - 6.65);
  const e = buildModel(osmC, { ...base, marker: { enabled: true, kind: 'pin', lat: mlat, lon: mlon, size: 7 } }, () => {}, { lod2 });
  const pr = probes.map(([x, y]) => [x - head[0] + hc[0], y - head[1] + hc[1]]);
  ok(e.meta.counts.lod2 > 300, `${e.meta.counts.lod2} amtliche Gebäude`);
  ok(hits(e, 'buildings', [[hc[0] + 6, hc[1]], [hc[0] - 6, hc[1]]]) === 2, 'das Gebäude steht neben dem Pin weiter');
  ok(hits(e, 'buildings', pr) === 0, `im Loch kein amtliches Gebäude (${hits(e, 'buildings', pr)} Treffer)`);
  ok(hits(e, 'marker', pr) === 0 && hits(e, 'land', pr) === pr.length, 'die Markierung hat ihr Loch, darin die Landfläche');
  ok(!makeReport(e).issues.length, 'Prüfbericht ohne Fehler');
  freeAll();
}

console.log(fails ? `\n${fails} FEHLER` : '\nPin: alles in Ordnung');
process.exit(fails ? 1 : 0);
