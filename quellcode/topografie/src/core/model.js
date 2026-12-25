// model.js – baut aus Höhendaten, Gewässern und Einstellungen die druckfertigen Teile der Topografie.
// Grundlage: Topografie-Generator 4.0 von Lennart. Neu im Generator 3D-Shop: Reliefhöhe und Höhenfarben
// automatisch (relief.js), natürliche Farbgrenzen, Sockel und Rahmen weiß, Ergebnis im selben Format wie die
// Stadtkarte (Platten, Objekte, Teile) – so gelten Vorschau, Prüfbericht, Projektdatei und Plattenbelegung für beide.
//
// Seit 24.12.2026: Fels und Schnee mit natürlichen Zungen (zonen.js), GPX-Strecke zum Einschieben in eine Nut (einlage.js),
// Wellen auf großen Wasserflächen (wellen.js), mehrere Karten nebeneinander (felder.js), Klammern und Aufhänger (klammer.js).
//
// Mehrere Karten sind bis zum Schluss EINE: Höhen, Gewässer, Farbgrenzen und Wellen entstehen auf einem gemeinsamen Raster.
// Erst dann wird je Karte ein Fenster daraus zum Körper („Karten bauen“) – an der Fuge passt deshalb alles zusammen.
//
// Aufbau (Z nach oben, Rückseite liegt auf dem Druckbett):
//   0 … zW                 Sockel in Rahmenfarbe (Rückseite mit eingeprägtem Quellenhinweis); zW = base − 0,8 mm
//   zW …                   Gelände in Landfarbe als durchgehendes Relief (Höhe × Überhöhung)
//   base                   Meeresspiegel (Meer eben), tiefstes Land LIFT darüber; liegt Land unter null, dann ist base dessen
//                          tiefster Punkt minus LIFT, und das Meer steht entsprechend höher (zSea)
//   Seen eben, Flüsse folgen dem Gelände; beide liegen DW tiefer als das Ufer.
//   Gewässer in eigener Farbe: die obersten TW Millimeter über den Wasserflächen.
//   Fels und Schnee        ab ihrer Grenze; mit natürlichem Rand liegen zwei Farben nur in wenigen Schichten nebeneinander
//   0 … Zf                 Rahmen, Schrift obenauf
// Gelände ist ein Höhenraster (Netz aus Dreiecken), Formen und Farben entstehen mit
// Manifold-Booleschen Operationen. Z intern in Schichteinheiten (geo.js, 1 = 0,2 mm).

import * as G from '../../../stadtkarte/src/core/geo.js';
import { textStraight, textArc, hasFont } from '../../../stadtkarte/src/core/text.js';
import { coastWater } from '../../../stadtkarte/src/core/coast.js';
import { swapEstimate, towerEstimate, flushMatrix, primeVolume, plateDensity, fixDegenerates, layerFilaments, TOWER, SWAP_SECONDS } from '../../../stadtkarte/src/core/checks.js';
import { layoutPlate } from '../../../stadtkarte/src/core/platte.js';
import { outline, KEYHOLE, keyholeProfile, footProfile, FOOT, markerShape } from '../../../stadtkarte/src/core/shapes.js';
import { inRing } from '../../../stadtkarte/src/core/umrisse.js';
import { tilesCredit, licenseLine } from '../../../stadtkarte/src/core/quellen.js';
import { planGeometry, nearLon, hasHanger, fmtCoord, fmtInt, fmtFactor, fmtHeights, VERSION } from './proj.js';
import { makeSampler } from './sampler.js';
import { fillGaps, gaussBlur, signedArea, simplifyLine, simplifyRing, clipRingLL, ringBoxLL, boxesHit, strokeContours, rasterize, contours, components } from './raster.js';
import { terrainStats, autoRelief, bumpShare, belowSea, BELOW, lavaNear, lavaLine, zoneLines, naturalOffsets, zoneMask, ZONES, RELIEF } from './relief.js';
import { ZONEN, LOOK, northCap, bands, zoneFeatures, pickZones, mixedLayers } from './zonen.js';
import { EINLAGE, smoothPath, insertShapes, insertSolid } from './einlage.js';
import { waveField, LOOK_WAVES } from './wellen.js';
import { placeRivers, reachSea, riverWidth, taperContours, layBeds, blueRivers, carveRivers } from './fluss_modell.js';
import { KLAMMER, POCKET_BASE, SCREW_Y, cleanPlay, clipSpots, hangerSpots, pocketsOf, pocketLevels, pocketsAt, clipSolid, hangerSolid, rowOf } from './klammer.js';
import { trackStats, statLines } from './gpx.js';

export { VERSION };
const ZU = G.ZU;
export const LIFT = 0.4; // tiefstes Land über dem Meeresspiegel (mm)
const DW = 0.4; // Wasserflächen liegen so viel tiefer als das Land daneben (mm)
const TW = 0.6; // Dicke der farbigen Wasserschicht (mm)
const SOLE = 0.2; // Landfarbe unter dem Wasser (mm): der Sockel endet TW + SOLE unter dem Meeresspiegel
const TEXT_T = 0.6; // Schrift auf dem Rahmen (mm)
const BACK_T = 0.6; // Rückseitenschrift eingeprägt (mm)
const RIB = 0.6; // GPX-Strecke erhaben bzw. eingetieft (mm)
// Markierung (Herz, Stern, Pin): ebene Plattform mit farbiger Deckschicht. Folgte sie dem Gelände, läge ihre Farbe
// am Hang in jeder Schicht zwischen ihrem tiefsten und höchsten Punkt – ein 10-mm-Herz an einem Berghang kostete
// so 30 bis 40 Farbwechsel, als Plattform sind es drei Schichten. Der Unterbau hat die Farbe des Geländes.
const MARK_CAP = 0.6; // farbige Deckschicht der Markierung (mm, drei Schichten)
const MARK_PED = 0.4; // Plattform so weit über dem höchsten Geländepunkt darunter (mm) – auf ebenem Grund ist sie 1 mm hoch
const MARK_RISE = 4.0; // höchstens so weit über dem tiefsten Geländepunkt darunter (mm); am Steilhang sitzt sie dafür etwas im Hang
const KEY_MIN_FRAME = 7.0; // Rahmenhöhe für Schlüssellöcher (Kanal 4,8 mm + 1,6 mm Decke + Rand)
const BASE_MIN = 1.6; // dünnster Sockel bis zum Meeresspiegel (mm)
const BEVEL = [0.4, 0.2]; // mehrere Karten: Die untersten zwei Schichten sind schmaler, sonst stoßen sich die Kanten an der Wulst (mm)
// Kleine Seen über dem Rahmen bleiben seit 24.12.2026 in Landfarbe (Lennart): Jeder kostet sonst drei bis fünf Farbwechsel
export const LAKE_BLUE = 20; // mm²: ab dieser Fläche auf der Karte ist ein See auch oben am Berg blau

export const TERRAIN_BACK = ['Höhen: Terrain Tiles (Mapzen) – EU-DEM (Copernicus),', 'SRTM, GMTED2010 (USGS), ETOPO1 (NOAA) u. a.'];
export const SOURCE_BACK = { osm: 'Gewässer © OpenStreetMap-Mitwirkende (ODbL), openstreetmap.org/copyright', ne10: 'Gewässer: Natural Earth (gemeinfrei)', ne50: 'Gewässer: Natural Earth (gemeinfrei)' };
// ab 60 km mit großen Seen aus OpenStreetMap (water.lakesFrom, seit 3.9)
const MIXED_BACK = 'Gewässer: Natural Earth, © OpenStreetMap-Mitwirkende (ODbL), openstreetmap.org/copyright';
export const SOURCE_CREDIT = { osm: 'Gewässer: © OpenStreetMap-Mitwirkende, verfügbar unter der Open Database License (ODbL), openstreetmap.org/copyright', ne10: 'Gewässer: Natural Earth (naturalearthdata.com), gemeinfrei', ne50: 'Gewässer: Natural Earth (naturalearthdata.com), gemeinfrei' };

const q2 = (v) => Math.max(0, Math.round(v * 5) / 5);
const r1 = (v) => Math.round(v * 10) / 10;
const de = (v, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');

/** Rasterweite der Höhendaten in der Natur (m) – das gröbste Raster eines Stapels zählt nicht, das feinste. */
export function demCellM(dem, lat) {
  if (!dem) return 0;
  if (dem.kind === 'stack') return Math.min(...dem.layers.map((l) => demCellM(l, lat)));
  if (dem.kind === 'grid') {
    const geo = [4326, 4258, 4269, 4979].includes(typeof dem.epsg === 'string' ? parseInt(dem.epsg.replace(/^EPSG:/i, ''), 10) : dem.epsg);
    return Math.abs(dem.dy) * (geo ? 111320 : 1);
  }
  return (40075016.7 / (256 * 2 ** dem.z)) * Math.cos((lat * Math.PI) / 180);
}

// ---------------------------------------------------------------------------
// Höhenraster als geschlossener Körper
// ---------------------------------------------------------------------------
/**
 * Körper aus dem Raster Z (mm) über den Knoten [i0..i1] × [j0..j1]: Oberseite = Z + dz,
 * senkrechte Wände, Boden bei zBot (mm). Rückgabe: Manifold (Z in Schichteinheiten).
 */
export function heightSolid(Z, g, i0, j0, i1, j1, dz, zBot) {
  const W = i1 - i0 + 1, H = j1 - j0 + 1;
  const loop = [];
  for (let i = i0; i < i1; i++) loop.push([i, j0]);
  for (let j = j0; j < j1; j++) loop.push([i1, j]);
  for (let i = i1; i > i0; i--) loop.push([i, j1]);
  for (let j = j1; j > j0; j--) loop.push([i0, j]);
  const nTop = W * H, nB = loop.length;
  const V = new Float32Array((nTop + nB + 1) * 3);
  const top = (i, j) => (j - j0) * W + (i - i0);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const q = top(i, j) * 3;
    V[q] = g.x0 + i * g.c; V[q + 1] = g.y0 + j * g.c; V[q + 2] = (Z[j * g.nx + i] + dz) / ZU;
  }
  loop.forEach(([i, j], k) => {
    const q = (nTop + k) * 3;
    V[q] = g.x0 + i * g.c; V[q + 1] = g.y0 + j * g.c; V[q + 2] = zBot / ZU;
  });
  const cq = (nTop + nB) * 3;
  V[cq] = g.x0 + ((i0 + i1) / 2) * g.c; V[cq + 1] = g.y0 + ((j0 + j1) / 2) * g.c; V[cq + 2] = zBot / ZU;
  const T = new Uint32Array(((W - 1) * (H - 1) * 2 + nB * 3) * 3);
  let t = 0;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const a = top(i, j), b = top(i + 1, j), c = top(i + 1, j + 1), d = top(i, j + 1);
    const za = Z[j * g.nx + i], zb = Z[j * g.nx + i + 1], zc = Z[(j + 1) * g.nx + i + 1], zd = Z[(j + 1) * g.nx + i];
    if (Math.abs(za - zc) <= Math.abs(zb - zd)) { T[t++] = a; T[t++] = b; T[t++] = c; T[t++] = a; T[t++] = c; T[t++] = d; }
    else { T[t++] = a; T[t++] = b; T[t++] = d; T[t++] = b; T[t++] = c; T[t++] = d; }
  }
  const C = nTop + nB;
  for (let k = 0; k < nB; k++) {
    const A = loop[k], B = loop[(k + 1) % nB];
    const tA = top(A[0], A[1]), tB = top(B[0], B[1]), bA = nTop + k, bB = nTop + ((k + 1) % nB);
    T[t++] = tA; T[t++] = bA; T[t++] = bB;
    T[t++] = tA; T[t++] = bB; T[t++] = tB;
    T[t++] = C; T[t++] = bB; T[t++] = bA;
  }
  const Wm = G.wasm();
  const mesh = new Wm.Mesh({ numProp: 3, vertProperties: V, triVerts: T });
  const m = G.track(new Wm.Manifold(mesh));
  const st = m.status();
  if (st !== 'NoError') throw new Error('Geländenetz ungültig: ' + st);
  return m;
}

// ---------------------------------------------------------------------------
// Rahmen und Schrift
// ---------------------------------------------------------------------------
function containedIn(cs, region, tol = 1e-3) {
  if (cs.isEmpty()) return true;
  return G.diff2(cs, region).area() <= tol * Math.max(1, cs.area());
}

function frameText(txt, top, p, O, I, dims, fw, warnings, opt = {}) {
  if (!txt || !txt.trim()) return null;
  txt = txt.trim();
  const font = p.text.font;
  if (!hasFont(font)) { warnings.push('Schrift nicht geladen – Text entfällt'); return null; }
  const marg = 1.1;
  const flat = G.diff2(G.offset2(O, -marg, 'Round', 48), G.offset2(I, marg, 'Round', 48));
  const bandW = fw - 2 * marg;
  if (bandW < 3) { warnings.push('Rahmen zu schmal für Text'); return null; }
  let cap = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62);
  let cs = null, missing = [];
  for (let iter = 0; iter < 14; iter++) {
    if (p.shape === 'circle') {
      const rMid = (dims.outerW / 2 + dims.innerW / 2) / 2;
      const t = textArc(txt, font, cap, rMid, top ? 90 : 270, !top, 0.3);
      missing = t.missing;
      if (t.angle > 150) { cap *= Math.max(0.5, 150 / t.angle) * 0.98; continue; }
      cs = t.cs;
    } else {
      const maxLen = Math.min(opt.maxLen || Infinity, p.shape === 'hex' ? dims.innerW / 2 + fw * 0.35 : dims.innerW * 0.94);
      const cy = (dims.outerH / 2 + dims.innerH / 2) / 2;
      const t = textStraight(txt, font, cap, 0, 0, 0.3);
      missing = t.missing;
      if (t.cs.isEmpty()) return null;
      const b = G.bounds2(t.cs);
      if (b[2] - b[0] > maxLen) { cap *= Math.max(0.5, maxLen / (b[2] - b[0])) * 0.98; continue; }
      cs = G.translate2(t.cs, 0, (top ? cy : -cy) - (b[1] + b[3]) / 2);
    }
    if (!cs || cs.isEmpty()) return null;
    if (containedIn(cs, flat, 0.002)) break;
    cap *= 0.92;
    cs = null;
  }
  if (missing.length) warnings.push(`Zeichen fehlen in der Schrift und werden weggelassen: ${missing.join(' ')}`);
  if (!cs) { warnings.push(`Text „${txt}“ passt nicht auf den Rahmen`); return null; }
  if (cap < 3.5) warnings.push(`Text „${txt}“ ist sehr klein (Versalhöhe ${de(cap)} mm) – kürzer fassen oder Rahmen breiter machen`);
  return { cs: G.inter2(cs, flat), cap };
}

/** Zwei Schlüssellöcher im Rahmenband (links und rechts, möglichst weit oben) – wie Stadtkarte. */
function findKeyholes(O, I, shape, dims, fw) {
  const band = G.offset2(G.diff2(O, I), -1.6, 'Round', 24);
  const res = [];
  const H = dims.outerH, Wd = dims.outerW;
  for (const side of [-1, 1]) {
    let found = null;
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

/** Lange Quellenzeile an den Kommas teilen, damit die Schrift der Rückseite so groß bleibt wie bei den Terrain Tiles. */
export function wrapCredit(text, max = 56) {
  const out = [''];
  for (const w of text.split(/(?<=,) /)) {
    const last = out[out.length - 1];
    if (last && last.length + 1 + w.length > max) out.push(w); else out[out.length - 1] = last ? `${last} ${w}` : w;
  }
  return out;
}

function backText(lines, region, warnings) {
  const L = lines.filter((s) => s && s.trim());
  if (!L.length || !hasFont('fira-b')) return null;
  const b = G.bounds2(region);
  const maxW = (b[2] - b[0]) * 0.8;
  let cap = 3.0;
  for (let iter = 0; iter < 12; iter++) {
    const parts = [];
    let widest = 0;
    const lh = cap * 1.75;
    L.forEach((s, i) => {
      const t = textStraight(s, 'fira-b', cap, 0, ((L.length - 1) / 2 - i) * lh, 0.15);
      if (!t.cs.isEmpty()) { parts.push(t.cs); widest = Math.max(widest, t.width); }
    });
    if (widest > maxW && cap > 1.6) { cap *= Math.max(0.6, maxW / widest) * 0.97; continue; }
    let cs = G.mirrorX2(G.union2(parts));
    const cb = G.bounds2(cs);
    cs = G.translate2(cs, (b[0] + b[2]) / 2 - (cb[0] + cb[2]) / 2, (b[1] + b[3]) / 2 - (cb[1] + cb[3]) / 2);
    if (!containedIn(cs, region, 0.001)) { cap *= 0.85; continue; }
    return cs;
  }
  warnings.push('Rückseitentext passt nicht und entfällt');
  return null;
}

/**
 * Lageplan für die Rückseite: alle Karten verkleinert, diese ausgefüllt. Die Lage stimmt so, wie man die Karten von hinten
 * sieht (man legt sie zum Verbinden auf das Gesicht); die Buchstaben sind deshalb einzeln gespiegelt. h: Höhe (mm).
 */
function planCS(shape, dims, list, me, h) {
  const xs = list.map((t) => t.x), ys = list.map((t) => t.y), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const s = Math.min(h / (Math.max(...ys) - Math.min(...ys) + dims.outerH), (2 * h) / (Math.max(...xs) - Math.min(...xs) + dims.outerW));
  return G.union2(list.map((t, i) => {
    const x = (t.x - mx) * s, y = (t.y - my) * s, cell = G.translate2(outline(shape, dims.outerW * s - 0.9, dims.outerH * s - 0.9, 0), x, y);
    const cs = textStraight(t.id, 'fira-b', Math.max(2.2, 0.46 * dims.outerH * s), 0, 0, 0).cs, b = G.bounds2(cs);
    const letter = G.translate2(G.mirrorX2(cs), x + (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2);
    return i === me ? G.diff2(cell, letter) : G.union2([G.diff2(cell, G.offset2(cell, -0.7, 'Miter')), letter]);
  }));
}

/** Rückseite einer Karte aus mehreren: Lageplan (plan: Höhe → Fläche), darunter die Zeilen. */
function backPlan(lines, region, plan, warnings) {
  const L = lines.filter((s) => s && s.trim());
  if (!hasFont('fira-b')) return null;
  const b = G.bounds2(region), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  for (let cap = 3.0; cap >= 1.3; cap *= 0.93) {
    const lh = cap * 1.75, hText = L.length * lh, hPlan = Math.max(16, 8 * cap), gap = 1.6 * cap, all = hText + gap + hPlan;
    const text = G.mirrorX2(G.union2(L.map((s, i) => textStraight(s, 'fira-b', cap, 0, -(i + 0.5) * lh, 0.15).cs)));
    const cs = G.union2([G.translate2(text, cx, cy - all / 2 + hText), G.translate2(plan(hPlan), cx, cy + all / 2 - hPlan / 2)]);
    if (containedIn(cs, region, 0.001)) return cs;
  }
  warnings.push('Rückseitentext passt nicht und entfällt');
  const cs = G.translate2(plan(16), cx, cy);
  return containedIn(cs, region, 0.001) ? cs : null;
}

/** Fläche einer Knotenmaske (1 = innen) als CrossSection; die Grenze liegt mittig zwischen den Knoten bzw. bei F = 0. */
function maskRegion(F, g, tol) {
  const { nx, ny } = g;
  // Randknoten negativ, damit sich alle Ringe schließen
  for (let i = 0; i < nx; i++) { if (F[i] >= 0) F[i] = -1e-3; const q = (ny - 1) * nx + i; if (F[q] >= 0) F[q] = -1e-3; }
  for (let j = 0; j < ny; j++) { if (F[j * nx] >= 0) F[j * nx] = -1e-3; const q = j * nx + nx - 1; if (F[q] >= 0) F[q] = -1e-3; }
  const rings = contours(F, g).map((r) => simplifyRing(r, tol)).filter((r) => r.length >= 3 && Math.abs(signedArea(r)) > 1e-4);
  return rings.length ? G.poly2(rings, 'EvenOdd') : G.empty2();
}

// ---------------------------------------------------------------------------
// Hauptfunktion
// ---------------------------------------------------------------------------
/**
 * pIn: Einstellungen (proj.js DEFAULTS), dem: Höhendaten (sampler.js) oder null (flach),
 * water: { source, sea: { coast: [{nodes, pts}] } | { land: [[ring, …], …] } | null,
 *          lakes: [{ rings, river }], rivers: [{ pts, u, end, sea, arm, k }] (fluesse.js; ältere Aufträge: { pts, w }) } (alle Punkte [lon, lat]),
 * track: Strecke aus gpx.js oder null, opts: { analyse: nur die Landmassen bestimmen }.
 * Rückgabe wie die Stadtkarte: { plates, assembled, meta, warnings, params, plan }.
 */
export function buildModel(pIn, dem, water, progress = () => {}, track = null, opts = {}) {
  const t0 = Date.now();
  const plan = planGeometry(pIn);
  const p = plan.params;
  const { dims, scale, proj } = plan;
  const warnings = [];
  const fw = plan.frameW;
  const mount = p.mount || {};
  const tiles = plan.tiles, multi = tiles.length > 1; // mehrere Karten nebeneinander (felder.js)
  water = water || {};

  // Umrisse und Rahmenhöhe zuerst: Schlüssellöcher brauchen einen mindestens 7 mm dicken Rahmen. Dann wächst
  // der Sockel mit – das Gelände sitzt immer gleich tief im Rahmen, und Rahmen (weiß) und Land (grün)
  // liegen nicht in zusätzlichen Schichten nebeneinander (jede solche Schicht ist ein Farbwechsel).
  const cell2 = (t) => G.translate2(outline(p.shape, dims.outerW, dims.outerH, 0), t.x, t.y);
  const innerCS = multi ? G.offset2(G.offset2(G.union2(tiles.map(cell2)), 0.02, 'Miter'), -0.02, 'Miter') // alle Karten zusammen, ohne Fugen
    : p.frame.enabled ? G.offset2(outline(p.shape, dims.outerW, dims.outerH, 2), -fw, 'Miter') : outline(p.shape, dims.outerW, dims.outerH, 1);
  const outerCS = outline(p.shape, dims.outerW, dims.outerH, p.frame.enabled ? 2 : 1);
  let base = Math.max(BASE_MIN, q2(p.relief.base));
  let Zf = Math.max(q2(base + 0.6), q2(p.frame.height));
  let keyholes = [];
  // Klammern zwischen den Karten und Aufhänger sitzen in Taschen auf der Rückseite: Dafür wird der Sockel dicker
  const clips = multi && p.fields.clips !== false ? clipSpots(p.shape, dims.outerW, dims.outerH, tiles) : [];
  const hangers = hasHanger(p) ? hangerSpots(p.shape, dims.outerH, tiles, clips.length > 0) : [];
  if (clips.length || hangers.length) base = Math.max(base, POCKET_BASE);
  if (multi && p.fields.clips !== false && !clips.length) warnings.push('Für Klammern sind die Karten zu klein – sie liegen nur nebeneinander');
  if ((mount.keyholes || mount.feet) && !p.frame.enabled && !hangers.length) warnings.push('Schlüssellöcher und Standfüße brauchen den Rahmen – ohne Rahmen entfallen sie');
  if (p.frame.enabled && mount.keyholes) {
    keyholes = findKeyholes(outerCS, innerCS, p.shape, dims, fw);
    if (!keyholes.length) warnings.push('Rahmen zu schmal für Schlüssellöcher – Schlüssellöcher entfallen');
    else if (Zf < KEY_MIN_FRAME) { base = q2(base + KEY_MIN_FRAME - Zf); Zf = KEY_MIN_FRAME; }
  }
  if (fw > p.frame.width + 1e-9 && p.frame.enabled) warnings.push(`Rahmen für die Schlüssellöcher ${de(fw)} mm breit (statt ${de(p.frame.width)} mm)`);
  const zW = q2(base - TW - SOLE);

  // Raster
  progress('Höhenraster', 0.05);
  const c = plan.cell;
  const marg = multi ? Math.ceil(5 / c) : 3; // breiter Rand: Glättung und Merkmale stimmen dann auch an den Fugen
  const mx0 = multi ? (plan.box[0] + plan.box[2]) / 2 : 0, my0 = multi ? (plan.box[1] + plan.box[3]) / 2 : 0;
  const nx = Math.ceil((multi ? plan.total.w : dims.innerW) / c) + 1 + 2 * marg, ny = Math.ceil((multi ? plan.total.h : dims.innerH) / c) + 1 + 2 * marg;
  const g = { c, nx, ny, x0: mx0 - ((nx - 1) * c) / 2, y0: my0 - ((ny - 1) * c) / 2 };
  const N = nx * ny;
  const raw = new Float64Array(N);
  const latOf = new Float32Array(N);
  // Höhen aus einem Raster oder einem Stapel: Dort zählt die erste Ebene mit einem gültigen Wert (from: welche)
  const demLayers = !dem ? [] : dem.kind === 'stack' ? dem.layers : [dem];
  const samplers = demLayers.map((l) => makeSampler(l));
  const sample = dem ? makeSampler(dem) : null;
  const from = new Uint8Array(N).fill(255);
  // Höhen, in denen Wald und Häuser stecken: Terrain Tiles und die Flächen, für die auch Mapterhorn nur GLO-30 hat
  const rough = new Uint8Array(N), isTiles = demLayers.map((l) => (l.source || 'terrain-tiles') === 'terrain-tiles');
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i, ll = proj.toLatLon(g.x0 + i * c, g.y0 + j * c), lat = ll[0], lon = nearLon(ll[1], p.center.lon);
    latOf[q] = lat;
    if (dem) raw[q] = NaN;
    for (let k = 0; k < samplers.length; k++) { const v = samplers[k](lat, lon); if (Number.isFinite(v)) { raw[q] = v; from[q] = k; if (isTiles[k] || (demLayers[k].coarse || []).some((f) => inRing(lat, lon, f))) rough[q] = 1; break; } }
  }
  const gaps = fillGaps(raw, nx, ny);
  if (gaps > 0.02 * N) warnings.push(`Für ${Math.round((100 * gaps) / N)} % der Fläche fehlen Höhendaten – dort aus der Umgebung ergänzt`);
  // Höhen unter null: erst einmal 0 m; ob dort Land liegt, zeigt sich, wenn Meer und Gewässer bekannt sind (belowSea)
  let deep = null;
  if (dem && dem.below) for (let q = 0; q < N && !deep; q++) if (raw[q] < -BELOW.M) deep = Float64Array.from(raw);
  for (let q = 0; q < N; q++) raw[q] = Math.max(0, raw[q]);
  const sig = [0, 0.7, 1.6][p.relief.smooth | 0] || 0;
  const smooth = (h) => (sig ? gaussBlur(h, nx, ny, sig) : Float64Array.from(h));
  let elev = smooth(raw);

  // Gewässer in mm
  progress('Gewässer', 0.12);
  const box = [g.x0, g.y0, g.x0 + (nx - 1) * c, g.y0 + (ny - 1) * c];
  const boxCS = G.rect2(box[2] - box[0], box[3] - box[1], mx0, my0);
  const bbLL = plan.bbox; // [s, w, n, e]
  const padLon = (bbLL[3] - bbLL[1]) * 0.15 + 0.01, padLat = (bbLL[2] - bbLL[0]) * 0.15 + 0.01;
  const clipLL = [bbLL[1] - padLon, bbLL[0] - padLat, bbLL[3] + padLon, Math.min(89.9, bbLL[2] + padLat)]; // [w, s, e, n]
  const tol = Math.max(0.02, c * 0.15);
  const projRing = (r) => {
    const out = [];
    for (const [lon, lat] of r) out.push(proj.toMM(lat, lon));
    return simplifyRing(out, tol);
  };
  const ringsMM = (rings) => {
    const out = [];
    for (const r of rings) {
      if (r.length < 3 || !boxesHit(ringBoxLL(r), clipLL)) continue;
      const cr = clipRingLL(r, clipLL);
      if (!cr) continue;
      const m = projRing(cr);
      if (m.length >= 3 && Math.abs(signedArea(m)) > 1e-4) out.push(m);
    }
    return out;
  };
  const minArea = Math.max(0.8, 6 * c * c);
  let seaCS = G.empty2(), seaNote = '', seaOk = !!(p.water.sea && water.source), seaAll = null; // seaAll: samt Stellen, die zu schmal sind
  if (p.water.sea && water.sea) {
    if (water.sea.coast) {
      const ways = [];
      for (const w of water.sea.coast) {
        const pts = w.pts.map(([lon, lat]) => proj.toMM(lat, lon));
        if (pts.length >= 2) ways.push({ nodes: w.nodes || null, coords: pts });
      }
      if (ways.length) {
        const cw = coastWater(ways, box);
        for (const pr of cw.problems.slice(0, 2)) { warnings.push(pr); seaOk = false; }
        const isl = cw.islands.length ? G.poly2(cw.islands, 'NonZero') : G.empty2();
        seaCS = cw.fullBox ? G.diff2(boxCS, isl) : G.diff2(G.poly2(cw.water, 'NonZero'), isl);
      }
    } else if (water.sea.land) {
      const parts = [];
      for (const poly of water.sea.land) {
        const rs = ringsMM(poly);
        if (rs.length) parts.push(G.poly2(rs, 'EvenOdd'));
      }
      seaCS = G.diff2(boxCS, G.union2(parts));
    }
    seaAll = G.inter2(seaCS, boxCS);
    seaCS = G.clean2(G.opened(seaAll, Math.min(0.8, 2 * c)), minArea);
    if (!seaCS.isEmpty()) seaNote = 'Meer';
  }
  const lakes = [];
  if (p.water.lakes) {
    for (const lk of water.lakes || []) {
      const rs = ringsMM(lk.rings);
      if (!rs.length) continue;
      let cs = G.inter2(G.poly2(rs, 'EvenOdd'), boxCS);
      if (cs.isEmpty()) continue;
      cs = G.diff2(cs, seaCS);
      cs = G.clean2(G.opened(cs, Math.min(0.8, 2 * c)), minArea);
      if (cs.isEmpty()) continue;
      lakes.push({ cs, river: !!lk.river, name: lk.name || '', osm: water.source === 'osm' || !!lk.osm });
    }
  }
  let riverCS = G.empty2(), flow = null; // flow: Flüsse mit Strecke seit der Quelle (fluss_modell.js)
  if (p.water.rivers !== 'off' && (water.rivers || []).length) {
    const lines = [], own = water.rivers.filter((rv) => rv.u);
    if (own.length) {
      flow = placeRivers(own.map((rv) => ({ ...rv, pts: rv.pts.map(([lon, lat]) => [nearLon(lon, p.center.lon), lat]) })), { toMM: (lon, lat) => proj.toMM(lat, lon), box, g, elev, scale, free: water.source !== 'osm' });
      if (!seaCS.isEmpty()) {
        const sea = new Uint8Array(N), wetOf = () => { const w = new Uint8Array(N); rasterize(G.offset2(seaAll, 0.75 * c, 'Round', 8).toPolygons(), g, w, 1); rasterize(seaAll.toPolygons(), g, w, 2); return w; };
        rasterize(seaCS.toPolygons(), g, sea, 1);
        reachSea(flow, { sea, wetOf, g, span: p.groundWidth * scale });
      }
      for (const r of flow) r.w = r.u.map((u) => riverWidth(u, p.water.riverWidth, r.k));
    }
    for (const rv of water.rivers) {
      if (rv.u) continue;
      if (!boxesHit(ringBoxLL(rv.pts), clipLL)) continue;
      const pts = simplifyLine(rv.pts.map(([lon, lat]) => proj.toMM(lat, lon)), tol);
      if (pts.length < 2) continue;
      lines.push({ pts, w: Math.max(0.6, p.water.riverWidth * (rv.w || 1)) });
    }
    if (lines.length || (flow && flow.length)) riverCS = G.diff2(G.inter2(G.poly2(strokeContours(lines, flow ? taperContours(flow) : []), 'NonZero'), boxCS), seaCS);
  }

  // Knotenmasken: 1 Meer, 2 Fluss, 3+k See k
  progress('Höhen einebnen', 0.2);
  const label = new Int32Array(N);
  const riverMask = new Uint8Array(N);
  if (!seaCS.isEmpty()) rasterize(seaCS.toPolygons(), g, label, 1);
  lakes.forEach((lk, k) => {
    const tmp = new Uint8Array(N);
    rasterize(lk.cs.toPolygons(), g, tmp, 1);
    lk.nodes = [];
    for (let q = 0; q < N; q++) if (tmp[q] && label[q] !== 1) { label[q] = 3 + k; lk.nodes.push(q); }
  });
  if (!riverCS.isEmpty()) rasterize(riverCS.toPolygons(), g, riverMask, 1);

  const inside = new Uint8Array(N);
  rasterize(innerCS.toPolygons(), g, inside, 1);

  // Landmassen: zusammenhängendes Land (Seen und Flüsse zählen dazu), getrennt durch Meer.
  // Angeklickte – bzw. bei „nur diese Landmasse“ die anderen – werden zu Meer.
  progress('Landmassen', 0.21);
  const landOn = new Uint8Array(N);
  for (let q = 0; q < N; q++) landOn[q] = inside[q] && label[q] !== 1 ? 1 : 0;
  const { comp, list: comps } = components(landOn, nx, ny, false);
  // Liegt eine Landmasse ganz auf der Karte? Dann berührt sie den Kartenrand nicht (Nachbar außerhalb, der kein Meer ist).
  for (const cp of comps) cp.whole = true;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i, id = comp[q];
    if (id < 0 || !comps[id].whole) continue;
    if ((i > 0 && !inside[q - 1] && label[q - 1] !== 1) || (i < nx - 1 && !inside[q + 1] && label[q + 1] !== 1)
      || (j > 0 && !inside[q - nx] && label[q - nx] !== 1) || (j < ny - 1 && !inside[q + nx] && label[q + nx] !== 1)
      || i === 0 || j === 0 || i === nx - 1 || j === ny - 1) comps[id].whole = false;
  }
  const compAt = (pt, far = false) => {
    if (!pt || !Number.isFinite(pt.lat)) return -1;
    const [x, y] = proj.toMM(pt.lat, pt.lon);
    const i = Math.round((x - g.x0) / c), j = Math.round((y - g.y0) / c);
    for (let r = 0; r <= 4; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const v = comp[jj * nx + ii];
      if (v >= 0) return v;
    }
    if (!far) return -1;
    // weiter weg (z. B. Mitte liegt im Meer): nächstes Land
    let best = -1, bd = Infinity;
    for (let q = 0; q < N; q++) {
      if (comp[q] < 0) continue;
      const ii = q % nx, jj = (q - ii) / nx, d = (ii - i) ** 2 + (jj - j) ** 2;
      if (d < bd) { bd = d; best = comp[q]; }
    }
    return best;
  };
  const landSel = p.land || {};
  const drop = new Set();
  let keepId = -1;
  if (landSel.keepOnly) {
    keepId = compAt(landSel.keepOnly, true);
    const extra = new Set((landSel.keep || []).map((s) => compAt(s)));
    // Nur die Landmasse in der Mitte: Inseln, die ganz auf der Karte liegen, bleiben (Wunsch vom 21.12.2026) –
    // weg fällt, was der Kartenrand abschneidet (das Festland gegenüber, angeschnittene Nachbarinseln)
    if (keepId >= 0) for (const cp of comps) if (cp.id !== keepId && !extra.has(cp.id) && !(landSel.keepWhole !== false && cp.whole)) drop.add(cp.id);
  }
  for (const sd of landSel.drop || []) { const id = compAt(sd); if (id >= 0 && id !== keepId) drop.add(id); }
  if (drop.size) {
    const gone = new Uint8Array(N);
    let front = [];
    for (let q = 0; q < N; q++) if (comp[q] >= 0 && drop.has(comp[q])) { label[q] = 1; riverMask[q] = 0; gone[q] = 1; front.push(q); }
    // Auch knapp außerhalb des Kartenrands einebnen (zwei Rasterzellen weit): Die Geländefläche läuft am Rand zum
    // nächsten Knoten außerhalb – bliebe dort das Land stehen (z. B. das Atlasgebirge am Rand der Europakarte),
    // stünde am Kartenrand ein hauchdünner, hoher Grat. Nicht neben Land, das bleibt.
    const kept = (r) => comp[r] >= 0 && !drop.has(comp[r]);
    for (let pass = 0; pass < 2; pass++) {
      const next = [];
      for (const q of front) {
        const i = q % nx, j = (q - i) / nx;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if ((!di && !dj) || ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
          const r = jj * nx + ii;
          if (inside[r] || label[r] === 1) continue;
          if ((ii > 0 && kept(r - 1)) || (ii < nx - 1 && kept(r + 1)) || (jj > 0 && kept(r - nx)) || (jj < ny - 1 && kept(r + nx))) continue;
          label[r] = 1; riverMask[r] = 0; gone[r] = 1; next.push(r);
        }
      }
      front = next;
    }
    for (const lk of lakes) lk.nodes = lk.nodes.filter((q) => label[q] !== 1);
    // Fläche der ausgeblendeten Landmassen (Rasterumriss, etwas größer, damit an der Küste nichts stehen bleibt)
    const F = new Float64Array(N);
    for (let q = 0; q < N; q++) F[q] = gone[q] ? 1 : -1;
    const region = maskRegion(F, g, tol);
    if (!region.isEmpty()) {
      const dropCS = G.offset2(region, 0.6 * c, 'Round', 16);
      seaCS = G.union2([seaCS, G.inter2(dropCS, boxCS)]);
      for (const lk of lakes) lk.cs = G.diff2(lk.cs, dropCS);
      riverCS = G.diff2(riverCS, dropCS);
    }
  }
  if (opts.analyse) {
    // Für die Oberfläche: Umrisse der Landmassen (in Grad) zum Anklicken
    const minN = Math.max(4, Math.round(3 / (c * c)));
    const list = comps.filter((cp) => cp.n >= minN).sort((a, b) => b.n - a.n).slice(0, 150);
    const out = list.map((cp) => {
      let best = -1, bd = Infinity;
      for (let j = cp.j0; j <= cp.j1; j++) for (let i = cp.i0; i <= cp.i1; i++) {
        if (comp[j * nx + i] !== cp.id) continue;
        const d = (i - cp.cx) ** 2 + (j - cp.cy) ** 2;
        if (d < bd) { bd = d; best = j * nx + i; }
      }
      const si = best % nx, sj = (best - si) / nx;
      const [slat, slon] = proj.toLatLon(g.x0 + si * c, g.y0 + sj * c);
      const W = cp.i1 - cp.i0 + 3, H = cp.j1 - cp.j0 + 3;
      const F = new Float64Array(W * H).fill(-1);
      for (let jj = 1; jj < H - 1; jj++) for (let ii = 1; ii < W - 1; ii++) {
        const q = (cp.j0 - 1 + jj) * nx + (cp.i0 - 1 + ii);
        if (comp[q] === cp.id) F[jj * W + ii] = 1;
      }
      const g2 = { nx: W, ny: H, c, x0: g.x0 + (cp.i0 - 1) * c, y0: g.y0 + (cp.j0 - 1) * c };
      const rings = contours(F, g2).map((r) => simplifyRing(r, Math.max(0.35, c))).filter((r) => r.length >= 3)
        .map((r) => r.map(([x, y]) => proj.toLatLon(x, y)));
      return { id: cp.id, area: cp.n * c * c, seed: { lat: slat, lon: slon }, rings, dropped: drop.has(cp.id), whole: !!cp.whole };
    });
    return { analysis: true, comps: out, total: comps.length, dropped: drop.size, centerComp: compAt(p.center, true), keepComp: keepId };
  }

  // Reliefhöhe: Automatik nach dem Gelände im Ausschnitt (relief.js), Regler und feste Überhöhung
  progress('Relief', 0.22);
  const land = new Uint8Array(N);
  let anySea = false;
  for (let q = 0; q < N; q++) {
    if (!inside[q]) continue;
    if (label[q] === 1) anySea = true; else land[q] = 1;
  }
  // Welche Ebenen liefern Höhen für das Land? (Im Meer und außerhalb des Kartenrands zählen sie nicht.)
  const usedLayer = demLayers.map(() => false);
  for (let q = 0; q < N; q++) if (land[q] && from[q] < 255) usedLayer[from[q]] = true;
  const tilesUsed = demLayers.some((l, k) => usedLayer[k] && (l.source || 'terrain-tiles') === 'terrain-tiles');
  if (tilesUsed && dem.outage && dem.outage.length) warnings.push(`Genauere Höhen waren beim Laden nicht erreichbar (${dem.outage.join('; ')}). Dort stecken die gröberen Terrain Tiles – „Daten neu laden“ versucht es noch einmal.`);
  // Land unter dem Meeresspiegel (dem.below, engine.js; ältere Aufträge: nein) – nur, wo sicher ist, was Meer ist
  let level = 0;
  if (deep && seaOk) {
    const sea = Uint8Array.from(label, (v) => (v === 1 ? 1 : 0)), wet = Uint8Array.from(label, (v, q) => (v > 1 || (riverMask[q] && v !== 1) ? 1 : 0));
    const b = belowSea(deep, sea, wet, inside, nx, ny);
    if (b) { raw.set(b.h); elev = smooth(raw); level = b.level; }
  }
  const st = terrainStats(elev, land, g, anySea, level);
  // Flaches Land wird höher, wenn die Höhen den nackten Boden zeigen (dem.flat, engine.js; ältere Aufträge: nein)
  const bumps = dem && dem.flat ? bumpShare(raw, rough, land.map((v, q) => (v && !label[q] && !riverMask[q] ? 1 : 0)), nx, ny) : null;
  const flat = bumps !== null && bumps <= RELIEF.BUMPS ? dem.flat : RELIEF.K_NOISE;
  const rel = autoRelief(st, scale, dims.innerW, { adjust: p.relief.adjust, factor: p.relief.factor, flat, low: dem && dem.low, fine: dem && dem.fine });
  const { lo, hi } = st;
  const k = rel.k, exag = rel.exag, reliefMM = rel.reliefMM;
  if (rel.limit === 'hoch') warnings.push(`Relief auf ${de(reliefMM)} mm begrenzt (Überhöhung dafür ${fmtFactor(exag)})`);
  if (reliefMM < 1.5 && hi > lo + 1) warnings.push(`Das Gelände ist hier fast eben: Relief nur ${de(reliefMM)} mm hoch (Höhen ${fmtFactor(exag)}).`);

  // Aussehen seit 24.12.2026 (dem.look, engine.js; ältere Aufträge: nein): Fels und Schnee nach zonen.js, kleine Bergseen grün
  const look = !!(dem && dem.look >= LOOK);

  // Höhen (mm) je Knoten
  const Z = new Float64Array(N);
  for (let q = 0; q < N; q++) Z[q] = base + LIFT + (elev[q] - lo) * k;
  let zSea = base + (level - Math.min(level, lo)) * k; // Meeresspiegel: so weit über dem tiefsten Land, wie er wirklich liegt
  const lakeInfo = [];
  lakes.forEach((lk) => {
    if (!lk.nodes.length) { lakeInfo.push(null); return; }
    const vals = lk.nodes.map((q) => raw[q]).sort((a, b) => a - b);
    const P10 = vals[Math.floor(0.1 * (vals.length - 1))], P80 = vals[Math.floor(0.8 * (vals.length - 1))];
    // Natural-Earth-Seen sind große, echte Seen: immer eben. OSM: eben, wenn die Höhendaten im See
    // kaum schwanken (sonst z. B. Stausee-Kette oder Fluss am Hang).
    const flat = !lk.river && (!lk.osm || (P80 - P10) * k <= 1.0);
    lk.flat = flat;
    const zl = Math.max(base, base + LIFT + (Math.max(lo, P10) - lo) * k - DW);
    // kleine Bergseen (dem.look, ältere Aufträge: nein): eingetieft in Landfarbe, wie die Flüsse oberhalb des Rahmens
    lk.plain = look && !p.water.smallLakes && zl > (p.frame.enabled ? Zf : base + LIFT + 2) && lk.nodes.length * c * c < LAKE_BLUE;
    lk.z = zl;
    for (const q of lk.nodes) Z[q] = flat ? zl : Math.max(base, Z[q] - DW);
    lakeInfo.push({ flat, level: P10 });
  });
  // Flüsse mit Strecke seit der Quelle: Betten, die zur Mündung hin fallen; blau bis zu einer Höhe, die sich lohnt (fluss_modell.js).
  // Auf großen Karten (Natural Earth) beginnt ein Fluss dort, wo er blau wird; sonst ist er weiter oben eingetieft in Landfarbe.
  let blue = null;
  if (flow) {
    for (let q = 0; q < N; q++) if (label[q] === 1) Z[q] = zSea;
    layBeds(flow, Z, g, { label, inside, base, DW });
    if (p.water.rivers === 'color') {
      blue = blueRivers(flow, p.frame.enabled ? Zf : base + LIFT + 2);
      for (const lk of lakes) if (lk.plain && blue.lines.length && lk.z <= blue.z + 1e-6) lk.plain = false; // in diesen Schichten liegt ohnehin Blau
      // Seen, in die ein blauer Fluss mündet oder durch die er fließt, gehören dazu
      for (const r of blue.lines) for (const q of r.pts) {
        const i = Math.round((q[0] - g.x0) / c), j = Math.round((q[1] - g.y0) / c), l = i < 0 || j < 0 || i >= nx || j >= ny ? 0 : label[j * nx + i];
        if (l > 2 && lakes[l - 3].plain) lakes[l - 3].plain = false;
      }
      if (water.source !== 'osm' && p.slots.water !== p.slots.land) {
        flow = blue.lines;
        riverCS = flow.length ? G.inter2(riverCS, G.poly2(taperContours(flow), 'NonZero')) : G.empty2();
        riverMask.fill(0);
        if (!riverCS.isEmpty()) rasterize(riverCS.toPolygons(), g, riverMask, 1);
      }
    }
  }
  for (let q = 0; q < N; q++) {
    if (label[q] === 1) Z[q] = zSea;
    else if (riverMask[q] && label[q] === 0) Z[q] = Math.max(base, Z[q] - DW);
  }
  if (flow) carveRivers(flow, Z, g, { label, base, DW });

  // Wellen auf großen, ebenen Wasserflächen (wellen.js; dem.look, ältere Aufträge: nein). Z bleibt der ruhige Wasserspiegel –
  // danach richten sich Ufer, Farbgrenzen, Markierung und Strecke –, Zw ist die Oberfläche, die gedruckt wird.
  let Zw = Z, waves = 0;
  if (p.water.waves === true || (p.water.waves !== false && dem && dem.look >= LOOK_WAVES)) {
    const id = Int32Array.from(label, (v) => (v === 1 ? 1 : 0));
    lakes.forEach((lk, i) => { if (lk.flat && !lk.plain) for (const q of lk.nodes) id[q] = 3 + i; });
    const wf = waveField(g, id, inside);
    if (wf) {
      // Wasserspiegel auf eine ganze Schicht legen: Tal, Spiegel und Kamm sind dann je eine Schicht
      const snap = (z) => Math.max(base, q2(z));
      if (wf.on.has(1)) { zSea = snap(zSea); for (let q = 0; q < N; q++) if (label[q] === 1) Z[q] = zSea; }
      lakes.forEach((lk, i) => { if (wf.on.has(3 + i)) for (const q of lk.nodes) Z[q] = snap(Z[q]); });
      Zw = Float64Array.from(Z, (v, q) => v + wf.h[q]);
      waves = wf.on.size;
    }
  }
  let zTop = 0;
  for (let q = 0; q < N; q++) if (inside[q] && Z[q] > zTop) zTop = Z[q];

  // Alle Gewässerflächen (auch ohne eigene Farbe) – die Strecke weicht ihnen nicht aus, Farbzonen schon
  const colorWater = p.slots.water !== p.slots.land;

  // GPX-Strecke: Linie (mit Start und Ziel) in mm
  let trackCS = G.empty2(), gpxStats = null, insert = null;
  const gpxOn = !!(p.gpx && p.gpx.enabled && track && track.segments && track.segments.length);
  if (gpxOn) {
    progress('Strecke', 0.28);
    const asInsert = p.gpx.style === 'insert', ins = p.gpx.insert || {};
    const w = asInsert ? Math.max(EINLAGE.MIN_WIDTH, Math.min(EINLAGE.MAX_WIDTH, +ins.width || 2)) : Math.max(0.8, p.gpx.width || 1.2);
    const lines = [];
    for (const seg of track.segments) {
      let pts = simplifyLine(seg.map(([lon, lat]) => proj.toMM(lat, lon)), Math.min(tol, 0.08));
      if (asInsert && pts.length > 2) pts = smoothPath(pts);
      if (pts.length >= 2) lines.push({ pts, w });
    }
    const cont = strokeContours(lines), strokes = cont.length;
    if (p.gpx.markers && lines.length) {
      const s0 = lines[0].pts[0], sl = lines[lines.length - 1].pts, s1 = sl[sl.length - 1];
      const m = Math.max(3.2, 2.6 * w);
      cont.push(Array.from({ length: 32 }, (_, t) => [s0[0] + (m / 2) * Math.cos((2 * Math.PI * t) / 32), s0[1] + (m / 2) * Math.sin((2 * Math.PI * t) / 32)]));
      cont.push([[s1[0] - m / 2, s1[1] - m / 2], [s1[0] + m / 2, s1[1] - m / 2], [s1[0] + m / 2, s1[1] + m / 2], [s1[0] - m / 2, s1[1] + m / 2]]);
    }
    const all = G.poly2(cont, 'NonZero');
    trackCS = G.inter2(all, G.offset2(innerCS, -0.4, 'Round', 32));
    const outside = lines.length ? 1 - trackCS.area() / Math.max(1e-6, all.area()) : 0;
    if (outside > 0.05) warnings.push(`${Math.round(outside * 100)} % der Strecke liegen außerhalb der Karte – „Ausschnitt an Strecke anpassen“ hilft`);
    gpxStats = trackStats(track, sample);
    if (asInsert) insert = { lines, marks: cont.slice(strokes), w, play: Math.max(0, Math.min(0.6, Number.isFinite(+ins.play) ? +ins.play : 0.2)), rise: q2(Math.min(5, Number.isFinite(+ins.rise) ? +ins.rise : 0.8)), noses: ins.noses !== false };
    if (asInsert) trackCS = G.empty2(); // nichts auf- oder eindrucken: Nut und Streifen entstehen je Karte (einlage.js)
  }

  // Markierung (Herz, Stern, Punkt, Pin) – ebene Plattform auf dem Gelände (siehe MARK_CAP)
  let markCS = G.empty2(), markInfo = null, markZ = null;
  if (p.mark && p.mark.enabled) {
    const at = Number.isFinite(p.mark.lat) ? p.mark : p.center;
    const [mx, my] = proj.toMM(at.lat, at.lon);
    const shape = markerShape(p.mark.shape || 'heart', Math.max(4, p.mark.size || 10));
    markCS = G.inter2(G.translate2(shape, mx, my), G.offset2(innerCS, -0.6, 'Round', 32));
    if (markCS.isEmpty()) warnings.push('Die Markierung liegt außerhalb der Karte');
    else {
      markInfo = { shape: p.mark.shape, lat: at.lat, lon: at.lon };
      // Höhen des Geländes unter der Markierung (mit einer Rasterzelle Rand: Dreiecke reichen von außen herein)
      const mk = new Uint8Array(N);
      rasterize(G.offset2(markCS, 1.5 * c, 'Round', 16).toPolygons(), g, mk, 1);
      let zLo = Infinity, zHi = -Infinity;
      for (let q = 0; q < N; q++) if (mk[q]) { if (Z[q] < zLo) zLo = Z[q]; if (Z[q] > zHi) zHi = Z[q]; }
      if (!Number.isFinite(zHi)) { zLo = base; zHi = zTop; }
      const up = (v) => Math.ceil(v * 5 - 1e-6) / 5;
      markZ = { lo: zLo, hi: zHi, z0: Math.min(up(zHi + MARK_PED), up(zLo + MARK_RISE - MARK_CAP)) }; // z0: Unterkante der Deckschicht
    }
  }

  let waterCS = G.empty2();
  let riverNote = null;
  if (colorWater) {
    // Ebene Gewässer (Meer, ebene Seen): Am Ufer steigt das Raster vom Wasserspiegel zum ersten Landknoten an.
    // Die Wasserfarbe endet 0,3 mm über dem Spiegel – sonst zöge sie sich an steilen Ufern (Fjord, Stausee) die
    // Böschung hinauf und läge in vielen Schichten (jede kostet einen Farbwechsel).
    const LV = new Float64Array(N).fill(NaN);
    for (let q = 0; q < N; q++) if (label[q] === 1) LV[q] = zSea;
    for (const lk of lakes) if (lk.flat) for (const q of lk.nodes) LV[q] = Z[q];
    for (let pass = 0; pass < 2; pass++) {
      const add = [];
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const q = j * nx + i;
        if (!Number.isNaN(LV[q])) continue;
        let best = NaN;
        for (const r of [q - 1, q + 1, q - nx, q + nx, q - nx - 1, q - nx + 1, q + nx - 1, q + nx + 1]) if (!Number.isNaN(LV[r]) && !(best >= LV[r])) best = LV[r];
        if (!Number.isNaN(best)) add.push([q, best]);
      }
      for (const [q, v] of add) LV[q] = v;
    }
    const FL = new Float64Array(N);
    for (let q = 0; q < N; q++) FL[q] = Number.isNaN(LV[q]) ? -1 : LV[q] + 0.3 - Z[q];
    const calm = maskRegion(FL, g, tol);
    const flatCS = G.inter2(G.union2([seaCS, ...lakes.filter((l) => l.flat && !l.plain).map((l) => l.cs)]), calm);
    const list = [flatCS, ...lakes.filter((l) => !l.flat && !l.plain).map((l) => l.cs)];
    if (p.water.rivers === 'colorAll') list.push(riverCS);
    else if (blue) {
      if (blue.lines.length) list.push(water.source === 'osm' ? G.inter2(riverCS, G.poly2(taperContours(blue.lines), 'NonZero')) : riverCS);
      riverNote = { colored: Math.round(100 * blue.colored), more: Math.round((blue.z - (p.frame.enabled ? Zf : base + LIFT + 2)) / 0.2) };
    } else if (p.water.rivers === 'color' && !riverCS.isEmpty()) {
      // Flüsse farbig, soweit sie nicht höher liegen als der Rahmen (dort liegen ohnehin zwei Farben je Schicht);
      // weiter oben bleiben sie eingetieft in Landfarbe – sonst kostet jede Schicht bis zur Quelle einen Farbwechsel
      const zMax = p.frame.enabled ? Zf : base + LIFT + 2;
      const F = new Float64Array(N);
      let high = 0, any = 0;
      for (let q = 0; q < N; q++) { F[q] = zMax - Z[q]; if (riverMask[q] && inside[q] && label[q] === 0) { any++; if (Z[q] > zMax) high++; } }
      if (!high) list.push(riverCS);
      else if (high < any) list.push(G.inter2(riverCS, maskRegion(F, g, tol)));
      if (high) riverNote = { colored: Math.round((100 * (any - high)) / Math.max(1, any)) };
    }
    // nicht am Kartenrand abschneiden (wie bei den Farbzonen): das Gelände endet ohnehin dort
    waterCS = G.union2(list);
  }
  // Farbige Deckschicht (oberste TW mm) der Gewässer. Schneidkörper S = Säulen oberhalb der um TW
  // abgesenkten Oberfläche; Land und Deckschicht teilen sich S – keine deckungsgleichen Flächen,
  // die Splitterkörper erzeugen könnten. (Die Unterseite der Deckschicht liegt SOLE über zW.)
  // Unter Wellen bleibt die Unterseite eben: Die Farbe ist dann 0,4 bis 0,8 mm dick.
  const coats = [];
  if (!waterCS.isEmpty()) coats.push({ key: 'water', name: 'Gewässer', slot: p.slots.water, cs: waterCS });
  const carve = gpxOn && p.gpx.style === 'carve' && !trackCS.isEmpty();
  // Erhabene Auflagen (Vorrang: Markierung > Strecke). Darunter keine farbige Deckschicht und keine
  // Überlappung untereinander – sonst überlappen Teile.
  const overlays = [];
  if (!markCS.isEmpty()) overlays.push({ key: 'mark', name: 'Markierung', slot: p.slots.mark, cs: markCS });
  if (gpxOn && !carve && !trackCS.isEmpty()) overlays.push({ key: 'track', name: 'Strecke', slot: p.gpx.style === 'color' ? p.slots.track : p.slots.land, cs: trackCS, h: RIB });
  let taken = G.empty2();
  for (const O of overlays) { O.cs = G.diff2(O.cs, taken); taken = G.union2([taken, O.cs]); }
  if (!taken.isEmpty()) for (const L of coats) L.cs = G.diff2(L.cs, taken);
  if (carve && !taken.isEmpty()) trackCS = G.diff2(trackCS, taken); // unter der Markierung keine Rinne

  // Fels und Schnee: eine Höhe je Grenze (Klima und Maßstab, relief.js). Mit natürlichen Übergängen folgt der Rand
  // dem Gelände und weicht höchstens „band“ von dieser Höhe ab: Zwei Geländefarben liegen dann nur in
  // (2 × band + SKIN) / 0,2 Schichten nebeneinander. Winzige Flecken und Löcher entfallen (zoneMask).
  // Seit 24.12.2026 (look) rechnet zonen.js: breiteres Band, Zungen entlang der Falllinie, Grenzen einzeln einstellbar.
  const zoneCuts = []; // von oben nach unten: { key, name, slot, cs (Fläche), z0 (Unterkante der Farbe), info }
  const zoneInfo = { rock: null, snow: null, band: 0, natural: !!p.zones.natural, shift: p.zones.shift, clim: null, layers: 0, look: look ? LOOK : 1 };
  let live = null; // Raster für die Sofortvorschau der Oberflächen (ui/vorschau.js)
  const wantRock = !!p.zones.rock && p.slots.rock !== p.slots.land;
  const wantSnow = !!p.zones.snow && p.slots.snow !== p.slots.land;
  if ((wantRock || wantSnow) && st.n && hi > lo + 1) {
    progress('Fels und Schnee', 0.29);
    const wide = plan.groundW > 150000;
    // Vulkane im Ausschnitt (dem.lava, engine.js; ältere Aufträge: nein)
    const vulkane = dem && dem.lava ? lavaNear(plan.bbox) : [];
    const lava = vulkane.length ? (q) => { const i = q % nx, [la, lo] = proj.toLatLon(g.x0 + i * c, g.y0 + ((q - i) / nx) * c); return lavaLine(la, lo, vulkane); } : null;
    const zl = zoneLines(elev, land, g, wide ? (q) => latOf[q] : p.center.lat, c / scale, demCellM(dem, p.center.lat), { rock: wantRock, snow: wantSnow, shift: p.zones.shift, lo, lava, ...(look ? { early: ZONEN.EARLY, cap: northCap(p.center), rockAt: p.zones.rockAt, snowAt: p.zones.snowAt } : {}) });
    zoneInfo.clim = { tree: Math.round(zl.clim.tree), rock: Math.round(zl.clim.rock), snow: Math.round(zl.clim.snow) };
    zoneInfo.auto = { rock: zl.auto.rock != null ? Math.round(zl.auto.rock) : null, snow: zl.auto.snow != null ? Math.round(zl.auto.snow) : null };
    const zOf = (m) => q2(base + LIFT + (m - lo) * k);
    let zr = zl.rock != null ? zOf(zl.rock) : null, zs = zl.snow != null ? zOf(zl.snow) : null;
    if (zr != null && zr >= zTop - 0.2) zr = null;
    if (zs != null && zs >= zTop - 0.2) zs = null;
    // Schnee in der Farbe des Felses hätte keinen Sinn: gleiche Farbe = eine Zone
    if (zr != null && zs != null && p.slots.rock === p.slots.snow) zs = null;
    const minN = Math.max(ZONES.MIN_AREA / (c * c), ZONES.MIN_SHARE * st.n);
    // Zonen auch unter dem Rahmenrand bestimmen (alles außer Meer), sonst bliebe am Rand ein grüner Saum;
    // gezählt wird nur, was auf der Karte liegt
    const landZ = new Uint8Array(N);
    for (let q = 0; q < N; q++) landZ[q] = label[q] !== 1 ? 1 : 0;
    // rockM, snowM: { on (Maske), … }; fieldOf: Feld, dessen Nulllinie die Grenze ist; lowOf: Unterkante der Farbe (mm)
    let rockM = null, snowM = null, fieldOf = null, lowOf = null, layersOf = null;
    if (look) {
      const B = bands(p.zones.blend, reliefMM), F = zoneFeatures(Z, g, landZ, p.center.lat < 0, Math.max(c / scale, demCellM(dem, p.center.lat)));
      const M = pickZones({ F, Z, g, land: landZ, show: land, z: { rock: zr, snow: zs }, B, minN, zTop });
      rockM = M.rock; snowM = M.snow;
      if (rockM) rockM.share = M.share.rock;
      if (snowM) snowM.share = M.share.snow;
      zoneInfo.band = r1(B.rock.down); zoneInfo.blend = p.zones.blend;
      fieldOf = (key) => M[key].f;
      lowOf = (key, z) => q2(z - B[key].down - (B[key].down > 0 ? ZONEN.SKIN : 0));
      layersOf = (key) => mixedLayers({ [key]: M[key] }, Z, land, M.z, B);
      live = { nx, ny, c, x0: g.x0, y0: g.y0, Z: Float32Array.from(Z), land: landZ, show: land, F, lo, hi, k, z0: base + LIFT, zTop, minN, relief: reliefMM, auto: zl.auto, want: { rock: wantRock, snow: wantSnow } };
    } else {
      let band = p.zones.natural ? ZONES.BAND : 0;
      if (zr != null && zs != null) {
        if (zs - zr < 0.6) zr = null; // Felsband zu dünn
        else band = Math.min(band, Math.floor(((zs - zr - ZONES.SKIN) / 2) * 5 + 1e-6) / 5);
      }
      if (band < 0.2) band = 0;
      const off = band ? naturalOffsets(Z, g, band, land, p.center.lat < 0) : { rock: null, snow: null };
      const onMap = (M) => { let n = 0; for (let q = 0; q < N; q++) if (M.on[q] && land[q]) n++; M.n = n; return n; };
      rockM = zr != null ? zoneMask(Z, off.rock, g, landZ, zr, band) : null;
      if (rockM && onMap(rockM) < minN) rockM = null;
      snowM = zs != null ? zoneMask(Z, off.snow, g, landZ, zs, band, rockM ? rockM.on : null) : null;
      if (snowM && onMap(snowM) < minN) snowM = null;
      for (const M of [rockM, snowM]) if (M) M.share = r1((100 * M.n) / st.n);
      if (rockM && snowM) rockM.share = r1(rockM.share - snowM.share);
      zoneInfo.band = band;
      const skin = band ? ZONES.SKIN : 0;
      // Grenze zwischen den Knoten dort, wo Höhe plus Versatz die Grenzhöhe erreicht; Knoten, die die
      // Fleckenregel umgedreht hat, zählen knapp auf ihre neue Seite
      fieldOf = (key, z, M) => {
        const F = new Float64Array(N), o = off[key];
        for (let q = 0; q < N; q++) { const f = Z[q] + (o ? o[q] : 0) - z; F[q] = M.on[q] ? Math.max(f, 0.02) : Math.min(f, -0.02); }
        return F;
      };
      lowOf = (key, z) => q2(z - band - skin);
      layersOf = () => Math.round((2 * band + skin) / 0.2) || 1;
    }
    // von oben nach unten abtrennen: erst Schnee, dann Fels (der Schnee liegt im Fels)
    const addZone = (key, name, M, z, m, slot) => {
      // nicht am Kartenrand abschneiden: Die Fläche reicht unter den Rahmen (das Gelände endet ohnehin am Rand) –
      // deckungsgleiche Wände am Rand ließen hauchdünne Reste der unteren Farbe stehen
      const cs = maskRegion(fieldOf(key, z, M), g, Math.min(0.06, c * 0.2));
      if (!cs.isEmpty()) zoneCuts.push({ key, name: `${name} ab ${fmtInt(Math.round(m / 10) * 10)} m`, slot, cs, z0: lowOf(key, z), info: { m: Math.round(m), z, share: M.share, specks: M.specks, holes: M.holes, layers: layersOf(key) } });
    };
    if (snowM) addZone('snow', 'Schnee', snowM, zs, zl.snow, p.slots.snow);
    if (rockM) addZone('rock', 'Fels', rockM, zr, zl.rock, p.slots.rock);
    // Hinweise, wenn eine gewünschte Zone nicht vorkommt, stehen in meta (die Oberfläche zeigt sie ruhig an)
    zoneInfo.lines = { rock: zl.rock != null ? Math.round(zl.rock) : null, snow: zl.snow != null ? Math.round(zl.snow) : null };
  }

  // Schrift, Schlüssellöcher, Standfüße (nur mit Rahmen, also bei einer einzelnen Karte)
  progress('Rahmen und Schrift', 0.3);
  let textCS = G.empty2(), foot = null;
  const flatBottom = p.shape === 'hex' ? dims.outerW / 2 - 4 : dims.outerW - 4;
  const feetOn = !!mount.feet && p.frame.enabled && p.shape !== 'circle';
  const footW = q2(mount.footWidth || 16);
  const textInfo = {};
  if (mount.feet && p.shape === 'circle') warnings.push('Standfüße gibt es nur für eckige Formen – Kreis bitte aufhängen (Schlüssellöcher)');
  let ringCS = G.empty2();
  if (p.frame.enabled) {
    ringCS = G.diff2(outerCS, innerCS);
    const bottomOpt = feetOn ? { maxLen: flatBottom - 2 * (footW + 5) } : {};
    const tt = [];
    for (const [where, top] of [['top', true], ['bottom', false]]) {
      const r = frameText(p.text[where], top, p, outerCS, innerCS, dims, fw, warnings, top ? {} : bottomOpt);
      if (r) { tt.push(r.cs); textInfo[where] = r1(r.cap); }
    }
    if (tt.length) textCS = G.union2(tt);
    if (feetOn) {
      // wie Stadtkarte seit 2.9.3: Nut = Rahmendicke + 0,6 mm, vordere Wand 1 mm unter der Rahmeninnenkante
      // (das Gelände kann höher sein als der Rahmen)
      const front = Math.min(FOOT.depth, Math.round((fw - FOOT.gap) * 100) / 100);
      const slotW = Math.round((Zf + FOOT.play) * 100) / 100;
      const fp = footProfile({ slotW, tilt: mount.tilt || 12, front });
      foot = { mesh: G.tidy3(G.slab(fp.prof, 0, footW)), front, slotW, width: footW };
    }
  }

  // Rückseite: Quellen und Angaben, eingeprägt in den Sockel
  // Quelle der Höhen: ein Text, { kurz, lang } (mapterhorn.js: kurz auf die Rückseite, lang in Prüfbericht und
  // LIESMICH.txt) oder null (Terrain Tiles). Mit Mapterhorn zählen nur Ebenen, die Höhen für das Land liefern – eine
  // Quelle je Ebene. Aufträge ohne Mapterhorn (bis 3.3, Deutschland) nennen auch Lückenfüller, die nur im Meer liegen.
  const viaMapterhorn = demLayers.length > 1 && demLayers.some((l) => l.source === 'mapterhorn');
  const demCredits = (dem ? (dem.credits || [null]) : []).filter((cr, k) => !viaMapterhorn || usedLayer[k]);
  const demLabel = !dem ? '' : viaMapterhorn ? demLayers.filter((l, k) => usedLayer[k]).map((l) => l.label || 'Terrain Tiles').join(' · ') : dem.label || '';
  const mixed = water.source !== 'osm' && lakes.some((l) => l.osm);
  let backLines = [];
  if (p.back.enabled) {
    const gpxLines = gpxStats && p.gpx.backStats ? statLines(gpxStats, p.gpx.backStats, { name: p.gpx.name, date: p.gpx.date }) : [];
    backLines = [
      ...gpxLines,
      p.name ? `${p.name} · ${fmtCoord(p.center.lat, p.center.lon)}` : fmtCoord(p.center.lat, p.center.lon),
      `Maßstab 1:${fmtInt(plan.ratio)} · ${fmtHeights(exag)}`,
      ...demCredits.filter(Boolean).flatMap((cr) => (cr.kurz ? wrapCredit('Höhen: ' + cr.kurz, /Mapterhorn/.test(cr.kurz) ? 56 : 64) : 'Höhen: ' + cr)),
      ...(demCredits.includes(null) ? TERRAIN_BACK : []),
      ...(water.source && (seaNote || lakes.length || !riverCS.isEmpty()) ? (mixed ? wrapCredit(MIXED_BACK, 64) : wrapCredit(SOURCE_BACK[water.source])) : []),
      p.back.custom || '',
    ].filter((s) => s && s.trim());
  }
  /** Was auf der Rückseite der Karte F steht – neben den Taschen für Klammern und Aufhänger. */
  const backOf = (F) => {
    if (!p.back.enabled && !multi) return null;
    let region = G.offset2(F.cs, -4, 'Round', 32);
    const L = 2 * (dims.outerW + dims.outerH), side = (a, d) => G.translate2(G.rotate2(G.rect2(2 * L, 2 * L, 0, d - L), a - 90), F.x, F.y);
    for (const { a, k: o } of F.near) if (clips.some((q) => (q.i === F.k && q.k === o) || (q.i === o && q.k === F.k))) region = G.inter2(region, side(a, (p.shape === 'hex' || a % 180 ? dims.outerH : dims.outerW) / 2 - KLAMMER.V1 - 2.5));
    const h = hangers.find((q) => q.i === F.k);
    if (h) region = G.inter2(region, side(90, h.y - F.y - KLAMMER.HH / 2 - 3));
    return multi ? backPlan(backLines, region, (hh) => planCS(p.shape, dims, tiles, F.k, hh), warnings) : backText(backLines, region, warnings);
  };

  // -------------------------------------------------------------------------------------------------------------------
  // Karten bauen: Aus dem gemeinsamen Raster wird je Karte ein Fenster zum Körper (eine Karte: das ganze Raster)
  // -------------------------------------------------------------------------------------------------------------------
  const cells = tiles.map((t, i) => {
    if (!multi) return { ...t, k: i, cs: innerCS, win: [1, 1, nx - 2, ny - 2], near2: (cs) => cs };
    const w2 = dims.outerW / 2, h2 = dims.outerH / 2, box = G.rect2(dims.outerW + 2, dims.outerH + 2, t.x, t.y);
    const win = [Math.floor((t.x - w2 - g.x0) / c) - 1, Math.floor((t.y - h2 - g.y0) / c) - 1, Math.ceil((t.x + w2 - g.x0) / c) + 1, Math.ceil((t.y + h2 - g.y0) / c) + 1];
    return { ...t, k: i, cs: G.offset2(cell2(t), -KLAMMER.GAP, 'Miter'), box, win, near2: (cs) => G.inter2(cs, box) };
  });
  const sameBase = p.slots.base === p.slots.frame;
  const dropSlivers = (m) => G.clean3(m, 0.025);
  const simp = (m) => (m ? dropSlivers(G.track(m.simplify(0.004))) : m);
  const topZ = Math.ceil(zTop + 3), prism = (cs) => G.slab(cs, -1, topZ);
  // Was alle Karten brauchen: Bei mehreren gibt jede am Ende den übrigen Speicher des Rechenkerns frei
  const shared = [innerCS, outerCS, seaCS, riverCS, trackCS, markCS, waterCS, textCS, ringCS, foot && foot.mesh, ...lakes.map((l) => l.cs), ...coats.map((L) => L.cs), ...overlays.map((O) => O.cs), ...zoneCuts.map((q) => q.cs), ...cells.flatMap((F) => [F.cs, F.box])];

  /** Eine Karte: { parts (nach Farben zusammengefasst), strip (Strecke zum Einschieben) | null, back } */
  const buildCard = (F, step) => {
    const [i0, j0, i1, j1] = F.win, solid = (H, m, dz, zBot) => heightSolid(H, g, i0 - m, j0 - m, i1 + m, j1 + m, dz, zBot);
    // Strecke zum Einschieben: Grundrisse von Streifen und Nut (einlage.js)
    let ins = insert && { ...insert, cs: insertShapes({ lines: insert.lines, marks: insert.marks, w: insert.w, play: insert.play, noses: insert.noses, inner: F.cs, framed: p.frame.enabled, cut: multi ? KLAMMER.GAP : 0, taken: markCS }) };
    if (ins && !ins.cs) ins = null;

    // Körper: Gelände ab der Sockeloberkante zW
    step('Gelände-Körper', 0.3);
    const T = solid(Zw, 0, 0, zW);
    const TI = G.track(T.intersect(prism(F.cs)));
    let landM = TI;
    let Tdown = null;
    if (coats.length || carve) Tdown = solid(Z, 1, -TW, -2);
    const coatM = coats.map((L, i) => {
      step(L.name, 0.4 + 0.1 * i);
      const cs = ins ? G.diff2(F.near2(L.cs), ins.cs.groove) : F.near2(L.cs);
      if (cs.isEmpty()) return null;
      const S = G.track(prism(cs).subtract(Tdown));
      const m = G.track(TI.intersect(S));
      landM = G.track(landM.subtract(S));
      return m;
    });
    // GPX-Strecke eingetieft (Rinne, Boden in Landfarbe)
    if (carve) {
      step('Strecke eintiefen', 0.56);
      const Sg = G.track(prism(F.near2(trackCS)).subtract(Tdown));
      landM = G.track(landM.subtract(Sg));
      coatM.forEach((m, i) => { if (m) coatM[i] = G.track(m.subtract(Sg)); });
    }
    // Strecke zum Einschieben: Nut mit senkrechten Wänden bis auf den Sockel; der Streifen folgt oben dem Gelände
    if (ins) {
      step('Nut für die Strecke', 0.57);
      landM = G.track(landM.subtract(prism(ins.cs.groove)));
      const m = insertSolid(ins.cs, (dz) => solid(Z, 1, dz, zW), ins.rise, zW, Math.ceil(zTop + ins.rise + 3));
      ins.mesh = G.clean3(G.track(m.simplify(0.004)), 1);
      if (ins.mesh.isEmpty()) ins = null;
      else {
        const b = G.bbox3(ins.mesh);
        ins.mesh = G.translate3(ins.mesh, 0, 0, -zW); // Unterkante auf dem Druckbett
        ins.info = { width: ins.w, play: ins.play, rise: ins.rise, noses: ins.cs.spots, height: r1(b[5] - b[2]), size: [r1(b[3] - b[0]), r1(b[4] - b[1])], pieces: ins.cs.strip.decompose().length, z: zW };
      }
    }
    // Erhabene Auflagen als Band auf dem Gelände; in Landfarbe überlappend vereinigen
    // (nur aufliegende Flächen vereinigen sich unsauber)
    const Tups = new Map(), overM = [];
    let niche = null;
    for (const O of overlays) {
      const ocs = multi ? G.inter2(O.cs, F.cs) : O.cs; // an der Fuge wird auch die Markierung geteilt
      if (ocs.isEmpty()) continue;
      step(O.name, 0.58);
      if (O.key === 'mark') {
        // Gelände, das über die Plattform ragt, weicht (Nische im Hang); darunter der Unterbau in Geländefarbe
        const z0 = markZ.z0, above = G.slab(ocs, z0, topZ);
        if (multi) niche = above;
        landM = G.union3([G.track(landM.subtract(above)), G.slab(ocs, zW + 0.2, z0)]);
        const cap = G.slab(ocs, z0, z0 + MARK_CAP);
        if (O.slot === p.slots.land) landM = G.union3([landM, G.slab(ocs, zW + 0.2, z0 + MARK_CAP)]);
        else overM.push({ O, mesh: cap });
        continue;
      }
      let Tu = Tups.get(O.h);
      if (!Tu) { Tu = solid(Z, 0, O.h, zW + 0.2); Tups.set(O.h, Tu); }
      const A = G.track(Tu.intersect(prism(ocs)));
      if (O.slot === p.slots.land) landM = G.union3([landM, A]);
      else overM.push({ O, mesh: G.track(A.subtract(TI)) });
    }

    // Netz des Geländes vereinfachen – vor dem Abtrennen von Fels und Schnee: simplify() fasst ebene Flächen (Meer,
    // Seen) zusammen und darf dabei Ecken um ein paar Tausendstel verschieben. Getrennt vereinfacht, schöben sich
    // Gelände und Fels an einer geraden Grenze (flache Keile, wo das Gelände die Schnittebene trifft) hauchdünn
    // ineinander. So teilen sich beide Teile exakt dieselbe Schnittfläche.
    // Splitter ohne Volumen fallen weg (0,025 mm³: knapp über der Grenze, ab der die Netzprüfung einen Körper als
    // Splitter meldet).
    step('Netze vereinfachen', 0.6);
    landM = simp(landM);
    // An der Fuge liegt die Kante der Markierung dicht an der der Karte; dort ragte das vereinfachte Gelände bis 0,03 mm hinein
    if (niche) landM = dropSlivers(G.track(landM.subtract(niche)));

    const zoneParts = [];
    if (zoneCuts.length) step('Fels und Schnee', 0.62);
    for (const q of zoneCuts) {
      const cs = F.near2(q.cs);
      if (cs.isEmpty()) continue;
      const cut = G.slab(cs, q.z0, topZ);
      const part = dropSlivers(G.track(landM.intersect(cut)));
      landM = dropSlivers(G.track(landM.subtract(cut)));
      if (part.isEmpty()) continue;
      zoneParts.push({ key: q.key, name: q.name, slot: q.slot, mesh: part });
      zoneInfo[q.key] = q.info;
    }

    // Sockel (innen, 0 … zW) und Rahmen (Ring, 0 … Zf) als Scheibenstapel: ganze Schichteinheiten, deshalb
    // teilen sich die Scheiben ihre Flächen und verschmelzen sauber – bei gleicher Farbe zu einem Teil.
    step('Sockel', 0.7);
    const textM = textCS.isEmpty() ? null : G.slab(textCS, Zf, Zf + TEXT_T);
    const backCS = backOf(F), pockets = pocketsOf(F.k, clips, hangers);
    const stackOf = (wantInner, wantRing) => {
      const zs = new Set([0]);
      if (wantInner) { zs.add(zW); if (backCS) zs.add(BACK_T); for (const z of pocketLevels(pockets)) zs.add(z); if (multi) { zs.add(0.2); zs.add(0.4); } }
      if (wantRing && !ringCS.isEmpty()) { zs.add(Zf); if (keyholes.length) { zs.add(KEYHOLE.entry); zs.add(KEYHOLE.channel); } }
      const levels = [...new Set([...zs].map(q2))].sort((a, b) => a - b);
      const entry = keyholes.length ? G.union2(keyholes.map((kh) => keyholeProfile('entry', kh.x, kh.y))) : null;
      const chan = keyholes.length ? G.union2(keyholes.map((kh) => keyholeProfile('channel', kh.x, kh.y))) : null;
      const stack = [];
      for (let i = 0; i + 1 < levels.length; i++) {
        const z0 = levels[i], z1 = levels[i + 1], zm = (z0 + z1) / 2;
        const list = [];
        if (wantInner && zm < zW) {
          let cs = multi && zm < 0.4 ? G.offset2(F.cs, -BEVEL[zm < 0.2 ? 0 : 1], 'Miter') : F.cs;
          if (backCS && zm < BACK_T) cs = G.diff2(cs, backCS);
          const hole = pocketsAt(pockets, zm);
          list.push(hole ? G.diff2(cs, hole) : cs);
        }
        if (wantRing && !ringCS.isEmpty() && zm < Zf) list.push(!keyholes.length || zm > KEYHOLE.channel ? ringCS : G.diff2(ringCS, zm < KEYHOLE.entry ? entry : chan));
        if (list.length) stack.push([z0, z1, G.union2(list)]);
      }
      return stack.length ? G.stack3(stack) : G.empty3();
    };

    // Netze der Gewässer aufräumen (Gelände, Fels und Schnee: oben, vor dem Abtrennen)
    step('Netze vereinfachen', 0.8);
    const parts = [];
    if (sameBase) {
      const m = stackOf(true, true);
      if (!m.isEmpty()) parts.push({ key: p.frame.enabled ? 'frame' : 'base', name: p.frame.enabled ? 'Sockel und Rahmen' : 'Sockel', slot: p.slots.base, mesh: m });
    } else {
      parts.push({ key: 'base', name: 'Sockel', slot: p.slots.base, mesh: stackOf(true, false) });
      const fm = stackOf(false, true);
      if (!fm.isEmpty()) parts.push({ key: 'frame', name: 'Rahmen', slot: p.slots.frame, mesh: fm });
    }
    parts.push({ key: 'land', name: 'Gelände', slot: p.slots.land, mesh: landM });
    for (const Zp of zoneParts) if (Zp.mesh && !Zp.mesh.isEmpty()) parts.push(Zp);
    coats.forEach((L, i) => { const m = coatM[i] && !coatM[i].isEmpty() ? simp(coatM[i]) : null; if (m) parts.push({ key: L.key, name: L.name, slot: L.slot, mesh: m }); });
    for (const { O, mesh } of overM) if (mesh && !mesh.isEmpty()) parts.push({ key: O.key, name: O.name, slot: O.slot, mesh });
    if (textM && !textM.isEmpty()) parts.push({ key: 'text', name: 'Schrift', slot: p.slots.text, mesh: textM });
    for (const q of parts) if (!(q.slot >= 1 && q.slot <= p.filaments.length)) q.slot = 1;
    // gleiche Farbe: Teile zusammenfassen (weniger Teile in Bambu Studio). Die Teile einer Farbe berühren sich
    // höchstens an Kanten (Schnee liegt nicht am Rahmen, Schrift nicht am Wasser) – zusammensetzen genügt;
    // nur Land mit Land (erhabene Strecke in Landfarbe) ist oben schon vereinigt.
    const bySlot = new Map();
    for (const q of parts) {
      const s = bySlot.get(q.slot);
      if (s) { s.list.push(q.mesh); s.name += ' + ' + q.name; s.key += '+' + q.key; }
      else bySlot.set(q.slot, { key: q.key, name: q.name, slot: q.slot, list: [q.mesh] });
    }
    const out = [];
    for (const s of bySlot.values()) {
      const mesh = s.list.length === 1 ? s.list[0] : dropSlivers(G.union3(s.list));
      out.push({ key: s.key, name: s.name, slot: s.slot, mesh });
    }
    let strip = null;
    if (ins) {
      const slot = p.slots.track >= 1 && p.slots.track <= p.filaments.length ? p.slots.track : 1;
      strip = { key: 'track', name: 'Strecke zum Einschieben', slot, mesh: ins.mesh, info: ins.info };
    }
    return { F, parts: out, strip, back: !!backCS };
  };

  const cards = [], kept = [];
  cells.forEach((F, i) => {
    const step = multi ? (text, f) => progress(`Karte ${F.id}: ${text}`, 0.3 + (0.6 * (i + (f - 0.3) / 0.6)) / cells.length) : progress;
    const card = buildCard(F, step);
    cards.push(card);
    if (!multi) return;
    kept.push(...card.parts.map((q) => q.mesh), ...(card.strip ? [card.strip.mesh] : []));
    G.freeAll([...shared, ...kept].filter(Boolean));
  });
  const strips = cards.filter((q) => q.strip);
  if (insert && !strips.length) warnings.push('Die Strecke liegt außerhalb der Karte – ohne Nut und Streifen');
  zoneInfo.layers = (zoneInfo.rock ? zoneInfo.rock.layers : 0) + (zoneInfo.snow ? zoneInfo.snow.layers : 0);
  const markTop = markZ && markInfo ? markZ.z0 + MARK_CAP : 0;
  if (markTop) { markInfo.top = r1(markTop); markInfo.rise = r1(markTop - markZ.lo); markInfo.cut = r1(Math.max(0, markZ.hi - markZ.z0)); }

  // Netze als Zahlenfelder (für Schichten, Vorschau und Export; export.js der Stadtkarte nimmt sie aus _meshes)
  const meshes = new Map();
  const arraysOf = (mesh) => {
    let a = meshes.get(mesh);
    if (!a) { a = G.meshArrays(mesh); a.flipped = fixDegenerates(a.positions, a.indices); meshes.set(mesh, a); }
    return a;
  };

  // Platten wie in der Stadtkarte: Platte 1 die Karte (mehrere: je Karte eine), dann Standfüße, Strecke, Klammern und Aufhänger
  progress('Platte belegen', 0.9);
  const title = (p.name || 'Topografie').trim() || 'Topografie';
  const objShape = p.shape === 'circle' || p.shape === 'hex' ? p.shape : 'rect';
  const plates = cards.map(({ F, parts }) => ({ name: multi ? `Topografie ${F.id}` : 'Topografie', objects: [{ name: multi ? `Topografie ${title} ${F.id}` : `Topografie ${title}`, shape: objShape, parts }] }));
  const nMaps = plates.length;
  if (foot) {
    const feetParts = ['Standfuß 1', 'Standfuß 2'].map((nm) => ({ key: 'foot', name: nm, slot: p.slots.feet || p.slots.frame, mesh: foot.mesh, ranges: [[0, footW]] }));
    plates.push({ name: 'Standfüße', objects: feetParts.map((f) => ({ name: f.name, parts: [f] })) });
  }
  // Strecke zum Einschieben: eigene Platte, einfarbig
  for (const { F, strip } of strips) plates.push({ name: multi ? `Strecke ${F.id}` : 'Strecke', objects: [{ name: multi ? `Strecke ${F.id}` : 'Strecke', parts: [strip] }] });
  // Klammern und Aufhänger: eigene Platte, PLA Basic – auf jeder Karte dieselben Teile
  const small = { clip: null, hanger: null };
  if (clips.length || hangers.length) {
    const play = cleanPlay(p.fields.play), basic = p.filaments.findIndex((f) => f.kind === 'PLA') + 1;
    const slot = p.slots.clip >= 1 && p.slots.clip <= p.filaments.length ? p.slots.clip : basic || 1, objects = [];
    if (clips.length) { small.clip = clipSolid(play); objects.push({ name: clips.length === 1 ? 'Klammer' : `${clips.length} Klammern`, parts: [{ key: 'clip', name: 'Klammern', slot, mesh: rowOf(small.clip, clips.length, 5) }] }); }
    if (hangers.length) { small.hanger = hangerSolid(play); objects.push({ name: hangers.length === 1 ? 'Aufhänger' : `${hangers.length} Aufhänger`, parts: [{ key: 'hanger', name: 'Aufhänger', slot, mesh: rowOf(small.hanger, hangers.length, 2) }] }); }
    plates.push({ name: [clips.length && 'Klammern', hangers.length && 'Aufhänger'].filter(Boolean).join(' und '), objects });
  }
  const colors = p.filaments.map((f) => f.color);
  const flush = flushMatrix(colors);
  for (const pl of plates) {
    const ps = pl.objects.flatMap((o) => o.parts);
    for (const o of pl.objects) {
      const bs = o.parts.map((q) => G.bbox3(q.mesh));
      o.bbox = [0, 1, 2].map((i) => Math.min(...bs.map((b) => b[i]))).concat([3, 4, 5].map((i) => Math.max(...bs.map((b) => b[i]))));
    }
    const height = Math.max(...pl.objects.map((o) => o.bbox[5] - o.bbox[2]));
    // Filamente je Schicht: Standfüße aus ihren Höhenbereichen, das Gelände aus den Dreiecken (Wasser, Fels und
    // Schnee liegen als Schalen und Kappen auf vielen Höhen)
    let lf;
    if (ps.every((q) => q.ranges)) lf = layerFilaments(ps);
    else {
      lf = Array.from({ length: Math.ceil(height / 0.2 - 1e-6) }, () => new Set());
      for (const q of ps) markLayers(arraysOf(q.mesh), q.slot, lf);
    }
    const sw = swapEstimate(lf, flush, colors.length);
    const multiColor = sw.maxColorsInLayer > 1;
    const used = new Set(ps.map((q) => q.slot));
    const tOpts = { prime: primeVolume(p.filaments), nUsed: used.size, height, maxColors: sw.maxColorsInLayer,
      density: plateDensity(p.filaments, Object.fromEntries([...used].map((s) => [s, 1]))) };
    pl.layers = lf.map((s) => [...s]);
    pl.swaps = sw;
    pl.towerRib = multiColor ? towerEstimate(sw.perLayer, tOpts) : null;
    pl.towerNarrow = multiColor ? towerEstimate(sw.perLayer, { ...tOpts, narrow: TOWER.narrow }) : null;
    pl.tower = pl.towerRib;
    pl.primeTower = multiColor;
    layoutPlate(pl, warnings);
  }
  if (plates.some((pl) => pl.primeTower && pl.tower.narrow)) {
    for (const pl of plates) if (pl.primeTower && !pl.tower.narrow) layoutPlate(pl, warnings, true);
  }
  // die Karte mit den meisten Farbwechseln
  const most = plates.slice(0, nMaps).reduce((a, b) => (b.swaps.swaps > a.swaps.swaps ? b : a)), sw0 = most.swaps;
  // Mit den natürlichen Übergängen (look) sind im Gebirge 50 bis 70 Wechsel normal – gewarnt wird erst darüber
  if (sw0.swaps > (look ? 75 : 60)) {
    // Ursachen messen statt raten: In wie vielen Schichten oberhalb von Rahmen und Schrift liegt Wasserfarbe?
    // (Dort lägen sonst nur die Geländefarben – jede Schicht mit Wasserfarbe kostet einen Wechsel mehr.)
    const lay = most.layers || [];
    const i0 = Math.round((p.frame.enabled ? Zf + (textCS.isEmpty() ? 0 : TEXT_T) : base + LIFT + 2) / 0.2);
    const waterOwn = ![p.slots.land, p.slots.rock, p.slots.snow].includes(p.slots.water);
    const nWater = colorWater && waterOwn && !waterCS.isEmpty() ? lay.reduce((n, sl, i) => n + (i >= i0 && sl.includes(p.slots.water) ? 1 : 0), 0) : 0;
    const why = [], tips = [];
    if (cards.some((q) => q.parts.some((o) => /track/.test(o.key))) && p.gpx.style === 'color' && p.slots.track !== p.slots.land) { why.push('die farbige Strecke'); tips.push('Strecke eingetieft oder in Landfarbe'); }
    if (p.water.rivers === 'colorAll' && !riverCS.isEmpty() && colorWater) { why.push('Flüsse bis zur Quelle farbig'); tips.push(flow ? 'Flüsse nicht bis zur Quelle farbig' : 'Flüsse nur bis zur Rahmenhöhe farbig'); }
    else if (nWater >= 8) {
      const river = riverNote && riverNote.more >= nWater; // so weit gehen schon die Flüsse nach oben
      why.push(`${river ? 'Flüsse' : 'Seen'} in vielen Höhen (Wasserfarbe in ${nWater} Schichten über dem Rahmen)`); tips.push(river ? 'Flüsse eingetieft' : 'Seen aus');
    }
    if (zoneInfo.band > 0 && zoneInfo.layers > 2) { why.push('natürliche Übergänge'); tips.push(look ? 'Übergang weniger verzahnt' : 'Übergänge „gerade“'); }
    tips.push('Relief flacher');
    warnings.push(`${multi ? `${most.name}: ` : ''}${sw0.swaps} Farbwechsel (${look ? 'laut Slicer je rund 2½ Minuten' : `je etwa ${SWAP_SECONDS} s`} und etwas Spülmaterial)${why.length ? ` – vor allem durch ${why.join(', ')}` : ''}. Weniger Wechsel: ${tips.join(', ')}.`);
  }

  // Zusammenbau für die Vorschau (Produkt): die Karten, wie sie sind, Klammern und Aufhänger in ihren Taschen
  const assembled = cards.flatMap((q) => q.parts.map((o) => ({ ...o, offset: [0, 0, 0] })));
  for (const { strip } of strips) assembled.push({ key: strip.key, name: strip.name, slot: strip.slot, mesh: strip.mesh, offset: [0, 0, strip.info.z] });
  const smallSlot = clips.length || hangers.length ? plates[plates.length - 1].objects[0].parts[0].slot : 1, turned = new Map();
  for (const q of clips) {
    const a = ((q.a % 180) + 180) % 180;
    if (!turned.has(a)) turned.set(a, a ? G.rotate3(small.clip, 0, 0, a) : small.clip);
    assembled.push({ key: 'clip', name: 'Klammer', slot: smallSlot, mesh: turned.get(a), offset: [q.x, q.y, KLAMMER.REST] });
  }
  for (const q of hangers) assembled.push({ key: 'hanger', name: 'Aufhänger', slot: smallSlot, mesh: small.hanger, offset: [q.x, q.y, KLAMMER.REST] });

  const credits = [];
  for (const cr of demCredits.filter(Boolean)) credits.push('Höhendaten: ' + (cr.lang || cr));
  if (demCredits.includes(null)) credits.push('Höhendaten: ' + tilesCredit(plan.bbox, (demLayers.find((l) => (l.source || 'terrain-tiles') === 'terrain-tiles') || {}).z));
  if (water.source && (seaNote || lakes.length || !riverCS.isEmpty())) credits.push(SOURCE_CREDIT[water.source]);
  if (mixed) credits.push(SOURCE_CREDIT.osm.replace('Gewässer', 'Große Seen'));
  const licenses = licenseLine(credits); // Adressen der Lizenztexte
  if (licenses) credits.push(licenses);

  // Strecke zum Einschieben: ein Streifen je Karte, die Angaben gelten für alle zusammen
  const insertInfo = !strips.length ? null : strips.map((q) => q.strip.info).reduce((a, b) => ({ ...a, noses: a.noses + b.noses, height: Math.max(a.height, b.height), size: [Math.max(a.size[0], b.size[0]), Math.max(a.size[1], b.size[1])], pieces: a.pieces + b.pieces }));
  const hasBack = cards.every((q) => q.back);
  const vol = cards.reduce((s, q) => s + q.parts.reduce((s2, o) => s2 + G.vol3(o.mesh), 0), 0);
  const meta = {
    version: VERSION, ratio: plan.ratio, scale, groundW: plan.groundW, groundH: plan.groundH,
    dims: { outerW: r1(dims.outerW), outerH: r1(dims.outerH), innerW: r1(dims.innerW), innerH: r1(dims.innerH) },
    // Relief: Überhöhung, Höhe, Regel der Automatik und was sie begrenzt hat
    exaggeration: exag, reliefMM, lo, hi, zTop, base, seaLevel: anySea ? level : null,
    relief: { auto: rel.auto, rule: rel.rule, limit: rel.limit, flat, bumps: bumps === null ? null : Math.round(1000 * bumps) / 10, target: r1(rel.target), real: r1(rel.real), adjust: p.relief.adjust, fixed: p.relief.factor > 0, slope: st.slopeQ ? r1(k * st.slopeQ) : 0 },
    heights: { base, sole: zW, frame: p.frame.enabled ? Zf : 0, top: r1(Math.max(zTop, markTop)) }, frameW: fw,
    cell: c, nodes: N, source: water.source || null, demZoom: dem && dem.z != null ? dem.z : null,
    demSource: dem ? dem.source || 'terrain-tiles' : null, demLabel, demCredits, outage: tilesUsed && dem.outage && dem.outage.length ? dem.outage : null,
    lakes: lakes.length, flatLakes: lakeInfo.filter((x) => x && x.flat).length, plainLakes: colorWater ? lakes.filter((l) => l.plain).length : 0, sea: !seaCS.isEmpty(), rivers: !riverCS.isEmpty(), riverColor: riverNote, waves,
    waterArea: waterCS.isEmpty() ? 0 : G.inter2(waterCS, innerCS).area(),
    zones: zoneInfo, land: { total: comps.length, dropped: drop.size }, mark: markInfo, gpx: gpxStats, gpxStyle: gpxOn ? p.gpx.style : null, insert: insertInfo,
    keyholes: keyholes.length, text: textInfo, back: hasBack ? backLines : [], frameZ: p.frame.enabled ? Zf : 0,
    stand: foot ? 'feet' : null, feet: foot ? { front: foot.front, slotW: foot.slotW, width: foot.width } : null,
    // mehrere Karten: Buchstaben und Lage, Maße zusammen; Klammern; Aufhänger mit der Lage der Schrauben (mm)
    maps: nMaps, fields: multi ? { list: tiles.map((t) => ({ id: t.id, at: t.at, x: r1(t.x), y: r1(t.y) })), w: r1(plan.total.w), h: r1(plan.total.h), groundW: plan.total.groundW, groundH: plan.total.groundH, seams: [...new Set(clips.map((q) => `${tiles[q.i].id}${tiles[q.k].id}`))] } : null,
    clips: clips.length, hangers: hangers.map((q) => ({ id: tiles[q.i].id, x: r1(q.x), y: r1(q.y + SCREW_Y) })),
    volume: vol, credits, credit: credits.join(' · ') || null, ms: Date.now() - t0,
  };
  const result = { plates, assembled, meta, warnings, params: p, plan: { bbox: plan.bbox, ratio: plan.ratio }, live };
  // Netze vorab eintragen (export.js, meshesOf): spart die zweite Umrechnung der großen Geländenetze
  for (const pl of plates) for (const o of pl.objects) for (const q of o.parts) q.arrays = arraysOf(q.mesh);
  for (const a of assembled) a.arrays = arraysOf(a.mesh);
  result._meshes = meshes;
  return result;
}

function markLayers(a, slot, layers) {
  const P = a.positions, I = a.indices, n = layers.length;
  const seen = new Uint8Array(n);
  for (let t = 0; t < I.length; t += 3) {
    const z0 = Math.min(P[I[t] * 3 + 2], P[I[t + 1] * 3 + 2], P[I[t + 2] * 3 + 2]);
    const z1 = Math.max(P[I[t] * 3 + 2], P[I[t + 1] * 3 + 2], P[I[t + 2] * 3 + 2]);
    const l0 = Math.max(0, Math.floor(z0 / 0.2 + 1e-6)), l1 = Math.min(n - 1, Math.ceil(z1 / 0.2 - 1e-6) - 1);
    for (let l = l0; l <= l1; l++) seen[l] = 1;
  }
  // Außenwände reichen bei festen Teilen von unten bis oben; Wasser liegt als dünne Schicht
  // auf vielen Höhen – gezählt werden nur Schichten, in denen Dreiecke liegen.
  for (let l = 0; l < n; l++) if (seen[l]) layers[l].add(slot);
}

export { RELIEF, ZONES };
