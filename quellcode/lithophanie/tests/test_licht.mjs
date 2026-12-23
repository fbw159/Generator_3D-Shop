// Licht: gemeinsame Rechnung (core/light.js), Teelicht auf der Säule (holders.js), Lichtausgleich über die Dicke, Hinweis bei
// hohen Bildern und Vorschau (ui/transmission.js).
//   node lithophanie/tests/test_licht.mjs            prüfen
//   node lithophanie/tests/test_licht.mjs --table    zusätzlich Tabelle: Licht oben und in der dunkelsten Ecke, alt gegen neu
import Module from 'manifold-3d';
import { normalize, layout, buildModel, lightPlan, lightOptions, forNewPhoto, forTestImage, TALL_LIGHT, BED } from '../src/core/model.js';
import { TEALIGHT, LIGHT, directLight, flameSeen, lightField, lightCompensation } from '../src/core/light.js';
import { fromMesh, tiltedLight, CUP } from '../src/core/holders.js';
import { checkMesh, transformMesh, volume } from '../src/core/meshutil.js';
import { transmissionImage } from '../src/ui/transmission.js';

const TABLE = process.argv.includes('--table');
const MF = await Module();
MF.setup();
let fails = 0, n = 0;
const check = (ok, text) => { n++; if (!ok) fails++; console.log((ok ? 'OK     ' : 'FEHLER ') + text); };
const neu = (c) => normalize(forNewPhoto(normalize(c)));
const alt = (c) => normalize(c);
const gray = (v = 0.5) => ({ w: 64, h: 80, data: new Float32Array(64 * 80).fill(v) });
const field = (p) => { const L = layout(p), plan = lightPlan(p, L); return lightField(L, plan.lights, plan.lift); };
const pct = (v) => (100 * v).toFixed(0) + ' %';

// ---------------------------------------------------------------- 1. Rechnung
{
  const l = tiltedLight([0, 40, 100], 0), E = (x, z) => directLight(l, [x, 0, z], [0, 1, 0]), soll = (x, z) => 40 / (x * x + 1600 + (z - 100) ** 2) ** 1.5;
  check([[0, 100], [30, 100], [0, 160], [-40, 130]].every(([x, z]) => Math.abs(E(x, z) / soll(x, z) - 1) < 1e-9), 'E = d / (dx² + d² + dz²)^1,5 über der Flamme');
  check(E(0, 40) === 0 && flameSeen(-60, 40) === 0 && flameSeen(20, 5) === 1, 'aufrecht: 60 mm unter der Flamme liegt der Punkt im Schatten des Gehäuses');
  const t = tiltedLight([0, 40, 100], 45);
  check(directLight(t, [0, 0, 40], [0, 1, 0]) > 0.85 * soll(0, 40), '45° geneigt: derselbe Punkt bekommt fast das ganze Licht');
  check(directLight(l, [0, 0, 100], [0, -1, 0]) === 0, 'von hinten kommt kein Licht durch die Fläche');
}

// ---------------------------------------------------------------- 2. Größen der Kundenversion, dazu hohe Bilder
const groessen = [];
for (const [w, r] of [[100, 'S'], [130, 'M'], [170, 'L']]) for (const a of [4 / 3, 1, 3 / 4]) groessen.push({ shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: w, height: Math.min(230, Math.round((w - 6) / a + 6)) });
for (const w of [120, 160, 200]) for (const a of [4 / 3, 1, 3 / 4]) groessen.push({ shape: 'bogen', holder: 'bogenfuss_licht', width: w, height: Math.min(230, Math.round((w - 6) / a + 6)) });
for (const c of groessen) {
  const a = field(alt(c)), b = field(neu(c)), tag = `${c.shape} ${c.width} × ${c.height}`;
  if (TABLE) console.log(`       ${tag.padEnd(18)} oben ${pct(a.top)} -> ${pct(b.top)}, dunkelste Stelle ${pct(a.low)} -> ${pct(b.low)}, Licht im Mittel ${(b.mean / a.mean).toFixed(2)}-fach`);
  if (c.height <= 170) check(b.top >= 0.2, `${tag}: oben ${pct(b.top)} des hellsten Lichts (bisher ${pct(a.top)})`);
  check(b.low > a.low, `${tag}: dunkelste Stelle heller als bisher (${pct(a.low)} -> ${pct(b.low)})`);
}

// ---------------------------------------------------------------- 3. Körper: geschlossen, ohne Stützen, passt, kippt nicht
const faelle = [...groessen.filter((_, i) => i % 2 === 0),
  { shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 130, height: 101 }, { shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 200, height: 154 },
  { shape: 'flach', contour: 'kreis', holder: 'leuchtsockel', width: 110 }, { shape: 'flach', contour: 'oval', holder: 'leuchtsockel', width: 170, height: 200, lights: 3 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 40, height: 30 }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 100, height: 126, lights: 4 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, lightD: 60, tilt: 30 }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, tilt: 0 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 150, flameDist: 90, flameUp: 0.7 }, { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 240, height: 230, lights: 3 },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 200, height: 150, lights: 4 }, { shape: 'bogen', holder: 'bogenfuss_licht', width: 240, height: 120, angle: 200 },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 240, height: 120, angle: 300 }, { shape: 'bogen', holder: 'bogenfuss_licht', width: 150, height: 100, angle: 240 }, { shape: 'bogen', holder: 'bogenfuss_licht', width: 230, height: 90, angle: 30 },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 200, height: 140, angle: 60 }];
for (const c of faelle) {
  const p = normalize({ ...forNewPhoto(normalize(c)), ...c, image: neu(c).image }), m = buildModel(p, gray(), MF, { res: 0.7 }), h = m.parts[1], bad = [];
  const tag = `${c.shape} ${c.contour || ''} ${p.width} × ${p.height}${c.angle ? ` ${c.angle}°` : ''}${c.lights ? ` (${c.lights})` : ''}`;
  const ck = checkMesh(h.mesh);
  if (!ck.ok || ck.degenerate) bad.push(`Netz offen ${ck.open}, entartet ${ck.degenerate}`);
  const lit = fromMesh(MF, transformMesh(m.parts[0].mesh, m.parts[0].assembly)), hold = fromMesh(MF, transformMesh(h.mesh, h.assembly));
  if (hold.decompose().length !== 1) bad.push('Sockel zerfällt in Teile');
  if (lit.intersect(hold).volume() > 0.01) bad.push('Lithophanie stößt an');
  // Überhang der Halterung höchstens 45° (ohne die Auflage auf dem Bett)
  const { pos, idx } = h.mesh;
  let over = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, e = idx[t + 2] * 3;
    if (Math.max(pos[a + 2], pos[b + 2], pos[e + 2]) < 0.3) continue;
    const u = [0, 1, 2].map((i) => pos[b + i] - pos[a + i]), v = [0, 1, 2].map((i) => pos[e + i] - pos[a + i]);
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], ar = Math.hypot(nx, ny, nz);
    if (ar > 1e-9 && -nz / ar > Math.sin(46.5 * Math.PI / 180)) over += ar / 2;
  }
  if (over > 1) bad.push(`${over.toFixed(1)} mm² Überhang über 45°`);
  // Teelicht (Ø 40 mm oder 1 mm kleiner als die Schale) sitzt frei in der Schale und berührt weder Bild noch Nachbarn
  const plan = lightPlan(p, layout(p)), rB = Math.min(20, p.lightD / 2 - 0.5), bodies = plan.lights.map((l) => {
    const cyl = MF.Manifold.cylinder(TEALIGHT.body, rB, rB, 64, false), deg = l.tilt;
    return cyl.rotate([deg, 0, 0]).translate(l.foot.map((v, i) => v + 0.05 * l.axis[i]));
  });
  if (bodies.length !== m.lights.length || !bodies.length) bad.push(`${m.lights.length} Teelichter`);
  for (const b of bodies) { if (b.intersect(lit).volume() > 0.01) bad.push('Teelicht berührt das Bild'); if (b.intersect(hold).volume() > 0.01) bad.push('Teelicht steckt im Sockel'); }
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) if (bodies[i].intersect(bodies[j]).volume() > 0.01) bad.push('Teelichter berühren sich');
  // Schale hält: Boden mindestens 2 mm über dem Tisch, Gehäuse schaut mindestens 8 mm heraus (zum Greifen)
  if (plan.lights.some((l) => l.foot[2] - p.lightD / 2 * Math.hypot(l.axis[0], l.axis[1]) < 1.99)) bad.push('Schale zu tief');
  if (TEALIGHT.body - CUP.depth < 8) bad.push('Teelicht lässt sich nicht greifen');
  const s = h.info.size;
  if (s[0] > BED - 4 || s[1] > BED - 4) bad.push(`Sockel ${s.map((v) => v.toFixed(0)).join(' × ')} passt nicht auf die Platte`);
  // Kippen: Schwerpunkt von Bild (massiv), Sockel (etwa 35 % gefüllt) und Teelichtern (je 12 g) gegen die Kanten der Standfläche
  const cm = (mesh, k, lift) => { let vx = 0, vy = 0, vz = 0, V = 0; const q = mesh.pos, x = mesh.idx; for (let t = 0; t < x.length; t += 3) { const A = x[t] * 3, B = x[t + 1] * 3, C = x[t + 2] * 3; const d = (q[A] * (q[B + 1] * q[C + 2] - q[B + 2] * q[C + 1]) - q[A + 1] * (q[B] * q[C + 2] - q[B + 2] * q[C]) + q[A + 2] * (q[B] * q[C + 1] - q[B + 1] * q[C])) / 6; V += d; vx += d * (q[A] + q[B] + q[C]) / 4; vy += d * (q[A + 1] + q[B + 1] + q[C + 1]) / 4; vz += d * (q[A + 2] + q[B + 2] + q[C + 2]) / 4; } return [vx / V, vy / V, vz / V + lift, V * k]; };
  const ms = [cm(m.parts[0].mesh, 1.24e-3, m.parts[0].assembly[14]), cm(h.mesh, 0.35 * 1.32e-3, 0), ...plan.lights.map((l) => [l.foot[0], l.foot[1], l.foot[2] + 8, 12])];
  const G = ms.reduce((a, q) => a + q[3], 0), C = [0, 1, 2].map((i) => ms.reduce((a, q) => a + q[i] * q[3], 0) / G);
  const fuss = []; for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] < 0.45) fuss.push([pos[i], pos[i + 1]]);
  const hull = MF.CrossSection.hull(fuss).toPolygons()[0];
  let kipp = 90;
  for (let i = 0; i < hull.length; i++) { const [x0, y0] = hull[i], [x1, y1] = hull[(i + 1) % hull.length], len = Math.hypot(x1 - x0, y1 - y0); if (len < 0.5) continue; const d = ((x1 - x0) * (C[1] - y0) - (y1 - y0) * (C[0] - x0)) / len; kipp = Math.min(kipp, Math.atan2(d, C[2]) * 180 / Math.PI); }
  if (kipp < 12) bad.push(`kippt schon bei ${kipp.toFixed(0)}°`);
  check(!bad.length, `${tag}: Sockel ${s.map((v) => v.toFixed(0)).join(' × ')} mm, ${m.lights.length} Teelicht(er), kippt ab ${kipp.toFixed(0)}°${bad.length ? ' – ' + bad.join(', ') : ''}`);
}

// ---------------------------------------------------------------- 4. Auswahl der Anzahl stimmt mit dem Bau überein
{
  let bad = 0, k = 0;
  for (let count = 1; count <= 4; count++) for (const c of [...groessen, { shape: 'bogen', holder: 'bogenfuss_licht', width: 240, height: 100, angle: 200 }, { shape: 'bogen', holder: 'bogenfuss_licht', width: 60, height: 50, angle: 240 }]) {
    const p = normalize({ ...neu(c), lights: count }), opt = lightOptions(p), plan = lightPlan(p, layout(p));
    k++;
    if (opt.ok[count] !== (plan.lights.length === count) || (plan.lights.length < count && !plan.note && !plan.reason)) { bad++; console.log('       ', JSON.stringify(c), count, plan.lights.length, opt.ok[count]); }
  }
  check(!bad, `Auswahl 1 bis 4 passt zum Bau (${k} Fälle)`);
}

// ---------------------------------------------------------------- 5. Lichtausgleich
{
  const c = { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 157 }, p = neu(c), L = layout(p), plan = lightPlan(p, L), f = lightField(L, plan.lights, plan.lift), comp = lightCompensation(f, 0.5);
  const [u0, u1, v0, v1] = L.imageRect, mid = comp(0, (v0 + v1) / 2), ecke = comp(u0 + 1, v1 - 1);
  check(mid > 0.1 && ecke < -0.1 && Math.abs(comp(0, (v0 + v1) / 2) - 0.5 * Math.log(f.at(0, (v0 + v1) / 2) / f.ref) / LIGHT.absorb) < 1e-12, `vor der Flamme ${mid.toFixed(2)} mm dicker, in der Ecke ${(-ecke).toFixed(2)} mm dünner`);
  const a = buildModel({ ...p, lightComp: 0 }, gray(), null, { res: 0.6 }).info.thick.mean, b = buildModel(p, gray(), null, { res: 0.6 }).info.thick.mean;
  check(Math.abs(a - b) < 0.05, `mittlere Dicke bleibt (${a.toFixed(2)} und ${b.toFixed(2)} mm)`);
  let lo = 9, hi = 0;
  for (const v of [0, 1]) { const m = buildModel(p, gray(v), null, { res: 0.6 }); for (let z = v0 + 2; z < v1 - 2; z += 3) for (let x = u0 + 2; x < u1 - 2; x += 3) { const t = m.thickness(x, z); lo = Math.min(lo, t); hi = Math.max(hi, t); } }
  check(lo >= p.tMin - 1e-6 && hi <= p.tMax + 1e-6, `Dicke bleibt zwischen ${lo.toFixed(2)} und ${hi.toFixed(2)} mm`);
  const fuss = buildModel(neu({ ...c, holder: 'standfuss' }), gray(), null, { res: 0.6 }), ohne = buildModel({ ...neu({ ...c, holder: 'standfuss' }), lightComp: 0 }, gray(), null, { res: 0.6 });
  check(fuss.thickness(0, 60) === ohne.thickness(0, 60) && !fuss.field, 'ohne Teelicht kein Ausgleich');
  const test = normalize(forTestImage(p)), t = buildModel(test, gray(), null, { res: 0.6 });
  check(test.lightComp === 0 && Math.abs(t.thickness(0, 60) - 1.9) < 1e-5, 'Testbild ohne Ausgleich');
  check(normalize(c).lightComp === 0 && normalize(c).stand === 'mulde', 'fehlende Felder heißen „wie bisher“');
}

// ---------------------------------------------------------------- 6. Zwischenspeicher der Halterungen kennt die neuen Werte
{
  const cache = new Map(), c = { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 120 }, v = (o) => volume(buildModel(normalize({ ...neu(c), ...o }), gray(), MF, { res: 1.5, holderCache: cache }).parts[1].mesh);
  const w = [v({}), v({ stand: 'mulde' }), v({ flameUp: 0.7 }), v({ flameDist: 60 }), v({ tilt: 20 }), v({ flameBack: 0.55 }), v({})];
  check(new Set(w.map((x) => x.toFixed(1))).size === 6 && w[0] === w[6], 'jede Einstellung der Säule baut eine eigene Halterung');
}

// ---------------------------------------------------------------- 7. Hinweis bei hohen Bildern
{
  const w = (h, o = {}) => buildModel(normalize({ ...neu({ shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: h }), ...o }), gray(), MF, { res: 1.5 }).warnings.filter((x) => /Teelichter ist das hoch/.test(x));
  check(!w(TALL_LIGHT).length && w(TALL_LIGHT + 5).length === 1 && /Bilderrahmen|kleinere Größe/.test(w(200)[0]) && !w(200, { holder: 'standfuss' }).length, `Hinweis erst über ${TALL_LIGHT} mm Höhe: ${w(200)[0]}`);
}

// ---------------------------------------------------------------- 8. Vorschau: alt oben fast schwarz, neu gleichmäßig
{
  const c = { shape: 'flach', contour: 'rundbogen', holder: 'leuchtsockel', width: 120, height: 157 };
  const hell = (p, v) => { const m = buildModel(p, gray(), MF, { res: 1 }), img = transmissionImage(m, { source: 'tealight', maxPx: 300 }), [, , a, b] = m.layout.imageRect, y = Math.round((a + v * (b - a)) / m.layout.totalH * img.h); return img.data[(y * img.w + (img.w >> 1)) * 4]; };
  const o = [0.12, 0.5, 0.96].map((v) => hell(alt(c), v)), u = [0.12, 0.5, 0.96].map((v) => hell(neu(c), v));
  check(o[2] < 60 && o[2] < 0.25 * o[0], `alter Sockel: unten ${o[0]}, Mitte ${o[1]}, oben ${o[2]} von 255 – oben fast schwarz`);
  check(Math.min(...u) > 0.6 * Math.max(...u) && Math.min(...u) > 90, `Säule: unten ${u[0]}, Mitte ${u[1]}, oben ${u[2]} – gleichmäßig`);
  const weit = hell(normalize({ ...neu(c), flameDist: 110 }), 0.5);
  check(weit < 0.75 * u[1], `weiter weg wird es auch in der Vorschau dunkler (${u[1]} -> ${weit}): fester Bezug statt hellster Stelle`);
}
console.log(fails ? `\n${fails} von ${n} Prüfungen mit Fehlern` : `\nalle ${n} Prüfungen bestanden`);
process.exit(fails ? 1 : 0);
