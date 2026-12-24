// -*- coding: utf-8 -*-
// model.js – setzt aus den Einstellungen Lithophanie und Halterung zusammen
//
// Ergebnis von buildModel(): Teile mit Netz in Drucklage (z_min = 0), Lage im Zusammenbau,
// Platten für die Projektdatei, Lichtpunkte für die Vorschau und Kennzahlen.

import { flatShape, bottomWidth, CONTOURS, OVAL_CUT } from './shapes.js';
import { meshFlat } from './mesh_flat.js';
import { meshWrap, wrapPoint } from './mesh_wrap.js';
import { flatStand, arcStand, lampBase, lampLid, topRing, autoSlotDepth, flatColumnStand, arcColumnStand } from './holders.js';
import { flatLightXs, flatBaseLength, arcLights, lampLights, lampMinDiameter, arcColumns, flameRule, tiltedLight, round02, CUP, FLOOR, LIGHT_WEB } from './holders.js';
import { TEALIGHT, lightField, lightCompensation } from './light.js';
import { FRAMES, BOX, buildFrame, framePanel, frameDims, panelField } from './rahmen.js';
export { flatLightXs, arcLights, lampLights, lampMinDiameter };
import { cropRect, makeSampler, adjustImage } from './image.js';
import { M, bbox, volume } from './meshutil.js';

export const SHAPES = { flach: 'Flach', bogen: 'Gebogen', zylinder: 'Zylinder-Lampe' };

export const HOLDERS = {
  flach: { standfuss: 'Standfuß', leuchtsockel: 'Leuchtsockel für LED-Teelichter', bilderrahmen: 'Bilderrahmen für LED-Platten', keine: 'Ohne Halterung' },
  bogen: { bogenfuss_licht: 'Bogenfuß mit LED-Teelicht', bogenfuss: 'Bogenfuß', keine: 'Ohne Halterung' },
  zylinder: { lampensockel: 'Lampensockel mit LED-Teelicht', keine: 'Ohne Halterung' },
};

/** Wo das Teelicht steht (Leuchtsockel, Bogenfuß mit Licht). */
export const STANDS = { saeule: 'Auf einer Säule', mulde: 'Im Sockel (bis 3.7)' };
const WITH_LIGHT = ['leuchtsockel', 'bogenfuss_licht', 'lampensockel'];
export const TALL_LIGHT = 160;        // über dieser Bildhöhe sind Teelichter oben schwach (Hinweis, auf ganze cm gerundet)
// Lampe: Wie viel Licht oben ankommt, hängt nur davon ab, wie hoch sie im Verhältnis zum Durchmesser ist. Mit Deckel sind es bei
// 1,35 rund 45 % des hellsten Lichts, bei 1,6 noch 35 %, bei 2 nur 24 % (mit offenem Kopfring halb so viel). 1,35 ist zugleich
// die Höhe, die ein Hochformat-Foto 3:4 dreimal ringsum braucht.
export const LAMP_RATIO = 1.35;
export const lampMaxHeight = (diameter) => Math.round(LAMP_RATIO * diameter);
export const tooTallForTealight = (p) => (p.shape === 'zylinder' ? p.height > lampMaxHeight(p.diameter) + 1 : Math.round(p.height / 10) > TALL_LIGHT / 10);

/** Wie oft ein Foto (Breite / Höhe = ia) ringsum passt, damit es von vorn ganz zu sehen ist: quer zweimal, sonst dreimal, sehr hohe
 *  Fotos viermal (dann wird nichts abgeschnitten). Ein Panorama läuft einmal ganz herum. per: Umfang, extra: Rahmen oben und unten. */
export function lampRepeats(ia, per, extra, hMax) {
  let n = ia > 2.4 ? 1 : ia > 1.15 ? 2 : 3;
  while (n > 1 && n < 4 && per / n / ia + extra > hMax + 2) n++;
  return n;
}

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
  repeats: 1,          // Zylinder: Bild n-mal ringsum …
  repeatAuto: false,   //   … passend zum Foto (lampRepeats, seit 3.10)
  seamBar: false,      // Zylinder: Steg zwischen den Bildern (dort liegt auch die Drucknaht)
  frameW: 3,           // Rahmenbreite
  frameT: 4,           // Rahmendicke
  tMin: 0.8,           // Dicke an der hellsten Stelle
  tMax: 3.0,           // Dicke an der dunkelsten Stelle
  res: 0.2,            // Rasterweite beim Export (mm)
  holder: 'standfuss',
  eyelet: false,       // Öse (nur flach, ohne Halterung)
  topRing: true,       // Zylinder: oben etwas aufsetzen, …
  lid: false,          //   … den weißen Deckel (seit 3.10) oder den offenen Kopfring (bis 3.9)
  podest: 0,           // Zylinder: Teelicht erhöht (mm)
  clearance: 0.45,     // Spiel im Schlitz (gesamt)
  slotDepth: 0,        // 0 = automatisch
  nurLed: false,       // „NUR LED“ vertieft in Schalen, Mulden und Füßen ohne Licht (nurled.js, seit 3.12)
  lightD: 41,          // Mulde für LED-Teelichter bis Ø 40 mm
  lights: 0,           // Anzahl Teelichter (0 = automatisch)
  stand: 'mulde',      // flach und gebogen: Teelicht in der Mulde im Sockel (bis 3.7) oder auf einer 'saeule'
  flameUp: 0.5,        // Säule: Höhe der Flamme, Anteil der Bildhöhe
  flameDist: 0,        // Säule: Abstand der Flamme vom Bild in mm, 0 = automatisch: …
  flameBack: 0.4,      //   … Anteil der Bildhöhe (Bogen: im Mittelpunkt)
  flameNear: 24,       //   … mindestens (mm)
  flameFar: 65,        //   … höchstens (mm)
  tilt: 45,            // Säule: Neigung zum Bild (Grad)
  lightComp: 0,        // Lichtausgleich: heller beleuchtete Stellen dicker, dunklere dünner (0 = aus, 0.5 = halb)
  rahmen: 'S',         // Bilderrahmen: Größe (FRAMES in rahmen.js) …
  quer: false,         //   … Querformat
  rahmenFuss: true,    //   … mit Fuß zum Hinstellen
  ledGap: 12.5,        //   … LEDs bis zum Bild (mm), mindestens so weit wie die LEDs auseinander sind (12 mm)
  ledT: 1.6,           //   … Dicke der LED-Platte (mm), nach dem Kauf messen
  ledPlug: 7,          //   … Platz hinter der Platte für Stecker und Kabel (mm), nach dem Kauf messen
  overhang: 60,        // Überhang des Reliefs beim stehenden Druck höchstens 60° (0 = aus)
  fill: 'waende',      // Innenaufbau der Lithophanie: 'waende' (nur Wände) oder 'fuellung' (2 Wände + 100 % Füllung)
  lithoColor: '#FFFFFF', lithoColorName: 'Weiss',
  holderColor: '#0078BF', holderColorName: 'Marineblau',     // Standardpalette (PLA Matte Marine Blue), seit 3.0
  image: { zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false, auto: true, brightness: 0, contrast: 0, gamma: 1, smooth: 0, sharpen: 0, invert: false,
    lift: 0, visible: false },   // dunkle Fotos aufhellen (Stärke), Tonwerte nur am sichtbaren Teil messen – siehe NEW_PHOTO
};

/**
 * So startet jedes neu geladene Foto. In DEFAULTS stehen diese Werte auf „wie bisher“: Fehlen sie in einem alten Auftrag
 * oder einer alten Einstellungsdatei, setzt normalize() den Wert aus DEFAULTS ein, und das Modell bleibt dasselbe.
 */
export const NEW_PHOTO = {
  image: { lift: 1, visible: true },
  stand: 'saeule', lightComp: 0.5, nurLed: true,
  lid: true, repeatAuto: true, seamBar: true,      // nur Lampe: Der Steg trennt die Bilder und verdeckt die Drucknaht
};

/** Einstellungen für ein neu geladenes Foto (p mit den Werten aus NEW_PHOTO). */
export function forNewPhoto(p) { return { ...p, ...NEW_PHOTO, image: { ...p.image, ...NEW_PHOTO.image } }; }
/** Einstellungen fürs eingebaute Testbild: ganz unverändert, damit wird die Dicke eingestellt. */
export function forTestImage(p) {
  return { ...p, lightComp: 0, image: { ...DEFAULTS.image, auto: false } };
}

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

/** Weniger Lücken zwischen den Wandlinien. Wo die Dicke um eine halbe Bahn wechselt, lässt Arachne sonst Löcher in der Mitte –
 *  Verdacht für die Fehlstellen auf der Rückseite. min_bead_width: ab wie viel Prozent der Düse eine schmalere Zwischenbahn
 *  entsteht (Bambu 85 %), wall_transition_angle: bis zu welchem Keilwinkel die Bahnzahl wechseln darf (Bambu 10°).
 *  Gemessen im Slicer von Bambu Studio 2.9.2: 0,7 bis 0,9 statt 8 bis 9 Lücken je Schicht und 6 bis 10 % kürzere Druckzeit.
 *  Nicht frei weiterdrehen: Bei 60 % ab etwa 45° (bei 50 % ab 35°) rechnet der Slicer Bahnen unter 0 mm Breite aus und bricht
 *  mit „negative spacing“ ab. Mit 75 % und 35° war die schmalste Bahn bei 15 Fotos und Formen mindestens 0,15 mm breit. */
export const WALL_LINES = { min_bead_width: '75%', wall_transition_angle: '35' };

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
    ...WALL_LINES,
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

/** Halterungen mit Säule und Bilderrahmen: dazu Schalen und Füllmuster von „0.20mm Standard“ (das 0,12-mm-Profil hat dickere
 *  Schalen und das langsamere Gyroid) und 10 statt 15 % Füllung. Ein Sockel mit zwei Säulen druckt so rund 40 Minuten schneller. */
export const HOLDER_LEAN = { ...HOLDER_SETTINGS, bottom_shell_layers: '3', sparse_infill_pattern: 'grid', sparse_infill_density: '10%' };

/** Deckel der Lampe: Platte (12 Schichten) und Rand ganz voll, sonst zeichnet sich im Licht das Füllmuster ab. */
export const HOLDER_SOLID = { ...HOLDER_SETTINGS, wall_loops: '3', top_shell_layers: '6', bottom_shell_layers: '6' };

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
  if (!STANDS[p.stand]) p.stand = DEFAULTS.stand;
  if (!FRAMES[p.rahmen]) p.rahmen = DEFAULTS.rahmen;
  p.quer = !!p.quer; p.rahmenFuss = !!p.rahmenFuss;
  num('ledGap', 8, 30); num('ledT', 0.8, 4); num('ledPlug', 3, 20);
  if (p.holder === 'bilderrahmen') {        // Größe und Rand gibt der Rahmen vor
    p.contour = 'rechteck'; [p.width, p.height] = framePanel(p);
    p.frameW = BOX.border; p.frameT = p.tMax;
  }
  num('flameUp', 0.1, 0.9); num('flameDist', 0, 120); num('flameBack', 0.2, 1); num('flameNear', 20, 60); num('flameFar', 30, 120); num('tilt', 0, 45); num('lightComp', 0, 1);
  if (p.flameFar < p.flameNear) p.flameFar = p.flameNear;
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
  p.nurLed = !!p.nurLed; p.eyelet = !!p.eyelet; p.topRing = !!p.topRing; p.lid = !!p.lid; p.seamBar = !!p.seamBar; p.repeatAuto = !!p.repeatAuto;
  p.fill = FILL_MODES[p.fill] ? p.fill : DEFAULTS.fill;
  const im = p.image;
  const inum = (k, lo, hi) => { let v = toNum(im[k]); if (!isFinite(v)) v = DEFAULTS.image[k]; im[k] = Math.min(hi, Math.max(lo, v)); };
  inum('zoom', 0.5, 4); inum('panX', -1, 1); inum('panY', -1, 1);
  inum('rotate', 0, 3); im.rotate = Math.round(im.rotate);
  inum('brightness', -1, 1); inum('contrast', -0.99, 0.99); inum('gamma', 0.2, 5); inum('smooth', 0, 10); inum('sharpen', 0, 3);
  inum('lift', 0, 1.5);
  im.mirror = !!im.mirror; im.auto = !!im.auto; im.invert = !!im.invert; im.visible = !!im.visible;
  if (p.shape !== 'flach' || p.holder !== 'keine') p.eyelet = false;
  return p;
}

/** Geometrie ohne Bild: Abwicklung/Umriss, Bildfläche, Halterungsmaße. */
export function layout(p) {
  const slotted = p.holder !== 'keine' && p.holder !== 'bilderrahmen';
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
  // Hinten (u = 0) liegen Drucknaht und Bildnaht. Bei zwei und vier Bildern wäre vorn auch eine Bildnaht: Dann steht die Lampe im
  // Zusammenbau so gedreht, dass vorn die Mitte eines Bildes ist. Gedruckt wird sie ungedreht.
  const turn = closed && p.lid && n % 2 === 0 ? 180 / n : 0, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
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
    kind: p.shape, p, slotDepth, geo, topExtra, turn,
    domain: [0, W, 0, H],
    imageRect: [u0, u1, v0, v1], aspect: ((u1 - u0) / n) / (v1 - v0), repeats: n,
    inside: () => true, frame, totalH: H,
    toWorld: (u, v, t) => { const [x, y, z] = wrapPoint(geo, u, v, t); return turn ? [x * c - y * s, x * s + y * c, z] : [x, y, z]; },
  };
}

/** Test für Bildpunkte (x, y) des gedrehten Fotos {w, h}: Sind sie auf der Lithophanie zu sehen (Ausschnitt, Umriss, ohne Rahmen)? */
export function visibleTest(L, img) {
  const im = L.p.image, cr = cropRect(img, L.aspect, im.zoom, im.panX, im.panY);
  const [ix0, ix1, iz0, iz1] = L.imageRect, sh = L.kind === 'flach' ? L.shape : null;
  return (x, y) => {
    const fu = (x - cr.x0) / cr.cw, fv = 1 - (y - cr.y0) / cr.ch;
    if (fu < 0 || fu > 1 || fv < 0 || fv > 1) return false;
    if (!sh) return true;
    const u = ix0 + fu * (ix1 - ix0), v = iz0 + fv * (iz1 - iz0), s = sh.sdf(u, v);
    return s < 0 && !sh.isFrame(u, v, s);
  };
}

/**
 * Foto (Graustufen in Arbeitsgröße) so bearbeiten, wie es eingestellt ist – das Ergebnis geht an buildModel().
 * opts.before: ohne Aufhellen, für den Vergleich vorher/nachher.
 */
export function photoOf(gray0, p0, opts = {}) {
  const p = normalize(p0), im = opts.before ? { ...p.image, lift: 0 } : p.image;
  if (!im.visible) return adjustImage(gray0, im);
  const turned = im.rotate % 2 === 1 ? { w: gray0.h, h: gray0.w } : gray0;
  return adjustImage(gray0, im, visibleTest(layout(p), turned));
}
/** Schlüssel: Ändert er sich nicht, liefert photoOf() dasselbe Bild. */
export function photoKey(p0) {
  const p = normalize(p0), { zoom, panX, panY, ...rest } = p.image;
  return JSON.stringify([rest, rest.visible ? [zoom, panX, panY, p.shape, p.contour, p.width, p.height, p.diameter, p.angle, p.repeats, p.cornerRadius, p.frameW, p.frameT, p.holder, p.slotDepth, p.topRing] : 0]);
}

/**
 * Teelichter der eingestellten Halterung – reine Rechnung ohne Manifold, dieselbe für Halterung, Lichtausgleich, Hinweise und
 * Vorschau. Liefert {lights: [{foot, flame, axis, tilt}], lift (Schlitzsohle über dem Tisch), note, reason, room (Innenraum der
 * Lampe mit Deckel, für lightField)}.
 */
export function lightPlan(p, L) {
  const common = { frameT: p.frameT, clearance: p.clearance, lightD: p.lightD, count: p.lights };
  const up = (x, y, z) => tiltedLight([x, y, z + TEALIGHT.flame], 0);
  if (!WITH_LIGHT.includes(p.holder)) return { lights: [], lift: 0 };
  if (L.kind === 'zylinder') {
    const h = round02(Math.max(L.slotDepth, 6) + FLOOR + 0.4), plan = lampLights({ ...common, Rin: L.geo.R, front: p.lid });
    const zp = Math.max(FLOOR, round02(h + p.podest) - 6), lift = h - L.slotDepth;               // wie lampBase()
    const room = p.lid ? { R: L.geo.R, z0: h, z1: lift + L.totalH, lid: p.topRing } : null;
    return { lights: plan.pts.map(([x, y]) => up(x, y, zp)), lift, note: plan.note, reason: plan.reason, room };
  }
  const lift = round02(L.slotDepth + FLOOR) - L.slotDepth, [, , iz0, iz1] = L.imageRect;
  const rule = { z0: lift + iz0, ih: iz1 - iz0, up: p.flameUp, dist: p.flameDist, back: p.flameBack, near: p.flameNear, far: p.flameFar, tilt: p.tilt, lightD: p.lightD };
  if (L.kind === 'flach') {
    if (p.stand !== 'saeule') {
      const y = p.clearance / 2 + LIGHT_WEB + p.lightD / 2;
      return { lights: flatLightXs(lightZone(L), p.lightD, p.lights).map((x) => up(x, y, FLOOR)), lift };
    }
    const { d, z } = flameRule(rule, p.tilt);
    return { lights: flatLightXs(lightZone(L, 0.5), p.lightD, p.lights).map((x) => tiltedLight([x, d, z], p.tilt)), lift };
  }
  const o = { ...common, R: L.geo.R, alpha: L.geo.alpha };
  if (p.stand === 'saeule') return { lift, ...arcColumns({ ...o, rule }) };
  const plan = arcLights(o);
  return { lights: plan.pts.map(([x, y]) => up(x, y, FLOOR)), lift, note: plan.note, reason: plan.reason };
}

/** Rohe Dickenfunktion (u, v) -> mm aus Bild und Einstellungen (ohne Überhangbegrenzung). comp(u, v): Lichtausgleich in mm. */
export function rawThickness(L, gray, comp = null) {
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
    const t = p.tMin + (1 - sample(fu, (v - iz0) / ih)) * dt;
    if (!comp) return t;
    const q = t + comp(u, v);
    return q < p.tMin ? p.tMin : q > p.tMax ? p.tMax : q;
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
export function thicknessField(L, gray, g = 0.1, comp = null) {
  const raw = rawThickness(L, gray, comp);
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

/** Dicke im sichtbaren Bild (ohne Rahmen): {mean (mm), thick (Anteil dicker als „dunkel“ minus 0,5 mm)}. */
export function thicknessStats(L, th) {
  const [a, b, c, d] = L.imageRect, sh = L.kind === 'flach' ? L.shape : null, lim = L.p.tMax - 0.5;
  let s = 0, n = 0, k = 0;
  for (let v = c + 0.5; v < d; v++) for (let u = a + 0.5; u < b; u++) {
    if (sh) { const q = sh.sdf(u, v); if (q >= 0 || sh.isFrame(u, v, q)) continue; } else if (L.frame(u, v)) continue;
    const t = th(u, v);
    s += t; n++; if (t > lim) k++;
  }
  return n ? { mean: s / n, thick: k / n } : { mean: L.p.frameT, thick: 1 };
}

/** Rasterweite: gewünschter Wert, bei sehr großen Flächen gröber (höchstens maxCells Rasterzellen). */
export function effectiveRes(L, res, maxCells = 650000) {
  const [a, b, c, d] = L.domain;
  const area = (b - a) * (d - c);
  return Math.max(res, Math.sqrt(area / maxCells));
}

/**
 * Waagerechter Bereich hinter dem Bild einer flachen Lithophanie, der Licht braucht: die Bildbreite (innerhalb des Rahmens)
 * dort, wo die Flamme steht – im unteren Drittel des Bildes (Mulde im Sockel) oder auf halber Höhe (Säule, at = 0.5).
 */
export function lightZone(L, at = 0.3) {
  const sh = L.shape, fw = L.p.frameW;
  const [ix0, ix1, iz0, iz1] = sh.imageRect;
  const z = iz0 + at * (iz1 - iz0);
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
  const column = p.stand === 'saeule';
  for (let n = 1; n <= 4; n++) {
    if (p.shape === 'flach' && p.holder === 'leuchtsockel') {
      const zone = lightZone(L, column ? 0.5 : 0.3), margin = column ? 2 * (CUP.wall + CUP.foot) : 10;
      if (n === 1) {
        out.auto = flatLightXs(zone, p.lightD, 0).length;
        out.len0 = Math.max(p.width, flatBaseLength(L.slotLen, p.width, flatLightXs(zone, p.lightD, 0), p.lightD, margin));
        out.len = {};
      }
      const len = flatBaseLength(L.slotLen, p.width, flatLightXs(zone, p.lightD, n), p.lightD, margin);
      out.len[n] = len;
      out.ok[n] = len <= BED - 4;
      if (!out.ok[n]) out.why[n] = `Der Sockel wäre ${Math.round(len)} mm lang – zu lang für die Druckplatte.`;
    } else if (p.shape === 'bogen' && p.holder === 'bogenfuss_licht' && column) {
      const m = lightPlan({ ...p, lights: n }, L).lights;
      if (n === 1) out.auto = lightPlan({ ...p, lights: 0 }, L).lights.length;
      out.ok[n] = m.length === n;
      if (!out.ok[n]) out.why[n] = `Für ${n === 1 ? 'ein Teelicht' : n + ' Teelichter'} ist der Bogen zu eng.`;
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
 * Halterung(en) zur Lithophanie. plan: lightPlan(p, L). Liefert {lift (Höhe der Schlitzsohle), parts,
 * notes (Hinweise, z. B. wenn kein Teelicht passt)}.
 */
export function buildHolders(p, L, MF, plan = lightPlan(p, L)) {
  if (p.holder === 'bilderrahmen') return buildFrame(MF, p);
  const parts = [], notes = [];
  const column = p.stand === 'saeule' && plan.lights.length > 0;
  const common = { frameT: p.frameT, clearance: p.clearance, slotDepth: L.slotDepth, lightD: p.lightD, count: p.lights, mark: p.nurLed };
  const add = (st, key = 'halter', assembly = M.identity()) => {
    parts.push({ key, name: st.name, mesh: st.mesh, assembly, info: st });
    if (st.noLight) notes.push(st.noLight);
    if (key === 'halter' && p.nurLed && !st.mark) notes.push('„NUR LED“ hat auf dieser kleinen Halterung keinen Platz. Bitte einen festen Aufkleber anbringen.');
  };
  let lift;
  if (L.kind === 'flach') {
    const light = p.holder === 'leuchtsockel';
    const o = { ...common, slotLen: L.slotLen, panelW: p.width, panelH: p.height };
    const st = light && column ? flatColumnStand(MF, { ...o, lights: plan.lights })
      : flatStand(MF, { ...o, light, lightZone: light ? lightZone(L) : null });
    lift = st.slotFloorZ;
    add(st);
  } else if (L.kind === 'bogen') {
    const light = p.holder === 'bogenfuss_licht', o = { ...common, R: L.geo.R, alpha: L.geo.alpha };
    const st = light && column ? { ...arcColumnStand(MF, { ...o, lights: plan.lights }), noLight: plan.note }
      : light && p.stand === 'saeule' ? { ...arcStand(MF, { ...o, light: false }), noLight: plan.reason }
        : arcStand(MF, { ...o, light });
    lift = st.slotFloorZ;
    add(st);
  } else {
    const st = lampBase(MF, { ...common, Rin: L.geo.R, podest: p.podest, front: p.lid });
    lift = st.slotFloorZ;
    add(st);
    if (p.topRing) {
      const o = { Rin: L.geo.R, frameT: p.frameT, clearance: p.clearance, depth: L.topExtra }, cap = p.lid ? lampLid(MF, o) : topRing(MF, o);
      add(cap, p.lid ? 'deckel' : 'ring', M.mul(M.translate(0, 0, lift + L.totalH + cap.height - cap.depth), M.rotX180()));
      if (p.lid) parts[parts.length - 1].filament = 1;       // weiß wie die Lithophanie
    }
  }
  return { lift, parts, notes };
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
  const led = p.holder === 'bilderrahmen';
  const plan = lightPlan(p, L), field = led ? panelField(L, p) : lightField(L, plan.lights, plan.lift, 2.5, plan.room);
  const th = thicknessField(L, gray, Math.max(0.05, Math.min(0.1, res / 2)), lightCompensation(field, p.lightComp));
  const warnings = [];
  const parts = [];
  const lights = [];           // Flammen im Zusammenbau: [x, y, z, Achse] (für die Vorschau)
  let boards = [];             // LED-Platten im Zusammenbau: [{size, matrix}]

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
    p.frameW, p.clearance, L.slotDepth, p.lightD, p.podest, p.topRing, p.lid, p.cornerRadius, p.lights,
    p.stand, p.flameUp, p.flameDist, p.flameBack, p.flameNear, p.flameFar, p.tilt,
    p.rahmen, p.quer, p.rahmenFuss, p.ledGap, p.ledT, p.ledPlug, p.nurLed]);
  if (p.holder !== 'keine' && MF && opts.holders !== false) {
    let h = cache && cache.get(hkey);
    if (!h) {
      h = buildHolders(p, L, MF, plan);
      if (cache) {
        if (cache.size > 12) cache.clear();
        cache.set(hkey, h);
      }
    }
    lift = h.lift; holderParts = h.parts; warnings.push(...h.notes);
    if (led) boards = h.boards.map((b) => ({ size: b.size, matrix: M.mul(h.place, M.translate(...b.at)) }));
    for (const l of plan.lights) lights.push([...l.flame, l.axis]);
    if (field && tooTallForTealight(p) && L.kind === 'zylinder') warnings.push(`Für Ø ${fmt(p.diameter / 10)} cm ist die Lampe mit ${fmt(p.height / 10)} cm hoch: Oben kommen nur noch etwa ${Math.round(100 * field.top)} % des Lichts an. Besser sind höchstens ${fmt(lampMaxHeight(p.diameter) / 10)} cm.`);
    else if (field && !led && tooTallForTealight(p)) warnings.push(`Bei ${fmt(p.height / 10)} cm Höhe kommt oben nur noch etwa ${Math.round(100 * field.top)} % des Lichts an. Für Teelichter ist das hoch: Besser wirkt der Bilderrahmen mit LED oder eine kleinere Größe (bis ${TALL_LIGHT / 10} cm).`);
  }

  const lithoName = 'Lithophanie';
  parts.push({
    key: 'litho', name: lithoName, filament: 1, mesh: { pos: litho.pos, idx: litho.idx },
    render: lithoRender, assembly: L.turn ? M.mul(M.translate(0, 0, lift), M.rotZ(L.turn)) : M.translate(0, 0, lift), stats: litho.stats,
  });
  for (const h of holderParts) parts.push({ ...h, filament: h.filament || 2 });

  // ---- Kennzahlen & Warnungen ----
  const vol = volume(litho);
  const size = [lb[3] - lb[0], lb[4] - lb[1], lb[5] - lb[2]];
  const print = lithoPrint(p, size);
  // Lithophanie mit Rand (Brim) ringsum, Halterungen ohne Rand
  if (size[0] > BED - 2 * print.brim || size[1] > BED - 2 * print.brim) warnings.push(`Die Lithophanie ist mit ${fmt(Math.max(size[0], size[1]))} mm zu breit für die Druckplatte (256 mm, davon ${print.brim} mm Rand je Seite).`);
  if (size[2] > MAX_H) warnings.push(`Die Lithophanie ist ${fmt(size[2])} mm hoch – der P1S druckt höchstens 250 mm.`);
  for (const h of holderParts) {
    const s = h.info.size;
    if (s[0] > BED - 4 || s[1] > BED - 4) warnings.push(`${partLabel(h.name)} ist mit ${fmt(Math.max(s[0], s[1]))} mm zu groß für die Druckplatte (256 mm).`);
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
    // beim dünnen Kopfring fast alles Wand (≈ 90 %); neuere Teile bringen ihren gemessenen Anteil mit (fill)
    holders: holderParts.map(h => {
      const v = volume(h.mesh);
      return { name: h.name, size: h.info.size, volume: v, grams: v / 1000 * (h.filament === 1 ? DENSITY_PLA : DENSITY_MATTE) * (h.info.fill || (h.key === 'ring' ? 0.9 : 0.47)) };
    }),
    hasTealight: lights.length > 0,
    ledMark: (holderParts.find((h) => h.key === 'halter') || { info: {} }).info.mark || null,      // {where, cap}: „NUR LED“ eingeprägt
    frame: led ? frameFacts(p) : null,
    light: led ? { top: field.top, low: field.low, mean: field.mean, max: field.max, led: true } : field && lights.length ? { top: field.top, low: field.low, mean: field.mean, max: field.max, n: lights.length, z: plan.lights[0].flame[2],
      d: L.kind === 'flach' ? plan.lights[0].flame[1] : L.geo.R + (L.kind === 'bogen' ? plan.lights[0].flame[1] : 0), tilt: plan.lights[0].tilt } : null,
    imageMM: [L.imageRect[1] - L.imageRect[0], L.imageRect[3] - L.imageRect[2]],
    thick: thicknessStats(L, th),
    ratio,
  };
  return { p, layout: L, parts, lights, boards, warnings, info, thickness: th, field: lights.length || led ? field : null };
}

/** Außenmaße (Breite, Höhe, Tiefe) und Leuchtplatten eines Bilderrahmens. */
export function frameFacts(p) {
  const d = frameDims(p), a = 2 * d.ox, b = 2 * d.oz;
  return { outer: p.quer ? [b, a, d.depth] : [a, b, d.depth], boards: d.f.boards, kit: d.f.kit, gap: p.ledGap };
}

/** Name eines Teils zum Anzeigen (in Dateien stehen keine Umlaute). */
export function partLabel(name) {
  return name.replace(/_/g, ' ').replace('Standfuss', 'Standfuß').replace('Bogenfuss', 'Bogenfuß').replace('Rahmenfuss', 'Rahmenfuß').replace('Rueckwand', 'Rückwand');
}

function fmt(v) { return (Math.round(v * 10) / 10).toLocaleString('de-DE'); }

/**
 * Platten für die Projektdatei: 1 = Lithophanie (Weiß), danach die Halterung (Farbe). Halterungsteile
 * liegen nebeneinander, solange sie dieselbe Farbe haben und auf eine Platte passen – sonst bekommt jedes
 * eine eigene Platte (z. B. Lampensockel und weißer Deckel, der weiße Lichtkasten des Bilderrahmens).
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
    const obj = { name: h.name, parts: [{ name: h.name, mesh: h.mesh, filament: h.filament }], settings: { ...(h.info.solid ? HOLDER_SOLID : h.info.lean ? HOLDER_LEAN : HOLDER_SETTINGS) } };
    if (cur && cur.objects[0].parts[0].filament === h.filament && used + GAP + w <= FREE) { cur.objects.push(obj); used += GAP + w; }
    else { cur = { name: 'Halterung', objects: [obj] }; plates.push(cur); used = w; }
  }
  const hp = plates.slice(1);
  // Vorn links ist beim P1S eine Ecke gesperrt (18 × 28 mm). Reicht eine volle Reihe mit einem tiefen Teil bis dorthin, rückt sie nach rechts.
  for (const pl of hp) {
    const bs = pl.objects.map((o) => bbox(o.parts[0].mesh.pos)), ws = bs.map((b) => b[3] - b[0]), total = ws.reduce((a, w) => a + w, GAP * (ws.length - 1));
    if (ws.length < 2 || bs[0][4] - bs[0][1] <= BED - 2 * 28 || total <= BED - 2 * 18) continue;
    let x = 18.5;
    pl.objects.forEach((o, i) => { o.x = x + ws[i] / 2; x += ws[i] + GAP; });
  }
  if (hp.length > 1) hp.forEach((pl) => { pl.name = pl.objects.map(o => partLabel(o.name)).join(' + '); });
  return plates;
}
