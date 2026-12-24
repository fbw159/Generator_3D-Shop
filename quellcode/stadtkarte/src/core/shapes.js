// shapes.js – Umrissformen (Quadrat, Rechteck, Kreis, Sechseck, Herz), Markierungen,
// Schlüssellöcher und Standfuß-Profil. Alles zentriert um (0, 0), Maße in mm.
import { poly2, rect2, circle2, union2, diff2, offset2, translate2, rotate2, empty2, wasm, track, clean2 } from './geo.js';

const SQ3 = Math.sqrt(3);

// ---------------------------------------------------------------------------
// Herz: zwei Kreisbögen und zwei gerade Flanken
// ---------------------------------------------------------------------------
/**
 * lobe: Abstand der Bogenmitten von der Mittelachse, in Radien – bestimmt, wie tief die Kerbe ist. tip: Winkel der
 * Spitze (Grad). round: Rundung von Spitze und Kerbe (mm).
 * Gebaut aus Bögen und Geraden, damit nichts angenähert werden muss: Die Schrift läuft auf echten Kreisbögen (textArc),
 * und die Flanken sind gerade und in jeder Größe gleich steil – so ist die Nut im Ständer (heartStand) immer dieselbe.
 */
export const HEART = { lobe: 0.8, tip: 86, round: 2.5 };

/**
 * Maße eines Herzens mit der Breite w (mm), Mitte des Umrisskastens im Ursprung. R: Radius der Bögen, a und yc: ihre
 * Mitten (±a | yc), phi: halber Winkel der Spitze (Bogenmaß), H: Höhe, tipY: Höhe, in der sich die Flanken ohne Rundung
 * träfen (unter dem Umriss), notch: Mitte des Rundungsbogens in der Kerbe, th: Winkel, bei dem der rechte Bogen in die
 * Kerbe übergeht (in die Flanke geht er bei −phi über).
 */
export function heartGeom(w) {
  const phi = ((HEART.tip / 2) * Math.PI) / 180, k = HEART.lobe;
  const R = w / 2 / (1 + k), a = k * R, r = Math.min(HEART.round, R / 8);
  const t = (a * Math.cos(phi) + R) / Math.sin(phi);          // Bogenmitten über dem Schnittpunkt der Flanken
  const lift = r * (1 / Math.sin(phi) - 1);                   // so viel höher liegt die gerundete Spitze
  const H = R + t - lift, yc = H / 2 - R;
  const n = Math.sqrt((R + r) ** 2 - a * a);
  return { w, H, R, a, yc, phi, r, lift, tipY: yc - t, notch: yc + n, th: Math.PI - Math.atan2(n, a) };
}

/** Umrisspunkte eines Herzens (Breite w außen), um d nach innen versetzt, gegen den Uhrzeigersinn. step: Winkelschritt (Grad). */
export function heartPoints(w, d = 0, step = 1) {
  const g = heartGeom(w), pts = [];
  const arc = (cx, cy, r, a0, a1, s = step) => {
    const n = Math.max(1, Math.ceil((Math.abs(a1 - a0) * 180) / Math.PI / s));
    for (let i = 0; i <= n; i++) { const q = a0 + ((a1 - a0) * i) / n; pts.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); }
  };
  const half = Math.PI / 2, rt = g.r - d, fine = Math.max(step, 4);
  if (rt > 0.01) arc(0, g.tipY + g.r / Math.sin(g.phi), rt, -Math.PI + g.phi, -g.phi, fine);
  else pts.push([0, g.tipY + d / Math.sin(g.phi)]);
  arc(g.a, g.yc, g.R - d, -g.phi, g.th);                                                    // rechter Bogen
  arc(0, g.notch, g.r + d, g.th - Math.PI, -g.th, fine);                                     // Kerbe, im Uhrzeigersinn
  arc(-g.a, g.yc, g.R - d, Math.PI - g.th, Math.PI + g.phi);                                 // linker Bogen
  return pts.filter((q, i) => { const p = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-6; });
}

// Schrift auf den Bögen des Herzens (Winkel in Grad, auf dem rechten Bogen gemessen, links gespiegelt). mid: Mitte des
// Textes, etwas außerhalb des Scheitels; span: so weit reicht er höchstens, ohne kleiner zu werden; long: Ist die Schrift
// nur noch small mm hoch, darf er bis hierher länger werden; gap: Abstand zur Kerbe; ratio: Ist die Schrift der einen
// Seite höchstens um so viel kleiner als die der anderen, werden beide gleich groß, sonst bleibt es bei diesem Verhältnis
export const HEART_TEXT = { mid: 78, span: 116, long: 150, small: 5.5, gap: 6, ratio: 0.75 };

/**
 * Größe und Lage der beiden Texte auf dem Herz (Breite w, Rahmen fw) – für das Modell und den Sucher der Kundenversion.
 * len: [links, rechts], je { k, c }: Der Text ist bei der Versalhöhe v k · v + c mm lang; null = kein Text.
 * Rückgabe { cap: [links, rechts], mid (rechts, links 180° − mid), r: Radius der Textmitte, g: heartGeom }
 */
export function heartTextFit(w, fw, len, capMax) {
  const T = HEART_TEXT, g = heartGeom(w), r = g.R - fw / 2, deg = 180 / Math.PI;
  const span = (l, v) => ((l.k * v + l.c) / r) * deg, capFor = (l, a) => (((a / deg) * r) - l.c) / l.k;
  const cap = len.map((l) => {
    if (!l || !(l.k > 0)) return 0;
    let v = capMax;
    if (span(l, v) > T.span) v = Math.max(Math.min(T.small, capMax), capFor(l, T.span));
    return span(l, v) > T.long ? Math.max(0.1, capFor(l, T.long)) : v;
  });
  if (cap[0] && cap[1]) {
    const lo = Math.min(...cap), hi = Math.max(...cap), big = lo >= T.ratio * hi ? lo : lo / T.ratio;
    cap[0] = Math.min(cap[0], cap[0] === lo ? lo : big);
    cap[1] = Math.min(cap[1], cap[1] === lo ? lo : big);
  }
  const longest = Math.max(...len.map((l, i) => (cap[i] ? span(l, cap[i]) : 0)));
  return { cap, mid: Math.min(T.mid, g.th * deg - T.gap - longest / 2), r, g };
}

/** Liegt (x, y) im Herz (Breite w außen), mindestens d mm vom Rand entfernt? */
export function inHeart(w, d, x, y) {
  const P = heartPoints(w, d, 3);
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
  }
  return inside;
}

/** Maße ohne WASM: Innenbreite nach Abzug des Rahmens, Gesamthöhe, Punkte für die Kartenanzeige. */
export function shapeDims(shape, w, h, frame = 0) {
  if (shape === 'square') h = w;
  if (shape === 'circle') h = w;
  if (shape === 'heart') {
    // Die Öffnung ist kein verkleinertes Herz, sondern der Umriss um die Rahmenbreite versetzt: Ihre Mitte liegt etwas
    // höher, und innerH ist die Höhe von ihrer Spitze bis zum Scheitel der Bögen
    const ys = heartPoints(w, frame).map((q) => q[1]);
    return { outerW: w, outerH: heartGeom(w).H, innerW: w - 2 * frame, innerH: Math.max(...ys) - Math.min(...ys) };
  }
  if (shape === 'hex') {
    const innerW = w - (frame * 4) / SQ3;
    return { outerW: w, outerH: (w * SQ3) / 2, innerW, innerH: (innerW * SQ3) / 2 };
  }
  return { outerW: w, outerH: h, innerW: w - 2 * frame, innerH: h - 2 * frame };
}

/**
 * Umrisspunkte (für Kartenanzeige und Abfragebereich), gegen den Uhrzeigersinn. Beim Herz ist w immer die äußere Breite;
 * die Öffnung des Rahmens ergibt sich mit inset (Rahmenbreite).
 */
export function shapePoints(shape, w, h, corner = 0, n = 96, inset = 0) {
  if (shape === 'heart') return heartPoints(w, inset, 3);
  if (shape === 'circle') {
    const r = w / 2;
    return Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);
  }
  if (shape === 'hex') {
    const R = w / 2;
    return Array.from({ length: 6 }, (_, i) => [R * Math.cos((Math.PI / 3) * i), R * Math.sin((Math.PI / 3) * i)]);
  }
  if (shape === 'square') h = w;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

/** Umriss als Fläche. corner = Eckenradius (Quadrat/Rechteck/Sechseck). */
export function outline(shape, w, h, corner = 0) {
  if (shape === 'circle') return circle2(w / 2, 360);
  if (shape === 'heart') return poly2([heartPoints(w)]);
  if (shape === 'square') h = w;
  let cs;
  if (shape === 'hex') cs = poly2([shapePoints('hex', w, h)]);
  else cs = rect2(w, h);
  if (corner > 0.05) {
    const r = Math.min(corner, Math.min(w, h) / 4);
    cs = offset2(offset2(cs, -r, 'Miter'), r, 'Round', 64);
  }
  return cs;
}

/** Hat die Form statt zweier Füße einen einzelnen Ständer? Kreis und Herz haben keine gerade Unterkante. */
export const oneStand = (shape) => shape === 'circle' || shape === 'heart';

/** Umriss um d nach innen versetzen (Ecken bleiben scharf bzw. Radius - d; die Kerbe des Herzens wird zum Bogen). */
export function inset(cs, d) {
  if (d <= 0) return cs;
  return offset2(cs, -d, 'Miter');
}

/** Ring zwischen Außenkontur O (um a nach innen) und Innenkontur I (um b nach außen). */
export function ring(O, I, a = 0, b = 0) {
  const o = a > 0 ? offset2(O, -a, 'Round', 48) : O;
  const i = b > 0 ? offset2(I, b, 'Round', 48) : I;
  return diff2(o, i);
}

// ---------------------------------------------------------------------------
// Markierungen
// ---------------------------------------------------------------------------
/** Markierungsform mit Breite `size`, Mittelpunkt (bzw. Spitze beim Pin) im Ursprung. */
export function markerShape(kind, size) {
  if (kind === 'star') {
    const pts = [];
    const ro = size / 2, ri = ro * 0.46;
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? ri : ro;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return poly2([pts]);
  }
  if (kind === 'dot') return circle2(size / 2, 64);
  if (kind === 'pin') {
    const r = size / 2;
    const head = circle2(r, 64, 0, r * 1.9);
    const tip = circle2(0.25, 12, 0, 0.25);
    const body = track(wasm().CrossSection.hull([head, tip]));
    return diff2(body, circle2(r * 0.42, 48, 0, r * 1.9));
  }
  // Herz (klassische Parameterkurve), Mittelpunkt = Mitte des Umrechtecks
  const pts = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x, y]);
  }
  const k = size / 32;
  const ys = pts.map((p) => p[1]);
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  return poly2([pts.map(([x, y]) => [x * k, (y - cy) * k])]);
}

// ---------------------------------------------------------------------------
// Schlüssellöcher (Rückseite liegt auf dem Druckbett, Schlitz zeigt zur Oberkante)
// ---------------------------------------------------------------------------
export const KEYHOLE = { head: 8.6, slot: 4.4, travel: 9, entry: 1.8, channel: 4.8, ceiling: 1.6 };

function stadium(width, length) {
  // Langloch von (0,0) bis (0,length), Breite width
  const r = width / 2;
  return union2([circle2(r, 48, 0, 0), circle2(r, 48, 0, length), rect2(width, length, 0, length / 2)]);
}

/** Profil der Eintrittsebene (Kopfloch + schmaler Schlitz) bzw. des Kanals dahinter. */
export function keyholeProfile(kind, cx, cy, rotDeg = 0) {
  const K = KEYHOLE;
  let cs = kind === 'entry'
    ? union2([circle2(K.head / 2, 48), stadium(K.slot, K.travel)])
    : stadium(K.head, K.travel);
  if (rotDeg) cs = rotate2(cs, rotDeg);
  return translate2(cs, cx, cy);
}

// ---------------------------------------------------------------------------
// Standfuß: Seitenprofil (x = Tiefe von vorn nach hinten, y = Höhe)
// ---------------------------------------------------------------------------
/**
 * Maße von Standfüßen und Ständer (mm). Die Nut sitzt 26 mm hinter der Vorderkante, der Fuß reicht
 * 50 mm dahinter: Eine 200-mm-Karte hat bei 12° Neigung ihren Schwerpunkt etwa 21 mm hinter der
 * Nut, es bleiben also fast 30 mm Reserve gegen Umkippen nach hinten (Version 1.0/1.1: 30 mm Fuß
 * hinter der Nut, nur 9 mm Reserve – ein quadratisches Modell ist im Probedruck umgefallen).
 * Die Nutwände sind 14 mm hoch (vorher 10 mm). CRADLE_FRONT: vordere Kante des Kreis-Ständers, wenn
 * unten Text steht – der Text sitzt dann kleiner darüber.
 * play: Spiel in der Nut, gesamt (je Seite 0,3 mm): Nutbreite = Rahmendicke + play. Bis 2.9.2 waren es
 * 0,3 mm gesamt (0,15 mm je Seite) – das ist Presspassung: Die Nut wird gedruckt etwas enger (Wände aus
 * Bahnen, der Fuß liegt auf der Seite), der Rahmen (seine Dicke ist eine Höhe im Druck) eher etwas dicker,
 * und zwei gedruckte Karten passten nicht in ihre Füße (18.12.2026). Gleitpassung braucht 0,2–0,3 mm je Seite.
 * gap: Die vordere Nutwand endet so viel unter der Rahmeninnenkante (vorher genau dort). Sonst sitzt sie
 * auf allem auf, was am unteren Kartenrand höher ist als der Rahmen (Häuser, Gelände), und bei schmalerem
 * Rahmen als 14 mm ragte sie in die Karte. clr: Spiel am Nutgrund des Kreis-Ständers (Radius).
 */
export const FOOT = { length: 76, slotAt: 26, floor: 3, base: 4.5, wall: 3.2, depth: 14, clr: 0.3, play: 0.6, gap: 1 };
export const CRADLE_FRONT = 6;

export function footProfile({ slotW, tilt = 12, depth = FOOT.depth, front = depth, floor = FOOT.floor, wall = FOOT.wall, length = FOOT.length, base = FOOT.base, slotAt = FOOT.slotAt }) {
  const b = (tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)]; // Schlitzachse (nach hinten geneigt)
  const n = [Math.cos(b), -Math.sin(b)]; // quer zum Schlitz
  const xs = slotAt, ys = floor;
  const P = (s, t) => [xs + n[0] * s + u[0] * t, ys + n[1] * s + u[1] * t];
  const half = slotW / 2 + wall;
  const block = poly2([[P(-half, -floor), P(half, -floor), P(half, depth), P(-half, depth)]]);
  const foot = rect2(length, base, length / 2, base / 2);
  let body = track(wasm().CrossSection.hull([block, foot]));
  // Vordere Nutwand wahlweise niedriger als die hintere (Standard: gleich hoch)
  if (front < depth) body = diff2(body, poly2([[P(-length - 20, front), P(-slotW / 2, front), P(-slotW / 2, depth + 40), P(-length - 20, depth + 40)]]));
  // Ecken runden
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  // Unterseite wieder gerade abschneiden (Rundung darf nicht unter y = 0 reichen)
  body = diff2(body, rect2(length * 3, 10, length / 2, -5));
  const slot = poly2([[P(-slotW / 2, 0), P(slotW / 2, 0), P(slotW / 2, depth + 40), P(-slotW / 2, depth + 40)]]);
  // winzige Reststücke aus den Schnitten entfernen
  const prof = clean2(diff2(body, slot), 0.05);
  return { prof, slotBase: [xs, ys], axis: u, across: n };
}

/**
 * Ständer für runde Karten: ein Fuß mit gebogener Nut, die dem Kreisrand folgt. Die Karte steht
 * um `tilt` nach hinten geneigt und taucht überall `depth` mm tief in die Nut ein.
 * R = Außenradius der Karte (mm), slotW = Nutbreite (Kartendicke + Spiel).
 * Rückgabe: { m: Manifold in Millimetern (Unterseite z = 0, Länge entlang x), length, height }.
 */
export function cradleSolid({ R, slotW, tilt = 12, depth = FOOT.depth, front = depth, floor = FOOT.floor, wall = FOOT.wall, footLen = FOOT.length, base = FOOT.base, clr = FOOT.clr, slotAt = FOOT.slotAt }) {
  const W = wasm();
  const b = (tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  const Ri = R - depth; // bis hierhin reicht der Ständer an die Kartenmitte heran
  const Lb = Math.min(110, Math.max(40, 0.9 * R), 1.8 * Ri);
  const Rc = R + clr; // Mittelpunkt der Nut über dem Nutgrund
  const tTop = Rc - Math.sqrt(Ri * Ri - (Lb / 2) ** 2); // Höhe der Bogenenden über dem Nutgrund
  const tmax = tTop + 1.5;
  // Seitenprofil (x = Tiefe von vorn nach hinten, y = Höhe), wie beim Standfuß, nur höher
  const xs = slotAt, ys = floor;
  const P = (s, t) => [xs + n[0] * s + u[0] * t, ys + n[1] * s + u[1] * t];
  const half = slotW / 2 + wall;
  const block = poly2([[P(-half, -floor), P(half, -floor), P(half, tmax), P(-half, tmax)]]);
  const foot = rect2(footLen, base, footLen / 2, base / 2);
  let body = track(W.CrossSection.hull([block, foot]));
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  body = diff2(body, rect2(footLen * 3, 10, footLen / 2, -5));
  // Profil entlang x extrudieren: (x, y, z) -> (z - Lb/2, x, y)
  let m = track(body.extrude(Lb));
  m = track(m.warp((v) => { const x = v[0], y = v[1], z = v[2]; v[0] = z - Lb / 2; v[1] = x; v[2] = y; }));
  // Achse der Karte (Plattennormale) in Weltkoordinaten: (0, n0, n1); Mitte der Nut
  const C = [0, xs + u[0] * Rc, ys + u[1] * Rc];
  const rotX = -(90 + tilt);
  const longLen = 4 * (half + 40);
  const inner = track(track(W.Manifold.cylinder(longLen, Ri, Ri, 256, true).rotate([rotX, 0, 0])).translate(C));
  const groove = track(track(W.Manifold.cylinder(slotW, Rc, Rc, 512, true).rotate([rotX, 0, 0])).translate(C));
  m = track(m.subtract(inner));
  m = track(m.subtract(groove));
  // Vordere Nutwand niedriger (nur `front` mm über den Rand), der untere Text sitzt darüber:
  // Zylinder mit Radius R − front über alles vor der Nut (auch die schräge Vorderseite bis zum Fuß)
  if (front < depth) {
    // endet 0,5 mm in der Nut statt genau auf ihrer Vorderfläche (gleiche Ebenen ergeben Splitter)
    const s0 = -(footLen + half + 10), s1 = -slotW / 2 + 0.5, sm = (s0 + s1) / 2;
    const Rf = R - front;
    const cut = track(track(W.Manifold.cylinder(s1 - s0, Rf, Rf, 512, true).rotate([rotX, 0, 0])).translate([C[0], C[1] + n[0] * sm, C[2] + n[1] * sm]));
    m = track(m.subtract(cut));
  }
  const bb = m.boundingBox();
  // center/up/normal: Lage der Karte im Ständer (für Ansichten und Tests)
  return { m, length: Lb, height: bb.max[2], depth: bb.max[1] - bb.min[1], center: C, up: [0, u[0], u[1]], normal: [0, n[0], n[1]], front };
}

/**
 * Ständer fürs Herz, Maße als Anteil der Herzbreite: half: halbe Breite, top: Höhe der Schultern über dem Nutgrund, round:
 * ihre Rundung, before und behind: Länge vor und hinter der Nut (hinten 3 mm mehr). Er wächst mit, weil der Schwerpunkt des
 * Herzens hoch liegt (60 % der Höhe, beim Quadrat 50 %): Mit dem 50 mm langen Fuß der anderen Karten blieben bei 23 cm nur
 * 7° Reserve gegen Umkippen nach hinten, so sind es in jeder Größe mindestens 10°, auch ganz zurückgelehnt. front: vordere Nutwand über dem
 * Kartenrand (mm). Nut und Winkel sind immer gleich – passt ein Ständer im Druck, passen alle.
 */
export const HEART_STAND = { half: 0.16, top: 0.135, round: 0.055, before: 0.08, behind: 0.24, front: 6 };

/** Maße des Ständers in mm für ein Herz der Breite w und eine Nut slotW; nach unten begrenzt, damit die Nut Platz hat. */
export function heartStandDims(w, slotW) {
  const H = HEART_STAND;
  return {
    half: Math.max(20, H.half * w), top: Math.max(17, H.top * w), round: Math.max(6, H.round * w),
    before: Math.max(slotW / 2 + FOOT.wall + 3, H.before * w), behind: Math.max(slotW / 2 + FOOT.wall + 15, H.behind * w + 3),
  };
}

/**
 * Ständer fürs Herz: ein Block mit V-förmiger Nut. Das Herz liegt mit seinen beiden geraden Flanken auf und rutscht dabei
 * von selbst in die Mitte; seine gerundete Spitze (HEART.round) hängt gut 1 mm frei, sie trägt nichts. w = Breite des Herzens,
 * slotW = Nutbreite (Rahmendicke + Spiel), front: vordere Nutwand über dem Kartenrand; die hintere geht gerade bis oben durch.
 * Gedruckt wird er stehend, ohne Stützen. Rückgabe wie cradleSolid; slotAt: Nutmitte ab der Vorderkante, dims: heartStandDims.
 */
export function heartStand({ w, slotW, tilt = 12, front = HEART_STAND.front, floor = FOOT.floor, wall = FOOT.wall, base = FOOT.base }) {
  const W = wasm(), D = heartStandDims(w, slotW), { half: hw, top, round, before } = D, phi = ((HEART.tip / 2) * Math.PI) / 180;
  const b = (tilt * Math.PI) / 180, u = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  const len = before + D.behind;
  // Fläche in der Kartenebene (x quer, t entlang der geneigten Nutachse ab dem Nutgrund) von s0 bis s1 mm hinter der Nutmitte
  const M = [1, 0, 0, 0, 0, u[0], u[1], 0, 0, n[0], n[1], 0, 0, before, floor, 1];
  const prism = (cs, s0, s1) => track(track(track(cs.extrude(s1 - s0)).translate([0, 0, s0])).transform(M));
  // alles, was mindestens d mm über den Flanken liegt
  const far = 4 * (hw + top), above = (d) => poly2([[[0, d / Math.sin(phi)], [far * Math.tan(phi), d / Math.sin(phi) + far], [-far * Math.tan(phi), d / Math.sin(phi) + far]]]);
  // Seitenprofil wie beim Standfuß, nur höher; quer dazu gleich breit
  const P = (s, t) => [before + n[0] * s + u[0] * t, floor + n[1] * s + u[1] * t], h = slotW / 2 + wall;
  let body = track(W.CrossSection.hull([poly2([[P(-h, -floor), P(h, -floor), P(h, top), P(-h, top)]]), rect2(len, base, len / 2, base / 2)]));
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  body = diff2(body, rect2(len * 3, 10, len / 2, -5));
  let m = track(body.extrude(2 * hw));
  m = track(m.warp((v) => { const x = v[0], y = v[1], z = v[2]; v[0] = z - hw; v[1] = x; v[2] = y; }));
  // von vorn gesehen runde Schultern
  let face = rect2(2 * hw, top + far, 0, (top - far) / 2);
  face = offset2(offset2(face, -round, 'Miter'), round, 'Round', 96);
  m = track(m.intersect(prism(face, -far, far)));
  m = track(m.subtract(prism(above(0), -slotW / 2, slotW / 2)));
  // Vorn endet der Schnitt 0,5 mm in der Nut statt genau auf ihrer Vorderfläche (gleiche Ebenen ergeben Splitter)
  m = track(m.subtract(prism(above(front), -far, -slotW / 2 + 0.5)));
  const bb = m.boundingBox();
  return { m, length: bb.max[0] - bb.min[0], height: bb.max[2], depth: bb.max[1] - bb.min[1], up: [0, u[0], u[1]], normal: [0, n[0], n[1]], front, slotAt: before, dims: D };
}

/**
 * Aufgestellte Karte für die 3D-Ansicht (seit 3.0.2): Lage der Karte in ihren Standfüßen bzw. im Ständer und
 * Lage der Füße, wie beim Hinstellen. Ändert keine Geometrie – nur die Anzeige.
 * Welt: x quer (rechts), y nach hinten (Vorderkante der Füße y = 0), z nach oben (Tisch z = 0), wie die Netze
 * von Ständer und Füßen (Fuß: Profil in x/y, Breite in z → aufgestellt). Die Karte steht um `tilt` nach hinten
 * geneigt, der Rahmen (Dicke frameT) mittig in der Nut, eckig auf dem Nutgrund, rund mittig im Bogen (FOOT.clr), das Herz
 * mit den Flanken auf dem Nutgrund seines Ständers.
 * Die Füße stehen ganz außen auf der flachen Unterkante, 2 mm vor ihrem Ende (neben dem unteren Text) – wie in
 * test_fuesse.mjs geprüft. footWidth = Breite des Fußnetzes.
 * Rückgabe: 4 × 4-Matrizen, spaltenweise (wie three.js): map für die Teile der Karte (Koordinaten wie im Modell:
 * x, y in der Kartenebene, z = Dicke ab der Rückseite), feet je Fuß bzw. Ständer (Koordinaten wie in seinem Netz).
 */
export function standPose({ shape, outerW, outerH, corner = 0, frameT, tilt = 12, footWidth }) {
  const b = (tilt * Math.PI) / 180, s = Math.sin(b), c = Math.cos(b);
  const circle = shape === 'circle', heart = shape === 'heart';
  // Mitte der Karte über dem Nutgrund, entlang der geneigten Nutachse
  const t = heart ? -heartGeom(outerW).tipY : (circle ? outerW / 2 : outerH / 2) + (circle ? FOOT.clr : 0);
  const C = [0, (heart ? heartStandDims(outerW, frameT + FOOT.play).before : FOOT.slotAt) + s * t, FOOT.floor + c * t];
  // Kartenachsen: x → (1, 0, 0), y (Kartenoben) → (0, s, c), z (zur Vorderseite) → (0, −c, s);
  // der Kartenpunkt (0, 0, frameT / 2) – Rahmen mittig in der Nut – liegt auf C
  const map = [1, 0, 0, 0, 0, s, c, 0, 0, -c, s, 0, C[0], C[1] + (c * frameT) / 2, C[2] - (s * frameT) / 2, 1];
  if (circle || heart) return { map, feet: [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]] }; // Ständer steht schon so
  const flat = shape === 'hex' ? outerW / 2 - 2 * corner : outerW - 2 * corner;
  const x = flat / 2 - footWidth / 2 - 2;
  // Fuß: Netz-x (Tiefe) → y, Netz-y (Höhe) → z, Netz-z (Breite) → x, mittig auf ±x
  const feet = [-x, x].map((cx) => [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, cx - footWidth / 2, 0, 0, 1]);
  return { map, feet };
}

export { empty2 };
