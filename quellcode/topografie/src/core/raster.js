// raster.js – Rechnen auf dem Knotenraster des Geländes (ohne Geometriekern): Lücken füllen, glätten,
// Flächen in Knotenmasken, Umrisse aus Rastern (Marching Squares), Linien vereinfachen.
// Aus Lennarts Topografie-Generator 4.0 (model.js) herausgelöst, damit Rechenkern, Tests und das
// Labor für die Reliefregeln (tests/labor.mjs) dieselben Bausteine nutzen.

/** Lücken (NaN) schrittweise aus den Nachbarn füllen; ganz ohne Werte: 0. Rückgabe: Zahl der Lücken. */
export function fillGaps(v, nx, ny) {
  let missing = 0;
  for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) missing++;
  if (!missing) return 0;
  if (missing === v.length) { v.fill(0); return missing; }
  const total = missing;
  for (let pass = 0; pass < 4000 && missing; pass++) {
    const next = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (Number.isFinite(v[q])) continue;
      let s = 0, n = 0;
      if (i > 0 && Number.isFinite(v[q - 1])) { s += v[q - 1]; n++; }
      if (i < nx - 1 && Number.isFinite(v[q + 1])) { s += v[q + 1]; n++; }
      if (j > 0 && Number.isFinite(v[q - nx])) { s += v[q - nx]; n++; }
      if (j < ny - 1 && Number.isFinite(v[q + nx])) { s += v[q + nx]; n++; }
      if (n) next.push([q, s / n]);
    }
    for (const [q, val] of next) v[q] = val;
    missing -= next.length;
    if (!next.length) break;
  }
  return total;
}

/** Gauß-Filter (sigma in Rasterzellen); unter 0,05 unverändert (dieselbe Liste). */
export function gaussBlur(v, nx, ny, sigma) {
  if (!(sigma > 0.05)) return v;
  const r = Math.ceil(sigma * 3);
  const k = [];
  let ks = 0;
  for (let i = -r; i <= r; i++) { const w = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(w); ks += w; }
  for (let i = 0; i < k.length; i++) k[i] /= ks;
  const tmp = new Float64Array(v.length), out = new Float64Array(v.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let t = -r; t <= r; t++) s += k[t + r] * v[j * nx + Math.min(nx - 1, Math.max(0, i + t))];
    tmp[j * nx + i] = s;
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let t = -r; t <= r; t++) s += k[t + r] * tmp[Math.min(ny - 1, Math.max(0, j + t)) * nx + i];
    out[j * nx + i] = s;
  }
  return out;
}

/**
 * Gauß-Filter nur über gültige Knoten (mask): Werte außerhalb zählen nicht mit – so zieht das Meer
 * (0 m) die Küste nicht herunter. Knoten außerhalb der Maske behalten ihren Wert.
 */
export function gaussBlurMasked(v, nx, ny, sigma, mask) {
  if (!(sigma > 0.05)) return v;
  const N = nx * ny;
  const a = new Float64Array(N), w = new Float64Array(N);
  for (let q = 0; q < N; q++) if (mask[q]) { a[q] = v[q]; w[q] = 1; }
  const ba = gaussBlur(a, nx, ny, sigma), bw = gaussBlur(w, nx, ny, sigma);
  const out = new Float64Array(N);
  for (let q = 0; q < N; q++) out[q] = mask[q] && bw[q] > 1e-6 ? ba[q] / bw[q] : v[q];
  return out;
}

export function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** Douglas-Peucker (Punkte in mm). Fallen Anfang und Ende zusammen (Rundtour), wird am
 *  entferntesten Punkt geteilt – sonst bliebe nur die Strecke zwischen zwei gleichen Punkten. */
export function simplifyLine(pts, tol) {
  if (pts.length <= 2) return pts;
  const f = pts[0], l = pts[pts.length - 1];
  if (Math.hypot(l[0] - f[0], l[1] - f[1]) < Math.max(tol, 1e-6) && pts.length > 3) {
    let k = 1, bd = -1;
    for (let i = 1; i < pts.length - 1; i++) { const d = (pts[i][0] - f[0]) ** 2 + (pts[i][1] - f[1]) ** 2; if (d > bd) { bd = d; k = i; } }
    const a = simplifyLine(pts.slice(0, k + 1), tol), b = simplifyLine(pts.slice(k), tol);
    return a.concat(b.slice(1));
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-12;
    let best = -1, bd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Douglas-Peucker für geschlossene Ringe: am weitesten entfernten Punkt teilen (sonst fällt ein
 *  Ring, dessen Anfang und Ende zusammenfallen, auf zwei Punkte zusammen). */
export function simplifyRing(pts, tol) {
  const r = [];
  for (const p of pts) { const q = r[r.length - 1]; if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) r.push(p); }
  while (r.length > 1 && Math.abs(r[0][0] - r[r.length - 1][0]) < 1e-9 && Math.abs(r[0][1] - r[r.length - 1][1]) < 1e-9) r.pop();
  if (r.length <= 4) return r;
  let k = 0, bd = -1;
  for (let i = 1; i < r.length; i++) { const d = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2; if (d > bd) { bd = d; k = i; } }
  const a = simplifyLine(r.slice(0, k + 1), tol), b = simplifyLine(r.slice(k).concat([r[0]]), tol);
  return a.concat(b.slice(1, -1));
}

/** Ring (Grad) am Rechteck [w, s, e, n] abschneiden (Sutherland-Hodgman). */
export function clipRingLL(ring, b) {
  let out = ring;
  const edges = [
    (p) => p[0] >= b[0], (p) => p[0] <= b[2], (p) => p[1] >= b[1], (p) => p[1] <= b[3],
  ];
  const cut = [
    (p, q) => { const t = (b[0] - p[0]) / (q[0] - p[0]); return [b[0], p[1] + t * (q[1] - p[1])]; },
    (p, q) => { const t = (b[2] - p[0]) / (q[0] - p[0]); return [b[2], p[1] + t * (q[1] - p[1])]; },
    (p, q) => { const t = (b[1] - p[1]) / (q[1] - p[1]); return [p[0] + t * (q[0] - p[0]), b[1]]; },
    (p, q) => { const t = (b[3] - p[1]) / (q[1] - p[1]); return [p[0] + t * (q[0] - p[0]), b[3]]; },
  ];
  for (let e = 0; e < 4 && out.length; e++) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const p = inp[i], q = inp[(i + 1) % inp.length];
      const pin = edges[e](p), qin = edges[e](q);
      if (pin) out.push(p);
      if (pin !== qin) out.push(cut[e](p, q));
    }
  }
  return out.length >= 3 ? out : null;
}

export function ringBoxLL(r) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of r) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; }
  return [a, b, c, d];
}

export const boxesHit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Linien als Fläche: Vierecke je Abschnitt und Kreise an Enden und Knicken (wie Stadtkarte). */
export function strokeContours(lines, out = []) {
  for (const { pts, w } of lines) {
    const r = w / 2, n = pts.length;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const nx = (-dy / L) * r, ny = (dx / L) * r;
      out.push([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]]);
    }
    for (let i = 0; i < n; i++) {
      let need = i === 0 || i === n - 1;
      if (!need) {
        const a = pts[i - 1], b = pts[i], c = pts[i + 1];
        const u1 = [b[0] - a[0], b[1] - a[1]], u2 = [c[0] - b[0], c[1] - b[1]];
        const l1 = Math.hypot(...u1), l2 = Math.hypot(...u2);
        need = l1 > 1e-9 && l2 > 1e-9 && (u1[0] * u2[0] + u1[1] * u2[1]) / (l1 * l2) < Math.cos((8 * Math.PI) / 180);
      }
      if (need) {
        const k = r < 0.6 ? 8 : 12, c = [];
        for (let t = 0; t < k; t++) c.push([pts[i][0] + r * Math.cos((2 * Math.PI * t) / k), pts[i][1] + r * Math.sin((2 * Math.PI * t) / k)]);
        out.push(c);
      }
    }
  }
  return out;
}

/** Knotenmaske aus Flächen (Gerade-Ungerade-Regel, Konturen in mm). g = { nx, ny, c, x0, y0 }. */
export function rasterize(contours, g, mask, val) {
  const rows = Array.from({ length: g.ny }, () => null);
  for (const c of contours) {
    for (let k = 0, n = c.length; k < n; k++) {
      const p = c[k], q = c[(k + 1) % n];
      if (p[1] === q[1]) continue;
      const ylo = Math.min(p[1], q[1]), yhi = Math.max(p[1], q[1]);
      const j0 = Math.max(0, Math.ceil((ylo - g.y0) / g.c)), j1 = Math.min(g.ny - 1, Math.ceil((yhi - g.y0) / g.c) - 1);
      for (let j = j0; j <= j1; j++) {
        const y = g.y0 + j * g.c;
        const x = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]);
        (rows[j] || (rows[j] = [])).push(x);
      }
    }
  }
  let count = 0;
  for (let j = 0; j < g.ny; j++) {
    const xs = rows[j];
    if (!xs || xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - g.x0) / g.c)), i1 = Math.min(g.nx - 1, Math.floor((xs[k + 1] - g.x0) / g.c));
      for (let i = i0; i <= i1; i++) { mask[j * g.nx + i] = val; count++; }
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// Umrisse einer Fläche f >= 0 auf dem Knotenraster (Marching Squares, geschlossene Ringe in mm).
// Randknoten müssen negativ sein, dann schließen sich alle Ringe.
// ---------------------------------------------------------------------------
const MS = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], null, [[0, 2]], [[3, 2]], [[2, 3]], [[0, 2]], null, [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], []];

export function contours(F, g) {
  const { nx, ny, c, x0, y0 } = g;
  const pts = new Map(); // Kanten-Id -> Punkt
  const adj = new Map(); // Kanten-Id -> [Nachbar-Ids]
  const edgePt = (id) => {
    let p = pts.get(id);
    if (p) return p;
    const q = id >> 1, i = q % nx, j = (q - i) / nx;
    const a = F[q], b = (id & 1) ? F[q + nx] : F[q + 1];
    const t = a / (a - b);
    p = (id & 1) ? [x0 + i * c, y0 + (j + t) * c] : [x0 + (i + t) * c, y0 + j * c];
    pts.set(id, p);
    return p;
  };
  const link = (a, b) => {
    (adj.get(a) || adj.set(a, []).get(a)).push(b);
    (adj.get(b) || adj.set(b, []).get(b)).push(a);
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = j * nx + i;
    const v0 = F[q], v1 = F[q + 1], v2 = F[q + nx + 1], v3 = F[q + nx];
    const idx = (v0 >= 0 ? 1 : 0) | (v1 >= 0 ? 2 : 0) | (v2 >= 0 ? 4 : 0) | (v3 >= 0 ? 8 : 0);
    if (idx === 0 || idx === 15) continue;
    const E = [q * 2, (q + 1) * 2 + 1, (q + nx) * 2, q * 2 + 1]; // unten, rechts, oben, links
    let segs = MS[idx];
    if (!segs) {
      const mid = (v0 + v1 + v2 + v3) / 4 >= 0;
      segs = idx === 5 ? (mid ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]]) : (mid ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]]);
    }
    for (const [a, b] of segs) link(E[a], E[b]);
  }
  const rings = [], used = new Set();
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const ring = [];
    let prev = -1, cur = start;
    for (let guard = 0; guard < 1e7; guard++) {
      used.add(cur);
      ring.push(edgePt(cur));
      const nb = adj.get(cur) || [];
      const next = nb[0] !== prev ? nb[0] : nb[1];
      if (next === undefined || next === start) break;
      if (used.has(next)) break;
      prev = cur; cur = next;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/**
 * Zusammenhängende Gebiete der Knoten mit on[q] != 0 (Nachbarschaft: 4 oder 8).
 * Rückgabe: { comp: Int32Array (−1 = keins), list: [{ id, n, cx, cy, i0, i1, j0, j1 }] }.
 */
export function components(on, nx, ny, eight = false) {
  const N = nx * ny;
  const comp = new Int32Array(N).fill(-1), stack = new Int32Array(N);
  const list = [];
  for (let q0 = 0; q0 < N; q0++) {
    if (!on[q0] || comp[q0] >= 0) continue;
    const id = list.length;
    let n = 0, sx = 0, sy = 0, top = 0, i0 = nx, i1 = 0, j0 = ny, j1 = 0;
    stack[top++] = q0; comp[q0] = id;
    while (top) {
      const q = stack[--top], i = q % nx, j = (q - i) / nx;
      n++; sx += i; sy += j;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        if (!eight && di && dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const r = jj * nx + ii;
        if (on[r] && comp[r] < 0) { comp[r] = id; stack[top++] = r; }
      }
    }
    list.push({ id, n, cx: sx / n, cy: sy / n, i0, i1, j0, j1 });
  }
  return { comp, list };
}

/** p-Quantil (0 … 1) einer aufsteigend sortierten Liste. */
export function quantile(sorted, p) {
  if (!sorted.length) return NaN;
  const x = Math.min(sorted.length - 1, Math.max(0, p * (sorted.length - 1)));
  const i = Math.floor(x), f = x - i;
  return i + 1 < sorted.length ? sorted[i] * (1 - f) + sorted[i + 1] * f : sorted[i];
}
