// Flüsse seit 25.12.2026 (Hinweis Lennart: „bei Europa ein riesiger Fluss und sonst keiner, teils hören sie einfach auf“):
// das Netz der Welt (core/fluss_daten.js), die Auswahl je Karte und das Verbinden der OpenStreetMap-Wege (core/fluesse.js), Lage im
// Tal, Gefälle, Breite und Farbe im Modell (core/fluss_modell.js). Alte Aufträge (feste Breite w) prüft test_modell.mjs.
// Aufruf: node topografie/tests/test_fluesse.mjs
import fs from 'node:fs';
import path from 'node:path';
import { setup, ok, done, TESTS } from './lib.mjs';
import { NETZ, KM, unpackRivers, pickRivers, osmRivers, toSeg, kmOf } from '../src/core/fluesse.js';
import { FLUESSE } from '../src/core/fluss_daten.js';
import { FLUSS, riverWidth, placeRivers, blueRivers } from '../src/core/fluss_modell.js';
import { fetchNaturalEarth, parseWater } from '../src/core/data.js';
import { buildModel } from '../src/core/model.js';
import { reportOf, projectFile, makeStlFiles } from '../src/core/export.js';
import { planGeometry } from '../src/core/proj.js';
import { freeAll } from '../../stadtkarte/src/core/geo.js';
import { PRINT_SETTINGS } from '../../stadtkarte/src/core/druck.js';

const D2R = Math.PI / 180, zahl = (v, d = 0) => String(+v.toFixed(d)).replace('.', ',');
const lenOf = (r) => { let s = 0; for (let i = 1; i < r.pts.length; i++) s += kmOf(r.pts[i - 1], r.pts[i]); return s; };
/** Abstand (km) eines Punkts zum nächsten Fluss aus R (außer dem mit der Nummer not) */
const nearest = (p, R, not = -1) => { let best = Infinity; R.forEach((r, k) => { if (k !== not) for (let i = 1; i < r.pts.length; i++) best = Math.min(best, toSeg(p, r.pts[i - 1], r.pts[i])[0]); }); return best; };
const kasten = (lat, lon, km) => { const dy = km / 2 / KM, dx = dy / Math.cos(lat * D2R); return [lat - dy, lon - dx, lat + dy, lon + dx]; };

const net = unpackRivers(FLUESSE);
console.log('\nNetz der Welt');
{
  ok(net.length > 1700 && net.every((r) => r.pts.length > 1 && r.pts.every((p) => Math.abs(p[0]) <= 181 && Math.abs(p[1]) <= 85)), `${net.length} Flüsse, ${net.reduce((s, r) => s + r.pts.length, 0)} Punkte`);
  ok(net.every((r, i) => !i || r.off || net[i - 1].off || lenOf(r) <= lenOf(net[i - 1]) * 1.12), 'die längsten zuerst');
  // Mündung (Länge, Breite), Quelle ungefähr, wirkliche Länge in km: Die Flüsse müssen in die richtige Richtung laufen und vollständig sein
  const BEKANNT = [['Donau', 29.7, 45.2, 8.2, 48.1, 2850], ['Rhein', 4.1, 52, 8.7, 46.6, 1233], ['Elbe', 9.8, 53.5, 16.4, 50.4, 990], ['Weser', 8.5, 53.4, 11, 50.5, 744], ['Warnow', 12.1, 54.1, 11.9, 53.5, 155], ['Loire', -1.7, 47.2, 4.2, 44.8, 1006], ['Po', 12.5, 45, 6.9, 44.5, 652],
    ['Tajo', -8.8, 39.1, -1.7, 40.6, 1007], ['Duero', -8.6, 41.1, -2.9, 42, 897], ['Guadiana', -7.4, 37.2, -2.4, 40, 829], ['Dnister', 30.6, 46.2, 22.9, 49.2, 1362], ['Dnepr', 32.6, 46.6, 33.7, 55.9, 2201], ['Weichsel', 19, 54.4, 18.9, 49.6, 1047], ['Oder', 14.6, 53.6, 17.2, 50, 866], ['Rhône', 4.7, 43.6, 8.4, 46.6, 812], ['Seine', 0.5, 49.5, 4.7, 47.5, 777], ['Ebro', 0.9, 40.7, -4.3, 43, 930], ['Don', 39.4, 47.1, 38.3, 54.1, 1870], ['Wolga', 48.6, 46.1, 32.6, 56.5, 3531],
    ['Themse', 0.4, 51.4, -2, 51.8, 346], ['Klarälven und Göta älv', 11.8, 57.8, 12.4, 62.2, 720], ['Nil', 30.4, 31.4, 29.6, -3, 6650], ['Amazonas', -52.7, -1.6, -71.7, -15.3, 6100], ['Mississippi mit Missouri', -89.2, 29.3, -110.7, 44.7, 5970], ['Jangtsekiang', 119.6, 32.2, 90.8, 34.3, 6100],
    ['Lena', 127.7, 72.4, 108, 54, 4400], ['Kongo', 13.2, -5.9, 31.3, -9.1, 4600], ['Mekong', 105.8, 10, 94.1, 33.2, 4350], ['Indus', 67.5, 24.1, 81.6, 31.4, 3180], ['Mackenzie', -135.6, 68.9, -127.2, 56.8, 4241], ['Ganges bis zum Brahmaputra', 89.8, 23.8, 78.3, 30.9, 2500]];
  for (const [name, mx, my, qx, qy, km] of BEKANNT) {
    const r = net.filter((q) => { const p = q.pts[q.pts.length - 1]; return !q.off && Math.hypot((p[0] - mx) * Math.cos(my * D2R), p[1] - my) < 0.5; }).sort((a, b) => lenOf(b) - lenOf(a))[0];
    const l = r ? lenOf(r) : 0, d = r ? Math.hypot((r.pts[0][0] - qx) * Math.cos(qy * D2R), r.pts[0][1] - qy) : 99;
    ok(l > 0.68 * km && l < 1.1 * km && d < 0.6, `${name}: ${zahl(l)} km (wirklich rund ${km}), Quelle und Mündung stimmen`);
  }
  // Kein Fluss hört im Nichts auf: Meer, anderer Fluss oder See ohne Abfluss
  const frei = net.filter((r) => !r.sea).filter((r) => { const p = r.pts[r.pts.length - 1], R = net.filter((q) => q !== r && q.box[0] < p[0] + 0.05 && q.box[2] > p[0] - 0.05 && q.box[1] < p[1] + 0.05 && q.box[3] > p[1] - 0.05); return nearest(p, R) > 0.6; });
  const eu = frei.filter((r) => { const p = r.pts[r.pts.length - 1]; return p[0] > -25 && p[0] < 32 && p[1] > 34 && p[1] < 72; });
  ok(frei.length < 60 && eu.length === 0, `Binnenmündungen (abflusslose Seen und Wüsten): ${frei.length} auf der Welt, in Europa westlich von 32° Ost keine`);
}

console.log('\nAuswahl je Karte');
{
  const STAEDTE = { Wien: [16.4, 48.2], Budapest: [19.05, 47.5], Köln: [6.97, 50.94], Magdeburg: [11.65, 52.13], Warschau: [21.02, 52.24], Tours: [0.69, 47.4], Cremona: [10.0, 45.1], Zaragoza: [-0.88, 41.65], Toledo: [-4.02, 39.86], Kiew: [30.55, 50.45], 'Frankfurt (Oder)': [14.56, 52.34], Avignon: [4.8, 43.95],
    Würzburg: [9.93, 49.79], Trier: [6.64, 49.75], Hameln: [9.35, 52.1], Dresden: [13.74, 51.05], Ulm: [9.99, 48.4], Halle: [11.96, 51.48], Passau: [13.46, 48.57] };
  const KARTEN = [['Europa', 52, 12, 4000, 45, 80, ['Wien', 'Budapest', 'Köln', 'Magdeburg', 'Warschau', 'Tours', 'Cremona', 'Zaragoza', 'Toledo', 'Kiew', 'Frankfurt (Oder)', 'Avignon']],
    ['ganz Europa', 52, 12, 6000, 30, 60, ['Wien', 'Budapest', 'Köln', 'Warschau', 'Kiew']],
    ['Deutschland', 51.2, 10.4, 900, 28, 48, ['Köln', 'Würzburg', 'Trier', 'Hameln', 'Magdeburg', 'Dresden', 'Ulm', 'Halle', 'Passau', 'Frankfurt (Oder)']],
    ['Alpen', 47, 10.5, 600, 12, 40, []], ['Spanien', 40, -3.7, 1150, 15, 40, ['Zaragoza', 'Toledo']], ['Island', 64.9, -18.6, 560, 6, 20, []], ['USA', 39, -96, 4600, 35, 80, []], ['Tirol', 47.45, 11.5, 88, 2, 8, []]];
  for (const [name, lat, lon, km, lo, hi, orte] of KARTEN) {
    const box = kasten(lat, lon, km), t = Date.now(), R = pickRivers(net, box, km * 1000), ms = Date.now() - t;
    const fehlt = orte.filter((o) => nearest(STAEDTE[o], R) > Math.max(9, 0.006 * km));
    ok(R.length >= lo && R.length <= hi && !fehlt.length, `${name}, ${zahl(km)} km: ${R.length} Flüsse in ${ms} ms${orte.length ? `, auch bei ${orte.join(', ')}` : ''}${fehlt.length ? ` – FEHLT bei ${fehlt.join(', ')}` : ''}`);
    const rand = (p) => Math.min((p[0] - box[1]) * KM * Math.cos(lat * D2R), (box[3] - p[0]) * KM * Math.cos(lat * D2R), (p[1] - box[0]) * KM, (box[2] - p[1]) * KM) < 0.03 * km;
    const lose = R.map((r, i) => [r, i]).filter(([r, i]) => r.end && !r.sea && !rand(r.pts[r.pts.length - 1]) && nearest(r.pts[r.pts.length - 1], R, i) > 0.01 * km);
    ok(lose.every(([r]) => { const p = r.pts[r.pts.length - 1]; return p[0] > 32 || lon < -30; }), `… jeder endet im Meer, in einem Fluss auf der Karte oder am Rand${lose.length ? ` (${lose.length} ohne: ${lose.map(([r]) => r.pts[r.pts.length - 1].map((v) => v.toFixed(1)).join('/')).join(', ')})` : ''}`);
    ok(R.every((r) => r.pts.length === r.u.length && r.u.every((v, i) => !i || v >= r.u[i - 1]) && r.u[0] >= 0), '… die Strecke seit der Quelle wächst zur Mündung');
  }
  // Doppelte: Neben einem gewählten Fluss läuft kein zweiter über den größten Teil der Karte dicht daneben (Ill neben dem Rhein)
  const R = pickRivers(net, kasten(51.2, 10.4, 900), 900000);
  const dicht = R.map((r, i) => { let n = 0, m = 0; for (let k = 1; k < r.pts.length; k++) { m++; if (nearest(r.pts[k], R, i) < 0.008 * 900) n++; } return n / m; });
  ok(dicht.every((v, i) => v < 0.6 || R[i].pts.length < 12), `keine doppelten Linien (höchstens ${zahl(100 * Math.max(...dicht))} % eines Flusses dicht neben einem anderen)`);
  // Leere Gegenden bekommen ihren längsten Fluss, auch wenn er kürzer ist; alle anderen bleiben, wie sie sind
  {
    const wahl = (lat, lon, km, lone = NETZ.LONE) => { const was = NETZ.LONE; NETZ.LONE = lone; try { return pickRivers(net, kasten(lat, lon, km), km * 1000); } finally { NETZ.LONE = was; } };
    const E = wahl(54, 15, 4000), ohne = wahl(54, 15, 4000, 1), neu = E.slice(ohne.length), ORTE = { 'Themse (Reading)': [-0.97, 51.46], 'Shannon (Athlone)': [-7.94, 53.42], 'Tiber (Rom)': [12.48, 41.9] };
    const fehlt = Object.keys(ORTE).filter((o) => nearest(ORTE[o], neu) > 25);
    ok(!fehlt.length && neu.length <= 8 && neu.every((r) => r.sea && r.end) && JSON.stringify(E.slice(0, ohne.length)) === JSON.stringify(ohne), `Europa: in leeren Gegenden ${neu.length} dazu, darunter ${Object.keys(ORTE).join(', ')}${fehlt.length ? ` – FEHLT ${fehlt.join(', ')}` : ''}`);
    const abstand = Math.min(...neu.flatMap((r) => r.pts.map((p) => nearest(p, ohne)))); ok(abstand > 0.043 * 4000, `… keiner davon näher als ${zahl(abstand)} km an einem anderen`);
    ok([[51.2, 10.4, 900], [47, 10.5, 600], [40, -3.7, 1150], [53.85, 12.4, 230]].every(([a, b, km]) => wahl(a, b, km).length === wahl(a, b, km, 1).length), 'Deutschland, Alpen, Spanien und Mecklenburg-Vorpommern haben genug, dort kommt keiner dazu');
  }
  // Mehrere Karten nebeneinander: mehr Platz, mehr Flüsse
  const box = kasten(50, 12, 1200), breit = [box[0], box[1] - (box[3] - box[1]), box[2], box[3] + (box[3] - box[1])];
  ok(pickRivers(net, breit, 1200000).length > 1.6 * pickRivers(net, box, 1200000).length, 'drei Karten nebeneinander zeigen entsprechend mehr Flüsse');
}
{
  // über fetchNaturalEarth: kein Abruf für Flüsse, Datumsgrenze, Mündung an der gröberen Küste der ganz großen Karten
  const urls = [], FC = (features) => new Response(JSON.stringify({ features }));
  globalThis.fetch = async (u) => { urls.push(u); return /_land/.test(u) ? FC([{ geometry: { type: 'Polygon', coordinates: [[[-10, 40], [9, 40], [9, 53.2], [-10, 53.2], [-10, 40]]] }, properties: {} }]) : FC([]); };
  const box = kasten(50, 6, 1500), ne = await fetchNaturalEarth(box, 'ne50', 50, 1500000);
  ok(ne.rivers.length > 15 && !urls.some((u) => /rivers/.test(u)), `Flüsse ohne eigenen Abruf (${ne.rivers.length}), geladen: ${urls.map((u) => u.split('/').pop().replace('.geojson', '')).join(', ')}`);
  const loire = ne.rivers.find((r) => r.sea && Math.abs(r.pts[r.pts.length - 2][0] + 1.7) < 0.4 && Math.abs(r.pts[r.pts.length - 2][1] - 47.2) < 0.4);
  ok(!loire || Math.abs(loire.pts[loire.pts.length - 1][0] + 10) > 1, 'weit weg von der Küste wird keine Mündung verlängert');
  const weser = ne.rivers.find((r) => r.sea && r.pts.some((p) => Math.abs(p[0] - 8.5) < 0.2 && Math.abs(p[1] - 53.35) < 0.2));
  ok(weser && Math.abs(weser.pts[weser.pts.length - 1][1] - 53.2) < 0.02 || weser && Math.abs(weser.pts[weser.pts.length - 1][0] - 9) < 0.02, 'die Weser reicht genau bis an die Küste der Karte');
  const osten = await fetchNaturalEarth(kasten(66, 178, 1200), 'ne50', 66, 1200000), west = await fetchNaturalEarth(kasten(66, -182, 1200), 'ne50', 66, 1200000);
  ok(osten.rivers.length > 3 && osten.rivers.every((r) => r.pts.every((p) => p[0] > 150 && p[0] < 206)) && west.rivers.length === osten.rivers.length && west.rivers.every((r) => r.pts.every((p) => p[0] < -154 && p[0] > -210)), `über die Datumsgrenze: ${osten.rivers.length} Flüsse in Tschukotka, von beiden Seiten gleich`);
}

console.log('\nOpenStreetMap: Wege zu Flüssen');
const wege = (list) => parseWater({ elements: list.map(([art, pts, name], i) => ({ type: 'way', id: i + 1, tags: { waterway: art, name }, geometry: pts.map(([lon, lat]) => ({ lon, lat })) })) }).rivers;
{
  const L = (a, b, n = 20, f = () => 0) => Array.from({ length: n + 1 }, (_, i) => [+(a[0] + ((b[0] - a[0]) * i) / n).toFixed(6), +(a[1] + ((b[1] - a[1]) * i) / n + f(i / n)).toFixed(6)]);
  // Hauptfluss von außen in vier Wegen (durcheinander), Nebenfluss, Insel mit zwei Armen, Kanal im Kreis, Bach
  const box = [47, 11, 47.36, 11.53], W = 40000, A = L([10.9, 47.1], [11.2, 47.18]), B = L([11.2, 47.18], [11.3, 47.2]), C = L([11.3, 47.2], [11.34, 47.21], 10, (t) => 0.006 * Math.sin(Math.PI * t)), C2 = L([11.3, 47.2], [11.34, 47.21], 10, (t) => -0.006 * Math.sin(Math.PI * t)), D = L([11.34, 47.21], [11.7, 47.3]);
  const N = L([11.25, 47.33], [11.2, 47.18]), K = [[11.4, 47.05], [11.45, 47.05], [11.45, 47.08], [11.4, 47.08], [11.4, 47.05]], S = L([11.1, 47.02], [11.1, 47.1533]);
  const R = osmRivers(wege([['river', D, 'Fluss'], ['river', B, 'Fluss'], ['river', C2, ''], ['river', N, 'Bach'], ['river', A, 'Fluss'], ['river', C, 'Fluss'], ['canal', K, 'Ring'], ['stream', S, 'Bächlein']]), box, W);
  const haupt = R[0], neben = R.find((r) => Math.abs(r.pts[0][1] - 47.33) < 1e-6), arm = R.find((r) => r.arm), kanal = R.find((r) => r.k === 0.8), bach = R.find((r) => r.k === 0.6);
  ok(R.length === 5 && haupt.u[0] > NETZ.EDGE && !haupt.end && haupt.pts[0][0] < 11 && haupt.pts[haupt.pts.length - 1][0] > 11.53, `vier Wege sind ein Fluss vom einen Kartenrand zum anderen; er kommt von außen, also schon breiter (u ab ${zahl(haupt.u[0], 2)})`);
  ok(neben && neben.u[0] === 0 && neben.end && nearest(neben.pts[neben.pts.length - 1], [haupt]) < 0.05, 'der Nebenfluss beginnt an seiner Quelle und endet am Hauptfluss');
  ok(arm && nearest(arm.pts[0], [haupt]) < 0.1 && nearest(arm.pts[arm.pts.length - 1], [haupt]) < 0.1 && arm.u[0] > 0.1, 'der zweite Arm um die Insel hängt an beiden Enden am Hauptfluss');
  ok(kanal && kanal.pts.length >= 4 && bach && riverWidth(bach.u[0], 1, bach.k) === FLUSS.MIN, 'Kanäle (auch im Kreis) und Bäche behalten eine feste Breite');
  // Unter der Erde: nicht am Anfang und nicht länger als das, was vom Fluss zu sehen ist. Ein Fluss von außen geht immer durch (der Inn ist
  // in Innsbruck auf 14 km als Rohr eingetragen)
  const rohr = (list, art = 'river') => { const el = list.map(([pts, tags], i) => ({ type: 'way', id: i + 1, tags: { waterway: art, ...tags }, geometry: pts.map(([lon, lat]) => ({ lon, lat })) })); return osmRivers(parseWater({ elements: el }).rivers, box, W); };
  const q = (x) => [x, 47.1], stueck = (a, b, tags = {}) => [L(q(a), q(b), 8), tags], T = { tunnel: 'culvert' };
  const kurz = [stueck(11.05, 11.2), stueck(11.2, 11.204, T), stueck(11.204, 11.4)], stadt = [stueck(11.05, 11.2), stueck(11.2, 11.25, T), stueck(11.25, 11.4)], dunkel = [stueck(11.05, 11.1), stueck(11.1, 11.3, T), stueck(11.3, 11.33)];
  const vorn = rohr([stueck(11.05, 11.054, { location: 'underground' }), stueck(11.054, 11.4)]), lang = rohr(dunkel), kanal2 = rohr(stadt, 'canal');
  ok(rohr(kurz).length === 1 && rohr(stadt).length === 1 && lang.length === 2 && lang.every((r) => r.pts.every((p) => p[0] < 11.1001 || p[0] > 11.2999)) && lang.filter((r) => r.end).length === 1 && kanal2.length === 2 && vorn.length === 1 && Math.abs(vorn[0].pts[0][0] - 11.054) < 1e-6 && !rohr([stueck(11.05, 11.4, { covered: 'yes' })]).length, 'unter der Erde: Stadttunnel eines Flusses gezeichnet, verrohrter Bach, Kanalstollen und verrohrte Quelle nicht');
  const inn = rohr([stueck(10.9, 11.1), stueck(11.1, 11.35, T), stueck(11.35, 11.6)]), ganz = rohr([stueck(10.9, 11.6, T)]); ok(inn.length === 1 && ganz.length === 1 && ganz[0].u[0] > 0.3, 'ein Fluss von außen geht immer durch, auch wenn er ganz als Rohr eingetragen ist');
  // Lücken: Am Kraftwerk fehlt ein Stück, der Fluss teilt sich dort, ein See oder Kanal liegt dazwischen (so in den echten Daten von Donau,
  // Rhein, Ruhr, Lech, Spree und vielen anderen)
  const gl = (list, w = W) => osmRivers(wege(list), box, w), m = (x) => x / (1000 * KM * Math.cos(47.1 * D2R)), last = (r) => r.pts[r.pts.length - 1], lauf = L(q(11.05), q(11.4));
  const zwei = (d, name, w) => gl([['river', L(q(11.05), q(11.2)), 'Fluss'], ['river', L(q(11.2 + m(d)), q(11.4)), name]], w);
  ok(zwei(250, 'Fluss').length === 1 && zwei(250, 'Fluss', 5000).length === 1 && zwei(250, 'Fremder').length === 2 && zwei(150, 'Fremder').length === 1, 'fehlendes Stück von 250 m unter demselben Namen: geschlossen; bei verschiedenen Namen nur, was auf der Karte unter 1 mm ist');
  const see = zwei(1500, 'Fluss').sort((a, b) => a.pts[0][0] - b.pts[0][0]); ok(see.length === 2 && see[0].u[0] === 0 && see[1].u[0] > 0.2 && Math.abs(see[1].u[0] - see[0].u[see[0].u.length - 1]) < 1e-3 && zwei(1500, 'Fremder').every((r) => r.u[0] === 0), `nach einem See geht der Fluss so breit weiter, wie er war (u ${zahl(see[1].u[0], 2)})`);
  const werk = gl([['river', lauf, 'Fluss'], ['river', [lauf[8], [lauf[9][0], 47.106], [11.22, 47.106]], 'Fluss'], ['river', [[11.22 + m(60), 47.106], lauf[12]], 'Fluss']]), oben = werk.find((r) => r.arm);
  ok(werk.length === 2 && oben && nearest(oben.pts[0], [werk[0]]) < 0.05 && nearest(last(oben), [werk[0]]) < 0.05, 'Seitenarm am Kraftwerk: hängt trotz Lücke an beiden Enden am Fluss');
  const zuKurz = gl([['river', lauf, 'Fluss'], ['river', [[11.21, 47.2], [11.21, 47.1013]], 'Bach']]); ok(zuKurz.length === 2 && nearest(last(zuKurz[1]), [zuKurz[0]]) < 0.02, 'hört ein Nebenfluss 140 m vor dem Hauptfluss auf, mündet er trotzdem');
  const rund = Array.from({ length: 24 }, (_, i) => [11.2 + 0.02 * Math.cos(i / 4), 47.15 + 0.014 * Math.sin(i / 4)]), kreis = gl([['river', rund, 'Fluss']]); ok(kreis.length === 1 && kreis[0].u[0] === 0, 'endet ein Fluss neben seiner eigenen Quelle, läuft er nicht im Kreis');
  ok(osmRivers([], box, W).length === 0 && osmRivers(wege([['river', [[11.1, 47.1], [11.1, 47.1]], '']]), box, W).length === 0, 'ohne Flüsse und mit Wegen ohne Länge: nichts');
  const viele = []; for (let i = 0; i < 90; i++) for (let j = 0; j < 90; j++) viele.push(['river', [[11 + i * 0.005, 47 + j * 0.004], [11 + (i + 1) * 0.005, 47 + j * 0.004]], ''], ['canal', [[11 + i * 0.005, 47 + j * 0.004], [11 + i * 0.005, 47 + (j + 1) * 0.004]], '']);
  const t = Date.now(), V = osmRivers(wege(viele), box, W); ok(Date.now() - t < 4000 && V.length > 100, `${zahl(viele.length)} Wege: ${V.length} Flüsse in ${Date.now() - t} ms`);
}

console.log('\nBreite');
ok(riverWidth(0, 1) === 0.6 && Math.abs(riverWidth(0.7, 1) - 1.2) < 1e-9 && riverWidth(3, 1) === riverWidth(0.7, 1) && riverWidth(0.2, 1) > 0.8 && riverWidth(0, 0.6) === FLUSS.MIN, 'an der Quelle schmal, zur Mündung breiter, nie unter 0,6 mm');

console.log('\nFarbe');
{
  // Der Hauptfluss läge erst ab dem vierten Punkt tief genug, der Nebenfluss mündet schon am dritten
  const fluss = (pts, bed) => ({ pts, bed, u: pts.map((_, i) => i / 10), w: pts.map(() => 1), z: bed, cut: bed, land: pts.map(() => 1), end: true });
  const h = fluss([[0, 0], [2, 0], [4, 0], [6, 0], [8, 0]], [3, 2.6, 2.3, 1.9, 1.5]), nf = fluss([[4, 4], [4, 2], [4, 0]], [2.5, 2, 1.95]), hoch = fluss([[20, 0], [22, 0]], [5, 4]), B = blueRivers([h, nf, hoch], 2);
  ok(B.lines.length === 2 && B.lines[0].pts[0][0] === 4 && B.lines[1].pts.length === 2 && blueRivers([h, hoch], 2).lines[0].pts[0][0] === 6, 'wo ein blauer Nebenfluss mündet, ist auch der Hauptfluss blau');
}

// ---------------------------------------------------------------- Modell: ein Tal, das nach Osten fällt, mit Seitental
await setup();
const C0 = { lat: 47.2, lon: 11.4 }, kx = KM * 1000 * Math.cos(C0.lat * D2R), ky = KM * 1000, ll = (x, y) => [C0.lon + x / kx, C0.lat + y / ky];
/** Talsohle: y(x) des Haupttals und Höhe dort (m), beide für die Karte der Breite W; bump: Damm quer durchs Tal */
function gelaende(W, { bump = 0, fall = 300 } = {}) {
  const n = 420, half = 0.75 * W, d = (2 * half) / n, data = new Float32Array(n * n), sohle = (x) => 0.1 * W * Math.sin((x / W) * 5), zSohle = (x) => 400 + fall * (1 - (x + half) / (2 * half));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * d, y = half - (j + 0.5) * d, main = Math.abs(y - sohle(x)) / W, side = y > sohle(x) ? Math.abs(x) / W + 0.0 * y : 1;
    const a = zSohle(x) + 1900 * Math.min(1, main * 3.2) ** 1.3, b = zSohle(0) + 1.1 * Math.max(0, (y - sohle(0)) / W) * 1000 + 1900 * Math.min(1, side * 3.2) ** 1.3;
    data[j * n + i] = Math.min(a, b) + (Math.abs(x - 0.25 * W) < 0.004 * W ? bump : 0);
  }
  return { dem: { kind: 'grid', epsg: 4326, x0: C0.lon - half / kx, y1: C0.lat + half / ky, dx: d / kx, dy: d / ky, nx: n, ny: n, data, source: 'kuenstlich', label: 'künstliches Tal', credits: ['künstliche Testdaten'], look: 3, fine: true, low: 0.01, flat: 0.04 }, sohle, zSohle };
}
const linie = (W, f, a, b, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const x = (a + ((b - a) * i) / n) * W; return ll(x, f(x)); });
const param = (W, more = {}) => ({ center: C0, groundWidth: W, shape: 'square', width: 180, detail: 'medium', name: 'Tal', text: { top: '', bottom: '' }, ...more });
const blauVon = (res) => res.plates[0].objects[0].parts.find((q) => q.key.split('+').includes('water'));
const OUT = process.env.OUT || path.join(TESTS, 'tmp', 'varianten');
/** Höhe (mm) der Oberfläche entlang einer Linie [lon, lat] */
const profil = (res, pts) => { const L = res.live, P = planGeometry(res.params).proj; return pts.map(([lon, lat]) => P.toMM(lat, lon)).map(([x, y]) => { const i = Math.round((x - L.x0) / L.c), j = Math.round((y - L.y0) / L.c); return i < 0 || j < 0 || i >= L.nx || j >= L.ny ? NaN : L.Z[j * L.nx + i]; }); };

console.log('\nModell: OpenStreetMap, 30 km, mit einem Damm im Tal');
{
  const W = 30000, { dem, sohle } = gelaende(W, { bump: 150 }), haupt = linie(W, sohle, -0.62, 0.62), seite = Array.from({ length: 31 }, (_, i) => ll(0, sohle(0) + (0.42 - (0.42 * i) / 30) * W));
  const plan = planGeometry(param(W)), water = { source: 'osm', sea: null, lakes: [], rivers: osmRivers([{ pts: haupt, w: 1, name: 'Haupt' }, { pts: seite, w: 1, name: 'Seite' }], plan.bbox, W) };
  const res = buildModel(param(W), dem, water), rep = reportOf(res), blau = blauVon(res), m = res.meta;
  ok(rep.issues.length === 0, `Netze geschlossen, keine Überschneidung (${rep.plates[0].swaps} Wechsel, Fluss zu ${m.riverColor.colored} % blau, ${m.riverColor.more} Schichten mehr)`);
  const teile = blau.mesh.decompose();
  ok(teile.length === 1, `Haupt- und Nebenfluss sind ein zusammenhängendes blaues Stück (${teile.length})`);
  const z = profil(res, linie(W, sohle, -0.47, 0.47, 300)).filter(Number.isFinite);
  let steigt = 0; for (let i = 1, lo = z[0]; i < z.length; i++) { lo = Math.min(lo, z[i]); steigt = Math.max(steigt, z[i] - lo); }
  ok(steigt < 0.45, `das Flussbett fällt zur Mündung hin, auch durch den Damm (steigt nirgends mehr als ${zahl(steigt, 2)} mm; der Damm ist ${zahl(150 * plan.scale * m.exaggeration, 1)} mm hoch)`);
  if (!process.argv.includes('--schnell')) {
    const dir = path.join(OUT, 'fluesse_tal'); fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
    for (const [fn, q] of Object.entries(makeStlFiles(res))) fs.writeFileSync(path.join(dir, 'stl', fn), q);
    fs.writeFileSync(path.join(dir, 'fluesse_tal.3mf'), projectFile(res).bytes);
    const layout = res.plates.map((q, i) => ({ plate: i + 1, name: q.name, primeTower: q.primeTower, towerPos: q.towerPos, objects: q.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((x) => ({ name: x.name, slot: x.slot })) })) }));
    fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout, settings: PRINT_SETTINGS }, null, 1));
  }
  freeAll();
  for (const [art, text, pruef] of [['off', 'aus: keine Flüsse', (r) => !blauVon(r) && !r.meta.rivers], ['carve', 'nur eingetieft: kein Blau, aber eine Rinne', (r) => { const zc = profil(r, linie(W, sohle, -0.3, 0.2, 50)), neben = profil(r, linie(W, (x) => sohle(x) + 0.02 * W, -0.3, 0.2, 50)); const t = zc.map((v, i) => neben[i] - v); r.tief = t.sort((a, b) => a - b)[Math.floor(t.length / 10)]; return !blauVon(r) && r.meta.rivers && r.tief > 0.3; }], ['colorAll', 'bis zur Quelle blau', (r) => !!blauVon(r) && r.meta.riverColor === null]]) {
    const r = buildModel(param(W, { water: { rivers: art } }), dem, water), k = reportOf(r); const gut = pruef(r); ok(k.issues.length === 0 && gut, `${text} (${k.plates[0].swaps} Wechsel${r.tief != null ? `, ${zahl(r.tief, 2)} mm tief und mehr` : ''})`); freeAll();
  }
}

console.log('\nModell: Mündungstrichter, 100 km');
{
  // Meer im Westen, davon ein Trichter 30 km ins Land, der am Ende nur 200 m breit ist (0,3 mm auf der Karte): wie bei der Elbe
  const W = 100000, km = (x, y) => ll(x * 1000, y * 1000), n = 300, half = 0.62 * W, d = (2 * half) / n, data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (-half + (i + 0.5) * d) / 1000, y = (half - (j + 0.5) * d) / 1000; data[j * n + i] = Math.max(0, 3 * (x + 20) + 4 * Math.max(0, Math.abs(y) - 2)); }
  const dem = { kind: 'grid', epsg: 4326, x0: C0.lon - half / kx, y1: C0.lat + half / ky, dx: d / kx, dy: d / ky, nx: n, ny: n, data, source: 'kuenstlich', label: 'Küste', credits: ['künstliche Testdaten'], look: 3, fine: true, low: 0.01, flat: 0.04 };
  const land = [km(-20, 70), km(70, 70), km(70, -70), km(-20, -70), km(-20, -2), km(-5, -1), km(10, -0.1), km(10, 0.1), km(-5, 1), km(-20, 2)], fluss = Array.from({ length: 19 }, (_, i) => km(55 - 2.5 * i, 0));
  // Abstand (mm) zwischen Fluss und Meer: null, wenn beide ein Stück sind oder sich berühren
  const bau = (ufer, river) => { const r = buildModel(param(W), dem, { source: 'ne10', sea: { land: [[ufer]] }, lakes: [], rivers: [river] }), k = reportOf(r), T = blauVon(r).mesh.decompose(), o = { weg: T.length < 2 ? 0 : T[0].minGap(T[1], 40), teile: T.length, fehler: k.issues.length, blau: r.meta.riverColor && r.meta.riverColor.colored }; freeAll(); return o; };
  const u = fluss.map((_, i) => 0.3 + i * 0.025), a = bau(land, { pts: fluss, u, end: true, sea: true }), ohne = bau(land, { pts: fluss, u });
  ok(a.weg < 0.02 && a.teile < 3 && !a.fehler && a.blau > 40 && ohne.weg > 2, `der Fluss läuft durch den Trichter bis ins Meer (Abstand ${zahl(a.weg, 2)} mm, ohne Verlängerung ${zahl(ohne.weg, 1)} mm; ${a.blau} % blau)`);
  // Kein Wasser in den Daten (die ganz großen Karten haben eine grobe Küste): geradeaus zum Meer
  const g = bau([km(-20, 70), km(70, 70), km(70, -70), km(-20, -70)], { pts: [...fluss, km(-17, 0)], u: [...u, 0.9], end: true, sea: true });
  ok(g.weg < 0.02 && g.teile < 3 && !g.fehler, `endet er kurz vor einer groben Küste, wird er bis dorthin verlängert (Abstand ${zahl(g.weg, 2)} mm)`);
}

console.log('\nModell: Natural Earth, 100 km, die Linien liegen neben dem Tal');
{
  const W = 100000, { dem, sohle } = gelaende(W), neben = (x) => sohle(x) + 1900, plan = planGeometry(param(W));
  const haupt = { pts: linie(W, neben, -0.6, 0.6, 14), u: Array.from({ length: 15 }, (_, i) => 0.3 + i * 0.09) }, seite = { pts: [ll(1500, sohle(0) + 0.4 * W), ll(1500, sohle(0) + 0.2 * W), ll(1500, neben(1500))], u: [0, 0.2, 0.4], end: true };
  // Lage: Raster wie im Modell
  const c = 0.5, n = 400, g = { nx: n, ny: n, c, x0: (-(n - 1) * c) / 2, y0: (-(n - 1) * c) / 2 }, elev = new Float64Array(n * n), S = 1 / plan.scale;
  const hoehe = (x, y) => { const D = dem, [lon, lat] = ll(x, y), i = Math.min(D.nx - 1, Math.max(0, Math.round((lon - D.x0) / D.dx - 0.5))), j = Math.min(D.ny - 1, Math.max(0, Math.round((D.y1 - lat) / D.dy - 0.5))); return D.data[j * D.nx + i]; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) elev[j * n + i] = hoehe((g.x0 + i * c) * S, (g.y0 + j * c) * S);
  const toMM = (lon, lat) => plan.proj.toMM(lat, lon), P = placeRivers([haupt, seite], { toMM, box: [-80, -80, 80, 80], g, elev, scale: plan.scale, free: true });
  const abst = (r, a, b) => { let s = 0, k = 0; for (const [x, y] of r.pts) if (x > a && x < b) { s = Math.max(s, Math.abs(y - sohle(x * S) / S)); k++; } return k ? s : Infinity; };
  ok(abst(P[0], -70, 70) < 1.3, `der Fluss rückt ins Tal: vorher ${zahl(1900 / S, 1)} mm daneben, jetzt höchstens ${zahl(abst(P[0], -70, 70), 1)} mm`);
  const e = P[1].pts[P[1].pts.length - 1]; let d = Infinity; for (const q of P[0].pts) d = Math.min(d, Math.hypot(q[0] - e[0], q[1] - e[1]));
  ok(d < 0.3 && P[1].pts.length === P[1].u.length, `der Nebenfluss endet am verschobenen Hauptfluss (${zahl(d, 2)} mm)`);
  const fest = placeRivers([haupt], { toMM, box: [-80, -80, 80, 80], g, elev, scale: plan.scale, free: false });
  ok(Math.abs(abst(fest[0], -70, 70) - 1900 / S) < 1.2, 'Linien aus OpenStreetMap bleiben, wo sie sind');
  const res = buildModel(param(W), dem, { source: 'ne10', sea: null, lakes: [], rivers: [haupt, seite] }), rep = reportOf(res);
  ok(rep.issues.length === 0 && blauVon(res).mesh.decompose().length === 1, `im Modell ein zusammenhängendes blaues Stück (${rep.plates[0].swaps} Wechsel, zu ${res.meta.riverColor.colored} % blau)`);
  freeAll();
  // Steiles Tal: Blau lohnt sich nicht bis zur Quelle – dort beginnt der Fluss als schmale Spitze, oberhalb ist nichts
  const steil = gelaende(W, { fall: 2600 }), r2 = buildModel(param(W), steil.dem, { source: 'ne10', sea: null, lakes: [], rivers: [{ pts: linie(W, steil.sohle, -0.6, 0.6, 40), u: Array.from({ length: 41 }, (_, i) => 0.3 + i * 0.03) }] }), k2 = reportOf(r2), b2 = blauVon(r2);
  const x0 = b2.mesh.boundingBox().min[0], q2 = b2.mesh.decompose();
  let lo = Infinity, hi = -Infinity; const V = b2.arrays.positions; for (let i = 0; i < V.length; i += 3) if (V[i] < x0 + 1.5) { lo = Math.min(lo, V[i + 1]); hi = Math.max(hi, V[i + 1]); }
  ok(k2.issues.length === 0 && q2.length === 1 && r2.meta.riverColor.colored < 95 && hi - lo < 1.3, `steiles Tal: zu ${r2.meta.riverColor.colored} % blau (${r2.meta.riverColor.more} Schichten mehr), beginnt schmal (${zahl(hi - lo, 1)} mm)`);
  freeAll();
}
done('Flüsse');
