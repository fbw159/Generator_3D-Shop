// engine.js – gemeinsamer Ablauf der Topografie für die interne Fassung (main.js) und die Kundenversion
// (quellcode/kunde/topografie.js): Gebiet suchen, Höhendaten und Gewässer laden, Rechenprozess starten,
// Landmassen bestimmen, Strecke (GPX) einpassen, Auftragsdatei packen und lesen.
// Die Oberflächen zeigen nur an. Der Zustand liegt in einem Objekt S (params, dem, water, track, worker, built,
// builtParams, builtWorker …), das die Oberfläche anlegt und hierher übergibt.
// Rechenprozess, Projektdatei und STL laufen über dieselben Bausteine wie die Stadtkarte (deren engine.js).
import { deflateSync, inflateSync } from 'fflate';
import { planGeometry, withDefaults, makeProjection, nearLon, isMulti, VERSION, OFFICIAL_MAX_M, LAKES_MAX_M, GROUND_MIN, GROUND_MAX } from '../core/proj.js';
import { fetchDem, chooseZoom, buildQuery, buildLakeQuery, buildCoastQuery, gridBoxes, mergeAnswers, fetchOverpass, parseWater, splitDateline, joinWater, lakeArea, mergeLakes, fetchNaturalEarth, minPerimeter } from '../core/data.js';
import { makeSampler } from '../core/sampler.js';
import { osmRivers } from '../core/fluesse.js';
import { RELIEF } from '../core/relief.js';
import { LOOK_WAVES } from '../core/wellen.js';
import { dropField, cleanFields } from '../core/felder.js';
import { clipRingLL, ringBoxLL, boxesHit, simplifyRing } from '../core/raster.js';
import { parseGpx, trackBbox, fmtDate } from '../core/gpx.js';
import { candidates, loadTerrain } from '../../../stadtkarte/src/core/laserdata.js';
import { loadMapterhorn, mapterhornSources, mapterhornLabel, isNorth, isDateline, tilesWrong } from '../../../stadtkarte/src/core/mapterhorn.js';
import { newWorker, modelReady, dropBuilt, make3mfBytes, makeStlZip, download, fileSafe, fmtNum, parseCoords, plainPlace, PlaceFollower, sleep, before } from '../../../stadtkarte/src/ui/engine.js';
import { fetchStart } from '../../../stadtkarte/src/core/osm.js';

export { newWorker, modelReady, dropBuilt, make3mfBytes, makeStlZip, download, fileSafe, fmtNum, parseCoords, PlaceFollower, sleep };
export const APP = 'Topografie-Generator';
const noop = () => {};

// ---------------------------------------------------------------------------
// Suche (Nominatim, ersatzweise Photon) – mit Umriss des Treffers (Gebirge, Insel, Land): daraus die Kartenbreite
// ---------------------------------------------------------------------------
/** Ergebnis: [{ lat, lon, name, short, bbox: [s, w, n, e] | null }]. Wirft, wenn kein Dienst erreichbar ist. */
export async function searchPlaces(q) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=de&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return j.map((x) => ({
      lat: +x.lat, lon: +x.lon, name: x.display_name, short: plainPlace(x.name || x.display_name.split(',')[0]),
      bbox: x.boundingbox ? [+x.boundingbox[0], +x.boundingbox[2], +x.boundingbox[1], +x.boundingbox[3]] : null,
      osm: x.osm_type && x.osm_id ? x.osm_type[0].toUpperCase() + x.osm_id : null,
    }));
  } catch (e) {
    try {
      const r = await fetch(`https://photon.komoot.io/api/?limit=8&lang=de&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      return (j.features || []).map((f) => {
        const pr = f.properties || {};
        const ext = pr.extent; // [w, n, e, s]
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], name: [pr.name, pr.state, pr.country].filter(Boolean).join(', '), short: plainPlace(pr.name || ''), bbox: ext ? [ext[3], ext[0], ext[1], ext[2]] : null };
      });
    } catch (e2) {
      throw e;
    }
  }
}

/**
 * Hauptland eines Umrisses (GeoJSON): Zu Frankreich gehören Guayana und Réunion, zu Norwegen Spitzbergen, Fidschi liegt
 * auf der Datumsgrenze – der Kasten um alles wäre Tausende Kilometer breit. Vom größten Stück aus zählt dazu, was in der
 * Nähe liegt: annähernd gleich große Teile (ab 40 %; Malaysia) bis 1.500 km, größere Inseln (ab 3 %) bis 300 km oder ein
 * Zehntel seiner Ausdehnung, kleine bis 12 % davon.
 * Rückgabe: { bbox: [s, w, n, e], lat, lon (Mitte) }; Längen über die Datumsgrenze hinweg fortlaufend.
 */
export function mainPart(geo) {
  const polys = !geo ? [] : geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
  const list = polys.map((q) => {
    const r = q[0], la = r.reduce((s, c) => s + c[1], 0) / r.length, k = Math.cos((la * Math.PI) / 180);
    let a = 0;
    for (let i = 0, n = r.length; i < n; i++) { const c = r[i], d = r[(i + 1) % n]; a += (c[0] * d[1] - d[0] * c[1]) * k; }
    const [w, s0, e, n] = ringBoxLL(r);
    return { r, a: Math.abs(a / 2) * 111.32 ** 2, box: [w, s0, e, n] };
  }).filter((q) => q.a > 0).sort((a, b) => b.a - a.a);
  if (!list.length) return null;
  const main = list[0], [w0, , e0] = main.box;
  const km = (a, b, lat) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos((lat * Math.PI) / 180), (a[1] - b[1]) * 111.32);
  const thin = (r) => { const f = Math.max(1, Math.floor(r.length / 150)); return r.filter((_, i) => i % f === 0); };
  const dist = (p, q) => { let d = Infinity; for (const a of p) for (const b of q) { const v = km(a, b, a[1]); if (v < d) d = v; } return d; };
  const size = km([main.box[0], main.box[1]], [main.box[2], main.box[3]], (main.box[1] + main.box[3]) / 2);
  const near = [thin(main.r)], box = main.box.slice();
  for (const q of list.slice(1)) {
    // um die Erde herum an das größte Stück heranrücken
    const mid = (q.box[0] + q.box[2]) / 2, m0 = (w0 + e0) / 2, sh = mid - m0 > 180 ? -360 : mid - m0 < -180 ? 360 : 0;
    const r = thin(q.r).map(([x, y]) => [x + sh, y]), rel = q.a / main.a, big = rel >= 0.03;
    const d = Math.min(...(big ? near : near.slice(0, 1)).map((p) => dist(p, r)));
    if (d > (rel >= 0.4 ? 1500 : big ? Math.max(300, 0.1 * size) : 0.12 * size)) continue;
    if (big) near.push(r);
    box[0] = Math.min(box[0], q.box[0] + sh); box[2] = Math.max(box[2], q.box[2] + sh);
    box[1] = Math.min(box[1], q.box[1]); box[3] = Math.max(box[3], q.box[3]);
  }
  const lon = (box[0] + box[2]) / 2;
  return { bbox: [box[1], box[0], box[3], box[2]], lat: (box[1] + box[3]) / 2, lon: lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon };
}

/** Ist der Kasten eines Suchtreffers so groß (über 1.500 km), dass Überseegebiete darin stecken könnten? */
const wide = (b) => !!b && Math.max((b[3] - b[1]) * 111.32 * Math.cos((((b[0] + b[2]) / 2) * Math.PI) / 180), (b[2] - b[0]) * 111.32) > 1500;

/**
 * Suchtreffer mit sehr großem Kasten (Länder) auf sein Hauptland eingrenzen: Nominatim nach dem Umriss fragen. Ist das
 * Hauptland kaum kleiner als der Kasten (Italien, Dänemark) oder antwortet der Dienst nicht, bleibt der Treffer, wie er ist.
 */
export const needsNarrow = (it) => !!it.osm && wide(it.bbox);
export async function narrowHit(it, signal) {
  if (!needsNarrow(it)) return it;
  try {
    const r = await fetchStart(`https://nominatim.openstreetmap.org/lookup?format=jsonv2&polygon_geojson=1&polygon_threshold=0.03&osm_ids=${it.osm}`, { headers: { Accept: 'application/json' } }, signal, 15000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), m = mainPart(j[0] && j[0].geojson);
    if (!m) return it;
    const span = (b) => Math.max((b[3] - b[1]) * 111.32 * Math.cos((((b[0] + b[2]) / 2) * Math.PI) / 180), (b[2] - b[0]) * 111.32);
    return span(it.bbox) > 1.3 * span(m.bbox) ? { ...it, ...m } : it;
  } catch (e) {
    if (signal && signal.aborted) throw e;
    return it;
  }
}

/** Kartenbreite „rund“: unter 10 km auf 100 m, unter 100 km auf 1 km, darüber auf 10 km. */
export function niceWidth(m) {
  const km = m / 1000;
  const v = km < 10 ? Math.round(km * 10) / 10 : km < 100 ? Math.round(km) : Math.round(km / 10) * 10;
  return Math.min(GROUND_MAX, Math.max(GROUND_MIN, v * 1000));
}

/** Kartenbreite (m), mit der der Umriss bbox [s, w, n, e] eines Suchtreffers mit etwas Rand auf die Karte passt; null: zu klein. */
export function widthForBbox(p, bbox) {
  if (!bbox) return null;
  const [s, w, n, e] = bbox;
  const kmW = Math.abs(e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180), kmH = Math.abs(n - s) * 111.32;
  const d = planGeometry(p).dims, G = groupSpan(p);
  let km = Math.max(kmW / G.w, kmH / G.h / (d.innerH / d.innerW)) * 1.12;
  if (p.shape === 'circle' || p.shape === 'hex') km *= 1.12;
  return km > 3 ? niceWidth(km * 1000) : null;
}

// ---------------------------------------------------------------------------
// Strecke (GPX)
// ---------------------------------------------------------------------------
/** GPX-Datei lesen und in die Einstellungen eintragen (Name, Datum). Rückgabe: Strecke (gpx.js). */
export async function readGpx(file, p) {
  const t = parseGpx(await file.text());
  p.gpx.enabled = true;
  p.gpx.name = t.name || file.name.replace(/\.gpx$/i, '');
  p.gpx.date = t.start ? fmtDate(t.start) : '';
  return t;
}

/** Ausschnitt so legen, dass die Strecke mit etwas Rand ganz hineinpasst (verändert p.center und p.groundWidth). */
export function fitToTrack(p, track) {
  const [s0, w0, n0, e0] = trackBbox(track);
  const pr = makeProjection((s0 + n0) / 2, (w0 + e0) / 2, 1);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const seg of track.segments) for (const pt of seg) {
    const [x, y] = pr.toM(pt[1], pt[0]);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const [lat, lon] = pr.fromM((x0 + x1) / 2, (y0 + y1) / 2);
  const d = planGeometry(p).dims, G = groupSpan(p);
  let m = Math.max((x1 - x0) / G.w, (y1 - y0) / G.h / (d.innerH / d.innerW)) * 1.18;
  if (p.shape === 'circle' || p.shape === 'hex') m *= 1.15;
  p.groundWidth = niceWidth(m);
  return centerOn(p, { lat, lon });
}

// ---------------------------------------------------------------------------
// Mehrere Karten nebeneinander (core/felder.js)
// ---------------------------------------------------------------------------
/** Ausdehnung aller Karten zusammen, gemessen an einer: { w, h } (eine Karte: 1 und 1) */
export function groupSpan(p) {
  if (!isMulti(p)) return { w: 1, h: 1 };
  const plan = planGeometry(p);
  return { w: plan.total.w / plan.dims.outerW, h: plan.total.h / plan.dims.outerH };
}

/** Ausschnitt auf einen Ort legen (verändert p.center). Bei mehreren Karten liegt der Ort in der Mitte aller zusammen. */
export function centerOn(p, { lat, lon }) {
  let at = [lat, lon];
  if (isMulti(p)) {
    const plan = planGeometry(p), b = plan.box;
    at = makeProjection(lat, lon, plan.scale).toLatLon(-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2);
  }
  p.center = { lat: +at[0].toFixed(5), lon: +at[1].toFixed(5) };
  return p;
}

/** Karte anlegen (at: freier Platz [i, j] aus proj.js, spots). Der Rahmen fällt dabei weg, dafür kommt ein Aufhänger. Verändert p. */
export function addField(p, at) {
  if (p.frame.enabled) { p.frame.enabled = false; p.mount.hanger = true; }
  p.fields.list = cleanFields(p.shape, [...(p.fields.list.length ? p.fields.list : [[0, 0]]), at]);
  return p;
}

/**
 * Karte wegnehmen (at: [i, j]). War es die erste, rückt eine andere an ihre Stelle. Verändert p, p.center eingeschlossen.
 * Rückgabe: So viele weitere Karten fielen weg, weil sie danach nirgends mehr anlagen.
 */
export function removeField(p, at) {
  const was = p.fields.list.length, plan = planGeometry(p), { list, moved } = dropField(p.shape, p.fields.list, at);
  const t = plan.tiles.find((q) => q.at[0] === moved[0] && q.at[1] === moved[1]);
  if (t && (moved[0] || moved[1])) { const lon = t.lon > 180 ? t.lon - 360 : t.lon < -180 ? t.lon + 360 : t.lon; p.center = { lat: +t.lat.toFixed(5), lon: +lon.toFixed(5) }; }
  p.fields.list = list;
  return was - 1 - Math.max(1, list.length);
}
/** Hinweis dazu für die Oberflächen */
export const looseText = (n) => (n > 0 ? `Die Karten müssen aneinanderliegen – ${n === 1 ? 'eine weitere fiel' : `${n} weitere fielen`} deshalb auch weg.` : '');

// ---------------------------------------------------------------------------
// Daten laden
// ---------------------------------------------------------------------------
const covers = (have, need) => !!have && have[0] <= need[0] && have[1] <= need[1] && have[2] >= need[2] && have[3] >= need[3];
export const expand = (b, f) => { const dl = (b[3] - b[1]) * f, dn = (b[2] - b[0]) * f; return [Math.max(-85, b[0] - dn), b[1] - dl, Math.min(85, b[2] + dn), b[3] + dl]; };

/** Detailgrad „auto“: am Handy und bei wenig Arbeitsspeicher etwas gröber (das Rechnen braucht sonst zu viel Speicher). */
export function effectiveDetail(p) {
  if (p.detail && p.detail !== 'auto') return p.detail;
  const phone = typeof window !== 'undefined' && window.matchMedia && (window.matchMedia('(max-width: 760px)').matches || (window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820));
  const lowMem = typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4;
  // viele Karten nebeneinander: eine Stufe gröber, sonst dauert es am Rechner über eine Minute und am Handy wird der Speicher knapp
  const n = isMulti(p) ? p.fields.list.length : 1;
  return phone || lowMem ? (n > 3 ? 'low' : 'mid') : n > 4 ? 'mid' : 'high';
}

/**
 * Feinste Zoomstufe, in der die Terrain Tiles hier stimmen (seit 3.9; mapterhorn.js, isNorth und isDateline). Größere Karten,
 * die eine feinere bräuchten – im hohen Norden zwischen 25 und etwa 40 km, an der Datumsgrenze bis etwa 600 km –, bekommen
 * ihre Höhen deshalb wie die kleinen aus Mapterhorn.
 */
const tilesZoom = (bbox) => (isDateline(bbox) ? 7 : isNorth(bbox) ? 10 : 14);
/** Höchstzahl der Kacheln: Mehrere Karten nebeneinander brauchen zusammen mehr, sonst würden ihre Höhen gröber. */
const maxTiles = (plan) => 64 + 12 * (plan.tiles.length - 1);
const needsBetter = (plan) => chooseZoom(plan.bbox, plan.cellM, maxTiles(plan)) > tilesZoom(plan.bbox);

/** Sollen die Höhen aus amtlichen Geländemodellen kommen (Schalter „Amtliche Höhen“, bis 25 km Kartenbreite, sonst needsBetter)? */
export const wantsOfficial = (p, plan) => !!p.relief.official && (p.groundWidth <= OFFICIAL_MAX_M || needsBetter(plan || planGeometry(p)));

/** Länder mit eigenem Dienst, die für den Ausschnitt in Frage kommen (laserdata.js). */
export const officialFor = (p, plan) => (p.relief.official && p.groundWidth <= OFFICIAL_MAX_M ? candidates(plan.bbox).terrain : []);

/**
 * Für die Anzeige in Schritt 3: Bezeichnungen aller Geländemodelle im Ausschnitt. Welche es in den Ländern ohne eigenen
 * Dienst gibt, fragt sie kurz bei Mapterhorn an; mitten in Deutschland wird nicht gefragt. Wirft, wenn Mapterhorn
 * nicht antwortet.
 */
export async function officialLabels(p, plan) {
  const all = officialFor(p, plan);
  // langsame Dienste (USA) kommen erst dran, wenn die gesammelten Modelle dort nichts haben (loadTerrain)
  const direct = all.filter((s) => !s.slow);
  const label = mapterhornLabel(await mapterhornSources(plan.bbox), direct, tilesWrong(plan.bbox));
  return label ? [...direct.map((s) => s.label), label] : all.map((s) => s.label);
}

/** Vorsatz „Höhen: “ mancher Quellen (USA, Japan) weglassen: Den schreibt model.js selbst davor. */
const plainCredit = (cr) => (typeof cr === 'string' ? cr.replace(/^Höhen: /, '') : cr);

/**
 * Höhendaten laden bzw. aus dem Zwischenspeicher nehmen. Bis 25 km Kartenbreite die Geländemodelle der Länder: eigene
 * Dienste (laserdata.js), sonst und für die Lücken Mapterhorn (mapterhorn.js, seit 3.4). Wo es nichts Genaueres gibt,
 * auf größeren Karten und ohne „Amtliche Höhen“ die Terrain Tiles. dem.outage: Dienste, die nicht erreichbar waren.
 * Regeln der Automatik (relief.js), die zu den Daten gehören: dem.flat (seit 3.5) – mm je Meter, die flaches Land höchstens
 * bekommt, wo die Höhen den nackten Boden zeigen; dem.low und dem.fine (seit 3.6) – Zuschlag für niedriges Gelände und feines
 * Runden; dem.below und dem.lava (seit 3.9) – Land unter dem Meeresspiegel zählt mit, und an bekannten Vulkanen beginnt der
 * Fels tiefer; dem.look (seit 24.12.2026) – ab 2 Fels und Schnee nach zonen.js, kleine Bergseen in Landfarbe, ab 3 Wellen (wellen.js). Ältere Aufträge haben sie nicht und behalten so ihre Reliefhöhe, bis man die Daten neu lädt.
 */
export async function ensureDem(S, p, plan, signal, busy = noop) {
  const cellM = plan.cellM;
  const official = wantsOfficial(p, plan), far = p.groundWidth > OFFICIAL_MAX_M; // far: im hohen Norden, an der Datumsgrenze
  const key = official ? 'amtlich' : 'tiles';
  const maxZoom = tilesZoom(plan.bbox); // auch als Reserve bei Ausfall: lieber grob als an der ganzen Küste 67 m zu hoch (Island)
  const fine = (dem) => (dem.source === 'terrain-tiles' ? dem.z >= Math.min(maxZoom, chooseZoom(plan.bbox, cellM, maxTiles(plan))) : S.demCellM <= cellM * 1.01);
  if (S.dem && S.demKey === key && covers(S.dem.bbox, plan.bbox) && fine(S.dem)) return S.dem;
  busy('Höhendaten laden …', 0.04, 'load');
  const bbox = expand(plan.bbox, 0.03);
  const tiles = () => fetchDem(bbox, cellM, { signal, maxZoom, maxTiles: maxTiles(plan), onProgress: (f) => busy(`Höhendaten laden … ${Math.round(f * 100)} %`, 0.04 + f * 0.16, 'load') });
  let dem = null;
  const outage = [];
  if (official) {
    try {
      dem = await loadTerrain(bbox, cellM, { signal, makeSampler, more: loadMapterhorn, direct: !far, exactEdge: true, fallback: tiles, onProgress: (t, f) => busy(t, Math.min(0.2, f || 0.1), 'load'), onWarn: (t) => outage.push(t) });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      outage.push(`Amtliche Höhendaten: ${e.message}`);
    }
  }
  if (!dem) dem = await tiles();
  dem.bbox = bbox;
  Object.assign(dem, { flat: RELIEF.K_BARE, low: RELIEF.G_LOW, fine: true, below: true, lava: true, look: LOOK_WAVES });
  dem.credits = dem.credits.map(plainCredit);
  if (outage.length) { dem.outage = outage; console.warn('Höhendaten:', outage.join('; ')); }
  S.dem = dem; S.demKey = key; S.demCellM = cellM;
  return dem;
}

/** Daten vergessen, bei denen eine genauere Quelle nicht erreichbar war: Das nächste Modell holt sie neu („Noch einmal laden“). */
export function dropFailed(S) {
  if (S.dem && S.dem.outage) S.dem = null;
  if (S.water && S.water.lakesMissing) S.water = null;
}

/** Ringe am Abrufbereich abschneiden und Koordinaten auf 1 m runden – hält Zwischenspeicher und Auftragsdatei klein. */
function slim(water, bbox) {
  const clip = [bbox[1], bbox[0], bbox[3], bbox[2]]; // [w, s, e, n]
  const r5 = (pts) => pts.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]);
  const rings = (list) => list.filter((r) => r.length >= 3 && boxesHit(ringBoxLL(r), clip)).map((r) => clipRingLL(r, clip)).filter(Boolean).map(r5);
  if (water.sea && water.sea.land) water.sea.land = water.sea.land.map(rings).filter((p) => p.length);
  if (water.sea && water.sea.coast) water.sea.coast = water.sea.coast.map((w) => ({ nodes: w.nodes, pts: r5(w.pts) }));
  water.lakes = (water.lakes || []).map((l) => ({ ...l, rings: l.rings.filter((r) => r.length >= 3).map(r5) })).filter((l) => l.rings.length);
  water.rivers = (water.rivers || []).filter((r) => boxesHit(ringBoxLL(r.pts), clip)).map((r) => ({ ...r, pts: r5(r.pts) }));
  return water;
}

const BIG_LAKE = 60; // mm²: so große Seen lohnen über 60 km Kartenbreite die Nachfrage bei OpenStreetMap

/**
 * Abfragen für den Bereich box: eine Karte (oder mehrere, zusammen nicht größer als eine) auf einmal, sonst in Stücken von
 * maxKm. Stücke ohne Karte brauchen nur die Küste. shift: Längen über die Datumsgrenze hinweg (splitDateline).
 */
function waterJobs(plan, box, shift, maxKm) {
  const boxes = plan.tiles.length > 1 ? gridBoxes(box, maxKm) : [box];
  if (boxes.length === 1) return [{ box, full: true }];
  const near = plan.tiles.map((t) => { const la = t.ll.map((q) => q[0]), lo = t.ll.map((q) => q[1] - shift); return expand([Math.min(...la), Math.min(...lo), Math.max(...la), Math.max(...lo)], 0.05); });
  return boxes.map((b) => ({ box: b, full: near.some((m) => m[0] < b[2] && b[0] < m[2] && m[1] < b[3] && b[1] < m[3]) }));
}

/** Gewässer laden bzw. aus dem Zwischenspeicher nehmen: OpenStreetMap bis 60 km Kartenbreite, darüber Natural Earth. */
export async function ensureWater(S, p, plan, signal, busy = noop, server = null) {
  if (!p.water.sea && !p.water.lakes && p.water.rivers === 'off') return { source: null, sea: null, lakes: [], rivers: [] };
  const W = S.water;
  const same = W && W.source === plan.source && covers(W.bbox, plan.bbox) && (plan.source === 'osm' ? (W.streams || !p.water.streams) && W.minPerim <= minPerimeter(plan.scale) * 1.01 : Math.abs(Math.log(W.groundW / p.groundWidth)) < 0.15);
  if (same) return W;
  const bbox = expand(plan.bbox, 0.12);
  let w;
  if (plan.source === 'osm') {
    const minPerim = minPerimeter(plan.scale);
    // über die Datumsgrenze: zwei Abfragen, sonst lehnt der Server ab
    const parts = [];
    let res = null, bytes = 0;
    for (const { box, shift } of splitDateline(bbox)) {
      const jobs = waterJobs(plan, box, shift, 75), answers = [];
      for (const [i, q] of jobs.entries()) {
        const what = jobs.length > 1 ? `Gewässer (Teil ${i + 1} von ${jobs.length})` : 'Gewässer';
        res = await fetchOverpass(q.full ? buildQuery(q.box, minPerim, { streams: p.water.streams }) : buildCoastQuery(q.box), { signal, server, what, busy: (t, art) => busy(t, 0.24, art) });
        bytes += res.bytes;
        answers.push(res.json);
      }
      parts.push({ water: parseWater(mergeAnswers(answers)), shift });
    }
    const pw = joinWater(parts);
    w = { source: 'osm', bbox, minPerim, streams: !!p.water.streams, sea: pw.coast.length ? { coast: pw.coast } : null, lakes: pw.lakes, rivers: osmRivers(pw.rivers, bbox, p.groundWidth), server: res.server, bytes, fetched: new Date().toISOString() };
  } else {
    const ne = await fetchNaturalEarth(bbox, plan.source, p.center.lat, p.groundWidth, { view: plan.bbox, signal, busy: (t, art) => busy(t, 0.24, art) });
    w = { source: plan.source, bbox, groundW: p.groundWidth, sea: ne.sea, lakes: ne.lakes, rivers: ne.rivers, fetched: new Date().toISOString() };
    // Große Seen (ab BIG_LAKE auf der Karte) mit genauem Ufer; klappt das nicht, bleiben die aus Natural Earth
    if (p.water.lakes && p.groundWidth <= LAKES_MAX_M && w.lakes.some((l) => lakeArea(l) * plan.scale ** 2 >= BIG_LAKE)) {
      try {
        const parts = [];
        for (const { box, shift } of splitDateline(bbox)) {
          const answers = [];
          for (const q of waterJobs(plan, box, shift, 150)) if (q.full) answers.push((await fetchOverpass(buildLakeQuery(q.box, 30 / plan.scale), { signal, server, brief: true, what: 'Seen', busy: (t, art) => busy(t, 0.24, art) })).json);
          if (answers.length) parts.push({ water: parseWater(mergeAnswers(answers)), shift });
        }
        // Umrisse so fein, wie es die Karte zeigt (0,02 mm): sonst wird die Auftragsdatei unnötig groß
        const kx = Math.cos((p.center.lat * Math.PI) / 180), tol = 0.02 / plan.scale / 111320;
        const fine = joinWater(parts).lakes.filter((l) => !l.river).map((l) => ({ ...l, osm: true, rings: l.rings.map((r) => simplifyRing(r.map(([x, y]) => [x * kx, y]), tol).map(([x, y]) => [x / kx, y])) }));
        if (fine.length) { w.lakes = mergeLakes(w.lakes, fine); w.lakesFrom = 'osm'; }
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        console.warn('Seen aus OpenStreetMap:', e.message);
        if (!e.zuviel) w.lakesMissing = true; // ein neuer Versuch lohnt sich (buildTopo sagt es)
      }
    }
  }
  S.water = slim(w, bbox);
  return S.water;
}

/** Kopie eines Höhenmodells für den Rechenprozess (Zahlenfelder werden übertragen). */
function demForWorker(dem, transfer) {
  if (!dem) return null;
  if (dem.kind === 'stack') return { ...dem, layers: dem.layers.map((l) => demForWorker(l, transfer)) };
  const data = dem.data.slice();
  transfer.push(data.buffer);
  return { ...dem, data };
}

// ---------------------------------------------------------------------------
// Modell erzeugen: Daten laden (falls nötig) und rechnen
// ---------------------------------------------------------------------------
/**
 * Lädt fehlende Daten und erzeugt das Modell. Hooks: busy(text, frac, art) – art 'load' beim Laden der Daten,
 * 'wait' wenn die Kartenserver ausgelastet sind, sonst beim Rechnen –, toast(text, ms), onData() nach einem Abruf,
 * server (bevorzugter Overpass-Server). needWater: Ohne Gewässer gibt es kein Modell (Kundenversion – ein Auftrag
 * ohne Meer und Seen wäre falsch); sonst entsteht das Modell ohne sie, mit deutlichem Hinweis.
 * Fehler beim Laden der Daten tragen e.daten = true (die Dienste sind gerade nicht erreichbar).
 * Ergebnis: Antwort des Rechenprozesses (meshes, plates, meta, report, warnings, params); außerdem S.built,
 * S.builtParams (die Einstellungen, mit denen gerechnet wurde – samt Farben der Automatik) und S.builtWorker gesetzt.
 */
export async function buildTopo(S, pIn, { signal, busy = noop, toast = noop, onData = noop, server = null, needWater = false } = {}) {
  const p = JSON.parse(JSON.stringify(pIn));
  p.detail = effectiveDetail(p);
  const plan = planGeometry(p);
  let dem = null, water = null;
  try {
    dem = await ensureDem(S, p, plan, signal, busy);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw Object.assign(new Error(`${e.message}`), { daten: true });
  }
  try {
    water = await ensureWater(S, p, plan, signal, busy, server);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    if (needWater) throw Object.assign(new Error(`Gewässer konnten nicht geladen werden (${e.message})`), { daten: true });
    // Ohne Gewässer weiter: Das Relief stimmt, nur Meer, Seen und Flüsse fehlen – das sagt die Oberfläche deutlich
    S.waterNote = e.message;
    toast('Gewässer konnten nicht geladen werden – das Modell entsteht ohne Meer, Seen und Flüsse. Später noch einmal versuchen.', 9000);
    water = null;
  }
  if (water) S.waterNote = null;
  onData();
  busy('Rechenkern starten …', 0.31);
  // Der bisherige Rechenprozess hält das letzte Modell und wird jetzt beendet: Ab hier gibt es kein
  // exportierbares Modell mehr, bis die neue Berechnung fertig ist (auch nicht nach Abbruch oder Fehler).
  dropBuilt(S);
  const w = await newWorker(S, busy);
  const transfer = [];
  const msg = { type: 'build', params: p, dem: demForWorker(dem, transfer), water: water && water.source ? { source: water.source, lakesFrom: water.lakesFrom, sea: water.sea, lakes: water.lakes, rivers: water.rivers } : null, track: p.gpx.enabled && S.track ? S.track : null };
  const res = await w.call(msg, transfer, 'build');
  if (S.waterNote) res.warnings.unshift(`Gewässer fehlen: ${S.waterNote}`);
  const rough = !!(water && water.lakesMissing && res.meta.lakes);
  if (rough) res.warnings.push('Große Seen nur grob: Die Kartenserver waren beim Laden ausgelastet, das Ufer kommt aus Natural Earth. „Daten neu laden“ versucht es noch einmal.');
  // Was beim Laden fehlte (wie dataNotes der Stadtkarte): intern für LIESMICH.txt, kunde für die 3D-Ansicht dort
  res.notes = {
    intern: res.warnings.filter((t) => /^(Gewässer fehlen|Große Seen nur grob|Genauere Höhen waren beim Laden nicht erreichbar)/.test(t)),
    kunde: [res.meta.outage && 'Die genauen Höhen waren gerade nicht erreichbar. Das Relief zeigt deshalb weniger Einzelheiten.',
      rough && 'Das genaue Ufer der Seen war gerade nicht erreichbar. Es ist deshalb einfacher dargestellt.'].filter(Boolean).join(' '),
  };
  S.built = res;
  S.builtParams = res.params || p;
  S.builtWorker = w;
  return res;
}

/**
 * Landmassen im Ausschnitt bestimmen (aus den Meer-Daten, ohne Höhen) – für die Auswahl auf der Karte.
 * Ergebnis: { comps: [{ id, area, seed, rings, dropped, whole }], total, dropped, centerComp, keepComp }.
 * Nutzt einen eigenen Rechenprozess, damit das letzte Modell exportierbar bleibt.
 */
export async function landmasses(S, pIn, { signal, busy = noop, server = null } = {}) {
  const p = { ...JSON.parse(JSON.stringify(pIn)), detail: 'low' };
  const plan = planGeometry(p);
  const water = await ensureWater(S, p, plan, signal, busy, server);
  busy('Landmassen bestimmen …', 0.6);
  const keep = { worker: S.worker };
  S.worker = null; // newWorker beendet sonst den Rechenprozess mit dem Modell
  let w = null;
  try {
    w = await newWorker(S, noop);
    return await w.call({ type: 'landmasses', params: p, water: water && water.source ? { source: water.source, sea: water.sea, lakes: [], rivers: [] } : null });
  } finally {
    if (w) w.terminate();
    S.worker = keep.worker;
  }
}

/**
 * Projektdatei der Passprobe (core/passprobe.js) – in einem eigenen Rechenprozess, das Modell bleibt. kind: 'strecke' oder
 * 'klick' (Klammern und Aufhänger).
 */
export async function fitTest(params, kind = 'strecke') {
  const own = { worker: null }, w = await newWorker(own, noop);
  try { return (await w.call({ type: 'passprobe', params, kind })).bytes; } finally { w.terminate(); }
}

// ---------------------------------------------------------------------------
// Auftragsdatei (auftrag.json): Einstellungen, Höhendaten, Gewässer, Strecke
// ---------------------------------------------------------------------------
function b64(u) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(b) {
  const bin = atob(b);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/**
 * Höhenfeld kompakt: Viertelmeter als 16-Bit-Zahlen (−500 … 15.883 m, 65535 = keine Daten), zeilenweise als
 * Differenzen, komprimiert. Ein Ausschnitt belegt so 1–2 MB statt 10–20 MB.
 */
export function packHeights(f, w) {
  const n = f.length, u = new Uint16Array(n);
  for (let i = 0; i < n; i++) u[i] = Number.isFinite(f[i]) ? Math.max(0, Math.min(65534, Math.round((f[i] + 500) * 4))) : 65535;
  const d = new Uint16Array(n);
  for (let i = 0; i < n; i++) d[i] = (u[i] - (w && i % w ? u[i - 1] : 0)) & 0xffff;
  return { __h16: b64(deflateSync(new Uint8Array(d.buffer), { level: 6 })), n, w: w || 0 };
}
export function unpackHeights(o) {
  const raw = inflateSync(unb64(o.__h16));
  const d = new Uint16Array(raw.buffer, raw.byteOffset, o.n);
  const f = new Float32Array(o.n);
  let prev = 0;
  for (let i = 0; i < o.n; i++) {
    const u = (d[i] + (o.w && i % o.w ? prev : 0)) & 0xffff;
    prev = u;
    f[i] = u === 65535 ? NaN : u / 4 - 500;
  }
  return f;
}

function packDem(dem) {
  if (!dem) return null;
  if (dem.kind === 'stack') return { ...dem, layers: dem.layers.map(packDem), sampler: undefined };
  return { ...dem, data: packHeights(dem.data, dem.kind === 'grid' ? dem.nx : dem.w), sampler: undefined };
}
function unpackDem(d) {
  if (!d) return null;
  if (d.kind === 'stack') return { ...d, layers: d.layers.map(unpackDem) };
  return { ...d, data: d.data && d.data.__h16 ? unpackHeights(d.data) : new Float32Array(d.data || []) };
}

/**
 * Auftragsdatei als Text. withData: Höhendaten, Gewässer und Strecke mitspeichern, damit dasselbe Modell ohne
 * neuen Abruf entsteht. auftrag: Angaben eines Kundenauftrags (Nummer, Wunsch …).
 */
export function orderJson(S, p, withData = true, auftrag = null) {
  return JSON.stringify({
    app: APP, version: VERSION, saved: new Date().toISOString(),
    params: p,
    dem: withData && S.dem ? { key: S.demKey, cellM: S.demCellM, dem: packDem(S.dem) } : undefined,
    water: withData && S.water ? S.water : undefined,
    track: S.track && p.gpx && p.gpx.enabled ? S.track : undefined,
    auftrag: auftrag || undefined,
  });
}

/**
 * Auftragsdatei (bereits geparst) in den Zustand übernehmen. Ergebnis: { withData, auftrag }.
 * Auch gespeicherte Einstellungen aus Lennarts Topografie-Generator 4.0 lassen sich so öffnen (ohne Daten).
 */
export function applyOrder(S, j) {
  if (!j || !j.params) throw new Error('Keine Auftragsdatei des Topografie-Generators');
  S.params = withDefaults(j.params);
  S.dem = null; S.demKey = null; S.demCellM = 0; S.water = null; S.track = null; S.waterNote = null;
  if (j.dem && j.dem.dem) {
    S.dem = unpackDem(j.dem.dem); S.demKey = j.dem.key; S.demCellM = j.dem.cellM;
    // Aufträge bis 3.3 kennen Mapterhorn nicht und nennen im Schlüssel die Dienste, die sie gefragt haben („amtlich:…“).
    // „tiles“ heißt dort auch: Für diesen Ort gab es keinen Dienst. Mit ihren gespeicherten Höhen entstehen sie wie
    // damals, erst „Daten neu laden“ holt die genaueren.
    if (before(j.version, 3, 4)) {
      const plan = planGeometry(S.params);
      if (/^amtlich:/.test(S.demKey) || (wantsOfficial(S.params) && !officialFor(S.params, plan).length)) S.demKey = 'amtlich';
    }
    // Bis 3.8 galten über 25 km Kartenbreite überall die Terrain Tiles (needsBetter): auch hier erst beim Neuladen anders
    if (before(j.version, 3, 9) && S.demKey === 'tiles' && S.params.groundWidth > OFFICIAL_MAX_M && wantsOfficial(S.params)) S.demKey = 'amtlich';
  }
  if (j.water && j.water.source) S.water = j.water;
  if (j.track && j.track.segments) S.track = j.track;
  if (!S.track) S.params.gpx.enabled = false;
  return { withData: !!S.dem, auftrag: j.auftrag && typeof j.auftrag === 'object' ? j.auftrag : null };
}
