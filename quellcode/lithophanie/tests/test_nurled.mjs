// „NUR LED“ in den Halterungen (core/nurled.js, seit 3.12): steht in jeder Schale und Mulde und auf jedem Fuß ohne Licht, ist nur
// vertieft, lässt genug Boden stehen, ändert sonst nichts, und alte Aufträge bleiben ohne.
//   node lithophanie/tests/test_nurled.mjs            prüfen
//   node lithophanie/tests/test_nurled.mjs --stl DIR  zusätzlich je Fall die Halterung als STL ablegen (zum Ansehen)
import fs from 'fs';
import path from 'path';
import Module from 'manifold-3d';
import { normalize, buildModel, forNewPhoto, lampMaxHeight } from '../src/core/model.js';
import { CONTOURS } from '../src/core/shapes.js';
import { fromMesh, CUP, FLOOR } from '../src/core/holders.js';
import { LED_MARK } from '../src/core/nurled.js';
import { checkMesh, transformMesh, bbox } from '../src/core/meshutil.js';
import { stlBinary } from '../src/core/stl.js';

const DIR = process.argv.includes('--stl') ? process.argv[process.argv.indexOf('--stl') + 1] : '';
const MF = await Module();
MF.setup();
let fails = 0, n = 0;
const check = (ok, text) => { n++; if (!ok) fails++; if (!ok || !text.startsWith(' ')) console.log((ok ? 'OK     ' : 'FEHLER ') + text); };
const gray = { w: 64, h: 80, data: new Float32Array(64 * 80).fill(0.5) };
const neu = (c) => normalize({ ...forNewPhoto(normalize(c)), ...c });
const bau = (p) => { const m = buildModel(p, gray, MF, { res: 0.8 }), h = m.parts.find((q) => q.key === 'halter'); return { m, h, k: h && fromMesh(MF, h.mesh) }; };

// ---------------------------------------------------------------- 1. alle Halterungen, Größen der Kundenversion und Grenzfälle
const faelle = [];
for (const w of [100, 130, 170]) for (const a of [4 / 3, 3 / 4]) for (const contour of Object.keys(CONTOURS)) for (const holder of ['standfuss', 'leuchtsockel'])
  faelle.push({ shape: 'flach', contour, holder, width: w, height: Math.min(230, Math.round((w - 6) / a + 6)) });
for (const w of [120, 160, 200]) for (const a of [4 / 3, 3 / 4]) for (const holder of ['bogenfuss', 'bogenfuss_licht']) faelle.push({ shape: 'bogen', holder, width: w, height: Math.min(230, Math.round((w - 6) / a + 6)) });
for (const d of [80, 100, 120]) for (const lights of [1, 2, 3]) faelle.push({ shape: 'zylinder', holder: 'lampensockel', diameter: d, height: lampMaxHeight(d), lights });
const kunde = faelle.length;
faelle.push(
  ...[30, 40, 60, 240].flatMap((width) => ['standfuss', 'leuchtsockel'].map((holder) => ({ shape: 'flach', contour: 'rechteck', holder, width, height: 60 }))),
  ...[45, 90, 180, 240, 300].flatMap((angle) => ['bogenfuss', 'bogenfuss_licht'].map((holder) => ({ shape: 'bogen', holder, width: 160, height: 90, angle }))),
  { shape: 'bogen', holder: 'bogenfuss', width: 240, height: 90, angle: 30 }, { shape: 'bogen', holder: 'bogenfuss', width: 60, height: 60, angle: 120 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 130, height: 100, stand: 'mulde' }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 180, height: 100, stand: 'mulde', lights: 3 },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 160, height: 100, stand: 'mulde' }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, tilt: 0 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, tilt: 20 }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, lightD: 30 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, lightD: 60 }, { shape: 'zylinder', holder: 'lampensockel', diameter: 50, height: 60 },
  { shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 120, podest: 30 }, { shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 120, slotDepth: 3 });
const orte = {};
let kleinste = 99, boden = 99;
faelle.forEach((c, i) => {
  const p = neu(c), a = bau(p), b = bau({ ...p, nurLed: false }), bad = [], mark = a.m.info.ledMark;
  const tag = `${p.shape} ${p.shape === 'flach' ? p.contour + ' ' : ''}${p.holder}${p.shape === 'zylinder' ? ` Ø ${p.diameter}` : ` ${p.width} × ${p.height}`}${c.angle ? ` ${c.angle}°` : ''}${c.lights ? ` (${c.lights})` : ''}${c.stand || ''}`;
  if (b.m.info.ledMark) bad.push('ohne Haken trotzdem geprägt');
  if (!mark) {
    if (i < kunde || !a.m.warnings.some((w) => w.includes('Aufkleber'))) bad.push('keine Prägung');
  } else {
    orte[mark.where] = (orte[mark.where] || 0) + 1; kleinste = Math.min(kleinste, mark.cap);
    const lights = a.m.lights.length, soll = mark.where === 'fuss' || mark.where === 'sockel' ? 1 : lights;
    // nur Material weg, und zwar genau die Buchstaben: Fläche × Tiefe
    const weg = b.k.subtract(a.k), dazu = a.k.subtract(b.k), stuecke = weg.decompose().filter((q) => q.volume() > 0.05);
    if (dazu.volume() > 0.01) bad.push(`Material dazugekommen: ${dazu.volume().toFixed(3)} mm³`);
    if (stuecke.length !== 6 * soll) bad.push(`${stuecke.length} Buchstaben statt ${6 * soll}`);
    const floor = mark.where === 'schale' ? CUP.floor : mark.where === 'mulde' && p.shape !== 'zylinder' ? FLOOR : 9, tief = floor >= 2.4 ? LED_MARK.depth : LED_MARK.shallow;
    const flaeche = 3.1602 * mark.cap ** 2 * soll;                    // Flächen von N, U, R, L, E, D bei Versalhöhe 1
    if (Math.abs(weg.volume() / (flaeche * tief) - 1) > 0.02) bad.push(`Volumen ${weg.volume().toFixed(1)} statt ${(flaeche * tief).toFixed(1)} mm³ – ragt die Schrift über den Rand?`);
    if (mark.where !== 'fuss') boden = Math.min(boden, floor - tief);
    // außen gleich, Lithophanie passt wie vorher, alles ein Stück, Netz geschlossen
    const ba = bbox(a.h.mesh.pos), bb = bbox(b.h.mesh.pos);
    if (ba.some((v, j) => Math.abs(v - bb[j]) > 1e-3)) bad.push('Außenmaße geändert');
    const lit = fromMesh(MF, transformMesh(a.m.parts[0].mesh, a.m.parts[0].assembly)), hold = fromMesh(MF, transformMesh(a.h.mesh, a.h.assembly));
    if (lit.intersect(hold).volume() > 0.01) bad.push('Lithophanie stößt an');
    if (a.k.decompose().length !== 1) bad.push('zerfällt in Teile');
    const ck = checkMesh(a.h.mesh);
    if (!ck.ok || ck.degenerate) bad.push(`Netz offen ${ck.open}, entartet ${ck.degenerate}`);
    // Überhänge höchstens 45° (ohne die Auflage auf dem Bett)
    const { pos, idx } = a.h.mesh;
    let over = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const q = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      if (Math.max(...q.map((j) => pos[j + 2])) < 0.3) continue;
      const u = [0, 1, 2].map((j) => pos[q[1] + j] - pos[q[0] + j]), v = [0, 1, 2].map((j) => pos[q[2] + j] - pos[q[0] + j]);
      const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0], ar = Math.hypot(x, y, z);
      if (ar > 1e-9 && -z / ar > Math.sin(46.5 * Math.PI / 180)) over += ar / 2;
    }
    if (over > 0.5) bad.push(`${over.toFixed(1)} mm² steiler als 45°`);
    // ein Teelicht (Ø 40 mm) steht wie bisher auf dem Boden
    a.m.lights.forEach((l) => {
      const r = Math.min(20, p.lightD / 2 - 0.4), [x, y, z, ax] = l, s = Math.hypot(ax[0], ax[1]), tilt = Math.atan2(s, ax[2]) * 180 / Math.PI;
      const foot = [0, 1, 2].map((j) => [x, y, z][j] - 21 * ax[j]);
      const licht = MF.Manifold.cylinder(15, r, r, 96, false).rotate([tilt, 0, 0]).translate(foot);
      const da = licht.intersect(hold).volume(), db = licht.intersect(fromMesh(MF, transformMesh(b.h.mesh, b.h.assembly))).volume();
      if (da > db + 0.01) bad.push('Teelicht stößt an');
    });
    if (DIR) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, `${String(i).padStart(3, '0')}_${mark.where}_${tag.replace(/[^A-Za-z0-9]+/g, '_')}.stl`), Buffer.from(stlBinary(a.h.mesh))); }
  }
  check(!bad.length, bad.length ? `${tag}: ${bad.join(', ')}` : ` ${tag}`);
});
check(true, `${faelle.length} Halterungen geprüft: ${Object.entries(orte).map(([k, v]) => `${v}× ${k}`).join(', ')}; kleinste Schrift ${kleinste} mm, dünnster Boden unter der Schrift ${boden.toFixed(1)} mm`);
check(boden >= 1.39, 'unter der Schrift bleiben mindestens 1,4 mm Boden');

// ---------------------------------------------------------------- 2. ohne Halterung und Bilderrahmen: nichts zu prägen, kein Hinweis
for (const c of [{ shape: 'flach', holder: 'keine' }, { shape: 'flach', holder: 'bilderrahmen' }, { shape: 'zylinder', holder: 'keine', height: 100 }]) {
  const m = buildModel(neu(c), gray, MF, { res: 0.8 });
  check(!m.info.ledMark && !m.warnings.some((w) => w.includes('NUR LED')), `${c.shape} ${c.holder}: keine Prägung, kein Hinweis`);
}

// ---------------------------------------------------------------- 3. alte Aufträge
check(normalize({}).nurLed === false && neu({}).nurLed === true && normalize({ nurLed: 'ja' }).nurLed === true, 'fehlt das Feld (Aufträge bis 3.11), gibt es keine Prägung; neue Fotos haben sie');

console.log(fails ? `\n${fails} von ${n} Prüfungen fehlgeschlagen` : `\nalle ${n} Prüfungen in Ordnung`);
process.exit(fails ? 1 : 0);
