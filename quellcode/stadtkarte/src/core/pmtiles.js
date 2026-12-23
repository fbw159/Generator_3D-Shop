// pmtiles.js – einzelne Kacheln aus einem PMTiles-Archiv lesen (Version 3, seit 3.2).
//
// Ein PMTiles-Archiv ist eine große Datei mit allen Kacheln; der Server liefert daraus Teilstücke
// (HTTP-Range). Aufbau: 127 Byte Kopf, Wurzelverzeichnis, weitere Verzeichnisse, Kacheln. Die Kacheln sind
// nach ihrer Lage auf einer Hilbert-Kurve nummeriert. Beschreibung: github.com/protomaps/PMTiles.
import { gunzipSync } from 'fflate';

/** Nummer einer Kachel: alle gröberen Zoomstufen, dann die Stelle auf der Hilbert-Kurve. */
export function tileId(z, x, y) {
  let id = 0;
  for (let t = 0; t < z; t++) id += 4 ** t;
  let d = 0;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = Math.floor(x / s) % 2, ry = Math.floor(y / s) % 2;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      x %= s; y %= s;
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      [x, y] = [y, x];
    }
  }
  return id + d;
}

/** Verzeichnis (Zahlen variabler Länge): [{ id, run, len, off }] aufsteigend nach id. */
export function parseDirectory(b) {
  let p = 0;
  const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return r; };
  const n = v(), e = [];
  let id = 0;
  for (let i = 0; i < n; i++) { id += v(); e.push({ id, run: 0, len: 0, off: 0 }); }
  for (let i = 0; i < n; i++) e[i].run = v();
  for (let i = 0; i < n; i++) e[i].len = v();
  for (let i = 0; i < n; i++) { const o = v(); e[i].off = o === 0 && i > 0 ? e[i - 1].off + e[i - 1].len : o - 1; }
  return e;
}

export class PMTiles {
  /** getRange(url, von, länge) -> ArrayBuffer */
  constructor(url, getRange) {
    this.url = url;
    this.getRange = getRange;
    this.dirs = new Map();
    this.contents = new Map();
    this.head = null;
  }

  async bytes(from, len) { return new Uint8Array(await this.getRange(this.url, from, len)); }

  async header() {
    if (!this.head) {
      this.head = (async () => {
        const b = await this.bytes(0, 16384);
        if (String.fromCharCode(...b.subarray(0, 7)) !== 'PMTiles' || b[7] !== 3) throw new Error('kein PMTiles-Archiv (Version 3)');
        const dv = new DataView(b.buffer, b.byteOffset), q = (o) => Number(dv.getBigUint64(o, true));
        return { first: b, root: [q(8), q(16)], leaves: q(40), data: q(56), dirZip: b[97], tileZip: b[98], minZoom: b[100], maxZoom: b[101] };
      })();
      this.head.catch(() => { this.head = null; });
    }
    return this.head;
  }

  async directory(off, len) {
    const H = await this.header();
    if (!this.dirs.has(off)) {
      const p = (async () => {
        const raw = off + len <= H.first.length ? H.first.subarray(off, off + len) : await this.bytes(off, len);
        return parseDirectory(H.dirZip === 2 ? gunzipSync(raw) : raw);
      })();
      p.catch(() => this.dirs.delete(off));
      this.dirs.set(off, p);
    }
    return this.dirs.get(off);
  }

  /** Inhalt ab off. Gleiche Kacheln stehen nur einmal im Archiv – sie werden auch nur einmal geholt. */
  content(off, len, zip) {
    if (!this.contents.has(off)) {
      const p = this.bytes(off, len).then((b) => (zip === 2 ? gunzipSync(b) : b));
      p.catch(() => this.contents.delete(off));
      this.contents.set(off, p);
    }
    return this.contents.get(off);
  }

  /** Inhalt einer Kachel (Bytes, nicht verändern) oder null, wenn es sie nicht gibt. */
  async tile(z, x, y) {
    const H = await this.header();
    const id = tileId(z, x, y);
    let [off, len] = H.root;
    for (let depth = 0; depth < 4; depth++) {
      const e = await this.directory(off, len);
      let lo = 0, hi = e.length - 1, f = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (e[m].id <= id) { f = m; lo = m + 1; } else hi = m - 1; }
      if (f < 0) return null;
      const E = e[f];
      if (E.run === 0) { off = H.leaves + E.off; len = E.len; continue; } // weiter im Unterverzeichnis
      if (id >= E.id + E.run) return null;
      return this.content(H.data + E.off, E.len, H.tileZip);
    }
    return null;
  }
}
