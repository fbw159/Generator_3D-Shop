// Karten ohne Rahmen (seit 24.12.2026): mehrere Karten nebeneinander (core/felder.js), Klammern und Aufhänger zum Einklicken
// (core/klammer.js) und Wellen auf großen Wasserflächen (core/wellen.js).
// Prüft Lage und Nachbarn der Felder, den Sitz der kleinen Teile in ihren Taschen, dass Relief, Farben und Wellen an den Fugen
// zusammenpassen, und die Netze. Schreibt die Projektdateien nach tests/tmp/varianten (für pruefe_dateien.py).
// Aufruf: node topografie/tests/test_karten.mjs [Filter]
import fs from 'node:fs';
import path from 'node:path';
import { setup, fixtureDem, synthIsland, ok, done, TESTS } from './lib.mjs';
import { buildModel } from '../src/core/model.js';
import { reportOf, projectFile, makeStlFiles } from '../src/core/export.js';
import { withDefaults, planGeometry, shapePoints, spots, maxGround, onMap, GROUND_MAX, GROUP_MAX } from '../src/core/proj.js';
import { MAX_FIELDS, cleanFields, freeSpots, dropField, layoutFields, seams, fieldPos } from '../src/core/felder.js';
import { KLAMMER as K, POCKET_BASE, clipSolid, hangerSolid, clipSpots, hangerSpots, pocketsOf, clipPocket, hangerPocket, pocketsAt } from '../src/core/klammer.js';
import { WELLEN, LOOK_WAVES, waveField, swell, distance } from '../src/core/wellen.js';
import { buildClickTest } from '../src/core/passprobe.js';
import { smallLines, screwText, fieldsText, mapSwaps } from '../src/core/texte.js';
import { gridBoxes, mergeAnswers, buildCoastQuery } from '../src/core/data.js';
import { PRINT_SETTINGS } from '../../stadtkarte/src/core/druck.js';
import { outline } from '../../stadtkarte/src/core/shapes.js';
import * as G from '../../stadtkarte/src/core/geo.js';

await setup();
const filter = process.argv[2] || '', want = (n) => !filter || n.includes(filter);
const OUT = process.env.OUT || path.join(TESTS, 'tmp', 'varianten');
/** Projektdatei, STL und Prüfbericht ablegen wie test_modell.mjs. */
function save(name, r, rep) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
  for (const [fn, q] of Object.entries(makeStlFiles(r))) fs.writeFileSync(path.join(dir, 'stl', fn), q);
  fs.writeFileSync(path.join(dir, `${name}.3mf`), projectFile(r).bytes);
  const layout = r.plates.map((q, i) => ({ plate: i + 1, name: q.name, primeTower: q.primeTower, towerPos: q.towerPos, objects: q.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((x) => ({ name: x.name, slot: x.slot })) })) }));
  fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout, settings: PRINT_SETTINGS }, null, 1));
}
const SEVEN = [[0, 0], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 0], [-1, 1]];

// ---------------------------------------------------------------------------------------------- Felder
if (want('felder')) {
  console.log('Felder');
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok(eq(cleanFields('hex', [[0, 0], [1, 0], [1, 0], [4, 4], ['x', 1], [1, -1]]), [[0, 0], [1, 0], [1, -1]]), 'doppelte, lose und unsinnige Felder fallen weg');
  ok(eq(cleanFields('hex', [[0, 0]]), []) && eq(cleanFields('circle', [[0, 0], [1, 0]]), []) && eq(cleanFields('square', null), []), 'ein einzelnes Feld, Kreise und alte Aufträge: eine Karte');
  ok(cleanFields('square', Array.from({ length: 12 }, (_, i) => [i, 0])).length === MAX_FIELDS && freeSpots('hex', SEVEN).length === 0, `höchstens ${MAX_FIELDS} Karten`);
  ok(freeSpots('hex', []).length === 6 && freeSpots('square', []).length === 4 && freeSpots('circle', []).length === 0, 'freie Plätze: sechs neben einem Sechseck, vier neben einem Quadrat, keiner neben einem Kreis');
  for (const [shape, w, h] of [['hex', 200, 100 * Math.sqrt(3)], ['square', 180, 180], ['rect', 220, 150]]) {
    // Nachbarn teilen sich eine ganze Kante: zwei gemeinsame Eckpunkte
    const pts = shapePoints(shape, w, h), good = freeSpots(shape, []).every((f) => { const [x, y] = fieldPos(shape, w, h, f); return pts.filter(([a, b]) => pts.some(([c, d]) => Math.hypot(a - c - x, b - d - y) < 1e-9)).length === 2; });
    ok(good, `${shape}: Jeder Nachbar liegt Kante an Kante`);
  }
  const L = layoutFields('hex', 200, 173.2, [[0, 0], [1, 0], [1, -1]]);
  ok(L.map((t) => t.id).join('') === 'ABC' && eq(L[0].at, [1, 0]) && eq(L[1].at, [0, 0]) && L.every((t) => t.near.length === 2) && seams('hex', 200, 173.2, L).length === 3, 'drei Waben: Buchstaben von oben nach unten, jede liegt an den beiden anderen');
  ok(eq(dropField('hex', [[0, 0], [1, 0], [1, 1]], [0, 0]), { list: [[0, 0], [0, 1]], moved: [1, 0] }), 'erstes Feld weg: Ein anderes rückt an seine Stelle');
  ok(eq(dropField('square', [[0, 0], [1, 0], [2, 0]], [1, 0]).list, []), 'mittleres Feld weg: Das lose Ende fällt mit weg');
  const p = withDefaults({ shape: 'hex', fields: { list: SEVEN }, frame: { enabled: true } }), plan = planGeometry(p), one = planGeometry({ shape: 'hex', frame: { enabled: false } });
  ok(!p.frame.enabled && plan.tiles.length === 7 && Math.abs(plan.total.w - 500) < 1e-9 && Math.abs(plan.total.h - 3 * plan.dims.outerH) < 1e-9 && plan.bbox[1] < one.bbox[1] && plan.bbox[3] > one.bbox[3], 'sieben Waben: ohne Rahmen, 50 cm breit, der Abrufbereich umfasst alle');
  ok(plan.scale === one.scale && eq(plan.params.center, one.params.center), 'Maßstab und Mitte ändern sich durch weitere Karten nicht');
  ok(eq(withDefaults(JSON.parse(JSON.stringify(p))), p), 'Auftrag: Einstellungen bleiben beim Speichern und Öffnen gleich');
  const far = { shape: 'hex', frame: { enabled: false }, center: { lat: 68, lon: 15 }, groundWidth: 1500000 };
  ok(spots(planGeometry(far)).length === 5 && spots(planGeometry({ ...far, groundWidth: 300000 })).length === 6, 'am Nordpol gibt es keinen Platz zum Anfügen');
  ok(maxGround(withDefaults({})) === GROUND_MAX && maxGround(p) < GROUND_MAX && (maxGround(p) / 200) * 2 * (100 + 150 / Math.cos(Math.PI / 6)) <= GROUP_MAX * 1.001, `mehrere Karten zusammen höchstens ${GROUP_MAX / 1e6 * 1000} km`);
  ok(onMap(plan, 100, 0, 5) && !onMap(one, 97, 0, 5) && !onMap(plan, 249, 0, 5), 'Eine Markierung darf auf einer Fuge sitzen, am äußeren Rand nicht');
}

// ---------------------------------------------------------------------------------------------- Gewässer in Stücken abfragen
if (want('abfrage')) {
  console.log('Abfrage');
  const km = ([s, w, n, e]) => [(e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180), (n - s) * 111.32], box = [47, 10, 49, 13], L = gridBoxes(box, 75);
  const fl = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  ok(L.length === 9 && L.every((b) => Math.max(...km(b)) <= 75 * 1.06) && Math.abs(L.reduce((s, b) => s + fl(b), 0) - fl(box)) < 1e-9 && L.some((b) => b[0] === 47 && b[1] === 10) && L.some((b) => Math.abs(b[2] - 49) < 1e-12 && Math.abs(b[3] - 13) < 1e-12), `ein großer Bereich zerfällt lückenlos in ${L.length} Stücke bis 75 km`);
  ok(gridBoxes([47, 11, 47.3, 11.5], 75).length === 1 && JSON.stringify(gridBoxes([47, 11, 47.3, 11.5], 75)[0]) === '[47,11,47.3,11.5]', 'ein kleiner Bereich bleibt eine Abfrage');
  const a = { elements: [{ type: 'way', id: 1 }, { type: 'relation', id: 1 }] }, b = { elements: [{ type: 'way', id: 1 }, { type: 'way', id: 2 }] };
  ok(mergeAnswers([a]) === a && mergeAnswers([a, b, {}]).elements.map((q) => q.type[0] + q.id).join() === 'w1,r1,w2', 'was in zwei Stücken liegt, zählt einmal');
  ok(/coastline/.test(buildCoastQuery(L[0])) && !/water/.test(buildCoastQuery(L[0])), 'wo keine Karte liegt, wird nur die Küste abgefragt');
}

// ---------------------------------------------------------------------------------------------- Klammern und Aufhänger
const FORMEN = [['hex', 90], ['hex', 120], ['hex', 150], ['hex', 180], ['hex', 236], ['square', 62], ['square', 100], ['square', 150], ['square', 210], ['rect', 230, 184], ['rect', 100, 236]];
if (want('klammer')) {
  console.log('Klammern und Aufhänger');
  for (const [shape, w, hh] of FORMEN) {
    const h = shape === 'hex' ? (w * Math.sqrt(3)) / 2 : hh || w, list = layoutFields(shape, w, h, shape === 'hex' ? SEVEN : [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]);
    const clips = clipSpots(shape, w, h, list), hangers = hangerSpots(shape, h, list, true);
    let gap = Infinity, rim = Infinity;
    list.forEach((f, i) => {
      const cell = G.translate2(outline(shape, w, h, 0), f.x, f.y), P = pocketsOf(i, clips, hangers).map((q) => ({ q, cs: G.inter2(G.union2(q.stack.map((s) => s[2])), cell) }));
      // Abstand der Taschen untereinander und zu den Kanten, über die sie nicht hinweggehen
      const pts = P.map((o) => o.cs.toPolygons().flat());
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) for (const u of pts[a]) for (const v of pts[b]) gap = Math.min(gap, Math.hypot(u[0] - v[0], u[1] - v[1]));
      const edges = shape === 'hex' ? [30, 90, 150, 210, 270, 330].map((a) => [a, h / 2]) : [[0, w / 2], [180, w / 2], [90, h / 2], [270, h / 2]];
      P.forEach((o, k) => { for (const [a, d] of edges) { const nx = Math.cos((a * Math.PI) / 180), ny = Math.sin((a * Math.PI) / 180), own = o.q.kind === 'clip' && Math.abs((o.q.x - f.x) * nx + (o.q.y - f.y) * ny - d) < 0.01; if (!own) for (const [x, y] of pts[k]) rim = Math.min(rim, d - ((x - f.x) * nx + (y - f.y) * ny)); } });
    });
    ok(clips.length >= seams(shape, w, h, list).length && gap > 1.2 && rim > 1.2, `${shape} ${w}${hh ? ' × ' + hh : ''} mm: ${clips.length} Klammern an ${seams(shape, w, h, list).length} Fugen, zwischen den Taschen mindestens ${gap.toFixed(1)} mm, zum Rand ${rim.toFixed(1)} mm Sockel`);
  }
  ok(clipSpots('hex', 70, 60.6, layoutFields('hex', 70, 60.6, [[0, 0], [1, 0]])).length === 0, 'sehr kleine Karten: kein Platz für Klammern');
  const hs = layoutFields('hex', 200, 173.2, SEVEN);
  ok(hangerSpots('hex', 173.2, hs, true).length === 3 && hangerSpots('hex', 173.2, hs, false).length === 7, 'verbundene Karten: Aufhänger nur oben in jeder Spalte; einzelne: jede einen');

  // Sitz in der Tasche: Ein Block mit der Tasche, das Teil in seiner Ruhelage und auf dem Weg hinein
  const pocket = (P) => G.stack3([...P.stack.map(([a, b, cs]) => [a, b, cs])]), block = (P, w, h) => G.diff3(G.slab(G.rect2(w, h), 0, POCKET_BASE), pocket(P));
  for (const [name, solid, P, w, h] of [['Klammer', clipSolid, clipPocket(0, 0), 60, 60], ['Aufhänger', hangerSolid, hangerPocket(0, 0), 60, 60]]) {
    const B = block(P, w, h), hit = (play, dz) => G.vol3(G.inter3(G.translate3(solid(play), 0, 0, dz), B));
    const rest = hit(K.PLAY, K.REST), way = Math.max(...[-2, -1.4, -0.8, -0.4].map((z) => hit(K.PLAY, z)));
    ok(solid(K.PLAY).decompose().length === 1 && rest < 1.2 && way > 3 * rest && way < 4.5, `${name}: ein Stück; beim Hineindrücken federn die Zungen (${way.toFixed(1)} mm³ im Weg), eingerastet klemmen nur noch Rippen und Nasen (${rest.toFixed(2)} mm³)`);
    ok(hit(0.3, K.REST) < 0.01 && hit(0.1, K.REST) > rest, `${name}: mit 0,3 mm Spiel liegt sie frei, mit 0,1 mm klemmt sie stärker`);
    const b = G.bbox3(solid(K.PLAY));
    ok(b[2] === 0 && Math.abs(b[5] - K.H) < 1e-6 && K.H + K.REST <= K.DEPTH - 0.2, `${name}: schließt hinten bündig ab und hat oben 0,3 mm Luft (die Decke hängt beim Drucken etwas durch)`);
    // eingerastet: Nase hinter der Wand der Tasche, aber nicht tiefer als die Rille
    const z = K.NOSE_Z + K.REST, cs = G.track(G.translate3(solid(K.PLAY), 0, 0, K.REST).slice(z / 0.2)), hole = pocketsAt([P], z - 0.05), wall = pocketsAt([P], 0.7);
    const over = G.diff2(cs, wall), deep = G.diff2(cs, hole);
    ok(over.area() > 1 && deep.area() < 0.25 * over.area(), `${name}: Die Nasen sitzen in den Rillen (${over.area().toFixed(1)} mm² hinter der Wand)`);
  }
  const probe = buildClickTest({}), rep = reportOf(probe);
  ok(!rep.issues.length && !probe.warnings.length && rep.plates.length === 2 && rep.plates[1].objects.map((o) => o.parts[0].bodies).join() === '5,3', `Passprobe: zwei Blöcke, fünf Klammern und drei Aufhänger, ~${rep.plates.reduce((s, q) => s + q.material_g, 0)} g, ~${Math.round(rep.plates.reduce((s, q) => s + q.time_s, 0) / 60)} min`);
  G.freeAll();
}

// ---------------------------------------------------------------------------------------------- Wellen
const insel = synthIsland({ lat: 40, lon: 10 }, 40), neu = (dem, look = LOOK_WAVES) => ({ ...dem, look, fine: true, low: 0.01 });
const I = { center: { lat: 40, lon: 9.9 }, groundWidth: 20000, name: 'Testinsel', detail: 'low', text: { top: '', bottom: '' } };
if (want('wellen')) {
  console.log('Wellen');
  const c = 0.4, nx = 300, ny = 260, g = { nx, ny, c, x0: -40, y0: -30 }, wet = new Int32Array(nx * ny), show = new Uint8Array(nx * ny).fill(1);
  // Bucht mit Insel, dazu ein kleiner See
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i * c, y = j * c; if (y > 25 + 6 * Math.sin(x / 9) && Math.hypot(x - 60, y - 70) > 9) wet[j * nx + i] = 1; if (Math.hypot(x - 90, y - 8) < 7) wet[j * nx + i] = 5; }
  const W = waveField(g, wet, show), D = distance(Uint8Array.from(wet, (v) => (v ? 1 : 0)), nx, ny, c);
  ok(W.on.has(1) && !W.on.has(5), 'Wellen auf dem Meer, der kleine See bleibt glatt');
  let calm = 0, up = 0, down = 0, sea = 0, mn = 0, mx = 0;
  for (let q = 0; q < nx * ny; q++) if (wet[q] === 1) { const v = W.h[q]; if (D[q] <= WELLEN.CALM) calm = Math.max(calm, Math.abs(v)); if (D[q] > 3) { sea++; if (v > 0.1) up++; if (v < -0.1) down++; } mn = Math.min(mn, v); mx = Math.max(mx, v); } else if (W.h[q]) calm = 9;
  ok(calm === 0, 'am Ufer ist das Wasser ruhig, an Land gibt es keine Wellen');
  ok(mn >= -0.2 - 1e-6 && mx <= 0.2 + 1e-6 && mn < -0.18 && mx > 0.18, `vom Tal bis zum Kamm 0,4 mm (${mn.toFixed(2)} … +${mx.toFixed(2)})`);
  ok(up / sea > 0.12 && up / sea < 0.45 && down / sea > 0.25 && down / sea < 0.7, `Kämme auf ${Math.round((100 * up) / sea)} %, Täler auf ${Math.round((100 * down) / sea)} % der Fläche`);
  // anderes Fenster, gleiches Gitter: draußen dieselben Wellen – so läuft das Muster über die Fugen
  const g2 = { nx: 160, ny: 140, c, x0: g.x0 + 60 * c, y0: g.y0 + 100 * c }, w2 = new Int32Array(160 * 140).fill(1), W2 = waveField(g2, w2, new Uint8Array(160 * 140).fill(1));
  let diff = 0, n = 0;
  for (let j = 12; j < 128; j++) for (let i = 12; i < 148; i++) { const q = (j + 100) * nx + i + 60; // (am Rand des Fensters zählen angeschnittene Kämme als Flecken)
    if (D[q] > 4 && Math.abs(Math.abs(W.h[q]) - 0.1) > 0.03) { n++; diff = Math.max(diff, Math.abs(W.h[q] - W2.h[j * 160 + i])); } }
  ok(n > 5000 && diff < 1e-6 && swell(3.3, 8.1) === swell(3.3, 8.1), 'das Muster hängt nur vom Ort ab, nicht vom Raster');
  // im Modell
  const run = (p, look) => { const r = buildModel({ ...I, ...p }, neu(insel.dem, look), insel.water), rep = reportOf(r), w = r.plates[0].objects[0].parts.find((q) => /Gewässer/.test(q.name)); const out = { r: r.meta, rep, vol: G.vol3(w.mesh), tri: w.arrays.indices.length / 3, area: r.meta.waterArea }; G.freeAll(); return out; };
  const neuM = run({}, 3), alt = run({}, 2), aus = run({ water: { waves: false } }, 3), an = run({ water: { waves: true } }, 2);
  ok(neuM.r.waves >= 1 && !neuM.rep.issues.length && alt.r.waves === 0 && aus.r.waves === 0 && an.r.waves === neuM.r.waves, 'neue Karten haben Wellen, Aufträge von früher glattes Wasser; der Schalter geht vor');
  ok(alt.tri === aus.tri && Math.abs(alt.vol - aus.vol) < 1e-3 && neuM.tri > 3 * alt.tri, 'ohne Wellen ist das Wasser genauso wie vorher');
  const dick = neuM.vol / neuM.area;
  ok(dick > 0.5 && dick < 0.65, `Wasserfarbe unter den Wellen im Mittel ${dick.toFixed(2)} mm dick (eben 0,6 mm)`);
  ok(neuM.rep.plates[0].swaps - aus.rep.plates[0].swaps <= neuM.r.waves + 1, `Farbwechsel: ${neuM.rep.plates[0].swaps} statt ${aus.rep.plates[0].swaps}`);
}

// ---------------------------------------------------------------------------------------------- Karten nebeneinander
/** Höchster Punkt der Teile an den Stellen pts. */
function topsAt(parts, pts) {
  const z = pts.map(() => -Infinity);
  for (const q of parts) {
    const P = q.arrays.positions, T = q.arrays.indices;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1], d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (d <= 1e-12) continue;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      pts.forEach(([x, y], k) => {
        if (x < x0 || x > x1 || y < y0 || y > y1) return;
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return;
        z[k] = Math.max(z[k], P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]));
      });
    }
  }
  return z;
}
const weg = { name: 'Quer', segments: [Array.from({ length: 70 }, (_, k) => [9.84 + 0.0045 * k, 40.0 + 0.012 * Math.sin(k / 6), null, null])], points: 70, hasEle: false, hasTime: false, start: null };
const GRUPPEN = {
  karten_waben: { p: { ...I, shape: 'hex', width: 180, fields: { list: [[0, 0], [1, 0], [1, -1]] }, mount: { hanger: true }, frame: { enabled: false } }, n: 3, clips: 6, hangers: 2 },
  karten_vier: { p: { ...I, shape: 'square', width: 150, groundWidth: 16000, center: { lat: 39.93, lon: 9.92 }, fields: { list: [[0, 0], [1, 0], [0, 1], [1, 1]] }, mount: { hanger: true }, frame: { enabled: false }, gpx: { enabled: true, style: 'insert', name: 'Quer' }, mark: { enabled: true, shape: 'heart', size: 14, lat: 40.002, lon: 10.0135 } }, track: weg, n: 4, clips: 8, hangers: 2, mark: true },
  karten_reihe_einzeln: { p: { ...I, shape: 'rect', width: 160, height: 110, groundWidth: 14000, fields: { list: [[0, 0], [1, 0], [2, 0]], clips: false }, mount: { hanger: true }, frame: { enabled: false } }, n: 3, clips: 0, hangers: 3 },
  karten_glatt: { p: { ...I, shape: 'hex', width: 140, fields: { list: [[0, 0], [0, 1]], clips: false }, frame: { enabled: false } }, n: 2, clips: 0, hangers: 0 },
};
for (const [name, v] of Object.entries(GRUPPEN)) {
  if (!want(name)) continue;
  console.log(name);
  const r = buildModel(v.p, neu(insel.dem), insel.water, () => {}, v.track || null), rep = reportOf(r), m = r.meta, maps = rep.plates.filter((q) => /^Topografie/.test(q.name)), strips = rep.plates.filter((q) => /^Strecke/.test(q.name));
  save(name, r, rep);
  ok(!rep.issues.length && !r.warnings.length, `Netze geschlossen, keine Überschneidung, keine Hinweise${rep.issues.length ? ' – ' + rep.issues.join(' | ') : ''}${r.warnings.length ? ' – ' + r.warnings.join(' | ') : ''}`);
  ok(maps.length === v.n && m.maps === v.n && m.fields.list.length === v.n && m.clips === v.clips && m.hangers.length === v.hangers && !!m.back.length, `${fieldsText(m)}: je eine Platte, ${v.clips} Klammern, ${v.hangers} Aufhänger`);
  const small = rep.plates[rep.plates.length - 1], hat = v.clips + v.hangers > 0;
  ok(hat ? /Klammern|Aufhänger/.test(small.name) && small.objects.reduce((s, o) => s + o.parts[0].bodies, 0) === v.clips + v.hangers && r.params.filaments[small.objects[0].parts[0].filament - 1].kind === 'PLA' : !/Klammern|Aufhänger/.test(small.name), hat ? `kleine Teile auf einer eigenen Platte in PLA Basic (${small.name}, ~${small.material_g} g)` : 'ohne Klammern und Aufhänger keine Platte dafür');
  ok(m.base === (hat ? POCKET_BASE : 2) && maps.every((q) => q.height > m.base), `Sockel bis zum Meeresspiegel ${m.base} mm`);
  ok(rep.plates.every((q, i) => r.plates[i].objects.every((o) => o.x - (o.bbox[3] - o.bbox[0]) / 2 > 2 && o.x + (o.bbox[3] - o.bbox[0]) / 2 < 254 && o.y - (o.bbox[4] - o.bbox[1]) / 2 > 2 && o.y + (o.bbox[4] - o.bbox[1]) / 2 < 254)), 'alles liegt auf der Druckplatte');
  // Fugen: An gegenüberliegenden Punkten ist das Relief gleich hoch, und es liegt dieselbe Farbe oben
  const plan = planGeometry(r.params), S = seams(v.p.shape, plan.dims.outerW, plan.dims.outerH, plan.tiles);
  let steps = 0, color = 0, n = 0;
  for (const s of S) {
    const nx = Math.cos((s.a * Math.PI) / 180), ny = Math.sin((s.a * Math.PI) / 180), at = (t, d) => [s.x - ny * t + nx * d, s.y + nx * t + ny * d];
    const ts = Array.from({ length: 41 }, (_, k) => (k / 40 - 0.5) * (s.len - 4)), a = r.plates[s.i].objects[0].parts, b = r.plates[s.k].objects[0].parts;
    const zs = [-0.35, -0.15, 0.15, 0.35].map((d) => topsAt(d < 0 ? a : b, ts.map((t) => at(t, d))));
    ts.forEach((_, k) => { const mid = (zs[1][k] + zs[2][k]) / 2, slope = Math.max(Math.abs(zs[1][k] - zs[0][k]), Math.abs(zs[3][k] - zs[2][k])) * 1.5 + 0.03; if (!Number.isFinite(mid) || Math.abs(zs[1][k] - zs[2][k]) > slope) steps++; n++; });
    const colAt = (parts, p) => { let best = -Infinity, c = 0; for (const q of parts) { const z = topsAt([q], [p])[0]; if (z > best) { best = z; c = q.slot; } } return c; };
    for (const t of ts.filter((_, k) => k % 5 === 0)) if (colAt(a, at(t, -0.15)) !== colAt(b, at(t, 0.15))) color++;
  }
  // (die Strecke läuft hier absichtlich an der Fuge entlang: Dort liegt die Nut mal auf der einen, mal auf der anderen Karte)
  ok(steps <= (v.track ? 8 : 0) && color <= 1, `an ${S.length} Fugen passen Höhe und Farbe zusammen (${n} Stellen${steps ? `, ${steps} am Rand der Nut` : ''})`);
  if (hat) {
    // Decke über den Taschen: bis zur Oberfläche mindestens sechs Schichten; unter der Nut einer Strecke (2,4 mm breit) drei
    let min = Infinity;
    plan.tiles.forEach((t, i) => {
      const P = pocketsOf(i, clipSpots(v.p.shape, plan.dims.outerW, plan.dims.outerH, v.clips ? plan.tiles : []), hangerSpots(v.p.shape, plan.dims.outerH, plan.tiles, v.clips > 0)), pts = [];
      for (const q of P) for (let a = -8; a <= 8; a += 4) for (let b = -8; b <= 8; b += 4) { const x = q.x + a, y = q.y + b; if (onMap({ ...plan, tiles: [t], params: plan.params, dims: plan.dims }, x - t.x, y - t.y, 1)) pts.push([x, y]); }
      if (pts.length) min = Math.min(min, ...topsAt(r.plates[i].objects[0].parts, pts));
    });
    ok(min - K.DEPTH >= (v.track ? K.CEIL : 1.2) - 1e-6, `über den Taschen bleiben mindestens ${(min - K.DEPTH).toFixed(1)} mm`);
  }
  if (v.track) {
    ok(strips.length >= 2 && m.insert.pieces >= strips.length && r.plates.filter((q) => /^Strecke/.test(q.name)).every((q) => q.objects[0].parts[0].slot === r.params.slots.track), `Strecke: ${strips.length} Platten, ein Streifen je Karte, an der Fuge geteilt`);
  }
  if (v.mark) {
    const with2 = r.plates.filter((q) => /^Topografie/.test(q.name) && q.objects[0].parts.some((o) => /Markierung/.test(o.name)));
    const tops = with2.map((q) => Math.max(...topsAt(q.objects[0].parts.filter((o) => /Markierung/.test(o.name)), Array.from({ length: 60 }, (_, k) => { const [x, y] = plan.proj.toMM(40.002, 10.0135); return [x + 5 * Math.cos(k), y + 5 * Math.sin(k)]; }))));
    ok(with2.length === 4 && Math.max(...tops) - Math.min(...tops) < 1e-4, `Markierung, wo vier Karten zusammenstoßen: auf ${with2.length} Karten, alle Stücke gleich hoch (${tops.map((z) => z.toFixed(1)).join(' / ')} mm)`);
  }
  if (name === 'karten_waben') {
    const L = smallLines(m, rep);
    ok(L.length === 4 && /B 135 mm links und 78 mm tiefer/.test(screwText(m)) && mapSwaps(rep) === maps.reduce((s, q) => s + q.swaps, 0), `LIESMICH: Farbe der kleinen Teile, Zusammensetzen, Aufhängen, Lage der Schrauben (${screwText(m)})`);
    const stl = Object.keys(makeStlFiles(r));
    ok(stl.length >= 3 * 3 + 2 && new Set(stl).size === stl.length, `STL: ${stl.length} Dateien mit eigenen Namen`);
    ok(r.live === null || (r.live.nx * r.live.ny === m.nodes && r.live.x0 < -90), 'Sofortvorschau: ein Raster für alle Karten');
  }
  G.freeAll();
}

// ---------------------------------------------------------------------------------------------- eine Karte ohne Rahmen
if (want('ohne_rahmen')) {
  console.log('ohne_rahmen');
  const tirol = neu(fixtureDem('tirol')), T = { center: { lat: 47.27, lon: 11.45 }, groundWidth: 45000, name: 'Innsbruck', text: { top: 'INNSBRUCK', bottom: 'Tirol' }, detail: 'low', frame: { enabled: false } };
  for (const [shape, width] of [['hex', 200], ['circle', 60], ['square', 60], ['rect', 230], ['circle', 210]]) {
    const r = buildModel({ ...T, shape, width, height: 150, mount: { hanger: true } }, tirol, null), rep = reportOf(r), m = r.meta;
    if (width === 200) save('ohne_rahmen_aufhaenger', r, rep);
    ok(!rep.issues.length && !r.warnings.length && rep.plates.length === 2 && rep.plates[1].name === 'Aufhänger' && m.hangers.length === 1 && m.base === POCKET_BASE && !m.fields && !m.keyholes && (width < 100 || m.back.length > 2),
      `${shape} ${width} mm: Aufhänger auf eigener Platte, Rückseite beschriftet${r.warnings.length ? ' – ' + r.warnings.join(' | ') : ''}${rep.issues.length ? ' – ' + rep.issues.join(' | ') : ''}`);
    G.freeAll();
  }
  const glatt = buildModel({ ...T, shape: 'hex' }, tirol, null);
  ok(glatt.meta.base === 2 && glatt.plates.length === 1 && glatt.params.filaments.length === 4, 'ohne Aufhänger: 2 mm Sockel, eine Platte, vier Farben – wie bisher');
  const mit = withDefaults({ mount: { hanger: true } });
  ok(mit.filaments.length === 4 && withDefaults({ mount: { hanger: true }, frame: { enabled: false } }).filaments[4].label === 'Jadeweiß', 'mit Rahmen zählt der Aufhänger nicht; ohne kommt Jadeweiß (PLA Basic) dazu');
  const eigen = withDefaults({ palette: 'manual', filaments: [{ color: '#000000', label: 'Schwarz', kind: 'PLA-Matte' }], slots: { base: 1 }, mount: { hanger: true }, frame: { enabled: false } });
  ok(eigen.filaments[eigen.slots.clip - 1].kind === 'PLA' && withDefaults(eigen).filaments.length === eigen.filaments.length, 'eigene Farben: PLA Basic für die kleinen Teile kommt von selbst dazu, aber nur einmal');
  G.freeAll();
}
done('test_karten');
