// Testplatte für den Probedruck der Wahrzeichen (seit 3.3): fünf Stäbe von 0,8 bis 2,0 mm Dicke und 20 mm Höhe und
// zwölf Wahrzeichen im Maßstab der Karte (Quadrat 21 cm, 1,5 km: 1:8242), einfarbig, ohne Stützen. Sie zeigt, ab welcher
// Dicke ein Turm sauber druckt und hält, bevor eine ganze Karte sieben Stunden läuft.
// Aufruf (im Ordner quellcode): node stadtkarte/tests/testplatte_wahrzeichen.mjs <ziel.3mf>
import fs from 'node:fs';
import { setup } from './lib.mjs';
import * as G from '../src/core/geo.js';
import { textStraight } from '../src/core/text.js';
import { writeProject } from '../src/core/b3mf.js';
import { PRINT_SETTINGS } from '../src/core/druck.js';
import { LISTE } from '../src/core/wahrzeichen_liste.js';
import { entry, partsOf, GROW } from '../src/core/wahrzeichen.js';
import { placeParts, buildForm } from '../src/core/form.js';
import { heightRule } from '../src/core/hoehe.js';
import { DEFAULTS, VERSION } from '../src/core/model.js';

const ZIEL = process.argv[2] || 'Testplatte_Wahrzeichen.3mf';
const S = 0.12133; // mm je m in der Fläche
const BASE = 1.4, TEXT = 0.4, CAP = 2.6, FONT = 'fira-b';
await setup();

const byKey = new Map(LISTE.map(entry).map((e) => [e.k, e])), rule = heightRule(DEFAULTS.layers, true);
/** Wahrzeichen wie auf der Karte (wahrzeichen.js): Höhe nach der Regel, kleine bis 1,6-fach. */
function wahrzeichen(k) {
  const e = byKey.get(k), teile = partsOf(k).teile, H = Math.max(...teile.map((t) => t.z1 + (t.h || 0)));
  const vz = S * DEFAULTS.layers.bldScale, r1 = H * vz, f = e.w && r1 < rule.cap ? Math.min(GROW, rule.cap / r1) : 1;
  return buildForm(placeParts(teile, (x, y) => [x * S * f, y * S * f], S * f, rule.profile(H, vz * f)), BASE, BASE - 0.4).mesh;
}
/** Achteckiger Stab, d mm dick und so hoch, wie ein Wahrzeichen höchstens wird (20 mm). */
const stab = (d) => G.slab(G.circle2(d / 2 / Math.cos(Math.PI / 8), 8), BASE - 0.4, BASE + rule.max);

const REIHEN = [
  [['0,8', stab(0.8)], ['1,0', stab(1)], ['1,2', stab(1.2)], ['1,5', stab(1.5)], ['2,0', stab(2)], ['Funkturm', wahrzeichen('B09')], ['Siegessäule', wahrzeichen('B04')]],
  [['Kröpeliner', wahrzeichen('R02')], ['Warnemünde', wahrzeichen('R06')], ['Petri', wahrzeichen('R03')], ['Marien', wahrzeichen('R01')], ['Brandenb. Tor', wahrzeichen('B02')]],
  [['Michel', wahrzeichen('H02')], ['Berliner Dom', wahrzeichen('B05')], ['St. Martin', wahrzeichen('K03')], ['Völkerschlacht', wahrzeichen('L01')]],
  [['Hohenzollernbrücke', wahrzeichen('K02')]],
];

// Reihen von hinten nach vorn, jedes Stück mittig über seinem Schild
const parts = [], schilder = [];
let y = 0, breit = 0;
const zeilen = REIHEN.map((r) => {
  const z = r.map(([name, m]) => { const b = G.bbox3(m), t = textStraight(name, FONT, CAP); return { name, m, b, w: Math.max(b[3] - b[0], t.width) + 4, h: b[4] - b[1] }; });
  breit = Math.max(breit, z.reduce((s, q) => s + q.w, 0));
  return z;
});
breit += 4;
for (const z of zeilen) {
  const hoch = Math.max(...z.map((q) => q.h)), luft = (breit - 4 - z.reduce((s, q) => s + q.w, 0)) / z.length;
  let x = 2;
  y -= 2 + hoch / 2;
  for (const q of z) {
    const w = q.w + luft, cx = x + w / 2;
    parts.push(G.translate3(q.m, cx - (q.b[0] + q.b[3]) / 2, y - (q.b[1] + q.b[4]) / 2, 0));
    schilder.push(textStraight(q.name, FONT, CAP, cx, y - hoch / 2 - 1.4 - CAP / 2).cs);
    x += w;
  }
  y -= hoch / 2 + 1.4 + CAP + 1;
}
const platte = G.slab(G.offset2(G.rect2(breit - 4, -y - 4, breit / 2, y / 2), 2, 'Round', 24), 0, BASE);
const all = G.track(G.union3([platte, G.slab(G.union2(schilder), BASE - 0.2, BASE + TEXT), ...parts]).simplify(0.002));
const mesh = G.meshArrays(G.clean3(G.tidy3(all)));
const f = DEFAULTS.filaments[0];
const { bytes } = writeProject({
  title: 'Testplatte Wahrzeichen', description: `Probedruck für die Stadtkarte ${VERSION}: Stäbe 0,8 bis 2,0 mm und Wahrzeichen im Maßstab 1:8242. Formen teils © OpenStreetMap-Mitwirkende (ODbL).`,
  filaments: [{ color: f.color, label: f.label, kind: f.kind || 'PLA' }], process: { enable_prime_tower: '0' },
  plates: [{ name: 'Testplatte', tower: null, objects: [{ name: 'Testplatte Wahrzeichen', x: 128, y: 128, settings: PRINT_SETTINGS, parts: [{ name: 'Testplatte', slot: 1, positions: mesh.positions, indices: mesh.indices }] }] }],
});
fs.writeFileSync(ZIEL, bytes);
if (process.env.STL) {
  const { positions: P, indices: I } = mesh, b = Buffer.alloc(84 + (I.length / 3) * 50);
  b.writeUInt32LE(I.length / 3, 80);
  for (let t = 0; t < I.length / 3; t++) for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) b.writeFloatLE(P[I[t * 3 + q] * 3 + k], 84 + t * 50 + 12 + q * 12 + k * 4);
  fs.writeFileSync(process.env.STL, b);
}
const b = G.bbox3(all);
console.log(`${ZIEL}: ${(b[3] - b[0]).toFixed(1)} × ${(b[4] - b[1]).toFixed(1)} × ${b[5].toFixed(1)} mm, ${mesh.indices.length / 3} Dreiecke`);
