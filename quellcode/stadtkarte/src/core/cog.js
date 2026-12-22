// cog.js – Ausschnitte aus sehr großen GeoTIFF-Dateien lesen, ohne sie ganz zu laden (seit 3.2).
//
// Manche Ämter stellen ihre Höhenmodelle als wenige riesige Dateien bereit (BEV Österreich: 50 × 50 km
// je Datei, 7–11 GB; Kanada: 500 × 500 km). Der Server liefert auf Wunsch einzelne Bytebereiche
// (HTTP-Range). Gelesen werden nur der Dateikopf, die passenden Zeilen der Kachelliste und die Kacheln
// im Ausschnitt. Gibt es verkleinerte Fassungen in der Datei („Overviews“), wird die gröbste genommen,
// die für die gewünschte Rasterweite reicht.
//
// Ergebnis: Raster { kind: 'grid', epsg, x0, y1, dx, dy, nx, ny, data: Float32Array } wie in terrain.js.
import { decodeBlock, georef, TIFF_COMP } from './tiff.js';

const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };
const CHUNK = 32768; // kleinste Anfrage: Kopf und Verzeichnisse liegen meist dicht beieinander
const JOIN = 65536; // Lücken bis zu dieser Größe mitlesen, statt eine neue Anfrage zu stellen
const MAX_RUN = 6e6; // höchstens so viele Bytes je Anfrage

/** Byte-Leser über einer Datei: at(von, länge) -> DataView; die letzten Stücke bleiben im Speicher. */
function reader(url, getRange) {
  const chunks = [];
  return async (from, len) => {
    for (const c of chunks) if (from >= c.from && from + len <= c.from + c.buf.byteLength) return new DataView(c.buf, from - c.from, len);
    const buf = await getRange(url, from, Math.max(len, CHUNK));
    if (buf.byteLength < len) throw new Error('Datei endet zu früh');
    chunks.unshift({ from, buf });
    if (chunks.length > 8) chunks.pop();
    return new DataView(buf, 0, len);
  };
}

const num = (dv, o, type, le) => {
  switch (type) {
    case 3: return dv.getUint16(o, le);
    case 4: case 13: return dv.getUint32(o, le);
    case 12: return dv.getFloat64(o, le);
    case 11: return dv.getFloat32(o, le);
    case 16: case 18: return Number(dv.getBigUint64(o, le));
    default: return dv.getUint8(o);
  }
};

/**
 * Kopf der Datei lesen: alle Auflösungsstufen mit Lage und Aufbau. getRange(url, von, länge) -> ArrayBuffer.
 * Kachellisten (Tags 324/325) bleiben ungelesen; davon braucht jeder Ausschnitt nur ein kleines Stück.
 */
export async function openCog(url, getRange, opts = {}) {
  const at = reader(url, getRange);
  const h = await at(0, 16);
  const bo = h.getUint16(0, false);
  if (bo !== 0x4949 && bo !== 0x4d4d) throw new Error('keine TIFF-Datei');
  const le = bo === 0x4949, ver = h.getUint16(2, le), big = ver === 43;
  if (ver !== 42 && !big) throw new Error('unbekannte TIFF-Version ' + ver);
  let off = big ? Number(h.getBigUint64(8, le)) : h.getUint32(4, le);
  const levels = [];
  let first = null;
  for (let guard = 0; off && guard < 24; guard++) {
    const n0 = await at(off, 8);
    const n = big ? Number(n0.getBigUint64(0, le)) : n0.getUint16(0, le);
    const es = big ? 20 : 12, pre = big ? 8 : 2;
    const dir = await at(off, pre + n * es + (big ? 8 : 4));
    const t = {}, lists = {};
    for (let i = 0; i < n; i++) {
      const e = pre + i * es;
      const tag = dir.getUint16(e, le), type = dir.getUint16(e + 2, le);
      const cnt = big ? Number(dir.getBigUint64(e + 4, le)) : dir.getUint32(e + 4, le);
      const sz = (SIZE[type] || 1) * cnt, vo = e + (big ? 12 : 8), inline = sz <= (big ? 8 : 4);
      const pos = inline ? off + vo : big ? Number(dir.getBigUint64(vo, le)) : dir.getUint32(vo, le);
      if (tag === 324 || tag === 325) { lists[tag] = { type, cnt, pos }; continue; }
      if (![254, 256, 257, 258, 259, 277, 284, 317, 322, 323, 339, 33550, 33922, 34264, 34735, 42113].includes(tag)) continue;
      const v = inline ? new DataView(dir.buffer, dir.byteOffset + vo, sz) : await at(pos, sz);
      if (type === 2) { let s = ''; for (let k = 0; k < cnt; k++) { const c = v.getUint8(k); if (c) s += String.fromCharCode(c); } t[tag] = s; continue; }
      t[tag] = Array.from({ length: cnt }, (_, k) => num(v, k * SIZE[type], type, le));
    }
    off = big ? Number(dir.getBigUint64(pre + n * es, le)) : dir.getUint32(pre + n * es, le);
    const sub = (t[254] || [0])[0];
    if (sub & 4) continue; // Maske
    if (!t[322] || !lists[324]) { if (!first) throw new Error('Datei ist nicht gekachelt'); continue; }
    if (!first) first = { t, ...georef(t, opts) };
    const comp = (t[259] || [1])[0];
    if (!TIFF_COMP.includes(comp)) throw new Error(`TIFF-Kompression ${comp} wird nicht unterstützt`);
    const w = t[256][0], hh = t[257][0], W0 = first.t[256][0], H0 = first.t[257][0];
    const nd = t[42113] != null ? t[42113] : first.t[42113];
    levels.push({
      w, h: hh, tw: t[322][0], th: t[323][0], bits: (t[258] || [8])[0], spp: (t[277] || [1])[0], fmt: (t[339] || [1])[0],
      comp, pred: (t[317] || [1])[0], planar: (t[284] || [1])[0], nodata: nd != null && nd !== '' ? parseFloat(nd) : null,
      dx: (first.dx * W0) / w, dy: (first.dy * H0) / hh, offsets: lists[324], counts: lists[325],
    });
  }
  if (!levels.length) throw new Error('Datei ohne Bild');
  levels.sort((a, b) => b.w - a.w);
  return { url, le, at, x0: first.x0, y1: first.y1, epsg: first.epsg, levels };
}

/** Einträge a … b einer Kachelliste. */
async function slice(cog, list, a, b) {
  const sz = SIZE[list.type];
  const dv = await cog.at(list.pos + a * sz, (b - a + 1) * sz);
  return Array.from({ length: b - a + 1 }, (_, k) => num(dv, k * sz, list.type, cog.le));
}

/**
 * Ausschnitt [x0, y0, x1, y1] (Koordinaten der Datei) mit mindestens der Rasterweite res lesen.
 * ctx: { getRange, pool(items, n, fn), pause(), maxBytes, onBytes(n, gesamt) }.
 * Rückgabe: Raster oder null, wenn der Ausschnitt außerhalb liegt.
 */
export async function readWindow(cog, box, res, ctx) {
  let L = cog.levels[0];
  for (const l of cog.levels) if (l.dx <= res * 1.05) L = l;
  const c0 = Math.max(0, Math.floor((box[0] - cog.x0) / L.dx)), c1 = Math.min(L.w - 1, Math.ceil((box[2] - cog.x0) / L.dx));
  const r0 = Math.max(0, Math.floor((cog.y1 - box[3]) / L.dy)), r1 = Math.min(L.h - 1, Math.ceil((cog.y1 - box[1]) / L.dy));
  if (c1 < c0 || r1 < r0) return null;
  const nx = c1 - c0 + 1, ny = r1 - r0 + 1;
  const across = Math.ceil(L.w / L.tw);
  const tx0 = Math.floor(c0 / L.tw), tx1 = Math.floor(c1 / L.tw), ty0 = Math.floor(r0 / L.th), ty1 = Math.floor(r1 / L.th);
  // Kachelliste: ein Stück vom ersten bis zum letzten Eintrag, wenn es klein ist, sonst je Kachelzeile
  const tiles = [];
  const from = ty0 * across + tx0, to = ty1 * across + tx1;
  if (to - from < 60000) {
    const [o, n] = await Promise.all([slice(cog, L.offsets, from, to), slice(cog, L.counts, from, to)]);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const k = ty * across + tx - from; if (n[k]) tiles.push({ tx, ty, off: o[k], len: n[k] }); }
  } else {
    const rows = [];
    for (let ty = ty0; ty <= ty1; ty++) rows.push(ty);
    await ctx.pool(rows, 6, async (ty) => {
      const [o, n] = await Promise.all([slice(cog, L.offsets, ty * across + tx0, ty * across + tx1), slice(cog, L.counts, ty * across + tx0, ty * across + tx1)]);
      for (let tx = tx0; tx <= tx1; tx++) if (n[tx - tx0]) tiles.push({ tx, ty, off: o[tx - tx0], len: n[tx - tx0] });
    });
  }
  const data = new Float32Array(nx * ny).fill(NaN);
  const grid = { kind: 'grid', epsg: cog.epsg, x0: cog.x0 + c0 * L.dx, y1: cog.y1 - r0 * L.dy, dx: L.dx, dy: L.dy, nx, ny, data };
  if (!tiles.length) return grid;
  // Kacheln, die in der Datei (fast) hintereinander liegen, in einer Anfrage holen
  tiles.sort((a, b) => a.off - b.off);
  const runs = [];
  for (const t of tiles) {
    const l = runs[runs.length - 1];
    if (l && t.off - l.end <= JOIN && t.off + t.len - l.from <= MAX_RUN) { l.tiles.push(t); l.end = Math.max(l.end, t.off + t.len); } else runs.push({ from: t.off, end: t.off + t.len, tiles: [t] });
  }
  const total = runs.reduce((s, r) => s + r.end - r.from, 0);
  if (ctx.maxBytes && total > ctx.maxBytes) throw new Error(`Ausschnitt zu groß (${Math.round(total / 1e6)} MB)`);
  const bps = L.bits / 8, pixBytes = L.planar === 1 ? bps * L.spp : bps;
  const spec = { comp: L.comp, pred: L.pred, bw: L.tw, rows: L.th, pixBytes, le: cog.le, fmt: L.fmt };
  const val = L.fmt === 3 ? (bps === 4 ? (d, o) => d.getFloat32(o, cog.le) : (d, o) => d.getFloat64(o, cog.le))
    : L.fmt === 2 ? (bps === 1 ? (d, o) => d.getInt8(o) : bps === 2 ? (d, o) => d.getInt16(o, cog.le) : (d, o) => d.getInt32(o, cog.le))
      : bps === 1 ? (d, o) => d.getUint8(o) : bps === 2 ? (d, o) => d.getUint16(o, cog.le) : (d, o) => d.getUint32(o, cog.le);
  await ctx.pool(runs, 6, async (r) => {
    const buf = new Uint8Array(await ctx.getRange(cog.url, r.from, r.end - r.from));
    if (ctx.onBytes) ctx.onBytes(buf.length, total);
    let k = 0;
    for (const t of r.tiles) {
      if (ctx.pause && ++k % 12 === 0) await ctx.pause();
      const px = decodeBlock(buf.subarray(t.off - r.from, t.off - r.from + t.len), spec);
      const dv = new DataView(px.buffer, px.byteOffset, px.byteLength);
      const ox = t.tx * L.tw - c0, oy = t.ty * L.th - r0;
      for (let y = Math.max(0, -oy); y < L.th && oy + y < ny; y++) {
        for (let x = Math.max(0, -ox); x < L.tw && ox + x < nx; x++) {
          const v = val(dv, (y * L.tw + x) * pixBytes);
          if (v !== L.nodata && v > -1000 && v < 1e5) data[(oy + y) * nx + ox + x] = v;
        }
      }
    }
  });
  return grid;
}
