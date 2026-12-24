// stadtkarte.js – Kundenversion der 3D-Stadtkarte: nur das Nötigste (Ort, Form und Größe, Beschriftung,
// Markierung, Wunsch). Eine Farbauswahl gibt es nicht: gedruckt wird immer in den Standardfarben Weiß,
// Blau, Schwarz und Grün (Vorlage „standard“ in vorlagen.js); Farbwünsche schreiben Kund:innen ins
// Wunschfeld. Laserscan und Gelände (Höhenrelief) sind immer an, ebenso Fuß- und Radwege – die gibt es aber
// nur bis Maßstab 1:8.000 (features.js, FOOTWAY_MPMM), bei größeren Ausschnitten entfallen sie von selbst
// (Text unter dem Regler und Zusammenfassung sagen es). Alles andere bleibt auf den Standardwerten
// des Generators und kann im internen Generator nach dem Öffnen des Auftrags geändert werden. Rechenweg, Datenabruf und Auftragsdatei kommen aus der
// internen Fassung (stadtkarte/src/ui/engine.js). Wahrzeichen (seit 3.3) sind immer an; welche auf der Karte stehen, sagt
// in der 3D-Ansicht die Zeile „Auf Ihrer Karte“ – ohne eingetragene Marken und ohne Bauwerke mit offener Rechtefrage.
import { withDefaults, planGeometry, fmtCoord, DEFAULTS, applyPlace, applyCoords, autoPlaces, forgetPlace } from '../stadtkarte/src/core/model.js';
import { oneStand, inHeart } from '../stadtkarte/src/core/shapes.js';
import { BLOCK_MPMM } from '../stadtkarte/src/core/buildings.js';
import { FOOTWAY_MPMM } from '../stadtkarte/src/core/features.js';
import { printLines } from '../stadtkarte/src/core/druck.js';
import { OSM_CREDIT } from '../stadtkarte/src/core/quellen.js';
import { setDracoSource } from '../stadtkarte/src/core/decoders.js';
import { Preview } from '../stadtkarte/src/ui/preview.js';
import { PRESETS, STANDARD, feetSlot } from '../stadtkarte/src/ui/vorlagen.js';
import { produkt } from '../gemeinsam/produkte.js';
import { parseCoords, searchPlaces, buildMap, make3mfBytes, orderJson, modelReady, dropBuilt, dropFailed, PlaceFollower, landmarkLine, besideLandmark } from '../stadtkarte/src/ui/engine.js';
import { Sucher, GW_MIN, maxGroundWidth, FONT_FAMILY } from './sucher.js';
import {
  $, $$, esc, fmtNum, busy, bindBusy, toast, orderNumber, orderInfo, packOrder, download, showDone, fileSafe, bindWishCounter,
  renderSummary, renderDataNote, renderCredits, zoomCamera, isMemoryError, runStart, runEnd, runCrashed, watchRuns,
} from './auftrag.js';

const STORE = 'kunde.stadtkarte.v1';
const RUN = 'kunde.stadtkarte.laeuft';   // Vermerk „Berechnung läuft“ (auftrag.js, runStart)
// Reicht der Arbeitsspeicher nicht (vor allem auf Handys bei großen Ausschnitten)
const MEM_TIPP = 'Bitte wählen Sie einen kleineren Ausschnitt oder öffnen Sie die Seite an einem PC.';
const SIZES = [['S', 'Klein'], ['M', 'Mittel'], ['L', 'Groß']];
// Breite in mm. „Groß“ je Form so, dass der Reinigungsturm des Geländes in vier Farben noch mit auf die
// Druckplatte des P1S passt (256 mm): bei Quadrat und Kreis mit 21 cm steht die Karte dafür am Rand und der
// Turm daneben (model.js, placeOne; Prüfung in stadtkarte/tests/test_turm.mjs)
const WIDTHS = { S: 150, M: 180, L: { square: 210, circle: 210, rect: 230, hex: 230, heart: 230 } };
const widthOf = (size, shape) => { const w = WIDTHS[size] || WIDTHS.M; return typeof w === 'object' ? w[shape] || 210 : w; };
const RECT = 0.8;   // Rechteck im Querformat 5:4
// Neues ist immer in beiden Fassungen zu sehen, auch vor dem Testdruck (Finn, 24.12.2026). Soll die Herzform zum Start doch
// fehlen, hier false setzen und den Text der Kachel in gemeinsam/produkte.js kürzen.
const HERZ_ZEIGEN = true;
const SHAPES = { square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck', ...(HERZ_ZEIGEN ? { heart: 'Herz' } : {}) };
// Feste Farben (keine Auswahl): so stehen sie in der Zusammenfassung und im Auftrag
const FARBEN = 'Weiß, Marineblau (Wasser), Grün (Grünflächen), Schwarz (Straßen, Schrift, Markierung)';
const FONTS = [['fira-xb', 'Fira Sans ExtraBold'], ['archivo', 'Archivo Black'], ['pacifico', 'Pacifico']];
// Markierungen wie im internen Generator; der frühere „Punkt“ ist seit 2.6 ein Pin
const MARKS = { heart: 'Herz', star: 'Stern', pin: 'Pin' };

const S = {
  params: withDefaults({}),
  size: 'M',
  osm: null, dem: null, lod2: null, surf: null, ldem: null,
  worker: null, built: null, builtParams: null, builtWorker: null, builtKey: null,
  busy: false, abort: null, search: null,
  follower: null, // Ort der Kartenmitte (Rückwärtssuche), siehe engine.js PlaceFollower
  wide: false, // „Größeren Ausschnitt erlauben“ (Häuser dann als Blöcke)
  phase: 'gestalten', // 'gestalten' (Karte, Schritte 1–5) oder 'ansehen' (3D-Modell, Wunsch, Auftrag abschicken)
};

let sucher, preview;
const keyOf = (p) => JSON.stringify(p);
// Veraltet: kein Modell, andere Einstellungen oder der Rechenprozess mit dem Modell läuft nicht mehr
const stale = () => !modelReady(S) || S.builtKey !== keyOf(S.params);

// ------------------------------------------------------------------ Parameter
function applySize() {
  const w = widthOf(S.size, S.params.shape);
  S.params.width = w;
  S.params.height = S.params.shape === 'rect' ? Math.round(w * RECT) : w;
}

/** Standardfarben setzen – immer, auch wenn ein gespeicherter Stand andere Farben hatte. Die Standfüße bzw. der
 *  Ständer sind weiß oder schwarz (seit 3.0, Wahl in Schritt 2) – beides gehört zu den Standardfarben. */
function applyColors() {
  const pr = PRESETS[STANDARD];
  S.params.filaments = pr.filaments.map(([color, label, kind]) => ({ color, label, kind }));
  S.params.slots = { ...pr.slots };
  if (S.params.mount.feetColor !== 'schwarz') S.params.mount.feetColor = 'weiss';
  S.params.slots.feet = feetSlot(S.params.filaments, S.params.mount.feetColor) || pr.slots.feet;
}

const FUSSFARBE = { weiss: 'weiß', schwarz: 'schwarz' };

function colorOf(slot) {
  const f = S.params.filaments[(S.params.slots[slot] || 1) - 1] || S.params.filaments[0];
  return f.color;
}

// Von oben sieht man bei der Markierung die oberen Schichten (markerCap)
function looks() {
  return { frame: colorOf('frame'), text: colorOf('text'), marker: colorOf('markerCap') };
}

function sizeLabel(shape, w) {
  const h = shape === 'rect' ? Math.round(w * RECT) : w;
  const cm = (v) => fmtNum(v / 10, v % 10 ? 1 : 0);
  if (shape === 'circle') return `Ø ${cm(w)} cm`;
  if (shape === 'hex' || shape === 'heart') return `${cm(w)} cm breit`;
  return `${cm(w)} × ${cm(h)} cm`;
}

const fmtKm = (m) => (m >= 1000 ? `${fmtNum(m / 1000, m % 1000 ? 1 : 0)} km` : `${fmtNum(m)} m`);
const innerOf = (p) => planGeometry(p).dims.innerW;
// Größter Ausschnitt je nach Form und Größe: Maßstab höchstens 1:10.000, mit „Größeren Ausschnitt
// erlauben“ bis etwa 1:27.500 und höchstens 5 km (sucher.js, MAX_RATIO und WIDE_RATIO)
const gwMax = (p = S.params, wide = S.wide) => maxGroundWidth(innerOf(p), wide);
// Ab etwa dieser Breite fasst der Generator die Häuser zu Blöcken zusammen (1:11.000, buildings.js)
const blocksFrom = (p = S.params) => Math.round((BLOCK_MPMM * innerOf(p)) / 100) * 100;
// Fuß- und Radwege bis 1:8.000 (features.js): genau nach dem Maßstab, im Text als „bis etwa …“ gerundet
// (z. B. Quadrat: Klein 1 km, Mittel 1,2 km, Groß 1,5 km)
const withPaths = (plan) => plan.mpmm <= FOOTWAY_MPMM;
const pathsUpTo = (p = S.params) => Math.round((FOOTWAY_MPMM * innerOf(p)) / 100) * 100;
const gwToSlider = (gw) => Math.round((1000 * Math.log(gw / GW_MIN)) / Math.log(gwMax() / GW_MIN));
const sliderToGw = (v) => Math.min(gwMax(), Math.round((GW_MIN * (gwMax() / GW_MIN) ** (v / 1000)) / 10) * 10);

/**
 * Ausschnitt auf den größten für Form und Größe begrenzen; notify: Hinweis zeigen, why: 'groesse'
 * (andere Form oder Größe) oder 'gross' („Größeren Ausschnitt erlauben“ abgewählt).
 */
function clampWidth(notify, why = 'groesse') {
  const p = S.params, max = gwMax();
  if (p.groundWidth <= max) return;
  p.groundWidth = max;
  if (!notify) return;
  toast(why === 'gross'
    ? `Ohne größeren Ausschnitt zeigt die Karte höchstens ${fmtKm(max)} – der Ausschnitt wurde entsprechend verkleinert.`
    : `Bei dieser Größe zeigt die Karte höchstens ${fmtKm(max)} – der Ausschnitt wurde entsprechend verkleinert.`, 6000);
}

/** Text unter dem Regler: Maßstab, Fuß- und Radwege, Grenze und was bei großen Ausschnitten aus den Häusern wird. */
function scaleText(p, plan) {
  const m = `Maßstab 1:${fmtNum(plan.ratio)}`;
  const wege = withPaths(plan) ? 'mit Fuß- und Radwegen' : `Fuß- und Radwege nur bis etwa ${fmtKm(pathsUpTo(p))}`;
  const normal = gwMax(p, false);
  if (!S.wide) {
    return p.groundWidth >= normal
      ? `${m}, ${wege}. Bei dieser Größe bis ${fmtKm(normal)} breit mit einzelnen Häusern – noch größer mit „Größeren Ausschnitt erlauben“.`
      : `${m}, ${wege}. Bei dieser Größe bis ${fmtKm(normal)} breit – kleinere Ausschnitte zeigen mehr Einzelheiten.`;
  }
  // mit Haken: was aus den Häusern wird, erklärt der Hinweis darunter (#gross-hinweis)
  if (plan.mpmm > BLOCK_MPMM) return `${m} – Häuser als Blöcke, ohne Fuß- und Radwege.`;
  if (p.groundWidth > normal) return `${m} – einzelne Häuser, sehr fein; die kleinsten fallen weg. Ohne Fuß- und Radwege.`;
  return `${m}, ${wege}. Kleinere Ausschnitte zeigen mehr Einzelheiten.`;
}

// ------------------------------------------------------------------ Anzeige
function render() {
  const p = S.params, heart = p.shape === 'heart';
  applyCoords(p);   // Herz: rechts stehen die Koordinaten, bis jemand etwas anderes einträgt
  const plan = planGeometry(p);
  for (const b of $$('#formen .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.shape));
  $('#groessen').innerHTML = SIZES.map(([k, name]) => `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.size}">${name}<small>${sizeLabel(p.shape, widthOf(k, p.shape))}</small></button>`).join('');
  const stand = p.mount.feet ? 'stehen' : 'wand';
  for (const b of $$('#halt .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === stand));
  $('#stehen-text').textContent = oneStand(p.shape) ? 'Mit Ständer' : 'Mit Standfüßen';
  $('#fussfarbe-box').hidden = !p.mount.feet;
  $('#fussfarbe-titel').textContent = oneStand(p.shape) ? 'Farbe des Ständers' : 'Farbe der Standfüße';
  for (const b of $$('#fussfarbe .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.mount.feetColor));
  $('#t-oben-titel').textContent = heart ? 'Links' : 'Oben';
  $('#t-unten-titel').innerHTML = heart ? 'Rechts' : 'Unten <small>(optional)</small>';
  $('#t-hinweis').textContent = heart ? 'Rechts stehen die Koordinaten, bis Sie etwas anderes eintragen – zum Beispiel einen Namen oder ein Datum.' : '';
  if (document.activeElement !== $('#t-oben')) $('#t-oben').value = p.text.top;
  if (document.activeElement !== $('#t-unten')) $('#t-unten').value = p.text.bottom;
  const sample = (p.text.top || p.name || 'Rostock').trim() || 'Rostock';
  $('#schriften').innerHTML = FONTS.map(([id, label]) => `<button type="button" class="opt" data-v="${id}" aria-pressed="${id === p.text.font}" aria-label="Schrift ${esc(label)}"><span class="probe" style="font-family:'${FONT_FAMILY[id]}'">${esc(sample)}</span></button>`).join('');
  const mk = p.marker.enabled ? p.marker.kind : '';
  for (const b of $$('#markierung .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === mk));
  $('#mk-hinweis').textContent = !p.marker.enabled ? 'Ein Herz, ein Stern oder ein Pin markiert einen besonderen Ort.'
    : p.marker.kind === 'pin' ? 'Pin auf der Karte an die gewünschte Stelle ziehen – seine Spitze zeigt auf den Ort.'
      : `${MARKS[p.marker.kind] || 'Markierung'} auf der Karte an die gewünschte Stelle ziehen.`;
  // Ausschnitt
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  $('#massstab').textContent = scaleText(p, plan);
  $('#gross').checked = S.wide;
  $('#gross-bis').textContent = `bis ${fmtKm(gwMax(p, true))}`;
  $('#gross-hinweis').textContent = S.wide
    ? `Mit einem größeren Ausschnitt passt mehr von Ihrer Stadt auf die Karte. Damit alles gut druckbar bleibt, werden die Häuser ab etwa ${fmtKm(blocksFrom(p))} zu Häuserblöcken zusammengefasst; Dachformen und sehr kleine Straßen entfallen dann. Probieren Sie es gerne aus – in der 3D-Ansicht sehen Sie genau, wie Ihre Karte gedruckt wird. Das Laden dauert etwas länger.`
    : '';
  // Fußzeile
  $('#fuss-was').textContent = `${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`;
  $('#fuss-wo').textContent = `${p.name || 'Ihr Ort'}, Ausschnitt ${fmtKm(p.groundWidth)}`;
  sucher.setParams(p, looks());
}

let saveTimer = null;
function changed() {
  render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ params: S.params, size: S.size, wide: S.wide })); } catch (e) { /* ohne Speicher */ }
  }, 400);
}

// ------------------------------------------------------------------ Suche
async function doSearch() {
  const q = $('#q').value.trim();
  const ul = $('#treffer');
  if (!q) return;
  const c = parseCoords(q);
  if (c) { ul.innerHTML = ''; pick({ lat: c.lat, lon: c.lon, name: `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`, place: '' }); return; }
  ul.innerHTML = '<li class="leer">Suche …</li>';
  let items;
  try {
    items = await searchPlaces(q);
  } catch (e) {
    ul.innerHTML = '<li class="leer">Die Suche ist gerade nicht erreichbar. Sie können die Karte auch direkt verschieben.</li>';
    return;
  }
  if (!items.length) { ul.innerHTML = '<li class="leer">Nichts gefunden – vielleicht mit Ort oder Postleitzahl?</li>'; return; }
  ul.innerHTML = items.slice(0, 6).map((it, i) => `<li data-i="${i}" tabindex="0">${esc(it.name.split(',').slice(0, 2).join(','))}<small>${esc(it.name.split(',').slice(2).join(',').trim())}</small></li>`).join('');
  for (const li of ul.querySelectorAll('li[data-i]')) {
    const go = () => { ul.innerHTML = ''; pick(items[+li.dataset.i]); };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
}

// Ort und Überschrift (seit 2.9): Der Ort folgt immer der gewählten Adresse – auch nach dem Neuladen der Seite
// und wenn die Karte von Hand in einen anderen Ort geschoben oder per Koordinaten gesetzt wird. Dann fragt
// S.follower nach dem Ort in der Kartenmitte; antwortet niemand, bleibt er leer (seit 3.7, vorher blieb der alte
// stehen). Die Überschrift folgt dem Ort, bis jemand selbst etwas ins Feld tippt (p.text.topManual, wird mit den
// Einstellungen und im Auftrag gespeichert); ein geleertes Feld ist wieder automatisch.
function pick(it) {
  const p = S.params;
  S.search = it;
  p.center = { lat: it.lat, lon: it.lon };
  p.marker.lat = null;
  p.marker.lon = null;
  if (it.place) {
    applyPlace(p, it.place);
    S.follower.known(it.lat, it.lon);
  } else S.follower.moved(it.lat, it.lon, true);   // Koordinaten: Ort nachfragen
  sucher.setSection(p.center, p.groundWidth);
  changed();
}

/** Ort aus der Rückwärtssuche (Kartenmitte) übernehmen; leer: Er ließ sich nicht bestimmen. */
function onPlace(place) {
  const p = S.params;
  if (place) { if (applyPlace(p, place)) changed(); return; }
  const bare = !p.text.topManual && !!p.text.top;
  if (!forgetPlace(p)) return;
  changed();
  if (bare) toast('Den Ort zu dieser Stelle können wir gerade nicht bestimmen. Bitte tragen Sie die Überschrift selbst ein.', 8000);
}

// ------------------------------------------------------------------ Karte und Markierung
let hintTimer = null;
/** Hinweis unten auf der Bühne (lang auf dem Rechner, kurz auf dem Handy); hidden: gleich ausblenden. */
function hint(lang, kurz, hidden = false, ms = 0) {
  const el = $('#hinweis');
  el.innerHTML = `<span class="lang">${esc(lang)}</span><span class="kurz">${esc(kurz)}</span>`;
  el.classList.toggle('weg', !!hidden);
  clearTimeout(hintTimer);
  if (ms) hintTimer = setTimeout(() => el.classList.add('weg'), ms);
}

function onSection(center, gw, done) {
  const p = S.params;
  if (!S.moved) { S.moved = true; $('#hinweis').classList.add('weg'); }
  p.center = center;
  p.groundWidth = Math.max(GW_MIN, Math.min(gwMax(), Math.round(gw / 10) * 10));
  if (p.marker.enabled && p.marker.lat == null) sucher.setMarker(p.marker, looks());
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  if (!done) return;
  checkMarker();
  changed();
  S.follower.moved(center.lat, center.lon);
}

function onMarker(ll, done) {
  const m = S.params.marker;
  m.lat = ll.lat;
  m.lon = ll.lng;
  if (done) { checkMarker(); changed(); }
}

/**
 * Liegt die Markierung (eigener Punkt) ganz im Ausschnitt? Rechnet wie die interne Fassung (ohne Karte).
 * Herz und Stern sitzen mit der Mitte auf dem Ort (Kreis mit halber Größe), der Pin steht mit der Spitze
 * auf dem Ort, sein Kopf reicht 2,9 × die halbe Größe nach Norden (shapes.js) – geprüft wird sein Umriss-Kasten.
 */
function markerInside(p, m) {
  const plan = planGeometry(p);
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  const d = plan.dims, half = (m.size || 7) / 2;
  const pin = m.kind === 'pin';
  const r = pin ? 0.8 : half + 0.8;
  const pts = pin ? [[x - half, y], [x + half, y], [x - half, y + 2.9 * half], [x + half, y + 2.9 * half]] : [[x, y]];
  const inside = ([u, v]) => {
    if (p.shape === 'circle') return Math.hypot(u, v) <= d.innerW / 2 - r;
    if (p.shape === 'heart') return inHeart(d.outerW, (d.outerW - d.innerW) / 2 + r, u, v);
    if (p.shape === 'hex') {
      const ap = d.innerH / 2 - r;
      return [90, 30, -30].every((a) => Math.abs(u * Math.cos((a * Math.PI) / 180) + v * Math.sin((a * Math.PI) / 180)) <= ap);
    }
    return Math.abs(u) <= d.innerW / 2 - r && Math.abs(v) <= d.innerH / 2 - r;
  };
  return pts.every(inside);
}

/** Markierung außerhalb des Ausschnitts? Dann zurück in die Mitte. */
function checkMarker() {
  const m = S.params.marker;
  if (!m.enabled || m.lat == null) return;
  if (markerInside(S.params, m)) return;
  m.lat = null;
  m.lon = null;
  sucher.setMarker(m, looks());
  toast('Die Markierung lag außerhalb des Ausschnitts und steht jetzt in der Mitte.', 5000);
}

// ------------------------------------------------------------------ Gestalten → 3D-Ansicht → Auftrag abschicken
// Abschicken geht nur in der 3D-Ansicht, und die zeigt immer das Modell der aktuellen Einstellungen
// (beim Wechsel dorthin wird neu gerechnet, falls sich etwas geändert hat). Herunterladen lässt sich
// das Modell nicht – erst „Auftrag abschicken“ erzeugt die Druckdatei.
/** Schrägansicht, die auch auf hochkant schmalen Bildschirmen (Handy) ganz ins Bild passt. */
function fitView() {
  preview.persp();
  const a = preview.camera.aspect;
  if (a > 0 && a < 1) { zoomCamera(preview.camera, preview.controls, 1 / a); preview._dirty = true; }
}

function showPhase() {
  const ansehen = S.phase === 'ansehen';
  document.body.classList.toggle('phase-pruefen', ansehen);
  $('#gestalten').hidden = ansehen;
  $('#pruefen').hidden = !ansehen;
  $('#pane-karte').hidden = ansehen;
  $('#pane-3d').hidden = !ansehen;
  $('#btn-zurueck').hidden = !ansehen;
  $('#btn-weiter').textContent = ansehen ? 'Auftrag abschicken' : 'Weiter zur 3D-Ansicht';
  if (ansehen) {
    renderSummary($('#zusammenfassung'), summary(S.builtParams));
    renderMarkerNote();
    renderData();
    preview.resize();
    fitView();
    hint('Ziehen zum Drehen, Mausrad oder zwei Finger zum Zoomen.', 'Ziehen zum Drehen', false, 7000);
    $('#pruefen').scrollTop = 0;
    if (window.matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    sucher.invalidate();
    hint('Karte verschieben und zoomen – was im Rahmen liegt, wird gedruckt.', 'Karte verschieben und zoomen', S.moved);
  }
}

/** „Weiter zur 3D-Ansicht“: Modell rechnen (falls nötig) und zeigen. */
async function toView() {
  if (S.busy) return;
  if (stale() && !(await build())) return;
  S.phase = 'ansehen';
  showPhase();
}

function toDesign() {
  S.phase = 'gestalten';
  showPhase();
  if (!S.follower.ref) S.follower.moved(S.params.center.lat, S.params.center.lon);   // Ort unbekannt: noch einmal versuchen
}

/** Daten laden (falls nötig) und das Modell rechnen. Ergebnis: true, wenn es geklappt hat. */
async function build() {
  if (S.busy) return false;
  S.busy = true;
  S.abort = new AbortController();
  const signal = S.abort.signal;
  const title = 'Ihr 3D-Modell wird berechnet';
  busy(title, 'Kartendaten laden …', 0.02, cancel);
  runStart(RUN, running());
  try {
    // Wird der Ort der Kartenmitte gerade erst nachgefragt, kurz warten: Er steht auf dem Rahmen und im Auftrag
    await S.follower.settled(8000, signal);
    if (signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    const p = JSON.parse(JSON.stringify(S.params));
    const res = await buildMap(S, p, {
      signal,
      // Beim Laden steht nur „Kartendaten laden …“ da, keine Dienste und Quellen (Wunsch 16.12.2026); dass die
      // Kartenserver ausgelastet sind und wann es weitergeht, sehen Kund:innen weiterhin. Die Quellenangaben
      // stehen auf der Karte, der Rückseite und in LIESMICH.txt.
      busy: (t, f, art) => busy(title, art === 'load' ? 'Kartendaten laden …' : t, f),
      // Hinweise zu Laserscan und Höhendaten sind für den Druckservice, nicht für die Kundschaft
      toast: (t, ms) => { if (/Ausschnitt ist/.test(t)) toast(t, ms); },
    });
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: p.filaments.map((f) => f.color) });
    S.builtKey = keyOf(p);
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.error(e);
      if (/Kartendaten konnten nicht geladen werden/.test(e.message)) {
        toast('Die Kartendaten sind gerade nicht erreichbar. Bitte versuchen Sie es in ein paar Minuten noch einmal.', 9000, true);
      } else if (isMemoryError(e)) {
        freeWorker();
        toast(`Für diesen Ausschnitt reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
      } else {
        toast(`Die Vorschau ließ sich nicht berechnen (${e.message}).`, 9000, true);
      }
    }
    return false;
  } finally {
    runEnd(RUN);
    S.busy = false;
    busy(null);
  }
}

/** Angaben zur laufenden Berechnung für den Vermerk „läuft“ (Meldung nach einem Absturz). */
function running() {
  return { gw: S.params.groundWidth, size: S.size, shape: S.params.shape };
}

function cancel() {
  if (S.abort) S.abort.abort();
  // nur die laufende Berechnung beenden (beim Abbruch während des Datenabrufs bleibt das vorige Modell)
  if (S.worker && S.worker !== S.builtWorker) { S.worker.terminate(); S.worker = null; }
  S.busy = false;
  busy(null);
}

// ------------------------------------------------------------------ Auftrag abschicken
/** Größer als ohne „Größeren Ausschnitt erlauben“ möglich (dann bewusst gewählt)? */
const widerThanNormal = (p) => p.groundWidth > maxGroundWidth(innerOf(p), false);

/** Nach einem Speicherfehler: Rechenprozess beenden (gibt seinen Speicher frei); das Modell ist weg. */
function freeWorker() {
  if (S.worker) { S.worker.terminate(); S.worker = null; }
  dropBuilt(S);
}

/** Wahrzeichen auf der gerechneten Karte (model.js, meta.landmarks). */
const landmarksOnMap = () => (S.built && S.built.meta && S.built.meta.landmarks) || [];

/** Quellenvermerke der gerechneten Karte (quellen.js): 3D-Ansicht und LIESMICH.txt. */
const credits = () => [OSM_CREDIT, ...((S.built && S.built.meta && S.built.meta.credits) || [])];

/** Was beim Laden fehlte (engine.js, dataNotes), einfach gesagt, und die Quellen der Karte. */
function renderData() {
  renderDataNote($('#daten-hinweis'), (S.built.notes && S.built.notes.kunde) || '', async () => {
    if (S.busy) return;
    dropFailed(S);
    if (await build() || modelReady(S)) showPhase(); else toDesign();
  });
  renderCredits($('#quellen'), credits());
}

/** Steht die Markierung neben einem Wahrzeichen statt darauf (model.js), unter der Zusammenfassung erklären. */
const markBeside = () => besideLandmark(S.built && S.built.meta);
function renderMarkerNote() {
  const el = $('#mk-wahrzeichen'), x = markBeside();
  el.hidden = !x;
  if (!x) return;
  const [wer, er, ihn] = { star: ['Ihr Stern', 'er', 'ihn'], pin: ['Ihr Pin', 'er', 'ihn'] }[S.builtParams.marker.kind] || ['Ihr Herz', 'es', 'es'];
  el.textContent = x.move ? `${wer} steht direkt neben ${x.wo}, damit das Bauwerk ganz zu sehen bleibt. Soll ${er} an einer anderen Stelle stehen, gehen Sie zurück und verschieben ${ihn} auf der Karte.`
    : `${wer} verdeckt ${x.was}. Soll das Bauwerk ganz zu sehen sein, gehen Sie zurück und verschieben ${ihn} ein wenig.`;
}

function summary(p) {
  const plan = planGeometry(p);
  const onMap = landmarkLine(landmarksOnMap()), am = markBeside();
  const stand = p.mount.feet ? (oneStand(p.shape) ? `mit Ständer zum Hinstellen (${FUSSFARBE[p.mount.feetColor] || 'weiß'})`
    : `mit Standfüßen zum Hinstellen (${FUSSFARBE[p.mount.feetColor] || 'weiß'})`) : 'zum Aufhängen (Schlüssellöcher)';
  const [wo1, wo2] = p.shape === 'heart' ? ['links', 'rechts'] : ['oben', 'unten'];
  const text = [p.text.top && `${wo1} „${p.text.top}“`, p.text.bottom && `${wo2} „${p.text.bottom}“`].filter(Boolean).join(', ');
  const font = (FONTS.find((f) => f[0] === p.text.font) || FONTS[0])[1];
  const m = p.marker;
  return [
    ['Produkt', '3D-Stadtkarte'],
    ['Ort', p.name ? `${p.name} (${p.center.lat.toFixed(5)}, ${p.center.lon.toFixed(5)})` : `${p.center.lat.toFixed(5)}, ${p.center.lon.toFixed(5)}`],
    ['Ausschnitt', `${fmtKm(p.groundWidth)} breit, Maßstab 1:${fmtNum(plan.ratio)}, ${p.include.footways && withPaths(plan) ? 'mit Fuß- und Radwegen' : 'ohne Fuß- und Radwege'}${widerThanNormal(p) ? ` – größerer Ausschnitt gewählt${plan.mpmm > BLOCK_MPMM ? ', Häuser als Blöcke' : ''}` : ''}`],
    ...(onMap ? [['Auf Ihrer Karte', onMap]] : []),
    ['Form und Größe', `${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`],
    ['Halterung', stand],
    ['Beschriftung', text ? `${text} (${font})` : 'ohne'],
    ['Farben', FARBEN],
    ['Markierung', m.enabled ? `${MARKS[m.kind] || m.kind}${m.lat != null ? ` bei ${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}` : ' in der Kartenmitte'}${am && am.move ? `, direkt neben ${am.wo}` : ''}` : 'keine'],
  ];
}

async function submit() {
  if (S.busy) return;
  // nur aus der 3D-Ansicht und nur mit dem Modell der aktuellen Einstellungen
  if (S.phase !== 'ansehen' || stale()) { await toView(); return; }
  S.busy = true;
  const title = 'Auftrag wird abgeschickt';
  runStart(RUN, running());
  try {
    busy(title, 'Druckdatei wird erstellt …', 0.1, null);
    const mf = await make3mfBytes(S, preview, (t, f) => busy(title, t, f));
    busy(title, 'Vorschaubild …', 0.8);
    const png = await preview.snapshot('product', 1200, 900, null, 'persp', 0xe7edf1);
    const p = S.builtParams;
    const nummer = orderNumber(produkt('stadtkarte').kuerzel);
    const info = orderInfo(nummer, '3D-Stadtkarte', $('#wunsch').value, summary(p));
    if (widerThanNormal(p)) info.grosserAusschnitt = true;   // bewusst über die normale Grenze hinaus
    busy(title, 'Auftragspaket packen …', 0.92);
    const json = orderJson(S, p, true, info);
    const pkg = packOrder(info, {
      mf, mfName: `${nummer}_Stadtkarte_${fileSafe(p.name) || 'Karte'}.3mf`, json, png, credits: credits(), hinweise: S.built.notes.intern,
      mfWhat: 'druckfertiges Projekt für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt)',
      drucken: printLines(S.built.report, p),
    });
    download(pkg.bytes, pkg.name);
    busy(null);
    showDone(info, png, pkg.name, toDesign);
  } catch (e) {
    console.error(e);
    if (isMemoryError(e)) {
      // Druckdatei ging nicht mehr in den Speicher: zurück zum Gestalten, dort einen kleineren Ausschnitt wählen
      freeWorker();
      toDesign();
      toast(`Für diesen Ausschnitt reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
    } else {
      toast(`Der Auftrag ließ sich nicht abschicken (${e.message || e}).`, 9000, true);
    }
  } finally {
    runEnd(RUN);
    S.busy = false;
    busy(null);
  }
}

// ------------------------------------------------------------------ Start
function loadFonts() {
  // Schriften des Rahmens (für den Sucher und die Schriftauswahl), eingebettet für den Rechenkern
  const fonts = JSON.parse($('#fonts-data').textContent).fonts;
  const jobs = [];
  for (const [id] of FONTS) {
    const f = fonts.find((x) => x.id === id);
    if (!f || !('FontFace' in window)) continue;
    const bin = atob(f.b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    jobs.push(new FontFace(FONT_FAMILY[id], u.buffer).load().then((ff) => document.fonts.add(ff)).catch(() => {}));
  }
  Promise.all(jobs).then(() => sucher.draw());
}

/** Gespeicherten Stand laden. Rückgabe: true, wenn es einen gab. */
function restore() {
  let found = false;
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && s.params) {
      S.params = withDefaults(s.params);
      if (SIZES.some((x) => x[0] === s.size)) S.size = s.size;
      S.wide = !!s.wide;
      found = true;
    }
  } catch (e) { /* Standardwerte */ }
  const p = S.params;
  // Was die Kundenversion nicht anbietet, bleibt auf den Standardwerten
  p.rotation = 0;
  p.frame = { ...DEFAULTS.frame, mode: 'integrated' };
  p.mount = { ...DEFAULTS.mount, keyholes: true, feet: !!p.mount.feet, feetColor: p.mount.feetColor === 'schwarz' ? 'schwarz' : 'weiss' };
  p.laser = { enabled: true };
  // Gelände (Höhenrelief) immer an, mit den Standardwerten des Generators (seit 2.4, Wunsch 15.12.2026;
  // seit 2.5 auch intern Standard): Höhen wo vorhanden aus dem Laserscan, sonst Terrain Tiles; ohne
  // Höhendaten bleibt die Karte flach. Auch ein früher gespeicherter Stand ohne Gelände bekommt es.
  p.terrain = { ...DEFAULTS.terrain, enabled: true };
  // Karteninhalte wie im Generator, Fuß- und Radwege immer an (seit 2.7, Wunsch 15.12.2026) – gezeichnet nur
  // bis 1:8.000 (features.js); auch ein früher gespeicherter Stand ohne sie bekommt sie.
  p.include = { ...DEFAULTS.include, footways: true };
  // Wahrzeichen und Kirchen immer hervorheben (seit 3.3)
  p.landmarks = { ...DEFAULTS.landmarks, enabled: true };
  if (p.marker.kind === 'dot') p.marker.kind = 'pin';   // früherer „Punkt“ (bis 2.5) wird zum Pin
  if (!['heart', 'star', 'pin'].includes(p.marker.kind)) p.marker.kind = 'heart';
  if (!FONTS.some((f) => f[0] === p.text.font)) p.text.font = 'fira-xb';
  if (!SHAPES[p.shape]) p.shape = 'square';
  applySize();
  clampWidth(false);
  applyColors();
  return found;
}

function init() {
  for (const b of $$('#formen .opt')) if (!SHAPES[b.dataset.v]) b.remove();
  $('#formen').style.setProperty('--n', Object.keys(SHAPES).length);
  const saved = restore();
  S.follower = new PlaceFollower(onPlace, { current: () => autoPlaces(S.params) });
  // Gespeicherter Stand: einmal nachsehen, ob der Ort noch zur Kartenmitte passt (bis 2.8 blieb er nach dem
  // Neuladen hängen); neuer Besuch: Rostock ist bekannt
  if (saved && S.params.name) S.follower.check(S.params.center.lat, S.params.center.lon);
  else if (saved) S.follower.moved(S.params.center.lat, S.params.center.lon); // Ort war beim letzten Mal nicht zu bestimmen
  else S.follower.known(S.params.center.lat, S.params.center.lon);
  sucher = new Sucher($('#pane-karte'), { onChange: onSection, onMarker, maxWidth: (p) => gwMax(p) });
  preview = new Preview($('#view3d'));
  setDracoSource({
    get js() { return $('#draco-js').textContent; },
    get wasm() { const bin = atob($('#draco-b64').textContent.trim()); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; },
  });
  loadFonts();
  bindBusy();
  sucher.setParams(S.params, looks());
  sucher.setSection(S.params.center, S.params.groundWidth);
  render();

  $('#suche').addEventListener('submit', (e) => { e.preventDefault(); doSearch(); });
  $('#gw').addEventListener('input', (e) => {
    S.params.groundWidth = sliderToGw(+e.target.value);
    sucher.setSection(S.params.center, S.params.groundWidth);
    $('#gw-out').textContent = `${fmtKm(S.params.groundWidth)} breit`;
  });
  $('#gw').addEventListener('change', () => { checkMarker(); changed(); });
  $('#gross').addEventListener('change', (e) => {
    S.wide = e.target.checked;
    if (!S.wide) clampWidth(true, 'gross');
    checkMarker(); changed();
  });
  $('#formen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.shape = b.dataset.v; applySize(); clampWidth(true); checkMarker(); changed();
  });
  $('#groessen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.size = b.dataset.v; applySize(); clampWidth(true); checkMarker(); changed();
  });
  $('#halt').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.mount.feet = b.dataset.v === 'stehen'; changed();
  });
  $('#fussfarbe').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.mount.feetColor = b.dataset.v; applyColors(); changed();
  });
  $('#t-oben').addEventListener('input', (e) => {
    S.params.text.top = e.target.value;
    S.params.text.topManual = e.target.value.trim() !== '';   // von Hand: bleibt; geleert: wieder automatisch
    changed();
  });
  $('#t-unten').addEventListener('input', (e) => {
    S.params.text.bottom = e.target.value;
    S.params.text.bottomManual = e.target.value.trim() !== '';
    changed();
  });
  $('#t-unten').addEventListener('change', () => { $('#t-unten').value = S.params.text.bottom; });   // geleert: beim Herz wieder die Koordinaten
  $('#btn-koord').addEventListener('click', () => {
    const p = S.params, m = p.marker;
    const lat = m.enabled && m.lat != null ? m.lat : p.center.lat, lon = m.enabled && m.lon != null ? m.lon : p.center.lon;
    p.text.bottom = fmtCoord(lat, lon);
    p.text.bottomManual = true;
    $('#t-unten').value = p.text.bottom;
    changed();
  });
  $('#schriften').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.text.font = b.dataset.v; changed();
  });
  $('#markierung').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    const m = S.params.marker;
    if (!b.dataset.v) m.enabled = false;
    else { m.enabled = true; m.kind = b.dataset.v; }
    changed();
  });
  $('#btn-weiter').addEventListener('click', () => (S.phase === 'ansehen' ? submit() : toView()));
  $('#btn-zurueck').addEventListener('click', toDesign);
  $('#zurueck-oben').addEventListener('click', toDesign);
  const zoom = (f) => { zoomCamera(preview.camera, preview.controls, f); preview._dirty = true; };
  $('#zoom-rein').addEventListener('click', () => zoom(0.8));
  $('#zoom-raus').addEventListener('click', () => zoom(1.25));
  $('#ansicht-reset').addEventListener('click', fitView);
  $('#view3d').addEventListener('pointerdown', () => $('#hinweis').classList.add('weg'));
  bindWishCounter($('#wunsch'), $('#wunsch-n'));
  showPhase();
  // Wurde die Seite beim letzten Mal mitten in der Berechnung beendet (meist: Arbeitsspeicher voll)?
  watchRuns(RUN, () => (S.busy ? running() : null));
  const crash = runCrashed(RUN);
  if (crash) {
    toast(`Die letzte Berechnung${crash.gw ? ` (Ausschnitt ${fmtKm(crash.gw)})` : ''} ist nicht fertig geworden – vermutlich hat der Arbeitsspeicher dieses Geräts nicht gereicht. ${MEM_TIPP}`, 20000, true);
  }
  window.__kunde = { S, build, submit, toView, toDesign, stale, sucher: () => sucher, preview: () => preview, pick };
}

document.addEventListener('DOMContentLoaded', init);
