// Fuß- und Radwege (seit 2.7 Standard in beiden Fassungen, nur bis 1:8.000) – Node, ohne Netz, mit den
// Testdaten der künstlichen Stadt (2 Fußwege, 1 Parkplatzgasse):
//   1. Standardwert, Grenze und Darstellung je Maßstab (roadStyle, detailForScale)
//   2. Merkmale: bis 1:8.000 Fußwege und Parkplatzgassen, darüber keine – auch nicht die Parkplatzgassen
//   3. Modell: bis 1:8.000 mit Fußwegen (andere Straßenkörper), darüber genau dasselbe Modell wie ohne
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_wege.mjs
import fs from 'node:fs';
import path from 'node:path';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry, withDefaults, DEFAULTS } from '../src/core/model.js';
import { ROAD_CLASSES, FOOTWAY_MPMM, roadStyle, detailForScale, extractFeatures } from '../src/core/features.js';
import { makeReport } from '../src/core/export.js';
import { freeAll } from '../src/core/geo.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };

await setup();
const osm = parseOverpass(fs.readFileSync(path.join(TESTS, 'fixtures/synth_rostock.json'), 'utf8'));

// ---- 1. Standardwert und Grenze
console.log('Standardwert und Grenze');
ok(DEFAULTS.include.footways === true && withDefaults({}).include.footways === true, 'Fuß- und Radwege sind Standard');
ok(withDefaults({ include: { footways: false } }).include.footways === false, 'gespeichertes „aus“ (Aufträge bis 2.6) bleibt aus');
ok(FOOTWAY_MPMM === 8, 'Grenze 1:8.000');
for (const k of ['footway', 'cycleway', 'path', 'steps', 'bridleway', 'track']) {
  ok(roadStyle(ROAD_CLASSES[k], 8).draw && !roadStyle(ROAD_CLASSES[k], 8.01).draw, `${k}: bis 1:8.000 gezeichnet, darüber nicht`);
}
ok(Math.abs(roadStyle(ROAD_CLASSES.footway, 8).w - 0.5) < 1e-9 && Math.abs(roadStyle(ROAD_CLASSES.footway, 5).w - 0.6) < 1e-9, 'Breite: 0,5 mm bei 1:8.000, 0,6 mm (3 m) bei 1:5.000');
ok(detailForScale(8) === 'full' && detailForScale(8.01) === 'medium', 'Datenabfrage: bis 1:8.000 mit Fußwegen, darüber ohne');

// ---- 2. Merkmale je Maßstab (Quadrat 200 mm, Kartenfläche 172 mm)
console.log('Merkmale');
const feats = (gw, footways) => {
  const p = withDefaults({ groundWidth: gw, include: { footways } });
  const plan = planGeometry(p);
  const d = plan.dims, m = Math.max(6, 0.05 * d.innerW);
  const F = extractFeatures(osm, plan.proj, [-d.innerW / 2 - m, -d.innerH / 2 - m, d.innerW / 2 + m, d.innerH / 2 + m], { ...p.include, roadFactor: 1 });
  const svc = F.roads.filter((r) => r.grp === 'service').length;
  return { mpmm: plan.mpmm, paths: F.counts.paths, svc, roads: F.counts.roads };
};
const fine = feats(1200, true), fineOff = feats(1200, false), at8 = feats(1376, true), over = feats(1400, true), overOff = feats(1400, false);
ok(fine.mpmm < 8 && fine.paths === 2, `1:${Math.round(fine.mpmm * 1000)}: beide Fußwege dabei (${fine.paths})`);
ok(fine.svc === fineOff.svc + 1, `1:${Math.round(fine.mpmm * 1000)}: Parkplatzgasse nur mit Fuß- und Radwegen (${fineOff.svc} → ${fine.svc} Zufahrten)`);
ok(fineOff.paths === 0 && fine.roads === fineOff.roads + 3, `ohne Fuß- und Radwege: keine Fußwege, 3 Wege weniger (${fineOff.roads} statt ${fine.roads})`);
ok(Math.abs(at8.mpmm - 8) < 1e-9 && at8.paths === 2, `genau 1:8.000: Fußwege noch dabei (${at8.paths})`);
ok(over.mpmm > 8 && over.paths === 0 && over.svc === overOff.svc && over.roads === overOff.roads, `1:${Math.round(over.mpmm * 1000)}: keine Fußwege, keine Parkplatzgasse – wie ohne (${over.roads} Straßen)`);

// ---- 3. Modell: unter der Grenze mit Fußwegen, darüber genau wie ohne
console.log('Modell');
const sig = (res) => res.plates.flatMap((pl) => pl.objects.flatMap((o) => o.parts.map((q) => `${q.name}:${q.mesh.numTri()}:${q.mesh.volume().toFixed(3)}`))).sort().join('|');
const roadsVol = (res) => res.plates.flatMap((pl) => pl.objects.flatMap((o) => o.parts)).filter((q) => /Straßen/.test(q.name)).reduce((a, q) => a + q.mesh.volume(), 0);
const model = (gw, footways) => buildModel(osm, { groundWidth: gw, terrain: { enabled: false }, include: { footways }, text: { top: 'WEGE' } });
const a = model(1200, true), b = model(1200, false);
ok(a.meta.counts.paths === 2 && !b.meta.counts.paths, `1:${a.meta.ratio}: Modell zählt ${a.meta.counts.paths} Fuß- und Radwege, ohne Schalter 0`);
const va = roadsVol(a), vb = roadsVol(b);
ok(va > vb + 1, `1:${a.meta.ratio}: Straßenkörper mit Wegen größer (${va.toFixed(1)} statt ${vb.toFixed(1)} mm³)`);
const ra = makeReport(a), rb = makeReport(b);
ok(!ra.issues.length, `1:${a.meta.ratio} mit Wegen: Prüfbericht ohne Fehler (${ra.plates.map((q) => `${q.swaps} Wechsel, ${q.material_g} g`).join(', ')}; ohne: ${rb.plates.map((q) => `${q.swaps} Wechsel, ${q.material_g} g`).join(', ')})`);
freeAll();
const c = model(1400, true), d = model(1400, false);
ok(!c.meta.counts.paths && sig(c) === sig(d), `1:${c.meta.ratio}: Modell mit Schalter genau wie ohne (${c.plates[0].objects[0].parts.length} Teile gleich)`);
freeAll();

console.log(fails ? `\n${fails} FEHLER` : '\nFuß- und Radwege: alles in Ordnung');
process.exit(fails ? 1 : 0);
