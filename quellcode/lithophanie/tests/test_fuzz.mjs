// Zufallstest: viele Einstellungen innerhalb und außerhalb der Bedienfeld-Grenzen.
// Jede muss sich ohne Fehler bauen lassen und geschlossene, gültige Körper liefern.
//   node tests/test_fuzz.mjs [Anzahl=300] [Startwert=1]
import Module from 'manifold-3d';
import { buildModel, normalize, HOLDERS, platesOf } from '../src/core/model.js';
import { CONTOURS } from '../src/core/shapes.js';
import { checkMesh, transformMesh, bbox } from '../src/core/meshutil.js';
import { fromMesh } from '../src/core/holders.js';

const N = Number(process.argv[2] || 300);
let seed = Number(process.argv[3] || 1);
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const range = (lo, hi, step = 1) => Math.round((lo + rnd() * (hi - lo)) / step) * step;

const MF = await Module();
MF.setup();
const W = 160, H = 120;
const data = new Float32Array(W * H);
for (let i = 0; i < data.length; i++) data[i] = rnd();          // Rauschen: härtester Fall fürs Relief
const gray = { w: W, h: H, data };

function randomParams(k) {
  const shape = pick(['flach', 'flach', 'bogen', 'zylinder']);
  const wild = k % 5 === 0;                                      // jeder fünfte: Werte außerhalb der Felder
  const p = {
    shape, contour: pick(Object.keys(CONTOURS)), holder: pick(Object.keys(HOLDERS[shape])),
    width: wild ? range(-50, 700) : range(30, 240), height: wild ? range(-10, 400) : range(20, 240),
    diameter: wild ? range(0, 300) : range(50, 240), angle: wild ? range(0, 400) : range(30, 300, 5),
    repeats: pick([1, 2, 3, 4]), seamBar: rnd() < 0.3, cornerRadius: range(0, 60),
    frameW: pick([0, 0.5, 3, 8, 12]), frameT: range(1.6, 6, 0.1), tMin: range(0.4, 1.6, 0.1), tMax: range(1.6, 5, 0.1),
    holderColor: pick(['#0078BF', '#DE4343', '#0A2989', 'kaputt']), eyelet: rnd() < 0.5, topRing: rnd() < 0.7, lid: rnd() < 0.6, repeatAuto: rnd() < 0.5,
    nurLed: rnd() < 0.7, podest: pick([0, 0, 10, 60, 100]), clearance: range(0.2, 0.8, 0.05), slotDepth: pick([0, 0, 3, 8, 12]),
    lightD: pick([30, 41, 41, 55, 70]), overhang: pick([0, 45, 60]), lights: pick([0, 0, 1, 2, 3, 4, wild ? 9 : 2]),
    stand: pick(['saeule', 'saeule', 'mulde', wild ? 'kaputt' : 'saeule']), lightComp: pick([0, 0.5, 0.5, 1]), tilt: wild ? range(-20, 90) : pick([45, 45, 45, 0, 20, 33]),
    rahmen: pick(['S', 'M', 'L', wild ? 'X' : 'S']), quer: rnd() < 0.5, rahmenFuss: rnd() < 0.7, ledGap: wild ? range(-5, 60) : pick([12.5, 8, 20]), ledT: wild ? range(-2, 9, 0.1) : pick([1.6, 0.8, 3]), ledPlug: wild ? range(-3, 40) : pick([7, 4, 12]),
    flameUp: wild ? range(-1, 2, 0.05) : pick([0.5, 0.5, 0.5, 0.2, 0.8]), flameDist: wild ? range(-20, 300) : pick([0, 0, 0, 24, 60, 110]),
    image: { zoom: range(0.5, 4, 0.01), panX: range(-1, 1, 0.01), panY: range(-1, 1, 0.01), rotate: pick([0, 1, 2, 3]) },
  };
  return p;
}

let fails = 0, built = 0;
const t0 = Date.now();
for (let k = 0; k < N; k++) {
  const p0 = randomParams(k);
  let model;
  try {
    model = buildModel(normalize(p0), gray, MF, { res: 0.7, maxCells: 60000 });
  } catch (e) {
    fails++;
    console.log(`FEHLER Bau #${k}: ${e.message}\n   ${JSON.stringify(p0)}`);
    continue;
  }
  built++;
  const probs = [];
  for (const part of model.parts) {
    const pos = part.mesh.pos;
    for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) { probs.push(`${part.name}: ungültige Koordinate`); break; }
    const ck = checkMesh(part.mesh);
    if (!ck.ok || ck.degenerate) probs.push(`${part.name}: offen ${ck.open}, doppelt ${ck.dup}, entartet ${ck.degenerate}`);
    try { const m = fromMesh(MF, transformMesh(part.mesh, part.assembly)); if (!(m.volume() > 0)) probs.push(`${part.name}: Volumen ${m.volume()}`); m.delete(); }
    catch (e) { probs.push(`${part.name}: kein gültiger Körper (${e.message})`); }
  }
  if (!(model.info.grams > 0) || model.info.size.some((v) => !(v > 0))) probs.push('Kennzahlen ungültig');
  if (model.info.hasTealight !== model.lights.length > 0) probs.push('Teelicht-Angabe passt nicht');
  // Druckplatten: mehrere Teile nebeneinander nur, wenn sie zusammen auf die Platte passen
  for (const pl of platesOf(model)) {
    const ws = pl.objects.map((o) => { const b = bbox(o.parts[0].mesh.pos); return b[3] - b[0]; });
    if (ws.length > 1 && ws.reduce((a, w) => a + w, 0) + 8 * (ws.length - 1) > 252) probs.push(`Platte „${pl.name}“ zu voll`);
  }
  if (probs.length) {
    fails++;
    console.log(`FEHLER #${k}: ${probs.join(' | ')}\n   ${JSON.stringify(p0)}`);
  }
}
console.log(`${built} von ${N} gebaut in ${((Date.now() - t0) / 1000).toFixed(0)} s` + (fails ? `, ${fails} mit Fehlern` : ', alle in Ordnung'));
process.exit(fails ? 1 : 0);
