// Teelicht-Tests: Anzahl und Lage der Mulden über alle Formen und Größen, dazu eine
// räumliche Probe mit Manifold (Teelicht-Körper gegen Halterung, Lithophanie und Nachbarn).
// Hier stehen die Teelichter in der Mulde im Sockel (alte Aufträge, Lampe). Die Säulen prüft test_licht.mjs.
//   node tests/test_lights.mjs           Rasterprüfung (schnell) + räumliche Probe
//   node tests/test_lights.mjs --table   zusätzlich Übersicht: Anzahl Teelichter je Breite
import Module from 'manifold-3d';
import { normalize, layout, lightZone, buildModel, flatLightXs, arcLights, lampLights, lampMinDiameter, lightOptions } from '../src/core/model.js';
import { bandDist, LIGHT_GAP, LIGHT_WEB, FLOOR } from '../src/core/holders.js';
import { fromMesh } from '../src/core/holders.js';
import { TEALIGHT } from '../src/core/light.js';
import { transformMesh } from '../src/core/meshutil.js';

const TABLE = process.argv.includes('--table');
let fails = 0;
const fail = (msg) => { fails++; if (fails <= 40) console.log('FEHLER ' + msg); };
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---------------------------------------------------------------- 1. Raster: flach
let nFlat = 0;
const table = {};
for (const contour of ['rechteck', 'abgerundet', 'rundbogen', 'oval', 'kreis', 'herz']) {
  for (let width = 30; width <= 250; width += 5) {
    for (const height of [30, 60, 90, 160, 230]) {
      for (const frameW of [0, 3, 8]) {
        for (const lightD of [30, 41, 55, 70]) {
          const p = normalize({ shape: 'flach', contour, width, height, frameW, lightD, holder: 'leuchtsockel', cornerRadius: 12 });
          const L = layout(p);
          const zone = lightZone(L);
          const xs = flatLightXs(zone, lightD);
          nFlat++;
          const tag = `${contour} B${width} H${p.height} Rahmen${frameW} Mulde${lightD}`;
          if (!(zone[1] - zone[0] > 5) && xs.length !== 1) fail(`${tag}: schmale Lichtzone, aber ${xs.length} Teelichter`);
          if (zone[0] < -width / 2 - 1e-6 || zone[1] > width / 2 + 1e-6) fail(`${tag}: Lichtzone außerhalb der Breite ${zone}`);
          if (Math.abs(xs.reduce((s, x) => s + x, 0)) > 0.15) fail(`${tag}: nicht mittig ${xs}`);
          for (let i = 1; i < xs.length; i++) {
            if (xs[i] - xs[i - 1] < lightD + LIGHT_GAP - 0.15) fail(`${tag}: Mulden zu eng ${xs}`);
          }
          if (xs.length > 1 && (xs[0] < zone[0] || xs[xs.length - 1] > zone[1])) fail(`${tag}: Teelicht außerhalb der Bildbreite ${xs} / ${zone}`);
          if (lightD === 41 && frameW === 3 && height === 90) {
            (table[contour] ||= []).push(`${width}:${xs.length}`);
          }
        }
      }
    }
  }
}
console.log(`flach: ${nFlat} Kombinationen geprüft`);
if (TABLE) for (const [k, v] of Object.entries(table)) console.log(`  ${k.padEnd(11)} ${v.join(' ')}`);

// ---------------------------------------------------------------- 2. Raster: Bogen
let nArc = 0, nArcNo = 0;
const minW = {};
for (let angle = 30; angle <= 300; angle += 10) {
  for (let width = 30; width <= 600; width += 10) {
    for (const lightD of [30, 41, 55, 70]) {
      for (const frameT of [3, 4, 6]) {
        const p = normalize({ shape: 'bogen', width, angle, lightD, frameT, holder: 'bogenfuss_licht' });
        const L = layout(p);
        const R = L.geo.R, alpha = L.geo.alpha, c = p.clearance;
        const plan = arcLights({ R, alpha, frameT: p.frameT, clearance: c, lightD });
        nArc++;
        const tag = `Bogen ${angle}° B${width} (R ${R.toFixed(1)}) Mulde${lightD} Rahmen${frameT}`;
        if (!plan.pts.length) {
          nArcNo++;
          if (!plan.reason) fail(`${tag}: kein Teelicht und keine Begründung`);
          continue;
        }
        if (lightD === 41 && frameT === 4 && minW[angle] === undefined) minW[angle] = width;
        const Rp = lightD / 2;
        const half = alpha / 2 + 0.3 / R;
        for (const q of plan.pts) {
          const d = bandDist(q[0], q[1], R - c / 2, R + p.frameT + c / 2, half);
          if (d < Rp + LIGHT_WEB - 0.15) fail(`${tag}: Mulde zu nah am Schlitz (${d.toFixed(2)} mm)`);
          if (Math.hypot(q[0], q[1]) > R) fail(`${tag}: Teelicht nicht in der Wölbung ${q}`);
        }
        for (let i = 0; i < plan.pts.length; i++) for (let j = i + 1; j < plan.pts.length; j++) {
          if (dist2(plan.pts[i], plan.pts[j]) < lightD + LIGHT_GAP - 0.15) fail(`${tag}: Mulden zu eng`);
        }
        if (Math.abs(plan.pts.reduce((s, q) => s + q[0], 0)) > 0.15) fail(`${tag}: nicht mittig`);
      }
    }
  }
}
console.log(`Bogen: ${nArc} Kombinationen geprüft, davon ${nArcNo} ohne Platz für ein Teelicht (mit Hinweis)`);
if (TABLE) console.log('  kleinste Breite mit Teelicht (Ø 41, Rahmen 4): ' + Object.entries(minW).map(([a, w]) => `${a}°:${w}`).join(' '));

// ---------------------------------------------------------------- 3. Raster: Lampe
let nLamp = 0;
for (let diameter = 50; diameter <= 240; diameter += 2) {
  for (const frameT of [1.6, 3, 4, 6, 8]) {
    for (const lightD of [30, 41, 55, 70]) {
      const p = normalize({ shape: 'zylinder', diameter, frameT, tMax: Math.min(3, frameT), lightD, holder: 'lampensockel' });
      const L = layout(p);
      const rgi = L.geo.R - p.clearance / 2;
      const fits = lightD / 2 + 1.6 <= rgi;
      const minD = lampMinDiameter(p);
      nLamp++;
      if (fits !== (p.diameter >= minD)) {
        // lampMinDiameter rundet auf ganze mm auf: knapp darunter darf es schon passen
        if (!(fits && p.diameter < minD && p.diameter > minD - 1)) fail(`Lampe Ø${diameter} Rahmen${frameT} Mulde${lightD}: Mindestdurchmesser ${minD} passt nicht zur Prüfung`);
      }
    }
  }
}
console.log(`Lampe: ${nLamp} Kombinationen geprüft`);

// ---------------------------------------------------------------- 3b. Feste Anzahl (1–4)
let nFix = 0, nReduced = 0;
for (let count = 1; count <= 4; count++) {
  // flach: genau count Stück, Mindestabstand, mittig
  for (const contour of ['rechteck', 'herz', 'oval', 'kreis']) {
    for (let width = 30; width <= 240; width += 15) {
      for (const lightD of [30, 41, 70]) {
        const p = normalize({ shape: 'flach', contour, width, height: 90, lightD, holder: 'leuchtsockel', lights: count });
        const xs = flatLightXs(lightZone(layout(p)), lightD, count);
        nFix++;
        const tag = `fest ${count}: ${contour} B${width} Mulde${lightD}`;
        if (xs.length !== count) fail(`${tag}: ${xs.length} statt ${count}`);
        for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] < lightD + LIGHT_GAP - 1e-6) fail(`${tag}: zu eng`);
        if (Math.abs(xs.reduce((a, x) => a + x, 0)) > 1e-6) fail(`${tag}: nicht mittig`);
      }
    }
  }
  // Bogen: genau count oder weniger mit Hinweis; Mitten innerhalb des Bogenwinkels
  for (let angle = 30; angle <= 300; angle += 15) {
    for (let width = 40; width <= 600; width += 20) {
      const p = normalize({ shape: 'bogen', width, angle, holder: 'bogenfuss_licht', lights: count });
      const L = layout(p);
      const o = { R: L.geo.R, alpha: L.geo.alpha, frameT: p.frameT, clearance: p.clearance, lightD: p.lightD, count };
      const plan = arcLights(o);
      nFix++;
      const tag = `fest ${count}: Bogen ${angle}° B${width}`;
      if (plan.pts.length < count && plan.pts.length > 0) { nReduced++; if (!plan.note) fail(`${tag}: weniger ohne Hinweis`); }
      if (!plan.pts.length && !plan.reason) fail(`${tag}: keines und kein Hinweis`);
      const half = o.alpha / 2 + 0.3 / o.R;
      for (const q of plan.pts) {
        if (bandDist(q[0], q[1], o.R - o.clearance / 2, o.R + o.frameT + o.clearance / 2, half) < p.lightD / 2 + LIGHT_WEB - 1e-6) fail(`${tag}: zu nah am Schlitz`);
        if ((q[0] || q[1]) && Math.abs(Math.atan2(q[0], -q[1])) > o.alpha / 2 + 1e-6) fail(`${tag}: außerhalb des Bogens`);
      }
      for (let i = 0; i < plan.pts.length; i++) for (let j = i + 1; j < plan.pts.length; j++) {
        if (dist2(plan.pts[i], plan.pts[j]) < p.lightD + LIGHT_GAP - 1e-6) fail(`${tag}: Mulden zu eng`);
      }
      // die Auswahl in der Oberfläche sagt dasselbe
      const opt = lightOptions(p);
      if (opt.ok[count] !== (plan.pts.length === count)) fail(`${tag}: Auswahl ${opt.ok[count]} passt nicht zum Bau (${plan.pts.length})`);
    }
  }
  // Lampe: Mulden ganz auf der Insel, untereinander mit Steg
  for (let diameter = 50; diameter <= 240; diameter += 5) {
    const p = normalize({ shape: 'zylinder', diameter, holder: 'lampensockel', lights: count });
    const L = layout(p);
    const plan = lampLights({ Rin: L.geo.R, frameT: p.frameT, clearance: p.clearance, lightD: p.lightD, count });
    nFix++;
    const tag = `fest ${count}: Lampe Ø${diameter}`;
    const rgi = L.geo.R - p.clearance / 2;
    if (plan.pts.length && plan.pts.length < count) { nReduced++; if (!plan.note) fail(`${tag}: weniger ohne Hinweis`); }
    for (const q of plan.pts) if (Math.hypot(q[0], q[1]) + p.lightD / 2 + 1.6 > rgi + 1e-6) fail(`${tag}: Mulde ragt in die Nut`);
    for (let i = 0; i < plan.pts.length; i++) for (let j = i + 1; j < plan.pts.length; j++) {
      if (dist2(plan.pts[i], plan.pts[j]) < p.lightD + LIGHT_GAP - 1e-6) fail(`${tag}: Mulden zu eng`);
    }
    const opt = lightOptions(p);
    if (opt.ok[count] !== (plan.pts.length === count)) fail(`${tag}: Auswahl passt nicht zum Bau`);
    if (plan.pts.length === count && p.diameter < lampMinDiameter(p, count) - 1) fail(`${tag}: Mindestdurchmesser zu groß angegeben`);
  }
}
console.log(`feste Anzahl: ${nFix} Kombinationen geprüft, ${nReduced} davon mit weniger Teelichtern und Hinweis`);

// ---------------------------------------------------------------- 4. Räumliche Probe
const MF = await Module();
MF.setup();
const gray = { w: 64, h: 48, data: new Float32Array(64 * 48).fill(0.5) };
const cases = [
  { shape: 'flach', contour: 'herz', width: 130, height: 120, holder: 'leuchtsockel' },     // Fall aus dem Screenshot
  { shape: 'flach', contour: 'herz', width: 200, height: 180, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'herz', width: 60, height: 55, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'rechteck', width: 120, height: 90, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'rechteck', width: 240, height: 160, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'rechteck', width: 30, height: 40, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'oval', width: 170, height: 200, holder: 'leuchtsockel' },
  { shape: 'flach', contour: 'rundbogen', width: 150, height: 200, holder: 'leuchtsockel', lightD: 55 },
  { shape: 'flach', contour: 'abgerundet', width: 200, height: 120, holder: 'leuchtsockel', lightD: 30, frameW: 0 },
  { shape: 'bogen', width: 150, angle: 120, height: 100, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 240, angle: 120, height: 120, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 240, angle: 300, height: 120, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 240, angle: 30, height: 90, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 160, angle: 200, height: 100, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 90, angle: 180, height: 80, holder: 'bogenfuss_licht' },
  { shape: 'bogen', width: 60, angle: 240, height: 60, holder: 'bogenfuss_licht' },        // zu eng: ohne Teelicht
  { shape: 'zylinder', diameter: 90, height: 110, holder: 'lampensockel' },
  { shape: 'zylinder', diameter: 50, height: 70, holder: 'lampensockel' },                 // zu schmal: ohne Mulde
  { shape: 'zylinder', diameter: 60, height: 80, holder: 'lampensockel', podest: 30 },
  // feste Anzahl
  { shape: 'flach', contour: 'rechteck', width: 120, height: 90, holder: 'leuchtsockel', lights: 2 },   // Beispiel 1 vom 10.12.
  { shape: 'flach', contour: 'rechteck', width: 60, height: 60, holder: 'leuchtsockel', lights: 3 },    // Sockel breiter als das Bild
  { shape: 'flach', contour: 'herz', width: 130, height: 100, holder: 'leuchtsockel', lights: 4 },
  { shape: 'bogen', width: 150, angle: 120, height: 100, holder: 'bogenfuss_licht', lights: 2 },
  { shape: 'bogen', width: 120, angle: 100, height: 90, holder: 'bogenfuss_licht', lights: 3 },          // Beispiel 2: weniger mit Hinweis
  { shape: 'bogen', width: 240, angle: 200, height: 100, holder: 'bogenfuss_licht', lights: 2 },
  { shape: 'zylinder', diameter: 150, height: 120, holder: 'lampensockel', lights: 3 },
  { shape: 'zylinder', diameter: 125, height: 120, holder: 'lampensockel', lights: 4, podest: 30 },
  { shape: 'zylinder', diameter: 120, height: 120, holder: 'lampensockel', lights: 2, podest: 20 },
  { shape: 'zylinder', diameter: 90, height: 110, holder: 'lampensockel', lights: 2 },                  // weniger mit Hinweis
];
let nSolid = 0;
for (const c of cases) {
  const p = normalize(c);
  const tag = JSON.stringify(c);
  let model;
  try { model = buildModel(p, gray, MF, { res: 0.6 }); } catch (e) { fail(`${tag}: Bau fehlgeschlagen: ${e.message}`); continue; }
  const lit = model.parts.find((q) => q.key === 'litho');
  const hold = model.parts.filter((q) => q.key !== 'litho');
  const mLit = fromMesh(MF, transformMesh(lit.mesh, lit.assembly));
  const mHold = hold.map((h) => fromMesh(MF, transformMesh(h.mesh, h.assembly)));
  const rBody = Math.min(20, p.lightD / 2 - 0.5);      // LED-Teelicht bis Ø 40 mm
  const bodies = model.lights.map((l) => MF.Manifold.cylinder(TEALIGHT.body, rBody, rBody, 64, false).translate([l[0], l[1], l[2] - TEALIGHT.flame + 0.05]));
  let worst = 0;
  for (const b of bodies) {
    for (const m of [mLit, ...mHold]) {
      const v = b.intersect(m); worst = Math.max(worst, v.volume()); v.delete();
    }
  }
  for (let i = 0; i < model.lights.length; i++) for (let j = i + 1; j < model.lights.length; j++) {
    if (dist2(model.lights[i], model.lights[j]) < 2 * rBody + 2) fail(`${tag}: Teelichter berühren sich`);
  }
  if (worst > 0.01) fail(`${tag}: Teelicht stößt an (${worst.toFixed(3)} mm³)`);
  if (p.shape === 'flach' && model.lights.some((l) => l[1] <= 0)) fail(`${tag}: Teelicht vor der Lithophanie`);
  const name = hold.map((h) => h.name).join('+');
  const expectNo = /zu eng|zu schmal/.test(model.warnings.join(' '));
  if (p.lights && model.lights.length !== p.lights && !expectNo) fail(`${tag}: ${model.lights.length} statt ${p.lights} Teelichter ohne Hinweis`);
  console.log(`${worst > 0.01 ? 'FEHLER' : 'OK    '} ${tag}\n       ${name}: ${model.lights.length} Teelicht(er) ` +
    model.lights.map((l) => `(${l[0].toFixed(1)}, ${l[1].toFixed(1)})`).join(' ') +
    `, Sockel ${hold.map((h) => h.info.size.map((v) => v.toFixed(0)).join('×')).join(' / ')} mm` +
    (expectNo ? `\n       Hinweis: ${model.warnings.find((w) => /zu eng|zu schmal/.test(w))}` : ''));
  for (const b of bodies) b.delete();
  mLit.delete(); for (const m of mHold) m.delete();
  nSolid++;
}
console.log(`räumliche Probe: ${nSolid} Fälle`);
console.log(fails ? `\n${fails} Fehler` : '\nalle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
