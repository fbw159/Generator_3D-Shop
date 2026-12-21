// -*- coding: utf-8 -*-
// model.js – setzt aus den Einstellungen Lithophanie und Halterung zusammen
//
// Ergebnis von buildModel(): Teile mit Netz in Drucklage (z_min = 0), Lage im Zusammenbau,
// Platten für die Projektdatei, Lichtpunkte für die Vorschau und Kennzahlen.

import { flatShape, bottomWidth, CONTOURS, OVAL_CUT } from './shapes.js';
import { meshFlat } from './mesh_flat.js';
import { meshWrap, wrapPoint } from './mesh_wrap.js';
import { flatStand, arcStand, lampBase, topRing, autoSlotDepth } from './holders.js';
import { flatLightXs, flatBaseLength, arcLights, lampLights, lampMinDiameter } from './holders.js';
export { flatLightXs, arcLights, lampLights, lampMinDiameter };
import { cropRect, makeSampler } from './image.js';
import { M, bbox, volume } from './meshutil.js';

export const SHAPES = { flach: 'Flach', bogen: 'Gebogen', zylinder: 'Zylinder-Lampe' };

export const HOLDERS = {
  flach: { standfuss: 'Standfuß', leuchtsockel: 'Leuchtsockel für LED-Teelichter', keine: 'Ohne Halterung' },
  bogen: { bogenfuss_licht: 'Bogenfuß mit LED-Teelicht', bogenfuss: 'Bogenfuß', keine: 'Ohne Halterung' },
  zylinder: { lampensockel: 'Lampensockel mit LED-Teelicht', keine: 'Ohne Halterung' },
};

export const DENSITY_PLA = 1.24;      // g/cm³
export const DENSITY_MATTE = 1.32;    // g/cm³, Bambu PLA Matte (Halterungen seit 3.0)

// Halterungsfarben bis 2.9.3 (PLA Basic, die Rollen haben wir nicht mehr) -> Farbe der Standardpalette (PLA Matte).
// Dazu Gelb (Lemon Yellow, 3.0 bis 3.0.2): seit 3.0.3 nicht mehr auf Vorrat -> Beige, der nächste Ton der Liste.
const OLD_HOLDER = {
  '#0A2989': ['#0078BF', 'Marineblau'], '#161616': ['#000000', 'Schwarz'], '#9D6B3F': ['#AE835B', 'Braun'],
  '#E8DBB7': ['#E8DBB7', 'Beige'], '#00B1B7': ['#A3D8E1', 'Eisblau'], '#8E9089': ['#9B9EA0', 'Grau'], '#C12E1F': ['#DE4343', 'Rot'],
  '#F7D959': ['#E8DBB7', 'Beige'],
};
export const BED = 256, MAX_H = 250;  // Bambu Lab P1S

export const DEFAULTS = {
  name: 'Lithophanie',
  shape: 'flach',
  contour: 'rechteck',
  width: 120,          // flach: Breite außen; gebogen: abgewickelte Breite
  height: 90,          // sichtbare Höhe (ohne Steckzone in der Halterung)
  cornerRadius: 8,
  diameter: 90,        // Zylinder: Außendurchmesser
  angle: 120,          // Bogenwinkel in Grad
  repeats: 1,          // Zylinder: Bild n-mal ringsum
  seamBar: false,      // Zylinder: Steg an der Naht
  frameW: 3,           // Rahmenbreite
  frameT: 4,           // Rahmendicke
  tMin: 0.8,           // Dicke an der hellsten Stelle
  tMax: 3.0,           // Dicke an der dunkelsten Stelle
  res: 0.2,            // Rasterweite beim Export (mm)
  holder: 'standfuss',
  eyelet: false,       // Öse (nur flach, ohne Halterung)
  topRing: true,       // Zylinder: Kopfring
  podest: 0,           // Zylinder: Teelicht erhöht (mm)
  clearance: 0.45,     // Spiel im Schlitz (gesamt)
  slotDepth: 0,        // 0 = automatisch
  lightD: 41,          // Mulde für LED-Teelichter bis Ø 40 mm
  lights: 0,           // Anzahl Teelichter (0 = automatisch)
  overhang: 60,        // Überhang des Reliefs beim stehenden Druck höchstens 60° (0 = aus)
  fill: 'waende',      // Innenaufbau der Lithophanie: 'waende' (nur Wände) oder 'fuellung' (2 Wände + 100 % Füllung)
  lithoColor: '#FFFFFF', lithoColorName: 'Weiss',
  holderColor: '#0078BF', holderColorName: 'Marineblau',     // Standardpalette (PLA Matte Marine Blue), seit 3.0
  image: { zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false, auto: true, brightness: 0, contrast: 0, gamma: 1, smooth: 0, sharpen: 0, invert: false },
};

// ---------------------------------------------------------------- Druckeinstellungen
// Die Projektdatei nutzt Bambus Prozess „0.12mm High Quality @BBL X1C“ (für den P1S freigegeben:
// Außenwand 60, Innenwand 150, Füllung 180 mm/s, Beschleunigung 4.000 mm/s², Außenwand 2.000 mm/s²;
// siehe export3mf.js). Was hier steht, sind Objekt-Einstellungen (Metadata/model_settings.config):
// Sie gelten nur für das jeweilige Objekt. Schlüssel, Werte und Düsenvarianten sind gegen
// PrintConfig.hpp/.cpp von Bambu Studio geprüft (alle pro Objekt erlaubt, vorhanden ab 2.2.0) –
// Prüfprogramm: stadtkarte/tests/pylib/lib/verify3mf.py mit bambu_optionen.json.
// Werte je Düsenvariante (P1S: „Direct Drive Standard“ und „Direct Drive High Flow“) stehen doppelt,
// z. B. "45,45" – mit nur einem Wert bliebe bei der High-Flow-Düse der Wert des Prozesses.
// "zig-zag" ist Bambus interner Name für das Füllmuster „Rectilinear“.

/** Innenaufbau der Lithophanie: nur Wände (Arachne füllt jede Dicke mit Wandlinien) oder 2 Wände + Füllung. */
export const FILL_MODES = { waende: 'Nur Wände (empfohlen)', fuellung: '2 Wände + 100 % Füllung' };

/** Langsamer mit der Höhe (Bambu „Slow down by height“): bis startH unverändert, bis endH linear auf
 *  höchstens endV mm/s und endA mm/s², darüber so. Für flache und gebogene Lithophanien, nicht für die
 *  Lampe (der geschlossene Zylinder schwingt nicht). Während eine Schicht in Höhe z gedruckt wird, ist das
 *  Teil genau z hoch – deshalb hängt die Gefahr des Schwingens nur von z ab, nicht von der Gesamthöhe. */
export const SLOWDOWN = { startH: 100, endH: 200, startV: 180, endV: 45, startA: 4000, endA: 1000 };

const WALL_W = 0.42;             // Linienbreite der Außenwand im Prozess (innen 0,45 mm)
const BRIM = 5, BRIM_WIDE = 8;   // Rand (Brim) in mm; breiter für hohe flache Bilder und das Herz ohne Halterung
const TALL = 150;                // ab dieser Höhe gilt eine flache Lithophanie als hoch
const both = (v) => `${v},${v}`; // gleicher Wert für beide Düsenvarianten

/**
 * Druckeinstellungen der Lithophanie: { settings (Objekt-Einstellungen für die Projektdatei), walls,
 * brim, slowdown (true, wenn langsamer mit der Höhe), tall }. size = [Breite, Tiefe, Höhe] in Drucklage.
 */
export function lithoPrint(p, size) {
  const flat = p.shape === 'flach';
  const tall = flat && size[2] > TALL;
  const narrow = flat && p.contour === 'herz' && p.holder === 'keine';
  // Rand: 5 mm, hohe flache Bilder und das Herz ohne Halterung 8 mm – immer so, dass er auf die Platte passt
  const foot = Math.max(size[0], size[1]);
  const brim = Math.max(BRIM, Math.min(tall || narrow ? BRIM_WIDE : BRIM, Math.floor((BED - 4 - foot) / 2)));
  // Nur Wände: so viele Linien, dass die dickste Stelle (Rahmen, mindestens so dick wie „dunkel“) voll wird
  const walls = p.fill === 'fuellung' ? 2 : Math.min(12, Math.max(3, Math.ceil(p.frameT / (2 * WALL_W) - 1e-9)));
  const slowdown = p.shape !== 'zylinder' && size[2] > SLOWDOWN.startH;
  const settings = {
    layer_height: '0.12',
    wall_loops: String(walls),
    sparse_infill_density: '100%',
    sparse_infill_pattern: 'zig-zag',
    wall_generator: 'arachne',
    seam_position: 'back',
    brim_type: 'outer_only',
    brim_width: String(brim),
  };
  if (slowdown) {
    Object.assign(settings, {
      enable_height_slowdown: both(1),
      slowdown_start_height: both(SLOWDOWN.startH),
      slowdown_start_speed: both(SLOWDOWN.startV),
      slowdown_start_acc: both(SLOWDOWN.startA),
      slowdown_end_height: both(SLOWDOWN.endH),
      slowdown_end_speed: both(SLOWDOWN.endV),
      slowdown_end_acc: both(SLOWDOWN.endA),
    });
  }
  return { settings, walls, brim, slowdown, tall };
}

/** Halterung und Kopfring: 0,20 mm Schichten und das Tempo von „0.20mm Standard @BBL X1C“
 *  (je Düsenvariante wie dort) – sie drucken damit wie bisher, nur mit der Beschleunigung des Prozesses. */
export const HOLDER_SETTINGS = {
  layer_height: '0.2',
  outer_wall_speed: '200,350',
  inner_wall_speed: '300,400',
  sparse_infill_speed: '270,370',
  internal_solid_infill_speed: '250,350',
  top_surface_speed: '200,300',
  gap_infill_speed: '250,250',
};

const HOLDER_OK = (shape, holder) => !!(HOLDERS[shape] && HOLDERS[shape][holder]);

/** Einstellungen bereinigen (Grenzen, gültige Kombinationen). */
export function normalize(p0) {
  const p = { ...DEFAULTS, ...p0, image: { ...DEFAULTS.image, ...(p0.image && typeof p0.image === 'object' ? p0.image : {}) } };
  const toNum = (raw) => (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean' ? NaN : Number(raw));
  const num = (k, lo, hi) => { let v = toNum(p[k]); if (!isFinite(v)) v = DEFAULTS[k]; p[k] = Math.min(hi, Math.max(lo, v)); };
  if (!SHAPES[p.shape]) p.shape = 'flach';
  if (!CONTOURS[p.contour]) p.contour = 'rechteck';
  if (!HOLDER_OK(p.shape, p.holder)) p.holder = Object.keys(HOLDERS[p.shape])[0];
  num('width', 30, 600); num('height', 20, 240); num('diameter', 50, 240); num('angle', 30, 300);
  num('cornerRadius', 0, 60); num('repeats', 1, 6); p.repeats = Math.round(p.repeats);
  num('frameW', 0, 20); num('frameT', 1.2, 8);
  num('tMin', 0.4, 3); num('tMax', 1.0, 6);
  if (p.tMax < p.tMin + 0.4) p.tMax = p.tMin + 0.4;
  if (p.frameT < p.tMax) p.frameT = p.tMax;
  num('res', 0.1, 1.0); num('clearance', 0, 1.5); num('slotDepth', 0, 15); num('lightD', 20, 80); num('podest', 0, 150);
  num('overhang', 0, 89);
  num('lights', 0, 4); p.lights = Math.round(p.lights);
  if (p.shape === 'flach') p.width = Math.min(p.width, 240);      // flach höchstens so breit wie das Eingabefeld (Platte 256 mm)
  if (p.shape === 'flach' && p.contour === 'rundbogen') p.height = Math.min(240, Math.max(p.height, 0.55 * p.width));
  if (p.shape === 'flach' && p.contour === 'kreis') {
    p.width = Math.min(p.width, 240 / (1 - OVAL_CUT));
    p.height = Math.round(p.width * (1 - OVAL_CUT) * 10) / 10;
  }
  // Texte, Farben, Schalter und Bildwerte (z. B. aus einer geladenen Einstellungsdatei) absichern
  p.name = typeof p.name === 'string' ? p.name.slice(0, 60) : DEFAULTS.name;
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const txt = (v, d) => (typeof v === 'string' && v ? v.slice(0, 30) : d);
  p.holderColor = hex(p.holderColor, DEFAULTS.holderColor); p.lithoColor = hex(p.lithoColor, DEFAULTS.lithoColor);
  p.holderColorName = txt(p.holderColorName, DEFAULTS.holderColorName); p.lithoColorName = txt(p.lithoColorName, DEFAULTS.lithoColorName);
  // Halterungsfarben bis 2.9.3 (PLA Basic, die Rollen gibt es nicht mehr) -> Farbe der Standardpalette
  const alt = OLD_HOLDER[p.holderColor.toUpperCase()];
  if (alt) { p.holderColor = alt[0]; p.holderColorName = alt[1]; }
  p.eyelet = !!p.eyelet; p.topRing = !!p.topRing; p.seamBar = !!p.seamBar;
  p.fill = FILL_MODES[p.fill] ? p.fill : DEFAULTS.fill;
  const im = p.image;
  const inum = (k, lo, hi) => { let v = toNum(im[k]); if (!isFinite(v)) v = DEFAULTS.image[k]; im[k] = Math.min(hi, Math.max(lo, v)); };
  inum('zoom', 0.5, 4); inum('panX', -1, 1); inum('panY', -1, 1);
  inum('rotate', 0, 3); im.rotate = Math.round(im.rotate);
  inum('brightness', -1, 1); inum('contrast', -0.99, 0.99); inum('gamma', 0.2, 5); inum('smooth', 0, 10); inum('sharpen', 0, 3);
  im.mirror = !!im.mirror; im.auto = !!im.auto; im.invert = !!im.invert;
  if (p.shape !== 'flach' || p.holder !== 'keine') p.eyelet = false;
  return p;
}

/** Geometrie ohne Bild: Abwicklung/Umriss, Bildfläche, Halterungsmaße. */
export function layout(p) {
  const slotted = p.holder !== 'keine';
  const slotDepth = slotted ? (p.slotDepth > 0 ? p.slotDepth : autoSlotDepth(p.height)) : 0;
  const fw = p.frameW;
  if (p.shape === 'flach') {
    const shape = flatShape(p, slotDepth, p.eyelet);
    const [ix0, ix1, iz0, iz1] = shape.imageRect;
    return {
      kind: 'flach', p, slotDepth, shape,
      domain: [shape.x0, shape.x1, shape.z0, shape.z1],
      imageRect: shape.imageRect, aspect: (ix1 - ix0) / (iz1 - iz0),
      inside: (x, z) => shape.sdf(x, z) < 0,
      frame: (x, z) => shape.isFrame(x, z, shape.sdf(x, z)),
      totalH: shape.z1, slotLen: bottomWidth(p),
      toWorld: (x, z, t) => [x, -t, z],
    };
  }
  const closed = p.shape === 'zylinder';
  const topExtra = closed && slotted && p.topRing ? 4 : 0;
  const H = p.height + slotDepth + topExtra;
  let W, R, alpha;
  if (closed) {
    R = p.diameter / 2 - p.frameT;
    W = 2 * Math.PI * R;
    alpha = 2 * Math.PI;
  } else {
    W = p.width;
    alpha = p.angle * Math.PI / 180;
    R = W / alpha;
  }
  const geo = { closed, W, H, R, alpha };
  const v0 = slotDepth + fw, v1 = H - topExtra - fw;
  const u0 = closed ? 0 : fw, u1 = closed ? W : W - fw;
  const n = closed ? p.repeats : 1;
  const frame = (u, v) => {
    if (v < v0 || v > v1) return true;
    if (!closed) return u < u0 || u > u1;
    if (p.seamBar && fw > 0) {
      const per = W / n;
      const k = u / per;
      const d = Math.abs(k - Math.round(k)) * per;
      return d < fw / 2;
    }
    return false;
  };
  return {
    kind: p.shape, p, slotDepth, geo, topExtra,
    domain: [0, W, 0, H],
    imageRect: [u0, u1, v0, v1], aspect: ((u1 - u0) / n) / (v1 - v0), repeats: n,
    inside: () => true, frame, totalH: H,
    toWorld: (u, v, t) => wrapPoint(geo, u, v, t),
  };
}

/** Rohe Dickenfunktion (u, v) -> mm aus Bild und Einstellungen (ohne Überhangbegrenzung). */
export function rawThickness(L, gray) {
  const p = L.p;
  const [ix0, ix1, iz0, iz1] = L.imageRect;
  const iw = ix1 - ix0, ih = iz1 - iz0;
  const crop = cropRect(gray, L.aspect, p.image.zoom, p.image.panX, p.image.panY);
  const sample = makeSampler(gray, crop);
  const n = L.repeats || 1;
  const dt = p.tMax - p.tMin;
  const relief = (u, v) => {
    let fu = (u - ix0) / iw;
    if (n > 1) { fu *= n; fu -= Math.floor(fu); }
    return p.tMin + (1 - sample(fu, (v - iz0) / ih)) * dt;
  };
  if (L.kind === 'flach') {
    const shape = L.shape;
    return (x, z, s) => (shape.isFrame(x, z, s === undefined ? shape.sdf(x, z) : s) ? p.frameT : relief(x, z));
  }
  return (u, v) => (L.frame(u, v) ? p.frameT : relief(u, v));
}

/**
 * Dickenfeld auf einem feinen Raster (Weite g) mit Überhangbegrenzung: Beim stehenden Druck darf
 * die Dicke von Schicht zu Schicht nach oben nur um tan(Winkel) · Höhe zunehmen. Sonst entstünden
 * frei hängende Kanten – etwa unter dem oberen Rahmen oder über hellen Bildstellen unter dunklen.
 * Die Dicke wird dabei nur verringert (dunkle Kanten werden unten weich), nie vergrößert.
 * Liefert eine Abtastfunktion (u, v) -> mm (bilinear).
 */
export function thicknessField(L, gray, g = 0.1) {
  const raw = rawThickness(L, gray);
  const p = L.p;
  const [u0, u1, v0, v1] = L.domain;
  const periodic = L.kind === 'zylinder';
  const NU = periodic ? Math.max(8, Math.round((u1 - u0) / g)) : Math.max(2, Math.ceil((u1 - u0) / g) + 1);
  const NV = Math.max(2, Math.ceil((v1 - v0) / g) + 1);
  const du = periodic ? (u1 - u0) / NU : (u1 - u0) / (NU - 1);
  const dv = (v1 - v0) / (NV - 1);
  const ang = p.overhang;
  const step = ang > 0 && ang < 89 ? Math.tan(ang * Math.PI / 180) * dv : Infinity;
  const T = new Float32Array(NU * NV);
  const prev = new Float32Array(NU).fill(-1);
  const flat = L.kind === 'flach';
  const sdf = flat ? L.shape.sdf : null;
  let limited = 0;
  for (let j = 0; j < NV; j++) {
    const v = v0 + j * dv;
    const row = j * NU;
    for (let i = 0; i < NU; i++) {
      const u = u0 + i * du;
      let t;
      if (flat) {
        const s = sdf(u, v);
        if (s >= 0) { T[row + i] = NaN; prev[i] = -1; continue; }
        t = raw(u, v, s);
      } else t = raw(u, v);
      const pv = prev[i];
      if (pv >= 0 && t > pv + step) { t = pv + step; limited++; }
      T[row + i] = t;
      prev[i] = t;
    }
  }
  if (flat) fillOutside(T, NU, NV, p.frameT);
  const f = (u, v) => {
    let fu = (u - u0) / du, fv = (v - v0) / dv;
    if (fv < 0) fv = 0; else if (fv > NV - 1) fv = NV - 1;
    let i0, i1, a;
    if (periodic) {
      fu = ((fu % NU) + NU) % NU;
      i0 = Math.floor(fu); a = fu - i0; i1 = i0 + 1 === NU ? 0 : i0 + 1;
    } else {
      if (fu < 0) fu = 0; else if (fu > NU - 1) fu = NU - 1;
      i0 = Math.min(NU - 2, Math.floor(fu)); a = fu - i0; i1 = i0 + 1;
    }
    const j0 = Math.min(NV - 2, Math.floor(fv)), b = fv - j0;
    const r0 = j0 * NU, r1 = r0 + NU;
    return (T[r0 + i0] * (1 - a) + T[r0 + i1] * a) * (1 - b) + (T[r1 + i0] * (1 - a) + T[r1 + i1] * a) * b;
  };
  f.grid = { NU, NV, du, dv, limited, cells: NU * NV };
  return f;
}

/**
 * Zellen außerhalb des Umrisses (NaN) mit dem nächsten Wert von innen füllen – zuerst je Zeile,
 * dann ganze leere Zeilen von der nächsten gefüllten Zeile. So entstehen am Rand beim
 * Interpolieren keine künstlichen Sprünge (wichtig ohne Rahmen).
 */
function fillOutside(T, NU, NV, fallback) {
  const rowHas = new Uint8Array(NV);
  const lastV = new Float32Array(NU), lastD = new Int32Array(NU);
  for (let j = 0; j < NV; j++) {
    const r = j * NU;
    let v = NaN, d = 1 << 30;
    for (let i = 0; i < NU; i++) {
      const x = T[r + i];
      if (x === x) { v = x; d = 0; rowHas[j] = 1; } else d++;
      lastV[i] = v; lastD[i] = d;
    }
    if (!rowHas[j]) continue;
    v = NaN; d = 1 << 30;
    for (let i = NU - 1; i >= 0; i--) {
      const x = T[r + i];
      if (x === x) { v = x; d = 0; continue; }
      d++;
      T[r + i] = (lastV[i] === lastV[i] && lastD[i] <= d) || v !== v ? lastV[i] : v;
    }
  }
  // leere Zeilen (ober- und unterhalb des Umrisses)
  let src = -1;
  for (let j = 0; j < NV; j++) {
    if (rowHas[j]) { src = j; continue; }
    if (src >= 0) T.copyWithin(j * NU, src * NU, src * NU + NU);
  }
  src = -1;
  for (let j = NV - 1; j >= 0; j--) {
    if (rowHas[j]) { src = j; continue; }
    const x = T[j * NU];
    if (x !== x && src >= 0) T.copyWithin(j * NU, src * NU, src * NU + NU);
  }
  for (let k = 0; k < T.length; k++) if (T[k] !== T[k]) T[k] = fallback;
}

/** Rasterweite: gewünschter Wert, bei sehr großen Flächen gröber (höchstens maxCells Rasterzellen). */
export function effectiveRes(L, res, maxCells = 650000) {
  const [a, b, c, d] = L.domain;
  const area = (b - a) * (d - c);
  return Math.max(res, Math.sqrt(area / maxCells));
}

/**
 * Waagerechter Bereich hinter dem Bild einer flachen Lithophanie, der Licht braucht:
 * die Bildbreite (innerhalb des Rahmens) im unteren Drittel des Bildes.
 */
export function lightZone(L) {
  const sh = L.shape, fw = L.p.frameW;
  const [ix0, ix1, iz0, iz1] = sh.imageRect;
  const z = iz0 + 0.3 * (iz1 - iz0);
  let xa = Infinity, xb = -Infinity;
  for (let x = sh.x0; x <= sh.x1 + 1e-9; x += 0.25) {
    if (sh.sdf(x, z) < -fw) { if (x < xa) xa = x; if (x > xb) xb = x; }
  }
  return xb > xa ? [xa, xb] : [ix0, ix1];
}

/**
 * Welche Teelicht-Anzahlen passen bei diesen Einstellungen? Für die Auswahl in der Oberfläche.
 * Liefert {auto, ok: {1: true, …, 4: false}, why: {n: Grund}} – leer, wenn die Halterung kein Licht hat.
 */
export function lightOptions(p0) {
  const p = normalize(p0);
  const out = { auto: 0, ok: {}, why: {} };
  const L = layout(p);
  const base = { frameT: p.frameT, clearance: p.clearance, lightD: p.lightD };
  for (let n = 1; n <= 4; n++) {
    if (p.shape === 'flach' && p.holder === 'leuchtsockel') {
      const zone = lightZone(L);
      if (n === 1) {
        out.auto = flatLightXs(zone, p.lightD, 0).length;
        out.len0 = Math.max(p.width, flatBaseLength(L.slotLen, p.width, flatLightXs(zone, p.lightD, 0), p.lightD));
        out.len = {};
      }
      const len = flatBaseLength(L.slotLen, p.width, flatLightXs(zone, p.lightD, n), p.lightD);
      out.len[n] = len;
      out.ok[n] = len <= BED - 4;
      if (!out.ok[n]) out.why[n] = `Der Sockel wäre ${Math.round(len)} mm lang – zu lang für die Druckplatte.`;
    } else if (p.shape === 'bogen' && p.holder === 'bogenfuss_licht') {
      const o = { ...base, R: L.geo.R, alpha: L.geo.alpha };
      if (n === 1) out.auto = arcLights({ ...o, count: 0 }).pts.length;
      out.ok[n] = arcLights({ ...o, count: n }).pts.length === n;
      if (!out.ok[n]) out.why[n] = `Für ${n === 1 ? 'ein Teelicht' : n + ' Teelichter'} ist der Bogen zu eng.`;
    } else if (p.shape === 'zylinder' && p.holder === 'lampensockel') {
      const o = { ...base, Rin: L.geo.R };
      if (n === 1) out.auto = lampLights({ ...o, count: 0 }).pts.length;
      out.ok[n] = lampLights({ ...o, count: n }).pts.length === n;
      if (!out.ok[n]) out.why[n] = `Für ${n === 1 ? 'ein Teelicht' : n + ' Teelichter'} ist die Lampe zu schmal (ab Ø ${lampMinDiameter(base, n)} mm).`;
    } else return null;
  }
  return out;
}

/**
 * Halterung(en) zur Lithophanie. Liefert {lift (Höhe der Schlitzsohle), parts, lights (Lichtpunkte
 * für die Vorschau, 22 mm über dem Muldenboden), notes (Hinweise, z. B. wenn kein Teelicht passt)}.
 */
export function buildHolders(p, L, MF) {
  const parts = [], lights = [], notes = [];
  const common = { frameT: p.frameT, clearance: p.clearance, slotDepth: L.slotDepth, lightD: p.lightD, count: p.lights };
  const add = (st, key = 'halter', assembly = M.identity()) => {
    parts.push({ key, name: st.name, mesh: st.mesh, assembly, info: st });
    for (const l of st.lights || []) lights.push([l[0], l[1], l[2] + 22]);
    if (st.noLight) notes.push(st.noLight);
  };
  let lift;
  if (L.kind === 'flach') {
    const light = p.holder === 'leuchtsockel';
    const st = flatStand(MF, { ...common, slotLen: L.slotLen, panelW: p.width, panelH: p.height, light,
      lightZone: light ? lightZone(L) : null });
    lift = st.slotFloorZ;
    add(st);
  } else if (L.kind === 'bogen') {
    const st = arcStand(MF, { ...common, R: L.geo.R, alpha: L.geo.alpha, light: p.holder === 'bogenfuss_licht' });
    lift = st.slotFloorZ;
    add(st);
  } else {
    const st = lampBase(MF, { ...common, Rin: L.geo.R, podest: p.podest });
    lift = st.slotFloorZ;
    add(st);
    if (p.topRing) {
      const ring = topRing(MF, { Rin: L.geo.R, frameT: p.frameT, clearance: p.clearance, depth: L.topExtra });
      const ztop = lift + L.totalH;
      add(ring, 'ring', M.mul(M.translate(0, 0, ztop + ring.height - ring.depth), M.rotX180()));
    }
  }
  return { lift, parts, lights, notes };
}

/**
 * Baut Lithophanie und Halterung.
 * MF = Manifold-Modul (nur für Halterungen nötig; null -> ohne Halterung).
 * opts: {res, render (Vorschau-Netz mit Texturkoordinaten), holders: false}
 */
export function buildModel(p0, gray, MF, opts = {}) {
  const p = normalize(p0);
  const L = layout(p);
  const res = effectiveRes(L, opts.res ?? p.res, opts.maxCells);
  const th = thicknessField(L, gray, Math.max(0.05, Math.min(0.1, res / 2)));
  const warnings = [];
  const parts = [];
  const lights = [];

  // ---- Lithophanie ----
  let litho, lithoRender;
  if (L.kind === 'flach') {
    litho = meshFlat(L.shape, th, res, MF);
    lithoRender = litho;
  } else {
    litho = meshWrap(L.geo, th, res);
    lithoRender = L.geo.closed && opts.render ? meshWrap(L.geo, th, res, { render: true }) : litho;
  }
  const lb = bbox(litho.pos);

  // ---- Halterung ----
  let lift = 0;
  let holderParts = [];
  const cache = opts.holderCache;
  const hkey = JSON.stringify([p.shape, p.holder, p.contour, p.width, p.height, p.diameter, p.angle, p.frameT,
    p.frameW, p.clearance, L.slotDepth, p.lightD, p.podest, p.topRing, p.cornerRadius, p.lights]);
  if (p.holder !== 'keine' && MF && opts.holders !== false) {
    let h = cache && cache.get(hkey);
    if (!h) {
      h = buildHolders(p, L, MF);
      if (cache) {
        if (cache.size > 12) cache.clear();
        cache.set(hkey, h);
      }
    }
    lift = h.lift; holderParts = h.parts; lights.push(...h.lights); warnings.push(...h.notes);
  }

  const lithoName = 'Lithophanie';
  parts.push({
    key: 'litho', name: lithoName, filament: 1, mesh: { pos: litho.pos, idx: litho.idx },
    render: lithoRender, assembly: M.translate(0, 0, lift), stats: litho.stats,
  });
  for (const h of holderParts) parts.push({ ...h, filament: 2 });

  // ---- Kennzahlen & Warnungen ----
  const vol = volume(litho);
  const size = [lb[3] - lb[0], lb[4] - lb[1], lb[5] - lb[2]];
  const print = lithoPrint(p, size);
  // Lithophanie mit Rand (Brim) ringsum, Halterungen ohne Rand
  if (size[0] > BED - 2 * print.brim || size[1] > BED - 2 * print.brim) warnings.push(`Die Lithophanie ist mit ${fmt(Math.max(size[0], size[1]))} mm zu breit für die Druckplatte (256 mm, davon ${print.brim} mm Rand je Seite).`);
  if (size[2] > MAX_H) warnings.push(`Die Lithophanie ist ${fmt(size[2])} mm hoch – der P1S druckt höchstens 250 mm.`);
  for (const h of holderParts) {
    const s = h.info.size;
    if (s[0] > BED - 4 || s[1] > BED - 4) warnings.push(`${h.name.replace(/_/g, ' ').replace('Standfuss', 'Standfuß').replace('Bogenfuss', 'Bogenfuß')} ist mit ${fmt(Math.max(s[0], s[1]))} mm zu groß für die Druckplatte (256 mm).`);
  }
  const ratio = size[2] / Math.max(1e-6, Math.min(size[0], size[1]));
  if (print.tall) warnings.push(`Hohe flache Lithophanie: Damit sie beim stehenden Druck nicht schwingt, hat die Projektdatei ${print.brim} mm Rand (Brim) und druckt ab ${SLOWDOWN.startH / 10} cm Höhe langsamer (ab ${SLOWDOWN.endH / 10} cm höchstens ${SLOWDOWN.endV} mm/s) – der Druck dauert dadurch länger.`);
  if (L.kind === 'flach' && p.contour === 'herz' && p.holder === 'keine') warnings.push(`Das Herz steht beim Druck auf einer schmalen Kante – in der Projektdatei sind ${print.brim} mm Rand (Brim) eingestellt.`);

  const info = {
    kind: L.kind, res, size, volume: vol, grams: vol / 1000 * DENSITY_PLA, tris: litho.idx.length / 3,
    print,
    slotDepth: L.slotDepth, imageRect: L.imageRect, domain: L.domain, R: L.geo ? L.geo.R : null,
    outerDiameter: L.kind === 'zylinder' ? 2 * (L.geo.R + p.frameT) : null,
    chord: L.kind === 'bogen' ? 2 * (L.geo.R + p.frameT) * Math.sin(Math.min(Math.PI / 2, L.geo.alpha / 2)) : null,
    // Material der Halterung: Füllung 15 %, 2 Wände – aus Testschnitten etwa 47 % des massiven Körpers,
    // beim dünnen Kopfring fast alles Wand (≈ 90 %)
    holders: holderParts.map(h => {
      const v = volume(h.mesh);
      return { name: h.name, size: h.info.size, volume: v, grams: v / 1000 * DENSITY_MATTE * (h.key === 'ring' ? 0.9 : 0.47) };
    }),
    hasTealight: lights.length > 0,
    imageMM: [L.imageRect[1] - L.imageRect[0], L.imageRect[3] - L.imageRect[2]],
    ratio,
  };
  return { p, layout: L, parts, lights, warnings, info, thickness: th };
}

function fmt(v) { return (Math.round(v * 10) / 10).toLocaleString('de-DE'); }

/**
 * Platten für die Projektdatei: 1 = Lithophanie (Weiß), danach die Halterung (Farbe). Halterungsteile
 * liegen nebeneinander, solange sie auf eine Platte passen – sonst bekommt jedes eine eigene Platte
 * (z. B. Lampensockel und Kopfring großer Lampen).
 */
export function platesOf(model) {
  const lit = model.parts.find(q => q.key === 'litho');
  const hold = model.parts.filter(q => q.key !== 'litho');
  const settings = (model.info.print || lithoPrint(model.p, model.info.size)).settings;
  const plates = [{ name: 'Lithophanie (stehend)', objects: [{ name: model.p.name || 'Lithophanie', parts: [{ name: 'Lithophanie', mesh: lit.mesh, filament: 1 }], settings }] }];
  const GAP = 8, FREE = BED - 4;
  let cur = null, used = 0;
  for (const h of hold) {
    const b = bbox(h.mesh.pos);
    const w = b[3] - b[0];
    const obj = { name: h.name, parts: [{ name: h.name, mesh: h.mesh, filament: 2 }], settings: { ...HOLDER_SETTINGS } };
    if (cur && used + GAP + w <= FREE) { cur.objects.push(obj); used += GAP + w; }
    else { cur = { name: 'Halterung', objects: [obj] }; plates.push(cur); used = w; }
  }
  const hp = plates.slice(1);
  if (hp.length > 1) hp.forEach((pl) => { pl.name = pl.objects.map(o => o.name.replace(/_/g, ' ').replace('Bogenfuss', 'Bogenfuß')).join(' + '); });
  return plates;
}
