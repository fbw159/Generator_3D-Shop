// laserdata.js – Laserscan- und amtliche 3D-Daten für die Stadtkarte laden (läuft im Browser).
//
// Für einen Kartenausschnitt werden alle passenden Quellen genutzt:
//   * 3D-Gebäude (LoD2 mit Dachflächen bzw. LoD1 mit gemessener Höhe) – ersetzen die OSM-Gebäude.
//     Wo eine Quelle kein Gebäude kennt (Neubau, Nachbarland ohne Daten), bleibt das OSM-Gebäude.
//   * Geländehöhen aus Laserscan-Geländemodellen (0,5–5 m Raster). Lücken (Landesgrenze, Meer)
//     werden mit den freien Terrain Tiles gefüllt.
// Alle Quellen erlauben Abrufe aus dem Browser (CORS) und dürfen mit Quellenvermerk kommerziell
// genutzt werden. Übersicht mit Lizenzen: DATENQUELLEN.md im Hauptordner.
//
// Ergebnis für den Rechenprozess (model.js):
//   Gebäude: { sources, label, credits: [Vermerk], buildings: [{ id, base, faces: [[ring…]…] }], stats }
//   Gelände: DEM { kind: 'tiles' | 'grid' | 'stack', …, credits: [Vermerk], source }
//   Vermerk: { kurz, lang } (quellen.js), in Aufträgen bis 3.8 ein Text
import { UMRISSE, touches } from './umrisse.js';
import { collectContents, parseContent } from './tiles3d.js';
import { ecefToGeo, projector } from './geodesy.js';
import { mergeRoofFaces } from './roofs.js';
import { readGeoTiff, tiffPart } from './tiff.js';
import { terrarium } from './terrain.js';
import { VERMERK } from './quellen.js';

const D2R = Math.PI / 180;

// ---------------------------------------------------------------------------
// Quellenkatalog. area: grobe Umgebung [süd, west, nord, ost]; ob es dort wirklich Daten gibt,
// zeigt erst der Abruf (die Prüfung in der Seitenleiste macht genau diesen Abruf).
// ---------------------------------------------------------------------------
export const BUILDING_SOURCES = [
  {
    id: 'basemap-de', kind: '3dtiles', country: 'Deutschland', flag: 'DE',
    label: 'Amtliche 3D-Gebäude LoD2 der Länder (basemap.de)',
    area: [47.2, 5.8, 55.1, 15.1], umriss: UMRISSE.DE,
    url: 'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_null.json',
    idProps: ['gml_id'], roof: { prop: 'surface', value: 'roof' },
    credit: VERMERK.bkg('3D-Gebäude LoD2'),
    license: 'CC BY 4.0 (basemap.de, BKG und Vermessungsverwaltungen der Länder)',
  },
  {
    id: 'swisstopo', kind: '3dtiles', country: 'Schweiz', flag: 'CH',
    label: 'swissBUILDINGS3D (swisstopo)',
    area: [45.8, 5.9, 47.85, 10.55],
    url: 'https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json',
    idProps: ['UUID', 'gml:id', 'EGID'],
    credit: VERMERK.swisstopo('swissBUILDINGS3D'),
    license: 'freie Geodaten des Bundes (OGD), Quellenangabe Pflicht',
  },
  {
    id: '3dbag', kind: '3dtiles', country: 'Niederlande', flag: 'NL',
    label: '3D BAG LoD2.2 (TU Delft, 3DGI)',
    area: [50.73, 3.3, 53.6, 7.25],
    // „latest“ statt einer festen Ausgabe: Alte Ausgaben nimmt der Dienst vom Netz (v20250903 war am 23.12.2026 weg)
    url: 'https://data.3dbag.nl/latest/cesium3dtiles/lod22/tileset.json',
    idProps: ['identificatie'],
    credit: VERMERK.dreiDBag,
    license: 'CC BY 4.0 (3DBAG: TU Delft 3D geoinformation group und 3DGI)',
  },
  {
    id: 'bdtopo', kind: 'wfs-lod1', country: 'Frankreich', flag: 'FR',
    label: 'BD TOPO Gebäude mit Messhöhe (IGN)',
    area: [41.3, -5.2, 51.15, 9.6],
    url: 'https://data.geopf.fr/wfs/ows', typeName: 'BDTOPO_V3:batiment',
    credit: VERMERK.ign('BD TOPO®'),
    license: 'Licence Ouverte / Open Licence 2.0 (Etalab)',
  },
];

export const TERRAIN_SOURCES = [
  {
    id: 'basemap-de-dgm5', kind: 'rgbtiles', country: 'Deutschland', flag: 'DE', res: 5,
    label: 'Digitales Geländemodell DGM5 aus dem Laserscan (basemap.de)',
    area: [47.2, 5.8, 55.1, 15.1], umriss: UMRISSE.DE,
    url: 'https://sg.geodatenzentrum.de/gdz_basemapde_3d_gelaende/dgm5_rgb_tiles/{z}/{x}/{y}.png',
    encoding: 'mapbox', tileSize: 512, maxZoom: 15,
    zeroNodata: true, // außerhalb Deutschlands liefert der Dienst Kacheln mit 0 m statt „keine Daten“
    credit: VERMERK.bkg('Geländemodell DGM5'),
    license: 'CC BY 4.0 (basemap.de, BKG und Vermessungsverwaltungen der Länder)',
  },
  {
    id: 'ahn', kind: 'wcs2', country: 'Niederlande', flag: 'NL', res: 0.5,
    label: 'AHN Geländemodell 0,5 m (Rijkswaterstaat, PDOK)',
    area: [50.73, 3.3, 53.6, 7.25],
    url: 'https://service.pdok.nl/rws/ahn/wcs/v1_0', coverage: 'dtm_05m', epsg: 28992, axes: ['x', 'y'],
    credit: VERMERK.ahn,
    license: 'CC0 (Actueel Hoogtebestand Nederland)',
  },
  {
    id: 'swissalti3d', kind: 'stac-cog', country: 'Schweiz', flag: 'CH', res: 2,
    label: 'swissALTI3D Geländemodell 2 m (swisstopo)',
    area: [45.8, 5.9, 47.85, 10.55],
    url: 'https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items', epsg: 2056, gsd: 2,
    credit: VERMERK.swisstopo('swissALTI3D'),
    license: 'freie Geodaten des Bundes (OGD), Quellenangabe Pflicht',
  },
  {
    id: 'rgealti', kind: 'wms-bil', country: 'Frankreich', flag: 'FR', res: 1,
    label: 'RGE ALTI® Geländemodell 1 m (IGN)',
    area: [41.3, -5.2, 51.15, 9.6],
    url: 'https://data.geopf.fr/wms-r', layer: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
    credit: VERMERK.ign('RGE ALTI®'),
    license: 'Licence Ouverte / Open Licence 2.0 (Etalab)',
  },
  {
    id: 'cnig-mdt05', kind: 'wcs2', country: 'Spanien', flag: 'ES', res: 5,
    label: 'MDT05 Geländemodell aus dem Laserscan (IGN España)',
    area: [35.9, -9.4, 43.8, 4.4], // Festland und Balearen (Kanaren: andere Projektion, dort Terrain Tiles)
    url: 'https://servicios.idee.es/wcs-inspire/mdt', coverage: 'Elevacion25830_5', epsg: 25830, axes: ['x', 'y'],
    zeroSea: true, // 0 m auf dem Meer und genauso jenseits der Grenze (zeroIsLand)
    credit: VERMERK.spanienGelaende,
    license: 'CC BY 4.0 (IGN España, CNIG, scne.es)',
  },
  {
    id: 'cuzk-dmr5g', kind: 'arcgis-image', country: 'Tschechien', flag: 'CZ', res: 2,
    label: 'DMR 5G Geländemodell aus dem Laserscan (ČÚZK)',
    area: [48.5, 12.05, 51.06, 18.87],
    url: 'https://ags.cuzk.gov.cz/arcgis2/rest/services/dmr5g/ImageServer/exportImage',
    zeroNodata: true, // auch hier: jenseits der Grenze 0 m
    credit: VERMERK.cuzk('DMR 5G'),
    license: 'CC BY 4.0 (Český úřad zeměměřický a katastrální)',
  },
  {
    id: 'usgs-3dep', kind: 'arcgis-image', country: 'USA', flag: 'US', res: 1, slow: true,
    label: '3DEP Geländemodell aus dem Laserscan (USGS)',
    area: [18.5, -179.5, 71.5, -66.5],
    url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage',
    credit: VERMERK.usgs,
    license: 'gemeinfrei (U.S. Geological Survey)',
  },
  {
    id: 'gsi-dem5a', kind: 'rgbtiles', country: 'Japan', flag: 'JP', res: 5,
    label: 'Geländemodell 5 m aus dem Laserscan (GSI Japan)',
    area: [24, 122.9, 45.6, 146],
    url: 'https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png',
    encoding: 'gsi', tileSize: 256, maxZoom: 15,
    credit: VERMERK.gsi,
    license: 'GSI-Nutzungsbedingungen (Quellenangabe), kompatibel mit CC BY 4.0',
  },
];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
export const overlaps = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);

/** Quellen, deren Gebiet (Kasten, für Deutschland genauer der Umriss) den Ausschnitt berührt (vor der genauen Prüfung). */
export function candidates(bbox) {
  const near = (s) => overlaps(s.area, bbox) && (!s.umriss || touches(s.umriss, bbox));
  return { buildings: BUILDING_SOURCES.filter(near), terrain: TERRAIN_SOURCES.filter(near) };
}

const memo = new Map(); // URL -> Promise (JSON-Dateien und kleine Abfragen)

function abortable(signal) {
  if (signal && signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
}

export async function fetchOk(url, { signal, timeout = 60000, init } = {}) {
  abortable(signal);
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { ...(init || {}), signal: ctl.signal, mode: 'cors' });
    if (!r.ok) {
      const err = new Error(`${new URL(url).host} antwortet mit ${r.status}`);
      err.status = r.status;
      throw err;
    }
    return r;
  } catch (e) {
    if (signal && signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    if (e.name === 'AbortError') throw Object.assign(new Error(`${new URL(url).host} antwortet nicht (Zeitüberschreitung)`), { timeout: true });
    throw e;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export function getJson(url, ctx = {}) {
  if (!memo.has(url)) {
    const p = (async () => {
      const r = await fetchOk(url, ctx);
      const j = JSON.parse(await r.text()); // manche Server melden binary/octet-stream
      return j;
    })();
    p.catch(() => memo.delete(url));
    memo.set(url, p);
  }
  return memo.get(url);
}

export async function getBuffer(url, ctx = {}) {
  const r = await fetchOk(url, ctx);
  const len = +r.headers.get('content-length') || 0;
  if (!r.body || !ctx.onBytes) {
    const b = await r.arrayBuffer();
    if (ctx.onBytes) ctx.onBytes(b.byteLength, len);
    return b;
  }
  const reader = r.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    ctx.onBytes(value.length, len);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

/** Stück einer Datei (HTTP-Range). Liefert der Server die ganze Datei, wird abgebrochen (mehrere GB). */
export async function getRange(url, from, len, ctx = {}) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  abortable(ctx.signal);
  if (ctx.signal) ctx.signal.addEventListener('abort', stop, { once: true });
  try {
    const r = await fetchOk(url, { ...ctx, signal: ctl.signal, init: { headers: { Range: `bytes=${from}-${from + len - 1}` } } });
    if (r.status !== 206) { ctl.abort(); throw new Error(`${new URL(url).host} liefert keine Teilstücke`); }
    return await r.arrayBuffer();
  } catch (e) {
    if (ctx.signal && ctx.signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    throw e;
  } finally {
    if (ctx.signal) ctx.signal.removeEventListener('abort', stop);
  }
}

/** Aufgaben mit begrenzter Parallelität abarbeiten. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
  return out;
}

export const yieldUi = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------------------
// Dekoder für komprimierte 3D-Kacheln (werden erst geladen, wenn nötig)
// ---------------------------------------------------------------------------
let decoders = null;
export function setDecoders(d) { decoders = d; }

// ---------------------------------------------------------------------------
// Gebäude
// ---------------------------------------------------------------------------
export function expand(b, m) {
  const dLat = m / 111000, dLon = m / (111000 * Math.cos(((b[0] + b[2]) / 2) * D2R));
  return [b[0] - dLat, b[1] - dLon, b[2] + dLat, b[3] + dLon];
}

/** Prüfen, ob eine Gebäudequelle im Ausschnitt Kacheln hat (für die Anzeige in der Seitenleiste). */
export async function probeBuildings(src, bbox, ctx = {}) {
  if (src.kind === '3dtiles') {
    const list = await collectContents(src.url, bbox, { fetchJson: (u) => getJson(u, ctx), maxJson: 120, onMissing: () => {} });
    return { tiles: list.length };
  }
  if (src.kind === 'wfs-lod1') {
    const j = await getJson(wfsUrl(src, bbox, 1), ctx);
    return { tiles: (j.features || []).length };
  }
  return { tiles: 0 };
}

function wfsUrl(src, bbox, count) {
  const [s, w, n, e] = bbox.map((v) => +v.toFixed(7));
  return `${src.url}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${encodeURIComponent(src.typeName)}`
    + `&BBOX=${s},${w},${n},${e},urn:ogc:def:crs:EPSG::4326&SRSNAME=EPSG:4326&OUTPUTFORMAT=application/json&COUNT=${count}`;
}

/**
 * Gebäude aus allen Quellen laden, die den Ausschnitt abdecken.
 * ctx: { signal, onProgress(text, frac), onWarn(text, ausfall) }. Rückgabe null, wenn keine Quelle Gebäude liefert.
 * ausfall (seit 3.9): { was: 'Gebäude', land, quelle, grund, teile, spaeter } – die Quelle fehlt ganz oder (teile > 0)
 * in Teilen; spaeter: Ein neuer Versuch kann helfen (Server nicht erreichbar), sonst fehlt die Datei beim Amt.
 */
export async function loadBuildings(bbox, ctx = {}) {
  const box = expand(bbox, 25);
  const srcs = candidates(bbox).buildings;
  const all = new Map();
  const used = [];
  const stats = { tiles: 0, bytes: 0, triangles: 0, roofTriangles: 0, sources: {} };
  for (const src of srcs) {
    let n0 = all.size;
    try {
      if (src.kind === '3dtiles') await load3dTiles(src, box, all, stats, ctx);
      else if (src.kind === 'wfs-lod1') await loadWfsLod1(src, box, all, stats, ctx);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      stats.sources[src.id] = { error: e.message };
      if (ctx.onWarn) ctx.onWarn(`${src.label}: ${e.message}`, { was: 'Gebäude', land: src.country, quelle: src.label, grund: e.message, teile: 0, spaeter: !gone(e) });
      continue;
    }
    const n = all.size - n0;
    stats.sources[src.id] = { buildings: n, ...(stats.missing && stats.missing[src.id] ? { missing: stats.missing[src.id] } : {}) };
    if (n) used.push(src);
  }
  if (!used.length) return null;
  // Dachflächen bilden, nur Gebäude im Ausschnitt
  if (ctx.onProgress) ctx.onProgress('Dachflächen zusammensetzen …', 0.95);
  const buildings = [];
  let k = 0;
  for (const b of all.values()) {
    if (++k % 400 === 0) await yieldUi();
    if (b.flat) { buildings.push(b.flat); continue; }
    b.seen = null;
    const t = b.tris;
    if (!t.length) continue;
    let s = 90, w = 180, n = -90, e = -180;
    for (let i = 0; i < t.length; i += 3) { s = Math.min(s, t[i]); n = Math.max(n, t[i]); w = Math.min(w, t[i + 1]); e = Math.max(e, t[i + 1]); }
    if (!overlaps([s, w, n, e], box)) continue;
    const faces = mergeRoofFaces(t).map((f) => f.map(roundRing));
    if (faces.length) buildings.push({ id: b.id, base: +b.base.toFixed(2), faces });
  }
  return {
    sources: used.map((s) => s.id),
    label: used.map((s) => s.label).join(' · '),
    credits: used.map((s) => s.credit),
    buildings,
    stats: { ...stats, buildings: buildings.length },
  };
}

function roundRing(r) {
  const o = new Array(r.length);
  for (let i = 0; i < r.length; i += 3) {
    o[i] = Math.round(r[i] * 1e7) / 1e7;
    o[i + 1] = Math.round(r[i + 1] * 1e7) / 1e7;
    o[i + 2] = Math.round(r[i + 2] * 100) / 100;
  }
  return o;
}

/** Fehlt die Datei beim Anbieter (404, 410, 403 bei Speicherdiensten)? Dann hilft auch ein neuer Versuch nicht. */
const gone = (e) => e.status === 404 || e.status === 410 || e.status === 403;

async function load3dTiles(src, box, all, stats, ctx) {
  const say = (t, f) => ctx.onProgress && ctx.onProgress(t, f);
  say(`${src.country}: 3D-Gebäude suchen …`, 0.02);
  // Fehlende Teile (seit 3.9): Fehlt beim Amt ein Teilverzeichnis oder eine Kachel, kommen dort die Häuser aus
  // OpenStreetMap – bis 3.8 fielen dann alle amtlichen Häuser der Karte weg (Görlitz: t_1347.json antwortet mit 404)
  let lost = 0, later = false, why = '';
  const miss = (e) => { lost++; why = why || e.message; if (!gone(e)) later = true; };
  const list = await collectContents(src.url, box, {
    fetchJson: (u) => again(() => getJson(u, ctx), ctx),
    onJson: (n) => say(`${src.country}: 3D-Gebäude suchen (${n} Verzeichnisse) …`, 0.03),
    onMissing: (u, e) => miss(e),
  });
  if (list.length > 400) throw new Error(`Ausschnitt zu groß (${list.length} Kacheln)`);
  let done = 0, bytes = 0;
  const parseOne = async (c, ci) => {
    let meshes;
    try {
      const buf = await again(() => getBuffer(c.url, { ...ctx, onBytes: (n) => { bytes += n; stats.bytes += n; } }), ctx);
      stats.tiles++;
      try {
        meshes = parseContent(buf, { transform: c.transform, up: c.up, decoders });
      } catch (e) {
        // komprimierte Kacheln: Dekoder erst bei Bedarf laden, dann noch einmal
        const want = /Draco/.test(e.message) ? 'draco' : /meshopt/.test(e.message) ? 'meshopt' : null;
        if (!want || !ctx.loadDecoder) throw e;
        decoders = { ...(decoders || {}), [want]: await ctx.loadDecoder(want) };
        meshes = parseContent(buf, { transform: c.transform, up: c.up, decoders });
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      miss(e);
      return;
    }
    addMeshes(src, meshes, ci, all, stats);
    done++;
    say(`${src.country}: 3D-Gebäude laden … ${done}/${list.length} Kacheln, ${(bytes / 1e6).toFixed(1)} MB`, 0.05 + 0.85 * (done / list.length));
    await yieldUi();
  };
  await pool(list, 4, parseOne);
  if (!lost) return;
  if (!done) throw Object.assign(new Error(why), later ? {} : { status: 404 }); // nichts bekommen: wie eine Quelle, die nicht antwortet
  (stats.missing = stats.missing || {})[src.id] = lost;
  if (ctx.onWarn) ctx.onWarn(`${src.label}: ${lost} Teile fehlen (${why})`, { was: 'Gebäude', land: src.country, quelle: src.label, grund: why, teile: lost, spaeter: later });
}

/** Ein zweiter Versuch, wenn der Server gerade nicht antwortet (nicht, wenn es die Datei nicht gibt). */
async function again(fn, ctx) {
  try {
    return await fn();
  } catch (e) {
    if (e.name === 'AbortError' || e.timeout || gone(e)) throw e; // Zeitgrenze (60 s) nicht zweimal abwarten
    await new Promise((r) => setTimeout(r, ctx.pause == null ? 1500 : ctx.pause));
    abortable(ctx.signal);
    return fn();
  }
}

function addMeshes(src, meshes, ci, all, stats) {
  for (const m of meshes) {
    const P = m.pos, idx = m.idx, nV = P.length / 3;
    const geo = new Float64Array(nV * 3);
    for (let i = 0; i < nV; i++) {
      const g = ecefToGeo(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      geo[i * 3] = g[0]; geo[i * 3 + 1] = g[1]; geo[i * 3 + 2] = g[2];
    }
    const props = m.props || {};
    let ids = null;
    for (const p of src.idProps || []) if (props[p]) { ids = props[p]; break; }
    const surf = src.roof && props[src.roof.prop] ? props[src.roof.prop] : null;
    const nT = idx.length / 3;
    stats.triangles += nT;
    for (let t = 0; t < nT; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const fid = m.fid ? Math.round(m.fid[a]) : 0;
      const id = ids && ids[fid] != null && ids[fid] !== '' ? String(ids[fid]) : `${src.id}:${ci}:${m.node || ''}:${fid}`;
      let B = all.get(id);
      if (!B) { B = { id, base: Infinity, tris: [], cand: [] }; all.set(id, B); }
      const ha = geo[a * 3 + 2], hb = geo[b * 3 + 2], hc = geo[c * 3 + 2];
      B.base = Math.min(B.base, ha, hb, hc);
      // Flächennormale (ECEF) gegen die Lotrichtung
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
      const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const L = Math.hypot(nx, ny, nz);
      if (L < 1e-6) continue;
      const la = geo[a * 3] * D2R, lo = geo[a * 3 + 1] * D2R;
      const up = (nx * Math.cos(la) * Math.cos(lo) + ny * Math.cos(la) * Math.sin(lo) + nz * Math.sin(la)) / L;
      let isRoof;
      if (surf) isRoof = surf[fid] === src.roof.value && Math.abs(up) > 0.02;
      else isRoof = Math.abs(up) > 0.2;
      if (!isRoof) continue;
      // Dreieck mit Blick nach oben speichern
      const v = up > 0 ? [a, b, c] : [a, c, b];
      const tri = [];
      for (const q of v) tri.push(geo[q * 3], geo[q * 3 + 1], geo[q * 3 + 2]);
      // beidseitig gespeicherte Flächen (z. B. swisstopo: Vorder- und Rückseite) nur einmal
      const tk = triKey(tri);
      if (!B.seen) B.seen = new Set();
      if (B.seen.has(tk)) continue;
      B.seen.add(tk);
      if (surf) { for (const x of tri) B.tris.push(x); }
      else B.cand.push({ tri, mean: (ha + hb + hc) / 3, down: up < 0 });
      stats.roofTriangles++;
    }
  }
  // ohne Flächenart: waagerechte Flächen am Boden sind Grundflächen, keine Dächer
  if (!src.roof) {
    for (const B of all.values()) {
      if (!B.cand || !B.cand.length) continue;
      for (const c of B.cand) if (c.mean > B.base + 0.4) for (const x of c.tri) B.tris.push(x);
      B.cand = [];
    }
  }
}

/** Schlüssel eines Dreiecks unabhängig von Startpunkt und Umlaufsinn (auf 1 cm). */
function triKey(t) {
  const k = [];
  for (let i = 0; i < 9; i += 3) k.push(Math.round(t[i] * 1e7) + ':' + Math.round(t[i + 1] * 1e7) + ':' + Math.round(t[i + 2] * 100));
  k.sort();
  return k.join('|');
}

/** Frankreich: Gebäudegrundrisse mit gemessener Höhe (LoD1, flaches Dach). */
async function loadWfsLod1(src, box, all, stats, ctx) {
  const say = (t, f) => ctx.onProgress && ctx.onProgress(t, f);
  let start = 0;
  const page = 2000;
  let n = 0;
  for (let round = 0; round < 40; round++) {
    say(`${src.country}: Gebäude laden … ${n}`, 0.1 + Math.min(0.8, round * 0.08));
    const r = await fetchOk(wfsUrl(src, box, page) + `&STARTINDEX=${start}`, ctx);
    const txt = await r.text();
    stats.bytes += txt.length;
    const j = JSON.parse(txt);
    const feats = j.features || [];
    for (const f of feats) {
      const p = f.properties || {};
      const h = +p.hauteur;
      if (!(h > 0) || !f.geometry) continue;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
      let base = Number.isFinite(+p.altitude_minimale_sol) ? +p.altitude_minimale_sol : 0;
      const faces = [];
      for (const poly of polys) {
        const rings = poly.map((ring) => {
          const o = [];
          for (const q of ring.slice(0, -1)) o.push(Math.round(q[1] * 1e7) / 1e7, Math.round(q[0] * 1e7) / 1e7, Math.round((base + h) * 100) / 100);
          return o;
        }).filter((x) => x.length >= 9);
        if (rings.length) faces.push(rings);
      }
      if (faces.length) { all.set(`${src.id}:${f.id || p.cleabs}`, { flat: { id: String(p.cleabs || f.id), base, faces } }); n++; }
    }
    if (feats.length < page) break;
    start += page;
  }
}

// ---------------------------------------------------------------------------
// Gelände
// ---------------------------------------------------------------------------
export const lon2tile = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const lat2tile = (lat, z) => { const r = lat * D2R; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };

/** Bild (PNG) zu RGBA-Pixeln (Browser: createImageBitmap + Canvas; Tests: ctx.decodePng). */
export async function rgba(buf, ctx) {
  if (ctx.decodePng) return ctx.decodePng(buf);
  const bmp = await createImageBitmap(new Blob([buf]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const c2 = cv.getContext('2d', { willReadFrequently: true });
  c2.drawImage(bmp, 0, 0);
  return { w: bmp.width, h: bmp.height, data: c2.getImageData(0, 0, bmp.width, bmp.height).data };
}

export function decodePixel(enc, R, G, B, A) {
  if (enc === 'mapbox') {
    if (A === 0) return NaN;
    const v = -10000 + (R * 65536 + G * 256 + B) * 0.1;
    return v <= -9999 ? NaN : v;
  }
  if (enc === 'terrarium') return terrarium(R, G, B);
  if (enc === 'gsi') {
    if (A === 0) return NaN;
    const x = R * 65536 + G * 256 + B;
    if (x === 8388608) return NaN;
    return x < 8388608 ? x * 0.01 : (x - 16777216) * 0.01;
  }
  return NaN;
}

/** Zoomstufe so, dass ein Pixel etwa so groß ist wie die Rasterweite des Geländes im Modell. */
function pickZoom(src, bbox, cellM) {
  const lat = (bbox[0] + bbox[2]) / 2;
  const target = Math.max(src.res || 1, cellM / 1.5);
  const scale = src.tileSize / 256;
  let z = Math.round(Math.log2((156543.03 * Math.cos(lat * D2R)) / scale / target));
  z = Math.max(8, Math.min(src.maxZoom, z));
  // höchstens 36 Kacheln
  for (; z > 8; z--) {
    const nx = Math.floor(lon2tile(bbox[3], z)) - Math.floor(lon2tile(bbox[1], z)) + 1;
    const ny = Math.floor(lat2tile(bbox[0], z)) - Math.floor(lat2tile(bbox[2], z)) + 1;
    if (nx * ny <= 36) break;
  }
  return z;
}

async function loadRgbTiles(src, bbox, cellM, ctx) {
  const z = pickZoom(src, bbox, cellM);
  const tx0 = Math.floor(lon2tile(bbox[1], z)), tx1 = Math.floor(lon2tile(bbox[3], z));
  const ty0 = Math.floor(lat2tile(bbox[2], z)), ty1 = Math.floor(lat2tile(bbox[0], z));
  const TS = src.tileSize, nx = tx1 - tx0 + 1, ny = ty1 - ty0 + 1;
  const w = nx * TS, h = ny * TS;
  const data = new Float32Array(w * h).fill(NaN);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
  let done = 0, missing = 0;
  await pool(jobs, 6, async ([tx, ty]) => {
    let buf;
    try {
      buf = await getBuffer(src.url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty), ctx);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (e.status === 404 || e.status === 204) { missing++; return; } // keine Daten (z. B. Ausland)
      throw e;
    }
    const img = await rgba(buf, ctx);
    if (img.w !== TS || img.h !== TS) { missing++; return; } // unerwartetes Bild (z. B. Platzhalter): wie fehlend
    const ox = (tx - tx0) * TS, oy = (ty - ty0) * TS;
    for (let y = 0; y < img.h && y < TS; y++) for (let x = 0; x < img.w && x < TS; x++) {
      const i = (y * img.w + x) * 4;
      const R = img.data[i], Gc = img.data[i + 1], B = img.data[i + 2];
      data[(oy + y) * w + ox + x] = src.zeroNodata && R * 65536 + Gc * 256 + B === 100000 ? NaN : decodePixel(src.encoding, R, Gc, B, img.data[i + 3]);
    }
    done++;
    if (ctx.onProgress) ctx.onProgress(`Gelände (${src.country}) laden … ${Math.round((done / jobs.length) * 100)} %`, 0.2 + 0.1 * (done / jobs.length));
  });
  // Am Rand der Daten mischt der Dienst echte Höhen mit der 0-m-Füllung: zwei Pixel daneben verwerfen
  if (src.zeroNodata) erodeData(data, w, h, 2);
  // Kacheln mit 512 Pixeln entsprechen 256er-Kacheln eine Zoomstufe tiefer (Format von fetchDem)
  const f = TS / 256;
  return { kind: 'tiles', z: z + Math.log2(f), tx0: tx0 * f, ty0: ty0 * f, w, h, data, bbox, missingTiles: missing };
}

/** Gültige Werte im Abstand r (Pixel) von einer Lücke ebenfalls verwerfen. */
function erodeData(data, w, h, r) {
  const gap = new Uint8Array(w * h);
  let any = false;
  for (let i = 0; i < gap.length; i++) if (!Number.isFinite(data[i])) { gap[i] = 1; any = true; }
  if (!any) return;
  // waagerecht und senkrecht ausdehnen (Quadrat 2r+1)
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let g = 0;
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r) && !g; k++) g = gap[y * w + k];
    tmp[y * w + x] = g;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!Number.isFinite(data[y * w + x])) continue;
    let g = 0;
    for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r) && !g; k++) g = tmp[k * w + x];
    if (g) data[y * w + x] = NaN;
  }
}

export function projBox(epsg, bbox) {
  const fwd = projector(epsg);
  const pts = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) pts.push(fwd(bbox[0] + ((bbox[2] - bbox[0]) * i) / 4, bbox[1] + ((bbox[3] - bbox[1]) * j) / 4));
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

function gridFromTiff(t, epsg) {
  return { kind: 'grid', epsg: t.epsg || epsg, x0: t.x0, y1: t.y1, dx: t.dx, dy: t.dy, nx: t.width, ny: t.height, data: t.data };
}

/** WCS 2.0 GetCoverage (GeoTIFF) im Landeskoordinatensystem. */
export async function loadWcs2(src, bbox, cellM, ctx) {
  const [x0, y0, x1, y1] = projBox(src.epsg, bbox);
  const res = Math.max(src.res, cellM / 1.5);
  let sx = Math.ceil((x1 - x0) / res), sy = Math.ceil((y1 - y0) / res);
  const k = Math.max(1, Math.max(sx, sy) / 2500);
  sx = Math.max(16, Math.round(sx / k)); sy = Math.max(16, Math.round(sy / k));
  const [ax, ay] = src.axes || ['x', 'y'];
  // GeoServer benennt die Bildachsen i und j und kann die Antwort packen (etwa halbe Größe)
  const size = src.server === 'geoserver' ? `i(${sx}),j(${sy})&COMPRESSION=DEFLATE` : `${ax}(${sx}),${ay}(${sy})`;
  const url = `${src.url}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${src.coverage}&FORMAT=image/tiff`
    + `&SUBSET=${ax}(${x0.toFixed(2)},${x1.toFixed(2)})&SUBSET=${ay}(${y0.toFixed(2)},${y1.toFixed(2)})&SCALESIZE=${size}`;
  if (ctx.onProgress) ctx.onProgress(`Gelände (${src.country}) laden …`, 0.22);
  const buf = await getBuffer(url, { ...ctx, timeout: 90000 });
  return gridFromTiff(readGeoTiff(tiffPart(buf), { epsg: src.epsg }), src.epsg);
}

/** Schweiz: 1-km-Kacheln (Cloud-Optimized GeoTIFF) über die STAC-Suche, zu einem Raster zusammengesetzt. */
async function loadStacCog(src, bbox, cellM, ctx) {
  const url = `${src.url}?bbox=${bbox[1]},${bbox[0]},${bbox[3]},${bbox[2]}&limit=100`;
  const j = await getJson(url, ctx);
  const items = j.features || [];
  if (!items.length) return null;
  if (items.length > 64) throw new Error('Ausschnitt für swissALTI3D zu groß');
  // neueste Ausgabe je Kachel (gleiche Kachelnummer, verschiedene Jahre)
  const byTile = new Map();
  for (const it of items) {
    const m = it.id.match(/_(\d{4})_(\d+-\d+)$/);
    const key = m ? m[2] : it.id, yr = m ? +m[1] : 0;
    if (!byTile.has(key) || byTile.get(key).yr < yr) byTile.set(key, { it, yr });
  }
  const tiles = [];
  let done = 0;
  const list = [...byTile.values()];
  await pool(list, 4, async ({ it }) => {
    const a = Object.values(it.assets).find((x) => x['eo:gsd'] === src.gsd && /tiff/.test(x.type || '')) || Object.values(it.assets).find((x) => /\.tif$/.test(x.href));
    if (!a) return;
    const buf = await getBuffer(a.href, ctx);
    tiles.push(readGeoTiff(buf, { epsg: src.epsg }));
    done++;
    if (ctx.onProgress) ctx.onProgress(`Gelände (${src.country}) laden … ${done}/${list.length}`, 0.2 + 0.1 * (done / list.length));
  });
  if (!tiles.length) return null;
  const dx = tiles[0].dx, dy = tiles[0].dy;
  const X0 = Math.min(...tiles.map((t) => t.x0)), Y1 = Math.max(...tiles.map((t) => t.y1));
  const X1 = Math.max(...tiles.map((t) => t.x0 + t.width * t.dx)), Y0 = Math.min(...tiles.map((t) => t.y1 - t.height * t.dy));
  const nx = Math.round((X1 - X0) / dx), ny = Math.round((Y1 - Y0) / dy);
  const data = new Float32Array(nx * ny).fill(NaN);
  for (const t of tiles) {
    const ox = Math.round((t.x0 - X0) / dx), oy = Math.round((Y1 - t.y1) / dy);
    for (let y = 0; y < t.height; y++) data.set(t.data.subarray(y * t.width, (y + 1) * t.width), (oy + y) * nx + ox);
  }
  return { kind: 'grid', epsg: src.epsg, x0: X0, y1: Y1, dx, dy, nx, ny, data };
}

/** ArcGIS ImageServer exportImage in WGS84 (Tschechien, USA). */
export async function loadArcgis(src, bbox, cellM, ctx) {
  const lat = (bbox[0] + bbox[2]) / 2;
  const wM = (bbox[3] - bbox[1]) * 111320 * Math.cos(lat * D2R), hM = (bbox[2] - bbox[0]) * 110574;
  const res = Math.max(src.res, cellM / 1.5);
  const k = Math.max(1, Math.max(wM, hM) / res / 2000);
  const sx = Math.max(16, Math.round(wM / res / k)), sy = Math.max(16, Math.round(hM / res / k));
  // adjustAspectRatio=false: Sonst dehnt der Dienst den Ausschnitt nach Norden und Süden, bis die Bildpunkte in
  // Grad quadratisch sind (in Prag um 55 %, in New York um 32 %) – bis 3.1 lag das Gelände dort deshalb falsch
  const url = `${src.url}?bbox=${bbox[1]},${bbox[0]},${bbox[3]},${bbox[2]}&bboxSR=4326&imageSR=4326&size=${sx},${sy}&adjustAspectRatio=false`
    + '&format=tiff&pixelType=F32&noDataInterpretation=esriNoDataMatchAny&interpolation=RSP_BilinearInterpolation&compression=None&f=image';
  if (ctx.onProgress) ctx.onProgress(`Gelände (${src.country}) laden …${src.slow ? ' (der Dienst braucht etwas)' : ''}`, 0.22);
  const buf = await getBuffer(url, { ...ctx, timeout: 120000 });
  const t = readGeoTiff(buf, { epsg: 4326 });
  if (src.zeroNodata) for (let i = 0; i < t.data.length; i++) if (t.data[i] === 0) t.data[i] = NaN;
  // Lage aus der Datei; ohne Angabe darin gilt der angefragte Ausschnitt
  const own = t.epsg === 4326 && t.dx < 0.1 && t.dy < 0.1 && t.x0 !== 0;
  const at = own ? t : { x0: bbox[1], y1: bbox[2], dx: (bbox[3] - bbox[1]) / t.width, dy: (bbox[2] - bbox[0]) / t.height };
  return { kind: 'grid', epsg: 4326, x0: at.x0, y1: at.y1, dx: at.dx, dy: at.dy, nx: t.width, ny: t.height, data: t.data };
}

/** WMS mit Rohdaten (BIL, Float32) in WGS84 (Frankreich). */
async function loadWmsBil(src, bbox, cellM, ctx) {
  const lat = (bbox[0] + bbox[2]) / 2;
  const wM = (bbox[3] - bbox[1]) * 111320 * Math.cos(lat * D2R), hM = (bbox[2] - bbox[0]) * 110574;
  const res = Math.max(src.res, cellM / 1.5);
  const k = Math.max(1, Math.max(wM, hM) / res / 2000);
  const W = Math.max(16, Math.round(wM / res / k)), H = Math.max(16, Math.round(hM / res / k));
  const url = `${src.url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${src.layer}&STYLES=&CRS=EPSG:4326`
    + `&BBOX=${bbox[0]},${bbox[1]},${bbox[2]},${bbox[3]}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/x-bil;bits=32`;
  if (ctx.onProgress) ctx.onProgress(`Gelände (${src.country}) laden …`, 0.22);
  const buf = await getBuffer(url, { ...ctx, timeout: 90000 });
  if (buf.byteLength !== W * H * 4) throw new Error('unerwartete Antwort des Geländedienstes');
  const f = new Float32Array(buf.slice(0));
  for (let i = 0; i < f.length; i++) if (!(f[i] > -1000 && f[i] < 1e5)) f[i] = NaN;
  // Am Rand der Daten mischt der Dienst echte Höhen mit „keine Daten“ (−99.999): einzelne Löcher, bis 3.500 m tief.
  // Zwei Bildpunkte und mindestens 10 m weit verwerfen (feiner als 5 m sind die Höhen im Gebirge oft nicht)
  erodeData(f, W, H, Math.max(2, Math.ceil((10 * W) / wM)));
  return { kind: 'grid', epsg: 4326, x0: bbox[1], y1: bbox[2], dx: (bbox[3] - bbox[1]) / W, dy: (bbox[2] - bbox[0]) / H, nx: W, ny: H, data: f };
}

const TERRAIN_LOADERS = { rgbtiles: loadRgbTiles, wcs2: loadWcs2, 'stac-cog': loadStacCog, 'arcgis-image': loadArcgis, 'wms-bil': loadWmsBil };

/**
 * Anteil gültiger Höhen eines Rasters im Ausschnitt (Stichprobe). Ein Raster mit überall genau
 * derselben Höhe gilt als leer: so liefern manche Dienste „keine Daten“ (z. B. 0 m außerhalb des Landes).
 */
export function coverage(dem, bbox, sampler) {
  let ok = 0, n = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
    const v = sampler(bbox[0] + ((bbox[2] - bbox[0]) * i) / 20, bbox[1] + ((bbox[3] - bbox[1]) * j) / 20);
    n++;
    if (Number.isFinite(v)) { ok++; if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  if (ok > 20 && hi - lo < 0.01) return 0;
  return ok / n;
}

/** Rasterweite eines geladenen Höhenmodells in m (ungefähr). */
function demCellM(dem, lat) {
  const c = Math.cos(lat * D2R);
  if (dem.kind === 'tiles') return (156543.03 * c) / 2 ** dem.z;
  if (dem.kind === 'grid') {
    if (dem.epsg === 4326 || dem.epsg === 4258 || dem.epsg === 4269) return Math.abs(dem.dx) * 111320 * c;
    if (dem.epsg === 3857) return Math.abs(dem.dx) * c;
    return Math.abs(dem.dx);
  }
  return 1;
}

/**
 * Lücken innerhalb einer Quelle füllen (Gebäude und Wasser im Geländemodell ohne Höhe, einzelne
 * fehlende Kacheln): von den Rändern her mit dem Mittel der Nachbarn, höchstens maxM weit.
 * Was weiter weg liegt (Ausland, offenes Meer), bleibt leer und kommt aus der nächsten Quelle.
 */
export function inpaint(data, nx, ny, rounds, blocked = null) {
  const N = nx * ny;
  const has = new Uint8Array(N), queued = new Uint8Array(N);
  let missing = 0;
  for (let q = 0; q < N; q++) { if (Number.isFinite(data[q])) has[q] = 1; else missing++; }
  if (blocked) for (let q = 0; q < N; q++) if (blocked[q]) queued[q] = 1; // nie füllen
  if (!missing || missing === N) return 0;
  let front = [];
  const near = (q) => {
    const i = q % nx;
    return (i > 0 && has[q - 1]) || (i < nx - 1 && has[q + 1]) || (q >= nx && has[q - nx]) || (q < N - nx && has[q + nx]);
  };
  for (let q = 0; q < N; q++) if (!has[q] && !queued[q] && near(q)) { front.push(q); queued[q] = 1; }
  let filled = 0;
  for (let r = 0; r < rounds && front.length; r++) {
    const vals = new Float64Array(front.length);
    for (let k = 0; k < front.length; k++) {
      const q = front[k], i = q % nx;
      let s = 0, n = 0;
      if (i > 0 && has[q - 1]) { s += data[q - 1]; n++; }
      if (i < nx - 1 && has[q + 1]) { s += data[q + 1]; n++; }
      if (q >= nx && has[q - nx]) { s += data[q - nx]; n++; }
      if (q < N - nx && has[q + nx]) { s += data[q + nx]; n++; }
      vals[k] = s / n;
    }
    const next = [];
    for (let k = 0; k < front.length; k++) { data[front[k]] = vals[k]; has[front[k]] = 1; }
    filled += front.length;
    for (const q of front) {
      const i = q % nx;
      for (const p of [i > 0 ? q - 1 : -1, i < nx - 1 ? q + 1 : -1, q >= nx ? q - nx : -1, q < N - nx ? q + nx : -1]) {
        if (p >= 0 && !has[p] && !queued[p]) { queued[p] = 1; next.push(p); }
      }
    }
    front = next;
  }
  return filled;
}

/**
 * Lücken einer Quelle füllen: Löcher mitten in den Daten (Gebäude und Gewässer im Geländemodell)
 * ganz, Lücken am Rand des Rasters (Ausland, offenes Meer) nur edgeRounds Zellen weit – dort folgt
 * die nächste Quelle. rim: optionale Liste, die diese Randzellen aufnimmt. Rückgabe: Zahl der gefüllten Zellen.
 */
export function fillHoles(data, nx, ny, edgeRounds, rim = null) {
  const N = nx * ny;
  // Lücken, die den Rand berühren (4er-Nachbarschaft, Flutfüllung vom Rand aus)
  const outside = new Uint8Array(N);
  const stack = [];
  const seed = (q) => { if (!outside[q] && !Number.isFinite(data[q])) { outside[q] = 1; stack.push(q); } };
  for (let x = 0; x < nx; x++) { seed(x); seed((ny - 1) * nx + x); }
  for (let y = 0; y < ny; y++) { seed(y * nx); seed(y * nx + nx - 1); }
  while (stack.length) {
    const q = stack.pop(), i = q % nx;
    if (i > 0) seed(q - 1);
    if (i < nx - 1) seed(q + 1);
    if (q >= nx) seed(q - nx);
    if (q < N - nx) seed(q + nx);
  }
  const inner = inpaint(data, nx, ny, nx + ny, outside);
  const edge = inpaint(data, nx, ny, edgeRounds);
  if (rim && edge) for (let q = 0; q < N; q++) if (outside[q] && Number.isFinite(data[q])) rim.push(q);
  return inner + edge;
}

const EDGE_M = 30; // so weit wird eine Quelle über ihren Rand hinaus fortgesetzt

/**
 * Steht die 0 einer Quelle (near) auch für Land, das ihr fehlt, statt nur für das Meer? Ja, wenn dort nach einem zweiten
 * Modell (far) irgendwo eine ganze Fläche über 5 m hoch liegt: ein Quadrat von einem Zwölftel der Karte, 100–250 m.
 * Klippen und Kaimauern sind schmaler; an ihnen ist das gröbere zweite Modell nur unscharf.
 */
export function zeroIsLand(near, far, bbox) {
  const wM = (bbox[3] - bbox[1]) * 111320 * Math.cos(((bbox[0] + bbox[2]) / 2) * D2R), hM = (bbox[2] - bbox[0]) * 110574, big = Math.max(wM, hM);
  const need = Math.max(100, Math.min(250, big / 12)), step = Math.max(need / 4, big / 150), k = Math.ceil(need / step) + 1;
  const nx = Math.ceil(wM / step), ny = Math.ceil(hM / step);
  let last = new Uint8Array(nx + 2);
  for (let j = 0; j <= ny; j++) {
    const row = new Uint8Array(nx + 2); // Kantenlänge des größten Quadrats, das in diesem Punkt endet
    for (let i = 0; i <= nx; i++) {
      const la = bbox[0] + ((bbox[2] - bbox[0]) * j) / ny, lo = bbox[1] + ((bbox[3] - bbox[1]) * i) / nx;
      if (near(la, lo) !== 0 || !(far(la, lo) > 5)) continue;
      row[i + 1] = 1 + Math.min(row[i], last[i], last[i + 1]);
      if (row[i + 1] >= k) return true;
    }
    last = row;
  }
  return false;
}

/**
 * Laserscan-Gelände für den Ausschnitt. cellM: Rasterweite des Geländes im Modell (m).
 * makeSampler: aus terrain.js (für die Abdeckungsprüfung). fallback: async () => DEM der Terrain Tiles.
 * more: optional async (bbox, cellM, genutzte Quellen, ctx) => DEM oder null – weitere Quelle für Lücken.
 * exactEdge: Liefert „more“ etwas, endet jede Quelle davor genau an ihrem Rand, statt sich EDGE_M weit fortzusetzen –
 * im Gebirge stünde dort sonst eine Stufe von einigen zehn Metern (Topografie, Watzmann).
 * direct: auch die eigenen Dienste der Länder fragen (false: nur „more“).
 * Rückgabe: DEM (ein Raster oder ein Stapel mit Terrain Tiles als Lückenfüller) oder null.
 */
export async function loadTerrain(bbox, cellM, { makeSampler, fallback, more, exactEdge = false, direct = true, ...ctx } = {}) {
  const box = expand(bbox, Math.max(20, cellM * 4));
  const layers = [], used = [], rims = [];
  let tt = null;
  const tiles = () => (tt = tt || fallback()); // höchstens einmal laden
  /** Eine Quelle laden; true, wenn sie den ganzen Ausschnitt abdeckt. */
  const take = async (src) => {
    try {
      const dem = await TERRAIN_LOADERS[src.kind](src, box, cellM, ctx);
      if (!dem) return false;
      // erst prüfen, ob die Quelle hier überhaupt Daten hat, dann Lücken (Gebäude, Wasser) füllen
      if (coverage(dem, bbox, makeSampler(dem)) < 0.02) return false;
      if (src.zeroSea && fallback && dem.data.includes(0)) {
        let far = null;
        try { far = await tiles(); } catch (e) { if (e.name === 'AbortError') throw e; } // nicht erreichbar: 0 m bleibt Meer
        if (far && zeroIsLand(makeSampler(dem), makeSampler(far), bbox)) for (let q = 0; q < dem.data.length; q++) if (dem.data[q] === 0) dem.data[q] = NaN;
      }
      const nx = dem.kind === 'tiles' ? dem.w : dem.nx, ny = dem.kind === 'tiles' ? dem.h : dem.ny;
      const rim = exactEdge ? [] : null;
      dem.filled = fillHoles(dem.data, nx, ny, Math.min(200, Math.ceil(EDGE_M / Math.max(0.2, demCellM(dem, (bbox[0] + bbox[2]) / 2)))), rim);
      const cov = coverage(dem, bbox, makeSampler(dem));
      if (cov < 0.02) return false;
      dem.source = src.id; dem.label = src.label; dem.coverage = cov;
      layers.push(dem); used.push(src);
      if (rim) rims.push([dem.data, rim]);
      return cov > 0.999;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (ctx.onWarn) ctx.onWarn(`${src.label}: ${e.message}`, { was: 'Gelände', land: src.country, quelle: src.label, grund: e.message, teile: 0, spaeter: true });
      return false;
    }
  };
  // Langsame Dienste (USA: 10–30 s, manchmal gar keine Antwort) erst, wenn die gesammelten Modelle nicht reichen
  const list = direct ? candidates(bbox).terrain : [], late = more ? list.filter((s) => s.slow) : [];
  for (const src of list) if (!late.includes(src) && await take(src)) break;
  const covered = () => coverage(null, bbox, (la, lo) => { for (const d of layers) { const v = makeSampler(d)(la, lo); if (Number.isFinite(v)) return v; } return NaN; });
  const credits = used.map((s) => s.credit);
  // Stadtkarte seit 3.2, Topografie seit 3.4: Wo kein amtlicher Dienst (oder nur für einen Teil) etwas liefert,
  // die gesammelten Geländemodelle weiterer Länder (mapterhorn.js).
  if (more && (!layers.length || covered() < 0.999)) {
    try {
      const dem = await more(box, cellM, used, ctx);
      if (dem) {
        layers.push(dem); used.push(dem); credits.push(...dem.credits);
        for (const [data, rim] of rims) for (const q of rim) data[q] = NaN;
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (ctx.onWarn) ctx.onWarn(`Geländemodelle (Mapterhorn): ${e.message}`, { was: 'Gelände', land: '', quelle: 'Geländemodelle (Mapterhorn)', grund: e.message, teile: 0, spaeter: true });
    }
  }
  if (late.length && (!layers.length || covered() < 0.999)) {
    for (const src of late) {
      const n = used.length, full = await take(src);
      if (used.length > n) credits.push(src.credit);
      if (full) break;
    }
  }
  if (!layers.length) return null;
  const covAll = covered();
  if (covAll < 0.999 && fallback) {
    // Lücken (Ausland, Meer ohne Laserdaten) mit den freien Terrain Tiles füllen
    try {
      const dem = await tiles();
      if (dem) { layers.push({ ...dem, source: 'terrain-tiles' }); credits.push(null); }
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (ctx.onWarn) ctx.onWarn(`Terrain Tiles als Lückenfüller: ${e.message}`);
    }
  }
  const dem = layers.length === 1 ? layers[0] : { kind: 'stack', layers, bbox };
  const ids = used.map((s) => s.id || s.source), labels = used.map((s) => s.label);
  dem.source = ids.join('+');
  dem.label = labels.join(' · ');
  dem.credits = credits; // null = Terrain Tiles (Lückenfüller)
  dem.bbox = bbox;
  return dem;
}

export const _test = { decodePixel, pickZoom, addMeshes, projBox };
