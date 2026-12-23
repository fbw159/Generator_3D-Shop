// Höhendaten der Reliefkarte (seit 3.4: Geländemodelle weiterer Länder über Mapterhorn; Node, Netz nachgebildet in
// hoehennetz.mjs):
//   1. Laden: bis 25 km Kartenbreite überall die Geländemodelle, darüber und ohne „Amtliche Höhen“ die Terrain Tiles;
//      Zwischenspeicher, mitten in Deutschland ohne Mapterhorn, an der Grenze ohne Stufe
//   2. Hoher Norden: 25 km gehen überall, mit wenigen Abrufen
//   3. Aufträge aus früheren Versionen: gleiche Höhen ohne neuen Abruf, erst „Daten neu laden“ holt die neuen
//   4. Quellenvermerk: kurz auf der Rückseite, ausführlich in Prüfbericht und LIESMICH.txt
//   5. Anzeige der Quelle in Schritt 3
//   6. Leere Kacheln der Terrain Tiles: aus der nächstgröberen Zoomstufe gefüllt (Topografie und Stadtkarte)
//   7. Quellen der Terrain Tiles nur, wenn sie wirklich im Land stecken; Großbritannien mit Vermerk statt Warnung (seit 3.9)
//   8. Mapterhorn fällt aus: Terrain Tiles wie bisher, Hinweis im Prüfbericht
//   9. Grenzen: Tschechien und Spanien liefern jenseits der Grenze 0 m, Frankreich am Rand Löcher (Topografie, Stadtkarte)
//  10. Flaches Land (seit 3.5): doppelt so hoch, wo die Höhen den nackten Boden zeigen; Aufträge bis 3.4.1 wie damals
//  11. Hügelland mindestens 3 % der Breite hoch, steile kleine Karten feiner gerundet (seit 3.6); Aufträge bis 3.5 wie damals
// Aufruf (im Ordner quellcode): node topografie/tests/test_hoehen.mjs
import { setup, ok, done } from './lib.mjs';
import { hoehennetz, fein, grob, GRENZE } from './hoehennetz.mjs';
import { fmtFactor, planGeometry, withDefaults } from '../src/core/proj.js';
import { fetchDem, chooseZoom } from '../src/core/data.js';
import { makeSampler } from '../src/core/sampler.js';
import { buildModel, wrapCredit, TERRAIN_BACK, RELIEF } from '../src/core/model.js';
import { niceFactor } from '../src/core/relief.js';
import { reliefWhy } from '../src/core/texte.js';
import { ensureDem, orderJson, applyOrder, officialLabels } from '../src/ui/engine.js';
import { mapterhornSources, mapterhornCredit, loadMapterhorn, _test } from '../../stadtkarte/src/core/mapterhorn.js';
import { loadTerrain } from '../../stadtkarte/src/core/laserdata.js';
import { OHNE_MODELL, inRing } from '../../stadtkarte/src/core/umrisse.js';
import { fetchDem as stadtDem, chooseZoom as stadtZoom, makeSampler as stadtSampler, terrarium, dropBroken } from '../../stadtkarte/src/core/terrain.js';
import { freeAll } from '../../stadtkarte/src/core/geo.js';

const N = hoehennetz();
const karte = (lat, lon, km, more = {}) => withDefaults({ name: 'Test', center: { lat, lon }, groundWidth: km * 1000, text: { top: 'TEST', bottom: '' }, detail: 'low', ...more });
const laden = async (p, S = {}) => { S.params = p; await ensureDem(S, p, planGeometry(p)); return S; };
/** Größter Abstand der geladenen Höhen von f auf dem Raster des Modells (m); fehlt eine Höhe: Infinity. */
const abstand = (S, f, p = S.params) => {
  const plan = planGeometry(p), s = makeSampler(S.dem), W = plan.dims.innerW, H = plan.dims.innerH;
  let d = 0;
  for (let j = 0; j <= 60; j++) for (let i = 0; i <= 60; i++) { const [la, lo] = plan.proj.toLatLon((i / 60 - 0.5) * W, (j / 60 - 0.5) * H), v = s(la, lo); d = Math.max(d, Number.isFinite(v) ? Math.abs(v - f(la, lo)) : Infinity); }
  return d;
};
const zahl = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------------------
console.log('1. Laden');
{
  const AT = karte(47.1, 11.4, 8), aus = karte(47.1, 11.4, 8, { relief: { official: false } });
  let S = await laden(AT);
  ok(S.dem.source === 'mapterhorn' && S.demKey === 'amtlich' && N.n.mapterhorn > 0 && !N.n.terrain && !N.n.dgm5, `Tirol 8 km: Mapterhorn, ohne Terrain Tiles (${JSON.stringify(N.n)})`);
  ok(abstand(S, fein) < 6, `… Höhen stimmen auf ${zahl(abstand(S, fein))} m`);
  const alt = S.dem; N.null();
  await laden(AT, S);
  ok(S.dem === alt && !N.urls.length, '… noch einmal ohne neuen Abruf');
  await laden(karte(47.1, 11.4, 3), S);
  ok(S.dem !== alt && S.dem.z > alt.z, '… kleinerer Ausschnitt: feiner neu geladen');
  N.null(); await laden(aus, S);
  ok(S.dem.source === 'terrain-tiles' && S.demKey === 'tiles' && !N.n.mapterhorn && !N.n.verzeichnis && abstand(S, grob, aus) < 6, '„Amtliche Höhen“ aus: Terrain Tiles, Mapterhorn wird nicht gefragt');
  N.null(); await laden(AT, S);
  ok(S.dem.source === 'mapterhorn', '… wieder an: Geländemodell');
  N.null(); S = await laden(karte(47.1, 11.4, 25));
  ok(S.dem.source === 'mapterhorn', '25 km Kartenbreite: Geländemodell');
  N.null(); S = await laden(karte(47.1, 11.4, 26));
  ok(S.dem.source === 'terrain-tiles' && S.demKey === 'tiles' && !N.n.mapterhorn && !N.n.verzeichnis, '26 km: Terrain Tiles wie bisher');
  N.null(); S = await laden(karte(47.45, 19.05, 15));
  ok(S.dem.source === 'terrain-tiles' && S.demKey === 'amtlich' && !N.n.mapterhorn && !S.dem.outage, 'nur GLO-30 (Budapest): es bleiben die Terrain Tiles');
  N.null(); await laden(karte(47.45, 19.05, 15), S);
  ok(!N.urls.length, '… noch einmal ohne neuen Abruf');
  N.null(); S = await laden(karte(51.8, 10.6, 25));
  ok(S.dem.source === 'basemap-de-dgm5' && !N.n.mapterhorn && !N.n.verzeichnis && !N.n.terrain && abstand(S, fein) < 10, `Harz 25 km: DGM5, Mapterhorn wird nicht gefragt (${JSON.stringify(N.n)})`);
  N.null(); S = await laden(karte(47.555, 12.93, 15));
  const [a, b] = S.dem.kind === 'stack' ? S.dem.layers.map((l) => l.source) : [];
  ok(a === 'basemap-de-dgm5' && b === 'mapterhorn' && !N.n.terrain && abstand(S, fein) < 10, `Watzmann 15 km: DGM5 und dahinter Mapterhorn, keine Stufe (${zahl(abstand(S, fein))} m)`);
  N.null(); S = await laden(karte(40.7, -74, 10));
  ok(S.dem.source === 'mapterhorn' && !N.n.andere, 'USA: Mapterhorn, ohne den langsamen Dienst des USGS');
}

// ---------------------------------------------------------------------------
console.log('2. Hoher Norden');
for (const [ort, la, lo, hoch] of [['Lofoten', 68.25, 14.6, 1], ['Lofoten hochkant', 68.25, 14.6, 1.5], ['Spitzbergen', 78.2, 16, 1], ['Nordgrönland', 83.3, -33, 1.3]]) {
  const p = karte(la, lo, 25, hoch > 1 ? { shape: 'rect', width: 150, height: 150 * hoch } : {}), b = planGeometry(p).bbox;
  const x = (v) => Math.floor(((v + 180) / 360) * 4096), y = (v) => { const r = (v * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 4096); };
  const felder = (x(b[3]) - x(b[1]) + 1) * (y(b[0]) - y(b[2]) + 1);
  N.null();
  const S = await laden(p);
  ok(S.dem.source === 'mapterhorn' && !S.dem.outage && abstand(S, fein) < 25 && felder > 64 && (N.n.verzeichnis || 0) <= 6 && N.n.mapterhorn <= 36, `${ort} 25 km: ${felder} Felder im Verzeichnis, ${N.n.verzeichnis || 0} + ${N.n.mapterhorn} Abrufe, Höhen auf ${zahl(abstand(S, fein))} m`);
}
{
  const s = await mapterhornSources([84.6, 10, 84.95, 14]); // am Rand der Webkarten-Projektion
  ok(s.length === 1 && s[0].id === 'glo30', 'bis 85° Breite');
  N.null(); const S = await laden(karte(82.9, 20, 25));
  ok(S.dem.source === 'mapterhorn' && !S.dem.outage && !N.n.terrain, 'offenes Meer bei 83° Nord: GLO-30 über Mapterhorn (seit 3.9), ohne Fehler');
  N.null(); N.meer = () => true; const M = await laden(karte(82.9, 20, 25)); N.meer = () => false;
  ok(M.dem.layers.map((l) => l.source).join() === 'mapterhorn,terrain-tiles' && !M.dem.outage, '… gibt es dort keine Kacheln: Terrain Tiles, ohne Fehler');
}

// ---------------------------------------------------------------------------
console.log('3. Aufträge aus früheren Versionen');
{
  /** Auftragsdatei, wie die Version v sie geschrieben hat (Terrain Tiles bzw. amtlicher Dienst). */
  const auftrag = async (p, v, key, official) => {
    const S = await laden({ ...p, relief: { ...p.relief, official } });
    const j = JSON.parse(orderJson(S, p, true));
    j.version = v; j.dem.key = key;
    return j;
  };
  const AT = karte(47.1, 11.4, 8);
  for (const v of ['3.1', '3.2', '3.3', '3.3.1']) {
    const j = await auftrag(AT, v, 'tiles', false), S = {};
    applyOrder(S, j); N.null();
    const vor = S.dem;
    await ensureDem(S, S.params, planGeometry(S.params));
    ok(S.dem === vor && !N.urls.length && abstand(S, grob, AT) < 6.5, `Version ${v}, Tirol: gespeicherte Höhen, kein Abruf`);
    if (v !== '3.3.1') continue;
    S.dem = null; await ensureDem(S, S.params, planGeometry(S.params)); // „Daten neu laden“
    ok(S.dem.source === 'mapterhorn' && abstand(S, fein, AT) < 6, '… „Daten neu laden“ holt die neuen Höhen');
    // am Handy gespeichert (gröberes Raster), am Rechner geöffnet: wie bisher kein Abruf, solange die Kacheln fein genug sind
    const T = {}, p = { ...AT, detail: 'mid' };
    applyOrder(T, { ...j, params: p }); N.null();
    await ensureDem(T, p, planGeometry(p));
    ok(chooseZoom(planGeometry(p).bbox, planGeometry(p).cellM) > j.dem.dem.z || !N.urls.length, '… anderer Detailgrad: kein Abruf, wenn die Kacheln fein genug sind');
  }
  // Schlüssel mit Diensten: 3.1 hat für Orte nahe der Grenze mehr gefragt als spätere Versionen
  for (const [ort, p, v, key] of [['Harz', karte(51.8, 10.6, 12), '3.3', 'amtlich:basemap-de-dgm5'], ['Innsbruck', karte(47.26, 11.4, 8), '3.1', 'amtlich:basemap-de-dgm5'], ['Watzmann', karte(47.555, 12.93, 15), '3.1', 'amtlich:basemap-de-dgm5+cuzk-dmr5g']]) {
    const j = await auftrag(p, v, key, true), S = {};
    applyOrder(S, j); N.null();
    const vor = S.dem;
    await ensureDem(S, S.params, planGeometry(S.params));
    ok(S.dem === vor && !N.urls.length, `Version ${v}, ${ort} („${key}“): kein Abruf`);
  }
  // wie bisher: „Amtliche Höhen“ nach dem Laden umgeschaltet und so gespeichert – dann passen die Daten nicht dazu
  const DE = karte(51.8, 10.6, 12);
  let S = {}; applyOrder(S, await auftrag(DE, '3.3', 'tiles', false)); N.null(); await ensureDem(S, S.params, planGeometry(S.params));
  ok(S.dem.source === 'basemap-de-dgm5', 'Harz mit Terrain Tiles im Auftrag, Schalter an: lädt wie bisher das DGM5');
  S = {}; applyOrder(S, await auftrag(AT, '3.4', 'tiles', false)); N.null(); await ensureDem(S, S.params, planGeometry(S.params));
  ok(S.dem.source === 'mapterhorn', 'neuer Auftrag, Schalter nach dem Laden angeschaltet: lädt die Geländemodelle');
  // neuer Auftrag hin und zurück
  const neu = await laden(AT); S = {};
  applyOrder(S, JSON.parse(orderJson(neu, AT, true))); N.null(); await ensureDem(S, S.params, planGeometry(S.params));
  ok(!N.urls.length && S.dem.source === 'mapterhorn' && S.dem.credits[0].kurz === neu.dem.credits[0].kurz && abstand(S, fein, AT) < 6.5, 'neuer Auftrag: Höhen und Quellenvermerk bleiben, kein Abruf');
}

// ---------------------------------------------------------------------------
await setup();
const bauen = (p, dem, water = null) => { const r = buildModel(p, dem, water); const { meta, warnings } = r; freeAll(); return { meta, warnings, back: meta.back.join('\n'), lang: meta.credits.join('\n') }; };
/** Meer westlich der Länge lo (Format wie Natural Earth). */
const kueste = (p, lo) => { const b = planGeometry(p).bbox; return { source: 'ne10', sea: { land: [[[[lo, b[0] - 1], [b[3] + 1, b[0] - 1], [b[3] + 1, b[2] + 1], [lo, b[2] + 1]]]] }, lakes: [], rivers: [] }; };

console.log('4. Quellenvermerk');
{
  const p = karte(47.1, 11.4, 8), S = await laden(p), r = bauen(p, S.dem);
  ok(/^Höhen: BEV, LDBV, Copernicus \(über Mapterhorn\)$/m.test(r.back) && !/object/.test(r.back + r.lang), `Rückseite: ${r.meta.back.find((l) => /^Höhen/.test(l))}`);
  ok(/^Höhendaten: Geländemodelle über Mapterhorn \(mapterhorn\.com\), Daten verändert: Bundesamt .* ALS DTM \[CC BY 4\.0\]/m.test(r.lang) && !/Terrain Tiles/.test(r.lang + r.back), 'Prüfbericht und LIESMICH.txt: Amt, Datensatz und Lizenz, ohne Terrain Tiles');
  const viele = ['at1', 'atoberoesterreich', 'atsalzburg', 'atkaernten', 'atburgenland', 'at10', 'itbozen', 'tinitaly', 'glo30'].map((id) => ({ id, name: id, producer: id, license: '' }));
  const z = wrapCredit('Höhen: ' + mapterhornCredit(viele).kurz);
  ok(z.length === 4 && z.every((l) => l.length <= 56 && !l.endsWith(' ')) && z.join(' ') === 'Höhen: ' + mapterhornCredit(viele).kurz, `viele Ämter: ${z.length} Zeilen, höchstens ${Math.max(...z.map((l) => l.length))} Zeichen`);
  const r2 = bauen(p, { ...S.dem, credits: [mapterhornCredit(viele)] });
  ok(!r2.warnings.some((w) => /Rückseitentext/.test(w)) && r2.meta.back.length === 6, '… passen auf die Rückseite');
  // Quellen aus den Ländern mit eigenem Dienst wie bisher; nur der doppelte Vorsatz „Höhen: Höhen:“ (USA, Japan) ist weg
  const H = karte(51.8, 10.6, 8), J = await laden(H), rj = bauen(H, J.dem);
  ok(/^Höhen: © GeoBasis-DE \/ BKG \d{4} \(Daten verändert\), CC BY 4\.0$/m.test(rj.back) && /^Höhendaten: © GeoBasis-DE/m.test(rj.lang), 'Harz: Quelle wie bisher');
  const T = karte(35.36, 138.73, 8), K = await laden(T);
  ok(K.dem.source === 'gsi-dem5a' && /^Höhen: Geospatial Information Authority of Japan \(GSI\),\sbearbeitet$/m.test(bauen(T, K.dem).back), 'Japan: „Höhen:“ steht nur einmal davor');
}

console.log('5. Anzeige');
{
  const labels = (p) => officialLabels(p, planGeometry(p));
  ok((await labels(karte(47.1, 11.4, 8))).join() === 'Geländemodell 1 m aus dem Laserscan (BEV, LDBV, über Mapterhorn)', `Tirol: ${await labels(karte(47.1, 11.4, 8))}`);
  N.null();
  ok((await labels(karte(51.8, 10.6, 25))).join() === 'Digitales Geländemodell DGM5 aus dem Laserscan (basemap.de)' && !N.urls.length, 'Harz: DGM5, ohne Anfrage');
  const w = await labels(karte(47.555, 12.93, 15));
  ok(w.length === 2 && /DGM5/.test(w[0]) && /BEV/.test(w[1]) && !/LDBV/.test(w[1]), `Watzmann: ${w.join(' · ')}`);
  ok((await labels(karte(47.45, 19.05, 15))).length === 0, 'Budapest: nichts Genaueres');
  const u = await labels(karte(40.7, -74, 10));
  ok(u.length === 1 && /USGS, über Mapterhorn/.test(u[0]), `New York: ${u}`);
}

console.log('6. Leere Kacheln');
{
  ok(Number.isNaN(terrarium(0, 0, 0)) && terrarium(128, 0, 0) === 0 && terrarium(85, 0, 0) === 85 * 256 - 32768 && terrarium(131, 232, 128) === 1000.5, 'leerer Bildpunkt = keine Daten, alles andere wie bisher (auch der tiefste Meeresgrund)');
  const p = karte(37.751, 14.9934, 5, { detail: 'high' }), plan = planGeometry(p), z = chooseZoom(plan.bbox, plan.cellM);
  const xs = new Set([8873, 8875]); // diese beiden Spalten sind am Ätna auf Zoomstufe 14 leer
  const voll = await fetchDem(plan.bbox, plan.cellM);
  N.leer = (Z, x) => Z === 14 && xs.has(x);
  const luecke = await fetchDem(plan.bbox, plan.cellM);
  let gleich = 0, anders = 0, groesst = 0, nan = 0;
  for (let q = 0; q < voll.data.length; q++) { const x = voll.tx0 + Math.floor((q % voll.w) / 256), d = Math.abs(voll.data[q] - luecke.data[q]); if (!Number.isFinite(luecke.data[q])) nan++; if (xs.has(x)) { anders++; groesst = Math.max(groesst, d); } else if (d === 0) gleich++; }
  ok(z === 14 && voll.filled === 0 && luecke.filled === anders && anders > 0 && gleich + anders === voll.data.length && !nan, `Ätna 5 km: ${anders / 65536} leere Kacheln gefüllt, alle anderen unverändert`);
  ok(groesst < 5, `… höchstens ${zahl(groesst)} m daneben (vorher: 0 m statt ${Math.round(grob(37.751, 14.98))} m)`);
  // Naht am 15. Längengrad (mittlere Kachel): eine Rinne von 6.000 m, einen Bildpunkt breit – so gesehen am 20. Längengrad
  N.naht = (Z, x, i) => (Z === 14 && x === 8874 && i === 170 ? -6000 : 0);
  const naht = await fetchDem(plan.bbox, plan.cellM);
  let tief = 0; for (let q = 0; q < voll.data.length; q++) tief = Math.max(tief, Math.abs(naht.data[q] - voll.data[q]));
  ok(tief < 5, `… mit Rinne in der Naht: höchstens ${zahl(tief)} m daneben`);
  // Die gröbere Zoomstufe liegt anders (hier 12 m höher): kein Absatz am Rand der Lücke, innen ihre Höhe
  N.naht = (Z, x, i, h) => (Z === 13 ? h + 12 : 0);
  const soft = await fetchDem(plan.bbox, plan.cellM), y0 = 300;
  const at = (x, i) => soft.data[y0 * soft.w + (x - soft.tx0) * 256 + i] - voll.data[y0 * soft.w + (x - soft.tx0) * 256 + i];
  ok(Math.abs(at(8874, 0)) < 1e-6 && Math.abs(at(8873, 255)) < 0.5 && Math.abs(at(8875, 0)) < 0.5 && Math.abs(at(8873, 120) - 12) < 0.5 && Math.abs(at(8873, 240) - at(8873, 239)) < 0.5, `… 12 m Unterschied zur gröberen Zoomstufe laufen aus (${[255, 240, 220, 207, 120].map((i) => zahl(at(8873, i))).join(' / ')} m)`);
  N.naht = () => 0;
  N.leer = (Z, x) => (Z === 14 && xs.has(x)) || (Z === 13 && xs.has(x * 2 + 1));
  const zwei = await fetchDem(plan.bbox, plan.cellM);
  ok(zwei.data.every(Number.isFinite), '… auch wenn die gröbere Zoomstufe dort ebenfalls leer ist');
  // Rampen (2.041 m je Bildpunkt, gesehen am Nullmeridian) und eine flache Naht (30 m); echtes Gelände bleibt, wie es ist
  {
    const w = 512, h = 512, d = new Float32Array(w * h), n = (q) => q % w;
    for (let q = 0; q < d.length; q++) d[q] = 1500 + 1400 * Math.sin(n(q) / 30) * Math.cos(Math.floor(q / w) / 25) - (n(q) === 300 ? 250 : 0) * (Math.floor(q / w) === 40 ? 1 : 0);
    const echt = d.slice(); dropBroken(d, w, h, 8);
    ok(d.every((v, q) => v === echt[q]), 'steiles Gelände und ein einzelnes 250 m tiefes Loch: nichts wird angefasst');
    for (let q = 0; q < d.length; q++) { const x = n(q); if (x >= 100 && x < 116) d[q] = Math.max(-32768, echt[q - x + 99] - 2041 * (x - 99)); else if (x >= 116 && x < 200) d[q] = NaN; else if (x === 400) d[q] = Math.min(d[q - 1], echt[q + 1]) - 30; }
    dropBroken(d, w, h, 8);
    let rampe = 0, rest = 0; for (let q = 0; q < d.length; q++) { const x = n(q); if (x >= 100 && x < 116) rampe += Number.isFinite(d[q]) ? 1 : 0; else if (x < 100 || x >= 200) rest = Math.max(rest, Math.abs(d[q] - echt[q])); }
    ok(rampe === 0 && rest < 3, `Rampe in eine leere Kachel verworfen, flache Naht eingeebnet (${zahl(rest)} m)`);
  }
  N.leer = () => true;
  const nichts = await fetchDem(plan.bbox, plan.cellM), r = (await setup(), bauen(p, nichts));
  ok(r.warnings.some((w) => /fehlen Höhendaten/.test(w)), 'alles leer: Warnung statt stillem Flachland');
  N.leer = () => false; N.aus.add('terrain');
  let e = null; try { await fetchDem([37.75, 14.99, 37.751, 14.991], 40); } catch (x) { e = x; }
  ok(e && /nicht erreichbar/.test(e.message), 'Dienst aus: Fehler wie bisher');
  N.aus.clear();
  // Stadtkarte: dieselben Kacheln, bis Zoomstufe 15
  const bb = [37.745, 14.97, 37.757, 14.99], Z = stadtZoom(bb);
  const sv = await stadtDem(bb);
  N.leer = (zz, x) => (zz === 14 && xs.has(x)) || (zz === 15 && xs.has(x >> 1));
  const sl = await stadtDem(bb), a = stadtSampler(sv), b = stadtSampler(sl);
  let d = 0; for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) { const la = bb[0] + ((bb[2] - bb[0]) * i) / 40, lo = bb[1] + ((bb[3] - bb[1]) * j) / 40; d = Math.max(d, Math.abs(a(la, lo) - b(la, lo))); }
  ok(Z >= 14 && sl.data.every(Number.isFinite) && d < 5, `Stadtkarte (Zoomstufe ${Z}): ebenso gefüllt, höchstens ${zahl(d)} m daneben`);
  N.leer = () => false;
}

console.log('7. Quellen der Terrain Tiles');
{
  const p = karte(56.797, -5.0, 15, { detail: 'mid' }), S = await laden(p), warnt = (r) => r.warnings.some((w) => /All rights reserved/.test(w));
  ok(S.dem.source === 'mapterhorn' && !warnt(bauen(p, S.dem)), 'Ben Nevis mit dem schottischen Geländemodell: keine Warnung');
  const T = await laden({ ...p, relief: { ...p.relief, official: false } }), rt = bauen(T.params, T.dem);
  ok(!warnt(rt) && !/Achtung/.test(rt.lang + rt.back) && /Terrain Tiles/.test(rt.lang), 'Ben Nevis mit Terrain Tiles: Vermerk, keine Warnung mehr');
  const E = await laden(karte(54.45, -3.2, 15, { detail: 'mid', relief: { official: false } })), re = bauen(E.params, E.dem);
  ok(!warnt(re) && /© Environment Agency.*\(Open Government Licence v3\.0\)/.test(re.lang) && /nationalarchives\.gov\.uk/.test(re.lang) && !/Environment Agency/.test(rt.lang), 'England: Vermerk der Environment Agency mit Lizenz, in Schottland nicht');
  // im Westen fehlen Kacheln von Mapterhorn (dort beginnt eine bei 5,0977° West), dahinter liegen die Terrain Tiles
  const rand = -5.0977;
  N.meer = (z, x) => ((x + 1) / 2 ** z) * 360 - 180 <= rand + 1e-3;
  const L = await laden(p);
  N.meer = () => false;
  ok(L.dem.kind === 'stack' && L.dem.credits.includes(null), 'Karte mit Lücken: Stapel aus Geländemodell und Terrain Tiles');
  const meer = bauen(p, L.dem, kueste(p, rand + 0.005)), land = bauen(p, L.dem);
  ok(!warnt(meer) && !/Terrain Tiles/.test(meer.back + meer.lang) && /über Mapterhorn/.test(meer.back), 'Terrain Tiles nur im Meer: keine Warnung, nicht genannt');
  ok(!warnt(land) && /Terrain Tiles/.test(land.back) && /Terrain Tiles/.test(land.lang), 'Terrain Tiles auch im Land: Quellenvermerk');
  // Aufträge ohne Mapterhorn: Die Rückseite nennt die Terrain Tiles auch dann, wenn sie nur das Meer füllen (wie bisher)
  const alt = { ...L.dem, credits: ['© Amt', null], layers: L.dem.layers.map((l, i) => (i ? l : { ...l, source: 'basemap-de-dgm5' })) };
  ok(TERRAIN_BACK.every((t) => bauen(p, alt, kueste(p, rand + 0.005)).back.includes(t)), 'früherer Auftrag: Rückseite unverändert');
}

console.log('8. Mapterhorn fällt aus');
{
  const p = karte(47.1, 11.4, 8), note = (r) => r.warnings.find((w) => /Genauere Höhen waren beim Laden nicht erreichbar/.test(w));
  for (const dienst of ['verzeichnis', 'mapterhorn']) {
    N.aus.add(dienst); _test.forget(); N.null();
    const S = await laden(p), r = bauen(p, S.dem);
    N.aus.clear();
    ok(S.dem.source === 'terrain-tiles' && S.demKey === 'amtlich' && abstand(S, grob) < 6 && /Terrain Tiles/.test(r.back), `${dienst === 'mapterhorn' ? 'Kacheln' : 'Verzeichnis'} nicht erreichbar: Karte aus den Terrain Tiles`);
    ok(/mapterhorn\.com antwortet mit 503/.test(note(r) || '') && /Daten neu laden/.test(note(r)), `… Hinweis: ${note(r)}`);
    const T = {}; applyOrder(T, JSON.parse(orderJson(S, p, true)));
    ok(note(bauen(p, T.dem)), '… steht auch da, wenn der Auftrag später geöffnet wird');
    T.dem = null; await ensureDem(T, p, planGeometry(p));
    ok(T.dem.source === 'mapterhorn' && !note(bauen(p, T.dem)), '… „Daten neu laden“ holt die genauen Höhen, der Hinweis ist weg');
  }
  N.wackelt = 1; _test.forget(); N.null();
  const S = await laden(p);
  ok(S.dem.source === 'mapterhorn' && !S.dem.outage, 'ein einzelner Aussetzer wird überbrückt');
  // Teilausfall an der Grenze: DGM5 da, Mapterhorn nicht – die Lücke kommt aus den Terrain Tiles
  N.aus.add('verzeichnis'); _test.forget();
  const g = karte(47.555, 12.93, 15), G = await laden(g), rg = bauen(g, G.dem);
  ok(G.dem.layers.map((l) => l.source).join() === 'basemap-de-dgm5,terrain-tiles' && note(rg), 'Watzmann: Deutschland aus dem DGM5, Österreich aus den Terrain Tiles, mit Hinweis');
  let e = null; try { await officialLabels(p, planGeometry(p)); } catch (x) { e = x; }
  ok(e, 'Anzeige in Schritt 3 meldet den Ausfall');
  N.aus.clear(); N.null();
  const D = await laden(karte(51.8, 10.6, 25));
  ok(!D.dem.outage && !note(bauen(D.params, D.dem)), 'mitten in Deutschland ohne Belang');
}

console.log('9. Grenzen');
{
  const quellen = (d) => (d.layers || [d]).map((l) => l.source).join();
  /** Größter Abstand von f auf einem Streifen quer über die Grenze: fest = Breite oder Länge der Grenze, weit in Metern. */
  const amRand = (s, f, bb, { la = null, lo = null }, weit = 200) => {
    let d = 0;
    for (let i = 1; i < 400; i++) for (let k = -20; k <= 20; k++) {
      const t = i / 400, m = (k / 20) * weit / 111320;
      const [a, o] = la !== null ? [la + m, bb[1] + (bb[3] - bb[1]) * t] : [bb[0] + (bb[2] - bb[0]) * t, lo + m / Math.cos((bb[0] * Math.PI) / 180)];
      const v = s(a, o); d = Math.max(d, Number.isFinite(v) ? Math.abs(v - f(a, o)) : Infinity);
    }
    return d;
  };
  const rand = (S, f, wo) => amRand(makeSampler(S.dem), f, planGeometry(S.params).bbox, wo);
  const stadt = (lat, lon, m) => { const h = m / 2 / 111320, w = h / Math.cos((lat * Math.PI) / 180), bb = [lat - h, lon - w, lat + h, lon + w]; return loadTerrain(bb, 5, { makeSampler: stadtSampler, more: loadMapterhorn, fallback: () => stadtDem(bb) }).then((dem) => ({ dem, bb, s: stadtSampler(dem) })); };

  N.null(); let S = await laden(karte(50.74, 15.74, 8));
  ok(quellen(S.dem) === 'cuzk-dmr5g,mapterhorn' && !N.n.terrain, 'Schneekoppe: Tschechien vom eigenen Dienst, Polen über Mapterhorn');
  ok(abstand(S, fein) < 6 && rand(S, fein, { la: GRENZE.cz }) < 12, `… kein Loch auf 0 m, auch an der Grenze nicht (größte Abweichung ${zahl(Math.max(abstand(S, fein), rand(S, fein, { la: GRENZE.cz })))} m)`);
  let T = await stadt(50.74, 15.74, 2000);
  ok(quellen(T.dem) === 'cuzk-dmr5g,mapterhorn' && amRand(T.s, fein, T.bb, { la: GRENZE.cz }, 100) < 25, `… Stadtkarte genauso (${zahl(amRand(T.s, fein, T.bb, { la: GRENZE.cz }, 100))} m)`);
  N.aus.add('verzeichnis'); _test.forget(); S = await laden(karte(50.74, 15.74, 8)); N.aus.clear();
  ok(quellen(S.dem) === 'cuzk-dmr5g,terrain-tiles' && abstand(S, grob) < 110, '… ohne Mapterhorn: Polen aus den Terrain Tiles');

  N.null(); S = await laden(karte(44.7, 7.1, 8));
  ok(quellen(S.dem) === 'rgealti,mapterhorn' && !N.n.terrain, 'Monte Viso: Frankreich vom eigenen Dienst, Italien über Mapterhorn');
  ok(abstand(S, fein) < 6 && rand(S, fein, { lo: GRENZE.fr }) < 12, `… keine Löcher am Rand der französischen Daten (${zahl(rand(S, fein, { lo: GRENZE.fr }))} m)`);
  T = await stadt(44.7, 7.1, 2000);
  ok(quellen(T.dem) === 'rgealti,mapterhorn' && amRand(T.s, fein, T.bb, { lo: GRENZE.fr }, 100) < 25, `… Stadtkarte genauso (${zahl(amRand(T.s, fein, T.bb, { lo: GRENZE.fr }, 100))} m)`);

  // Spanien: 0 m heißt Meer oder Ausland. Portugal einmal mit, einmal ohne eigenes Geländemodell
  N.spanien = (la, lo) => lo > -8.1; N.null(); S = await laden(karte(41.85, -8.1, 8));
  ok(quellen(S.dem) === 'cnig-mdt05,mapterhorn' && abstand(S, fein) < 6 && rand(S, fein, { lo: -8.1 }) < 12, `Gerês: Portugal über Mapterhorn statt 0 m (${zahl(rand(S, fein, { lo: -8.1 }))} m)`);
  N.spanien = (la, lo) => lo > -6.3; S = await laden(karte(41.5, -6.3, 8));
  ok(quellen(S.dem) === 'cnig-mdt05,terrain-tiles' && abstand(S, (la, lo) => (lo > -6.3 ? fein : grob)(la, lo)) < 110, 'Douro: Portugal aus den Terrain Tiles statt 0 m');
  N.aus.add('terrain'); S = await laden(karte(41.5, -6.3, 8)); N.aus.clear();
  ok(quellen(S.dem) === 'cnig-mdt05', '… Terrain Tiles nicht erreichbar: Spanien bleibt');
  // Mallorca: Küste mit Klippen; die Terrain Tiles sind dort unscharf und zeigen noch 60 m weit im Meer Land
  const strand = 3.2; N.spanien = (la, lo) => lo < strand; N.weltweit = (h, la, lo) => (lo < strand + 60 / 85400 ? h : -20);
  N.null(); S = await laden(karte(39.95, strand, 8));
  const kueste0 = (s) => [0.001, 0.004, 0.008].every((d) => s(39.95, strand + d) === 0 && Math.abs(s(39.95, strand - d) - fein(39.95, strand - d)) < 6);
  ok(quellen(S.dem) === 'cnig-mdt05' && kueste0(makeSampler(S.dem)) && S.dem.credits.length === 1 && /scne\.es/.test(S.dem.credits[0].kurz), 'Mallorca: 0 m ist das Meer und bleibt, nur die spanische Quelle');
  T = await stadt(39.95, strand, 1500);
  ok(quellen(T.dem) === 'cnig-mdt05' && kueste0(T.s), '… Stadtkarte genauso');
  N.weltweit = (h) => h; N.spanien = () => true; N.null();
  S = await laden(karte(41.5, -6.3, 8));
  ok(quellen(S.dem) === 'cnig-mdt05' && !N.n.terrain, 'mitten in Spanien: Terrain Tiles werden nicht gefragt');
}

console.log('10. Flaches Land');
{
  /** Dieselbe Landschaft, vierzigmal so flach: 30 m hoch, auf und ab um gut 20 m. */
  const eben = (d) => (d.layers ? { ...d, layers: d.layers.map(eben) } : { ...d, data: d.data.map((h) => 30 + (h - 1400) / 40) });
  const flach = (p, d, w = null) => bauen(p, eben(d), w).meta;
  const fach = (p, k) => niceFactor(k / planGeometry(p).scale), hoch = (m) => `${zahl(m.reliefMM)} mm, Wald und Häuser auf ${m.relief.bumps} % des Landes`;
  const wie = (m, p, k) => m.relief.flat === k && m.relief.limit === 'rauschen' && m.exaggeration === fach(p, k);
  const { K_NOISE: ALT, K_BARE: NEU } = RELIEF;

  const p = karte(47.1, 11.4, 8), S = await laden(p), neu = flach(p, S.dem);
  ok(wie(neu, p, NEU) && neu.relief.bumps === 0, `Tirol 8 km, ${Math.round(neu.hi - neu.lo)} m Höhenunterschied, Geländemodell: ${hoch(neu)}`);
  ok(/sonst würden Dämme und Böschungen zu Hügeln/.test(reliefWhy(neu)), `… Prüfbericht: ${reliefWhy(neu)}`);
  const H = karte(51.8, 10.6, 8), h = flach(H, (await laden(H)).dem);
  ok(wie(h, H, NEU), `Deutschland (DGM5): ${hoch(h)}`);

  // Aufträge: bis 3.4.1 wie damals, ohne neuen Abruf; neue behalten ihre Höhe; „Daten neu laden“ stellt um
  const j = JSON.parse(orderJson(S, p, true)), alt = JSON.parse(JSON.stringify(j)); alt.version = '3.4.1'; delete alt.dem.dem.flat;
  const oeffnen = async (o) => { const T = {}; applyOrder(T, o); N.null(); await ensureDem(T, T.params, planGeometry(T.params)); return T; };
  let T = await oeffnen(alt), m = flach(T.params, T.dem);
  ok(!N.urls.length && wie(m, p, ALT) && neu.reliefMM / m.reliefMM > 1.7, `Auftrag aus 3.4.1: ${zahl(m.reliefMM)} mm wie damals, kein Abruf`);
  ok(/sonst würden Wald und Häuser zu Hügeln/.test(reliefWhy(m)), '… Begründung wie damals');
  T.dem = null; await ensureDem(T, T.params, planGeometry(T.params)); m = flach(T.params, T.dem);
  ok(wie(m, p, NEU), `… „Daten neu laden“: ${zahl(m.reliefMM)} mm`);
  T = await oeffnen(j); m = flach(T.params, T.dem);
  ok(!N.urls.length && m.reliefMM.toFixed(1) === neu.reliefMM.toFixed(1), 'neuer Auftrag hin und zurück: gleiche Höhe, kein Abruf');
  const berg = bauen(p, S.dem).meta, bergAlt = bauen(p, { ...S.dem, flat: undefined }).meta;
  ok(berg.exaggeration === bergAlt.exaggeration && berg.reliefMM === bergAlt.reliefMM, `Berge unverändert (${zahl(berg.reliefMM)} mm)`);

  // Terrain Tiles: wie bisher; stecken sie nur in einem Teil, kommt es darauf an, ob dort Wald und Häuser aufragen
  const W = { ...p, relief: { ...p.relief, official: false } }; m = flach(W, (await laden(W)).dem);
  ok(wie(m, W, ALT) && m.relief.bumps === 100, `„Amtliche Höhen“ aus: ${hoch(m)}`);
  const wald = (x, la, lo) => x + (Math.sin(la * 3000) * Math.sin(lo * 2000) > 0 ? 600 : 0); // jede zweite Fläche, eingeebnet 15 m hoch
  const rand = -5.0977, west = async (lon) => { const q = karte(56.797, lon, 15, { detail: 'mid' }); N.weltweit = wald; N.meer = (z, x) => ((x + 1) / 2 ** z) * 360 - 180 <= rand + 1e-3; const L = await laden(q); N.meer = () => false; N.weltweit = (x) => x; return [q, L.dem]; };
  let [q, d] = await west(-5.0); m = flach(q, d);
  ok(d.kind === 'stack' && wie(m, q, ALT) && m.relief.bumps > 3 && m.relief.bumps < 8, `Terrain Tiles in einem Streifen: ${hoch(m)}`);
  m = flach(q, d, kueste(q, rand + 0.005));
  ok(m.relief.flat === NEU && m.relief.bumps === 0, `… liegt dort das Meer: ${hoch(m)}`);
  [q, d] = await west(-4.977); m = flach(q, d);
  ok(d.kind === 'stack' && wie(m, q, NEU) && m.relief.bumps > 0 && m.relief.bumps <= 2, `… schmaler Streifen: ${hoch(m)}`);

  // Mapterhorn, aber kein Geländemodell im Nachbarland: Dort steckt GLO-30 mit seinen Wäldern
  const glo = async (la, lo, km, f) => { const r = karte(la, lo, km); N.sammlung = f; const L = await laden(r); N.sammlung = null; return [r, L]; };
  const ohne = (la, lo) => OHNE_MODELL.some((f) => inRing(la, lo, f));
  const wo = { drin: [[47.87, 17.27], [47.99, 17.2], [45.81, 15.98], [48.62, 22.29], [52.56, 23.81], [54.71, 20.51], [55.73, 26.25], [57.82, 28.33], [59.37, 28.28], [60.71, 28.75]],
    draussen: [[47.775, 17.035], [48.15, 17.11], [45.9, 15.59], [49.78, 22.77], [52.7, 23.85], [54.36, 19.68], [54.31, 22.3], [55.87, 26.53], [57.77, 26.95], [59.37, 28.1], [61.06, 28.19], [54.1, 12.1], [47.05, 9.6], [60, 10]] };
  ok(wo.drin.every((x) => ohne(...x)) && !wo.draussen.some((x) => ohne(...x)), `Umrisse der Länder ohne Geländemodell: ${wo.drin.length + wo.draussen.length} Orte auf der richtigen Seite`);
  let [r, L] = await glo(47.72, 17.08, 12, (x, la, lo) => (ohne(la, lo) ? wald(x, la, lo) : x)); m = flach(r, L.dem);
  ok(L.dem.source === 'mapterhorn' && L.dem.coarse.length === 1 && wie(m, r, ALT) && m.relief.bumps > 2, `Andau, Grenze zu Ungarn: ${hoch(m)}`);
  T = await oeffnen(JSON.parse(orderJson(L, r, true)));
  ok(!N.urls.length && flach(r, T.dem).reliefMM.toFixed(1) === m.reliefMM.toFixed(1), '… auch aus dem Auftrag');
  [r, L] = await glo(47.85, 16.72, 12, null); m = flach(r, L.dem);
  ok(L.dem.source === 'mapterhorn' && !L.dem.coarse && wie(m, r, NEU), `Neusiedler See, ganz in Österreich: ${hoch(m)}`);
  // … und ganze Kacheln, für die das Verzeichnis nichts anderes nennt (hier östlich von 16,3477° Ost)
  const kante = 16.3477;
  [r, L] = await glo(51, 16.28, 12, (x, la, lo) => (lo > kante ? wald(x, la, lo) : x)); m = flach(r, L.dem);
  ok(L.dem.source === 'mapterhorn' && L.dem.coarse.length > 0 && wie(m, r, ALT) && m.relief.bumps > 2, `Land mit Lücken im Geländemodell: ${hoch(m)}`);
  [r, L] = await glo(51, 16.28, 12, null); m = flach(r, L.dem);
  ok(L.dem.coarse.length > 0 && wie(m, r, NEU) && m.relief.bumps < 2, `… dort nur Felder: ${hoch(m)}`);
  [r, L] = await glo(68.25, 12.1, 15, (x, la, lo) => (lo < 11.953 ? wald(x, la, lo) : x)); m = flach(r, L.dem);
  const meer = flach(r, L.dem, kueste(r, 11.96));
  ok(wie(m, r, ALT) && meer.relief.flat === NEU && meer.relief.bumps === 0, `Küste: GLO-30 nur im Meer zählt nicht (${hoch(meer)})`);
}

console.log('11. Hügelland und steile kleine Karten');
{
  /** Dieselbe Landschaft, t-mal so flach: Hügel von 100 bis 200 m. */
  const sanft = (d, t) => (d.layers ? { ...d, layers: d.layers.map((l) => sanft(l, t)) } : { ...d, data: d.data.map((h) => 160 + (h - 1400) / t) });
  const huegel = (p, d, t = 6) => bauen(p, sanft(d, t)).meta, gleich = (a, b) => a.exaggeration === b.exaggeration && a.reliefMM.toFixed(1) === b.reliefMM.toFixed(1);
  const oeffnen = async (o) => { const T = {}; applyOrder(T, JSON.parse(JSON.stringify(o))); N.null(); await ensureDem(T, T.params, planGeometry(T.params)); return T; };
  const frueher = (j, ...weg) => { const a = JSON.parse(JSON.stringify(j)); a.version = '3.5'; for (const k of weg) delete a.dem.dem[k]; return a; };
  const p = karte(47.1, 11.4, 8), S = await laden(p), B = planGeometry(p).dims.innerW, m = huegel(p, S.dem);
  const m35 = huegel(p, { ...S.dem, low: undefined, fine: undefined });
  ok(S.dem.low === RELIEF.G_LOW && S.dem.fine === true && m.reliefMM > 0.03 * B && m35.reliefMM < 0.03 * B && m.relief.limit === null, `Hügel auf 8 km, ${Math.round(m.hi - m.lo)} m Höhenunterschied: ${zahl(m.reliefMM)} statt ${zahl(m35.reliefMM)} mm`);
  // steiler kleiner Ausschnitt: gestaucht, in Schritten von 0,01
  const g = karte(47.1, 11.4, 5), G = await laden(g), b = bauen(g, G.dem).meta, b35 = bauen(g, { ...G.dem, low: undefined, fine: undefined }).meta;
  const stufe = (f, s) => Math.abs(f / s - Math.round(f / s)) < 1e-6;
  ok(b.relief.rule === 'gestaucht' && b.exaggeration < 1 && stufe(b.exaggeration, 0.01) && stufe(b35.exaggeration, 0.05) && Math.abs(b.exaggeration - b35.exaggeration) <= 0.025 + 1e-9, `Berge auf 5 km: ${zahl(b.reliefMM)} mm (${fmtFactor(b.exaggeration)}) statt ${zahl(b35.reliefMM)} mm (${fmtFactor(b35.exaggeration)})`);
  // Aufträge aus 3.5: wie damals, ohne neuen Abruf; „Daten neu laden“ stellt um; neue behalten ihre Höhe
  for (const [q, L, bau, neu, alt, was] of [[p, S, huegel, m, m35, 'Hügel'], [g, G, (x, d) => bauen(x, d).meta, b, b35, 'Berge']]) {
    const j = JSON.parse(orderJson(L, q, true));
    let T = await oeffnen(frueher(j, 'low', 'fine')), a = bau(T.params, T.dem);
    ok(!N.urls.length && gleich(a, alt), `${was}, Auftrag aus 3.5: ${zahl(a.reliefMM)} mm wie damals, kein Abruf`);
    T.dem = null; await ensureDem(T, T.params, planGeometry(T.params)); a = bau(T.params, T.dem);
    ok(gleich(a, neu), `… „Daten neu laden“: ${zahl(a.reliefMM)} mm`);
    T = await oeffnen(j); a = bau(T.params, T.dem);
    ok(!N.urls.length && gleich(a, neu), '… neuer Auftrag hin und zurück: gleiche Höhe, kein Abruf');
  }
  // überall: Deutschland, große Karten und Terrain Tiles
  for (const [q, t, was] of [[karte(51.8, 10.6, 8), 6, 'Deutschland (DGM5)'], [karte(47.1, 11.4, 40), 14, '40 km (Terrain Tiles)']]) {
    const L = await laden(q), x = huegel(q, L.dem, t), y = huegel(q, { ...L.dem, low: undefined, fine: undefined }, t);
    ok(x.reliefMM > y.reliefMM * 1.1 && x.reliefMM > 0.027 * B, `${was}, ${Math.round(x.hi - x.lo)} m Höhenunterschied: ${zahl(x.reliefMM)} statt ${zahl(y.reliefMM)} mm`);
  }
}

N.zurueck();
done('Höhendaten');
