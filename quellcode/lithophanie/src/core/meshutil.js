// -*- coding: utf-8 -*-
// meshutil.js – Puffer, Netzprüfung und kleine Helfer für Dreiecksnetze
//
// Ein Netz ist {pos: Float32Array(3n), idx: Uint32Array(3m)}; Dreiecke gegen den
// Uhrzeigersinn von außen gesehen (Normale zeigt nach außen), Einheit mm.

export class Buf {
  constructor(Type, cap = 1024) { this.T = Type; this.a = new Type(cap); this.n = 0; }
  grow(k) {
    if (this.n + k <= this.a.length) return;
    let cap = this.a.length * 2;
    while (cap < this.n + k) cap *= 2;
    const b = new this.T(cap);
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  push1(v) { if (this.n + 1 > this.a.length) this.grow(1); this.a[this.n++] = v; }
  push2(a, b) { if (this.n + 2 > this.a.length) this.grow(2); this.a[this.n++] = a; this.a[this.n++] = b; }
  push3(a, b, c) {
    if (this.n + 3 > this.a.length) this.grow(3);
    const t = this.a; t[this.n++] = a; t[this.n++] = b; t[this.n++] = c;
  }
  out() { return this.a.slice(0, this.n); }
}

/** Mehrere Netze zu einem zusammenfügen (ohne Punkte zu verschmelzen). */
export function concatMeshes(list) {
  let np = 0, ni = 0;
  for (const m of list) { np += m.pos.length; ni += m.idx.length; }
  const pos = new Float32Array(np), idx = new Uint32Array(ni);
  let op = 0, oi = 0;
  for (const m of list) {
    pos.set(m.pos, op);
    const base = op / 3;
    for (let i = 0; i < m.idx.length; i++) idx[oi + i] = m.idx[i] + base;
    op += m.pos.length; oi += m.idx.length;
  }
  return { pos, idx };
}

export function bbox(pos) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

export function volume(mesh) {
  const { pos, idx } = mesh;
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
    const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

/**
 * Prüft ein Netz: jede gerichtete Kante genau einmal und ihr Gegenstück genau einmal
 * (geschlossen, richtig orientiert), Volumen > 0, keine entarteten Dreiecke.
 */
export function checkMesh(mesh, opts = {}) {
  const { pos, idx } = mesh;
  const nv = pos.length / 3, nt = idx.length / 3;
  const res = { verts: nv, tris: nt, open: 0, dup: 0, degenerate: 0, badIndex: 0, volume: 0, minArea: Infinity };
  for (let i = 0; i < idx.length; i++) if (idx[i] >= nv) res.badIndex++;
  if (res.badIndex) return res;
  // Kanten als 2 x Uint32 sortieren (Schlüssel a * nv + b passt nicht immer in 53 Bit) -> Map über BigInt wäre langsam;
  // stattdessen: je Startpunkt die Liste der Endpunkte (CSR).
  const deg = new Uint32Array(nv + 1);
  for (let t = 0; t < idx.length; t += 3) { deg[idx[t]]++; deg[idx[t + 1]]++; deg[idx[t + 2]]++; }
  const start = new Uint32Array(nv + 1);
  for (let i = 0; i < nv; i++) start[i + 1] = start[i] + deg[i];
  const fill = start.slice(0, nv);
  const ends = new Uint32Array(idx.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    ends[fill[a]++] = b; ends[fill[b]++] = c; ends[fill[c]++] = a;
  }
  const has = (a, b) => { let n = 0; for (let k = start[a]; k < start[a + 1]; k++) if (ends[k] === b) n++; return n; };
  for (let a = 0; a < nv; a++) {
    for (let k = start[a]; k < start[a + 1]; k++) {
      const b = ends[k];
      if (has(a, b) > 1) res.dup++;
      if (has(b, a) !== 1) res.open++;
    }
  }
  const minArea = opts.minArea ?? 1e-10;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (area < res.minArea) res.minArea = area;
    if (area < minArea) res.degenerate++;
  }
  res.volume = volume(mesh);
  res.ok = res.open === 0 && res.dup === 0 && res.badIndex === 0 && res.volume > 0;
  return res;
}

/** Netz mit 4x4-Matrix (spaltenweise, wie three.js) transformieren. */
export function transformMesh(mesh, m) {
  const p = mesh.pos, out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  // Spiegelungen (Determinante < 0) drehen die Orientierung um
  const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
  let idx = mesh.idx;
  if (det < 0) {
    idx = mesh.idx.slice();
    for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }
  return { ...mesh, pos: out, idx };
}

export const M = {
  identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  translate: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  rotX180: () => [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
  rotZ: (deg) => {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  },
  mul: (a, b) => {
    const r = new Array(16).fill(0);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      r[i * 4 + j] = s;
    }
    return r;
  },
};

/** Bringt ein Netz auf z_min = 0 (Druckplatte). */
export function dropToBed(mesh) {
  const b = bbox(mesh.pos);
  return transformMesh(mesh, M.translate(0, 0, -b[2]));
}
