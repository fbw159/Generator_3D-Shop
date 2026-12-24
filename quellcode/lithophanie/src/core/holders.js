// -*- coding: utf-8 -*-
// holders.js – Halterungen, die sich an Größe und Form der Lithophanie anpassen
//
// Konstruiert mit Manifold (robuste Boolesche Operationen, immer geschlossene Körper).
// Koordinaten wie die Lithophanie im Zusammenbau: z = 0 ist die Tischfläche, der Betrachter
// steht bei −y. Alle Halterungen werden in genau dieser Lage gedruckt (Öffnungen oben,
// keine Überhänge, keine Stützen) – nur Deckel und Kopfring der Lampe werden umgedreht gedruckt.
// Jede Funktion liefert ein Dreiecksnetz {pos, idx} und gibt den WASM-Speicher wieder frei.
// Mit o.mark steht „NUR LED“ vertieft in jeder Schale und Mulde, bei Füßen ohne Licht hinter dem Bild (nurled.js); die
// Halterung nennt dann unter mark, wo und wie hoch.

import { TEALIGHT } from './light.js';
import { markCup, markWell, markFoot } from './nurled.js';

export const FLOOR = 2.0;   // Boden unter Schlitz und Mulde
export const PUSH_D = 14;   // Drückloch unter jeder Teelicht-Mulde (zum Herausschieben)

export const round02 = (v) => Math.round(v / 0.2) * 0.2;    // auf Schichthöhe 0,2 mm
export const BED_FREE = 252;  // nutzbare Plattenbreite für Teile ohne Rand (P1S 256 mm, 2 mm Abstand)

/** Sammelt erzeugte WASM-Objekte, um sie am Ende freizugeben. */
export function scope() {
  const list = [];
  const T = (o) => { list.push(o); return o; };
  T.free = () => { for (const o of list) { try { o.delete(); } catch (e) { /* schon frei */ } } list.length = 0; };
  return T;
}

/** Konvexen Umriss (CrossSection) als Prisma mit Fase oben und kleiner Fase unten. */
export function chamferPrism(MF, T, cs, h, cTop = 1.0, cBot = 0.4) {
  const pts = [];
  const add = (c, z) => { for (const poly of c.toPolygons()) for (const [x, y] of poly) pts.push([x, y, z]); };
  add(cBot > 0 ? T(cs.offset(-cBot, 'Round', 2, 96)) : cs, 0);
  add(cs, cBot);
  add(cs, h - cTop);
  add(cTop > 0 ? T(cs.offset(-cTop, 'Round', 2, 96)) : cs, h);
  return T(MF.Manifold.hull(pts));
}

export function roundedRect(MF, T, w, d, r, cx = 0, cy = 0) {
  r = Math.max(0.01, Math.min(r, w / 2 - 0.01, d / 2 - 0.01));
  const sq = T(MF.CrossSection.square([w - 2 * r, d - 2 * r], true));
  return T(T(sq.offset(r, 'Round', 2, 64)).translate([cx, cy]));
}

function box(MF, T, x0, y0, z0, x1, y1, z1) {
  return T(T(MF.Manifold.cube([x1 - x0, y1 - y0, z1 - z0], false)).translate([x0, y0, z0]));
}

function cyl(MF, T, x, y, z0, h, r, seg = 96) {
  return T(T(MF.Manifold.cylinder(h, r, r, seg, false)).translate([x, y, z0]));
}

export function segs(r) { return Math.max(64, Math.min(720, Math.ceil(2 * Math.PI * r / 0.8))); }

/** Schlitztiefe aus der Höhe der Lithophanie (5–9 mm). */
export function autoSlotDepth(height) {
  return Math.min(9, Math.max(5, round02(4 + 0.03 * height)));
}

// --------------------------------------------------------------------------------------
// Teelichter: Anzahl und Lage (reine Rechnung, ohne Manifold – auch für Tests)
// --------------------------------------------------------------------------------------
export const LIGHT_PITCH = 80;   // etwa ein Teelicht je 80 mm Bildbreite
export const LIGHT_GAP = 8;      // Steg zwischen zwei Mulden (mm)
export const LIGHT_WEB = 3;      // Steg zwischen Schlitz und Mulde (mm)

/**
 * x-Lage der Teelichter hinter einer flachen Lithophanie.
 * zone: [xa, xb] – Bereich hinter dem Bild, der Licht braucht (Bildbreite im unteren Drittel).
 * count 0 (automatisch): eines je etwa 80 mm, höchstens drei. Sonst genau count Stück.
 * Gleichmäßig über die Zone verteilt, nie enger als Muldendurchmesser + 8 mm Steg – reicht die
 * Zone dafür nicht, stehen sie in diesem Mindestabstand mittig (der Sockel wird breiter).
 */
export function flatLightXs(zone, lightD, count = 0) {
  const [xa, xb] = zone;
  const zw = Math.max(0, xb - xa);
  const pitch = lightD + LIGHT_GAP;
  let n = count > 0 ? Math.round(count) : Math.min(3, Math.max(1, Math.round(zw / LIGHT_PITCH)));
  if (!(count > 0)) while (n > 1 && zw / n < pitch) n--;
  const s = n > 1 ? Math.max(zw / n, pitch) : 0;
  const mid = (xa + xb) / 2;
  const xs = [];
  for (let k = 0; k < n; k++) xs.push(mid + (k - (n - 1) / 2) * s);
  return xs;
}

/** Länge eines Leuchtsockels für diese Teelichter (jede Mulde mit mindestens 5 mm Wand; margin: beide Ränder zusammen). */
export function flatBaseLength(slotLen, panelW, xs, lightD, margin = 10) {
  const sl = slotLen + 0.6;
  let L = Math.max(sl + 8, Math.min(sl + 12, BED_FREE), 0.55 * panelW, 40);
  if (xs && xs.length) L = Math.max(L, 2 * Math.max(...xs.map(Math.abs)) + lightD + margin);
  return L;
}

/** Abstand eines Punktes (x, y) vom Ringausschnitt rin..rout, Winkel −half..half (0 = vorn, −y). */
export function bandDist(x, y, rin, rout, half) {
  const rho = Math.hypot(x, y);
  const phi = Math.atan2(x, -y);
  if (Math.abs(phi) <= half) {
    if (rho < rin) return rin - rho;
    if (rho > rout) return rho - rout;
    return 0;
  }
  let best = Infinity;
  for (const s of [-1, 1]) {
    const ux = Math.sin(s * half), uy = -Math.cos(s * half);
    const t = Math.min(rout, Math.max(rin, x * ux + y * uy));
    best = Math.min(best, Math.hypot(x - t * ux, y - t * uy));
  }
  return best;
}

/**
 * Teelichter in der Wölbung eines Bogens (Mittelpunkt des Bogens im Ursprung, Mitte vorn bei −y).
 * Sie stehen auf einem Kreis innerhalb des Bogens, gleichmäßig über den Bogen verteilt
 * (eines je etwa 80 mm Bogenlänge, höchstens drei), mit Steg zum Schlitz und untereinander.
 * Ein einzelnes Teelicht sitzt bei weit geschlossenen Bögen (ab 180°) im Mittelpunkt des Bogens.
 * Liefert {pts: [[x, y], …]} – leer mit Hinweis (reason), wenn kein Teelicht hineinpasst.
 */
export function arcLights(o) {
  if (o.count > 0) {
    // feste Anzahl: so viele wie gewünscht, sonst so viele wie hineinpassen
    for (let n = Math.round(o.count); n >= 1; n--) {
      const pts = arcPlaceN(o, n);
      if (pts) {
        const note = n < o.count ? `Für ${o.count} Teelichter ist der Bogen zu eng – ${n === 1 ? 'eines' : n} eingesetzt.` : null;
        return { pts, note };
      }
    }
  } else {
    const plan = arcLightPlan(o);
    if (plan.length) return { pts: plan };
  }
  // kleinste Breite (abgewickelt), bei der bei diesem Bogenwinkel ein Teelicht hineinpasst
  let need = null;
  for (let w = Math.ceil(o.R * o.alpha / 5) * 5 + 5; w <= 600; w += 5) {
    if (arcLightPlan({ ...o, R: w / o.alpha }).length) { need = w; break; }
  }
  return {
    pts: [],
    reason: 'Für ein Teelicht ist der Bogen zu eng' + (need ? ` – bei diesem Bogenwinkel ab etwa ${need} mm Breite.` : '.') +
      ' Breiter machen oder den Bogenwinkel verkleinern; bis dahin ohne Teelicht-Mulde.',
  };
}

/**
 * Genau n Teelichter im Bogen: auf einem Kreis um den Bogenmittelpunkt, die Mitten innerhalb des
 * Bogenwinkels, Steg zum Schlitz und untereinander. Gesucht wird vom bequemen Abstand zur
 * Innenfläche bis zum kleinsten (3 mm Steg). Liefert Punkte oder null.
 */
function arcPlaceN({ R, alpha, frameT, clearance: c, lightD }, n) {
  const Rp = lightD / 2;
  const rin = R - c / 2, rout = R + frameT + c / 2;
  const half = alpha / 2 + 0.3 / R;
  const fits = ([x, y]) => bandDist(x, y, rin, rout, half) >= Rp + LIGHT_WEB - 1e-6;
  const pitch = lightD + LIGHT_GAP;
  const dmin = c / 2 + LIGHT_WEB + Rp;
  const dist = Math.max(dmin, Math.min(0.5 * R, dmin + 12));
  if (n === 1) {
    for (const q of alpha >= Math.PI ? [[0, 0], [0, -(R - dist)]] : [[0, -(R - dist)]]) if (fits(q)) return [q];
    return null;
  }
  for (let r = R - dist; r <= R - dmin + 1e-9; r += 0.5) {
    if (r <= 0 || pitch > 2 * r) continue;
    const dAng = Math.max(alpha / n, 2 * Math.asin(pitch / (2 * r)));
    if ((n - 1) * dAng > alpha + 1e-9) continue;              // Mitten bleiben innerhalb des Bogens
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = (k - (n - 1) / 2) * dAng;
      pts.push([r * Math.sin(t), -r * Math.cos(t)]);
    }
    // alle Paare prüfen – bei weiten Bögen kommen sich die äußeren hinten herum wieder nahe
    let apart = true;
    for (let i = 0; i < n && apart; i++) for (let j = i + 1; j < n; j++) {
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < pitch - 1e-9) { apart = false; break; }
    }
    if (apart && pts.every(fits)) return pts;
  }
  return null;
}

function arcLightPlan({ R, alpha, frameT, clearance: c, lightD }) {
  const Rp = lightD / 2;
  const rin = R - c / 2, rout = R + frameT + c / 2;
  const half = alpha / 2 + 0.3 / R;
  const fits = ([x, y]) => bandDist(x, y, rin, rout, half) >= Rp + LIGHT_WEB - 1e-6;
  const dmin = c / 2 + LIGHT_WEB + Rp;                         // Innenfläche -> Mitte Teelicht
  const dist = Math.max(dmin, Math.min(0.5 * R, dmin + 12));
  const rL = R - dist;
  for (let n = Math.min(3, Math.max(1, Math.round(R * alpha / LIGHT_PITCH))); n >= 1; n--) {
    if (n === 1) {
      for (const q of alpha >= Math.PI ? [[0, 0], [0, -rL]] : [[0, -rL]]) if (fits(q)) return [q];
      continue;
    }
    if (rL <= 0 || 2 * rL * Math.sin(alpha / (2 * n)) < lightD + LIGHT_GAP) continue;
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = -alpha / 2 + (k + 0.5) * alpha / n;
      pts.push([rL * Math.sin(t), -rL * Math.cos(t)]);
    }
    if (pts.every(fits)) return pts;
  }
  return [];
}

/** Kleinster Außendurchmesser einer Lampe, in deren Sockel n Teelichter passen. */
export function lampMinDiameter({ frameT, clearance: c, lightD }, n = 1) {
  const rho = n > 1 ? (lightD + LIGHT_GAP) / (2 * Math.sin(Math.PI / n)) : 0;
  return Math.ceil(2 * (rho + lightD / 2 + 1.6 + c / 2 + frameT));
}

/**
 * Teelichter im Lampensockel: eines in der Mitte, oder n auf einem Kreis – so nah an der Mitte wie
 * der Steg von 8 mm erlaubt (gleichmäßiges Licht ringsum). count 0 = automatisch (eines). front: das erste steht vorn, wo
 * auch die Mitte eines Bildes ist (seit 3.10), sonst wie bisher dazwischen.
 * Liefert {pts, rho, note} – pts leer mit reason, wenn nicht einmal eines hineinpasst.
 */
export function lampLights({ Rin, frameT, clearance: c, lightD, count, front = false }) {
  const rp = lightD / 2, rgi = Rin - c / 2;
  const rhoMax = rgi - 1.6 - rp;
  const want = count > 0 ? Math.round(count) : 1;
  if (rhoMax < 0) {
    return { pts: [], rho: 0, reason: `Für ein Teelicht ist die Lampe zu schmal – ab Ø ${lampMinDiameter({ frameT, clearance: c, lightD })} mm passt es hinein. Bis dahin hat der Sockel keine Mulde.` };
  }
  for (let n = want; n >= 1; n--) {
    const rho = n > 1 ? (lightD + LIGHT_GAP) / (2 * Math.sin(Math.PI / n)) : 0;
    if (rho > rhoMax + 1e-9) continue;
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = (front ? 0 : Math.PI / n) + 2 * Math.PI * k / n;       // sonst: zwei links und rechts, drei hinten + vorn links/rechts
      pts.push(n === 1 ? [0, 0] : [rho * Math.sin(t), -rho * Math.cos(t)]);
    }
    const note = n < want ? `Für ${want} Teelichter ist die Lampe zu schmal – ${n === 1 ? 'eines' : n} eingesetzt (${want} passen ab Ø ${lampMinDiameter({ frameT, clearance: c, lightD }, want)} mm).` : null;
    return { pts, rho, note };
  }
  return { pts: [[0, 0]], rho: 0, note: null };
}

// --------------------------------------------------------------------------------------
// Teelicht auf einer Säule (Leuchtsockel und Bogenfuß): Lage und Körper
// --------------------------------------------------------------------------------------
// Flach im Sockel (Mulde) steht das Teelicht dicht hinter der Unterkante: Oben kommt in hohen Bildern kaum etwas an. Auf der
// Säule steht die Flamme auf halber Bildhöhe und weiter weg. Aufrecht würde das Gehäuse dort die untere Bildhälfte
// beschatten, deshalb ist die Schale zum Bild geneigt. Bei 45° hat nichts mehr als 45° Überhang, gedruckt wird ohne Stützen.
// Ein Drückloch wie in der Mulde hilft auf der Säule nicht: Das Gehäuse schaut rund 1 cm aus der Schale und lässt sich greifen.
export const CUP = {
  depth: 7,     // Tiefe der Schale (mm)
  floor: 2.4,   // Boden der Schale
  wall: 3,      // Wand der Schale
  rim: 0.8,     // Fase am Rand
  neck: 0.64,   // Hals der Säule, Anteil der Schale (Ø 47 mm -> 30 × 21 mm)
  foot: 5,      // Rand der Sockelplatte um den Fuß
  plate: 3,     // Dicke der Sockelplatte hinter dem Schlitz (vorn ist der Sockel so hoch, wie der Schlitz tief ist)
  fillet: 3.4,  // Kehle am Fuß
};
export const COLUMN_PITCH = 90;   // Bogen: etwa ein Teelicht je 90 mm Bogenlänge (mehr leuchten heller, aber weniger gleichmäßig)
const RAD = Math.PI / 180;

/**
 * Regel für die Flamme auf der Säule. o: {z0 (Unterkante des Bildes über dem Tisch), ih (Bildhöhe), up (Anteil der Bildhöhe),
 * dist (Abstand vom Bild, 0 = automatisch), back (Abstand als Anteil der Bildhöhe), near, far (Grenzen dafür), lightD}, tilt in
 * Grad. R: Radius eines Bogens – dort steht das Teelicht im Mittelpunkt (überall gleich weit weg), höchstens far vom Bild.
 * Liefert {d (Abstand der Flamme von der Bildrückseite), z (Höhe über dem Tisch)}.
 */
export function flameRule(o, tilt, R = 0) {
  const d = o.dist > 0 ? Math.max(20, o.dist) : R ? Math.min(R, o.far) : Math.min(o.far, Math.max(o.near, o.back * o.ih));
  // nach unten reicht das Licht nur bis zum Schatten des eigenen Gehäuses (etwa 25° unter der Waagerechten, dazu die Neigung)
  const reach = d * Math.tan(Math.min(80, tilt + 25) * RAD);
  const zMin = FLOOR + o.lightD / 2 * Math.sin(tilt * RAD) + TEALIGHT.flame * Math.cos(tilt * RAD);     // Mulde bleibt über dem Boden
  return { d, z: Math.max(zMin, o.z0 + Math.min(o.up * o.ih, reach)) };
}

/** Teelicht mit der Flamme in F, geneigt um tilt Grad in Richtung (ux, uy): {foot, flame, axis, tilt}. */
export function tiltedLight(F, tilt, ux = 0, uy = -1) {
  const s = Math.sin(tilt * RAD), c = Math.cos(tilt * RAD), axis = [ux * s, uy * s, c];
  return { flame: F, axis, tilt, foot: F.map((v, i) => v - TEALIGHT.flame * axis[i]) };
}

/** Kreis senkrecht zur Achse a um den Punkt c (n Punkte [x, y, z]). */
function tiltedCircle(c, a, r, n = 96) {
  const s = Math.hypot(a[0], a[1]);
  const e1 = s > 1e-9 ? [-a[1] / s, a[0] / s, 0] : [1, 0, 0];
  const e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]];
  const out = [];
  for (let k = 0; k < n; k++) {
    const t = 2 * Math.PI * k / n, p = Math.cos(t) * r, q = Math.sin(t) * r;
    out.push([c[0] + p * e1[0] + q * e2[0], c[1] + p * e1[1] + q * e2[1], c[2] + p * e1[2] + q * e2[2]]);
  }
  return out;
}
const along = (l, s) => l.foot.map((v, i) => v + s * l.axis[i]);     // Punkt auf der Achse, s mm über dem Muldenboden

/** Umriss der Schale von oben (Ellipse unter ihrem Boden), auf scale verkleinert und um grow mm erweitert: [[x, y], …]. */
export function columnOutline(l, lightD, grow = 0, scale = 1, n = 96) {
  const c = along(l, -CUP.floor);
  return tiltedCircle(c, l.axis, (lightD / 2 + CUP.wall) * scale, n).map(([x, y]) => {
    const dx = x - c[0], dy = y - c[1], r = Math.hypot(dx, dy) || 1;
    return [x + grow * dx / r, y + grow * dy / r];
  });
}

/** Punkte, die Säule, Mulde und Teelicht von oben einnehmen – für den Abstand zu Schlitz und Bild. */
export function columnFootprint(l, lightD, n = 24) {
  const R = lightD / 2 + CUP.wall, pts = columnOutline(l, lightD, 0, 1, n);
  for (const [s, r] of [[CUP.depth, R], [TEALIGHT.body, lightD / 2]]) for (const [x, y] of tiltedCircle(along(l, s), l.axis, r, n)) pts.push([x, y]);
  return pts;
}

/** Maß und Lage der Säule unter der Schale: Hals (scale 0.64), wenn darunter genug Höhe ist, sonst senkrecht nach unten. */
function columnShape(l, lightD, h) {
  const Ro = lightD / 2 + CUP.wall, s = Math.hypot(l.axis[0], l.axis[1]);
  const low = along(l, -CUP.floor)[2] - Ro * s;                              // tiefster Punkt der Schale
  const flare = Ro * (1 - CUP.neck);                                         // unter 45° vom Hals zur Schale
  return low - flare > h + CUP.fillet + 4 ? { low, scale: CUP.neck, zNeck: low - flare } : { low, scale: 1, zNeck: null };
}

/** Körper einer Säule mit Schale: {add: [Körper], cut: Körper}; h: Oberkante der Sockelplatte unter ihr. */
function columnSolid(MF, T, l, lightD, h) {
  const Rp = lightD / 2, Ro = Rp + CUP.wall, seg = 96;
  const hull = (pts) => T(MF.Manifold.hull(pts)), at = (pts, z) => pts.map(([x, y]) => [x, y, z]);
  const under = tiltedCircle(along(l, -CUP.floor), l.axis, Ro, seg);
  const { low, scale, zNeck } = columnShape(l, lightD, h);
  const col = columnOutline(l, lightD, 0, scale);
  const add = [hull([...under, ...tiltedCircle(along(l, CUP.depth - CUP.rim), l.axis, Ro, seg), ...tiltedCircle(along(l, CUP.depth), l.axis, Ro - CUP.rim, seg)])];
  if (zNeck !== null) {
    // Hals: unten senkrecht, dann unter 45° zum Rand der Schale. Darüber steht die Schale senkrecht auf ihrem Umriss.
    add.push(hull([...at(col, 0), ...at(col, zNeck)]), hull([...at(col, zNeck), ...at(under, low), ...under]));
  } else add.push(hull([...under, ...under.map(([x, y, z]) => [x, y, Math.min(0, z)])]));
  const k = zNeck !== null ? CUP.fillet : Math.min(CUP.fillet, low - h);
  if (k > 0.6) {
    const a = columnOutline(l, lightD, k, scale);                            // Kehle am Fuß der Säule (45°)
    add.push(hull([...at(a, h - 0.5), ...at(a, h), ...at(col, h + k)]));
  }
  return { add, cut: hull([...tiltedCircle(l.foot, l.axis, Rp, segs(Rp)), ...tiltedCircle(along(l, CUP.depth + 25), l.axis, Rp, segs(Rp))]) };
}

/** Sockel mit Säulen: vorn ein Balken um den Schlitz (Umriss front, Höhe h), dahinter eine dünne Platte bis unter die Säulen. */
function columnBase(MF, T, front, lights, lightD, h, slotCut, withMark) {
  const low = Math.min(CUP.plate, h), hull = T(MF.CrossSection.hull([front]));
  const feet = lights.map((l) => T(new MF.CrossSection([ccw(columnOutline(l, lightD, CUP.foot, columnShape(l, lightD, low).scale))])));
  let bar = chamferPrism(MF, T, hull, h, 1.2, 0.4);
  if (hull.area() > front.area() + 1) {
    // Bogen: der Balken folgt der Wölbung, innen bleibt nur die Platte
    const inside = T(T(hull.offset(1, 'Round', 2, 48)).subtract(front));
    bar = T(bar.subtract(T(T(inside.extrude(h)).translate([0, 0, low]))));
  }
  const add = [bar, chamferPrism(MF, T, T(MF.CrossSection.hull([front, ...feet])), low, 0.8, 0.4)], cut = [slotCut];
  let mark = null;
  for (const l of lights) {
    const c = columnSolid(MF, T, l, lightD, low); add.push(...c.add); cut.push(c.cut);
    if (withMark && (mark = markCup(MF, T, l, lightD / 2, CUP.floor))) cut.push(mark.cut);
  }
  const res = T(T(T(MF.Manifold.union(add)).subtract(T(MF.Manifold.union(cut)))).trimByPlane([0, 0, 1], 0));
  const bb = res.boundingBox();
  return { mesh: toMesh(res), size: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]), mark: told(mark) };
}
/** Was über die Prägung gemeldet wird: {where, cap} oder null. */
const told = (m) => (m ? { where: m.where, cap: m.cap } : null);
/** Punktliste gegen den Uhrzeigersinn. */
function ccw(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? pts.slice().reverse() : pts;
}

/** Leuchtsockel mit Säulen. o wie flatStand, dazu lights: [{foot, flame, axis, tilt}] aus lightPlan() (model.js). */
export function flatColumnStand(MF, o) {
  const T = scope();
  try {
    const c = o.clearance, sl = o.slotLen + 0.6, h = round02(o.slotDepth + FLOOR);
    const yS0 = -o.frameT - c / 2, yS1 = c / 2, L = flatBaseLength(o.slotLen, o.panelW, null, o.lightD);
    const y0 = yS0 - Math.min(15, Math.max(5, 0.06 * o.panelH)), y1 = yS1 + 6;                         // Rand vorn wächst mit der Höhe
    const front = roundedRect(MF, T, L, y1 - y0, 5, 0, (y0 + y1) / 2);
    const slot = box(MF, T, -sl / 2, yS0, h - o.slotDepth, sl / 2, yS1, h + 1);
    const { mesh, size, mark } = columnBase(MF, T, front, o.lights, o.lightD, h, slot, o.mark);
    return { mesh, name: 'Leuchtsockel', slotFloorZ: h - o.slotDepth, height: h, size, mark, column: true, lean: true, fill: 0.36, slot: { len: sl, width: o.frameT + c, depth: o.slotDepth } };
  } finally { T.free(); }
}

/** Bogenfuß mit Säulen. o wie arcStand, dazu lights aus lightPlan(). */
export function arcColumnStand(MF, o) {
  const T = scope();
  try {
    const c = o.clearance, h = round02(o.slotDepth + FLOOR), d = 0.3 / o.R;
    const slotCS = T(new MF.CrossSection([arcBand(o.R - c / 2, o.R + o.frameT + c / 2, -o.alpha / 2 - d, o.alpha / 2 + d)]));
    const slot = T(T(slotCS.extrude(o.slotDepth + 1)).translate([0, 0, h - o.slotDepth]));
    const { mesh, size, mark } = columnBase(MF, T, T(slotCS.offset(6, 'Round', 2, 96)), o.lights, o.lightD, h, slot, o.mark);
    return { mesh, name: 'Bogenfuss_mit_Teelicht', slotFloorZ: h - o.slotDepth, height: h, size, mark, column: true, lean: true, fill: 0.36 };
  } finally { T.free(); }
}

/**
 * Säulen in der Wölbung eines Bogens: nebeneinander, alle nach vorn geneigt, die Flammen im Mittelpunkt des Bogens oder
 * höchstens far vom Bild. Mehrere stehen den Seiten näher und deshalb etwas weiter hinten. Passt es nicht, rücken sie weiter
 * nach hinten, dann werden es weniger, zuletzt wird die Neigung kleiner. o: {R, alpha, frameT, clearance, lightD, count (0 = automatisch), rule (wie flameRule)}
 * Liefert {lights, note} oder {lights: [], reason}.
 */
export function arcColumns(o) {
  const { R, alpha, frameT, clearance: c, lightD } = o;
  const rin = R - c / 2, rout = R + frameT + c / 2, half = alpha / 2 + 0.3 / R;
  // Flamme nicht zu dicht am Bild: automatisch 0,4 R (höchstens 45 mm), bei fester Anzahl darf es enger werden
  const free = (o.count > 0 ? Math.min(20, 0.45 * R) : Math.min(Math.max(22, 0.4 * R), 0.6 * R, 45));
  const room = 2 * (R + frameT) * Math.sin(Math.min(alpha, Math.PI) / 2) + 24;       // höchstens so breit wie der Bogen, dazu 12 mm je Seite
  const place = (n, tilt) => {
    const rule = flameRule(o.rule, tilt, R);
    // dicht nebeneinander, bei flachen Bögen (bis 75°) wie beim geraden Bild über die Breite verteilt
    const pitch = Math.max(lightD + LIGHT_GAP, alpha <= 75 * RAD ? 2 * R * Math.sin(alpha / 2) / n : 0);
    if (n > 1 && (n - 1) * pitch + lightD + 2 * CUP.wall > room) return null;
    for (let y = -Math.max(0, R - rule.d) + (n > 1 ? Math.min(12, 0.1 * R) : 0); y <= 0.35 * R; y += 2) {
      const ls = Array.from({ length: n }, (_, k) => tiltedLight([(k - (n - 1) / 2) * pitch, y, rule.z], tilt));
      if (ls.every((l) => bandDist(l.flame[0], l.flame[1], rin, rout, half) >= free
        && columnFootprint(l, lightD).every(([px, py]) => bandDist(px, py, rin, rout, half) >= LIGHT_WEB))) return ls;
    }
    return null;
  };
  const tilts = [...new Set([o.rule.tilt, Math.min(o.rule.tilt, 30), Math.min(o.rule.tilt, 15), 0])];
  const want = o.count > 0 ? Math.round(o.count) : Math.min(3, Math.max(1, Math.round(R * alpha / COLUMN_PITCH)));
  for (let n = want; n >= 1; n--) for (const tilt of o.count > 0 || n === 1 ? tilts : tilts.slice(0, 1)) {
    const lights = place(n, tilt);
    if (lights) return { lights, note: o.count > 0 && n < want ? `Für ${want} Teelichter ist der Bogen zu eng – ${n === 1 ? 'eines' : n} eingesetzt.` : null };
  }
  return { lights: [], reason: 'Für ein Teelicht ist der Bogen zu eng. Breiter machen oder den Bogenwinkel verkleinern; bis dahin ohne Teelicht.' };
}

// --------------------------------------------------------------------------------------
// Flach: Standfuß und Leuchtsockel
// --------------------------------------------------------------------------------------
/**
 * o: {slotLen (Länge der Steckkante), panelW (Breite der Lithophanie), panelH, frameT, clearance,
 *     slotDepth, light (bool), lightD}
 * Die Lithophanie steht mit der Rückseite bei y = 0, Vorderseite bei y = −frameT.
 */
export function flatStand(MF, o) {
  const T = scope();
  try {
    const c = o.clearance;
    const sl = o.slotLen + 0.6;                    // Schlitzlänge (0,3 mm Luft je Seite)
    const h = round02(o.slotDepth + FLOOR);
    const yS0 = -o.frameT - c / 2, yS1 = c / 2;    // Schlitz von vorne bis hinten
    let L = flatBaseLength(o.slotLen, o.panelW, null, o.lightD);   // Stirnwände 6 mm (bei sehr breiten 4 mm)
    let y0, y1;
    const lights = [];
    if (!o.light) {
      const D = Math.min(70, Math.max(30, 0.25 * o.panelH + 15));
      const yc = -o.frameT / 2;
      y0 = yc - D / 2; y1 = yc + D / 2;
    } else {
      const R = o.lightD / 2;
      // vorn ein Rand, der mit der Höhe wächst (Kippsicherheit), hinten die Mulden
      y0 = yS0 - Math.min(15, Math.max(5, 0.06 * o.panelH));
      const yL = yS1 + LIGHT_WEB + R;               // 3 mm Steg zwischen Schlitz und Mulde
      y1 = yL + R + 4;
      const zone = o.lightZone || [-o.panelW / 2, o.panelW / 2];
      const xs = flatLightXs(zone, o.lightD, o.count || 0);
      for (const x of xs) lights.push([x, yL]);
      // Sockel so lang, dass jede Mulde ringsum mindestens 5 mm Wand hat
      L = flatBaseLength(o.slotLen, o.panelW, xs, o.lightD);
    }
    const D = y1 - y0;
    const outline = roundedRect(MF, T, L, D, 5, 0, (y0 + y1) / 2);
    const body = chamferPrism(MF, T, outline, h, 1.2, 0.4);
    const cut = [box(MF, T, -sl / 2, yS0, h - o.slotDepth, sl / 2, yS1, h + 1)];
    const lightPos = [];
    let mark = null;
    for (const [x, y] of lights) {
      cut.push(cyl(MF, T, x, y, FLOOR, h, o.lightD / 2, segs(o.lightD / 2)));
      cut.push(cyl(MF, T, x, y, -1, h + 2, PUSH_D / 2, 64));
      lightPos.push([x, y, FLOOR]);
      if (o.mark && (mark = markWell(MF, T, x, y, FLOOR, o.lightD / 2, FLOOR, PUSH_D / 2))) cut.push(mark.cut);
    }
    if (o.mark && !lights.length) {
      const slot = T(T(MF.CrossSection.square([sl, yS1 - yS0], true)).translate([0, (yS0 + yS1) / 2]));
      if ((mark = markFoot(MF, T, outline, slot, yS1, h, 1.2))) cut.push(mark.cut);
    }
    const res = T(body.subtract(T(MF.Manifold.union(cut))));
    return {
      mesh: toMesh(res), name: o.light ? 'Leuchtsockel' : 'Standfuss',
      slotFloorZ: h - o.slotDepth, height: h, size: [L, D, h], lights: lightPos, mark: told(mark),
      slot: { len: sl, width: o.frameT + c, depth: o.slotDepth },
    };
  } finally { T.free(); }
}

// --------------------------------------------------------------------------------------
// Bogen: Fuß mit gebogenem Schlitz (und Teelicht-Mulde in der Wölbung)
// --------------------------------------------------------------------------------------
export function arcBand(r0, r1, th0, th1, step = 0.8) {
  const n = Math.max(8, Math.ceil(Math.abs(th1 - th0) * r1 / step));
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = th0 + (th1 - th0) * k / n;
    pts.push([r1 * Math.sin(t), -r1 * Math.cos(t)]);
  }
  for (let k = n; k >= 0; k--) {
    const t = th0 + (th1 - th0) * k / n;
    pts.push([r0 * Math.sin(t), -r0 * Math.cos(t)]);
  }
  return pts;
}

/** o: {R (Innenradius), alpha (rad), frameT, clearance, slotDepth, light, lightD} */
export function arcStand(MF, o) {
  const T = scope();
  try {
    const c = o.clearance;
    const h = round02(o.slotDepth + FLOOR);
    const d = 0.3 / o.R;
    const band = arcBand(o.R - c / 2, o.R + o.frameT + c / 2, -o.alpha / 2 - d, o.alpha / 2 + d);
    const slotCS = T(new MF.CrossSection([band]));
    const parts = [T(slotCS.offset(6, 'Round', 2, 96))];
    const plan = o.light ? arcLights(o) : { pts: [] };
    const Rp = o.lightD / 2;
    for (const [x, y] of plan.pts) parts.push(T(T(MF.CrossSection.circle(Rp + 5, 96)).translate([x, y])));
    if (!plan.pts.length) {
      // ohne Licht: etwas Fläche zur Wölbung hin für die Standfestigkeit
      parts.push(T(T(MF.CrossSection.circle(12, 48)).translate([0, -o.R + Math.min(0.5 * o.R, 30)])));
    }
    const outline = T(MF.CrossSection.hull(parts));
    const body = chamferPrism(MF, T, outline, h, 1.2, 0.4);
    const cut = [T(T(slotCS.extrude(o.slotDepth + 1)).translate([0, 0, h - o.slotDepth]))];
    const lightPos = [];
    let mark = null;
    for (const [x, y] of plan.pts) {
      cut.push(cyl(MF, T, x, y, FLOOR, h, Rp, segs(Rp)));
      cut.push(cyl(MF, T, x, y, -1, h + 2, PUSH_D / 2, 64));
      lightPos.push([x, y, FLOOR]);
      if (o.mark && (mark = markWell(MF, T, x, y, FLOOR, Rp, FLOOR, PUSH_D / 2))) cut.push(mark.cut);
    }
    if (o.mark && !plan.pts.length && (mark = markFoot(MF, T, outline, slotCS, -o.R + c / 2, h, 1.2))) cut.push(mark.cut);
    const res = T(body.subtract(T(MF.Manifold.union(cut))));
    const bb = res.boundingBox();
    return {
      mesh: toMesh(res), name: plan.pts.length ? 'Bogenfuss_mit_Teelicht' : 'Bogenfuss',
      slotFloorZ: h - o.slotDepth, height: h,
      size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], h], lights: lightPos, mark: told(mark),
      noLight: o.light && !plan.pts.length ? plan.reason : (plan.note || null),
    };
  } finally { T.free(); }
}

// --------------------------------------------------------------------------------------
// Zylinder: Lampensockel (Ringnut + Teelicht-Mulde, optional Podest), oben Deckel oder Kopfring
// --------------------------------------------------------------------------------------
/** o: {Rin, frameT, clearance, slotDepth, lightD, podest (mm über Sockel), wall, count (Teelichter, 0 = eines), front} */
export function lampBase(MF, o) {
  const T = scope();
  try {
    const c = o.clearance;
    const rgi = o.Rin - c / 2, rgo = o.Rin + o.frameT + c / 2;    // Nut innen/außen
    const wall = o.wall ?? 4;
    const Rb = rgo + wall;
    const h = round02(Math.max(o.slotDepth, 6) + FLOOR + 0.4);
    const zg = h - o.slotDepth;                                     // Nutboden
    const rp = o.lightD / 2;
    const podest = Math.max(0, o.podest || 0);
    const ct = 1.2;
    const plan = lampLights(o);
    if (!plan.pts.length) {
      // Teelicht passt nicht hinein: Sockel mit geschlossenem Boden, Hinweis an den Aufrufer
      const prof = [[0, 0], [Rb - 0.4, 0], [Rb, 0.4], [Rb, h - ct], [Rb - ct, h], [rgo, h], [rgo, zg], [rgi, zg], [rgi, h], [0, h]];
      let res = T(T(new MF.CrossSection([prof])).revolve(segs(Rb)));
      const mark = o.mark ? markWell(MF, T, 0, 0, h, rgi, h) : null;
      if (mark) res = T(res.subtract(mark.cut));
      return {
        mesh: toMesh(res), name: 'Lampensockel', slotFloorZ: zg, height: h, baseHeight: h,
        size: [2 * Rb, 2 * Rb, h], lights: [], radius: Rb, noLight: plan.reason, mark: told(mark),
      };
    }
    const hi = round02(h + podest);                                 // Oberkante der Insel (Auflage Teelicht)
    const zp = Math.max(FLOOR, hi - 6);                             // Boden der Mulden (6 mm tief)
    const prof = [[0, 0], [Rb - 0.4, 0], [Rb, 0.4], [Rb, h - ct], [Rb - ct, h], [rgo, h], [rgo, zg], [rgi, zg]];
    if (podest > 0) {
      const rCol = plan.rho + rp + 3;
      if (rCol >= rgi - 1.0) {                                       // Insel selbst wird zur Säule
        prof.push([rgi, hi - 0.8], [rgi - 0.8, hi]);
      } else {
        prof.push([rgi, h], [rCol, h], [rCol, hi - 0.8], [rCol - 0.8, hi]);
      }
    } else {
      prof.push([rgi, hi]);
    }
    prof.push([0, hi]);
    const body = T(T(new MF.CrossSection([prof])).revolve(segs(Rb)));
    const cut = [];
    let mark = null;
    for (const [x, y] of plan.pts) {
      cut.push(cyl(MF, T, x, y, zp, hi - zp + 1, rp, segs(rp)));
      cut.push(cyl(MF, T, x, y, -1, zp + 1.5, PUSH_D / 2, 64));
      if (o.mark && (mark = markWell(MF, T, x, y, zp, rp, zp, PUSH_D / 2))) cut.push(mark.cut);
    }
    const res = T(body.subtract(T(MF.Manifold.union(cut))));
    return {
      mesh: toMesh(res), name: 'Lampensockel', slotFloorZ: zg, height: hi, baseHeight: h,
      size: [2 * Rb, 2 * Rb, hi], lights: plan.pts.map(([x, y]) => [x, y, zp]), radius: Rb, mark: told(mark),
      noLight: plan.note || null,
    };
  } finally { T.free(); }
}

// Der Deckel ist weiß wie die Lithophanie: Er wirft das Licht zurück, das sonst oben hinausgeht (dort kommt rund doppelt so viel an),
// und niemand schaut von oben in den hellen Innenraum. 2,4 mm sind zwölf volle Schichten, sonst scheint das Füllmuster durch.
export const LID = {
  plate: 2.4,   // Dicke (mm)
  rim: 2.4,     // Rand außen um den Zylinder
  edge: 1,      // Fase an der Oberkante
  lead: 0.5,    // Fase innen am Rand, damit er leicht aufgleitet
};

/** Deckel der Lampe: geschlossen, liegt auf der Oberkante, der Rand greift depth mm außen herum. Gedruckt mit der Oberseite nach unten. */
export function lampLid(MF, o) {
  const T = scope();
  try {
    const rg = o.Rin + o.frameT + o.clearance / 2, ro = rg + LID.rim, depth = o.depth ?? 4, h = round02(LID.plate + depth);
    const prof = [[0, 0], [ro - LID.edge, 0], [ro, LID.edge], [ro, h - 0.6], [ro - 0.6, h], [rg + LID.lead, h], [rg, h - LID.lead], [rg, h - depth], [0, h - depth]];
    const res = T(T(new MF.CrossSection([prof])).revolve(segs(ro)));
    return { mesh: toMesh(res), name: 'Deckel', depth, height: h, roof: h - depth, size: [2 * ro, 2 * ro, h], radius: ro, solid: true, fill: 1 };
  } finally { T.free(); }
}

/** Kopfring (bis 3.9): deckt die Oberkante ab, oben offen. Wird mit der Nut nach oben gedruckt. */
export function topRing(MF, o) {
  const T = scope();
  try {
    const c = o.clearance;
    const rgi = o.Rin - c / 2, rgo = o.Rin + o.frameT + c / 2;
    const wall = 2.4, roof = 1.6;
    const depth = o.depth ?? 4;
    const h = round02(depth + roof);
    const ri = rgi - wall, ro = rgo + wall;
    const prof = [
      [ri + 0.4, 0], [ro - 0.4, 0], [ro, 0.4], [ro, h - 0.6], [ro - 0.6, h],
      [rgo, h], [rgo, h - depth], [rgi, h - depth], [rgi, h],
      [ri + 0.6, h], [ri, h - 0.6], [ri, 0.4],
    ];
    const res = T(T(new MF.CrossSection([prof])).revolve(segs(ro)));
    return { mesh: toMesh(res), name: 'Kopfring', depth, height: h, roof: h - depth, size: [2 * ro, 2 * ro, h], radius: ro };
  } finally { T.free(); }
}

// --------------------------------------------------------------------------------------
/** Manifold -> {pos, idx} (Float32/Uint32) */
export function toMesh(m) {
  const g = m.getMesh();
  const np = g.numProp;
  const n = g.vertProperties.length / np;
  let pos;
  if (np === 3) pos = new Float32Array(g.vertProperties);
  else {
    pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = g.vertProperties[i * np]; pos[i * 3 + 1] = g.vertProperties[i * np + 1]; pos[i * 3 + 2] = g.vertProperties[i * np + 2];
    }
  }
  return { pos, idx: new Uint32Array(g.triVerts) };
}

/** {pos, idx} -> Manifold (wirft bei nicht geschlossenem Netz). Aufrufer gibt mit .delete() frei. */
export function fromMesh(MF, mesh) {
  const m = new MF.Mesh({ numProp: 3, vertProperties: mesh.pos, triVerts: mesh.idx });
  m.merge();
  return new MF.Manifold(m);
}
