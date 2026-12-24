// Strecke zum Einschieben (core/einlage.js, seit 24.12.2026): Nut im Relief bis auf den Sockel, Streifen auf eigener Platte.
// Prüft Netze, Spiel ringsum, Klemmnasen, Boden der Nut, Farbwechsel und Sonderfälle (Rundweg, Serpentinen, Kartenrand,
// Markierung, Wasser). Schreibt die Projektdateien nach tests/tmp/varianten (für pruefe_dateien.py).
// Aufruf: node topografie/tests/test_einlage.mjs [Filter]
import fs from 'node:fs';
import path from 'node:path';
import { setup, fixtureDem, synthIsland, ok, done, TESTS } from './lib.mjs';
import { buildModel } from '../src/core/model.js';
import { reportOf, projectFile, makeStlFiles } from '../src/core/export.js';
import { EINLAGE, smoothPath, grow } from '../src/core/einlage.js';
import { LOOK } from '../src/core/zonen.js';
import { withDefaults } from '../src/core/proj.js';
import * as G from '../../stadtkarte/src/core/geo.js';
import { PRINT_SETTINGS } from '../../stadtkarte/src/core/druck.js';

await setup();
const neu = (dem) => ({ ...dem, look: LOOK, fine: true, low: 0.01 });
const tirol = neu(fixtureDem('tirol'));
const T = { center: { lat: 47.27, lon: 11.45 }, groundWidth: 45000, name: 'Innsbruck', text: { top: 'INNSBRUCK', bottom: 'Tirol' } };
const insel = synthIsland({ lat: 54.4, lon: 13.4 }, 60);
const I = { center: { lat: 54.4, lon: 13.4 }, groundWidth: 60000, name: 'Insel', text: { top: 'INSEL', bottom: '' } };
const weg = (pts, name = 'Testtour') => ({ name, segments: [pts.map(([x, y]) => [x, y, null, null])], points: pts.length, hasEle: false, hasTime: false, start: null });
const quer = weg(Array.from({ length: 60 }, (_, k) => [11.36 + 0.004 * k, 47.26 - 0.0022 * k + 0.004 * Math.sin(k / 4)]));
// Rundweg mit Schleife (Acht) und Serpentinen, deren Kehren enger liegen als der Streifen breit ist
const runde = weg([
  ...Array.from({ length: 80 }, (_, k) => { const a = (2 * Math.PI * k) / 79; return [11.45 + 0.09 * Math.sin(a), 47.27 + 0.05 * Math.sin(2 * a)]; }),
  ...Array.from({ length: 40 }, (_, k) => [11.45 + (k % 2 ? 0.02 : 0), 47.27 + 0.0011 * k]),
], 'Runde');
const see = { source: 'osm', lakes: [{ rings: [[[11.40, 47.248], [11.43, 47.248], [11.43, 47.262], [11.40, 47.262]]], river: false, name: 'Testsee im Tal' }], rivers: [{ pts: [[11.20, 47.262], [11.35, 47.262], [11.50, 47.283], [11.70, 47.30]], w: 1, name: 'Inn (ungefähr)' }] };
const E = (o = {}) => ({ enabled: true, style: 'insert', name: 'Testtour', ...o });

const VARIANTEN = {
  einlage: { p: { ...T, gpx: E() }, dem: tirol, water: see, track: quer },
  einlage_ohne_nasen: { p: { ...T, width: 150, gpx: E({ insert: { noses: false, play: 0.3, width: 1.6, rise: 0 } }) }, dem: tirol, track: quer },
  einlage_runde: { p: { ...T, shape: 'circle', width: 190, mount: { keyholes: true }, gpx: E() }, dem: tirol, track: runde },
  einlage_ohne_rahmen: { p: { ...T, shape: 'hex', groundWidth: 14000, center: { lat: 47.23, lon: 11.42 }, frame: { enabled: false }, gpx: E() }, dem: tirol, track: quer },
  einlage_insel: { p: { ...I, mount: { feet: true }, mark: { enabled: true, shape: 'heart', size: 12 }, gpx: E() }, dem: neu(insel.dem), water: insel.water, track: weg(Array.from({ length: 50 }, (_, k) => [13.1 + 0.013 * k, 54.4 + 0.02 * Math.sin((k - 23) / 5)])) },
  einlage_einfarbig: { p: { ...T, width: 120, gpx: E(), palette: 'manual', filaments: [{ color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' }], slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 1, text: 1, mark: 1, rock: 1, track: 1, land: 1 } }, dem: tirol, track: quer },
};

const filter = process.argv[2] || '';
const OUT = process.env.OUT || path.join(TESTS, 'tmp', 'varianten');
/** Fläche des Körpers m in der Höhe z (mm). */
const cutAt = (m, z) => G.track(m.slice(z / G.ZU));
for (const [name, v] of Object.entries(VARIANTEN)) {
  if (filter && !name.includes(filter)) continue;
  console.log(`\n${name}`);
  const t0 = Date.now();
  const res = buildModel(v.p, v.dem, v.water || null, () => {}, v.track);
  const rep = reportOf(res), m = res.meta, p = res.params, ins = m.insert;
  const pl = res.plates[res.plates.length - 1], strip = pl.objects[0].parts[0];
  console.log(`  ${Date.now() - t0} ms · Karte ${rep.plates[0].swaps} Wechsel · Streifen ${ins.size.join(' × ')} × ${ins.height} mm, ${ins.pieces} Stück(e), ${ins.noses} Nasen, ~${rep.plates[res.plates.length - 1].material_g} g`);
  for (const w of res.warnings) console.log('  Hinweis: ' + w);
  ok(rep.issues.length === 0, 'Netze geschlossen, keine Überschneidung' + (rep.issues.length ? ': ' + rep.issues.join('; ') : ''));
  ok(pl.name === 'Strecke' && pl.objects.length === 1 && pl.swaps.swaps === 0 && !pl.primeTower, 'Strecke auf eigener Platte, einfarbig, ohne Reinigungsturm');
  ok(res.plates[0].objects[0].parts.every((q) => !q.key.includes('track')), 'auf der Karte selbst ist nichts von der Strecke gedruckt');
  const b = G.bbox3(strip.mesh);
  ok(Math.abs(b[2]) < 1e-6 && b[5] > 1, `Streifen steht eben auf dem Druckbett (Unterkante ${b[2].toFixed(3)} mm)`);
  const zW = m.heights.sole, play = ins.play;
  const map = res.plates[0].objects[0].parts.map((q) => q.mesh);
  const inPlace = G.translate3(strip.mesh, 0, 0, zW);
  const clash = map.reduce((s, q) => s + G.vol3(G.inter3(q, inPlace)), 0);
  if (ins.noses) {
    // Nur die Nasen greifen in die Wand, jede um höchstens NOSE − play
    ok(clash > 0 && clash < ins.noses * (EINLAGE.NOSE - play + 0.02) * 1.0 * ins.height, `${ins.noses} Klemmnasen greifen zusammen ${clash.toFixed(2)} mm³ in die Wand`);
  } else ok(clash < 0.01, `ohne Nasen berührt der Streifen die Karte nirgends (${clash.toFixed(3)} mm³)`);
  // Spiel ringsum: unter den Nasen gemessen; Karte dort schneiden und den Streifen fast um das Spiel aufweiten
  for (const dz of [0.5, 0.9]) {
    const s = cutAt(inPlace, zW + dz), land = G.union2(map.map((q) => cutAt(q, zW + dz)));
    const eng = (d) => G.inter2(G.offset2(s, d, 'Round', 24), land).area();
    if (dz < EINLAGE.NOSE_FROM || !ins.noses) ok(eng(play - 0.04) < 0.05 && eng(play + 0.25) > 1, `Höhe ${dz} mm über dem Sockel: ringsum ${play} mm Spiel`);
    // Die Nut reicht bis auf den Sockel: über der ganzen Fläche des Streifens ist kein Gelände
    ok(G.inter2(G.offset2(s, -0.35), land).area() < 0.02, `Höhe ${dz} mm: Nut frei bis auf den Sockel`);
    // Geländewände neben der Nut
    const nah = G.inter2(land, G.offset2(s, 3)), dünn = G.thinArea(nah, 0.6);
    ok(dünn < 1.5, `Höhe ${dz} mm: keine hauchdünnen Geländewände an der Nut (${dünn.toFixed(2)} mm² unter 0,6 mm)`);
  }
  // Der Sockel ist unter der Nut geschlossen
  const sole = cutAt(G.union3(map), zW - 0.1), full = G.inter2(cutAt(inPlace, zW + 0.3), G.offset2(sole, 0.01));
  ok(Math.abs(full.area() - cutAt(inPlace, zW + 0.3).area()) < 0.05, 'Sockel unter der Nut geschlossen');
  if (name === 'einlage') {
    ok(p.filaments.map((f) => f.label + (f.kind === 'PLA' ? ' Basic' : '')).join() === 'Weiß,Marineblau,Grau,Grün,Rot Basic' && strip.slot === 5 && !!m.zones.rock, 'Rot (PLA Basic) als fünftes Filament nur für den Streifen, Fels bleibt grau');
    ok(res.plates[0].layers.every((l) => !l.includes(5)), 'kein Rot auf der Platte der Karte');
    const ohne = buildModel({ ...v.p, gpx: { enabled: false } }, v.dem, v.water);
    ok(Math.abs(ohne.plates[0].swaps.swaps - rep.plates[0].swaps) <= 3, `Farbwechsel wie ohne Strecke (${rep.plates[0].swaps} statt ${ohne.plates[0].swaps.swaps})`);
    const rot = buildModel({ ...v.p, gpx: { ...v.p.gpx, style: 'color' } }, v.dem, v.water, () => {}, v.track);
    console.log(`  zum Vergleich: aufgedruckt in Rot ${rot.plates[0].swaps.swaps} Farbwechsel`);
    // Oberkante: an vielen Stellen des Streifens Gelände + 0,8 mm (Gelände aus dem Modell ohne Strecke)
    const g0 = G.union3(ohne.plates[0].objects[0].parts.map((q) => q.mesh));
    let n = 0, bad = 0;
    for (const z of [3, 5, 7, 9, 11]) {
      const a = cutAt(inPlace, z + 0.8), h = G.inter2(cutAt(g0, z), cutAt(inPlace, zW + 0.5)); // Streifen in Höhe z + 0,8 = Gelände in Höhe z
      n += h.area(); bad += Math.abs(a.area() - h.area());
    }
    ok(n > 50 && bad / n < 0.12, `Oberkante folgt dem Gelände mit ${ins.rise} mm Abstand (Abweichung ${((100 * bad) / n).toFixed(1)} % der Schnittflächen)`);
  }
  if (name === 'einlage_runde') {
    ok(res.plates[0].objects[0].parts.length >= 3 && ins.pieces === 1, 'Rundweg mit Schleife und Serpentinen: ein zusammenhängender Streifen');
    const holes = cutAt(strip.mesh, 1).toPolygons().length - 1;
    ok(holes >= 2, `Gelände innerhalb der Schleifen bleibt stehen (${holes} Inseln)`);
  }
  if (name === 'einlage_ohne_rahmen') ok(b[3] - b[0] > 100 && res.plates.length === 2, 'ohne Rahmen läuft der Streifen bis an die Kante');
  if (name === 'einlage_insel') {
    ok(res.plates.map((q) => q.name).join() === 'Topografie,Standfüße,Strecke', 'Platten: Karte, Standfüße, Strecke');
    ok(!!m.mark && ins.pieces === 2, 'an der Markierung unterbrochen: zwei Stücke, das Herz bleibt ganz');
    ok(res.plates[0].layers.flat().every((s) => s !== p.slots.track), 'kein Rot auf der Karte');
  }
  if (name === 'einlage_einfarbig') ok(res.plates[0].swaps.swaps === 0 && strip.slot === 1, 'einfarbig: Streifen in derselben Farbe auf eigener Platte');

  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
  for (const [fn, q] of Object.entries(makeStlFiles(res))) fs.writeFileSync(path.join(dir, 'stl', fn), q);
  fs.writeFileSync(path.join(dir, `${name}.3mf`), projectFile(res).bytes);
  const layout = res.plates.map((q, i) => ({ plate: i + 1, name: q.name, primeTower: q.primeTower, towerPos: q.towerPos, objects: q.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((x) => ({ name: x.name, slot: x.slot })) })) }));
  fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout, settings: PRINT_SETTINGS }, null, 1));
  G.freeAll();
}
if (!filter) {
  console.log('\nOhne Modell');
  const zack = Array.from({ length: 200 }, (_, k) => [k * 0.2, (k % 2) * 0.4]);
  const glatt = smoothPath(zack);
  ok(Math.hypot(glatt[0][0], glatt[0][1]) < 1e-9 && Math.abs(glatt[glatt.length - 1][0] - 39.8) < 0.3, 'Glättung: Anfang und Ende bleiben');
  ok(glatt.slice(5, -5).every(([, y]) => Math.abs(y - 0.2) < 0.1), 'Glättung: Zacken aus GPS-Rauschen sind weg');
  ok(withDefaults({ gpx: { enabled: true, style: 'color' } }).filaments.length === 4 && withDefaults({ gpx: { enabled: true } }).filaments.length === 5, 'aufgedruckt: vier Farben; zum Einschieben: Rot kommt dazu');
  // Versatz mit Gegenprobe: Auch wenn Clipper verkehrt herum rechnet, wird die Nut weiter als der Streifen
  const form = G.union2([G.diff2(G.circle2(20, 64), G.circle2(17, 64)), G.circle2(6, 48), G.circle2(4, 48, 40, 5)]); // Ring, Insel im Ring, Stück daneben
  for (const d of [0.2, -0.2]) {
    const gut = G.offset2(form, d, 'Round', 32), falsch = grow(form, d, 'Round', 32, (a, e, j, n) => G.offset2(a, -e, j, n));
    ok(Math.abs(gut.area() - falsch.area()) < 0.01 && G.diff2(gut, falsch).area() < 0.01 && grow(form, d).area() === gut.area(), `Versatz ${d}: verkehrtes Ergebnis erkannt und neu gerechnet (${gut.area().toFixed(2)} mm²)`);
  }
  // außerhalb der Karte: kein Streifen, Hinweis
  const r = buildModel({ ...T, width: 100, detail: 'low', gpx: E() }, tirol, null, () => {}, weg([[12.4, 48.1], [12.5, 48.2]]));
  ok(!r.meta.insert && r.plates.length === 1 && r.warnings.some((w) => /außerhalb der Karte/.test(w)), 'Strecke außerhalb der Karte: Hinweis statt leerer Platte');
}
done('test_einlage');
