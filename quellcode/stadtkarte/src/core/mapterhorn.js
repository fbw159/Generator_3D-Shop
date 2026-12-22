// mapterhorn.js – Geländemodelle weiterer Länder über Mapterhorn (seit 3.2, nur Stadtkarte).
//
// Mapterhorn (mapterhorn.com) sammelt die offenen Laserscan-Geländemodelle der Vermessungsämter
// (Österreich, Dänemark, Schweden, Finnland, Norwegen, Polen, Slowakei, Slowenien, Belgien, Luxemburg,
// Portugal, Großbritannien, Italien …, 0,4–20 m) in einem Kachelsatz: Terrarium-Kodierung, WebP
// verlustfrei, 512 × 512 Pixel, frei abrufbar und auch gewerblich nutzbar; zu nennen sind die Ämter.
// Welche Quellen in einem Gebiet stecken, steht je Kachel der Zoomstufe 12 in coverage-index.pmtiles.
//
// Wo es nur das weltweite Modell Copernicus GLO-30 gibt (30 m), bringt Mapterhorn nichts Neues: Dann
// bleibt es bei den Terrain Tiles wie bisher. Dasselbe gilt, wenn alle Quellen aus einem Land stammen,
// dessen eigener Dienst schon geliefert hat (laserdata.js, TERRAIN_SOURCES).
import { getBuffer, getRange, pool, rgba, decodePixel, lon2tile, lat2tile } from './laserdata.js';
import { PMTiles } from './pmtiles.js';
import { DE_INNEN, within } from './umrisse.js';

const TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const INDEX = 'https://download.mapterhorn.com/coverage-index.pmtiles';
const TS = 512;
const BASE_Z = 12; // so fein gibt es Kacheln überall
const MAX_RES = 20; // gröbere Quellen (GLO-30) zählen nicht als Laserscan

// Kurzname für die Rückseite der Karte und Lizenz; dazu das Land (Vorsilbe der Kennung), damit ein Land,
// dessen eigener Dienst schon geliefert hat, nicht doppelt geladen wird.
const NAMES = {
  at1: 'BEV', at10: 'geoland.at', atburgenland: 'Land Burgenland', atkaernten: 'Land Kärnten', atoberoesterreich: 'Land Oberösterreich', atsalzburg: 'Land Salzburg',
  beflanders: 'Digitaal Vlaanderen', bewallonie: 'SPW Wallonie', cy: 'Republik Zypern', dk: 'Klimadatastyrelsen', ee: 'Maa- ja Ruumiamet', fi: 'Maanmittauslaitos',
  is: 'Island (NÍ)', itbozen: 'Provinz Bozen', itlombardia: 'Regione Lombardia', itpiemonte: 'Regione Piemonte', itaosta: 'Valle d\'Aosta', itsicily: 'Regione Siciliana',
  ittrentino: 'Provincia di Trento', tinitaly: 'INGV (TINITALY)', aalv: 'LGIA', lu: 'ACT Luxemburg', no: 'Kartverket', pl: 'GUGiK', pt: 'DGT Portugal', ptmadeira: 'Madeira (DROTE)',
  ro: 'ANCPI', se: 'Lantmäteriet', si: 'ARSO', sk: 'ÚGKK SR', ukengland: 'Environment Agency', ukscotland: 'Scottish Government', ukwales: 'Welsh Government',
  glo30: 'Copernicus', es: 'scne.es', cz: 'ČÚZK', cahrdem: 'NRCan', nz: 'LINZ', us: 'USGS', usgs: 'USGS',
};
const COUNTRY = { de: 'DE', ch: 'CH', swiss: 'CH', nl: 'NL', fr: 'FR', es: 'ES', cz: 'CZ', us: 'US', jp: 'JP' };

const byPrefix = (table, id) => {
  for (let n = id.length; n > 0; n--) if (table[id.slice(0, n)] !== undefined) return table[id.slice(0, n)];
  return null;
};

let index = null;

/**
 * Quellen im Ausschnitt: [{ id, res, name, producer, license, website }], feinste zuerst. In Deutschland (bis auf
 * den Streifen an den Grenzen) ohne Abfrage leer: Dort liefern die deutschen Dienste.
 */
export async function mapterhornSources(bbox) {
  if (within(DE_INNEN, bbox)) return [];
  if (!index) index = new PMTiles(INDEX, (u, a, n) => getRange(u, a, n)); // bleibt für alle Abrufe, daher ohne Abbruchsignal
  const x0 = Math.floor(lon2tile(bbox[1], BASE_Z)), x1 = Math.floor(lon2tile(bbox[3], BASE_Z));
  const y0 = Math.floor(lat2tile(bbox[2], BASE_Z)), y1 = Math.floor(lat2tile(bbox[0], BASE_Z));
  const jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  if (jobs.length > 64) throw new Error('Ausschnitt zu groß');
  const all = new Map();
  await pool(jobs, 4, async ([x, y]) => {
    const b = await index.tile(BASE_Z, x, y);
    if (!b) return;
    for (const [id, v] of Object.entries(JSON.parse(new TextDecoder().decode(b)))) {
      if (!all.has(id)) all.set(id, { id, res: +v.resolution || 30, name: v.name, producer: v.producer, short: v.producer_short, license: v.license, website: v.website });
    }
  });
  return [...all.values()].sort((a, b) => a.res - b.res || (a.id < b.id ? -1 : 1));
}

/** Quellenvermerk: kurz (Rückseite der Karte) und ausführlich (Prüfbericht, LIESMICH.txt). */
export function mapterhornCredit(sources) {
  const short = [];
  for (const s of sources) { const n = byPrefix(NAMES, s.id) || s.short || s.producer || s.id; if (!short.includes(n)) short.push(n); }
  const lic = (s) => String(s.license || '').replace(/^Creative Commons.*\((CC BY[^)]*)\)$/i, '$1');
  return {
    kurz: `${short.join(', ')} (über Mapterhorn)`,
    lang: `Geländemodelle über Mapterhorn (mapterhorn.com), Daten verändert: ${sources.map((s) => `${s.producer || s.short} – ${s.name} [${lic(s)}]`).join('; ')}`,
  };
}

/** Laserscan-Quellen aus Ländern, deren eigener Dienst (used) noch nichts geliefert hat. */
function freshSources(sources, used) {
  const have = new Set(used.map((s) => s.flag));
  return sources.filter((s) => s.res <= MAX_RES && !have.has(byPrefix(COUNTRY, s.id)));
}

/** Bezeichnung für die Oberfläche oder null, wenn es im Ausschnitt nichts Genaueres als GLO-30 gibt. */
export function mapterhornLabel(sources, used = []) {
  const s = freshSources(sources, used)[0];
  return s ? `Geländemodell ${String(s.res).replace('.', ',')} m${s.res <= 5 ? ' aus dem Laserscan' : ''} (${byPrefix(NAMES, s.id) || s.short}, über Mapterhorn)` : null;
}

/** Kachel holen; gibt es sie nicht (404), den passenden Ausschnitt der nächstgröberen (bis Zoom 12). */
async function tileData(z, x, y, ctx, cache) {
  for (let up = 0; z - up >= BASE_Z || up === 0; up++) {
    const Z = z - up, X = x >> up, Y = y >> up, key = `${Z}/${X}/${Y}`;
    if (!cache.has(key)) {
      cache.set(key, (async () => {
        let buf;
        try { buf = await getBuffer(TILES.replace('{z}', Z).replace('{x}', X).replace('{y}', Y), ctx); } catch (e) {
          if (e.status === 404 || e.status === 204) return null;
          throw e;
        }
        const img = await rgba(buf, ctx);
        if (img.w !== TS || img.h !== TS) return null;
        const out = new Float32Array(TS * TS);
        for (let i = 0; i < out.length; i++) out[i] = decodePixel('terrarium', img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2], 255);
        return out;
      })());
    }
    const d = await cache.get(key);
    if (!d) continue;
    if (!up) return d;
    // Ausschnitt der gröberen Kachel, linear zwischen den Bildpunkten
    const f = 1 / 2 ** up, ox = (x - (X << up)) * TS * f, oy = (y - (Y << up)) * TS * f;
    const out = new Float32Array(TS * TS);
    for (let j = 0; j < TS; j++) {
      const gy = Math.min(TS - 1, Math.max(0, oy + (j + 0.5) * f - 0.5)), j0 = Math.min(TS - 2, Math.floor(gy)), fy = gy - j0;
      for (let i = 0; i < TS; i++) {
        const gx = Math.min(TS - 1, Math.max(0, ox + (i + 0.5) * f - 0.5)), i0 = Math.min(TS - 2, Math.floor(gx)), fx = gx - i0, q = j0 * TS + i0;
        out[j * TS + i] = (d[q] * (1 - fx) + d[q + 1] * fx) * (1 - fy) + (d[q + TS] * (1 - fx) + d[q + TS + 1] * fx) * fy;
      }
    }
    return out;
  }
  return null;
}

/**
 * Gelände für den Ausschnitt laden (Format wie fetchDem: kind 'tiles') oder null, wenn es dort nichts
 * Genaueres als GLO-30 oder nur Quellen bereits genutzter Länder gibt. used: Quellen aus TERRAIN_SOURCES,
 * die schon etwas geliefert haben.
 */
export async function loadMapterhorn(bbox, cellM, used = [], ctx = {}) {
  const sources = await mapterhornSources(bbox);
  const fresh = freshSources(sources, used);
  if (!fresh.length) return null;
  const lat = (bbox[0] + bbox[2]) / 2;
  const target = Math.max(fresh[0].res, cellM / 1.5);
  let z = Math.round(Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / (TS / 256) / target));
  z = Math.max(BASE_Z - 2, Math.min(16, z));
  let r;
  for (;; z--) {
    r = { x0: Math.floor(lon2tile(bbox[1], z)), x1: Math.floor(lon2tile(bbox[3], z)), y0: Math.floor(lat2tile(bbox[2], z)), y1: Math.floor(lat2tile(bbox[0], z)) };
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= 36 || z <= 6) break;
  }
  const nx = r.x1 - r.x0 + 1, ny = r.y1 - r.y0 + 1, w = nx * TS, h = ny * TS;
  const data = new Float32Array(w * h).fill(NaN);
  const jobs = [], cache = new Map();
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) jobs.push([x, y]);
  let done = 0;
  await pool(jobs, 6, async ([x, y]) => {
    const t = await tileData(z, x, y, ctx, cache);
    if (t) for (let j = 0; j < TS; j++) data.set(t.subarray(j * TS, (j + 1) * TS), ((y - r.y0) * TS + j) * w + (x - r.x0) * TS);
    done++;
    if (ctx.onProgress) ctx.onProgress(`Gelände laden … ${Math.round((done / jobs.length) * 100)} %`, 0.2 + 0.1 * (done / jobs.length));
  });
  return {
    // Kacheln mit 512 Pixeln entsprechen 256er-Kacheln eine Zoomstufe tiefer (Format von fetchDem)
    kind: 'tiles', z: z + 1, tx0: r.x0 * 2, ty0: r.y0 * 2, w, h, data, bbox,
    source: 'mapterhorn', label: mapterhornLabel(sources, used),
    credits: [mapterhornCredit(sources)], sources: sources.map((s) => s.id),
  };
}
