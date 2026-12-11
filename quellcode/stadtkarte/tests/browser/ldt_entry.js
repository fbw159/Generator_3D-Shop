// Testbündel für echte Daten im Browser (nicht Teil des Programms): lädt die Laserscan-Quellen für
// einen Ausschnitt und meldet Kennzahlen. Aufruf in der Konsole einer https-Seite:
//   const { LDT } = await import('https://cdn.jsdelivr.net/gh/fbw159/Generator_3D-Shop@<commit>/quellcode/stadtkarte/tests/browser/ldt.mjs');
//   await LDT.buildings([süd, west, nord, ost]);  await LDT.terrain([…], 1.5);
import * as LD from '../../src/core/laserdata.js';
import { makeSampler, fetchDem } from '../../src/core/terrain.js';
import { loadDecoder, setDracoSource } from '../../src/core/decoders.js';
import dracoJs from '../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js';
import dracoWasm from '../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm';

setDracoSource({ js: dracoJs, wasm: Uint8Array.from(atob(dracoWasm), (c) => c.charCodeAt(0)) });

const log = [];
const ctx = { onProgress: (t) => log.push(t), onWarn: (t) => log.push('WARN ' + t), loadDecoder };

export const LDT = {
  LD, makeSampler, log,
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
  async terrain(bbox, cellM = 2) {
    const t0 = performance.now();
    const dem = await LD.loadTerrain(bbox, cellM, { ...ctx, makeSampler, fallback: () => fetchDem(bbox) });
    const ms = Math.round(performance.now() - t0);
    if (!dem) return { ms, none: true, log: log.slice(-5) };
    const s = makeSampler(dem);
    const vals = [];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) vals.push(s(bbox[0] + (bbox[2] - bbox[0]) * i / 10, bbox[1] + (bbox[3] - bbox[1]) * j / 10));
    const fin = vals.filter(Number.isFinite);
    LDT.lastDem = dem;
    return { ms, kind: dem.kind, source: dem.source, credits: dem.credits, layers: dem.layers ? dem.layers.map((l) => [l.kind, l.source, l.nx || l.w, l.ny || l.h, l.coverage]) : [dem.nx || dem.w, dem.ny || dem.h, dem.coverage], min: Math.min(...fin), max: Math.max(...fin), nan: vals.length - fin.length, sample: vals.slice(0, 5).map((v) => +v.toFixed(2)) };
  },
  /** Daten in Stücken abholen (Werkzeug-Ausgabe ist begrenzt). */
  chunk(i, size = 180000) { const s = JSON.stringify(LDT.last); return { total: Math.ceil(s.length / size), part: s.slice(i * size, (i + 1) * size) }; },
};
