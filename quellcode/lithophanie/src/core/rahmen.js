// -*- coding: utf-8 -*-
// rahmen.js – Bilderrahmen mit Platz für LED-Leuchtplatten hinter einer flachen, rechteckigen Lithophanie
//
// Eigene Konstruktion. Vier Teile, alle ohne Stützen druckbar und ohne Kleber:
//   Vorderrahmen  Blende und Seitenwände in einem Stück, liegt beim Druck auf der Vorderseite
//   Lichtkasten   weiß; drückt die Lithophanie gegen die Blende und trägt die LED-Platten an schmalen Auflagen
//   Rückwand      rastet in den Vorderrahmen ein; Lüftung, Aufhänger, Kabelausgang – alles für hoch und quer
//   Rahmenfuß     zum Hinstellen (beim Aufhängen weglassen)
// Von vorn nach hinten: Blende – Lithophanie – Lichtraum – LEDs – Platte – Luft für Stecker und Kabel – Rückwand – Luft zur Wand.
//
// Wärme: LED-Platten dieser Art werden im Betrieb bis etwa 70 °C warm, PLA wird ab 55 bis 60 °C weich. Deshalb liegen die
// Platten nur an den kurzen Enden auf wenigen kleinen Flächen auf, werden hinten nur an Spitzen gehalten und haben rundum
// Luft. Die Rückwand sitzt 3 mm zurück und die Seitenwände haben hinten Aussparungen, damit auch an der Wand Luft durchzieht.
//
// Koordinaten der Konstruktion: Hochformat, von vorn gesehen x nach rechts, z nach oben, y nach hinten; Mitte des Rahmens bei
// x = z = 0, Rückseite der Lithophanie bei y = 0. Quer wird derselbe Rahmen um 90° gedreht zusammengebaut.

import { scope, chamferPrism, roundedRect, toMesh } from './holders.js';
import { LIGHT } from './light.js';
import { M } from './meshutil.js';

/**
 * LED-Platten: Bambu „Lithophane LED Backlight Board Kit“ (KC009: 2 Platten, KC010: 4 Platten). Größe und Abstand der LEDs sind
 * bekannt. Dicke, Platz für die Stecker und Abstand zum Bild stehen als Einstellungen im Generator (ledT, ledPlug, ledGap):
 * nach dem Kauf mit dem Messschieber messen.
 */
export const LED = {
  w: 48, l: 144,                    // eine Platte
  pitch: 12,                        // Abstand der LEDs
  high: 1.6,                        // so hoch stehen die LEDs über der Platte (geschätzt)
  color: 'neutral',                 // Lichtfarbe für die Vorschau (LIGHT_COLORS in ui/transmission.js), nicht angegeben
  plug: { end: 9, w: 14, l: 14 },   // Stecker hinten: vermutete Lage, Mitte 9 mm vom kurzen Ende, Fläche 14 × 14 mm
};

/** Größen: Lithophanie samt 2 mm Rand (kurze × lange Seite), Zahl der Platten, along: Richtung, in der die Platten liegen. */
export const FRAMES = {
  S: { a: 106, b: 156, boards: 2, along: 'b', name: 'Klein', kit: 'KC009' },
  M: { a: 156, b: 156, boards: 3, along: 'b', name: 'Quadratisch', kit: 'KC010, eine Platte bleibt übrig' },
  L: { a: 156, b: 207, boards: 4, along: 'a', name: 'Groß', kit: 'KC010' },
};

/** Maße des Rahmens in mm (Startwerte, bis zum ersten Testdruck). */
export const BOX = {
  border: 2,       // Rand der Lithophanie
  lip: 2,          // Dicke der Blende
  cover: 0.4,      // so weit deckt die Blende über den Rand hinaus ab
  bevel: 1.2,      // Schräge an der Bildkante
  wall: 2.2,       // Seitenwand
  play: 0.4,       // Luft um die Lithophanie, je Seite
  depth: 0.3,      // Luft in der Tiefe (Lithophanie, Lichtkasten)
  box: 2,          // Wand des Lichtkastens
  boxGap: 0.2,     // Luft Lichtkasten – Seitenwand, je Seite
  lid: 2,          // Rückwand
  lidGap: 0.25,    // Luft Rückwand – Seitenwand, je Seite
  recess: 3,       // so weit sitzt die Rückwand zurück
  clip: 0.7,       // Rastnase der Rückwand
  clipHalf: 14,    // halbe Länge einer Rastnase
  rest: 2,         // Auflage unter den Plattenenden
  boardGap: 0.6,   // Luft um die Platten, je Seite
  boardPlay: 0.3,  // Luft zwischen Platte und Haltespitze
  screw: 4.4, head: 9, headDeep: 3.5,       // Aufhänger: Schraube bis 4 mm, Kopf bis Ø 8,5 × 3 mm
  cable: 8,        // Breite des Kabelausgangs
  foot: { floor: 3, high: 8, front: 12, back: 25, gap: 0.25 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Alle Maße eines Rahmens. p: ledGap, ledT, ledPlug, frameT (Dicke des Rands der Lithophanie), rahmen, quer. */
export function frameDims(p) {
  const f = FRAMES[p.rahmen], B = BOX;
  const cx = f.a / 2 + B.play, cz = f.b / 2 + B.play;                          // Hohlraum, halbe Maße
  const yF = -(p.frameT + B.lip), yP = p.ledGap + LED.high;                     // Vorderseite des Rahmens, Vorderseite der Platte
  const yB = yP + p.ledT + p.ledPlug, yL = yB + B.lid, yE = yL + B.recess;      // Rückwand innen, außen, hinterste Kante
  const bx = cx - B.boxGap - B.box, bz = cz - B.boxGap - B.box;                 // Lichtkasten innen
  const half = f.boards * LED.w / 2;
  // s quer über die Platten, t entlang der Platten
  const map = f.along === 'b' ? (s, t) => [s, t] : (s, t) => [t, s];
  return { f, cx, cz, ox: cx + B.wall, oz: cz + B.wall, yF, yP, yB, yL, yE, bx, bz, half, map, is: f.along === 'b' ? bx : bz, it: f.along === 'b' ? bz : bx, lt: LED.l / 2,
    head: Math.min(B.headDeep, p.ledPlug - 2.4), depth: yE - yF };
}

/** Maße der Lithophanie für einen Rahmen: [Breite, Höhe]. */
export function framePanel(p) { const f = FRAMES[p.rahmen]; return p.quer ? [f.b, f.a] : [f.a, f.b]; }

// ---------------------------------------------------------------- Bausteine
const pts = (list, ys) => ys.flatMap((y) => list.map(([x, z]) => [x, y, z]));
const rect = (x, z) => [[-x, -z], [x, -z], [x, z], [-x, z]];

/** Kreisbogen-Umriss (x, z) in eine Platte von y0 bis y1. */
function plate(T, cs, y0, y1) { return T(T(T(cs.extrude(y1 - y0)).rotate([90, 0, 0])).translate([0, y1, 0])); }
function block(MF, T, x0, y0, z0, x1, y1, z1) { return T(T(MF.Manifold.cube([x1 - x0, y1 - y0, z1 - z0], false)).translate([x0, y0, z0])); }

/** Stellen, an denen die Platten aufliegen: [s, Seite (±1)] – an jeder Fuge und an den Ecken. */
function rests(d) {
  const out = [];
  for (const e of [-1, 1]) for (let k = 0; k <= d.f.boards; k++) out.push([(k - d.f.boards / 2) * LED.w, e]);
  return out;
}

/** Haltespitzen der Rückwand: Mitte (x, z). Nahe den Plattenenden, an den Ecken etwas nach innen. */
export function framePosts(d) {
  return rests(d).map(([s, e]) => d.map(Math.abs(s) > d.half - 1 ? Math.sign(s) * (d.half - 3) : s, e * (d.lt - 4)));
}

/** Die LED-Platten selbst, für Vorschau und Passprobe: [{at: Mitte (x, y, z), size}]. */
export function frameBoards(d, p) {
  return Array.from({ length: d.f.boards }, (_, k) => {
    const [x, z] = d.map((k - (d.f.boards - 1) / 2) * LED.w, 0), [w, h] = d.map(LED.w, LED.l);
    return { at: [x, d.yP + p.ledT / 2, z], size: [w - 0.2, p.ledT, h - 0.2] };
  });
}

/** Vermutete Lage der Stecker auf der Rückseite der Platten: [[x0, z0, x1, z1], …]. */
export function framePlugs(d) {
  const out = [];
  for (let k = 0; k < d.f.boards; k++) for (const e of [-1, 1]) {
    const s = (k - (d.f.boards - 1) / 2) * LED.w, t = e * (d.lt - LED.plug.end);
    const a = d.map(s - LED.plug.w / 2, t - LED.plug.l / 2), b = d.map(s + LED.plug.w / 2, t + LED.plug.l / 2);
    out.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
  }
  return out;
}

/** Aussparungen hinten in den Seitenwänden (Luft, Kabel): Bereich entlang einer Seite mit halber Länge s. */
const ventRange = (s) => [BOX.clipHalf + 6, Math.min(s - 10, BOX.clipHalf + 46)];
const CABLE_AT = 36;                // Kabelausgang: so weit neben der Mitte der Seite

/** Aufhänger: Loch, Schlitz und Haube. Hoch: oben in der Mitte; quer: links in der Mitte (wird beim Drehen oben). */
function hangers(d) {
  if (d.head < 2.6) return [];
  return [{ x: 0, z: d.cz - 40, dx: 0, dz: 1 }, { x: -(d.cx - 40), z: 0, dx: -1, dz: 0 }];
}

// ---------------------------------------------------------------- Vorderrahmen
function tray(MF, T, d) {
  const B = BOX, cs = roundedRect(MF, T, 2 * d.ox, 2 * d.oz, 3.5);
  const shell = T(T(chamferPrism(MF, T, cs, d.yE - d.yF, 0.8, 0.4).rotate([90, 0, 0])).translate([0, d.yE, 0]));       // Fase 0,8 vorn
  const yS = d.yF + B.lip, wx = d.f.a / 2 - B.border - B.cover, wz = d.f.b / 2 - B.border - B.cover;
  const cut = [
    block(MF, T, -d.cx, yS, -d.cz, d.cx, d.yE + 1, d.cz),
    T(MF.Manifold.hull([...pts(rect(wx + B.bevel + 0.01, wz + B.bevel + 0.01), [d.yF - 0.01]), ...pts(rect(wx, wz), [d.yF + B.bevel])])),
    block(MF, T, -wx, d.yF + B.bevel - 0.01, -wz, wx, yS + 0.1, wz),
    T(MF.Manifold.hull([...pts(rect(d.cx, d.cz), [d.yE - 0.6]), ...pts(rect(d.cx + 0.7, d.cz + 0.7), [d.yE + 0.1])])),      // Einführschräge für die Rückwand
  ];
  const yM = d.yB + B.lid / 2, g = B.clip - B.lidGap + 0.15, h0 = B.clip - B.lidGap + 0.3;     // Rastnut: Tiefe, halbe Höhe an der Wand
  for (const e of [-1, 1]) {
    // Rastnuten in der Mitte jeder Seite
    const L = B.clipHalf + 0.6;
    for (const [axis, c] of [['x', d.cx], ['z', d.cz]]) {
      const P = [];
      for (const [along, dep, h] of [[L, -0.5, h0 + 0.5], [L - g - 0.5, g, h0 - g]]) for (const a of [-along, along]) for (const y of [yM - h, yM + h]) P.push(axis === 'x' ? [e * (c + dep), y, a] : [a, y, e * (c + dep)]);
      cut.push(T(MF.Manifold.hull(P)));
      // Aussparungen hinten
      const [v0, v1] = ventRange(axis === 'x' ? d.cz : d.cx);
      for (const q of [-1, 1]) {
        const lo = Math.min(q * v0, q * v1), hi = Math.max(q * v0, q * v1), w0 = c - 0.5, w1 = c + B.wall + 1;
        cut.push(axis === 'x' ? block(MF, T, Math.min(e * w0, e * w1), d.yL, lo, Math.max(e * w0, e * w1), d.yE + 1, hi) : block(MF, T, lo, d.yL, Math.min(e * w0, e * w1), hi, d.yE + 1, Math.max(e * w0, e * w1)));
      }
    }
  }
  return T(shell.subtract(T(MF.Manifold.union(cut))));
}

// ---------------------------------------------------------------- Lichtkasten
function lightBox(MF, T, d, p) {
  const B = BOX, y0 = B.depth, ex = d.bx + B.box, ez = d.bz + B.box;
  const outer = T(MF.Manifold.hull([...pts(rect(ex - 0.4, ez - 0.4), [y0]), ...pts(rect(ex, ez), [y0 + 0.4, d.yB])]));
  const tube = T(outer.subtract(block(MF, T, -d.bx, y0 - 1, -d.bz, d.bx, d.yB + 1, d.bz)));
  const add = [tube], top = d.yP + p.ledT + 0.8, tip = 1;
  const at = (s, t, y) => { const [x, z] = d.map(s, t); return [x, y, z]; };
  for (const [s, e] of rests(d)) {
    const corner = Math.abs(s) > d.half - 1, q = Math.sign(s);
    const s0 = corner ? (q > 0 ? s - 7 : -(d.is + 0.5)) : s - 5, s1 = corner ? (q > 0 ? d.is + 0.5 : s + 7) : s + 5;
    const ti = d.lt - B.rest, tw = d.it + 0.5, slope = tw - ti;
    // Auflage: unten 45° bis zur Wand, oben eben
    add.push(T(MF.Manifold.hull([s0, s1].flatMap((x) => [at(x, e * ti, d.yP - tip), at(x, e * ti, d.yP), at(x, e * tw, d.yP), at(x, e * tw, Math.max(y0 + 0.5, d.yP - tip - slope))]))));
    // Anschlag hinter dem Plattenende, oben mit Einführschräge
    const te = d.lt + B.boardGap;
    add.push(T(MF.Manifold.hull([s0, s1].flatMap((x) => [at(x, e * te, d.yP - 0.1), at(x, e * te, top - 0.8), at(x, e * (te + 0.8), top), at(x, e * tw, top), at(x, e * tw, d.yP - 0.1)]))));
    if (corner) {
      // seitlicher Anschlag an der langen Kante der äußeren Platte
      const si = d.half + B.boardGap, sw = d.is + 0.5, t0 = d.lt - 12;
      add.push(T(MF.Manifold.hull([e * t0, e * tw].flatMap((t) => [at(q * si, t, d.yP - tip), at(q * si, t, top - 0.8), at(q * (si + 0.8), t, top), at(q * sw, t, top), at(q * sw, t, Math.max(y0 + 0.5, d.yP - tip - (sw - si)))]))));
    }
  }
  return T(MF.Manifold.union(add));
}

// ---------------------------------------------------------------- Rückwand
function lid(MF, T, d, p) {
  const B = BOX, lx = d.cx - B.lidGap, lz = d.cz - B.lidGap, yM = d.yB + B.lid / 2;
  const base = T(MF.Manifold.hull([...pts(rect(lx, lz), [d.yB, d.yL - 0.3]), ...pts(rect(lx - 0.3, lz - 0.3), [d.yL])]));
  const add = [base], cut = [], holes = [], keep = [];     // holes: Durchbrüche als Umrisse, keep: Bereiche ohne Lüftung [x0, z0, x1, z1] im Feld x, z > 0
  for (const e of [-1, 1]) for (const [axis, c] of [['x', lx], ['z', lz]]) {
    const P = [];
    for (const [along, dep, h] of [[B.clipHalf, -0.5, B.clip], [B.clipHalf, 0, B.clip], [B.clipHalf - B.clip, B.clip, 0]]) for (const a of [-along, along]) for (const y of [yM - h, yM + h]) P.push(axis === 'x' ? [e * (c + dep), y, a] : [a, y, e * (c + dep)]);
    add.push(T(MF.Manifold.hull(P)));
  }
  // Haltespitzen hinter den Platten
  const hp = p.ledPlug - B.boardPlay;
  for (const [x, z] of framePosts(d)) {
    const cone = T(MF.Manifold.cylinder(hp + 0.2, 3, 1.5, 32, false));
    add.push(T(T(cone.rotate([90, 0, 0])).translate([x, d.yB + 0.2, z])));
    if (x >= 0 && z >= 0) keep.push([x - 4.5, z - 4.5, x + 4.5, z + 4.5]);
  }
  // Aufhänger mit Haube, damit die Schraube nie an die Platte kommt
  for (const k of hangers(d)) {
    const rh = B.head / 2, up = 9, side = rh + 0.7, r0 = [k.x - k.dx * 0, k.z - k.dz * 0];
    const span = (m) => {                             // Kasten um Loch und Schlitz, m mm Rand
      const a = -(side + m), b = up + side + m, w = side + m;
      return k.dz ? [r0[0] - w, r0[1] + Math.min(a * k.dz, b * k.dz), r0[0] + w, r0[1] + Math.max(a * k.dz, b * k.dz)] : [r0[0] + Math.min(a * k.dx, b * k.dx), r0[1] - w, r0[0] + Math.max(a * k.dx, b * k.dx), r0[1] + w];
    };
    const o = span(1.2), i = span(0);
    add.push(block(MF, T, o[0], d.yB - d.head - 1, o[1], o[2], d.yB + 0.1, o[3]));
    cut.push(block(MF, T, i[0], d.yB - d.head, i[1], i[2], d.yB + 0.01, i[3]));
    holes.push(T(T(MF.CrossSection.circle(rh, 48)).translate(r0)), T(T(MF.CrossSection.circle(B.screw / 2, 32)).translate([r0[0] + up * k.dx, r0[1] + up * k.dz])));
    const s2 = B.screw / 2, e = [r0[0] + up * k.dx, r0[1] + up * k.dz];
    holes.push(T(new MF.CrossSection([[[Math.min(r0[0], e[0]) - (k.dz ? s2 : 0), Math.min(r0[1], e[1]) - (k.dx ? s2 : 0)], [Math.max(r0[0], e[0]) + (k.dz ? s2 : 0), Math.min(r0[1], e[1]) - (k.dx ? s2 : 0)],
      [Math.max(r0[0], e[0]) + (k.dz ? s2 : 0), Math.max(r0[1], e[1]) + (k.dx ? s2 : 0)], [Math.min(r0[0], e[0]) - (k.dz ? s2 : 0), Math.max(r0[1], e[1]) + (k.dx ? s2 : 0)]]])));
  }
  // Kabelausgang: offen zum Rand, hoch unten, quer auf der Seite, die dann unten liegt
  const cw = B.cable / 2, cd = 12;
  for (const [x, z, ex, ez] of [[CABLE_AT, -lz, 0, 1], [lx, -CABLE_AT, -1, 0]]) {
    const end = T(T(MF.CrossSection.circle(cw, 32)).translate([x + ex * (cd - cw), z + ez * (cd - cw)]));
    const far = [x + ex * (cd - cw), z + ez * (cd - cw)], out = [x - ex * 3, z - ez * 3];
    const strip = T(new MF.CrossSection([[[Math.min(far[0], out[0]) - (ez ? cw : 0), Math.min(far[1], out[1]) - (ex ? cw : 0)], [Math.max(far[0], out[0]) + (ez ? cw : 0), Math.min(far[1], out[1]) - (ex ? cw : 0)],
      [Math.max(far[0], out[0]) + (ez ? cw : 0), Math.max(far[1], out[1]) + (ex ? cw : 0)], [Math.min(far[0], out[0]) - (ez ? cw : 0), Math.max(far[1], out[1]) + (ex ? cw : 0)]]]));
    holes.push(end, strip);
    const u = Math.abs(x), v = Math.abs(z);              // gespiegelt ins erste Feld
    keep.push(ez ? [u - cw - 3, v - cd - 3, u + cw + 3, v] : [u - cd - 3, v - cw - 3, u, v + cw + 3]);
  }
  // Lüftung: Fenster in den vier Feldern neben einem Kreuz, auf dem die Aufhänger sitzen. In allen Feldern gleich, dazwischen
  // 5 mm Stege. Wo ein ganzes Fenster nicht passt, zwei halbe. Wenige große Öffnungen drucken schneller als viele Schlitze.
  const slots = [], RIB = 5, CROSS = 9, X1 = d.bx - 5, Z1 = d.bz - 5;
  const free = (r) => !keep.some((k) => r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1]);
  const fit = (r, left) => {
    const [w, h] = [r[2] - r[0], r[3] - r[1]];
    if (w < 8 || h < 8) return;
    if (free(r)) { for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) slots.push([Math.min(i * r[0], i * r[2]), Math.min(j * r[1], j * r[3]), Math.max(i * r[0], i * r[2]), Math.max(j * r[1], j * r[3])]); return; }
    if (!left) return;
    if (h >= w) { const m = (r[1] + r[3]) / 2; fit([r[0], r[1], r[2], m - 2], left - 1); fit([r[0], m + 2, r[2], r[3]], left - 1); }
    else { const m = (r[0] + r[2]) / 2; fit([r[0], r[1], m - 2, r[3]], left - 1); fit([m + 2, r[1], r[2], r[3]], left - 1); }
  };
  const count = (len, size) => Math.max(1, Math.round((len + RIB) / (size + RIB)));
  const nx = count(X1 - CROSS, 16), nz = count(Z1 - CROSS, 27), sx = (X1 - CROSS - RIB * (nx - 1)) / nx, sz = (Z1 - CROSS - RIB * (nz - 1)) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = CROSS + i * (sx + RIB), z = CROSS + j * (sz + RIB); fit([x, z, x + sx, z + sz], 2); }
  for (const r of slots) holes.push(roundedRect(MF, T, r[2] - r[0], r[3] - r[1], 2, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2));
  cut.push(plate(T, T(MF.CrossSection.union(holes)), d.yB - 0.1, d.yL + 1));
  const area = slots.reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0);
  return { body: T(T(MF.Manifold.union(add)).subtract(T(MF.Manifold.union(cut)))), vents: area };
}

// ---------------------------------------------------------------- Rahmenfuß
/** Fuß mit einer Rinne, in der der Rahmen steht. w: Breite des Rahmens unten. Liefert {body, size}. */
function foot(MF, T, d, w) {
  const F = BOX.foot, L = clamp(0.62 * w, 70, 130), y0 = d.yF - F.front, y1 = d.yE + F.back;
  const body = T(chamferPrism(MF, T, roundedRect(MF, T, L, y1 - y0, 6, 0, (y0 + y1) / 2), F.high, 1.2, 0.4));
  return T(body.subtract(block(MF, T, -L, d.yF - F.gap, F.floor, L, d.yE + F.gap, F.high + 1)));
}

// ---------------------------------------------------------------- Zusammenbau
/**
 * Baut die Teile. Liefert {lift (Unterkante der Lithophanie über dem Tisch), parts: [{key, name, mesh (Drucklage), assembly,
 * filament (1 = Weiß wie die Lithophanie, 2 = Farbe der Halterung), info: {size}}], notes, dims, vents (offene Fläche der
 * Rückwand in mm²), boards (LED-Platten), place (Konstruktion -> Zusammenbau)}.
 */
export function buildFrame(MF, p) {
  const T = scope();
  try {
    const d = frameDims(p), parts = [], notes = [];
    const high = p.quer ? d.ox : d.oz, stand = p.rahmenFuss ? BOX.foot.floor : 0;
    // Hochformat der Konstruktion -> Lage im Zusammenbau; quer: die linke Seite kommt nach oben
    const turn = p.quer ? [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1] : M.identity();
    const place = M.mul(M.translate(0, 0, stand + high), turn);
    // Drucklage: vorn unten (y -> z) oder hinten unten (−y -> z)
    const frontDown = (y0) => ({ to: (m) => T(T(m.rotate([90, 0, 0])).translate([0, 0, -y0])), back: M.mul([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1], M.translate(0, 0, y0)) });
    const backDown = (y1) => ({ to: (m) => T(T(m.rotate([-90, 0, 0])).translate([0, 0, y1])), back: M.mul([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1], M.translate(0, 0, -y1)) });
    // fill: Anteil am massiven Gewicht, gemessen mit dem Slicer-Kern von Bambu Studio
    const add = (key, name, body, lay, filament, fill) => {
      const res = lay.to(body), bb = res.boundingBox();
      parts.push({ key, name, mesh: toMesh(res), assembly: M.mul(place, lay.back), filament, info: { size: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]), lean: true, fill } });
    };
    add('kasten', 'Lichtkasten', lightBox(MF, T, d, p), frontDown(BOX.depth), 1, 0.91);
    add('rahmen', 'Vorderrahmen', tray(MF, T, d), frontDown(d.yF), 2, 0.96);
    const l = lid(MF, T, d, p);
    add('rueckwand', 'Rueckwand', l.body, backDown(d.yL), 2, 0.89);
    if (p.rahmenFuss) {       // auf der Druckplatte um 90° gedreht, so passt er neben die Rückwand
      const f = T(foot(MF, T, d, 2 * (p.quer ? d.oz : d.ox)).rotate([0, 0, 90])), bb = f.boundingBox();
      parts.push({ key: 'fuss', name: 'Rahmenfuss', mesh: toMesh(f), assembly: M.rotZ(-90), filament: 2, info: { size: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]), lean: true, fill: 0.43 } });
    }
    if (!hangers(d).length) notes.push('Für den Aufhänger ist hinter den LED-Platten zu wenig Platz (mindestens 5 mm). Die Rückwand hat keinen.');
    return { lift: stand + high - (p.quer ? d.f.a : d.f.b) / 2, parts, notes, dims: d, vents: l.vents, boards: frameBoards(d, p), place };
  } finally { T.free(); }
}

// ---------------------------------------------------------------- Licht der LED-Platten
/**
 * Licht der Leuchtplatten auf der Rückseite des Bildes, wie lightField() in light.js: Jede LED strahlt nach vorn (Lambert),
 * die weißen Wände des Lichtkastens werfen 80 % zurück (gerechnet als Spiegelbilder). Bezogen auf „gut beleuchtet“, denn wie
 * hell die Platten sind, stellt man am Schalter ein.
 */
const fields = new Map();
export function panelField(L, p, step = 3) {
  const key = [p.rahmen, p.quer, p.ledGap].join();
  if (!fields.has(key)) {
    const d = frameDims(p), h2 = p.ledGap * p.ledGap, RHO = 0.8;
    // Lampen quer und entlang der Platten, je mit Spiegelbildern an den Wänden: [Ort, Gewicht]
    const row = (n, wall) => {
      const out = [];
      for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * LED.pitch; out.push([x, 1], [2 * wall - x, RHO], [-2 * wall - x, RHO]); }
      return out;
    };
    const across = row(d.f.boards * Math.round(LED.w / LED.pitch), d.is), alongT = row(Math.round(LED.l / LED.pitch), d.it);
    const [u0, u1, v0, v1] = L.imageRect, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const nu = Math.ceil((u1 - u0) / step) + 1, nv = Math.ceil((v1 - v0) / step) + 1, du = (u1 - u0) / (nu - 1), dv = (v1 - v0) / (nv - 1);
    const E = new Float64Array(nu * nv);
    // s: quer über die Platten. Hoch: x = s bei along 'b'; quer gedreht umgekehrt
    const sIsU = (d.f.along === 'b') !== !!p.quer;
    let max = 0, sum = 0, ln = 0, low = Infinity;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = u0 + i * du - um, v = v0 + j * dv - vm, s = sIsU ? u : v, t = sIsU ? v : u;
      let e = 0;
      for (const [x, a] of across) {
        const q = h2 + (s - x) * (s - x);
        if (q > 6400) continue;
        for (const [y, b] of alongT) { const r2 = q + (t - y) * (t - y); if (r2 < 6400) e += a * b * h2 / (r2 * r2); }
      }
      E[j * nu + i] = e; sum += e; ln += Math.log(e); if (e > max) max = e; if (e < low) low = e;
    }
    const mean = sum / E.length, k = LIGHT.full / mean;
    for (let i = 0; i < E.length; i++) E[i] *= k;
    fields.set(key, { E, u0, v0, nu, nv, du, dv, max: max * k, mean: LIGHT.full, ref: Math.exp(ln / E.length) * k, low: low / max, top: E[(nv - 1) * nu + (nu >> 1)] / (max * k) });
    if (fields.size > 12) fields.delete(fields.keys().next().value);
  }
  const f = fields.get(key), { E, u0, v0, nu, nv, du, dv } = f;
  const at = (u, v) => {
    const x = clamp((u - u0) / du, 0, nu - 1), y = clamp((v - v0) / dv, 0, nv - 1), i = Math.min(nu - 2, x | 0), j = Math.min(nv - 2, y | 0), a = x - i, b = y - j, o = j * nu + i;
    return (E[o] * (1 - a) + E[o + 1] * a) * (1 - b) + (E[o + nu] * (1 - a) + E[o + nu + 1] * a) * b;
  };
  return { at, max: f.max, mean: f.mean, ref: f.ref, top: f.top, low: f.low, led: true };
}
