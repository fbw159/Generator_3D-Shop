// wellen.js – Wellen auf größeren Wasserflächen (seit 24.12.2026, Wunsch Lennart: „etwas Struktur rein“). Lange, gebogene Kämme
// quer zum Wind, die auslaufen und neu ansetzen, vom Tal bis zum Kamm 0,4 mm – im Druck zwei Schichten, die man sieht und fühlt.
// Am Ufer ist das Wasser ruhig, kleine Seen bleiben glatt.
// Das Muster hängt nur vom Ort auf der Karte ab, nicht vom Raster: Bei mehreren Karten nebeneinander läuft es über die Fugen.
// Ohne Geometriekern. Alte Aufträge (dem.look unter LOOK_WAVES) behalten glattes Wasser.
import { components } from './raster.js';

export const LOOK_WAVES = 3; // dem.look: ab dieser Regel gehören Wellen dazu (engine.js, ensureDem)
export const WELLEN = {
  UP: 0.2, DOWN: 0.2, // mm über und unter dem Wasserspiegel: je eine Schicht
  MIN_AREA: 400, MIN_WIDE: 8, // mm², mm: nur so große und so breite Wasserflächen
  CALM: 0.7, SHORE: 1.8, // mm: so weit vom Ufer ist es ganz ruhig, so weit steigen die Wellen dann an
  LENGTH: 7, // mm von Kamm zu Kamm
  SPECK: 2.5, // mm²: kleinere Flecken und Löcher einer Schicht entfallen
};

/** Zufallswert −1 … 1 zu einem Gitterpunkt – hängt nur vom Ort ab. */
function hash(i, j, seed) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return ((h >>> 0) / 2147483648) - 1;
}
const s5 = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function noise(x, y, seed) {
  const i = Math.floor(x), j = Math.floor(y), u = s5(x - i), v = s5(y - j);
  return (hash(i, j, seed) * (1 - u) + hash(i + 1, j, seed) * u) * (1 - v) + (hash(i, j + 1, seed) * (1 - u) + hash(i + 1, j + 1, seed) * u) * v;
}

const DIR = (28 * Math.PI) / 180, DX = Math.cos(DIR), DY = Math.sin(DIR);
/** Wellenhöhe 0 (Tal) … 1 (Kamm) am Ort x, y (mm). */
export function swell(x, y) {
  const u = x * DX + y * DY, v = -x * DY + y * DX;
  const a = u + 5.5 * noise(x / 42, y / 42, 1) + 1.6 * noise(x / 15, y / 15, 2); // Kämme biegen sich
  const h = Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * a) / WELLEN.LENGTH), 1.25);
  const e = 0.62 + 0.9 * noise(u / 15 + 0.4 * noise(x / 20, y / 20, 7), v / 26, 3); // und laufen aus
  return Math.max(0, Math.min(1, h * Math.max(0.12, Math.min(1.15, e + 0.25))));
}

/** Abstand (mm) jedes Knotens der Maske on zum nächsten Knoten außerhalb (exakt, Felzenszwalb). Der Rand des Rasters zählt nicht. */
export function distance(on, nx, ny, c) {
  const INF = 1e12, D = new Float64Array(nx * ny);
  for (let q = 0; q < D.length; q++) D[q] = on[q] ? INF : 0;
  const n = Math.max(nx, ny), f = new Float64Array(n), r = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (len) => {
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; r[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) f[j] = D[j * nx + i]; pass(ny); for (let j = 0; j < ny; j++) D[j * nx + i] = r[j]; }
  for (let j = 0; j < ny; j++) { const o = j * nx; for (let i = 0; i < nx; i++) f[i] = D[o + i]; pass(nx); for (let i = 0; i < nx; i++) D[o + i] = r[i]; }
  for (let q = 0; q < D.length; q++) D[q] = Math.min(1e6, Math.sqrt(D[q])) * c;
  return D;
}

/**
 * Wellen je Knoten (mm, −DOWN … +UP). water: Kennzahl der Wasserfläche je Knoten (0: keine; jede ebene Fläche eine eigene),
 * show: Knoten auf der Karte (zum Messen). Rückgabe: { h: Float32Array, on: Set der Kennzahlen mit Wellen } oder null.
 */
export function waveField(g, water, show) {
  const { nx, ny, c } = g, N = nx * ny, W = WELLEN;
  const wet = Uint8Array.from(water, (v) => (v ? 1 : 0)), D = distance(wet, nx, ny, c);
  // zusammenhängende Flächen messen: groß genug und breit genug? (Ein Fjord zählt nicht, das Meer davor schon.)
  const A = components(wet, nx, ny, false), area = new Float64Array(A.list.length), wide = new Float64Array(A.list.length);
  for (let q = 0; q < N; q++) { const id = A.comp[q]; if (id >= 0 && show[q]) { area[id]++; if (D[q] > wide[id]) wide[id] = D[q]; } }
  const ok = A.list.map((_, id) => area[id] * c * c >= W.MIN_AREA && 2 * wide[id] >= W.MIN_WIDE);
  if (!ok.some(Boolean)) return null;
  const h = new Float32Array(N), on = new Set(), live = new Uint8Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i;
    if (!wet[q] || !ok[A.comp[q]]) continue;
    live[q] = 1; on.add(water[q]);
    const e = Math.max(0, Math.min(1, (D[q] - W.CALM) / W.SHORE));
    if (e > 0) h[q] = e * ((W.UP + W.DOWN) * swell(g.x0 + i * c, g.y0 + j * c) - W.DOWN);
  }
  // Winzige Flecken und Löcher je Schicht wegräumen: Der Slicer schneidet in Schichtmitte, also bei ±0,1 mm
  const min = W.SPECK / (c * c), m = new Uint8Array(N);
  for (const t of [-0.1, 0.1]) for (const up of [true, false]) {
    for (let q = 0; q < N; q++) m[q] = live[q] && (up ? h[q] >= t : h[q] < t) ? 1 : 0;
    const B = components(m, nx, ny, up);
    for (let q = 0; q < N; q++) { const id = B.comp[q]; if (id >= 0 && B.list[id].n < min) h[q] = up ? t - 0.02 : t + 0.02; }
  }
  return { h, on };
}
