// Passung der Standfüße und des Kreis-Ständers an der fertigen Karte (seit 2.9.3).
// Anlass: Zwei gedruckte Karten passten nicht in ihre Füße (18.12.2026) – die Nut hatte nur 0,3 mm Spiel
// (0,15 mm je Seite, Presspassung), und die vordere Nutwand endete genau an der Rahmeninnenkante.
// Geprüft wird an den Netzen, die in die Projektdatei gehen:
//   A. Nutbreite = Rahmendicke + FOOT.play, an drei Tiefen im Fuß bzw. Ständer gemessen
//   B. hintere Nutwand 14 mm, vordere höchstens Rahmenbreite − FOOT.gap (Kreis mit unterem Text: 6 mm)
//   C. Kartenteile vor dem Rahmen (Häuser, Gelände, Markierung, Schrift) beginnen erst über der vorderen Wand
//   D. Füße bzw. Ständer an die Karte gesetzt (Karte auf dem Nutgrund, mittig und an jeder Wand anliegend;
//      Füße ganz außen und direkt neben dem unteren Text): keine Überschneidung mit einem Kartenteil
//   E. Kippreserve nach hinten mit ganz zurückgelehnter Karte (12° + Spiel)
//   F. 3D-Ansicht (seit 3.0.2): Karte und Füße so, wie standPose sie aufstellt – Füße auf dem Tisch, ganz außen;
//      Karte auf dem Nutgrund (Kreis: mittig im Bogen), Rahmen mittig in der Nut; keine Überschneidung
// Aufruf: node stadtkarte/tests/test_fuesse.mjs
import fs from 'node:fs';
import path from 'node:path';
import { setup, TESTS } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { FOOT, CRADLE_FRONT, standPose } from '../src/core/shapes.js';
import * as G from '../src/core/geo.js';
import { synthDem } from './synth_dem.mjs';

await setup();
const osm = parseOverpass(fs.readFileSync(path.join(TESTS, 'fixtures/synth_rostock.json'), 'utf8'));
let fails = 0, checks = 0;
const ok = (cond, text) => { checks++; if (!cond) { fails++; console.log('FEHLER ' + text); } else console.log('OK     ' + text); };
const r = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

const CASES = [
  ['Quadrat 200 mm', { text: { top: 'ROSTOCK', bottom: '54°05\'19"N 12°08\'26"O' }, marker: { enabled: true, kind: 'heart' }, mount: { feet: true } }],
  ['Quadrat 210 mm mit Gelände (wie Kundenversion)', { width: 210, groundWidth: 1200, text: { top: 'HAMBURG', bottom: 'BERKENBUSCH' }, marker: { enabled: true, kind: 'pin' }, mount: { feet: true }, _dem: true }],
  ['Quadrat 200 mm, Rahmen 10 mm, Häuser bis an den Rand', { frame: { width: 10 }, groundWidth: 900, layers: { bldMax: 20 }, text: { top: 'ROSTOCK' }, mount: { feet: true } }],
  ['Sechseck 200 mm', { shape: 'hex', width: 200, text: { top: 'ROSTOCK', bottom: 'Stadthafen' }, mount: { feet: true } }],
  ['Rechteck 220 × 160 mm, Bilderrahmen', { shape: 'rect', width: 220, height: 160, frame: { mode: 'separate' }, text: { top: 'ROSTOCK – STADTHAFEN' }, mount: { feet: true }, groundWidth: 2200 }],
  ['Kreis 190 mm mit unterem Text', { shape: 'circle', width: 190, text: { top: 'WARNEMÜNDE', bottom: 'Seit 2026 · Hier wohnen wir' }, marker: { enabled: true, kind: 'star' }, mount: { feet: true } }],
  ['Kreis 210 mm mit Gelände, ohne unteren Text', { shape: 'circle', width: 210, text: { top: 'HÜGEL' }, mount: { feet: true }, _dem: true }],
];

for (const [label, pp] of CASES) {
  const { _dem, ...params } = pp;
  const full = { name: 'Test', ...(_dem ? {} : { terrain: { enabled: false } }), ...params };
  const res = buildModel(osm, full, () => {}, _dem ? { dem: synthDem(planGeometry(full).bbox) } : {});
  const p = res.params, m = res.meta;
  const Zf = m.heights.frame, slotW = m.heights.footSlot;
  const fw = p.frame.width, H = m.dims.outerH, Wd = m.dims.outerW;
  const circle = p.shape === 'circle';
  const b = (p.mount.tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  const feet = res.plates.flatMap((pl) => pl.objects.flatMap((o) => o.parts)).filter((q) => q.key === 'foot');
  const parts = res.assembled.map((q) => ({ name: q.name, key: q.key, mesh: q.offset && q.offset[2] ? G.translate3(q.mesh, 0, 0, q.offset[2]) : q.mesh }));
  const bottomText = !!(m.text && m.text.bottom);
  const frontWant = circle && bottomText ? Math.min(CRADLE_FRONT, fw - FOOT.gap) : Math.min(FOOT.depth, fw - FOOT.gap);
  console.log(`\n${label}: Rahmen ${fw} mm breit, ${Zf} mm dick, Nut ${slotW} mm, vordere Wand ${m.standFront} mm`);
  ok(Math.abs(slotW - (Zf + FOOT.play)) < 1e-9, `A. Nutbreite ${slotW} = Rahmendicke ${Zf} + ${FOOT.play} mm Spiel`);
  ok(Math.abs(m.standFront - frontWant) < 1e-9, `B. vordere Wand laut Modell ${m.standFront} mm (erwartet ${r(frontWant)} mm)`);

  // Profil quer zur Nut: Netz in der Mitte seiner Länge schneiden und so drehen, dass die Nutachse senkrecht steht
  // (Fuß: Profil liegt in x/y, Breite in z; Ständer: Profil in y/z, Länge in x)
  const fm = feet[0].mesh;
  let prof;
  if (circle) {
    // Ständer: Länge in x, Profil in (y, z): Achsen tauschen (x, y, z) -> (y, z in mm, x), Schnitt bei x = 0
    const rot = G.track(fm.warp((v) => { const x = v[0]; v[0] = v[1]; v[1] = v[2] * G.ZU; v[2] = x; }));
    prof = G.track(rot.slice(0));
  } else {
    const bb = fm.boundingBox();
    prof = G.track(fm.slice((bb.min[2] + bb.max[2]) / 2));
  }
  // in Nut-Koordinaten (s quer, nach hinten positiv; t entlang der Achse ab Nutgrund)
  prof = G.track(prof.warp((v) => { const x = v[0] - FOOT.slotAt, y = v[1] - FOOT.floor; v[0] = x * n[0] + y * n[1]; v[1] = x * u[0] + y * u[1]; }));
  // Beim Ständer ist t = 0 in der Mitte (x = 0) der tiefste Punkt des Bogens; die Wände reichen dort FOOT.clr
  // höher als beim Fuß (Mittelpunkt der Nut R + clr über dem Nutgrund, Wände bis R − depth bzw. R − front)
  const widthAt = (t) => {
    const strip = G.rect2(80, 0.1, 0, t);
    const pieces = G.inter2(prof, strip).decompose().map((c) => { const q = c.bounds(); return [q.min[0], q.max[0]]; }).sort((a, c) => a[0] - c[0]);
    // Lücke um s = 0
    for (let i = 0; i + 1 < pieces.length; i++) if (pieces[i][1] < 0 && pieces[i + 1][0] > 0) return [pieces[i + 1][0] - pieces[i][1], pieces[i][1], pieces[i + 1][0]];
    return [null];
  };
  const meas = [2, frontWant / 2, frontWant - 0.5].map((t) => widthAt(t + (circle ? FOOT.clr : 0)));
  ok(meas.every(([w]) => w != null && Math.abs(w - slotW) < 0.03), `A. Nutbreite im Netz gemessen: ${meas.map(([w]) => (w == null ? '–' : r(w))).join(' / ')} mm`);
  // Wandhöhen: höchster Punkt des Profils vor bzw. hinter der Nut, gemessen ab dem Nutgrund
  const wallTop = (s0, s1) => { const q = G.inter2(prof, G.rect2(s1 - s0, 60, (s0 + s1) / 2, 25)); return q.isEmpty() ? null : q.bounds().max[1]; };
  const half = slotW / 2;
  const front = wallTop(-half - 1.2, -half - 0.05), back = wallTop(half + 0.05, half + 1.2);
  const t0 = circle ? FOOT.clr : 0; // Karte sitzt beim Ständer (mittig) FOOT.clr über dem Nutgrund
  ok(front != null && Math.abs(front - t0 - frontWant) < 0.05, `B. vordere Nutwand im Netz ${front == null ? '–' : r(front - t0)} mm über der Kartenkante (soll ${r(frontWant)} mm)`);
  ok(back != null && Math.abs(back - t0 - FOOT.depth) < 0.05, `B. hintere Nutwand im Netz ${back == null ? '–' : r(back - t0)} mm über der Kartenkante (soll ${FOOT.depth} mm)`);

  // C. Was vor dem Rahmen liegt (höher als der Rahmen), beginnt erst an der Rahmeninnenkante
  if (!circle) {
    const flat = p.shape === 'hex' ? Wd / 2 - 2 * p.corner : Wd - 2 * p.corner;
    const reg = G.rect2(flat, fw - 0.01, 0, -H / 2 + (fw - 0.01) / 2);
    let top = 0, who = '';
    for (const q of parts) {
      if (q.key === 'frame' || q.key === 'text') continue;
      const i = G.inter3(q.mesh, G.slab(reg, Zf + 0.01, 1000));
      if (!i.isEmpty()) { const bb = G.bbox3(i); if (bb[5] > top) { top = bb[5]; who = q.name; } }
    }
    ok(top === 0, `C. Im Rahmenband (unten, ${fw} mm) ragt nichts außer der Schrift über den Rahmen${top ? ` – ${who} bis ${r(top)} mm` : ''}`);
  }

  // D. Füße bzw. Ständer an die Karte setzen und schneiden (Karte steht auf dem Nutgrund)
  const toMap = (mesh, X0, shift, lift = 0) => G.track(mesh.warp((v) => {
    let x, y, z;
    if (circle) { x = v[1] - FOOT.slotAt; y = v[2] * G.ZU - FOOT.floor; z = v[0]; } else { x = v[0] - FOOT.slotAt; y = v[1] - FOOT.floor; z = v[2] * G.ZU; }
    const s = x * n[0] + y * n[1], t = x * u[0] + y * u[1];
    if (circle) {
      // Kreis: Mittelpunkt R + lift über dem Nutgrund (lift 0: liegt in der Mitte auf, clr: mittig), x entlang der Unterkante
      const R = Wd / 2;
      v[0] = z; v[1] = t - (R + lift);
    } else { v[0] = X0 + z; v[1] = -H / 2 + t; }
    v[2] = (Zf / 2 - s + shift) / G.ZU;
  }));
  const pos = [];
  if (circle) pos.push(['mittig', 0]);
  else {
    const flat = p.shape === 'hex' ? Wd / 2 - 2 * p.corner : Wd - 2 * p.corner;
    const outer = flat / 2 - p.mount.footWidth - 2;
    pos.push(['ganz außen links', -outer - p.mount.footWidth], ['ganz außen rechts', outer]);
    const tp = res.plates[0].objects[0].parts.find((q) => q.key === 'text') || parts.find((q) => q.key === 'text');
    if (tp) {
      const clip = G.inter3(tp.mesh, G.slab(G.rect2(Wd + 20, fw, 0, -H / 2 + fw / 2), 0, 1000));
      if (!clip.isEmpty()) { const bb = G.bbox3(clip); pos.push(['neben dem Text links', bb[0] - 1 - p.mount.footWidth], ['neben dem Text rechts', bb[3] + 1]); }
    }
  }
  const e = FOOT.play / 2 - 0.02;
  let worst = 0, where = '';
  for (const [pl, X0] of pos) {
    for (const shift of [-e, 0, e]) {
      // Kreis: liegt in der Mitte auf dem Nutgrund auf (0,02 mm darüber – genau aufliegend schneiden sich die
      // Vielecke von Kreis und Nut um tausendstel Millimeter) oder sitzt mittig im Bogen
      for (const lift of circle ? [0.02, FOOT.clr] : [0]) {
        const fmap = toMap(fm, X0, shift, lift);
        for (const q of parts) {
          const v = G.vol3(G.inter3(fmap, q.mesh));
          if (v > worst) { worst = v; where = `${pl}, ${q.name}, Versatz ${r(shift)} mm${lift > 0.1 ? ', mittig im Bogen' : ''}`; }
        }
      }
    }
  }
  ok(worst < 0.001, `D. ${circle ? 'Ständer' : 'Füße'} an der Karte (${pos.map((q) => q[0]).join(', ')}; mittig und an jeder Wand anliegend): ${worst < 0.001 ? 'keine Überschneidung' : `Überschneidung ${r(worst, 3)} mm³ (${where})`}`);

  // E. Kippreserve: Karte ganz nach hinten gelehnt (12° + Spiel), Schwerpunkt gegen das hintere Fußende
  if (!circle) for (const lean of [b, b + FOOT.play / FOOT.depth]) {
    let V = 0, cy = 0, cz = 0;
    for (const q of parts) {
      const a = G.meshArrays(q.mesh);
      const P = a.positions, I = a.indices;
      for (let k = 0; k < I.length; k += 3) {
        const A = [P[I[k] * 3], P[I[k] * 3 + 1], P[I[k] * 3 + 2]], B = [P[I[k + 1] * 3], P[I[k + 1] * 3 + 1], P[I[k + 1] * 3 + 2]], C = [P[I[k + 2] * 3], P[I[k + 2] * 3 + 1], P[I[k + 2] * 3 + 2]];
        const vol = (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
        V += vol; cy += (vol * (A[1] + B[1] + C[1])) / 4; cz += (vol * (A[2] + B[2] + C[2])) / 4;
      }
    }
    cy /= V; cz /= V; // Schwerpunkt in Kartenkoordinaten (y entlang der Karte, z Dicke)
    const t = cy + H / 2, s = Zf / 2 - cz; // in Nut-Koordinaten (Karte auf dem Nutgrund)
    const ul = [Math.sin(lean), Math.cos(lean)], nl = [Math.cos(lean), -Math.sin(lean)];
    const gx = FOOT.slotAt + nl[0] * s + ul[0] * t, gy = FOOT.floor + nl[1] * s + ul[1] * t;
    const kipp = (Math.atan2(FOOT.length - 1.6 - gx, gy) * 180) / Math.PI;
    ok(kipp > 9, `E. Kippreserve bei ${r((lean * 180) / Math.PI, 1)}° Neigung${lean > b ? ' (ganz zurückgelehnt)' : ''}: ${r(kipp, 1)}° (Schwerpunkt ${r(gx - FOOT.slotAt, 1)} mm hinter der Nut, ${r(gy, 1)} mm hoch)`);
  }

  // F. 3D-Ansicht: Lage aus standPose (wie im Rechenprozess, worker.js) auf die Netze anwenden
  {
    const fb = fm.boundingBox();
    const pose = standPose({ shape: p.shape, outerW: Wd, outerH: H, corner: p.corner, frameT: Zf, tilt: p.mount.tilt, footWidth: (fb.max[2] - fb.min[2]) * G.ZU });
    const nFeet = circle ? 1 : 2;
    ok(pose.feet.length === nFeet && feet.length === nFeet, `F. ${nFeet === 1 ? 'ein Ständer' : 'zwei Füße'} in der Ansicht (Modell: ${feet.length})`);
    const place = (mesh, M) => G.track(mesh.warp((v) => {
      const x = v[0], y = v[1], z = v[2] * G.ZU;
      v[0] = M[0] * x + M[4] * y + M[8] * z + M[12];
      v[1] = M[1] * x + M[5] * y + M[9] * z + M[13];
      v[2] = (M[2] * x + M[6] * y + M[10] * z + M[14]) / G.ZU;
    }));
    const mapW = parts.map((q) => ({ ...q, mesh: place(q.mesh, pose.map) }));
    const feetW = pose.feet.map((M) => place(fm, M));
    // Füße bzw. Ständer stehen auf dem Tisch; eckig ganz außen (2 mm vor dem Ende der flachen Unterkante)
    const fbs = feetW.map((f) => G.bbox3(f));
    ok(fbs.every((q) => Math.abs(q[2]) < 0.01), `F. ${circle ? 'Ständer steht' : 'Füße stehen'} auf dem Tisch (Unterseite ${fbs.map((q) => r(q[2], 3)).join(' / ')} mm)`);
    if (!circle) {
      const flat = p.shape === 'hex' ? Wd / 2 - 2 * p.corner : Wd - 2 * p.corner;
      ok(fbs.every((q) => Math.abs(Math.abs(q[0] + q[3]) / 2 + (q[3] - q[0]) / 2 + 2 - flat / 2) < 0.01) && fbs[0][3] < 0 && fbs[1][0] > 0,
        `F. Füße links und rechts ganz außen: ${fbs.map((q) => `${r(q[0], 1)} bis ${r(q[3], 1)}`).join(' und ')} mm (flache Unterkante ±${r(flat / 2, 1)} mm)`);
    }
    // Rahmen in Nut-Koordinaten: unterste Punkte auf dem Nutgrund (Kreis: FOOT.clr darüber), Dicke mittig in der Nut
    // (Rahmen im Bereich des rechten Fußes bzw. der Mitte des Ständers ausschneiden: lange gerade Kanten haben
    // sonst dort keine Netzpunkte)
    const fr = mapW.find((q) => q.key === 'frame');
    const xr = circle ? [-5, 5] : [fbs[1][0], fbs[1][3]];
    const A = G.meshArrays(G.inter3(fr.mesh, G.slab(G.rect2(xr[1] - xr[0], 2000, (xr[0] + xr[1]) / 2, 0), -100, 400))).positions;
    let tMin = Infinity, sLo = Infinity, sHi = -Infinity;
    for (let i = 0; i < A.length; i += 3) {
      const px = A[i + 1] - FOOT.slotAt, py = A[i + 2] - FOOT.floor;
      const s = px * n[0] + py * n[1], t = px * u[0] + py * u[1];
      if (t < tMin) tMin = t;
      if (t < 2) { sLo = Math.min(sLo, s); sHi = Math.max(sHi, s); }
    }
    const tWant = circle ? FOOT.clr : 0;
    ok(Math.abs(tMin - tWant) < 0.02, `F. Karte ${circle ? 'mittig im Bogen' : 'auf dem Nutgrund'}: Rahmenunterkante ${r(tMin, 3)} mm über dem Nutgrund (soll ${tWant})`);
    ok(Math.abs(sLo + Zf / 2) < 0.02 && Math.abs(sHi - Zf / 2) < 0.02, `F. Rahmen mittig in der Nut: ${r(sLo, 2)} bis ${r(sHi, 2)} mm (Nut ±${r(slotW / 2, 2)} mm)`);
    let worstF = 0, whereF = '';
    for (const f of feetW) for (const q of mapW) {
      const v = G.vol3(G.inter3(f, q.mesh));
      if (v > worstF) { worstF = v; whereF = q.name; }
    }
    ok(worstF < 0.001, `F. Karte auf ${circle ? 'dem Ständer' : 'den Füßen'} ohne Überschneidung${worstF >= 0.001 ? ` – ${r(worstF, 3)} mm³ mit ${whereF}` : ''}`);
  }
  G.freeAll();
}
console.log(`\n${checks} Prüfungen, ${fails} Fehler`);
if (fails) process.exit(1);
