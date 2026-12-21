// labor.mjs – Labor für die Automatik (relief.js): rechnet für Testausschnitte aus echten Höhendaten
// Reliefhöhe, Farbgrenzen und Übergänge – ohne Geometriekern – und schreibt Raster für die Bilder (labor_bilder.py).
// Aufruf: node tests/labor.mjs <Ordner mit DEM-Dateien> <Ausgabeordner> [Filter]
// DEM-Dateien: <name>.json (wie im Generator: kind tiles | grid) + <name>.f32 (Höhen, Float32, NaN = keine Daten).
import fs from 'node:fs';
import path from 'node:path';
import { planGeometry, fmtFactor, fmtInt } from '../src/core/proj.js';
import { makeSampler } from '../src/core/sampler.js';
import { fillGaps, gaussBlur, rasterize } from '../src/core/raster.js';
import { terrainStats, autoRelief, zoneLines, naturalOffsets, zoneMask, ZONES, climateLines } from '../src/core/relief.js';
import { shapePoints } from '../src/core/proj.js';

const [DEMS, OUT, FILTER = ''] = process.argv.slice(2);
const LIFT = 0.4;

export const SZENEN = {
  // Alpen (Tirol, 30 m)
  tal_12km: { dem: 'alpen', center: { lat: 47.13, lon: 11.33 }, groundWidth: 12000 },
  inntal_30km: { dem: 'alpen', center: { lat: 47.27, lon: 11.45 }, groundWidth: 30000 },
  tirol_60km: { dem: 'alpen', center: { lat: 47.40, lon: 11.50 }, groundWidth: 60000 },
  tirol_kreis: { dem: 'alpen', center: { lat: 47.25, lon: 11.55 }, groundWidth: 45000, shape: 'circle' },
  vorland_40km: { dem: 'alpen', center: { lat: 47.80, lon: 11.50 }, groundWidth: 40000 },
  // Sierra Nevada und Längstal (90 m)
  sierra_60km: { dem: 'sierra', center: { lat: 37.25, lon: -118.65 }, groundWidth: 60000 },
  sierra_200km: { dem: 'sierra', center: { lat: 37.63, lon: -119.05 }, groundWidth: 200000 },
  laengstal_80km: { dem: 'sierra', center: { lat: 37.3, lon: -120.2 }, groundWidth: 80000 },
  // Zion (30 m), Fuji, Luxemburg
  zion_25km: { dem: 'zion', center: { lat: 37.32, lon: -113.05 }, groundWidth: 25000 },
  fuji_30km: { dem: 'fuji', center: { lat: 35.3606, lon: 138.7274 }, groundWidth: 30000 },
  luxemburg_70km: { dem: 'lux', center: { lat: 49.82, lon: 6.13 }, groundWidth: 70000 },
  // Welt (10 Bogenminuten, mit Meer)
  alpen_800km: { dem: 'welt', center: { lat: 46.5, lon: 10.5 }, groundWidth: 800000 },
  deutschland_900km: { dem: 'welt', center: { lat: 51.2, lon: 10.4 }, groundWidth: 900000 },
  europa_4000km: { dem: 'welt', center: { lat: 52, lon: 12 }, groundWidth: 4000000 },
  skandinavien_1800km: { dem: 'welt', center: { lat: 64.5, lon: 16 }, groundWidth: 1800000 },
  island_600km: { dem: 'welt', center: { lat: 64.95, lon: -18.6 }, groundWidth: 600000 },
  neuseeland_1500km: { dem: 'welt', center: { lat: -41.5, lon: 172.5 }, groundWidth: 1500000 },
  himalaya_2500km: { dem: 'welt', center: { lat: 30.5, lon: 84 }, groundWidth: 2500000 },
  anden_3000km: { dem: 'welt', center: { lat: -20, lon: -68 }, groundWidth: 3000000 },
  norddeutschland_400km: { dem: 'welt', center: { lat: 53.6, lon: 11.5 }, groundWidth: 400000 },
  italien_1200km: { dem: 'welt', center: { lat: 42.3, lon: 12.6 }, groundWidth: 1200000 },
  usa_west_2500km: { dem: 'welt', center: { lat: 40, lon: -113 }, groundWidth: 2500000 },
};

const cache = new Map();
function loadDem(name) {
  if (cache.has(name)) return cache.get(name);
  const meta = JSON.parse(fs.readFileSync(path.join(DEMS, name + '.json'), 'utf8'));
  const b = fs.readFileSync(path.join(DEMS, name + '.f32'));
  meta.data = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  cache.set(name, meta);
  return meta;
}

/** Rasterweite der Höhendaten in der Natur (m) */
export function demCellM(dem, lat) {
  if (dem.kind === 'grid') return dem.dy * 111320;
  return (40075016.7 / (256 * 2 ** dem.z)) * Math.cos((lat * Math.PI) / 180);
}

export function szene(name, sc, extra = {}) {
  const dem = loadDem(sc.dem);
  const p = { name, shape: 'square', width: 200, ...sc, ...extra };
  delete p.dem;
  const plan = planGeometry(p);
  const { dims, scale, proj } = plan;
  const P = plan.params;
  const c = plan.cell, marg = 3;
  const nx = Math.ceil(dims.innerW / c) + 1 + 2 * marg, ny = Math.ceil(dims.innerH / c) + 1 + 2 * marg;
  const g = { c, nx, ny, x0: -((nx - 1) * c) / 2, y0: -((ny - 1) * c) / 2 };
  const N = nx * ny;
  const sample = makeSampler(dem);
  const raw = new Float64Array(N), lat = new Float32Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [la, lo] = proj.toLatLon(g.x0 + i * c, g.y0 + j * c);
    raw[j * nx + i] = sample(la, lo); lat[j * nx + i] = la;
  }
  const gaps = fillGaps(raw, nx, ny);
  const seaMask = new Uint8Array(N);
  if (dem.sea) for (let q = 0; q < N; q++) if (raw[q] < 0.5) seaMask[q] = 1;
  for (let q = 0; q < N; q++) raw[q] = Math.max(0, raw[q]);
  const sig = [0, 0.7, 1.6][P.relief.smooth | 0] || 0;
  const elev = sig ? gaussBlur(raw, nx, ny, sig) : Float64Array.from(raw);
  const inside = new Uint8Array(N);
  rasterize([shapePoints(P.shape, dims.innerW, dims.innerH)], g, inside, 1);
  const land = new Uint8Array(N);
  let anySea = false;
  for (let q = 0; q < N; q++) { if (inside[q] && !seaMask[q]) land[q] = 1; else if (inside[q]) anySea = true; }
  const st = terrainStats(elev, land, g, anySea);
  const R = autoRelief(st, scale, dims.innerW, { adjust: P.relief.adjust, factor: P.relief.factor });
  const base = P.relief.base;
  const Z = new Float64Array(N);
  for (let q = 0; q < N; q++) Z[q] = seaMask[q] ? base : base + LIFT + (elev[q] - st.lo) * R.k;
  let zTop = 0;
  for (let q = 0; q < N; q++) if (land[q] && Z[q] > zTop) zTop = Z[q];
  // Farbgrenzen
  const wide = plan.groundW > 150000;
  const zl = zoneLines(elev, land, g, wide ? (q) => lat[q] : P.center.lat, c / scale, demCellM(dem, P.center.lat), { rock: P.zones.rock, snow: P.zones.snow, shift: P.zones.shift, lo: st.lo });
  const zOf = (m) => Math.round((base + LIFT + (m - st.lo) * R.k) * 5) / 5;
  let zr = zl.rock != null ? zOf(zl.rock) : null, zs = zl.snow != null ? zOf(zl.snow) : null;
  let band = P.zones.natural ? ZONES.BAND : 0;
  if (zr != null && zr >= zTop - 0.2) zr = null;
  if (zs != null && zs >= zTop - 0.2) zs = null;
  if (zr != null && zs != null) {
    if (zs - zr < 0.6) zr = null; // Felsband zu dünn
    else band = Math.min(band, Math.floor(((zs - zr - ZONES.SKIN) / 2) * 5 + 1e-6) / 5);
  }
  if (band < 0.2) band = 0;
  const off = band ? naturalOffsets(Z, g, band, land, P.center.lat < 0) : { rock: null, snow: null };
  const nLand = st.n;
  const minN = Math.max(ZONES.MIN_AREA / (c * c), ZONES.MIN_SHARE * nLand);
  let rockM = zr != null ? zoneMask(Z, off.rock, g, land, zr, band) : null;
  if (rockM && rockM.n < minN) { rockM = null; zr = null; }
  let snowM = zs != null ? zoneMask(Z, off.snow, g, land, zs, band, rockM ? rockM.on : null) : null;
  if (snowM && snowM.n < minN) { snowM = null; zs = null; }
  const cls = new Uint8Array(N); // 0 außen, 1 Meer, 2 Land, 3 Fels, 4 Schnee
  for (let q = 0; q < N; q++) {
    if (!inside[q]) continue;
    cls[q] = seaMask[q] ? 1 : 2;
    if (land[q] && rockM && rockM.on[q]) cls[q] = 3;
    if (land[q] && snowM && snowM.on[q]) cls[q] = 4;
  }
  // Schichten mit zwei Geländefarben je Grenze (für die Zahl der Farbwechsel)
  const twoLayers = (z) => (z == null ? 0 : band ? Math.round((2 * band + ZONES.SKIN) / 0.2) : 1);
  const info = {
    name, nx, ny, c, breite_km: plan.groundW / 1000, massstab: plan.ratio, lat: P.center.lat,
    lo: Math.round(st.lo), hi: Math.round(st.hi), delta: Math.round(st.delta), slopeQ: +st.slopeQ.toFixed(1),
    real_mm: +R.real.toFixed(1), ziel_mm: +R.target.toFixed(1), relief_mm: +R.reliefMM.toFixed(1), ueberhoehung: +R.exag.toFixed(2), auto: R.auto, regel: R.rule, grenze: R.limit,
    steil_tan: +(R.k * st.slopeQ).toFixed(2), zTop: +zTop.toFixed(1),
    klima: { fels: Math.round(zl.clim.rock), schnee: Math.round(zl.clim.snow) }, ausgleich_m: Math.round(zl.gen),
    fels_m: zl.rock != null ? Math.round(zl.rock) : null, schnee_m: zl.snow != null ? Math.round(zl.snow) : null,
    fels_z: zr, schnee_z: zs, band,
    anteil_fels: rockM ? +((100 * (rockM.n - (snowM ? snowM.n : 0))) / nLand).toFixed(1) : 0, anteil_schnee: snowM ? +((100 * snowM.n) / nLand).toFixed(1) : 0,
    wechsel_grenzen: twoLayers(zr) + twoLayers(zs), luecken: gaps,
  };
  return { info, Z, cls, g, base };
}

const VARIANTEN = {
  tirol_kreis_hart: ['tirol_kreis', { zones: { natural: false } }],
  tirol_kreis_plus: ['tirol_kreis', { zones: { shift: 50 }, relief: { adjust: 50 } }],
  tirol_kreis_minus: ['tirol_kreis', { zones: { shift: -50 }, relief: { adjust: -50 } }],
  sierra_60km_hart: ['sierra_60km', { zones: { natural: false } }],
};
for (const [k, [b, extra]] of Object.entries(VARIANTEN)) SZENEN[k] = { ...SZENEN[b], ...extra };

if (OUT) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, sc] of Object.entries(SZENEN)) {
    if (FILTER && !name.includes(FILTER)) continue;
    const t0 = Date.now();
    const r = szene(name, sc);
    fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(r.info));
    fs.writeFileSync(path.join(OUT, name + '.z'), Buffer.from(Float32Array.from(r.Z).buffer));
    fs.writeFileSync(path.join(OUT, name + '.cls'), Buffer.from(r.cls.buffer));
    const i = r.info;
    console.log(`${name.padEnd(22)} ${String(i.breite_km).padStart(5)} km  ${fmtInt(i.lo)}–${fmtInt(i.hi)} m  real ${String(i.real_mm).padStart(5)}  Ziel ${String(i.ziel_mm).padStart(5)}  → ${String(i.relief_mm).padStart(5)} mm (${fmtFactor(i.ueberhoehung)}, ${i.regel}${i.grenze ? '/' + i.grenze : ''}, steil ${i.steil_tan})  Fels ${i.fels_m ?? '–'} m ${i.anteil_fels} %  Schnee ${i.schnee_m ?? '–'} m ${i.anteil_schnee} %  Band ${i.band}  ${Date.now() - t0} ms`);
  }
}
