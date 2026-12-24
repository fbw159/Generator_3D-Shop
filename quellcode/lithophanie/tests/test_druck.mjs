// Druckeinstellungen der Projektdatei: Wände, Rand, langsamer mit der Höhe, Halterung, Prozess.
// Prüft lithoPrint() und platesOf() für alle Formen und die Grenzfälle; die Schlüssel selbst prüft
// stadtkarte/tests/pylib/lib/verify3mf.py gegen bambu_optionen.json (aus dem Bambu-Studio-Quellcode).
//   node lithophanie/tests/test_druck.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Module from 'manifold-3d';
import { buildModel, normalize, platesOf, lithoPrint, HOLDER_SETTINGS, HOLDER_LEAN, HOLDER_SOLID, WALL_LINES, SLOWDOWN, BED } from '../src/core/model.js';
import { PROCESS, APP_VERSION } from '../src/core/export3mf.js';
import { adjustImage, calibrationImage } from '../src/core/image.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MF = await Module();
MF.setup();
const gray = adjustImage(calibrationImage(), {});
const opts = JSON.parse(fs.readFileSync(path.join(here, '../../stadtkarte/tests/pylib/lib/bambu_optionen.json'), 'utf8'));
let fails = 0, n = 0;
const check = (ok, text) => { n++; if (!ok) { fails++; console.log('FEHLER ' + text); } };

// 1) Grundsätzliches
check(PROCESS === '0.12mm High Quality @BBL X1C', `Prozess ist ${PROCESS}`);
check(APP_VERSION === '02.02.00.85', `Version ${APP_VERSION} (erste Fassung mit „Slow down by height“)`);

// 2) Jede Einstellung: pro Objekt erlaubt, Werte je Düsenvariante doppelt
function keysOk(settings, what) {
  for (const [k, v] of Object.entries(settings)) {
    const e = opts.pro_objekt[k];
    check(!!e, `${what}: '${k}' ist pro Objekt erlaubt`);
    if (!e) continue;
    if (e.variant) check(String(v).split(',').length === 2, `${what}: '${k}' = '${v}' hat zwei Werte (Standard, High Flow)`);
    if (e.enum) check(e.enum.includes(v), `${what}: '${k}' = '${v}' ist ein erlaubter Wert`);
  }
}
keysOk(HOLDER_SETTINGS, 'Halterung');
keysOk(HOLDER_LEAN, 'Halterung mit Säule, Bilderrahmen');
keysOk(HOLDER_SOLID, 'Deckel der Lampe');

// Zwischenbahnen: Im Slicer von Bambu Studio 2.9.2 gemessen brechen 60 % ab 45° und 50 % ab 35° ab, 60 % mit 35° nur knapp nicht.
// Der Übergang ist 0,4 mm lang; so viel dünner wird ein Keil darauf höchstens. Die Zwischenbahn muss breiter sein als das.
{
  const min = parseFloat(WALL_LINES.min_bead_width) / 100 * 0.4, keil = 2 * 0.4 * Math.tan(parseFloat(WALL_LINES.wall_transition_angle) / 2 * Math.PI / 180);
  check(min - keil > 0.04, `Zwischenbahnen: ${min.toFixed(2)} mm breit, Keil ${keil.toFixed(2)} mm – Abstand zum Abbruch im Slicer`);
}

// 3) Fälle
const cases = [
  // name, Einstellungen, Erwartung
  ['flach 120 × 90 Standfuß', { shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 120, height: 90 }, { walls: 5, brim: 5, slowdown: false, tall: false }],
  ['flach Hochformat 170 × 226 Leuchtsockel', { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 170, height: 226 }, { walls: 5, brim: 8, slowdown: true, tall: true }],
  ['flach 240 × 200 (Rand begrenzt)', { shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 240, height: 200 }, { brim: 6, slowdown: true, tall: true }],
  ['flach 130 × 120 (über 100 mm, nicht hoch)', { shape: 'flach', contour: 'rechteck', holder: 'keine', width: 130, height: 120 }, { brim: 5, slowdown: true, tall: false }],
  ['Herz ohne Halterung', { shape: 'flach', contour: 'herz', holder: 'keine', width: 110, height: 100 }, { brim: 8, slowdown: false }],
  ['Herz mit Leuchtsockel', { shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 110, height: 95 }, { brim: 5 }],
  ['Bogen 150 mm, 120 mm hoch', { shape: 'bogen', holder: 'bogenfuss_licht', width: 150, height: 120, angle: 120 }, { brim: 5, slowdown: true, tall: false }],
  ['Lampe Ø 120 × 200', { shape: 'zylinder', holder: 'lampensockel', diameter: 120, height: 200, topRing: true }, { brim: 5, slowdown: false }],
  ['Lampe Ø 100 × 134 mit Deckel', { shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 134, repeats: 3, seamBar: true, lid: true }, { walls: 5, brim: 5, slowdown: false }],
  ['Leuchtsockel mit Säule', { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 130, height: 130, stand: 'saeule' }, { brim: 5, slowdown: true }],
  ['Bogen mit Säule', { shape: 'bogen', holder: 'bogenfuss_licht', width: 160, height: 90, stand: 'saeule' }, { brim: 5, slowdown: false }],
  ['Bilderrahmen groß', { shape: 'flach', holder: 'bilderrahmen', rahmen: 'L' }, { walls: 4, brim: 8, slowdown: true, tall: true }],
  ['Füllung statt Wände', { shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 100, height: 75, fill: 'fuellung' }, { walls: 2 }],
  ['Rahmen 8 mm', { shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 100, height: 75, frameT: 8, tMax: 5 }, { walls: 10 }],
  ['Rahmen 1,6 mm', { shape: 'flach', contour: 'rechteck', holder: 'keine', width: 80, height: 60, frameT: 1.6, tMax: 1.2, tMin: 0.6 }, { walls: 3 }],
];
for (const [name, c, want] of cases) {
  const model = buildModel(normalize(c), gray, MF, { res: 0.5 });
  const pr = model.info.print;
  check(!!pr, `${name}: info.print vorhanden`);
  if (!pr) continue;
  for (const [k, v] of Object.entries(want)) check(pr[k] === v, `${name}: ${k} = ${pr[k]}, erwartet ${v}`);
  // gleiche Werte wie lithoPrint() direkt
  check(JSON.stringify(lithoPrint(model.p, model.info.size)) === JSON.stringify(pr), `${name}: lithoPrint() liefert dasselbe`);
  const s = pr.settings;
  keysOk(s, name);
  check(s.layer_height === '0.12' && s.sparse_infill_density === '100%' && s.sparse_infill_pattern === 'zig-zag' &&
    s.wall_generator === 'arachne' && s.seam_position === 'back' && s.brim_type === 'outer_only', `${name}: feste Werte`);
  check(s.min_bead_width === WALL_LINES.min_bead_width && s.wall_transition_angle === WALL_LINES.wall_transition_angle, `${name}: Zwischenbahnen gegen Lücken`);
  check(s.wall_loops === String(pr.walls) && s.brim_width === String(pr.brim), `${name}: wall_loops/brim_width wie berechnet`);
  check(!!s.enable_height_slowdown === pr.slowdown, `${name}: „Slow down by height“ nur wenn nötig`);
  if (pr.slowdown) {
    check(s.slowdown_start_height === `${SLOWDOWN.startH},${SLOWDOWN.startH}` && s.slowdown_end_speed === `${SLOWDOWN.endV},${SLOWDOWN.endV}`
      && s.slowdown_end_acc === `${SLOWDOWN.endA},${SLOWDOWN.endA}`, `${name}: Werte der Verlangsamung`);
  }
  // Rand passt auf die Platte
  const foot = Math.max(model.info.size[0], model.info.size[1]);
  check(foot + 2 * pr.brim <= BED - 4 || pr.brim === 5, `${name}: Rand passt auf die Platte (${foot.toFixed(1)} + 2 × ${pr.brim})`);
  // Platten: Lithophanie mit ihren Einstellungen, jedes Halterungsteil mit HOLDER_SETTINGS
  const plates = platesOf(model);
  const litho = plates[0].objects[0];
  check(JSON.stringify(litho.settings) === JSON.stringify(s), `${name}: Platte 1 trägt die Lithophanie-Einstellungen`);
  for (const pl of plates.slice(1)) {
    const want = model.p.holder === 'bilderrahmen' || (model.p.stand === 'saeule' && model.lights.length) ? HOLDER_LEAN : HOLDER_SETTINGS;
    for (const o of pl.objects) check(JSON.stringify(o.settings) === JSON.stringify(o.name === 'Deckel' ? HOLDER_SOLID : want), `${name}: ${o.name} trägt die Halterungs-Einstellungen`);
  }
  // Hinweis bei hohen flachen Bildern nennt Rand und Verlangsamung
  const w = model.warnings.find((x) => x.startsWith('Hohe flache Lithophanie'));
  check(!!w === pr.tall, `${name}: Hinweis „Hohe flache Lithophanie“ genau bei hohen flachen Bildern`);
  if (w) check(w.includes(`${pr.brim} mm Rand`), `${name}: Hinweis nennt ${pr.brim} mm Rand`);
}

// 4) Einstellung „fill“ wird bereinigt
check(normalize({ fill: 'quatsch' }).fill === 'waende', 'fill: unbekannter Wert -> waende');
check(normalize({}).fill === 'waende', 'fill: Standard waende');
check(normalize({ fill: 'fuellung' }).fill === 'fuellung', 'fill: fuellung bleibt');

console.log(`${n - fails}/${n} Prüfungen ohne Fehler`);
process.exit(fails ? 1 : 0);
