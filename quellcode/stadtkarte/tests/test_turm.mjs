// Reinigungsturm (seit 2.9, Platzierung seit 2.9.1) – Node, ohne Netz:
//   1. Turmgröße wie Bambu Studio 2.9 (v02.09.02.65): Kasten vor dem Slicen, Kern und Rippen nach dem Slicen,
//      dazu der schmale Turm ohne Rippen (22 mm breit)
//   2. Platzierung für alle Formen und Größen der Kundenversion mit dem Turm des Geländes in vier Farben
//      (3 Wechsel je Schicht, PLA Basic 30 mm³ und PLA Matte 45 mm³): Turm an, nichts überschneidet sich –
//      weder mit dem Kasten, den Bambu vor dem Slicen prüft, noch mit dem Turm danach (gerechnet gegen den
//      echten Umriss von Kreis, Sechseck und Herz) –, alles auf der Platte und außerhalb der gesperrten Ecke,
//      mindestens 2 mm Abstand. Der Turm steht in Bambus Bereich (vor dem Slicen 15 mm vom Plattenrand), so
//      dass Bambu Studio ihn beim Verschieben, Anordnen oder Ändern nicht in die Karte zieht. Beim 21-cm-Quadrat
//      der schmale Turm, sonst Bambus Turm mit Rippen.
//   3. Ganze Karten (künstliche Stadt, Gelände): Quadrat und Kreis 21 cm mit Turm, Projektdatei mit Turm an
//      der berechneten Stelle (beim Quadrat Rippenwand aus, 22 mm breit), Füße in der Zusammenbau-Ansicht an
//      der Karte; PLA Matte 21 cm mit schmalem Turm; Quadrat 23 cm (nur intern): kein Platz, Turm aus, Hinweis
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_turm.mjs
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry, withDefaults, placeOne, towerRange, PLACE, PURGE } from '../src/core/model.js';
import { towerShape, towerPreSlice, towerPreBox, towerEstimate, primeVolume, TOWER, BED, EXCLUDE } from '../src/core/checks.js';
import { shapePoints, heartPoints } from '../src/core/shapes.js';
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
  // schmaler Turm ohne Rippen: 22 mm breit, 16 Bahnen × 0,75 mm × 3 + 0,5; vor dem Slicen 90 / (0,2 × 22) × 1,5
  const n = towerShape(3, 30, 4, 13, 22);
  ok(n.narrow && n.W === 22 && near(n.D, 36.5) && n.ribW === 22 && near(n.preW, 22) && near(n.preD, 30.68), `schmal ohne Rippen: Kern ${n.W} × ${n.D} mm, vor dem Slicen ${n.preW} × ${n.preD.toFixed(2)} mm`);
  ok(near(n.foot[2] - n.foot[0], 28) && near(n.foot[3] - n.foot[1], 42.5), `… mit 3 mm Rand: ${n.foot[2] - n.foot[0]} × ${n.foot[3] - n.foot[1]} mm`);
  const pb = towerPreBox(4, 30, 13);
  ok(near(pb[0], 31.64) && near(pb[1], 31.64), 'mit Rippen: Kasten vor dem Slicen = Quadrat');
  const est3 = towerEstimate([0, 3, 3], { prime: 30, nUsed: 4, height: 13, maxColors: 4, narrow: TOWER.narrow });
  ok(est3.narrow && est3.width === 22 && est3.footW === 28 && est3.g > 0, `Richtwert schmal: ${est3.footW} × ${est3.footD} mm mit Rand, ${est3.g} g`);
  const rr = towerRange(towerEstimate([0, 3, 3], { prime: 30, nUsed: 4, height: 13, maxColors: 4 }));
  ok(rr[0] === 15 && rr[1] === 15 && near(rr[2], 256 - 15 - 31.64) && near(rr[3], 256 - 15 - 31.64), `Bambus Bereich für den Ursprung: x und y von 15 bis ${rr[2].toFixed(2)} mm`);
}

// ---- 2. Platzierung: alle Größen der Kundenversion (quellcode/kunde/stadtkarte.js, WIDTHS)
console.log('Platzierung (Kundenversion, Gelände in vier Farben)');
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
// Umriss der Karte unabhängig von model.js: dicht abgetastet (Kreis 3600 Punkte, Sechseck und Kasten je Kante 400, Herz je Stück 40)
function outlineSamples(shape, bw, bh, cx, cy) {
  let P;
  if (shape === 'circle') P = Array.from({ length: 3600 }, (_, i) => [bw / 2 * Math.cos(i * Math.PI / 1800), bw / 2 * Math.sin(i * Math.PI / 1800)]);
  else {
    const C = shape === 'hex' ? shapePoints('hex', bw, bh) : shape === 'heart' ? heartPoints(bw, 0, 0.5) : [[-bw / 2, -bh / 2], [bw / 2, -bh / 2], [bw / 2, bh / 2], [-bw / 2, bh / 2]];
    P = C.flatMap((a, i) => { const b = C[(i + 1) % C.length]; const n = shape === 'heart' ? 40 : 400; return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
  }
  return P.map(([x, y]) => [x + cx, y + cy]);
}
const inside = (q, r) => q[0] > r[0] && q[0] < r[2] && q[1] > r[1] && q[1] < r[3];
/** Abstand Kartenumriss – Rechteck (negativ, wenn ein Umrisspunkt im Rechteck liegt oder das Rechteck in der Karte). */
function sampleGap(S, r, centre) {
  if (S.some((q) => inside(q, r)) || inside(centre, r)) return -1;
  return Math.min(...S.map(([x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]))));
}
const sizes = [
  ['Quadrat', 'square', 150], ['Quadrat', 'square', 180], ['Quadrat', 'square', 210],
  ['Kreis', 'circle', 150], ['Kreis', 'circle', 180], ['Kreis', 'circle', 210],
  ['Rechteck', 'rect', 150], ['Rechteck', 'rect', 180], ['Rechteck', 'rect', 230],
  ['Sechseck', 'hex', 150], ['Sechseck', 'hex', 180], ['Sechseck', 'hex', 230],
  ['Herz', 'heart', 150], ['Herz', 'heart', 180], ['Herz', 'heart', 230],
];
for (const [prime, kind] of [[30, 'PLA Basic'], [45, 'PLA Matte']]) {
  const rib = towerEstimate([0, 3, 3, 2, 1], { prime, nUsed: 4, height: 13, maxColors: 4 });
  const nar = towerEstimate([0, 3, 3, 2, 1], { prime, nUsed: 4, height: 13, maxColors: 4, narrow: TOWER.narrow });
  const sh = towerShape(rib.k, prime, 4, 13);
  const ribBox = (() => { const P = ribPolygon(sh.W, sh.D); return [0, 0, Math.max(...P.map((q) => q[0])), Math.max(...P.map((q) => q[1]))]; })();
  if (prime === 30) ok(near(ribBox[2], sh.ribW, 0.01) && near(ribBox[3], sh.ribD, 0.01), 'Rippen-Umriss wie towerShape');
  for (const [label, shape, width] of sizes) {
    const p = withDefaults({ shape, width, height: shape === 'rect' ? Math.round(width * 0.8) : width });
    const d = planGeometry(p).dims;
    const bw = d.outerW, bh = d.outerH;
    let pos = placeOne(bw, bh, rib, shape), t = rib;
    if (!pos) { pos = placeOne(bw, bh, nar, shape); t = nar; }
    const name = `${label} ${width / 10} cm, ${kind}`;
    if (!pos || !pos.tower) { ok(false, `${name}: kein Platz für den Turm`); continue; }
    ok((t === nar) === (shape === 'square' && width === 210), `${name}: ${t === nar ? 'schmaler Turm ohne Rippen' : 'Bambus Turm mit Rippen'}`);
    const r = pos.obj, [ox, oy] = pos.tower;
    // Bambus Bereich: Kasten vor dem Slicen 15 mm vom Rand – dort bleibt der Turm beim Verschieben und Anordnen
    const pre = [ox, oy, ox + t.preW, oy + t.preD];
    const legal = pre[0] >= 15 - 1e-9 && pre[1] >= 15 - 1e-9 && pre[2] <= BED - 15 + 1e-9 && pre[3] <= BED - 15 + 1e-9;
    // Bambus Sicherheitsnetz: Kasten + doppelter Rand + 1 mm frei von der gesperrten Ecke
    const e = 2 * TOWER.brim + 1;
    const net = !overlaps([pre[0] - e, pre[1] - e, pre[2] + e, pre[3] + e], [0, 0, EXCLUDE[0], EXCLUDE[1]]);
    const post = t.narrow ? [ox - TOWER.brim, oy - TOWER.brim, ox + t.width + TOWER.brim, oy + t.depth + TOWER.brim]
      : [ox - TOWER.brim, oy - TOWER.brim, ox + ribBox[2] + TOWER.brim, oy + ribBox[3] + TOWER.brim]; // danach, mit Rand
    const all = [Math.min(pre[0], post[0]), Math.min(pre[1], post[1]), Math.max(pre[2], post[2]), Math.max(pre[3], post[3])];
    const S = outlineSamples(shape, bw, bh, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
    const centre = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
    const g = sampleGap(S, all, centre);
    const onBed = (q) => q[0] >= 0 && q[1] >= 0 && q[2] <= BED && q[3] <= BED;
    const inExcl = (q) => (q[0] < EXCLUDE[0] && q[1] < EXCLUDE[1]) || PURGE.some((z) => overlaps(q, z));
    const mapFree = !S.some((q) => (q[0] < EXCLUDE[0] && q[1] < EXCLUDE[1]) || PURGE.some((z) => inside(q, z)));
    ok(legal && net && g >= PLACE.gap - 0.01 && near(g, pos.gap, 0.05) && onBed(all) && onBed(r) && !inExcl(all) && mapFree,
      `${name} (${bw.toFixed(0)} × ${bh.toFixed(0)} mm): Turm bei x ${ox.toFixed(1)} / y ${oy.toFixed(1)} in Bambus Bereich, ${g.toFixed(1)} mm Abstand, Karte x ${r[0].toFixed(0)}–${r[2].toFixed(0)}, y ${r[1].toFixed(0)}–${r[3].toFixed(0)}`);
  }
}
{
  const rib = towerEstimate([0, 3, 3, 2, 1], { prime: 30, nUsed: 4, height: 13, maxColors: 4 });
  const nar = towerEstimate([0, 3, 3, 2, 1], { prime: 30, nUsed: 4, height: 13, maxColors: 4, narrow: TOWER.narrow });
  // 21-cm-Quadrat: mit Rippen kein Platz (15 mm Rand + 40 mm Turm + 210 mm Karte > 256 mm), schmal mit 5 mm Abstand
  ok(!placeOne(210, 210, rib), 'Quadrat 21 cm: Bambus Turm mit Rippen passt nicht daneben');
  const pos = placeOne(210, 210, nar);
  ok(pos && pos.gap >= PLACE.good - 1e-9 && (pos.obj[2] >= BED - PLACE.edge - 1e-9 || pos.obj[0] <= PLACE.edge + 1e-9),
    `Quadrat 21 cm: Karte am Rand, schmaler Turm daneben mit ${pos && pos.gap.toFixed(1)} mm Abstand`);
  // Kreis 21 cm: Karte bleibt in der Mitte, Turm mit Rippen in der freien Ecke
  const circ = placeOne(210, 210, rib, 'circle');
  ok(circ && near((circ.obj[0] + circ.obj[2]) / 2, BED / 2, 1.01) && near((circ.obj[1] + circ.obj[3]) / 2, BED / 2, 1.01) && circ.gap >= PLACE.good - 1e-9,
    `Kreis 21 cm: Karte in der Mitte, Turm in der Ecke mit ${circ && circ.gap.toFixed(1)} mm Abstand`);
  // ohne Turm bleibt die Karte in der Mitte
  const mid = placeOne(210, 210, null);
  ok(mid && near((mid.obj[0] + mid.obj[2]) / 2, BED / 2, 0.51) && near((mid.obj[1] + mid.obj[3]) / 2, BED / 2, 0.51), 'ohne Turm: Karte in der Mitte');
  // 15 cm: Turm mit 5 mm Abstand, Karte nahe der Mitte
  const small = placeOne(150, 150, rib);
  ok(small && small.gap >= PLACE.good - 1e-9 && Math.hypot((small.obj[0] + small.obj[2]) / 2 - BED / 2, (small.obj[1] + small.obj[3]) / 2 - BED / 2) < 3,
    '15 cm: Karte nahe der Mitte, Turm mit 5 mm Abstand');
  // zu groß für jeden Turm: 23-cm-Quadrat (nur intern wählbar)
  ok(!placeOne(230, 230, rib) && !placeOne(230, 230, nar) && !!placeOne(230, 230, null), 'Quadrat 23 cm: kein Platz für einen Turm, ohne Turm passt die Karte');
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
  const square = extra.shape === 'square';
  ok(pl.swaps.maxColorsInLayer === 4 && pl.primeTower && !pl.towerBlocked && pl.tower.narrow === square,
    `${label}: vier Farben in einer Schicht, ${pl.swaps.swaps} Wechsel, Turm an (${square ? 'schmal ohne Rippen' : 'mit Rippen'})`);
  const o = pl.objects[0];
  const bw = o.bbox[3] - o.bbox[0], bh = o.bbox[4] - o.bbox[1];
  const r = [o.x - bw / 2, o.y - bh / 2, o.x + bw / 2, o.y + bh / 2];
  const g = sampleGap(outlineSamples(extra.shape, bw, bh, o.x, o.y), pl.towerFoot, [o.x, o.y]);
  ok(pl.towerFoot && g >= PLACE.gap - 0.01 && pl.towerFoot[0] >= 0 && pl.towerFoot[1] >= 0 && pl.towerFoot[2] <= BED && pl.towerFoot[3] <= BED,
    `${label}: Turm (mit Rand ${pl.tower.footW} × ${pl.tower.footD} mm) ${g.toFixed(1)} mm neben der Karte, alles auf der Platte`);
  const { proj, asm } = project(res);
  const L = towerRange(pl.tower), wx = +proj.wipe_tower_x[0], wy = +proj.wipe_tower_y[0];
  ok(proj.enable_prime_tower === '1' && near(wx, pl.towerPos[0], 1e-4) && near(wy, pl.towerPos[1], 1e-4) && wx >= L[0] - 1e-4 && wx <= L[2] + 1e-4 && wy >= L[1] - 1e-4 && wy <= L[3] + 1e-4,
    `${label}: Projektdatei mit Turm bei x ${wx.toFixed(2)} / y ${wy.toFixed(2)}, in Bambus Bereich (15 mm vom Rand)`);
  const diff = proj.different_settings_to_system[0].split(';');
  if (square) {
    ok(proj.prime_tower_rib_wall === '0' && proj.prime_tower_width === '22' && diff.includes('prime_tower_rib_wall') && diff.includes('prime_tower_width'),
      `${label}: Projektdatei mit Rippenwand aus und 22 mm Breite (als Abweichung vom Prozess eingetragen)`);
  } else {
    ok(proj.prime_tower_rib_wall == null && proj.prime_tower_width == null && diff.join(';') === 'enable_prime_tower', `${label}: Bambus Turm mit Rippen, sonst nichts geändert`);
  }
  const lines = printLines(rep, res.params).join('\n');
  ok(square ? /Platte 1 \(Stadtkarte\): \d+ Farbwechsel, Reinigungsturm an – schmal und ohne Rippen, damit er neben die Karte passt\./.test(lines)
    : /Platte 1 \(Stadtkarte\): \d+ Farbwechsel, Reinigungsturm an\./.test(lines), `${label}: LIESMICH „Reinigungsturm an${square ? ' – schmal und ohne Rippen' : ''}“`);
  ok(!res.warnings.some((w) => /Reinigungsturm/.test(w)), `${label}: kein Hinweis zum Turm`);
  // Zusammenbau-Ansicht: Füße bzw. Ständer überdecken die Unterkante der Karte (sonst „Isolierte Objekte erkannt“)
  const mapT = asm[0].t, half = bh / 2, halfW = bw / 2;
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
    { color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' }, { color: '#0078BF', label: 'Marineblau', kind: 'PLA-Matte' },
    { color: '#000000', label: 'Schwarz', kind: 'PLA-Matte' }, { color: '#61C680', label: 'Grün', kind: 'PLA-Matte' }] });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0];
  const { proj } = project(res);
  ok(pl.primeTower && pl.tower.narrow && pl.tower.prime === 45 && proj.enable_prime_tower === '1' && proj.prime_tower_rib_wall === '0' && !res.warnings.some((w) => /Reinigungsturm/.test(w)),
    `PLA Matte 21 cm: schmaler Turm an (mit Rand ${pl.tower.footW} × ${pl.tower.footD} mm, ${pl.towerGap} mm Abstand)`);
  freeAll();
}
{
  const full = withDefaults({ name: 'Groß', width: 230, height: 230, groundWidth: 1500 });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0];
  const { proj } = project(res);
  ok(!pl.primeTower && pl.towerBlocked && proj.enable_prime_tower === '0' && proj.prime_tower_rib_wall == null && res.warnings.some((w) => /Kein Platz für den Reinigungsturm/.test(w) && /15 mm vom Plattenrand/.test(w)),
    'Quadrat 23 cm (nur intern): Turm aus, Hinweis im Prüfbericht');
  ok(/Reinigungsturm AUS – er passt nicht mit auf die Platte/.test(printLines(makeReport(res), res.params).join('\n')), 'Quadrat 23 cm: LIESMICH „Reinigungsturm AUS“');
  freeAll();
}
// 15 cm: mit PLA Basic (30 mm³) bleibt die Karte in der Mitte; mit PLA Matte (45 mm³, Standard seit 3.0) ist der
// Turm größer, die Karte rückt dafür bis zu 10 mm aus der Mitte – Turm mit Rippen, 5 mm Abstand
for (const [kind, maxOff] of [['PLA', 3], ['PLA-Matte', 10]]) {
  const fil = [['#FFFFFF', 'Weiß'], ['#0078BF', 'Marineblau'], ['#000000', 'Schwarz'], ['#61C680', 'Grün']].map(([color, label]) => ({ color, label, kind }));
  const full = withDefaults({ name: 'Klein', width: 150, height: 150, groundWidth: 900, filaments: fil });
  const res = buildModel(osm, full, () => {}, { dem: synthDem(planGeometry(full).bbox) });
  const pl = res.plates[0], o = pl.objects[0];
  const off = Math.hypot(o.x - BED / 2, o.y - BED / 2);
  ok(pl.primeTower && !pl.tower.narrow && off < maxOff && pl.towerGap >= PLACE.good - 1e-9 && pl.tower.prime === (kind === 'PLA' ? 30 : 45),
    `Quadrat 15 cm, ${kind === 'PLA' ? 'PLA Basic' : 'PLA Matte'}: Karte ${off.toFixed(1)} mm neben der Mitte, Turm mit Rippen ${pl.towerGap} mm daneben`);
  freeAll();
}

console.log(fails ? `\n${fails} Fehler` : '\nalles in Ordnung');
process.exit(fails ? 1 : 0);
