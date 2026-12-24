// Lampe seit 3.10: Foto passend oft ringsum, Höhe nach dem Durchmesser begrenzt, weißer Deckel, Licht in der geschlossenen Lampe.
//   node lithophanie/tests/test_lampe.mjs            prüfen
//   node lithophanie/tests/test_lampe.mjs --table    zusätzlich Tabelle: Größen, Bilder ringsum und Licht je Fotoformat
import Module from 'manifold-3d';
import { normalize, layout, buildModel, lightPlan, forNewPhoto, platesOf, lampMaxHeight, lampRepeats, tooTallForTealight, HOLDER_SOLID, HOLDER_SETTINGS, BED } from '../src/core/model.js';
import { lightField, TEALIGHT } from '../src/core/light.js';
import { fromMesh, LID } from '../src/core/holders.js';
import { cropRect } from '../src/core/image.js';
import { checkMesh, transformMesh, bbox } from '../src/core/meshutil.js';
import { transmissionImage, lidGlow } from '../src/ui/transmission.js';
import { sizeForRatio, filamentsOf } from '../src/ui/werkzeug.js';
import { orderReadme } from '../src/ui/readme.js';

const TABLE = process.argv.includes('--table');
const MF = await Module();
MF.setup();
let fails = 0, n = 0;
const check = (ok, text) => { n++; if (!ok) fails++; console.log((ok ? 'OK     ' : 'FEHLER ') + text); };
const pct = (v) => (100 * v).toFixed(0) + ' %';
const gray = (w = 90, h = 120) => ({ w, h, data: Float32Array.from({ length: w * h }, (_, i) => 0.5 + 0.3 * Math.sin((i % w) / 7) * Math.cos(Math.floor(i / w) / 9)) });
const lampe = (o = {}) => normalize({ ...forNewPhoto(normalize({ shape: 'zylinder', holder: 'lampensockel', diameter: 100 })), ...o });
/** So stellt die Oberfläche die Lampe auf ein Foto mit dem Seitenverhältnis ia ein. */
const fuer = (ia, o = {}) => { const p = lampe(o); return normalize({ ...p, ...sizeForRatio(p, ia) }); };
const field = (p) => { const L = layout(p), plan = lightPlan(p, L); return lightField(L, plan.lights, plan.lift, 2.5, plan.room); };

// ---------------------------------------------------------------- 1. Fotoformate
const formate = [['Panorama 3:1', 3, 1], ['quer 16:9', 16 / 9, 2], ['quer 3:2', 3 / 2, 2], ['quer 4:3', 4 / 3, 2], ['Quadrat', 1, 3], ['hoch 3:4', 3 / 4, 3], ['hoch 2:3', 2 / 3, 4], ['hoch 9:16', 9 / 16, 4]];
for (const [name, ia, soll] of formate) {
  const bad = [], out = [];
  for (const d of [80, 90, 100, 120]) {
    const p = fuer(ia, { diameter: d }), L = layout(p), c = cropRect({ w: 1000 * ia, h: 1000 }, L.aspect), rest = c.cw * c.ch / (1e6 * ia), f = field(p);
    if (p.repeats !== soll) bad.push(`Ø ${d}: ${p.repeats}×`);
    if (p.height > lampMaxHeight(d) || p.height < 50) bad.push(`Ø ${d}: ${p.height} mm hoch`);
    if (rest < 0.97) bad.push(`Ø ${d}: nur ${pct(rest)} des Fotos`);
    if (soll > 2 && 360 / p.repeats > 120) bad.push(`Ø ${d}: ein Bild geht über ${360 / p.repeats}°`);
    if (f.top < 0.4) bad.push(`Ø ${d}: oben nur ${pct(f.top)}`);
    if (tooTallForTealight(p)) bad.push(`Ø ${d}: gilt als zu hoch`);
    out.push(`Ø ${d} × ${p.height} (oben ${pct(f.top)})`);
  }
  check(!bad.length, `${name}: ${soll}× ringsum, ${out.join(', ')}${bad.length ? ' – ' + bad.join(', ') : ''}`);
}
check([[1.16, 2], [1.14, 3], [2.5, 1], [2.3, 2]].every(([ia, k]) => fuer(ia).repeats === k) && fuer(0.4).repeats === 4 && fuer(0.4).height === lampMaxHeight(100), 'Grenzen: ab 1,15 zweimal, über 2,4 einmal; sehr schmale Fotos viermal, höchstens so hoch wie erlaubt');
check(fuer(6, { diameter: 80 }).height === 50, 'sehr breites Panorama: mindestens 50 mm hoch, Platz für das Teelicht');
check(fuer(0.75, { repeatAuto: false, repeats: 1 }).repeats === 1 && fuer(0.75, { repeatAuto: false, repeats: 1 }).height === 135 && lampRepeats(1.5, 289, 6, 135) === 2, 'von Hand gewählte Zahl bleibt, die Höhe ist trotzdem begrenzt');
check(sizeForRatio(normalize({ shape: 'flach', width: 120 }), 1.5).repeats === undefined, 'flach und gebogen: unverändert');
if (TABLE) for (const d of [80, 100, 120]) for (const [name, ia] of formate) { const p = fuer(ia, { diameter: d }), L = layout(p), f = field(p); console.log(`       Ø ${String(d).padEnd(3)} ${name.padEnd(13)} ${p.repeats}×  Bild ${((L.imageRect[1] - L.imageRect[0]) / p.repeats).toFixed(0)} × ${(L.imageRect[3] - L.imageRect[2]).toFixed(0)} mm, ${p.height} mm hoch, oben ${pct(f.top)}, dunkelste Stelle ${pct(f.low)}`); }

// ---------------------------------------------------------------- 2. Licht: Werte aus einer Simulation mit 24 Millionen Strahlen je Fall
// (Wand 0,77, Deckel 0,80, Sockel 0,15): [Ø, Höhe, Teelichter, oben, unten, Mittel in 1/m²]
for (const [d, h, k, top, bot, mean] of [[80, 81, 1, 0.619, 0.477, 1525], [80, 107, 1, 0.445, 0.441, 1248], [100, 102, 1, 0.598, 0.59, 893], [100, 134, 1, 0.435, 0.648, 739], [120, 162, 1, 0.426, 0.691, 481], [120, 162, 3, 0.367, 0.447, 1520]]) {
  const p = lampe({ diameter: d, height: h, lights: k, repeatAuto: false, repeats: 3 }), L = layout(p), f = field(p), [u0, u1, v0, v1] = L.imageRect;
  const ring = (v) => { let s = 0; for (let i = 0; i < 72; i++) s += f.at(u0 + (i + 0.5) * (u1 - u0) / 72, v); return s / 72; }, rs = Array.from({ length: 80 }, (_, i) => ring(v0 + (i + 0.5) * (v1 - v0) / 80)), m = Math.max(...rs);
  const t = ring(v1 - 2) / m, b = ring(v0 + 2) / m, q = 1e6 * rs.reduce((a, x) => a + x) / 80;
  check(Math.abs(t - top) < 0.05 && Math.abs(b - bot) < 0.12 && Math.abs(q / mean - 1) < 0.12, `Ø ${d} × ${h}, ${k} Teelicht(er): oben ${pct(t)} (Simulation ${pct(top)}), unten ${pct(b)} (${pct(bot)}), im Mittel ${(q / mean).toFixed(2)}-fach`);
}
{
  const neu = field(lampe({ height: 134, repeats: 3 })), alt = field(normalize({ shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 160 })), offen = field(lampe({ height: 134, repeats: 3, topRing: false }));
  check(neu.top > 2.5 * alt.top && neu.top > 1.7 * offen.top && neu.lid > 0 && !alt.lid, `oben ${pct(neu.top)} statt ${pct(alt.top)} (bis 3.9), ohne Deckel ${pct(offen.top)}`);
  const hoch = lampe({ height: 160, repeats: 3 }), w = buildModel(hoch, gray(), MF, { res: 1.5 }).warnings.filter((x) => /Lampe mit 16 cm hoch/.test(x));
  check(w.length === 1 && /13,5 cm/.test(w[0]) && !buildModel(lampe({ height: 135 }), gray(), MF, { res: 1.5 }).warnings.length, `Hinweis bei zu hohen Lampen: ${w[0]}`);
}

// ---------------------------------------------------------------- 3. Teile: geschlossen, passen, Teelicht hat Platz
for (const c of [{ diameter: 80, height: 50 }, { diameter: 80, height: 107, repeats: 3 }, { diameter: 100, height: 102, repeats: 2 }, { diameter: 100, height: 134, repeats: 3, seamBar: true }, { diameter: 120, height: 162, repeats: 4, lights: 3 },
  { diameter: 120, height: 162, repeats: 3, lights: 2, podest: 20 }, { diameter: 150, height: 200, repeats: 3, lights: 4 }, { diameter: 53, height: 70, repeats: 2 }, { diameter: 90, height: 100, frameT: 5, clearance: 0.3, slotDepth: 7 }]) {
  const p = lampe({ repeatAuto: false, ...c }), m = buildModel(p, gray(), MF, { res: 0.6 }), bad = [], at = Object.fromEntries(m.parts.map((q) => [q.key, transformMesh(q.mesh, q.assembly)]));
  const tag = `Ø ${p.diameter} × ${p.height}, ${p.repeats}×, ${m.lights.length} Teelicht(er)`;
  for (const q of m.parts) { const ck = checkMesh(q.mesh); if (!ck.ok || ck.degenerate) bad.push(`${q.name} offen`); if (Math.abs(bbox(q.mesh.pos)[2]) > 1e-4) bad.push(`${q.name} liegt nicht auf`); }
  const [bild, sockel, deckel] = ['litho', 'halter', 'deckel'].map((k) => fromMesh(MF, at[k]));
  if (bild.intersect(deckel).volume() > 0.01 || bild.intersect(sockel).volume() > 0.01 || deckel.intersect(sockel).volume() > 0) bad.push('Teile stecken ineinander');
  const spalt = bild.translate([0, 0, -1]).minGap(deckel, 3), hub = bild.translate([0, 0, -0.5]).minGap(deckel, 3);
  if (Math.abs(spalt - p.clearance / 2) > 0.03) bad.push(`Spalt am Deckel ${spalt.toFixed(3)} mm`);
  if (Math.abs(bbox(at.litho.pos)[5] - (bbox(at.deckel.pos)[5] - LID.plate)) > 1e-3 || hub > 0.51) bad.push('Deckel liegt nicht auf');
  // Hohes LED-Teelicht (Ø 38 mm, mit Flamme 48 mm) stößt nicht an den Deckel
  for (const l of lightPlan(p, layout(p)).lights) {
    const t = MF.Manifold.cylinder(TEALIGHT.body, 19, 19, 48).add(MF.Manifold.cylinder(48, 6, 6, 32)).translate([l.foot[0], l.foot[1], l.foot[2] + 0.05]);
    if (t.intersect(deckel).volume() > 0 || t.intersect(bild).volume() > 0) bad.push('Teelicht stößt an');
  }
  // Deckel: kein Überhang über 45° in Drucklage
  const { pos, idx } = m.parts.find((q) => q.key === 'deckel').mesh;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, e = idx[t + 2] * 3; if (Math.max(pos[a + 2], pos[b + 2], pos[e + 2]) < 0.1) continue;
    const u = [0, 1, 2].map((i) => pos[b + i] - pos[a + i]), v = [0, 1, 2].map((i) => pos[e + i] - pos[a + i]), nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], r = Math.hypot(nx, ny, nz);
    if (r > 1e-9 && -nz / r > Math.sin(46 * Math.PI / 180)) { bad.push('Deckel mit Überhang'); break; }
  }
  // Platten: Bild, Sockel in Farbe, Deckel weiß und voll
  const pl = platesOf(m), d = pl.find((q) => q.objects[0].name === 'Deckel');
  if (pl.length !== 3 || !d || d.objects.length !== 1 || d.objects[0].parts[0].filament !== 1 || JSON.stringify(d.objects[0].settings) !== JSON.stringify(HOLDER_SOLID)) bad.push('Platte des Deckels');
  const s = pl.find((q) => q.objects[0].name === 'Lampensockel');
  if (!s || s.objects[0].parts[0].filament !== 2 || JSON.stringify(s.objects[0].settings) !== JSON.stringify(HOLDER_SETTINGS)) bad.push('Platte des Sockels');
  if (filamentsOf(m, pl).length !== 2) bad.push('Filamente');
  if (m.info.holders.some((h) => h.size[0] > BED - 4)) bad.push('passt nicht auf die Platte');
  check(!bad.length, `${tag}: Teile geschlossen, Deckel liegt auf (Spalt ${spalt.toFixed(2)} mm), Teelicht hat Platz, drei Platten${bad.length ? ' – ' + bad.join(', ') : ''}`);
}
check(Math.abs(LID.plate / 0.2 - Number(HOLDER_SOLID.top_shell_layers) - Number(HOLDER_SOLID.bottom_shell_layers)) < 1e-9, 'Deckelplatte besteht nur aus vollen Schichten');

// ---------------------------------------------------------------- 4. Vorn steht die Mitte eines Bildes, die Drucknaht liegt zwischen zwei Bildern
for (const k of [1, 2, 3, 4]) {
  const p = lampe({ repeatAuto: false, repeats: k, height: 100 }), L = layout(p), [u0, u1] = L.imageRect, W = u1 - u0;
  let best = 9; for (let i = 0; i < k; i++) { const [x, y] = L.toWorld(u0 + (i + 0.5) * W / k, 50, 0); best = Math.min(best, Math.abs(Math.atan2(x, -y))); }
  const m = buildModel(p, gray(), MF, { res: 1 }), a = transformMesh({ pos: Float32Array.from([...(() => { const t = Math.PI; return [L.geo.R * Math.sin(t), -L.geo.R * Math.cos(t), 20]; })()]), idx: new Uint32Array(0) }, m.parts[0].assembly).pos, w = L.toWorld(0, 20, 0);
  check(best < 1e-9 && Math.hypot(a[0] - w[0], a[1] - w[1]) < 1e-4, `${k}× ringsum: vorn die Mitte eines Bildes, Zusammenbau und Lichtrechnung gleich gedreht (${L.turn}°)`);
}
{
  const p = lampe({ diameter: 120, height: 162, repeats: 3, repeatAuto: false, lights: 3 }), L = layout(p), l = lightPlan(p, L).lights, f = field(p), [u0, u1, v0, v1] = L.imageRect, W = (u1 - u0) / 3, z = v0 + 20;
  check(l.some((q) => Math.abs(q.flame[0]) < 1e-9 && q.flame[1] < 0) && f.at(u0 + 1.5 * W, z) > 1.2 * f.at(u0 + W, z), 'drei Teelichter stehen hinter den Bildmitten, nicht hinter den Nähten');
}

// ---------------------------------------------------------------- 5. Ältere Aufträge und Zwischenspeicher
{
  const alt = normalize({ shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 160, repeats: 2, lights: 2 }), m = buildModel(alt, gray(), MF, { res: 1 });
  check(!alt.lid && !alt.repeatAuto && alt.height === 160 && m.parts.map((q) => q.key).join() === 'litho,halter,ring' && !m.layout.turn && !lightPlan(alt, m.layout).room, 'fehlende Felder heißen „wie bisher“: offener Kopfring, Höhe und Zahl bleiben');
  const cache = new Map(), teile = (o) => buildModel(lampe({ height: 100, ...o }), gray(), MF, { res: 1.5, holderCache: cache }).parts.map((q) => q.name).join();
  check(teile({}) === 'Lithophanie,Lampensockel,Deckel' && teile({ lid: false }) === 'Lithophanie,Lampensockel,Kopfring' && teile({ topRing: false }) === 'Lithophanie,Lampensockel' && teile({}) === 'Lithophanie,Lampensockel,Deckel' && teile({ holder: 'keine' }) === 'Lithophanie', 'Deckel, Kopfring oder nichts: Der Zwischenspeicher verwechselt sie nicht');
}

// ---------------------------------------------------------------- 6. Vorschau und Anleitung
{
  const m = buildModel(lampe({ height: 134, repeats: 3 }), gray(), MF, { res: 1 }), o = { source: 'tealight' }, g = lidGlow(m, o), img = transmissionImage(m, { ...o, maxPx: 300 });
  check(g[0] > g[1] && g[1] > g[2] && g[0] > 0.03 && g[0] < 0.6 && lidGlow(m, { source: 'uniform' }).every((v) => v === 0) && img.w > 0, `Deckel schimmert warm (${g.map((v) => v.toFixed(2)).join(' / ')})`);
  const t = orderReadme(m, []);
  check(/Foto 3× ringsum/.test(t) && /96,3 × 128 mm/.test(t) && /weißer Deckel/.test(t) && /Platte 3 – Deckel\*\* in demselben weißen PLA/.test(t) && /Deckel liegt nur lose auf/.test(t) && !/Kopfring/.test(t), 'Anleitung im Auftragsordner nennt Bilder ringsum, Deckel und Platte 3');
}
console.log(fails ? `\n${fails} von ${n} Prüfungen mit Fehlern` : `\nalle ${n} Prüfungen bestanden`);
process.exit(fails ? 1 : 0);
