// model.js – baut aus OSM-Daten und Einstellungen die druckfertigen Teile.
//
// Aufbau (Z nach oben, Rückseite liegt auf dem Druckbett):
//   0 … base                 Sockelplatte (Rückseite mit eingeprägtem Quellenhinweis)
//   base … base+water        Wasser (liegt tiefer als das Land)
//   base … base+land = S0    Land (überall, wo kein sichtbares Wasser ist, auch unter Brücken)
//   S0 … S0+x                Straßen, Bahn, Grün, Gebäude, Markierung – nebeneinander, ohne Überschneidung
//   0 … Zf                   Rahmen (einteilig) mit Schrift obenauf
// Alle Höhen sind Vielfache von 0,2 mm; Farben wechseln nur an Schichtgrenzen.

import * as G from './geo.js';
import { makeProjection, extractFeatures, detailForScale } from './features.js';
import { coastWater } from './coast.js';
import { textStraight, textArc, layoutText, hasFont } from './text.js';
import { shapeDims, shapePoints, outline, inset, ring, markerShape, keyholeProfile, KEYHOLE, footProfile, cradleSolid, CRADLE_FRONT, FOOT, heartGeom, heartTextFit, heartStand, HEART_STAND, oneStand, inHeart } from './shapes.js';
import { layerFilaments, swapEstimate, towerEstimate, primeVolume, plateDensity, flushMatrix, BED, EXCLUDE, SWAP_SECONDS, TOWER } from './checks.js';
import { buildBuildings, aggregation, csPerimeter, COL_GAP } from './buildings.js';
import { terrainLevels, TERRAIN_BACK, rasterCells } from './terrain.js';
import { OSM_BACK, tilesCredit, licenseLine, wrapBack } from './quellen.js';
import { buildLod2, prepareLod2 } from './lod2.js';
import { surfaceField, findShift, measureHouses, MIN_FIT } from './hausform.js';
import { heightRule } from './hoehe.js';
import { landmarks } from './wahrzeichen.js';
import { beside, BESIDE } from './markierung.js';
import { slimCores } from './spitzen.js';
import { placeOne, layoutPlate, towerRange, PLACE, PURGE } from './platte.js';

// Plattenbelegung (seit 3.1 in platte.js, auch für die Topografie)
export { placeOne, towerRange, PLACE, PURGE };

export const VERSION = '3.13';

// Markierung über den Gebäuden daneben (seit 2.9.2): Umkreis um den Umriss und Überstand in mm
export const MARKER = { near: 2, over: 1 };

export const DEFAULTS = {
  name: 'Rostock',
  // Ort und Überschrift folgen der gewählten Adresse (bzw. dem Ort in der Kartenmitte), bis sie von Hand
  // geändert werden (seit 2.9): nameManual für „Name des Auftrags“ (nur intern), text.topManual für die
  // Überschrift. Ein geleertes Feld gilt wieder als automatisch. text.bottomManual: ebenso für den zweiten Text, den
  // nur das Herz von selbst bekommt (applyCoords).
  nameManual: false,
  center: { lat: 54.0887, lon: 12.1405 },
  rotation: 0,
  shape: 'square',
  width: 200,
  height: 160,
  corner: 2,
  groundWidth: 1500,
  frame: { mode: 'integrated', width: 14, above: 3.4, clearance: 0.3, ledge: 4, ledgeT: 1.6, ribs: true, interference: 0.15 },
  // feetColor (seit 3.0): Farbe der Standfüße bzw. des Ständers, 'weiss' oder 'schwarz' – die Oberflächen setzen
  // damit slots.feet (der Rechenkern liest nur slots.feet).
  mount: { keyholes: true, feet: false, tilt: 12, footWidth: 16, feetColor: 'weiss' },
  text: { top: 'ROSTOCK', bottom: '', font: 'fira-xb', cap: 0, spacing: 0.3, topManual: false, bottomManual: false },
  marker: { enabled: false, kind: 'heart', lat: null, lon: null, size: 7, height: 4.0 },
  back: { enabled: true, custom: '' },
  layers: {
    base: 2.4, water: 0.4, land: 0.8, road: 0.4, roadMode: 'raised', rail: 0.4, green: 0.4,
    bldScale: 2.0, bldMin: 0.6, bldMax: 14, defaultHeight: 10, textRaise: 0.6, capT: 0.6,
  },
  // Fuß- und Radwege standardmäßig an (seit 2.7, wie in der Kundenversion), aber nur bis 1:8.000
  // (features.js, FOOTWAY_MPMM) – bei größeren Ausschnitten entfallen sie von selbst
  include: {
    buildings: true, roads: true, footways: true, service: true, rail: true, tram: false,
    water: true, sea: 'auto', streams: true, ditches: false, green: true, piers: true,
  },
  roofs: 'auto', // Dachformen: auto (OSM-Angaben, sonst Annahme für Wohnhäuser) | osm | off
  // Gelände standardmäßig an (seit 2.5, wie die Kundenversion seit 2.4; intern abschaltbar)
  terrain: { enabled: true, exaggeration: 2.0, step: 0.4, maxRelief: 6 },
  roadFactor: 1.0,
  minFeature: 0.5,
  slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  // Laserscan: amtliche 3D-Gebäude (LoD2) und genaue Geländehöhen, wo es sie für den Ort gibt.
  // Ohne passende Daten (oder bei Häuserblöcken ab etwa 1:11.000) bleibt es bei OpenStreetMap.
  laser: { enabled: true },
  // Wahrzeichen (seit 3.3): neue Höhenregel (hoehe.js), Kirchen und die Bauwerke aus wahrzeichen_liste.js. Aus = wie bis 3.2;
  // gespeicherte Aufträge ohne diese Angabe bleiben aus (engine.js, applyOrder), damit Nachbestellungen gleich aussehen.
  landmarks: { enabled: true },
  // Standardfarben (seit 15.12.2026, wie die Vorlage „standard“ in ui/vorlagen.js): Weiß, Blau, Schwarz, Grün.
  // Seit 3.0 (20.12.2026) aus der Standardpalette: Bambu PLA Matte Ivory White, Marine Blue, Charcoal, Grass Green.
  filaments: [
    { color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' },
    { color: '#0078BF', label: 'Marineblau', kind: 'PLA-Matte' },
    { color: '#000000', label: 'Schwarz', kind: 'PLA-Matte' },
    { color: '#61C680', label: 'Grün', kind: 'PLA-Matte' },
  ],
};

// Standardfarben bis 2.9.3 (PLA Basic). Gespeicherte Stände und Aufträge damit bekommen die Farben von heute –
// die alten Rollen haben wir nicht mehr.
const OLD_STANDARD = ['#FFFFFF', '#0086D6', '#000000', '#3F8E43'];

// Höhen exakt auf 0,2 mm (Division statt Multiplikation: 3 * 0.2 wäre 0.6000000000000001)
const q2 = (v) => Math.max(0, Math.round(v * 5) / 5);
const r2 = (v) => Math.round(v * 100) / 100;

function deepMerge(base, over) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!over) return out;
  for (const k of Object.keys(over)) {
    const v = over[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = deepMerge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export function withDefaults(p) {
  const out = deepMerge(DEFAULTS, p || {});
  const fl = out.filaments || [];
  if (fl.length === OLD_STANDARD.length && fl.every((f, i) => String(f.color || '').toUpperCase() === OLD_STANDARD[i] && (!f.kind || f.kind === 'PLA'))) {
    out.filaments = DEFAULTS.filaments.map((f) => ({ ...f }));
  }
  // Stände und Aufträge bis 2.8 kennen den Merker nicht: Eine Überschrift, die nicht der Ortsname ist,
  // wurde von Hand eingegeben; der Name des Auftrags gilt dann als automatisch.
  if (!(p && p.text && typeof p.text.topManual === 'boolean')) {
    const top = String(out.text.top || '').trim();
    out.text.topManual = !!top && top !== DEFAULTS.text.top && top !== String(out.name || '').trim().toUpperCase();
  }
  // Ein zweiter Text aus der Zeit vor dem Herz (bis 3.12) wurde immer von Hand gesetzt
  if (!(p && p.text && typeof p.text.bottomManual === 'boolean')) out.text.bottomManual = !!String(out.text.bottom || '').trim();
  return out;
}

/**
 * Ort übernehmen (gewählte Adresse oder Ort in der Kartenmitte): Name des Auftrags und Überschrift, solange
 * sie nicht von Hand geändert wurden. Rückgabe: true, wenn sich etwas geändert hat.
 */
export function applyPlace(p, place) {
  place = String(place || '').trim();
  if (!place) return false;
  let changed = false;
  if (!p.nameManual && p.name !== place) { p.name = place; changed = true; }
  const top = place.toUpperCase();
  if (!p.text.topManual && p.text.top !== top) { p.text.top = top; changed = true; }
  return changed;
}

/**
 * Zweiter Text auf dem Herz: Mit nur einem Text wäre es einseitig beschriftet. Solange dort niemand etwas einträgt, stehen
 * rechts die Koordinaten der Markierung bzw. der Kartenmitte, und sie wandern mit. Eine Markierung, die nicht mehr auf der
 * Karte liegt, zählt nicht: Sie entfällt im Modell oder springt in die Mitte. Ohne Text links bleibt auch rechts frei (Herz
 * ohne Schrift); andere Formen bekommen nichts von selbst. Rückgabe: true, wenn sich etwas geändert hat.
 */
export function applyCoords(p) {
  if (p.text.bottomManual) return false;
  let t = '';
  if (p.shape === 'heart' && p.frame.mode !== 'none' && String(p.text.top || '').trim()) {
    const m = p.marker;
    let at = p.center;
    if (m.enabled && m.lat != null && m.lon != null) {
      const g = planGeometry(p), [x, y] = g.proj.toMM(m.lat, m.lon);
      if (inHeart(g.dims.outerW, (g.dims.outerW - g.dims.innerW) / 2, x, y)) at = m;
    }
    t = fmtCoord(at.lat, at.lon, true);
  }
  if (p.text.bottom === t) return false;
  p.text.bottom = t;
  return true;
}

/** Ortsnamen, die gerade von selbst gesetzt sind (Name des Auftrags, Überschrift) – für PlaceFollower (engine.js). */
export function autoPlaces(p) {
  return [!p.nameManual && p.name, !p.text.topManual && p.text.top].filter(Boolean);
}

/**
 * Ort unbekannt (die Karte steht woanders, und die Ortsabfrage liefert nichts): lieber keinen nennen als den falschen.
 * Was von Hand eingegeben ist, bleibt. Rückgabe: true, wenn sich etwas geändert hat.
 */
export function forgetPlace(p) {
  let changed = false;
  if (!p.nameManual && p.name) { p.name = ''; changed = true; }
  if (!p.text.topManual && p.text.top) { p.text.top = ''; changed = true; }
  return changed;
}

// ---------------------------------------------------------------------------
// Planung ohne WASM (für die Kartenanzeige und den Datenabruf)
// ---------------------------------------------------------------------------
export function planGeometry(pIn) {
  const p = withDefaults(pIn);
  const fw = p.frame.mode === 'none' ? 0 : p.frame.width;
  const d = shapeDims(p.shape, p.width, p.height, fw);
  const scale = d.innerW / p.groundWidth; // mm je m
  const proj = makeProjection(p.center.lat, p.center.lon, p.rotation, scale);
  const toLL = (pts) => pts.map(([x, y]) => proj.toLatLon(x, y));
  const heart = p.shape === 'heart';
  const innerPts = heart ? shapePoints('heart', d.outerW, 0, 0, 0, fw) : shapePoints(p.shape, d.innerW, d.innerH);
  const outerPts = shapePoints(p.shape, d.outerW, d.outerH);
  const m = Math.max(6, 0.05 * d.innerW);
  // Beim Herz liegt die Mitte der Öffnung etwas über der Kartenmitte: der höhere der beiden Abstände zählt
  const hw = d.innerW / 2 + m, hh = (heart ? Math.max(...innerPts.map((q) => Math.abs(q[1]))) : d.innerH / 2) + m;
  const corners = toLL([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]);
  const lats = corners.map((c) => c[0]), lons = corners.map((c) => c[1]);
  const bbox = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)];
  const groundH = d.innerH / scale;
  const mpmm = 1 / scale;
  // Pfeil nach Kartenoben: bis zum Rand, beim Herz bis zur Kerbe
  const topY = heart ? heartGeom(d.outerW).notch - heartGeom(d.outerW).r - fw : d.innerH / 2;
  return {
    params: p, dims: d, scale, ratio: Math.round(1000 / scale), proj, mpmm, detail: detailForScale(mpmm),
    groundW: p.groundWidth, groundH,
    inner: toLL(innerPts), outer: toLL(outerPts), bbox,
    upArrow: toLL([[0, topY * 0.82], [0, topY * 1.0]]),
  };
}

/** Prüft, ob gespeicherte Daten den nötigen Bereich abdecken. */
export function bboxCovers(have, need) {
  return have && have[0] <= need[0] && have[1] <= need[1] && have[2] >= need[2] && have[3] >= need[3];
}

// ---------------------------------------------------------------------------
// Konturen sammeln (Außenringe gegen, Innenringe im Uhrzeigersinn) -> eine Vereinigung
// ---------------------------------------------------------------------------
function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function orient(r, ccw) {
  const a = signedArea(r);
  return (a > 0) === ccw ? r : r.slice().reverse();
}

function addAreas(list, out) {
  for (const a of list) {
    for (const r of a.outer) out.push(orient(r, true));
    for (const r of a.inner) out.push(orient(r, false));
  }
  return out;
}

function discPts(x, y, r) {
  const n = r < 0.6 ? 8 : r < 1.5 ? 12 : 16;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return pts;
}

function addStrokes(lines, out) {
  for (const { pts, w } of lines) {
    const r = w / 2;
    const n = pts.length;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const nx = (-dy / L) * r, ny = (dx / L) * r;
      out.push([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]]);
    }
    // Rundungen an Enden und Knicken > 8°
    for (let i = 0; i < n; i++) {
      let need = i === 0 || i === n - 1;
      if (!need) {
        const a = pts[i - 1], b = pts[i], c = pts[i + 1];
        const u1 = [b[0] - a[0], b[1] - a[1]], u2 = [c[0] - b[0], c[1] - b[1]];
        const l1 = Math.hypot(...u1), l2 = Math.hypot(...u2);
        if (l1 > 1e-9 && l2 > 1e-9) {
          const cos = (u1[0] * u2[0] + u1[1] * u2[1]) / (l1 * l2);
          need = cos < Math.cos((8 * Math.PI) / 180);
        }
      }
      if (need) out.push(discPts(pts[i][0], pts[i][1], r));
    }
  }
  return out;
}

/**
 * Prüfer für Häuser mit Dachkörper: Liegt der Grundriss (Ring) mit 0,3 mm Abstand ganz auf der Karte? Bei konvexen Formen
 * genügen seine Ecken; beim Herz kann eine Wand trotzdem durch die Kerbe laufen, dort zählt die Fläche.
 */
function insideTest(MA) {
  const area = G.offset2(MA, -0.3, 'Miter'), polys = area.toPolygons();
  if (polys.length !== 1) return null;
  const P = polys[0], corners = (ring) => ring.every((q) => pointInRing(P, q[0], q[1]));
  if (!G.isConcave(MA)) return corners;
  return (ring) => {
    if (!corners(ring)) return false;
    const cs = G.poly2([ring]), out = G.diff2(cs, area), a = out.isEmpty() ? 0 : out.area();
    G.freeExcept([area], cs, out);
    return a < 1e-4;
  };
}

function containedIn(cs, region, tol = 1e-3) {
  if (cs.isEmpty()) return true;
  return G.diff2(cs, region).area() <= tol * Math.max(1, cs.area());
}

// ---------------------------------------------------------------------------
// Rahmen (Scheibenstapel mit 45°-Fasen in 0,2-mm-Stufen) und Schlüssellöcher
// ---------------------------------------------------------------------------
function frameStack(O, I, Zf, opt) {
  const { chamferBottom = 0.4, chamferTop = 0.6, keyholes = [], ribs = null, ribZ = [0, 0], ledge = null } = opt;
  const cuts = new Set([0, Zf]);
  const nb = Math.round(chamferBottom / G.LAYER), nt = Math.round(chamferTop / G.LAYER);
  for (let i = 0; i <= nb; i++) cuts.add(r2(i * G.LAYER));
  for (let i = 0; i <= nt; i++) cuts.add(r2(Zf - i * G.LAYER));
  if (keyholes.length) { cuts.add(KEYHOLE.entry); cuts.add(KEYHOLE.channel); }
  if (ribs) { cuts.add(r2(ribZ[0])); cuts.add(r2(ribZ[1])); }
  if (ledge) cuts.add(r2(ledge.t));
  const zs = [...cuts].filter((z) => z >= 0 && z <= Zf).sort((a, b) => a - b);
  const entry = keyholes.length ? G.union2(keyholes.map((k) => keyholeProfile('entry', k.x, k.y))) : null;
  const chan = keyholes.length ? G.union2(keyholes.map((k) => keyholeProfile('channel', k.x, k.y))) : null;
  const stack = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const z0 = zs[i], z1 = zs[i + 1], zm = (z0 + z1) / 2;
    let a = 0, b = 0;
    if (zm < chamberEnd(chamferBottom)) a = chamferBottom - zm; // Fase unten außen
    if (zm > Zf - chamferTop) { a = Math.max(a, zm - (Zf - chamferTop)); b = zm - (Zf - chamferTop); }
    let cs = ring(O, I, a, b);
    if (ribs && zm > ribZ[0] && zm < ribZ[1]) cs = G.union2([cs, ribs]);
    if (ledge && zm < ledge.t) cs = G.union2([cs, ledge.cs]);
    if (entry && zm < KEYHOLE.entry) cs = G.diff2(cs, entry);
    else if (chan && zm < KEYHOLE.channel) cs = G.diff2(cs, chan);
    stack.push([z0, z1, cs]);
  }
  return G.stack3(stack);
}

function chamberEnd(c) {
  return c;
}

/** Zwei Schlüssellöcher im Rahmenband suchen (links und rechts, möglichst weit oben). */
function findKeyholes(O, I, shape, dims, fw) {
  const band = G.offset2(ring(O, I), -1.6, 'Round', 24); // mindestens 1,6 mm Wand ringsum
  const res = [];
  const H = dims.outerH, Wd = dims.outerW;
  for (const side of [-1, 1]) {
    let found = null;
    // von oben nach unten, von außen nach innen suchen
    const xs = [];
    for (let dx = fw * 0.5; dx <= fw * 2.5; dx += 0.5) xs.push(side * (Wd / 2 - dx));
    const yTop = H / 2 - 4, yMin = shape === 'circle' || shape === 'hex' ? -2 : H * 0.05;
    for (let y = yTop; y >= yMin && !found; y -= 1) {
      for (const x of xs) {
        const ch = keyholeProfile('channel', x, y - KEYHOLE.travel);
        if (containedIn(ch, band, 1e-4)) { found = { x, y: y - KEYHOLE.travel }; break; }
      }
    }
    if (found) res.push(found);
  }
  return res.length === 2 ? res : [];
}

/** Rippen (Klemmnasen) auf der Innenkante der Rahmenöffnung. */
function ribShapes(shape, dims, I, prot) {
  const rb = 1.0;
  const pts = [];
  const a = dims.innerW / 2, b = dims.innerH / 2;
  if (shape === 'heart') {
    // je Seite zwei auf der Flanke und zwei auf dem Bogen, mit etwa gleichem Abstand; in der Kerbe keine
    const g = heartGeom(dims.outerW), r = g.R - (dims.outerW - dims.innerW) / 2, n = [Math.cos(g.phi), -Math.sin(g.phi)];
    const q0 = [g.a + r * n[0], g.yc + r * n[1]], len = (q0[1] - (g.tipY + (dims.outerW - dims.innerW) / 2 / Math.sin(g.phi))) / Math.cos(g.phi);
    for (const s of [-1, 1]) {
      for (const t of [0.12, 0.62]) pts.push([s * (q0[0] - t * len * Math.sin(g.phi)), q0[1] - t * len * Math.cos(g.phi), s * n[0], n[1]]);
      for (const w of [15, 85]) { const t = (w * Math.PI) / 180; pts.push([s * (g.a + r * Math.cos(t)), g.yc + r * Math.sin(t), s * Math.cos(t), Math.sin(t)]); }
    }
  } else if (shape === 'circle') {
    for (let k = 0; k < 8; k++) {
      const t = ((22.5 + 45 * k) * Math.PI) / 180;
      pts.push([a * Math.cos(t), a * Math.sin(t), Math.cos(t), Math.sin(t)]);
    }
  } else if (shape === 'hex') {
    const ap = b; // Innenhöhe/2 = Apothem
    for (let k = 0; k < 6; k++) {
      const t = ((30 + 60 * k) * Math.PI) / 180;
      pts.push([ap * Math.cos(t), ap * Math.sin(t), Math.cos(t), Math.sin(t)]);
    }
  } else {
    for (const s of [-0.5, 0.5]) {
      pts.push([s * a, b, 0, 1], [s * a, -b, 0, -1], [a, s * b, 1, 0], [-a, s * b, -1, 0]);
    }
  }
  return G.union2(pts.map(([x, y, nx, ny]) => G.circle2(rb, 24, x + nx * (rb - prot), y + ny * (rb - prot))));
}

// ---------------------------------------------------------------------------
// Schrift auf dem Rahmen
// ---------------------------------------------------------------------------
// opt.standFront (Kreis): der Ständer bedeckt außen so viele mm – der Text sitzt kleiner darüber.
// opt.maxLen (eckig): höchstens so lang, damit die Standfüße links und rechts daneben passen.
function frameText(txt, where, p, O, I, dims, fw, warnings, opt = {}) {
  if (!txt || !txt.trim()) return null;
  txt = txt.trim();
  const font = p.text.font;
  if (!hasFont(font)) { warnings.push('Schrift nicht geladen – Text entfällt'); return null; }
  const ct = p.layers.capT;
  const marg = ct + 0.5;
  let flat = ring(O, I, marg, marg);
  const bandW = fw - 2 * marg;
  if (bandW < 3) { warnings.push('Rahmen zu schmal für Text'); return null; }
  let cap = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62);
  const top = where === 'top';
  // Kreis mit Ständer: unterer Text zwischen Innenkante des Rahmens und Oberkante des Ständers
  let rBand = null;
  if (opt.standFront != null && p.shape === 'circle') {
    const rLo = dims.innerW / 2 + marg, rHi = dims.outerW / 2 - opt.standFront - 0.8;
    if (rHi - rLo < 2) {
      warnings.push(`Unterer Text entfällt: Über dem Ständer bleibt auf dem Rahmen kein Platz. Rahmen breiter machen (mindestens ${String(Math.ceil(opt.standFront + 0.8 + 2 + 2 * marg)).replace('.', ',')} mm) oder Ständer abwählen.`);
      return null;
    }
    rBand = [rLo, rHi];
    flat = G.inter2(flat, G.diff2(G.circle2(rHi, 256), G.circle2(rLo, 256)));
    cap = Math.min(p.text.cap > 0 ? p.text.cap : 99, (rHi - rLo) * 0.86);
  }
  let cs = null, missing = [];
  for (let iter = 0; iter < 14; iter++) {
    if (p.shape === 'circle') {
      const rMid = rBand ? (rBand[0] + rBand[1]) / 2 : (dims.outerW / 2 + dims.innerW / 2) / 2;
      const maxAng = 150;
      const t = textArc(txt, font, cap, rMid, top ? 90 : 270, !top, p.text.spacing);
      missing = t.missing;
      if (t.angle > maxAng) { cap *= Math.max(0.5, maxAng / t.angle) * 0.98; continue; }
      cs = t.cs;
    } else {
      let maxLen, cy;
      if (p.shape === 'hex') {
        const sideIn = dims.innerW / 2;
        maxLen = sideIn + fw * 0.35;
        cy = (dims.outerH / 2 + dims.innerH / 2) / 2;
      } else {
        maxLen = dims.innerW * 0.94;
        cy = (dims.outerH / 2 + dims.innerH / 2) / 2;
      }
      if (opt.maxLen != null) maxLen = Math.min(maxLen, opt.maxLen);
      const t = textStraight(txt, font, cap, 0, 0, p.text.spacing);
      missing = t.missing;
      if (t.cs.isEmpty()) return null;
      const b = G.bounds2(t.cs);
      const w = b[2] - b[0];
      if (w > maxLen) { cap *= Math.max(0.5, maxLen / w) * 0.98; continue; }
      // senkrecht nach Umriss (inkl. Unterlängen) mittig ins Band setzen
      const mid = (b[1] + b[3]) / 2;
      cs = G.translate2(t.cs, 0, (top ? cy : -cy) - mid);
    }
    if (!cs || cs.isEmpty()) return null;
    if (containedIn(cs, flat, 0.002)) break;
    cap *= 0.92;
    cs = null;
  }
  if (missing.length) warnings.push(`Zeichen fehlen in der Schrift und werden weggelassen: ${missing.join(' ')}`);
  if (!cs) { warnings.push(`Text „${txt}“ passt nicht auf den Rahmen`); return null; }
  if (cap < 3.5) warnings.push(`Text „${txt}“ ist sehr klein (Versalhöhe ${cap.toFixed(1)} mm) – kürzer fassen oder Rahmen breiter machen`);
  cs = G.inter2(cs, flat);
  const thin = G.thinArea(cs, 0.42);
  if (thin > Math.max(1.5, 0.03 * cs.area())) warnings.push(`Text „${txt}“ hat feine Stellen unter 0,42 mm (${thin.toFixed(1)} mm²) – fettere Schrift oder größer wählen`);
  return { cs, cap };
}

/**
 * Schrift auf dem Herz: „Text oben“ läuft über den linken Bogen, „Text unten“ über den rechten, beide von links nach rechts.
 * Beide sitzen gleich hoch und sind gleich groß, solange nicht einer viel länger ist (heartTextFit). Die Kerbe bleibt frei,
 * die Flanken auch – dort greift der Ständer. Rückgabe { top, bottom }, je { cs, cap } oder null.
 */
function heartText(p, O, I, dims, fw, warnings) {
  const txt = ['top', 'bottom'].map((k) => String(p.text[k] || '').trim());
  const out = { top: null, bottom: null };
  if (!txt[0] && !txt[1]) return out;
  if (!hasFont(p.text.font)) { warnings.push('Schrift nicht geladen – Text entfällt'); return out; }
  const marg = p.layers.capT + 0.5, flat = ring(O, I, marg, marg), bandW = fw - 2 * marg;
  if (bandW < 3) { warnings.push('Rahmen zu schmal für Text'); return out; }
  const font = p.text.font, sp = p.text.spacing, missing = new Set();
  const len = txt.map((t) => {
    if (!t) return null;
    const L = layoutText(t, font, 1, 0);
    L.missing.forEach((c) => missing.add(c));
    return { k: L.width, c: Math.max(0, L.glyphs.length - 1) * sp };
  });
  if (missing.size) warnings.push(`Zeichen fehlen in der Schrift und werden weggelassen: ${[...missing].join(' ')}`);
  let capMax = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62), cs = [null, null], fit = null;
  for (let iter = 0; iter < 16; iter++, capMax *= 0.94) {
    fit = heartTextFit(dims.outerW, fw, len, capMax);
    cs = [0, 1].map((i) => {
      if (!fit.cap[i]) return null;
      const t = textArc(txt[i], font, fit.cap[i], fit.r, i ? fit.mid : 180 - fit.mid, false, sp).cs;
      return t.isEmpty() ? null : G.translate2(t, i ? fit.g.a : -fit.g.a, fit.g.yc);
    });
    if (cs.every((c) => !c || containedIn(c, flat, 0.002))) break;
    if (iter === 15) cs = [null, null];
  }
  ['top', 'bottom'].forEach((k, i) => {
    if (!txt[i] || !len[i].k) return;
    if (!cs[i]) { warnings.push(`Text „${txt[i]}“ passt nicht auf den Rahmen`); return; }
    if (fit.cap[i] < 3.5) warnings.push(`Text „${txt[i]}“ ist sehr klein (Versalhöhe ${fit.cap[i].toFixed(1)} mm) – kürzer fassen oder Rahmen breiter machen`);
    const c = G.inter2(cs[i], flat), thin = G.thinArea(c, 0.42);
    if (thin > Math.max(1.5, 0.03 * c.area())) warnings.push(`Text „${txt[i]}“ hat feine Stellen unter 0,42 mm (${thin.toFixed(1)} mm²) – fettere Schrift oder größer wählen`);
    out[k] = { cs: c, cap: fit.cap[i] };
  });
  return out;
}

// ---------------------------------------------------------------------------
// Rückseite: Quellenhinweis spiegelverkehrt eingeprägt
// ---------------------------------------------------------------------------
// Beim Herz steht er höher als in der Mitte: Zur Spitze hin wird die Fläche schmal, die Schrift müsste kleiner werden
function backText(lines, region, warnings, heart = false) {
  const L = lines.filter((s) => s && s.trim());
  if (!L.length || !hasFont('fira-b')) return null;
  const b = G.bounds2(region);
  if (heart) { const up = 0.24 * (b[3] - b[1]); b[1] += up; b[3] += up; }
  const maxW = (b[2] - b[0]) * 0.8;
  let cap = 3.2;
  for (let iter = 0; iter < 10; iter++) {
    const parts = [];
    let widest = 0;
    const lh = cap * 1.75;
    L.forEach((s, i) => {
      const t = textStraight(s, 'fira-b', cap, 0, ((L.length - 1) / 2 - i) * lh, 0.15);
      if (!t.cs.isEmpty()) { parts.push(t.cs); widest = Math.max(widest, t.width); }
    });
    if (widest > maxW && cap > 1.6) { cap *= Math.max(0.6, maxW / widest) * 0.97; continue; }
    let cs = G.union2(parts);
    const cb = G.bounds2(cs);
    cs = G.translate2(cs, (b[0] + b[2]) / 2 - (cb[0] + cb[2]) / 2, (b[1] + b[3]) / 2 - (cb[1] + cb[3]) / 2);
    cs = G.mirrorX2(cs);
    const cb2 = G.bounds2(cs);
    cs = G.translate2(cs, (b[0] + b[2]) / 2 - (cb2[0] + cb2[2]) / 2, 0);
    if (!containedIn(cs, region, 0.001)) { cap *= 0.85; continue; }
    return cs;
  }
  warnings.push('Rückseitentext passt nicht und entfällt');
  return null;
}

// ---------------------------------------------------------------------------
// Hauptfunktion
// ---------------------------------------------------------------------------
/**
 * osm: parseOverpass-Ergebnis (oder null), pIn: Einstellungen, progress(step, frac),
 * extra: { dem } – Höhendaten für das Gelände (Terrain Tiles, RGB-Kacheln oder Raster aus dem Laserscan;
 *                  dem.credit ersetzt dann die Quellenangabe der Terrain Tiles), sonst flach.
 *        { lod2 } – amtliche 3D-Gebäude (LoD2) aus laserdata.js: { source, label, credit, buildings }.
 *                   Sie ersetzen die OSM-Gebäude; OSM-Gebäude, die im LoD2 fehlen (Neubauten), kommen
 *                   mit ihrer OSM-Höhe dazu. Nur bei Einzelhäusern (bis etwa 1:11.000).
 *        { lod2Fill(ringMM) -> { p50, p90, n } } – Laserhöhen (m) für diese ergänzten Gebäude (optional).
 *        { surface } – Oberflächenmodelle aus oberflaeche.js: Damit werden die OSM-Gebäude vermessen (Höhe und
 *                      Dachform, hausform.js), bei Einzelhäusern bis etwa 1:11.000.
 */
export function buildModel(osm, pIn, progress = () => {}, extra = {}) {
  const t0 = Date.now();
  const p = withDefaults(pIn);
  const warnings = [];
  const Lr = p.layers;
  const plan = planGeometry(p);
  const { proj, scale, dims } = plan;
  const mpmm = plan.mpmm;
  const mode = p.frame.mode;
  const fw = mode === 'none' ? 0 : p.frame.width;
  const minF = p.minFeature;
  const rule = heightRule(Lr, !!(p.landmarks && p.landmarks.enabled));

  // Höhen
  const base = q2(Lr.base), S0 = q2(Lr.base + Lr.land), Wt = q2(Lr.base + Lr.water);
  const raise = q2(Lr.textRaise) || 0.6;
  if (Wt > S0) warnings.push('Wasser ist höher als das Land eingestellt');

  progress('Umrisse', 0.02);
  const O = outline(p.shape, p.width, p.height, p.corner);
  const I = mode === 'none' ? O : inset(O, fw);
  const T = mode === 'separate' ? inset(I, p.frame.clearance) : null;
  const MA = mode === 'separate' ? T : I;
  const maB = G.bounds2(MA);

  // ---- Merkmale ----
  progress('Daten einordnen', 0.05);
  const workBox = [maB[0] - 2, maB[1] - 2, maB[2] + 2, maB[3] + 2];
  const F = osm ? extractFeatures(osm, proj, workBox, { ...p.include, roadFactor: p.roadFactor, defaultHeight: Lr.defaultHeight, builtUp: plan.detail === 'coarse' }) : null;
  const counts = F ? { ...F.counts } : {};

  // ---- Wasser und Meer (vor dem Gelände: Wasserflächen liegen dort eben) ----
  progress('Wasser und Küste', 0.06);
  let water = G.empty2();
  let waterBox = G.empty2(); // Wasser im Arbeitsbereich, vor dem Zuschnitt auf die Karte
  let seaInfo = null;
  if (F && p.include.water !== false) {
    const c = addAreas(F.waterAreas, []);
    addStrokes(F.waterLines, c);
    water = c.length ? G.poly2(c, 'NonZero') : G.empty2();
    if (p.include.sea !== 'off' && F.coast.length) {
      const box = [maB[0] - 3, maB[1] - 3, maB[2] + 3, maB[3] + 3];
      const cw = coastWater(F.coast, box);
      for (const pr of new Set(cw.problems)) warnings.push(pr);
      let sea = cw.fullBox ? G.rect2(box[2] - box[0], box[3] - box[1], (box[0] + box[2]) / 2, (box[1] + box[3]) / 2) : G.poly2(cw.water, 'NonZero');
      if (cw.islands.length) sea = G.diff2(sea, G.poly2(cw.islands, 'NonZero'));
      if (p.include.sea === 'invert') sea = G.diff2(G.rect2(box[2] - box[0], box[3] - box[1], (box[0] + box[2]) / 2, (box[1] + box[3]) / 2), sea);
      seaInfo = { pieces: cw.water.length, islands: cw.islands.length };
      water = G.union2([water, sea]);
    }
    waterBox = water;
    water = G.inter2(water, MA);
    if (F.piers.length || F.pierLines.length) {
      const pc = addAreas(F.piers, []);
      addStrokes(F.pierLines, pc);
      water = G.diff2(water, G.poly2(pc, 'NonZero'));
    }
  }

  // ---- Gelände: Höhenstufen als Flächen; jede Stufe ist ein Band mit eigener Grundhöhe ----
  let TL = null;
  let flatWater = 0; // eingeebnete Gewässer
  let bands = [{ t: 0, cs: MA }];
  const Rterr = []; // kumulativ: alles mindestens auf Stufe t
  if (p.terrain && p.terrain.enabled) {
    if (!extra.dem) warnings.push('Gelände ist eingeschaltet, aber es liegen keine Höhendaten vor – die Karte bleibt flach.');
    else {
      progress('Gelände', 0.08);
      const step = Math.max(G.LAYER, q2(p.terrain.step) || 0.4);
      // Wasserkörper einzeln (Außenring mit seinen Inseln), für die ebene Wasseroberfläche
      // (nur der Teil auf der Karte zählt: ein Fluss, der außerhalb weiter abfällt, bleibt eben)
      const wComps = waterComponents(waterBox.isEmpty() ? waterBox : G.inter2(waterBox, G.offset2(MA, 1.0, 'Round')), [maB[0] - 4, maB[1] - 4, maB[2] + 4, maB[3] + 4]);
      TL = terrainLevels(extra.dem, proj, maB, {
        exaggeration: p.terrain.exaggeration, step, maxRelief: p.terrain.maxRelief,
        cell: Math.min(2, Math.max(0.5, dims.innerW / 260)), scale, water: wComps,
      });
      let prev = MA;
      for (const lv of TL.levels) {
        let R = G.inter2(G.poly2(lv.rings, 'Positive'), prev);
        R = G.printable(R, 1.0, 2.0);
        if (R.isEmpty()) break;
        Rterr.push({ t: q2(lv.j * step), cs: R });
        prev = R;
      }
      // Eingeebnete Gewässer: Stufengrenzen folgen genau dem Ufer, jedes Gewässer liegt auf einer Stufe
      const flat = [];
      wComps.forEach((w, i) => { if (TL.water[i] != null) flat.push({ rings: w.rings, j: Math.min(Rterr.length, TL.water[i]) }); });
      flatWater = flat.length;
      if (flat.length && Rterr.length) {
        const Wall = G.inter2(G.poly2(flat.flatMap((f) => f.rings), 'Positive'), MA);
        for (let i = 0; i < Rterr.length; i++) {
          const up = flat.filter((f) => f.j >= i + 1);
          let R = G.diff2(Rterr[i].cs, Wall);
          if (up.length) R = G.union2([R, G.inter2(G.poly2(up.flatMap((f) => f.rings), 'Positive'), MA)]);
          if (i > 0) R = G.inter2(R, Rterr[i - 1].cs);
          R = G.clean2(R, 0.3);
          if (R.isEmpty()) { Rterr.length = i; break; }
          Rterr[i].cs = R;
        }
      }
      if (Rterr.length) {
        bands = [];
        const all = [{ t: 0, cs: MA }, ...Rterr];
        for (let j = 0; j < all.length; j++) {
          const up = all[j + 1];
          const cs = up ? G.diff2(all[j].cs, G.offset2(up.cs, COL_GAP, 'Miter')) : all[j].cs;
          if (!cs.isEmpty()) bands.push({ t: all[j].t, cs });
        }
      }
      if (TL.exagEff < p.terrain.exaggeration - 1e-6) warnings.push(`Gelände: ${Math.round(TL.range)} m Höhenunterschied – Überhöhung auf ${TL.exagEff.toFixed(1).replace('.', ',')}× verringert, damit das Relief höchstens ${String(p.terrain.maxRelief).replace('.', ',')} mm hoch wird.`);
      if (!Rterr.length) warnings.push(`Gelände: Der Höhenunterschied im Ausschnitt (${Math.round(TL.range)} m) ergibt keine sichtbare Stufe – die Karte bleibt flach.`);
    }
  }
  const terrain = bands.length > 1;
  const maxStep = Rterr.length;
  const levelAtMM = (x, y) => (terrain ? q2(Math.min(maxStep, TL.levelAt(x, y)) * TL.step) : 0);
  const baseLevel = terrain ? (b) => {
    let m = 0;
    for (const r of b.outer) for (const q of r) m = Math.max(m, Math.min(maxStep, TL.levelAt(q[0], q[1])));
    return Math.round((m * TL.step) / G.LAYER);
  } : null;
  // Fertige Stufenflächen als Raster (0,25 mm), bei Bedarf: Sie sind geglättet und an Gewässer angepasst, und
  // unter einem großen Haus kann zwischen den Prüfpunkten eine schmale Stufe liegen (Palma, 22.12.2026)
  let stepGrid = null;
  const onStep = (bb, lv) => {
    const c = 0.25;
    if (!stepGrid) {
      const [x0, y0, x1, y1] = G.bounds2(MA), nx = Math.ceil((x1 - x0) / c) + 1, ny = Math.ceil((y1 - y0) / c) + 1;
      const v = new Uint8Array(nx * ny);
      Rterr.forEach((R, i) => { for (const q of rasterCells(R.cs.toPolygons(), x0, y0, c, nx, ny)) v[q] = i + 1; });
      stepGrid = { x0, y0, nx, ny, v };
    }
    const { x0, y0, nx, ny, v } = stepGrid;
    const i0 = Math.max(0, Math.floor((bb[0] - x0) / c)), i1 = Math.min(nx - 1, Math.ceil((bb[2] - x0) / c));
    const j0 = Math.max(0, Math.floor((bb[1] - y0) / c)), j1 = Math.min(ny - 1, Math.ceil((bb[3] - y0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (v[j * nx + i] !== lv) return false;
    return true;
  };
  // Steht ein Grundriss (Umrisskasten) mit 1,2 mm Abstand ganz auf einer Stufe? -> Stufe in Schichten, sonst null
  const uniformLevel = terrain ? (bb) => {
    const m = 1.2;
    const xs = [bb[0] - m, (bb[0] + bb[2]) / 2, bb[2] + m], ys = [bb[1] - m, (bb[1] + bb[3]) / 2, bb[3] + m];
    let lv = null;
    for (const x of xs) for (const y of ys) {
      const l = Math.min(maxStep, TL.levelAt(x, y));
      if (lv == null) lv = l; else if (l !== lv) return null;
    }
    return onStep(bb, lv) ? Math.round((lv * TL.step) / G.LAYER) : null;
  } : null;

  // ---- Markierung ----
  let M = G.empty2();
  // MF: Fußabdruck der Markierung ohne Loch. Gebäude, Straßen, Bahn und Grün werden unter dem ganzen
  // Umriss entfernt, auch im Loch des Pin-Kopfs (seit 2.8) – dort sieht man nur den Untergrund
  // (Land, im Wasser das Wasser). Die Markierung selbst (M) behält ihr Loch.
  let MF = G.empty2();
  let markerPos = null, markerCut = false;
  let markerBeside = null; // steht neben einem Wahrzeichen statt darauf (markierung.js)
  const markerRaw = p.marker.enabled ? markerShape(p.marker.kind, p.marker.size) : null;
  if (markerRaw) {
    const lat = p.marker.lat != null ? p.marker.lat : p.center.lat;
    const lon = p.marker.lon != null ? p.marker.lon : p.center.lon;
    markerPos = proj.toMM(lat, lon);
    const raw = G.translate2(markerRaw, markerPos[0], markerPos[1]);
    const area = G.offset2(MA, -0.8);
    if (containedIn(raw, area, 1e-3)) { M = raw; MF = G.filled2(raw); }
    else {
      const cut = G.inter2(raw, area);
      if (cut.isEmpty() || cut.area() < 0.3 * raw.area()) {
        warnings.push('Die Markierung liegt außerhalb des Kartenausschnitts und entfällt. Unter „Markierung“ „Auf Kartenmitte“ wählen oder das Symbol auf der Karte in den Ausschnitt ziehen.');
        markerPos = null;
      } else {
        markerCut = true;
        M = cut;
        MF = G.inter2(G.filled2(raw), area);
      }
    }
  }

  // ---- Wahrzeichen (seit 3.3): Bauwerke der Liste mit eigener Form oder amtlicher Form, dazu die Kirchen ----
  const agg = aggregation(mpmm);
  const lodData = extra.lod2 && extra.lod2.buildings && extra.lod2.buildings.length ? extra.lod2 : null;
  let lodList = lodData && !agg && p.include.buildings !== false ? prepareLod2(lodData, proj) : null;
  let LM = null;
  if (rule.on && !agg && p.include.buildings !== false) {
    LM = landmarks({ proj, scale, vz: scale * Lr.bldScale, rule, MA, S0, bands, lods: lodList, osm: F ? F.buildings : [] });
    lodList = LM.lods;
    if (F) F.buildings = LM.osm;
    if (!MF.isEmpty()) {
      // Stünde die Markierung auf einem Wahrzeichen, rückt sie direkt daneben (seit 3.3.1; in 3.3 entfiel sie, und das
      // Wahrzeichen wurde in ihrer Farbe gedruckt)
      const raw = G.translate2(G.filled2(markerRaw), markerPos[0], markerPos[1]);
      const s = beside({
        kind: p.marker.kind, MF: raw, at: markerPos, area: G.offset2(MA, -0.8), guard: LM.guard, water,
        houses: lodList ? lodList.filter((b) => !b.wz).map((b) => ({ bb: b.bb, polys: b.faces.map((f) => f.rings) }))
          : LM.osm.filter((b) => !b.wz).map((b) => ({ bb: b.bb || ringsBox(b.outer), polys: [[...b.outer, ...b.inner]] })),
      });
      if (s) {
        const at = s.on.map((g) => g.info);
        const names = at.filter((x) => x.name).map((x) => x.name).join(', '), d = Math.hypot(s.dx, s.dy);
        const wen = names ? `ein Wahrzeichen (${names})` : `ein${at[0].wort === 'Gotteshaus' ? '' : 'e'} ${at[0].wort}`;
        markerBeside = { at, move: s.move, mm: r2(d), most: s.most };
        if (s.move) {
          markerPos = [markerPos[0] + s.dx, markerPos[1] + s.dy];
          M = G.translate2(markerRaw, markerPos[0], markerPos[1]);
          MF = G.filled2(M);
          markerCut = false;
          warnings.push(`Die Markierung hätte ${wen} verdeckt. Sie steht deshalb direkt daneben, ${d.toFixed(1).replace('.', ',')} mm weiter (in Wirklichkeit ${fmtInt(d / scale)} m).`);
        } else if (p.marker.kind === 'pin') {
          warnings.push(`Der Pin ${s.most ? `verdeckt ${wen}` : `ragt in ${wen} hinein`}. Er bleibt stehen, weil seine Spitze genau auf den gewählten Ort zeigt; das Bauwerk ist unter ihm ausgespart.`);
        } else warnings.push(`Die Markierung verdeckt ${wen}: Ringsum ist kein Platz, das Bauwerk ist unter ihr ausgespart. Eine kleinere Markierung oder ein größerer Ausschnitt hilft.`);
      }
    }
    if (!MF.isEmpty()) {
      for (const f of LM.forms) {
        if (G.inter2(f.foot, MF).isEmpty()) continue;
        f.foot = G.diff2(f.foot, MF);
        f.ground = G.diff2(f.ground, MF);
        f.mesh = G.diff3(f.mesh, G.slab(MF, 0, 1000));
      }
    }
  }
  if (markerCut) warnings.push('Die Markierung liegt am Kartenrand und wird abgeschnitten.');
  // Grundrisse der eigenen Formen (samt schmaler Reste halb verdeckter Nachbarn): dort keine anderen Gebäude
  const MB = LM && !LM.cut.isEmpty() ? G.union2([MF, LM.cut]) : MF;

  // ---- Straßen (vor den Gebäuden: bei kleinem Maßstab trennen sie die Häuserblöcke) ----
  progress('Straßen', 0.12);
  let roadsRaw = G.empty2();
  if (F && p.include.roads !== false && F.footBridges.length && !water.isEmpty()) {
    // Fuß- und Radwegbrücken ab 1:8.000: nur solche, die mindestens 1 mm weit über Wasser führen
    for (const b of F.footBridges) {
      const cs = G.poly2(addStrokes([b], []), 'NonZero'), over = G.inter2(cs, water).area();
      G.free(cs);
      if (over >= b.w) { F.roads.push({ ...b, grp: 'path' }); counts.footBridges = (counts.footBridges || 0) + 1; }
    }
  }
  if (F && p.include.roads !== false && (F.roads.length || F.roadAreas.length)) {
    const c = addStrokes(F.roads, []);
    addAreas(F.roadAreas, c);
    const raw = G.poly2(c, 'NonZero');
    roadsRaw = G.inter2(raw, MA);
    G.free(raw);
  }
  let cutters = null;
  if (F && p.include.roads !== false) {
    const cc = F.roadCuts.length ? G.inter2(G.poly2(addStrokes(F.roadCuts, []), 'NonZero'), G.offset2(MA, 2)) : null;
    cutters = G.union2([roadsRaw, cc].filter(Boolean));
  }
  if (agg && F && !water.isEmpty()) {
    // Flüsse und Kanäle trennen die Häuserblöcke wie Straßen (seit 3.9; bis 3.8 lagen Blöcke über Flüssen bis etwa 25 m
    // Breite, z. B. der Pegnitz in Nürnberg). Häuser, die wirklich über dem Wasser stehen, bleiben.
    const rc = addAreas(F.waterAreas, []);
    addStrokes(F.waterLines.filter((l) => l.river), rc);
    if (rc.length) {
      const houses = addAreas(F.buildings, []);
      let river = G.inter2(G.poly2(rc, 'NonZero'), water);
      if (houses.length) river = G.diff2(river, G.poly2(houses, 'NonZero'));
      cutters = cutters ? G.union2([cutters, river]) : river;
    }
  }

  // ---- Gebäude ----
  progress('Gebäude', 0.18);
  let bld = null;
  let lod = null;
  let fillInfo = null;
  let B_all = G.empty2();
  // Häuser aus OpenStreetMap mit dem Laserscan vermessen (Länder ohne amtliche 3D-Gebäude, seit 3.2)
  const surf = extra.surface && extra.surface.layers && extra.surface.layers.length ? extra.surface : null;
  let mess = null;
  if (surf && F && F.buildings.length && !agg && p.include.buildings !== false) {
    progress('Häuser vermessen', 0.17);
    const fld = surfaceField(surf, proj, [maB[0] - 6, maB[1] - 6, maB[2] + 6, maB[3] + 6]);
    const shift = findShift(F.buildings.filter((b) => !b.part), fld, Math.max(...surf.layers.map((l) => l.shift || 2.5)));
    if (shift.fit < MIN_FIT) {
      warnings.push('Laserscan: Die gemessenen Höhen passen hier nicht zu den Grundrissen – Gebäudehöhen aus OpenStreetMap.');
    } else {
      mess = measureHouses(F.buildings, fld, { scale, vz: scale * Lr.bldScale, bldMin: Lr.bldMin, bldMax: Lr.bldMax, minF, roofs: p.roofs, rule });
      mess.shift = shift;
      mess.cell = fld.cM;
      // Gebäudeteile (building:part) in vermessenen Gebäuden entfallen: Das gemessene Dach enthält sie schon
      const done = F.buildings.filter((b) => !b.part && b.mess).map((b) => ({ b, bb: ringsBox(b.outer) }));
      F.buildings = F.buildings.filter((b) => {
        if (!b.part) return true;
        const q = ringsBox(b.outer), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2;
        return !done.some((d) => x >= d.bb[0] && x <= d.bb[2] && y >= d.bb[1] && y <= d.bb[3] && d.b.outer.some((r) => pointInRing(r, x, y)));
      });
      counts.buildings = F.buildings.length;
      counts.estHeights = F.buildings.filter((b) => b.est).length;
      counts.measured = F.buildings.filter((b) => b.laser).length;
    }
    progress('Gebäude', 0.22);
  }
  if (lodData && agg && p.include.buildings !== false) {
    warnings.push(`Laserscan: Bei 1:${fmtInt(plan.ratio)} werden Häuser zu Blöcken zusammengefasst – dafür nimmt der Generator die OpenStreetMap-Gebäude. Die amtlichen 3D-Gebäude gibt es bis etwa 1:11.000.`);
  }
  if (lodData && !agg && p.include.buildings !== false) {
    // Amtliche 3D-Gebäude (LoD2): echte Dachflächen und gemessene Höhen
    lod = buildLod2(lodList, { scale, layers: Lr, rule, MA, M: MB, minF, S0, bands, baseLevel: baseLevel ? (rings) => baseLevel({ outer: rings }) : null, uniformLevel });
    B_all = lod.all;
    counts.buildings = lod.stats.buildings;
    counts.estHeights = 0;
    counts.roofs = lod.stats.faces;
    counts.lod2 = lod.stats.buildings;
    // Gebäude, die im LoD2 fehlen (Neubauten, Sonderbauten): Grundriss und Höhe aus OSM (oder aus dem Laserscan)
    if (F && F.buildings.length) {
      const cover = LM ? G.union2([lod.all, LM.foot]) : lod.all;
      // Jedes OSM-Gebäude nur mit den LoD2-Grundrissen in seiner Nähe vergleichen: Der Schnitt mit allen
      // Grundrissen der Karte kostete je Gebäude rund 20 ms – bei 2 km Kartenbreite (5.000 OSM-Gebäude)
      // fast zwei Minuten.
      const near = ringIndex(cover.toPolygons(), 4);
      const fill = [];
      fillInfo = [];
      let laser = 0;
      for (const b of F.buildings) {
        // nur der Teil auf der Karte zählt (Gebäude am Kartenrand)
        const cs = G.inter2(G.poly2([...b.outer.map((r) => orient(r, true)), ...b.inner.map((r) => orient(r, false))], 'NonZero'), MA);
        const a = cs.area();
        if (a < 0.05) continue;
        // Verglichen wird mit den Grundrissen, wie sie sind: Bis 3.8 waren sie um 0,3 mm vergrößert, und Häuser in
        // schmalen Baulücken fielen weg (Köln: 23 von 3.191). Für Splitter unter 20 m² bleibt es bei der Zugabe
        const small = a / (scale * scale) < 20, bb = G.bounds2(cs), m = small ? 0.3 : 0;
        const local = near([bb[0] - m, bb[1] - m, bb[2] + m, bb[3] + m]);
        if (local.length) {
          const l = G.poly2(local, 'Positive');
          if (G.inter2(cs, small ? G.offset2(l, 0.3, 'Miter') : l).area() > 0.3 * a) continue;
        }
        const hl = extra.lod2Fill ? extra.lod2Fill(b.outer[0]) : null;
        let h = b.h, src = b.src;
        if (hl && hl.n >= 4) {
          // Laserhöhe nur, wenn sie zum Gebäude passt (nicht die Krone eines Baumes darüber)
          // Oben 90-%-Wert (Dachfirst); streuen die Werte stark, steht ein Baum über einem Teil des Daches
          const top = hl.p90 - hl.p50 <= 3 ? hl.p90 : hl.p50 + 1.5;
          const ok = b.src === 'default' ? hl.p50 >= 2.0 && hl.p50 <= 20 : Math.abs(top - b.h) <= 4;
          if (ok) { h = Math.max(2.0, top); src = 'height'; laser++; }
        }
        const c0 = proj.toLatLon(b.outer[0][0][0], b.outer[0][0][1]);
        fillInfo.push({ lat: +c0[0].toFixed(6), lon: +c0[1].toFixed(6), m2: Math.round(a / (scale * scale)), osmH: b.h, osmSrc: b.src, laserP50: hl ? +hl.p50.toFixed(1) : null, laserP90: hl ? +hl.p90.toFixed(1) : null, h: +h.toFixed(1), from: h !== b.h || b.laser ? 'Laserscan' : 'OSM' });
        fill.push({ ...b, h, est: src === 'default', src, wall: null });
      }
      if (fill.length) {
        const inside = insideTest(MA);
        bld = buildBuildings(fill, { scale, layers: Lr, rule, MA, M: G.union2([MB, cover]), minF, roofs: p.roofs, agg, cutters: agg ? cutters : null, baseLevel, uniformLevel, inside });
        B_all = G.union2([lod.all, bld.all]);
        counts.buildingsOsm = fill.length;
        counts.osmLaserHeights = laser + fill.filter((b) => b.laser).length;
        if (mess) counts.measured = fill.filter((b) => b.laser).length;
        counts.buildings += fill.length;
        counts.estHeights = fill.filter((b) => b.est).length;
      }
    }
  } else if (F && p.include.buildings !== false) {
    let list = F.buildings, aggUse = agg;
    const sizeOf = (l) => l.reduce((x, b) => x + (b.areaM2 || 0), 0);
    if (F.builtUp.length && sizeOf(F.builtUp) > sizeOf(list)) {
      // sehr großer Ausschnitt: Siedlungsflächen statt Einzelgebäuden (flach, 0,6 mm). Einzelne Gebäude stecken in den
      // Daten trotzdem manchmal (etwa eine Siedlungsfläche, die auch als Gebäude eingetragen ist) und zählen dann nicht –
      // bis 3.8 genügte eines, und die ganze Bebauung fehlte (Rostock 9 km, Münster 10 km)
      const h = 0.6 / (scale * Lr.bldScale);
      list = F.builtUp.map((a) => ({ ...a, h, est: true, src: 'default', part: false, kind: 'builtup', roof: {}, areaM2: 1e9 }));
      aggUse = { enlarge: 0, close: 0.4 };
      counts.builtUp = list.length;
    }
    if (list.length) {
      const inside = insideTest(MA);
      bld = buildBuildings(list, { scale, layers: Lr, rule, MA, M: MB, minF, roofs: p.roofs, agg: aggUse, cutters: aggUse ? cutters : null, baseLevel, uniformLevel, inside });
      B_all = bld.all;
      counts.roofs = bld.stats.roofs;
    }
  }

  // Eigene Formen der Wahrzeichen: Straßen, Bahn, Wasser und Grün weichen nur dort, wo sie am Boden stehen –
  // unter Tordurchfahrten laufen sie durch
  if (LM && LM.forms.length) B_all = G.union2([B_all, ...LM.forms.map((f) => f.ground)]);

  // ---- Straßen fertig: Gebäude und Markierung haben Vorrang ----
  progress('Straßen', 0.3);
  // Neben Wahrzeichen liegen oft Plätze, und die sind schwarz wie die Spitze der Markierung: Ist sie dorthin gerückt, bleibt
  // ringsum ein weißer Rand frei, sonst wäre sie von oben nicht zu sehen
  const MR = markerBeside && markerBeside.move ? G.offset2(MF, BESIDE.rim, 'Round', 24) : MF;
  let roads = roadsRaw;
  if (!roads.isEmpty()) {
    roads = G.diff2(G.diff2(roads, B_all), MR);
    roads = G.clean2(G.opened(roads, Math.min(0.45, minF * 0.9)), 0.15);
    // Glätten kann Kanten um wenige µm verschieben: Gebäude und Markierung nochmals abziehen
    roads = G.diff2(G.diff2(roads, B_all), MR);
  }
  let rail = G.empty2();
  if (F && F.rail.length) {
    rail = G.inter2(G.poly2(addStrokes(F.rail, []), 'NonZero'), MA);
    const higher = G.union2([B_all, roads, MR]);
    rail = G.diff2(rail, higher);
    rail = G.clean2(G.opened(rail, 0.4), 0.15);
    rail = G.diff2(rail, higher);
  }
  const surface = G.union2([B_all, roads, rail, M]);
  // Grün auch im Loch der Markierung entfernen; Wasser bleibt dort (das Loch zeigt den Untergrund)
  const surfaceGreen = MF.isEmpty() ? surface : G.union2([surface, MF]);

  // ---- Wasser (Flächen stehen oben vor dem Gelände fest) ----
  progress('Wasser und Küste', 0.4);
  let waterVis = G.diff2(water, surface);
  waterVis = G.inter2(G.diff2(G.printable(waterVis, minF, 0.2), surface), MA);
  // winzige Landreste zwischen Wasserflächen dem Wasser zuschlagen (Fläche bleibt lückenlos geteilt)
  const land = G.clean2(G.diff2(MA, waterVis), 0.12);
  waterVis = G.diff2(MA, land);

  // ---- Grün ----
  progress('Grünflächen', 0.5);
  let green = G.empty2();
  if (F && p.include.green !== false && F.green.length) {
    green = G.inter2(G.poly2(addAreas(F.green, []), 'NonZero'), MA);
    green = G.diff2(G.diff2(green, waterVis), surfaceGreen);
    green = G.clean2(G.opened(green, Math.max(0.6, minF)), 0.8);
    green = G.diff2(G.diff2(green, waterVis), surfaceGreen);
  }

  // ---- Quellenangaben (Rückseite, Projektdatei) ----
  // Amtliche Daten: je Stelle eine Zeile („Gebäude und Gelände: © …“). Gelände aus den Terrain Tiles
  // (auch als Lückenfüller): die bisherige Zeile TERRAIN_BACK.
  const creditList = [], fullList = []; // { what: [], text } – kurz für die Rückseite, ausführlich für Prüfbericht und LIESMICH.txt
  const addTo = (list, what, text) => {
    const c = list.find((x) => x.text === text);
    if (c) { if (!c.what.includes(what)) c.what.push(what); } else list.push({ what: [what], text });
  };
  const addCredit = (what, credit) => {
    if (!credit) return;
    addTo(creditList, what, credit.kurz || credit); // { kurz, lang } (quellen.js) oder ein Text (Aufträge bis 3.8)
    addTo(fullList, what, credit.lang || credit.kurz || credit);
  };
  if (lod) for (const c of lodData.credits || [lodData.credit]) addCredit('Gebäude', c);
  // vermessene Häuser: nur Quellen, die zu dieser Karte wirklich etwas beigetragen haben
  if (mess && counts.measured) surf.layers.forEach((l, k) => { if (mess.layers[k]) addCredit('Gebäudehöhen', l.credit); });
  let tilesUsed = false, tilesZ = 14;
  if (terrain) {
    const dc = extra.dem && extra.dem.credits;
    if (dc && dc.length) { for (const c of dc) { if (c) addCredit('Gelände', c); else tilesUsed = true; } } else tilesUsed = true;
    const tl = extra.dem && (extra.dem.layers || [extra.dem]).find((l) => l && l.source === 'terrain-tiles');
    if (tl && tl.z) tilesZ = tl.z;
  }
  const line = (c) => `${c.what.join(' und ')}: ${c.text}`;
  const credits = creditList.map(line), creditsFull = fullList.map(line);
  if (tilesUsed) { credits.push(TERRAIN_BACK); creditsFull.push(`Höhendaten: ${tilesCredit(plan.bbox, tilesZ)}`); }
  const licenses = licenseLine(creditsFull); // Adressen der Lizenztexte

  // ---- Rückseitentext ----
  let backCS = null;
  if (p.back.enabled) {
    const c = proj.toLatLon(0, 0);
    // Reihenfolge wie bisher: OSM, (amtliche Quellen), Koordinaten und Maßstab, (Terrain Tiles), eigene Zeile
    const lines = [...OSM_BACK];
    for (const cr of credits) if (cr !== TERRAIN_BACK) lines.push(...wrapBack(cr));
    lines.push(`${fmtCoord(c[0], c[1])}  ·  Maßstab 1:${fmtInt(plan.ratio)}`);
    if (credits.includes(TERRAIN_BACK)) lines.push(TERRAIN_BACK);
    if (p.back.custom && p.back.custom.trim()) lines.push(p.back.custom.trim());
    let region = G.offset2(MA, -4, 'Round');
    if (mode === 'separate') region = G.inter2(region, G.offset2(I, -(p.frame.ledge + 3), 'Round'));
    backCS = backText(lines, region, warnings, p.shape === 'heart');
  }

  // ---- 3D-Teile der Karte ----
  progress('Körper erzeugen', 0.6);
  const parts = [];
  const add = (key, name, slot, mesh, ranges, more = {}) => {
    if (!mesh || mesh.isEmpty()) return;
    // Splitterkörper (< 0,02 mm³, z. B. haarfeine Spitzen an Geländestufen) fallen weg: nicht druckbar
    parts.push({ key, name, slot, mesh: G.clean3(G.tidy3(mesh)), ranges: mergeRanges(ranges), ...more });
  };
  // Fläche je Geländeband aufteilen (ohne Gelände: ein Band = ganze Karte)
  const perBand = (region, fn) => {
    if (!region || region.isEmpty()) return;
    if (!terrain) { fn(region, bands[0]); return; }
    for (const bd of bands) {
      const piece = G.clean2(G.inter2(region, bd.cs), 0.1);
      if (!piece.isEmpty()) fn(piece, bd);
    }
  };
  const engraveDepth = 0.6;
  {
    const st = [];
    const chamfer = mode === 'integrated' ? 0 : 0.4;
    const cuts = [0, 0.2, 0.4, engraveDepth, base].filter((z, i, a) => a.indexOf(z) === i && z <= base).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const z0 = cuts[i], z1 = cuts[i + 1], zm = (z0 + z1) / 2;
      let cs = zm < chamfer ? G.offset2(MA, -(chamfer - zm), 'Round', 48) : MA;
      if (backCS && zm < engraveDepth) cs = G.diff2(cs, backCS);
      st.push([z0, z1, cs]);
    }
    add('base', 'Sockel', p.slots.base, G.stack3(st), [[0, base]]);
  }
  {
    const ms = [], rg = [];
    const engraved = p.layers.roadMode === 'engraved' && !roads.isEmpty();
    perBand(land, (piece, bd) => {
      const top = q2(S0 + bd.t);
      if (engraved) {
        const zg = q2(top - Lr.road);
        ms.push(G.stack3([[base, zg, piece], [zg, top, G.diff2(piece, roads)]]));
      } else ms.push(G.slab(piece, base, top));
      rg.push([base, top]);
    });
    // Fugen zwischen den Geländestufen zählen nicht als Oberfläche (Richtwerte)
    let corr = 0;
    for (const R of Rterr) corr -= 2 * csPerimeter(R.cs) * Math.max(0, S0 + R.t - TL.step - base);
    add('land', 'Land', p.slots.land, G.compose3(ms), rg, { saCorr: corr });
  }
  {
    const ms = [], rg = [];
    perBand(waterVis, (piece, bd) => { const z1 = q2(Wt + bd.t); ms.push(G.slab(piece, base, z1)); rg.push([base, z1]); });
    add('water', 'Wasser', p.slots.water, G.compose3(ms), rg);
  }
  const raised = (key, name, slot, region, h) => {
    const ms = [], rg = [];
    perBand(region, (piece, bd) => { const z0 = q2(S0 + bd.t), z1 = q2(S0 + bd.t + h); ms.push(G.slab(piece, z0, z1)); rg.push([z0, z1]); });
    add(key, name, slot, G.compose3(ms), rg);
  };
  if (p.layers.roadMode !== 'engraved') raised('roads', 'Straßen', p.slots.roads, roads, Lr.road);
  raised('rail', 'Bahn', p.slots.rail, rail, Lr.rail);
  raised('green', 'Grün', p.slots.green, green, Lr.green);
  // Spitzen der amtlichen Wahrzeichen und Kirchen bekommen einen Kern (spitzen.js), sonst ließe der Slicer die letzten
  // Millimeter weg. body: Gebäudekörper; Rückgabe: dieselben und dazu die Kerne
  const withCores = (body) => {
    if (!LM || LM.slim.isEmpty()) return body;
    const at = G.slab(G.offset2(LM.slim, -0.05, 'Miter'), S0, 1000);
    const cores = body.filter((m) => !m.isEmpty()).map((m) => slimCores(G.inter3(m, at), S0)).filter(Boolean);
    if (!cores.length) return body;
    return body.concat(cores.map((c) => {
      // Der Markierung und – bei dünnen Säulen am Boden – Straßen, Bahn und Grün weicht der Kern
      let m = MF.isEmpty() ? c.mesh : G.diff3(c.mesh, G.slab(MF, 0, 1000));
      if (c.ground) for (const q of parts) if (q.key === 'roads' || q.key === 'rail' || q.key === 'green') m = G.diff3(m, q.mesh);
      return m;
    }));
  };
  if (lod && !bld) {
    progress('Gebäude zusammensetzen', 0.7);
    const body = withCores([lod.mesh]);
    add('buildings', 'Gebäude', p.slots.buildings, body.length > 1 ? G.track(G.union3(body).simplify(0.002)) : lod.mesh, lod.ranges);
  }
  if (bld) {
    progress('Gebäude zusammensetzen', 0.7);
    const ms = [], rg = [];
    let colLat = 0;
    for (const col of bld.columns) {
      const zTop = r2(S0 + col.k * G.LAYER);
      perBand(col.cs, (piece, bd) => {
        const z0 = q2(S0 + bd.t);
        if (zTop - z0 < G.LAYER - 1e-6) return;
        ms.push(G.slab(piece, z0, zTop));
        rg.push([z0, zTop]);
        colLat += csPerimeter(piece) * (zTop - z0);
      });
    }
    // Häuser mit Sattel- oder Walmdach: konvexe Hülle aus Grundriss, Traufe und First
    const W = G.wasm();
    for (const h of bld.solids) {
      const kb = h.kb || 0;
      const z0 = (S0 + kb * G.LAYER) / G.ZU;
      if (h.planes) {
        // vermessenes Dach: Grundriss hochziehen und mit jeder Ebene abschneiden (wie lod2.js, groupSolid)
        const zb = S0 + kb * G.LAYER, bb = G.bounds2(h.cs);
        const top = Math.max(...[[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]], [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]].map((q) => Math.min(rule.max * 1.5, Math.max(...h.planes.map(([a, b, c]) => a * q[0] + b * q[1] + c)))));
        const e = G.track(h.cs.extrude((zb + top + 1) / G.ZU - z0));
        let m = G.track(e.translate([0, 0, z0]));
        G.free(e);
        for (const [a, b, c] of h.planes) {
          const A = a / G.ZU, B = b / G.ZU, C = (zb + c) / G.ZU, L = Math.hypot(A, B, 1);
          const t = G.track(m.trimByPlane([A / L, B / L, -1 / L], -C / L));
          G.free(m);
          m = t;
        }
        if (m.isEmpty()) continue;
        ms.push(m);
        rg.push([r2(zb), r2(G.bbox3(m)[5])]);
        continue;
      }
      const zE = (S0 + (kb + h.kE) * G.LAYER) / G.ZU, zT = (S0 + (kb + h.kT) * G.LAYER) / G.ZU;
      const pts = [];
      for (const q of h.ring) pts.push([q[0], q[1], z0], [q[0], q[1], zE]);
      for (const q of h.ridge) pts.push([q[0], q[1], zT]);
      ms.push(G.track(W.Manifold.hull(pts)));
      rg.push([r2(S0 + kb * G.LAYER), r2(S0 + (kb + h.kT) * G.LAYER)]);
    }
    // LoD2-Körper und ergänzte OSM-Gebäude vereinigen; Punkte unter 2 µm Abstand zusammenlegen,
    // damit beim Export keine Dreiecke ohne Fläche entstehen
    const osmB = G.compose3(ms), body = withCores(lod ? [lod.mesh, osmB] : [osmB]);
    if (lod) add('buildings', 'Gebäude', p.slots.buildings, G.track(G.union3(body).simplify(0.002)), rg.concat(lod.ranges));
    else add('buildings', 'Gebäude', p.slots.buildings, body.length > 1 ? G.track(G.union3(body).simplify(0.002)) : osmB, rg, { saCorr: bld.trueLateral - colLat });
  }
  // Wahrzeichen: eigene Formen als eigenes Teil
  if (LM) {
    const l = LM.forms.filter((f) => !f.mesh.isEmpty());
    if (l.length) {
      const rg = l.map((f) => { const b = G.bbox3(f.mesh); return [r2(b[2]), r2(b[5])]; });
      add('landmark', 'Wahrzeichen', p.slots.buildings, G.union3(l.map((f) => f.mesh)), rg);
    }
  }
  let markerTop = null, markerLift = null;
  if (!M.isEmpty()) {
    let tM = 0;
    if (terrain) {
      const bb = G.bounds2(M);
      for (const [x, y] of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]], [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]]) tM = Math.max(tM, levelAtMM(x, y));
    }
    markerTop = q2(S0 + tM + p.marker.height);
    // Nie niedriger als die Gebäude daneben (seit 2.9.2): Was die Markierung berührt oder höchstens
    // MARKER.near mm daneben steht, überragt sie um MARKER.over mm. Sonst steht sie wie in einem Loch
    // (Pin auf einem Haus: das Haus ist unter dem Umriss ausgespart und rundherum höher). Höhe des
    // Hauses = höchster Punkt seines Netzes in diesem Umkreis. p.marker.height bleibt die Mindesthöhe.
    // Ein Wahrzeichen daneben hebt sie nicht an (seit 3.3.1): Es soll das Höchste bleiben, das Herz steht zu seinen Füßen.
    // Nur wenn sie hineinragt oder zwischen seinen Mauern steht (Hof), stünde sie wieder wie in einem Loch – dann steigt sie
    // höchstens so weit, wie es bis 3.2 möglich war: bis bldMax + MARKER.over über dem Boden.
    const bps = parts.filter((q) => q.key === 'buildings' || q.key === 'landmark');
    if (bps.length) {
      const near = G.offset2(MF, MARKER.near, 'Round', 24), wz = LM ? LM.guard(G.bounds2(near)) : [], tall = wz.length ? G.offset2(G.union2(wz.map((q) => q.cs)), 0.3, 'Miter') : null;
      const topIn = (cs) => {
        if (cs.isEmpty()) return 0;
        const zone = G.slab(cs, 0, 1000);
        return Math.max(0, ...bps.map((q) => G.inter3(q.mesh, zone)).filter((m) => !m.isEmpty()).map((m) => G.bbox3(m)[5]));
      };
      let top = topIn(tall ? G.diff2(near, tall) : near);
      if (tall) {
        const by = G.inter2(near, tall), q = G.bounds2(MF), mid = G.circle2(0.3, 12, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
        const inside = !by.isEmpty() && (!G.inter2(G.offset2(MF, 0.1), tall).isEmpty() || !G.inter2(G.track(G.wasm().CrossSection.hull([by])), mid).isEmpty());
        if (inside) top = Math.max(top, Math.min(topIn(by), S0 + tM + Lr.bldMax));
      }
      if (top > 0) {
        const need = Math.ceil((top + MARKER.over) / G.LAYER - 1e-6) * G.LAYER;
        if (need > markerTop + 1e-6) {
          markerLift = { buildings: r2(top), from: markerTop };
          markerTop = r2(need);
        }
      }
    }
    const capT = q2(Lr.capT);
    const two = p.slots.markerCap !== p.slots.marker && markerTop - capT > S0 + tM + 0.2;
    const zBody = two ? q2(markerTop - capT) : markerTop;
    const ms = [], rg = [];
    perBand(M, (piece, bd) => {
      const z0 = q2(S0 + bd.t);
      if (zBody - z0 < G.LAYER - 1e-6) return;
      ms.push(G.slab(piece, z0, zBody));
      rg.push([z0, zBody]);
    });
    add('marker', 'Markierung', two ? p.slots.marker : p.slots.markerCap, G.compose3(ms), rg);
    if (two) add('markerCap', 'Markierung oben', p.slots.markerCap, G.slab(M, zBody, markerTop), [[zBody, markerTop]]);
  }

  // ---- Rahmen, Schrift, Halterung ----
  progress('Rahmen', 0.8);
  const frameParts = [];
  let Zf = 0, keyholes = [];
  let textInfo = {};
  let tEdge = 0;
  let bottomText = false; // steht unten Text auf dem Rahmen?
  if (terrain) {
    // Der Rahmen muss das Gelände am Kartenrand überragen
    const edge = G.diff2(MA, G.offset2(MA, -1.5, 'Miter'));
    for (let i = Rterr.length - 1; i >= 0; i--) {
      if (G.inter2(Rterr[i].cs, edge).area() > 0.5) { tEdge = Rterr[i].t; break; }
    }
  }
  if (mode !== 'none') {
    const ledgeT = mode === 'separate' ? q2(p.frame.ledgeT) : 0;
    Zf = q2(ledgeT + S0 + tEdge + p.frame.above);
    if (p.mount.keyholes) {
      if (Zf < KEYHOLE.channel + KEYHOLE.ceiling) warnings.push('Rahmen zu flach für Schlüssellöcher (mind. 6,4 mm) – Schlüssellöcher entfallen');
      else {
        keyholes = findKeyholes(O, I, p.shape, dims, fw);
        if (!keyholes.length) warnings.push('Rahmen zu schmal für Schlüssellöcher (Rahmenbreite ab etwa 13 mm) – Schlüssellöcher entfallen');
      }
    }
    let ribs = null, ribZ = [0, 0], ledge = null;
    if (mode === 'separate') {
      ledge = { t: ledgeT, cs: G.diff2(I, G.offset2(I, -p.frame.ledge, 'Miter')) };
      if (p.frame.ribs) {
        ribs = ribShapes(p.shape, dims, I, p.frame.clearance + p.frame.interference);
        ribZ = [ledgeT, q2(Zf - 1.2)];
      }
    }
    const frame = frameStack(O, I, Zf, { chamferBottom: 0.4, chamferTop: Lr.capT, keyholes, ribs, ribZ, ledge });
    frameParts.push({ key: 'frame', name: 'Rahmen', slot: p.slots.frame, mesh: G.tidy3(frame), ranges: [[0, Zf]] });
    const tt = [];
    // Mit Standfüßen bzw. Ständer: Kreis → unterer Text kleiner über dem Ständer; eckig → Text so
    // lang, dass die Füße links und rechts daneben stehen können (flache Unterkante minus 2 × Fuß)
    const feetOn = p.mount.feet;
    const flatBottom = p.shape === 'hex' ? dims.outerW / 2 - 2 * p.corner : dims.outerW - 2 * p.corner;
    const footRoom = p.mount.footWidth + 5;
    const bottomOpt = !feetOn ? {} : p.shape === 'circle' ? { standFront: CRADLE_FRONT } : { maxLen: flatBottom - 2 * footRoom };
    const onLobes = p.shape === 'heart' ? heartText(p, O, I, dims, fw, warnings) : null;
    for (const where of ['top', 'bottom']) {
      const r = onLobes ? onLobes[where] : frameText(p.text[where], where, p, O, I, dims, fw, warnings, where === 'bottom' ? bottomOpt : {});
      if (r) {
        tt.push(r.cs); textInfo[where] = r.cap;
        if (where === 'bottom') {
          bottomText = true;
          if (feetOn && !oneStand(p.shape)) {
            // Platz für die Füße neben dem Text prüfen
            const b = G.bounds2(r.cs);
            const free = flatBottom / 2 - Math.max(-b[0], b[2]);
            if (free < p.mount.footWidth + 2) warnings.push(`Neben dem unteren Text bleiben je Seite nur ${String(r2(free)).replace('.', ',')} mm für die Standfüße (${p.mount.footWidth} mm breit) – kürzerer Text hilft.`);
          }
        }
      }
    }
    if (tt.length) {
      frameParts.push({ key: 'text', name: 'Schrift', slot: p.slots.text, mesh: G.tidy3(G.slab(G.union2(tt), Zf, q2(Zf + raise))), ranges: [[Zf, q2(Zf + raise)]] });
    }
  }

  // Standfüße bzw. Ständer (Kreis: eine Nut, die dem Rand folgt; Herz: eine V-förmige Nut für die Flanken). Hintere Nutwand 14 mm hoch; die Nut
  // umfasst nur den Rahmen (Schrift liegt nie darin: eckig stehen die Füße neben dem Text, beim
  // Kreis sitzt der Text über der vorderen Kante, die dann CRADLE_FRONT mm hoch ist).
  // Seit 2.9.3: Nut = Rahmendicke + FOOT.play (0,6 mm, vorher 0,3 mm – zu eng, die Karten passten nicht
  // hinein), vordere Wand höchstens bis FOOT.gap (1 mm) unter die Rahmeninnenkante (vorher genau bis dort:
  // Häuser am unteren Kartenrand, die höher sind als der Rahmen, saßen auf ihr auf).
  const feet = [];
  let footSlot = null;
  let footFront = null;
  if (mode !== 'none' && p.mount.feet) {
    footSlot = r2(Zf + FOOT.play);
    const frontMax = Math.min(FOOT.depth, r2(fw - FOOT.gap));
    footFront = p.shape === 'heart' ? Math.min(HEART_STAND.front, frontMax) : p.shape === 'circle' && bottomText ? Math.min(CRADLE_FRONT, frontMax) : frontMax;
    if (p.shape === 'heart') {
      const c = heartStand({ w: dims.outerW, slotW: footSlot, tilt: p.mount.tilt, front: footFront });
      const m = G.tidy3(G.track(c.m.scale([1, 1, 1 / G.ZU])));
      feet.push({ key: 'foot', name: 'Ständer', slot: p.slots.feet, mesh: m, ranges: [[0, r2(c.height)]] });
    } else if (p.shape === 'circle') {
      const c = cradleSolid({ R: dims.outerW / 2, slotW: footSlot, tilt: p.mount.tilt, front: footFront });
      const m = G.tidy3(G.track(c.m.scale([1, 1, 1 / G.ZU])));
      feet.push({ key: 'foot', name: 'Ständer', slot: p.slots.feet, mesh: m, ranges: [[0, r2(c.height)]] });
    } else {
      const fp = footProfile({ slotW: footSlot, tilt: p.mount.tilt, front: footFront });
      const m = G.tidy3(G.slab(fp.prof, 0, q2(p.mount.footWidth)));
      for (const nm of ['Standfuß 1', 'Standfuß 2']) feet.push({ key: 'foot', name: nm, slot: p.slots.feet, mesh: m, ranges: [[0, q2(p.mount.footWidth)]] });
    }
  }
  const feetPlate = oneStand(p.shape) ? 'Ständer' : 'Standfüße';

  // ---- Objekte und Platten ----
  progress('Platten belegen', 0.88);
  const title = (p.name || 'Stadtkarte').trim() || 'Stadtkarte';
  const plates = [];
  if (mode === 'integrated') {
    plates.push({ name: 'Stadtkarte', objects: [{ name: `Stadtkarte ${title}`, shape: p.shape, parts: parts.concat(frameParts) }] });
    if (feet.length) plates.push({ name: feetPlate, objects: feet.map((f) => ({ name: f.name, parts: [f] })) });
  } else if (mode === 'separate') {
    plates.push({ name: 'Kartenplatte', objects: [{ name: `Kartenplatte ${title}`, shape: p.shape, parts }] });
    plates.push({ name: 'Rahmen', objects: [{ name: `Rahmen ${title}`, shape: p.shape, parts: frameParts }] });
    if (feet.length) plates.push({ name: feetPlate, objects: feet.map((f) => ({ name: f.name, parts: [f] })) });
  } else {
    plates.push({ name: 'Kartenplatte', objects: [{ name: `Kartenplatte ${title}`, shape: p.shape, parts }] });
  }

  const colors = p.filaments.map((f) => f.color);
  const flush = flushMatrix(colors);
  for (const pl of plates) {
    const ps = pl.objects.flatMap((o) => o.parts);
    for (const o of pl.objects) {
      // Umrisskasten aus den Teilen (ohne Boolesche Vereinigung)
      const bs = o.parts.map((q) => G.bbox3(q.mesh));
      o.bbox = [0, 1, 2].map((i) => Math.min(...bs.map((b) => b[i]))).concat([3, 4, 5].map((i) => Math.max(...bs.map((b) => b[i]))));
    }
    const lf = layerFilaments(ps);
    const sw = swapEstimate(lf, flush, colors.length);
    const multi = sw.maxColorsInLayer > 1;
    // Turmgröße wie Bambu Studio: Spülvolumen der Filamente, Filamente auf der Platte, Objekthöhe;
    // dazu der schmale Turm ohne Rippen für Platten, auf denen Bambus Turm nicht passt
    const height = Math.max(...pl.objects.map((o) => o.bbox[5] - o.bbox[2]));
    const used = new Set(ps.map((q) => q.slot));
    const tOpts = { prime: primeVolume(p.filaments), nUsed: used.size, height, maxColors: sw.maxColorsInLayer,
      density: plateDensity(p.filaments, Object.fromEntries([...used].map((s) => [s, 1]))) };
    pl.layers = lf.map((s) => [...s]);
    pl.swaps = sw;
    pl.towerRib = multi ? towerEstimate(sw.perLayer, tOpts) : null;
    pl.towerNarrow = multi ? towerEstimate(sw.perLayer, { ...tOpts, narrow: TOWER.narrow }) : null;
    pl.tower = pl.towerRib;
    pl.primeTower = multi;
    layoutPlate(pl, warnings);
  }
  // Rippenwand und Breite gelten in Bambu Studio für das ganze Projekt: braucht eine Platte den schmalen
  // Turm, bekommen ihn alle Platten mit Turm
  if (plates.some((pl) => pl.primeTower && pl.tower.narrow)) {
    for (const pl of plates) if (pl.primeTower && !pl.tower.narrow) layoutPlate(pl, warnings, true);
  }
  // Gelände mit mehreren Farben: auf jeder Stufe wechseln Straßen, Wasser und Land die Farbe
  if (terrain && plates[0] && plates[0].swaps.swaps > 30) {
    const n = plates[0].swaps.swaps;
    warnings.push(`Gelände mit mehreren Farben ergibt ${n} Filamentwechsel (etwa ${Math.round((n * SWAP_SECONDS) / 60)} min zusätzlich und Spülmaterial). Schneller und sauberer geht Gelände mit der Vorlage „Zweifarbig“ oder „Einfarbig“.`);
  }

  // Vorschau-Zusammenbau (Produkt): Kartenplatte im Rahmen
  const assembled = [];
  if (mode === 'separate') {
    for (const q of parts) assembled.push({ ...q, offset: [0, 0, q2(p.frame.ledgeT)] });
    for (const q of frameParts) assembled.push({ ...q, offset: [0, 0, 0] });
  } else {
    for (const q of parts.concat(frameParts)) assembled.push({ ...q, offset: [0, 0, 0] });
  }

  const ms = Date.now() - t0;
  const meta = {
    version: VERSION,
    scale, ratio: plan.ratio, groundW: plan.groundW, groundH: r2(plan.groundH),
    dims: { outerW: r2(dims.outerW), outerH: r2(dims.outerH), innerW: r2(dims.innerW), innerH: r2(dims.innerH) },
    heights: { base, water: Wt, land: S0, frame: Zf, markerTop, markerLift, footSlot, terrainMax: Rterr.length ? Rterr[Rterr.length - 1].t : 0, terrainEdge: tEdge },
    keyholes: keyholes.length, text: textInfo, counts, sea: seaInfo,
    marker: markerPos, ms,
    // Markierung an einem Wahrzeichen (markierung.js): { at: [{ k, name, zeigen } | { wort: „Kirche“ … }], move, mm, most };
    // move: Sie steht mm weiter direkt daneben, sonst verdeckt sie es überwiegend (most) oder ein Stück; null = berührt keins
    beside: markerBeside,
    // Wahrzeichen auf der Karte (wahrzeichen.js): Name, Art der Form, Höhe im Modell; null = abgeschaltet oder Häuserblöcke
    landmarks: LM ? LM.list : null,
    lod: { mpmm: r2(mpmm), detail: plan.detail, blocks: !!agg },
    roofs: bld ? bld.stats.roofs : 0,
    terrain: TL ? { levels: Rterr.length, step: TL.step, exaggeration: r2(TL.exagEff), range: Math.round(TL.range), low: Math.round(TL.lo), high: Math.round(TL.hi), flatWater } : null,
    stand: feet.length && oneStand(p.shape) ? 'cradle' : feet.length ? 'feet' : null,
    lod2: lod ? { ...lod.stats, sources: lodData.sources || null, label: lodData.label || null } : null,
    lod2Fill: fillInfo,
    // vermessene Häuser (hausform.js): Quellen, Zahl je Form, Versatz zwischen Grundrissen und Laserscan
    surface: mess ? { ...mess, sources: surf.sources, label: surf.layers.filter((l, k) => mess.layers[k]).map((l) => l.label).join(' · ') || surf.label } : null,
    demSource: terrain && extra.dem ? (extra.dem.source || 'terrain-tiles') : null,
    demLabel: terrain && extra.dem ? (extra.dem.label || null) : null,
    credits: licenses ? [...creditsFull, licenses] : creditsFull,
    credit: creditsFull.join(' · ') || null,
    standFront: feet.length ? footFront : null,
  };
  return { plates, assembled, meta, warnings, params: p, plan: { bbox: plan.bbox } };
}

/**
 * Wasserflächen in einzelne Gewässer zerlegen: jeder Außenring mit den Löchern (Inseln),
 * die in ihm liegen. Ohne decompose(), das bei sehr vielen Teilen überläuft.
 */
function waterComponents(cs, box) {
  if (!cs || cs.isEmpty()) return [];
  const polys = G.inter2(cs, G.rect2(box[2] - box[0], box[3] - box[1], (box[0] + box[2]) / 2, (box[1] + box[3]) / 2)).toPolygons();
  const area = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const q = r[i], w = r[(i + 1) % n]; a += q[0] * w[1] - w[0] * q[1]; } return a / 2; };
  const bb = (r) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of r) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };
  const outers = [], holes = [];
  for (const r of polys) {
    const a = area(r);
    if (a > 0) outers.push({ rings: [r], bb: bb(r), a });
    else if (a < 0) holes.push(r);
  }
  for (const h of holes) {
    const [x, y] = h[0];
    let best = null;
    for (const o of outers) {
      if (x < o.bb[0] || x > o.bb[2] || y < o.bb[1] || y > o.bb[3]) continue;
      if (pointInRing(o.rings[0], x, y) && (!best || o.a < best.a)) best = o;
    }
    if (best) best.rings.push(h);
  }
  return outers.map((o) => ({ rings: o.rings }));
}

/** Höhenbereiche zusammenfassen (für die Farbbelegung je Schicht genügt die Vereinigung). */
function mergeRanges(rg) {
  const s = rg.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const r of s) {
    const l = out[out.length - 1];
    if (l && r[0] <= l[1] + 1e-9) l[1] = Math.max(l[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/**
 * Ringe einer Fläche (toPolygons: Umrisse gegen, Löcher im Uhrzeigersinn) nach Lage in ein Raster
 * (Zellen von cell mm) einordnen. Rückgabe: near(bbox) -> Ringe, deren Umrisskasten bbox berührt.
 * Mit der Füllregel „Positive“ ergeben diese Ringe innerhalb von bbox genau die Fläche: Ein Loch,
 * das hineinreicht, ist dabei, sein Umriss auch; ein Loch ohne Umriss füllt nichts.
 */
function ringIndex(rings, cell) {
  const boxes = rings.map((r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return [x0, y0, x1, y1];
  });
  const grid = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  boxes.forEach((b, k) => {
    for (let i = Math.floor(b[0] / cell); i <= Math.floor(b[2] / cell); i++) {
      for (let j = Math.floor(b[1] / cell); j <= Math.floor(b[3] / cell); j++) {
        const kk = key(i, j);
        let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(k);
      }
    }
  });
  return (q) => {
    const seen = new Set(), out = [];
    for (let i = Math.floor(q[0] / cell); i <= Math.floor(q[2] / cell); i++) {
      for (let j = Math.floor(q[1] / cell); j <= Math.floor(q[3] / cell); j++) {
        for (const k of grid.get(key(i, j)) || []) {
          if (seen.has(k)) continue;
          seen.add(k);
          const b = boxes[k];
          if (b[2] >= q[0] && b[0] <= q[2] && b[3] >= q[1] && b[1] <= q[3]) out.push(rings[k]);
        }
      }
    }
    return out;
  };
}

/** Umrisskasten mehrerer Ringe. */
function ringsBox(rings) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const q of r) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  return [x0, y0, x1, y1];
}

/** Punkt in Polygon (gerade/ungerade Regel). */
function pointInRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Koordinaten in Grad, Minuten und Sekunden; kurz: nur Grad und Minuten (54°05'N 12°08'O). */
export function fmtCoord(lat, lon, kurz = false) {
  const f = (v, pos, neg) => {
    const a = Math.abs(v);
    if (kurz) { const n = Math.round(a * 60); return `${Math.floor(n / 60)}°${String(n % 60).padStart(2, '0')}'${v >= 0 ? pos : neg}`; }
    let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m += 1; }
    if (m === 60) { m = 0; d += 1; }
    return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${v >= 0 ? pos : neg}`;
  };
  return `${f(lat, 'N', 'S')} ${f(lon, 'O', 'W')}`;
}

function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
