// Karteninhalt: Was bis 3.8 auf Karten fehlte oder zu viel war (seit 3.9) – Node, ohne Netz, künstliche Orte:
//   A. Haus in einer schmalen Baulücke, das nur OpenStreetMap kennt
//   B. Plätze mit Insel (Fläche mit Loch), Weinberge, Obstwiesen und Spielplätze als Relation
//   C. Siedlungsflächen großer Ausschnitte, auch wenn ein einzelnes Gebäude in den Daten steckt
//   D. Kapelle mit Dachreiter, Turm mit Laterne, Turm und Burg als dünner Ring
//   E. Fuß- und Radwegbrücken über Gewässer, wo die Wege selbst entfallen (ab 1:8.000)
//   F. Flüsse zwischen Häuserblöcken (ab 1:11.000)
//   G. Zitadelle Spandau: Die Bodenplatte des amtlichen Modells ist kein Gebäude
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_inhalt.mjs
import { setup } from './lib.mjs';
import * as G from '../src/core/geo.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { parseOverpass, buildQuery } from '../src/core/osm.js';
import { makeReport } from '../src/core/export.js';

await setup();
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };

const C = { lat: 54.09, lon: 12.13 };
const orte = (c) => { const ky = (Math.PI / 180) * 6371008.8, kx = ky * Math.cos((c.lat * Math.PI) / 180); return ([x, y]) => ({ lat: c.lat + y / ky, lon: c.lon + x / kx }); };
let at = orte(C), id = 0;
const zu = (r) => [...r, r[0]];
const weg = (pts, tags, geschlossen = true) => ({ type: 'way', id: ++id, tags, geometry: (geschlossen ? zu(pts) : pts).map(at) });
const rel = (aussen, innen, tags) => ({ type: 'relation', id: ++id, tags: { type: 'multipolygon', ...tags }, members: [...aussen.map((r) => ({ type: 'way', ref: ++id, role: 'outer', geometry: zu(r).map(at) })), ...innen.map((r) => ({ type: 'way', ref: ++id, role: 'inner', geometry: zu(r).map(at) }))] });
const kasten = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const kreis = (x, y, r, n = 20) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
const amt = (name, ring, h) => ({ id: name, base: 0, faces: [[ring.flatMap((q) => { const g = at(q); return [g.lat, g.lon, h]; })]] });
const karte = (elemente, breite, opt = {}, lod2 = null, center = C) => buildModel(parseOverpass(JSON.stringify({ version: 0.6, elements: elemente })), {
  name: 'Test', center, groundWidth: breite, width: 210, shape: 'square', terrain: { enabled: false }, text: { top: '', bottom: '' }, marker: { enabled: false }, ...opt,
}, () => {}, lod2 ? { lod2: { sources: ['test'], label: 'Test', credits: [], buildings: lod2 } } : {});
/** Fläche (mm²) eines Teils knapp über dem Land (Wasser: über seiner Unterkante), auf Wunsch nur im Kasten (m). */
const flaeche = (res, key, box = null) => {
  const s = res.meta.dims.innerW / res.meta.groundW;
  let a = 0;
  for (const q of res.assembled) {
    if (q.key !== key) continue;
    const b = G.bbox3(q.mesh), z = ((key === 'water' ? b[2] : Math.max(b[2], res.meta.heights.land)) + 0.1) / G.ZU, cs = q.mesh.slice(z), o = q.offset || [0, 0, 0];
    a += box ? G.inter2(cs, G.rect2((box[2] - box[0]) * s, (box[3] - box[1]) * s, ((box[0] + box[2]) / 2) * s - o[0], ((box[1] + box[3]) / 2) * s - o[1])).area() : cs.area();
  }
  return a;
};
const mm2 = (res) => (res.meta.dims.innerW / res.meta.groundW) ** 2; // mm² je m²
const sauber = (res) => { const r = makeReport(res); return r.issues.length ? r.issues.join('; ') : ''; };

// ---------------------------------------------------------------------------
console.log('A. Baulücken');
for (const [gw, b] of [[1000, 8], [1500, 8], [2000, 8], [2000, 14]]) {
  const el = [weg(kasten(-20 - b / 2, 0, -b / 2, 12), { building: 'yes' }), weg(kasten(-b / 2, 0, b / 2, 12), { building: 'apartments', 'building:levels': '4' }), weg(kasten(b / 2, 0, 20 + b / 2, 12), { building: 'yes' })];
  const r = karte(el, gw, {}, [amt('a', kasten(-20 - b / 2, 0, -b / 2, 12), 12), amt('b', kasten(b / 2, 0, 20 + b / 2, 12), 12)]);
  const soll = b * 12 * mm2(r), ist = flaeche(r, 'buildings', [-b / 2, 0, b / 2, 12]);
  ok(r.meta.counts.buildingsOsm === 1 && ist > 0.9 * soll && !sauber(r), `${gw} m Breite, Lücke ${b} m: Haus steht ganz da (${ist.toFixed(2)} von ${soll.toFixed(2)} mm²)`);
}
{
  const r = karte([weg(kasten(-10, 0, 10, 12), { building: 'yes' }), weg(kasten(10, 0, 12, 5), { building: 'shed' })], 1500, {}, [amt('a', kasten(-10, 0, 10, 12), 12)]);
  ok(!r.meta.counts.buildingsOsm, 'dasselbe Haus und ein 10-m²-Anbau kommen nicht doppelt');
}

// ---------------------------------------------------------------------------
console.log('B. Flächen mit Loch');
{
  const q = buildQuery([54, 12, 54.01, 12.01]), m = buildQuery([54, 12, 54.01, 12.01], { detail: 'medium' }), l = buildQuery([54, 12, 54.01, 12.01], { detail: 'low' }), c = buildQuery([54, 12, 54.01, 12.01], { detail: 'coarse' });
  ok(/relation\["highway"\]\["type"="multipolygon"\]/.test(q) && [m, l].every((x) => /relation\["highway"~"[^"]*pedestrian/.test(x)) && !/relation\["highway"/.test(c), 'Abfrage holt Plätze als Relation (außer bei den größten Ausschnitten)');
  ok(/relation\["landuse"~"[^"]*orchard\|vineyard/.test(q) && /relation\["leisure"~"[^"]*playground/.test(q), 'Abfrage holt Obstwiesen, Weinberge und Spielplätze als Relation');
  for (const [breite, name] of [[1000, 'mit Wegen'], [2200, 'ohne Fußwege'], [3500, 'Häuserblöcke']]) {
    const r = karte([rel([kasten(-40, -30, 40, 30)], [kasten(-10, -10, 10, 10)], { highway: 'pedestrian' })], breite);
    const a = flaeche(r, 'roads') / mm2(r);
    ok(a > 4000 && a < 4800, `Platz 80 × 60 m mit Insel 20 × 20 m, ${breite} m Karte (${name}): ${Math.round(a)} von 4.400 m²`);
  }
  const r = karte([rel([kasten(-60, -30, 60, 30)], [kasten(-15, -15, 15, 15)], { landuse: 'vineyard' })], 1500);
  ok(Math.abs(flaeche(r, 'green') / mm2(r) - 6300) < 300, 'Weinberg mit Loch ist grün, das Loch nicht');
}

// ---------------------------------------------------------------------------
console.log('C. Siedlungsflächen');
{
  const flaechen = [weg(kasten(-2500, -2500, -300, 2500), { landuse: 'residential' }), weg(kasten(300, -2500, 2500, 2500), { landuse: 'industrial' })];
  const allein = karte(flaechen, 9000), dazu = karte([...flaechen, weg(kasten(-900, 0, -880, 20), { building: 'yes', landuse: 'residential' })], 9000);
  const a = flaeche(allein, 'buildings'), b = flaeche(dazu, 'buildings');
  ok(allein.meta.lod.blocks && a > 5000 && Math.abs(a - b) < 1, `9 km: Siedlungsflächen ${a.toFixed(0)} mm², mit einem einzelnen Haus in den Daten ${b.toFixed(0)} mm²`);
  // Daten eines kleineren Ausschnitts (Häuser geladen): Dann zählen die Häuser
  const viele = []; for (let i = -20; i < 20; i++) for (let j = -20; j < 20; j++) viele.push(weg(kasten(i * 60, j * 60, i * 60 + 30, j * 60 + 30), { building: 'yes' }));
  const h = karte([...viele, weg(kasten(3000, 3000, 3100, 3100), { landuse: 'residential' })], 9000);
  ok(!h.meta.counts.builtUp && flaeche(h, 'buildings') > 100, 'viele Häuser und eine kleine Siedlungsfläche: Die Häuser bleiben');
}

// ---------------------------------------------------------------------------
console.log('D. Kleine Bauwerke');
{
  const vol = (r) => r.assembled.filter((q) => q.key === 'buildings').reduce((s, q) => s + G.vol3(q.mesh), 0);
  for (const breite of [1000, 1500]) {
    const kapelle = [weg(kasten(0, 0, 9, 8), { building: 'chapel', height: '8' })], reiter = weg(kasten(3.2, 2.7, 5.7, 5.2), { 'building:part': 'bell_tower', height: '13' });
    const ohne = vol(karte(kapelle, breite)), mit = vol(karte([...kapelle, reiter], breite));
    ok(ohne > 0.5 && mit >= 0.95 * ohne, `Kapelle 9 × 8 m mit Dachreiter, ${breite} m Karte: ${mit.toFixed(2)} mm³ (ohne Dachreiter ${ohne.toFixed(2)})`);
    const turm = [weg(kreis(0, 0, 5.5), { building: 'tower', height: '30' })], laterne = weg(kreis(0, 0, 3), { 'building:part': 'yes', height: '35', min_height: '30' });
    const t0 = vol(karte(turm, breite)), t1 = vol(karte([...turm, laterne], breite));
    ok(t0 > 1 && t1 >= 0.95 * t0, `Turm 11 m mit Laterne, ${breite} m Karte: ${t1.toFixed(2)} mm³ (ohne ${t0.toFixed(2)})`);
  }
  for (const breite of [600, 1000, 1500, 1900, 2600]) {
    const voll = vol(karte([weg(kreis(0, 0, 6), { building: 'yes', height: '20' })], breite)), r = karte([rel([kreis(0, 0, 6)], [kreis(0, 0, 3)], { building: 'yes', height: '20' })], breite), ring = vol(r);
    ok(ring > 0.5 * voll && ring < 1.6 * voll && !sauber(r), `Turm 12 m mit 3 m dicker Mauer, ${breite} m Karte (1:${r.meta.ratio}): ${ring.toFixed(1)} mm³ (voll ${voll.toFixed(1)})`);
  }
  const burg = karte([rel([kreis(0, 0, 20)], [kreis(0, 0, 17)], { building: 'yes', height: '20' })], 1500), hof = flaeche(burg, 'buildings', [-8, -8, 8, 8]);
  ok(flaeche(burg, 'buildings') > 3 && hof < 0.01, 'Rundburg 40 m: Mauer da, Hof frei');
  const block = karte([rel([kasten(-40, -40, 40, 40)], [kasten(-26, -26, 26, 26)], { building: 'yes', height: '20' })], 1500);
  ok(Math.abs(flaeche(block, 'buildings') / mm2(block) - 3696) < 60, 'Wohnblock mit Hof bleibt genau, wie er war');
}

// ---------------------------------------------------------------------------
console.log('E. Fußgängerbrücken');
{
  const fluss = weg(kasten(-900, -20, 900, 20), { natural: 'water', water: 'river' });
  const bruecke = weg([[0, -30], [0, 30]], { highway: 'footway', bridge: 'yes' }, false), pfad = weg([[60, -200], [60, -30]], { highway: 'footway' }, false), graben = weg([[200, 100], [200, 104]], { highway: 'path', bridge: 'yes' }, false);
  ok(['medium', 'low'].every((d) => /way\["highway"~"\^\(footway[^"]*"\]\["bridge"\]\["bridge"!="no"\]/.test(buildQuery([54, 12, 54.01, 12.01], { detail: d }))), 'Abfrage holt Brücken von Fuß- und Radwegen');
  for (const breite of [1400, 1600, 2500, 5000]) {
    const r = karte([fluss, bruecke, pfad, graben], breite), kurz = breite <= 1456;
    const a = flaeche(r, 'roads', [-20, -30, 20, 30]), w = flaeche(r, 'roads', [40, -200, 80, -40]), g = flaeche(r, 'roads', [180, 90, 220, 115]);
    ok(a > (kurz ? 1 : 0.9 * 40 * Math.sqrt(mm2(r)) * 0.5) && (kurz ? w > 0 : !w && !g) && !sauber(r), `${breite} m Karte (1:${r.meta.ratio}): Brücke über den Fluss ${a.toFixed(2)} mm², Fußweg ${w ? 'da' : 'entfällt'}`);
  }
  const aus = karte([fluss, bruecke], 2500, { include: { roads: false } });
  ok(!flaeche(aus, 'roads'), 'ohne Straßen auch keine Brücken');
}

// ---------------------------------------------------------------------------
console.log('F. Flüsse zwischen Häuserblöcken');
{
  const stadt = (b) => {
    const el = [];
    for (let i = -40; i < 40; i++) for (const s of [-1, 1]) for (let j = 0; j < 12; j++) { const y = s * (b / 2 + 3 + j * 16), y2 = y + s * 12; el.push(weg(kasten(i * 14, Math.min(y, y2), i * 14 + 12, Math.max(y, y2)), { building: 'yes', height: '12' })); }
    return el;
  };
  for (const [b, breite] of [[15, 2500], [15, 3500], [20, 5000], [30, 5000]]) {
    const fluss = weg(kasten(-3000, -b / 2, 3000, b / 2), { natural: 'water', water: 'river' }), linie = weg([[-3000, 0], [3000, 0]], { waterway: 'river' }, false);
    const leer = flaeche(karte([fluss, linie], breite), 'water', [-500, -200, 500, 200]), r = karte([...stadt(b), fluss, linie], breite), voll = flaeche(r, 'water', [-500, -200, 500, 200]);
    ok(leer > 1 && voll > 0.95 * leer && !sauber(r), `Fluss ${b} m, ${breite} m Karte (1:${r.meta.ratio}): ${Math.round((100 * voll) / leer)} % sichtbar`);
  }
  const fluss = weg(kasten(-3000, -10, 3000, 10), { natural: 'water', water: 'river' }), haus = weg(kasten(-15, -30, 15, 30), { building: 'yes', height: '12' });
  ok(flaeche(karte([fluss, haus], 2500), 'buildings', [-15, -8, 15, 8]) > 0.8 * 30 * 16 * mm2(karte([fluss, haus], 2500)), 'ein Haus, das über dem Fluss steht, bleibt ganz');
}

// ---------------------------------------------------------------------------
console.log('G. Zitadelle Spandau');
{
  const S = { lat: 52.540252, lon: 13.21179 };
  at = orte(S);
  const platte = { id: 'platte', base: 0, faces: [amt('p', kasten(-100, -90, 240, 260), 1.7).faces[0], amt('q', kasten(100, 100, 110, 110), 4.5).faces[0]] };
  const lod = [platte, amt('turm', kreis(0, 0, 6), 31.8), amt('palas', kasten(-47, -74, 23, -40), 14.8)];
  const mit = karte([], 1500, {}, lod, S), ohne = karte([], 1500, { landmarks: { enabled: false } }, lod, S);
  ok(flaeche(ohne, 'buildings', [40, 40, 90, 90]) > 1 && !flaeche(mit, 'buildings', [40, 40, 90, 90]), 'Hof ist frei (mit abgeschalteten Wahrzeichen wie bisher)');
  ok(flaeche(mit, 'buildings', [-8, -8, 8, 8]) > 1 && flaeche(mit, 'buildings', [-47, -74, 23, -40]) > 10 && mit.meta.landmarks.some((x) => x.k === 'X24'), 'Juliusturm und Häuser stehen, die Zitadelle zählt als Wahrzeichen');
}
console.log(fails ? `\n${fails} Fehler` : '\nAlles in Ordnung.');
process.exit(fails ? 1 : 0);
