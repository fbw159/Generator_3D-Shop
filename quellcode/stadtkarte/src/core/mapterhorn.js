// mapterhorn.js – Geländemodelle weiterer Länder über Mapterhorn (Stadtkarte seit 3.2, Topografie seit 3.4).
//
// Mapterhorn (mapterhorn.com) sammelt die offenen Laserscan-Geländemodelle der Vermessungsämter
// (Österreich, Dänemark, Schweden, Finnland, Norwegen, Polen, Slowakei, Slowenien, Belgien, Luxemburg,
// Portugal, Großbritannien, Italien …, 0,4–20 m) in einem Kachelsatz: Terrarium-Kodierung, WebP
// verlustfrei, 512 × 512 Pixel, frei abrufbar und auch gewerblich nutzbar; zu nennen sind die Ämter.
// Welche Quellen in einem Gebiet stecken, steht je Kachel der Zoomstufe 12 in coverage-index.pmtiles.
//
// Wo es nur das weltweite Modell Copernicus GLO-30 gibt (30 m), bringt Mapterhorn nichts Neues: Dann
// bleibt es bei den Terrain Tiles wie bisher – außer im hohen Norden und an der Datumsgrenze (tilesWrong). Dasselbe gilt, wenn alle Quellen
// aus einem Land stammen, dessen eigener Dienst schon geliefert hat (laserdata.js, TERRAIN_SOURCES).
import { getBuffer, getRange, pool, rgba, decodePixel, lon2tile, lat2tile } from './laserdata.js';
import { PMTiles } from './pmtiles.js';
import { DE_INNEN, OHNE_MODELL, within, clipRing } from './umrisse.js';
import { GLO30 } from './quellen.js';

const TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const INDEX = 'https://download.mapterhorn.com/coverage-index.pmtiles';
const TS = 512;
const BASE_Z = 12; // so fein gibt es Kacheln überall
const MAX_RES = 20; // gröbere Quellen (GLO-30) zählen nicht als Laserscan
const WAIT = 20000; // so lange auf eine Antwort warten (ms); danach gilt Mapterhorn als nicht erreichbar

/**
 * Hoher Norden (seit 3.9): Die feinen Terrain Tiles (ab Zoom 11) stammen dort meist aus ArcticDEM, und dessen Höhen zählen
 * ab dem Ellipsoid statt ab dem Meeresspiegel. Island lag dadurch 67 m zu hoch, Spitzbergen, Tromsø und Kiruna 30 m, Nordkanada
 * bis 42 m zu tief. Hier gilt deshalb auch GLO-30, wenn es nichts Genaueres gibt.
 */
export const isNorth = (bbox) => bbox[2] > 59.9;
/**
 * Datumsgrenze (seit 3.9): In der letzten Kachelspalte der Terrain Tiles (178,6° bis 180° Ost) liegen ab Zoom 8 zwei
 * Geländemodelle gegeneinander verschoben übereinander, und ab Zoom 11 fehlen beiderseits der Grenze ganze Inseln (Taveuni,
 * Fidschi). Bis Zoom 7 stimmen sie. Längen laufen über ±180° weiter.
 */
export const isDateline = (bbox) => bbox[3] > 178.59 || bbox[1] < -178.59;
/** Hier taugen die feinen Terrain Tiles nicht: GLO-30 über Mapterhorn ist besser, auch wenn es nichts Genaueres gibt. */
export const tilesWrong = (bbox) => isNorth(bbox) || isDateline(bbox);
// Kacheln werden nach Norden schmaler: Eine 25 km breite Karte braucht im Verzeichnis der Quellen in den Alpen rund 30,
// auf den Lofoten 80, auf Spitzbergen 210 und in Nordgrönland über 800. Fast alle haben denselben Inhalt, und der wird
// nur einmal geladen (pmtiles.js).
// An der Datumsgrenze kommen bis gut 600 km Breite vor (5.700).
const MAX_INDEX = 8000;

// Kurzname für die Rückseite der Karte und Lizenz; dazu das Land (Vorsilbe der Kennung), damit ein Land,
// dessen eigener Dienst schon geliefert hat, nicht doppelt geladen wird. Die Vorsilbe zählt nur, wenn danach höchstens die
// Rasterweite und ein, zwei Buchstaben kommen („us1ba“, „es5a“): Bis 3.8 hieß Israel („isr10“) auf der Karte „Island“,
// Spitzbergen („nosvalbard“) „Kartverket“ und die Färöer („dkfaroe“) „Klimadatastyrelsen“.
const NAMES = {
  at1: 'BEV', at10: 'geoland.at', atburgenland: 'Land Burgenland', atkaernten: 'Land Kärnten', atoberoesterreich: 'Land Oberösterreich', atsalzburg: 'Land Salzburg',
  beflanders: 'Digitaal Vlaanderen', bewallonie: 'SPW Wallonie', cy: 'Republik Zypern', dk: 'Klimadatastyrelsen', dkfaroe: 'Umhvørvisstovan (Färöer)', dkgreenland: 'Klimadatastyrelsen',
  ee: 'Maa- ja Ruumiamet', fi: 'Maanmittauslaitos', is: 'Náttúrufræðistofnun (Island)', isr: 'ASTER GDEM (METI, NASA)',
  itbozen: 'Provinz Bozen', itlombardia: 'Regione Lombardia', itpiemonte: 'Regione Piemonte', itaosta: 'Valle d\'Aosta', itsicily: 'Regione Siciliana',
  itsardegnacostiera: 'Regione Sardegna', itsardegnaurban: 'Regione Sardegna',
  ittrentino: 'Provincia di Trento', tinitaly: 'INGV (TINITALY)', aalv: 'LGIA', aatw: 'MOI Taiwan', lu: 'ACT Luxemburg', no: 'Kartverket', nosvalbard: 'Norsk Polarinstitutt', pl: 'GUGiK', pt: 'DGT Portugal', ptmadeira: 'Madeira (DROTE)',
  ro: 'ANCPI', rw: 'NLA Ruanda', se: 'Lantmäteriet', si: 'ARSO', sk: 'ÚGKK SR', ukengland: 'Environment Agency', ukscotland: 'Scottish Government', ukwales: 'Welsh Government',
  glo30: 'Copernicus', es: 'scne.es', esmdt50: 'scne.es', cz: 'ČÚZK', cahrdem: 'NRCan', nz: 'LINZ', us: 'USGS', usgs3dep13: 'USGS', jpdem: 'GSI Japan', autas: 'LIST Tasmanien',
};
const COUNTRY = { de: 'DE', ch: 'CH', swiss: 'CH', nl: 'NL', fr: 'FR', es: 'ES', cz: 'CZ', us: 'US', jp: 'JP' };

/** Kurzname zu einer Kennung: genau dieser Eintrag oder der einer Vorsilbe, nach der nur Rasterweite und Blatt kommen. */
const nameOf = (id) => {
  for (let n = id.length; n > 0; n--) if (NAMES[id.slice(0, n)] !== undefined && /^\d*[a-z]{0,2}$/.test(id.slice(n))) return NAMES[id.slice(0, n)];
  return null;
};
/** Land zu einer Kennung (nur Länder mit eigenem Dienst). */
const byPrefix = (table, id) => {
  for (let n = id.length; n > 0; n--) if (table[id.slice(0, n)] !== undefined) return table[id.slice(0, n)];
  return null;
};

// Vorgeschriebener Wortlaut, wo Amt, Datensatz und Lizenz nicht genügen
const PFLICHT = {
  glo30: GLO30,
  ukengland: '© Environment Agency copyright and/or database right 2022. All rights reserved.',
  ukscotland: 'Crown copyright Scottish Government, SEPA and Scottish Water (2012)',
  cahrdem: 'Contains information licensed under the Open Government Licence – Canada.',
  isr: 'ASTER GDEM is a product of METI and NASA.',
  jpdem: '国土地理院の基盤地図情報（数値標高モデル）を加工して作成',
};

/** Ein zweiter Versuch bei kurzen Aussetzern: Sonst fiele die ganze Karte auf die gröberen Daten zurück. */
async function twice(fn, signal) {
  try { return await fn(); } catch (e) {
    if (e.name === 'AbortError' || e.timeout || (e.status >= 400 && e.status < 500 && e.status !== 429) || e.status === 204) throw e;
    await new Promise((r) => setTimeout(r, 1000));
    if (signal && signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    return fn();
  }
}

/** Kachelspalte: über die Datumsgrenze hinweg geht es bei 0 weiter. */
const wrapX = (x, z) => { const n = 2 ** z; return ((x % n) + n) % n; };

/** Umriss einer Kachel (oder von n nebeneinander): [Breite, Länge, …] wie in umrisse.js. */
const tileRing = (z, x, y, n = 1) => {
  const lat = (v) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / 2 ** z))) * 180) / Math.PI, lon = (v) => (v / 2 ** z) * 360 - 180;
  const s = lat(y + 1), w = lon(x), t = lat(y), e = lon(x + n);
  return [s, w, s, e, t, e, t, w];
};

let index = null;

/**
 * Quellen im Ausschnitt: [{ id, res, name, producer, license, website }], feinste zuerst. In Deutschland (bis auf
 * den Streifen an den Grenzen) ohne Abfrage leer: Dort liefern die deutschen Dienste.
 * Dazu .coarse: Flächen [Breite, Länge, …], für die es auch hier nur GLO-30 gibt (Wald und Häuser sind darin Hügel) – ganze
 * Kacheln laut Verzeichnis und Nachbarländer ohne Geländemodell. An deren Grenze nennt das Verzeichnis beide Quellen.
 */
export async function mapterhornSources(bbox) {
  if (within(DE_INNEN, bbox)) return Object.assign([], { coarse: [] });
  // bleibt für alle Abrufe, daher ohne Abbruchsignal
  if (!index) index = new PMTiles(INDEX, (u, a, n) => twice(() => getRange(u, a, n, { timeout: WAIT })));
  const archive = index;
  const x0 = Math.floor(lon2tile(bbox[1], BASE_Z)), x1 = Math.floor(lon2tile(bbox[3], BASE_Z));
  const y0 = Math.floor(lat2tile(bbox[2], BASE_Z)), y1 = Math.floor(lat2tile(bbox[0], BASE_Z));
  const jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  if (jobs.length > MAX_INDEX) throw new Error('Ausschnitt zu groß');
  const all = new Map(), seen = new Map(), rough = [];
  try {
    await pool(jobs, 4, async ([x, y]) => {
      const b = await archive.tile(BASE_Z, wrapX(x, BASE_Z), y);
      if (b && !seen.has(b)) {
        let fine = false;
        for (const [id, v] of Object.entries(JSON.parse(new TextDecoder().decode(b)))) {
          if (!all.has(id)) all.set(id, { id, res: +v.resolution || 30, name: v.name, producer: v.producer, short: v.producer_short, license: v.license, website: v.website });
          if (all.get(id).res <= MAX_RES) fine = true;
        }
        seen.set(b, fine);
      }
      if (!b || !seen.get(b)) rough.push([x, y]);
    });
  } catch (e) {
    if (index === archive) index = null; // beim nächsten Mal von vorn (auch falls die Datei inzwischen eine neue ist)
    throw e;
  }
  const coarse = [];
  if (jobs.length <= 900) for (const [x, y] of rough) coarse.push(tileRing(BASE_Z, x, y));
  else {
    // sehr viele Kacheln: Nachbarn einer Reihe zu einem Streifen zusammenfassen
    rough.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    for (let i = 0, k; i < rough.length; i = k) {
      for (k = i + 1; k < rough.length && rough[k][1] === rough[i][1] && rough[k][0] === rough[k - 1][0] + 1;) k++;
      coarse.push(tileRing(BASE_Z, rough[i][0], rough[i][1], k - i));
    }
  }
  for (const f of OHNE_MODELL) { const c = clipRing(f, bbox); if (c.length > 4) coarse.push(c); }
  return Object.assign([...all.values()].sort((a, b) => a.res - b.res || (a.id < b.id ? -1 : 1)), { coarse: coarse.map((c) => c.map((v) => Math.round(v * 1e5) / 1e5)) });
}

/** Quellenvermerk: kurz (Rückseite der Karte) und ausführlich (Prüfbericht, LIESMICH.txt). */
export function mapterhornCredit(sources) {
  const short = [];
  for (const s of sources) { const n = nameOf(s.id) || s.short || s.producer || s.id; if (!short.includes(n)) short.push(n); }
  const lic = (s) => String(s.license || '').replace(/^Creative Commons.*\((CC BY[^)]*)\)$/i, '$1');
  const must = [...new Set(sources.map((s) => byPrefix(PFLICHT, s.id)).filter(Boolean))];
  return {
    kurz: `${short.join(', ')} (über Mapterhorn)`,
    lang: `Geländemodelle über Mapterhorn (mapterhorn.com), Daten verändert: ${sources.map((s) => `${s.producer || s.short} – ${s.name} [${lic(s)}]`).join('; ')}${must.length ? `. ${must.join(' ')}` : ''}`,
  };
}

/** Laserscan-Quellen aus Ländern, deren eigener Dienst (used) noch nichts geliefert hat. */
function freshSources(sources, used) {
  const have = new Set(used.map((s) => s.flag));
  return sources.filter((s) => s.res <= MAX_RES && !have.has(byPrefix(COUNTRY, s.id)));
}

/**
 * Bezeichnung für die Oberfläche (die feinsten Modelle im Ausschnitt) oder null, wenn es nichts Genaueres als GLO-30 gibt.
 * glo (tilesWrong): Dort zählt auch GLO-30.
 */
export function mapterhornLabel(sources, used = [], glo = false) {
  const fresh = freshSources(sources, used), res = fresh.length && fresh[0].res;
  if (!res) return glo && sources.length ? 'Geländemodell 30 m (Copernicus GLO-30, über Mapterhorn)' : null;
  const names = [...new Set(fresh.filter((s) => s.res === res).map((s) => nameOf(s.id) || s.short))];
  return `Geländemodell ${String(res).replace('.', ',')} m${res <= 5 ? ' aus dem Laserscan' : ''} (${names.join(', ')}, über Mapterhorn)`;
}

/** Kachel holen; gibt es sie nicht (404), den passenden Ausschnitt der nächstgröberen (bis Zoom 12). */
async function tileData(z, x, y, ctx, cache) {
  for (let up = 0; z - up >= BASE_Z || up === 0; up++) {
    const Z = z - up, X = x >> up, Y = y >> up, key = `${Z}/${X}/${Y}`;
    if (!cache.has(key)) {
      cache.set(key, (async () => {
        let buf;
        try { buf = await twice(() => getBuffer(TILES.replace('{z}', Z).replace('{x}', wrapX(X, Z)).replace('{y}', Y), { ...ctx, timeout: WAIT }), ctx.signal); } catch (e) {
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
 * Genaueres als GLO-30 (im hohen Norden und an der Datumsgrenze genügt es) oder nur Quellen bereits genutzter Länder gibt. used: Quellen aus
 * TERRAIN_SOURCES, die schon etwas geliefert haben.
 */
export async function loadMapterhorn(bbox, cellM, used = [], ctx = {}) {
  const sources = await mapterhornSources(bbox), glo = tilesWrong(bbox);
  const fresh = freshSources(sources, used);
  if (!fresh.length && !(glo && sources.length)) return null;
  // nur GLO-30: Wald und Häuser stecken überall darin (eine Fläche statt vieler einzelner Kacheln)
  const coarse = fresh.length ? sources.coarse : [[bbox[0] - 1, bbox[1] - 1, bbox[0] - 1, bbox[3] + 1, bbox[2] + 1, bbox[3] + 1, bbox[2] + 1, bbox[1] - 1]];
  const lat = (bbox[0] + bbox[2]) / 2;
  const target = Math.max(fresh.length ? fresh[0].res : 30, cellM / 1.5);
  let z = Math.round(Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / (TS / 256) / target));
  z = Math.max(cellM > 100 ? 5 : BASE_Z - 2, Math.min(16, z)); // über 50 km Kartenbreite (Datumsgrenze) genügen gröbere Kacheln
  let r;
  for (;; z--) {
    r = { x0: Math.floor(lon2tile(bbox[1], z)), x1: Math.floor(lon2tile(bbox[3], z)), y0: Math.floor(lat2tile(bbox[2], z)), y1: Math.floor(lat2tile(bbox[0], z)) };
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= 36 || z <= 6) break;
  }
  // Format von fetchDem: 256er-Kacheln, eine Zoomstufe tiefer. Behalten wird nur, was der Ausschnitt davon braucht – sonst
  // wäre die Auftragsdatei doppelt so groß
  const B = TS / 2, tx0 = Math.floor(lon2tile(bbox[1], z + 1)), ty0 = Math.floor(lat2tile(bbox[2], z + 1));
  const w = (Math.floor(lon2tile(bbox[3], z + 1)) - tx0 + 1) * B, h = (Math.floor(lat2tile(bbox[0], z + 1)) - ty0 + 1) * B;
  const data = new Float32Array(w * h).fill(NaN);
  const jobs = [], cache = new Map();
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) jobs.push([x, y]);
  let done = 0;
  await pool(jobs, 6, async ([x, y]) => {
    const t = await tileData(z, x, y, ctx, cache);
    if (t) {
      const ox = x * TS - tx0 * B, oy = y * TS - ty0 * B; // Lage der Kachel im Raster
      const i0 = Math.max(0, -ox), i1 = Math.min(TS, w - ox);
      for (let j = Math.max(0, -oy); j < Math.min(TS, h - oy); j++) data.set(t.subarray(j * TS + i0, j * TS + i1), (oy + j) * w + ox + i0);
    }
    done++;
    if (ctx.onProgress) ctx.onProgress(`Gelände laden … ${Math.round((done / jobs.length) * 100)} %`, 0.2 + 0.1 * (done / jobs.length));
  });
  return {
    kind: 'tiles', z: z + 1, tx0, ty0, w, h, data, bbox,
    source: 'mapterhorn', label: mapterhornLabel(sources, used, glo),
    credits: [mapterhornCredit(sources)], sources: sources.map((s) => s.id), ...(coarse.length ? { coarse } : {}),
  };
}

/** Nur für Tests: Verzeichnis der Quellen vergessen (sonst wird es je Seite nur einmal geladen). */
export const _test = { forget() { index = null; } };
