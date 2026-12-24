// Export-Test: Projektdatei und STL für mehrere Formen schreiben (danach mit verify3mf.py prüfen;
// Druckeinstellungen: test_druck.mjs)
import fs from 'fs';
import path from 'path';
import Module from 'manifold-3d';
import { buildModel, normalize, platesOf } from '../src/core/model.js';
import { write3mf, safeName } from '../src/core/export3mf.js';
import { stlBinary } from '../src/core/stl.js';
import { adjustImage, calibrationImage } from '../src/core/image.js';

const MF = await Module();
MF.setup();
const out = process.argv[2] || 'out';
const res = Number(process.argv[3] || 0.3);
fs.mkdirSync(out, { recursive: true });
const gray = adjustImage(calibrationImage(), {});

const cases = [
  { name: 'Test Flach Rechteck', shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 120, height: 85 },
  { name: 'Test Herz Leuchtsockel', shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 110, height: 95 },
  { name: 'Test Oval Öse', shape: 'flach', contour: 'oval', holder: 'keine', eyelet: true, width: 80, height: 100 },
  { name: 'Test Bogen', shape: 'bogen', holder: 'bogenfuss_licht', width: 150, height: 100, angle: 120 },
  { name: 'Test Lampe', shape: 'zylinder', holder: 'lampensockel', diameter: 90, height: 120, topRing: true, holderColor: '#000000', holderColorName: 'Schwarz' },
  { name: 'Test Herz breit', shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 200, height: 154 },
  { name: 'Test Kreis', shape: 'flach', contour: 'kreis', holder: 'standfuss', width: 110, nurLed: true },
  { name: 'Test Bogen breit', shape: 'bogen', holder: 'bogenfuss_licht', width: 240, height: 110, angle: 120 },
  { name: 'Test Lampe schmal', shape: 'zylinder', holder: 'lampensockel', diameter: 50, height: 80, topRing: true },
  { name: 'Test Leuchtsockel 2', shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 120, height: 90, lights: 2 },
  { name: 'Test Bogen 2 Teelichter', shape: 'bogen', holder: 'bogenfuss_licht', width: 150, height: 100, angle: 120, lights: 2 },
  { name: 'Test Lampe 3 Teelichter', shape: 'zylinder', holder: 'lampensockel', diameter: 150, height: 120, topRing: true, lights: 3, podest: 20 },
  { name: 'Test Lampe Deckel', shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 134, repeats: 3, seamBar: true, lid: true, lightComp: 0.5, nurLed: true },
  { name: 'Test Hochformat Leuchtsockel', shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 170, height: 226 },
  { name: 'Test Leuchtsockel Säule', shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 130, height: 171, stand: 'saeule', lightComp: 0.5, nurLed: true },
  { name: 'Test Bogen Säule', shape: 'bogen', holder: 'bogenfuss_licht', width: 160, height: 122, angle: 120, stand: 'saeule', lightComp: 0.5, nurLed: true },
  { name: 'Test Rahmen klein quer', shape: 'flach', holder: 'bilderrahmen', rahmen: 'S', quer: true, lightComp: 0.5 },
  { name: 'Test Rahmen groß', shape: 'flach', holder: 'bilderrahmen', rahmen: 'L', lightComp: 0.5, holderColor: '#000000', holderColorName: 'Schwarz' },
  { name: 'Test Fuellung', shape: 'flach', contour: 'abgerundet', holder: 'standfuss', width: 100, height: 75, fill: 'fuellung' },
];

for (const c of cases) {
  const t0 = Date.now();
  const model = buildModel(normalize(c), gray, MF, { res });
  const plates = platesOf(model);
  const filaments = [{ color: model.p.lithoColor, label: model.p.lithoColorName, kind: 'PLA' }];
  if (plates.length > 1) filaments.push({ color: model.p.holderColor, label: model.p.holderColorName, kind: 'PLA-Matte' });   // Halterung PLA Matte (seit 3.0)
  const slug = safeName(c.name);
  const { bytes, stats } = await write3mf({
    title: c.name, plates, filaments, process: { enable_prime_tower: '0' },
    description: 'Lithophanie – erzeugt mit dem Lithophanie-Generator, 3D-Druckservice Rostock',
  });
  fs.writeFileSync(path.join(out, slug + '.3mf'), bytes);
  for (const part of model.parts) {
    const f = part.filament;
    const label = f === 1 ? model.p.lithoColorName : model.p.holderColorName;
    fs.writeFileSync(path.join(out, `${slug}__${safeName(part.name)}__F${f}-${safeName(label)}.stl`), stlBinary(part.mesh));
  }
  console.log(`${slug}.3mf  ${(bytes.length / 1e6).toFixed(2)} MB, ${stats.triangles} Dreiecke, ${model.lights.length} Teelicht(er), ${Date.now() - t0} ms`, JSON.stringify(stats.objects.map(o => [o.plate, o.name, o.size])));
  if (model.warnings.length) console.log('   Hinweise: ' + model.warnings.join(' | '));
}
