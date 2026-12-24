// klammer.js – Karten ohne Rahmen (seit 24.12.2026, Wunsch Lennart): Klammern, die Nachbarkarten hinten verbinden, und ein
// Aufhänger für die Wand. Beide klicken von hinten in Taschen im Sockel und sind auf jeder Karte gleich – man kann sie auf
// Vorrat drucken. Eigene Platte, PLA Basic (Dokument 08: „Basic für Teile, die federn“).
//
//   Klammer (von hinten)                       Schnitt durch Tasche und Teil (Rückseite unten = Druckbett)
//   ┌┬──────┬┐  Kopf: greift in Karte A        ████████████████████ Gelände
//   ││      ││< Zunge mit Nase, federt         ▓▓▓┌────────────┐▓▓▓ Decke 0,6 mm Sockel + 0,8 mm Gelände
//   └┘─┐  ┌─└┘< Schulter mit Klemmrippe:       ▓▓▓│  Teil 3,8  │▓▓▓ Tasche 4,2 mm tief
//      │  │     zieht die Karten zusammen      ▓▓◁│            │▷▓▓ Nase rastet in eine Rille
//   ┌┐─┘  └─┌┐                                 ▓▓▓└            ┘▓▓▓
//   ││      ││  Kopf: greift in Karte B
//   └┴──────┴┘
//
// Die Taschen sind auf der Karte immer gleich groß. Das Spiel steckt in den kleinen Teilen: Klemmt etwas zu fest oder zu
// locker, druckt man nur sie neu, nicht die Karte. Alle Maße in mm; Höhen auf ganze Schichten (0,2 mm) gelegt.
import * as G from '../../../stadtkarte/src/core/geo.js';
import { textStraight, hasFont } from '../../../stadtkarte/src/core/text.js';
import { seams } from './felder.js';

export const KLAMMER = {
  DEPTH: 4.2, // Tiefe der Taschen
  CEIL: 0.6, // Decke in Sockelfarbe darüber; dazu kommen immer 0,8 mm Gelände (model.js: TW + SOLE)
  H: 3.8, // Höhe der Teile: Die Decke der Tasche hängt beim Drucken etwas durch
  REST: 0.1, // so weit sitzen sie hinter der Rückseite
  PLAY: 0.2, PLAY_MIN: 0.05, PLAY_MAX: 0.4,
  GAP: 0.1, // so viel ist jede Karte an der Fuge schmaler; die Klemmrippen ziehen beide zusammen
  // Klammer: v quer zur Fuge, u entlang. Kopf von V0 bis V1, Hals dazwischen
  HEAD: 18, NECK: 10, V0: 5, V1: 19.5,
  // Federzunge: Dicke, Schlitz, freie Länge, Nase (Länge, Überstand), Rille (Tiefe). Dehnung unter 1 % (PLA Basic)
  TONGUE: 1.3, SLIT: 1.0, NOSE_L: 4, NOSE: 0.6, GROOVE: 0.35, NOSE_Z: 1.9,
  RIB: 0.3, RIB_R: 0.7, // Klemmrippen an den Schultern
  // Aufhänger: Schale 30 × 24 mm, Schlüsselloch mit breitem Schlitz (die Karte lässt sich seitlich noch ausrichten). Hinter dem
  // Boden sind 2,3 mm Platz für den Kopf: Senkkopfschraube (sie liegt in der Senkung) oder flacher Nagel, kein Linsenkopf
  W: 30, HH: 24, FLOOR: 1.6, HOLE: 9, SLOT: 4.6, SIDE: 4.4, TRAVEL: 4.2, CAVITY: [18.6, 18.8], CHAMFER: 3,
  EDGE: 8, // Abstand der Tasche des Aufhängers vom oberen Rand der Karte
  CORNER: 1.6, // so viel Sockel bleibt mindestens zwischen den Taschen zweier Kanten
};
const K = KLAMMER;
/** Dicke des Sockels bis zum Meeresspiegel mit Taschen (sonst 2 mm). */
export const POCKET_BASE = K.DEPTH + K.CEIL + 0.8;
export const cleanPlay = (v) => (Number.isFinite(+v) ? Math.max(K.PLAY_MIN, Math.min(K.PLAY_MAX, +v)) : K.PLAY);

/** Rechteck mit runden Ecken. */
const round = (w, h, x, y, r) => G.offset2(G.rect2(w - 2 * r, h - 2 * r, x, y), r, 'Round', 24);
/** Trapez, das von der Linie x = x0 aus um h in Richtung sx vorsteht: Fußlänge l in y, Flanken 45°. */
const bump = (x0, sx, y, l, h) => G.poly2([[[x0 - sx * 0.3, y - l / 2], [x0, y - l / 2], [x0 + sx * h, y - l / 2 + h], [x0 + sx * h, y + l / 2 - h], [x0, y + l / 2], [x0 - sx * 0.3, y + l / 2]]]);

/** Umriss der Tasche einer Klammer (u, v); zur Fuge hin offen, weil beide Hälften zusammen gezeichnet sind. */
function clipOutline() {
  const l = K.V1 - K.V0, m = (K.V0 + K.V1) / 2;
  return G.union2([round(K.HEAD, l, 0, m, 1), round(K.HEAD, l, 0, -m, 1), G.rect2(K.NECK, 2 * K.V0 + 2)]);
}
/** Umriss der Tasche des Aufhängers, oben mit zwei schrägen Ecken: Er passt nur richtig herum hinein. */
function hangerOutline() {
  const w = K.W / 2, h = K.HH / 2, c = K.CHAMFER;
  return G.offset2(G.poly2([[[-w + 1, -h + 1], [w - 1, -h + 1], [w - 1, h - c], [w - c, h - 1], [-w + c, h - 1], [-w + 1, h - c]]]), 1, 'Round', 24);
}
/** Stellen der Nasen: Klammer vier, Aufhänger zwei. { x (Rand der Tasche), sx, y } */
const CLIP_NOSES = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => ({ x: (sx * K.HEAD) / 2, sx, y: sy * (K.V1 - 2.5) }));
const HANGER_NOSES = [1, -1].map((sx) => ({ x: (sx * K.W) / 2, sx, y: -K.HH / 2 + 2.5 }));

/**
 * Tasche als Schichten [[z0, z1, Fläche]]: Mündung etwas weiter (die erste Schicht drückt sich breit), Rillen für die Nasen
 * mit 45°-Flanken (druckt ohne Stützen).
 */
function pocketStack(P, noses) {
  const levels = [[0, 0.2, G.offset2(P, 0.3, 'Round', 24)], [0.2, 0.4, G.offset2(P, 0.15, 'Round', 24)]], mid = K.NOSE_Z + K.REST;
  for (let i = 2; i < Math.round(K.DEPTH / 0.2); i++) {
    const z0 = i / 5, dz = Math.abs(z0 + 0.1 - mid), h = Math.min(K.GROOVE, K.GROOVE + 0.2 - dz);
    levels.push([z0, z0 + 0.2, h > 0.01 ? G.union2([P, ...noses.map((n) => bump(n.x, n.sx, n.y, K.NOSE_L + 1.2, h))]) : P]);
  }
  // gleiche Schichten zusammenfassen
  const out = [];
  for (const [z0, z1, cs] of levels) { const l = out[out.length - 1]; if (l && l[2] === cs) l[1] = z1; else out.push([z0, z1, cs]); }
  return out;
}

/**
 * Teil als Schichten: body (Umriss), cut(z): was fehlt (Schlitze, Höhlung), noses/ribs ab dem Rand des Teils. Unten ringsum
 * etwas schmaler (Druckbett), oben eine Fase zum Einführen.
 */
function partStack(body, play, noses, ribs, cut) {
  const n = Math.round(K.H / 0.2), out = [];
  for (let i = 0; i < n; i++) {
    const z0 = i / 5, z = z0 + 0.1, top = n - 1 - i;
    const inset = i === 0 ? 0.25 : i === 1 ? 0.1 : top === 0 ? 0.4 : top === 1 ? 0.2 : 0;
    let cs = inset ? G.offset2(body, -inset, 'Round', 24) : body;
    const h = K.NOSE + 0.1 - Math.abs(z - K.NOSE_Z);
    const add = h > 0.05 ? noses.map((q) => bump(q.x - q.sx * play, q.sx, q.y, K.NOSE_L, Math.min(K.NOSE, h))) : [];
    if (ribs.length && i >= 2 && top >= 3) add.push(...ribs.map((q) => G.circle2(K.RIB_R, 24, q.x, q.y + q.sy * (play + K.RIB_R - (top === 3 ? K.RIB / 2 : K.RIB)))));
    if (add.length) cs = G.union2([cs, ...add]);
    const gone = cut(z);
    if (gone) cs = G.diff2(cs, gone);
    out.push([z0, z0 + 0.2, cs]);
  }
  return G.tidy3(G.stack3(out));
}

/** Schrift auf der Wandseite (von hinten lesbar), Mitte bei (0, y), oder null. */
function engrave(txt, cap, y) {
  if (!txt || !hasFont('fira-b')) return null;
  const cs = textStraight(txt, 'fira-b', cap, 0, 0, 0.3).cs, b = G.bounds2(cs);
  return G.translate2(G.mirrorX2(cs), (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2);
}

/** Klammer, Mitte auf der Fuge, v quer dazu. Unterkante (Wandseite) bei 0. label: Aufdruck (Passprobe) */
export function clipSolid(play = K.PLAY, label = '') {
  const P = clipOutline(), body = G.offset2(P, -play, 'Round', 24), x = K.HEAD / 2 - play - K.TONGUE - K.SLIT / 2, y0 = K.V0 + 2.5;
  const slits = [];
  for (const sx of [1, -1]) for (const sy of [1, -1]) slits.push(G.rect2(K.SLIT, K.V1 - y0 + 2, sx * x, sy * ((y0 + K.V1 + 2) / 2)), G.circle2(K.SLIT / 2, 16, sx * x, sy * y0));
  const S = G.union2(slits), u = (K.HEAD / 2 + K.NECK / 2) / 2;
  const ribs = [[u, 1], [-u, 1], [u, -1], [-u, -1]].map(([ux, sy]) => ({ x: ux, y: sy * K.V0, sy }));
  const word = engrave(label, 4, 11), W = word ? G.union2([S, word]) : S;
  return partStack(body, play, CLIP_NOSES, ribs, (z) => (z < 0.4 ? W : S));
}

/** Aufhänger, Mitte der Tasche bei (0, 0), oben ist +y. Unterkante (Wandseite) bei 0. label: Aufdruck */
export function hangerSolid(play = K.PLAY, label = 'OBEN') {
  const body = G.offset2(hangerOutline(), -play, 'Round', 24), x = K.W / 2 - play - K.TONGUE - K.SLIT / 2, yb = -K.HH / 2, y0 = yb + 13;
  const slits = G.union2([1, -1].flatMap((sx) => [G.rect2(K.SLIT, y0 - yb + 2, sx * x, (y0 + yb - 2) / 2), G.circle2(K.SLIT / 2, 16, sx * x, y0)]));
  const r = K.SLOT / 2, t = K.TRAVEL;
  const neck = G.union2([G.rect2(K.SLOT, 2 * t, 0, 0), G.rect2(2 * K.SIDE, K.SLOT, 0, t), G.circle2(r, 32, K.SIDE, t), G.circle2(r, 32, -K.SIDE, t)]);
  const hole = G.union2([neck, G.circle2(K.HOLE / 2, 48, 0, -t)]);
  const cavity = round(K.CAVITY[0], K.CAVITY[1], 0, 0, 2), all = G.union2([cavity, slits]);
  const plain = G.union2([hole, slits]);
  // Senkung innen: Der Schraubenkopf liegt tiefer im Teil
  const sunk = [0.2, 0.4, 0.6].map((d) => G.union2([G.offset2(neck, d, 'Round', 24), hole, slits]));
  const word = engrave(label, 2.6, 9.1), W = word ? G.union2([plain, word]) : plain;
  return partStack(body, play, HANGER_NOSES, [], (z) => {
    if (z > K.FLOOR) return all;
    if (z < 0.4) return W;
    const i = Math.floor((z - (K.FLOOR - 0.6)) / 0.2 + 1e-6);
    return i >= 0 ? sunk[Math.min(2, i)] : plain;
  });
}

/** Tasche in Kartenlage: um a Grad gedreht, Mitte bei (x, y) */
const turn = (stack, a, x, y) => stack.map(([z0, z1, cs]) => [z0, z1, G.translate2(a ? G.rotate2(cs, a) : cs, x, y)]);

/**
 * Wo sitzen die Klammern? Je gemeinsamer Kante zwei, gleich weit von ihrer Mitte; kurze Kanten bekommen eine, sehr kurze keine.
 * list: Felder (felder.js, layoutFields). Rückgabe: [{ i, k (Karten), x, y, a (Drehung: v zeigt von i nach k) }]
 */
export function clipSpots(shape, w, h, list) {
  const out = [];
  // An einer Ecke dürfen sich die Taschen zweier Kanten nicht berühren: So weit bleibt der Kopf von der Ecke weg
  const free = shape === 'hex' ? K.V1 / Math.tan(Math.PI / 3) + K.CORNER : K.V1 + K.CORNER;
  for (const s of seams(shape, w, h, list)) {
    const max = s.len / 2 - free - K.HEAD / 2, ux = -Math.sin((s.a * Math.PI) / 180), uy = Math.cos((s.a * Math.PI) / 180);
    if (max < 0) continue;
    const d = Math.min(s.len / 4, max), at = d >= K.HEAD / 2 + 2 ? [d, -d] : [0];
    for (const t of at) out.push({ i: s.i, k: s.k, x: s.x + ux * t, y: s.y + uy * t, a: s.a - 90 });
  }
  return out;
}

/** Karten, die einen Aufhänger bekommen: verbunden nur die obersten jeder Spalte, sonst alle. */
export function hangerSpots(shape, h, list, clips) {
  const out = [];
  list.forEach((f, i) => { if (!clips || !f.near.some((n) => n.a === 90)) out.push({ i, x: f.x, y: f.y + h / 2 - K.EDGE - K.HH / 2 }); });
  return out;
}
/** Schraube: Mitte des Schlitzes, in dem sie ruht (mm über der Mitte der Tasche). */
export const SCREW_Y = K.TRAVEL;

/** Taschen in den Sockel: [{ stack }] für die Karte i. */
export function pocketsOf(i, clips, hangers) {
  const out = [];
  let C = null, H = null;
  for (const c of clips) if (c.i === i || c.k === i) { C = C || pocketStack(clipOutline(), CLIP_NOSES); out.push({ kind: 'clip', x: c.x, y: c.y, stack: turn(C, c.a, c.x, c.y) }); }
  for (const q of hangers) if (q.i === i) { H = H || pocketStack(hangerOutline(), HANGER_NOSES); out.push({ kind: 'hanger', x: q.x, y: q.y, stack: turn(H, 0, q.x, q.y) }); }
  return out;
}
/** Einzelne Taschen für die Passprobe: Klammer (Mitte auf der Fuge, v entlang y) und Aufhänger. */
export const clipPocket = (x, y) => ({ kind: 'clip', x, y, stack: turn(pocketStack(clipOutline(), CLIP_NOSES), 0, x, y) });
export const hangerPocket = (x, y) => ({ kind: 'hanger', x, y, stack: turn(pocketStack(hangerOutline(), HANGER_NOSES), 0, x, y) });
/** Höhen, an denen sich die Taschen ändern. */
export const pocketLevels = (list) => [...new Set(list.flatMap((q) => q.stack.flatMap(([z0, z1]) => [z0, z1].map((z) => Math.round(z * 5) / 5))))];
/** Fläche aller Taschen in der Höhe z oder null. */
export function pocketsAt(list, z) {
  const cs = list.flatMap((q) => q.stack.filter(([z0, z1]) => z > z0 && z < z1).map((s) => s[2]));
  return cs.length ? G.union2(cs) : null;
}

/** Gleiche Teile in Reihen nebeneinander, als ein Objekt. Rückgabe: Manifold */
export function rowOf(solid, n, perRow = 6, gap = 5) {
  const b = G.bbox3(solid), w = b[3] - b[0] + gap, h = b[4] - b[1] + gap, list = [];
  for (let i = 0; i < n; i++) list.push(G.translate3(solid, (i % perRow) * w, -Math.floor(i / perRow) * h, 0));
  return list.length === 1 ? list[0] : G.compose3(list);
}
