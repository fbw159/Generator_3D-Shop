// topografie.js – Kundenversion der 3D-Reliefkarte: nur das Nötigste (Gebiet, Form und Größe, Beschriftung,
// Markierung, eigene Strecke, Wunsch). Alles, was das Relief gut aussehen lässt, regelt die Automatik des
// Rechenkerns (topografie/src/core/relief.js, zonen.js): wie hoch das Relief wird und ab welcher Höhe Fels grau und Schnee
// weiß ist. In der 3D-Ansicht gibt es zwei Regler – Relief flacher oder höher, bis 50 %, und (seit 24.12.2026, nur im
// Gebirge) weniger oder mehr Fels und Schnee, sofort in der Ansicht zu sehen – und (seit 25.12.2026, Wunsch Lennart) Schalter für
// Flüsse und Seen.
// Eine Farbauswahl gibt es nicht: Rahmen, Sockel und Schnee sind weiß, Gewässer, Schrift und Markierung
// marineblau, Land grün, Fels grau; eine eigene Strecke (GPX) wird als roter Streifen einzeln gedruckt und in eine Nut im
// Relief eingesetzt (einlage.js). Ohne Rahmen (seit 24.12.2026) hängt die Karte an einem Aufhänger, der hinten einklickt, und
// mehrere Karten lassen sich nebeneinanderlegen (core/felder.js, klammer.js). Alles andere bleibt auf den Standardwerten und lässt sich im internen Generator nach dem Öffnen
// des Auftrags ändern. Rechenweg, Datenabruf und Auftragsdatei kommen aus topografie/src/ui/engine.js.
import { withDefaults, planGeometry, fmtCoord, fmtInt, fmtKm, fmtFactor, DEFAULTS, applyPalette, isMulti, onMap, maxGround, KEYHOLE_FRAME, GROUND_MIN, GROUND_MAX } from '../topografie/src/core/proj.js';
import { reliefText, insertLines, smallLines } from '../topografie/src/core/texte.js';
import { tileable, cleanFields, MAX_FIELDS } from '../topografie/src/core/felder.js';
import { trackStats } from '../topografie/src/core/gpx.js';
import { printLines } from '../stadtkarte/src/core/druck.js';
import { TopoPreview, zonesNow, bindDock } from '../topografie/src/ui/vorschau.js';
import { produkt } from '../gemeinsam/produkte.js';
import { parseCoords, searchPlaces, needsNarrow, narrowHit, widthForBbox, readGpx, fitToTrack, centerOn, addField, removeField, looseText, buildTopo, make3mfBytes, orderJson, modelReady, dropBuilt, dropFailed } from '../topografie/src/ui/engine.js';
import { TopoSucher } from './topo_sucher.js';
import { FONT_FAMILY } from './sucher.js';
import {
  $, $$, esc, fmtNum, busy, bindBusy, toast, orderNumber, orderInfo, packOrder, download, showDone, fileSafe, bindWishCounter,
  renderSummary, renderDataNote, renderCredits, zoomCamera, isMemoryError, runStart, runEnd, runCrashed, watchRuns,
} from './auftrag.js';

// Eigener Schlüssel: Interne Fassung und Kundenversion liegen beide unter fbw159.github.io und teilen sich
// deshalb den Browser-Speicher (die interne Topografie nutzt „topografie.params“)
const STORE = 'kunde.topografie.v1';
const RUN = 'kunde.topografie.laeuft';   // Vermerk „Berechnung läuft“ (auftrag.js, runStart)
const MEM_TIPP = 'Bitte wählen Sie eine kleinere Karte oder öffnen Sie die Seite an einem PC.';
const SIZES = [['S', 'Klein'], ['M', 'Mittel'], ['L', 'Groß']];
// Breite in mm wie bei der Stadtkarte. „Groß“ je Form so, dass der Reinigungsturm noch mit auf die Druckplatte
// des P1S passt (256 mm) – geprüft für alle Formen, hängend und stehend (topografie/tests/test_groessen.mjs)
const WIDTHS = { S: 150, M: 180, L: { square: 210, circle: 210, rect: 230, hex: 230 } };
const widthOf = (size, shape) => { const w = WIDTHS[size] || WIDTHS.M; return typeof w === 'object' ? w[shape] || 210 : w; };
const RECT = 0.8;   // Rechteck im Querformat 5:4
const SHAPES = { square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck' };
const FONTS = [['fira-xb', 'Fira Sans ExtraBold'], ['archivo', 'Archivo Black'], ['pacifico', 'Pacifico']];
const MARKS = { heart: 'Herz', star: 'Stern', pin: 'Pin' };
const FRAME_W = DEFAULTS.frame.width;   // 12 mm; für Schlüssellöcher je nach Form bis 14 mm (proj.js, KEYHOLE_FRAME)

const S = {
  params: withDefaults({}),
  size: 'M',
  dem: null, demKey: null, demCellM: 0, water: null, waterNote: null,
  track: null, trackKm: 0,   // eigene Strecke (gpx.js) – bleibt nur, solange die Seite offen ist
  worker: null, built: null, builtParams: null, builtWorker: null, builtKey: null,
  live: null, // Raster des gezeigten Modells für die Sofortvorschau von Fels und Schnee (vorschau.js)
  busy: false, abort: null, search: null,
  adding: false, // Karten anfügen: auf der Karte liegt ein + auf jedem freien Platz
  phase: 'gestalten', // 'gestalten' (Karte, Schritte 1–5) oder 'ansehen' (3D-Modell, Relief-Regler, Wunsch, Auftrag abschicken)
};

let sucher, preview;
let dock = () => {}; // Handy: Die 3D-Ansicht bleibt neben den Reglern stehen (vorschau.js, bindDock)
const keyOf = (p) => JSON.stringify(p);
// Veraltet: kein Modell, andere Einstellungen oder der Rechenprozess mit dem Modell läuft nicht mehr
const stale = () => !modelReady(S) || S.builtKey !== keyOf(S.params);
const de = (v, d = 1) => fmtNum(v, d);

// ------------------------------------------------------------------ Parameter
function applySize() {
  const p = S.params;
  const w = widthOf(S.size, p.shape);
  p.width = w;
  p.height = p.shape === 'rect' ? Math.round(w * RECT) : w;
}

/**
 * Rahmen und Halterung: 'wand' – Rahmen mit Schlüssellöchern (dafür 7 mm dick und je nach Form bis 14 mm breit), 'stehen' –
 * Rahmen mit Standfüßen (nicht für den Kreis, sie brauchen eine gerade Unterkante), 'frei' – ohne Rahmen, hinten klickt ein
 * Aufhänger ein. Nur ohne Rahmen gehen mehrere Karten nebeneinander.
 */
function applyMount(art) {
  const p = S.params;
  if (art === 'frei') {
    p.mount = { ...DEFAULTS.mount, hanger: true };
    p.frame = { ...DEFAULTS.frame, enabled: false };
    p.fields = { ...DEFAULTS.fields, clips: !p.fields || p.fields.clips !== false, list: cleanFields(p.shape, p.fields && p.fields.list) };
  } else {
    const stehen = art === 'stehen' && p.shape !== 'circle';
    p.mount = { ...DEFAULTS.mount, keyholes: !stehen, feet: stehen };
    p.frame = { ...DEFAULTS.frame, width: stehen ? FRAME_W : Math.max(FRAME_W, KEYHOLE_FRAME[p.shape] || FRAME_W) };
    p.fields = { ...DEFAULTS.fields, list: [] };
    S.adding = false;
  }
  if (!tileable(p.shape)) S.adding = false;
  applyPalette(p);
}
const mountOf = (p) => (!p.frame.enabled ? 'frei' : p.mount.feet ? 'stehen' : 'wand');

function colorOf(slot) {
  const p = S.params;
  const f = p.filaments[(p.slots[slot] || 1) - 1] || p.filaments[0];
  return f.color;
}
const looks = () => ({ frame: colorOf('frame'), text: colorOf('text'), marker: colorOf('mark') });
const hasTrack = (p = S.params) => !!(S.track && p.gpx.enabled);

function sizeLabel(shape, w) {
  const h = shape === 'rect' ? Math.round(w * RECT) : w;
  const cm = (v) => fmtNum(v / 10, v % 10 ? 1 : 0);
  if (shape === 'circle') return `Ø ${cm(w)} cm`;
  if (shape === 'hex') return `${cm(w)} cm breit`;
  return `${cm(w)} × ${cm(h)} cm`;
}

// Ausschnitt: Regler logarithmisch von 1 km bis 6.000 km, Werte auf drei Stellen gerundet
const round3 = (m) => { const k = 10 ** Math.max(1, Math.floor(Math.log10(m)) - 2); return Math.round(m / k) * k; };
const clampGw = (m) => Math.max(GROUND_MIN, Math.min(S.params ? maxGround(S.params) : GROUND_MAX, round3(m)));
const gwToSlider = (gw) => Math.round((1000 * Math.log(gw / GROUND_MIN)) / Math.log(GROUND_MAX / GROUND_MIN));
const sliderToGw = (v) => clampGw(GROUND_MIN * (GROUND_MAX / GROUND_MIN) ** (v / 1000));
const adjustText = (v) => (v > 0 ? `+${v} %` : v < 0 ? `−${Math.abs(v)} %` : 'Automatik');
const shiftText = (v) => (v > 0 ? 'mehr' : v < 0 ? 'weniger' : 'Automatik');
const r10 = (v) => fmtInt(Math.round(v / 10) * 10);

/** Text unter dem Regler: Maßstab, anschaulich. */
function scaleText(plan) {
  const perCm = 10 / plan.scale;   // Meter in der Natur je cm auf der Karte
  const nat = perCm < 1000 ? `${fmtNum(Math.round(perCm / 10) * 10)} m` : `${fmtNum(perCm / 1000, perCm < 10000 ? 1 : 0)} km`;
  return `Maßstab etwa 1:${fmtInt(round3(plan.ratio))} – 1 cm auf der Karte entspricht ${nat} in der Natur. Die Höhe des Reliefs passt sich dem Gelände an.`;
}

// ------------------------------------------------------------------ Anzeige
function render() {
  const p = S.params;
  const plan = planGeometry(p);
  const track = hasTrack();
  // Farben (fest): Mit eigener Strecke kommt Rot dazu, sie liegt auf einer eigenen Druckplatte
  const spulen = ['#ffffff', '#0078bf', '#61c680', '#9b9ea0', ...(track ? ['#c12e1f'] : [])];
  $('#farb-spulen').innerHTML = spulen.map((c) => `<i style="--c:${c}"></i>`).join('');
  $('#farb-text').innerHTML = `Gedruckt in <b>Weiß</b> mit <b>blauem</b> Wasser, <b>grünem</b> Land und <b>grauem</b> Fels im Hochgebirge – Schnee bleibt weiß.${track ? ' Ihre Strecke kommt in <b>Rot</b> dazu.' : ''}`;
  for (const b of $$('#formen .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.shape));
  $('#groessen').innerHTML = SIZES.map(([k, name]) => `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.size}">${name}<small>${sizeLabel(p.shape, widthOf(k, p.shape))}</small></button>`).join('');
  const stand = mountOf(p), n = p.fields.list.length;
  for (const b of $$('#halt .opt')) {
    b.setAttribute('aria-pressed', String(b.dataset.v === stand));
    if (b.dataset.v === 'stehen') b.disabled = p.shape === 'circle';
  }
  $('#stehen-klein').textContent = p.shape === 'circle' ? 'nicht für den Kreis' : 'zum Hinstellen';
  // Ohne Rahmen: mehrere Karten nebeneinander, Name nur auf der Rückseite
  $('#mehrere').hidden = stand !== 'frei' || !tileable(p.shape);
  $('#btn-mehr').textContent = S.adding ? 'Fertig' : n ? 'Karten ändern' : 'Karten anfügen';
  $('#btn-mehr').classList.toggle('primary', S.adding);
  $('#btn-eine').hidden = !n;
  $('#verbunden').hidden = !n;
  for (const b of $$('#verbunden .opt')) b.setAttribute('aria-pressed', String((b.dataset.v === 'ja') === (p.fields.clips !== false)));
  $('#mehr-info').innerHTML = [n ? `<b>${n} Karten</b>, zusammen ${totalLabel(plan)}. Das Relief läuft über die Fugen weiter.` : S.adding ? '' : 'Sechsecke liegen wie Bienenwaben, Quadrate und Rechtecke wie Fliesen. Das Relief läuft über die Fugen weiter.',
    S.adding ? (n >= MAX_FIELDS ? `Mehr als ${MAX_FIELDS} Karten gehen nicht. Mit × nehmen Sie eine weg.` : `Tippen Sie auf der Karte auf ein +${n ? ', mit × nehmen Sie eine Karte weg' : ''}.`) : ''].filter(Boolean).join(' ');
  $('#text-frei').hidden = stand !== 'frei';
  $('#text-rahmen').hidden = stand === 'frei';
  if (document.activeElement !== $('#t-name')) $('#t-name').value = p.name || '';
  if (document.activeElement !== $('#t-oben')) $('#t-oben').value = p.text.top;
  if (document.activeElement !== $('#t-unten')) $('#t-unten').value = p.text.bottom;
  const sample = (p.text.top || p.name || 'Zugspitze').trim() || 'Zugspitze';
  $('#schriften').innerHTML = FONTS.map(([id, label]) => `<button type="button" class="opt" data-v="${id}" aria-pressed="${id === p.text.font}" aria-label="Schrift ${esc(label)}"><span class="probe" style="font-family:'${FONT_FAMILY[id]}'">${esc(sample)}</span></button>`).join('');
  const mk = p.mark.enabled ? p.mark.shape : '';
  for (const b of $$('#markierung .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === mk));
  $('#mk-hinweis').textContent = !p.mark.enabled ? 'Ein Herz, ein Stern oder ein Pin markiert einen besonderen Ort – den Gipfel, die Hütte, den Lieblingsstrand.'
    : p.mark.shape === 'pin' ? 'Pin auf der Karte an die gewünschte Stelle ziehen – seine Spitze zeigt auf den Ort.'
      : `${MARKS[p.mark.shape] || 'Markierung'} auf der Karte an die gewünschte Stelle ziehen.`;
  // Eigene Strecke
  $('#strecke-info').hidden = !track;
  $('#btn-gpx-passt').hidden = !track;
  $('#btn-gpx-weg').hidden = !track;
  $('#btn-gpx').textContent = track ? 'Andere Datei' : 'GPX-Datei wählen';
  if (track) {
    $('#strecke-name').textContent = p.gpx.name || 'Ihre Strecke';
    $('#strecke-laenge').textContent = `${de(S.trackKm, S.trackKm < 100 ? 1 : 0)} km`;
  }
  $('#strecke-hinweis').textContent = track
    ? 'Die Strecke wird als roter Streifen einzeln gedruckt und in eine Nut im Relief eingesetzt, leicht erhaben. Start und Ziel sind markiert. Ihre Datei verwenden wir nur für diesen Auftrag.'
    : 'Ihre Wanderung, Radtour oder Skitour als rote Linie auf der Karte – aufgezeichnet mit Uhr, Handy oder Tourenplaner (Komoot, Strava, Outdooractive …).';
  // Ausschnitt
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  $('#massstab').textContent = scaleText(plan);
  // Relief-Regler (3D-Ansicht)
  $('#relief').value = p.relief.adjust;
  $('#relief-wert').textContent = adjustText(p.relief.adjust);
  $('#fels').value = p.zones.shift;
  $('#fels-wert').textContent = shiftText(p.zones.shift);
  $('#w-rivers').checked = p.water.rivers !== 'off';
  $('#w-lakes').checked = p.water.lakes;
  // Fußzeile
  $('#fuss-was').textContent = `${n ? `${n} × ` : ''}${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`;
  $('#fuss-wo').textContent = `${p.name || 'Ihr Gebiet'}, Ausschnitt ${fmtKm(p.groundWidth)}`;
  sucher.setParams(p, looks());
  sucher.setAdding(S.adding);
}

/** Maße aller Karten zusammen: „35 × 34,6 cm“ */
const totalLabel = (plan) => `${fmtNum(plan.total.w / 10, 1)} × ${fmtNum(plan.total.h / 10, 1)} cm`;

/** Eine Karte kam dazu oder fiel weg. */
function fieldsChanged() {
  const p = S.params;
  if (!isMulti(p)) p.fields.list = [];
  applyPalette(p);
  p.groundWidth = clampGw(p.groundWidth);
  sucher.setParams(p, looks());
  sucher.setSection(p.center, p.groundWidth);
  checkMarker();
  changed();
}

let saveTimer = null;
function changed() {
  render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ params: S.params, size: S.size })); } catch (e) { /* ohne Speicher */ }
  }, 400);
}

// ------------------------------------------------------------------ Suche
async function doSearch() {
  const q = $('#q').value.trim();
  const ul = $('#treffer');
  if (!q) return;
  const c = parseCoords(q);
  if (c) { ul.innerHTML = ''; pick({ lat: c.lat, lon: c.lon, name: `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`, short: '', bbox: null }); return; }
  ul.innerHTML = '<li class="leer">Suche …</li>';
  let items;
  try {
    items = await searchPlaces(q);
  } catch (e) {
    ul.innerHTML = '<li class="leer">Die Suche ist gerade nicht erreichbar. Sie können die Karte auch direkt verschieben.</li>';
    return;
  }
  if (!items.length) { ul.innerHTML = '<li class="leer">Nichts gefunden – vielleicht mit Land oder Region?</li>'; return; }
  ul.innerHTML = items.slice(0, 6).map((it, i) => `<li data-i="${i}" tabindex="0">${esc(it.name.split(',').slice(0, 2).join(','))}<small>${esc(it.name.split(',').slice(2).join(',').trim())}</small></li>`).join('');
  for (const li of ul.querySelectorAll('li[data-i]')) {
    const go = () => { ul.innerHTML = ''; pick(items[+li.dataset.i]); };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }
}

/**
 * Suchtreffer übernehmen: Mitte, Name und Überschrift (bis jemand selbst etwas ins Feld tippt, p.text.topManual),
 * dazu die Breite aus dem Umriss des Treffers – ein Gebirge, eine Insel oder ein Land passt so gleich ganz auf die Karte.
 */
function pick(it) {
  const p = S.params;
  S.search = it;
  if (needsNarrow(it)) {
    // Land mit Überseegebieten: erst nach dem Hauptland sehen (ein neuer Treffer geht vor)
    $('#treffer').innerHTML = '<li class="leer">Umriss laden …</li>';
    narrowHit(it).then((m) => { if (S.search !== it) return; $('#treffer').innerHTML = ''; pick({ ...m, osm: null }); });
    return;
  }
  p.mark.lat = null;
  p.mark.lon = null;
  if (it.short) {
    p.name = it.short;
    if (!p.text.topManual) p.text.top = it.short.toUpperCase();
  }
  const w = widthForBbox(p, it.bbox);
  if (w) p.groundWidth = clampGw(w);
  centerOn(p, it);
  sucher.setSection(p.center, p.groundWidth);
  changed();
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
  p.center = { lat: +center.lat.toFixed(5), lon: +center.lon.toFixed(5) };
  p.groundWidth = clampGw(gw);
  if (p.mark.enabled && p.mark.lat == null) sucher.setMarker({ enabled: true, kind: p.mark.shape, lat: null, lon: null }, looks());
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  if (!done) return;
  // Die Webkarte ist am Äquator kleiner als im Norden: Beim Verschieben kann der Ausschnitt über die Grenzen
  // geraten (1 km bis 6.000 km) – dann zurück auf die Grenze zoomen, damit der Rahmen zeigt, was gedruckt wird
  if (gw > maxGround(p) * 1.002 || gw < GROUND_MIN * 0.998) sucher.setSection(p.center, p.groundWidth);
  checkMarker();
  changed();
}

function onMarker(ll, done) {
  const m = S.params.mark;
  m.lat = +ll.lat.toFixed(5);
  m.lon = +ll.lng.toFixed(5);
  if (done) { checkMarker(); changed(); }
}

/**
 * Liegt die Markierung (eigener Punkt) ganz im Ausschnitt? Herz und Stern sitzen mit der Mitte auf dem Ort, der
 * Pin steht mit der Spitze darauf, sein Kopf reicht 2,9 × die halbe Größe nach Norden (shapes.js).
 */
function markerInside(p, m) {
  const plan = planGeometry(p);
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  const d = plan.dims, half = (m.size || 10) / 2;
  const pin = m.shape === 'pin';
  const r = pin ? 0.8 : half + 0.8;
  const pts = pin ? [[x - half, y], [x + half, y], [x - half, y + 2.9 * half], [x + half, y + 2.9 * half]] : [[x, y]];
  const inside = ([u, v]) => {
    if (isMulti(p)) return onMap(plan, u, v, r);
    if (p.shape === 'circle') return Math.hypot(u, v) <= d.innerW / 2 - r;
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
  const m = S.params.mark;
  if (!m.enabled || m.lat == null) return;
  if (markerInside(S.params, m)) return;
  m.lat = null;
  m.lon = null;
  toast('Die Markierung lag außerhalb des Ausschnitts und steht jetzt in der Mitte.', 5000);
}

// ------------------------------------------------------------------ Eigene Strecke (GPX)
async function loadGpx(file) {
  const p = S.params;
  try {
    const track = await readGpx(file, p);
    S.track = track;
    S.trackKm = trackStats(track).distKm;
    fitToTrack(p, track);
    p.groundWidth = clampGw(p.groundWidth);
    applyPalette(p);
    // Name der Tour als Überschrift, solange niemand selbst etwas eingetragen hat
    if (p.gpx.name && !p.text.topManual) { p.name = p.gpx.name; p.text.top = p.gpx.name.toUpperCase().slice(0, 40); }
    p.mark.lat = null;
    p.mark.lon = null;
    sucher.setTrack(track);
    sucher.setSection(p.center, p.groundWidth);
    changed();
  } catch (e) {
    toast('Diese Datei ließ sich nicht lesen. Bitte eine GPX-Datei wählen (Export aus Uhr, Handy oder Tourenplaner).', 8000, true);
  }
}

function fitGpx() {
  if (!S.track) return;
  const p = S.params;
  fitToTrack(p, S.track);
  p.groundWidth = clampGw(p.groundWidth);
  sucher.setSection(p.center, p.groundWidth);
  checkMarker();
  changed();
}

function removeGpx() {
  const p = S.params;
  S.track = null;
  p.gpx = { ...DEFAULTS.gpx, backStats: { ...DEFAULTS.gpx.backStats }, enabled: false };
  applyPalette(p);
  sucher.setTrack(null);
  changed();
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

/** Was die Automatik ergeben hat, unter dem Relief-Regler. */
function reliefInfo() {
  const m = S.built && S.built.meta;
  if (!m) { $('#relief-info').textContent = ''; return; }
  const hoehen = Math.abs(m.exaggeration - 1) < 0.01 ? 'maßstabsgetreu – so steil wie in der Natur'
    : m.exaggeration > 1 ? `${fmtFactor(m.exaggeration)} überhöht, damit man die Berge sieht und fühlt`
      : 'etwas gestaucht, damit die Karte nicht zu hoch wird';
  $('#relief-info').innerHTML = `<b>${esc(de(m.reliefMM))} mm hoch</b>, ${esc(hoehen)}. Die Höhe passt sich automatisch dem Gelände an – mit dem Regler wird das Relief bis zu 50 % flacher oder höher.`;
}

/** Gibt es auf dieser Karte (m: meta) Fels oder Schnee? Im flachen Land braucht es dafür weder Regler noch Angabe. */
const hasPeaks = (m) => { const a = ((m && m.zones) || {}).auto || {}; return a.rock != null || a.snow != null; };

/** Was unter dem Regler für Fels und Schnee steht. Z: Sofortvorschau (zonesNow) oder null (das Modell). */
function felsInfo(Z = null) {
  const m = S.built && S.built.meta, z = (m && m.zones) || {};
  $('#s-fels').hidden = !S.live || !hasPeaks(m);
  const rock = Z ? Z.rock && Z.limits.rock : z.rock && z.rock.m, snow = Z ? Z.snow && Z.limits.snow : z.snow && z.snow.m;
  const parts = [snow && `Schnee ab etwa ${r10(snow)} m`, rock && `Fels ab etwa ${r10(rock)} m`].filter(Boolean);
  $('#fels-info').innerHTML = `${parts.length ? `<b>${esc(parts.join(', '))}</b>` : '<b>Alles grün</b>'} – die Grenzen richten sich nach dem Klima der Gegend. Mit dem Regler werden die Berge weißer oder grüner.`;
}

/** Fels und Schnee beim Schieben sofort zeigen; das Modell folgt beim Loslassen (viewChanged). */
let felsWait = false;
function felsLive(v) {
  $('#fels-wert').textContent = shiftText(v);
  if (!S.live || felsWait) return;
  felsWait = true;
  setTimeout(() => {
    felsWait = false;
    if (!S.live || S.busy) return;
    const now = +$('#fels').value, Z = zonesNow(S.live, { ...S.params.zones, shift: now });
    preview.showZones(S.live, Z, { land: colorOf('land'), rock: colorOf('rock'), snow: colorOf('snow') });
    felsInfo(Z);
    if (now !== +$('#fels').value) felsLive(+$('#fels').value);
  }, 0);
}

/** Schalter für Flüsse und Seen: nur, was es auf dieser Karte gibt. */
function wasserInfo() {
  const m = S.built && S.built.meta, w = S.builtParams && S.builtParams.water, has = (key) => !!(S.water && S.water[key] && S.water[key].length);
  const rivers = !!m && (w.rivers === 'off' ? has('rivers') : m.rivers), lakes = !!m && (w.lakes ? m.lakes > 0 : has('lakes'));
  $('#s-wasser').hidden = !rivers && !lakes;
  $('#w-rivers').parentElement.hidden = !rivers;
  $('#w-lakes').parentElement.hidden = !lakes;
  $('#wasser-titel').textContent = rivers && lakes ? 'Flüsse und Seen' : rivers ? 'Flüsse' : 'Seen';
  $('#wasser-info').textContent = `Ausgeschaltet ist dort einfach Land.${m && m.sea ? ' Das Meer bleibt blau.' : ''}`;
}

/** Was beim Laden fehlte (engine.js, buildTopo), einfach gesagt, und die Quellen der Karte. */
function renderData() {
  const { notes, meta } = S.built;
  renderDataNote($('#daten-hinweis'), (notes && notes.kunde) || '', async () => {
    if (S.busy) return;
    dropFailed(S);
    if (await build() || modelReady(S)) showPhase(); else toDesign();
  });
  renderCredits($('#quellen'), meta.credits || []);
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
  dock();
  if (ansehen) {
    renderSummary($('#zusammenfassung'), summary(S.builtParams));
    reliefInfo();
    felsInfo();
    wasserInfo();
    renderData();
    preview.resize();
    fitView();
    hint('Ziehen zum Drehen, Mausrad oder zwei Finger zum Zoomen.', 'Ziehen zum Drehen', false, 7000);
    $('#pruefen').scrollTop = 0;
    if (window.matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    sucher.invalidate();
    hint(`Karte verschieben und zoomen – was im ${S.params.frame.enabled ? 'Rahmen' : 'Ausschnitt'} liegt, wird gedruckt.`, 'Karte verschieben und zoomen', S.moved);
  }
}

/** „Weiter zur 3D-Ansicht“: Modell rechnen (falls nötig) und zeigen. */
async function toView() {
  if (S.busy) return;
  if (S.adding) { S.adding = false; render(); }
  if (stale() && !(await build())) return;
  S.phase = 'ansehen';
  showPhase();
}

function toDesign() {
  S.phase = 'gestalten';
  showPhase();
}

/**
 * Regler und Schalter in der 3D-Ansicht: neu rechnen (die Daten sind geladen, es dauert nur Sekunden) und die Ansicht so
 * lassen, wie sie gerade gedreht ist. o, key: Einstellung, v: neuer Wert.
 */
async function viewChanged(o, key, v, title) {
  const before = o[key];
  o[key] = v;
  changed();
  if (S.phase !== 'ansehen' || o[key] === before || S.busy) { if (S.phase === 'ansehen' && !S.busy && S.live) { preview.liveOff(); felsInfo(); } return; }
  const cam = preview.camera.position.clone(), tgt = preview.controls.target.clone();
  if (await build(title)) {
    preview.camera.position.copy(cam);
    preview.controls.target.copy(tgt);
    preview.controls.update();
    preview._dirty = true;
    renderSummary($('#zusammenfassung'), summary(S.builtParams));
    reliefInfo();
    felsInfo();
    wasserInfo();
  } else if (modelReady(S)) {
    // nicht gerechnet (abgebrochen, bevor es losging): Regler zurück auf das gezeigte Modell
    o[key] = before;
    preview.liveOff();
    changed();
    felsInfo();
  } else toDesign();   // kein Modell mehr: zurück zur Gestaltung, „Weiter“ rechnet neu
}
const zehner = (v) => Math.max(-50, Math.min(50, Math.round(v / 10) * 10));
const reliefChanged = (v) => viewChanged(S.params.relief, 'adjust', zehner(v), 'Ihr Relief wird neu berechnet');
const felsChanged = (v) => viewChanged(S.params.zones, 'shift', zehner(v), 'Fels und Schnee werden angepasst');
const riversChanged = (on) => viewChanged(S.params.water, 'rivers', on ? 'color' : 'off', on ? 'Die Flüsse kommen dazu' : 'Die Karte entsteht ohne Flüsse');
const lakesChanged = (on) => viewChanged(S.params.water, 'lakes', on, on ? 'Die Seen kommen dazu' : 'Die Karte entsteht ohne Seen');

/** Daten laden (falls nötig) und das Modell rechnen. Ergebnis: true, wenn es geklappt hat. */
async function build(title = 'Ihr 3D-Modell wird berechnet') {
  if (S.busy) return false;
  const p = JSON.parse(JSON.stringify(S.params));
  S.busy = true;
  S.abort = new AbortController();
  busy(title, 'Höhendaten und Gewässer laden …', 0.02, cancel);
  runStart(RUN, running());
  try {
    const res = await buildTopo(S, p, {
      signal: S.abort.signal,
      needWater: true,
      // Beim Laden steht nur „Höhendaten und Gewässer laden …“ da, keine Dienste und Quellen; dass die Kartenserver
      // ausgelastet sind und wann es weitergeht, sehen Kund:innen weiterhin. Beim Rechnen keine Fachbegriffe.
      busy: (t, f, art) => busy(title, art === 'load' ? 'Höhendaten und Gewässer laden …' : art === 'wait' ? t : 'Das Relief entsteht …', f),
    });
    const bp = S.builtParams;
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: bp.filaments.map((f) => f.color) });
    S.live = res.live || null;
    res.live = null;
    S.builtKey = keyOf(p);
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.error(e);
      if (e.daten) {
        toast('Die Kartendaten sind gerade nicht erreichbar. Bitte versuchen Sie es in ein paar Minuten noch einmal.', 9000, true);
      } else if (isMemoryError(e)) {
        freeWorker();
        toast(`Für diese Karte reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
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
/** Nach einem Speicherfehler: Rechenprozess beenden (gibt seinen Speicher frei); das Modell ist weg. */
function freeWorker() {
  if (S.worker) { S.worker.terminate(); S.worker = null; }
  dropBuilt(S);
  S.live = null;
}

/** Farben, wie sie dieses Modell wirklich hat (Fels und Schnee gibt es nur, wo das Gelände hoch genug ist). */
function colorsText(p, m) {
  const z = (m && m.zones) || {};
  const framed = p.frame.enabled, wasser = !m || m.sea || m.lakes || m.rivers;
  const blau = [wasser && 'Gewässer', framed && 'Schrift', 'Markierung'].filter(Boolean).join(', ');
  const out = [`Weiß (${framed ? 'Rahmen, ' : ''}Sockel${z.snow ? `, Schnee ab ${r10(z.snow.m)} m` : ''})`, `Marineblau (${blau})`, 'Grün (Land)'];
  if (z.rock) out.push(`Grau (Fels ab ${r10(z.rock.m)} m)`);
  if (m && m.insert) out.push('Rot (Strecke, einzeln gedruckt und eingesetzt)');
  return out.join(', ');
}

function summary(p) {
  const plan = planGeometry(p);
  const m = S.built && S.built.meta;
  const text = [p.text.top && `oben „${p.text.top}“`, p.text.bottom && `unten „${p.text.bottom}“`].filter(Boolean).join(', ');
  const font = (FONTS.find((f) => f[0] === p.text.font) || FONTS[0])[1];
  const mk = p.mark, ohne = [p.water.rivers === 'off' && 'Flüsse', !p.water.lakes && 'Seen'].filter(Boolean).join(' und ');
  const rows = [
    ['Produkt', '3D-Reliefkarte'],
    ['Gebiet', `${p.name || 'ohne Namen'} (${p.center.lat.toFixed(5)}, ${p.center.lon.toFixed(5)})`],
    ['Ausschnitt', `${fmtKm(p.groundWidth)} breit, Maßstab 1:${fmtInt(plan.ratio)}`],
    ['Form und Größe', isMulti(p) ? `${p.fields.list.length} Karten nebeneinander, je ${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}, zusammen ${totalLabel(plan)}` : `${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`],
    ...(isMulti(p) ? [['Verbindung', p.fields.clips !== false ? 'mit Klammern auf der Rückseite' : 'keine, einzelne Karten']] : []),
    ['Halterung', !p.frame.enabled ? 'ohne Rahmen, zum Aufhängen (Aufhänger auf der Rückseite)' : p.mount.feet ? 'mit Rahmen und Standfüßen zum Hinstellen' : 'mit Rahmen zum Aufhängen (Schlüssellöcher)'],
    ['Beschriftung', !p.frame.enabled ? 'nur auf der Rückseite' : text ? `${text} (${font})` : 'ohne'],
    ['Relief', `${m ? reliefText(m).replace(/^Relief /, '') : 'Automatik'}${p.relief.adjust ? `, Regler ${adjustText(p.relief.adjust)}` : ''}`],
    ...(p.zones.shift && hasPeaks(m) ? [['Fels und Schnee', `${shiftText(p.zones.shift)} als vorgeschlagen (Regler ${adjustText(p.zones.shift)})`]] : []),
    ...(ohne ? [['Gewässer', `ohne ${ohne}`]] : []),
    ['Farben', colorsText(p, m)],
    ['Markierung', mk.enabled ? `${MARKS[mk.shape] || mk.shape}${mk.lat != null ? ` bei ${mk.lat.toFixed(5)}, ${mk.lon.toFixed(5)}` : isMulti(p) ? ` in der Mitte von Karte ${plan.tiles.find((t) => !t.at[0] && !t.at[1]).id}` : ' in der Kartenmitte'}` : 'keine'],
  ];
  if (m && m.gpx) rows.push(['Strecke', `${p.gpx.name || 'eigene Strecke'}, ${de(m.gpx.distKm, m.gpx.distKm < 100 ? 1 : 0)} km${m.gpx.up != null ? `, ${fmtInt(m.gpx.up)} m bergauf` : ''}`]);
  return rows;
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
    const p = S.builtParams, m = S.built.meta;
    const nummer = orderNumber(produkt('topografie').kuerzel);
    const info = orderInfo(nummer, '3D-Reliefkarte', $('#wunsch').value, summary(p));
    busy(title, 'Auftragspaket packen …', 0.92);
    // Im Auftrag steht der Detailgrad, mit dem gerechnet wurde (am Handy „mittel“): Intern entsteht so genau das
    // Modell, das die Kundin oder der Kunde gesehen hat – ohne neuen Abruf der Höhendaten.
    const json = orderJson(S, p, true, info);
    const drucken = printLines(S.built.report, p);
    if (m.stand === 'feet') drucken.push('Standfüße links und rechts neben den unteren Text stecken.');
    drucken.push(...insertLines(m, S.built.report), ...smallLines(m, S.built.report));
    const pkg = packOrder(info, {
      mf, mfName: `${nummer}_Topografie_${fileSafe(p.name) || 'Karte'}.3mf`, json, png, credits: m.credits || [], hinweise: S.built.notes.intern,
      mfWhat: 'druckfertiges Projekt für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt)',
      drucken,
    });
    download(pkg.bytes, pkg.name);
    busy(null);
    showDone(info, png, pkg.name, toDesign);
  } catch (e) {
    console.error(e);
    if (isMemoryError(e)) {
      freeWorker();
      toDesign();
      toast(`Für diese Karte reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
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

/** Gespeicherten Stand laden und alles, was die Kundenversion nicht anbietet, auf die Standardwerte setzen. */
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && s.params) {
      S.params = withDefaults(s.params);
      if (SIZES.some((x) => x[0] === s.size)) S.size = s.size;
    }
  } catch (e) { /* Standardwerte */ }
  const p = S.params;
  const D = JSON.parse(JSON.stringify(DEFAULTS));
  if (!SHAPES[p.shape]) p.shape = 'square';
  p.groundWidth = clampGw(+p.groundWidth || D.groundWidth);
  // Relief, Fels, Schnee und Gewässer: Automatik, nur die Regler und Schalter der 3D-Ansicht bleiben; Rückseite und Landmassen wie im Generator
  p.relief = { ...D.relief, adjust: Math.max(-50, Math.min(50, Math.round((+p.relief.adjust || 0) / 10) * 10)) };
  p.zones = { ...D.zones, shift: Math.max(-50, Math.min(50, Math.round((+(p.zones && p.zones.shift) || 0) / 10) * 10)) };
  p.water = { ...D.water, rivers: p.water && p.water.rivers === 'off' ? 'off' : D.water.rivers, lakes: !(p.water && p.water.lakes === false) };
  p.back = D.back;
  p.land = D.land;
  p.detail = 'auto';
  p.palette = 'auto';
  // die Strecke selbst wird nicht gespeichert
  p.gpx = { ...D.gpx, enabled: false };
  p.mark = { ...D.mark, enabled: !!p.mark.enabled, shape: MARKS[p.mark.shape] ? p.mark.shape : 'heart', lat: Number.isFinite(p.mark.lat) ? p.mark.lat : null, lon: Number.isFinite(p.mark.lon) ? p.mark.lon : null };
  if (p.mark.lat == null || p.mark.lon == null) { p.mark.lat = null; p.mark.lon = null; }
  p.text = { ...D.text, top: String(p.text.top || ''), bottom: String(p.text.bottom || ''), topManual: !!p.text.topManual, font: FONTS.some((f) => f[0] === p.text.font) ? p.text.font : 'fira-xb' };
  applySize();
  applyMount(mountOf(p));
}

function init() {
  restore();
  sucher = new TopoSucher($('#pane-karte'), {
    onChange: onSection, onMarker,
    onAdd: (at) => { addField(S.params, at); if (S.params.fields.list.length >= MAX_FIELDS) S.adding = false; fieldsChanged(); },
    onRemove: (at) => { const t = looseText(removeField(S.params, at)); fieldsChanged(); if (t) toast(t, 5000); },
    onDone: () => { S.adding = false; render(); },
  });
  preview = new TopoPreview($('#view3d'));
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
  $('#formen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    const art = mountOf(S.params), n = S.params.fields.list.length;
    S.params.shape = b.dataset.v; applySize(); applyMount(art);
    if (art === 'stehen' && !S.params.mount.feet) toast('Den Kreis gibt es zum Aufhängen – Standfüße brauchen eine gerade Unterkante.', 6000);
    if (n && S.params.fields.list.length < n) toast('Mit dieser Form liegen die Karten anders – bitte fügen Sie sie neu an.', 6000);
    if (n) { fieldsChanged(); return; }
    checkMarker(); changed();
  });
  $('#groessen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.size = b.dataset.v; applySize(); checkMarker(); changed();
  });
  $('#halt').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b || b.disabled) return;
    applyMount(b.dataset.v); checkMarker(); changed();
  });
  $('#btn-mehr').addEventListener('click', () => {
    S.adding = !S.adding;
    render();
    if (S.adding) $('#hinweis').classList.add('weg');
    // am Handy liegt die Karte über der Leiste: zu ihr zurück, sonst sieht man die + nicht
    if (S.adding && window.matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('#btn-eine').addEventListener('click', () => { S.params.fields.list = []; S.adding = false; fieldsChanged(); });
  $('#verbunden').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.fields.clips = b.dataset.v === 'ja'; applyPalette(S.params); changed();
  });
  $('#t-name').addEventListener('input', (e) => { S.params.name = e.target.value; changed(); });
  $('#t-oben').addEventListener('input', (e) => {
    S.params.text.top = e.target.value;
    S.params.text.topManual = e.target.value.trim() !== '';   // von Hand: bleibt; geleert: wieder automatisch
    changed();
  });
  $('#t-unten').addEventListener('input', (e) => { S.params.text.bottom = e.target.value; changed(); });
  $('#btn-koord').addEventListener('click', () => {
    const p = S.params, m = p.mark;
    const lat = m.enabled && m.lat != null ? m.lat : p.center.lat, lon = m.enabled && m.lon != null ? m.lon : p.center.lon;
    p.text.bottom = fmtCoord(lat, lon);
    $('#t-unten').value = p.text.bottom;
    changed();
  });
  $('#schriften').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.text.font = b.dataset.v; changed();
  });
  $('#markierung').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    const m = S.params.mark;
    if (!b.dataset.v) m.enabled = false;
    else { m.enabled = true; m.shape = b.dataset.v; }
    checkMarker();
    changed();
  });
  $('#btn-gpx').addEventListener('click', () => $('#gpx-datei').click());
  $('#gpx-datei').addEventListener('change', (e) => { if (e.target.files[0]) loadGpx(e.target.files[0]); e.target.value = ''; });
  $('#btn-gpx-passt').addEventListener('click', fitGpx);
  $('#btn-gpx-weg').addEventListener('click', removeGpx);
  $('#relief').addEventListener('input', (e) => { $('#relief-wert').textContent = adjustText(+e.target.value); });
  $('#relief').addEventListener('change', (e) => reliefChanged(+e.target.value));
  dock = bindDock($('#buehne'), $('#s-relief'), $('#regler'), () => S.phase === 'ansehen' && !!S.live);
  $('#fels').addEventListener('input', (e) => felsLive(+e.target.value));
  $('#fels').addEventListener('change', (e) => felsChanged(+e.target.value));
  $('#w-rivers').addEventListener('change', (e) => riversChanged(e.target.checked));
  $('#w-lakes').addEventListener('change', (e) => lakesChanged(e.target.checked));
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
  window.__kunde = { S, fieldsChanged, build, submit, toView, toDesign, stale, sucher: () => sucher, preview: () => preview, pick, loadGpx, reliefChanged, felsChanged, riversChanged, lakesChanged };
}

document.addEventListener('DOMContentLoaded', init);
