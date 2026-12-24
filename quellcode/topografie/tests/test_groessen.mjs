// Größen der Kundenversion (kunde/topografie.js, WIDTHS): Für jede Form und Größe, hängend (Schlüssellöcher, Rahmen
// 7 mm dick), stehend (Standfüße auf Platte 2) und ohne Rahmen (Aufhänger zum Einklicken auf der letzten Platte), muss die
// Karte samt Reinigungsturm auf die Druckplatte des P1S passen, ohne Fehler der Netzprüfung und ohne Hinweise – mit dem
// Aussehen von heute (dem.look: Fels, Schnee und Wasser liegen in mehr Schichten nebeneinander, der Turm wird größer) und
// einer Strecke zum Einschieben auf eigener Platte. Dazu die Markierung als ebene Plattform: Am Berghang darf sie nur wenige
// Farbwechsel kosten.
// Aufruf: node topografie/tests/test_groessen.mjs [Filter]
import { setup, fixtureDem, ok, done } from './lib.mjs';
import { buildModel } from '../src/core/model.js';
import { reportOf } from '../src/core/export.js';
import { KEYHOLE_FRAME } from '../src/core/proj.js';
import { LOOK_WAVES } from '../src/core/wellen.js';
import { POCKET_BASE } from '../src/core/klammer.js';
import { freeAll } from '../../stadtkarte/src/core/geo.js';

await setup();
const tirol = { ...fixtureDem('tirol'), look: LOOK_WAVES, fine: true, low: 0.01 };
const see = { source: 'osm', lakes: [{ rings: [[[11.40, 47.262], [11.43, 47.262], [11.43, 47.268], [11.40, 47.268]]], river: false, name: 'See im Tal' }, { rings: [[[11.56, 47.10], [11.59, 47.10], [11.59, 47.112], [11.56, 47.112]]], river: false, name: 'Bergsee' }], rivers: [] };
const track = { name: 'Tour', segments: [Array.from({ length: 60 }, (_, k) => [11.30 + 0.005 * k, 47.34 - 0.0024 * k + 0.004 * Math.sin(k / 4), null, null])], points: 60, hasEle: false, hasTime: false, start: null };
const T = { center: { lat: 47.27, lon: 11.45 }, groundWidth: 45000, name: 'Innsbruck', text: { top: 'INNSBRUCK', bottom: 'Tirol' }, detail: 'low' };
// wie kunde/topografie.js
const WIDTHS = { S: 150, M: 180, L: { square: 210, circle: 210, rect: 230, hex: 230 } };
const filter = process.argv[2] || '';
for (const shape of ['square', 'rect', 'circle', 'hex']) for (const size of ['S', 'M', 'L']) for (const halt of ['wand', 'stehen', 'frei']) {
  const name = `${shape}-${size}-${halt}`;
  if (filter && !name.includes(filter)) continue;
  if (halt === 'stehen' && shape === 'circle') continue; // den Kreis gibt es nur zum Aufhängen
  const w = typeof WIDTHS[size] === 'object' ? WIDTHS[size][shape] : WIDTHS[size];
  const wand = halt === 'wand', frei = halt === 'frei';
  const p = { ...T, shape, width: w, height: shape === 'rect' ? Math.round(w * 0.8) : w, mount: frei ? { hanger: true } : { keyholes: wand, feet: !wand }, frame: { enabled: !frei, width: wand ? Math.max(12, KEYHOLE_FRAME[shape]) : 12 }, gpx: { enabled: true, style: 'insert' } };
  const res = buildModel(p, tirol, see, () => {}, track);
  const rep = reportOf(res);
  const pl = rep.plates[0], strip = res.plates.find((q) => q.name === 'Strecke'), so = strip && strip.objects[0];
  const aufPlatte = !!so && [so.x - (so.bbox[3] - so.bbox[0]) / 2, so.y - (so.bbox[4] - so.bbox[1]) / 2].every((v) => v > 5) && [so.x + (so.bbox[3] - so.bbox[0]) / 2, so.y + (so.bbox[4] - so.bbox[1]) / 2].every((v) => v < 251);
  // Hinweis auf viele Farbwechsel ist hier erlaubt (Bergsee, Fels und Schnee zusammen)
  res.warnings = res.warnings.filter((w2) => !/^\d+ Farbwechsel/.test(w2));
  ok(pl.primeTower && !pl.towerBlocked && !rep.issues.length && !res.warnings.length && aufPlatte && rep.plates.length === (wand ? 2 : 3) && (frei ? res.meta.hangers.length === 1 && rep.plates[2].name === 'Aufhänger' && res.meta.base === POCKET_BASE : wand ? res.meta.keyholes === 2 && res.meta.heights.frame === 7 : res.meta.stand === 'feet' && res.meta.heights.frame === 4),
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
