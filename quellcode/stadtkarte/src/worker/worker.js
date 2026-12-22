// worker.js – rechnet im Hintergrund (Web Worker), damit die Oberfläche flüssig bleibt.
// Nachrichten: init, build, export3mf, exportStl. Für jede neue Berechnung wird ein neuer
// Worker gestartet; so wird der WASM-Speicher vollständig freigegeben.
import Module from 'manifold-3d';
import { initGeo } from '../core/geo.js';
import { registerFont } from '../core/text.js';
import { parseOverpass } from '../core/osm.js';
import { buildModel } from '../core/model.js';
import { makeReport, makeStlFiles, make3mf, meshesOf, zipFiles } from '../core/export.js';
import { standPose } from '../core/shapes.js';

let result = null;
let report = null;

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}

async function init(msg) {
  await initGeo(Module, msg.wasm);
  for (const f of msg.fonts) registerFont(f.id, f.label, f.data, (msg.kern || {})[f.id] || null);
}

function build(msg) {
  const osm = msg.osmText ? parseOverpass(msg.osmText) : null;
  result = buildModel(osm, msg.params, (step, frac) => post({ type: 'progress', step, frac }), { dem: msg.dem || null, lod2: msg.lod2 || null, surface: msg.surface || null });
  post({ type: 'progress', step: 'Netze prüfen', frac: 0.92 });
  meshesOf(result);
  report = makeReport(result);
  // Netze für die Vorschau (Kopien; die Originale bleiben für den Export im Worker)
  const meshes = [];
  const transfer = [];
  result.plates.forEach((pl, pi) => {
    pl.objects.forEach((o, oi) => {
      o.parts.forEach((q, qi) => {
        const positions = q.arrays.positions.slice(), indices = q.arrays.indices.slice();
        transfer.push(positions.buffer, indices.buffer);
        meshes.push({ view: 'plate', plate: pi, object: oi, part: qi, key: q.key, name: q.name, slot: q.slot, positions, indices, offset: [o.x - (o.bbox[0] + o.bbox[3]) / 2, o.y - (o.bbox[1] + o.bbox[4]) / 2, -o.bbox[2]] });
      });
    });
  });
  // Produktansicht: Karte im Rahmen; mit Standfüßen bzw. Ständer aufgestellt, wie sie dann steht (seit 3.0.2)
  const stand = standOf(result);
  for (const a of result.assembled) {
    const positions = a.arrays.positions.slice(), indices = a.arrays.indices.slice();
    transfer.push(positions.buffer, indices.buffer);
    meshes.push({ view: 'product', key: a.key, name: a.name, slot: a.slot, positions, indices, offset: a.offset, pose: stand ? stand.map : null });
  }
  if (stand) {
    for (const [q, pose] of stand.feet) {
      const positions = q.arrays.positions.slice(), indices = q.arrays.indices.slice();
      transfer.push(positions.buffer, indices.buffer);
      meshes.push({ view: 'product', key: q.key, name: q.name, slot: q.slot, positions, indices, offset: [0, 0, 0], pose });
    }
  }
  const plates = result.plates.map((pl) => ({
    name: pl.name, primeTower: pl.primeTower, tower: pl.tower, towerPos: pl.towerPos, towerFoot: pl.towerFoot, towerGap: pl.towerGap, towerBlocked: !!pl.towerBlocked,
    objects: pl.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((q) => ({ name: q.name, slot: q.slot, key: q.key })) })),
  }));
  post({ type: 'built', meshes, plates, meta: result.meta, report, warnings: result.warnings }, transfer);
}

/** Lage von Karte und Füßen für die Produktansicht, wenn die Karte Standfüße bzw. einen Ständer hat (sonst null). */
function standOf(result) {
  const m = result.meta, p = result.params;
  if (!m.stand) return null;
  const objs = result.plates.flatMap((pl) => pl.objects).filter((o) => o.parts.length === 1 && o.parts[0].key === 'foot');
  if (!objs.length) return null;
  const pose = standPose({
    shape: p.shape, outerW: m.dims.outerW, outerH: m.dims.outerH, corner: p.corner, frameT: m.heights.frame, tilt: p.mount.tilt,
    footWidth: objs[0].bbox[5] - objs[0].bbox[2],
  });
  return { map: pose.map, feet: objs.slice(0, pose.feet.length).map((o, i) => [o.parts[0], pose.feet[i]]) };
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      await init(msg);
      post({ type: 'ready' });
    } else if (msg.type === 'build') {
      build(msg);
    } else if (msg.type === 'export3mf') {
      const r = make3mf(result, msg.thumbs || null);
      post({ type: 'file', id: msg.id, bytes: r.bytes, stats: r.stats }, [r.bytes.buffer]);
    } else if (msg.type === 'exportStl') {
      const files = makeStlFiles(result);
      const bytes = zipFiles(files, 6);
      post({ type: 'file', id: msg.id, bytes, names: Object.keys(files) }, [bytes.buffer]);
    }
  } catch (e) {
    // name mitgeben: RuntimeError heißt meist, dass der Rechenkern keinen Speicher mehr bekam
    post({ type: 'error', id: msg.id, name: (e && e.name) || null, message: (e && e.message) || String(e), stack: e && e.stack });
  }
};
