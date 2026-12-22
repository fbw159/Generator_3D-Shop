// Testbündel für echte Daten im Browser (nicht Teil des Programms): lädt die Laserscan-Quellen für
// einen Ausschnitt und meldet Kennzahlen. Aufruf in der Konsole einer https-Seite:
//   const { LDT } = await import('https://cdn.jsdelivr.net/gh/fbw159/Generator_3D-Shop@<commit>/quellcode/stadtkarte/tests/browser/ldt.mjs');
//   await LDT.buildings([süd, west, nord, ost]);  await LDT.terrain([…], 1.5);
//   await LDT.surface([…]);  await LDT.hoch(48.2085, 16.3731, 60);  LDT.houses(osmText, einstellungen, LDT.lastSurface);
import * as LD from '../../src/core/laserdata.js';
import * as OF from '../../src/core/oberflaeche.js';
import * as MH from '../../src/core/mapterhorn.js';
import * as HF from '../../src/core/hausform.js';
import { projector } from '../../src/core/geodesy.js';
import { parseOverpass, buildQuery } from '../../src/core/osm.js';
import { extractFeatures } from '../../src/core/features.js';
import { planGeometry } from '../../src/core/model.js';
import { makeSampler, fetchDem } from '../../src/core/terrain.js';
import { loadDecoder, setDracoSource } from '../../src/core/decoders.js';
import dracoJs from '../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js';
import dracoWasm from '../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm';

setDracoSource({ js: dracoJs, wasm: Uint8Array.from(atob(dracoWasm), (c) => c.charCodeAt(0)) });

const log = [];
const ctx = { onProgress: (t) => log.push(t), onWarn: (t) => log.push('WARN ' + t), loadDecoder };

export const LDT = {
  LD, OF, MH, HF, projector, parseOverpass, buildQuery, extractFeatures, planGeometry, makeSampler, log,
  async buildings(bbox) {
    const t0 = performance.now();
    const r = await LD.loadBuildings(bbox, ctx);
    const ms = Math.round(performance.now() - t0);
    if (!r) return { ms, none: true, log: log.slice(-5) };
    const faces = r.buildings.reduce((s, b) => s + b.faces.length, 0);
    const rings = r.buildings.reduce((s, b) => s + b.faces.reduce((t, f) => t + f.length, 0), 0);
    const tops = r.buildings.map((b) => Math.max(...b.faces.flatMap((f) => f[0].filter((_, i) => i % 3 === 2))) - b.base);
    tops.sort((a, b) => a - b);
    LDT.last = r;
    return { ms, sources: r.sources, credits: r.credits, n: r.buildings.length, faces, rings, stats: r.stats, topMedian: tops[tops.length >> 1], topMax: tops[tops.length - 1], json: JSON.stringify(r).length };
  },
  async terrain(bbox, cellM = 2, more = true) {
    const t0 = performance.now();
    const dem = await LD.loadTerrain(bbox, cellM, { ...ctx, makeSampler, more: more ? MH.loadMapterhorn : undefined, fallback: () => fetchDem(bbox) });
    const ms = Math.round(performance.now() - t0);
    if (!dem) return { ms, none: true, log: log.slice(-5) };
    const s = makeSampler(dem);
    const vals = [];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) vals.push(s(bbox[0] + (bbox[2] - bbox[0]) * i / 10, bbox[1] + (bbox[3] - bbox[1]) * j / 10));
    const fin = vals.filter(Number.isFinite);
    LDT.lastDem = dem;
    return { ms, kind: dem.kind, source: dem.source, label: dem.label, credits: dem.credits, layers: dem.layers ? dem.layers.map((l) => [l.kind, l.source, l.nx || l.w, l.ny || l.h, l.coverage]) : [dem.nx || dem.w, dem.ny || dem.h, dem.coverage], min: Math.min(...fin), max: Math.max(...fin), nan: vals.length - fin.length, sample: vals.slice(0, 5).map((v) => +v.toFixed(2)) };
  },
  /** Oberflächenmodelle laden: Quelle, Rastergröße, Anteil mit Daten, Dauer. */
  async surface(bbox) {
    const t0 = performance.now(), n0 = log.length;
    const r = await OF.loadSurface(bbox, ctx);
    const ms = Math.round(performance.now() - t0);
    LDT.lastSurface = r;
    return { ms, layers: r ? r.layers.map((l) => ({ id: l.source, cell: +l.cell.toFixed(2), n: [l.dsm.nx, l.dsm.ny], ok: +OF._test.share(l.dsm).toFixed(3), dtm: l.dtm && [l.dtm.nx, l.dtm.ny, +OF._test.share(l.dtm).toFixed(3)] })) : null, warn: log.slice(n0).filter((t) => /WARN/.test(t)) };
  },
  /** Höchster Punkt über dem Boden im Umkreis r (m) und seine Lage zum gesuchten Punkt (Ost, Nord in m). */
  async hoch(lat, lon, r = 60) {
    const d = (r + 40) / 111000, c = Math.cos((lat * Math.PI) / 180);
    const s = await LDT.surface([lat - d, lon - d / c, lat + d, lon + d / c]);
    if (!LDT.lastSurface) return s;
    const l = LDT.lastSurface.layers[0], a = makeSampler(l.dsm), b = l.dtm ? makeSampler(l.dtm) : () => 0;
    let best = [-Infinity];
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const la = lat + y / 111132, lo = lon + x / (111320 * c), h = a(la, lo) - b(la, lo); if (h > best[0]) best = [h, x, y]; }
    return { ...s, hoechster: +best[0].toFixed(1), ost: best[1], nord: best[2], boden: +b(lat, lon).toFixed(1) };
  },
  /** Häuser vermessen wie im Programm; liefert Zählung, Dauer und die Häuser. */
  houses(osmText, params, surface) {
    const plan = planGeometry(params), sc = plan.scale, w = plan.dims.innerW / 2, h = plan.dims.innerH / 2;
    const list = extractFeatures(parseOverpass(osmText), plan.proj, [-w - 2, -h - 2, w + 2, h + 2], { ...plan.params.include, defaultHeight: 10 }).buildings;
    const t0 = performance.now();
    const F = HF.surfaceField(surface, plan.proj, [-w - 6, -h - 6, w + 6, h + 6]);
    const shift = HF.findShift(list.filter((b) => !b.part), F, Math.max(...surface.layers.map((l) => l.shift)));
    const L = plan.params.layers;
    const st = HF.measureHouses(list, F, { scale: sc, vz: sc * L.bldScale, bldMin: L.bldMin, bldMax: L.bldMax, minF: plan.params.minFeature, roofs: plan.params.roofs });
    return { ms: Math.round(performance.now() - t0), shift, st, list, F, plan };
  },
  /** Daten in Stücken abholen (Werkzeug-Ausgabe ist begrenzt). */
  chunk(i, size = 180000) { const s = JSON.stringify(LDT.last); return { total: Math.ceil(s.length / size), part: s.slice(i * size, (i + 1) * size) }; },
};
