// engine.js – gemeinsamer Ablauf der Topografie für die interne Fassung (main.js) und die Kundenversion
// (quellcode/kunde/topografie.js): Gebiet suchen, Höhendaten und Gewässer laden, Rechenprozess starten,
// Landmassen bestimmen, Strecke (GPX) einpassen, Auftragsdatei packen und lesen.
// Die Oberflächen zeigen nur an. Der Zustand liegt in einem Objekt S (params, dem, water, track, worker, built,
// builtParams, builtWorker …), das die Oberfläche anlegt und hierher übergibt.
// Rechenprozess, Projektdatei und STL laufen über dieselben Bausteine wie die Stadtkarte (deren engine.js).
import { deflateSync, inflateSync } from 'fflate';
import { planGeometry, withDefaults, makeProjection, VERSION, OFFICIAL_MAX_M, GROUND_MIN, GROUND_MAX } from '../core/proj.js';
import { fetchDem, chooseZoom, buildQuery, fetchOverpass, parseWater, fetchNaturalEarth, minPerimeter } from '../core/data.js';
import { makeSampler } from '../core/sampler.js';
import { RELIEF } from '../core/relief.js';
import { clipRingLL, ringBoxLL, boxesHit } from '../core/raster.js';
import { parseGpx, trackBbox, fmtDate } from '../core/gpx.js';
import { candidates, loadTerrain } from '../../../stadtkarte/src/core/laserdata.js';
import { loadMapterhorn, mapterhornSources, mapterhornLabel } from '../../../stadtkarte/src/core/mapterhorn.js';
import { newWorker, modelReady, dropBuilt, make3mfBytes, makeStlZip, download, fileSafe, fmtNum, parseCoords, PlaceFollower, sleep, before } from '../../../stadtkarte/src/ui/engine.js';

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
    return j.map((x) => ({ lat: +x.lat, lon: +x.lon, name: x.display_name, short: x.name || x.display_name.split(',')[0], bbox: x.boundingbox ? [+x.boundingbox[0], +x.boundingbox[2], +x.boundingbox[1], +x.boundingbox[3]] : null }));
  } catch (e) {
    try {
      const r = await fetch(`https://photon.komoot.io/api/?limit=8&lang=de&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      return (j.features || []).map((f) => {
        const pr = f.properties || {};
        const ext = pr.extent; // [w, n, e, s]
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], name: [pr.name, pr.state, pr.country].filter(Boolean).join(', '), short: pr.name || '', bbox: ext ? [ext[3], ext[0], ext[1], ext[2]] : null };
      });
    } catch (e2) {
      throw e;
    }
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
  const d = planGeometry(p).dims;
  let km = Math.max(kmW, kmH / (d.innerH / d.innerW)) * 1.12;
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
  p.center = { lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
  const d = planGeometry(p).dims;
  let m = Math.max(x1 - x0, (y1 - y0) / (d.innerH / d.innerW)) * 1.18;
  if (p.shape === 'circle' || p.shape === 'hex') m *= 1.15;
  p.groundWidth = niceWidth(m);
  return p;
}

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
  return phone || lowMem ? 'mid' : 'high';
}

/** Sollen die Höhen aus amtlichen Geländemodellen kommen (Schalter „Amtliche Höhen“, bis 25 km Kartenbreite)? */
export const wantsOfficial = (p) => !!p.relief.official && p.groundWidth <= OFFICIAL_MAX_M;

/** Länder mit eigenem Dienst, die für den Ausschnitt in Frage kommen (laserdata.js). */
export const officialFor = (p, plan) => (wantsOfficial(p) ? candidates(plan.bbox).terrain : []);

/**
 * Für die Anzeige in Schritt 3: Bezeichnungen aller Geländemodelle im Ausschnitt. Welche es in den Ländern ohne eigenen
 * Dienst gibt, fragt sie kurz bei Mapterhorn an; mitten in Deutschland wird nicht gefragt. Wirft, wenn Mapterhorn
 * nicht antwortet.
 */
export async function officialLabels(p, plan) {
  const all = officialFor(p, plan);
  // langsame Dienste (USA) kommen erst dran, wenn die gesammelten Modelle dort nichts haben (loadTerrain)
  const direct = all.filter((s) => !s.slow);
  const label = mapterhornLabel(await mapterhornSources(plan.bbox), direct);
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
 * Runden. Ältere Aufträge haben sie nicht und behalten so ihre Reliefhöhe, bis man die Daten neu lädt.
 */
export async function ensureDem(S, p, plan, signal, busy = noop) {
  const cellM = plan.cellM;
  const official = wantsOfficial(p);
  const key = official ? 'amtlich' : 'tiles';
  const fine = (dem) => (dem.source === 'terrain-tiles' ? dem.z >= chooseZoom(plan.bbox, cellM) : S.demCellM <= cellM * 1.01);
  if (S.dem && S.demKey === key && covers(S.dem.bbox, plan.bbox) && fine(S.dem)) return S.dem;
  busy('Höhendaten laden …', 0.04, 'load');
  const bbox = expand(plan.bbox, 0.03);
  const tiles = () => fetchDem(bbox, cellM, { signal, onProgress: (f) => busy(`Höhendaten laden … ${Math.round(f * 100)} %`, 0.04 + f * 0.16, 'load') });
  let dem = null;
  const outage = [];
  if (official) {
    try {
      dem = await loadTerrain(bbox, cellM, { signal, makeSampler, more: loadMapterhorn, exactEdge: true, fallback: tiles, onProgress: (t, f) => busy(t, Math.min(0.2, f || 0.1), 'load'), onWarn: (t) => outage.push(t) });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      outage.push(`Amtliche Höhendaten: ${e.message}`);
    }
  }
  if (!dem) dem = await tiles();
  dem.bbox = bbox;
  Object.assign(dem, { flat: RELIEF.K_BARE, low: RELIEF.G_LOW, fine: true });
  dem.credits = dem.credits.map(plainCredit);
  if (outage.length) { dem.outage = outage; console.warn('Höhendaten:', outage.join('; ')); }
  S.dem = dem; S.demKey = key; S.demCellM = cellM;
  return dem;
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
    const res = await fetchOverpass(buildQuery(bbox, minPerim, { streams: p.water.streams }), { signal, server, busy: (t, art) => busy(t, 0.24, art) });
    const pw = parseWater(res.json);
    w = { source: 'osm', bbox, minPerim, streams: !!p.water.streams, sea: pw.coast.length ? { coast: pw.coast } : null, lakes: pw.lakes, rivers: pw.rivers, server: res.server, bytes: res.bytes, fetched: new Date().toISOString() };
  } else {
    const ne = await fetchNaturalEarth(bbox, plan.source, p.center.lat, p.groundWidth, { signal, busy: (t, art) => busy(t, 0.24, art) });
    w = { source: plan.source, bbox, groundW: p.groundWidth, sea: ne.sea, lakes: ne.lakes, rivers: ne.rivers, fetched: new Date().toISOString() };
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
  const msg = { type: 'build', params: p, dem: demForWorker(dem, transfer), water: water && water.source ? { source: water.source, sea: water.sea, lakes: water.lakes, rivers: water.rivers } : null, track: p.gpx.enabled && S.track ? S.track : null };
  const res = await w.call(msg, transfer, 'build');
  if (S.waterNote) res.warnings.unshift(`Gewässer fehlen: ${S.waterNote}`);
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
  }
  if (j.water && j.water.source) S.water = j.water;
  if (j.track && j.track.segments) S.track = j.track;
  if (!S.track) S.params.gpx.enabled = false;
  return { withData: !!S.dem, auftrag: j.auftrag && typeof j.auftrag === 'object' ? j.auftrag : null };
}
