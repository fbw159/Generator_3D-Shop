// stadtkarte.js – Kundenversion der 3D-Stadtkarte: nur das Nötigste (Ort, Form und Größe, Beschriftung,
// Farben, Markierung, Wunsch). Alles andere bleibt auf den Standardwerten des Generators und kann im
// internen Generator nach dem Öffnen des Auftrags geändert werden. Rechenweg, Datenabruf und
// Auftragsdatei kommen aus der internen Fassung (stadtkarte/src/ui/engine.js).
import { withDefaults, planGeometry, fmtCoord, DEFAULTS } from '../stadtkarte/src/core/model.js';
import { setDracoSource } from '../stadtkarte/src/core/decoders.js';
import { aggregation } from '../stadtkarte/src/core/buildings.js';
import { Preview } from '../stadtkarte/src/ui/preview.js';
import { PRESETS } from '../stadtkarte/src/ui/vorlagen.js';
import { parseCoords, searchPlaces, buildMap, make3mfBytes, orderJson } from '../stadtkarte/src/ui/engine.js';
import { Sucher, GW_MIN, GW_MAX, FONT_FAMILY } from './sucher.js';
import {
  $, $$, esc, fmtNum, busy, bindBusy, toast, orderNumber, orderInfo, packOrder, download, showDone, fileSafe, bindWishCounter,
} from './auftrag.js';

const STORE = 'kunde.stadtkarte.v1';
const SIZES = [['S', 'Klein'], ['M', 'Mittel'], ['L', 'Groß']];
// Breite in mm. „Groß“ je Form so, dass neben der Karte noch der Reinigungsturm auf die Druckplatte
// des P1S passt (256 mm; bei Quadrat und Kreis ab 212 mm nicht mehr)
const WIDTHS = { S: 150, M: 180, L: { square: 210, circle: 210, rect: 230, hex: 230 } };
const widthOf = (size, shape) => { const w = WIDTHS[size] || WIDTHS.M; return typeof w === 'object' ? w[shape] || 210 : w; };
const RECT = 0.8;   // Rechteck im Querformat 5:4
const SHAPES = { square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck' };
const LOOKS = {
  klassisch: ['Klassisch', 'Weiß, Blau, Anthrazit, Grün'],
  matt: ['Matt elegant', 'Elfenbein, Eisblau, Anthrazit'],
  nacht: ['Nacht', 'Schwarz, Blau, Gold'],
  zweifarbig: ['Zweifarbig', 'Weiß mit blauem Wasser'],
  einfarbig: ['Ganz in Weiß', 'nur das Relief'],
  romantik: ['Romantik', 'Weiß, Blau, Rot, Grau'],
};
const FONTS = [['fira-xb', 'Fira Sans ExtraBold'], ['archivo', 'Archivo Black'], ['pacifico', 'Pacifico']];
const MARKS = { heart: 'Herz', star: 'Stern', dot: 'Punkt' };

const S = {
  params: withDefaults({}),
  size: 'M',
  look: 'klassisch',
  osm: null, dem: null, lod2: null, ldem: null,
  worker: null, built: null, builtParams: null, builtKey: null,
  busy: false, abort: null, view: 'karte', search: null, autoTitle: null, autoName: null,
};

let sucher, preview;
const keyOf = (p) => JSON.stringify(p);
const stale = () => !S.built || S.builtKey !== keyOf(S.params);

// ------------------------------------------------------------------ Parameter
function applySize() {
  const w = widthOf(S.size, S.params.shape);
  S.params.width = w;
  S.params.height = S.params.shape === 'rect' ? Math.round(w * RECT) : w;
}

function applyLook() {
  const pr = PRESETS[S.look] || PRESETS.klassisch;
  S.params.filaments = pr.filaments.map(([color, label, kind]) => ({ color, label, kind }));
  S.params.slots = { ...pr.slots };
}

function colorOf(slot) {
  const f = S.params.filaments[(S.params.slots[slot] || 1) - 1] || S.params.filaments[0];
  return f.color;
}

function looks() {
  return { frame: colorOf('frame'), text: colorOf('text'), marker: colorOf('marker') };
}

function sizeLabel(shape, w) {
  const h = shape === 'rect' ? Math.round(w * RECT) : w;
  const cm = (v) => fmtNum(v / 10, v % 10 ? 1 : 0);
  if (shape === 'circle') return `Ø ${cm(w)} cm`;
  if (shape === 'hex') return `${cm(w)} cm breit`;
  return `${cm(w)} × ${cm(h)} cm`;
}

const fmtKm = (m) => (m >= 1000 ? `${fmtNum(m / 1000, m % 1000 ? 1 : 0)} km` : `${fmtNum(m)} m`);
const gwToSlider = (gw) => Math.round((1000 * Math.log(gw / GW_MIN)) / Math.log(GW_MAX / GW_MIN));
const sliderToGw = (v) => Math.round((GW_MIN * (GW_MAX / GW_MIN) ** (v / 1000)) / 10) * 10;

// ------------------------------------------------------------------ Anzeige
function render() {
  const p = S.params;
  const plan = planGeometry(p);
  for (const b of $$('#formen .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.shape));
  $('#groessen').innerHTML = SIZES.map(([k, name]) => `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.size}">${name}<small>${sizeLabel(p.shape, widthOf(k, p.shape))}</small></button>`).join('');
  const stand = p.mount.feet ? 'stehen' : 'wand';
  for (const b of $$('#halt .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === stand));
  $('#stehen-text').textContent = p.shape === 'circle' ? 'Mit Ständer' : 'Mit Standfüßen';
  if (document.activeElement !== $('#t-oben')) $('#t-oben').value = p.text.top;
  if (document.activeElement !== $('#t-unten')) $('#t-unten').value = p.text.bottom;
  const sample = (p.text.top || p.name || 'Rostock').trim() || 'Rostock';
  $('#schriften').innerHTML = FONTS.map(([id, label]) => `<button type="button" class="opt" data-v="${id}" aria-pressed="${id === p.text.font}" aria-label="Schrift ${esc(label)}"><span class="probe" style="font-family:'${FONT_FAMILY[id]}'">${esc(sample)}</span></button>`).join('');
  $('#farben').innerHTML = Object.entries(LOOKS).map(([k, [name, sub]]) => {
    const dots = PRESETS[k].filaments.map(([c]) => `<i style="--c:${c}"></i>`).join('');
    return `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.look}"><span class="spulen">${dots}</span><span>${name}<small>${sub}</small></span></button>`;
  }).join('');
  const mk = p.marker.enabled ? p.marker.kind : '';
  for (const b of $$('#markierung .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === mk));
  $('#mk-hinweis').textContent = p.marker.enabled ? `${MARKS[p.marker.kind] || 'Markierung'} auf der Karte an die gewünschte Stelle ziehen.` : 'Ein Herz, ein Stern oder ein Punkt markiert einen besonderen Ort.';
  // Ausschnitt
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  const blocks = aggregation(plan.mpmm);
  $('#massstab').textContent = `Maßstab 1:${fmtNum(plan.ratio)}. ${blocks ? 'Bei so großen Ausschnitten werden Häuser zu Blöcken zusammengefasst.' : 'Kleinere Ausschnitte zeigen mehr Einzelheiten.'}`;
  // Fußzeile
  $('#fuss-was').textContent = `${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`;
  $('#fuss-wo').textContent = `${p.name || 'Ihr Ort'}, Ausschnitt ${fmtKm(p.groundWidth)}`;
  $('#veraltet').hidden = !(S.built && stale());
  sucher.setParams(p, looks());
}

let saveTimer = null;
function changed() {
  render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ params: S.params, size: S.size, look: S.look })); } catch (e) { /* ohne Speicher */ }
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

function pick(it) {
  const p = S.params;
  S.search = it;
  p.center = { lat: it.lat, lon: it.lon };
  p.marker.lat = null;
  p.marker.lon = null;
  if (it.place && (!p.text.top || p.text.top === DEFAULTS.text.top || p.text.top === S.autoTitle)) {
    p.text.top = it.place.toUpperCase();
    S.autoTitle = p.text.top;
  }
  if (it.place && (!p.name || p.name === DEFAULTS.name || p.name === S.autoName)) {
    p.name = it.place;
    S.autoName = it.place;
  }
  showView('karte');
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
  p.center = center;
  p.groundWidth = Math.max(GW_MIN, Math.min(GW_MAX, Math.round(gw / 10) * 10));
  if (p.marker.enabled && p.marker.lat == null) sucher.setMarker(p.marker, looks());
  $('#gw').value = gwToSlider(p.groundWidth);
  $('#gw-out').textContent = `${fmtKm(p.groundWidth)} breit`;
  if (!done) return;
  checkMarker();
  changed();
}

function onMarker(ll, done) {
  const m = S.params.marker;
  m.lat = ll.lat;
  m.lon = ll.lng;
  if (done) { checkMarker(); changed(); }
}

/** Liegt die Markierung (eigener Punkt) im Ausschnitt? Rechnet wie die interne Fassung (ohne Karte). */
function markerInside(p, m) {
  const plan = planGeometry(p);
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  const d = plan.dims, r = (m.size || 7) / 2 + 0.8;
  if (p.shape === 'circle') return Math.hypot(x, y) <= d.innerW / 2 - r;
  if (p.shape === 'hex') {
    const ap = d.innerH / 2 - r;
    return [90, 30, -30].every((a) => Math.abs(x * Math.cos((a * Math.PI) / 180) + y * Math.sin((a * Math.PI) / 180)) <= ap);
  }
  return Math.abs(x) <= d.innerW / 2 - r && Math.abs(y) <= d.innerH / 2 - r;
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

// ------------------------------------------------------------------ 3D-Vorschau
function showView(v) {
  S.view = v;
  for (const b of $$('.umschalter button')) b.setAttribute('aria-pressed', String(b.dataset.ansicht === v));
  $('#pane-karte').hidden = v !== 'karte';
  $('#pane-3d').hidden = v !== '3d';
  if (v === 'karte') hint('Karte verschieben und zoomen – was im Rahmen liegt, wird gedruckt.', 'Karte verschieben und zoomen', S.moved);
  else hint('Ziehen zum Drehen, Mausrad oder zwei Finger zum Zoomen.', 'Ziehen zum Drehen', false, 6000);
  if (v === 'karte') sucher.invalidate();
  else preview.resize();
}

async function openPreview() {
  showView('3d');
  if (stale()) await build();
}

/** Daten laden (falls nötig) und das Modell rechnen. Ergebnis: true, wenn es geklappt hat. */
async function build() {
  if (S.busy) return false;
  const p = JSON.parse(JSON.stringify(S.params));
  S.busy = true;
  S.abort = new AbortController();
  const title = '3D-Vorschau wird berechnet';
  busy(title, 'Kartendaten werden geladen …', 0.02, cancel);
  try {
    const res = await buildMap(S, p, {
      signal: S.abort.signal,
      busy: (t, f) => busy(title, t, f),
      // Hinweise zu Laserscan und Höhendaten sind für den Druckservice, nicht für die Kundschaft
      toast: (t, ms) => { if (/Ausschnitt ist/.test(t)) toast(t, ms); },
    });
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: p.filaments.map((f) => f.color) });
    S.builtKey = keyOf(p);
    $('#veraltet').hidden = true;
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.error(e);
      toast(/Kartendaten konnten nicht geladen werden/.test(e.message)
        ? 'Die Kartendaten sind gerade nicht erreichbar. Bitte versuchen Sie es in ein paar Minuten noch einmal.'
        : `Die Vorschau ließ sich nicht berechnen (${e.message}).`, 9000, true);
    }
    return false;
  } finally {
    S.busy = false;
    busy(null);
  }
}

function cancel() {
  if (S.abort) S.abort.abort();
  if (S.worker) { S.worker.terminate(); S.worker = null; S.built = null; }
  S.busy = false;
  busy(null);
}

// ------------------------------------------------------------------ Auftrag abschicken
function summary(p) {
  const plan = planGeometry(p);
  const stand = p.mount.feet ? (p.shape === 'circle' ? 'mit Ständer zum Hinstellen' : 'mit Standfüßen zum Hinstellen') : 'zum Aufhängen (Schlüssellöcher)';
  const text = [p.text.top && `oben „${p.text.top}“`, p.text.bottom && `unten „${p.text.bottom}“`].filter(Boolean).join(', ');
  const font = (FONTS.find((f) => f[0] === p.text.font) || FONTS[0])[1];
  const m = p.marker;
  return [
    ['Produkt', '3D-Stadtkarte'],
    ['Ort', `${p.name || 'ohne Namen'} (${p.center.lat.toFixed(5)}, ${p.center.lon.toFixed(5)})`],
    ['Ausschnitt', `${fmtKm(p.groundWidth)} breit, Maßstab 1:${fmtNum(plan.ratio)}`],
    ['Form und Größe', `${SHAPES[p.shape]}, ${sizeLabel(p.shape, p.width)}`],
    ['Halterung', stand],
    ['Beschriftung', text ? `${text} (${font})` : 'ohne'],
    ['Farben', `${LOOKS[S.look][0]} (${LOOKS[S.look][1]})`],
    ['Markierung', m.enabled ? `${MARKS[m.kind] || m.kind}${m.lat != null ? ` bei ${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}` : ' in der Kartenmitte'}` : 'keine'],
  ];
}

async function submit() {
  if (S.busy) return;
  if (stale() && !(await build())) return;
  S.busy = true;
  const title = 'Auftrag wird abgeschickt';
  try {
    busy(title, 'Druckdatei wird erstellt …', 0.1, null);
    const mf = await make3mfBytes(S, preview, (t, f) => busy(title, t, f));
    busy(title, 'Vorschaubild …', 0.8);
    const png = await preview.snapshot('product', 1200, 900, null, 'persp', 0xe7edf1);
    const p = S.builtParams;
    const nummer = orderNumber('SK');
    const info = orderInfo(nummer, '3D-Stadtkarte', $('#wunsch').value, summary(p));
    busy(title, 'Auftragspaket packen …', 0.92);
    const json = orderJson(S, p, true, info);
    const credits = ['Kartendaten © OpenStreetMap-Mitwirkende, verfügbar unter der Open Database License (ODbL), openstreetmap.org/copyright', ...((S.built.meta && S.built.meta.credits) || [])];
    const pkg = packOrder(info, { mf, mfName: `${nummer}_Stadtkarte_${fileSafe(p.name) || 'Karte'}.3mf`, json, png, credits });
    download(pkg.bytes, pkg.name);
    busy(null);
    showDone(info, png, pkg.name);
  } catch (e) {
    console.error(e);
    toast(`Der Auftrag ließ sich nicht abschicken (${e.message || e}).`, 9000, true);
  } finally {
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

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && s.params) {
      S.params = withDefaults(s.params);
      if (SIZES.some((x) => x[0] === s.size)) S.size = s.size;
      if (LOOKS[s.look]) S.look = s.look;
    }
  } catch (e) { /* Standardwerte */ }
  const p = S.params;
  // Was die Kundenversion nicht anbietet, bleibt auf den Standardwerten
  p.rotation = 0;
  p.frame = { ...DEFAULTS.frame, mode: 'integrated' };
  p.mount = { ...DEFAULTS.mount, keyholes: true, feet: !!p.mount.feet };
  p.laser = { enabled: true };
  if (!['heart', 'star', 'dot'].includes(p.marker.kind)) p.marker.kind = 'heart';
  if (!FONTS.some((f) => f[0] === p.text.font)) p.text.font = 'fira-xb';
  if (!SHAPES[p.shape]) p.shape = 'square';
  applySize();
  applyLook();
}

function init() {
  restore();
  sucher = new Sucher($('#pane-karte'), { onChange: onSection, onMarker });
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
  $('#formen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.shape = b.dataset.v; applySize(); checkMarker(); changed();
  });
  $('#groessen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.size = b.dataset.v; applySize(); changed();
  });
  $('#halt').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.mount.feet = b.dataset.v === 'stehen'; changed();
  });
  $('#t-oben').addEventListener('input', (e) => { S.params.text.top = e.target.value; changed(); });
  $('#t-unten').addEventListener('input', (e) => { S.params.text.bottom = e.target.value; changed(); });
  $('#btn-koord').addEventListener('click', () => {
    const p = S.params, m = p.marker;
    const lat = m.enabled && m.lat != null ? m.lat : p.center.lat, lon = m.enabled && m.lon != null ? m.lon : p.center.lon;
    p.text.bottom = fmtCoord(lat, lon);
    $('#t-unten').value = p.text.bottom;
    changed();
  });
  $('#schriften').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.params.text.font = b.dataset.v; changed();
  });
  $('#farben').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.look = b.dataset.v; applyLook(); changed();
    if (S.built) preview.recolor(S.params.filaments.map((f) => f.color), true);
  });
  $('#markierung').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    const m = S.params.marker;
    if (!b.dataset.v) m.enabled = false;
    else { m.enabled = true; m.kind = b.dataset.v; }
    changed();
  });
  for (const b of $$('.umschalter button')) b.addEventListener('click', () => (b.dataset.ansicht === '3d' ? openPreview() : showView('karte')));
  $('#btn-neu').addEventListener('click', () => build());
  $('#btn-senden').addEventListener('click', submit);
  bindWishCounter($('#wunsch'), $('#wunsch-n'));
  window.__kunde = { S, build, submit, showView, sucher: () => sucher, preview: () => preview, pick };
}

document.addEventListener('DOMContentLoaded', init);
