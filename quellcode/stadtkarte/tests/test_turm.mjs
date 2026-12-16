// Reinigungsturm (seit 2.9) – Node, ohne Netz:
//   1. Turmgröße wie Bambu Studio 2.9 (v02.09.02.65): Quadrat vor dem Slicen, Kern und Rippen nach dem Slicen
//   2. Platzierung für alle Formen und Größen der Kundenversion mit dem Turm des Geländes in vier Farben
//      (3 Wechsel je Schicht, PLA Basic 30 mm³): Turm an, nichts überschneidet sich – weder mit dem Quadrat,
//      das Bambu vor dem Slicen prüft, noch mit den Rippen und dem Rand danach –, alles auf der Platte und
//      außerhalb der gesperrten Ecke, mindestens 2 mm Abstand
//   3. Ganze Karten (künstliche Stadt, Gelände): Quadrat und Kreis 21 cm mit Turm, Projektdatei mit Turm an
//      der berechneten Stelle, Füße in der Zusammenbau-Ansicht an der Karte; PLA Matte (45 mm³) bei 21 cm:
//      Turm passt nicht, Projektdatei ohne Turm, Hinweis
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_turm.mjs
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry, withDefaults, placeOne, PLACE, PURGE } from '../src/core/model.js';
import { towerShape, towerPreSlice, towerEstimate, primeVolume, TOWER, BED, EXCLUDE } from '../src/core/checks.js';
import { makeReport, make3mf } from '../src/core/export.js';
import { printLines } from '../src/core/druck.js';
import { synthDem } from './synth_dem.mjs';
import { freeAll } from '../src/core/geo.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;
const gapOf = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// ---- 1. Turmgröße wie Bambu Studio 2.9
console.log('Turmgröße wie Bambu Studio 2.9');
{
  // vor dem Slicen: 8/√2 + √(30 × 3 / 0,2 × 1,5) = 5,66 + 25,98
  ok(near(towerPreSlice(4, 30, 13), 31.64), `vor dem Slicen, vier Filamente, PLA Basic: Quadrat ${towerPreSlice(4, 30, 13).toFixed(2)} mm (Bambu: 31,64)`);
  ok(near(towerPreSlice(4, 45, 13), 37.48), `… mit 45 mm³ (PLA Matte): ${towerPreSlice(4, 45, 13).toFixed(2)} mm (Bambu: 37,48)`);
  ok(towerPreSlice(1, 30, 13) === 0, 'einfarbig: kein Turm');
  // nach dem Slicen: 7,5 mm je Wechsel bei 35 mm Breite → Kern √(23 × 35) → 28,5; dann 12 Bahnen × 0,75 mm × 3 + 0,5
  const a = towerShape(3, 30, 4, 13);
  ok(a.W === 28.5 && near(a.D, 27.5), `nach dem Slicen, 3 Wechsel je Schicht, 30 mm³: Kern ${a.W} × ${a.D} mm (Bambu: 28,5 × 27,5)`);
  ok(near(a.ribW, 34.06, 0.02) && near(a.ribD, 33.26, 0.02), `Rippen über die Ecken: ${a.ribW.toFixed(2)} × ${a.ribD.toFixed(2)} mm`);
  ok(near(a.foot[2] - a.foot[0], a.ribW + 6) && near(a.foot[3] - a.foot[1], a.ribD + 6), `mit 3 mm Rand: ${(a.foot[2] - a.foot[0]).toFixed(1)} × ${(a.foot[3] - a.foot[1]).toFixed(1)} mm`);
  const b = towerShape(3, 45, 4, 13);
  ok(b.W === 35 && near(b.D, 34.25), `45 mm³: Kern ${b.W} × ${b.D} mm (Bambu: 35 × 34,25)`);
  ok(primeVolume([{ kind: 'PLA' }, { kind: 'PLA' }]) === 30 && primeVolume([{ kind: 'PLA' }, { kind: 'PLA-Matte' }]) === 45 && primeVolume([{}]) === 30,
    'Spülvolumen: PLA Basic 30 mm³, mit PLA Matte 45 mm³ (größter Wert zählt)');
  const est = towerEstimate([0, 1, 3, 2, 0, 0], { prime: 30, nUsed: 4, height: 12, maxColors: 4 });
  ok(est.k === 3 && est.width === 28.5 && est.footW > 39 && est.footD > 39 && est.g > 0 && est.s > 0, `Richtwert: ${est.footW} × ${est.footD} mm mit Rand, ${est.g} g, ${est.s} s`);
  const est2 = towerEstimate([0, 1, 1, 0], { prime: 30, nUsed: 4, height: 12, maxColors: 4 });
  ok(est2.k === 3, 'mit allen vier Farben in einer Schicht rechnet Bambu immer mit drei Wechseln');
}

// ---- 2. Platzierung: alle Größen der Kundenversion (quellcode/kunde/stadtkarte.js, WIDTHS)
console.log('Platzierung (Kundenversion, Gelände in vier Farben)');
const est = towerEstimate([0, 3, 3, 2, 1], { prime: 30, nUsed: 4, height: 13, maxColors: 4 });
const sh = towerShape(est.k, 30, 4, 13);
/** Rippen-Umriss (rib_section ohne Abrundung), wie Bambu ihn verschiebt: Kasten beginnt am Ursprung. */
function ribPolygon(W, D, rib = 8) {
  const w = Math.min(rib, Math.min(W, D) / 2) / 2, diag = Math.hypot(W, D);
  const d1 = [W / diag, D / diag], p1 = [-d1[1], d1[0]], d2 = [-W / diag, D / diag], p2 = [-d2[1], d2[0]];
  const th = Math.atan(W / D), s = Math.sin(th), c = Math.cos(th);
  const P = [[0, w / s], [p1[0] * w, p1[1] * w], [-p1[0] * w, -p1[1] * w], [w / c, 0],
    [W - w / c, 0], [W + p2[0] * w, p2[1] * w], [W - p2[0] * w, -p2[1] * w], [W, w / s],
    [W, D - w / s], [W - p1[0] * w, D - p1[1] * w], [W + p1[0] * w, D + p1[1] * w], [W - w / c, D],
    [w / c, D], [-p2[0] * w, D - p2[1] * w], [p2[0] * w, D + p2[1] * w], [0, D - w / s]];
  const mx = Math.min(...P.map((q) => q[0])), my = Math.min(...P.map((q) => q[1]));
  return P.map(([x, y]) => [x - mx, y - my]);
}
const rib = ribPolygon(sh.W, sh.D);
const ribBox = [0, 0, Math.max(...rib.map((q) => q[0])), Math.max(...rib.map((q) => q[1]))];
ok(near(ribBox[2], sh.ribW, 0.01) && near(ribBox[3], sh.ribD, 0.01), 'Rippen-Umriss wie towerShape');
const sizes = [
  ['Quadrat', 'square', 150], ['Quadrat', 'square', 180], ['Quadrat', 'square', 210],
  ['Kreis', 'circle', 150], ['Kreis', 'circle', 180], ['Kreis', 'circle', 210],
  ['Rechteck', 'rect', 150], ['Rechteck', 'rect', 180], ['Rechteck', 'rect', 230],
  ['Sechseck', 'hex', 150], ['Sechseck', 'hex', 180], ['Sechseck', 'hex', 230],
];
for (const [label, shape, width] of sizes) {
  const p = withDefaults({ shape, width, height: shape === 'rect' ? Math.round(width * 0.8) : width });
  const d = planGeometry(p).dims;
  const bw = d.outerW, bh = d.outerH;
  const pos = placeOne(bw, bh, est);
  if (!pos || !pos.tower) { ok(false, `${label} ${width / 10} cm: kein Platz für den Turm`); continue; }
  const r = pos.obj, [ox, oy] = pos.tower;
  const pre = [ox, oy, ox + sh.pre, oy + sh.pre];                                   // Bambu vor dem Slicen
  const post = [ox - TOWER.brim, oy - TOWER.brim, ox + ribBox[2] + TOWER.brim, oy + ribBox[3] + TOWER.brim]; // danach, mit Rand
  const all = [Math.min(pre[0], post[0]), Math.min(pre[1], post[1]), Math.max(pre[2], post[2]), Math.max(pre[3], post[3])];
  const onBed = (q) => q[0] >= 0 && q[1] >= 0 && q[2] <= BED && q[3] <= BED;
  const inExcl = (q) => (q[0] < EXCLUDE[0] && q[1] < EXCLUDE[1]) || PURGE.some((z) => overlaps(q, z));
  const g = gapOf(all, r);
  ok(!overlaps(pre, r) && !overlaps(post, r) && g >= PLACE.gap - 1e-9 && onBed(all) && onBed(r) && !inExcl(all) && !inExcl(r),
    `${label} ${width / 10} cm (${bw.toFixed(0)} × ${bh.toFixed(0)} mm): Turm bei x ${ox.toFixed(1)} / y ${oy.toFixed(1)}, ${g.toFixed(1)} mm Abstand, Karte von y ${r[1].toFixed(0)} bis ${r[3].toFixed(0)}`);
}
// 21 cm: Karte an den Rand, Turm daneben – vorn liegt die Reinigungslinie des P1S, dort bliebe weniger Platz
{
  const pos = placeOne(210, 210, est);
  ok(pos && pos.tower && pos.gap >= 3.5 && (pos.obj[2] >= BED - PLACE.edge - 1e-9 || pos.obj[0] <= PLACE.edge + 1e-9) && pos.foot[1] >= 3,
    `Quadrat 21 cm: Karte am Rand, Turm daneben mit ${pos && pos.gap.toFixed(1)} mm Abstand, nicht auf der Reinigungslinie`);
  // ohne Turm bleibt die Karte in der Mitte
  const mid = placeOne(210, 210, null);
  ok(mid && near((mid.obj[0] + mid.obj[2]) / 2, BED / 2, 0.51) && near((mid.obj[1] + mid.obj[3]) / 2, BED / 2, 0.51), 'ohne Turm: Karte in der Mitte');
  // 15 cm: Turm mit 5 mm Abstand, Karte nahe der Mitte
  const small = placeOne(150, 150, est);
  ok(small && small.gap >= PLACE.good - 1e-9 && Math.hypot((small.obj[0] + small.obj[2]) / 2 - BED / 2, (small.obj[1] + small.obj[3]) / 2 - BED / 2) < 1, '15 cm: Karte in der Mitte, Turm 5 mm daneben');
  // PLA Matte (45 mm³): bei 21 cm kein Platz
  const matte = towerEstimate([0, 3, 3], { prime: 45, nUsed: 4, height: 13, maxColors: 4 });
  ok(!placeOne(210, 210, matte), `PLA Matte bei 21 cm: kein Platz (Turm mit Rand ${matte.footW} × ${matte.footD} mm)`);
  ok(!!placeOne(205, 205, matte), 'PLA Matte bei 20,5 cm: passt');
}

// ---- 3. Ganze Karten
console.log('Ganze Karten mit Gelände (künstliche Stadt)');
await setup();
const osm = parseOverpass(fs.readFileSync(path.join(TESTS, 'fixtures/synth_rostock.json'), 'utf8'));
function project(res) {
  const z = unzipSync(make3mf(res).bytes);
  const proj = JSON.parse(strFromU8(z['Metadata/project_settings.config']));
  const cfg = strFromU8(z['Metadata/model_settings.config']);
  const asm = [...cfg.matchAll(/<assemble_item object_id="(\d+)" instance_id="0" transform="([^"]+)"/g)].map((m) => ({ id: m[1], t: m[2].split(' ').map(Number) }));
  return { proj, asm };
}
for (const [label, extra] of [['Quadrat 21 cm', { shape: 'square', width: 210, height: 210 }], ['Kreis 21 cm', { shape: 'circle', width: 210, height: 210 }]]) {
  const full = withDefaults({ name: 'Test', text: { top: 'TEST', bottom: 'UNTEN' }, mount: { keyholes: true, feet: true }, groundWidth: 1500, ...extra });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0];
  const rep = makeReport(res);
  ok(pl.swaps.maxColorsInLayer === 4 && pl.primeTower && !pl.towerBlocked, `${label}: vier Farben in einer Schicht, ${pl.swaps.swaps} Wechsel, Turm an`);
  const o = pl.objects[0];
  const r = [o.x - (o.bbox[3] - o.bbox[0]) / 2, o.y - (o.bbox[4] - o.bbox[1]) / 2, o.x + (o.bbox[3] - o.bbox[0]) / 2, o.y + (o.bbox[4] - o.bbox[1]) / 2];
  ok(pl.towerFoot && gapOf(pl.towerFoot, r) >= PLACE.gap - 1e-9 && pl.towerFoot[0] >= 0 && pl.towerFoot[1] >= 0 && pl.towerFoot[2] <= BED && pl.towerFoot[3] <= BED,
    `${label}: Turm (mit Rand ${pl.tower.footW} × ${pl.tower.footD} mm) ${pl.towerGap} mm vor der Karte, alles auf der Platte`);
  const { proj, asm } = project(res);
  ok(proj.enable_prime_tower === '1' && near(+proj.wipe_tower_x[0], pl.towerPos[0], 1e-4) && near(+proj.wipe_tower_y[0], pl.towerPos[1], 1e-4),
    `${label}: Projektdatei mit Turm bei x ${(+proj.wipe_tower_x[0]).toFixed(2)} / y ${(+proj.wipe_tower_y[0]).toFixed(2)}`);
  const lines = printLines(rep, res.params).join('\n');
  ok(/Platte 1 \(Stadtkarte\): \d+ Farbwechsel, Reinigungsturm an\./.test(lines), `${label}: LIESMICH „Reinigungsturm an“`);
  ok(!res.warnings.some((w) => /Reinigungsturm/.test(w)), `${label}: kein Hinweis zum Turm`);
  // Zusammenbau-Ansicht: Füße bzw. Ständer überdecken die Unterkante der Karte (sonst „Isolierte Objekte erkannt“)
  const mapT = asm[0].t, half = (o.bbox[4] - o.bbox[1]) / 2, halfW = (o.bbox[3] - o.bbox[0]) / 2;
  const feet = res.plates[1].objects;
  const asmFeet = asm.slice(1);
  ok(asmFeet.length === feet.length && asmFeet.every((a, i) => {
    const f = feet[i], fh = (f.bbox[4] - f.bbox[1]) / 2, fw = (f.bbox[3] - f.bbox[0]) / 2;
    const fy0 = a.t[10] - fh, fy1 = a.t[10] + fh, fx0 = a.t[9] - fw, fx1 = a.t[9] + fw;
    return fy0 < mapT[10] - half + 14 && fy1 > mapT[10] - half && fx0 < mapT[9] + halfW && fx1 > mapT[9] - halfW;
  }), `${label}: ${feet.map((f) => f.name).join(' und ')} in der Zusammenbau-Ansicht an der Unterkante der Karte`);
  freeAll();
}
{
  const full = withDefaults({ name: 'Matt', width: 210, height: 210, mount: { feet: true }, groundWidth: 1500, filaments: [
    { color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' }, { color: '#0086D6', label: 'Blau', kind: 'PLA-Matte' },
    { color: '#000000', label: 'Schwarz', kind: 'PLA-Matte' }, { color: '#3F8E43', label: 'Grün', kind: 'PLA-Matte' }] });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0];
  const { proj } = project(res);
  ok(!pl.primeTower && pl.towerBlocked && proj.enable_prime_tower === '0' && res.warnings.some((w) => /Kein Platz für den Reinigungsturm/.test(w)),
    'PLA Matte 21 cm: Turm aus, Hinweis im Prüfbericht');
  ok(/Reinigungsturm AUS – er passt nicht mit auf die Platte/.test(printLines(makeReport(res), res.params).join('\n')), 'PLA Matte 21 cm: LIESMICH „Reinigungsturm AUS“');
  freeAll();
}
{
  const full = withDefaults({ name: 'Klein', width: 150, height: 150, groundWidth: 900 });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0], o = pl.objects[0];
  ok(pl.primeTower && Math.hypot(o.x - BED / 2, o.y - BED / 2) < 1 && pl.towerGap >= PLACE.good - 1e-9, `Quadrat 15 cm: Karte in der Mitte, Turm ${pl.towerGap} mm daneben`);
  freeAll();
}

console.log(fails ? `\n${fails} Fehler` : '\nalles in Ordnung');
process.exit(fails ? 1 : 0);
