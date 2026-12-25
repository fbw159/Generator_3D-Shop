// proj.js – Einstellungen, Projektion und Maße der Topografie ohne Geometriekern (für Kartenanzeige,
// Datenabruf, beide Oberflächen und den Rechenprozess).
// Grundlage: Topografie-Generator 4.0 von Lennart (github.com/lennartbrokate-hue/Topographie-Generator-).
//
// Projektion: flächentreue Azimutalprojektion nach Lambert (Kugel), Mitte = Kartenmitte.
// Sie bleibt von 1 km bis zu ganzen Kontinenten unverzerrt genug: Bei einer 4.000-km-Karte
// von Europa weichen Maßstab und Winkel am Rand nur wenige Prozent ab (Web-Mercator: über 50 %).
// Modellkoordinaten in mm, (0, 0) = Kartenmitte, y zeigt nach Norden.
import { shapeDims, shapePoints } from '../../../stadtkarte/src/core/shapes.js';
import { cleanFields, layoutFields, fieldsBox, freeSpots, fieldPos } from './felder.js';

// Der Generator 3D-Shop hat eine Versionsnummer für alle Generatoren und beide Fassungen
// (auch in package.json, kunde/auftrag.js und stadtkarte/src/core/model.js – build.mjs prüft das).
export const VERSION = '3.13';
export const R_EARTH = 6371008.8;
const D2R = Math.PI / 180;

export { shapeDims, shapePoints };

export function makeProjection(lat0, lon0, scale) {
  const p1 = lat0 * D2R, s1 = Math.sin(p1), c1 = Math.cos(p1);
  return {
    lat0, lon0, scale,
    /** Grad -> Meter (Bodenmaß) */
    toM(lat, lon) {
      const p = lat * D2R, dl = (lon - lon0) * D2R;
      const sp = Math.sin(p), cp = Math.cos(p), cl = Math.cos(dl);
      const k = Math.sqrt(2 / Math.max(1e-12, 1 + s1 * sp + c1 * cp * cl));
      return [R_EARTH * k * cp * Math.sin(dl), R_EARTH * k * (c1 * sp - s1 * cp * cl)];
    },
    toMM(lat, lon) {
      const [x, y] = this.toM(lat, lon);
      return [x * scale, y * scale];
    },
    /** Meter -> Grad */
    fromM(x, y) {
      const rho = Math.hypot(x, y);
      if (rho < 1e-9) return [lat0, lon0];
      const c = 2 * Math.asin(Math.min(1, rho / (2 * R_EARTH)));
      const sc = Math.sin(c), cc = Math.cos(c);
      const lat = Math.asin(Math.max(-1, Math.min(1, cc * s1 + (y * sc * c1) / rho))) / D2R;
      let lon = lon0 + Math.atan2(x * sc, rho * c1 * cc - y * s1 * sc) / D2R;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      return [lat, lon];
    },
    toLatLon(u, v) {
      return this.fromM(u / scale, v / scale);
    },
  };
}

export function fmtFactor(f) {
  if (Math.abs(f - 1) < 0.005) return 'maßstabsgetreu';
  const s = f < 10 ? String(Math.round(f * 100) / 100).replace('.', ',') : String(Math.round(f));
  return `${s}-fach`;
}

/** „Höhen maßstabsgetreu“, „Höhen 1,3-fach überhöht“ oder – unter 1 – „Höhen 0,85-fach (gestaucht)“. */
export function fmtHeights(f) {
  if (Math.abs(f - 1) < 0.01) return 'Höhen maßstabsgetreu';
  return f > 1 ? `Höhen ${fmtFactor(f)} überhöht` : `Höhen ${fmtFactor(f)} (gestaucht)`;
}

/** Punkte eines Umrisses verdichten (für die Umrechnung in Grad, damit Kanten gebogen erscheinen). */
export function densify(pts, n = 24) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

// Standardpalette des 3D-Druckservice (Wissensspeicher Dokument 08, Bambu PLA Matte) – wie in der Stadtkarte
export const FIL = {
  weiss: { color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' },
  marine: { color: '#0078BF', label: 'Marineblau', kind: 'PLA-Matte' },
  gruen: { color: '#61C680', label: 'Grün', kind: 'PLA-Matte' },
  grau: { color: '#9B9EA0', label: 'Grau', kind: 'PLA-Matte' },
  rot: { color: '#DE4343', label: 'Rot', kind: 'PLA-Matte' },
  // PLA Basic: für die Strecke zum Einschieben – sie klemmt und biegt sich (Dokument 08: „Basic für Teile, die federn“)
  rotbasic: { color: '#C12E1F', label: 'Rot', kind: 'PLA' },
  // ebenso für Klammern und Aufhänger auf der Rückseite (klammer.js)
  jadeweiss: { color: '#FFFFFF', label: 'Jadeweiß', kind: 'PLA' },
  schwarz: { color: '#000000', label: 'Schwarz', kind: 'PLA-Matte' },
  beige: { color: '#E8DBB7', label: 'Beige', kind: 'PLA-Matte' },
  braun: { color: '#AE835B', label: 'Braun', kind: 'PLA-Matte' },
  eisblau: { color: '#A3D8E1', label: 'Eisblau', kind: 'PLA-Matte' },
};
const fil = (...ids) => ids.map((id) => ({ ...FIL[id] }));

export const DEFAULTS = {
  name: 'Zugspitze',
  // Name und Überschrift folgen dem gewählten Ort, bis sie von Hand geändert werden (wie Stadtkarte)
  nameManual: false,
  center: { lat: 47.42, lon: 10.99 },
  groundWidth: 40000, // m, Breite des Geländes (Innenmaß) in der Natur
  shape: 'square',
  width: 200,
  height: 150,
  // Relief: Automatik nach dem Gelände (relief.js). adjust: Regler −50 … +50 %. factor > 0: feste Überhöhung.
  // base: Sockel bis zum Meeresspiegel (mm). smooth: 0 aus, 1 leicht, 2 stark.
  relief: { adjust: 0, factor: 0, base: 2.0, smooth: 1, official: true },
  // Höhenfarben: Fels (grau) und Schnee (weiß) nach Klima; shift: Regler −50 … +50 % (mehr = Grenzen tiefer).
  // natural: Grenzen folgen dem Gelände (Schattenhänge, Mulden, Steilhänge) statt einer Höhenlinie.
  // Seit 24.12.2026 (zonen.js, dem.look) gelten statt natural: blend – Übergang 0 (gerade) … 50 (Standard) … 100 (stark
  // verzahnt); rockAt, snowAt – von Hand gesetzte Grenzen in m (null: Automatik, verschoben um shift).
  zones: { rock: true, snow: true, shift: 0, natural: true, blend: 50, rockAt: null, snowAt: null },
  // rivers: color (von der Mündung aus farbig, so weit es sich lohnt – jede Schicht mit Wasserfarbe kostet einen Farbwechsel;
  // fluss_modell.js; ältere Aufträge: bis zur Rahmenhöhe) | colorAll (überall farbig) | carve (nur eingetieft) | off
  // riverWidth: mittlere Breite (mm), an der Quelle 0,6-mal, an der Mündung großer Flüsse 1,2-mal so breit
  // smallLakes: auch kleine Seen oberhalb des Rahmens blau (seit 24.12.2026 sonst eingetieft in Landfarbe)
  // waves: Wellen auf großen Wasserflächen (wellen.js); null: ja, außer bei Aufträgen von früher (dem.look)
  water: { sea: true, lakes: true, rivers: 'color', riverWidth: 1.0, streams: false, smallLakes: false, waves: null },
  frame: { enabled: true, width: 12, height: 4.0 },
  text: { top: 'ZUGSPITZE', bottom: '', font: 'fira-xb', cap: 0, topManual: false },
  back: { enabled: true, custom: '' },
  // Landmassen (Inseln): drop = angeklickte ausblenden; keepOnly = nur diese Landmasse (und alle, die ganz
  // auf der Karte liegen, wenn keepWhole) – der Rest wird Meer
  land: { drop: [], keepOnly: null, keep: [], keepWhole: true },
  mark: { enabled: false, shape: 'heart', size: 10, lat: null, lon: null },
  detail: 'auto',
  // Strecke aus einer GPX-Datei: style insert (Nut im Relief, Strecke als eigener Streifen zum Einschieben – einlage.js) |
  // color (aufgedruckt in eigener Farbe, Standard Rot) | relief (erhaben in Landfarbe) | carve (eingetieft).
  // insert: Breite, Höhe über dem Gelände, Spiel je Seite (mm), Klemmnasen
  gpx: { enabled: false, style: 'insert', width: 1.2, markers: true, name: '', date: '', insert: { width: 2.0, rise: 0.8, play: 0.2, noses: true }, backStats: { dist: true, elev: true, time: true, date: true } },
  // hanger: ohne Rahmen – Aufhänger zum Einklicken auf der Rückseite (klammer.js)
  mount: { keyholes: false, feet: false, tilt: 12, footWidth: 16, hanger: false },
  // Mehrere Karten nebeneinander (felder.js), immer ohne Rahmen. list: Felder [i, j], das erste [0, 0]; leer: eine Karte.
  // clips: hinten mit Klammern verbinden; play: Spiel je Seite von Klammern und Aufhängern (mm)
  fields: { list: [], clips: true, play: 0.2 },
  // Farben: 'auto' = Standard (unten), mit farbiger Strecke Rot statt Grau, ohne Fels drei Farben.
  // 'manual' = filaments und slots gelten so, wie sie sind (interne Fassung, Schritt Farben).
  palette: 'auto',
  filaments: fil('weiss', 'marine', 'grau', 'gruen'),
  slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, rock: 3, track: 3, land: 4 },
};

/**
 * Farben für die Einstellungen p (verändert p): Rahmen, Sockel und Schnee weiß, Gewässer, Schrift und Markierung
 * marineblau, Land grün, Fels grau. Höchstens vier Farben je Platte (ein AMS): Eine aufgedruckte Strecke ist rot und
 * nimmt den Platz von Grau – das Felsband entfällt dann. Die Strecke zum Einschieben liegt auf einer eigenen Platte und
 * bekommt ihr Rot als weiteres Filament.
 */
export function applyPalette(p) {
  if (p.palette === 'manual') {
    // eigene Farben: Klammern und Aufhänger brauchen trotzdem PLA Basic – fehlt es, kommt Jadeweiß dazu
    const ok = p.filaments[(p.slots.clip || 0) - 1];
    if (hasSmallParts(p) && !(ok && ok.kind === 'PLA')) {
      let k = p.filaments.findIndex((f) => f.kind === 'PLA');
      if (k < 0) k = p.filaments.push(...fil('jadeweiss')) - 1;
      p.slots.clip = k + 1;
    }
    return p;
  }
  const track = !!(p.gpx && p.gpx.enabled && p.gpx.style === 'color');
  const rock = !!(p.zones && p.zones.rock) && !track;
  if (track) {
    p.filaments = fil('weiss', 'marine', 'rot', 'gruen');
    p.slots = { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, track: 3, land: 4, rock: 4 };
  } else if (rock) {
    p.filaments = fil('weiss', 'marine', 'grau', 'gruen');
    p.slots = { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, rock: 3, track: 3, land: 4 };
  } else {
    p.filaments = fil('weiss', 'marine', 'gruen');
    p.slots = { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, land: 3, rock: 3, track: 3 };
  }
  if (p.gpx && p.gpx.enabled && p.gpx.style === 'insert') { p.filaments.push(...fil('rotbasic')); p.slots.track = p.filaments.length; }
  if (hasSmallParts(p)) { p.filaments.push(...fil('jadeweiss')); p.slots.clip = p.filaments.length; }
  return p;
}

/** Mehrere Karten nebeneinander? */
export const isMulti = (p) => !!(p.fields && p.fields.list && p.fields.list.length > 1);
/** Aufhänger auf der Rückseite? Mit Rahmen gibt es dafür die Schlüssellöcher. */
export const hasHanger = (p) => !!(p.mount && p.mount.hanger && !(p.frame && p.frame.enabled));
/** Gibt es Klammern oder Aufhänger (eigene Platte, PLA Basic)? */
export const hasSmallParts = (p) => hasHanger(p) || (isMulti(p) && p.fields.clips !== false);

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
  // Kopie der Vorgaben, damit spätere Änderungen an Listen und Unterobjekten sie nicht verändern
  const out = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), p || {});
  // Einstellungen aus Lennarts Topografie-Generator 4.0 (relief.mode, snow, rock, lifts, poi) übernehmen,
  // soweit es sie noch gibt: feste Überhöhung bleibt, alles andere regelt die Automatik
  if (p && p.relief && p.relief.mode === 'factor' && !(p.relief.factor > 0)) out.relief.factor = 1;
  if (p && p.relief && p.relief.mode && p.relief.mode !== 'factor') out.relief.factor = 0;
  delete out.relief.mode; delete out.relief.height;
  for (const k of ['snow', 'rock', 'lifts', 'poi']) delete out[k];
  out.relief.adjust = Math.max(-50, Math.min(50, +out.relief.adjust || 0));
  out.zones.shift = Math.max(-50, Math.min(50, +out.zones.shift || 0));
  const bl = +out.zones.blend;
  out.zones.blend = Number.isFinite(bl) ? Math.max(0, Math.min(100, bl)) : 50;
  for (const k of ['rockAt', 'snowAt']) { const v = out.zones[k]; out.zones[k] = v == null || v === '' || !Number.isFinite(+v) ? null : +v; }
  // Mehrere Karten: nur zusammenhängende Felder, und immer ohne Rahmen (sonst liefe das Relief nicht durch)
  out.fields.list = cleanFields(out.shape, out.fields.list);
  if (isMulti(out)) out.frame.enabled = false;
  return applyPalette(out);
}

/** Detailgrad: Punkte über die Breite. „auto“ wählt die Oberfläche je nach Gerät (Handy weniger). */
export const DETAIL_POINTS = { high: 520, mid: 400, low: 300 };

/** Rasterweite des Geländes im Modell (mm): standardmäßig etwa 520 Punkte über die Breite. */
export function cellSize(innerW, points = 520) {
  return Math.min(0.8, Math.max(0.3, innerW / points));
}

/** Amtliche Geländemodelle (Laserscan) nur für kleine Ausschnitte – darüber sind die Terrain Tiles fein genug. */
export const OFFICIAL_MAX_M = 25000;

/** Gewässerquelle nach Kartenbreite: OpenStreetMap bis 60 km, darüber Natural Earth. */
export const OSM_MAX_M = 60000;
/**
 * Bis zu dieser Kartenbreite kommen große Seen trotzdem aus OpenStreetMap (seit 3.9): In Natural Earth ist das Ufer dort
 * sichtbar eckig, und Inseln wie die Reichenau fehlen.
 */
export const LAKES_MAX_M = 120000;
export function waterSource(groundWidth) {
  if (groundWidth <= OSM_MAX_M) return 'osm';
  return groundWidth <= 900000 ? 'ne10' : 'ne50';
}

/** Kartenbreiten: kleinste und größte (m) */
export const GROUND_MIN = 1000, GROUND_MAX = 6000000;

/**
 * Rahmenbreite, die gilt (mm): Für Schlüssellöcher braucht der Rahmen Platz – eckig 12 mm, Kreis 13 mm,
 * Sechseck 14 mm. Schmalere Rahmen werden dafür breiter (das Gelände entsprechend kleiner).
 */
export const KEYHOLE_FRAME = { square: 12, rect: 12, circle: 13, hex: 14 };
export function frameWidthFor(p) {
  if (!p.frame || !p.frame.enabled) return 0;
  const need = p.mount && p.mount.keyholes ? KEYHOLE_FRAME[p.shape] || 12 : 0;
  return Math.max(+p.frame.width || 0, need);
}

/**
 * Länge lon so, dass sie höchstens 180 Grad neben lon0 liegt. Karten über die Datumsgrenze (Fidschi) bleiben so
 * zusammenhängend: Ihr Abrufbereich reicht dann z. B. von 179,7 bis 180,3 Grad statt einmal um die Erde (seit 3.9).
 */
export const nearLon = (lon, lon0) => (lon - lon0 > 180 ? lon - 360 : lon - lon0 < -180 ? lon + 360 : lon);

/**
 * Planung: Maße, Maßstab, Projektion, Umrisse in Grad und Abrufbereich (Grad). Längen dürfen an der Datumsgrenze über
 * ±180 hinausgehen (nearLon).
 */
export function planGeometry(pIn) {
  const p = withDefaults(pIn);
  const fw = frameWidthFor(p);
  const d = shapeDims(p.shape, p.width, p.height, fw);
  const scale = d.innerW / p.groundWidth; // mm je m
  const proj = makeProjection(p.center.lat, p.center.lon, scale);
  const toLL = (pts) => pts.map(([x, y]) => { const [lat, lon] = proj.toLatLon(x, y); return [lat, nearLon(lon, p.center.lon)]; });
  const innerPts = shapePoints(p.shape, d.innerW, d.innerH);
  const outerPts = shapePoints(p.shape, d.outerW, d.outerH);
  const m = Math.max(4, 0.04 * d.innerW);
  // mehrere Karten nebeneinander: tiles (Lage in mm, Buchstaben), box: Kasten um alle
  const tiles = layoutFields(p.shape, d.outerW, d.outerH, p.fields.list);
  const [bx0, by0, bx1, by1] = tiles.length > 1 ? fieldsBox(tiles, d.outerW, d.outerH) : [-d.innerW / 2, -d.innerH / 2, d.innerW / 2, d.innerH / 2];
  const box = densify([[bx0 - m, by0 - m], [bx1 + m, by0 - m], [bx1 + m, by1 + m], [bx0 - m, by1 + m]], 32);
  const ll = toLL(box);
  const lats = ll.map((c) => c[0]), lons = ll.map((c) => c[1]);
  const bbox = [Math.max(-85, Math.min(...lats)), Math.min(...lons), Math.min(85, Math.max(...lats)), Math.max(...lons)];
  const cell = cellSize(d.innerW, DETAIL_POINTS[p.detail] || DETAIL_POINTS.high);
  const ring = (pts, x, y) => toLL(densify(pts.map(([u, v]) => [u + x, v + y]), 16));
  if (tiles.length > 1) for (const t of tiles) { t.ll = ring(outerPts, t.x, t.y); [t.lat, t.lon] = toLL([[t.x, t.y]])[0]; }
  return {
    params: p, dims: d, frameW: fw, scale, ratio: Math.round(1000 / scale), proj, cell, cellM: cell / scale,
    groundW: p.groundWidth, groundH: d.innerH / scale, source: waterSource(p.groundWidth),
    inner: tiles.length > 1 ? tiles.flatMap((t) => t.ll) : toLL(p.shape === 'circle' ? innerPts : densify(innerPts, 16)),
    outer: tiles.length > 1 ? tiles.flatMap((t) => t.ll) : toLL(p.shape === 'circle' ? outerPts : densify(outerPts, 16)),
    bbox, tiles, box: [bx0, by0, bx1, by1], total: { w: tiles.length > 1 ? bx1 - bx0 : d.outerW, h: tiles.length > 1 ? by1 - by0 : d.outerH, groundW: (bx1 - bx0) / scale, groundH: (by1 - by0) / scale },
  };
}

/**
 * Liegt der Punkt (mm) auf der Karte, mindestens r vom Rand? Bei mehreren Karten zählt nur der äußere Rand: Eine Markierung
 * darf auf einer Fuge sitzen, sie wird dort geteilt.
 */
export function onMap(plan, x, y, r = 0) {
  const d = plan.dims, shape = plan.params.shape;
  const inside = (u, v, m) => {
    if (shape === 'circle') return Math.hypot(u, v) <= d.innerW / 2 - m;
    if (shape === 'hex') return [90, 30, -30].every((a) => Math.abs(u * Math.cos((a * Math.PI) / 180) + v * Math.sin((a * Math.PI) / 180)) <= d.innerH / 2 - m);
    return Math.abs(u) <= d.innerW / 2 - m && Math.abs(v) <= d.innerH / 2 - m;
  };
  if (plan.tiles.length < 2) return inside(x, y, r);
  const any = (u, v) => plan.tiles.some((t) => inside(u - t.x, v - t.y, -0.01));
  for (let k = 0; k < 16; k++) if (!any(x + r * Math.cos((k * Math.PI) / 8), y + r * Math.sin((k * Math.PI) / 8))) return false;
  return any(x, y);
}

/** Größte Ausdehnung aller Karten zusammen (m): Weiter vom ersten Feld entfernt verzerrt die Projektion zu stark. */
export const GROUP_MAX = 9000000;
/** Größte Kartenbreite (m) für die Einstellungen p: Je mehr Karten nebeneinander, desto kleiner. */
export function maxGround(p) {
  if (!isMulti(p)) return GROUND_MAX;
  const d = shapeDims(p.shape, p.width, p.height, 0), far = Math.max(...layoutFields(p.shape, d.outerW, d.outerH, p.fields.list).map((t) => Math.hypot(t.x, t.y))) + d.outerW / 2;
  return Math.min(GROUND_MAX, (GROUP_MAX * d.outerW) / (2 * far));
}

/**
 * Freie Plätze für eine weitere Karte: [{ at, x, y (mm), ll (Umriss in Grad), lat, lon (Mitte) }]. plan: planGeometry. Nicht
 * dabei: was zu weit weg läge und was an einen Pol reicht (dort enden Webkarte und Höhendaten).
 */
export function spots(plan) {
  const p = plan.params, d = plan.dims, pts = shapePoints(p.shape, d.outerW, d.outerH);
  if (plan.frameW > 0) return [];
  return freeSpots(p.shape, p.fields.list).map((at) => {
    const [x, y] = fieldPos(p.shape, d.outerW, d.outerH, at), far = Math.hypot(x, y) + d.outerW / 2;
    if ((2 * far) / plan.scale > GROUP_MAX) return null;
    const ll = densify(pts, 8).map(([u, v]) => { const [la, lo] = plan.proj.toLatLon(u + x, v + y); return [la, nearLon(lo, p.center.lon)]; });
    const lons = ll.map((q) => q[1]);
    if (ll.some((q) => Math.abs(q[0]) > 80) || Math.max(...lons) - Math.min(...lons) > 170) return null;
    const [lat, lon] = plan.proj.toLatLon(x, y);
    return { at, x, y, ll, lat, lon: nearLon(lon, p.center.lon) };
  }).filter(Boolean);
}

export function fmtCoord(lat, lon) {
  const f = (v, pos, neg) => {
    const a = Math.abs(v);
    let dd = Math.floor(a), mm = Math.floor((a - dd) * 60), ss = Math.round(((a - dd) * 60 - mm) * 60);
    if (ss === 60) { ss = 0; mm += 1; }
    if (mm === 60) { mm = 0; dd += 1; }
    return `${dd}°${String(mm).padStart(2, '0')}'${String(ss).padStart(2, '0')}"${v >= 0 ? pos : neg}`;
  };
  return `${f(lat, 'N', 'S')} ${f(lon, 'O', 'W')}`;
}

export function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.').replace('-', '−');
}

/** Höhen von – bis: „0–2.962 m“, unter null „−430 bis 1.020 m“ */
export const fmtSpan = (lo, hi) => (Math.round(lo) < 0 ? `${fmtInt(lo)} bis ${fmtInt(hi)} m` : `${fmtInt(lo)}–${fmtInt(hi)} m`);

/** Breite in der Natur als Text: unter 10 km eine Nachkommastelle. */
export function fmtKm(m) {
  const km = m / 1000;
  return `${km < 10 ? String(Math.round(km * 10) / 10).replace('.', ',') : fmtInt(km)} km`;
}
