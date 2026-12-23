// Nachgebildete Höhendienste für test_hoehen.mjs (Node, ohne Netz): Terrain Tiles, Mapterhorn (Kacheln und
// Quellenverzeichnis als PMTiles-Datei), das deutsche DGM5 (basemap.de), das japanische DEM5A und die Dienste aus
// Tschechien, Frankreich und Spanien mit ihren Fehlern jenseits der Grenze. Alle zeigen dieselbe Landschaft, die Terrain
// Tiles gröber: 40 m tiefer und ohne kleine Kuppen. „Bilder“ sind hier einfach die Farbwerte der Bildpunkte.
import zlib from 'node:zlib';
import { tileId } from '../../stadtkarte/src/core/pmtiles.js';
import { UMRISSE, inRing } from '../../stadtkarte/src/core/umrisse.js';
import { utmForward } from '../../stadtkarte/src/core/geodesy.js';

/** Landschaft: Berge zwischen 300 und 2.500 m, mit Kuppen von einigen hundert Metern Breite. */
export const fein = (la, lo) => 1400 + 800 * Math.sin(la * 25) * Math.cos(lo * 17) + 60 * Math.sin(la * 900) * Math.cos(lo * 620);
export const grob = (la, lo) => 1360 + 800 * Math.sin(la * 25) * Math.cos(lo * 17);

const src = (id, resolution, producer_short, producer, name, license = 'CC BY 4.0') => ({ [id]: { resolution, name, producer, producer_short, license, website: 'https://example.org' } });
const GLO = src('glo30', 30, 'Copernicus', 'DLR e.V.', 'COPERNICUS GLO-30', 'COPERNICUS full, free and open license');
// Gebiete [Süd, West, Nord, Ost] mit feineren Quellen; überall sonst nur das weltweite Modell GLO-30
export const GEBIETE = [
  [[46.4, 9.5, 49.0, 17.2], { ...src('at1', 1, 'BEV', 'Bundesamt für Eich- und Vermessungswesen', 'ALS DTM', 'Creative Commons Attribution 4.0 (CC BY 4.0)'), ...src('debayern', 1, 'LDBV', 'Bayerische Vermessungsverwaltung', 'DGM1'), ...GLO }],
  [[56, -6, 58.6, -2], { ...src('ukscotland', 1, 'GI-SAT', 'Scottish Government', 'LiDAR DTM', 'Open Government Licence'), ...GLO }],
  [[67.5, 12, 69, 17], { ...src('no', 1, 'Kartverket', 'Kartverket', 'NDH'), ...GLO }],
  [[77.5, 14, 79, 18], { ...src('nosvalbard', 20, 'npolar.no', 'Norsk Polarinstitutt', 'S0 Terrengmodell'), ...GLO }],
  [[83, -36, 83.65, -30], { ...src('dkgreenland', 2, 'Klimadatastyrelsen', 'Klimadatastyrelsen', 'Grønland DTM'), ...GLO }],
  [[40.4, -74.4, 41, -73.6], { ...src('us1aa', 1, 'USGS', 'U.S. Geological Survey', '3DEP', 'Public Domain (U.S. Government Work)'), ...GLO }],
  [[50.6, 15.3, 51.2, 16.3], { ...src('pl1', 1, 'GUGiK', 'Główny Urząd Geodezji i Kartografii', 'NMT'), ...src('cz', 2, 'ČÚZK', 'Český úřad zeměměřický a katastrální', 'DMR 5G'), ...GLO }],
  [[44.4, 6.7, 45, 7.5], { ...src('itpiemonte', 5, 'Regione Piemonte', 'Regione Piemonte', 'DTM5'), ...src('frrgealti1metro', 1, 'IGN', 'IGN', 'RGE ALTI'), ...GLO }],
  [[41.6, -8.6, 42.1, -7.6], { ...src('pt', 0.5, 'DGT', 'Direção-Geral do Território', 'MDT'), ...src('es2a', 2, 'IGN', 'Instituto Geográfico Nacional', 'MDT02'), ...GLO }],
  [[41.2, -6.8, 41.8, -5.8], { ...src('es2a', 2, 'IGN', 'Instituto Geográfico Nacional', 'MDT02'), ...GLO }],
  [[39.7, 2.8, 40.2, 3.6], { ...src('es2a', 2, 'IGN', 'Instituto Geográfico Nacional', 'MDT02'), ...GLO }],
];
export const GRENZE = { cz: 50.74, fr: 7.1 }; // Tschechien südlich davon, Frankreich westlich davon

const X = (lo, z) => Math.floor(((lo + 180) / 360) * 2 ** z);
const Y = (la, z) => { const r = (la * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };

/** Quellenverzeichnis wie bei Mapterhorn: Kopf, Wurzel mit Unterverzeichnissen, gleiche Inhalte nur einmal. */
function verzeichnis() {
  const vi = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return o; };
  const dir = (e) => { let last = 0; return zlib.gzipSync(Uint8Array.from([...vi(e.length), ...e.flatMap((x) => { const d = x.id - last; last = x.id; return vi(d); }), ...e.flatMap((x) => vi(x.run)), ...e.flatMap((x) => vi(x.len)), ...e.flatMap((x) => vi(x.off + 1))])); };
  const texte = [GLO, ...GEBIETE.map((g) => g[1])].map((o) => Buffer.from(JSON.stringify(o)));
  const off = []; let pos = 0;
  for (const t of texte) { off.push(pos); pos += t.length; }
  const teil = new Map();
  GEBIETE.forEach(([[s, w, n, e]], k) => { for (let y = Y(n, 12); y <= Y(s, 12); y++) for (let x = X(w, 12); x <= X(e, 12); x++) teil.set(tileId(12, x, y), k + 1); });
  const alle = [];
  const add = (id, run, k) => { const v = alle[alle.length - 1]; if (v && v.k === k && v.id + v.run === id) v.run += run; else if (run > 0) alle.push({ id, run, k, len: texte[k].length, off: off[k] }); };
  let id = tileId(12, 0, 0); const ende = id + 4 ** 12;
  for (const [i, k] of [...teil].sort((a, b) => a[0] - b[0])) { add(id, i - id, 0); add(i, 1, k); id = i + 1; }
  add(id, ende - id, 0);
  const blaetter = [], wurzel = [];
  let lp = 0;
  for (let i = 0; i < alle.length; i += 1000) { const b = dir(alle.slice(i, i + 1000)); wurzel.push({ id: alle[i].id, run: 0, len: b.length, off: lp }); blaetter.push(b); lp += b.length; }
  const root = dir(wurzel), leaves = 20000, data = leaves + lp, head = Buffer.alloc(127);
  head.write('PMTiles', 0); head[7] = 3; head[97] = 2; head[98] = 1; head[100] = 4; head[101] = 12;
  for (const [o, v] of [[8, 127], [16, root.length], [40, leaves], [48, lp], [56, data], [64, pos]]) head.writeBigUInt64LE(BigInt(v), o);
  return Buffer.concat([head, root, Buffer.alloc(leaves - 127 - root.length), ...blaetter, ...texte]);
}

/**
 * Kachel n × n Bildpunkte, Kodierung Terrarium, Mapbox (DGM5) oder GSI (Japan, in cm). kuppen: fein oder grob (ohne Kuppen,
 * 40 m tiefer); aendern(h, la, lo, i): Höhe je Bildpunkt ändern. (Sinus und Kosinus je Zeile und Spalte: viel schneller.)
 */
function kachel(z, x, y, n, kuppen, enc = 'terrarium', aendern = null) {
  const o = new Uint8Array(n * n * 4), LO = [], c1 = new Float64Array(n), c2 = new Float64Array(n);
  for (let i = 0; i < n; i++) { const lo = ((x + (i + 0.5) / n) / 2 ** z) * 360 - 180; LO.push(lo); c1[i] = 800 * Math.cos(lo * 17); c2[i] = kuppen ? 60 * Math.cos(lo * 620) : 0; }
  for (let j = 0; j < n; j++) {
    const la = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / n)) / 2 ** z))) * 180) / Math.PI, s1 = Math.sin(la * 25), s2 = Math.sin(la * 900), h0 = kuppen ? 1400 : 1360;
    for (let i = 0; i < n; i++) {
      let h = h0 + s1 * c1[i] + s2 * c2[i];
      if (aendern) h = aendern(h, la, LO[i], i);
      const q = (j * n + i) * 4, v = Math.round(enc === 'terrarium' ? (h + 32768) * 256 : enc === 'gsi' ? h * 100 : (h + 10000) * 10);
      o[q] = v >> 16; o[q + 1] = (v >> 8) & 255; o[q + 2] = v & 255; o[q + 3] = 255;
    }
  }
  return o;
}

/** Unkomprimiertes GeoTIFF mit Höhen als Float32: hoehe(i, j) je Bildpunkt, linke obere Ecke x0, y1. */
function tiff(w, h, { x0, y1, dx, dy, epsg }, hoehe) {
  const T = [[256, 4, [w]], [257, 4, [h]], [258, 3, [32]], [259, 3, [1]], [273, 4, [0]], [277, 3, [1]], [278, 4, [h]], [279, 4, [w * h * 4]], [339, 3, [3]],
    [33550, 12, [dx, dy, 0]], [33922, 12, [0, 0, 0, x0, y1, 0]], [34735, 3, [1, 1, 0, 1, epsg === 4326 ? 2048 : 3072, 0, 1, epsg]]];
  const B = { 3: 2, 4: 4, 12: 8 };
  let pos = 14 + 12 * T.length;
  const wo = T.map(([, t, v]) => { const n = B[t] * v.length, p = pos; if (n <= 4) return 0; pos += n; return p; });
  T[4][2] = [pos];
  const b = Buffer.alloc(pos + w * h * 4);
  b.write('II', 0); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(T.length, 8);
  T.forEach(([tag, t, v], i) => {
    const e = 10 + 12 * i, at = wo[i] || e + 8;
    b.writeUInt16LE(tag, e); b.writeUInt16LE(t, e + 2); b.writeUInt32LE(v.length, e + 4);
    if (wo[i]) b.writeUInt32LE(at, e + 8);
    v.forEach((x, k) => { if (t === 3) b.writeUInt16LE(x, at + 2 * k); else if (t === 4) b.writeUInt32LE(x, at + 4 * k); else b.writeDoubleLE(x, at + 8 * k); });
  });
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) b.writeFloatLE(hoehe(i, j), pos + 4 * (j * w + i));
  return b;
}

/** Tschechien: jenseits der Grenze erst 0 m, weiter weg „keine Daten“. */
function cuzk(u) {
  const [w, s, e, n] = u.match(/bbox=([^&]+)/)[1].split(',').map(Number), [W, H] = u.match(/size=(\d+),(\d+)/).slice(1).map(Number);
  const dx = (e - w) / W, dy = (n - s) / H;
  return tiff(W, H, { x0: w, y1: n, dx, dy, epsg: 4326 }, (i, j) => { const la = n - (j + 0.5) * dy; return la < GRENZE.cz ? fein(la, w + (i + 0.5) * dx) : la < GRENZE.cz + 0.02 ? 0 : -3.4e38; });
}

/** Frankreich: Die letzten beiden Bildpunkte vor der Grenze (fein abgerufen: zweimal 5 m) sind mit „keine Daten“ (−99.999) gemischt. */
function ign(u) {
  const [s, w, n, e] = u.match(/BBOX=([^&]+)/)[1].split(',').map(Number), W = +u.match(/WIDTH=(\d+)/)[1], H = +u.match(/HEIGHT=(\d+)/)[1];
  const dx = (e - w) / W, dy = (n - s) / H, f = new Float32Array(W * H), schritt = Math.max(dx, 5 / (111320 * Math.cos((n * Math.PI) / 180)));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const lo = w + (i + 0.5) * dx, h = fein(n - (j + 0.5) * dy, lo), weit = Math.ceil((GRENZE.fr - lo) / schritt), t = weit === 1 ? 0.002 + ((j * 37) % 100) / 8000 : weit === 2 ? 0.0007 : 0;
    f[j * W + i] = weit < 1 ? -99999 : h * (1 - t) - 99999 * t;
  }
  return new Uint8Array(f.buffer);
}

/** Spanien (UTM 30): Wo land(Breite, Länge) nicht gilt, steht 0 m. */
function idee(u, land) {
  const [[x0, x1], [y0, y1]] = ['x', 'y'].map((a) => u.match(new RegExp(`SUBSET=${a}\\(([^)]+)\\)`))[1].split(',').map(Number)), [W, H] = u.match(/SCALESIZE=x\((\d+)\),y\((\d+)\)/).slice(1).map(Number);
  const dx = (x1 - x0) / W, dy = (y1 - y0) / H, K = 24;
  // Breite und Länge an Stützstellen (Umkehrung der Projektion in kleinen Schritten), dazwischen linear
  const netz = Array.from({ length: K + 1 }, (_, b) => Array.from({ length: K + 1 }, (_, a) => {
    const x = x0 + ((x1 - x0) * a) / K, y = y1 - ((y1 - y0) * b) / K;
    let la = y / 111000, lo = -3 + (x - 500000) / (111320 * Math.cos((la * Math.PI) / 180));
    for (let k = 0; k < 12; k++) { const [X, Y] = utmForward(la, lo, 30); la += (y - Y) / 111000; lo += (x - X) / (111320 * Math.cos((la * Math.PI) / 180)); }
    return [la, lo];
  }));
  return tiff(W, H, { x0, y1, dx, dy, epsg: 25830 }, (i, j) => {
    const a = ((i + 0.5) / W) * K, b = ((j + 0.5) / H) * K, A = Math.floor(a), D = Math.floor(b), p = a - A, q = b - D;
    const [la, lo] = [0, 1].map((k) => (netz[D][A][k] * (1 - p) + netz[D][A + 1][k] * p) * (1 - q) + (netz[D + 1][A][k] * (1 - p) + netz[D + 1][A + 1][k] * p) * q);
    return land(la, lo) ? fein(la, lo) : 0;
  });
}

/**
 * Netz einschalten. Rückgabe N: N.n zählt die Abrufe je Dienst, N.leer(z, x, y) bestimmt leere Terrain Tiles,
 * N.naht(z, x, i, h) deren falsche Höhe in Spalte i (0 = keine), N.weltweit(h, Breite, Länge) ihre Höhe überhaupt,
 * N.sammlung(h, Breite, Länge) die Höhe in den Mapterhorn-Kacheln (null: unverändert),
 * N.spanien(Breite, Länge) das Land im spanischen Dienst, N.meer(z, x, y) fehlende Mapterhorn-Kacheln, N.aus = Set
 * der Dienste, die mit 503 antworten, N.wackelt = so viele Abrufe von Mapterhorn scheitern noch; N.zurueck() stellt
 * fetch wieder her.
 */
export function hoehennetz() {
  const datei = verzeichnis();
  const N = { n: {}, urls: [], leer: () => false, naht: () => 0, weltweit: (h) => h, sammlung: null, spanien: () => true, meer: () => false, aus: new Set(), wackelt: 0, null() { N.n = {}; N.urls = []; } };
  const real = { fetch: globalThis.fetch, bmp: globalThis.createImageBitmap, cv: globalThis.OffscreenCanvas };
  const bild = (u8) => new Response(u8, { status: 200 });
  // Deutschland südlich bis 47,55° N, sonst 0 m wie beim echten Dienst (Umriss in Schritten von einem Hundertstelgrad)
  const merk = new Map();
  const de = (h, la, lo) => {
    if (la < 47.55) return 0;
    const k = Math.round(la * 100) * 1e5 + Math.round(lo * 100);
    if (!merk.has(k)) merk.set(k, UMRISSE.DE.some((f) => inRing(Math.round(la * 100) / 100, Math.round(lo * 100) / 100, f)));
    return merk.get(k) ? h : 0;
  };
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url), s = opt.signal;
    if (s && s.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    const dienst = /download\.mapterhorn/.test(u) ? 'verzeichnis' : /tiles\.mapterhorn/.test(u) ? 'mapterhorn' : /elevation-tiles-prod/.test(u) ? 'terrain' : /sg\.geodatenzentrum/.test(u) ? 'dgm5' : /cyberjapandata/.test(u) ? 'gsi' : /ags\.cuzk/.test(u) ? 'cuzk' : /data\.geopf/.test(u) ? 'ign' : /servicios\.idee/.test(u) ? 'idee' : 'andere';
    N.n[dienst] = (N.n[dienst] || 0) + 1; N.urls.push(u);
    if (N.aus.has(dienst)) return new Response('aus', { status: 503 });
    if (/mapterhorn/.test(u) && N.wackelt > 0) { N.wackelt--; throw new TypeError('Failed to fetch'); }
    if (dienst === 'verzeichnis') {
      const [, a, b] = String(opt.headers.Range).match(/bytes=(\d+)-(\d+)/);
      return new Response(datei.subarray(+a, +b + 1), { status: 206 });
    }
    if (dienst === 'cuzk') return bild(cuzk(u));
    if (dienst === 'ign') return bild(ign(u));
    if (dienst === 'idee') return bild(idee(u, N.spanien));
    const [z, x, y] = (u.match(/\/(\d+)\/(\d+)\/(\d+)\.\w+$/) || []).slice(1).map(Number);
    if (dienst === 'mapterhorn') return z > 16 || N.meer(z, x, y) ? new Response('', { status: 404 }) : bild(kachel(z, x, y, 512, true, 'terrarium', N.sammlung));
    if (dienst === 'terrain') return bild(N.leer(z, x, y) ? new Uint8Array(256 * 256 * 4) : kachel(z, x, y, 256, false, 'terrarium', (h, la, lo, i) => N.weltweit(N.naht(z, x, i, h) || h, la, lo)));
    if (dienst === 'dgm5') return bild(kachel(z, x, y, 512, true, 'mapbox', de));
    if (dienst === 'gsi') return bild(kachel(z, x, y, 256, true, 'gsi'));
    return new Response('nicht da', { status: 404 });
  };
  globalThis.createImageBitmap = async (blob) => { const data = new Uint8Array(await blob.arrayBuffer()), n = Math.round(Math.sqrt(data.length / 4)); return { width: n, height: n, data }; };
  globalThis.OffscreenCanvas = class { getContext() { let b = null; return { drawImage(x) { b = x; }, getImageData: () => ({ data: new Uint8ClampedArray(b.data) }) }; } };
  N.zurueck = () => { globalThis.fetch = real.fetch; globalThis.createImageBitmap = real.bmp; globalThis.OffscreenCanvas = real.cv; };
  return N;
}
