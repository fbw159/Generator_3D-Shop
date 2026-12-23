// Ausschnitt aufziehen: Rechnung hinter dem Rahmen (werkzeug.js: dragRect, cropHit, sizeForRatio; image.js: cropFromRect).
//   node lithophanie/tests/test_ausschnitt.mjs
import { cropRect, cropFromRect } from '../src/core/image.js';
import { normalize, layout } from '../src/core/model.js';
import { dragRect, cropHit, fixedRatio, sizeForRatio, fittedSize } from '../src/ui/werkzeug.js';

let fails = 0, n = 0, seed = 11;
const check = (ok, text) => { n++; if (!ok) fails++; console.log((ok ? 'OK     ' : 'FEHLER ') + text); };
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const near = (a, b, e) => Math.abs(a - b) <= e;

// 1. Rechteck -> Zoom und Verschiebung -> dasselbe Rechteck
{
  let bad = 0;
  for (let i = 0; i < 4000; i++) {
    const img = { w: 200 + Math.round(1800 * rnd()), h: 200 + Math.round(1800 * rnd()) }, a = 0.3 + 3 * rnd(), c = cropRect(img, a, 1 + 3 * rnd(), 2 * rnd() - 1, 2 * rnd() - 1);
    const z = cropFromRect(img, a, c), d = cropRect(img, a, z.zoom, z.panX, z.panY);
    if (![0, 1, 2, 3].every((k) => near([c.x0, c.y0, c.cw, c.ch][k], [d.x0, d.y0, d.cw, d.ch][k], 0.6))) bad++;
  }
  check(!bad, 'aus dem Rahmen werden Zoom und Verschiebung, die genau ihn zeigen (4000 Zufallsfälle)');
}

// 2. Rahmen ziehen: bleibt im Foto, Verhältnis stimmt, Gegenseite steht fest
for (const a of [0, 1, 0.8, 2.7]) {
  const bad = new Set();
  for (let i = 0; i < 20000; i++) {
    const img = { w: 1200, h: i % 2 ? 900 : 1600 }, g = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'][i % 8];
    const full = a ? Math.min(img.w, img.h * a) : 0, cw = a ? full * (0.3 + 0.7 * rnd()) : img.w * (0.3 + 0.7 * rnd()), ch = a ? cw / a : img.h * (0.3 + 0.7 * rnd());
    const r0 = { x0: (img.w - cw) * rnd(), y0: (img.h - ch) * rnd(), cw, ch };
    const r = dragRect(g, r0, img.w * (1.4 * rnd() - 0.2), img.h * (1.4 * rnd() - 0.2), img, a);
    if (r.x0 < -1e-6 || r.y0 < -1e-6 || r.x0 + r.cw > img.w + 1e-6 || r.y0 + r.ch > img.h + 1e-6) bad.add('ragt aus dem Foto');
    if (a && !near(r.cw / r.ch, a, 1e-9)) bad.add('Seitenverhältnis');
    if (!a && (r.cw / r.ch > 4.0001 || r.cw / r.ch < 0.2499)) bad.add('schmaler als 1:4');
    if (Math.max(r.cw / (a ? full : img.w), r.ch / (a ? full / a : img.h)) < 0.2499) bad.add('kleiner als ein Viertel');
    const zoom = cropFromRect(img, r.cw / r.ch, r).zoom;
    if (zoom > 4.0001 || zoom < 0.999) bad.add('Zoom ' + zoom);
    // die Ecke gegenüber bewegt sich nicht (außer die Mindestgröße schiebt sie am Fotorand)
    const small = r.cw < 0.3 * img.w || r.ch < 0.3 * img.h;
    if (!small && g.includes('e') && !near(r.x0, r0.x0, 1e-6)) bad.add('linke Kante wandert');
    if (!small && g.includes('w') && !near(r.x0 + r.cw, r0.x0 + r0.cw, 1e-6)) bad.add('rechte Kante wandert');
    if (!small && g.includes('s') && !near(r.y0, r0.y0, 1e-6)) bad.add('obere Kante wandert');
    if (!small && g.includes('n') && !near(r.y0 + r.ch, r0.y0 + r0.ch, 1e-6)) bad.add('untere Kante wandert');
    if (!a && g.length === 1 && 'ew'.includes(g) && !small && r.cw <= 4 * r0.ch && r.ch <= 4 * r.cw && !near(r.ch, r0.ch, 1e-6)) bad.add('Höhe ändert sich beim Ziehen an der Seite');
  }
  check(!bad.size, `${a ? `festes Verhältnis ${a}` : 'freies Verhältnis'}: 20000 Zugbewegungen${bad.size ? ' – ' + [...bad].join(', ') : ''}`);
}
{
  const r = dragRect('se', { x0: 300, y0: 200, cw: 0, ch: 0 }, 900, 650, { w: 1200, h: 900 });
  check(near(r.x0, 300, 1e-9) && near(r.y0, 200, 1e-9) && near(r.cw, 600, 1e-9) && near(r.ch, 450, 1e-9), 'neuer Rahmen von (300, 200) bis (900, 650)');
  const q = dragRect('nw', { x0: 900, y0: 650, cw: 0, ch: 0 }, 300, 200, { w: 1200, h: 900 });
  check(near(q.x0, 300, 1e-9) && near(q.y0, 200, 1e-9) && near(q.cw, 600, 1e-9), 'andersherum aufgezogen: derselbe Rahmen');
}

// 3. Was liegt unter dem Zeiger?
{
  const img = { w: 1000, h: 800 }, G = (cr) => ({ gray: img, cropGeom: { k: 0.5, ox: 20, oy: 10, cr } });
  const ganz = G({ x0: 0, y0: 0, cw: 1000, ch: 800 }), teil = G({ x0: 200, y0: 200, cw: 400, ch: 300 });
  check(cropHit(ganz, 270, 210) === 'new' && cropHit(ganz, 20, 10) === 'nw' && cropHit(ganz, 520, 210) === 'e', 'Rahmen um das ganze Foto: innen aufziehen, am Rand anfassen');
  check(cropHit(teil, 220, 180) === 'move' && cropHit(teil, 320, 260) === 'se' && cropHit(teil, 220, 110) === 'n' && cropHit(teil, 450, 350) === 'new' && cropHit(teil, 5, 5) === null, 'kleiner Rahmen: verschieben, Ecke, Kante, daneben neu, außerhalb nichts');
  check(cropHit(teil, 338, 278) === 'new' && cropHit(teil, 338, 278, true) === 'se', 'mit dem Finger sind die Griffe größer');
  check(cropHit(ganz, 32, 22, true) === 'nw' && cropHit(ganz, 42, 16, true) === 'n' && cropHit(ganz, 26, 34, true) === 'w' && cropHit(teil, 142, 116, true) === 'nw', 'Finger am ganzen Foto: Ecke nur auf dem Winkel, daneben die Kante');
}

// 4. Maße: Breite bleibt, Höhe folgt; feste Formen bleiben
{
  const p = (o) => normalize({ shape: 'flach', contour: 'rechteck', width: 120, height: 90, ...o });
  const s = sizeForRatio(p({}), 2), t = sizeForRatio(p({}), 0.3), f = fittedSize(p({}), { w: 1200, h: 900 }), g = fittedSize(p({}), { w: 1200, h: 900 }, 1);
  check(s.width === 120 && s.height === 63 && t.height > 226 && t.height <= 230 && t.width === 73, `breiter Rahmen: 120 × ${s.height} mm, hoher Rahmen: ${t.width} × ${t.height} mm (höchstens 230 mm)`);
  check(f.height === 92 && g.height === 120 && fittedSize(p({ image: { rotate: 1 } }), { w: 1200, h: 900 }).height === 158, 'ohne Rahmen wie bisher nach dem Foto, mit Rahmen nach ihm');
  const L = layout(normalize({ ...p({}), ...s }));
  check(near(L.aspect, 2, 0.02), `Bildfläche hat das Verhältnis des Rahmens (${L.aspect.toFixed(3)} statt 2)`);
  check(fixedRatio(p({ contour: 'herz' })) && fixedRatio(p({ contour: 'kreis' })) && fixedRatio(p({ shape: 'zylinder' })) && fixedRatio(p({ holder: 'bilderrahmen' })) && !fixedRatio(p({ contour: 'oval' })) && !fixedRatio(p({ shape: 'bogen' })), 'fest bei Herz, Kreis, Lampe und Bilderrahmen, sonst frei');
}
console.log(fails ? `\n${fails} von ${n} Prüfungen mit Fehlern` : `\nalle ${n} Prüfungen bestanden`);
process.exit(fails ? 1 : 0);
