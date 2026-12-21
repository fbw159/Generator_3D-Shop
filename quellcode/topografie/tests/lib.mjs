// Gemeinsame Test-Hilfen der Topografie (Node): Geometriekern und Schriften (wie Stadtkarte), Höhendaten aus den
// Testdaten und künstliches Gelände mit Meer, See und Fluss.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'fflate';

export { setup } from '../../stadtkarte/tests/lib.mjs';
export const TESTS = path.dirname(fileURLToPath(import.meta.url));

/** Höhendaten aus tests/fixtures/<name>.json (int16, Zeilen als Differenzen, gzip, Base64) als Raster in Grad. */
export function fixtureDem(name) {
  const j = JSON.parse(fs.readFileSync(path.join(TESTS, 'fixtures', name + '.json'), 'utf8'));
  const raw = gunzipSync(new Uint8Array(Buffer.from(j.data, 'base64')));
  const d = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const data = new Float32Array(j.nx * j.ny);
  for (let r = 0; r < j.ny; r++) {
    let v = 0;
    for (let i = 0; i < j.nx; i++) { v += d[r * j.nx + i]; data[r * j.nx + i] = v; }
  }
  return { kind: 'grid', epsg: 4326, x0: j.x0, y1: j.y1, dx: j.dx, dy: j.dy, nx: j.nx, ny: j.ny, data, label: j.label, source: 'testdaten', credits: ['Testdaten ' + j.quelle] };
}

const D2R = Math.PI / 180;

/**
 * Künstliche Insel um center (Breite sizeKm): Gebirge bis top Meter, ringsum Meer, ein See, ein Fluss zur Küste
 * und eine kleine Nachbarinsel. Rückgabe { dem, water } wie Höhendaten und Gewässer im Generator
 * (Gewässer im Format der Natural-Earth-Daten: Landflächen als Ringe).
 */
export function synthIsland(center, sizeKm, { top = 1800, n = 420 } = {}) {
  const kx = 111320 * Math.cos(center.lat * D2R), ky = 110540;
  const half = (sizeKm * 1000) * 0.75;
  const dxM = (2 * half) / n;
  const data = new Float32Array(n * n);
  const R = sizeKm * 1000 * 0.33; // Radius der Insel
  const coastR = (ang) => R * (1 + 0.16 * Math.sin(3 * ang + 0.4) + 0.08 * Math.sin(7 * ang + 1.1));
  const isl2 = { x: R * 1.25, y: -R * 0.95, r: R * 0.16 };
  const elevAt = (x, y) => {
    const r = Math.hypot(x, y), ang = Math.atan2(y, x);
    const cr = coastR(ang);
    let e = -50;
    if (r < cr) {
      const t = 1 - r / cr; // 0 an der Küste, 1 in der Mitte
      const ridge = 0.55 + 0.45 * Math.abs(Math.sin(4 * ang + 6 * t)) ** 0.7;
      e = 2 + top * (t ** 1.35) * ridge + 25 * Math.sin(x / 900) * Math.cos(y / 1100) * t;
    }
    const d2 = Math.hypot(x - isl2.x, y - isl2.y);
    if (d2 < isl2.r) e = Math.max(e, 2 + 0.25 * top * (1 - d2 / isl2.r));
    return e;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * dxM, y = half - (j + 0.5) * dxM;
    data[j * n + i] = Math.max(0, elevAt(x, y));
  }
  const ll = (x, y) => [center.lon + x / kx, center.lat + y / ky];
  const ring = (fn, m = 180) => Array.from({ length: m }, (_, k) => { const a = (2 * Math.PI * k) / m; const [x, y] = fn(a); return ll(x, y); });
  const land = [
    [ring((a) => [coastR(a) * Math.cos(a), coastR(a) * Math.sin(a)])],
    [ring((a) => [isl2.x + isl2.r * Math.cos(a), isl2.y + isl2.r * Math.sin(a)], 48)],
  ];
  // See auf halber Höhe im Westen, Fluss von dort zur Küste
  const lx = -R * 0.42, ly = R * 0.1, lr = R * 0.09;
  const lakes = [{ rings: [ring((a) => [lx + lr * 1.4 * Math.cos(a), ly + lr * Math.sin(a)], 40)], river: false, name: 'Testsee' }];
  const rivers = [{ pts: Array.from({ length: 30 }, (_, k) => ll(lx - lr - (k / 29) * (R * 0.75), ly - (k / 29) * R * 0.25 + Math.sin(k / 3) * R * 0.02)), w: 1.2, name: 'Testfluss' }];
  const dem = { kind: 'grid', epsg: 4326, x0: center.lon - half / kx, y1: center.lat + half / ky, dx: dxM / kx, dy: dxM / ky, nx: n, ny: n, data, source: 'kuenstlich', label: 'künstliche Insel', credits: ['künstliche Testdaten'] };
  return { dem, water: { source: 'ne10', sea: { land }, lakes, rivers }, R, isl2: ll(isl2.x, isl2.y), lake: ll(lx, ly) };
}

/** Schichten mit gleichen Filamenten zusammengefasst: [{ z0, z1, n, slots }] */
export function layerRuns(plate) {
  const out = [];
  for (let i = 0; i < plate.layers.length; i++) {
    const key = [...plate.layers[i]].sort((a, b) => a - b).join(',');
    const last = out[out.length - 1];
    if (last && last.key === key) { last.z1 = (i + 1) * 0.2; last.n++; }
    else out.push({ key, slots: key ? key.split(',').map(Number) : [], z0: i * 0.2, z1: (i + 1) * 0.2, n: 1 });
  }
  return out;
}

let failed = 0;
export function ok(cond, text) {
  if (cond) console.log('  ✓ ' + text);
  else { failed++; console.log('  ✗ ' + text); }
  return cond;
}
export function done(name) {
  if (failed) { console.log(`\n${name}: ${failed} Prüfung(en) fehlgeschlagen`); process.exit(1); }
  console.log(`\n${name}: alle Prüfungen bestanden`);
}
