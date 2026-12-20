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
import { textStraight, textArc, hasFont } from './text.js';
import { shapeDims, shapePoints, outline, inset, ring, markerShape, keyholeProfile, KEYHOLE, footProfile, cradleSolid, CRADLE_FRONT, FOOT } from './shapes.js';
import { layerFilaments, swapEstimate, towerEstimate, primeVolume, plateDensity, flushMatrix, BED, EXCLUDE, SWAP_SECONDS, TOWER } from './checks.js';
import { buildBuildings, aggregation, csPerimeter, COL_GAP } from './buildings.js';
import { terrainLevels, TERRAIN_BACK, TERRAIN_CREDIT } from './terrain.js';
import { buildLod2, prepareLod2 } from './lod2.js';

export const VERSION = '3.0.1';

// Markierung über den Gebäuden daneben (seit 2.9.2): Umkreis um den Umriss und Überstand in mm
export const MARKER = { near: 2, over: 1 };

export const DEFAULTS = {
  name: 'Rostock',
  // Ort und Überschrift folgen der gewählten Adresse (bzw. dem Ort in der Kartenmitte), bis sie von Hand
  // geändert werden (seit 2.9): nameManual für „Name des Auftrags“ (nur intern), text.topManual für die
  // Überschrift. Ein geleertes Feld gilt wieder als automatisch.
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
  text: { top: 'ROSTOCK', bottom: '', font: 'fira-xb', cap: 0, spacing: 0.3, topManual: false },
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
  const innerPts = shapePoints(p.shape, d.innerW, d.innerH);
  const outerPts = shapePoints(p.shape, d.outerW, d.outerH);
  const m = Math.max(6, 0.05 * d.innerW);
  const hw = d.innerW / 2 + m, hh = d.innerH / 2 + m;
  const corners = toLL([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]);
  const lats = corners.map((c) => c[0]), lons = corners.map((c) => c[1]);
  const bbox = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)];
  const groundH = d.innerH / scale;
  const mpmm = 1 / scale;
  return {
    params: p, dims: d, scale, ratio: Math.round(1000 / scale), proj, mpmm, detail: detailForScale(mpmm),
    groundW: p.groundWidth, groundH,
    inner: toLL(innerPts), outer: toLL(outerPts), bbox,
    upArrow: toLL([[0, d.innerH / 2 * 0.82], [0, d.innerH / 2 * 1.0]]),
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
  if (shape === 'circle') {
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

// ---------------------------------------------------------------------------
// Rückseite: Quellenhinweis spiegelverkehrt eingeprägt
// ---------------------------------------------------------------------------
function backText(lines, region, warnings) {
  const L = lines.filter((s) => s && s.trim());
  if (!L.length || !hasFont('fira-b')) return null;
  const b = G.bounds2(region);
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
// Plattenbelegung (P1S: 256 × 256 mm, gesperrte Ecke vorne links, Reinigungsturm)
// ---------------------------------------------------------------------------
// Abstände in mm: Objekt bzw. Turm (mit Rand) zum Plattenrand, zur gesperrten Ecke und zwischen Turm und
// Objekt. Bambu Studio verlangt nur, dass sich Turm und Objekt nicht überschneiden; 2 mm sind Reserve
// (z. B. falls Bambu Studio etwas anders sortiert), 5 mm nehmen wir, wenn Platz ist. Den Turm selbst lässt
// Bambu nur 15 mm und mehr vom Plattenrand stehen (towerRange, checks.js); bis 2.9 stand er näher am Rand
// und sprang beim Verschieben in die Karte.
export const PLACE = { edge: 1, exclude: 1, gap: 2, good: 5 };
// Reinigungslinie, die der P1S vor jedem Druck zieht (Start-G-Code „nozzle load line“): zwei Linien bei
// y = 1 und 1,5 mm von x = 18 bis 240 mm, dazu ein Stück bei x = 240 mm bis y = 11 mm. Dort steht nichts.
export const PURGE = [[0, 0, BED, 3], [236, 0, 244, 13]];
// Für das Objekt gesperrt: Ecke vorne links (mit Abstand) und Reinigungslinie
const ZONES = [[0, 0, EXCLUDE[0] + PLACE.exclude, EXCLUDE[1] + PLACE.exclude], ...PURGE];

const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** Liegt r (ganz oder teilweise) in der gesperrten Ecke (mit Abstand) oder auf der Reinigungslinie? */
function blocked(r) {
  return ZONES.some((q) => hit(r, q));
}
const onBed = (r) => r[0] >= PLACE.edge - 1e-9 && r[1] >= PLACE.edge - 1e-9 && r[2] <= BED - PLACE.edge + 1e-9 && r[3] <= BED - PLACE.edge + 1e-9;

// Umriss des Objekts für die Abstände – Bambu Studio prüft den Turm gegen die konvexe Hülle der Objekte:
// Kreis { c, r }, Sechseck (Spitzen links und rechts, shapePoints) oder Umrisskasten als Vieleck { pts }.
// Abgerundete Ecken liegen innerhalb, der Abstand ist dann eher zu klein gerechnet.
function outlineAt(shape, bw, bh, cx, cy) {
  if (shape === 'circle') return { c: [cx, cy], r: Math.max(bw, bh) / 2 };
  if (shape === 'hex') return { pts: shapePoints('hex', bw, bh).map(([x, y]) => [x + cx, y + cy]) };
  return { pts: [[cx - bw / 2, cy - bh / 2], [cx + bw / 2, cy - bh / 2], [cx + bw / 2, cy + bh / 2], [cx - bw / 2, cy + bh / 2]] };
}
const rectPts = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
/** Überschneiden sich Umriss und Rechteck [x0, y0, x1, y1]? Berühren zählt nicht. */
function outlineHits(o, r) {
  if (o.c) {
    const dx = Math.max(r[0] - o.c[0], 0, o.c[0] - r[2]), dy = Math.max(r[1] - o.c[1], 0, o.c[1] - r[3]);
    return Math.hypot(dx, dy) < o.r - 1e-9;
  }
  const Q = rectPts(r);
  for (const S of [o.pts, Q]) {
    for (let i = 0; i < S.length; i++) {
      const a = S[i], b = S[(i + 1) % S.length], nx = b[1] - a[1], ny = a[0] - b[0], tol = 1e-9 * Math.hypot(nx, ny);
      let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      for (const v of o.pts) { const d = v[0] * nx + v[1] * ny; p0 = Math.min(p0, d); p1 = Math.max(p1, d); }
      for (const v of Q) { const d = v[0] * nx + v[1] * ny; q0 = Math.min(q0, d); q1 = Math.max(q1, d); }
      if (p1 <= q0 + tol || q1 <= p0 + tol) return false;
    }
  }
  return true;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** Abstand zwischen Umriss und Rechteck (0, wenn sie sich überschneiden oder berühren). */
function outlineGap(o, r) {
  if (o.c) {
    const dx = Math.max(r[0] - o.c[0], 0, o.c[0] - r[2]), dy = Math.max(r[1] - o.c[1], 0, o.c[1] - r[3]);
    return Math.max(0, Math.hypot(dx, dy) - o.r);
  }
  if (outlineHits(o, r)) return 0;
  const Q = rectPts(r);
  let d = Infinity;
  for (const [A, B] of [[o.pts, Q], [Q, o.pts]]) {
    for (const v of A) for (let i = 0; i < B.length; i++) d = Math.min(d, segDist(v, B[i], B[(i + 1) % B.length]));
  }
  return d;
}

/**
 * Bereich für den Ursprung des Turms (wipe_tower_x/y), in dem Bambu Studio ihn stehen lässt: Der Kasten vor
 * dem Slicen (preW × preD) bleibt 15 mm vom Plattenrand (checks.js). Ergebnis [x0, y0, x1, y1].
 */
export function towerRange(t) {
  const m = TOWER.margin;
  return [m, m, BED - m - t.preW, BED - m - t.preD];
}
/** Fußabdruck des Turms mit Ursprung o (Platte), wenn er dort stehen darf, sonst null. */
function footAt(o, t) {
  const L = towerRange(t);
  if (o[0] < L[0] - 1e-9 || o[1] < L[1] - 1e-9 || o[0] > L[2] + 1e-9 || o[1] > L[3] + 1e-9) return null;
  const f = [o[0] + t.foot[0], o[1] + t.foot[1], o[0] + t.foot[2], o[1] + t.foot[3]];
  if (!onBed(f) || blocked(f)) return null;
  // Bambus Sicherheitsnetz rückt den Kasten samt doppeltem Rand 1 mm von der gesperrten Ecke ab
  // (avoid_wipe_tower_with_brim_footprint); so weit soll es nie kommen.
  const e = 2 * t.brim + 1;
  if (hit([o[0] - e, o[1] - e, o[0] + t.preW + e, o[1] + t.preD + e], [0, 0, EXCLUDE[0], EXCLUDE[1]])) return null;
  return f;
}

/**
 * Mögliche Ursprünge für den Turm am Objekt r (Umrisskasten): vorn, hinten, links und rechts mit Abstand want
 * (quer dazu mittig, sonst schrittweise daneben) und den Rand von Bambus Bereich entlang – dort liegen die
 * freien Ecken neben Kreis und Sechseck. Ergebnis [{ o, side }]; side nur bei den Plätzen neben dem Objekt.
 */
function towerSpots(r, t, want) {
  const L = towerRange(t);
  if (L[2] < L[0] - 1e-9 || L[3] < L[1] - 1e-9) return [];
  const fp = t.foot, cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const midX = cl((r[0] + r[2]) / 2 - (fp[0] + fp[2]) / 2, L[0], L[2]);
  const midY = cl((r[1] + r[3]) / 2 - (fp[1] + fp[3]) / 2, L[1], L[3]);
  const spots = [];
  const slide = (side, fixed, alongX) => {
    const [lo, hi, mid] = alongX ? [L[0], L[2], midX] : [L[1], L[3], midY];
    for (let d = 0; d <= hi - lo + 1e-9; d += 1) {
      for (const v of d ? [mid + d, mid - d] : [mid]) {
        if (v < lo - 1e-9 || v > hi + 1e-9) continue;
        const o = alongX ? [v, fixed] : [fixed, v];
        if (footAt(o, t)) { spots.push({ o, side }); return; }
      }
    }
  };
  slide('front', cl(r[1] - want - fp[3], L[1], L[3]), true);
  slide('back', cl(r[3] + want - fp[1], L[1], L[3]), true);
  slide('left', cl(r[0] - want - fp[2], L[0], L[2]), false);
  slide('right', cl(r[2] + want - fp[0], L[0], L[2]), false);
  for (let v = L[0]; v <= L[2] + 1e-9; v += 2) spots.push({ o: [v, L[1]] }, { o: [v, L[3]] });
  for (let v = L[1]; v <= L[3] + 1e-9; v += 2) spots.push({ o: [L[0], v] }, { o: [L[2], v] });
  spots.push({ o: [L[2], L[3]] }, { o: [L[0], L[3]] }, { o: [L[2], L[1]] });
  return spots;
}

/**
 * Platz für den Turm am Objekt (Kasten r, Umriss ol): neben dem Objekt mit Abstand want, in der Reihenfolge
 * vorn, hinten, links, rechts; sonst der Platz mit dem größten Abstand (mindestens PLACE.gap).
 * Ergebnis { o: Ursprung [x, y], foot, gap } oder null.
 */
function towerNear(r, ol, t, want) {
  let side = null, best = null;
  for (const s of towerSpots(r, t, want)) {
    const f = footAt(s.o, t);
    if (!f) continue;
    const gap = outlineGap(ol, f);
    if (gap < PLACE.gap - 1e-9) continue;
    const c = { o: s.o, foot: f, gap };
    if (s.side && gap >= want - 1e-9 && !side) side = c;
    if (!best || gap > best.gap + 1e-9) best = c;
  }
  return side || best;
}

/**
 * Objekt (bw × bh, Form shape: circle, hex oder Kasten) und Reinigungsturm auf die Platte stellen. Ohne Turm:
 * Objekt in die Mitte. Mit Turm (towerEstimate): erst so nah an der Mitte wie möglich mit 5 mm Abstand zum
 * Turm; reicht das nicht, dann mit dem größten Abstand, der geht (mindestens 2 mm) – Karte an den Rand, Turm
 * daneben oder in eine freie Ecke. Der Turm bleibt in Bambus Bereich (towerRange).
 * Ergebnis: { obj: [x0, y0, x1, y1], tower: [x, y] (wipe_tower_x/y) | null, foot, gap } oder null.
 */
export function placeOne(bw, bh, tower, shape = 'rect') {
  const E = PLACE.edge;
  const xs = [], ys = [];
  for (let v = E; v + bw <= BED - E + 1e-9; v += 1) xs.push(v);
  for (let v = E; v + bh <= BED - E + 1e-9; v += 1) ys.push(v);
  if (!xs.length || !ys.length) return null;
  xs.push(BED - E - bw, (BED - bw) / 2);
  ys.push(BED - E - bh, (BED - bh) / 2);
  const cands = [];
  for (const x0 of new Set(xs)) for (const y0 of new Set(ys)) {
    const r = [x0, y0, x0 + bw, y0 + bh];
    if (!onBed(r)) continue;
    const ol = outlineAt(shape, bw, bh, x0 + bw / 2, y0 + bh / 2);
    if (ZONES.some((z) => outlineHits(ol, z))) continue;
    cands.push({ r, ol, d: Math.hypot(x0 + bw / 2 - BED / 2, y0 + bh / 2 - BED / 2) });
  }
  cands.sort((a, b) => a.d - b.d);
  if (!tower) return cands.length ? { obj: cands[0].r, tower: null } : null;
  for (const c of cands) {
    const t = towerNear(c.r, c.ol, tower, PLACE.good);
    if (t && t.gap >= PLACE.good - 1e-9) return { obj: c.r, tower: t.o, foot: t.foot, gap: t.gap };
  }
  let best = null;
  for (const c of cands) {
    const t = towerNear(c.r, c.ol, tower, Infinity);
    if (!t) continue;
    if (!best || t.gap > best.t.gap + 1e-6 || (Math.abs(t.gap - best.t.gap) <= 1e-6 && c.d < best.c.d)) best = { c, t };
  }
  return best ? { obj: best.c.r, tower: best.t.o, foot: best.t.foot, gap: best.t.gap } : null;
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
  // Steht ein Grundriss (Umrisskasten) mit 1,2 mm Abstand ganz auf einer Stufe? -> Stufe in Schichten, sonst null
  const uniformLevel = terrain ? (bb) => {
    const m = 1.2;
    const xs = [bb[0] - m, (bb[0] + bb[2]) / 2, bb[2] + m], ys = [bb[1] - m, (bb[1] + bb[3]) / 2, bb[3] + m];
    let lv = null;
    for (const x of xs) for (const y of ys) {
      const l = Math.min(maxStep, TL.levelAt(x, y));
      if (lv == null) lv = l; else if (l !== lv) return null;
    }
    return Math.round((lv * TL.step) / G.LAYER);
  } : null;

  // ---- Markierung ----
  let M = G.empty2();
  // MF: Fußabdruck der Markierung ohne Loch. Gebäude, Straßen, Bahn und Grün werden unter dem ganzen
  // Umriss entfernt, auch im Loch des Pin-Kopfs (seit 2.8) – dort sieht man nur den Untergrund
  // (Land, im Wasser das Wasser). Die Markierung selbst (M) behält ihr Loch.
  let MF = G.empty2();
  let markerPos = null;
  if (p.marker.enabled) {
    const lat = p.marker.lat != null ? p.marker.lat : p.center.lat;
    const lon = p.marker.lon != null ? p.marker.lon : p.center.lon;
    markerPos = proj.toMM(lat, lon);
    const raw = G.translate2(markerShape(p.marker.kind, p.marker.size), markerPos[0], markerPos[1]);
    const area = G.offset2(MA, -0.8);
    if (containedIn(raw, area, 1e-3)) { M = raw; MF = G.filled2(raw); }
    else {
      const cut = G.inter2(raw, area);
      if (cut.isEmpty() || cut.area() < 0.3 * raw.area()) {
        warnings.push('Die Markierung liegt außerhalb des Kartenausschnitts und entfällt. Unter „Markierung“ „Auf Kartenmitte“ wählen oder das Symbol auf der Karte in den Ausschnitt ziehen.');
        markerPos = null;
      } else {
        warnings.push('Die Markierung liegt am Kartenrand und wird abgeschnitten.');
        M = cut;
        MF = G.inter2(G.filled2(raw), area);
      }
    }
  }

  // ---- Straßen (vor den Gebäuden: bei kleinem Maßstab trennen sie die Häuserblöcke) ----
  progress('Straßen', 0.12);
  const agg = aggregation(mpmm);
  let roadsRaw = G.empty2();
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

  // ---- Gebäude ----
  progress('Gebäude', 0.18);
  let bld = null;
  let lod = null;
  let fillInfo = null;
  let B_all = G.empty2();
  const lodData = extra.lod2 && extra.lod2.buildings && extra.lod2.buildings.length ? extra.lod2 : null;
  if (lodData && agg && p.include.buildings !== false) {
    warnings.push(`Laserscan: Bei 1:${fmtInt(plan.ratio)} werden Häuser zu Blöcken zusammengefasst – dafür nimmt der Generator die OpenStreetMap-Gebäude. Die amtlichen 3D-Gebäude gibt es bis etwa 1:11.000.`);
  }
  if (lodData && !agg && p.include.buildings !== false) {
    // Amtliche 3D-Gebäude (LoD2): echte Dachflächen und gemessene Höhen
    const lodList = prepareLod2(lodData, proj);
    lod = buildLod2(lodList, { scale, layers: Lr, MA, M: MF, minF, S0, bands, baseLevel: baseLevel ? (rings) => baseLevel({ outer: rings }) : null, uniformLevel });
    B_all = lod.all;
    counts.buildings = lod.stats.buildings;
    counts.estHeights = 0;
    counts.roofs = lod.stats.faces;
    counts.lod2 = lod.stats.buildings;
    // Gebäude, die im LoD2 fehlen (Neubauten, Sonderbauten): Grundriss und Höhe aus OSM (oder aus dem Laserscan)
    if (F && F.buildings.length) {
      const cover = G.offset2(lod.all, 0.3, 'Miter');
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
        const local = near(G.bounds2(cs));
        if (local.length && G.inter2(cs, G.poly2(local, 'Positive')).area() > 0.3 * a) continue;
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
        fillInfo.push({ lat: +c0[0].toFixed(6), lon: +c0[1].toFixed(6), m2: Math.round(a / (scale * scale)), osmH: b.h, osmSrc: b.src, laserP50: hl ? +hl.p50.toFixed(1) : null, laserP90: hl ? +hl.p90.toFixed(1) : null, h: +h.toFixed(1), from: h !== b.h ? 'Laserscan' : 'OSM' });
        fill.push({ ...b, h, est: src === 'default', src, wall: null });
      }
      if (fill.length) {
        const inPoly = G.offset2(MA, -0.3, 'Miter').toPolygons();
        const inside = inPoly.length === 1 ? (x, y) => pointInRing(inPoly[0], x, y) : null;
        bld = buildBuildings(fill, { scale, layers: Lr, MA, M: G.union2([MF, cover]), minF, roofs: p.roofs, agg, cutters: agg ? cutters : null, baseLevel, uniformLevel, inside });
        B_all = G.union2([lod.all, bld.all]);
        counts.buildingsOsm = fill.length;
        counts.osmLaserHeights = laser;
        counts.buildings += fill.length;
        counts.estHeights = fill.filter((b) => b.est).length;
      }
    }
  } else if (F && p.include.buildings !== false) {
    let list = F.buildings, aggUse = agg;
    if (!list.length && F.builtUp.length) {
      // sehr großer Ausschnitt: Siedlungsflächen statt Einzelgebäuden (flach, 0,6 mm)
      const h = 0.6 / (scale * Lr.bldScale);
      list = F.builtUp.map((a) => ({ ...a, h, est: true, src: 'default', part: false, kind: 'builtup', roof: {}, areaM2: 1e9 }));
      aggUse = { enlarge: 0, close: 0.4 };
      counts.builtUp = list.length;
    }
    if (list.length) {
      // Punkt-in-Karte-Test (alle Formen sind konvex) für Häuser mit Dachkörper
      const inPoly = G.offset2(MA, -0.3, 'Miter').toPolygons();
      const inside = inPoly.length === 1 ? (x, y) => pointInRing(inPoly[0], x, y) : null;
      bld = buildBuildings(list, { scale, layers: Lr, MA, M: MF, minF, roofs: p.roofs, agg: aggUse, cutters: aggUse ? cutters : null, baseLevel, uniformLevel, inside });
      B_all = bld.all;
      counts.roofs = bld.stats.roofs;
    }
  }

  // ---- Straßen fertig: Gebäude und Markierung haben Vorrang ----
  progress('Straßen', 0.3);
  let roads = roadsRaw;
  if (!roads.isEmpty()) {
    roads = G.diff2(G.diff2(roads, B_all), MF);
    roads = G.clean2(G.opened(roads, Math.min(0.45, minF * 0.9)), 0.15);
    // Glätten kann Kanten um wenige µm verschieben: Gebäude und Markierung nochmals abziehen
    roads = G.diff2(G.diff2(roads, B_all), MF);
  }
  let rail = G.empty2();
  if (F && F.rail.length) {
    rail = G.inter2(G.poly2(addStrokes(F.rail, []), 'NonZero'), MA);
    const higher = G.union2([B_all, roads, MF]);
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
  const creditList = []; // { what: [], text }
  const addCredit = (what, text) => {
    if (!text) return;
    const c = creditList.find((x) => x.text === text);
    if (c) { if (!c.what.includes(what)) c.what.push(what); } else creditList.push({ what: [what], text });
  };
  if (lod) for (const c of lodData.credits || [lodData.credit]) addCredit('Gebäude', c);
  let tilesUsed = false;
  if (terrain) {
    const dc = extra.dem && extra.dem.credits;
    if (dc && dc.length) { for (const c of dc) { if (c) addCredit('Gelände', c); else tilesUsed = true; } } else tilesUsed = true;
  }
  const credits = creditList.map((c) => `${c.what.join(' und ')}: ${c.text}`);
  if (tilesUsed) credits.push(TERRAIN_BACK);

  // ---- Rückseitentext ----
  let backCS = null;
  if (p.back.enabled) {
    const c = proj.toLatLon(0, 0);
    // Reihenfolge wie bisher: OSM, (amtliche Quellen), Koordinaten und Maßstab, (Terrain Tiles), eigene Zeile
    const lines = ['Kartendaten © OpenStreetMap-Mitwirkende (ODbL)'];
    for (const cr of credits) if (cr !== TERRAIN_BACK) lines.push(cr);
    lines.push(`${fmtCoord(c[0], c[1])}  ·  Maßstab 1:${fmtInt(plan.ratio)}`);
    if (credits.includes(TERRAIN_BACK)) lines.push(TERRAIN_BACK);
    if (p.back.custom && p.back.custom.trim()) lines.push(p.back.custom.trim());
    let region = G.offset2(MA, -4, 'Round');
    if (mode === 'separate') region = G.inter2(region, G.offset2(I, -(p.frame.ledge + 3), 'Round'));
    backCS = backText(lines, region, warnings);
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
  if (lod && !bld) {
    progress('Gebäude zusammensetzen', 0.7);
    add('buildings', 'Gebäude', p.slots.buildings, lod.mesh, lod.ranges);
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
      const zE = (S0 + (kb + h.kE) * G.LAYER) / G.ZU, zT = (S0 + (kb + h.kT) * G.LAYER) / G.ZU;
      const pts = [];
      for (const q of h.ring) pts.push([q[0], q[1], z0], [q[0], q[1], zE]);
      for (const q of h.ridge) pts.push([q[0], q[1], zT]);
      ms.push(G.track(W.Manifold.hull(pts)));
      rg.push([r2(S0 + kb * G.LAYER), r2(S0 + (kb + h.kT) * G.LAYER)]);
    }
    // LoD2-Körper und ergänzte OSM-Gebäude vereinigen; Punkte unter 2 µm Abstand zusammenlegen,
    // damit beim Export keine Dreiecke ohne Fläche entstehen
    if (lod) add('buildings', 'Gebäude', p.slots.buildings, G.track(G.union3([lod.mesh, G.compose3(ms)]).simplify(0.002)), rg.concat(lod.ranges));
    else add('buildings', 'Gebäude', p.slots.buildings, G.compose3(ms), rg, { saCorr: bld.trueLateral - colLat });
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
    const bp = parts.find((q) => q.key === 'buildings');
    if (bp) {
      const clip = G.inter3(bp.mesh, G.slab(G.offset2(MF, MARKER.near, 'Round', 24), 0, 1000));
      if (!clip.isEmpty()) {
        const top = G.bbox3(clip)[5];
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
    for (const where of ['top', 'bottom']) {
      const r = frameText(p.text[where], where, p, O, I, dims, fw, warnings, where === 'bottom' ? bottomOpt : {});
      if (r) {
        tt.push(r.cs); textInfo[where] = r.cap;
        if (where === 'bottom') {
          bottomText = true;
          if (feetOn && p.shape !== 'circle') {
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

  // Standfüße bzw. Ständer (Kreis: eine Nut, die dem Rand folgt). Hintere Nutwand 14 mm hoch; die Nut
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
    footFront = p.shape === 'circle' && bottomText ? Math.min(CRADLE_FRONT, frontMax) : frontMax;
    if (p.shape === 'circle') {
      const c = cradleSolid({ R: dims.outerW / 2, slotW: footSlot, tilt: p.mount.tilt, front: footFront });
      const m = G.tidy3(G.track(c.m.scale([1, 1, 1 / G.ZU])));
      feet.push({ key: 'foot', name: 'Ständer', slot: p.slots.feet, mesh: m, ranges: [[0, r2(c.height)]] });
    } else {
      const fp = footProfile({ slotW: footSlot, tilt: p.mount.tilt, front: footFront });
      const m = G.tidy3(G.slab(fp.prof, 0, q2(p.mount.footWidth)));
      for (const nm of ['Standfuß 1', 'Standfuß 2']) feet.push({ key: 'foot', name: nm, slot: p.slots.feet, mesh: m, ranges: [[0, q2(p.mount.footWidth)]] });
    }
  }
  const feetPlate = p.shape === 'circle' ? 'Ständer' : 'Standfüße';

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
    lod: { mpmm: r2(mpmm), detail: plan.detail, blocks: !!agg },
    roofs: bld ? bld.stats.roofs : 0,
    terrain: TL ? { levels: Rterr.length, step: TL.step, exaggeration: r2(TL.exagEff), range: Math.round(TL.range), low: Math.round(TL.lo), high: Math.round(TL.hi), flatWater } : null,
    stand: feet.length && p.shape === 'circle' ? 'cradle' : feet.length ? 'feet' : null,
    lod2: lod ? { ...lod.stats, sources: lodData.sources || null, label: lodData.label || null } : null,
    lod2Fill: fillInfo,
    demSource: terrain && extra.dem ? (extra.dem.source || 'terrain-tiles') : null,
    demLabel: terrain && extra.dem ? (extra.dem.label || null) : null,
    credits: credits.map((c) => (c === TERRAIN_BACK ? TERRAIN_CREDIT : c)),
    credit: credits.map((c) => (c === TERRAIN_BACK ? TERRAIN_CREDIT : c)).join(' · ') || null,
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

/** Punkt in Polygon (gerade/ungerade Regel). */
function pointInRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/**
 * Objekte einer Platte und den Reinigungsturm stellen. Erst Bambus Turm mit Rippen, passt er nicht, der schmale
 * ohne Rippen (narrowOnly: nur der schmale, weil eine andere Platte ihn braucht); passt keiner, ist der Turm aus.
 */
function layoutPlate(pl, warnings, narrowOnly = false) {
  const main = pl.objects.find((o) => o.main) || pl.objects[0];
  const bw = main.bbox[3] - main.bbox[0], bh = main.bbox[4] - main.bbox[1];
  const shape = main.shape || 'rect';
  let tower = null, pos = null;
  if (pl.primeTower) {
    for (const t of narrowOnly ? [pl.towerNarrow] : [pl.towerRib, pl.towerNarrow]) {
      pos = t ? placeOne(bw, bh, t, shape) : null;
      if (pos) { tower = t; break; }
    }
    if (tower) pl.tower = tower;
    else {
      const a = pl.towerRib, b = pl.towerNarrow;
      warnings.push(`Platte „${pl.name}“: Kein Platz für den Reinigungsturm – mit Rand braucht er ${fmtMM(a.footW)} × ${fmtMM(a.footD)} mm, schmal ohne Rippen ${fmtMM(b.footW)} × ${fmtMM(b.footD)} mm, und Bambu Studio lässt ihn mindestens ${TOWER.margin} mm vom Plattenrand. Karte kleiner wählen oder weniger Farben je Schicht. Der Turm ist in der Projektdatei ausgeschaltet.`);
      pl.tower = narrowOnly ? b : a;
      pl.primeTower = false;
      pl.towerBlocked = true;
    }
  }
  if (!pos) pos = placeOne(bw, bh, null, shape);
  if (!pos) {
    warnings.push(`Platte „${pl.name}“: Objekt (${bw.toFixed(0)} × ${bh.toFixed(0)} mm) passt nicht auf die Platte – der P1S hat 256 × 256 mm mit gesperrter Ecke vorne links (18 × 28 mm), also höchstens etwa 236 mm Kantenlänge.`);
    pos = { obj: [(BED - bw) / 2, (BED - bh) / 2, (BED + bw) / 2, (BED + bh) / 2], tower: null };
  }
  main.x = (pos.obj[0] + pos.obj[2]) / 2;
  main.y = (pos.obj[1] + pos.obj[3]) / 2;
  // Turm: Ursprung (wipe_tower_x/y) und Umriss für die Vorschau; Fußabdruck mit Rand und Abstand zum Objekt
  pl.towerPos = pos.tower ? [pos.tower[0], pos.tower[1], pos.tower[0] + tower.ribW, pos.tower[1] + tower.ribD] : null;
  pl.towerFoot = pos.tower ? pos.foot : null;
  pl.towerGap = pos.tower ? Math.round(pos.gap * 10) / 10 : null;
  // weitere Objekte: innerhalb der Rahmenöffnung oder daneben
  const others = pl.objects.filter((o) => o !== main);
  if (!others.length) return;
  if (others.every((o) => o.inside)) {
    // Füße liegend in der Öffnung des Rahmens, übereinander
    let y = main.y - ((others.length - 1) * ((others[0].bbox[4] - others[0].bbox[1]) + 6)) / 2;
    for (const o of others) {
      o.x = main.x;
      o.y = y;
      y += (o.bbox[4] - o.bbox[1]) + 6;
    }
    return;
  }
  // Füße-Platte: nebeneinander mittig
  const tot = others.reduce((s, o) => s + (o.bbox[3] - o.bbox[0]), 0) + 8 * (others.length - 1);
  let x = BED / 2 - tot / 2;
  if (main === pl.objects[0] && others.length === pl.objects.length - 1) {
    // alle Objekte gleichrangig (Füße): main ist der erste Fuß
    const all = pl.objects;
    const tot2 = all.reduce((s, o) => s + (o.bbox[3] - o.bbox[0]), 0) + 8 * (all.length - 1);
    x = BED / 2 - tot2 / 2;
    for (const o of all) {
      const w = o.bbox[3] - o.bbox[0];
      o.x = x + w / 2;
      o.y = BED / 2;
      x += w + 8;
    }
  }
}

export function fmtCoord(lat, lon) {
  const f = (v, pos, neg) => {
    const a = Math.abs(v);
    let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m += 1; }
    if (m === 60) { m = 0; d += 1; }
    return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${v >= 0 ? pos : neg}`;
  };
  return `${f(lat, 'N', 'S')} ${f(lon, 'O', 'W')}`;
}

const fmtMM = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
