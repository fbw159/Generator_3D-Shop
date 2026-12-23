// hausform.js – Häuser aus OpenStreetMap mit dem Laserscan vermessen (seit 3.2).
//
// Eingabe: Grundrisse aus OpenStreetMap (Kartenkoordinaten in mm) und die Oberflächenmodelle aus
// oberflaeche.js. Für jedes Haus wird aus den Höhen innerhalb des Grundrisses bestimmt:
//   flach      – eine Höhe (Median; Technikaufbauten und Bäume am Rand stören ihn nicht)
//   gabled     – Satteldach mit gemessener Traufe und gemessenem First, längs oder quer
//   hipped     – Walm- oder Zeltdach, ebenso
//   ebenen     – beliebiger Grundriss mit mehreren Dachflächen: Ebenen aus dem Laserscan, das Dach ist ihre
//                untere Hülle (schiefe Sattel- und Walmdächer, Mansarddächer, Pultdächer) – so genau wie LoD2
//   stufen     – alles Übrige (Türme, Anbauten verschiedener Höhe, verwinkelte Dächer): Das Dach folgt direkt
//                dem Laserscan, in Stufen von einer Druckschicht (0,2 mm). Mehr kann der Drucker nicht zeigen.
// Häuser ohne brauchbare Messung (Neubau nach der Befliegung, unter Bäumen) bleiben wie bisher bei der
// Höhe aus OpenStreetMap.
//
// Ablauf: surfaceField legt die Raster in ein gemeinsames Raster in Kartenkoordinaten, findShift gleicht
// einen Versatz zwischen Grundrissen und Laserscan aus (Luftbild-Abzeichnung, Datumsübergang),
// measureHouses vermisst die Häuser. buildings.js baut daraus die Körper.
import { projector } from './geodesy.js';
import { isoRings } from './terrain.js';
import { mabr, ROOF_MIN_MM } from './buildings.js';
import { LAYER } from './geo.js';
import { heightRule, heightScale, toMM, toM } from './hoehe.js';

const LOW = 1.8; // m: niedriger ist dort (noch) kein Haus
// Passt das Raster zur Karte? Verglichen wird die mittlere Höhe in den Grundrissen mit der rundherum:
// fit = 1 − außen / innen. Richtig liegende Raster kommen auf 0,47–0,69 (sieben Städte, 22.12.2026), solche mit
// falschem Maßstab auf 0,01–0,16.
export const MIN_FIT = 0.25;
// Größere Gebäude lassen sich nie mit wenigen Ebenen beschreiben (0 von 104 in Prag und Bozen)
const PLANES_MAX_M2 = 2000;

// ---------------------------------------------------------------------------
// Raster in Kartenkoordinaten
// ---------------------------------------------------------------------------
/** Bilinear mit Lücken: fehlende Nachbarn zählen nicht mit; ohne genügend Gewicht NaN. */
function sample(g, x, y, nearest) {
  if (x < -0.5 || y < -0.5 || x > g.nx - 0.5 || y > g.ny - 0.5) return NaN;
  if (nearest) return g.data[Math.min(g.ny - 1, Math.max(0, Math.round(y))) * g.nx + Math.min(g.nx - 1, Math.max(0, Math.round(x)))];
  const i = Math.min(g.nx - 2, Math.max(0, Math.floor(x))), j = Math.min(g.ny - 2, Math.max(0, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - i)), fy = Math.min(1, Math.max(0, y - j)), q = j * g.nx + i;
  const a = g.data[q], b = g.data[q + 1], c = g.data[q + g.nx], d = g.data[q + g.nx + 1];
  const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
  let s = 0, w = 0;
  if (a === a) { s += a * wa; w += wa; }
  if (b === b) { s += b * wb; w += wb; }
  if (c === c) { s += c * wc; w += wc; }
  if (d === d) { s += d * wd; w += wd; }
  return w > 0.25 ? s / w : NaN;
}

/**
 * Oberflächenmodelle in ein Raster in Kartenkoordinaten umrechnen. box: [x0, y0, x1, y1] in mm.
 * Rückgabe: { x0, y0, c (mm), cM (m), nx, ny, z (Oberfläche), g (Boden), src (Ebene je Zelle, 255 = keine),
 *             layers, di, dj (Versatz in Zellen) }. Zeile 0 liegt unten (y nach oben).
 */
export function surfaceField(surf, proj, box) {
  const scale = proj.scale;
  // feiner als 0,1 mm auf der Karte zeigt es kein Druck
  const cM = Math.max(0.5, Math.min(...surf.layers.map((l) => l.cell)), 0.1 / scale, Math.max(box[2] - box[0], box[3] - box[1]) / scale / 2400);
  const c = cM * scale;
  const nx = Math.ceil((box[2] - box[0]) / c), ny = Math.ceil((box[3] - box[1]) / c);
  const z = new Float32Array(nx * ny).fill(NaN), g = new Float32Array(nx * ny), src = new Uint8Array(nx * ny).fill(255);
  const K = 32; // Stützstellen der Projektion; dazwischen ist sie auf wenige Millimeter linear
  const mx = Math.ceil(nx / K) + 1, my = Math.ceil(ny / K) + 1;
  const lattice = (grid) => {
    const fwd = projector(grid.epsg);
    if (!fwd) throw new Error('Unbekanntes Koordinatensystem EPSG:' + grid.epsg);
    const X = new Float64Array(mx * my), Y = new Float64Array(mx * my);
    for (let b = 0; b < my; b++) for (let a = 0; a < mx; a++) {
      const [la, lo] = proj.toLatLon(box[0] + (a * K + 0.5) * c, box[1] + (b * K + 0.5) * c);
      const [E, N] = fwd(la, lo);
      X[b * mx + a] = (E - grid.x0) / grid.dx - 0.5; Y[b * mx + a] = (grid.y1 - N) / grid.dy - 0.5;
    }
    return (i, j) => {
      const a = Math.floor(i / K), b = Math.floor(j / K), u = i / K - a, v = j / K - b, q = b * mx + a;
      const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
      return [X[q] * w0 + X[q + 1] * w1 + X[q + mx] * w2 + X[q + mx + 1] * w3, Y[q] * w0 + Y[q + 1] * w1 + Y[q + mx] * w2 + Y[q + mx + 1] * w3];
    };
  };
  surf.layers.forEach((l, k) => {
    const at = lattice(l.dsm), bt = l.dtm ? lattice(l.dtm) : null;
    const coarse = l.cell > cM * 1.5; // grobes Raster: nicht zwischen Dach und Boden mitteln
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (src[q] !== 255) continue;
      const p = at(i, j), h = sample(l.dsm, p[0], p[1], coarse);
      if (h !== h) continue;
      let b = 0;
      if (bt) { const r = bt(i, j); b = sample(l.dtm, r[0], r[1], false); if (b !== b) continue; }
      z[q] = h; g[q] = b; src[q] = k;
    }
  });
  return { x0: box[0], y0: box[1], c, cM, nx, ny, z, g, src, layers: surf.layers, di: 0, dj: 0 };
}

/** Zellen im Grundriss (gerade/ungerade Regel): fn(i, j). rings in mm. */
function cellsIn(F, rings, fn) {
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const j0 = Math.max(0, Math.ceil((y0 - F.y0) / F.c - 0.5)), j1 = Math.min(F.ny - 1, Math.floor((y1 - F.y0) / F.c - 0.5));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const y = F.y0 + (j + 0.5) * F.c;
    xs.length = 0;
    for (const r of rings) for (let i = 0, n = r.length, k = n - 1; i < n; k = i++) {
      const a = r[i], b = r[k];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil((xs[q] - F.x0) / F.c - 0.5)), i1 = Math.min(F.nx - 1, Math.floor((xs[q + 1] - F.x0) / F.c - 0.5));
      for (let i = i0; i <= i1; i++) fn(i, j);
    }
  }
}

/** Abstand eines Punktes vom Rand (mm). */
function edgeDist(rings, x, y) {
  let m = Infinity;
  for (const r of rings) for (let i = 0, n = r.length, k = n - 1; i < n; k = i++) {
    const a = r[k], b = r[i], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    let t = L ? ((x - a[0]) * dx + (y - a[1]) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const u = x - a[0] - t * dx, v = y - a[1] - t * dy, d = u * u + v * v;
    if (d < m) m = d;
  }
  return Math.sqrt(m);
}

const ringsOf = (b) => b.outer.concat(b.inner);

/**
 * Versatz zwischen Grundrissen und Laserscan suchen: Bei richtiger Lage sind die Höhen in den Grundrissen
 * am größten und rundherum am kleinsten. Trägt den Versatz in F ein (di, dj in Zellen) und gibt ihn zurück.
 */
export function findShift(list, F, maxM = 2.5) {
  const { nx, ny, z, g } = F;
  const m = new Uint8Array(nx * ny); // 1 = Haus
  let n = 0;
  for (const b of list) if (b.areaM2 >= 40) { cellsIn(F, ringsOf(b), (i, j) => { m[j * nx + i] = 1; }); n++; }
  if (n < 5) return { dx: 0, dy: 0, gain: 0 };
  const R = Math.max(1, Math.round(maxM / F.cM));
  const inn = [], out = [], far = Math.max(2, Math.round(3 / F.cM));
  const pad = R + far + 1;
  for (let j = pad; j < ny - pad; j++) for (let i = pad; i < nx - pad; i++) {
    const q = j * nx + i;
    if (m[q]) { if (m[q - 1] && m[q + 1] && m[q - nx] && m[q + nx]) inn.push(q); } else if (!m[q - 1] && !m[q + 1] && !m[q - nx] && !m[q + nx] && (m[q - far] || m[q + far] || m[q - far * nx] || m[q + far * nx])) out.push(q);
  }
  const thin = (a) => { const s = Math.max(1, Math.floor(a.length / 40000)); return s === 1 ? a : a.filter((_, k) => k % s === 0); };
  const A = thin(inn), B = thin(out);
  if (A.length < 200 || B.length < 200) return { dx: 0, dy: 0, gain: 0 };
  const mean = (a, o) => { let s = 0, k = 0; for (const q of a) { const h = z[q + o] - g[q + o]; if (h === h) { s += h < 0 ? 0 : h > 6 ? 6 : h; k++; } } return k ? s / k : 0; };
  const score = (di, dj) => mean(A, dj * nx + di) - mean(B, dj * nx + di);
  const s0 = score(0, 0);
  let best = { di: 0, dj: 0, s: s0 };
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const s = score(di, dj); if (s > best.s) best = { di, dj, s }; }
  // nur bei klarem Gewinn verschieben
  if (best.s - s0 < Math.max(0.05, 0.02 * s0)) best = { di: 0, dj: 0, s: s0 };
  F.di = best.di; F.dj = best.dj;
  const inside = mean(A, best.dj * nx + best.di);
  return { dx: best.di * F.cM, dy: best.dj * F.cM, gain: best.s - s0, contrast: best.s, fit: inside > 0 ? best.s / inside : 0 };
}

// ---------------------------------------------------------------------------
// Ein Haus vermessen
// ---------------------------------------------------------------------------
const quant = (s, f) => s[Math.min(s.length - 1, Math.max(0, Math.floor(f * s.length)))];

/** Gerade h = a + b·x robust anpassen (gewichtete kleinste Quadrate, Ausreißer verlieren Gewicht). */
function robustLine(x, h) {
  const n = h.length;
  let a = 0, b = 0;
  const w = new Float64Array(n).fill(1);
  for (let it = 0; it < 8; it++) {
    let sw = 0, sx = 0, sh = 0;
    for (let i = 0; i < n; i++) { sw += w[i]; sx += w[i] * x[i]; sh += w[i] * h[i]; }
    const mx = sx / sw, mh = sh / sw;
    let sxx = 0, sxh = 0;
    for (let i = 0; i < n; i++) { const u = x[i] - mx; sxx += w[i] * u * u; sxh += w[i] * u * (h[i] - mh); }
    b = sxx > 1e-9 ? sxh / sxx : 0;
    a = mh - b * mx;
    for (let i = 0; i < n; i++) { const r = Math.abs(h[i] - a - b * x[i]); w[i] = r < 0.3 ? 1 : (0.3 / r) * (r > 2 ? 0.3 : 1); }
  }
  const res = new Float64Array(n);
  for (let i = 0; i < n; i++) res[i] = Math.abs(h[i] - a - b * x[i]);
  const s = Float64Array.from(res).sort();
  // Güte: mittlere Abweichung der besten 80 %
  const k = Math.max(1, Math.floor(0.8 * n));
  let m = 0;
  for (let i = 0; i < k; i++) m += s[i];
  return { a, b, fit: m / k, res };
}

const share = (res, lim) => { let n = 0; for (let i = 0; i < res.length; i++) if (res[i] > lim) n++; return n / res.length; };

/**
 * Häuser vermessen. list: Gebäude aus extractFeatures (mm), F: surfaceField; opt: { scale, vz (mm je m),
 * bldMin, bldMax, minF, roofs, rule (Höhenregel aus hoehe.js, sonst gilt bldMax) }.
 * Trägt je Haus ein: laser = true, h, src, est und mess = { type, eave, ridge, turn } bzw. { type: 'ebenen', planes, top }, { type: 'stufen', kE, regions } oder { type: 'flat' } (mess fehlt, wenn nur die Höhe brauchbar
 * ist); unvermessene Häuser bleiben unverändert.
 * Rückgabe: Zählung.
 */
export function measureHouses(list, F, opt) {
  const st = { houses: 0, measured: 0, flat: 0, gabled: 0, hipped: 0, planes: 0, steps: 0, heights: 0, low: 0, trees: 0, nodata: 0, tagged: 0, layers: F.layers.map(() => 0) };
  for (const b of list) {
    st.houses++;
    const r = measureOne(b, F, opt);
    if (r.why) {
      st[r.why]++;
      // Schuppen unter Bäumen: nicht die allgemeine Annahme für „Gebäude“ (10 m) nehmen
      if (r.why === 'trees' && r.small && b.src === 'default') b.h = Math.min(b.h, 4);
      continue;
    }
    st.measured++;
    st.layers[r.layer]++;
    b.laser = true;
    b.src = 'height'; b.est = false; b.wall = null;
    b.h = r.h;
    if (r.type === 'height') { st.heights++; continue; }
    b.mess = r;
    st[r.type === 'stufen' ? 'steps' : r.type === 'ebenen' ? 'planes' : r.type]++;
  }
  return st;
}

function measureOne(b, F, opt) {
  const { nx, z, g, src, cM } = F, sc = opt.scale;
  const rings = ringsOf(b);
  const cells = [];
  let ground = [], lay = 255, miss = 0;
  cellsIn(F, rings, (i, j) => {
    const ii = i + F.di, jj = j + F.dj;
    if (ii < 0 || jj < 0 || ii >= nx || jj >= F.ny) { miss++; return; }
    const q = jj * nx + ii;
    if (src[q] === 255) { miss++; return; }
    if (lay === 255) lay = src[q];
    cells.push([i, j, z[q]]);
    ground.push(g[q]);
  });
  if (cells.length < 2 || miss > 0.4 * (cells.length + miss)) return { why: 'nodata' };
  ground.sort((p, q) => p - q);
  const base = quant(ground, 0.5);
  const box = mabr(b.outer.length === 1 ? b.outer[0] : b.outer.flat());
  if (!box) return { why: 'nodata' };
  const shortM = box.short / sc, longM = box.long / sc, areaM2 = b.areaM2;
  // Randstreifen auslassen: Dort mischen sich Dach und Boden, und Grundrisse sind selten metergenau
  const inset = Math.min(1.0, Math.max(0.3, 0.22 * shortM));
  const X = (i) => F.x0 + (i + 0.5) * F.c, Y = (j) => F.y0 + (j + 0.5) * F.c;
  for (const c of cells) { c[2] -= base; c[3] = edgeDist(rings, X(c[0]), Y(c[1])) / sc; }
  let core = cells.filter((c) => c[3] >= inset);
  if (core.length < Math.min(4, cells.length)) core = cells.slice().sort((p, q) => q[3] - p[3]).slice(0, Math.max(2, Math.ceil(cells.length / 2)));
  const hs = core.map((c) => c[2]).sort((p, q) => p - q);
  const p50 = quant(hs, 0.5), p90 = quant(hs, 0.9);
  const layer = F.layers[lay];

  // grobes Raster oder eine Zahl je Haus: nur die Höhe
  if (layer.heightsOnly) {
    if (b.src === 'height') return { why: 'tagged' }; // in OSM steht schon eine genaue Höhe
    const v = layer.cell > 3 ? quant(hs, 0.8) : p50;
    if (v < LOW || (layer.cell > 3 && areaM2 < 1.5 * layer.cell * layer.cell)) return { why: 'low' };
    return { type: 'height', h: v, layer: lay };
  }
  if (p50 < LOW) return { why: 'low' };

  // Bäume: raue Oberfläche. Dächer sind eben, auch schräge (Zelle gegen Mittel ihrer Nachbarn)
  const at = new Map();
  for (const c of core) at.set(c[1] * nx + c[0], c[2]);
  const rough = [];
  for (const c of core) {
    const q = c[1] * nx + c[0], l = at.get(q - 1), r = at.get(q + 1), u = at.get(q - nx), d = at.get(q + nx);
    if (l !== undefined && r !== undefined && u !== undefined && d !== undefined) { c[4] = Math.max(Math.abs(c[2] - (l + r) / 2), Math.abs(c[2] - (u + d) / 2)); rough.push(c[4]); }
  }
  rough.sort((p, q) => p - q);
  const small = areaM2 < 60;
  // unruhig und höher als ein Schuppen, oder ein Schuppen „so hoch wie ein Haus“ ohne ebenes Dach: Baumkrone
  if (rough.length >= 4 && p50 > 5 && quant(rough, 0.5) > (small ? 0.8 : 1.2)) return { why: 'trees', small };
  if (small && p50 > 9 && quant(hs, 0.85) - quant(hs, 0.15) > 2.5 && !TALL.test(b.kind)) return { why: 'trees', small };

  const vz = opt.vz, layers = (m) => (m * vz) / LAYER; // Höhe in Druckschichten
  const flat = { type: 'flat', h: p50, layer: lay };
  if (opt.roofs === 'off' || box.short < ROOF_MIN_MM) return flat;

  // ---- einfache Formen: Grundriss fast ein Rechteck ----
  const solid = !b.inner.length && b.outer.length === 1;
  const rect = areaM2 / Math.max(1e-6, shortM * longM);
  const big = areaM2 * sc * sc; // mm² im Modell
  // für große Häuser reicht dabei eine gleichmäßige Auswahl von rund 600 Zellen
  const thin = Math.floor(core.length / 600), pick = thin < 2 ? core : core.filter((c) => (c[0] + 3 * c[1]) % thin === 0);
  const n = pick.length;
  const h = new Float64Array(n), U = new Float64Array(n), V = new Float64Array(n);
  pick.forEach((c, k) => {
    const x = X(c[0]) - box.cx, y = Y(c[1]) - box.cy;
    h[k] = c[2]; U[k] = (x * box.ax + y * box.ay) / sc; V[k] = (-x * box.ay + y * box.ax) / sc;
  });
  const f0 = robustLine(new Float64Array(n), h); // eben
  let best = null;
  if (solid && rect >= 0.78 && n >= 6) {
    const hw = shortM / 2, hl = longM / 2;
    const cand = [];
    for (const o of [0, -0.12, 0.12, -0.24, 0.24]) {
      cand.push({ type: 'gabled', turn: false, half: hw, m: robustLine(V.map((v) => -Math.abs(v - o * hw)), h) });
      cand.push({ type: 'gabled', turn: true, half: hl, m: robustLine(U.map((u) => -Math.abs(u - o * hl)), h) });
    }
    cand.push({ type: 'hipped', turn: false, half: hw, m: robustLine(V.map((v, k) => Math.min(hw - Math.abs(v), hl - Math.abs(U[k])) - hw), h) });
    for (const q of cand) {
      if (q.m.b < 0.14 || q.m.b > 2.8 || q.m.b * q.half < 1.0) continue;
      // First längs ist der Normalfall: Die anderen Formen müssen klar besser passen
      const s = q.m.fit * (q.type === 'gabled' && !q.turn ? 1 : 1.06);
      if (!best || s < best.s) best = { ...q, s };
    }
    if (best && !(best.m.fit < 0.75 * f0.fit && f0.fit - best.m.fit > 0.12)) best = null;
  }
  // Passt die einfache Form? Gemessen an dem, was der Druck zeigt (eine Schicht = layerM Meter). Teile, die
  // deutlich herausfallen (Turm, höherer Flügel, Innenhof), dürfen nur einen kleinen Teil ausmachen.
  const layerM = LAYER / vz, house = areaM2 < 250;
  const far = Math.max(1.2, 1.5 * layerM), lim = house ? 0.25 : Math.max(0.05, Math.min(0.15, 25 / areaM2));
  const fits = (m, tol) => m.fit < Math.max(tol, 0.6 * layerM) && share(m.res, far) <= lim;
  const range = quant(hs, 0.95) - quant(hs, 0.05);
  // Stufen lohnen nur, wenn man sie im Druck sieht: anderthalb Schichten Unterschied, Haus nicht winzig
  const canStep = big >= 3 && core.length >= 16 && layers(range) >= 1.5;
  const roof = () => {
    const ridge = Math.min(best.m.a, p90 + 1.5);
    const eave = Math.max(0.3 * ridge, 1.5, best.m.a - best.m.b * best.half);
    return ridge - eave >= 0.8 ? { type: best.type, turn: best.turn, eave, ridge, h: (eave + ridge) / 2, layer: lay } : flat;
  };
  if (!best && fits(f0, 0.3)) return { ...flat, h: f0.a };
  const well = best && fits(best.m, 0.45);
  if (well && best.m.fit < Math.max(0.25, 0.3 * layerM)) return roof(); // genauer geht es nicht
  // Ebenen aus dem Laserscan: wenn sie das Dach deutlich besser treffen als die einfache Form
  const win = canStep ? window(cells, inset) : null;
  if (win) {
    const e = areaM2 <= PLANES_MAX_M2 ? roofPlanes(win, layerM) : null;
    const simpleFit = best ? best.m.fit : f0.fit;
    if (e && e.err < Math.max(0.4, 0.5 * layerM) && e.odd(far) <= Math.max(lim, 0.1) && (e.err < 0.8 * simpleFit || !(best ? well : fits(f0, 0.45)))) {
      // Ebenen in Kartenkoordinaten (mm): h = a·x + b·y + c über dem Boden
      const planes = e.planes.map(([a, d, c]) => { const A = a / F.c, D = d / F.c; return [A, D, c - A * (F.x0 + (win.i0 + 0.5) * F.c) - D * (F.y0 + (win.j0 + 0.5) * F.c)]; });
      return { type: 'ebenen', planes, h: e.mean, top: e.top, layer: lay };
    }
  }
  if (well) return roof();
  // Einfamilienhäuser: lieber die einfache Form als das Rauschen von Bäumen und Gauben nachbilden
  if (house && (best ? best.m : f0).fit < 0.9 && share((best ? best.m : f0).res, 2.0) <= lim) return best ? roof() : { ...flat, h: f0.a };
  if (win) return steps(win, F, opt, lay, b.landmark) || flat;
  return best && best.m.fit < 0.9 ? roof() : flat;
}

const TALL = /tower|chimney|silo|water_tower|church|chapel|minaret|storage_tank|lighthouse/;

/** Höhen eines Hauses als kleines Raster mit zwei Zellen Rand (NaN am Rand und außerhalb), geglättet. */
function window(cells, inset) {
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const c of cells) { if (c[0] < i0) i0 = c[0]; if (c[0] > i1) i1 = c[0]; if (c[1] < j0) j0 = c[1]; if (c[1] > j1) j1 = c[1]; }
  i0 -= 2; j0 -= 2; i1 += 2; j1 += 2;
  const w = i1 - i0 + 1, hh = j1 - j0 + 1, N = w * hh;
  const raw = new Float32Array(N).fill(NaN), inside = new Uint8Array(N);
  for (const c of cells) { const q = (c[1] - j0) * w + c[0] - i0; inside[q] = 1; if (c[3] >= inset) raw[q] = Math.max(0, c[2]); }
  // Einzelne Ausreißer (Antennen, Kronenspitzen) mit dem Median der Nachbarn glätten; Kanten bleiben stehen
  const H = new Float32Array(N).fill(NaN);
  const near = [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1], buf = [];
  for (let q = 0; q < N; q++) {
    if (raw[q] !== raw[q]) continue;
    buf.length = 0;
    for (const d of near) { const v = raw[q + d]; if (v === v) buf.push(v); }
    buf.sort((a, b) => a - b);
    H[q] = buf.length > 2 ? buf[buf.length >> 1] : raw[q];
  }
  return { H, inside, w, hh, i0, j0 };
}

// ---------------------------------------------------------------------------
// Dachflächen als Ebenen
// ---------------------------------------------------------------------------
/** Ebene z = a·x + b·y + c durch Zellen (kleinste Quadrate); x, y in Zellen. */
function planeFit(list, H, w) {
  const n = list.length;
  let mx = 0, my = 0, mz = 0;
  for (const q of list) { const x = q % w; mx += x; my += (q - x) / w; mz += H[q]; }
  mx /= n; my /= n; mz /= n;
  let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0;
  for (const q of list) { const x0 = q % w, x = x0 - mx, y = (q - x0) / w - my, z = H[q] - mz; sxx += x * x; sxy += x * y; syy += y * y; sxz += x * z; syz += y * z; }
  const det = sxx * syy - sxy * sxy;
  if (det < 1e-6 * (sxx + syy + 1) ** 2) return [0, 0, mz];
  const a = (sxz * syy - syz * sxy) / det, b = (syz * sxx - sxz * sxy) / det;
  return [a, b, mz - a * mx - b * my];
}

/**
 * Dachflächen suchen: zusammenhängende Zellen, die auf einer Ebene liegen (von den ebensten aus wachsend),
 * dann die Auswahl, deren untere Hülle die gemessenen Höhen am besten trifft. Rückgabe: { planes, err
 * (mittlere Abweichung in m, je Zelle höchstens 2), odd(grenze) -> Anteil weiter weg, mean, top } oder null.
 */
function roofPlanes({ H, w, hh }, layerM) {
  const N = w * hh, cells = [];
  for (let q = 0; q < N; q++) if (H[q] === H[q]) cells.push(q);
  const n = cells.length;
  if (n < 12) return null;
  const at = (P, q) => { const x = q % w; return P[0] * x + P[1] * ((q - x) / w) + P[2]; };
  const near = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  // örtliche Neigung und Unebenheit je Zelle (3 × 3)
  const A = new Float32Array(N).fill(NaN), B = new Float32Array(N), seeds = [], l = [];
  for (const q of cells) {
    const v = H[q];
    l.length = 0;
    l.push(q);
    for (let k = 0; k < 8; k++) { const p = q + near[k]; if (Math.abs(H[p] - v) < 2) l.push(p); }
    if (l.length < 6) continue;
    const P = planeFit(l, H, w);
    let r = 0;
    for (const p of l) r = Math.max(r, Math.abs(H[p] - at(P, p)));
    A[q] = P[0]; B[q] = P[1];
    if (r <= 0.45) seeds.push([r, q]);
  }
  seeds.sort((a, b) => a[0] - b[0]);
  const lab = new Int32Array(N).fill(-1), faces = [];
  const tol = Math.max(0.35, 0.3 * layerM), minN = Math.max(5, Math.round(0.03 * n));
  for (const [, s] of seeds) {
    if (lab[s] >= 0) continue;
    let P = [A[s], B[s], H[s] - A[s] * (s % w) - B[s] * Math.floor(s / w)];
    const id = faces.length, list = [s];
    lab[s] = id;
    let next = 8;
    for (let k = 0; k < list.length; k++) {
      for (let d = 0; d < 8; d++) {
        const p = list[k] + near[d], h = H[p];
        if (h !== h || lab[p] >= 0) continue;
        const x = p % w, y = (p - x) / w;
        if (Math.abs(h - P[0] * x - P[1] * y - P[2]) > tol) continue;
        if (A[p] === A[p] && Math.hypot(A[p] - P[0], B[p] - P[1]) > 0.45) continue;
        lab[p] = id; list.push(p);
      }
      if (list.length >= next) { P = planeFit(list, H, w); next = list.length * 2; }
    }
    if (list.length < minN) { for (const q of list) lab[q] = -2; faces.push(null); continue; }
    faces.push({ P: planeFit(list, H, w), n: list.length });
  }
  const F = faces.filter(Boolean).sort((a, b) => b.n - a.n).slice(0, 14);
  if (!F.length) return null;
  const z = new Float32Array(n), cx = new Float32Array(n), cy = new Float32Array(n);
  for (let i = 0; i < n; i++) { const q = cells[i], x = q % w; z[i] = H[q]; cx[i] = x; cy[i] = (q - x) / w; }
  const V = F.map(({ P }) => { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = P[0] * cx[i] + P[1] * cy[i] + P[2]; return v; });
  // Auswahl: mit der besten Fläche beginnen, dann immer die nächste, die am meisten bringt
  const err = (env) => { let e = 0; for (let i = 0; i < n; i++) { const r = Math.abs(z[i] - env[i]); e += r > 2 ? 2 : r; } return e / n; };
  const lower = (env, v) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = env[i] < v[i] ? env[i] : v[i]; return o; };
  let env = null, e = Infinity, pick = [];
  for (let round = 0; round < 8; round++) {
    let b = -1, be = e, bv = null;
    for (let k = 0; k < F.length; k++) {
      if (pick.includes(k)) continue;
      const v = env ? lower(env, V[k]) : V[k], c = err(v);
      if (c < be) { be = c; b = k; bv = v; }
    }
    if (b < 0 || (round > 0 && e - be < Math.max(0.02, 0.04 * e))) break;
    pick.push(b); env = bv; e = be;
  }
  // überflüssige wieder weglassen
  for (const k of pick.slice()) {
    if (pick.length < 2) break;
    const rest = pick.filter((x) => x !== k), v = rest.map((x) => V[x]).reduce(lower), c = err(v);
    if (c <= e + 0.01) { pick = rest; env = v; e = c; }
  }
  let mean = 0, top = 0;
  for (let i = 0; i < n; i++) { mean += env[i] / n; top = Math.max(top, env[i]); }
  if (mean < LOW) return null;
  return { planes: pick.map((k) => F[k].P), err: e, mean, top, odd: (lim) => { let c = 0; for (let i = 0; i < n; i++) if (Math.abs(z[i] - env[i]) > lim) c++; return c / n; } };
}

// ---------------------------------------------------------------------------
// Dach in Stufen direkt aus dem Laserscan
// ---------------------------------------------------------------------------
function steps({ H, inside, w, hh, i0, j0 }, F, opt, lay, landmark) {
  const N = w * hh;
  smooth(H, w, hh, F.cM);
  flatten(H, w, hh, F.cM);
  // bis über den Rand fortsetzen: Wände stehen auf dem Grundriss, nicht einen Meter dahinter
  spread(H, w, hh, inside);
  let n = 0;
  const vals = [];
  for (let q = 0; q < N; q++) if (inside[q]) { n++; vals.push(H[q]); }
  vals.sort((a, b) => a - b);
  // höchster Teil, der im Druck noch ein Quadrat von minF ergibt
  const need = Math.max(3, Math.ceil(((opt.minF / F.c) ** 2) * 0.8));
  const top = vals[Math.max(0, vals.length - need)];
  if (!(top > LOW)) return null;
  // sehr hohe Bauten stauchen (wie bei den amtlichen 3D-Gebäuden), sonst fehlte die Spitze: Kirchen vor allem am Turm
  const rule = opt.rule || heightRule({ bldMax: opt.bldMax }, false);
  const k = landmark ? rule.profile(top, opt.vz) : heightScale(rule, top, opt.vz, false);
  const kTop = Math.max(1, Math.round(toMM(k)(top) / LAYER));
  const kMin = Math.max(1, Math.round(opt.bldMin / LAYER));
  const regions = [];
  let kE = kMin, last = -1;
  const soft = 1.2; // m: bis zu diesem Unterschied zur Schwelle wird zwischen den Zellen gerechnet, darüber ist es eine Wand
  const field = new Float32Array(N), tol = Math.max(0.45, 0.07 / F.c); // Kanten auf 0,07 mm genau: feiner druckt es nicht
  for (let kk = kTop; kk >= kMin; kk--) {
    const t = toM(k, (kk - 0.5) * LAYER, top);
    let lo = 0, hi = n; // Zahl der Zellen ab dieser Höhe (vals ist sortiert)
    while (lo < hi) { const m = (lo + hi) >> 1; if (vals[m] >= t) hi = m; else lo = m + 1; }
    const c = n - lo;
    if (c >= 0.985 * n) { kE = kk; break; }
    if (c < 2 || c - last < Math.max(1, 0.004 * n)) continue; // gleiche Fläche wie die Stufe darüber: senkrechte Wand
    last = c;
    for (let q = 0; q < N; q++) { const d = (H[q] - t) / soft; field[q] = d > 1 ? 1 : d < -1 ? -1 : d; }
    const rings = isoRings(field, w, hh, 0)
      .map((r) => simplifyRing(r, tol))
      .filter((r) => r.length >= 3)
      .map((r) => r.map(([x, y]) => [F.x0 + (i0 + x + 0.5) * F.c, F.y0 + (j0 + y + 0.5) * F.c]));
    if (rings.length) regions.push({ k: kk, rings });
  }
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  if (!regions.length) return { type: 'flat', h: mean, layer: lay };
  return { type: 'stufen', kE, regions, h: mean, top, layer: lay };
}

/** Rauschen auf den Dachflächen glätten: Mittel der Nachbarn auf derselben Fläche, Wände und Kanten bleiben. */
function smooth(H, w, hh, cM) {
  const lim = 0.3 + 0.9 * cM; // so viel steigt ein steiles Dach von Zelle zu Zelle
  for (let round = 0; round < 2; round++) {
    const A = H.slice();
    for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
      const q = y * w + x, v = A[q];
      if (v !== v) continue;
      // gegenüberliegende Nachbarn nur paarweise, sonst verschöbe sich ein schräges Dach am Rand
      let s = v * 2, n = 2;
      for (const d of [1, w, w + 1, w - 1]) { const a = A[q - d], b = A[q + d]; if (Math.abs(a - v) < lim && Math.abs(b - v) < lim) { s += a + b; n += 2; } }
      H[q] = s / n;
    }
  }
}

/** Fast ebene, zusammenhängende Dachteile auf ihre mittlere Höhe setzen (sonst fransen Stufen im Rauschen aus). */
function flatten(H, w, hh, cM) {
  const N = w * hh, lab = new Int32Array(N).fill(-1);
  const ok = (q) => H[q] === H[q];
  const slope = (q) => {
    const l = ok(q - 1) ? H[q - 1] : H[q], r = ok(q + 1) ? H[q + 1] : H[q], u = ok(q - w) ? H[q - w] : H[q], d = ok(q + w) ? H[q + w] : H[q];
    return Math.hypot(r - l, d - u) / (2 * cM);
  };
  const level = new Uint8Array(N);
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) { const q = y * w + x; if (ok(q) && slope(q) < 0.2) level[q] = 1; }
  const parts = [];
  for (let s = 0; s < N; s++) {
    if (!level[s] || lab[s] >= 0) continue;
    const id = parts.length, list = [s];
    lab[s] = id;
    for (let k = 0; k < list.length; k++) {
      const q = list[k];
      for (const p of [q - 1, q + 1, q - w, q + w]) if (level[p] && lab[p] < 0 && Math.abs(H[p] - H[q]) < 0.35) { lab[p] = id; list.push(p); }
    }
    parts.push(list);
  }
  for (const list of parts) {
    if (list.length * cM * cM < 12) continue;
    const v = list.map((q) => H[q]).sort((a, b) => a - b);
    if (quant(v, 0.95) - quant(v, 0.05) > 1.0) continue; // geneigt oder gewölbt
    const med = quant(v, 0.5);
    let ring = list;
    for (const q of list) H[q] = med;
    for (let round = 0; round < 2; round++) {
      const next = [];
      for (const q of ring) for (const p of [q - 1, q + 1, q - w, q + w]) if (ok(p) && H[p] !== med && Math.abs(H[p] - med) < 0.6) { H[p] = med; next.push(p); }
      ring = next;
    }
  }
}

/**
 * Leere Zellen von den gefüllten her auffüllen (Mittel der Nachbarn, Welle für Welle): alle Zellen im Haus und
 * zwei Reihen darum. Was weiter weg liegt, wird 0 – dort schneidet der Grundriss das Haus ohnehin ab.
 */
function spread(H, w, hh, inside) {
  const N = w * hh;
  let want = inside;
  for (let round = 0; round < 2; round++) {
    const a = want, b = a.slice();
    for (let q = 0; q < N; q++) {
      if (!a[q]) continue;
      const x = q % w, y = (q - x) / w;
      for (let Y = Math.max(0, y - 1); Y <= Math.min(hh - 1, y + 1); Y++) for (let X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) b[Y * w + X] = 1;
    }
    want = b;
  }
  let todo = [], all = false;
  for (let q = 0; q < N; q++) if (want[q] && H[q] !== H[q]) todo.push(q);
  while (todo.length) {
    const set = [], rest = [];
    for (const q of todo) {
      const x = q % w, y = (q - x) / w;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= hh) continue;
        const v = H[Y * w + X];
        if (v === v) { const g = dx && dy ? 0.5 : 1; s += v * g; n += g; }
      }
      if (n) set.push([q, s / n]); else rest.push(q);
    }
    if (!set.length) {
      if (all) break;
      // Teil ohne eigene Messung (Haus aus mehreren Grundrissen): über die Lücke hinweg auffüllen
      all = true;
      todo = [];
      for (let q = 0; q < N; q++) if (H[q] !== H[q]) todo.push(q);
      continue;
    }
    for (const [q, v] of set) H[q] = v;
    todo = rest;
  }
  for (let q = 0; q < N; q++) if (H[q] !== H[q]) H[q] = 0;
}

/** Geschlossenen Ring vereinfachen (Douglas-Peucker von den zwei entferntesten Punkten aus). */
export function simplifyRing(r, tol) {
  const n = r.length;
  if (n < 5) return r;
  let a = 0, b = 0, m = -1;
  for (let i = 1; i < n; i++) { const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2; if (d > m) { m = d; b = i; } }
  m = -1;
  for (let i = 0; i < n; i++) { const d = (r[i][0] - r[b][0]) ** 2 + (r[i][1] - r[b][1]) ** 2; if (d > m) { m = d; a = i; } }
  if (a === b) return r;
  const keep = new Uint8Array(n);
  keep[a] = keep[b] = 1;
  const run = (s, e) => { // Kette s … e (über das Ende hinweg)
    const L = (e - s + n) % n;
    if (L < 2) return;
    const p = r[s], q = r[e], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let k = 1; k < L; k++) {
      const c = r[(s + k) % n];
      const t = l2 ? Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l2)) : 0;
      const d = Math.hypot(c[0] - p[0] - t * dx, c[1] - p[1] - t * dy);
      if (d > best) { best = d; bi = (s + k) % n; }
    }
    if (best > tol) { keep[bi] = 1; run(s, bi); run(bi, e); }
  };
  run(a, b); run(b, a);
  return r.filter((_, i) => keep[i]);
}

export const _test = { sample, cellsIn, edgeDist, robustLine, flatten, spread };
