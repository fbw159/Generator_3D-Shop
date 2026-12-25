// data.js – Datenabruf der Topografie im Browser: Höhendaten (Terrain Tiles), Gewässer aus OpenStreetMap
// (Overpass) bis 60 km Kartenbreite, darüber aus Natural Earth. Alle Punkte als [lon, lat].
// Aus Lennarts Topografie-Generator 4.0 (data.js); Gipfel, Orte und Skilifte gibt es hier nicht mehr.
import { OVERPASS_SERVERS, askOverpass, sleep } from '../../../stadtkarte/src/core/osm.js';
import { decodeTerrarium, repairTiles } from '../../../stadtkarte/src/core/terrain.js';
import { unpackRivers, pickRivers, bins, toSeg, at } from './fluesse.js';
import { FLUESSE } from './fluss_daten.js';

const D2R = Math.PI / 180;
export const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const NE_URLS = [
  'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/{name}.geojson',
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/{name}.geojson',
];
export { OVERPASS_SERVERS };

const noop = () => {};

export { sleep };

// ---------------------------------------------------------------------------
// Höhendaten: Terrain Tiles (Terrarium-PNG, AWS Open Data)
// ---------------------------------------------------------------------------
const lonPx = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z;
const latPx = (lat, z) => {
  const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * D2R);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z;
};

function tileRange(bbox, z) {
  const n = 2 ** z;
  const x0 = Math.floor(lonPx(bbox[1], z) / 256), x1 = Math.floor(lonPx(bbox[3], z) / 256);
  const y0 = Math.max(0, Math.floor(latPx(bbox[2], z) / 256)), y1 = Math.min(n - 1, Math.floor(latPx(bbox[0], z) / 256));
  return { x0, x1, y0, y1, n };
}

function tileCount(bbox, z) {
  const t = tileRange(bbox, z);
  return (t.x1 - t.x0 + 1) * (t.y1 - t.y0 + 1);
}

/** Zoomstufe: Pixel höchstens so groß wie eine Rasterzelle im Gelände, höchstens maxTiles Kacheln. */
export function chooseZoom(bbox, cellM, maxTiles = 64) {
  const lat = (bbox[0] + bbox[2]) / 2;
  let z = Math.ceil(Math.log2((2 * Math.PI * 6378137 * Math.cos(lat * D2R)) / (256 * Math.max(1, cellM))));
  z = Math.max(1, Math.min(14, z));
  while (z > 1 && tileCount(bbox, z) > maxTiles) z--;
  return z;
}

async function loadTile(url, signal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { signal, mode: 'cors' });
      if (r.status === 404 || r.status === 403) return null; // über dem offenen Meer fehlen Kacheln
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const bmp = await createImageBitmap(await r.blob());
      const cv = new OffscreenCanvas(bmp.width, bmp.height);
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0);
      return cx.getImageData(0, 0, bmp.width, bmp.height).data;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (attempt === 2) throw e;
      await sleep(800 * (attempt + 1), signal);
    }
  }
  return null;
}

/**
 * Höhenraster laden: { kind: 'tiles', z, tx0, ty0, w, h, data: Float32Array (m, NaN = keine Daten), … }. Leere und
 * fehlende Kacheln kommen aus der nächstgröberen Zoomstufe (repairTiles; filled: so viele Bildpunkte). maxZoom: feinste
 * erlaubte Zoomstufe, maxTiles: höchstens so viele Kacheln (mehrere Karten nebeneinander: mehr).
 */
export async function fetchDem(bbox, cellM, { signal, onProgress = noop, maxZoom = 14, maxTiles = 64 } = {}) {
  const z = Math.min(maxZoom, chooseZoom(bbox, cellM, maxTiles));
  const t = tileRange(bbox, z);
  const nxT = t.x1 - t.x0 + 1, nyT = t.y1 - t.y0 + 1;
  const w = nxT * 256, h = nyT * 256;
  const data = new Float32Array(w * h).fill(NaN);
  const url = (Z, x, y) => TERRAIN_URL.replace('{z}', Z).replace('{x}', x).replace('{y}', y);
  const jobs = [];
  for (let ty = t.y0; ty <= t.y1; ty++) for (let tx = t.x0; tx <= t.x1; tx++) jobs.push([tx, ty]);
  let done = 0, failed = 0, got = 0;
  const worker = async () => {
    while (jobs.length) {
      const [tx, ty] = jobs.shift();
      const xw = ((tx % t.n) + t.n) % t.n;
      let px = null;
      try {
        px = await loadTile(url(z, xw, ty), signal);
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        failed++;
      }
      if (px) {
        got++;
        decodeTerrarium(px, data, (tx - t.x0) * 256, (ty - t.y0) * 256, w);
      }
      done++;
      onProgress(done / (nxT * nyT));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (!got) throw new Error('Höhendaten nicht erreichbar (Terrain Tiles). Bitte Internetverbindung prüfen und später erneut versuchen.');
  const dem = { kind: 'tiles', z, tx0: t.x0, ty0: t.y0, w, h, data, tiles: nxT * nyT, failed, bbox, cellM, source: 'terrain-tiles', credits: [null] };
  dem.filled = await repairTiles(dem, async (Z, x, y) => {
    let px = null;
    try { px = await loadTile(url(Z, x, y), signal); } catch (e) { if (e.name === 'AbortError') throw e; }
    if (!px) return null;
    const out = new Float32Array(256 * 256);
    decodeTerrarium(px, out, 0, 0, 256);
    return out;
  });
  return dem;
}

// ---------------------------------------------------------------------------
// Gewässer aus OpenStreetMap (Overpass)
// ---------------------------------------------------------------------------
/** Bereich [s, w, n, e] an der Datumsgrenze teilen: [{ box, shift }] – shift: so viele Grad kommen zu den Längen der Antwort dazu. */
export function splitDateline([s, w, n, e]) {
  if (e > 180) return [{ box: [s, w, n, 180], shift: 0 }, { box: [s, -180, n, e - 360], shift: 360 }];
  if (w < -180) return [{ box: [s, -180, n, e], shift: 0 }, { box: [s, w + 360, n, 180], shift: -360 }];
  return [{ box: [s, w, n, e], shift: 0 }];
}

/**
 * Gewässer mehrerer Teilbereiche (splitDateline) zusammenfügen: Längen verschieben, Küstenlinien über die Datumsgrenze
 * verknüpfen (dort liegen auf beiden Seiten verschiedene Knoten an derselben Stelle). OpenStreetMap schließt Inseln, die auf
 * der Grenze liegen (Taveuni, Wrangelinsel), mit einer künstlichen Küste entlang des 180. Längengrads, manchmal nur auf einer
 * Seite: Diese Stücke entfallen, sonst fehlt die andere Hälfte. Wo eine Küste an der Grenze endet, geht sie auf der anderen
 * Seite beim nächstgelegenen Anfang weiter.
 */
export function joinWater(parts) {
  if (parts.length === 1 && !parts[0].shift) return parts[0].water;
  const out = { lakes: [], rivers: [], coast: [] };
  const on180 = (p) => Math.abs(Math.abs(p[0]) - 180) < 1e-5;
  const starts = [], stops = []; // Enden auf der Grenze: { c: Küstenstück, lat, shift }
  for (const { water, shift } of parts) {
    const mv = (pts) => pts.map(([x, y]) => [x + shift, y]);
    for (const l of water.lakes) out.lakes.push({ ...l, rings: l.rings.map(mv) });
    for (const r of water.rivers) out.rivers.push({ ...r, pts: mv(r.pts) });
    for (const { pts, nodes } of water.coast) {
      const last = pts.length - 1;
      for (let a = 0, b = 1; b <= last + 1; b++) {
        if (b <= last && !(on180(pts[b - 1]) && on180(pts[b]))) continue;
        if (b - 1 > a) {
          const c = { nodes: nodes && [nodes[a], b - 1 === last ? nodes[nodes.length - 1] : nodes[b - 1]], pts: mv(pts.slice(a, b)) };
          if (on180(pts[a])) starts.push({ c, lat: pts[a][1], shift });
          if (on180(pts[b - 1])) stops.push({ c, lat: pts[b - 1][1], shift });
          out.coast.push(c);
        }
        a = b;
      }
    }
  }
  const pairs = [];
  for (const e of stops) for (const s of starts) if (e.shift !== s.shift && e.c.nodes && s.c.nodes) pairs.push({ e, s, d: Math.abs(e.lat - s.lat) });
  const done = new Set();
  let n = 0;
  for (const { e, s, d } of pairs.sort((x, y) => x.d - y.d)) {
    if (d > 0.05 || done.has(e) || done.has(s)) continue;
    done.add(e).add(s);
    e.c.nodes[1] = s.c.nodes[0] = `d${n++}`;
  }
  return out;
}

/**
 * Bereich [s, w, n, e] in Stücke von höchstens maxKm Kantenlänge teilen. Mehrere Karten nebeneinander können zusammen mehrere
 * hundert Kilometer breit sein – eine einzige Abfrage darüber lehnen die Kartenserver ab.
 */
export function gridBoxes([s, w, n, e], maxKm) {
  const kmX = (e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180), kmY = (n - s) * 111.32;
  const nx = Math.max(1, Math.ceil(kmX / maxKm - 0.05)), ny = Math.max(1, Math.ceil(kmY / maxKm - 0.05)), out = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([s + ((n - s) * j) / ny, w + ((e - w) * i) / nx, s + ((n - s) * (j + 1)) / ny, w + ((e - w) * (i + 1)) / nx]);
  return out;
}

/** Antworten mehrerer Abfragen zusammenlegen: Was in zwei Stücken liegt (See, Fluss, Küste), kommt in beiden ganz und zählt einmal. */
export function mergeAnswers(list) {
  if (list.length === 1) return list[0];
  const seen = new Set(), elements = [];
  for (const j of list) for (const q of j.elements || []) { const k = q.type + q.id; if (!seen.has(k)) { seen.add(k); elements.push(q); } }
  return { elements };
}

/** Abfrage nur der Küste – für Stücke, in denen keine Karte liegt: Sie muss trotzdem durchgehen, sonst ist unklar, wo Meer ist. */
export const buildCoastQuery = (b) => `[out:json][timeout:60][maxsize:100000000];\nway["natural"="coastline"](${b.map((v) => v.toFixed(5)).join(',')});\nout geom qt;`;

/** Abfrage: Seen ab einem Mindestumfang, breite Flüsse als Fläche, Flüsse, Kanäle, Küste. */
export function buildQuery(bbox, minPerimM, opt = {}) {
  const b = `${bbox[0].toFixed(5)},${bbox[1].toFixed(5)},${bbox[2].toFixed(5)},${bbox[3].toFixed(5)}`;
  const L = Math.round(minPerimM);
  const lines = [
    `way["natural"="water"](if: length() > ${L})(${b});`,
    `relation["natural"="water"](${b});`,
    `way["waterway"="riverbank"](if: length() > ${L})(${b});`,
    `relation["waterway"="riverbank"](${b});`,
    `way["waterway"~"^(river|canal)$"](${b});`,
    `way["natural"="coastline"](${b});`,
  ];
  if (opt.streams) lines.push(`way["waterway"="stream"](if: length() > ${Math.round(minPerimM * 2)})(${b});`);
  return `[out:json][timeout:120][maxsize:400000000];\n(\n  ${lines.join('\n  ')}\n);\nout geom qt;`;
}

/** Abfrage nur der großen Seen (Umfang ab minPerimM) samt Inseln, für Karten über 60 km (mergeLakes). */
export function buildLakeQuery(bbox, minPerimM) {
  const b = bbox.map((v) => v.toFixed(5)).join(','), L = Math.round(minPerimM), no = '["water"!~"^(river|canal|stream|oxbow|lock|wastewater|fishpond|harbour|lagoon)$"]';
  return `[out:json][timeout:120][maxsize:200000000];\n(\n  way["natural"="water"]${no}(if: length() > ${L})(${b});\n  relation["natural"="water"]${no}(if: length() > ${L})(${b});\n);\nout geom qt;`;
}

/** Fläche eines Sees (m²) aus seinen Ringen [[lon, lat], …]; der größte Ring zählt. */
export function lakeArea(l) {
  let best = 0;
  for (const r of l.rings) {
    let a = 0, la = 0;
    for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; la += p[1]; }
    best = Math.max(best, Math.abs(a / 2) * 111320 ** 2 * Math.cos((la / Math.max(1, r.length)) * D2R));
  }
  return best;
}

/**
 * Seen aus Natural Earth (coarse) durch dieselben aus OpenStreetMap (fine) ersetzen: Ein grober See fällt weg, wenn ein
 * feiner an seiner Stelle liegt – mindestens ein Sechstel seiner Uferpunkte oder seine Mitte sind darin.
 */
export function mergeLakes(coarse, fine) {
  const inside = (x, y, rings) => {
    let c = false;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    return c;
  };
  const covered = (l) => {
    const r = l.rings.reduce((a, b) => (b.length > a.length ? b : a), []), f = Math.max(1, Math.floor(r.length / 60)), pts = r.filter((_, i) => i % f === 0);
    const mid = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    return fine.some((o) => inside(mid[0], mid[1], o.rings) || pts.filter((p) => inside(p[0], p[1], o.rings)).length * 6 >= pts.length);
  };
  return [...fine, ...coarse.filter((l) => !covered(l))];
}

/** Gewässer ändern sich kaum: Ein Kartenstand bis zu einem Jahr genügt (Stadtkarte: 30 Tage, osm.js). */
const WATER_AGE_DAYS = 365;

/**
 * Overpass-Abfrage (askOverpass in osm.js, wie bei der Stadtkarte). busy(text, art): art 'load' beim Laden, 'wait' beim
 * Warten auf ausgelastete Server. server: bevorzugter Server (URL), brief: nur ein kurzer Versuch (askOverpass).
 */
export async function fetchOverpass(query, { signal, busy = noop, what = 'Gewässer', server = null, brief = false } = {}) {
  const r = await askOverpass(query, {
    signal, server, what, brief, maxAge: WATER_AGE_DAYS,
    onLoad: (name, got) => { if (!got) busy(`${what} laden (${name.replace(/ \(Standard\)$/, '')}) …`, 'load'); },
    onWait: (sec) => busy(`Die Kartenserver sind gerade ausgelastet – neuer Versuch in ${sec} s …`, 'wait'),
  });
  return { json: JSON.parse(r.text), server: r.server, bytes: r.text.length, timestamp: r.timestamp };
}

const keyOf = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);

/** Wegstücke (je [lon, lat]-Liste) zu geschlossenen Ringen verbinden. */
export function assembleRings(segs) {
  const rings = [];
  const open = [];
  for (const s of segs) {
    if (s.length < 2) continue;
    if (keyOf(s[0]) === keyOf(s[s.length - 1])) { if (s.length >= 4) rings.push(s.slice(0, -1)); }
    else open.push(s.slice());
  }
  let guard = 0;
  while (open.length && guard++ < 100000) {
    let cur = open.shift();
    let changed = true;
    while (changed && keyOf(cur[0]) !== keyOf(cur[cur.length - 1])) {
      changed = false;
      const end = keyOf(cur[cur.length - 1]), start = keyOf(cur[0]);
      for (let i = 0; i < open.length; i++) {
        const o = open[i], a = keyOf(o[0]), b = keyOf(o[o.length - 1]);
        if (a === end) cur = cur.concat(o.slice(1));
        else if (b === end) cur = cur.concat(o.slice(0, -1).reverse());
        else if (b === start) cur = o.concat(cur.slice(1));
        else if (a === start) cur = o.slice().reverse().concat(cur.slice(1));
        else continue;
        open.splice(i, 1);
        changed = true;
        break;
      }
    }
    if (keyOf(cur[0]) === keyOf(cur[cur.length - 1]) && cur.length >= 4) rings.push(cur.slice(0, -1));
  }
  return rings;
}

const geomPts = (g) => (g || []).filter(Boolean).map((p) => [p.lon, p.lat]);

/** Verrohrt oder im Stollen (dieselbe Regel wie in der Stadtkarte, features.js) */
const underground = (t) => !!(t.tunnel && t.tunnel !== 'no') || t.covered === 'yes' || t.location === 'underground';

/** Overpass-JSON -> Gewässer { lakes: [{ rings, river, name }], rivers: [{ pts, w }], coast: [{ nodes, pts }] } */
export function parseWater(j) {
  const lakes = [], rivers = [], coast = [];
  for (const el of j.elements || []) {
    const t = el.tags || {};
    if (el.type === 'way') {
      const pts = geomPts(el.geometry);
      if (pts.length < 2) continue;
      if (t.natural === 'coastline') { coast.push({ nodes: el.nodes || null, pts }); continue; }
      if (t.natural === 'water' || t.waterway === 'riverbank') {
        if (keyOf(pts[0]) !== keyOf(pts[pts.length - 1]) || pts.length < 4) continue;
        const isRiver = t.waterway === 'riverbank' || ['river', 'canal', 'stream', 'oxbow'].includes(t.water);
        if (['wastewater', 'basin', 'pond', 'reflecting_pool', 'swimming_pool', 'fountain'].includes(t.water) && !t.name) continue;
        lakes.push({ rings: [pts.slice(0, -1)], river: isRiver, name: t.name || '' });
        continue;
      }
      const w = { river: 1.0, canal: 0.8, stream: 0.6 }[t.waterway];
      if (w) rivers.push({ pts, w, name: t.name || '', ...(underground(t) ? { under: true } : {}) });
    } else if (el.type === 'relation') {
      const outer = [], inner = [];
      for (const m of el.members || []) {
        if (m.type !== 'way' || !m.geometry) continue;
        (m.role === 'inner' ? inner : outer).push(geomPts(m.geometry));
      }
      const ro = assembleRings(outer), ri = assembleRings(inner);
      if (!ro.length) continue;
      const isRiver = t.waterway === 'riverbank' || ['river', 'canal', 'stream', 'oxbow'].includes(t.water);
      lakes.push({ rings: [...ro, ...ri], river: isRiver, name: t.name || '' });
    }
  }
  return { lakes, rivers, coast };
}

/** Mindestumfang für Seen aus OSM: Seen unter etwa 1,5 mm im Modell entfallen ohnehin. */
export function minPerimeter(scale) {
  return (4 * 1.5) / scale;
}

// ---------------------------------------------------------------------------
// Gewässer aus Natural Earth (gemeinfrei) für große Karten
// ---------------------------------------------------------------------------
const neCache = new Map();
export const _test = { forget() { neCache.clear(); } };

async function loadNE(name, { signal, busy = noop } = {}) {
  if (neCache.has(name)) return neCache.get(name);
  let lastErr = null;
  for (const tpl of NE_URLS) {
    try {
      busy('Gewässer laden (Natural Earth) …', 'load');
      const r = await fetch(tpl.replace('{name}', name), { signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      neCache.set(name, j);
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      lastErr = e;
    }
  }
  throw new Error(`Natural Earth (${name}) nicht erreichbar: ${lastErr && lastErr.message}`);
}

function featBox(geom) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const walk = (x) => {
    if (typeof x[0] === 'number') { if (x[0] < a) a = x[0]; if (x[0] > c) c = x[0]; if (x[1] < b) b = x[1]; if (x[1] > d) d = x[1]; return; }
    for (const y of x) walk(y);
  };
  walk(geom.coordinates);
  return [a, b, c, d];
}

/** Gleichwertige Web-Kartenzoomstufe einer Karte (für die Auswahl der Natural-Earth-Flüsse). */
export function equivZoom(lat, groundWidth) {
  return Math.log2((40075016 * Math.cos(lat * D2R)) / groundWidth) + 1;
}

let netz = null;
/**
 * Flüsse für große Karten aus dem fertigen Netz (fluss_daten.js, stammt aus Natural Earth). box: Bereich der Daten, view: Bereich der
 * Karte, sea: Landflächen – die der ganz großen Karten sind gröber, dort reicht die Mündung bis an deren Küste.
 */
function worldRivers(box, groundWidth, view, shifts, sea) {
  netz = netz || unpackRivers(FLUESSE);
  const net = shifts.length < 2 ? netz : netz.flatMap((r) => shifts.map((sh) => (sh ? { ...r, pts: r.pts.map(([x, y]) => [x + sh, y]), box: [r.box[0] + sh, r.box[1], r.box[2] + sh, r.box[3]] } : r)));
  const out = pickRivers(net, box, groundWidth, view), ends = out.filter((r) => r.sea);
  if (sea && ends.length) {
    const P = ends.map((r) => r.pts[r.pts.length - 1]), best = P.map(() => null), near = bins(P, 0.5);
    for (const poly of sea.land) for (const r of poly) for (let s = 0, m = r.length; s < m; s++) near(r[s], r[(s + 1) % m], 100, (k) => { const [d, t] = toSeg(P[k], r[s], r[(s + 1) % m]); if (!best[k] || d < best[k][0]) best[k] = [d, at(r[s], r[(s + 1) % m], t)]; });
    ends.forEach((r, k) => { if (!best[k] || best[k][0] > 100 || best[k][0] < 0.2) return; r.pts.push(best[k][1]); r.u.push(+(r.u[r.u.length - 1] + (best[k][0] * 1000) / groundWidth).toFixed(4)); });
  }
  return out;
}

/** Natural-Earth-Gewässer im Bereich bbox [s, w, n, e]. res: 'ne10' | 'ne50'. opt.view: Bereich der Karte (danach richtet sich die Auswahl der Flüsse). */
export async function fetchNaturalEarth(bbox, res, lat, groundWidth, opt = {}) {
  const sfx = res === 'ne10' ? '10m' : '50m';
  const padLon = (bbox[3] - bbox[1]) * 0.1, padLat = (bbox[2] - bbox[0]) * 0.1;
  const B = [bbox[1] - padLon, bbox[0] - padLat, bbox[3] + padLon, bbox[2] + padLat]; // [w, s, e, n]
  const inB = (fb) => fb[0] <= B[2] && B[0] <= fb[2] && fb[1] <= B[3] && B[1] <= fb[3];
  // Reicht der Bereich über die Datumsgrenze, zählt jedes Merkmal auch um 360 Grad verschoben
  const shifts = B[2] > 180 ? [0, 360] : B[0] < -180 ? [0, -360] : [0];
  const moved = (coords, sh) => (!sh ? coords : typeof coords[0] === 'number' ? [coords[0] + sh, coords[1]] : coords.map((c) => moved(c, sh)));
  const each = (features, fn) => { for (const sh of shifts) for (const f of features) { if (!f.geometry) continue; const g = sh ? { ...f.geometry, coordinates: moved(f.geometry.coordinates, sh) } : f.geometry; if (inB(featBox(g))) fn(g, f.properties || {}); } };
  const zEq = equivZoom(lat, groundWidth);
  const names = { land: `ne_${sfx}_land`, lakes: [`ne_${sfx}_lakes`] };
  const europe = B[0] < 45 && B[2] > -25 && B[1] < 72 && B[3] > 34;
  if (res === 'ne10' && europe) names.lakes.push('ne_10m_lakes_europe');
  const out = { sea: null, lakes: [], rivers: [] };
  if (opt.sea !== false) {
    const land = await loadNE(names.land, opt);
    const polys = [];
    each(land.features, (g) => {
      const list = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of list) if (inB(featBox({ coordinates: poly }))) polys.push(poly.map((r) => r.slice(0, -1)));
    });
    out.sea = { land: polys };
  }
  if (opt.lakes !== false) {
    for (const nm of names.lakes) {
      const j = await loadNE(nm, opt);
      each(j.features, (g, pr) => {
        if (pr.min_zoom != null && pr.min_zoom > zEq + 1.5) return;
        const list = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        for (const poly of list) out.lakes.push({ rings: poly.map((r) => r.slice(0, -1)), river: false, name: pr.name_de || pr.name || '' });
      });
    }
  }
  if (opt.rivers !== false) out.rivers = worldRivers([B[1], B[0], B[3], B[2]], groundWidth, opt.view || bbox, shifts, out.sea);
  return out;
}
