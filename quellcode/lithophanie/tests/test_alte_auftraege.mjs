// Alte Aufträge und gespeicherte Einstellungen müssen dasselbe Modell ergeben wie bisher. Hier stehen Fälle so, wie
// ältere Fassungen sie gespeichert haben (bis 3.7 ohne die Felder, die in 3.8 dazugekommen sind, danach ohne die aus 3.10 und 3.12), und
// Kennzahlen der Netze, die diese Fassungen daraus gebaut haben: Dreiecke, Volumen, Summe der Quadrate aller Koordinaten je Achse.
//   node lithophanie/tests/test_alte_auftraege.mjs                 prüfen
//   node lithophanie/tests/test_alte_auftraege.mjs --schreiben     Kennzahlen neu schreiben (nur mit einem alten Rechenkern!)
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import Module from 'manifold-3d';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(here, 'alte_auftraege.json');
const write = process.argv.includes('--schreiben');
const src = process.env.LITHO_SRC ? path.resolve(process.env.LITHO_SRC) : path.join(here, '../src');
const M = await import(pathToFileURL(path.join(src, 'core/model.js')).href);
const I = await import(pathToFileURL(path.join(src, 'core/image.js')).href);
const MF = await Module();
MF.setup();

// Foto: dunkel, mit hellem Fleck und feiner Struktur – das würde die neue Fassung aufhellen, ein alter Auftrag nicht
function photo(w = 500, h = 640) {
  const d = new Float32Array(w * h);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - 0.62 * w, y - 0.3 * h) / w;
    d[y * w + x] = Math.min(1, 0.05 + 0.1 * x / w + 0.8 * Math.exp(-r * r * 30) + 0.05 * Math.sin(x / 9) * Math.cos(y / 13) + 0.03 * rnd());
  }
  return { w, h, data: d };
}

const alt = { version: '1.0' };
const base = { name: 'LI-261215-AB2C', width: 120, height: 90, cornerRadius: 8, diameter: 90, angle: 120, repeats: 1, seamBar: false, frameW: 3, frameT: 4,
  tMin: 0.8, tMax: 3, res: 0.2, eyelet: false, topRing: true, podest: 0, clearance: 0.45, slotDepth: 0, lightD: 41, lights: 0, overhang: 60, fill: 'waende',
  lithoColor: '#FFFFFF', lithoColorName: 'Weiss', holderColor: '#0078BF', holderColorName: 'Marineblau' };
const v38 = { stand: 'saeule', flameUp: 0.5, flameDist: 0, flameBack: 0.4, flameNear: 24, flameFar: 65, tilt: 45, lightComp: 0.5, rahmen: 'S', quer: false,
  rahmenFuss: true, ledGap: 12.5, ledT: 1.6, ledPlug: 7, image: { lift: 1, visible: true } };      // dazugekommen in 3.8
const v310 = { ...v38, lid: true, repeatAuto: true, seamBar: true };          // dazugekommen in 3.10; ohne nurLed (3.12)
const image = { zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false, auto: true, brightness: 0, contrast: 0, gamma: 1, smooth: 0, sharpen: 0, invert: false };
const cases = [
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 130, height: 165 },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 170, height: 216, lights: 3 },
  { shape: 'flach', contour: 'rundbogen', holder: 'leuchtsockel', width: 120, height: 157 },
  { shape: 'flach', contour: 'herz', holder: 'leuchtsockel', width: 130, height: 100, image: { zoom: 1.4, panX: 0.4, panY: -0.6 } },
  { shape: 'flach', contour: 'abgerundet', holder: 'standfuss', width: 100, height: 126, image: { brightness: 0.12, contrast: -0.1, gamma: 1.3, sharpen: 0.5 } },
  { shape: 'flach', contour: 'oval', holder: 'keine', width: 80, height: 100, eyelet: true },
  { shape: 'flach', contour: 'kreis', holder: 'standfuss', width: 110, height: 93.5, image: { rotate: 1, mirror: true, zoom: 0.8 } },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 120, height: 152 },
  { shape: 'bogen', holder: 'bogenfuss_licht', width: 200, height: 230, lights: 2, image: { invert: true } },
  { shape: 'bogen', holder: 'bogenfuss', width: 160, height: 120, angle: 200 },
  { shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 160, lights: 1 },
  { shape: 'zylinder', holder: 'lampensockel', diameter: 120, height: 150, lights: 3, repeats: 2, podest: 25, seamBar: true },
  { shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 120, height: 90, image: { auto: false } },
  { shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 60, height: 60, tMin: 0.6, tMax: 3.4, frameT: 3.4, overhang: 45, fill: 'fuellung' },
  { ...v38, shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 160 },
  { ...v38, shape: 'zylinder', holder: 'lampensockel', diameter: 120, height: 150, repeats: 2, lights: 2, podest: 20 },
  { ...v38, shape: 'flach', contour: 'rechteck', holder: 'leuchtsockel', width: 130, height: 165 },
  { ...v38, shape: 'bogen', holder: 'bogenfuss_licht', width: 160, height: 120 },
  { ...v310, shape: 'zylinder', holder: 'lampensockel', diameter: 100, height: 134, repeats: 3 },
  { ...v310, shape: 'flach', contour: 'rundbogen', holder: 'leuchtsockel', width: 130, height: 165 },
  { ...v310, shape: 'flach', contour: 'rechteck', holder: 'standfuss', width: 130, height: 99 },
  { ...v310, shape: 'bogen', holder: 'bogenfuss', width: 160, height: 120 },
].map((c) => ({ ...base, ...c, image: { ...image, ...(c.image || {}) } }));

const gray0 = I.downscale(photo());
const sums = (mesh) => {
  const s = [0, 0, 0];
  for (let i = 0; i < mesh.pos.length; i++) s[i % 3] += mesh.pos[i] ** 2;
  let v = 0;
  const { pos, idx } = mesh;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return [idx.length / 3, v / 6, ...s];
};
// so rechnet die Oberfläche: Foto bearbeiten, dann bauen (alte Rechenkerne kennen photoOf noch nicht)
const build = (d) => {
  const p = M.normalize(d.params);
  const gray = M.photoOf ? M.photoOf(gray0, p) : I.adjustImage(gray0, p.image);
  const model = M.buildModel(p, gray, MF, { res: 0.4 });
  return { parts: Object.fromEntries(model.parts.map((q) => [q.name, sums(q.mesh)])), lift: model.parts[0].assembly[14], lights: model.lights.length };
};

if (write) {
  const out = cases.map((params) => ({ params, soll: build({ ...alt, params }) }));
  fs.writeFileSync(FILE, '[\n' + out.map((o) => JSON.stringify(o)).join(',\n') + '\n]\n');
  console.log(`${out.length} Fälle geschrieben: ${FILE}`);
  process.exit(0);
}
let fails = 0;
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
for (const { params, soll } of JSON.parse(fs.readFileSync(FILE, 'utf8'))) {
  const ist = build({ ...alt, params }), tag = `${params.shape} ${params.shape === 'flach' ? params.contour + ' ' : ''}${params.holder}`;
  const bad = [];
  if (Object.keys(ist.parts).join() !== Object.keys(soll.parts).join()) bad.push(`Teile ${Object.keys(ist.parts)} statt ${Object.keys(soll.parts)}`);
  for (const [k, v] of Object.entries(soll.parts)) if (ist.parts[k] && !v.every((x, i) => near(x, ist.parts[k][i]))) bad.push(`${k}: ${ist.parts[k].map((x) => x.toFixed(3))} statt ${v.map((x) => x.toFixed(3))}`);
  if (!near(ist.lift, soll.lift) || ist.lights !== soll.lights) bad.push(`Lage ${ist.lift}, Teelichter ${ist.lights} statt ${soll.lift}, ${soll.lights}`);
  if (bad.length) { fails++; console.log(`FEHLER ${tag}: ${bad.join(' | ')}`); } else console.log(`OK     ${tag}: ${Object.keys(ist.parts).join(', ')}`);
}
console.log(fails ? `\n${fails} alte Aufträge ergeben ein anderes Modell` : '\nalle alten Aufträge ergeben dasselbe Modell');
process.exit(fails ? 1 : 0);
