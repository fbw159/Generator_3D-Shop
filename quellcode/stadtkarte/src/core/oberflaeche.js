// oberflaeche.js – Oberflächenmodelle aus dem Laserscan (seit 3.2): gemessene Höhen für Häuser in Ländern
// ohne frei abrufbare 3D-Gebäude.
//
// Ein Oberflächenmodell (DOM) enthält alles, was der Laser von oben trifft: Dächer, Bäume, Boden. Zieht man
// das Geländemodell ab, bleibt die Höhe über dem Boden. Zusammen mit den Grundrissen aus OpenStreetMap
// ergeben sich daraus gemessene Trauf- und Firsthöhen und die Dachform jedes Hauses (hausform.js).
//
// loadSurface lädt für den Ausschnitt die Raster aller passenden Quellen. Ergebnis:
//   { sources: [id], label, credits: [Text], layers: [{ source, label, credit, cell, heightsOnly, dsm, dtm }] }
//   dsm, dtm: Raster wie in terrain.js (kind 'grid'), Höhen in m; dtm null: dsm ist schon die Höhe über dem Boden.
//   heightsOnly: nur die Höhe des Hauses ist brauchbar (grobes Raster, eine Zahl je Haus), nicht die Dachform.
// Alle Dienste erlauben den Abruf aus dem Browser (CORS) und die gewerbliche Nutzung mit Quellenvermerk;
// geprüft am 22.12.2026, siehe DATENQUELLEN.md.
import { fetchOk, getJson, getRange, pool, yieldUi, expand, projBox, fillHoles, loadWcs2, loadArcgis } from './laserdata.js';
import { openCog, readWindow } from './cog.js';
import { UMRISSE } from './umrisse.js';

const YEAR = new Date().getFullYear();
const D2R = Math.PI / 180;
const GEO_BZ = { url: 'https://geoservices9.civis.bz.it/geoserver/p_bz-Elevation/ows', server: 'geoserver', epsg: 25832, axes: ['E', 'N'] };
const DHMV = { url: 'https://geo.api.vlaanderen.be/DHMV/wcs', epsg: 31370, axes: ['x', 'y'] };
const EA = (id) => `https://environment.data.gov.uk/spatialdata/${id}/wcs`;
const WALES = 'https://dmwproductionblob.blob.core.windows.net/cogs/lidar/';

export const SURFACE_SOURCES = [
  {
    id: 'bev-als', country: 'Österreich', flag: 'AT', res: 1, area: UMRISSE.AT,
    label: 'Laserscan 1 m (BEV)',
    // Dateien von 50 × 50 km in ETRS89-LAEA, Name nach der Südwestecke; Stichtag 15.09.2025
    dsm: { kind: 'cog-raster', epsg: 3035, size: 50000, url: 'https://data.bev.gv.at/download/ALS/DSM/20250915/ALS_DSM_CRS3035RES50000mN{n}E{e}.tif' },
    dtm: { kind: 'cog-raster', epsg: 3035, size: 50000, url: 'https://data.bev.gv.at/download/ALS/DTM/20250915/ALS_DTM_CRS3035RES50000mN{n}E{e}.tif' },
    credit: '© BEV 2025 (ALS-Höhenraster, Daten verändert), CC BY 4.0',
    license: 'CC BY 4.0 (BEV – Bundesamt für Eich- und Vermessungswesen, Österreich)',
  },
  {
    id: 'bz-dom', country: 'Südtirol', flag: 'IT', res: 0.5, area: UMRISSE.BZ,
    label: 'Laserscan 0,5 m (Autonome Provinz Bozen)',
    dsm: { kind: 'wcs2', ...GEO_BZ, coverage: 'p_bz-Elevation__DigitalElevationModel-0.5m' },
    dtm: { kind: 'wcs2', ...GEO_BZ, coverage: 'p_bz-Elevation__DigitalTerrainModel-0.5m' },
    credit: '© Autonome Provinz Bozen – Südtirol, CC0',
    license: 'CC0 (Autonome Provinz Bozen – Südtirol, Landeskartographie)',
  },
  {
    id: 'cuzk-dmp1g', country: 'Tschechien', flag: 'CZ', res: 1, area: UMRISSE.CZ,
    label: 'Laserscan DMP 1G (ČÚZK)',
    dsm: { kind: 'arcgis-image', url: 'https://ags.cuzk.gov.cz/arcgis2/rest/services/dmp1g/ImageServer/exportImage' },
    dtm: { kind: 'arcgis-image', url: 'https://ags.cuzk.gov.cz/arcgis2/rest/services/dmr5g/ImageServer/exportImage' },
    credit: `© ČÚZK ${YEAR} (DMP 1G, DMR 5G), CC BY 4.0`,
    license: 'CC BY 4.0 (Český úřad zeměměřický a katastrální)',
  },
  {
    id: 'kartverket-dom', country: 'Norwegen', flag: 'NO', res: 1, area: UMRISSE.NO,
    label: 'Laserscan 1 m (Kartverket)',
    dsm: { kind: 'arcgis-image', url: 'https://hoydedata.no/arcgis/rest/services/NHM_DOM_25833/ImageServer/exportImage' },
    dtm: { kind: 'arcgis-image', url: 'https://hoydedata.no/arcgis/rest/services/NHM_DTM_25833/ImageServer/exportImage' },
    credit: `© Kartverket ${YEAR} (Nasjonal høydemodell), CC BY 4.0`,
    license: 'CC BY 4.0 (Kartverket, Norwegen)',
  },
  {
    id: 'ea-lidar', country: 'England', flag: 'GB', res: 1, area: UMRISSE.EN, shift: 6,
    label: 'LIDAR Composite 1 m (Environment Agency)',
    // letzter Rückstrahl (LZ): durchdringt Baumkronen eher als der erste
    dsm: { kind: 'wcs2', server: 'geoserver', epsg: 27700, axes: ['E', 'N'], url: EA('lidar-composite-digital-surface-model-last-return-dsm-1m'), coverage: '9ba4d5ac-d596-445a-9056-dae3ddec0178__Lidar_Composite_Elevation_LZ_DSM_1m' },
    dtm: { kind: 'wcs2', server: 'geoserver', epsg: 27700, axes: ['E', 'N'], url: EA('lidar-composite-digital-terrain-model-dtm-1m'), coverage: '13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m' },
    credit: `© Environment Agency ${YEAR}, Open Government Licence v3.0`,
    license: 'Open Government Licence v3.0 (Environment Agency copyright and/or database right)',
  },
  {
    id: 'wales-lidar', country: 'Wales', flag: 'GB', res: 1, area: UMRISSE.WL, shift: 6,
    label: 'LiDAR 1 m (Welsh Government)',
    dsm: { kind: 'cog', epsg: 27700, url: WALES + 'wales_dsm_32bit_cog.tif' },
    dtm: { kind: 'cog', epsg: 27700, url: WALES + 'wales_dtm_32bit_cog.tif' },
    credit: `© Crown copyright ${YEAR} (Welsh Government), Open Government Licence v3.0`,
    license: 'Open Government Licence v3.0 (Welsh Government, Natural Resources Wales)',
  },
  {
    id: 'scot-lidar', country: 'Schottland', flag: 'GB', res: 0.5, area: UMRISSE.SC, shift: 6,
    label: 'LiDAR 0,5–1 m (Scottish Government)',
    dsm: { kind: 's3-osgb', epsg: 27700, product: 'dsm' },
    dtm: { kind: 's3-osgb', epsg: 27700, product: 'dtm' },
    credit: `© Crown copyright Scottish Government, SEPA u. a., Open Government Licence v3.0`,
    license: 'Open Government Licence v3.0 (Scottish Government, SEPA, Scottish Water; Scottish Remote Sensing Portal)',
  },
  {
    id: 'dhmv', country: 'Flandern', flag: 'BE', res: 1, area: UMRISSE.VL,
    label: 'DHM Vlaanderen II 1 m (Digitaal Vlaanderen)',
    dsm: { kind: 'wcs2', ...DHMV, coverage: 'DHMVII_DSM_1m' },
    dtm: { kind: 'wcs2', ...DHMV, coverage: 'DHMVII_DTM_1m' },
    credit: 'Quelle: Digitaal Vlaanderen, DHM Vlaanderen II',
    license: 'Modellicentie Gratis Hergebruik (Digitaal Vlaanderen)',
  },
  {
    id: 'cnig-mdsn', country: 'Spanien', flag: 'ES', res: 2.5, area: UMRISSE.ES,
    label: 'Gebäudehöhen 2,5 m aus dem Laserscan (IGN España)',
    // schon Höhe über dem Boden, nur als Gebäude eingestufte Punkte – keine Bäume
    dsm: { kind: 'wcs2', url: 'https://wcs-mds.idee.es/mds', coverage: 'mdsn_e025', epsg: 25830, axes: ['x', 'y'] },
    dtm: null,
    credit: 'MDSn © Instituto Geográfico Nacional (scne.es), CC BY 4.0',
    license: 'CC BY 4.0 (IGN España, CNIG, scne.es)',
  },
  {
    id: 'ee-ndsm', country: 'Estland', flag: 'EE', res: 5, area: UMRISSE.EE, heightsOnly: true,
    label: 'Objekthöhen 5 m aus dem Laserscan (Maa- ja Ruumiamet)',
    dsm: { kind: 'wcs2', url: 'https://teenus.maaamet.ee/ows/wcs-dsm', coverage: 'ndsm-5', epsg: 3301, axes: ['x', 'y'] },
    dtm: null,
    credit: `© Maa- ja Ruumiamet ${YEAR} (Estland)`,
    license: 'Open-Data-Lizenz des estnischen Amtes für Land und Raum (Quelle und Datum nennen)',
  },
  {
    id: 'hrdem', country: 'Kanada', flag: 'CA', res: 1, area: [[41.6, -141.1, 41.6, -52, 84, -52, 84, -141.1]],
    label: 'HRDEM Laserscan 1–2 m (NRCan)',
    dsm: { kind: 'stac-hrdem', epsg: 3979, product: 'dsm' },
    dtm: { kind: 'stac-hrdem', epsg: 3979, product: 'dtm' },
    credit: 'Enthält Daten unter Open Government Licence – Canada (NRCan)',
    license: 'Open Government Licence – Canada 2.0 (Natural Resources Canada, HRDEM)',
  },
  {
    id: 'fema-structures', country: 'USA', flag: 'US', res: 1, heightsOnly: true,
    area: [[24.3, -125, 24.3, -66.5, 49.6, -66.5, 49.6, -125], [18.8, -160.6, 18.8, -154.6, 22.4, -154.6, 22.4, -160.6], [51, -170, 51, -129.5, 71.6, -129.5, 71.6, -170], [17.6, -67.4, 17.6, -64.4, 18.6, -64.4, 18.6, -67.4]],
    label: 'Gebäudehöhen USA Structures (FEMA, ORNL)',
    dsm: { kind: 'esri-heights', url: 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query', field: 'HEIGHT' },
    dtm: null,
    credit: 'Gebäudehöhen: ORNL, FEMA (USA Structures), CC BY 4.0',
    license: 'CC BY 4.0 (Oak Ridge National Laboratory; FEMA Geospatial Response Office)',
  },
];

// ---------------------------------------------------------------------------
// Auswahl
// ---------------------------------------------------------------------------
function inRing(la, lo, f) {
  let inside = false;
  for (let i = 0, n = f.length, j = n - 2; i < n; j = i, i += 2) {
    if ((f[i] > la) !== (f[j] > la) && lo < ((f[j + 1] - f[i + 1]) * (la - f[i])) / (f[j] - f[i]) + f[i + 1]) inside = !inside;
  }
  return inside;
}

/** Berührt der Umriss den Ausschnitt? (Ausschnitte sind klein: Ecken, Mitte und Umrisspunkte reichen.) */
function touches(area, b) {
  const pts = [[b[0], b[1]], [b[0], b[3]], [b[2], b[1]], [b[2], b[3]], [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]];
  return area.some((f) => {
    if (pts.some(([la, lo]) => inRing(la, lo, f))) return true;
    for (let i = 0; i < f.length; i += 2) if (f[i] >= b[0] && f[i] <= b[2] && f[i + 1] >= b[1] && f[i + 1] <= b[3]) return true;
    return false;
  });
}

/** Quellen, deren Gebiet den Ausschnitt berührt. */
export function surfaceCandidates(bbox) {
  return SURFACE_SOURCES.filter((s) => touches(s.area, bbox));
}

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------
const cogs = new Map(); // URL -> geöffnete Datei (Kopf und Verzeichnisse)

async function cogWindow(url, d, box, cell, ctx) {
  if (!cogs.has(url)) {
    const p = openCog(url, (u, a, n) => getRange(u, a, n), { epsg: d.epsg });
    p.catch(() => cogs.delete(url));
    cogs.set(url, p);
  }
  const cog = await cogs.get(url);
  const g = await readWindow(cog, projBox(d.epsg, box), cell, {
    getRange: (u, a, n) => getRange(u, a, n, ctx), pool, pause: yieldUi, maxBytes: 90e6,
    onBytes: ctx.onBytes,
  });
  if (g) g.epsg = d.epsg;
  return g;
}

/** Mehrere Raster gleicher Rasterweite und Ausrichtung zu einem zusammensetzen (erstes mit Wert gewinnt). */
export function mosaic(grids) {
  const L = grids.filter(Boolean);
  if (L.length < 2) return L[0] || null;
  const { dx, dy, epsg } = L[0];
  const x0 = Math.min(...L.map((g) => g.x0)), y1 = Math.max(...L.map((g) => g.y1));
  const nx = Math.round((Math.max(...L.map((g) => g.x0 + g.nx * g.dx)) - x0) / dx), ny = Math.round((y1 - Math.min(...L.map((g) => g.y1 - g.ny * g.dy))) / dy);
  const data = new Float32Array(nx * ny).fill(NaN);
  for (const g of L) {
    // auch andere Rasterweiten: nächster Nachbar
    const same = Math.abs(g.dx - dx) < 1e-6 && Math.abs(g.dy - dy) < 1e-6;
    const i0 = Math.max(0, Math.floor((g.x0 - x0) / dx)), i1 = Math.min(nx, Math.ceil((g.x0 + g.nx * g.dx - x0) / dx));
    const j0 = Math.max(0, Math.floor((y1 - g.y1) / dy)), j1 = Math.min(ny, Math.ceil((y1 - g.y1 + g.ny * g.dy) / dy));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const q = j * nx + i;
      if (Number.isFinite(data[q])) continue;
      const a = same ? Math.round((x0 - g.x0) / dx) + i : Math.floor((x0 + (i + 0.5) * dx - g.x0) / g.dx);
      const b = same ? Math.round((g.y1 - y1) / dy) + j : Math.floor((g.y1 - (y1 - (j + 0.5) * dy)) / g.dy);
      if (a >= 0 && b >= 0 && a < g.nx && b < g.ny) data[q] = g.data[b * g.nx + a];
    }
  }
  return { kind: 'grid', epsg, x0, y1, dx, dy, nx, ny, data };
}

/** Große Dateien in einem festen Netz (BEV): alle, die der Ausschnitt berührt. */
async function loadCogRaster(d, box, cell, ctx) {
  const [x0, y0, x1, y1] = projBox(d.epsg, box);
  const out = [];
  for (let n = Math.floor(y0 / d.size) * d.size; n <= y1; n += d.size) for (let e = Math.floor(x0 / d.size) * d.size; e <= x1; e += d.size) {
    try {
      out.push(await cogWindow(d.url.replace('{n}', n).replace('{e}', e), d, box, cell, ctx));
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (err.status !== 404) out.push(err); // außerhalb des Landes gibt es keine Datei
    }
  }
  const grids = out.filter((g) => g && !(g instanceof Error));
  if (!grids.length && out.some((g) => g instanceof Error)) throw out.find((g) => g instanceof Error);
  return mosaic(grids);
}

/** Kanada: HRDEM-Mosaik über die STAC-Suche, erst 1 m, sonst 2 m. */
async function loadHrdem(d, box, cell, ctx) {
  for (const res of [1, 2]) {
    const j = await getJson(`https://datacube.services.geo.ca/stac/api/search?collections=hrdem-mosaic-${res}m&bbox=${box[1].toFixed(6)},${box[0].toFixed(6)},${box[3].toFixed(6)},${box[2].toFixed(6)}&limit=8`, ctx);
    const grids = [];
    for (const f of j.features || []) {
      const a = f.assets && f.assets[d.product];
      if (a && /\.tif$/.test(a.href)) grids.push(await cogWindow(a.href, d, box, cell, ctx));
    }
    const g = mosaic(grids);
    if (g && share(g) > 0.05) return g;
  }
  return null;
}

// Schottland: je Befliegung ein Ordner, Dateien nach dem Blattnetz des Ordnance Survey (NT27 = 10 km,
// NT27SE = 5 km, NT2573 = 1 km); neueste zuerst
const SCOT = 'https://srsp-open-data.s3.eu-west-2.amazonaws.com/';
const SCOT_DIRS = ['national-lidar-programme', 'orkney-islands-council-23', 'phase-6', 'phase-5', 'phase-4', 'phase-3', 'phase-2', 'phase-1'];
const SCOT_KM = ['national-lidar-programme', 'orkney-islands-council-23']; // Kilometerblätter

/** Blatt des britischen Netzes (10 km) zu Koordinaten: [Name, Südwestecke x, y]. */
export function osgbSquare(x, y) {
  const e = Math.floor(x / 100000), n = Math.floor(y / 100000);
  const letter = (k) => String.fromCharCode(65 + (k >= 8 ? k + 1 : k)); // ohne I
  const i1 = (19 - n) - ((19 - n) % 5) + Math.floor((e + 10) / 5), i2 = (((19 - n) * 5) % 25) + ((e + 10) % 5);
  const X = Math.floor((x % 100000) / 10000), Y = Math.floor((y % 100000) / 10000);
  return [letter(i1) + letter(i2) + X + Y, e * 100000 + X * 10000, n * 100000 + Y * 10000];
}

/** Lage eines Blattes nach seinem Namen: [x, y, Kantenlänge]. x0, y0: Ecke des 100-km-Quadrats. */
export function sheetBox(name, x0, y0) {
  const k = name.match(/^[A-Z]{2}(\d)(\d)(\d)(\d)(?!\d)/); // Kilometerblatt NT2573: Ost 25 km, Nord 73 km
  if (k) return [x0 + (+k[1] * 10 + +k[2]) * 1000, y0 + (+k[3] * 10 + +k[4]) * 1000, 1000];
  const q = name.match(/^[A-Z]{2}(\d)(\d)(NE|NW|SE|SW)?/);
  if (!q) return null;
  const x = x0 + +q[1] * 10000, y = y0 + +q[2] * 10000;
  return q[3] ? [x + (q[3][1] === 'E' ? 5000 : 0), y + (q[3][0] === 'N' ? 5000 : 0), 5000] : [x, y, 10000];
}

async function loadScotland(d, box, cell, ctx) {
  const b = projBox(d.epsg, box);
  const squares = [];
  for (let y = Math.floor(b[1] / 1e4) * 1e4; y <= b[3]; y += 1e4) for (let x = Math.floor(b[0] / 1e4) * 1e4; x <= b[2]; x += 1e4) squares.push(osgbSquare(x + 1, y + 1));
  const files = [];
  const jobs = SCOT_DIRS.flatMap((dir, k) => squares.map((sq) => [dir, k, sq]));
  await pool(jobs, 6, async ([dir, k, [sq, x0, y0]]) => {
    // Kilometerblätter nennen erst Ost, dann Nord: Suchwort je Kilometer Ost, sonst das 10-km-Blatt
    const lists = SCOT_KM.includes(dir) ? Array.from({ length: 10 }, (_, i) => sq.slice(0, 3) + i + sq[3]) : [sq];
    await pool(lists, 5, async (pre) => {
      const r = await fetchOk(`${SCOT}?list-type=2&prefix=lidar/${dir}/${d.product}/27700/gridded/${pre}&max-keys=200`, ctx);
      for (const m of (await r.text()).matchAll(/<Key>([^<]+\.tif)<\/Key>/g)) {
        const s = sheetBox(m[1].split('/').pop(), Math.floor(x0 / 1e5) * 1e5, Math.floor(y0 / 1e5) * 1e5);
        if (s && s[0] < b[2] && s[0] + s[2] > b[0] && s[1] < b[3] && s[1] + s[2] > b[1]) files.push({ url: SCOT + m[1], rank: k });
      }
    });
  });
  if (!files.length) return null;
  files.sort((p, q) => p.rank - q.rank);
  const grids = [];
  for (const f of files.slice(0, 40)) {
    try { grids.push(await cogWindow(f.url, d, box, cell, ctx)); } catch (e) { if (e.name === 'AbortError') throw e; }
  }
  return mosaic(grids);
}

/** USA: Umrisse mit einer Höhe je Haus als Raster (Höhe über dem Boden). */
async function loadEsriHeights(d, box, cell, ctx) {
  const lat = (box[0] + box[2]) / 2, dx = cell / (111320 * Math.cos(lat * D2R)), dy = cell / 110574;
  const nx = Math.ceil((box[3] - box[1]) / dx), ny = Math.ceil((box[2] - box[0]) / dy);
  const data = new Float32Array(nx * ny).fill(NaN);
  let n = 0;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ f: 'geojson', where: `${d.field}>0`, geometry: [box[1], box[0], box[3], box[2]].map((v) => v.toFixed(7)).join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: d.field, orderByFields: 'OBJECTID', geometryPrecision: '7', resultOffset: String(page * 2000), resultRecordCount: '2000' });
    const j = await getJson(`${d.url}?${q}`, ctx);
    const fs = j.features || [];
    for (const f of fs) {
      const h = +(f.properties || {})[d.field];
      if (!(h > 0) || !f.geometry) continue;
      for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []) {
        fillPolygon(poly.map((r) => r.map(([lo, la]) => [(lo - box[1]) / dx, (box[2] - la) / dy])), nx, ny, (k) => { data[k] = Number.isFinite(data[k]) ? Math.max(data[k], h) : h; });
        n++;
      }
    }
    if (fs.length < 2000) break;
  }
  return n ? { kind: 'grid', epsg: 4326, x0: box[1], y1: box[2], dx, dy, nx, ny, data } : null;
}

/** Zellen (Mitten) in einem Vieleck mit Löchern, Koordinaten in Zellen (gerade/ungerade Regel). */
export function fillPolygon(rings, nx, ny, fn) {
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  for (let j = Math.max(0, Math.ceil(y0 - 0.5)); j <= Math.min(ny - 1, Math.floor(y1 - 0.5)); j++) {
    const y = j + 0.5, xs = [];
    for (const r of rings) for (let i = 0, m = r.length, k = m - 1; i < m; k = i++) {
      const a = r[i], b = r[k];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil(xs[q] - 0.5)); i <= Math.min(nx - 1, Math.floor(xs[q + 1] - 0.5)); i++) fn(j * nx + i);
  }
}

const LOADERS = {
  'cog-raster': loadCogRaster,
  cog: (d, box, cell, ctx) => cogWindow(d.url, d, box, cell, ctx),
  'stac-hrdem': loadHrdem,
  's3-osgb': loadScotland,
  'esri-heights': loadEsriHeights,
  // die Lader der Geländedienste rechnen mit „Rasterweite im Modell / 1,5“
  wcs2: (d, box, cell, ctx) => loadWcs2({ ...d, res: cell }, box, cell * 1.5, ctx),
  'arcgis-image': (d, box, cell, ctx) => loadArcgis({ ...d, res: cell }, box, cell * 1.5, ctx),
};

/** Anteil der Zellen mit Wert; ein Raster mit überall demselben Wert gilt als leer. */
function share(g) {
  let n = 0, lo = Infinity, hi = -Infinity, m = 0;
  const step = Math.max(1, Math.floor(g.data.length / 40000));
  for (let i = 0; i < g.data.length; i += step) { m++; const v = g.data[i]; if (Number.isFinite(v)) { n++; if (v < lo) lo = v; if (v > hi) hi = v; } }
  return hi - lo < 0.01 ? 0 : n / m;
}

/** Größte Rasterseite: breitere Ausschnitte bekommen ein gröberes Raster. */
const MAX_CELLS = 2000;

/**
 * Oberflächenmodelle für den Ausschnitt laden. ctx: { signal, onProgress(text, anteil), onWarn(text) }.
 * Rückgabe null, wenn keine Quelle Daten hat.
 */
export async function loadSurface(bbox, ctx = {}) {
  const box = expand(bbox, 20);
  const wM = (box[3] - box[1]) * 111320 * Math.cos(((box[0] + box[2]) / 2) * D2R), hM = (box[2] - box[0]) * 110574;
  const layers = [];
  for (const src of surfaceCandidates(bbox)) {
    const cell = Math.max(src.res, Math.max(wM, hM) / MAX_CELLS);
    let mb = 0;
    const say = (t) => ctx.onProgress && ctx.onProgress(`${src.country}: ${t}${mb > 1e5 ? ` … ${(mb / 1e6).toFixed(1).replace('.', ',')} MB` : ' …'}`, 0.5);
    const c2 = { signal: ctx.signal, onBytes: (n) => { mb += n; say('Gebäudehöhen aus dem Laserscan laden'); } };
    say('Gebäudehöhen aus dem Laserscan laden');
    try {
      const dsm = await LOADERS[src.dsm.kind](src.dsm, box, cell, c2);
      if (!dsm || share(dsm) < 0.01) continue;
      let dtm = null;
      if (src.dtm) {
        // Boden: glatt, ein gröberes Raster genügt; Löcher unter Häusern füllen
        dtm = await LOADERS[src.dtm.kind](src.dtm, box, Math.max(cell, 3), c2);
        if (!dtm || share(dtm) < 0.01) continue;
        fillHoles(dtm.data, dtm.nx, dtm.ny, 12);
      }
      layers.push({ source: src.id, label: src.label, country: src.country, credit: src.credit, cell, shift: src.shift || 2.5, heightsOnly: !!src.heightsOnly, dsm, dtm });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (ctx.onWarn) ctx.onWarn(`${src.label}: ${e.message}`);
    }
    await yieldUi();
  }
  if (!layers.length) return null;
  return { sources: layers.map((l) => l.source), label: layers.map((l) => l.label).join(' · '), credits: layers.map((l) => l.credit), layers };
}

export const _test = { touches, share };
