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
  bounce: 0.35,   // geschlossene weiße Lampe mit offenem Kopfring (bis 3.9) und Bogen: Licht von der Wand gegenüber, Anteil des Mittelwerts
  absorb: 1.5,    // Lichtverlust in weißem PLA je mm, für den Ausgleich über die Dicke
  full: 1 / 3000, // so viel Licht zeigt die Vorschau als „gut beleuchtet“ (ein Teelicht im Abstand 55 mm)
};

/**
 * Lampe mit weißem Deckel (seit 3.10): Anteil des Lichts, den Wand, Deckel, Sockel und die Oberseite des Teelichts zurückwerfen.
 * Geprüft gegen eine Simulation mit 24 Millionen Lichtstrahlen je Fall (test_lampe.mjs), am echten Druck noch nicht.
 */
export const LAMP = { wall: 0.77, lid: 0.8, base: 0.15, tealight: 0.55, shade: 0.7 };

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
 * Das Licht, das in der Lampe mit Deckel hin- und hergeht, in der Höhe z (im Mittel ringsum). Die Wand ist in Ringe geteilt, jeder
 * bekommt Licht von allen anderen Ringen, vom Deckel, vom Sockel und von der Oberseite des Teelichts. Neben dem Gehäuse des
 * Teelichts kommt weniger an (LAMP.shade). room: {R (Innenradius), z0 (Oberkante des Sockels), z1 (Unterseite des Deckels),
 * lid (false = oben offen)}. Liefert {at(z), lid (Licht am Deckel)}, Einheit wie E.
 */
export function lampGlow({ R, z0, z1, lid }, lights) {
  const N = Math.max(12, Math.round((z1 - z0) / 3)), dz = (z1 - z0) / N, z = Array.from({ length: N }, (_, i) => z0 + (i + 0.5) * dz);
  const turns = lights.some((l) => Math.hypot(l.flame[0], l.flame[1]) > 0.5) ? 24 : 1, area = Math.PI * R * R;
  const around = (f) => { let s = 0; for (let k = 0; k < turns; k++) { const a = 2 * Math.PI * (k + 0.5) / turns; for (const l of lights) s += f(l, Math.cos(a), Math.sin(a)); } return s / turns; };
  const wall = z.map((q) => around((l, c, s) => directLight(l, [R * c, R * s, q], [-c, -s, 0])));
  let top = 0;
  for (let i = 0; i < 8; i++) { const r = R * Math.sqrt((i + 0.5) / 8); top += around((l, c, s) => directLight(l, [r * c, r * s, z1], [0, 0, -1])) / 8; }
  // Was weder Wand noch Deckel trifft, fällt auf das Teelicht; seine Oberseite wirft einen Teil wieder nach oben
  const up = LAMP.tealight * Math.max(0, 4 * Math.PI * lights.length - wall.reduce((s, e) => s + e, 0) * 2 * Math.PI * R * dz - top * area);
  const zt = lights.reduce((s, l) => s + l.flame[2], 0) / lights.length - (TEALIGHT.flame - TEALIGHT.body);
  const first = z.map((q, i) => { const d = q - zt; return wall[i] + (d > 0 ? up / Math.PI * d * R / (R * R + d * d) ** 2 : 0); });
  const firstTop = top + up / area * R * R / (R * R + (z1 - zt) ** 2);
  // Sichtfaktoren im Zylinder: Ring zu Ring, Ring zu Deckel oder Boden, Deckel zu Boden
  const ring = (x) => 1 - x * (x * x + 1.5) / (x * x + 1) ** 1.5, disc = (d) => { const x = d / (2 * R); return (x * x + 0.5) / Math.sqrt(x * x + 1) - x; };
  const K = z.map((a) => z.map((b) => ring(Math.abs(a - b) / (2 * R)) * dz / (2 * R) * LAMP.wall));
  const q = 2 + ((z1 - z0) / R) ** 2, ends = (q - Math.sqrt(q * q - 4)) / 2, back = lid ? LAMP.lid : 0;
  let E = first, Et = firstTop, Eb = 0;
  for (let n = 0; n < 60; n++) {
    const next = z.map((h, i) => first[i] + (h < zt ? 1 - LAMP.shade * TEALIGHT.r / R : 1)
      * (K[i].reduce((s, k, j) => s + k * E[j], 0) + disc(z1 - h) * back * Et + disc(h - z0) * LAMP.base * Eb));
    const sum = (f) => z.reduce((s, h, j) => s + f(h) * E[j], 0) * LAMP.wall * 2 * dz / R;
    const t = firstTop + sum((h) => disc(z1 - h)) + ends * LAMP.base * Eb, b = sum((h) => disc(h - z0)) + ends * back * Et;
    E = next; Et = t; Eb = b;
  }
  const extra = E.map((e, i) => Math.max(0, e - wall[i]));
  return { at: (h) => { const x = Math.min(N - 1, Math.max(0, (h - z0) / dz - 0.5)), i = Math.min(N - 2, x | 0); return extra[i] + (extra[i + 1] - extra[i]) * (x - i); }, lid: Et };
}

/**
 * Licht über die ganze Bildfläche. L: layout(), lights: Teelichter {flame, axis} im Zusammenbau, lift: so hoch steht die
 * Lithophanie (Schlitzsohle über dem Tisch), room: Innenraum einer Lampe mit Deckel (lampGlow), sonst null. Liefert {at(u, v),
 * max, mean, ref (geometrisches Mittel über das sichtbare Bild), top (Anteil der hellsten Stelle, der oben in der Mitte ankommt),
 * low (dunkelste Stelle, Anteil), lid (Licht am Deckel der Lampe)} oder null ohne Licht.
 */
export function lightField(L, lights, lift, step = 2.5, room = null) {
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
  const glow = room && !flat ? lampGlow(room, lights) : null;
  const extra = LIGHT.stray * LIGHT.full * lights.length + (glow ? 0 : LIGHT.bounce * wrap * sum / n);
  let ln = 0, low = Infinity, topRow = -1;
  if (glow) { max = 0; sum = 0; }
  for (let k = 0; k < E.length; k++) {
    if (glow) { E[k] += glow.at(v0 + ((k / nu) | 0) * dv + lift); max = Math.max(max, E[k]); sum += E[k]; }     // in der Lampe zählt jede Stelle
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
  return { at, max: m, mean: sum / n + extra, ref: Math.exp(ln / n), top: E[Math.max(0, topRow) * nu + mid] / m, low: low / m, lid: glow ? glow.lid + extra : 0 };
}

/**
 * Was an Unterschied bleibt, gleicht die Dicke zum Teil aus: heller beleuchtete Stellen dicker, dunklere dünner.
 * Liefert (u, v) -> mm Zuschlag; amount: 0 = kein Ausgleich, 1 = ganz.
 */
export function lightCompensation(field, amount) {
  if (!field || !(amount > 0)) return null;
  return (u, v) => amount * Math.log(field.at(u, v) / field.ref) / LIGHT.absorb;
}
