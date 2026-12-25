// Ausschnitte mit Besonderheiten (seit 3.9; Node, Netz nachgebildet):
//   1. Ländersuche: Hauptland statt des Kastens um alle Überseegebiete
//   2. Datumsgrenze: Karten über 180° Länge (Fidschi) sind dieselben wie an anderer Stelle
//   3. Hoher Norden: Mapterhorn (auch GLO-30) statt der feinen Terrain Tiles; Aufträge bis 3.8 wie damals
//   4. Große Seen über 60 km Kartenbreite aus OpenStreetMap, der Rest aus Natural Earth
//   5. Land unter dem Meeresspiegel
//   6. Vulkane: Fels beginnt tiefer
// Aufruf (im Ordner quellcode): node topografie/tests/test_gebiet.mjs
import { setup, ok, done, synthIsland } from './lib.mjs';
import { hoehennetz, fein, grob } from './hoehennetz.mjs';
import { planGeometry, withDefaults, nearLon, LAKES_MAX_M } from '../src/core/proj.js';
import { chooseZoom, splitDateline, joinWater, fetchNaturalEarth, buildQuery, buildLakeQuery, mergeLakes, lakeArea, parseWater, _test } from '../src/core/data.js';
import { makeSampler } from '../src/core/sampler.js';
import { buildModel, LIFT } from '../src/core/model.js';
import { belowSea, lavaLine, lavaNear, LAVA } from '../src/core/relief.js';
import { modelLines, reliefWhy } from '../src/core/texte.js';
import { mainPart, narrowHit, needsNarrow, widthForBbox, ensureDem, ensureWater, dropFailed, wantsOfficial, officialLabels, orderJson, applyOrder } from '../src/ui/engine.js';
import { isNorth, isDateline, loadMapterhorn } from '../../stadtkarte/src/core/mapterhorn.js';
import { freeAll, vol3 } from '../../stadtkarte/src/core/geo.js';

const zahl = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const karte = (lat, lon, km, more = {}) => withDefaults({ name: 'Test', center: { lat, lon }, groundWidth: km * 1000, text: { top: 'TEST', bottom: '' }, detail: 'low', ...more });
const kasten = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];

// ---------------------------------------------------------------------------
console.log('1. Ländersuche');
{
  // Umrisse von Nominatim, stark vereinfacht: das Hauptland als Vieleck, der Rest als Kästen
  const L = {
    Frankreich: { bb: [-50.22, -178.39, 51.31, 172.31], g: [[[-5.5, 48.4], [-1.6, 45.7], [-1.8, 43.4], [3.4, 42.3], [7.6, 43.6], [7, 45.2], [6.1, 46.1], [8.2, 48.9], [2.6, 51.3], [-1.8, 49.8]], kasten(8.3, 41.3, 9.8, 43.2), kasten(-54.6, 2.1, -51.5, 6), kasten(55, -21.6, 56.1, -20.7), kasten(162.6, -23.2, 168.4, -17.7), kasten(-148.9, -17.4, -142.6, -14.7), kasten(-178.4, -14.6, -177.8, -14)], want: [41.3, -5.5, 51.3, 9.8] },
    Niederlande: { bb: [11.78, -70.27, 53.75, 7.23], g: [[[3.1, 51.6], [5.8, 50.8], [6.2, 51.4], [7.1, 52.4], [7.2, 53.3], [6.4, 53.7], [4.4, 52.9]], kasten(-69.4, 11.8, -68, 12.6), kasten(-63.5, 17.3, -62.8, 18.1)], want: [50.8, 3.1, 53.7, 7.2] },
    Norwegen: { bb: [-54.65, -9.68, 81.03, 34.69], g: [[[4.1, 61.1], [4.5, 59.2], [7.1, 57.8], [10.6, 58.8], [12.4, 61.6], [14.5, 65.5], [18.1, 68.5], [24.9, 68.6], [31.8, 70], [28.4, 71.4], [17.5, 70], [11.3, 67.5], [6, 63]], [[9.4, 78.9], [12.6, 78], [13.5, 77.1], [16.8, 76.2], [18.7, 77.3], [21.4, 76.7], [25.9, 77.7], [22.6, 78.8], [29.3, 80], [27.2, 80.6], [21, 81], [14.1, 80.2], [9.5, 79.8]], kasten(-9.7, 70.6, -7.3, 71.3), kasten(2.9, -54.7, 3.8, -54.2)], want: [57.8, 4.1, 71.4, 31.8] },
    Neuseeland: { bb: [-52.82, -179.06, -29.03, 179.36], g: [[[166.1, -45.9], [167.8, -47.7], [171.4, -44.6], [175.3, -41.8], [178.8, -37.7], [172.7, -34.2], [174.2, -37.1], [171, -42.2]], kasten(-177.2, -44.6, -175.5, -43.3), kasten(165.6, -51.1, 166.7, -50.3), kasten(-178.8, -30.7, -178.2, -30)], want: [-47.7, 166.1, -34.2, 178.8] },
    Fidschi: { bb: [-21.94, -180, -12.26, 180], g: [kasten(176.7, -19.8, 180, -15.5), kasten(-180, -21.2, -178, -15.5), kasten(176.7, -12.7, 177.4, -12.3), kasten(174.4, -21.9, 174.9, -21.5)], want: [-21.2, 176.7, -15.5, 182] },
    Portugal: { bb: [29.83, -31.56, 42.15, -6.19], g: [[[-9.8, 39.5], [-9.3, 37], [-7.4, 36.8], [-6.9, 38.2], [-6.2, 41.6], [-8.3, 42.2], [-9.2, 41.9]], kasten(-29.1, 38.2, -26.8, 39.3), kasten(-26.1, 36.7, -24.5, 38.1), kasten(-17.5, 32.2, -16, 33.3)], want: [36.8, -9.8, 42.2, -6.2] },
    Spanien: { bb: [27.43, -18.39, 43.99, 4.59], g: [[[-9.6, 43], [-7.5, 37.6], [-6.2, 36], [-1.7, 36.8], [0.5, 38.7], [3.6, 42], [-1.8, 43.4], [-6.3, 44]], kasten(2, 38.9, 4.6, 40.3), kasten(0.9, 38.4, 1.9, 39.3), kasten(-14.7, 27.8, -13.1, 29.9), kasten(-17.6, 27.8, -15.9, 28.8)], want: [36, -9.6, 44, 4.6] },
    USA: { bb: [-14.76, -180, 71.59, 180], g: [[[-125.1, 48.2], [-124.1, 39.7], [-117.1, 32.5], [-97.2, 25.9], [-80.1, 25], [-75.9, 34.9], [-66.9, 44.8], [-83.1, 41.9], [-94.7, 49.4]], [[-171.6, 52.5], [-157.1, 56.3], [-130.1, 55], [-141, 60.3], [-141, 69.7], [-157, 71.6], [-166.7, 69]], kasten(-160.8, 18.7, -154.6, 22.4), kasten(144.4, 13, 146, 20.8)], want: [25, -125.1, 49.4, -66.9] },
  };
  for (const [land, { bb, g, want }] of Object.entries(L)) {
    const geo = { type: 'MultiPolygon', coordinates: g.map((r) => [r]) }, m = mainPart(geo);
    ok(m.bbox.every((v, i) => Math.abs(v - want[i]) < 0.11), `${land}: ${m.bbox.map((v) => zahl(v)).join(' / ')}`);
    const it = { osm: 'R1', bbox: [bb[0], bb[1], bb[2], bb[3]], lat: 1, lon: 1, short: land };
    globalThis.fetch = async (u) => (/lookup.*osm_ids=R1/.test(u) ? new Response(JSON.stringify([{ geojson: geo }])) : new Response('', { status: 404 }));
    const p = karte(50, 10, 100), w0 = widthForBbox(p, it.bbox), n = await narrowHit(it), w1 = widthForBbox(p, n.bbox);
    ok(needsNarrow(it) && w1 < w0 && Math.abs(n.lon) <= 180 && n.lat > m.bbox[0] && n.lat < m.bbox[2], `… Kartenbreite ${w1 / 1000} statt ${w0 / 1000} km, Mitte ${zahl(n.lat)}, ${zahl(n.lon)}`);
  }
  const it = { osm: 'R2', bbox: [-20, -180, 40, 180], lat: 1, lon: 2 };
  globalThis.fetch = async () => new Response('', { status: 503 });
  ok(await narrowHit(it) === it, 'Dienst antwortet nicht: Treffer bleibt, wie er ist');
  let n = 0; globalThis.fetch = async () => { n++; return new Response('[]'); };
  const klein = { osm: 'R3', bbox: [47.27, 5.87, 55.1, 15.04], lat: 51, lon: 10 }, italien = { osm: 'R4', bbox: [35.29, 6.63, 47.09, 18.78] };
  ok(await narrowHit(klein) === klein && await narrowHit(italien) === italien && await narrowHit({ ...it, osm: null }) && n === 0, 'Deutschland, Italien und Koordinaten: keine Nachfrage');
}

// ---------------------------------------------------------------------------
console.log('2. Datumsgrenze');
await setup();
{
  ok(nearLon(-179.9, 179.9) === 180.1 && nearLon(179.9, -179.9) === -180.1 && nearLon(12, 11) === 12, 'Längen laufen über ±180° weiter');
  const p = karte(-16.85, 180, 50), b = planGeometry(p).bbox;
  ok(b[3] - b[1] < 0.6 && Math.abs((b[1] + b[3]) / 2 - 180) < 1e-6, `Taveuni 50 km: Bereich ${zahl(b[1], 2)}° bis ${zahl(b[3], 2)}° (bis 3.8 einmal um die Erde)`);
  const t = splitDateline(b);
  ok(t.length === 2 && t[0].box[3] === 180 && t[1].box[1] === -180 && t[1].shift === 360 && t.every((x) => x.box[1] < x.box[3] && x.box[1] >= -180 && x.box[3] <= 180), 'Abfrage in zwei Teilen, beide zwischen −180° und 180°');
  ok(t.every((x) => buildQuery(x.box, 100).split('(').every((s) => !/1[89]\d\.[1-9]/.test(s))), '… keine Länge über 180° in der Abfrage');
  ok(splitDateline([47, 11, 48, 12]).length === 1 && splitDateline([47, 11, 48, 12])[0].shift === 0, 'anderswo eine Abfrage wie bisher');

  // dieselbe Insel bei 12° und bei 180° Länge: gleiches Modell
  const bei = (lon) => { const s = synthIsland({ lat: -16.85, lon }, 50); return s; };
  const bau = (lon, water, dem) => { const r = buildModel(karte(-16.85, lon, 50, { text: { top: '', bottom: '' } }), dem, water), v = r.plates[0].objects[0].parts.map((q) => [q.key, vol3(q.mesh)]), o = { v: Object.fromEntries(v), lo: r.meta.lo, hi: r.meta.hi, sea: r.meta.sea, w: r.warnings }; freeAll(); return o; };
  const A = bei(12), B = bei(180);
  // Natural Earth: an der Datumsgrenze geteilt, östlich davon mit negativen Längen
  const teilen = (rings) => {
    const cut = (r, west) => { const o = []; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], ia = west ? a[0] <= 180 : a[0] >= 180, ic = west ? c[0] <= 180 : c[0] >= 180; if (ia) o.push(a); if (ia !== ic) { const f = (180 - a[0]) / (c[0] - a[0]); o.push([180, a[1] + (c[1] - a[1]) * f]); } } return o; };
    return [cut(rings[0], true), cut(rings[0], false).map(([x, y]) => [x - 360, y])].filter((r) => r.length > 2).map((r) => [[...r, r[0]]]);
  };
  const FC = (features) => new Response(JSON.stringify({ features }));
  globalThis.fetch = async (u) => {
    if (/_land/.test(u)) return FC(B.water.sea.land.map((q) => ({ geometry: { type: 'MultiPolygon', coordinates: teilen(q) }, properties: {} })));
    if (/lakes/.test(u)) return FC(B.water.lakes.map((l) => ({ geometry: { type: 'MultiPolygon', coordinates: teilen(l.rings) }, properties: {} })));
    throw new Error('unbekannte Datei ' + u); // Flüsse werden nicht geladen (test_fluesse.mjs)
  };
  const box = planGeometry(karte(-16.85, 180, 50)).bbox, ne = await fetchNaturalEarth(box, 'ne10', -16.85, 50000);
  ok(ne.sea.land.length >= 3 && ne.sea.land.flat(2).some((c) => c[0] > 180.05) && ne.sea.land.flat(2).every((c) => c[0] > 179 && c[0] < 181), `Natural Earth: beide Hälften im Bereich (${ne.sea.land.length} Stücke)`);
  const a = bau(12, A.water, A.dem), dem = { ...B.dem }; // Raster läuft über 180° weiter
  const s = makeSampler(B.dem);
  ok(Number.isFinite(s(-16.85, 180.1)) && Number.isFinite(s(-16.85, 179.9)), 'Höhenraster gilt beiderseits');
  // Kachelraster: Spalten laufen über die Datumsgrenze weiter
  const n = 2 ** 9, tiles = { kind: 'tiles', z: 9, tx0: n - 1, ty0: 279, w: 512, h: 256, data: Float32Array.from({ length: 512 * 256 }, (_, q) => q % 512) }, ts = makeSampler(tiles);
  ok(Math.abs(ts(-16.7, 179.9999) - 255.5) < 0.6 && Math.abs(ts(-16.7, -179.9999) - 255.5) < 0.6 && Math.abs(ts(-16.7, -179.8) - ts(-16.7, 180.2)) < 1e-6, 'Kachelraster: −179,8° und 180,2° sind derselbe Ort');
  const b2 = bau(180, { source: 'ne10', sea: ne.sea, lakes: B.water.lakes, rivers: B.water.rivers }, dem);
  ok(a.sea && b2.sea && Math.abs(a.hi - b2.hi) < 1 && Object.keys(a.v).join() === Object.keys(b2.v).join() && Object.keys(a.v).every((k) => Math.abs(a.v[k] - b2.v[k]) < 0.01 * a.v[k] + 2), `gleiches Modell wie bei 12° Länge (${Object.keys(a.v).map((k) => `${k} ${zahl(a.v[k])}/${zahl(b2.v[k])}`).join(', ')} mm³)`);

  // OpenStreetMap: Küste in zwei Antworten, an der Grenze verschiedene Knoten
  const ring = B.water.sea.land[0][0], ost = [], west = [];
  const k0 = ring.findIndex((c, i) => c[0] > 180 && ring[(i + ring.length - 1) % ring.length][0] <= 180), R = ring.slice(k0).concat(ring.slice(0, k0));
  for (const c of R) (c[0] > 180 ? ost : west).push(c);
  const y1 = R[0][1], y2 = west[0][1];
  const osmOst = [[-180, y1], ...ost.map(([x, y]) => [x - 360, y]), [-180, y2]], osmWest = [[180, y2], ...west, [180, y1]];
  const teil = (pts, id) => ({ elements: [{ type: 'way', nodes: pts.map((_, i) => id + i), tags: { natural: 'coastline' }, geometry: pts.map(([lon, lat]) => ({ lon, lat })) }] });
  const j = joinWater([{ water: parseWater(teil(osmWest, 1000)), shift: 0 }, { water: parseWater(teil(osmOst, 5000)), shift: 360 }]);
  const o = bau(180, { source: 'osm', sea: { coast: j.coast }, lakes: [], rivers: [] }, dem), o12 = bau(12, { source: 'osm', sea: { coast: parseWater(teil([...A.water.sea.land[0][0], A.water.sea.land[0][0][0]].map((c) => c), 1)).coast.map((c) => ({ ...c, nodes: null })) }, lakes: [], rivers: [] }, A.dem);
  ok(!o.w.some((w) => /Küstenlinie/.test(w)) && Math.abs(o.v.water - o12.v.water) < 0.01 * o12.v.water, `Küste aus OpenStreetMap schließt sich über die Grenze (Meer ${zahl(o.v.water)} / ${zahl(o12.v.water)} mm³)`);
  // OpenStreetMap schließt solche Inseln mit einer künstlichen Küste entlang des 180. Längengrads: auf beiden Seiten, nur im
  // Osten (Taveuni, 23.12.2026) oder als Stück eines längeren Wegs
  const el = (pts, id) => teil(pts, id).elements[0], mitte = (y1 + y2) / 2;
  const nahtOst = [[-180, y2], [-180, mitte], [-180, y1]], nahtWest = [[180, y1], [180, mitte], [180, y2]];
  for (const [text, w, e] of [['auf beiden Seiten', [el(osmWest, 1000), el(nahtWest, 2000)], [el(osmOst, 5000), el(nahtOst, 6000)]], ['nur östlich', [el(osmWest, 1000)], [el(osmOst, 5000), el(nahtOst, 6000)]],
    ['im selben Weg', [el([...osmWest, ...nahtWest.slice(1)], 1000)], [el([...osmOst, ...nahtOst.slice(1)], 5000)]]]) {
    const jn = joinWater([{ water: parseWater({ elements: w }), shift: 0 }, { water: parseWater({ elements: e }), shift: 360 }]);
    const on = bau(180, { source: 'osm', sea: { coast: jn.coast }, lakes: [], rivers: [] }, dem);
    ok(jn.coast.length === 2 && !on.w.some((x) => /Küstenlinie/.test(x)) && Math.abs(on.v.water - o12.v.water) < 0.01 * o12.v.water, `… auch mit künstlicher Küste an der Grenze, ${text} (${zahl(on.v.water)} mm³)`);
  }
}
{
  // Höhen: Die Terrain Tiles stimmen an der Datumsgrenze nur bis Zoom 7
  const N = hoehennetz(), wrap = (x) => (x >= 180 ? x - 360 : x < -180 ? x + 360 : x);
  const laden = async (p, S = {}) => { S.params = p; await ensureDem(S, p, planGeometry(p)); return S; };
  const abstand = (S, f) => { const pl = planGeometry(S.params), s = makeSampler(S.dem); let d = 0; for (let k = 0; k < 900; k++) { const [la, lo] = pl.proj.toLatLon((((k % 30) + 0.5) / 30 - 0.5) * pl.dims.innerW, ((Math.floor(k / 30) + 0.5) / 30 - 0.5) * pl.dims.innerH), v = s(la, nearLon(lo, S.params.center.lon)); if (Math.abs(Math.abs(wrap(lo)) - 180) < 0.01) continue; d = Math.max(d, Number.isFinite(v) ? Math.abs(v - f(la, wrap(lo))) : Infinity); } return d; };
  ok(isDateline([-17.1, -180.2, -16.6, -179.7]) && isDateline([-17.1, 179.7, -16.6, 180.3]) && isDateline([-17, 178.7, -16.5, 178.9]) && isDateline([-17, -179.5, -16.5, -179]) && !isDateline([-39, 174, -37, 178.55]) && !isDateline([54, 12, 55, 13]), 'Datumsgrenze: letzte Kachelspalte von Zoom 8, auf beiden Seiten; das Ostkap Neuseelands gehört nicht dazu');
  for (const [ort, la, lo, km, soll] of [['Taveuni', -16.85, -179.97, 50, true], ['Taveuni', -16.85, 179.99, 12, true], ['Fidschi', -17.5, 179.2, 350, true], ['Fidschi', -17.5, 179.2, 590, true], ['Fidschi', -17.5, 179.2, 900, false], ['Nordinsel', -38.5, 175.8, 400, false]]) {
    const p = karte(la, lo, km, { detail: 'high' }), pl = planGeometry(p);
    ok(wantsOfficial(p) === soll, `${ort} ${km} km (Zoom ${chooseZoom(pl.bbox, pl.cellM)}): ${soll ? 'Mapterhorn' : 'Terrain Tiles'}`);
    N.null(); const S = await laden(p), a = abstand(S, soll ? fein : grob);
    ok(soll ? S.dem.source === 'mapterhorn' && !N.n.terrain && N.n.mapterhorn <= 36 && S.dem.w * S.dem.h < 3e6 && !S.dem.outage && S.dem.coarse.length === 1 && a < (km > 100 ? 140 : 60) : S.dem.source === 'terrain-tiles' && !N.n.mapterhorn && S.dem.z <= (isDateline(pl.bbox) ? 7 : 14) && a < 60, `… ${JSON.stringify(N.n)}, ${S.dem.w} × ${S.dem.h} Punkte, höchstens ${zahl(a)} m daneben`);
    N.null(); await laden(p, S); ok(!N.urls.length, '… noch einmal ohne neuen Abruf');
  }
  N.aus.add('mapterhorn'); const S = await laden(karte(-16.85, 179.99, 12)); N.aus.clear();
  ok(S.dem.source === 'terrain-tiles' && S.dem.z === 7 && S.dem.outage, 'Mapterhorn nicht erreichbar: Terrain Tiles mit Zoom 7, mit Hinweis');
  N.zurueck();
}

// ---------------------------------------------------------------------------
console.log('3. Hoher Norden');
{
  const N = hoehennetz();
  const laden = async (p, S = {}) => { S.params = p; await ensureDem(S, p, planGeometry(p)); return S; };
  const abstand = (S, f) => { const pl = planGeometry(S.params), s = makeSampler(S.dem); let d = 0; for (let k = 0; k < 900; k++) { const [la, lo] = pl.proj.toLatLon((((k % 30) + 0.5) / 30 - 0.5) * pl.dims.innerW, ((Math.floor(k / 30) + 0.5) / 30 - 0.5) * pl.dims.innerH), v = s(la, lo); d = Math.max(d, Number.isFinite(v) ? Math.abs(v - f(la, lo)) : Infinity); } return d; };
  ok(isNorth([59.7, 30, 60.2, 31]) && !isNorth([59.2, 17.8, 59.5, 18.4]) && !isNorth([-65, 0, -64, 1]), 'ab 59,9° Nord');
  for (const [ort, la, lo, km, soll] of [['Island', 64.13, -21.9, 30, true], ['Spitzbergen', 78.2, 16, 26, false], ['Kiruna', 67.85, 20.2, 28, true], ['Island', 64.13, -21.9, 60, false], ['Tirol', 47.1, 11.4, 30, false], ['Rostock', 54.1, 12.1, 26, false]]) {
    const p = karte(la, lo, km, { detail: 'high' }), pl = planGeometry(p);
    ok(wantsOfficial(p) === soll, `${ort} ${km} km (Zoom ${chooseZoom(pl.bbox, pl.cellM)}): ${soll ? 'Mapterhorn' : 'Terrain Tiles'}`);
    N.null(); const S = await laden(p);
    ok(soll ? S.dem.source === 'mapterhorn' && !N.n.terrain && !N.n.andere && N.n.mapterhorn <= 36 && abstand(S, fein) < 60 : S.dem.source === 'terrain-tiles' && !N.n.mapterhorn && !N.n.verzeichnis, `… ${JSON.stringify(N.n)}`);
    N.null(); await laden(p, S); ok(!N.urls.length, '… noch einmal ohne neuen Abruf');
  }
  // nur GLO-30: im Norden besser als die Terrain Tiles, sonst bleibt es dabei
  let S = await laden(karte(61.8, 34.3, 15));
  ok(S.dem.source === 'mapterhorn' && S.dem.coarse.length === 1 && abstand(S, fein) < 30, 'Karelien 15 km: GLO-30 über Mapterhorn, eine Fläche mit Wald und Häusern');
  const r = buildModel(S.params, S.dem, null); freeAll();
  ok(r.meta.relief.flat === 0.04 && /^Höhen: Copernicus \(über Mapterhorn\)$/m.test(r.meta.back.join('\n')) && /DLR|Copernicus/.test(r.meta.credits[0]), `… Quelle: ${r.meta.back.find((l) => /^Höhen/.test(l))}`);
  ok((await officialLabels(S.params, planGeometry(S.params))).join() === 'Geländemodell 30 m (Copernicus GLO-30, über Mapterhorn)', '… Anzeige in Schritt 3');
  ok(await loadMapterhorn([47.4, 19, 47.5, 19.1], 30) === null && (await officialLabels(karte(47.45, 19.05, 15), planGeometry(karte(47.45, 19.05, 15)))).length === 0, 'Budapest: weiter Terrain Tiles');
  // Mapterhorn fällt aus: gröbere Terrain Tiles, die dort stimmen
  N.aus.add('mapterhorn'); const p30 = karte(64.13, -21.9, 30, { detail: 'high' });
  S = await laden(p30); N.aus.clear();
  ok(S.dem.source === 'terrain-tiles' && S.dem.z === 10 && S.dem.outage, 'Mapterhorn nicht erreichbar: Terrain Tiles mit Zoom 10, Hinweis bleibt');
  N.null(); await laden(p30, S); ok(!N.urls.length, '… kein Abruf in Schleife');
  S = await laden({ ...p30, relief: { ...p30.relief, official: false } });
  ok(S.dem.source === 'terrain-tiles' && S.dem.z === 10 && abstand(S, grob) < 6, '„Amtliche Höhen“ aus: Terrain Tiles mit Zoom 10');
  // … auch auf kleinen Karten
  for (const [was, p, off] of [['Mapterhorn nicht erreichbar', karte(64.13, -21.9, 12, { detail: 'high' }), true], ['„Amtliche Höhen“ aus', karte(64.13, -21.9, 12, { detail: 'high', relief: { official: false } }), false]]) {
    if (off) N.aus.add('mapterhorn');
    const T = await laden(p); N.aus.clear();
    ok(T.dem.source === 'terrain-tiles' && T.dem.z === 10 && !!T.dem.outage === off && abstand(T, grob) < 6, `Island 12 km, ${was}: Zoom 10`);
    N.null(); await laden(p, T); ok(!N.urls.length, '… noch einmal ohne neuen Abruf');
  }
  N.null(); await laden(S.params, S); ok(!N.urls.length, '… noch einmal ohne neuen Abruf');
  // Auftrag aus 3.8: 30 km mit Terrain Tiles
  const alt = JSON.parse(orderJson({ ...S, params: p30 }, p30, true)); alt.version = '3.8'; alt.dem.key = 'tiles'; alt.dem.dem.z = 11; delete alt.dem.dem.below; delete alt.dem.dem.lava;
  const T = {}; applyOrder(T, alt); N.null(); const vor = T.dem; await ensureDem(T, T.params, planGeometry(T.params));
  ok(T.dem === vor && !N.urls.length && !T.dem.below && !T.dem.lava, 'Auftrag aus 3.8: gespeicherte Höhen, kein Abruf, Regeln von damals');
  T.dem = null; await ensureDem(T, T.params, planGeometry(T.params));
  ok(T.dem.source === 'mapterhorn' && T.dem.below && T.dem.lava, '… „Daten neu laden“ holt die neuen');
  N.zurueck();
}

// ---------------------------------------------------------------------------
console.log('4. Große Seen über 60 km');
{
  // See 40 × 12 km mit einer Insel: grob als Achteck (Natural Earth), genau als Ellipse mit Insel (OpenStreetMap)
  const C = { lat: 47.6, lon: 9.4 }, kx = 111320 * Math.cos((C.lat * Math.PI) / 180), ky = 110540;
  const ell = (n, a, b, x0 = 0, y0 = 0, w = 0) => Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n, f = 1 + w * Math.sin(9 * t); return [C.lon + (x0 + a * f * Math.cos(t)) / kx, C.lat + (y0 + b * f * Math.sin(t)) / ky]; });
  const zu = (r) => [...r, r[0]];
  const nah = ell(8, 20000, 6000), klein = ell(8, 2000, 1500, -30000, 20000);
  const NE = (l) => ({ geometry: { type: 'Polygon', coordinates: [zu(l)] }, properties: { min_zoom: 1 } });
  const geom = (r) => zu(r).map(([lon, lat]) => ({ lon, lat }));
  const osm = { version: 0.6, osm3s: { timestamp_osm_base: new Date().toISOString() }, elements: [
    { type: 'relation', id: 1, tags: { natural: 'water', water: 'lake', name: 'See' }, members: [{ type: 'way', role: 'outer', geometry: geom(ell(2000, 20000, 6000, 0, 0, 0.05)) }, { type: 'way', role: 'inner', geometry: geom(ell(200, 1500, 800, 3000, 0)) }] },
    { type: 'way', id: 2, tags: { natural: 'water', name: 'Neuer Stausee' }, geometry: geom(ell(100, 4000, 3000, 28000, -20000)) }] };
  let overpass = [], aus = 0, gross = false; // aus: so viele Abfragen lang sind die Server ausgelastet
  globalThis.fetch = async (u, o) => {
    if (/overpass/.test(u)) {
      overpass.push(decodeURIComponent(o.body));
      return overpass.length <= aus ? new Response('', { status: 504 }) : new Response(gross ? new Uint8Array(13e6) : JSON.stringify(osm));
    }
    return new Response(JSON.stringify({ features: /lakes$/.test(u.replace('.geojson', '')) ? [NE(nah), NE(klein)] : /_land/.test(u) ? [{ geometry: { type: 'Polygon', coordinates: [kasten(-20, 30, 40, 70)] }, properties: {} }] : [] }));
  };
  const holen = async (km, S = {}, more = {}) => { const p = karte(C.lat, C.lon, km, more); S.params = p; const w = await ensureWater(S, p, planGeometry(p)); return { S, w, p }; };
  _test.forget(); // die Dateien aus Abschnitt 2
  let { S, w, p } = await holen(80);
  ok(overpass.length === 1 && w.source === 'ne10' && w.lakesFrom === 'osm' && w.lakes.length === 3 && w.lakes.filter((l) => l.osm).length === 2, `80 km: See mit Insel und Stausee aus OpenStreetMap, kleiner See aus Natural Earth (${w.lakes.map((l) => l.rings.reduce((s, r) => s + r.length, 0)).join(', ')} Punkte)`);
  ok(/natural"="water"/.test(overpass[0]) && !/coastline|waterway/.test(overpass[0]) && /length\(\) > 1\d{4}\)/.test(overpass[0]), `… gefragt wird nur nach Seen ab ${overpass[0].match(/length\(\) > (\d+)/)[1]} m Umfang`);
  await ensureWater(S, p, planGeometry(p)); ok(overpass.length === 1, '… noch einmal ohne neue Abfrage');
  const flach = { kind: 'grid', epsg: 4326, x0: 8, y1: 48.6, dx: 0.02, dy: 0.02, nx: 150, ny: 100, data: Float32Array.from({ length: 15000 }, (_, q) => 400 + 3 * (q % 150)), source: 'test', label: 'Test', credits: ['Test'] };
  const bau = (water) => { const r = buildModel(p, flach, water), o = { back: r.meta.back.join('\n'), lang: r.meta.credits.join('\n'), area: r.meta.waterArea, lakes: r.meta.lakes, flat: r.meta.flatLakes }; freeAll(); return o; };
  // ohne Flüsse: Seit 25.12.2026 stecken die echten in der Seite (hier der Rhein), sie zählten sonst zur Wasserfläche
  const neu = bau({ ...w, rivers: [] }), alt = bau({ source: 'ne10', sea: w.sea, lakes: [nah, klein].map((r) => ({ rings: [r], river: false, name: '' })), rivers: [] });
  ok(/Natural Earth, © OpenStreetMap-Mitwirkende \(ODbL\),\nopenstreetmap\.org\/copyright/.test(neu.back) && /Große Seen: © OpenStreetMap/.test(neu.lang) && /Natural Earth/.test(neu.lang), 'beide Quellen auf der Rückseite und im Prüfbericht');
  ok(/Gewässer: Natural Earth \(gemeinfrei\)/.test(alt.back) && !/OpenStreetMap/.test(alt.back + alt.lang), 'älterer Auftrag: nur Natural Earth, wie bisher');
  const mm2 = (a) => a * planGeometry(p).scale ** 2, soll = mm2(Math.PI * 20000 * 6000 * 1.00125 - Math.PI * 1500 * 800 + Math.PI * 4000 * 3000 + 2 * Math.SQRT2 * 2000 * 1500);
  ok(Math.abs(neu.area - soll) < 0.03 * soll && neu.lakes === 3, `Seefläche ${zahl(neu.area)} mm² (soll ${zahl(soll)}; grob waren es ${zahl(alt.area)})`);
  overpass = []; ({ w } = await holen(130)); ok(!overpass.length && !w.lakesFrom, `130 km: nur Natural Earth (Grenze ${LAKES_MAX_M / 1000} km)`);
  overpass = []; ({ w } = await holen(80, {}, { water: { lakes: false } })); ok(!overpass.length, 'Seen aus: keine Abfrage');
  // Kartenserver ausgelastet: kurze Pausen, höchstens eine halbe Minute (hier im Zeitraffer)
  const uhr = globalThis.setTimeout; let pause = 0;
  globalThis.setTimeout = (f, ms, ...a) => { if (ms === 1000) pause++; return uhr(f, (ms || 0) / 200, ...a); };
  aus = 4; overpass = []; ({ w } = await holen(80));
  ok(overpass.length === 5 && w.lakesFrom === 'osm' && !w.lakesMissing && pause === 8, `Kartenserver kurz ausgelastet: nach ${pause} s Pause doch noch die genauen Seen`);
  aus = 99; overpass = []; pause = 0; ({ S, w } = await holen(80));
  ok(overpass.length === 10 && !w.lakesFrom && w.lakesMissing && w.lakes.length === 2 && pause === 28, `Kartenserver länger ausgelastet: nach ${pause} s Pause Natural Earth, mit Vermerk`);
  dropFailed(S); aus = 0; overpass = [];
  ok(S.water === null && (await ensureWater(S, p, planGeometry(p))).lakesFrom === 'osm', '… „Noch einmal laden“ holt sie');
  dropFailed(S); ok(S.water && S.water.lakesFrom === 'osm', '… und danach nichts mehr');
  gross = true; overpass = []; ({ w } = await holen(80));
  ok(overpass.length === 1 && !w.lakesFrom && !w.lakesMissing, 'über 12 MB: gleich Natural Earth, ohne Vermerk (ein neuer Versuch hilft nicht)');
  gross = false; globalThis.setTimeout = uhr;
  // nur kleine Seen auf der Karte: keine Abfrage
  overpass = []; const weg = nah.splice(0, nah.length, ...ell(8, 1500, 1000)); _test.forget(); ({ w } = await holen(80));
  ok(!overpass.length && weg.length === 8, 'nur kleine Seen: keine Abfrage');
  // Zuordnung: Nachbarsee bleibt
  const m = mergeLakes([{ rings: [ell(8, 20000, 6000)] }, { rings: [klein] }], [{ rings: [ell(100, 20000, 6000)], osm: true }]);
  ok(m.length === 2 && m[0].osm && !m[1].osm && Math.abs(lakeArea(m[0]) / (Math.PI * 20000 * 6000) - 1) < 0.02, 'ein genauer See ersetzt nur den groben an seiner Stelle');
  ok(/relation\["natural"="water"\]/.test(buildLakeQuery([47, 9, 48, 10], 5000)), 'Abfrage holt auch Relationen');
}

// ---------------------------------------------------------------------------
console.log('5. Land unter dem Meeresspiegel');
{
  // Polder: Meer im Westen, Deich, dahinter Land auf −4 m, im Osten Geest bis +12 m; ein Fluss mit 15 m Tiefe
  const C = { lat: 52.5, lon: 5.4 }, km = 20, kx = 111320 * Math.cos((C.lat * Math.PI) / 180), ky = 110540, n = 400, half = 15000, d = (2 * half) / n;
  const raster = (f) => ({ kind: 'grid', epsg: 4326, x0: C.lon - half / kx, y1: C.lat + half / ky, dx: d / kx, dy: d / ky, nx: n, ny: n, data: Float32Array.from({ length: n * n }, (_, q) => f(-half + ((q % n) + 0.5) * d, half - (Math.floor(q / n) + 0.5) * d)), source: 'test', label: 'Test', credits: ['Test'], flat: 0.08, low: 0.01, fine: true });
  const ufer = -6000, ll = (x, y) => [C.lon + x / kx, C.lat + y / ky];
  const polder = (x, y) => (x < ufer + 150 ? -12 + (x - ufer) / 2000 : Math.abs(y - 3000) < 200 ? -15 : x < ufer + 300 ? 4 : x < 4000 ? -4 + Math.sin(y / 700) * 0.4 : -4 + ((x - 4000) / 6000) * 16);
  const wasser = { source: 'osm', sea: { coast: [{ nodes: null, pts: [ll(ufer, half * 1.2), ll(ufer, -half * 1.2)] }] }, lakes: [{ rings: [[ll(ufer, 2850), ll(half, 2850), ll(half, 3150), ll(ufer, 3150)]], river: true, name: 'Fluss' }], rivers: [] };
  const p = karte(C.lat, C.lon, km);
  const bau = (dem, water, q = p) => { const r = buildModel(q, dem, water), o = { m: r.meta, w: r.warnings, land: r.plates[0].objects[0].parts.map((x) => [x.key, r1(vol3(x.mesh))]).join(), lines: modelLines(r.meta, q) }; freeAll(); return o; };
  const r1 = (v) => Math.round(v * 100) / 100;
  const dem = raster(polder), alt = bau(dem, wasser), neu = bau({ ...dem, below: true, lava: true }, wasser);
  ok(alt.m.lo === 0 && alt.m.seaLevel === 0, `ältere Aufträge: alles unter null auf 0 m (Relief ${zahl(alt.m.reliefMM, 2)} mm)`);
  ok(neu.m.lo < -4 && neu.m.lo > -5.5 && neu.m.seaLevel === 0 && neu.m.hi === alt.m.hi, `Polder: tiefster Punkt ${zahl(neu.m.lo)} m statt 0 m, Relief ${zahl(neu.m.reliefMM, 2)} mm`);
  ok(/Gelände −[45] bis 1\d m/.test(neu.lines[1]), `… im Prüfbericht: ${neu.lines[1]}`);
  // Mit derselben festen Überhöhung lässt sich die Höhe des Meeres vergleichen
  const fest = { ...p, relief: { ...p.relief, factor: 20 } }, f = bau({ ...dem, below: true }, wasser, fest), k = 20 * planGeometry(p).scale;
  ok(Math.abs(f.m.reliefMM - k * (f.m.hi - f.m.lo)) < 1e-6 && f.m.lo < -4, `… das Meer liegt ${zahl(-f.m.lo * k, 2)} mm über dem Sockel, das tiefste Land ${LIFT} mm`);
  // Normale Küste mit Meerestiefen in den Daten: bleibt, wie sie war
  const kueste = raster((x, y) => (x < ufer + 200 ? -30 : 1 + (x - ufer) / 400 + 2 * Math.sin(y / 900))), a = bau(kueste, wasser), b = bau({ ...kueste, below: true, lava: true }, wasser);
  ok(a.land === b.land && b.m.lo === 0, `Küste mit Meerestiefen im Uferstreifen: unverändert (${a.land})`);
  // ohne Meer in den Gewässern (Schalter aus, Daten fehlen): keine Meerestiefen als Land
  for (const [was, q, w] of [['Meer ausgeschaltet', { ...p, water: { ...p.water, sea: false } }, wasser], ['Gewässer nicht geladen', p, null]]) {
    const x = bau({ ...dem, below: true }, w, q); ok(x.m.lo === 0, `${was}: wie bisher`);
  }
  // Binnensenke wie am Toten Meer: kein Meer, See auf −430 m, Berge bis 900 m
  const senke = raster((x) => Math.min(900, -430 + Math.max(0, Math.abs(x) - 2500) * 0.13)), see = { source: 'osm', sea: null, lakes: [{ rings: [[ll(-2000, -9000), ll(2000, -9000), ll(2000, 4000), ll(-2000, 4000)]], river: false, name: 'Totes Meer' }], rivers: [] };
  const t0 = bau(senke, see), t1 = bau({ ...senke, below: true }, see);
  ok(t0.m.lo === 0 && Math.abs(t1.m.lo + 430) < 1 && t1.m.flatLakes === 1, `Senke: ${Math.round(t1.m.lo)} bis ${Math.round(t1.m.hi)} m statt ${Math.round(t0.m.lo)} bis ${Math.round(t0.m.hi)} m`);
  ok(/−430 bis/.test(reliefWhy(t1.m)), `… ${reliefWhy(t1.m)}`);
  // Kaspisches Meer: Die Küste liegt auf −27 m, das Meer dann auch
  const kaspi = raster((x) => (x < ufer ? -28 : -27 + (x - ufer) / 3000)), c1 = bau({ ...kaspi, below: true }, wasser);
  ok(c1.m.seaLevel < -26 && c1.m.seaLevel >= -28.5 && Math.abs(c1.m.lo - c1.m.seaLevel) < 1, `Kaspisches Meer: Spiegel auf ${zahl(c1.m.seaLevel)} m`);
  // Regel für sich: Schwelle bei 2 % des Landes
  const nx = 100, ny = 100, leer = new Uint8Array(1e4), alle = new Uint8Array(1e4).fill(1), h = (z) => Float64Array.from({ length: 1e4 }, (_, q) => (q % 100 < z ? -5 : 3));
  ok(belowSea(h(1), leer, leer, alle, nx, ny) === null && belowSea(h(3), leer, leer, alle, nx, ny) !== null, 'zählt ab 2 % des Landes');
}

// ---------------------------------------------------------------------------
console.log('6. Vulkane');
{
  const kegel = (la0, lo0, top, km = 40) => { const kx = 111320 * Math.cos((la0 * Math.PI) / 180), n = 300, half = km * 750, d = (2 * half) / n; return { kind: 'grid', epsg: 4326, x0: lo0 - half / kx, y1: la0 + half / 110540, dx: d / kx, dy: d / 110540, nx: n, ny: n, data: Float32Array.from({ length: n * n }, (_, q) => Math.max(50, top - Math.hypot(-half + ((q % n) + 0.5) * d, half - (Math.floor(q / n) + 0.5) * d) * 0.17)), source: 'test', label: 'Test', credits: ['Test'], flat: 0.08, low: 0.01, fine: true }; };
  const bau = (la, lo, top, extra = {}, more = {}) => { const r = buildModel(karte(la, lo, 30, more), { ...kegel(la, lo, top), ...extra }, null), z = r.meta.zones, o = { rock: z.lines ? z.lines.rock : null, snow: z.lines ? z.lines.snow : null, m: r.meta }; freeAll(); return o; };
  for (const [name, la, lo, top, soll] of [['Ätna', 37.75, 15.0, 3300, 2200], ['Fuji', 35.36, 138.73, 3770, 2500], ['Teide', 28.27, -16.64, 3710, 2300]]) {
    const a = bau(la, lo, top), n = bau(la, lo, top, { below: true, lava: true });
    ok(Math.abs(n.rock - soll) < 40 && (a.rock === null || a.rock > soll + 800) && n.snow === a.snow, `${name}: Fels ab ${n.rock} m (bis 3.8 ${a.rock === null ? 'keiner' : `ab ${a.rock} m`})`);
  }
  const x = bau(47.1, 11.4, 3300), y = bau(47.1, 11.4, 3300, { below: true, lava: true });
  ok(x.rock === y.rock && x.snow === y.snow, `Alpen: Fels ab ${x.rock} m, Schnee ab ${x.snow} m wie bisher`);
  ok(lavaLine(37.75, 15.0) === 2200 && lavaLine(38.2, 15.55) === Infinity && lavaLine(19.6, 204.4) === 2600, 'Umkreis und Längen über 180°');
  ok(lavaNear([37, 14, 38.5, 16]).length === 1 && !lavaNear([47, 11, 48, 12]).length && lavaNear([35, 498, 36, 499]).length === 1, 'nur Vulkane im Ausschnitt');
  ok(LAVA.every(([la, lo, km, m]) => Math.abs(la) < 60 && Math.abs(lo) <= 180 && km > 0 && km <= 30 && m >= 500 && m <= 4000), `${LAVA.length} Vulkane in der Liste`);
}
done('test_gebiet');
