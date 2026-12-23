// -*- coding: utf-8 -*-
// light.js – wie viel Licht kommt an welcher Stelle des Bildes an?
//
// Eine Rechnung für alles, was mit Licht zu tun hat: den Ausgleich über die Dicke (model.js), die Hinweise und die
// Vorschau (ui/transmission.js). Ein Teelicht zählt als kleine Lichtquelle; an einer senkrechten Fläche im Abstand d gilt
//   E = d / (dx² + d² + dz²)^1,5        (Abstand im Quadrat, dazu der schräge Einfall)
// Dazu kommen zwei Dinge:
//  - Schatten: Das Teelicht steht sich selbst im Licht. Nach unten strahlt es nur so weit, wie die Flamme über den Rand des
//    Gehäuses schaut. Steht es aufrecht auf halber Bildhöhe, bleibt das untere Bilddrittel dunkel – deshalb ist es auf der
//    Säule zum Bild geneigt (holders.js).
//  - Streulicht: ein kleiner Rest aus dem Raum, und in Lampe und Bogen das Licht, das an der weißen Wand hin- und hergeht.
// Einheit von E: 1/mm² (ein Teelicht im Abstand 40 mm: 1/1600). Alle Werte sind Startwerte für die Rechnung, keine Messung.

/** Übliches LED-Teelicht (Ø 38 mm, mit Flamme 35 bis 48 mm hoch), Maße in mm. */
export const TEALIGHT = {
  r: 19,        // Radius des Gehäuses
  body: 17,     // Höhe des Gehäuses
  flame: 26,    // Mitte der Flamme über dem Boden
  glow: 9,      // die Flamme leuchtet so weit ober- und unterhalb der Mitte
};

export const LIGHT = {
  stray: 0.02,    // Streulicht aus dem Raum je Teelicht, Anteil von full
  bounce: 0.35,   // geschlossene weiße Lampe: Licht von der Wand gegenüber, Anteil des Mittelwerts (gerechnet mit Ø 80 bis 120 mm)
  absorb: 1.5,    // Lichtverlust in weißem PLA je mm, für den Ausgleich über die Dicke
  full: 1 / 3000, // so viel Licht zeigt die Vorschau als „gut beleuchtet“ (ein Teelicht im Abstand 55 mm)
};

/** Anteil der Flamme, den ein Punkt sieht. h: Höhe über der Flammenmitte entlang der Achse, rho: Abstand von der Achse. */
export function flameSeen(h, rho) {
  const g = TEALIGHT.flame - TEALIGHT.body;
  if (h >= -g) return 1;
  if (rho <= TEALIGHT.r) return 0;
  const q = (-TEALIGHT.r * h - g * rho) / (rho - TEALIGHT.r);        // so hoch in der Flamme beginnt die Sicht über den Rand
  return Math.max(0, Math.min(1, (TEALIGHT.glow - q) / (2 * TEALIGHT.glow)));
}

/** Direktes Licht eines Teelichts {flame, axis} an einem Punkt P mit der Flächennormale n (zeigt zum Licht). */
export function directLight(l, P, n) {
  const wx = P[0] - l.flame[0], wy = P[1] - l.flame[1], wz = P[2] - l.flame[2];
  const r2 = wx * wx + wy * wy + wz * wz, cos = -(wx * n[0] + wy * n[1] + wz * n[2]);
  if (cos <= 0) return 0;
  const a = l.axis, h = wx * a[0] + wy * a[1] + wz * a[2];
  return cos / (r2 * Math.sqrt(r2)) * flameSeen(h, Math.sqrt(Math.max(0, r2 - h * h)));
}

/**
 * Licht über die ganze Bildfläche. L: layout(), lights: Teelichter {flame, axis} im Zusammenbau, lift: so hoch steht die
 * Lithophanie (Schlitzsohle über dem Tisch). Liefert {at(u, v), max, mean, ref (geometrisches Mittel über das sichtbare
 * Bild), top (Anteil der hellsten Stelle, der oben in der Mitte ankommt), low (dunkelste Stelle, Anteil)} oder null ohne Licht.
 */
export function lightField(L, lights, lift, step = 2.5) {
  if (!lights || !lights.length) return null;
  const [u0, u1, v0, v1] = L.imageRect;
  const nu = Math.max(9, Math.ceil((u1 - u0) / step) + 1), nv = Math.max(9, Math.ceil((v1 - v0) / step) + 1);
  const du = (u1 - u0) / (nu - 1), dv = (v1 - v0) / (nv - 1);
  const E = new Float64Array(nu * nv), seen = new Uint8Array(nu * nv);
  const flat = L.kind === 'flach', sh = L.shape;
  let max = 0, sum = 0, n = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u = u0 + i * du, v = v0 + j * dv, P = L.toWorld(u, v, 0), k = j * nu + i;
    P[2] += lift;
    let N = [0, 1, 0];
    if (!flat) { const r = Math.hypot(P[0], P[1]) || 1; N = [-P[0] / r, -P[1] / r, 0]; }
    let e = 0;
    for (const l of lights) e += directLight(l, P, N);
    E[k] = e;
    // Umriss: nur, was vom Bild zu sehen ist (am Rand der Bildfläche einen Hauch nach innen gerechnet)
    const s = flat ? sh.sdf(u, v) : -1;
    seen[k] = !flat || (s < 0 && s <= -L.p.frameW + 1e-6) ? 1 : 0;
    if (seen[k]) { if (e > max) max = e; sum += e; n++; }
  }
  if (!n) { seen.fill(1); for (const e of E) { if (e > max) max = e; sum += e; } n = E.length; }
  const wrap = flat ? 0 : L.geo.closed ? 1 : Math.max(0, 1 - 2 * Math.sin(L.geo.alpha / 2) / L.geo.alpha);   // so viel der Wand sieht die Wand
  const extra = LIGHT.stray * LIGHT.full * lights.length + LIGHT.bounce * wrap * sum / n;
  let ln = 0, low = Infinity, topRow = -1;
  for (let k = 0; k < E.length; k++) {
    E[k] += extra;
    if (seen[k]) { ln += Math.log(E[k]); if (E[k] < low) low = E[k]; }
  }
  const mid = nu >> 1;
  for (let j = 0; j < nv; j++) if (seen[j * nu + mid]) topRow = j;
  const at = (u, v) => {
    const x = Math.min(nu - 1, Math.max(0, (u - u0) / du)), y = Math.min(nv - 1, Math.max(0, (v - v0) / dv));
    const i = Math.min(nu - 2, x | 0), j = Math.min(nv - 2, y | 0), a = x - i, b = y - j, o = j * nu + i;
    return (E[o] * (1 - a) + E[o + 1] * a) * (1 - b) + (E[o + nu] * (1 - a) + E[o + nu + 1] * a) * b;
  };
  const m = max + extra;
  return { at, max: m, mean: sum / n + extra, ref: Math.exp(ln / n), top: E[Math.max(0, topRow) * nu + mid] / m, low: low / m };
}

/**
 * Was an Unterschied bleibt, gleicht die Dicke zum Teil aus: heller beleuchtete Stellen dicker, dunklere dünner.
 * Liefert (u, v) -> mm Zuschlag; amount: 0 = kein Ausgleich, 1 = ganz.
 */
export function lightCompensation(field, amount) {
  if (!field || !(amount > 0)) return null;
  return (u, v) => amount * Math.log(field.at(u, v) / field.ref) / LIGHT.absorb;
}
