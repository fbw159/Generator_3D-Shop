// main.js – Oberfläche des Stadtkarten-Generators.
import { zipSync, strToU8 } from 'fflate';
import { DEFAULTS, withDefaults, planGeometry, fmtCoord, VERSION, applyPlace, applyCoords, autoPlaces, forgetPlace } from '../core/model.js';
import { oneStand, inHeart } from '../core/shapes.js';
import { OVERPASS_SERVERS } from '../core/osm.js';
import { FOOTWAY_MPMM } from '../core/features.js';
import { printLines, PRINT_PROCESS_LABEL } from '../core/druck.js';
import { candidates, probeBuildings, BUILDING_SOURCES } from '../core/laserdata.js';
import { surfaceCandidates } from '../core/oberflaeche.js';
import { mapterhornSources, mapterhornLabel, tilesWrong } from '../core/mapterhorn.js';
import { setDracoSource } from '../core/decoders.js';
import { MapView } from './mapview.js';
import { Preview } from './preview.js';
import {
  fmtNum, parseCoords, searchPlaces, osmFresh, singleHouses, maxSingleWidth, buildMap, modelReady, dropBuilt,
  make3mfBytes, makeStlZip, download, fileSafe, orderJson as packOrder, applyOrder, PlaceFollower,
} from './engine.js';
import { PRESETS, SLOT_ROWS, KINDS, FEET_COLORS, feetSlot, feetColorOf } from './vorlagen.js';
import { readOrderFile, bindOrderButton, pickupHandover, showCustomerBox, openInTool, bindOrderDrop } from '../../../gemeinsam/auftragsdatei.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Farbvorlagen, Bauteile und Filamentarten: vorlagen.js (gemeinsam mit der Kundenversion)
// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
const S = {
  params: withDefaults({}),
  osm: null, // { bbox, text, server, fetched, timestamp, bytes, detail }
  dem: null, // Höhendaten { bbox, z, tx0, ty0, w, h, data }
  lod2: null, // Laserscan: amtliche 3D-Gebäude { bbox, fetched, data (laserdata.loadBuildings oder null) }
  surf: null, // Laserscan: Oberflächenmodelle zum Vermessen der Häuser { bbox, fetched, data (oberflaeche.loadSurface oder null) }
  ldem: null, // Laserscan: Gelände { bbox, cellM, fetched, dem (laserdata.loadTerrain oder null) }
  search: null,
  worker: null,
  built: null,
  builtWorker: null, // Rechenprozess, der das letzte Modell hält (nur dann lässt es sich exportieren)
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
  for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]];
  a[ks[ks.length - 1]] = v;
}

// ---------------------------------------------------------------------------
// Formular <-> Parameter
// ---------------------------------------------------------------------------
function writeForm() {
  const p = S.params;
  for (const el of $$('[data-p]')) {
    const v = getPath(p, el.dataset.p);
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v == null ? '' : v;
  }
  $('#gw-range').value = p.groundWidth;
  for (const b of $$('#shape-seg button')) b.classList.toggle('on', b.dataset.shape === p.shape);
  syncSegs();
  renderFilaments();
  renderSlots();
  updateVisibility();
}

/** Umschalter-Gruppen [data-seg] spiegeln den Wert ihres versteckten Feldes. */
function syncSegs() {
  for (const g of $$('[data-seg]')) {
    const v = String(getPath(S.params, g.dataset.seg));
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
    else if (el.dataset.num != null) v = parseInt(el.value, 10);
    else if (el.dataset.numF != null) v = parseFloat(el.value);
    else v = el.value;
    if (el.type === 'number') {
      const mn = parseFloat(el.min), mx = parseFloat(el.max);
      if (Number.isFinite(mn)) v = Math.max(mn, v);
      if (Number.isFinite(mx)) v = Math.min(mx, v);
    }
    setPath(p, path, v);
  }
  p.rotation = ((p.rotation % 360) + 540) % 360 - 180;
  return p;
}

function updateVisibility() {
  const p = S.params;
  const mode = p.frame.mode;
  for (const el of $$('.frame-on')) el.classList.toggle('hidden', mode === 'none');
  for (const el of $$('.frame-sep')) el.classList.toggle('hidden', mode !== 'separate');
  for (const el of $$('.only-rect')) el.classList.toggle('hidden', p.shape !== 'rect');
  const heart = p.shape === 'heart', stand = oneStand(p.shape); // Kreis und Herz: ein Ständer statt zweier Füße
  for (const el of $$('.has-corner')) el.classList.toggle('hidden', stand);
  for (const el of $$('.feet-on')) el.classList.toggle('hidden', mode === 'none' || !p.mount.feet);
  // Farbe der Füße: nur Farben, die die Karte hat (Weiß bzw. Schwarz); bei Kreis und Herz ist es ein Ständer
  for (const b of $$('[data-seg="mount.feetColor"] button')) {
    b.disabled = !feetSlot(p.filaments, b.dataset.v);
    b.textContent = `${stand ? 'Ständer' : 'Füße'} ${(FEET_COLORS.find((x) => x[0] === b.dataset.v) || [])[1].toLowerCase()}`;
  }
  const fh2 = mode === 'none' ? ''
    : heart ? (p.mount.feet ? 'Das Herz steht mit seiner Spitze in einem Ständer mit V-förmiger Nut und rutscht darin von selbst in die Mitte.' : 'Beim Herz gibt es statt zweier Füße einen Ständer mit V-förmiger Nut für die Spitze.')
    : p.shape === 'circle' ? (p.mount.feet ? 'Der Kreis steht in einem Ständer, dessen Nut dem runden Rand folgt. Der untere Text wird dafür kleiner und sitzt über der vorderen Kante des Ständers.' : 'Beim Kreis gibt es statt zweier Füße einen Ständer, dessen Nut dem runden Rand folgt.')
      : p.mount.feet ? 'Die beiden Füße links und rechts neben den unteren Text stellen, möglichst weit außen.' : '';
  $('#feet-hint').textContent = fh2;
  for (const el of $$('.terrain-on')) el.classList.toggle('hidden', !(p.terrain && p.terrain.enabled));
  $('#terrain-src').textContent = p.laser && p.laser.enabled
    ? 'Höhendaten: wo vorhanden aus dem Laserscan-Geländemodell der Vermessung (siehe Laserscan oben), sonst EU-DEM (Copernicus), SRTM (USGS) über Terrain Tiles.'
    : 'Höhendaten: EU-DEM (Copernicus), SRTM (USGS) über Terrain Tiles.';
  $('#feet-label').textContent = stand ? 'Ständer zum Hinstellen' : 'Zwei Standfüße';
  $('#top-label').textContent = heart ? 'Text links' : 'Text oben';
  $('#bottom-label').textContent = heart ? 'Text rechts' : 'Text unten';
  $('#text-hint').textContent = heart ? 'Auf dem Herz läuft die Schrift über die beiden Bögen. Rechts stehen die Koordinaten, bis dort etwas anderes eingetragen ist; ohne Text links bleiben beide Bögen frei.' : '';
  const ft = $('#slot-grid [data-slot="feet"] .t');
  if (ft) ft.textContent = stand ? 'Ständer' : 'Standfüße';
  const fh = { integrated: 'Karte und Rahmen in einem Druck.', separate: 'Rahmen separat, auch in eigener Farbe; die Karte wird von vorn eingedrückt.', none: 'Nur die Kartenplatte, z. B. als Untersetzer.' };
  $('[data-hint="frame.mode"]').textContent = fh[mode] || '';
  updateSummaries();
}

const fmtKm = (m) => (m >= 1000 ? `${fmtNum(m / 1000, m % 1000 ? 1 : 0)} km` : `${fmtNum(m)} m`);

/** Kurzfassung der Einstellungen in den Kopfzeilen der Schritte. */
function updateSummaries() {
  const p = S.params;
  const set = (k, html) => { const el = $(`[data-sum="${k}"]`); if (el) el.innerHTML = html; };
  set('place', esc(`${p.name ? p.name + ', ' : ''}${fmtKm(p.groundWidth)}`));
  const d = planGeometry(p).dims;
  set('shape', esc(`${shapeName(p.shape)}, ${fmtNum(d.outerW)}${p.shape === 'rect' || p.shape === 'heart' ? ' × ' + fmtNum(d.outerH) : ''} mm`));
  const fm = { integrated: 'Einteilig', separate: 'Bilderrahmen', none: 'Ohne Rahmen' }[p.frame.mode];
  const mounts = p.frame.mode === 'none' ? [] : [p.mount.keyholes ? 'Wand' : null, p.mount.feet ? (oneStand(p.shape) ? 'Ständer' : 'Füße') : null].filter(Boolean);
  set('frame', esc([fm, ...mounts].join(', ')));
  set('text', esc(p.text.top || p.text.bottom ? [p.text.top, p.text.bottom].filter(Boolean).join(' / ') : 'ohne Text'));
  const mk = { heart: 'Herz', star: 'Stern', dot: 'Punkt', pin: 'Pin' }[p.marker.kind] || '';
  set('marker', esc(p.marker.enabled ? `${mk}, ${p.marker.lat == null ? 'Kartenmitte' : 'eigener Punkt'}` : 'aus'));
  const inc = p.include;
  const items = [p.laser && p.laser.enabled ? 'Laserscan' : null, inc.buildings !== false ? (p.roofs === 'off' ? 'Gebäude' : 'Gebäude mit Dächern') : null, inc.buildings !== false && p.landmarks && p.landmarks.enabled ? 'Wahrzeichen' : null, p.terrain && p.terrain.enabled ? 'Gelände' : null].filter(Boolean);
  set('content', esc(items.join(', ') || 'nur Grundfläche'));
  set('colors', p.filaments.map((f) => `<i class="dot" style="background:${esc(f.color)}"></i>`).join(''));
  set('layers', esc(`Sockel ${fmtNum(p.layers.base, 1)} mm`));
  set('back', esc(p.back.enabled ? 'mit Quellenhinweis' : 'glatt'));
  set('order', esc(S.osm ? `${fmtNum(S.osm.bytes / 1e6, 1)} MB geladen` : 'keine Daten'));
  // Markierung: wo sie steht
  const mi = $('#marker-info');
  if (mi) mi.textContent = !p.marker.enabled ? '' : p.marker.lat == null ? 'Steht in der Kartenmitte und wandert mit, wenn der Ausschnitt verschoben wird.' : `Steht auf ${p.marker.lat.toFixed(5)}, ${p.marker.lon.toFixed(5)}. „Auf Kartenmitte“ setzt sie zurück.`;
}

function renderFilaments() {
  const box = $('#fil-rows');
  box.innerHTML = '';
  S.params.filaments.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'filrow';
    row.innerHTML = `<span class="num">${i + 1}</span><input type="color" data-p="filaments.${i}.color" aria-label="Farbe ${i + 1}"><input type="text" data-p="filaments.${i}.label" aria-label="Name ${i + 1}"><select data-p="filaments.${i}.kind" aria-label="Material ${i + 1}">${KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;
    box.appendChild(row);
    row.querySelector('[type=color]').value = f.color;
    row.querySelector('[type=text]').value = f.label;
    row.querySelector('select').value = f.kind || 'PLA';
  });
}

function renderSlots() {
  const g = $('#slot-grid');
  const fils = S.params.filaments;
  g.innerHTML = SLOT_ROWS.map(([k, label]) => {
    const opts = fils.map((f, i) => `<option value="${i + 1}">${i + 1}: ${esc(f.label)}</option>`).join('');
    const cur = Math.min(S.params.slots[k] || 1, fils.length);
    const col = (fils[cur - 1] || {}).color || '#ccc';
    return `<span data-slot="${k}"><i class="dot" style="background:${esc(col)}"></i><span class="t">${label}</span></span><select data-p="slots.${k}" data-num aria-label="Farbe für ${label}">${opts}</select>`;
  }).join('');
  for (const [k] of SLOT_ROWS) {
    const el = g.querySelector(`[data-p="slots.${k}"]`);
    el.value = String(Math.min(S.params.slots[k] || 1, fils.length));
  }
}

/** Farbe der Standfüße (Weiß/Schwarz) auf slots.feet übertragen – wenn die Karte die Farbe hat. */
function applyFeetColor() {
  const p = S.params;
  const slot = feetSlot(p.filaments, p.mount.feetColor);
  if (slot) p.slots.feet = slot;
  else p.mount.feetColor = feetColorOf(p.filaments, p.slots.feet);
}

function applyPreset(key) {
  const pr = PRESETS[key];
  if (!pr) return;
  S.params.filaments = pr.filaments.map(([color, label, kind]) => ({ color, label, kind }));
  S.params.slots = { ...pr.slots };
  applyFeetColor();
  writeForm();
  paramsChanged(false);
}

// ---------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------
let mapView, preview;
// Ort der Kartenmitte (Rückwärtssuche, seit 2.9): nach Verschieben der Karte, Koordinaten oder Neuladen
const follower = new PlaceFollower((place) => {
  // leer: Der Ort ließ sich nicht bestimmen – dann lieber keinen nennen als den falschen
  const neu = place ? applyPlace(S.params, place) : forgetPlace(S.params);
  if (!neu) return;
  writeForm();
  paramsChanged(false);
  if (!place) toast('Der Ort zu dieser Stelle ließ sich nicht bestimmen. Name und Text oben bitte selbst eintragen.', 7000);
}, { current: () => autoPlaces(S.params) });

function refreshSelection() {
  const plan = planGeometry(S.params);
  mapView.setSelection(plan, S.params);
  const d = plan.dims;
  const mmPerM = plan.scale;
  $('#scale-info').innerHTML = `Maßstab <b>1:${fmtNum(plan.ratio)}</b>, 1 mm auf der Karte sind ${fmtNum(1 / mmPerM, 1)} m.<br>Kartenfläche ${fmtNum(d.innerW, 0)} × ${fmtNum(d.innerH, 0)} mm für ${fmtNum(plan.groundW)} × ${fmtNum(plan.groundH)} m Gelände.`;
  const covered = osmFresh(S, plan);
  $('#lod-info').textContent = lodHint(plan, S.params);
  scheduleProbe();
  $('#mapinfo').innerHTML = `<b>${esc(S.params.name || 'Stadtkarte')}</b> · ${esc(shapeName(S.params.shape))} ${fmtNum(d.outerW)} × ${fmtNum(d.outerH)} mm<br>Maßstab 1:${fmtNum(plan.ratio)} · Mitte ${S.params.center.lat.toFixed(5)}, ${S.params.center.lon.toFixed(5)}<br>${covered ? 'Kartendaten für diesen Ausschnitt sind geladen.' : 'Kartendaten werden beim Erzeugen geladen.'}`;
  return plan;
}

/** Was bei kleinem Maßstab vereinfacht wird (passend zu roadStyle und aggregation im Modell). */
function lodHint(plan, p) {
  const m = plan.mpmm, inc = p.include, out = [];
  if (m > 40) out.push('Siedlungsflächen statt einzelner Gebäude', 'nur noch Haupt- und Durchgangsstraßen');
  else {
    if (m > 11 && inc.buildings !== false) out.push('Häuser zu Blöcken zusammengefasst');
    if (m > 22) out.push('Nebenstraßen nur noch als Fugen zwischen den Blöcken');
    else if (m > 10) out.push('Straßen schmaler');
    if (m > 13 && inc.service) out.push('Zufahrten entfallen');
  }
  if (m > FOOTWAY_MPMM && inc.footways) out.push('Fuß- und Radwege entfallen (gibt es bis 1:8.000)');
  return out.length ? `Bei 1:${fmtNum(plan.ratio)} wird vereinfacht: ${out.join(', ')}.` : '';
}

function shapeName(s) {
  return { square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck', heart: 'Herz' }[s] || s;
}

let saveTimer = null;
// commit: eine Eingabe ist abgeschlossen (nicht bei jedem Tastendruck) – erst dann wird die
// Markierung geprüft, sonst ginge ein fester Punkt beim Tippen einer Zahl verloren.
function paramsChanged(rebuildHint = true, commit = false) {
  readForm();
  followCoords();
  updateVisibility();
  const plan = refreshSelection();
  if (commit) checkMarker(plan);
  renderSlotsColorsOnly();
  if (S.built && rebuildHint) setStatus('Einstellungen geändert – „Modell erzeugen“ aktualisiert die Vorschau.');
  if (preview && S.built) preview.recolor(S.params.filaments.map((f) => f.color), $('#chk-colors').checked);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem('stadtkarte.params', JSON.stringify(S.params)); } catch (e) { /* ohne Speicher weiter */ }
  }, 400);
}

/** Herz: Die Koordinaten rechts folgen der Markierung bzw. der Kartenmitte (applyCoords), auch im Eingabefeld. */
function followCoords() {
  if (!applyCoords(S.params)) return;
  const el = $('[data-p="text.bottom"]');
  if (el !== document.activeElement) el.value = S.params.text.bottom;
}

/** Liegt die Markierung (eigener Punkt) noch im Ausschnitt? Sonst zurück in die Mitte. */
function markerInside(plan, m) {
  if (m.lat == null || m.lon == null) return true;
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  const d = plan.dims, r = (m.size || 7) / 2 + 0.8;
  if (S.params.shape === 'circle') return Math.hypot(x, y) <= d.innerW / 2 - r;
  if (S.params.shape === 'heart') return inHeart(d.outerW, (d.outerW - d.innerW) / 2 + r, x, y);
  if (S.params.shape === 'hex') {
    const ap = d.innerH / 2 - r;
    return [90, 30, -30].every((a) => Math.abs(x * Math.cos((a * Math.PI) / 180) + y * Math.sin((a * Math.PI) / 180)) <= ap);
  }
  return Math.abs(x) <= d.innerW / 2 - r && Math.abs(y) <= d.innerH / 2 - r;
}

function checkMarker(plan) {
  const m = S.params.marker;
  if (!m.enabled || markerInside(plan, m)) return;
  m.lat = null;
  m.lon = null;
  followCoords();
  refreshSelection();
  updateSummaries();
  toast('Die Markierung lag außerhalb des Ausschnitts und steht jetzt in der Kartenmitte.', 5000);
}

function renderSlotsColorsOnly() {
  const fils = S.params.filaments;
  for (const [k] of SLOT_ROWS) {
    const sel = $(`#slot-grid [data-p="slots.${k}"]`);
    if (!sel) continue;
    const dot = sel.previousElementSibling.querySelector('.dot');
    const f = fils[(parseInt(sel.value, 10) || 1) - 1];
    if (dot && f) dot.style.background = f.color;
  }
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
    pickResult({ lat: c.lat, lon: c.lon, name: `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`, place: '' });
    ul.innerHTML = '';
    return;
  }
  ul.innerHTML = '<li>Suche …</li>';
  let items = [];
  try {
    items = await searchPlaces(q);
  } catch (e) {
    ul.innerHTML = `<li>Suche nicht erreichbar (${esc(e.message)}). Koordinaten eingeben, z. B. „54.0887, 12.1405“.</li>`;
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

function pickResult(it) {
  S.search = it;
  S.params.center = { lat: it.lat, lon: it.lon };
  // Markierung folgt der Kartenmitte (die jetzt auf dem Treffer liegt); festhalten mit „Auf Suchergebnis“
  S.params.marker.lat = null;
  S.params.marker.lon = null;
  // Ort und Überschrift (seit 2.9, wie in der Kundenversion): folgen der gewählten Adresse, bis sie von Hand
  // geändert wurden (nameManual, text.topManual); Koordinaten: Ort in der Kartenmitte nachfragen
  if (it.place) {
    applyPlace(S.params, it.place);
    follower.known(it.lat, it.lon);
  } else follower.moved(it.lat, it.lon, true);
  writeForm();
  const plan = refreshSelection();
  mapView.fitTo(plan);
  paramsChanged(false);
}

// ---------------------------------------------------------------------------
// Datenstand (Abruf und Laserscan: engine.js)
// ---------------------------------------------------------------------------
function dataInfo() {
  const el = $('#data-info');
  if (!S.osm) { el.textContent = 'Noch keine Daten geladen.'; mapView.setDataBox(null); return; }
  const srv = OVERPASS_SERVERS.find((s) => s.url === S.osm.server);
  let t = `Geladen: ${fmtNum(S.osm.bytes / 1e6, 1)} MB von ${srv ? srv.name : S.osm.server}, Datenstand ${S.osm.timestamp ? S.osm.timestamp.replace('T', ' ').replace('Z', ' UTC') : 'unbekannt'}.`;
  if (S.lod2 && S.lod2.data) t += ` Laserscan: ${fmtNum(S.lod2.data.buildings.length)} amtliche 3D-Gebäude (${S.lod2.data.label}).`;
  if (S.surf && S.surf.data) t += ` Gebäudehöhen: ${S.surf.data.label}.`;
  if (S.ldem && S.ldem.dem) t += ` Gelände: ${S.ldem.dem.label}.`;
  el.textContent = t;
  mapView.setDataBox(S.osm.bbox);
}

// ---------------------------------------------------------------------------
// Laserscan: amtliche 3D-Gebäude und Geländemodelle (laserdata.js)
// ---------------------------------------------------------------------------
let probeTimer = null, probeSeq = 0;
function scheduleProbe() {
  clearTimeout(probeTimer);
  probeTimer = setTimeout(probeLaser, 700);
}

function laserRow(kind, text, src) {
  const ic = { ok: '✓', no: '–', warn: '!', busy: '…' }[kind];
  // nicht „busy“ als Klasse: das ist die Warten-Ebene über der ganzen Seite
  return `<div class="row ${kind === 'busy' ? 'pruefe' : kind}"><span class="ic">${ic}</span><span>${text}${src ? ` <span class="src">${src}</span>` : ''}</span></div>`;
}

/** Zeigt in Schritt 6, welche Laserscan-Daten es für den Ausschnitt gibt (fragt die Dienste kurz an). */
async function probeLaser() {
  const el = $('#laser-info');
  if (!el) return;
  const p = S.params;
  if (!(p.laser && p.laser.enabled)) {
    el.innerHTML = laserRow('no', 'Aus: Gebäude und Gelände wie bisher aus OpenStreetMap und freien Höhendaten.');
    return;
  }
  const plan = planGeometry(p);
  const seq = ++probeSeq;
  const c = candidates(plan.bbox);
  const surf = surfaceCandidates(plan.bbox);
  const single = singleHouses(plan);
  const names = (l) => l.map((x) => esc(x.label)).join(' · ');
  const ground = (text, ok = true) => (ok ? laserRow('ok', `Gelände: ${text}`, p.terrain && p.terrain.enabled ? '' : '(wird genutzt, wenn „Gelände als Höhenrelief“ an ist)')
    : laserRow('no', 'Kein Laserscan-Gelände für diesen Ort – Höhen aus EU-DEM/SRTM (Terrain Tiles).'));
  // Häuser: amtliche 3D-Gebäude, sonst vermessene OSM-Grundrisse, sonst OSM
  const measured = surf.length ? laserRow('ok', `Häuser vermessen: ${names(surf)}`, `${surf.every((x) => x.heightsOnly) ? 'gemessene Gebäudehöhen' : 'gemessene Höhen und Dachformen'}, Grundrisse aus OpenStreetMap${surf.some((x) => x.partial) ? '; noch nicht überall beflogen' : ''}`) : '';
  const scaleRow = laserRow('warn', `Bei 1:${fmtNum(plan.ratio)} werden Häuser zu Blöcken zusammengefasst – dafür Gebäude aus OpenStreetMap. Gemessene Häuser bis etwa 1:11.000 (hier bis ${fmtKm(maxSingleWidth(plan))} Kartenbreite).`);
  let bRow;
  if (p.include.buildings === false) bRow = laserRow('no', 'Gebäude sind ausgeschaltet.');
  else if (!c.buildings.length && !surf.length) bRow = laserRow('no', 'Keine Laserscan-Daten für Gebäude an diesem Ort – Gebäude aus OpenStreetMap.');
  else if (!single) bRow = scaleRow;
  else bRow = c.buildings.length ? laserRow('busy', 'Prüfe amtliche 3D-Gebäude …') : measured;
  let tRow = c.terrain.length ? ground(names(c.terrain)) : laserRow('busy', 'Prüfe Geländemodelle …');
  const render = () => { if (seq === probeSeq) el.innerHTML = bRow + tRow; };
  render();
  const jobs = [];
  if (single && p.include.buildings !== false && c.buildings.length) {
    jobs.push((async () => {
      const found = [];
      for (const src of c.buildings) {
        try {
          const r = await probeBuildings(src, plan.bbox);
          if (r.tiles) found.push(src);
        } catch (e) { /* Dienst gerade nicht erreichbar: unten als Hinweis */ }
        if (seq !== probeSeq) return;
      }
      bRow = found.length
        ? laserRow('ok', `3D-Gebäude: ${names(found)}`, `${flatRoofsOnly(found) ? 'gemessene Gebäudehöhen (flache Dächer)' : 'echte Dachformen und gemessene Höhen'}; fehlende Gebäude aus OpenStreetMap`) + measured
        : measured || laserRow('no', 'Für diesen Ausschnitt liefern die Dienste keine 3D-Gebäude – Gebäude aus OpenStreetMap.');
      render();
    })());
  }
  // Gelände weiterer Länder (Mapterhorn). Die Gebiete der direkten Dienste sind grob: Liegt der Ausschnitt in
  // einem anderen Land, kommt das Gelände von dort – darum auch neben ihnen anzeigen.
  jobs.push((async () => {
    // langsame Dienste (USA) kommen erst dran, wenn die gesammelten Modelle dort nichts haben (loadTerrain)
    const direct = c.terrain.filter((s) => !s.slow);
    let label = null;
    try { label = mapterhornLabel(await mapterhornSources(plan.bbox), direct, tilesWrong(plan.bbox)); } catch (e) { /* nicht erreichbar */ }
    const list = label ? direct : c.terrain;
    tRow = label ? ground(list.length ? `${names(list)} · ${esc(label)}` : esc(label)) : ground(names(list), list.length > 0);
    render();
  })());
  await Promise.all(jobs);
}

/** Nur Quellen mit Gebäudehöhe ohne Dachform (LoD1, z. B. Frankreich)? */
function flatRoofsOnly(srcs) {
  return srcs.length > 0 && srcs.every((s) => (typeof s === 'string' ? BUILDING_SOURCES.find((b) => b.id === s) || {} : s).kind === 'wfs-lod1');
}

// ---------------------------------------------------------------------------
// Modell erzeugen
// ---------------------------------------------------------------------------
async function generate(forceFetch = false) {
  if (S.busy) return;
  S.busy = true;
  S.abort = new AbortController();
  $('#btn-build').disabled = true;
  try {
    // Wird der Ort der Kartenmitte gerade erst nachgefragt, kurz warten: Er steht auf dem Rahmen und im Dateinamen
    readForm();
    if (follower.job) busy('Ort der Karte nachsehen …', 0.01);
    await follower.settled(8000, S.abort.signal);
    if (S.abort.signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    const p = readForm();
    const res = await buildMap(S, p, { signal: S.abort.signal, forceFetch, busy, toast, onData: dataInfo, server: $('#server-select').value });
    dataInfo();
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: p.filaments.map((f) => f.color) });
    $('#preview-empty').classList.add('hidden');
    renderLegend();
    renderReport(res);
    syncDownloads();
    showTab('preview');
    const n = res.report.issues.length, wn = res.warnings.length;
    setStatus(`Modell fertig in ${fmtNum(res.meta.ms / 1000, 1)} s · ${n ? n + ' Fehler' : 'Prüfung ohne Fehler'}${wn ? ' · ' + wn + (wn === 1 ? ' Hinweis' : ' Hinweise') : ''}`);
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
  preview.setData(null);
  $('#preview-empty').classList.remove('hidden');
  $('#legend').innerHTML = '';
  $('#report').innerHTML = '<p class="hint">Noch kein Modell erzeugt.</p>';
  syncDownloads();
}

function renderLegend() {
  const p = S.builtParams || S.params;
  const used = new Map();
  for (const pl of S.built.plates) for (const o of pl.objects) for (const q of o.parts) {
    if (!used.has(q.slot)) used.set(q.slot, new Set());
    used.get(q.slot).add(q.name);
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
      : pl.towerBlocked ? `<b>Reinigungsturm aus</b> – er bräuchte mit Rand ${fmtNum(pl.tower.footW, 1)} × ${fmtNum(pl.tower.footD, 1)} mm und passt nicht mit auf die Platte; beim Druck auf die Farbwechsel achten (oder kleiner bzw. zweifarbig drucken)`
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
  const c = m.counts || {};
  $('#report').innerHTML = `
    <h2>Prüfbericht – ${esc(p.name || 'Stadtkarte')}</h2>
    <p class="hint">Maßstab 1:${fmtNum(m.ratio)} · Kartenausschnitt ${fmtNum(m.groundW)} × ${fmtNum(m.groundH)} m · Außenmaß ${fmtNum(m.dims.outerW, 1)} × ${fmtNum(m.dims.outerH, 1)} mm · Daten: ${fmtNum(c.buildings || 0)} Gebäude (${m.lod2 ? `${fmtNum(c.lod2 || 0)} amtlich, ` : ''}${fmtNum(c.estHeights || 0)} mit geschätzter Höhe), ${fmtNum(c.roads || 0)} Straßen${c.paths ? ` (davon ${fmtNum(c.paths)} Fuß- und Radwege)` : ''}, ${fmtNum(c.water || 0)} Gewässer, ${fmtNum(c.green || 0)} Grünflächen${m.sea ? ', Meer aus Küstenlinie' : ''} · Datenstand ${esc((S.osm && S.osm.timestamp) || '–')}</p>
    <div class="sum">
      <div class="kpi"><span>Material gesamt (Richtwert)</span><b>~${fmtNum(totalG)} g</b></div>
      <div class="kpi"><span>Druckzeit gesamt (Richtwert)</span><b>~${fmtTime(totalT)}</b></div>
      <div class="kpi"><span>Höhen</span><b>${fmtNum(m.heights.land, 1)} / ${fmtNum(m.heights.frame || 0, 1)} mm</b> Land / Rahmen</div>
      <div class="kpi"><span>Rechenzeit</span><b>${fmtNum(m.ms / 1000, 1)} s</b></div>
    </div>
    ${issues}${warns}
    ${extraInfo(m)}
    ${landmarkTable(m)}
    ${plates}
    <h3>So geht es weiter</h3>
    <ol>
      <li>„Bambu-Projekt (.3mf)“ herunterladen und in Bambu Studio mit <b>Datei → Projekt öffnen</b> laden (nicht importieren). Die Druckeinstellungen sind hinterlegt: Prozess „${esc(PRINT_PROCESS_LABEL)}“, für alle Teile 0,20 mm und Wandgenerator Arachne – nichts anpassen.</li>
      <li>Unter <b>Projekt-Filamente</b> die Farben prüfen bzw. mit dem AMS abgleichen.</li>
      <li>Platte slicen, in der Vorschau Farbwechsel und Zeit kontrollieren, drucken.</li>
    </ol>
    <p class="hint">Material und Zeit sind Richtwerte (Testschnitt-Kalibrierung, ±20 %). Verbindlich sind die Werte von Bambu Studio nach dem Slicen. Kartendaten © OpenStreetMap-Mitwirkende (ODbL)${m.credits && m.credits.length ? '; ' + esc(m.credits.join('; ')) : ''}. Die Quellenangaben gehören ins Angebot und auf den Beileger.</p>`;
}

/** Prüfbericht: Wahrzeichen auf der Karte mit Form, Höhe und Hinweis zu geschützten Namen. */
function landmarkTable(m) {
  const l = m.landmarks || [];
  if (!l.length) return '';
  const form = (x) => (x.art === 'eigen' ? 'selbst gebaut' : x.art === 'osm' ? 'aus OpenStreetMap' : x.gestreckt ? 'amtlich, Turm ergänzt' : 'amtlich');
  const at = new Set(((m.beside && m.beside.at) || []).map((x) => x.k));
  const note = (x) => [x.f > 1.01 ? `${fmtNum(x.f, 1)}-fach vergrößert` : '', at.has(x.k) ? (m.beside.move ? 'Markierung steht daneben' : 'Markierung ragt hinein') : '', x.zeigen ? '' : 'Name nicht verwenden'].filter(Boolean).join(', ');
  const rows = l.map((x) => `<tr><td>${esc(x.name)}</td><td>${form(x)}</td><td class="n">${x.mm ? fmtNum(x.mm, 1) + ' mm' : '–'}</td><td>${esc(note(x))}</td></tr>`).join('');
  return `<h3>Wahrzeichen auf der Karte</h3>
    <table id="wahrzeichen"><thead><tr><th>Bauwerk</th><th>Form</th><th>Höhe</th><th>Hinweis</th></tr></thead><tbody>${rows}</tbody></table>
    ${l.some((x) => !x.zeigen) ? '<p class="hint">„Name nicht verwenden“: Der Name ist als Marke eingetragen oder die Erlaubnis ist angefragt. Nicht in Titel, Suchwörter oder Werbung schreiben; Kund:innen sehen ihn auch nicht.</p>' : ''}`;
}

function extraInfo(m) {
  const out = [];
  const c = m.counts || {};
  if (m.lod2) {
    out.push(`${m.lod2.label || 'Amtliche 3D-Gebäude'}: ${fmtNum(c.lod2 || 0)} Gebäude mit ${flatRoofsOnly(m.lod2.sources || []) ? 'gemessenen Höhen (flache Dächer)' : 'echten Dachformen und gemessenen Höhen'}.${c.buildingsOsm ? ` ${fmtNum(c.buildingsOsm)} Gebäude, die dort fehlen (z. B. Neubauten), kommen aus OpenStreetMap${c.estHeights ? `, ${fmtNum(c.estHeights)} davon mit angenommener Höhe` : ''}.` : ''}`);
  } else if (!m.surface && S.builtParams && S.builtParams.laser && S.builtParams.laser.enabled && m.lod && !m.lod.blocks) {
    out.push(`Laserscan: ${S.laserNote || 'Für diesen Ausschnitt gibt es keine amtlichen 3D-Gebäude'} – die Gebäude kommen aus OpenStreetMap.`);
  }
  if (m.surface) {
    const q = m.surface, own = (q.steps || 0) + (q.planes || 0), roofs = (q.gabled || 0) + (q.hipped || 0) + own;
    out.push(`Häuser mit dem Laserscan vermessen (${q.label}): ${fmtNum(c.measured || 0)} von ${fmtNum(m.lod2 ? c.buildingsOsm || 0 : c.buildings || 0)} Gebäuden aus OpenStreetMap${roofs ? `, ${fmtNum(q.gabled || 0)} Satteldächer, ${fmtNum(q.hipped || 0)} Walmdächer, ${fmtNum(own)} Dächer mit eigener Form` : ''}.${q.low + q.trees > 0 ? ` ${fmtNum(q.low + q.trees)} waren nicht messbar (Neubau, Baumkronen) und behalten ihre Höhe aus OpenStreetMap.` : ''}${q.shift && (q.shift.dx || q.shift.dy) ? ` Lage des Laserscans um ${fmtNum(Math.hypot(q.shift.dx, q.shift.dy), 1)} m an die Grundrisse angepasst.` : ''}`);
  }
  if (m.lod2 && m.lod2.smallParts) out.push(`Sehr genaue Dächer: ${fmtNum(m.lod2.smallParts)} Dachflächen von Kaminen, Dachfenstern und kleinen Gauben (schmaler als 0,5 mm) gehen in der umgebenden Dachfläche auf – drucken ließen sie sich nicht. Alle anderen behalten ihre genaue Neigung.`);
  if (m.terrain && m.demLabel) out.push(`Geländedaten: ${m.demLabel}.`);
  if (m.heights && m.heights.markerLift) out.push(`Markierung ${fmtNum(m.heights.markerTop, 1)} mm hoch statt ${fmtNum(m.heights.markerLift.from, 1)} mm – die Gebäude daneben reichen bis ${fmtNum(m.heights.markerLift.buildings, 1)} mm, die Markierung steht 1 mm darüber.`);
  if (m.roofs) out.push(`${fmtNum(m.roofs)} Gebäude mit Sattel- oder Walmdach.`);
  if (m.lod && m.lod.blocks) out.push(`Maßstab 1:${fmtNum(m.ratio)}: Häuser zu Blöcken zusammengefasst, Nebenstraßen ausgedünnt${m.counts && m.counts.builtUp ? ', Siedlungsflächen statt Einzelgebäuden' : ''}.`);
  if (m.terrain) out.push(`Gelände: ${m.terrain.levels} Stufen zu je ${fmtNum(m.terrain.step, 1)} mm, Höhen von ${m.terrain.low} bis ${m.terrain.high} m, ${fmtNum(m.terrain.exaggeration, 1)}-fach überhöht${m.terrain.flatWater ? `, ${m.terrain.flatWater} Gewässer mit ebener Oberfläche` : ''}.`);
  if (m.credits && m.credits.length) out.push('Quellen: ' + m.credits.join(' · '));
  // Nutbreite nennen: Füße bzw. Ständer passen nur zu Karten mit derselben Rahmendicke (mit Gelände ist der Rahmen höher)
  const slot = m.heights && m.heights.footSlot ? ` Nut ${fmtNum(m.heights.footSlot, 1)} mm breit für den ${fmtNum(m.heights.frame, 1)} mm dicken Rahmen.` : '';
  // Farbe der Füße bzw. des Ständers (seit 3.0 wählbar: Weiß oder Schwarz)
  const bp = S.builtParams || S.params;
  const fc = ((bp.filaments || [])[((bp.slots && bp.slots.feet) || 1) - 1] || {}).label;
  const farbe = fc ? ` Farbe: ${fc}.` : '';
  if (m.stand === 'cradle' && bp.shape === 'heart') out.push(`Ständer fürs Herz: Die Flanken liegen in einer V-förmigen Nut, die Spitze hängt frei; die Karte steht 12° nach hinten geneigt.${slot}${farbe} Der Ständer ist auf die Breite des Herzens abgestimmt.`);
  else if (m.stand === 'cradle') out.push(`Ständer für den Kreis: Die Nut folgt dem runden Rand, die Karte steht 12° nach hinten geneigt.${slot}${farbe}${m.text && m.text.bottom ? ` Vorne ist die Kante ${fmtNum(m.standFront, 0)} mm hoch; der untere Text sitzt darüber (Versalhöhe ${fmtNum(m.text.bottom, 1)} mm).` : ''}`);
  if (m.stand === 'feet') out.push(`Standfüße:${slot}${farbe} Die Füße links und rechts neben den unteren Text stellen.`);
  return out.length ? `<p class="hint">${out.map(esc).join('<br>')}</p>` : '';
}

// ---------------------------------------------------------------------------
// Herunterladen
// ---------------------------------------------------------------------------
function baseName() {
  const n = (S.builtParams && S.builtParams.name) || 'Stadtkarte';
  return 'Stadtkarte_' + (fileSafe(n) || 'Karte');
}

async function get3mf() {
  return make3mfBytes(S, preview, busy);
}

async function dl3mf() {
  try { download(await get3mf(), baseName() + '.3mf', 'model/3mf'); } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

async function dlStl() {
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
  try {
    const mf = await get3mf();
    busy('STL-Dateien schreiben …', 0.7);
    const stl = { bytes: await makeStlZip(S) };
    busy('Vorschaubild …', 0.85);
    const png = await preview.snapshot('product', 1400, 1050, null, 'persp', 0xf1f4f6);
    const name = baseName();
    const rep = { ...S.built.report, warnings: S.built.warnings };
    const files = {
      [`${name}.3mf`]: [mf, { level: 0 }],
      [`${name}_STL_Einzelteile.zip`]: [stl.bytes, { level: 0 }],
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
    `Stadtkarte ${p.name ? p.name + ' ' : ''}– erzeugt mit dem Stadtkarten-Generator ${VERSION}`,
    `Erstellt: ${new Date().toLocaleString('de-DE')}`,
    `Mitte: ${p.center.lat.toFixed(6)}, ${p.center.lon.toFixed(6)} · Drehung ${p.rotation}° · Breite ${p.groundWidth} m · Maßstab 1:${m.ratio}`,
    '',
    'Inhalt:',
    '  *.3mf                  Projekt für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt)',
    '  *_STL_Einzelteile.zip  Jedes Teil als STL (Farbe im Dateinamen) + einfarbige Komplettdatei',
    '  vorschau.png           Ansicht des fertigen Produkts',
    '  pruefbericht.json      Netzprüfung, Filamentwechsel, Richtwerte',
    '  auftrag.json           Alle Einstellungen und die Kartendaten – im Generator oben links mit „Auftrag öffnen“ wieder laden',
    '',
    'Drucken:',
    ...printLines(S.built.report, p).map((l) => '  ' + l),
    '',
    'Kartendaten © OpenStreetMap-Mitwirkende, Lizenz ODbL (openstreetmap.org/copyright).',
    ...(m.credits || []),
    ...(m.lod2 ? [`Gebäude: amtliche 3D-Gebäude (${m.lod2.label}); fehlende Gebäude aus OpenStreetMap.`] : []),
    ...(m.surface ? [`Gebäude: Grundrisse aus OpenStreetMap, Höhen und Dachformen vermessen (${m.surface.label}).`] : []),
    ...((m.landmarks || []).length ? [`Wahrzeichen: ${m.landmarks.map((x) => x.name + (x.zeigen ? '' : ' (Name nicht in Titel oder Werbung verwenden)')).join(', ')}. Formen vereinfacht, teils aus OpenStreetMap, teils selbst gebaut.`] : []),
    'Alle Daten wurden für das Modell vereinfacht, Gebäude und Gelände überhöht.',
    'Die Quellenangabe gehört ins Angebot, auf den Beileger und (eingeprägt) auf die Rückseite.',
  ].join('\r\n');
}

function saveOrder() {
  const p = readForm();
  const name = 'Auftrag_' + (fileSafe(p.name) || 'Karte');
  download(new Blob([orderJson(p, true)], { type: 'application/json' }), name + '.json', 'application/json');
}

async function loadOrder(file) {
  try {
    const order = await readOrderFile(file);
    // Auftrag eines anderen Generators (z. B. Lithophanie): dort öffnen
    if (order.produkt !== 'stadtkarte') { await openInTool(order); return; }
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
    setStatus('Auftrag geladen – „Modell erzeugen“ rechnet die Karte.');
    S.auftrag = r.auftrag;
    showCustomerBox(S.auftrag);
    writeForm();
    const plan = refreshSelection();
    mapView.fitTo(plan, true);
    // beim Öffnen direkt nach dem Seitenstart steht die Kartengröße evtl. noch nicht fest
    mapView.invalidate();
    setTimeout(() => mapView.fitTo(plan, true), 80);
    dataInfo();
    // Aufträge bis 2.8 konnten einen falschen Ort tragen (z. B. „Wismar“ für eine Karte in Hamburg)
    follower.check(S.params.center.lat, S.params.center.lon, true);
    toast((r.auftrag ? `Kundenauftrag ${r.auftrag.nummer || ''} geladen` : 'Auftrag geladen') + (r.withOsm ? ` (mit Kartendaten${r.withLaser ? ' und Laserscan-Daten' : ''} – kein neuer Abruf nötig).` : '.'), r.auftrag ? 6000 : 3500);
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
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('stadtkarte.params') || 'null');
    if (saved) S.params = withDefaults(saved);
    // Seit 2.5 ist Gelände Standard wie in der Kundenversion: ein gespeicherter Stand von vorher bekommt es
    // einmal eingeschaltet, danach gilt die eigene Wahl.
    if (saved && !localStorage.getItem('stadtkarte.gelaende-standard')) S.params.terrain.enabled = true;
    localStorage.setItem('stadtkarte.gelaende-standard', '2.5');
    // Seit 2.7 sind Fuß- und Radwege Standard wie in der Kundenversion (nur bis 1:8.000): ebenso einmal
    // eingeschaltet, danach gilt die eigene Wahl.
    if (saved && !localStorage.getItem('stadtkarte.wege-standard')) S.params.include.footways = true;
    localStorage.setItem('stadtkarte.wege-standard', '2.7');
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
  $('#preset').innerHTML += Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  $('#server-select').innerHTML = OVERPASS_SERVERS.map((s) => `<option value="${s.url}">${esc(s.name)}</option>`).join('');

  mapView = new MapView($('#map'), {
    onCenter: (ll, done) => {
      S.params.center = { lat: ll.lat, lon: ll.lng };
      refreshSelection();
      if (done) { paramsChanged(true, true); follower.moved(ll.lat, ll.lng); }
    },
    onMarker: (ll, done) => {
      S.params.marker.lat = ll.lat;
      S.params.marker.lon = ll.lng;
      if (done) paramsChanged(true, true);
    },
  });
  preview = new Preview($('#view3d'));
  // Draco-Dekoder für die 3D-Kacheln der Schweiz: eingebettet, wird erst bei Bedarf gestartet
  setDracoSource({
    get js() { return $('#draco-js').textContent; },
    get wasm() { const bin = atob($('#draco-b64').textContent.trim()); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; },
  });
  if (location.protocol === 'file:') $('#file-banner').classList.remove('hidden');

  writeForm();
  const plan = refreshSelection();
  mapView.fitTo(plan, true);
  // Gespeicherter Stand: einmal nachsehen, ob der Ort noch zur Kartenmitte passt; neuer Besuch: Rostock ist bekannt
  if (saved && S.params.name) follower.check(S.params.center.lat, S.params.center.lon);
  else if (saved) follower.moved(S.params.center.lat, S.params.center.lon);
  else follower.known(S.params.center.lat, S.params.center.lon);

  $('#form').addEventListener('input', (e) => {
    if (e.target.id === 'q') return;
    if (e.target.dataset.p === 'groundWidth') $('#gw-range').value = e.target.value;
    // von Hand eingegeben: bleibt bei neuen Adressen stehen; geleert: wieder automatisch
    if (e.target.dataset.p === 'text.top') S.params.text.topManual = e.target.value.trim() !== '';
    if (e.target.dataset.p === 'text.bottom') S.params.text.bottomManual = e.target.value.trim() !== '';
    if (e.target.dataset.p === 'name') S.params.nameManual = e.target.value.trim() !== '';
    paramsChanged();
  });
  $('#form').addEventListener('change', (e) => {
    if (e.target.id === 'preset') { applyPreset(e.target.value); e.target.value = ''; return; }
    if (e.target.dataset.p === 'marker.enabled' && e.target.checked) {
      // Einschalten: ohne gültigen eigenen Punkt steht die Markierung in der Kartenmitte
      const m = S.params.marker;
      readForm();
      if (m.lat != null && !markerInside(planGeometry(S.params), m)) { m.lat = null; m.lon = null; }
    }
    if (e.target.dataset.p && e.target.dataset.p.startsWith('filaments.')) { readForm(); renderSlots(); }
    // Füße in der Liste „Bauteile“ umgestellt: Umschalter Weiß/Schwarz folgt (andere Farbe: keiner gewählt)
    if (e.target.dataset.p === 'slots.feet' || (e.target.dataset.p && e.target.dataset.p.startsWith('filaments.'))) {
      readForm();
      S.params.mount.feetColor = feetColorOf(S.params.filaments, S.params.slots.feet);
      $('[data-p="mount.feetColor"]').value = S.params.mount.feetColor;
      syncSegs();
    }
    paramsChanged(true, true);
  });
  $('#gw-range').addEventListener('input', (e) => {
    $('[data-p="groundWidth"]').value = e.target.value;
  });
  for (const g of $$('[data-seg]')) {
    for (const b of g.querySelectorAll('button')) b.addEventListener('click', () => {
      $(`[data-p="${g.dataset.seg}"]`).value = b.dataset.v;
      for (const x of g.querySelectorAll('button')) x.classList.toggle('on', x === b);
      // Wer eine Form der Markierung wählt, will sie auch sehen
      if (g.dataset.seg === 'marker.kind') $('[data-p="marker.enabled"]').checked = true;
      // Farbe der Standfüße: Slot der Füße mitziehen (Liste „Bauteile“)
      if (g.dataset.seg === 'mount.feetColor') {
        const slot = feetSlot(S.params.filaments, b.dataset.v);
        if (slot) $('[data-p="slots.feet"]').value = String(slot);
      }
      paramsChanged(true, true);
    });
  }
  for (const b of $$('#shape-seg button')) b.addEventListener('click', () => {
    $('[data-p="shape"]').value = b.dataset.shape;
    for (const x of $$('#shape-seg button')) x.classList.toggle('on', x === b);
    paramsChanged(true, true);
    mapView.fitTo(refreshSelection());
  });
  $('#btn-search').addEventListener('click', doSearch);
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
  $('#btn-center').addEventListener('click', () => { S.params.center = mapView.viewCenter(); refreshSelection(); paramsChanged(true, true); follower.moved(S.params.center.lat, S.params.center.lon); });
  $('#btn-north').addEventListener('click', () => { $('[data-p="rotation"]').value = 0; paramsChanged(true, true); });
  $('#btn-coords').addEventListener('click', () => {
    const m = S.params.marker;
    const lat = m.enabled && m.lat != null ? m.lat : S.params.center.lat;
    const lon = m.enabled && m.lon != null ? m.lon : S.params.center.lon;
    $('[data-p="text.bottom"]').value = fmtCoord(lat, lon);
    S.params.text.bottomManual = true;
    paramsChanged();
  });
  $('#btn-marker-center').addEventListener('click', () => { S.params.marker.lat = null; S.params.marker.lon = null; S.params.marker.enabled = true; writeForm(); paramsChanged(true, true); });
  $('#btn-marker-search').addEventListener('click', () => {
    if (!S.search) { toast('Erst einen Ort suchen.'); return; }
    S.params.marker.lat = S.search.lat; S.params.marker.lon = S.search.lon; S.params.marker.enabled = true; writeForm(); paramsChanged(true, true);
  });
  $('#btn-fil-add').addEventListener('click', () => {
    if (S.params.filaments.length >= 4) { toast('Höchstens 4 Filamente (AMS).'); return; }
    S.params.filaments.push({ color: '#9B9EA0', label: 'Grau', kind: 'PLA-Matte' }); // Ash Gray aus der Standardpalette (seit 3.0)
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
  $('#btn-refetch').addEventListener('click', () => { if (S.busy) return; S.osm = null; S.lod2 = null; S.surf = null; S.ldem = null; S.dem = null; dataInfo(); generate(true); });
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
  bindOrderButton('stadtkarte', (json) => { showTab('map'); openOrder(json); }, (t) => toast(t, 7000));
  bindOrderDrop('stadtkarte', (json) => { showTab('map'); openOrder(json); }, (t) => toast(t, 7000), $('#drop'));
  pickupHandover('stadtkarte').then((h) => { if (h) openOrder(h.json); }).catch((e) => toast('Übergabe des Auftrags fehlgeschlagen: ' + e.message, 7000));
  for (const b of $$('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const b of $$('#view-seg button')) b.addEventListener('click', () => {
    for (const x of $$('#view-seg button')) x.classList.toggle('on', x === b);
    preview.show(b.dataset.view, true);
  });
  $('#btn-top').addEventListener('click', () => preview.top());
  $('#btn-persp').addEventListener('click', () => preview.persp());
  $('#chk-colors').addEventListener('change', (e) => preview.recolor((S.builtParams || S.params).filaments.map((f) => f.color), e.target.checked));
  setStatus('Bereit. Ort suchen, Ausschnitt einstellen, „Modell erzeugen“.');
  window.__app = { S, generate, planGeometry, preview, mapView, showTab, writeForm, paramsChanged, probeLaser, openOrder };
}

document.addEventListener('DOMContentLoaded', init);
