// Größen der Kundenversion (kunde/topografie.js, WIDTHS): Für jede Form und Größe, hängend (Schlüssellöcher, Rahmen
// 7 mm dick) und stehend (Standfüße auf Platte 2), muss die Karte samt Reinigungsturm auf die Druckplatte des P1S
// passen, ohne Fehler der Netzprüfung und ohne Hinweise. Dazu die Markierung als ebene Plattform: Am Berghang darf
// sie nur wenige Farbwechsel kosten.
// Aufruf: node topografie/tests/test_groessen.mjs [Filter]
import { setup, fixtureDem, ok, done } from './lib.mjs';
import { buildModel } from '../src/core/model.js';
import { reportOf } from '../src/core/export.js';
import { KEYHOLE_FRAME } from '../src/core/proj.js';
import { freeAll } from '../../stadtkarte/src/core/geo.js';

await setup();
const tirol = fixtureDem('tirol');
const T = { center: { lat: 47.27, lon: 11.45 }, groundWidth: 45000, name: 'Innsbruck', text: { top: 'INNSBRUCK', bottom: 'Tirol' }, detail: 'low' };
// wie kunde/topografie.js
const WIDTHS = { S: 150, M: 180, L: { square: 210, circle: 210, rect: 230, hex: 230 } };
const filter = process.argv[2] || '';
for (const shape of ['square', 'rect', 'circle', 'hex']) for (const size of ['S', 'M', 'L']) for (const halt of ['wand', 'stehen']) {
  const name = `${shape}-${size}-${halt}`;
  if (filter && !name.includes(filter)) continue;
  if (halt === 'stehen' && shape === 'circle') continue; // den Kreis gibt es nur zum Aufhängen
  const w = typeof WIDTHS[size] === 'object' ? WIDTHS[size][shape] : WIDTHS[size];
  const wand = halt === 'wand';
  const p = { ...T, shape, width: w, height: shape === 'rect' ? Math.round(w * 0.8) : w, mount: { keyholes: wand, feet: !wand }, frame: { width: wand ? Math.max(12, KEYHOLE_FRAME[shape]) : 12 } };
  const res = buildModel(p, tirol, null, () => {}, null);
  const rep = reportOf(res);
  const pl = rep.plates[0];
  ok(pl.primeTower && !pl.towerBlocked && !rep.issues.length && !res.warnings.length && rep.plates.length === (wand ? 1 : 2) && (wand ? res.meta.keyholes === 2 && res.meta.heights.frame === 7 : res.meta.stand === 'feet' && res.meta.heights.frame === 4),
    `${name} (${w} mm): Turm${pl.tower && pl.tower.narrow ? ' (schmal)' : ''} passt, ${pl.swaps} Farbwechsel, ${pl.height.toFixed(1)} mm hoch, ~${pl.material_g} g${res.warnings.length ? ' – ' + res.warnings.join(' | ') : ''}${rep.issues.length ? ' – ' + rep.issues.join(' | ') : ''}`);
  freeAll();
}

// Markierung: in der Talmitte und an einem steilen Hang der Nordkette
if (!filter || 'markierung'.includes(filter)) {
  const swaps = (mark) => {
    const res = buildModel({ ...T, mark }, tirol, null, () => {}, null);
    const rep = reportOf(res);
    const out = { swaps: rep.plates[0].swaps, mark: res.meta.mark, issues: rep.issues, top: res.meta.heights.top, zTop: res.meta.zTop };
    freeAll();
    return out;
  };
  const ohne = swaps({ enabled: false });
  for (const shape of ['heart', 'star', 'pin']) {
    const tal = swaps({ enabled: true, shape }), hang = swaps({ enabled: true, shape, lat: 47.30874, lon: 11.43885 });
    ok(!tal.issues.length && !hang.issues.length && tal.swaps <= ohne.swaps + 4 && hang.swaps <= ohne.swaps + 4,
      `Markierung ${shape}: wenige Farbwechsel zusätzlich (ohne ${ohne.swaps}, im Tal ${tal.swaps}, am Hang ${hang.swaps})`);
    // (die Höhen liegen im 0,2-mm-Raster der Schichten, daher bis 4,2 mm)
    ok(tal.mark.cut === 0 && tal.mark.rise <= 4.2 + 1e-9 && hang.mark.rise <= 4.2 + 1e-9 && hang.mark.cut > 1,
      `Markierung ${shape}: im Tal ganz über dem Gelände (${tal.mark.rise} mm über dem tiefsten Punkt darunter), am Hang höchstens 4 mm über dem tiefsten Punkt (${hang.mark.rise} mm, dafür ${hang.mark.cut} mm im Hang)`);
  }
}
done('test_groessen');
