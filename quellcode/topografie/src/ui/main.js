// main.js – Oberfläche der Topografie (interne Fassung). Aufbau und Aussehen wie die Stadtkarte.
import { zipSync, strToU8 } from 'fflate';
import { DEFAULTS, withDefaults, planGeometry, applyPalette, isMulti, hasSmallParts, onMap, spots, fmtCoord, fmtInt, fmtSpan, fmtFactor, fmtHeights, fmtKm, VERSION, OSM_MAX_M, LAKES_MAX_M, GROUND_MIN, GROUND_MAX } from '../core/proj.js';
import { cleanFields, tileable, MAX_FIELDS } from '../core/felder.js';
import { OVERPASS_SERVERS } from '../core/data.js';
import { reliefText, reliefWhy, zoneText, modelLines, insertLines, smallLines, mapSwaps, fieldsText, screwText } from '../core/texte.js';
import { LOOK } from '../core/zonen.js';
import { LOOK_WAVES } from '../core/wellen.js';
import { printLines, PRINT_PROCESS_LABEL } from '../../../stadtkarte/src/core/druck.js';
import { TopoPreview, zonesNow, bindDock } from './vorschau.js';
import { MapView } from './mapview.js';
import {
  fmtNum, parseCoords, searchPlaces, needsNarrow, narrowHit, widthForBbox, niceWidth, readGpx, fitToTrack, centerOn, addField, removeField, looseText, wantsOfficial, officialFor, officialLabels, buildTopo, landmasses, modelReady, dropBuilt,
  make3mfBytes, makeStlZip, download, fileSafe, orderJson as packOrder, applyOrder, fitTest,
} from './engine.js';
import { PRESETS, AUTO, SLOT_ROWS, KINDS } from './vorlagen.js';
import { readOrderFile, bindOrderButton, pickupHandover, showCustomerBox, openInTool, bindOrderDrop } from '../../../gemeinsam/auftragsdatei.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
const S = {
  params: withDefaults({}),
  dem: null, demKey: null, demCellM: 0, // Höhendaten (engine.js, ensureDem)
  water: null, waterNote: null, // Gewässer { source, bbox, sea, lakes, rivers … }
  track: null, // Strecke aus einer GPX-Datei (gpx.js)
  lands: null, // Landmassen auf der Karte { comps, mainId }
  search: null,
  worker: null,
  built: null,
  live: null, // Raster des gezeigten Modells für die Sofortvorschau von Fels und Schnee (vorschau.js)
  builtWorker: null, // Rechenprozess, der das letzte Modell hält (nur dann lässt es sich exportieren)
  adding: false, // Karten anfügen: Die Karte zeigt ein + auf jedem freien Platz
  busy: false,
  abort: null,
  auftrag: null, // Angaben eines Kundenauftrags (Nummer, Eingang, Wunsch) – bleiben beim Speichern erhalten
};

function getPath(o, path) {
  return path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
}
function setPath(o, path, v) {
  const ks = path.split('.');
  let a = o;
  for (let i = 0; i < ks.length - 1 && a != null; i++) a = a[ks[i]];
  if (a != null) a[ks[ks.length - 1]] = v; // (eine Filamentzeile, die es nicht mehr gibt, wird übergangen)
}

// Kartenbreite: Regler logarithmisch von 1 km bis 6.000 km
const KM_MIN = GROUND_MIN / 1000, KM_MAX = GROUND_MAX / 1000;
const kmToRange = (km) => Math.round((Math.log(Math.max(KM_MIN, km) / KM_MIN) / Math.log(KM_MAX / KM_MIN)) * 1000);
const rangeToKm = (v) => niceWidth(KM_MIN * (KM_MAX / KM_MIN) ** (v / 1000) * 1000) / 1000;
const kmText = (m) => { const km = m / 1000; return km < 10 ? String(Math.round(km * 10) / 10) : String(Math.round(km)); };

// ---------------------------------------------------------------------------
// Formular <-> Parameter
// ---------------------------------------------------------------------------
function writeForm() {
  const p = S.params;
  for (const el of $$('[data-p]')) {
    const v = getPath(p, el.dataset.p);
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v == null ? '' : String(v);
  }
  $('#gw-km').value = kmText(p.groundWidth);
  $('#gw-range').value = kmToRange(p.groundWidth / 1000);
  $('#rivers-all').checked = p.water.rivers === 'colorAll';
  $('#waves-on').checked = wavesOn(p);
  for (const b of $$('#shape-seg button')) b.classList.toggle('on', b.dataset.shape === p.shape);
  syncSegs();
  renderColors();
  updateVisibility();
}

/** Umschalter-Gruppen [data-seg] spiegeln den Wert ihres versteckten Feldes. */
function syncSegs() {
  for (const g of $$('[data-seg]')) {
    let v = String(getPath(S.params, g.dataset.seg));
    if (g.dataset.seg === 'water.rivers' && v === 'colorAll') v = 'color';
    for (const b of g.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === v);
  }
}

function readForm() {
  const p = S.params;
  for (const el of $$('[data-p]')) {
    const path = el.dataset.p;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') { v = parseFloat(String(el.value).replace(',', '.')); if (!Number.isFinite(v)) v = getPath(DEFAULTS, path); }
    else if (el.dataset.bool != null) v = el.value === 'true';
    else if (el.dataset.num != null) v = parseInt(el.value, 10) || 0;
    else v = el.value;
    if (el.type === 'number') {
      const mn = parseFloat(el.min), mx = parseFloat(el.max);
      if (Number.isFinite(mn)) v = Math.max(mn, v);
      if (Number.isFinite(mx)) v = Math.min(mx, v);
    }
    setPath(p, path, v);
  }
  // Flüsse: der Schalter „bis zur Quelle farbig“ gehört zu „Farbig“
  if (p.water.rivers === 'color' && $('#rivers-all').checked) p.water.rivers = 'colorAll';
  const km = parseFloat(String($('#gw-km').value).replace(',', '.'));
  if (Number.isFinite(km)) p.groundWidth = Math.min(GROUND_MAX, Math.max(GROUND_MIN, km * 1000));
  // Farben: Standard folgt den Einstellungen (Fels an/aus, Strecke rot)
  applyPalette(p);
  return p;
}

/** Wellen? Ohne eigene Wahl (null) ja, nur ein Auftrag von früher behält sein glattes Wasser. */
const wavesOn = (p) => p.water.waves === true || (p.water.waves == null && !(S.dem && !(S.dem.look >= LOOK_WAVES)));

const pct = (v) => (v > 0 ? `+${v} %` : v < 0 ? `−${Math.abs(v)} %` : 'Automatik');

function updateVisibility() {
  const p = S.params;
  const gpxOn = !!(S.track && p.gpx.enabled);
  for (const el of $$('.frame-on')) el.classList.toggle('hidden', !p.frame.enabled);
  for (const el of $$('.frame-off')) el.classList.toggle('hidden', p.frame.enabled);
  for (const el of $$('.fields-on')) el.classList.toggle('hidden', !isMulti(p));
  for (const el of $$('.small-on')) el.classList.toggle('hidden', !hasSmallParts(p));
  $('[data-p="frame.enabled"]').disabled = isMulti(p);
  fieldsInfo();
  for (const el of $$('.only-rect')) el.classList.toggle('hidden', p.shape !== 'rect');
  for (const el of $$('.not-circle')) el.classList.toggle('hidden', p.shape === 'circle');
  const old = oldLook();
  for (const el of $$('.zones-on')) el.classList.toggle('hidden', !(p.zones.rock || p.zones.snow) || (old ? el.classList.contains('zonen-neu') : el.classList.contains('zonen-alt')));
  for (const el of $$('.snow-on')) el.classList.toggle('hidden', !p.zones.snow);
  for (const el of $$('.rock-on')) el.classList.toggle('hidden', !p.zones.rock);
  for (const el of $$('.only-insert')) el.classList.toggle('hidden', p.gpx.style !== 'insert');
  for (const el of $$('.not-insert')) el.classList.toggle('hidden', p.gpx.style === 'insert');
  for (const el of $$('.gpx-on')) el.classList.toggle('hidden', !gpxOn);
  for (const el of $$('.osm-only')) el.classList.toggle('hidden', p.groundWidth > OSM_MAX_M);
  for (const el of $$('.manual-on')) el.classList.toggle('hidden', p.palette !== 'manual');
  $('#adjust-out').textContent = p.relief.factor > 0 ? `fest ${fmtFactor(p.relief.factor)}` : pct(p.relief.adjust);
  $('[data-p="relief.adjust"]').disabled = p.relief.factor > 0;
  $('#shift-out').textContent = pct(p.zones.shift);
  zoneControls();
  $('[data-hint="water.rivers"]').textContent = {
    color: 'Blau von der Mündung bis nahe an die Quelle, so weit es sich lohnt – jede Schicht weiter oben kostet einen Farbwechsel.',
    colorAll: 'Blau bis zur Quelle – am Hang ein Farbwechsel je Schicht.',
    carve: 'Als Rinne in Landfarbe, ohne Farbwechsel.',
    off: 'Flüsse werden nicht gezeichnet.',
  }[p.water.rivers] || '';
  $('[data-hint="gpx.style"]').textContent = {
    insert: 'Im Relief bleibt eine Nut bis auf den Sockel frei. Die Strecke wird als roter Streifen einzeln gedruckt und von oben eingesteckt. Das kostet keinen Farbwechsel, und der Fels bleibt grau.',
    color: 'Rot und erhaben aufgedruckt. Rot nimmt den Platz von Grau: Das Felsband entfällt (höchstens vier Farben). Am Hang ein Farbwechsel je Schicht.',
    relief: 'Erhaben in Landfarbe – ohne zusätzlichen Farbwechsel.',
    carve: 'Als Rinne im Gelände – ohne zusätzlichen Farbwechsel.',
  }[p.gpx.style] || '';
  const mh = [];
  if (p.mount.keyholes) mh.push(`Schlüssellöcher: Der Rahmen wird 7 mm dick${planGeometry(p).frameW > p.frame.width ? ` und ${fmtNum(planGeometry(p).frameW)} mm breit` : ''}, der Sockel wächst mit.`);
  if (p.mount.feet && p.shape !== 'circle') mh.push('Standfüße: links und rechts neben den unteren Text stellen.');
  if (p.shape === 'circle') mh.push('Standfüße gibt es nur für eckige Formen.');
  $('#mount-hint').textContent = mh.join(' ');
  const src = p.groundWidth <= OSM_MAX_M ? 'Bis 60 km Kartenbreite kommen die Gewässer aus OpenStreetMap, darüber aus Natural Earth.' : `Gewässer aus Natural Earth (ab 60 km Kartenbreite): Meer, große Seen und Flüsse.${p.groundWidth <= LAKES_MAX_M ? ' Große Seen bekommen bis 120 km ihr genaues Ufer aus OpenStreetMap.' : ''}`;
  $('#water-src').textContent = src;
  for (const b of $$('#gw-chips button')) b.classList.toggle('on', Math.abs(+b.dataset.km * 1000 - p.groundWidth) < 1);
  updateSummaries();
}

/** Schritt 2 und 7: was für mehrere Karten und Karten ohne Rahmen gilt. */
function fieldsInfo() {
  const p = S.params, can = tileable(p.shape), n = p.fields.list.length;
  if (!can) S.adding = false;
  $('#btn-fields').disabled = !can;
  $('#btn-fields').textContent = S.adding ? 'Fertig' : n ? 'Karten ändern' : 'Karten anfügen';
  $('#btn-fields').classList.toggle('quiet', !S.adding);
  $('#btn-fields-one').hidden = !n;
  $('#btn-fields-done').classList.toggle('hidden', !S.adding);
  $('#mapinfo').classList.toggle('hidden', S.adding);
  const plan = n ? planGeometry(p) : null, T = plan && plan.total;
  $('#fields-info').innerHTML = !can ? 'Kreise lassen sich nicht lückenlos aneinanderlegen.'
    : [n ? `<b>${n} Karten</b>, zusammen ${fmtNum(T.w)} × ${fmtNum(T.h)} mm für ${fmtKm(T.groundW)} × ${fmtKm(T.groundH)}.` : S.adding ? '' : 'Das Relief läuft über die Fugen weiter. Jede Karte bekommt ihre eigene Druckplatte, einen Rahmen gibt es dann nicht.',
      S.adding ? (n >= MAX_FIELDS ? `Mehr als ${MAX_FIELDS} gehen nicht. × nimmt eine Karte weg.` : `Auf der Karte + antippen${n ? ', × nimmt eine Karte weg' : ''}.`) : ''].filter(Boolean).join(' ');
  $('#hanger-hint').textContent = [isMulti(p) ? 'Mehrere Karten nebeneinander gibt es nur ohne Rahmen.' : '',
    p.mount.hanger ? 'Ein kleines Teil klickt hinten in eine Tasche, daran hängt die Karte an einer Senkkopfschraube (Kopf bis 8 mm) oder einem flachen Nagel.' : 'Ohne Aufhänger bleibt die Rückseite glatt (hinlegen oder kleben).',
    hasSmallParts(p) ? 'Der Sockel wird dafür 5,6 mm dick. Die kleinen Teile liegen auf einer eigenen Platte.' : ''].filter(Boolean).join(' ');
}

const shapeName = (s) => ({ square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck' }[s] || s);

/** Kurzfassung der Einstellungen in den Kopfzeilen der Schritte. */
function updateSummaries() {
  const p = S.params;
  const set = (k, html) => { const el = $(`[data-sum="${k}"]`); if (el) el.innerHTML = html; };
  set('place', esc(`${p.name ? p.name + ', ' : ''}${fmtKm(p.groundWidth)}`));
  const d = planGeometry(p).dims;
  set('shape', esc(`${isMulti(p) ? `${p.fields.list.length} × ` : ''}${shapeName(p.shape)}, ${fmtNum(d.outerW)}${p.shape === 'rect' ? ' × ' + fmtNum(d.outerH) : ''} mm`));
  const zs = [p.zones.rock && 'Fels', p.zones.snow && 'Schnee'].filter(Boolean).join(' und ');
  set('relief', esc(`${p.relief.factor > 0 ? fmtFactor(p.relief.factor) : p.relief.adjust ? 'Relief ' + pct(p.relief.adjust) : 'Automatik'}${zs ? ', ' + zs : ''}`));
  set('water', esc([p.water.sea && 'Meer', p.water.lakes && 'Seen', p.water.rivers !== 'off' && 'Flüsse'].filter(Boolean).join(', ') || 'ohne'));
  set('gpx', esc(S.track && p.gpx.enabled ? `${p.gpx.name || 'Strecke'}${p.gpx.style === 'insert' ? ', zum Einschieben' : ''}` : 'keine'));
  const mk = { heart: 'Herz', star: 'Stern', dot: 'Punkt', pin: 'Pin' }[p.mark.shape] || '';
  set('mark', esc(p.mark.enabled ? `${mk}, ${p.mark.lat == null ? 'Kartenmitte' : 'eigener Punkt'}` : 'aus'));
  set('frame', esc(p.frame.enabled ? [[p.text.top, p.text.bottom].filter(Boolean).join(' / ') || 'ohne Text', p.mount.keyholes && 'Wand', p.mount.feet && p.shape !== 'circle' && 'Füße'].filter(Boolean).join(', ') : `ohne Rahmen${p.mount.hanger ? ', Wand' : ''}`));
  set('colors', p.filaments.map((f) => `<i class="dot" style="background:${esc(f.color)}"></i>`).join(''));
  set('back', esc(p.back.enabled ? 'mit Quellen' : 'glatt'));
  set('order', esc(S.dem ? 'Daten geladen' : 'keine Daten'));
  const mi = $('#mark-info');
  if (mi) mi.textContent = !p.mark.enabled ? '' : p.mark.lat == null ? 'Steht in der Kartenmitte und wandert mit, wenn der Ausschnitt verschoben wird.' : `Steht auf ${p.mark.lat.toFixed(5)}, ${p.mark.lon.toFixed(5)}. „Auf Kartenmitte“ setzt sie zurück.`;
}

// ---------------------------------------------------------------------------
// Fels und Schnee: Regler und Sofortvorschau (vorschau.js)
// ---------------------------------------------------------------------------
/** Auftrag von früher (Höhendaten ohne dem.look)? Er behält seine Farbgrenzen, bis man ihn umstellt. */
const oldLook = () => !!(S.dem && !(S.dem.look >= LOOK));
const zoneKey = (z) => JSON.stringify([z.rock, z.snow, z.shift, z.blend, z.rockAt, z.snowAt]);
/** Zeigt die Vorschau andere Farbgrenzen, als in der Druckdatei stecken? */
const zonesStale = () => !!(S.built && S.live && S.builtParams && zoneKey(S.params.zones) !== zoneKey(S.builtParams.zones));
const m10 = (m) => `${fmtInt(Math.round(m / 10) * 10)} m`;
const blendText = (v) => (v <= 0 ? 'gerade Linie' : v < 40 ? 'leicht' : v <= 60 ? 'natürlich' : v < 90 ? 'kräftig' : 'stark verzahnt');

/** Regler für Schnee, Fels und Übergang einstellen: Bereich ist das Gelände der gezeigten Karte. */
function zoneControls() {
  const z = S.params.zones, L = S.live, now = L && S.zNow ? S.zNow.limits : null;
  for (const [key, id] of [['snow', '#snow'], ['rock', '#rock']]) {
    const el = $(`${id}-at`), hand = z[key + 'At'], at = hand != null ? hand : now ? now[key] : null;
    el.disabled = !L;
    if (L) { el.min = String(Math.floor(L.lo / 10) * 10); el.max = String(Math.ceil(L.hi / 10) * 10); }
    if (document.activeElement !== el || hand == null) el.value = String(at != null ? at : el.max);
    $(`${id}-out`).textContent = at == null ? (L ? 'kommt hier nicht vor' : 'Automatik') : hand != null ? m10(at) : `${m10(at)} (Automatik)`;
  }
  $('#blend-out').textContent = blendText(z.blend);
  $('#zones-auto-row').classList.toggle('hidden', z.rockAt == null && z.snowAt == null && !z.shift && z.blend === DEFAULTS.zones.blend);
  if (!L) $('#zones-info').textContent = 'Nach „Modell erzeugen“ verschieben die Regler die Farben sofort in der 3D-Vorschau.';
}

let liveBusy = false, liveShown = '';
/** Farben der Vorschau an die Regler anpassen, ohne das Modell neu zu rechnen. */
function liveZones() {
  if (!S.live || !S.built || liveBusy || zoneKey(S.params.zones) === liveShown) return;
  liveBusy = true;
  setTimeout(() => {
    liveBusy = false;
    if (!S.live || !S.built) return;
    const p = S.params, key = zoneKey(p.zones), col = (slot) => (p.filaments[(p.slots[slot] || 1) - 1] || {}).color || '#cccccc';
    S.zNow = zonesNow(S.live, p.zones);
    liveShown = key;
    if (zonesStale()) preview.showZones(S.live, S.zNow, { land: col('land'), rock: col('rock'), snow: col('snow') });
    else preview.liveOff();
    zoneControls();
    zoneResult();
    if (zoneKey(S.params.zones) !== liveShown) liveZones(); // inzwischen weitergeschoben
  }, 0);
}

/** Was die Regler ergeben: Anteile und Farbwechsel. */
function zoneResult() {
  const Z = S.zNow;
  if (!Z || !S.built) return;
  const share = [Z.snow && `Schnee ${fmtNum(Z.share.snow, 0)} %`, Z.rock && `Fels ${fmtNum(Z.share.rock, 0)} %`].filter(Boolean).join(', ');
  const was = mapSwaps(S.built.report), n = Math.max(0, was + (Z.layers - ((S.built.meta.zones || {}).layers || 0)) * (S.built.meta.maps || 1));
  $('#zones-info').innerHTML = `${share ? `<b>${esc(share)}</b> der Fläche. ` : 'Auf dieser Karte liegt weder Fels noch Schnee. '}${zonesStale() ? `Etwa ${n} Farbwechsel statt ${was}, je rund 2½ Minuten.` : `${was} Farbwechsel, je rund 2½ Minuten.`}`;
  if (zonesStale()) setStatus('Farben in der Vorschau angepasst. Die Druckdatei wird beim Herunterladen damit neu gerechnet.');
}

let dock = () => {}; // Handy: Vorschau bleibt neben den Reglern stehen (vorschau.js, bindDock)

/** Vor dem Herunterladen: Stecken die gezeigten Farben auch im Modell? Sonst neu rechnen. */
async function freshModel() {
  if (zonesStale()) await generate(false);
  return modelReady(S) && !zonesStale();
}

// ---------------------------------------------------------------------------
// Farben
// ---------------------------------------------------------------------------
function renderColors() {
  const p = S.params, fils = p.filaments;
  const sel = $('#preset');
  sel.innerHTML = `<option value="${AUTO}">Standard – Weiß, Marineblau, Grau, Grün</option>`
    + Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')
    + (p.palette === 'manual' && !presetKey(p) ? '<option value="eigene">Eigene Farben</option>' : '');
  sel.value = p.palette !== 'manual' ? AUTO : presetKey(p) || 'eigene';
  $('#palette-info').textContent = p.palette !== 'manual'
    ? 'Rahmen, Sockel und Schnee weiß, Gewässer, Schrift und Markierung marineblau, Fels grau, Land grün. Die Strecke zum Einschieben ist rot (PLA Basic) und liegt auf einer eigenen Platte. So druckt auch die Kundenversion.'
    : 'Eigene Zuordnung – jede Farbe aus unserer Palette (Bambu PLA Matte), höchstens vier auf der Karte.';
  const box = $('#fil-rows');
  box.innerHTML = '';
  fils.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'filrow';
    row.innerHTML = `<span class="num">${i + 1}</span><input type="color" data-p="filaments.${i}.color" aria-label="Farbe ${i + 1}"><input type="text" data-p="filaments.${i}.label" aria-label="Name ${i + 1}"><select data-p="filaments.${i}.kind" aria-label="Material ${i + 1}">${KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;
    box.appendChild(row);
    row.querySelector('[type=color]').value = f.color;
    row.querySelector('[type=text]').value = f.label;
    row.querySelector('select').value = f.kind || 'PLA';
  });
  const g = $('#slot-grid');
  g.innerHTML = SLOT_ROWS.filter(([, , when]) => !when || when(p)).map(([k, label]) => {
    const opts = fils.map((f, i) => `<option value="${i + 1}">${i + 1}: ${esc(f.label)}</option>`).join('');
    const cur = Math.min(p.slots[k] || 1, fils.length);
    const col = (fils[cur - 1] || {}).color || '#ccc';
    return `<span data-slot="${k}"><i class="dot" style="background:${esc(col)}"></i><span class="t">${label}</span></span><select data-p="slots.${k}" data-num aria-label="Farbe für ${label}">${opts}</select>`;
  }).join('');
  for (const el of g.querySelectorAll('select')) el.value = String(Math.min(getPath(p, el.dataset.p) || 1, fils.length));
  $('#fil-rows').parentElement.classList.toggle('auto', p.palette !== 'manual');
}

function presetKey(p) {
  // Jadeweiß für Klammern und Aufhänger kommt von selbst dazu (proj.js) und zählt hier nicht
  const sig = (fl, sl) => JSON.stringify([fl.filter((f) => f.label !== 'Jadeweiß').map((f) => [f.color.toUpperCase(), f.kind]), Object.keys(sl).filter((k) => k !== 'clip').sort().map((k) => [k, sl[k]])]);
  const cur = sig(p.filaments, p.slots);
  return Object.keys(PRESETS).find((k) => sig(PRESETS[k].filaments, { ...p.slots, ...PRESETS[k].slots }) === cur) || null;
}

function applyPreset(key) {
  const p = S.params;
  if (key === AUTO) { p.palette = 'auto'; applyPalette(p); }
  else if (PRESETS[key]) {
    p.palette = 'manual';
    p.filaments = PRESETS[key].filaments.map((f) => ({ ...f }));
    p.slots = { ...p.slots, ...PRESETS[key].slots };
  } else return;
  writeForm();
  paramsChanged(true, true);
}

// ---------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------
let mapView, preview;

/** Freie Plätze für weitere Karten, solange „Karten anfügen“ läuft. */
const freeNow = () => (S.adding ? spots(planGeometry({ ...S.params, frame: { ...S.params.frame, enabled: false } })) : null);
const fitMap = (plan, jump = false) => mapView.fitTo(plan, jump, freeNow());

/** Eine Karte kam dazu oder fiel weg. */
function fieldsChanged() {
  applyPalette(S.params);
  writeForm();
  fitMap(refreshSelection());
  paramsChanged(true, true);
}

function refreshSelection() {
  const p = S.params;
  const plan = planGeometry(p);
  mapView.setSelection(plan, p, freeNow());
  const d = plan.dims;
  $('#scale-info').innerHTML = `Maßstab <b>1:${fmtInt(plan.ratio)}</b> – 1 mm im Modell sind ${1 / plan.scale < 1000 ? fmtNum(1 / plan.scale) + ' m' : fmtNum(1 / plan.scale / 1000, 1) + ' km'}. Gelände ${fmtNum(d.innerW)} × ${fmtNum(d.innerH)} mm für ${fmtKm(plan.groundW)} × ${fmtKm(plan.groundH)}.`;
  const have = S.dem && S.dem.bbox && S.dem.bbox[0] <= plan.bbox[0] && S.dem.bbox[1] <= plan.bbox[1] && S.dem.bbox[2] >= plan.bbox[2] && S.dem.bbox[3] >= plan.bbox[3];
  $('#mapinfo').innerHTML = `<b>${esc(p.name || 'Topografie')}</b> · ${isMulti(p) ? `${plan.tiles.length} × ` : ''}${esc(shapeName(p.shape))} ${fmtNum(d.outerW)} × ${fmtNum(d.outerH)} mm<br>Maßstab 1:${fmtInt(plan.ratio)} · Mitte ${p.center.lat.toFixed(4)}, ${p.center.lon.toFixed(4)}<br>${have ? 'Höhendaten für diesen Ausschnitt sind geladen.' : 'Höhendaten und Gewässer werden beim Erzeugen geladen.'}`;
  showHeightSource(p, plan);
  return plan;
}

let probeTimer = null, probed = '';
/** Schritt 3: Woher kommen die Höhen? In Ländern ohne eigenen Dienst zeigt es erst eine kurze Anfrage (engine.js). */
function showHeightSource(p, plan) {
  const key = [p.relief.official, p.groundWidth, ...plan.bbox].join();
  if (key === probed) return; // gleicher Ausschnitt: Die Anzeige stimmt noch
  probed = key;
  clearTimeout(probeTimer);
  const show = (t) => { $('#official-info').textContent = t; };
  if (!p.relief.official) { show('Aus: Höhen aus den freien Terrain Tiles (EU-DEM, SRTM u. a.).'); return; }
  if (!wantsOfficial(p, plan)) { show(`Bei ${fmtKm(p.groundWidth)} Kartenbreite reichen die freien Höhendaten (Terrain Tiles) – amtliche Laserscan-Höhen gibt es bis 25 km.`); return; }
  const list = (labels) => `Für diesen Ausschnitt: ${labels.join(' · ')}.`;
  const direct = officialFor(p, plan).map((s) => s.label);
  show(direct.length ? list(direct) : 'Prüfe Geländemodelle …');
  probeTimer = setTimeout(async () => {
    let labels = direct, ok = true;
    try { labels = await officialLabels(p, plan); } catch (e) { ok = false; }
    if (key !== probed) return; // inzwischen gilt ein anderer Ausschnitt
    if (!ok) probed = ''; // bei der nächsten Änderung noch einmal fragen
    show(labels.length ? list(labels) : ok ? 'Für diesen Ort gibt es keine amtlichen Laserscan-Höhen – es bleiben die freien Terrain Tiles.'
      : 'Die Geländemodelle für diesen Ort lassen sich gerade nicht abfragen. Ohne sie bleiben die freien Terrain Tiles.');
  }, 700);
}

let saveTimer = null;
// commit: eine Eingabe ist abgeschlossen (nicht bei jedem Tastendruck) – erst dann wird die Markierung geprüft
function paramsChanged(rebuildHint = true, commit = false) {
  const before = S.params.filaments.map((f) => f.color).join() + JSON.stringify(S.params.slots);
  readForm();
  if (S.params.filaments.map((f) => f.color).join() + JSON.stringify(S.params.slots) !== before) renderColors();
  updateVisibility();
  const plan = refreshSelection();
  if (commit) { checkMark(plan); checkLands(); }
  renderSlotDots();
  if (S.built && rebuildHint) setStatus('Einstellungen geändert – „Modell erzeugen“ aktualisiert die Vorschau.');
  liveZones();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem('topografie.params', JSON.stringify(S.params)); } catch (e) { /* ohne Speicher weiter */ }
  }, 400);
}

function renderSlotDots() {
  const fils = S.params.filaments;
  for (const sel of $$('#slot-grid select')) {
    const dot = sel.previousElementSibling.querySelector('.dot');
    const f = fils[(parseInt(sel.value, 10) || 1) - 1];
    if (dot && f) dot.style.background = f.color;
  }
}

/** Liegt die Markierung (eigener Punkt) noch im Ausschnitt? Sonst zurück in die Mitte. */
function markInside(plan, m) {
  if (m.lat == null || m.lon == null) return true;
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  return onMap(plan, x, y, (m.size || 10) / 2 + 0.8);
}

function checkMark(plan) {
  const m = S.params.mark;
  if (!m.enabled || markInside(plan, m)) return;
  m.lat = null;
  m.lon = null;
  refreshSelection();
  updateSummaries();
  toast('Die Markierung lag außerhalb des Ausschnitts und steht jetzt in der Kartenmitte.', 5000);
}

// ---------------------------------------------------------------------------
// Suche (Nominatim, ersatzweise Photon) und Koordinaten-Eingabe
// ---------------------------------------------------------------------------
async function doSearch() {
  const q = $('#q').value.trim();
  if (!q) return;
  const ul = $('#results');
  const c = parseCoords(q);
  if (c) {
    pickResult({ lat: c.lat, lon: c.lon, name: `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`, short: '', bbox: null });
    ul.innerHTML = '';
    return;
  }
  ul.innerHTML = '<li>Suche …</li>';
  let items = [];
  try {
    items = await searchPlaces(q);
  } catch (e) {
    ul.innerHTML = `<li>Suche nicht erreichbar (${esc(e.message)}). Koordinaten eingeben, z. B. „47.42, 10.99“.</li>`;
    return;
  }
  if (!items.length) { ul.innerHTML = '<li>Nichts gefunden.</li>'; return; }
  ul.innerHTML = items.map((it, i) => `<li data-i="${i}">${esc(it.name.split(',').slice(0, 2).join(','))}<small>${esc(it.name.split(',').slice(2).join(',').trim())}</small></li>`).join('');
  ul.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => {
    ul.querySelectorAll('li').forEach((x) => x.classList.remove('on'));
    li.classList.add('on');
    pickResult(items[+li.dataset.i]);
  }));
}

/** Suchtreffer übernehmen: Mitte, Name und Überschrift (bis sie von Hand geändert wurden), Breite aus dem Umriss. */
function pickResult(it) {
  const p = S.params;
  S.search = it;
  if (needsNarrow(it)) {
    // Land mit Überseegebieten: erst nach dem Hauptland sehen (ein neuer Treffer geht vor)
    setStatus('Umriss laden …');
    narrowHit(it).then((m) => { if (S.search !== it) return; setStatus(''); pickResult({ ...m, osm: null }); });
    return;
  }
  p.mark.lat = null; p.mark.lon = null;
  p.zones.rockAt = null; p.zones.snowAt = null; // Höhen von Hand gelten nur für die bisherige Gegend
  p.land = { drop: [], keepOnly: null, keep: [], keepWhole: true };
  closeLands();
  if (it.short) {
    if (!p.nameManual) p.name = it.short;
    if (!p.text.topManual) p.text.top = it.short.toUpperCase();
  }
  const w = widthForBbox(p, it.bbox);
  if (w) p.groundWidth = w;
  centerOn(p, it);
  writeForm();
  fitMap(refreshSelection());
  paramsChanged(true, true);
}

// ---------------------------------------------------------------------------
// Landmassen ausblenden (Inseln, fremde Küsten)
// ---------------------------------------------------------------------------
const areaKey = () => { const p = S.params; return [Math.round(p.groundWidth), p.shape, p.width, p.height, p.water.sea, p.center.lat, p.center.lon, p.fields.list.join(';')].join('|'); };

function landInfo(text) {
  const l = S.params.land;
  const n = (l.drop || []).length, k = (l.keep || []).length;
  const st = l.keepOnly ? `Nur die Landmasse in der Mitte und alle Inseln, die ganz auf der Karte liegen, bleiben${k ? ` (dazu ${k} weitere)` : ''}${n ? `; ${n} davon ausgeblendet` : ''}. Was der Kartenrand anschneidet, wird Meer.`
    : n ? `${n} Landmasse${n > 1 ? 'n' : ''} ausgeblendet (wird zu Meer).` : '';
  $('#land-info').textContent = text || [st, S.lands ? 'Antippen blendet eine Landmasse aus – sie wird zu Meer. Nochmal antippen holt sie zurück.' : 'Für Inseln und Küsten: fremdes Festland oder Nachbarinseln weglassen.'].filter(Boolean).join(' ');
  $('#btn-land-all').hidden = !(l.keepOnly || n);
}

function closeLands(note) {
  S.lands = null;
  if (mapView) mapView.setLands(null);
  $('#btn-land').textContent = 'Landmassen zeigen';
  landInfo(note);
}

/** Ausschnitt verändert: Die gezeigten Landmassen passen nicht mehr. */
function checkLands() {
  if (S.lands && S.lands.key !== areaKey()) closeLands();
}

/** Auswahl aus dem Kartenzustand ableiten: Was vom Normalfall abweicht, wird als Punkt gemerkt. */
function landFromState() {
  const L0 = S.lands, l = S.params.land;
  const main = L0.comps.find((c) => c.id === L0.mainId);
  if (l.keepOnly && main && !main.dropped) {
    // Normalfall: ganz auf der Karte = bleibt, angeschnitten = weg
    l.keep = L0.comps.filter((c) => c.id !== L0.mainId && !c.dropped && !c.whole).map((c) => c.seed);
    l.drop = L0.comps.filter((c) => c.id !== L0.mainId && c.dropped && c.whole).map((c) => c.seed);
  } else {
    l.keepOnly = null; l.keep = [];
    l.drop = L0.comps.filter((c) => c.dropped).map((c) => c.seed);
  }
}

async function showLands() {
  if (S.busy) return;
  const p = readForm();
  if (!p.water.sea) { landInfo('Das Meer ist ausgeschaltet (Schritt Gewässer) – ohne Meer ist alles eine Landmasse.'); return; }
  S.busy = true;
  S.abort = new AbortController();
  try {
    const r = await landmasses(S, p, { signal: S.abort.signal, busy, server: $('#server-select').value });
    S.lands = { comps: r.comps, mainId: r.keepComp >= 0 ? r.keepComp : r.centerComp, key: areaKey() };
    $('#btn-land').textContent = 'Anzeige schließen';
    showTab('map');
    mapView.setLands(S.lands.comps);
    landInfo(r.comps.length <= 1 ? 'Im Ausschnitt gibt es nur eine Landmasse.' : null);
  } catch (e) {
    if (e.name !== 'AbortError') toast(e.message || String(e), 8000);
  } finally {
    S.busy = false;
    S.abort = null;
    busy(null);
  }
}

// ---------------------------------------------------------------------------
// Strecke (GPX)
// ---------------------------------------------------------------------------
function gpxInfo() {
  const p = S.params;
  $('#gpx-info').textContent = S.track && p.gpx.enabled
    ? `${p.gpx.name || 'Strecke'}: ${fmtNum(S.track.points)} Punkte${S.track.hasEle ? ', mit Höhen' : ''}${S.track.hasTime ? ' und Zeiten' : ''}. Die Datei bleibt im Browser.`
    : 'Wanderung, Radtour oder Skitour als GPX-Datei – die Datei bleibt im Browser.';
  mapView.setTrack(S.track && p.gpx.enabled ? S.track : null);
}

async function loadGpx(file) {
  try {
    S.track = await readGpx(file, S.params);
    fitToTrack(S.params, S.track);
    S.params.zones.rockAt = null; S.params.zones.snowAt = null;
    applyPalette(S.params);
    writeForm();
    gpxInfo();
    fitMap(refreshSelection());
    paramsChanged(true, true);
  } catch (e) {
    toast('GPX-Datei nicht lesbar: ' + e.message, 7000);
  }
}

function removeGpx() {
  S.track = null;
  S.params.gpx.enabled = false;
  applyPalette(S.params);
  writeForm();
  gpxInfo();
  paramsChanged(true, true);
}

// ---------------------------------------------------------------------------
// Datenstand
// ---------------------------------------------------------------------------
function dataInfo() {
  const out = [];
  if (S.dem) out.push(`Höhen: ${S.dem.label || (S.dem.kind === 'tiles' ? `Terrain Tiles, Zoomstufe ${S.dem.z}` : 'geladen')}.`);
  if (S.water && S.water.source) {
    const srv = OVERPASS_SERVERS.find((s) => s.url === S.water.server);
    out.push(S.water.source === 'osm' ? `Gewässer: OpenStreetMap (${srv ? srv.name.replace(/ \(Standard\)$/, '') : 'Overpass'}), ${fmtNum(S.water.lakes.length)} Seen, ${fmtNum(S.water.rivers.length)} ${S.water.rivers.some((r) => r.u) ? 'Flüsse und Kanäle' : 'Flussabschnitte'}.` : `Gewässer: Natural Earth${S.water.lakesFrom ? ', große Seen aus OpenStreetMap' : ''}, ${fmtNum(S.water.lakes.length)} Seen, ${fmtNum(S.water.rivers.length)} Flüsse.`);
  }
  if (S.waterNote) out.push(`Gewässer fehlen (${S.waterNote}).`);
  $('#data-info').textContent = out.join(' ') || 'Noch keine Daten geladen.';
  updateSummaries();
}

// ---------------------------------------------------------------------------
// Modell erzeugen
// ---------------------------------------------------------------------------
async function generate(forceFetch = false) {
  if (S.busy) return;
  const p = readForm();
  S.busy = true;
  S.abort = new AbortController();
  $('#btn-build').disabled = true;
  try {
    if (forceFetch) { S.dem = null; S.water = null; }
    S.live = null; S.zNow = null; liveShown = '';
    const res = await buildTopo(S, p, { signal: S.abort.signal, busy, toast, onData: dataInfo, server: $('#server-select').value });
    dataInfo();
    const bp = S.builtParams;
    // gleicher Ausschnitt, gleiche Form: Blickrichtung behalten
    const view = JSON.stringify([bp.center, bp.groundWidth, bp.shape, bp.width, bp.height, bp.mount, bp.fields]);
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: bp.filaments.map((f) => f.color) }, view === S.viewKey);
    S.viewKey = view;
    S.live = res.live || null;
    res.live = null;
    $('#preview-empty').classList.add('hidden');
    renderLegend();
    renderReport(res);
    resultInfo(res);
    syncDownloads();
    showTab('preview');
    const n = res.report.issues.length, wn = res.warnings.length;
    setStatus(`Modell fertig in ${fmtNum(res.meta.ms / 1000, 1)} s · ${reliefText(res.meta)} · ${mapSwaps(res.report)} Farbwechsel · ${n ? n + ' Fehler' : 'Prüfung ohne Fehler'}${wn ? ' · ' + wn + (wn === 1 ? ' Hinweis' : ' Hinweise') : ''}`);
    if (n) toast('Die Prüfung meldet Fehler – siehe Prüfbericht.', 6000);
    else if (wn) toast(`Hinweis: ${res.warnings[0]}${wn > 1 ? ` (${wn - 1} weitere im Prüfbericht)` : ''}`, 9000);
  } catch (e) {
    if (e.name === 'AbortError') setStatus(abortText());
    else { console.error(e); toast(e.message || String(e), 8000); setStatus('Fehler: ' + (e.message || e)); }
  } finally {
    S.busy = false;
    $('#btn-build').disabled = false;
    syncDownloads();
    busy(null);
  }
}

/** Was die Automatik ergeben hat, unter den beiden Reglern zeigen. */
function resultInfo(res) {
  const m = res.meta, bp = S.builtParams;
  $('#relief-info').innerHTML = `<b>${esc(reliefText(m))}.</b> ${esc(reliefWhy(m))}`;
  const z = m.zones || {};
  if (oldLook()) {
    const share = [z.rock && `Fels ${fmtNum(z.rock.share, 1)} %`, z.snow && `Schnee ${fmtNum(z.snow.share, 1)} %`].filter(Boolean).join(', ');
    $('#zones-info-alt').innerHTML = `<b>${esc(zoneText(m, bp))}.</b>${share ? ` Anteil der Landfläche: ${esc(share)}.` : ''}`;
  } else if (S.live) liveZones();
  else $('#zones-info').textContent = `${zoneText(m, bp)}.`;
  updateVisibility();
  dock();
}

/** Downloads nur anbieten, wenn das Modell noch im Speicher des Rechenprozesses ist. */
function syncDownloads() {
  const ok = modelReady(S);
  for (const b of $$('#downloads button')) b.disabled = !ok;
}

function abortText() {
  return modelReady(S) ? 'Abgebrochen – das vorige Modell bleibt.' : 'Abgebrochen. „Modell erzeugen“ rechnet die Karte neu.';
}

/** Modell, Vorschau, Prüfbericht und Downloads verwerfen (z. B. nach dem Öffnen eines anderen Auftrags). */
function dropModel() {
  if (S.worker) { S.worker.terminate(); S.worker = null; }
  dropBuilt(S);
  S.live = null; S.zNow = null; S.viewKey = null; liveShown = '';
  dock();
  preview.setData(null);
  $('#preview-empty').classList.remove('hidden');
  $('#legend').innerHTML = '';
  $('#report').innerHTML = '<p class="hint">Noch kein Modell erzeugt.</p>';
  syncDownloads();
}

function renderLegend() {
  const p = S.builtParams || S.params;
  const used = new Map(), group = S.built.meta.maps > 1; // mehrere Karten: jede Karte hat ihre eigenen Teile, jeder Name einmal
  for (const pl of S.built.plates) for (const o of pl.objects) for (const q of o.parts) {
    if (!used.has(q.slot)) used.set(q.slot, new Set());
    for (const n of group ? q.name.split(' + ') : [q.name]) used.get(q.slot).add(n);
  }
  $('#legend').innerHTML = [...used.entries()].sort((a, b) => a[0] - b[0]).map(([slot, names]) => {
    const f = p.filaments[slot - 1] || {};
    return `<div><i class="dot" style="background:${esc(f.color || '#ccc')}"></i><b>${slot}</b> ${esc(f.label || '')} – ${esc([...names].join(', '))}</div>`;
  }).join('');
}

// ---------------------------------------------------------------------------
// Prüfbericht
// ---------------------------------------------------------------------------
function fmtTime(s) {
  s = Math.round(s / 300) * 300;
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

function renderReport(res) {
  const r = res.report, m = res.meta, p = S.builtParams;
  const totalG = r.plates.reduce((s, x) => s + x.material_g, 0);
  const totalT = r.plates.reduce((s, x) => s + x.time_s, 0);
  const issues = r.issues.length ? r.issues.map((x) => `<div class="msg bad">${esc(x)}</div>`).join('') : '<div class="msg ok">Alle Netze geschlossen und richtig orientiert, keine Überschneidung der Farbteile, alles innerhalb der Druckplatte.</div>';
  const warns = res.warnings.map((x) => `<div class="msg warn">${esc(x)}</div>`).join('');
  const plates = r.plates.map((pl) => {
    const rows = pl.objects.flatMap((o) => o.parts.map((q) => {
      const f = p.filaments[q.filament - 1] || {};
      return `<tr><td>${esc(o.name)}</td><td>${esc(q.name)}</td><td><i class="dot" style="background:${esc(f.color || '#ccc')}"></i>${q.filament} ${esc(f.label || '')}</td><td class="n">${fmtNum(q.volume_cm3, 2)} cm³</td><td class="n">${fmtNum(q.triangles)}</td><td class="n">${q.bodies}</td><td>${q.openEdges || q.dupEdges || q.invertedBodies ? '✗' : '✓'}</td></tr>`;
    })).join('');
    const tower = pl.primeTower && pl.tower ? `Reinigungsturm${pl.tower.narrow ? ' schmal ohne Rippen' : ''} mit Rand ${fmtNum(pl.tower.footW, 1)} × ${fmtNum(pl.tower.footD, 1)} mm bis ${fmtNum(pl.tower.height, 1)} mm Höhe, ~${fmtNum(pl.tower.g, 1)} g, ${fmtNum(pl.towerGap, 1)} mm Abstand zur Karte`
      : pl.towerBlocked ? `<b>Reinigungsturm aus</b> – er bräuchte mit Rand ${fmtNum(pl.tower.footW, 1)} × ${fmtNum(pl.tower.footD, 1)} mm und passt nicht mit auf die Platte; beim Druck auf die Farbwechsel achten (oder kleiner drucken)`
        : 'kein Reinigungsturm nötig';
    return `<h3>Platte ${pl.index}: ${esc(pl.name)}</h3>
      <div class="sum">
        <div class="kpi"><span>Größe</span><b>${pl.objects.map((o) => o.size.slice(0, 2).map((v) => fmtNum(v)).join(' × ')).join(' + ')}</b> mm, Höhe ${fmtNum(pl.height, 1)} mm</div>
        <div class="kpi"><span>Filamentwechsel</span><b>${pl.swaps}</b> · max. ${pl.maxColorsInLayer} Farben je Schicht</div>
        <div class="kpi"><span>Material (Richtwert)</span><b>~${fmtNum(pl.material_g)} g</b> inkl. ${fmtNum(pl.purge_g, 1)} g Spülabfall</div>
        <div class="kpi"><span>Druckzeit (Richtwert)</span><b>~${fmtTime(pl.time_s)}</b></div>
      </div>
      <p class="hint">${tower}. Position auf der Platte: ${pl.objects.map((o) => `${esc(o.name)} bei x ${fmtNum(o.pos[0])} / y ${fmtNum(o.pos[1])} mm`).join('; ')}.</p>
      <table><thead><tr><th>Objekt</th><th>Teil</th><th>Filament</th><th>Volumen</th><th>Dreiecke</th><th>Körper</th><th>Netz</th></tr></thead><tbody>${rows}</tbody></table>`;
  }).join('');
  $('#report').innerHTML = `
    <h2>Prüfbericht – ${esc(p.name || 'Topografie')}</h2>
    <p class="hint">Maßstab 1:${fmtInt(m.ratio)} · Ausschnitt ${esc(fmtKm(m.groundW))} × ${esc(fmtKm(m.groundH))} · Außenmaß ${fmtNum(m.dims.outerW, 1)} × ${fmtNum(m.dims.outerH, 1)} mm${m.fields ? ` je Karte · ${esc(fieldsText(m))}` : ''} · Gelände ${fmtSpan(m.lo, m.hi)} · ${m.lakes ? fmtNum(m.lakes) + (m.lakes === 1 ? ' See' : ' Seen') : 'keine Seen'}${m.sea ? ', Meer' : ''}${m.rivers ? ', Flüsse' : ''}</p>
    <div class="sum">
      <div class="kpi"><span>Material gesamt (Richtwert)</span><b>~${fmtNum(totalG)} g</b></div>
      <div class="kpi"><span>Druckzeit gesamt (Richtwert)</span><b>~${fmtTime(totalT)}</b></div>
      <div class="kpi"><span>Relief</span><b>${fmtNum(m.reliefMM, 1)} mm</b> ${esc(fmtHeights(m.exaggeration).replace(/^Höhen /, ''))}</div>
      <div class="kpi"><span>Rechenzeit</span><b>${fmtNum(m.ms / 1000, 1)} s</b></div>
    </div>
    ${issues}${warns}
    ${extraInfo(m, p)}
    ${plates}
    <h3>So geht es weiter</h3>
    <ol>
      <li>„Bambu-Projekt (.3mf)“ herunterladen und in Bambu Studio mit <b>Datei → Projekt öffnen</b> laden (nicht importieren). Die Druckeinstellungen sind hinterlegt: Prozess „${esc(PRINT_PROCESS_LABEL)}“, für alle Teile 0,20 mm und Wandgenerator Arachne – nichts anpassen.</li>
      <li>Unter <b>Projekt-Filamente</b> die Farben prüfen bzw. mit dem AMS abgleichen.</li>
      <li>Platte slicen, in der Vorschau Farbwechsel und Zeit kontrollieren, drucken.</li>${insertLines(m, r).map((t) => `
      <li>${esc(t)}</li>`).join('')}${smallLines(m, r).map((t) => `
      <li>${esc(t)}</li>`).join('')}
    </ol>
    <p class="hint">Material und Zeit sind Richtwerte (Formel der Stadtkarte, für Reliefkarten noch nicht geeicht). Verbindlich sind die Werte von Bambu Studio nach dem Slicen. ${esc((m.credits || []).join(' · '))}${m.credits && m.credits.length ? '. ' : ''}Die Quellenangaben gehören ins Angebot und auf den Beileger.</p>`;
}

function extraInfo(m, p) {
  const out = [];
  out.push(`${reliefText(m)}. ${reliefWhy(m)}`);
  const z = m.zones || {};
  out.push(`Höhenfarben: ${zoneText(m, p)}${z.rock || z.snow ? ` – ${z.band ? `natürliche Übergänge (Grenze ±${fmtNum(z.band, 1)} mm), mehrere Geländefarben in ${z.layers} Schichten` : 'gerade Grenzen'}` : ''}.`);
  out.push(`Aufbau: Sockel bis ${fmtNum(m.heights.sole, 1)} mm, Meeresspiegel bei ${fmtNum(m.heights.base, 1)} mm${m.heights.frame ? `, Rahmen ${fmtNum(m.heights.frame, 1)} mm dick und ${fmtNum(m.frameW, 1)} mm breit` : ''}, höchster Punkt ${fmtNum(m.heights.top, 1)} mm.`);
  if (m.demLabel) out.push(`Höhen: ${m.demLabel}.`);
  const rc = m.riverColor;
  if (rc && rc.more == null) out.push(`Flüsse: ${rc.colored} % ihrer Fläche in Wasserfarbe (bis zur Rahmenhöhe), der Rest eingetieft in Landfarbe.`);
  else if (rc) out.push(`Flüsse: ${rc.colored} % ihrer Länge blau${rc.more ? `, dafür ${rc.more} ${rc.more === 1 ? 'Schicht' : 'Schichten'} mit Wasserfarbe über ${m.heights.frame ? 'dem Rahmen' : 'dem flachen Land'}` : ''}${rc.colored < 100 ? `; weiter oben ${m.source === 'osm' ? 'eingetieft in Landfarbe' : 'entfallen sie'}` : ''}.`);
  if (m.land && m.land.dropped) out.push(`${m.land.dropped} von ${m.land.total} Landmassen ausgeblendet (Meer).`);
  if (m.gpx) out.push(`Strecke: ${fmtNum(m.gpx.distKm, 1)} km${m.gpx.up != null ? `, ${fmtInt(m.gpx.up)} m bergauf, ${fmtInt(m.gpx.down)} m bergab` : ''}${m.gpx.eleFrom === 'gelaende' ? ' (Höhen aus dem Geländemodell)' : ''}.`);
  if (m.insert) out.push(`Strecke zum Einschieben: ${fmtNum(m.insert.size[0])} × ${fmtNum(m.insert.size[1])} mm, bis ${fmtNum(m.insert.height, 1)} mm hoch, ${fmtNum(m.insert.width, 1)} mm breit${m.insert.pieces > 1 ? `, ${m.insert.pieces} Stücke` : ''}; Nut je Seite ${fmtNum(m.insert.play, 2)} mm breiter${m.insert.noses ? `, ${m.insert.noses} Klemmnasen` : ', ohne Klemmnasen (kleben)'}.`);
  if (m.plainLakes) out.push(`${fmtNum(m.plainLakes)} kleine${m.plainLakes === 1 ? 'r' : ''} Bergsee${m.plainLakes === 1 ? '' : 'n'} eingetieft in Landfarbe (spart Farbwechsel).`);
  if (m.waves) out.push(`Wellen auf ${m.waves === 1 ? 'einer großen Wasserfläche' : `${m.waves} großen Wasserflächen`}: 0,4 mm vom Tal zum Kamm, je ein Farbwechsel mehr.`);
  if (m.keyholes) out.push('Zwei Schlüssellöcher auf der Rückseite zum Aufhängen.');
  if (m.clips) out.push(`${m.clips} Klammern verbinden die Karten hinten (Fugen ${m.fields.seams.map((s) => `${s[0]}–${s[1]}`).join(', ')}).`);
  if (m.hangers && m.hangers.length) out.push(`${m.hangers.length === 1 ? 'Ein Aufhänger' : `${m.hangers.length} Aufhänger (Karten ${m.hangers.map((q) => q.id).join(', ')})`} zum Einklicken auf der Rückseite.${m.hangers.length > 1 ? ` ${screwText(m)}` : ''}`);
  if (m.stand === 'feet') out.push(`Standfüße: Nut ${fmtNum(m.feet.slotW, 1)} mm breit für den ${fmtNum(m.heights.frame, 1)} mm dicken Rahmen. Die Füße links und rechts neben den unteren Text stellen.`);
  return `<p class="hint">${out.map(esc).join('<br>')}</p>`;
}

// ---------------------------------------------------------------------------
// Herunterladen
// ---------------------------------------------------------------------------
function baseName() {
  const n = (S.builtParams && S.builtParams.name) || 'Topografie';
  return 'Topografie_' + (fileSafe(n) || 'Karte');
}

async function get3mf() {
  return make3mfBytes(S, preview, busy);
}

async function dl3mf() {
  if (!(await freshModel())) return;
  try { download(await get3mf(), baseName() + '.3mf', 'model/3mf'); } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

async function dlStl() {
  if (!(await freshModel())) return;
  try {
    busy('STL-Dateien schreiben …', 0.5);
    download(await makeStlZip(S), baseName() + '_STL_Einzelteile.zip', 'application/zip');
  } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

/** Auftragsdatei: p = Einstellungen (beim Speichern die aktuellen, im ZIP die des erzeugten Modells). */
function orderJson(p, withData = true) {
  return packOrder(S, p, withData, S.auftrag);
}

async function dlAll() {
  if (!(await freshModel())) return;
  try {
    const mf = await get3mf();
    busy('STL-Dateien schreiben …', 0.7);
    const stl = await makeStlZip(S);
    busy('Vorschaubild …', 0.85);
    const png = await preview.snapshot('product', 1400, 1050, null, 'persp', 0xf1f4f6);
    const name = baseName();
    const rep = { ...S.built.report, warnings: S.built.warnings };
    const files = {
      [`${name}.3mf`]: [mf, { level: 0 }],
      [`${name}_STL_Einzelteile.zip`]: [stl, { level: 0 }],
      'vorschau.png': [png, { level: 0 }],
      'pruefbericht.json': strToU8(JSON.stringify(rep, null, 1)),
      'auftrag.json': strToU8(orderJson(S.builtParams, true)),
      'LIESMICH.txt': strToU8(readme()),
    };
    busy('ZIP packen …', 0.95);
    const zip = zipSync(files, { level: 6 });
    const d = new Date();
    download(zip, `${name}_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.zip`, 'application/zip');
  } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

function readme() {
  const p = S.builtParams, m = S.built.meta;
  return [
    `Topografie ${p.name} – erzeugt mit dem Topografie-Generator ${VERSION} (Generator 3D-Shop)`,
    `Erstellt: ${new Date().toLocaleString('de-DE')}`,
    ...modelLines(m, p),
    '',
    'Inhalt:',
    '  *.3mf                  Projekt für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt)',
    '  *_STL_Einzelteile.zip  Jedes Teil als STL (Farbe im Dateinamen) + einfarbige Komplettdatei',
    '  vorschau.png           Ansicht des fertigen Produkts',
    '  pruefbericht.json      Netzprüfung, Filamentwechsel, Richtwerte',
    '  auftrag.json           Alle Einstellungen und die Daten – im Generator oben links mit „Auftrag öffnen“ wieder laden',
    '',
    'Drucken:',
    ...printLines(S.built.report, p).map((l) => '  ' + l),
    ...insertLines(m, S.built.report).map((l) => '  ' + l),
    ...smallLines(m, S.built.report).map((l) => '  ' + l),
    '',
    'Quellen (auch ins Angebot und auf den Beileger):',
    ...(m.credits || []).map((c) => '  ' + c),
  ].join('\r\n');
}

function saveOrder() {
  const p = readForm();
  const name = 'Auftrag_' + (fileSafe(p.name) || 'Topografie');
  download(new Blob([orderJson(p, true)], { type: 'application/json' }), name + '.json', 'application/json');
}

async function loadOrder(file) {
  try {
    const order = await readOrderFile(file);
    // Auftrag eines anderen Generators (z. B. Stadtkarte): dort öffnen
    if (order.produkt !== 'topografie') { await openInTool(order); return; }
    openOrder(order.json);
  } catch (e) {
    toast('Laden fehlgeschlagen: ' + e.message, 6000);
  }
}

/** Auftrag (geparste Auftragsdatei) übernehmen: Einstellungen, Daten, Kundenangaben. */
function openOrder(j) {
  try {
    const r = applyOrder(S, j);
    // Vorschau, Prüfbericht und Downloads gehörten zum bisherigen Modell, nicht zu diesem Auftrag
    dropModel();
    closeLands();
    setStatus('Auftrag geladen – „Modell erzeugen“ rechnet die Karte.');
    S.auftrag = r.auftrag;
    S.adding = false;
    showCustomerBox(S.auftrag);
    writeForm();
    gpxInfo();
    const plan = refreshSelection();
    fitMap(plan, true);
    // beim Öffnen direkt nach dem Seitenstart steht die Kartengröße evtl. noch nicht fest
    mapView.invalidate();
    setTimeout(() => fitMap(plan, true), 80);
    dataInfo();
    updateVisibility();
    $('#relief-info').textContent = 'Die Höhe des Reliefs richtet sich automatisch nach dem Gelände. Mit dem Regler wird es bis zu 50 % flacher oder höher.';
    toast((r.auftrag ? `Kundenauftrag ${r.auftrag.nummer || ''} geladen` : 'Auftrag geladen') + (r.withData ? ' (mit Höhendaten und Gewässern – kein neuer Abruf nötig).' : '.'), r.auftrag ? 6000 : 3500);
  } catch (e) {
    toast('Laden fehlgeschlagen: ' + e.message, 6000);
  }
}

// ---------------------------------------------------------------------------
// Kleinkram
// ---------------------------------------------------------------------------
function busy(text, frac) {
  const el = $('#busy');
  if (text == null) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  $('#busy-text').textContent = text;
  if (frac != null) $('#busy-bar').style.width = Math.round(frac * 100) + '%';
}

function setStatus(t) {
  $('#status').textContent = t;
}

let toastTimer = null;
function toast(t, ms = 3500) {
  const el = $('#toast');
  el.textContent = t;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function showTab(name) {
  for (const b of $$('.tabs button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const p of $$('.pane')) p.classList.toggle('on', p.id === 'tab-' + name);
  if (name === 'map') mapView.invalidate();
  if (name === 'preview') preview.resize();
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
function init() {
  try {
    const saved = JSON.parse(localStorage.getItem('topografie.params') || 'null');
    if (saved) {
      S.params = withDefaults(saved);
      S.params.gpx.enabled = false; // die Strecke selbst wird nicht gespeichert
      if (!(saved.gpx && saved.gpx.insert)) { // gespeichert vor dem 24.12.2026: mit den neuen Vorgaben weitermachen
        S.params.gpx.style = DEFAULTS.gpx.style;
        S.params.zones = { ...S.params.zones, shift: 0, natural: true };
      }
      applyPalette(S.params);
    }
  } catch (e) { /* Standardwerte */ }
  const fonts = JSON.parse($('#fonts-data').textContent).fonts;
  // Überschriften in derselben Schrift wie die Rahmenbeschriftung (Fira Sans Bold)
  try {
    const f = fonts.find((x) => x.id === 'fira-b');
    if (f && 'FontFace' in window) {
      const bin = atob(f.b64);
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      new FontFace('Fira Sans UI', u.buffer, { weight: '700' }).load().then((ff) => document.fonts.add(ff)).catch(() => {});
    }
  } catch (e) { /* Systemschrift */ }
  $('#font-select').innerHTML = fonts.filter((f) => f.id !== 'fira-b').map((f) => `<option value="${f.id}">${esc(f.label)}</option>`).join('');
  $('#server-select').innerHTML = OVERPASS_SERVERS.map((s) => `<option value="${s.url}">${esc(s.name)}</option>`).join('');

  mapView = new MapView($('#map'), {
    center: S.params.center,
    onCenter: (ll, done) => {
      S.params.center = { lat: +ll.lat.toFixed(5), lon: +ll.lng.toFixed(5) };
      refreshSelection();
      if (done) paramsChanged(true, true);
    },
    onMark: (ll, done) => {
      S.params.mark.lat = +ll.lat.toFixed(5);
      S.params.mark.lon = +ll.lng.toFixed(5);
      if (done) paramsChanged(true, true);
    },
    onAdd: (at) => {
      if (S.busy) return;
      addField(S.params, at);
      if (S.params.fields.list.length >= MAX_FIELDS) S.adding = false;
      fieldsChanged();
    },
    onRemove: (at) => { if (S.busy) return; const t = looseText(removeField(S.params, at)); fieldsChanged(); if (t) toast(t, 5000); },
    onLand: (c) => {
      c.dropped = !c.dropped;
      landFromState();
      mapView.setLands(S.lands.comps);
      landInfo();
      paramsChanged(true, false);
    },
  });
  preview = new TopoPreview($('#view3d'));
  if (location.protocol === 'file:') $('#file-banner').classList.remove('hidden');

  writeForm();
  gpxInfo();
  landInfo();
  fitMap(refreshSelection(), true);

  $('#form').addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'q') return;
    if (t.id === 'gw-range') $('#gw-km').value = String(rangeToKm(+t.value));
    if (t.id === 'gw-km') { const km = parseFloat(String(t.value).replace(',', '.')); if (Number.isFinite(km)) $('#gw-range').value = kmToRange(km); }
    // von Hand eingegeben: bleibt bei neuen Suchtreffern stehen; geleert: wieder automatisch
    if (t.dataset.p === 'text.top') S.params.text.topManual = t.value.trim() !== '';
    if (t.dataset.p === 'name') S.params.nameManual = t.value.trim() !== '';
    if (t.id === 'snow-at' || t.id === 'rock-at' || t.dataset.p === 'zones.blend') {
      if (t.id === 'snow-at') S.params.zones.snowAt = +t.value;
      else if (t.id === 'rock-at') S.params.zones.rockAt = +t.value;
      else S.params.zones.blend = +t.value;
      zoneControls();
      if (S.live && !$('#tab-preview').classList.contains('on')) showTab('preview');
      liveZones();
      return; // der Rest folgt beim Loslassen (change)
    }
    paramsChanged();
  });
  $('#form').addEventListener('change', (e) => {
    const t = e.target, path = t.dataset.p || '';
    if (t.id === 'preset') { applyPreset(t.value); return; }
    if (t.id === 'waves-on') S.params.water.waves = t.checked;
    // Rahmen aus: Die Karte bekommt dafür einen Aufhänger (wer sie nur hinlegt, schaltet ihn ab)
    if (path === 'frame.enabled') { S.params.mount.hanger = !t.checked; $('[data-p="mount.hanger"]').checked = !t.checked; }
    if (path === 'mark.enabled' && t.checked) {
      const m = S.params.mark;
      readForm();
      if (m.lat != null && !markInside(planGeometry(S.params), m)) { m.lat = null; m.lon = null; }
    }
    // Farben oder Zuordnung von Hand geändert: ab jetzt gilt die eigene Wahl
    if (path.startsWith('filaments.') || path.startsWith('slots.')) {
      S.params.palette = 'manual';
      readForm();
      renderColors();
    }
    paramsChanged(true, true);
    if (path.startsWith('filaments.') && preview && S.built) preview.recolor(S.params.filaments.map((f) => f.color), $('#chk-colors').checked);
  });
  for (const b of $$('#gw-chips button')) b.addEventListener('click', () => {
    $('#gw-km').value = b.dataset.km;
    $('#gw-range').value = kmToRange(+b.dataset.km);
    paramsChanged(true, true);
    fitMap(refreshSelection());
  });
  $('#gw-range').addEventListener('change', () => fitMap(refreshSelection()));
  $('#gw-km').addEventListener('change', () => fitMap(refreshSelection()));
  for (const g of $$('[data-seg]')) {
    for (const b of g.querySelectorAll('button')) b.addEventListener('click', () => {
      $(`[data-p="${g.dataset.seg}"]`).value = b.dataset.v;
      for (const x of g.querySelectorAll('button')) x.classList.toggle('on', x === b);
      // Wer eine Form der Markierung wählt, will sie auch sehen
      if (g.dataset.seg === 'mark.shape') $('[data-p="mark.enabled"]').checked = true;
      paramsChanged(true, true);
      if (g.dataset.seg === 'gpx.style') { renderColors(); updateVisibility(); }
    });
  }
  for (const b of $$('#shape-seg button')) b.addEventListener('click', () => {
    $('[data-p="shape"]').value = b.dataset.shape;
    for (const x of $$('#shape-seg button')) x.classList.toggle('on', x === b);
    // andere Form: nur Karten behalten, die auch dann noch aneinanderliegen
    const f = S.params.fields, n = f.list.length;
    f.list = cleanFields(b.dataset.shape, f.list);
    if (n && f.list.length < n) toast(f.list.length ? `Mit dieser Form liegen nur noch ${f.list.length} Karten aneinander.` : 'Mit dieser Form gibt es nur eine Karte.', 5000);
    paramsChanged(true, true);
    fitMap(refreshSelection());
  });
  const adding = (on) => { S.adding = on; showTab('map'); updateVisibility(); fitMap(refreshSelection()); };
  $('#btn-fields').addEventListener('click', () => {
    adding(!S.adding);
    // am Handy liegt die Karte über den Einstellungen: zu ihr zurück, sonst sieht man die + nicht
    if (S.adding && $('#stage').getBoundingClientRect().bottom < 200) window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('#btn-fields-done').addEventListener('click', () => adding(false));
  $('#btn-fields-one').addEventListener('click', () => { S.params.fields.list = []; S.adding = false; fieldsChanged(); });
  $('#rivers-all').addEventListener('change', () => paramsChanged(true, true));
  $('#btn-search').addEventListener('click', doSearch);
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  $('#btn-center').addEventListener('click', () => { centerOn(S.params, mapView.viewCenter()); refreshSelection(); paramsChanged(true, true); });
  $('#btn-coords').addEventListener('click', () => {
    const m = S.params.mark;
    const lat = m.enabled && m.lat != null ? m.lat : S.params.center.lat;
    const lon = m.enabled && m.lon != null ? m.lon : S.params.center.lon;
    $('[data-p="text.bottom"]').value = fmtCoord(lat, lon);
    paramsChanged();
  });
  $('#btn-mark-center').addEventListener('click', () => { S.params.mark.lat = null; S.params.mark.lon = null; S.params.mark.enabled = true; writeForm(); paramsChanged(true, true); });
  $('#btn-mark-search').addEventListener('click', () => {
    if (!S.search) { toast('Erst ein Gebiet suchen.'); return; }
    S.params.mark.lat = S.search.lat; S.params.mark.lon = S.search.lon; S.params.mark.enabled = true; writeForm(); paramsChanged(true, true);
  });
  $('#btn-land').addEventListener('click', () => { if (S.lands) closeLands(); else showLands(); });
  $('#btn-land-main').addEventListener('click', () => {
    const p = S.params;
    p.land = { drop: [], keepOnly: { lat: p.center.lat, lon: p.center.lon }, keep: [], keepWhole: true };
    paramsChanged(true, false);
    showLands();
  });
  $('#btn-land-all').addEventListener('click', () => {
    S.params.land = { drop: [], keepOnly: null, keep: [], keepWhole: true };
    if (S.lands) { for (const c of S.lands.comps) c.dropped = false; mapView.setLands(S.lands.comps); }
    landInfo();
    paramsChanged(true, false);
  });
  $('#btn-gpx').addEventListener('click', () => $('#file-gpx').click());
  $('#file-gpx').addEventListener('change', (e) => { if (e.target.files[0]) loadGpx(e.target.files[0]); e.target.value = ''; });
  $('#btn-gpx-fit').addEventListener('click', () => { if (!S.track) return; fitToTrack(S.params, S.track); writeForm(); fitMap(refreshSelection()); paramsChanged(true, true); });
  $('#btn-gpx-del').addEventListener('click', removeGpx);
  $('#btn-zones-auto').addEventListener('click', () => {
    Object.assign(S.params.zones, { rockAt: null, snowAt: null, shift: 0, blend: DEFAULTS.zones.blend });
    writeForm();
    paramsChanged(true, true);
  });
  $('#btn-zones-neu').addEventListener('click', () => {
    if (S.busy || !S.dem) return;
    S.dem.look = LOOK;
    Object.assign(S.params.zones, { rockAt: null, snowAt: null, shift: 0, blend: DEFAULTS.zones.blend });
    writeForm();
    generate(false);
  });
  $('#btn-passprobe').addEventListener('click', async () => {
    if (S.busy) return;
    try {
      busy('Passprobe rechnen …', 0.4);
      download(await fitTest(readForm()), 'Passprobe_Strecke.3mf', 'model/3mf');
    } catch (e) { toast(e.message, 6000); } finally { busy(null); }
  });
  $('#btn-passprobe-klick').addEventListener('click', async () => {
    if (S.busy) return;
    try {
      busy('Passprobe rechnen …', 0.4);
      download(await fitTest(readForm(), 'klick'), 'Passprobe_Klammern.3mf', 'model/3mf');
    } catch (e) { toast(e.message, 6000); } finally { busy(null); }
  });
  $('#btn-fil-add').addEventListener('click', () => {
    // Strecke zum Einschieben, Klammern und Aufhänger liegen auf eigenen Platten
    const max = 4 + (S.params.gpx.enabled && S.params.gpx.style === 'insert' ? 1 : 0) + (hasSmallParts(S.params) ? 1 : 0);
    if (S.params.filaments.length >= max) { toast(`Höchstens ${max} Filamente (AMS).`); return; }
    S.params.filaments.push({ color: '#9B9EA0', label: 'Grau', kind: 'PLA-Matte' });
    writeForm(); paramsChanged();
  });
  $('#btn-fil-del').addEventListener('click', () => {
    if (S.params.filaments.length <= 1) return;
    S.params.filaments.pop();
    const n = S.params.filaments.length;
    for (const k of Object.keys(S.params.slots)) S.params.slots[k] = Math.min(S.params.slots[k], n);
    writeForm(); paramsChanged();
  });
  $('#btn-build').addEventListener('click', () => generate(false));
  $('#btn-refetch').addEventListener('click', () => { if (S.busy) return; S.dem = null; S.water = null; dataInfo(); generate(true); });
  $('#busy-cancel').addEventListener('click', () => {
    if (S.abort) S.abort.abort();
    // Nur die laufende Berechnung beenden; beim Abbruch während des Datenabrufs bleibt das vorige Modell
    if (S.worker && S.worker !== S.builtWorker) { S.worker.terminate(); S.worker = null; }
    S.busy = false;
    $('#btn-build').disabled = false;
    syncDownloads();
    busy(null);
    setStatus(abortText());
  });
  $('#dl-3mf').addEventListener('click', dl3mf);
  $('#dl-stl').addEventListener('click', dlStl);
  $('#dl-all').addEventListener('click', dlAll);
  $('#btn-save').addEventListener('click', saveOrder);
  $('#btn-load').addEventListener('click', () => $('#file-load').click());
  $('#file-load').addEventListener('change', (e) => { if (e.target.files[0]) loadOrder(e.target.files[0]); e.target.value = ''; });
  // Knopf „Auftrag öffnen“ oben links und Übergabe von der Startseite (#auftrag)
  bindOrderButton('topografie', (json) => { showTab('map'); openOrder(json); }, (t) => toast(t, 7000));
  bindOrderDrop('topografie', (json) => { showTab('map'); openOrder(json); }, (t) => toast(t, 7000), $('#drop'), (f) => { if (/\.gpx$/i.test(f.name || '')) loadGpx(f); else toast(`»${f.name}« ist keine Auftragsdatei (.zip oder .json) und keine GPX-Datei.`, 6000); });
  pickupHandover('topografie').then((h) => { if (h) openOrder(h.json); }).catch((e) => toast('Übergabe des Auftrags fehlgeschlagen: ' + e.message, 7000));
  dock = bindDock($('#stage'), $('.zonen-neu'), $('.zonen-neu'), () => !!S.live, () => { if (!$('#tab-preview').classList.contains('on')) showTab('preview'); });
  for (const b of $$('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const b of $$('#view-seg button')) b.addEventListener('click', () => {
    for (const x of $$('#view-seg button')) x.classList.toggle('on', x === b);
    preview.show(b.dataset.view, true);
  });
  $('#btn-top').addEventListener('click', () => preview.top());
  $('#btn-persp').addEventListener('click', () => preview.persp());
  $('#chk-colors').addEventListener('change', (e) => preview.recolor((S.builtParams || S.params).filaments.map((f) => f.color), e.target.checked));
  setStatus('Bereit. Gebiet suchen, Ausschnitt einstellen, „Modell erzeugen“.');
  window.__app = { S, addField, removeField, fieldsChanged, generate, planGeometry, preview, mapView, showTab, writeForm, paramsChanged, openOrder, loadGpx, showLands, zonesStale, freshModel };
}

document.addEventListener('DOMContentLoaded', init);
