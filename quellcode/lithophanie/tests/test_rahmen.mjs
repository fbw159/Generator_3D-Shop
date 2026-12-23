// Bilderrahmen für LED-Platten (core/rahmen.js): geschlossene Teile, Passung, Rasten, Auflagen der LED-Platten, Druck ohne
// Stützen, Druckplatten, Licht der Platten.
//   node lithophanie/tests/test_rahmen.mjs
import Module from 'manifold-3d';
import { normalize, buildModel, platesOf, frameFacts, forNewPhoto, HOLDERS, BED } from '../src/core/model.js';
import { FRAMES, BOX, LED, frameDims, framePosts, framePlugs, panelField, buildFrame } from '../src/core/rahmen.js';
import { fromMesh } from '../src/core/holders.js';
import { LIGHT } from '../src/core/light.js';
import { checkMesh, transformMesh, bbox } from '../src/core/meshutil.js';

const MF = await Module();
MF.setup();
let fails = 0, n = 0;
const check = (ok, text) => { n++; if (!ok) fails++; console.log((ok ? 'OK     ' : 'FEHLER ') + text); };
const gray = { w: 64, h: 80, data: new Float32Array(5120).fill(0.5) };
const rahmen = (o) => normalize({ ...forNewPhoto(normalize({ shape: 'flach', holder: 'bilderrahmen' })), ...o });
const f1 = (v) => v.toFixed(1);

// ---------------------------------------------------------------- 1. Einstellungen
for (const [k, f] of Object.entries(FRAMES)) for (const quer of [false, true]) {
  const p = rahmen({ rahmen: k, quer, contour: 'herz', width: 77, height: 200, frameW: 8, frameT: 6, eyelet: true });
  check(p.contour === 'rechteck' && p.width === (quer ? f.b : f.a) && p.height === (quer ? f.a : f.b) && p.frameW === 2 && p.frameT === p.tMax && !p.eyelet, `${k} ${quer ? 'quer' : 'hoch'}: Lithophanie ${p.width} × ${p.height} mm, Rand 2 mm`);
}
check(normalize({ shape: 'bogen', holder: 'bilderrahmen' }).holder !== 'bilderrahmen' && 'bilderrahmen' in HOLDERS.flach, 'nur für flache Bilder');
check(rahmen({ rahmen: 'XXL', ledT: 'x', ledGap: 99, ledPlug: -3 }).rahmen === 'S' && rahmen({ ledGap: 99 }).ledGap === 30, 'unsinnige Werte werden begrenzt');

// ---------------------------------------------------------------- 2. Körper
/** Fläche, die in Drucklage frei hängt (steiler als 45°), ohne die Auflage auf dem Bett; dazu die größte Spannweite. */
function hanging(mesh) {
  const { pos, idx } = mesh;
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    if (Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) < 0.05) continue;
    const u = [0, 1, 2].map((i) => pos[b + i] - pos[a + i]), v = [0, 1, 2].map((i) => pos[c + i] - pos[a + i]);
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], ar = Math.hypot(nx, ny, nz);
    if (ar > 1e-9 && -nz / ar > Math.sin(46.5 * Math.PI / 180)) area += ar / 2;
  }
  return area;
}
const cases = [];
for (const k of Object.keys(FRAMES)) for (const quer of [false, true]) cases.push({ rahmen: k, quer });
cases.push({ rahmen: 'L', quer: true, rahmenFuss: false }, { rahmen: 'S', ledT: 3.2, ledPlug: 11, ledGap: 16 }, { rahmen: 'M', ledT: 0.8, ledPlug: 4.5, ledGap: 8 }, { rahmen: 'L', ledT: 4, ledPlug: 15, ledGap: 25, tMax: 4.5 }, { rahmen: 'S', quer: true, tMax: 2.2 });
for (const c of cases) {
  const p = rahmen(c), m = buildModel(p, gray, MF, { res: 0.8 }), d = frameDims(p), bad = [], tag = Object.entries(c).map(([k, v]) => (k === 'rahmen' ? v : v === true ? k : v === false ? '' : `${k} ${v}`)).filter(Boolean).join(' ');
  const keys = m.parts.map((q) => q.key).join();
  if (keys !== 'litho,kasten,rahmen,rueckwand' + (p.rahmenFuss ? ',fuss' : '')) bad.push('Teile ' + keys);
  const B = {};
  for (const q of m.parts) {
    const ck = checkMesh(q.mesh), bb = bbox(q.mesh.pos);
    if (!ck.ok || ck.degenerate) bad.push(`${q.name}: Netz offen ${ck.open}, entartet ${ck.degenerate}`);
    if (Math.abs(bb[2]) > 1e-3) bad.push(`${q.name} liegt nicht auf dem Bett (${bb[2]})`);
    if (bb[3] - bb[0] > BED - 4 || bb[4] - bb[1] > BED - 4) bad.push(`${q.name} zu groß`);
    B[q.key] = fromMesh(MF, transformMesh(q.mesh, q.assembly));
    if (B[q.key].decompose().length !== 1) bad.push(`${q.name} zerfällt`);
    const h = q.key === 'litho' ? 0 : hanging(q.mesh);
    // Nur die Hauben der Aufhänger sind innen überbrückt, höchstens 11 mm breit
    const roofs = q.key === 'rueckwand' && d.head >= 2.6 ? 2 * (BOX.head + 1.4 + 0.2) * (9 + BOX.head + 1.4 + 0.2) : 0;
    if (h > roofs + 0.5) bad.push(`${q.name}: ${f1(h)} mm² frei hängend (erlaubt ${f1(roofs)})`);
  }
  // nichts steckt ineinander
  const ks = Object.keys(B);
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) { const v = B[ks[i]].intersect(B[ks[j]]).volume(); if (v > 2e-3) bad.push(`${ks[i]} und ${ks[j]} überschneiden sich (${v.toFixed(3)} mm³)`); }
  // Spiel: um weniger als die Luft verschoben stößt nichts an, um etwas mehr schon
  const hit = (a, b, s) => B[a].translate(s).intersect(B[b]).volume() > 1e-3;
  for (const s of [-1, 1]) for (const ax of [0, 2]) {
    const v = (x) => [0, 1, 2].map((i) => (i === ax ? s * x : 0));
    if (hit('litho', 'rahmen', v(BOX.play - 0.05)) || !hit('litho', 'rahmen', v(BOX.play + 0.05))) bad.push(`Luft um die Lithophanie nicht ${BOX.play} mm`);
    if (hit('kasten', 'rahmen', v(BOX.boxGap - 0.05)) || !hit('kasten', 'rahmen', v(BOX.boxGap + 0.05))) bad.push(`Luft um den Lichtkasten nicht ${BOX.boxGap} mm`);
    if (hit('rueckwand', 'rahmen', v(0.1))) bad.push('Rückwand sitzt zu stramm');
  }
  if (hit('litho', 'kasten', [0, BOX.depth - 0.05, 0]) || !hit('litho', 'kasten', [0, BOX.depth + 0.05, 0])) bad.push('Luft in der Tiefe stimmt nicht');
  // Rasten: beim Herausziehen hält die Rückwand, beim Eindrücken biegen die Seitenwände höchstens 0,5 mm
  if (hit('rueckwand', 'rahmen', [0, 0.05, 0]) || !hit('rueckwand', 'rahmen', [0, 0.6, 0])) bad.push('Rückwand rastet nicht');
  if (BOX.clip - BOX.lidGap > 0.5) bad.push('Rastnasen zu groß');
  if (hit('rueckwand', 'rahmen', [0, 4.5, 0])) bad.push('Rückwand geht hinten nicht frei heraus');
  // LED-Platten: liegen auf, werden von den Spitzen gehalten, berühren wenig
  const boards = m.boards.map((b) => fromMesh(MF, transformMesh(cube(b.size), b.matrix)));
  let touch = 0;
  const dir = [0, 1, 0];
  const at = (b, s, q) => b.translate(dir.map((x) => x * s)).intersect(B[q]).volume();
  for (const b of boards) {
    for (const q of ['kasten', 'rueckwand', 'rahmen', 'litho']) if (at(b, 0, q) > 2e-3) bad.push(`LED-Platte steckt in ${q}`);
    const front = at(b, -0.05, 'kasten') / 0.05;
    touch = Math.max(touch, front);
    if (front < 20) bad.push(`LED-Platte liegt nicht auf (${f1(front)} mm²)`);
    if (at(b, BOX.boardPlay - 0.05, 'rueckwand') > 1e-3 || at(b, BOX.boardPlay + 0.1, 'rueckwand') < 1e-4) bad.push('Haltespitzen passen nicht zur Plattendicke');
  }
  for (let i = 1; i < boards.length; i++) if (boards[i].intersect(boards[i - 1]).volume() > 1e-3) bad.push('LED-Platten überschneiden sich');
  if (touch > 0.02 * LED.w * LED.l) bad.push(`LED-Platte liegt auf zu viel Fläche auf (${f1(touch)} mm²)`);
  // Haltespitzen und Aufhänger lassen die vermutete Lage der Stecker frei
  const plugs = framePlugs(d), inBox = ([x, z], r, q) => x + r > q[0] && x - r < q[2] && z + r > q[1] && z - r < q[3];
  if (framePosts(d).some((q) => plugs.some((r) => inBox(q, 2, r)))) bad.push('Haltespitze trifft einen Stecker');
  const plugBodies = plugs.map((q) => MF.Manifold.cube([q[2] - q[0], 6, q[3] - q[1]]).translate([q[0], d.yP + p.ledT, q[1]]));
  // Außenmaße wie angekündigt, Lithophanie mittig
  const R = B.rahmen.boundingBox(), o = frameFacts(p).outer, L = B.litho.boundingBox();
  if ([0, 2, 1].some((ax, i) => Math.abs(R.max[ax] - R.min[ax] - o[i]) > 0.01)) bad.push('Außenmaße weichen ab');
  if (Math.abs((L.min[2] + L.max[2]) / 2 - (R.min[2] + R.max[2]) / 2) > 0.01 || Math.abs(L.min[0] + L.max[0]) > 0.01) bad.push('Lithophanie nicht mittig');
  if (p.rahmenFuss ? Math.abs(B.fuss.boundingBox().min[2]) > 1e-3 || Math.abs(R.min[2] - BOX.foot.floor) > 0.01 : Math.abs(R.min[2]) > 0.01) bad.push('steht nicht auf dem Tisch');
  // Druckplatten
  const pl = platesOf(m);
  if (pl.some((q) => new Set(q.objects.map((x) => x.parts[0].filament)).size > 1)) bad.push('zwei Farben auf einer Platte');
  if (pl.some((q) => q.objects.reduce((a, x) => { const b = bbox(x.parts[0].mesh.pos); return a + b[3] - b[0] + 8; }, -8) > 252)) bad.push('Platte zu voll');
  // nichts liegt in der gesperrten Ecke des P1S (vorn links 18 × 28 mm) oder über dem Rand
  for (const q of pl) {
    const bs = q.objects.map((x) => bbox(x.parts[0].mesh.pos)), ws = bs.map((b) => b[3] - b[0]);
    let x = 128 - (ws.reduce((a, w) => a + w, 8 * (ws.length - 1))) / 2;
    q.objects.forEach((o2, i) => { const c = o2.x ?? x + ws[i] / 2, y0 = 128 - (bs[i][4] - bs[i][1]) / 2; x += ws[i] + 8; if (c - ws[i] / 2 < 18 && y0 < 28) bad.push(`${o2.name} liegt in der gesperrten Ecke`); if (c - ws[i] / 2 < 1.5 || c + ws[i] / 2 > 254.5) bad.push(`${o2.name} zu nah am Rand`); });
  }
  if (pl[1].objects[0].name !== 'Lichtkasten' || pl[1].objects[0].parts[0].filament !== 1) bad.push('Lichtkasten nicht weiß');
  if ((d.head < 2.6) !== m.warnings.some((w) => /Aufhänger/.test(w))) bad.push('Hinweis zum Aufhänger fehlt oder ist zu viel');
  check(!bad.length, `${tag}: außen ${o.map(f1).join(' × ')} mm, ${pl.length} Druckplatten, LED-Platte liegt auf ${f1(touch)} mm² auf${bad.length ? ' – ' + [...new Set(bad)].join(', ') : ''}`);
  if (!plugBodies.length) check(false, 'keine Stecker angenommen');
}
function cube([x, y, z]) {
  const g = MF.Manifold.cube([x, y, z], true).getMesh();
  return { pos: new Float32Array(g.vertProperties), idx: new Uint32Array(g.triVerts) };
}

// ---------------------------------------------------------------- 3. Aufhänger frei von Steckern und Platten
for (const k of Object.keys(FRAMES)) {
  const p = rahmen({ rahmen: k }), d = frameDims(p), m = buildModel(p, gray, MF, { res: 1.5 }), lid = m.parts.find((q) => q.key === 'rueckwand');
  // Rückwand in Konstruktionslage: y = yL − z, z = y (Drucklage: hinten unten)
  const body = fromMesh(MF, lid.mesh), hits = framePlugs(d).filter((q) => {
    const plug = MF.Manifold.cube([q[2] - q[0], q[3] - q[1], 6]).translate([q[0], q[1], d.yL - (d.yP + p.ledT) - 6]);
    return plug.intersect(body).volume() > 0.01;
  });
  const open = buildFrame(MF, p).vents / (FRAMES[k].a * FRAMES[k].b);
  check(open > 0.22 && open < 0.5, `${k}: Rückwand zu ${(100 * open).toFixed(0)} % offen, damit Luft durchzieht`);
  check(!hits.length, `${k}: vermutete Stecker (14 × 14 × 6 mm, 9 mm vom Plattenende) stoßen nirgends an die Rückwand`);
}

// ---------------------------------------------------------------- 4. Größere Werte machen den Rahmen genau so viel tiefer
{
  const t = (o) => frameFacts(rahmen(o)).outer[2], a = t({});
  check(Math.abs(t({ ledT: 2.6 }) - a - 1) < 1e-9 && Math.abs(t({ ledPlug: 9 }) - a - 2) < 1e-9 && Math.abs(t({ ledGap: 15 }) - a - 2.5) < 1e-9, `Tiefe ${f1(a)} mm, wächst mit Plattendicke, Steckern und Abstand`);
  check(rahmen({}).ledGap >= LED.pitch && a < 35, 'LEDs mindestens so weit vom Bild weg, wie sie auseinander sind');
}

// ---------------------------------------------------------------- 5. Licht
for (const k of Object.keys(FRAMES)) {
  const m = buildModel(rahmen({ rahmen: k }), gray, MF, { res: 1.5 }), f = m.field, [u0, u1, v0, v1] = m.layout.imageRect;
  let lo = 9, hi = 0;
  for (let v = v0 + 40; v <= v1 - 40; v += 1) for (let u = u0 + 32; u <= u1 - 32; u += 1) { const e = f.at(u, v); lo = Math.min(lo, e); hi = Math.max(hi, e); }
  check((hi - lo) / (hi + lo) < 0.04 && Math.abs(f.mean / LIGHT.full - 1) < 1e-9 && f.low > 0.25, `${k}: in der Mitte ±${(100 * (hi - lo) / (hi + lo)).toFixed(1)} % gleichmäßig, Rand ${(100 * f.top).toFixed(0)} %, Ecken ${(100 * f.low).toFixed(0)} %`);
}
{
  const nah = panelField(buildModel(rahmen({ ledGap: 8 }), gray, null, { res: 2 }).layout, rahmen({ ledGap: 8 })), p = rahmen({ quer: true }), q = rahmen({});
  let lo = 9, hi = 0;
  for (let v = 58; v < 98; v += 1) for (let u = -20; u < 20; u += 1) { const e = nah.at(u, v); lo = Math.min(lo, e); hi = Math.max(hi, e); }
  check((hi - lo) / (hi + lo) > 0.06, `bei 8 mm Abstand zeichnen sich die LEDs ab (±${(100 * (hi - lo) / (hi + lo)).toFixed(0)} %)`);
  const a = panelField(buildModel(p, gray, null, { res: 2 }).layout, p), b = panelField(buildModel(q, gray, null, { res: 2 }).layout, q);
  check(Math.abs(a.at(-70, 53) / b.at(0, 8) - 1) < 0.05 && Math.abs(a.at(0, 100) / b.at(47, 78) - 1) < 0.05, 'quer: dasselbe Licht, um 90° gedreht');
  const t = buildModel(rahmen({}), gray, null, { res: 0.6 }), t0 = buildModel(rahmen({ lightComp: 0 }), gray, null, { res: 0.6 });
  check(t.thickness(50, 3) < t0.thickness(50, 3) - 0.1 && t.thickness(0, 78) > t0.thickness(0, 78), 'Lichtausgleich: Ecken dünner, Mitte etwas dicker');
}
console.log(fails ? `\n${fails} von ${n} Prüfungen mit Fehlern` : `\nalle ${n} Prüfungen bestanden`);
process.exit(fails ? 1 : 0);
