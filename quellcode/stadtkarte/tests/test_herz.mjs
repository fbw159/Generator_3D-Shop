// Stadtkarte in Herzform (seit 3.13): Umriss, Rahmen, Schrift, Ständer, Aufhängung, Platte.
//   A. Umriss: Maße wie shapeDims, Rahmen überall gleich breit, Flanken in jeder Größe gleich steil
//   B. Schrift: gleich groß und gleich hoch auf beiden Bögen, im Rahmen, frei von der Kerbe; lange Texte; nur ein Text
//   C. Zweiter Text von selbst (applyCoords): Koordinaten, bis jemand etwas einträgt; alte Stände
//   D. Ganze Karten (künstliche Stadt): Größen der Kundenversion, Gelände, Bilderrahmen, ohne Rahmen, sehr klein –
//      Prüfbericht ohne Fehler, zwei Schlüssellöcher über dem Schwerpunkt, Reinigungsturm neben der Spitze
//   E. Ständer an den Netzen der Projektdatei: Nutbreite, Wandhöhen, das Herz liegt mit beiden Flanken auf, die Spitze
//      hängt frei, keine Überschneidung (mittig, an jeder Wand), 3D-Ansicht genauso
//   F. Kippreserve nach hinten, vorn und zur Seite, auch ganz zurückgelehnt, in jeder Größe
//   G. Häuser und Wahrzeichen, deren Ecken alle auf der Karte liegen, ragen nicht durch die Kerbe in den Rahmen
// Aufruf: node stadtkarte/tests/test_herz.mjs
import fs from 'node:fs';
import path from 'node:path';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry, withDefaults, applyCoords } from '../src/core/model.js';
import { makeReport } from '../src/core/export.js';
import { meshCheck, BED } from '../src/core/checks.js';
import { HEART, HEART_STAND, HEART_TEXT, FOOT, heartGeom, heartPoints, heartStand, heartTextFit, inHeart, outline, inset, shapeDims, standPose } from '../src/core/shapes.js';
import * as G from '../src/core/geo.js';
import { synthDem } from './synth_dem.mjs';

await setup();
const osm = parseOverpass(fs.readFileSync(path.join(TESTS, 'fixtures/synth_rostock.json'), 'utf8'));
let fails = 0, checks = 0;
const ok = (cond, text) => { checks++; if (!cond) { fails++; console.log('FEHLER ' + text); } else console.log('OK     ' + text); };
const r = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const deg = 180 / Math.PI;
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const toRing = (p, P) => Math.min(...P.map((a, i) => segDist(p, a, P[(i + 1) % P.length])));

// ---------------------------------------------------------------- A. Umriss
console.log('A. Umriss');
for (const w of [60, 150, 180, 230]) {
  const O = heartPoints(w), xs = O.map((q) => q[0]), ys = O.map((q) => q[1]), d = shapeDims('heart', w, 0, 14), I = heartPoints(w, 14);
  ok(Math.abs(Math.max(...xs) - w / 2) < 0.01 && Math.abs(Math.min(...xs) + w / 2) < 0.01 && Math.abs(Math.max(...ys) - d.outerH / 2) < 0.02 && Math.abs(Math.min(...ys) + d.outerH / 2) < 0.02,
    `${w} mm: ${r(d.outerW, 1)} × ${r(d.outerH, 1)} mm, Umrisskasten um die Mitte`);
  const breit = I.map((q) => toRing(q, O));
  ok(Math.min(...breit) > 13.98 && Math.max(...breit) < 14.02, `${w} mm: Rahmen überall 14 mm breit (${r(Math.min(...breit), 3)} bis ${r(Math.max(...breit), 3)} mm)`);
  // Clipper versetzt den Umriss auf wenige µm genauso (daraus entstehen Rahmen und Karte)
  const cs = inset(outline('heart', w, 0), 14), an = G.poly2([I]), diff = G.diff2(cs, an).area() + G.diff2(an, cs).area();
  ok(diff < 0.02 * w, `${w} mm: Öffnung im Modell wie berechnet (${r(diff, 2)} mm² Unterschied)`);
}
{
  const steil = [60, 100, 150, 230].map((w) => { const g = heartGeom(w), P = heartPoints(w); const a = P.findIndex((q) => Math.abs(q[0] - (g.a + g.R * Math.cos(g.phi))) < 1e-6 && q[1] < g.yc); const p = P[a - 1], q = P[a]; return Math.atan2(q[0] - p[0], q[1] - p[1]) * deg; });
  ok(steil.every((v) => Math.abs(v - HEART.tip / 2) < 1e-6), `Flanken in jeder Größe ${HEART.tip / 2}° zur Mitte (${steil.map((v) => r(v, 3)).join(' / ')})`);
  ok(inHeart(200, 0, 0, 0) && !inHeart(200, 0, 0, 80) && !inHeart(200, 0, 60, -60) && inHeart(200, 14, 44, 40) && !inHeart(200, 14, 90, 36), 'Punkt im Herz: Mitte und Bogen ja, Kerbe, Rahmen und neben der Spitze nein');
}

// ---------------------------------------------------------------- B. Schrift
console.log('\nB. Schrift');
const flach = { terrain: { enabled: false } };
const build = (extra, dem = false) => {
  const full = { name: 'Test', shape: 'heart', width: 200, ...(dem ? {} : flach), ...extra };
  return buildModel(osm, full, () => {}, dem ? { dem: synthDem(planGeometry(full).bbox) } : {});
};
{
  const cases = [
    ['kurz', 200, 'ROSTOCK', "54°05'N 12°08'O", 'fira-xb'], ['Namen und Datum', 150, 'ANNA & BEN', '12.06.2026', 'archivo'], ['Pacifico', 180, 'Anna & Ben', 'seit 2019', 'pacifico'],
    ['genaue Koordinaten', 150, 'WARNEMÜNDE', '54°05\'19"N 12°08\'26"O', 'fira-xb'], ['langer Text', 200, 'Anna & Ben', 'Unser erstes gemeinsames Zuhause seit 2019', 'fira-xb'],
  ];
  for (const [label, w, top, bottom, font] of cases) {
    const res = build({ width: w, text: { top, bottom, font } }), g = heartGeom(w), t = res.meta.text;
    const T = res.assembled.find((q) => q.key === 'text').mesh, cs = G.track(T.project());
    const O = outline('heart', w, 0), I = inset(O, 14), band = G.diff2(G.offset2(O, -1.05), G.offset2(I, 1.05));
    const aus = G.diff2(cs, band).area();
    const L = G.inter2(cs, G.rect2(w, 400, -w / 2, 0)), R = G.inter2(cs, G.rect2(w, 400, w / 2, 0));
    // Mitte der Schrift auf dem Bogen: links und rechts gespiegelt
    const winkel = (q, sg) => { const l = q.toPolygons().flat().map(([x, y]) => Math.atan2(y - g.yc, sg * x - g.a) * deg); return (Math.min(...l) + Math.max(...l)) / 2; };
    // Abstand zur Kerbe: größter Winkel der Schrift auf dem Bogen, bis zum Übergang in die Kerbe
    const frei = g.th * deg - Math.max(...cs.toPolygons().flat().map(([x, y]) => Math.atan2(y - g.yc, Math.abs(x) - g.a) * deg));
    const wl = winkel(L, -1), wr = winkel(R, 1), ratio = Math.min(t.top, t.bottom) / Math.max(t.top, t.bottom);
    ok(aus < 0.02 && frei > HEART_TEXT.gap - 1.5 && Math.abs(wl - wr) < 3 && (ratio > 0.999 || Math.abs(ratio - HEART_TEXT.ratio) < 0.01) && t.top >= 3.5 && !res.warnings.some((q) => /Text/.test(q)),
      `${label}, ${w} mm: ${r(t.top, 1)} und ${r(t.bottom, 1)} mm hoch, Mitte bei ${r(wl, 0)}° und ${r(wr, 0)}°, im Rahmen, ${r(frei, 0)}° bis zur Kerbe${aus >= 0.02 ? ` – ${r(aus, 2)} mm² außerhalb` : ''}`);
    G.freeAll();
  }
  const eins = build({ text: { top: 'ROSTOCK', bottom: '' } });
  ok(eins.meta.text.top > 7 && eins.meta.text.bottom == null && !eins.warnings.length, 'nur ein Text: links, ohne Hinweis');
  const kein = build({ text: { top: '', bottom: '' } });
  ok(!kein.assembled.some((q) => q.key === 'text') && !kein.warnings.length, 'ohne Text: Rahmen ohne Schrift');
  const zeichen = build({ text: { top: 'Tōkyō 東京', bottom: '2026' } });
  ok(zeichen.warnings.filter((q) => /Zeichen fehlen/.test(q)).length === 1 && zeichen.meta.text.top > 5, `fehlende Zeichen: ein Hinweis („${(zeichen.warnings[0] || '').slice(0, 70)}…“)`);
  const gross = build({ text: { top: 'A', bottom: 'B', cap: 5 } });
  ok(gross.meta.text.top === 5 && gross.meta.text.bottom === 5, 'Größte Versalhöhe 5 mm wird eingehalten');
  G.freeAll();
  // Rechenregel ohne Geometrie: gleich groß, solange der Unterschied klein ist
  const f = heartTextFit(200, 14, [{ k: 6, c: 2 }, { k: 16, c: 6 }], 7.3), q = heartTextFit(200, 14, [{ k: 6, c: 2 }, { k: 40, c: 12 }], 7.3);
  ok(f.cap[0] === f.cap[1] && Math.abs(q.cap[1] / q.cap[0] - HEART_TEXT.ratio) < 1e-9, `gleich groß (${r(f.cap[0], 1)} mm) bzw. bei sehr langem Text höchstens ein Viertel kleiner (${r(q.cap[0], 1)} und ${r(q.cap[1], 1)} mm)`);
}

// ---------------------------------------------------------------- C. Zweiter Text von selbst
console.log('\nC. Koordinaten von selbst');
{
  const p = withDefaults({ shape: 'heart', center: { lat: 54.0887, lon: 12.1405 } });
  ok(applyCoords(p) && p.text.bottom === "54°05'N 12°08'O" && !applyCoords(p), `rechts stehen die Koordinaten der Kartenmitte (${p.text.bottom})`);
  p.marker = { ...p.marker, enabled: true, lat: 54.0921, lon: 12.1352 };
  applyCoords(p);
  ok(p.text.bottom === "54°06'N 12°08'O", `eigener Ort der Markierung (${p.text.bottom})`);
  p.center = { lat: 54.18, lon: 12.09 }; applyCoords(p);
  ok(p.text.bottom === "54°11'N 12°05'O", `Karte woanders, Markierung nicht mehr darauf: Es zählt die Kartenmitte (${p.text.bottom})`);
  Object.assign(p, { center: { lat: 53.9999, lon: -0.0001 }, marker: { ...p.marker, lat: null, lon: null } }); applyCoords(p);
  ok(p.text.bottom === "54°00'N 0°00'W", `gerundet ohne „60 Minuten“ (${p.text.bottom})`);
  p.shape = 'square'; applyCoords(p);
  ok(p.text.bottom === '', 'andere Form: unten steht nichts von selbst');
  Object.assign(p.text, { bottom: 'Seit 2019', bottomManual: true }); p.shape = 'heart';
  ok(!applyCoords(p) && p.text.bottom === 'Seit 2019', 'eigener Text bleibt');
  const alt = withDefaults({ shape: 'circle', text: { top: 'ROSTOCK', bottom: 'Seit 2019' } }), leer = withDefaults({ shape: 'circle', text: { top: 'ROSTOCK', bottom: '' } });
  ok(alt.text.bottomManual === true && leer.text.bottomManual === false, 'Aufträge bis 3.12: Text unten gilt als von Hand eingetragen, ein leeres Feld nicht');
  const ohne = withDefaults({ shape: 'heart', text: { top: '', bottom: '' } });
  ok(!applyCoords(ohne) && ohne.text.bottom === '', 'ohne Text links bleibt auch rechts frei');
}

// ---------------------------------------------------------------- D bis F. Ganze Karten und Ständer
const lage = (mesh, M) => G.track(mesh.warp((v) => { const x = v[0], y = v[1], z = v[2] * G.ZU; v[0] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[2] = (M[2] * x + M[6] * y + M[10] * z + M[14]) / G.ZU; }));
const CASES = [
  ['Klein 15 cm', { width: 150, groundWidth: 1000 }, true], ['Mittel 18 cm', { width: 180, groundWidth: 1200 }, false], ['Groß 23 cm mit Gelände', { width: 230, groundWidth: 1800, marker: { enabled: true, kind: 'pin' } }, true],
  ['20 cm, Bilderrahmen', { width: 200, frame: { mode: 'separate' }, groundWidth: 1500 }, false], ['23,6 cm, Rahmen 20 mm', { width: 236, frame: { width: 20 }, groundWidth: 1500 }, true],
  ['10 cm, einfarbiger Rahmen 13 mm', { width: 100, frame: { width: 13 }, groundWidth: 600 }, false],
];
for (const [label, extra, dem] of CASES) {
  console.log(`\nD–F. ${label}`);
  const res = build({ text: { top: 'ANNA & BEN', bottom: '12.06.2026' }, mount: { keyholes: true, feet: true }, ...extra }, dem);
  const rep = makeReport(res), m = res.meta, p = res.params, w = m.dims.outerW, g = heartGeom(w), Zf = m.heights.frame, slotW = m.heights.footSlot, fw = p.frame.width;
  ok(!rep.issues.length && !res.warnings.some((q) => /Reinigungsturm|Schlüssell|passt nicht/.test(q)), `Prüfbericht ohne Fehler${rep.issues.length ? ': ' + rep.issues.join('; ') : ''}`);
  // Schwerpunkt der Karte (in Kartenkoordinaten)
  const parts = res.assembled.map((q) => ({ name: q.name, key: q.key, mesh: q.offset && q.offset[2] ? G.translate3(q.mesh, 0, 0, q.offset[2]) : q.mesh }));
  let V = 0, cy = 0, cz = 0;
  for (const q of parts) {
    const { positions: P, indices: I } = G.meshArrays(q.mesh), at = (k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
    for (let k = 0; k < I.length; k += 3) {
      const A = at(I[k]), B = at(I[k + 1]), C = at(I[k + 2]), v = (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
      V += v; cy += (v * (A[1] + B[1] + C[1])) / 4; cz += (v * (A[2] + B[2] + C[2])) / 4;
    }
  }
  cy /= V; cz /= V;
  if (w >= 150) {
    // Schlüssellöcher: im Netz des Rahmens auf der Rückseite, links und rechts gleich hoch, über dem Schwerpunkt
    const fr = parts.find((q) => q.key === 'frame').mesh, loch = G.diff2(G.diff2(outline('heart', w, 0), G.offset2(inset(outline('heart', w, 0), fw), 0.5)), G.track(G.track(fr.slice(4)))); // Schicht bei 0,8 mm
    const L = loch.toPolygons().filter((q) => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) > 40).map((q) => [Math.min(...q.map((a) => a[1])), q.reduce((s, a) => s + a[0], 0) / q.length]);
    ok(m.keyholes === 2 && L.length === 2 && L[0][1] * L[1][1] < 0 && Math.abs(L[0][0] - L[1][0]) < 0.01 && L[0][0] > cy, `zwei Schlüssellöcher, gleich hoch und über dem Schwerpunkt (${r(L.length ? L[0][0] - cy : 0, 0)} mm darüber)`);
    const pl = res.plates[0], o = pl.objects[0];
    if (pl.primeTower) ok(!pl.tower.narrow && pl.towerGap >= 5 && Math.hypot(o.x - BED / 2, o.y - BED / 2) < 1.01, `Reinigungsturm mit Rippen neben der Spitze, ${pl.towerGap} mm Abstand, Karte in der Plattenmitte`);
  }

  // ---- E. Ständer
  const foot = res.plates[res.plates.length - 1].objects[0].parts[0].mesh, a = G.meshArrays(foot), k = meshCheck(a.positions, a.indices);
  ok(k.bodies === 1 && !k.openEdges && !k.dupEdges && !k.invertedBodies && !k.slivers && res.plates[res.plates.length - 1].name === 'Ständer', 'E. ein Ständer, ein geschlossener Körper');
  ok(Math.abs(slotW - (Zf + FOOT.play)) < 1e-9 && m.standFront === Math.min(HEART_STAND.front, fw - FOOT.gap), `E. Nut ${slotW} mm = Rahmen ${Zf} + ${FOOT.play} mm Spiel, vordere Wand ${m.standFront} mm`);
  // in Nut-Koordinaten: x quer, t entlang der Nutachse ab dem Schnittpunkt der Flanken, s nach hinten
  const b = p.mount.tilt / deg, u = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  const pose = standPose({ shape: 'heart', outerW: w, outerH: m.dims.outerH, frameT: Zf, tilt: p.mount.tilt, footWidth: 0 });
  const slotAt = heartStand({ w, slotW }).slotAt;
  const nut = G.track(foot.warp((v) => { const y = v[1] - slotAt, z = v[2] * G.ZU - FOOT.floor; v[1] = y * u[0] + z * u[1]; v[2] = (y * n[0] + z * n[1]) / G.ZU; }));
  const quer = (x, t) => { // Nutwände an der Stelle (x, t): Lücke um s = 0
    const st = G.track(nut.intersect(G.slab(G.rect2(0.2, 0.2, x, t), -60, 90))), l = [];
    if (st.isEmpty()) return null;
    for (const c of st.decompose()) { const q = G.bbox3(c); l.push([q[2], q[5]]); }
    l.sort((c, d) => c[0] - d[0]);
    for (let i = 0; i + 1 < l.length; i++) if (l[i][1] < 0 && l[i + 1][0] > 0) return l[i + 1][0] - l[i][1];
    return null;
  };
  const nah = [3, 6].flatMap((d) => [-8, 8].map((x) => quer(x, Math.abs(x) / Math.tan(g.phi) + (d - 0.4) / Math.sin(g.phi) * 0.9)));
  ok(nah.every((q) => q != null && Math.abs(q - slotW) < 0.05), `E. Nutbreite im Netz: ${nah.map((q) => (q == null ? '–' : r(q))).join(' / ')} mm`);
  // Aufgestellt wie in der 3D-Ansicht: steht auf dem Tisch, Herz ohne Überschneidung, auch an jede Wand gelehnt
  const bb = G.bbox3(foot);
  ok(Math.abs(bb[2]) < 0.01 && Math.abs(bb[1]) < 0.05 && Math.abs(bb[0] + bb[3]) < 0.01, 'E. Ständer steht auf dem Tisch, Vorderkante bei 0, mittig');
  let worst = 0, wo = '';
  for (const s of [-(FOOT.play / 2 - 0.02), 0, FOOT.play / 2 - 0.02]) {
    const M = pose.map.slice(); M[13] += n[0] * s + u[0] * 0.02; M[14] += n[1] * s + u[1] * 0.02; // 0,02 mm über dem Nutgrund: genau aufliegend rundet das Netz mal hinein
    for (const q of parts) { const v = G.vol3(G.inter3(foot, lage(q.mesh, M))); if (v > worst) { worst = v; wo = `${q.name}, ${r(s)} mm`; } }
  }
  ok(worst < 0.001, `E. Herz im Ständer ohne Überschneidung (mittig und an jeder Wand)${worst >= 0.001 ? `: ${r(worst, 3)} mm³ (${wo})` : ''}`);
  // liegt auf: 0,1 mm tiefer drückt es links und rechts in den Nutgrund, an der Spitze nicht
  const T = pose.map.slice(); T[13] -= u[0] * 0.1; T[14] -= u[1] * 0.1;
  const druck = G.inter3(foot, lage(parts.find((q) => q.key === 'frame').mesh, T)), teil = (x0, x1) => G.vol3(G.inter3(druck, G.slab(G.rect2(x1 - x0, 400, (x0 + x1) / 2, 0), -10, 400)));
  const li = teil(-60, -2), re = teil(2, 60), sp = teil(-0.9, 0.9);
  ok(li > 1 && Math.abs(li / re - 1) < 0.02 && sp < 0.001 && g.lift > 1, `E. liegt links und rechts gleich auf den Flanken, die Spitze hängt ${r(g.lift, 1)} mm frei`);

  // ---- F. Kippen
  const t = cy - g.tipY, s = Zf / 2 - cz, L = bb[4] - 1.6, mitte = [];
  let klein = [Infinity, Infinity, Infinity];
  for (const lean of [b, b + FOOT.play / FOOT.depth]) {
    const y = slotAt + Math.cos(lean) * s + Math.sin(lean) * t, z = FOOT.floor - Math.sin(lean) * s + Math.cos(lean) * t;
    klein = [Math.min(klein[0], Math.atan2(L - y, z) * deg), Math.min(klein[1], Math.atan2(y - 1.6, z) * deg), Math.min(klein[2], Math.atan2(bb[3], z) * deg)];
    mitte.push([y - slotAt, z]);
  }
  // seitlich aus der Nut rollen: um das obere Ende der Auflage auf einer Flanke
  const kontakt = G.inter3(lage(G.slab(G.offset2(outline('heart', w, 0), 0.05), 0.4, Zf - 0.4), pose.map), foot), kb = G.bbox3(kontakt), tk = (kb[5] - FOOT.floor) / u[1], roll = Math.atan2(tk * Math.tan(g.phi), t - tk) * deg;
  ok(klein[0] > 10 && klein[1] > 15 && klein[2] > 14 && roll > 13, `F. Kippreserve: hinten ${r(klein[0], 1)}°, vorn ${r(klein[1], 1)}°, zur Seite ${r(klein[2], 1)}°, aus der Nut ${r(roll, 1)}° (Schwerpunkt ${r((100 * t) / g.H, 0)} % der Höhe, bis ${r(mitte[1][0], 0)} mm hinter der Nut)`);
  G.freeAll();
}
{
  const res = build({ frame: { mode: 'none' }, mount: { keyholes: true, feet: true }, text: { top: 'X', bottom: 'Y' }, marker: { enabled: true, kind: 'star' } }), rep = makeReport(res);
  ok(!rep.issues.length && res.plates.length === 1 && !res.meta.stand && !res.assembled.some((q) => q.key === 'text' || q.key === 'frame'), '\nD. ohne Rahmen: nur die Kartenplatte in Herzform');
  G.freeAll();
}
// Ständer in vielen Kombinationen: immer ein sauberer Körper
{
  let n = 0, bad = 0;
  for (const w of [60, 80, 100, 150, 180, 230, 236]) for (const slotW of [5.3, 7.2, 9.1, 11.6, 13.4]) for (const front of [2, 5, 6]) for (const tilt of [8, 12, 15]) {
    const a = G.meshArrays(G.track(heartStand({ w, slotW, front, tilt }).m.scale([1, 1, 1 / G.ZU]))), k = meshCheck(a.positions, a.indices);
    n++;
    if (k.bodies !== 1 || k.openEdges || k.dupEdges || k.invertedBodies || k.slivers) { bad++; if (bad < 5) console.log('   ', { w, slotW, front, tilt }, JSON.stringify(k)); }
    if (n % 40 === 0) G.freeAll();
  }
  ok(!bad, `E. ${n} Ständer von 60 bis 236 mm, Nut 5,3 bis 13,4 mm, Neigung 8 bis 15°: alle sauber`);
}

// ---------------------------------------------------------------- G. Kerbe
console.log('\nG. Häuser an der Kerbe');
{
  const KX = (Math.PI / 180) * 6371008.8 * Math.cos((54.0887 * Math.PI) / 180), KY = (Math.PI / 180) * 6371008.8, C = { lat: 54.0887, lon: 12.1405 };
  const w = 200, gw = 1000, scale = (w - 28) / gw, g = heartGeom(w), unten = g.notch - g.r - 14; // Unterkante des Rahmens in der Kerbe
  let id = 1;
  const weg = (ring, tags) => ({ type: 'way', id: id++, tags, geometry: [...ring, ring[0]].map(([x, y]) => ({ lat: C.lat + y / scale / KY, lon: C.lon + x / scale / KX })) });
  const kasten = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  // 24 mm langes Haus quer unter der Kerbe: Ecken auf der Karte, die Mitte der Wand liegt 2 mm im Rahmen
  const quer = kasten(-12, unten - 5, 12, unten + 2);
  const innen = quer.every(([x, y]) => inHeart(w, 14.3, x, y));
  for (const [label, tags] of [['Satteldach', { building: 'house', 'roof:shape': 'gabled', height: '14', 'building:levels': '3' }], ['Flachdach', { building: 'yes', height: '20' }], ['Kirche', { building: 'church', height: '30', amenity: 'place_of_worship' }]]) {
    id = 1;
    const o = parseOverpass(JSON.stringify({ version: 0.6, elements: [weg(quer, tags)] }));
    const res = buildModel(o, { name: 'T', shape: 'heart', width: w, groundWidth: gw, center: C, text: { top: 'A', bottom: 'B' }, ...flach }), rep = makeReport(res);
    const h = res.assembled.filter((q) => q.key === 'buildings' || q.key === 'landmark'), fr = res.assembled.find((q) => q.key === 'frame').mesh;
    const drin = h.reduce((v, q) => v + G.vol3(G.inter3(q.mesh, fr)), 0);
    // Haus und Rahmen teilen sich den Kartenrand: Rundung bis wenige hundertstel mm³; ohne die Prüfung der Kerbe wären es über 20 mm³
    ok(innen && h.length > 0 && !rep.issues.length && drin < 0.05, `${label}: alle Ecken auf der Karte, das Haus endet am Rahmen${drin >= 0.05 ? ` – ${r(drin)} mm³ im Rahmen` : ''}${rep.issues.length ? ': ' + rep.issues.join('; ') : ''}`);
    G.freeAll();
  }
}

console.log(`\n${checks} Prüfungen, ${fails} Fehler`);
if (fails) process.exit(1);
