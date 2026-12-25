// fluss_modell.js – Flüsse im Modell (seit 25.12.2026): Lage im Tal, Gefälle, Breite und Farbe. Gilt für Flüsse aus fluesse.js, die zu
// jedem Punkt die Strecke seit der Quelle kennen (u); ältere Aufträge haben je Fluss eine feste Breite (w) und rechnen wie bisher.
//  - Lage: Die Linien für große Karten sind auf ein bis drei Kilometer genau. In den Bergen läge ein Fluss damit am Hang statt im Tal –
//    placeRivers rückt ihn zur Talsohle, Nebenflüsse enden danach wieder an ihrem Hauptfluss.
//  - Gefälle: Das Flussbett fällt von der Quelle zur Mündung. Buckel in den Höhendaten (enge Schluchten, Brücken, Wald) werden
//    durchschnitten; daneben steigt das Ufer schräg an, damit keine Schlitze entstehen.
//  - Mündung: Trichter und Fjorde, die für das Meer auf der Karte zu schmal sind, führt der Fluss als Linie weiter (reachSea).
//  - Farbe: Ein Fluss wird an genau einer Stelle blau und bleibt es bis zur Mündung; dort beginnt das Blau als schmale Spitze.
import { gaussBlur, simplifyLine } from './raster.js';
import { Heap } from './fluesse.js';

export const FLUSS = {
  THIN: 0.6, // Breite an der Quelle (Anteil der eingestellten Flussbreite) …
  GROW: 0.6, // … und was bis zur Mündung dazukommt
  FULL: 0.7, // so viele Kartenbreiten nach der Quelle ist der Fluss ausgewachsen
  MIN: 0.6, // schmaler druckt es sich nicht sauber (mm)
  REACH: 3000, // so weit darf ein Fluss zur Talsohle rücken (m) …
  REACH_MM: 6, // … und höchstens so weit auf der Karte (mm)
  ROUND: 4, // Ecken der Linien werden abgerundet, höchstens so weit (mm) neben der Ecke beginnend
  VALLEY: 20, // so viel tiefer (m) muss es daneben sein, damit sich das Rücken lohnt
  JOIN: 1.2, // so nah (mm) endet ein Nebenfluss an seinem Hauptfluss
  INLET: 45, // so lang (mm) führt ein Fluss höchstens durch einen schmalen Trichter oder Fjord zum Meer …
  SHORE: 8, // … und so weit geradeaus, wenn die Kartendaten dort kein Wasser haben
  CUT: 2.5, // tiefer schneidet sich ein Fluss nicht ein (mm)
  BANK: 1.6, // Ufer: höchstens so steil (mm Höhe je mm Breite)
  HUMP: 1.2, // Buckel in den Höhendaten zählen beim Gefälle höchstens so hoch (mm)
  TIP: 8, // auf dieser Länge wächst das Blau von der Spitze auf die volle Breite (mm)
  MORE: 12, // über die Grenze hinaus höchstens so viele Schichten blau (jede kostet einen Farbwechsel) …
  PRICE: [4, 0.015, 12], // … und nur, wenn eine Schicht im Mittel so viel mehr Fluss blau macht: 1,5 % der Flusslänge auf der Karte, 4 bis 12 mm
};

/** Breite (mm) eines Flusses u Kartenbreiten nach der Quelle; width: eingestellte Flussbreite, k: feste Breite (Kanal, Bach). */
export const riverWidth = (u, width, k = 0) => Math.max(FLUSS.MIN, width * (k || FLUSS.THIN + FLUSS.GROW * Math.sqrt(Math.max(0, Math.min(1, u / FLUSS.FULL)))));

/** Ecken abrunden (drei Durchgänge Eckenschneiden): Die Kartendaten haben auf kleinen Ausschnitten nur alle paar Kilometer einen Punkt. */
function rounded(pts, v) {
  for (let pass = 0; pass < 3; pass++) {
    const P = [pts[0]], V = [v[0]], n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], f = Math.min(0.25, FLUSS.ROUND / 2 ** pass / Math.max(1e-9, Math.hypot(bx - ax, by - ay))), at = (t) => { P.push([ax + (bx - ax) * t, ay + (by - ay) * t]); V.push(v[i] + (v[i + 1] - v[i]) * t); };
      if (i) at(f);
      if (i < n - 1) at(1 - f);
    }
    P.push(pts[n]); V.push(v[n]);
    pts = P; v = V;
  }
  return [pts, v];
}

/** Linie [[x, y], …] mit Werten v je Punkt in gleichen Schritten (etwa step) neu abtasten. */
function resample(pts, v, step) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = s[s.length - 1], n = Math.max(1, Math.round(L / step)), P = [], V = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const t = (L * i) / n;
    while (k + 2 < pts.length && s[k + 1] < t) k++;
    const d = s[k + 1] - s[k], f = d > 1e-9 ? Math.max(0, Math.min(1, (t - s[k]) / d)) : 0;
    P.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f]);
    V.push(v[k] + (v[k + 1] - v[k]) * f);
  }
  return [P, V];
}

const bilinear = (F, g, x, y) => {
  const u = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.c)), v = Math.max(0, Math.min(g.ny - 1.001, (y - g.y0) / g.c)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * g.nx + i;
  return (F[q] * (1 - a) + F[q + 1] * a) * (1 - b) + (F[q + g.nx] * (1 - a) + F[q + g.nx + 1] * a) * b;
};

/** Weg zur Talsohle: je Station ein seitlicher Versatz, gesucht mit dynamischer Programmierung. P: Stationen, R: höchstens so weit (mm). */
function toValley(P, H, g, R, step, last) {
  const n = P.length, m = Math.max(2, Math.min(10, Math.round(R / Math.max(0.6 * g.c, 0.3)))), d = R / m, w = 2 * m + 1, T = [];
  if (n < 4) return P;
  // Richtung quer zum Fluss, geglättet; in engen Bögen weniger Spielraum nach innen
  const k = Math.max(2, Math.round((1.2 * R) / step));
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - k)], b = P[Math.min(n - 1, i + k)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; T.push([dx / l, dy / l]); }
  const cost = new Float64Array(n * w), from = new Int16Array(n * w);
  for (let i = 0; i < n; i++) {
    const a = T[Math.max(0, i - 2)], b = T[Math.min(n - 1, i + 2)], turn = (a[0] * b[1] - a[1] * b[0]) / (Math.min(4, i + 2, n + 1 - i) * step); // Krümmung (1/mm), links positiv
    const h = [];
    let lo = Infinity;
    for (let j = 0; j < w; j++) { const o = (j - m) * d; h.push(bilinear(H, g, P[i][0] - T[i][1] * o, P[i][1] + T[i][0] * o)); if (h[j] < lo) lo = h[j]; }
    for (let j = 0; j < w; j++) {
      const o = (j - m) * d;
      let c = Math.min(20, (h[j] - lo) / FLUSS.VALLEY) + (o / R) ** 2;
      if (turn * o > 0.7) c += 40; // jenseits des Krümmungsmittelpunkts
      if (last != null && i === n - 1) c += 60 * ((o - last) / R) ** 2;
      let best = i ? Infinity : 0, bj = j;
      if (i) for (let q = Math.max(0, j - 3); q <= Math.min(w - 1, j + 3); q++) { const s = ((j - q) * d) / step; if (Math.abs(s) > 1.6 && q !== j) continue; const v = cost[(i - 1) * w + q] + 0.6 * s * s; if (v < best) { best = v; bj = q; } }
      cost[i * w + j] = best + c; from[i * w + j] = bj;
    }
  }
  let j = 0;
  for (let q = 1; q < w; q++) if (cost[(n - 1) * w + q] < cost[(n - 1) * w + j]) j = q;
  const O = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { O[i] = (j - m) * d; j = from[i * w + j]; }
  let Q = P.map((p, i) => [p[0] - T[i][1] * O[i], p[1] + T[i][0] * O[i]]);
  for (let pass = 0; pass < 3; pass++) Q = Q.map((p, i) => (i && i < n - 1 ? [(Q[i - 1][0] + 2 * p[0] + Q[i + 1][0]) / 4, (Q[i - 1][1] + 2 * p[1] + Q[i + 1][1]) / 4] : p));
  return Q;
}

/**
 * Flüsse auf die Karte legen. rivers: [{ pts [lon, lat], u, end, arm, k }], toMM(lon, lat) → [x, y], box: Bereich in mm, der gebraucht wird,
 * g: Raster, elev: Höhen (m), scale: mm je Meter, free: Die Linien sind nur ungefähr (Natural Earth) und dürfen zur Talsohle rücken.
 * Rückgabe: [{ pts (mm, alle ds mm ein Punkt), u, k, end, sea, arm }] in derselben Reihenfolge (die längsten zuerst).
 */
export function placeRivers(rivers, { toMM, box, g, elev, scale, free }) {
  const ds = Math.max(0.35, 0.9 * g.c), R = free ? Math.min(FLUSS.REACH_MM, FLUSS.REACH * scale) : 0, move = R >= 1.2 * g.c, out = [], m = 4 + R;
  const H = move ? gaussBlur(elev, g.nx, g.ny, 0.8) : null;
  const inn = (p) => p[0] >= box[0] - m && p[0] <= box[2] + m && p[1] >= box[1] - m && p[1] <= box[3] + m;
  // Wo liegt ein schon gelegter Fluss in den Kartendaten? Zellen von JOIN mm: [Fluss, u]; gelegt ist er vielleicht etwas daneben.
  const J = FLUSS.JOIN, near = new Map(), key = (x, y) => Math.floor(x / J) * 100003 + Math.floor(y / J);
  const touch = (p) => {
    let best = J, hit = null;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of near.get(key(p[0] + a * J, p[1] + b * J)) || []) { const d = Math.hypot(q[2] - p[0], q[3] - p[1]); if (d < best) { best = d; hit = q; } }
    if (!hit) return null;
    const { pts, u } = out[hit[0]];
    let k = 0;
    for (let i = 1; i < u.length; i++) if (Math.abs(u[i] - hit[1]) < Math.abs(u[k] - hit[1])) k = i;
    return pts[k];
  };
  for (const rv of rivers) {
    const all = rv.pts.map(([lon, lat]) => toMM(lon, lat));
    // nur der Teil auf der Karte (mit Rand)
    let a = 0, b = all.length - 1;
    while (a < b && !inn(all[a]) && !inn(all[a + 1])) a++;
    while (b > a && !inn(all[b]) && !inn(all[b - 1])) b--;
    if (b - a < 1) continue;
    const raw = all.slice(a, b + 1), ru = rv.u.slice(a, b + 1), done = rv.end && b === all.length - 1;
    const [P0, U] = resample(...(free ? rounded(raw, ru) : [raw, ru]), ds), n = P0.length - 1;
    if (n < 1) continue;
    const stop = done ? touch(raw[raw.length - 1]) : null, start = rv.arm && a === 0 ? touch(raw[0]) : null;
    let P = P0;
    if (move) {
      // Versatz am Ende: bis zum Hauptfluss, an der Küste keiner
      let last = done ? 0 : null;
      if (stop) { const q = P0[Math.max(0, n - 3)], dx = P0[n][0] - q[0], dy = P0[n][1] - q[1], l = Math.hypot(dx, dy) || 1; last = Math.max(-R, Math.min(R, (-dy / l) * (stop[0] - P0[n][0]) + (dx / l) * (stop[1] - P0[n][1]))); }
      P = toValley(P0, H, g, R, ds, last);
    }
    P = P.slice();
    if (stop && Math.hypot(stop[0] - P[n][0], stop[1] - P[n][1]) > 0.05) { P.push(stop); U.push(U[n]); }
    if (start && Math.hypot(start[0] - P[0][0], start[1] - P[0][1]) > 0.05) { P.unshift(start); U.unshift(U[0]); }
    const r = out.length, [Q, V] = resample(raw, ru, ds);
    Q.forEach((p, i) => { const k = key(p[0], p[1]), e = [r, V[i], p[0], p[1]]; if (near.has(k)) near.get(k).push(e); else near.set(k, [e]); });
    out.push({ pts: P, u: U, k: rv.k || 0, end: done, sea: !!rv.sea && done, arm: !!rv.arm });
  }
  return out;
}

/**
 * Mündungstrichter und Fjorde, die schmaler sind als das schmalste Meer auf der Karte, fallen dort weg. Der Fluss läuft dann als Linie
 * weiter, bis das Meer zu sehen ist – sonst hörte er mitten im Land auf (die Elbe in Hamburg, die Warnow in Rostock). sea: Meer, wie es
 * gedruckt wird (Raster, 1), wetOf(): Meer samt aller schmalen Stellen (2: im Wasser, 1: gleich daneben), span: Kartenbreite (mm).
 * Verlängert pts und u der Flüsse. Rückgabe: so viele waren es.
 */
export function reachSea(lines, { sea, wetOf, g, span }) {
  const { nx, ny, c, x0, y0 } = g, at = (q) => [x0 + (q % nx) * c, y0 + Math.floor(q / nx) * c];
  /** Zellen um p, höchstens R Zellen weit: fn(Zelle, Abstand in mm) */
  const around = (p, R, fn) => { const u = (p[0] - x0) / c, v = (p[1] - y0) / c; for (let j = Math.max(0, Math.ceil(v - R)); j <= Math.min(ny - 1, Math.floor(v + R)); j++) for (let i = Math.max(0, Math.ceil(u - R)); i <= Math.min(nx - 1, Math.floor(u + R)); i++) fn(j * nx + i, Math.hypot(i - u, j - v) * c); };
  let wet = null, n = 0;
  for (const r of lines) {
    if (!r.end) continue;
    const p = r.pts[r.pts.length - 1];
    if (p[0] < x0 || p[1] < y0 || p[0] > x0 + (nx - 1) * c || p[1] > y0 + (ny - 1) * c) continue;
    let there = false;
    around(p, 1.2, (q) => { if (sea[q] === 1) there = true; });
    if (there) continue;
    wet = wet || wetOf();
    let start = -1, best = Infinity, goal = -1;
    around(p, 3, (q, d) => { if (wet[q] && d < best) { best = d; start = q; } });
    let path = null;
    if (start >= 0) {
      const dist = new Map([[start, 0]]), from = new Map(), H = new Heap();
      H.push([0, start]);
      while (H.size) {
        const [d, q] = H.pop();
        if (d > dist.get(q)) continue;
        if (d > FLUSS.INLET) break;
        if (sea[q] === 1) { goal = q; break; }
        const i = q % nx, j = Math.floor(q / nx);
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= nx || j + b >= ny) continue;
          const k = q + b * nx + a;
          if (!wet[k]) continue;
          const v = d + c * Math.hypot(a, b) * (wet[k] === 2 ? 1 : 2);
          if (!(dist.get(k) <= v)) { dist.set(k, v); from.set(k, q); H.push([v, k]); }
        }
      }
      if (goal >= 0) { path = []; for (let q = goal; q !== undefined; q = from.get(q)) path.push(at(q)); path.reverse(); }
    }
    if (!path && r.sea) { // die Küste der ganz großen Karten ist gröber als das Flussnetz
      best = FLUSS.SHORE;
      around(p, FLUSS.SHORE / c, (q, d) => { if (sea[q] === 1 && d < best) { best = d; goal = q; } });
      if (goal >= 0) { const e = at(goal), m = Math.max(1, Math.round(best / c)); path = Array.from({ length: m }, (_, k) => [p[0] + ((e[0] - p[0]) * (k + 1)) / m, p[1] + ((e[1] - p[1]) * (k + 1)) / m]); }
    }
    if (!path) continue;
    n++;
    let P = [p, ...path];
    for (let pass = 0; pass < 4; pass++) P = P.map((q, i) => (i && i < P.length - 1 ? [(P[i - 1][0] + 2 * q[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * q[1] + P[i + 1][1]) / 4] : q));
    r.pts = r.pts.slice(); r.u = r.u.slice();
    for (let i = 1; i < P.length; i++) { r.pts.push(P[i]); r.u.push(r.u[r.u.length - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) / span); }
  }
  return n;
}

/** Umrisse von Linien, deren Breite sich ändert: [{ pts, w: [Breite je Punkt] }] → Konturen (alle mit derselben Drehrichtung). */
export function taperContours(lines, tol = 0.04) {
  const out = [];
  for (const { pts, w } of lines) {
    // Punkte sparen: Lage und Breite zusammen vereinfachen (Breite zählt halb)
    const keep = new Set(simplifyLine(pts.map((p, i) => Object.assign([p[0], p[1]], { i })), tol).map((p) => p.i));
    for (let i = 1, k = 0; i < pts.length; i++) if (keep.has(i)) { for (let q = k + 1; q < i; q++) { const f = (q - k) / (i - k); if (Math.abs(w[k] + (w[i] - w[k]) * f - w[q]) > 0.06) { keep.add(q); k = q; } } k = i; }
    const I = [...keep].sort((a, b) => a - b), P = I.map((i) => pts[i]), W = I.map((i) => w[i] / 2);
    for (let i = 0; i + 1 < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const nx = -dy / L, ny = dx / L, r = W[i], s = W[i + 1];
      out.push([[ax - nx * r, ay - ny * r], [bx - nx * s, by - ny * s], [bx + nx * s, by + ny * s], [ax + nx * r, ay + ny * r]]);
    }
    P.forEach((p, i) => {
      let need = i === 0 || i === P.length - 1;
      if (!need) { const a = P[i - 1], c = P[i + 1], u = [p[0] - a[0], p[1] - a[1]], v = [c[0] - p[0], c[1] - p[1]]; need = (u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(...u) || 1) * (Math.hypot(...v) || 1)) < 0.99; }
      if (need) { const n = W[i] < 0.6 ? 8 : 12; out.push(Array.from({ length: n }, (_, t) => [p[0] + W[i] * Math.cos((2 * Math.PI * t) / n), p[1] + W[i] * Math.sin((2 * Math.PI * t) / n)])); }
    });
  }
  return out;
}

/** Fallende Folge, die v am nächsten kommt (kleinste Quadrate; benachbarte Werte, die steigen, werden gemittelt). */
function falling(v) {
  const m = [], n = [];
  for (const x of v) { let a = x, k = 1; while (m.length && m[m.length - 1] < a) { const b = n.pop(); a = (a * k + m.pop() * b) / (k + b); k += b; } m.push(a); n.push(k); }
  const out = new Float64Array(v.length);
  let i = 0;
  m.forEach((a, j) => { for (let k = 0; k < n[j]; k++) out[i++] = a; });
  return out;
}

/**
 * Flussbetten: Höhe je Station, von der Quelle zur Mündung fallend. lines: aus placeRivers, dazu w je Punkt; ground: Höhen (mm), Seen und
 * Meer schon eben; label: 0 Land, 1 Meer, > 2 See; DW: so viel tiefer als das Land. Setzt je Linie bed (immer fallend: danach richtet
 * sich die Farbe), z (Höhe des Wassers: nicht über dem Gelände, höchstens CUT darunter), cut (Tiefe) und land (an Land auf der Karte).
 */
export function layBeds(lines, ground, g, { label, inside, base, DW }) {
  const nodeAt = (p) => { const i = Math.round((p[0] - g.x0) / g.c), j = Math.round((p[1] - g.y0) / g.c); return i < 0 || j < 0 || i >= g.nx || j >= g.ny ? -1 : j * g.nx + i; };
  for (const r of lines) {
    r.land = new Uint8Array(r.pts.length);
    const t = Float64Array.from(r.pts, (p, i) => {
      const q = nodeAt(p), l = q < 0 ? 0 : label[q];
      r.land[i] = q >= 0 && inside[q] && !l ? 1 : 0;
      return Math.max(base, l ? ground[q] : bilinear(ground, g, p[0], p[1]) - DW); // im See und im Meer liegt schon der Wasserspiegel
    });
    let low = Infinity;
    r.bed = falling(t.map((v) => { low = Math.min(low, v); return Math.min(v, low + FLUSS.HUMP); }));
    r.z = r.bed.map((v, i) => Math.max(Math.min(v, t[i]), t[i] - FLUSS.CUT));
    r.cut = t.map((v, i) => v - r.z[i]);
  }
}

/** Betten und Ufer ins Raster: Z (mm) liegt in den Flüssen auf Höhe des Wassers, daneben steigt das Ufer höchstens mit BANK an. */
export function carveRivers(lines, Z, g, { label, base, DW }) {
  const { nx, ny, c, x0, y0 } = g, limit = new Float64Array(nx * ny).fill(Infinity);
  for (const r of lines) for (let i = 0; i < r.pts.length; i++) {
    const a = r.pts[Math.max(0, i - 1)], b = r.pts[i], half = r.w[i] / 2, rad = half + (r.cut[i] + 2 * DW) / FLUSS.BANK + c, dx = b[0] - a[0], dy = b[1] - a[1], q2 = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - rad - x0) / c)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0]) + rad - x0) / c)), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - rad - y0) / c)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) + rad - y0) / c));
    for (let y = j0; y <= j1; y++) for (let x = i0; x <= i1; x++) {
      const px = x0 + x * c, py = y0 + y * c, f = q2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / q2)) : 0, d = Math.hypot(px - a[0] - f * dx, py - a[1] - f * dy);
      if (d > rad) continue;
      const q = y * nx + x, v = d <= half ? r.z[i] : r.z[i] + DW + FLUSS.BANK * (d - half);
      if (v < limit[q]) limit[q] = v;
    }
  }
  for (let q = 0; q < limit.length; q++) if (label[q] === 0 && limit[q] < Z[q]) Z[q] = Math.max(base, limit[q]);
}

/**
 * Blaue Flüsse: je Fluss der Teil ab der Stelle, an der sein Bett zum ersten Mal unter der Grenze liegt, mit schmaler Spitze am Anfang.
 * Bis z0 kostet das Blau nichts extra; darüber geht es so weit, wie sich eine Schicht lohnt (MORE, PRICE).
 * Rückgabe: { lines: wie nach layBeds, nur der blaue Teil, z: Grenze (mm), colored: Anteil der blauen Flusslänge an Land (0 … 1) }
 */
export function blueRivers(lines, z0) {
  const out = [], layers = new Float64Array(FLUSS.MORE + 1), step = (r, i) => (i && r.land[i] ? Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]) : 0);
  let blue = 0, all = 0, zMax = z0;
  for (const r of lines) for (let i = 1; i < r.pts.length; i++) { const d = step(r, i), k = Math.max(0, Math.ceil((r.bed[i] - z0) / 0.2 - 1e-6)); all += d; if (k <= FLUSS.MORE) layers[k] += d; }
  const [min, share, max] = FLUSS.PRICE, price = Math.min(max, Math.max(min, share * all));
  for (let k = 1, sum = 0, best = 0; k <= FLUSS.MORE; k++) { sum += layers[k] - price; if (sum > best) { best = sum; zMax = z0 + 0.2 * k; } }
  const first = lines.map((r) => { let s = 0; while (s < r.pts.length && r.bed[s] > zMax + 1e-6) s++; return s; });
  // Mündet ein blauer Fluss in einen, der dort noch nicht blau ist, beginnt dessen Blau schon da – sonst hörte der Nebenfluss im Land auf
  const J = FLUSS.JOIN, key = (x, y) => Math.floor(x / J) * 100003 + Math.floor(y / J), grey = new Map();
  lines.forEach((r, k) => { for (let i = 0; i < first[k]; i++) { const q = key(...r.pts[i]); if (grey.has(q)) grey.get(q).push([k, i]); else grey.set(q, [[k, i]]); } });
  for (let again = grey.size > 0; again;) {
    again = false;
    lines.forEach((r, k) => {
      if (!r.end || first[k] > r.pts.length - 2) return;
      const e = r.pts[r.pts.length - 1];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [m, i] of grey.get(key(e[0] + a * J, e[1] + b * J)) || []) if (m !== k && i < first[m] && Math.hypot(lines[m].pts[i][0] - e[0], lines[m].pts[i][1] - e[1]) < J / 2) { first[m] = i; again = true; }
    });
  }
  lines.forEach((r, k) => {
    const n = r.pts.length, s = first[k];
    if (n - s < 2) return;
    for (let i = s + 1; i < n; i++) blue += step(r, i);
    if (!s) { out.push(r); return; }
    let len = 0;
    const w = r.w.slice(s).map((v, i) => { if (i) len += Math.hypot(r.pts[s + i][0] - r.pts[s + i - 1][0], r.pts[s + i][1] - r.pts[s + i - 1][1]); return Math.min(v, FLUSS.MIN + ((v - FLUSS.MIN) * len) / FLUSS.TIP); });
    out.push({ ...r, pts: r.pts.slice(s), u: r.u.slice(s), w, bed: r.bed.slice(s), z: r.z.slice(s), cut: r.cut.slice(s), land: r.land.slice(s) });
  });
  return { lines: out, z: zMax, colored: all > 0 ? blue / all : 1 };
}
