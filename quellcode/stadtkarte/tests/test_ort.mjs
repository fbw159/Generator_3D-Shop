// Ort der Kartenmitte (PlaceFollower in src/ui/engine.js) – Node, ohne Netz, mit nachgebildeten Antworten und kurzen
// Wartezeiten. Bis 3.6 blieb der alte Ort stehen, wenn die Ortsabfrage nicht oder zu spät antwortete („Hamburg“ in
// Zusammenfassung und Auftrag für eine Karte von Rostock, 23.12.2026).
//   A. Antwort kommt: Ort übernommen; settled() wartet vor dem Rechnen darauf
//   B. Niemand antwortet: nach dem zweiten Versuch kein Ort mehr, später noch zwei Versuche
//   C. settled() ohne Antwort in der Zeit: kein Ort, danach ändert sich nichts mehr; Abbruch lässt die Abfrage laufen
//   D. Kein Ort an dieser Stelle (auf See): in der Nähe bleibt der bisherige, weit weg gilt keiner
//   E. Gespeicherter Stand: falscher Ort wird berichtigt, ohne Antwort bleibt er
//   F. Karte kurz woanders und wieder zurück: keine Abfrage, die den falschen Ort bringt
//   G. Auftrag ohne Überschrift: bleibt beim Öffnen so, wie er bestellt wurde
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_ort.mjs
import { PlaceFollower, applyOrder } from '../src/ui/engine.js';
import { applyPlace } from '../src/core/model.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Nachgebildete Dienste (Nominatim und Photon): da, aus (nicht erreichbar), see (dort ist kein Ort)
const net = { mode: 'da', ms: 5, n: 0 };
globalThis.fetch = (url, init) => new Promise((res, rej) => {
  net.n++;
  const t = setTimeout(() => {
    if (net.mode === 'aus') { rej(new TypeError('Failed to fetch')); return; }
    const lat = +new URL(url).searchParams.get('lat');
    res({ ok: true, json: async () => (net.mode === 'see' ? { error: 'Unable to geocode' } : { address: { city: lat > 54 ? 'Rostock' : 'Hamburg' } }) });
  }, net.ms);
  init.signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Abgebrochen', 'AbortError')); });
});

const HH = [53.67, 9.99], HRO = [54.088, 12.14];
/** Karte in Hamburg, Ort bekannt; log: gemeldete Orte ('' = kein Ort) */
function start(mode, ms = 5) {
  Object.assign(net, { mode, ms, n: 0 });
  const log = [], f = new PlaceFollower((place) => log.push(place), { delay: 20, again: [150, 150, 300] });
  f.known(...HH);
  return [f, log];
}
const is = (log, ...want) => log.length === want.length && want.every((x, i) => log[i] === x);

console.log('A. Antwort kommt');
{
  const [f, log] = start('da');
  f.moved(...HRO, true);
  await wait(100);
  ok(is(log, 'Rostock') && !f.job, 'Koordinaten eingegeben: Ort übernommen');
  f.moved(HRO[0] + 0.001, HRO[1]);
  ok(!f.job, 'kleine Verschiebung (unter 500 m): keine Abfrage');
}
{
  const [f, log] = start('da', 80);
  f.moved(...HRO);
  const t = Date.now();
  await f.settled(1000);
  ok(is(log, 'Rostock') && Date.now() - t < 400, 'settled() wartet auf die Antwort');
  await f.settled(1000);
  ok(is(log, 'Rostock'), '… und hält ohne laufende Abfrage nicht auf');
}

console.log('B. Niemand antwortet');
{
  const [f, log] = start('aus');
  f.moved(...HRO, true);
  await wait(60);
  ok(is(log), 'nach dem ersten Versuch bleibt der Ort noch stehen');
  await wait(180);
  ok(is(log, '') && !f.ref, 'nach dem zweiten gilt keiner mehr');
  net.mode = 'da';
  await wait(300);
  ok(is(log, '', 'Rostock') && !f.job, 'wieder erreichbar: Der Ort kommt von selbst');
}
{
  const [f, log] = start('aus');
  f.moved(...HRO, true);
  await wait(1000);
  ok(is(log, '') && !f.job && net.n === 8, `nach vier Versuchen bei beiden Diensten ist Schluss (${net.n} Anfragen)`);
  f.moved(HRO[0] + 0.001, HRO[1]);
  ok(!!f.job, 'Ort unbekannt: auch eine kleine Verschiebung fragt wieder');
  f.cancel();
}

console.log('C. Vor dem Rechnen');
{
  const [f, log] = start('da', 600);
  f.moved(...HRO, true);
  await wait(5);
  await f.settled(60);
  ok(is(log, '') && !f.job, 'keine Antwort in der Zeit: kein Ort');
  await wait(700);
  ok(is(log, ''), 'die späte Antwort ändert nichts mehr (sonst wäre das Modell sofort veraltet)');
}
{
  const [f, log] = start('aus');
  f.moved(...HRO, true);
  const t = Date.now();
  await f.settled(2000);
  ok(is(log, '') && Date.now() - t < 500, 'nicht erreichbar: hält nicht auf');
}
{
  const [f, log] = start('da', 120);
  f.moved(...HRO, true);
  const c = new AbortController();
  setTimeout(() => c.abort(), 20);
  await f.settled(2000, c.signal);
  ok(is(log) && !!f.job, 'Abbruch: Die Abfrage läuft weiter');
  await f.settled(2000);
  ok(is(log, 'Rostock'), '… und beim nächsten Mal ist der Ort da');
}

console.log('D. Kein Ort an dieser Stelle');
{
  const [f, log] = start('see');
  f.moved(HH[0] + 0.012, HH[1], true);
  await wait(100);
  ok(is(log) && f.ref.lat === HH[0], '1,3 km weiter: Der bisherige Ort bleibt');
  f.moved(...HRO, true);
  await wait(100);
  ok(is(log, '') && !f.job, 'weit weg: kein Ort');
}

console.log('E. Gespeicherter Stand');
{
  const [f, log] = start('da');
  f.check(...HRO);
  await wait(150);
  ok(is(log, 'Rostock'), 'falscher Ort wird berichtigt');
}
{
  const [f, log] = start('aus');
  f.check(...HH);
  await wait(1000);
  ok(is(log) && !!f.ref && !f.job, 'ohne Antwort bleibt er');
}

console.log('F. Kurz woanders');
{
  const [f, log] = start('da');
  f.moved(...HRO);
  await wait(5);
  f.moved(HH[0] + 0.0005, HH[1]);
  await wait(150);
  ok(is(log) && !f.job && net.n === 0, 'hin und gleich zurück: keine Abfrage');
}
{
  const [f, log] = start('da');
  f.check(...HH);
  await wait(2);
  f.moved(HH[0] + 0.0005, HH[1]);
  await wait(150);
  ok(is(log, 'Hamburg'), 'kleine Verschiebung gleich nach dem Laden: Der gespeicherte Ort wird trotzdem geprüft');
}

console.log('G. Auftrag ohne Überschrift');
{
  const S = {}, open = (name, top) => { applyOrder(S, { version: '3.7', params: { name, center: { lat: HRO[0], lon: HRO[1] }, text: { top, topManual: false } } }); applyPlace(S.params, 'Rostock'); return S.params; };
  const a = open('', '');
  ok(a.name === 'Rostock' && a.text.top === '', 'Der Name kommt dazu, die Überschrift bleibt leer');
  const b = open('Hamburg', 'HAMBURG');
  ok(b.name === 'Rostock' && b.text.top === 'ROSTOCK', 'ein falscher Ort in einem alten Auftrag wird weiter berichtigt');
}

console.log(fails ? `\n${fails} Fehler` : '\nAlles in Ordnung.');
process.exit(fails ? 1 : 0);
