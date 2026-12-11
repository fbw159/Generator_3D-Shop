// -*- coding: utf-8 -*-
// shapes.js – Umrisse der flachen Lithophanien als vorzeichenbehaftete Abstandsfunktionen (SDF)
//
// Koordinaten einer flachen Lithophanie (Druck- = Anzeigelage, steht aufrecht):
//   x  = waagerecht, Bildmitte bei x = 0 (rechts = +x, vom Betrachter aus)
//   z  = senkrecht, Unterkante bei z = 0
//   y  = Dicke; Rückseite eben bei y = 0, das Relief zeigt zum Betrachter (−y)
// sdf(x, z) < 0 heißt innen. Werte in mm.

export const CONTOURS = {
  rechteck: 'Rechteck',
  abgerundet: 'Rechteck, runde Ecken',
  rundbogen: 'Rundbogen (Fenster)',
  oval: 'Oval',
  kreis: 'Kreis',
  herz: 'Herz',
};

const SQ2_4 = Math.SQRT2 / 4;
const HEART_W = 2 * (0.25 + SQ2_4);   // 1,2071 Einheiten breit
const HEART_H = 0.75 + SQ2_4;         // 1,1036 Einheiten hoch (Spitze bei 0)
const HEART_CUT = 0.16;               // Anteil der Höhe, der unten abgeschnitten wird (flache Standkante)
export const OVAL_CUT = 0.15;         // so liegt der Umriss an der Standkante bei höchstens 45° Überhang
const JOIN = 1.0;                     // Überlappung Standleiste/Umriss (mm), damit keine Fuge entsteht

function sdBox(px, pz, hx, hz) {
  const qx = Math.abs(px) - hx, qz = Math.abs(pz) - hz;
  const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(qx, qz), 0);
}

// Dreieck (I. Quilez), Punkte gegen den Uhrzeigersinn oder im Uhrzeigersinn
function sdTriangle(px, pz, ax, az, bx, bz, cx, cz) {
  const e0x = bx - ax, e0z = bz - az, e1x = cx - bx, e1z = cz - bz, e2x = ax - cx, e2z = az - cz;
  const v0x = px - ax, v0z = pz - az, v1x = px - bx, v1z = pz - bz, v2x = px - cx, v2z = pz - cz;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const t0 = cl((v0x * e0x + v0z * e0z) / (e0x * e0x + e0z * e0z));
  const t1 = cl((v1x * e1x + v1z * e1z) / (e1x * e1x + e1z * e1z));
  const t2 = cl((v2x * e2x + v2z * e2z) / (e2x * e2x + e2z * e2z));
  const q0x = v0x - e0x * t0, q0z = v0z - e0z * t0;
  const q1x = v1x - e1x * t1, q1z = v1z - e1z * t1;
  const q2x = v2x - e2x * t2, q2z = v2z - e2z * t2;
  const s = Math.sign(e0x * e2z - e0z * e2x);
  const d0 = q0x * q0x + q0z * q0z, s0 = s * (v0x * e0z - v0z * e0x);
  const d1 = q1x * q1x + q1z * q1z, s1 = s * (v1x * e1z - v1z * e1x);
  const d2 = q2x * q2x + q2z * q2z, s2 = s * (v2x * e2z - v2z * e2x);
  const d = Math.min(d0, d1, d2), sg = Math.min(s0, s1, s2);
  return -Math.sqrt(d) * Math.sign(sg);
}

/**
 * Rechteck mit runden Ecken; die unteren Ecken laufen unten in eine 45°-Tangente aus
 * (beim stehenden Druck sonst bis zu 90° Überhang). hx/hz halbe Maße, Mitte (0, cz).
 */
function sdRoundBoxPrintable(px, pz, hx, hz, r, cz) {
  let d = sdRoundBox(px, pz - cz, hx, hz, r);
  if (r <= 0) return d;
  const x = Math.abs(px), z = pz - (cz - hz);              // z ab Unterkante
  const cx = hx - r;                                       // Mittelpunkt der Ecke (cx, r)
  const k = r * Math.SQRT1_2;
  const p45x = cx + k, p45z = r - k;                       // Berührpunkt der 45°-Tangente
  const xb = p45x - p45z;                                  // Tangente (Steigung 1) trifft die Unterkante
  const t = sdTriangle(x, z, cx, 0, xb, 0, p45x, p45z);
  return Math.min(d, t);
}

function sdRoundBox(px, pz, hx, hz, r) {
  const qx = Math.abs(px) - hx + r, qz = Math.abs(pz) - hz + r;
  const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oz * oz) + Math.min(Math.max(qx, qz), 0) - r;
}

function sdCircle(px, pz, r) { return Math.sqrt(px * px + pz * pz) - r; }

// Tropfenform: Kreis mit 45°-Spitze nach oben – ein waagerechtes Loch in einer stehend
// gedruckten Platte braucht so keine Brücke (Überhang höchstens 45°).
function sdTeardrop(px, pz, r) {
  const c = sdCircle(px, pz, r);
  // Quadrat (45° gedreht) mit Ecke oben bei z = r·√2, Ecke unten bei z = 0
  const s = Math.SQRT1_2;
  const qx = (px + pz) * s, qz = (pz - px) * s;          // um 45° gedreht: Quadrat wird [0, r] x [0, r]
  const h = r / 2;                                        // halbe Kantenlänge
  const sq = sdBox(qx - h, qz - h, h, h);                 // Ecken: Kreismitte, Berührpunkte, Spitze oben
  return Math.min(c, sq);
}

// Näherung nach I. Quilez: im Randbereich gut, für den Rahmen genügt das.
function sdEllipse(px, pz, a, b) {
  const k0 = Math.sqrt((px / a) ** 2 + (pz / b) ** 2);
  if (k0 < 1e-9) return -Math.min(a, b);
  const k1 = Math.sqrt((px / (a * a)) ** 2 + (pz / (b * b)) ** 2);
  return k0 * (k0 - 1) / k1;
}

// Herz nach I. Quilez (exakte SDF): Spitze bei (0,0), Kerbe bei (0,1)
function sdHeart(px, py) {
  px = Math.abs(px);
  if (py + px > 1) {
    const dx = px - 0.25, dy = py - 0.75;
    return Math.sqrt(dx * dx + dy * dy) - SQ2_4;
  }
  const ax = px, ay = py - 1;
  const t = 0.5 * Math.max(px + py, 0);
  const bx = px - t, by = py - t;
  return Math.sqrt(Math.min(ax * ax + ay * ay, bx * bx + by * by)) * Math.sign(px - py);
}

/**
 * Umriss einer flachen Lithophanie.
 * p: {contour, width, height, frameW, cornerRadius}
 * barH: Höhe der Steckzone unten (steckt in der Halterung), 0 = keine
 * eyelet: Öse oben zum Aufhängen (nur ohne Halterung sinnvoll)
 * Liefert {sdf, isFrame, x0, x1, z0, z1, imageRect, barH, barW, eyelet}
 */
export function flatShape(p, barH = 0, eyelet = false) {
  const W = p.width, H = p.height, fw = Math.max(0, p.frameW);
  const c = p.contour || 'rechteck';
  let base;             // sdf ohne Öse
  let barW = W;
  let topAtCenter = barH + H;

  if (c === 'rechteck') {
    const hz = (barH + H) / 2;
    base = (x, z) => sdBox(x, z - hz, W / 2, hz);
  } else if (c === 'abgerundet') {
    const r = Math.max(0, Math.min(p.cornerRadius || 0, W / 2 - 0.5, (H + barH) / 2 - 0.5));
    const hz = (barH + H) / 2;
    base = (x, z) => sdRoundBoxPrintable(x, z, W / 2, hz, r, hz);
  } else if (c === 'rundbogen') {
    const R = W / 2;
    const zc = Math.max(barH + H - R, barH + 1);
    // Kreis nur oberhalb der Unterkante (bei niedrigen Bögen reicht er sonst darunter)
    base = (x, z) => Math.max(Math.min(sdBox(x, z - zc / 2, R, zc / 2), sdCircle(x, z - zc, R)), -z);
    topAtCenter = zc + R;
  } else if (c === 'oval' || c === 'kreis') {
    // Ellipse (Kreis: Durchmesser = Breite), unten gerade abgeschnitten
    const a = W / 2;
    const He = c === 'kreis' ? W : H / (1 - OVAL_CUT);
    const b = He / 2;
    const cz = barH - OVAL_CUT * He + b;
    barW = 4 * a * Math.sqrt(OVAL_CUT * (1 - OVAL_CUT));
    const cutZ = barH > 0 ? barH - JOIN : 0;
    const shape = (x, z) => Math.max(sdEllipse(x, z - cz, a, b), cutZ - z);
    if (barH > 0) {
      const hz = (barH + JOIN) / 2;
      base = (x, z) => Math.min(shape(x, z), sdBox(x, z - hz, barW / 2, hz));
    } else base = shape;
  } else if (c === 'herz') {
    const sx = W / HEART_W;
    const yc = HEART_CUT * HEART_H;
    const sz = H / ((1 - HEART_CUT) * HEART_H);
    const k = Math.min(sx, sz);
    barW = 2 * yc * sx;
    const cutZ = barH > 0 ? barH - JOIN : 0;
    const shape = (x, z) => Math.max(sdHeart(x / sx, (z - barH) / sz + yc) * k, cutZ - z);
    if (barH > 0) {
      const hz = (barH + JOIN) / 2;
      base = (x, z) => Math.min(shape(x, z), sdBox(x, z - hz, barW / 2, hz));
    } else base = shape;
    topAtCenter = barH + (1 - yc) * sz;
  } else {
    throw new Error('Unbekannter Umriss: ' + c);
  }

  let sdf = base;
  let z1 = barH + H;
  let eye = null;
  if (eyelet) {
    const rH = 2.5;                                  // Loch Ø 5 mm
    const rT = rH + Math.max(2.5, fw);               // Lasche um das Loch
    const ce = topAtCenter + rH + 1.0;
    eye = { x: 0, z: ce, rHole: rH, rTab: rT };
    sdf = (x, z) => {
      const dz = z - ce;
      const tab = sdTeardrop(x, dz, rT);
      return Math.max(Math.min(base(x, z), tab), -sdTeardrop(x, dz, rH));
    };
    z1 = Math.max(z1, ce + rT * Math.SQRT2);
  }

  const topZ = barH + H;
  const isFrame = (x, z, s) => {
    if (s > -fw || z < barH + fw || z > topZ) return true;
    if (eye) {
      const dz = z - eye.z;
      if (dx2(x, dz) < eye.rTab * eye.rTab) return true;
    }
    return false;
  };

  return {
    kind: 'flach',
    contour: c,
    sdf,
    isFrame,
    x0: -W / 2, x1: W / 2, z0: 0, z1,
    imageRect: [-W / 2 + fw, W / 2 - fw, barH + fw, barH + H - fw],
    barH, barW, eyelet: eye,
    width: W, height: H,
  };
}

function dx2(x, z) { return x * x + z * z; }

/** Kleinste Breite der Standkante (für Halterungen) – bei Rechteck & Co. die volle Breite. */
export function bottomWidth(p) {
  const c = p.contour;
  if (c === 'oval' || c === 'kreis') return 4 * (p.width / 2) * Math.sqrt(OVAL_CUT * (1 - OVAL_CUT));
  if (c === 'herz') return 2 * HEART_CUT * HEART_H * (p.width / HEART_W);
  if (c === 'abgerundet') return p.width;
  return p.width;
}

/**
 * Festes Seitenverhältnis (Breite/Höhe) eines Umrisses – Herz und Kreis haben eine feste Form,
 * alle anderen Umrisse richten sich nach dem Foto (null).
 */
export function naturalAspect(contour) {
  if (contour === 'herz') return HEART_W / ((1 - HEART_CUT) * HEART_H);
  if (contour === 'kreis') return 1 / (1 - OVAL_CUT);     // Kreis mit abgeschnittener Unterkante
  return null;
}
