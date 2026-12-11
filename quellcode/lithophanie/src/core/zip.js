// -*- coding: utf-8 -*-
// zip.js – kleiner ZIP-Schreiber (Deflate über CompressionStream, sonst unkomprimiert)
// Wird für die 3MF-Projektdatei und das STL-Paket gebraucht. Keine ZIP64-Erweiterung
// (Einträge bis 4 GB, das reicht für Lithophanien weit).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32Update(crc, bytes) {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();
const hasDeflate = () => typeof CompressionStream !== 'undefined';

function concat(chunks, total) {
  if (total === undefined) total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Komprimiert eine Folge von Strings/Uint8Arrays (auch Generator) zu deflate-raw. */
async function packEntry(source, compress) {
  let crc = 0, size = 0;
  if (!compress || !hasDeflate()) {
    const parts = [];
    for (const ch of source) {
      const b = typeof ch === 'string' ? enc.encode(ch) : ch;
      crc = crc32Update(crc, b); size += b.length; parts.push(b);
    }
    return { data: concat(parts, size), crc, size, method: 0 };
  }
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();
  const out = [];
  let outLen = 0;
  const pump = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      out.push(value); outLen += value.length;
    }
  })();
  for (const ch of source) {
    const b = typeof ch === 'string' ? enc.encode(ch) : ch;
    crc = crc32Update(crc, b); size += b.length;
    await writer.write(b);
  }
  await writer.close();
  await pump;
  return { data: concat(out, outLen), crc, size, method: 8 };
}

export class ZipWriter {
  constructor() { this.entries = []; }

  /** source: Uint8Array, String oder iterierbare Folge davon */
  async add(name, source, compress = true) {
    const seq = (typeof source === 'string' || source instanceof Uint8Array) ? [source] : source;
    const e = await packEntry(seq, compress);
    this.entries.push({ name, ...e });
  }

  /** Fertige ZIP-Datei als Uint8Array */
  finish() {
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const e of this.entries) {
      const nameB = enc.encode(e.name);
      const flags = /[^\x20-\x7e]/.test(e.name) ? 0x0800 : 0;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, flags, true);
      lh.setUint16(8, e.method, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, e.crc, true); lh.setUint32(18, e.data.length, true); lh.setUint32(22, e.size, true);
      lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lh.buffer), nameB, e.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, flags, true); ch.setUint16(10, e.method, true); ch.setUint16(12, dosTime, true);
      ch.setUint16(14, dosDate, true); ch.setUint32(16, e.crc, true); ch.setUint32(20, e.data.length, true);
      ch.setUint32(24, e.size, true); ch.setUint16(28, nameB.length, true); ch.setUint16(30, 0, true);
      ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nameB);
      offset += 30 + nameB.length + e.data.length;
    }
    const cdSize = central.reduce((s, c) => s + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
    end.setUint16(8, this.entries.length, true); end.setUint16(10, this.entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
    return concat([...chunks, ...central, new Uint8Array(end.buffer)]);
  }
}
