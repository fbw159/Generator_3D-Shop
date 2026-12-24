// einlage.js – Strecke zum Einschieben (seit 24.12.2026, Wunsch Lennart): Im Relief bleibt entlang der GPX-Strecke eine Nut
// bis auf den Sockel frei, die Strecke kommt als eigener Streifen auf eine eigene Druckplatte und wird von oben eingesteckt.
// Rot kostet damit keinen einzigen Farbwechsel mehr auf der Karte, und der Fels bleibt grau.
//
//      ┌─┐ 0,8 mm über dem Gelände (rise)
//   ╱╲ │ │ ╱╲        Streifen: unten eben (steht so auf dem Druckbett, keine Stützen), oben folgt er dem Gelände.
//  ╱  ╲│ │╱  ╲       Nut: je Seite play breiter als der Streifen, senkrechte Wände, unten der geschlossene Sockel.
//  Land│<│  Land     < Klemmnasen: stehen NOSE über die Seite, abwechselnd links und rechts. Der Streifen biegt sich
//  ────┴─┴──── Sockel  dazwischen ganz leicht und hält ohne Kleber (Maße wie die Klemmrippen der Tabletop-Figuren).
//
// Auch Rundwege gehen: Der Sockel bleibt überall geschlossen, die Karte zerfällt nicht. Wo die Strecke sich selbst zu nahe
// kommt (Serpentinen), verschmelzen die Arme, statt hauchdünne Geländewände stehen zu lassen.
import * as G from '../../../stadtkarte/src/core/geo.js';
import { strokeContours, simplifyLine, signedArea } from './raster.js';

export const EINLAGE = {
  MIN_WIDTH: 1.6, MAX_WIDTH: 4, // mm: schmaler bricht der Streifen, breiter verdeckt er die Karte
  NOSE: 0.3, // mm: so weit stehen die Klemmnasen über die Seite; geklemmt wird mit NOSE − play
  NOSE_R: 0.7, NOSE_EVERY: 12, // Rundung und Abstand entlang der Strecke (mm)
  NOSE_FROM: 0.6, NOSE_BELOW: 0.2, // ab dieser Höhe über der Unterkante bis so weit unter das Gelände (mm)
  SOLE: 0.2, SOLE_T: 0.4, // unterste zwei Schichten ringsum schmaler: Die erste Schicht drückt sich breit (mm)
  LAND: 1.0, // mm: dünnste Geländewand neben oder zwischen der Nut
  ISLAND: 8, // mm²: kleinere Geländeinseln in einer Schleife gehören zum Streifen
  PIECE: 6, // mm²: kleinere Stücke des Streifens entfallen
  THIN: 1.2, // mm: Wo die Markierung den Streifen schmaler machte, wird er unterbrochen
  SMOOTH: 0.8, // mm: so stark wird die Linie geglättet
};

/** Linie in gleichen Schritten abtasten. */
function resample(pts, step) {
  const out = [pts[0]];
  let left = step;
  for (let i = 1; i < pts.length; i++) {
    let [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    let L = Math.hypot(bx - ax, by - ay);
    while (L >= left) {
      const t = left / L;
      ax += (bx - ax) * t; ay += (by - ay) * t; L -= left; left = step;
      out.push([ax, ay]);
    }
    left -= L;
  }
  const e = pts[pts.length - 1], z = out[out.length - 1];
  if (Math.hypot(e[0] - z[0], e[1] - z[1]) > 0.2 * step) out.push(e);
  return out;
}

/** GPS-Zacken glätten: Der Streifen soll sich ohne Haken in die Nut schieben lassen. Anfang und Ende bleiben, wo sie sind. */
export function smoothPath(pts, sigma = EINLAGE.SMOOTH, step = 0.25) {
  if (pts.length < 3) return pts;
  const P = resample(pts, step), n = P.length;
  if (n < 5) return P;
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = Math.min(sigma, (Math.min(i, n - 1 - i) * step) / 2) / step;
    if (s < 0.3) { out.push(P[i]); continue; }
    const r = Math.min(Math.ceil(3 * s), i, n - 1 - i);
    let x = 0, y = 0, w = 0;
    for (let t = -r; t <= r; t++) { const k = Math.exp(-(t * t) / (2 * s * s)); x += k * P[i + t][0]; y += k * P[i + t][1]; w += k; }
    out.push([x / w, y / w]);
  }
  return simplifyLine(out, 0.02);
}

/** Stellen für die Klemmnasen: [{ p, n (Normale zur Seite der Nase) }], abwechselnd links und rechts. */
function noseSpots(lines) {
  const E = EINLAGE, out = [];
  let side = 1;
  for (const { pts } of lines) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (L < 8) continue;
    const k = Math.max(2, Math.round(L / E.NOSE_EVERY)), d = L / k;
    let s = 0, next = d / 2;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay);
      if (l < 1e-9) continue;
      while (next <= s + l && next < L) {
        const t = (next - s) / l, nx = -(by - ay) / l, ny = (bx - ax) / l;
        out.push({ p: [ax + (bx - ax) * t, ay + (by - ay) * t], n: [nx * side, ny * side] });
        side = -side; next += d;
      }
      s += l;
    }
  }
  return out;
}

/**
 * Versatz mit Gegenprobe. Clipper rechnet in sehr seltenen Fällen verkehrt herum (Liste_naechste_Version.md, Punkt 10) –
 * dann wäre die Nut enger als der Streifen, und das fiele erst nach dem Druck auf. Liegt das Ergebnis auf der falschen Seite,
 * entsteht es Stück für Stück neu: Außenkontur und Löcher einzeln, ohne Splitter. raw: nur für den Test austauschbar.
 */
export function grow(cs, d, join = 'Round', seg = 32, raw = G.offset2) {
  if (cs.isEmpty() || !d) return cs;
  const out = raw(cs, d, join, seg), a = cs.area();
  if (d > 0 ? out.area() > a : out.area() < a) return out;
  const parts = cs.decompose();
  for (const q of parts) G.track(q);
  return G.union2(parts.map((q) => {
    const rings = q.toPolygons().filter((r) => Math.abs(signedArea(r)) > 1e-4);
    const shell = G.poly2(rings.filter((r) => signedArea(r) > 0)), holes = G.poly2(rings.filter((r) => signedArea(r) < 0).map((r) => r.slice().reverse()));
    return G.diff2(G.offset2(shell, d, join, seg), G.offset2(holes, -d, join, seg));
  }));
}
/** Lücken und Wände schmaler als w schließen. */
const close = (cs, w, seg) => G.simplify2(grow(grow(cs, w / 2, 'Round', seg), -w / 2, 'Round', seg), 0.005);
/** Stege schmaler als w wegnehmen. */
const open = (cs, w, seg) => G.simplify2(grow(grow(cs, -w / 2, 'Round', seg), w / 2, 'Round', seg), 0.005);

/** Löcher (Geländeinseln) füllen, die zu klein oder zu schmal zum Stehen sind. */
function fillIslands(cs) {
  const polys = cs.toPolygons(), holes = polys.filter((r) => signedArea(r) < 0);
  const gone = holes.filter((r) => {
    if (-signedArea(r) < EINLAGE.ISLAND) return true;
    const h = G.poly2([r]);
    return G.offset2(h, -0.8, 'Round', 16).isEmpty();
  });
  return gone.length ? G.union2([cs, G.poly2(gone)]) : cs;
}

/** Nur Teilflächen behalten, die die Strecke berührt (body): wirft Reste weg, die beim Schließen am Rand entstehen. */
function touching(cs, body, minArea) {
  const parts = cs.decompose();
  for (const q of parts) G.track(q);
  return G.union2(parts.filter((q) => q.area() >= minArea && !G.inter2(q, body).isEmpty()));
}

/**
 * Grundrisse von Streifen und Nut. lines: [{ pts }] in mm (geglättet), marks: Konturen von Start und Ziel, w: Breite,
 * play: Spiel je Seite, noses: Klemmnasen, inner: Kartenfläche, framed: liegt ringsum ein Rahmen?, taken: Fläche der
 * Markierung (dort läuft keine Nut), cut: so viel hört der Streifen am Kartenrand früher auf (mehrere Karten: Fuge).
 * Rückgabe: { strip, sole (unterste Schichten), noses, groove, spots } oder null, wenn nichts übrig bleibt.
 */
export function insertShapes({ lines, marks = [], w, play, noses = true, inner, framed = true, cut = 0, taken = null }) {
  const E = EINLAGE;
  const body = G.poly2([...strokeContours(lines.map((l) => ({ pts: l.pts, w }))), ...marks], 'NonZero');
  if (G.inter2(body, inner).isEmpty()) return null;
  // Rand der Karte mitrechnen: Zwischen Nut und Rahmen soll keine hauchdünne Geländewand stehen bleiben
  const rim = G.diff2(grow(inner, 3, 'Miter'), inner);
  let wide = close(G.union2([grow(body, play, 'Round', 32), rim]), E.LAND, 32);
  wide = fillIslands(wide);
  wide = touching(G.diff2(wide, rim), body, 1);
  // Außerhalb der Karte läuft die Strecke weiter – sonst bekäme der Streifen am Rand eine Rundung
  wide = G.union2([wide, grow(body, play, 'Round', 32)]);
  let strip = grow(wide, -play, 'Round', 32);
  const rand = framed ? grow(inner, -play, 'Miter') : cut > 0 ? grow(inner, -cut, 'Miter') : inner;
  strip = G.inter2(strip, rand);
  if (taken && !taken.isEmpty()) strip = G.diff2(strip, grow(taken, play, 'Round', 32));
  strip = G.clean2(open(strip, E.THIN, 24), E.PIECE);
  if (strip.isEmpty()) return null;
  let groove = G.inter2(grow(strip, play, 'Round', 32), inner);
  if (taken && !taken.isEmpty()) groove = G.diff2(groove, taken);
  const sole = grow(strip, -E.SOLE, 'Round', 24);
  let grip = G.empty2(), n = 0;
  if (noses) {
    // Nase nur, wo hinter der Nutwand mindestens LAND Millimeter Gelände stehen
    const land = G.diff2(inner, groove), list = [];
    for (const { p, n: [nx, ny] } of noseSpots(lines)) {
      const at = (d) => [p[0] + nx * d, p[1] + ny * d];
      const [bx, by] = at(w / 2 + play + E.LAND / 2 + 0.1), back = G.circle2(E.LAND / 2, 12, bx, by);
      if (G.diff2(back, land).area() > 0.02 * back.area()) continue;
      const [cx, cy] = at(w / 2 + E.NOSE - E.NOSE_R), nose = G.circle2(E.NOSE_R, 24, cx, cy);
      if (G.inter2(nose, strip).area() < 0.5 * nose.area()) continue; // hier ist der Streifen unterbrochen (Markierung, Kartenrand)
      list.push(nose); n++;
    }
    // in engen Bögen und an Kreuzungen nie weiter als NOSE über den Rand des Streifens
    if (list.length) grip = G.inter2(G.inter2(G.union2(list), grow(strip, E.NOSE, 'Round', 24)), cut > 0 ? rand : inner);
    if (taken && !taken.isEmpty()) grip = G.diff2(grip, grow(taken, play, 'Round', 32));
  }
  return { strip, sole, noses: grip, groove, spots: n };
}

/**
 * Körper des Streifens. solid(dz): Gelände von zW bis zur Oberfläche + dz (Manifold), zW: Oberkante des Sockels, top: über dem
 * höchsten Punkt. Rückgabe: Manifold mit der Unterkante bei zW.
 */
export function insertSolid(S, solid, rise, zW, top) {
  const E = EINLAGE;
  const body = G.inter3(solid(rise), G.stack3([[zW, zW + E.SOLE_T, S.sole], [zW + E.SOLE_T, top, S.strip]]));
  if (S.noses.isEmpty()) return body;
  const grip = G.inter3(solid(-E.NOSE_BELOW), G.slab(S.noses, zW + E.NOSE_FROM, top));
  return grip.isEmpty() ? body : G.union3([body, grip]);
}
