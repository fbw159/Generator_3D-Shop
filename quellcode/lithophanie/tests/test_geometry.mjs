// Geometrie-Tests: alle Formen x Halterungen, Netzprüfung, Passprobe mit Manifold
import fs from 'fs';
import Module from 'manifold-3d';
import { buildModel, normalize } from '../src/core/model.js';
import { checkMesh, transformMesh, bbox } from '../src/core/meshutil.js';
import { fromMesh } from '../src/core/holders.js';
import { adjustImage } from '../src/core/image.js';

const MF = await Module();
MF.setup();

// Testbild: Verlauf + Kreise + Rauschen
function testImage(w = 600, h = 420) {
  const d = new Float32Array(w * h);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = x / w;
    const dx = x - w * 0.6, dy = y - h * 0.4;
    if (dx * dx + dy * dy < (h * 0.2) ** 2) v = 1 - v;
    v = 0.85 * v + 0.15 * rnd();
    d[y * w + x] = v;
  }
  return { w, h, data: d };
}
const gray = adjustImage(testImage(), { auto: true });

const cases = [];
for (const contour of ['rechteck', 'abgerundet', 'rundbogen', 'oval', 'kreis', 'herz']) {
  for (const holder of ['standfuss', 'leuchtsockel', 'keine']) {
    cases.push({ shape: 'flach', contour, holder, width: 100, height: 80, eyelet: holder === 'keine' });
  }
}
cases.push({ shape: 'flach', contour: 'rechteck', holder: 'keine', width: 100, height: 70, frameW: 0 });
cases.push({ shape: 'flach', contour: 'herz', holder: 'standfuss', width: 140, height: 120, frameW: 5 });
for (const holder of ['bogenfuss_licht', 'bogenfuss', 'keine']) {
  cases.push({ shape: 'bogen', holder, width: 130, height: 90, angle: 120 });
}
cases.push({ shape: 'bogen', holder: 'bogenfuss_licht', width: 160, height: 100, angle: 200 });
cases.push({ shape: 'bogen', holder: 'bogenfuss', width: 80, height: 60, angle: 60 });
for (const holder of ['lampensockel', 'keine']) {
  cases.push({ shape: 'zylinder', holder, diameter: 90, height: 110, topRing: true });
}
cases.push({ shape: 'zylinder', holder: 'lampensockel', diameter: 120, height: 150, topRing: false, podest: 40, repeats: 2, seamBar: true });
cases.push({ shape: 'zylinder', holder: 'lampensockel', diameter: 60, height: 80, topRing: true, podest: 25 });
cases.push({ shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 90, lights: 2 });
cases.push({ shape: 'bogen', holder: 'bogenfuss_licht', width: 150, height: 100, angle: 120, lights: 2 });
// Teelicht auf der Säule (Standard bei neuen Fotos): dieselbe Passprobe wie beim Sockel mit Mulde
for (const contour of ['rechteck', 'rundbogen', 'oval', 'kreis', 'herz']) cases.push({ shape: 'flach', contour, holder: 'leuchtsockel', width: 110, height: 130, stand: 'saeule', lightComp: 0.5 });
cases.push({ shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 170, height: 128, stand: 'saeule', lightComp: 1, lights: 3 });
for (const [width, angle] of [[120, 120], [200, 120], [160, 200]]) cases.push({ shape: 'bogen', holder: 'bogenfuss_licht', width, height: 120, angle, stand: 'saeule', lightComp: 0.5 });
for (const [rahmen, quer] of [['S', false], ['L', true]]) cases.push({ shape: 'flach', holder: 'bilderrahmen', rahmen, quer, lightComp: 0.5 });      // Passung: test_rahmen.mjs
cases.push({ shape: 'zylinder', holder: 'lampensockel', diameter: 150, height: 120, topRing: true, lights: 3 });
cases.push({ shape: 'zylinder', holder: 'lampensockel', diameter: 125, height: 120, topRing: true, lights: 4, podest: 30 });
// Lampe mit weißem Deckel (Standard bei neuen Fotos), Bild mehrmals ringsum mit Steg; Licht und Größen prüft test_lampe.mjs
for (const [diameter, height, repeats] of [[80, 81, 2], [100, 134, 3], [120, 162, 4]]) cases.push({ shape: 'zylinder', holder: 'lampensockel', diameter, height, repeats, seamBar: true, lid: true, lightComp: 0.5 });

const res = Number(process.argv[2] || 0.5);
let fails = 0;
for (const c of cases) {
  const t0 = Date.now();
  const p = normalize(c);
  let model;
  try {
    model = buildModel(p, gray, MF, { res });
  } catch (e) {
    console.log('FEHLER beim Bau', JSON.stringify(c), e.stack);
    fails++;
    continue;
  }
  const dt = Date.now() - t0;
  const lines = [];
  let ok = true;
  const mans = {};
  // Überhänge der Lithophanie (Drucklage): Fläche der nach unten zeigenden Dreiecke steiler als Grenze
  {
    const { pos, idx } = model.parts[0].mesh;
    const lim = (model.p.overhang || 89) + 2;
    let bad = 0, total = 0, worst = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c2 = idx[t + 2] * 3;
      if (Math.max(pos[a + 2], pos[b + 2], pos[c2 + 2]) < 0.2) continue;   // erste Schicht, liegt auf dem Bett
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c2] - pos[a], vy = pos[c2 + 1] - pos[a + 1], vz = pos[c2 + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const ar = Math.hypot(nx, ny, nz);
      if (ar < 1e-12) continue;
      total += ar / 2;
      const ang = nz < 0 ? Math.asin(Math.min(1, -nz / ar)) * 180 / Math.PI : 0;
      if (ang > lim) { bad += ar / 2; worst = Math.max(worst, ang); }
    }
    lines.push(`   Überhang > ${lim - 2}°: ${bad.toFixed(2)} mm² von ${total.toFixed(0)} mm²` + (bad ? ` (steilste ${worst.toFixed(0)}°)` : ''));
    if (bad > Math.max(1.5, 5 * res)) ok = false;   // Spitze des Tropfenlochs: eine Rasterzelle breit, unkritisch
  }
  for (const part of model.parts) {
    const ck = checkMesh(part.mesh);
    const bb = bbox(part.mesh.pos);
    let mfOk = true, mfVol = 0, genus = null;
    try {
      const m = fromMesh(MF, transformMesh(part.mesh, part.assembly));
      mfVol = m.volume(); genus = m.genus();
      mans[part.key] = m;
    } catch (e) { mfOk = false; }
    const good = ck.ok && !ck.degenerate && mfOk && Math.abs(bb[2]) < 1e-3 && Math.abs(mfVol - ck.volume) < 1e-3 * ck.volume + 0.5;
    if (!good) ok = false;
    lines.push(`   ${part.name}: ${ck.tris} Dr., Vol ${(ck.volume / 1000).toFixed(2)} cm³, offen ${ck.open}, doppelt ${ck.dup}, entartet ${ck.degenerate} (min ${ck.minArea.toExponential(1)}), ` +
      `Manifold ${mfOk ? 'ok' : 'FEHLER'} Genus ${genus}, Maße ${(bb[3] - bb[0]).toFixed(1)} x ${(bb[4] - bb[1]).toFixed(1)} x ${(bb[5] - bb[2]).toFixed(1)}, zmin ${bb[2].toFixed(3)}`);
  }
  // Passprobe: Lithophanie im Halter, Deckel oder Kopfring auf dem Zylinder.
  // Durchdringung in Einbaulage; Seitenspalt mit 1 mm Abstand zum Boden bzw. Dach gemessen.
  for (const key of ['halter', 'ring', 'deckel']) {
    if (mans.litho && mans[key]) {
      const inter = mans.litho.intersect(mans[key]);
      const iv = inter.volume();
      const shifted = mans.litho.translate([0, 0, key === 'halter' ? 1 : -1]);
      const gap = shifted.minGap(mans[key], 3);
      lines.push(`   Passprobe ${key}: Durchdringung ${iv.toFixed(4)} mm³, Seitenspalt ${gap.toFixed(3)} mm (Soll ${(model.p.clearance / 2).toFixed(3)})`);
      if (iv > 0.01 || Math.abs(gap - model.p.clearance / 2) > 0.03) ok = false;
      inter.delete(); shifted.delete();
    }
  }
  for (const k in mans) mans[k].delete();
  if (!ok) fails++;
  console.log(`${ok ? 'OK    ' : 'FEHLER'} ${JSON.stringify(c)}  (${dt} ms, Raster ${model.info.res.toFixed(3)} mm)`);
  for (const l of lines) console.log(l);
  if (model.warnings.length) console.log('   Hinweise: ' + model.warnings.join(' | '));
}
console.log(fails ? `\n${fails} Fälle mit Fehlern` : '\nalle Fälle in Ordnung');
process.exit(fails ? 1 : 0);
