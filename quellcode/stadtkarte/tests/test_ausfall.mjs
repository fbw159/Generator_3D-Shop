// Fehlende und veraltete Daten, Quellenvermerke (seit 3.9) – Node, ohne Netz, mit nachgebildeten Antworten:
//   A. Amtliche 3D-Gebäude: Fehlt ein Teilverzeichnis oder eine Kachel, bleiben die übrigen Häuser (bis 3.8 fielen in Görlitz
//      alle weg, weil eine Datei beim Amt fehlt); ein kurzer Aussetzer wird ein zweites Mal versucht; was fehlt, wird gemeldet
//   B. Kartendaten: Hat der erste Server nur alte Daten, zählt der nächste; die alten gelten nur, wenn es keine neueren gibt
//   C. Hinweise für Prüfbericht, LIESMICH.txt und Kundenansicht
//   D. Quellenvermerke: alle 151 Quellen von Mapterhorn mit dem richtigen Amt, vorgeschriebene Texte, Lizenzadressen
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_ausfall.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadBuildings } from '../src/core/laserdata.js';
import { askOverpass, ageDays, OVERPASS_SERVERS } from '../src/core/osm.js';
import { dataNotes, dropFailed } from '../src/ui/engine.js';
import { withDefaults } from '../src/core/model.js';
import { mapterhornCredit } from '../src/core/mapterhorn.js';
import { SURFACE_SOURCES } from '../src/core/oberflaeche.js';
import { BUILDING_SOURCES, TERRAIN_SOURCES } from '../src/core/laserdata.js';
import { schottland, tilesCredit, licenseLine, wrapBack, SCHOTTLAND, OSM_BACK } from '../src/core/quellen.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const warn = console.warn;
console.warn = () => {};

// ---------------------------------------------------------------------------
console.log('A. Amtliche 3D-Gebäude mit Lücken');
const D2R = Math.PI / 180, rad = (r) => [r[0] * D2R, r[1] * D2R, r[2] * D2R, r[3] * D2R, 0, 30];
const KACHELN = { '10_695_894': [12.0883, 54.0656, 12.0971, 54.073], '10_695_895': [12.0883, 54.0732, 12.0977, 54.08], '10_696_895': [12.0972, 54.0729, 12.1063, 54.0806] };
const all = rad([12.08, 54.06, 12.11, 54.09]);
const ast = (n) => ({ boundingVolume: { region: all }, geometricError: 30, content: { uri: `t_${n}.json` } });
const verzeichnis = (list) => ({ asset: { version: '1.0' }, geometricError: 30, root: { boundingVolume: { region: all }, geometricError: 30, refine: 'ADD', children: list.map((k) => ({ boundingVolume: { region: rad(KACHELN[k]) }, geometricError: 30, content: { uri: `content/${k}.glb` } })) } });
const WURZEL = { asset: { version: '1.0' }, geometricError: 1000, root: { transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3941416, 726944.625, 4944959.5, 1], boundingVolume: { region: rad([5.8, 47.2, 15.1, 55.1]) }, geometricError: 1000, refine: 'ADD', children: [ast(1), ast(2)] } };
const BBOX = [54.0725, 12.092, 54.0785, 12.102];
let lauf = 0;
/** answer(url) -> Status oder null (= normale Antwort) */
async function load(answer) {
  const n = {}, id = ++lauf; // getJson merkt sich Antworten je Adresse: je Lauf eine eigene
  globalThis.fetch = async (url) => {
    const u = String(url);
    n[u] = (n[u] || 0) + 1;
    const s = answer(u, n[u]);
    if (s === 'aus') throw new TypeError('Failed to fetch');
    if (s) return new Response('', { status: s });
    if (u.endsWith('lod2_4326_null.json')) return new Response(JSON.stringify(WURZEL));
    if (u.endsWith('t_1.json')) return new Response(JSON.stringify(verzeichnis(['10_695_894', '10_695_895'])));
    if (u.endsWith('t_2.json')) return new Response(JSON.stringify(verzeichnis(['10_696_895'])));
    const m = u.match(/content\/([\d_]+)\.glb$/);
    return new Response(zlib.gunzipSync(fs.readFileSync(path.join(FIX, `laserscan_campus/basemap_de/${m[1]}.glb.gz`))));
  };
  const ausfall = [], src = BUILDING_SOURCES[0], url = src.url;
  src.url = url.replace('sgx.', `test${id}.`);
  try {
    const d = await loadBuildings(BBOX, { pause: 1, onWarn: (t, info) => ausfall.push(info) });
    return { d, n: d ? d.buildings.length : 0, ausfall, tries: n };
  } finally { src.url = url; }
}
{
  const voll = await load(() => null);
  ok(voll.n > 300 && !voll.ausfall.length, `alles da: ${voll.n} Häuser, keine Meldung`);
  const ohne = await load((u) => (u.endsWith('t_2.json') ? 404 : null));
  ok(ohne.n > 100 && ohne.n < voll.n && ohne.ausfall.length === 1 && ohne.ausfall[0].teile === 1 && !ohne.ausfall[0].spaeter, `ein Teilverzeichnis fehlt (404): ${ohne.n} Häuser bleiben, gemeldet als dauerhaft`);
  ok(Object.entries(ohne.tries).filter(([u]) => u.endsWith('t_2.json')).every(([, k]) => k === 1), '… und wird nicht noch einmal gefragt');
  const kachel = await load((u) => (u.endsWith('10_695_895.glb') ? 500 : null));
  ok(kachel.n > 50 && kachel.n < voll.n && kachel.ausfall[0].teile === 1 && kachel.ausfall[0].spaeter, `eine Kachel antwortet mit 500: ${kachel.n} Häuser, gemeldet als vorübergehend`);
  const kurz = await load((u, k) => ((u.endsWith('t_1.json') || u.endsWith('10_695_894.glb')) && k === 1 ? 503 : null));
  ok(kurz.n === voll.n && !kurz.ausfall.length, 'kurzer Aussetzer: beim zweiten Versuch ist alles da');
  const nichts = await load((u) => (/t_\d\.json$/.test(u) ? 404 : null));
  ok(nichts.d === null && nichts.ausfall.length === 1 && nichts.ausfall[0].teile === 0 && !nichts.ausfall[0].spaeter, 'alle Teile fehlen beim Amt: keine Häuser, eine Meldung');
  const aus = await load(() => 'aus');
  ok(aus.d === null && aus.ausfall.length === 1 && aus.ausfall[0].spaeter, 'Dienst nicht erreichbar: eine Meldung, vorübergehend');
}

// ---------------------------------------------------------------------------
console.log('B. Alter der Kartendaten');
const rueck = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => rueck(f, (ms || 0) / 200, ...a); // Pausen und Zeitgrenzen im Zeitraffer
const [ERSTER, ZWEITER] = OVERPASS_SERVERS.map((s) => s.url);
const vor = (tage) => new Date(Date.now() - tage * 864e5).toISOString().replace(/\.\d+Z/, 'Z');
let log = [];
const antwort = (map) => {
  log = [];
  globalThis.fetch = async (url) => {
    log.push(url === ERSTER ? 1 : 2);
    const a = map(url === ERSTER ? 1 : 2, log.length);
    if (a === 'aus') throw new TypeError('Failed to fetch');
    if (typeof a === 'number' && a >= 400) return new Response('', { status: a });
    return new Response(JSON.stringify({ version: 0.6, osm3s: { timestamp_osm_base: a }, elements: [] }));
  };
};
{
  ok(Math.abs(ageDays('2026-06-01T08:52:28Z', '2026-12-23T08:52:28Z') - 205) < 0.01 && ageDays('') === null && ageDays('quatsch') === null, 'Alter gegen den Zeitpunkt des Abrufs, unbekannter Stand zählt nicht als alt');
  antwort((s) => (s === 1 ? vor(200) : vor(0)));
  let r = await askOverpass('x');
  ok(r.server === ZWEITER && log.join() === '1,2', 'erster Server hat Daten von vor 200 Tagen: Der zweite wird gefragt');
  r = await askOverpass('x');
  ok(r.server === ZWEITER && log.join() === '1,2,2', 'in derselben Sitzung kommt er danach zuerst dran');
  antwort((s) => (s === 1 ? vor(200) : 'aus'));
  r = await askOverpass('x');
  ok(r.server === ERSTER && ageDays(r.timestamp) > 199 && log.filter((x) => x === 1).length === 1, `der zweite antwortet nicht: alte Daten als Notlösung, nach ${log.filter((x) => x === 2).length} Versuchen und nur einmal geladen`);
  antwort((s) => (s === 1 ? vor(1) : 'aus'));
  r = await askOverpass('x');
  ok(r.server === ERSTER && ageDays(r.timestamp) < 2, 'der erste hat inzwischen neue Daten: wieder in Ordnung');
  antwort((s) => (s === 1 ? vor(1) : vor(0)));
  await askOverpass('x');
  ok(log.join() === '1', '… und kommt wieder zuerst dran');
  antwort((s) => (s === 1 ? vor(200) : vor(100)));
  r = await askOverpass('x');
  ok(r.server === ZWEITER && log.join() === '1,2', 'beide alt: die neueren von beiden, ohne weitere Runden');
  antwort(() => vor(200));
  r = await askOverpass('x', { maxAge: 365 });
  ok(log.length === 1, 'Gewässer der Reliefkarte: 200 Tage sind in Ordnung');
  antwort((s, k) => (k < 5 ? 504 : vor(0)));
  const warten = [];
  r = await askOverpass('x', { onWait: (s) => warten.push(s) });
  ok(r.text && log.length === 5 && warten.join() === '5,4,3,2,1,10,9,8,7,6,5,4,3,2,1', 'ausgelastete Server: Pausen von 5 und 10 Sekunden wie bisher');
  antwort(() => 'aus');
  let f = null;
  try { await askOverpass('x', { what: 'Gewässer' }); } catch (e) { f = e.message; }
  ok(/^Gewässer konnten nicht geladen werden \(.*private\.coffee.*overpass-api\.de/.test(f) && log.length === 12, 'keiner antwortet: Fehler nach sechs Runden');
}
globalThis.setTimeout = rueck;

// ---------------------------------------------------------------------------
console.log('C. Hinweise');
{
  const p = withDefaults({ groundWidth: 1500 }), jetzt = new Date().toISOString();
  const osm = { timestamp: jetzt, fetched: jetzt };
  const a = { was: 'Gebäude', quelle: '3D-Gebäude LoD2', grund: 'antwortet mit 404', teile: 1, spaeter: false };
  const meta = (o) => ({ lod2: {}, counts: { buildings: 1000, buildingsOsm: 300, ...o } });
  let n = dataNotes({ osm }, p, meta());
  ok(!n.intern.length && !n.kunde, 'alles da: nichts zu sagen');
  n = dataNotes({ osm, lod2: { ausfall: [a] } }, p, meta());
  ok(n.intern.length === 1 && /Ein Teil fehlt \(antwortet mit 404\)/.test(n.intern[0]) && !n.kunde, 'Datei fehlt beim Amt: Prüfbericht ja, Kundschaft nein');
  n = dataNotes({ osm, lod2: { ausfall: [{ ...a, teile: 0, spaeter: true }] } }, p, { counts: { buildings: 1000 } });
  ok(/nicht erreichbar.*„Daten neu laden“/.test(n.intern[0]) && /Daten für Häuser waren gerade nicht/.test(n.kunde) && !/basemap|Server|LoD2|OpenStreetMap/.test(n.kunde), 'Dienst aus: Prüfbericht mit Quelle, Kundschaft ohne');
  n = dataNotes({ osm, lod2: { ausfall: [{ ...a, spaeter: true }] } }, p, meta({ buildingsOsm: 5 }));
  ok(!n.intern.length && !n.kunde, 'Dienst des Nachbarlandes aus, hier fehlt kein Haus: nichts zu sagen');
  const g = { was: 'Gelände', quelle: 'DGM5', grund: 'x', teile: 0, spaeter: true };
  n = dataNotes({ osm, ldem: { ausfall: [g], dem: { credits: [null] } } }, p, meta());
  ok(/Genaues Gelände war nicht erreichbar/.test(n.intern[0]) && /Höhen/.test(n.kunde), 'genaues Gelände fehlt');
  n = dataNotes({ osm, ldem: { ausfall: [g], dem: { credits: [{ kurz: 'x' }] } } }, p, meta());
  ok(!n.intern.length, 'ein anderer Dienst hat das Gelände geliefert: nichts zu sagen');
  n = dataNotes({ osm, ldem: { ausfall: [g], dem: null } }, p, meta(), true);
  ok(n.intern.length === 1 && /^Es waren keine Höhendaten erreichbar \(DGM5: x\)\. Die Karte ist deshalb flach\..*„Daten neu laden“/.test(n.intern[0]) && n.kunde === 'Die Höhen waren gerade nicht erreichbar. Die Karte ist deshalb flach.', 'gar keine Höhen: Beide erfahren, dass die Karte flach ist');
  const alt = { timestamp: '2026-05-31T10:00:00Z', fetched: '2026-12-23T10:00:00Z' };
  n = dataNotes({ osm: alt }, p, meta());
  ok(/vom 31\. Mai 2026/.test(n.intern[0]) && /vom 31\. Mai 2026/.test(n.kunde), 'alte Kartendaten: beide erfahren das Datum');
  const S = { osm: alt, lod2: { ausfall: [a] }, surf: { data: 1 }, ldem: { dem: 1 } };
  dropFailed(S);
  ok(!S.osm && !S.lod2 && S.surf && S.ldem, '„Noch einmal laden“ vergisst nur, was fehlte oder alt war');
}

// ---------------------------------------------------------------------------
console.log('D. Quellenvermerke');
{
  // Alle Quellen von Mapterhorn (download.mapterhorn.com/attribution.json, 23.12.2026) mit dem erwarteten Kurznamen
  const Q = JSON.parse(fs.readFileSync(path.join(FIX, 'mapterhorn_quellen.json'), 'utf8')).map(([id, short, producer, license, name, res, soll]) => ({ id, short, producer, license, name, res, soll }));
  const falsch = Q.filter((q) => mapterhornCredit([q]).kurz !== `${q.soll} (über Mapterhorn)`).map((q) => q.id);
  ok(Q.length === 151 && !falsch.length, `${Q.length} Quellen mit dem richtigen Amt ${falsch.join(' ')}`);
  const q = (id) => mapterhornCredit([Q.find((x) => x.id === id)]);
  ok(/ASTER GDEM/.test(q('isr10').kurz) && /Norsk Polarinstitutt/.test(q('nosvalbard').kurz) && /Umhvørvisstovan/.test(q('dkfaroe').kurz) && /Island/.test(q('is').kurz), 'Israel, Spitzbergen, Färöer und Island verwechselt niemand mehr');
  ok(/produced using Copernicus WorldDEM-30 © DLR e\.V\. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved/.test(q('glo30').lang) && /do not incur any liability/.test(q('glo30').lang), 'Copernicus: vorgeschriebener Text mit Haftungssatz');
  ok(Object.keys(SCHOTTLAND).length === 8 && /Scottish Water \(2012\).*Fugro \(2021\)/.test(schottland(['phase-1', 'phase-5', 'phase-1']).lang), 'Schottland: nur die Befliegungen, die auf der Karte sind');
  const alle = [...BUILDING_SOURCES, ...TERRAIN_SOURCES, ...SURFACE_SOURCES];
  ok(alle.every((s) => s.credit && s.credit.kurz && s.credit.kurz.length <= 90), `${alle.length} Dienste mit kurzem Vermerk`);
  ok(/All rights reserved/.test(SURFACE_SOURCES.find((s) => s.id === 'ea-lidar').credit.kurz) && /MDSNE 2008-2015 CC-BY 4\.0 scne\.es/.test(SURFACE_SOURCES.find((s) => s.id === 'cnig-mdsn').credit.kurz), 'England und Spanien im vorgeschriebenen Wortlaut');
  const t = (b, z) => tilesCredit(b, z);
  ok(/Land Information New Zealand/.test(t([-44, 169, -43, 171], 11)) && !/New Zealand/.test(t([54, 12, 54.2, 12.3], 11)) && /Kartverket/.test(t([60.5, 7, 61, 8], 11)) && /Environment Agency/.test(t([51.3, -0.5, 51.7, 0.2], 11)) && !/Kartverket/.test(t([35, -25, 71, 45], 5)), 'Terrain Tiles: Vermerke der Länder, die auf der Karte liegen');
  ok(licenseLine(['© X, CC BY 4.0', 'dl-de/by-2-0', '[Open Government Licence - Canada]']) === 'Lizenztexte: CC BY 4.0: creativecommons.org/licenses/by/4.0; Datenlizenz Deutschland – Namensnennung 2.0: www.govdata.de/dl-de/by-2-0; Open Government Licence – Canada: open.canada.ca/en/open-government-licence-canada', 'Adressen der Lizenztexte');
  ok(licenseLine(['gemeinfrei']) === null, 'ohne Lizenz keine Zeile');
  const w = wrapBack('Gebäudehöhen: © Environment Agency copyright and/or database right 2022. All rights reserved.');
  ok(w.length === 2 && w.every((l) => l.length <= 60) && wrapBack('Gebäude und Gelände: © GeoBasis-DE / BKG 2026 (Daten verändert), CC BY 4.0').length === 1, 'Rückseite: lange Vermerke auf zwei Zeilen, der deutsche bleibt auf einer');
  ok(OSM_BACK.includes('openstreetmap.org/copyright'), 'Rückseite nennt die Adresse von OpenStreetMap');
}
console.warn = warn;
console.log(fails ? `\n${fails} Fehler` : '\nAlles in Ordnung.');
process.exit(fails ? 1 : 0);
