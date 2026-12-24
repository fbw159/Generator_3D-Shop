// worker.js – rechnet die Topografie im Hintergrund (Web Worker), damit die Oberfläche flüssig bleibt.
// Nachrichten wie bei der Stadtkarte (init, build, export3mf, exportStl), dazu landmasses und passprobe. Für jede neue
// Berechnung startet die Seite einen neuen Worker; so wird der WASM-Speicher vollständig freigegeben.
import Module from 'manifold-3d';
import { initGeo } from '../../../stadtkarte/src/core/geo.js';
import { registerFont } from '../../../stadtkarte/src/core/text.js';
import { standPose } from '../../../stadtkarte/src/core/shapes.js';
import { buildModel } from '../core/model.js';
import { reportOf, projectFile, makeStlFiles, zipFiles } from '../core/export.js';
import { fitTestFile } from '../core/passprobe.js';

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
  result = buildModel(msg.params, msg.dem || null, msg.water || null, (step, frac) => post({ type: 'progress', step, frac }), msg.track || null);
  post({ type: 'progress', step: 'Netze prüfen', frac: 0.94 });
  report = reportOf(result);
  // Netze für die Vorschau (Kopien; die Originale bleiben für den Export im Worker)
  const meshes = [];
  const transfer = [];
  const copy = (a) => {
    const positions = a.positions.slice(), indices = a.indices.slice();
    transfer.push(positions.buffer, indices.buffer);
    return { positions, indices };
  };
  result.plates.forEach((pl, pi) => {
    pl.objects.forEach((o, oi) => {
      o.parts.forEach((q, qi) => {
        meshes.push({ view: 'plate', plate: pi, object: oi, part: qi, key: q.key, name: q.name, slot: q.slot, ...copy(q.arrays), offset: [o.x - (o.bbox[0] + o.bbox[3]) / 2, o.y - (o.bbox[1] + o.bbox[4]) / 2, -o.bbox[2]] });
      });
    });
  });
  // Produktansicht: mit Standfüßen aufgestellt, wie die Karte dann steht (wie Stadtkarte seit 3.0.2)
  const stand = standOf(result);
  for (const a of result.assembled) meshes.push({ view: 'product', key: a.key, name: a.name, slot: a.slot, ...copy(a.arrays), offset: a.offset, pose: stand ? stand.map : null });
  if (stand) for (const [q, pose] of stand.feet) meshes.push({ view: 'product', key: q.key, name: q.name, slot: q.slot, ...copy(q.arrays), offset: [0, 0, 0], pose });
  const plates = result.plates.map((pl) => ({
    name: pl.name, primeTower: pl.primeTower, tower: pl.tower, towerPos: pl.towerPos, towerFoot: pl.towerFoot, towerGap: pl.towerGap, towerBlocked: !!pl.towerBlocked,
    objects: pl.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((q) => ({ name: q.name, slot: q.slot, key: q.key })) })),
  }));
  // Raster für die Sofortvorschau von Fels und Schnee (ui/vorschau.js)
  const live = result.live;
  if (live) transfer.push(live.Z.buffer, live.land.buffer, live.show.buffer, ...['slope', 'fine', 'coarse', 'shade', 'noise'].map((k) => live.F[k].buffer));
  result.live = null;
  post({ type: 'built', meshes, plates, meta: result.meta, report, warnings: result.warnings, params: result.params, live }, transfer);
}

/** Lage von Karte und Füßen für die Produktansicht, wenn die Karte Standfüße hat (sonst null). */
function standOf(res) {
  const m = res.meta, p = res.params;
  if (!m.stand) return null;
  const objs = res.plates.flatMap((pl) => pl.objects).filter((o) => o.parts.length === 1 && o.parts[0].key === 'foot');
  if (!objs.length) return null;
  const pose = standPose({ shape: p.shape, outerW: m.dims.outerW, outerH: m.dims.outerH, corner: 2, frameT: m.heights.frame, tilt: p.mount.tilt || 12, footWidth: objs[0].bbox[5] - objs[0].bbox[2] });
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
    } else if (msg.type === 'landmasses') {
      const r = buildModel(msg.params, null, msg.water || null, () => {}, null, { analyse: true });
      post({ type: 'landmasses', id: msg.id, ...r });
    } else if (msg.type === 'passprobe') {
      const r = fitTestFile(msg.params, msg.kind);
      post({ type: 'file', id: msg.id, bytes: r.bytes }, [r.bytes.buffer]);
    } else if (msg.type === 'export3mf') {
      const r = projectFile(result, msg.thumbs || null);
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
