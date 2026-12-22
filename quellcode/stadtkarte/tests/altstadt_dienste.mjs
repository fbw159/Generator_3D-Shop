// Schreibt die nachgebildeten Dienste für e2e_vermessung.py: künstliche Altstadt (altstadt.mjs) in Innsbruck als
//   osm.json            Overpass-Antwort
//   dsm.f32 / dtm.f32   Oberfläche und Boden, 1 m, EPSG:3035 (Ausschnitt; Lage in dienste.json)
//   index.pmtiles       Quellenverzeichnis von Mapterhorn (eine Kachel mit BEV und Copernicus)
//   mh_z_x_y.png        Geländekacheln von Mapterhorn (Terrarium-Kodierung, 512 Pixel)
// Aufruf: node altstadt_dienste.mjs <ordner> [halbe Kantenlänge in m]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { city, LAT0, LON0 } from './altstadt.mjs';
import { projector } from '../src/core/geodesy.js';
import { makeSampler } from '../src/core/terrain.js';
import { tileId } from '../src/core/pmtiles.js';

const OUT = process.argv[2], half = +(process.argv[3] || 330);
fs.mkdirSync(OUT, { recursive: true });
const C = city(half), S = C.surface();
fs.writeFileSync(path.join(OUT, 'osm.json'), JSON.stringify(C.json));

// Raster in EPSG:3035: Umkehrung der Projektion durch zwei Newton-Schritte je Zelle
const f = projector(3035), [E0, N0] = f(LAT0, LON0), n = 2 * half + 60;
const d = 1e-5, [Ea, Na] = f(LAT0 + d, LON0), [Eo, No] = f(LAT0, LON0 + d);
const a = (Ea - E0) / d, b = (Eo - E0) / d, c = (Na - N0) / d, e = (No - N0) / d, det = a * e - b * c;
const inv = (E, N) => { let la = LAT0, lo = LON0; for (let k = 0; k < 3; k++) { const [x, y] = f(la, lo), u = E - x, v = N - y; la += (u * e - v * b) / det; lo += (a * v - c * u) / det; } return [la, lo]; };
const x0 = Math.floor(E0) - n / 2, y1 = Math.ceil(N0) + n / 2;
const dsm = makeSampler(S.layers[0].dsm), dtm = makeSampler(S.layers[0].dtm);
for (const [name, g] of [['dsm', dsm], ['dtm', dtm]]) {
  const o = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [la, lo] = inv(x0 + i + 0.5, y1 - j - 0.5); const v = g(la, lo); o[j * n + i] = Number.isFinite(v) ? v : -9999; }
  fs.writeFileSync(path.join(OUT, `${name}.f32`), Buffer.from(o.buffer));
}
const info = { x0, y1, n, lat: LAT0, lon: LON0, houses: C.houses.length };
{ const [E, N] = f(...inv(x0 + 10, y1 - 10)); info.fehler = Math.hypot(E - x0 - 10, N - y1 + 10); }

// Mapterhorn: Kacheln Zoom 12–16 und das Verzeichnis dazu
const crc = (buf) => zlib.crc32(buf);
const chunk = (t, b) => { const l = Buffer.alloc(4), q = Buffer.alloc(4), h = Buffer.concat([Buffer.from(t), b]); l.writeUInt32BE(b.length); q.writeUInt32BE(crc(h)); return Buffer.concat([l, h, q]); };
const png = (w, h, rgb) => { const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]); };
const X = (lo, z) => ((lo + 180) / 360) * 2 ** z, Y = (la, z) => ((1 - Math.log(Math.tan((la * Math.PI) / 180) + 1 / Math.cos((la * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
const r = half + 60, dLa = r / 111000, dLo = dLa / Math.cos((LAT0 * Math.PI) / 180);
const ground = (la, lo) => { const v = dtm(la, lo); if (Number.isFinite(v)) return v; const [x, y] = C.toM(la, lo); return 570 + x * 0.05 + Math.sin(y / 90) * 6; };
info.tiles = [];
for (let z = 12; z <= 16; z++) for (let y = Math.floor(Y(LAT0 + dLa, z)); y <= Math.floor(Y(LAT0 - dLa, z)); y++) for (let x = Math.floor(X(LON0 - dLo, z)); x <= Math.floor(X(LON0 + dLo, z)); x++) {
  const rgb = Buffer.alloc(512 * 512 * 3);
  for (let j = 0; j < 512; j++) {
    const la = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / 512)) / 2 ** z))) * 180) / Math.PI;
    for (let i = 0; i < 512; i++) { const h = ground(la, ((x + (i + 0.5) / 512) / 2 ** z) * 360 - 180) + 32768, o = (j * 512 + i) * 3; rgb[o] = Math.floor(h / 256); rgb[o + 1] = Math.floor(h % 256); rgb[o + 2] = Math.floor((h - Math.floor(h)) * 256); }
  }
  fs.writeFileSync(path.join(OUT, `mh_${z}_${x}_${y}.png`), png(512, 512, rgb));
  info.tiles.push(`${z}/${x}/${y}`);
}
const vi = (v) => { const o = []; do { o.push((v & 127) | (v > 127 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return o; };
const dir = (l) => { let last = 0; return Uint8Array.from([...vi(l.length), ...l.flatMap((q) => { const k = q.id - last; last = q.id; return vi(k); }), ...l.flatMap((q) => vi(q.run)), ...l.flatMap((q) => vi(q.len)), ...l.flatMap((q) => vi(q.off + 1))]); };
const src = { at1: { resolution: 1, name: 'ALS DTM', producer: 'Bundesamt für Eich- und Vermessungswesen', producer_short: 'BEV', license: 'CC BY 4.0', website: 'https://data.bev.gv.at' }, glo30: { resolution: 30, name: 'COPERNICUS GLO-30', producer: 'DLR e.V.', producer_short: 'Copernicus', license: 'COPERNICUS full, free and open license', website: 'https://dataspace.copernicus.eu' } };
const t = zlib.gzipSync(Buffer.from(JSON.stringify(src)));
const ids = info.tiles.filter((q) => q.startsWith('12/')).map((q) => tileId(...q.split('/').map(Number))).sort((p, q) => p - q);
const root = zlib.gzipSync(dir(ids.map((id) => ({ id, run: 1, len: t.length, off: 0 }))));
const head = Buffer.alloc(127);
head.write('PMTiles', 0); head[7] = 3; head[97] = 2; head[98] = 2; head[100] = 12; head[101] = 12;
for (const [o, v] of [[8, 127], [16, root.length], [40, 127 + root.length], [48, 0], [56, 127 + root.length], [64, t.length]]) head.writeBigUInt64LE(BigInt(v), o);
fs.writeFileSync(path.join(OUT, 'index.pmtiles'), Buffer.concat([head, root, t]));
fs.writeFileSync(path.join(OUT, 'dienste.json'), JSON.stringify(info));
console.log(JSON.stringify({ ...info, tiles: info.tiles.length }));
