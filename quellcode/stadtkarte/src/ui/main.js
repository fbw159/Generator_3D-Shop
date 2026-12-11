// main.js – Oberfläche des Stadtkarten-Generators.
import { zipSync, strToU8 } from 'fflate';
import { DEFAULTS, withDefaults, planGeometry, bboxCovers, fmtCoord, VERSION } from '../core/model.js';
import { buildQuery, OVERPASS_SERVERS } from '../core/osm.js';
import { DETAIL_RANK } from '../core/features.js';
import { fetchDem, chooseZoom, TERRAIN_CREDIT, makeSampler } from '../core/terrain.js';
import { aggregation } from '../core/buildings.js';
import { candidates, probeBuildings, loadBuildings, loadTerrain, BUILDING_SOURCES } from '../core/laserdata.js';
import { loadDecoder, setDracoSource } from '../core/decoders.js';
import { MapView } from './mapview.js';
import { Preview } from './preview.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (v, d = 0) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---------------------------------------------------------------------------
// Farbvorlagen (Bambu PLA Basic/Matte)
// ---------------------------------------------------------------------------
const PRESETS = {
  klassisch: {
    label: 'Klassisch – Weiß, Blau, Anthrazit, Grün',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA'], ['#545454', 'Dunkelgrau', 'PLA'], ['#3F8E43', 'Grün', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  matt: {
    label: 'Matt elegant – Elfenbein, Eisblau, Anthrazit',
    filaments: [['#F2EEE4', 'Elfenbein matt', 'PLA-Matte'], ['#A3D8E1', 'Eisblau matt', 'PLA-Matte'], ['#3B3B3B', 'Anthrazit matt', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  nacht: {
    label: 'Nacht – Schwarz, Blau, Gold',
    filaments: [['#000000', 'Schwarz', 'PLA'], ['#0A2989', 'Blau', 'PLA'], ['#E4BD68', 'Gold', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 3, marker: 3, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  zweifarbig: {
    label: 'Zweifarbig – Weiß mit blauem Wasser',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 1, rail: 1, green: 1, buildings: 1, marker: 2, markerCap: 2, frame: 1, text: 2, feet: 1 },
  },
  einfarbig: {
    label: 'Einfarbig – nur Relief',
    filaments: [['#F4F4F4', 'Weiß', 'PLA']],
    slots: { base: 1, land: 1, water: 1, roads: 1, rail: 1, green: 1, buildings: 1, marker: 1, markerCap: 1, frame: 1, text: 1, feet: 1 },
  },
  romantik: {
    label: 'Herz – Weiß, Blau, Rot, Grau',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA'], ['#C12E1F', 'Rot', 'PLA'], ['#8E9089', 'Grau', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 4, rail: 4, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
};

const SLOT_ROWS = [
  ['base', 'Sockel'], ['land', 'Land'], ['water', 'Wasser'], ['roads', 'Straßen'], ['rail', 'Bahn'], ['green', 'Grünflächen'],
  ['buildings', 'Gebäude'], ['marker', 'Markierung'], ['markerCap', 'Markierung oben'], ['frame', 'Rahmen'], ['text', 'Schrift'], ['feet', 'Standfüße'],
];
const KINDS = [['PLA', 'PLA Basic'], ['PLA-Matte', 'PLA Matte'], ['PETG-HF', 'PETG HF']];

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
const S = {
  params: withDefaults({}),
  osm: null, // { bbox, text, server, fetched, timestamp, bytes, detail }
  dem: null, // Höhendaten { bbox, z, tx0, ty0, w, h, data }
  lod2: null, // Laserscan: amtliche 3D-Gebäude { bbox, fetched, data (laserdata.loadBuildings oder null) }
  ldem: null, // Laserscan: Gelände { bbox, cellM, fetched, dem (laserdata.loadTerrain oder null) }
  search: null,
  worker: null,
  built: null,
  busy: false,
  abort: null,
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
  for (const el of $$('.not-circle')) el.classList.toggle('hidden', p.shape === 'circle');
  const fh2 = mode === 'none' ? ''
    : p.shape === 'circle' ? (p.mount.feet ? 'Der Kreis steht in einem Ständer, dessen Nut dem runden Rand folgt. Der untere Text wird dafür kleiner und sitzt über der vorderen Kante des Ständers.' : 'Beim Kreis gibt es statt zweier Füße einen Ständer, dessen Nut dem runden Rand folgt.')
      : p.mount.feet ? 'Die beiden Füße links und rechts neben den unteren Text stellen, möglichst weit außen.' : '';
  $('#feet-hint').textContent = fh2;
  for (const el of $$('.terrain-on')) el.classList.toggle('hidden', !(p.terrain && p.terrain.enabled));
  $('#terrain-src').textContent = p.laser && p.laser.enabled
    ? 'Höhendaten: wo vorhanden aus dem Laserscan-Geländemodell der Vermessung (siehe Laserscan oben), sonst EU-DEM (Copernicus), SRTM (USGS) über Terrain Tiles.'
    : 'Höhendaten: EU-DEM (Copernicus), SRTM (USGS) über Terrain Tiles.';
  $('#feet-label').textContent = p.shape === 'circle' ? 'Ständer zum Hinstellen' : 'Zwei Standfüße';
  const ft = $('#slot-grid [data-slot="feet"] .t');
  if (ft) ft.textContent = p.shape === 'circle' ? 'Ständer' : 'Standfüße';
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
  set('shape', esc(`${shapeName(p.shape)}, ${fmtNum(d.outerW)}${p.shape === 'rect' ? ' × ' + fmtNum(d.outerH) : ''} mm`));
  const fm = { integrated: 'Einteilig', separate: 'Bilderrahmen', none: 'Ohne Rahmen' }[p.frame.mode];
  const mounts = p.frame.mode === 'none' ? [] : [p.mount.keyholes ? 'Wand' : null, p.mount.feet ? (p.shape === 'circle' ? 'Ständer' : 'Füße') : null].filter(Boolean);
  set('frame', esc([fm, ...mounts].join(', ')));
  set('text', esc(p.text.top || p.text.bottom ? [p.text.top, p.text.bottom].filter(Boolean).join(' / ') : 'ohne Text'));
  const mk = { heart: 'Herz', star: 'Stern', dot: 'Punkt', pin: 'Pin' }[p.marker.kind] || '';
  set('marker', esc(p.marker.enabled ? `${mk}, ${p.marker.lat == null ? 'Kartenmitte' : 'eigener Punkt'}` : 'aus'));
  const inc = p.include;
  const items = [p.laser && p.laser.enabled ? 'Laserscan' : null, inc.buildings !== false ? (p.roofs === 'off' ? 'Gebäude' : 'Gebäude mit Dächern') : null, p.terrain && p.terrain.enabled ? 'Gelände' : null].filter(Boolean);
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

function applyPreset(key) {
  const pr = PRESETS[key];
  if (!pr) return;
  S.params.filaments = pr.filaments.map(([color, label, kind]) => ({ color, label, kind }));
  S.params.slots = { ...pr.slots };
  writeForm();
  paramsChanged(false);
}

// ---------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------
let mapView, preview;

function refreshSelection() {
  const plan = planGeometry(S.params);
  mapView.setSelection(plan, S.params);
  const d = plan.dims;
  const mmPerM = plan.scale;
  $('#scale-info').innerHTML = `Maßstab <b>1:${fmtNum(plan.ratio)}</b>, 1 mm auf der Karte sind ${fmtNum(1 / mmPerM, 1)} m.<br>Kartenfläche ${fmtNum(d.innerW, 0)} × ${fmtNum(d.innerH, 0)} mm für ${fmtNum(plan.groundW)} × ${fmtNum(plan.groundH)} m Gelände.`;
  const covered = S.osm && bboxCovers(S.osm.bbox, plan.bbox) && (DETAIL_RANK[S.osm.detail || 'full'] >= DETAIL_RANK[plan.detail]);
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
  if (m > 8 && inc.footways) out.push('Fuß- und Radwege entfallen');
  return out.length ? `Bei 1:${fmtNum(plan.ratio)} wird vereinfacht: ${out.join(', ')}.` : '';
}

function shapeName(s) {
  return { square: 'Quadrat', rect: 'Rechteck', circle: 'Kreis', hex: 'Sechseck' }[s] || s;
}

let saveTimer = null;
// commit: eine Eingabe ist abgeschlossen (nicht bei jedem Tastendruck) – erst dann wird die
// Markierung geprüft, sonst ginge ein fester Punkt beim Tippen einer Zahl verloren.
function paramsChanged(rebuildHint = true, commit = false) {
  readForm();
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

/** Liegt die Markierung (eigener Punkt) noch im Ausschnitt? Sonst zurück in die Mitte. */
function markerInside(plan, m) {
  if (m.lat == null || m.lon == null) return true;
  const [x, y] = plan.proj.toMM(m.lat, m.lon);
  const d = plan.dims, r = (m.size || 7) / 2 + 0.8;
  if (S.params.shape === 'circle') return Math.hypot(x, y) <= d.innerW / 2 - r;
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
  const m = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (m) {
    const lat = parseFloat(m[1].replace(',', '.')), lon = parseFloat(m[2].replace(',', '.'));
    if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
      pickResult({ lat, lon, name: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, place: '' });
      ul.innerHTML = '';
      return;
    }
  }
  ul.innerHTML = '<li>Suche …</li>';
  let items = [];
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=de&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    items = j.map((x) => ({ lat: +x.lat, lon: +x.lon, name: x.display_name, place: placeName(x.address || {}, x.name), type: x.type }));
  } catch (e) {
    try {
      const r = await fetch(`https://photon.komoot.io/api/?limit=8&lang=de&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      items = (j.features || []).map((f) => {
        const pr = f.properties || {};
        const name = [pr.name, pr.street && (pr.street + (pr.housenumber ? ' ' + pr.housenumber : '')), pr.postcode, pr.city, pr.country].filter(Boolean).join(', ');
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], name, place: pr.city || pr.name || '' };
      });
    } catch (e2) {
      ul.innerHTML = `<li>Suche nicht erreichbar (${esc(e.message)}). Koordinaten eingeben, z. B. „54.0887, 12.1405“.</li>`;
      return;
    }
  }
  if (!items.length) { ul.innerHTML = '<li>Nichts gefunden.</li>'; return; }
  ul.innerHTML = items.map((it, i) => `<li data-i="${i}">${esc(it.name.split(',').slice(0, 2).join(','))}<small>${esc(it.name.split(',').slice(2).join(',').trim())}</small></li>`).join('');
  ul.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => {
    ul.querySelectorAll('li').forEach((x) => x.classList.remove('on'));
    li.classList.add('on');
    pickResult(items[+li.dataset.i]);
  }));
}

function placeName(a, fallback) {
  return a.city || a.town || a.village || a.municipality || a.suburb || a.county || fallback || '';
}

function pickResult(it) {
  S.search = it;
  S.params.center = { lat: it.lat, lon: it.lon };
  // Markierung folgt der Kartenmitte (die jetzt auf dem Treffer liegt); festhalten mit „Auf Suchergebnis“
  S.params.marker.lat = null;
  S.params.marker.lon = null;
  if (it.place && (!S.params.text.top || S.params.text.top === DEFAULTS.text.top || S.params.text.top === (S.lastAutoTitle || ''))) {
    S.params.text.top = it.place.toUpperCase();
    S.lastAutoTitle = S.params.text.top;
  }
  if (it.place && (!S.params.name || S.params.name === DEFAULTS.name || S.params.name === (S.lastAutoName || ''))) {
    S.params.name = it.place;
    S.lastAutoName = it.place;
  }
  writeForm();
  const plan = refreshSelection();
  mapView.fitTo(plan);
  paramsChanged(false);
}

// ---------------------------------------------------------------------------
// Datenabruf (Overpass)
// ---------------------------------------------------------------------------
function expandBbox(b, f) {
  const dl = (b[2] - b[0]) * f, dn = (b[3] - b[1]) * f;
  return [b[0] - dl, b[1] - dn, b[2] + dl, b[3] + dn];
}

/** Wartet ms Millisekunden; bricht mit AbortError ab, wenn signal abgebrochen wird. */
function sleep(ms, signal) {
  return new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Abgebrochen', 'AbortError')); }, { once: true });
  });
}

/** Fehlermeldung aus einer Overpass-Antwort im HTML-Format („runtime error: …“). */
function overpassError(text) {
  const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const m = plain.match(/Error\s*:\s*(.{0,140})/i);
  return m ? m[1].trim() : 'Antwort ist kein JSON';
}

async function fetchOsm(bbox, signal, detail = 'full') {
  const q = buildQuery(bbox, { detail });
  const sel = $('#server-select').value;
  const order = [OVERPASS_SERVERS.find((s) => s.url === sel), ...OVERPASS_SERVERS.filter((s) => s.url !== sel)].filter(Boolean);
  // Die öffentlichen Overpass-Server sind oft kurz ausgelastet: alle Server der Reihe nach,
  // dann nach einer Pause noch zweimal (8 s, 16 s)
  let errors = [];
  for (let round = 0; round < 3; round++) {
    if (round > 0) {
      for (let sec = 8 * round; sec > 0; sec--) {
        busy(`Die Kartenserver sind gerade ausgelastet – neuer Versuch in ${sec} s …`, 0.02);
        await sleep(1000, signal);
      }
    }
    errors = [];
    for (const srv of order) {
      try {
        busy(`Kartendaten laden (${srv.name}) …`, 0.02);
        const r = await fetch(srv.url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal });
        if (!r.ok) throw new Error(`antwortet mit ${r.status}${r.status === 429 ? ' (zu viele Anfragen)' : r.status === 504 || r.status === 502 ? ' (ausgelastet)' : ''}`);
        const reader = r.body.getReader();
        const chunks = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          busy(`Kartendaten laden (${srv.name}) … ${fmtNum(got / 1e6, 1)} MB`, Math.min(0.3, 0.02 + got / 6e7));
        }
        const buf = new Uint8Array(got);
        let o = 0;
        for (const c of chunks) { buf.set(c, o); o += c.length; }
        const text = new TextDecoder().decode(buf);
        if (!text.trim().startsWith('{')) throw new Error(overpassError(text));
        const head = text.slice(0, 2000);
        const remark = (text.slice(-3000).match(/"remark"\s*:\s*"([^"]+)"/) || [])[1];
        if (remark && /error|timed out|out of memory/i.test(remark)) throw new Error(remark);
        const ts = (head.match(/"timestamp_osm_base"\s*:\s*"([^"]+)"/) || [])[1] || '';
        return { bbox, text, server: srv.url, fetched: new Date().toISOString(), timestamp: ts, bytes: got, detail };
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        errors.push(`${srv.name.replace(/ \(Standard\)$/, '')}: ${e.message}`);
      }
    }
  }
  throw new Error(`Kartendaten konnten nicht geladen werden (${errors.join('; ')}). Bitte in ein paar Minuten noch einmal versuchen.`);
}

function dataInfo() {
  const el = $('#data-info');
  if (!S.osm) { el.textContent = 'Noch keine Daten geladen.'; mapView.setDataBox(null); return; }
  const srv = OVERPASS_SERVERS.find((s) => s.url === S.osm.server);
  let t = `Geladen: ${fmtNum(S.osm.bytes / 1e6, 1)} MB von ${srv ? srv.name : S.osm.server}, Datenstand ${S.osm.timestamp ? S.osm.timestamp.replace('T', ' ').replace('Z', ' UTC') : 'unbekannt'}.`;
  if (S.lod2 && S.lod2.data) t += ` Laserscan: ${fmtNum(S.lod2.data.buildings.length)} amtliche 3D-Gebäude (${S.lod2.data.label}).`;
  if (S.ldem && S.ldem.dem) t += ` Gelände: ${S.ldem.dem.label}.`;
  el.textContent = t;
  mapView.setDataBox(S.osm.bbox);
}

// ---------------------------------------------------------------------------
// Laserscan: amtliche 3D-Gebäude und Geländemodelle (laserdata.js)
// ---------------------------------------------------------------------------
/** Gibt es bei diesem Maßstab Einzelhäuser (dann passen die amtlichen 3D-Gebäude)? */
const singleHouses = (plan) => !aggregation(plan.mpmm);
/** Rasterweite des Geländes im Modell in Metern (wie model.js: Zelle ≈ Kartenbreite / 260). */
const terrainCellM = (plan) => Math.min(2, Math.max(0.5, plan.dims.innerW / 260)) / plan.scale;
/** Größte Kartenbreite mit Einzelhäusern (1:11.000) für die gewählte Form und Größe. */
const maxSingleWidth = (plan) => Math.floor((11 * plan.dims.innerW) / 50) * 50;

let probeTimer = null, probeSeq = 0;
function scheduleProbe() {
  clearTimeout(probeTimer);
  probeTimer = setTimeout(probeLaser, 700);
}

function laserRow(kind, text, src) {
  const ic = { ok: '✓', no: '–', warn: '!', busy: '…' }[kind];
  return `<div class="row ${kind === 'busy' ? 'busy' : kind}"><span class="ic">${ic}</span><span>${text}${src ? ` <span class="src">${src}</span>` : ''}</span></div>`;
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
  const single = singleHouses(plan);
  const rows = [];
  if (p.include.buildings === false) rows.push(laserRow('no', 'Gebäude sind ausgeschaltet.'));
  else if (!c.buildings.length) rows.push(laserRow('no', 'Keine amtlichen 3D-Gebäude für diesen Ort – Gebäude aus OpenStreetMap.'));
  else if (!single) rows.push(laserRow('warn', `Bei 1:${fmtNum(plan.ratio)} werden Häuser zu Blöcken zusammengefasst – dafür Gebäude aus OpenStreetMap. Amtliche 3D-Gebäude bis etwa 1:11.000 (hier bis ${fmtKm(maxSingleWidth(plan))} Kartenbreite).`));
  else rows.push(null);
  const tRow = c.terrain.length
    ? laserRow('ok', `Gelände: ${c.terrain.map((t) => esc(t.label)).join(' · ')}`, p.terrain && p.terrain.enabled ? '' : '(wird genutzt, wenn „Gelände als Höhenrelief“ an ist)')
    : laserRow('no', 'Kein Laserscan-Gelände für diesen Ort – Höhen aus EU-DEM/SRTM (Terrain Tiles).');
  const render = (bRow) => { el.innerHTML = (bRow || '') + rows.filter(Boolean).join('') + tRow; };
  if (rows[0] !== null) { render(''); return; }
  render(laserRow('busy', 'Prüfe amtliche 3D-Gebäude …'));
  const found = [];
  for (const src of c.buildings) {
    try {
      const r = await probeBuildings(src, plan.bbox);
      if (r.tiles) found.push(src);
    } catch (e) { /* Dienst gerade nicht erreichbar: unten als Hinweis */ }
    if (seq !== probeSeq) return;
  }
  render(found.length
    ? laserRow('ok', `3D-Gebäude: ${found.map((f) => esc(f.label)).join(' · ')}`, `${flatRoofsOnly(found) ? 'gemessene Gebäudehöhen (flache Dächer)' : 'echte Dachformen und gemessene Höhen'}; fehlende Gebäude aus OpenStreetMap`)
    : laserRow('no', 'Für diesen Ausschnitt liefern die Dienste keine 3D-Gebäude – Gebäude aus OpenStreetMap.'));
}

/** Nur Quellen mit Gebäudehöhe ohne Dachform (LoD1, z. B. Frankreich)? */
function flatRoofsOnly(srcs) {
  return srcs.length > 0 && srcs.every((s) => (typeof s === 'string' ? BUILDING_SOURCES.find((b) => b.id === s) || {} : s).kind === 'wfs-lod1');
}

function laserCtx(signal, base) {
  return {
    signal,
    loadDecoder,
    onProgress: (t, f) => busy(t, base + (f || 0) * 0.08),
    onWarn: (t) => console.warn('Laserscan:', t),
  };
}

/** Amtliche 3D-Gebäude laden bzw. aus dem Zwischenspeicher nehmen. Ergebnis: Daten oder null. */
async function ensureLod2(plan, signal) {
  if (S.lod2 && bboxCovers(S.lod2.bbox, plan.bbox)) return S.lod2.data;
  busy('Amtliche 3D-Gebäude suchen …', 0.04);
  const bbox = expandBbox(plan.bbox, 0.04);
  const data = await loadBuildings(bbox, laserCtx(signal, 0.04));
  S.lod2 = { bbox, fetched: new Date().toISOString(), data };
  return data;
}

/** Laserscan-Gelände laden (Lücken mit Terrain Tiles gefüllt) bzw. aus dem Zwischenspeicher. */
async function ensureLaserDem(plan, signal) {
  const cellM = terrainCellM(plan);
  if (S.ldem && bboxCovers(S.ldem.bbox, plan.bbox) && S.ldem.cellM <= cellM * 1.05) return S.ldem.dem;
  busy('Gelände aus dem Laserscan laden …', 0.2);
  const bbox = expandBbox(plan.bbox, 0.05);
  const dem = await loadTerrain(bbox, cellM, { ...laserCtx(signal, 0.2), makeSampler, fallback: () => fetchDem(bbox, { signal }) });
  S.ldem = { bbox, cellM, fetched: new Date().toISOString(), dem };
  return dem;
}

/** Kopie eines Höhenmodells für den Rechenprozess (Zahlenfelder werden übertragen). */
function demForWorker(dem, transfer) {
  if (!dem) return null;
  if (dem.kind === 'stack') return { ...dem, layers: dem.layers.map((l) => demForWorker(l, transfer)) };
  const data = dem.data.slice();
  transfer.push(data.buffer);
  return { ...dem, data };
}

// Auftragsdatei: Zahlenfelder als Base64
const packReplacer = (k, v) => (v instanceof Float32Array ? { __f32: f32ToB64(v) } : v);
const unpack = (o) => {
  if (Array.isArray(o)) return o.map(unpack);
  if (o && typeof o === 'object') {
    if (typeof o.__f32 === 'string') return b64ToF32(o.__f32);
    const r = {};
    for (const [k, v] of Object.entries(o)) r[k] = unpack(v);
    return r;
  }
  return o;
};

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------
let wasmBytes = null, fontsData = null, workerUrl = null;

function loadAssets() {
  if (!wasmBytes) {
    const b64 = $('#wasm-b64').textContent.trim();
    const bin = atob(b64);
    wasmBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) wasmBytes[i] = bin.charCodeAt(i);
  }
  if (!fontsData) {
    const j = JSON.parse($('#fonts-data').textContent);
    fontsData = {
      kern: j.kern,
      fonts: j.fonts.map((f) => {
        const bin = atob(f.b64);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        return { id: f.id, label: f.label, bytes: u };
      }),
    };
  }
  if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([$('#worker-src').textContent], { type: 'text/javascript' }));
}

function newWorker() {
  if (S.worker) S.worker.terminate();
  loadAssets();
  const w = new Worker(workerUrl);
  S.worker = w;
  const pending = new Map();
  let seq = 0;
  w.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'progress') { busy(m.step + ' …', 0.32 + m.frac * 0.62); return; }
    const key = m.id != null ? m.id : m.type === 'ready' ? 'init' : 'build';
    const pr = pending.get(key);
    if (!pr) return;
    pending.delete(key);
    if (m.type === 'error') pr.reject(new Error(m.message));
    else pr.resolve(m);
  };
  w.onerror = (e) => {
    for (const pr of pending.values()) pr.reject(new Error(e.message || 'Fehler im Rechenprozess'));
    pending.clear();
  };
  w.call = (msg, transfer = [], key = null) => new Promise((resolve, reject) => {
    const k = key || ++seq;
    if (!key) msg.id = k;
    pending.set(k, { resolve, reject });
    w.postMessage(msg, transfer);
  });
  return w.call({
    type: 'init',
    wasm: wasmBytes.slice().buffer,
    kern: fontsData.kern,
    fonts: fontsData.fonts.map((f) => ({ id: f.id, label: f.label, data: f.bytes.slice().buffer })),
  }, [], 'init').then(() => w);
}

// ---------------------------------------------------------------------------
// Modell erzeugen
// ---------------------------------------------------------------------------
async function generate(forceFetch = false) {
  if (S.busy) return;
  const p = readForm();
  const plan = planGeometry(p);
  S.busy = true;
  S.abort = new AbortController();
  $('#btn-build').disabled = true;
  try {
    const fresh = S.osm && bboxCovers(S.osm.bbox, plan.bbox) && DETAIL_RANK[S.osm.detail || 'full'] >= DETAIL_RANK[plan.detail];
    if (forceFetch || !fresh) {
      if (plan.groundW > 5000) toast(`Der Ausschnitt ist ${fmtNum(plan.groundW / 1000, 1)} km breit – das Laden kann eine Weile dauern.`, 5000);
      S.osm = await fetchOsm(expandBbox(plan.bbox, 0.15), S.abort.signal, plan.detail);
      dataInfo();
    }
    const laser = !!(p.laser && p.laser.enabled);
    let lod2 = null;
    S.laserNote = null;
    if (laser && singleHouses(plan) && p.include.buildings !== false && candidates(plan.bbox).buildings.length) {
      try {
        lod2 = await ensureLod2(plan, S.abort.signal);
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        S.laserNote = `Die amtlichen 3D-Gebäude waren nicht erreichbar (${e.message})`;
        toast('Amtliche 3D-Gebäude konnten nicht geladen werden (' + e.message + ') – die Gebäude kommen aus OpenStreetMap.', 8000);
      }
    }
    let dem = null;
    if (p.terrain && p.terrain.enabled) {
      try {
        if (laser && candidates(plan.bbox).terrain.length) {
          try {
            dem = await ensureLaserDem(plan, S.abort.signal);
          } catch (e) {
            if (e.name === 'AbortError') throw e;
            toast('Laserscan-Gelände nicht verfügbar (' + e.message + ') – Höhen aus den freien Höhendaten.', 7000);
          }
        }
        if (!dem) dem = await ensureDem(plan, S.abort.signal);
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        toast('Höhendaten konnten nicht geladen werden (' + e.message + ') – die Karte wird flach erzeugt.', 7000);
      }
    }
    busy('Rechenkern starten …', 0.31);
    const w = await newWorker();
    const transfer = [];
    const demMsg = demForWorker(dem, transfer);
    const res = await w.call({ type: 'build', osmText: S.osm.text, params: JSON.parse(JSON.stringify(p)), dem: demMsg, lod2: lod2 || null }, transfer, 'build');
    S.built = res;
    S.builtParams = JSON.parse(JSON.stringify(p));
    dataInfo();
    preview.setData({ meshes: res.meshes, plates: res.plates, colors: p.filaments.map((f) => f.color) });
    $('#preview-empty').classList.add('hidden');
    renderLegend();
    renderReport(res);
    for (const b of $$('#downloads button')) b.disabled = false;
    showTab('preview');
    const n = res.report.issues.length, wn = res.warnings.length;
    setStatus(`Modell fertig in ${fmtNum(res.meta.ms / 1000, 1)} s · ${n ? n + ' Fehler' : 'Prüfung ohne Fehler'}${wn ? ' · ' + wn + (wn === 1 ? ' Hinweis' : ' Hinweise') : ''}`);
    if (n) toast('Die Prüfung meldet Fehler – siehe Prüfbericht.', 6000);
    else if (wn) toast(`Hinweis: ${res.warnings[0]}${wn > 1 ? ` (${wn - 1} weitere im Prüfbericht)` : ''}`, 9000);
  } catch (e) {
    if (e.name === 'AbortError') setStatus('Abgebrochen.');
    else { console.error(e); toast(e.message || String(e), 8000); setStatus('Fehler: ' + (e.message || e)); }
  } finally {
    S.busy = false;
    $('#btn-build').disabled = false;
    busy(null);
  }
}

/** Höhendaten laden bzw. aus dem Zwischenspeicher nehmen. */
async function ensureDem(plan, signal) {
  const need = expandBbox(plan.bbox, 0.05);
  if (S.dem && bboxCovers(S.dem.bbox, plan.bbox) && S.dem.z >= chooseZoom(need) - 1) return S.dem;
  busy('Höhendaten laden …', 0.3);
  S.dem = await fetchDem(need, { signal, onProgress: (f) => busy(`Höhendaten laden … ${Math.round(f * 100)} %`, 0.3) });
  return S.dem;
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
    const tower = pl.primeTower && pl.tower ? `Reinigungsturm ${fmtNum(pl.tower.width, 1)} × ${fmtNum(pl.tower.depth, 1)} mm bis ${fmtNum(pl.tower.height, 1)} mm Höhe, ~${fmtNum(pl.tower.g, 1)} g` : 'kein Reinigungsturm nötig';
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
    <p class="hint">Maßstab 1:${fmtNum(m.ratio)} · Kartenausschnitt ${fmtNum(m.groundW)} × ${fmtNum(m.groundH)} m · Außenmaß ${fmtNum(m.dims.outerW, 1)} × ${fmtNum(m.dims.outerH, 1)} mm · Daten: ${fmtNum(c.buildings || 0)} Gebäude (${m.lod2 ? `${fmtNum(c.lod2 || 0)} amtlich, ` : ''}${fmtNum(c.estHeights || 0)} mit geschätzter Höhe), ${fmtNum(c.roads || 0)} Straßen, ${fmtNum(c.water || 0)} Gewässer, ${fmtNum(c.green || 0)} Grünflächen${m.sea ? ', Meer aus Küstenlinie' : ''} · Datenstand ${esc((S.osm && S.osm.timestamp) || '–')}</p>
    <div class="sum">
      <div class="kpi"><span>Material gesamt (Richtwert)</span><b>~${fmtNum(totalG)} g</b></div>
      <div class="kpi"><span>Druckzeit gesamt (Richtwert)</span><b>~${fmtTime(totalT)}</b></div>
      <div class="kpi"><span>Höhen</span><b>${fmtNum(m.heights.land, 1)} / ${fmtNum(m.heights.frame || 0, 1)} mm</b> Land / Rahmen</div>
      <div class="kpi"><span>Rechenzeit</span><b>${fmtNum(m.ms / 1000, 1)} s</b></div>
    </div>
    ${issues}${warns}
    ${extraInfo(m)}
    ${plates}
    <h3>So geht es weiter</h3>
    <ol>
      <li>„Bambu-Projekt (.3mf)“ herunterladen und in Bambu Studio mit <b>Datei → Projekt öffnen</b> laden.</li>
      <li>Unter <b>Projekt-Filamente</b> die Farben prüfen bzw. mit dem AMS abgleichen.</li>
      <li>Platte slicen, in der Vorschau Farbwechsel und Zeit kontrollieren, drucken.</li>
    </ol>
    <p class="hint">Material und Zeit sind Richtwerte (Testschnitt-Kalibrierung, ±20 %). Verbindlich sind die Werte von Bambu Studio nach dem Slicen. Kartendaten © OpenStreetMap-Mitwirkende (ODbL)${m.credits && m.credits.length ? '; ' + esc(m.credits.join('; ')) : ''}. Die Quellenangaben gehören ins Angebot und auf den Beileger.</p>`;
}

function extraInfo(m) {
  const out = [];
  const c = m.counts || {};
  if (m.lod2) {
    out.push(`${m.lod2.label || 'Amtliche 3D-Gebäude'}: ${fmtNum(c.lod2 || 0)} Gebäude mit ${flatRoofsOnly(m.lod2.sources || []) ? 'gemessenen Höhen (flache Dächer)' : 'echten Dachformen und gemessenen Höhen'}.${c.buildingsOsm ? ` ${fmtNum(c.buildingsOsm)} Gebäude, die dort fehlen (z. B. Neubauten), kommen aus OpenStreetMap${c.estHeights ? `, ${fmtNum(c.estHeights)} davon mit angenommener Höhe` : ''}.` : ''}`);
  } else if (S.builtParams && S.builtParams.laser && S.builtParams.laser.enabled && m.lod && !m.lod.blocks) {
    out.push(`Laserscan: ${S.laserNote ? esc(S.laserNote) : 'Für diesen Ausschnitt gibt es keine amtlichen 3D-Gebäude'} – die Gebäude kommen aus OpenStreetMap.`);
  }
  if (m.lod2 && m.lod2.facesMerged) out.push(`Sehr genaue Dächer: die ${fmtNum((m.lod2.faces || 0) - m.lod2.facesMerged)} größten Dachflächen mit genauer Neigung, ${fmtNum(m.lod2.facesMerged)} kleine (Gauben, Kamine, Dachfenster …) flach in 0,4-mm-Stufen zusammengefasst – im Druck kaum ein Unterschied.`);
  if (m.terrain && m.demLabel) out.push(`Gelände aus dem Laserscan: ${m.demLabel}.`);
  if (m.roofs) out.push(`${fmtNum(m.roofs)} Gebäude mit Sattel- oder Walmdach.`);
  if (m.lod && m.lod.blocks) out.push(`Maßstab 1:${fmtNum(m.ratio)}: Häuser zu Blöcken zusammengefasst, Nebenstraßen ausgedünnt${m.counts && m.counts.builtUp ? ', Siedlungsflächen statt Einzelgebäuden' : ''}.`);
  if (m.terrain) out.push(`Gelände: ${m.terrain.levels} Stufen zu je ${fmtNum(m.terrain.step, 1)} mm, Höhen von ${m.terrain.low} bis ${m.terrain.high} m, ${fmtNum(m.terrain.exaggeration, 1)}-fach überhöht${m.terrain.flatWater ? `, ${m.terrain.flatWater} Gewässer mit ebener Oberfläche` : ''}.`);
  if (m.credits && m.credits.length) out.push('Quellen: ' + m.credits.join(' · '));
  if (m.stand === 'cradle') out.push(`Ständer für den Kreis: Die Nut folgt dem runden Rand, die Karte steht 12° nach hinten geneigt.${m.standFront < 14 ? ` Vorne ist die Kante ${fmtNum(m.standFront, 0)} mm hoch; der untere Text sitzt darüber (Versalhöhe ${fmtNum(m.text.bottom || 0, 1)} mm).` : ''}`);
  if (m.stand === 'feet') out.push('Standfüße: 14 mm tiefe Nut. Die Füße links und rechts neben den unteren Text stellen.');
  return out.length ? `<p class="hint">${out.map(esc).join('<br>')}</p>` : '';
}

// ---------------------------------------------------------------------------
// Herunterladen
// ---------------------------------------------------------------------------
function download(bytes, name, type = 'application/octet-stream') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

function baseName() {
  const n = (S.builtParams && S.builtParams.name) || 'Stadtkarte';
  const s = n.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return 'Stadtkarte_' + (s || 'Karte');
}

async function thumbs() {
  const out = [];
  for (let i = 0; i < S.built.plates.length; i++) {
    const big = await preview.snapshot('plates', 512, 512, i, 'persp');
    const small = await preview.snapshot('plates', 128, 128, i, 'persp');
    out.push([big, small]);
  }
  return out;
}

async function get3mf() {
  busy('Vorschaubilder für Bambu Studio …', 0.2);
  const th = await thumbs();
  busy('Projektdatei schreiben …', 0.6);
  const r = await S.worker.call({ type: 'export3mf', thumbs: th });
  return r.bytes;
}

async function dl3mf() {
  try { download(await get3mf(), baseName() + '.3mf', 'model/3mf'); } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

async function dlStl() {
  try {
    busy('STL-Dateien schreiben …', 0.5);
    const r = await S.worker.call({ type: 'exportStl' });
    download(r.bytes, baseName() + '_STL_Einzelteile.zip', 'application/zip');
  } catch (e) { toast(e.message, 6000); } finally { busy(null); }
}

function orderJson(withData = true) {
  const p = S.builtParams || S.params;
  const laser = p.laser && p.laser.enabled;
  const terrainOn = p.terrain && p.terrain.enabled;
  return JSON.stringify({
    app: 'Stadtkarten-Generator', version: VERSION, saved: new Date().toISOString(),
    params: p,
    osm: S.osm ? { bbox: S.osm.bbox, server: S.osm.server, fetched: S.osm.fetched, timestamp: S.osm.timestamp, bytes: S.osm.bytes, detail: S.osm.detail || 'full', text: withData ? S.osm.text : undefined } : null,
    dem: S.dem && withData && terrainOn ? { ...S.dem, data: f32ToB64(S.dem.data) } : undefined,
    // Laserscan: amtliche 3D-Gebäude und Gelände, damit dieselbe Karte ohne neuen Abruf entsteht
    laser: laser && withData ? { lod2: S.lod2 || undefined, dem: terrainOn && S.ldem ? S.ldem : undefined } : undefined,
  }, packReplacer);
}

function f32ToB64(f) {
  const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

function b64ToF32(b) {
  const bin = atob(b);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Float32Array(u.buffer);
}

async function dlAll() {
  try {
    const mf = await get3mf();
    busy('STL-Dateien schreiben …', 0.7);
    const stl = await S.worker.call({ type: 'exportStl' });
    busy('Vorschaubild …', 0.85);
    const png = await preview.snapshot('product', 1400, 1050, null, 'persp', 0xf1f4f6);
    const name = baseName();
    const rep = { ...S.built.report, warnings: S.built.warnings };
    const files = {
      [`${name}.3mf`]: [mf, { level: 0 }],
      [`${name}_STL_Einzelteile.zip`]: [stl.bytes, { level: 0 }],
      'vorschau.png': [png, { level: 0 }],
      'pruefbericht.json': strToU8(JSON.stringify(rep, null, 1)),
      'auftrag.json': strToU8(orderJson(true)),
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
    `Stadtkarte ${p.name} – erzeugt mit dem Stadtkarten-Generator ${VERSION}`,
    `Erstellt: ${new Date().toLocaleString('de-DE')}`,
    `Mitte: ${p.center.lat.toFixed(6)}, ${p.center.lon.toFixed(6)} · Drehung ${p.rotation}° · Breite ${p.groundWidth} m · Maßstab 1:${m.ratio}`,
    '',
    'Inhalt:',
    '  *.3mf                  Projekt für Bambu Studio (P1S, Filamente und Platten vorbelegt)',
    '  *_STL_Einzelteile.zip  Jedes Teil als STL (Farbe im Dateinamen) + einfarbige Komplettdatei',
    '  vorschau.png           Ansicht des fertigen Produkts',
    '  pruefbericht.json      Netzprüfung, Filamentwechsel, Richtwerte',
    '  auftrag.json           Alle Einstellungen und die Kartendaten – im Generator mit „Auftrag laden“ wieder öffnen',
    '',
    'Kartendaten © OpenStreetMap-Mitwirkende, Lizenz ODbL (openstreetmap.org/copyright).',
    ...(m.credits || []),
    ...(m.lod2 ? [`Gebäude: amtliche 3D-Gebäude (${m.lod2.label}); fehlende Gebäude aus OpenStreetMap.`] : []),
    'Die Quellenangabe gehört ins Angebot, auf den Beileger und (eingeprägt) auf die Rückseite.',
  ].join('\r\n');
}

function saveOrder() {
  readForm();
  const name = baseName().replace('Stadtkarte_', 'Auftrag_');
  download(new Blob([orderJson(true)], { type: 'application/json' }), name + '.json', 'application/json');
}

async function loadOrder(file) {
  try {
    const j = JSON.parse(await file.text());
    if (!j.params) throw new Error('Keine Auftragsdatei des Stadtkarten-Generators');
    // Aufträge aus Version 1.x kennen keinen Laserscan: so erzeugen, wie sie damals entstanden sind
    const old = !j.params.laser;
    S.params = withDefaults(j.params);
    if (old) S.params.laser = { ...S.params.laser, enabled: false };
    if (j.osm && j.osm.text) S.osm = { detail: 'full', ...j.osm };
    S.dem = j.dem && j.dem.data ? { ...j.dem, data: b64ToF32(j.dem.data) } : null;
    S.lod2 = j.laser && j.laser.lod2 ? unpack(j.laser.lod2) : null;
    S.ldem = j.laser && j.laser.dem ? unpack(j.laser.dem) : null;
    writeForm();
    const plan = refreshSelection();
    mapView.fitTo(plan);
    dataInfo();
    toast('Auftrag geladen' + (j.osm && j.osm.text ? ` (mit Kartendaten${S.lod2 ? ' und Laserscan-Daten' : ''} – kein neuer Abruf nötig).` : '.'));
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
    const saved = JSON.parse(localStorage.getItem('stadtkarte.params') || 'null');
    if (saved) S.params = withDefaults(saved);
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
      if (done) paramsChanged(true, true);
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
  mapView.fitTo(plan);

  $('#form').addEventListener('input', (e) => {
    if (e.target.id === 'q') return;
    if (e.target.dataset.p === 'groundWidth') $('#gw-range').value = e.target.value;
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
  $('#btn-center').addEventListener('click', () => { S.params.center = mapView.viewCenter(); refreshSelection(); paramsChanged(true, true); });
  $('#btn-north').addEventListener('click', () => { $('[data-p="rotation"]').value = 0; paramsChanged(true, true); });
  $('#btn-coords').addEventListener('click', () => {
    const m = S.params.marker;
    const lat = m.enabled && m.lat != null ? m.lat : S.params.center.lat;
    const lon = m.enabled && m.lon != null ? m.lon : S.params.center.lon;
    $('[data-p="text.bottom"]').value = fmtCoord(lat, lon);
    paramsChanged();
  });
  $('#btn-marker-center').addEventListener('click', () => { S.params.marker.lat = null; S.params.marker.lon = null; S.params.marker.enabled = true; writeForm(); paramsChanged(true, true); });
  $('#btn-marker-search').addEventListener('click', () => {
    if (!S.search) { toast('Erst einen Ort suchen.'); return; }
    S.params.marker.lat = S.search.lat; S.params.marker.lon = S.search.lon; S.params.marker.enabled = true; writeForm(); paramsChanged(true, true);
  });
  $('#btn-fil-add').addEventListener('click', () => {
    if (S.params.filaments.length >= 4) { toast('Höchstens 4 Filamente (AMS).'); return; }
    S.params.filaments.push({ color: '#8E9089', label: 'Grau', kind: 'PLA' });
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
  $('#btn-refetch').addEventListener('click', () => { S.osm = null; S.lod2 = null; S.ldem = null; S.dem = null; dataInfo(); generate(true); });
  $('#busy-cancel').addEventListener('click', () => {
    if (S.abort) S.abort.abort();
    if (S.worker) { S.worker.terminate(); S.worker = null; }
    S.busy = false;
    $('#btn-build').disabled = false;
    busy(null);
    setStatus('Abgebrochen.');
  });
  $('#dl-3mf').addEventListener('click', dl3mf);
  $('#dl-stl').addEventListener('click', dlStl);
  $('#dl-all').addEventListener('click', dlAll);
  $('#btn-save').addEventListener('click', saveOrder);
  $('#btn-load').addEventListener('click', () => $('#file-load').click());
  $('#file-load').addEventListener('change', (e) => { if (e.target.files[0]) loadOrder(e.target.files[0]); e.target.value = ''; });
  for (const b of $$('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  for (const b of $$('#view-seg button')) b.addEventListener('click', () => {
    for (const x of $$('#view-seg button')) x.classList.toggle('on', x === b);
    preview.show(b.dataset.view, true);
  });
  $('#btn-top').addEventListener('click', () => preview.top());
  $('#btn-persp').addEventListener('click', () => preview.persp());
  $('#chk-colors').addEventListener('change', (e) => preview.recolor((S.builtParams || S.params).filaments.map((f) => f.color), e.target.checked));
  setStatus('Bereit. Ort suchen, Ausschnitt einstellen, „Modell erzeugen“.');
  window.__app = { S, generate, planGeometry, preview, mapView, showTab, writeForm, paramsChanged, probeLaser };
}

document.addEventListener('DOMContentLoaded', init);
