// engine.js – gemeinsamer Ablauf der Stadtkarte für die interne Fassung (main.js) und die
// Kundenversion (quellcode/kunde/stadtkarte.js): Ort suchen, Kartendaten (Overpass) und Höhendaten
// laden, Laserscan-Daten, Rechenprozess starten, Projektdatei schreiben, Auftragsdatei packen und lesen.
// Die Oberflächen zeigen nur an. Der Zustand liegt in einem Objekt S (osm, dem, lod2, surf, ldem, worker,
// built, builtParams, builtWorker …), das die Oberfläche anlegt und hierher übergibt.
import { planGeometry, bboxCovers, withDefaults, VERSION } from '../core/model.js';
import { buildQuery, OVERPASS_SERVERS, PAUSEN, patience, fetchStart } from '../core/osm.js';
import { DETAIL_RANK } from '../core/features.js';
import { fetchDem, chooseZoom, makeSampler } from '../core/terrain.js';
import { aggregation } from '../core/buildings.js';
import { candidates, loadBuildings, loadTerrain } from '../core/laserdata.js';
import { surfaceCandidates, loadSurface } from '../core/oberflaeche.js';
import { loadMapterhorn } from '../core/mapterhorn.js';
import { loadDecoder } from '../core/decoders.js';

export const fmtNum = (v, d = 0) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const noop = () => {};

// ---------------------------------------------------------------------------
// Suche (Nominatim, ersatzweise Photon) und Koordinaten-Eingabe
// ---------------------------------------------------------------------------
/** „54.0887, 12.1405“ → { lat, lon } oder null */
export function parseCoords(q) {
  const m = String(q).match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (!m) return null;
  const lat = parseFloat(m[1].replace(',', '.')), lon = parseFloat(m[2].replace(',', '.'));
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function placeName(a, fallback) {
  return a.city || a.town || a.village || a.municipality || a.suburb || a.county || fallback || '';
}

/**
 * Orte suchen. Ergebnis: Liste { lat, lon, name, place, type }. Wirft einen Fehler, wenn weder
 * Nominatim noch Photon erreichbar sind (Meldung des ersten Dienstes).
 */
export async function searchPlaces(q) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=de&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return j.map((x) => ({ lat: +x.lat, lon: +x.lon, name: x.display_name, place: placeName(x.address || {}, x.name), type: x.type }));
  } catch (e) {
    try {
      const r = await fetch(`https://photon.komoot.io/api/?limit=8&lang=de&q=${encodeURIComponent(q)}`);
      const j = await r.json();
      return (j.features || []).map((f) => {
        const pr = f.properties || {};
        const name = [pr.name, pr.street && (pr.street + (pr.housenumber ? ' ' + pr.housenumber : '')), pr.postcode, pr.city, pr.country].filter(Boolean).join(', ');
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], name, place: pr.city || pr.name || '' };
      });
    } catch (e2) {
      throw e;
    }
  }
}

// ---------------------------------------------------------------------------
// Ort in der Kartenmitte (Rückwärtssuche, seit 2.9)
// ---------------------------------------------------------------------------
/**
 * Ort zu einem Punkt (Stadt, Gemeinde oder Dorf wie bei der Suche) oder null, wenn dort keiner ist (z. B. auf See).
 * Nominatim mit zoom=14 liefert die ganze Adresskette (Stadtteil, Stadt …), placeName() wählt daraus denselben Ort wie
 * die Suche. Antwortet Nominatim nicht, wird Photon gefragt; antworten beide nicht, wirft die Funktion einen Fehler.
 */
export async function reversePlace(lat, lon, signal) {
  const ask = async (url) => {
    const r = await fetchStart(url, { headers: { Accept: 'application/json' } }, signal, 4000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  try {
    const j = await ask(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=14&accept-language=de&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`);
    return (j && !j.error && placeName(j.address || {}, '')) || null;
  } catch (e) {
    if (signal && signal.aborted) throw e;
    const j = await ask(`https://photon.komoot.io/reverse?limit=1&lang=de&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`);
    const pr = ((j.features || [])[0] || {}).properties || {};
    return pr.city || pr.town || pr.village || pr.locality || null;
  }
}

const distM = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));

/**
 * Behält den Ort der Kartenmitte im Blick und meldet ihn mit onPlace(Ort). Es bleibt bei wenigen Anfragen (Nominatim:
 * höchstens eine je Sekunde):
 *   known()    Der Ort ist bekannt (Suchtreffer, neuer Besuch).
 *   check()    Er stimmt vermutlich (gespeicherter Stand, Auftrag): einmal nachsehen.
 *   moved()    Die Karte steht jetzt dort. Mehr als 500 m weiter (von Hand verschoben, Koordinaten eingegeben) eine Sekunde
 *              später nachfragen.
 *   settled()  Vor dem Rechnen: laufende Nachfrage abwarten, denn der Ort steht auf dem Rahmen, in der Zusammenfassung und
 *              im Auftrag.
 * Antwortet niemand (nach einem zweiten Versuch) oder gibt es dort keinen Ort, bleibt der bisherige nur in der Nähe stehen
 * (3 km, z. B. auf See vor Warnemünde). Weiter weg meldet onPlace(''): Kein Ort ist besser als der falsche. Bis 3.6 blieb
 * er immer stehen („Hamburg“ für eine Karte von Rostock, 23.12.2026).
 */
export class PlaceFollower {
  constructor(onPlace, { minMove = 500, near = 3000, delay = 1000, again = [1500, 5000, 15000] } = {}) {
    Object.assign(this, { onPlace, minMove, near, delay, again });
    this.ref = null; // hier gilt der Ort; null: Ort unbekannt
    this.job = null; // laufende Nachfrage
  }

  /** Der Ort ist bekannt: laufende Nachfrage verwerfen. */
  known(lat, lon) {
    this.cancel();
    this.ref = { lat, lon };
  }

  /** Der Ort stimmt vermutlich: einmal nachsehen (now: sofort). */
  check(lat, lon, now = false) {
    this.known(lat, lon);
    this._ask(lat, lon, now ? 0 : this.delay);
  }

  /** Die Karte steht mit der Mitte bei lat, lon: nachfragen, wenn sie weit genug weg ist (now: sofort und immer). */
  moved(lat, lon, now = false) {
    const at = { lat, lon };
    if (!now && this.ref && distM(this.ref, at) < this.minMove) {
      if (this.job && distM(this.job, at) >= this.minMove) this.cancel(); // war kurz woanders und ist wieder zurück
      return;
    }
    this.cancel();
    this._ask(lat, lon, now ? 0 : this.delay);
  }

  /** Laufende Nachfrage abwarten, höchstens ms. Danach ändert sich der Ort nicht mehr von selbst (außer nach Abbruch). */
  async settled(ms = 8000, signal = null) {
    const job = this.job;
    if (!job) return;
    job.again = []; // jetzt zählt nur noch diese Antwort
    if (job.waiting) { clearTimeout(job.timer); this._run(job); }
    let timer = null, stop = null;
    await Promise.race([job.end, new Promise((res) => {
      stop = res;
      timer = setTimeout(res, ms);
      if (signal) signal.addEventListener('abort', res, { once: true });
    })]);
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', stop);
    if (this.job !== job || (signal && signal.aborted)) return;
    this.cancel();
    this._lost(job);
  }

  /** Laufende Nachfrage verwerfen. */
  cancel() {
    const job = this.job;
    this.job = null;
    if (!job) return;
    clearTimeout(job.timer);
    job.ctrl.abort();
    job.done();
  }

  _ask(lat, lon, delay) {
    const job = { lat, lon, tries: 0, again: this.again.slice(), ctrl: new AbortController(), waiting: true };
    job.end = new Promise((res) => { job.done = res; });
    job.timer = setTimeout(() => this._run(job), delay);
    this.job = job;
  }

  async _run(job) {
    job.waiting = false;
    job.tries++;
    let place = null, failed = false;
    try {
      place = await reversePlace(job.lat, job.lon, job.ctrl.signal);
    } catch (e) { failed = true; }
    if (this.job !== job) return; // inzwischen verworfen
    if (failed && job.again.length) {
      if (job.tries > 1) this._lost(job); // nach dem ersten Mal noch nicht: Ein kurzer Aussetzer soll nichts löschen
      job.waiting = true;
      job.timer = setTimeout(() => this._run(job), job.again.shift());
      return;
    }
    this.cancel();
    if (!place) { this._lost(job); return; }
    this.ref = { lat: job.lat, lon: job.lon };
    this.onPlace(place);
  }

  /** Zu dieser Stelle gibt es keinen Ort: In der Nähe gilt der bisherige weiter, sonst keiner. */
  _lost(job) {
    if (!this.ref || distM(this.ref, job) < this.near) return;
    this.ref = null;
    this.onPlace('');
  }
}

// ---------------------------------------------------------------------------
// Datenabruf (Overpass)
// ---------------------------------------------------------------------------
export function expandBbox(b, f) {
  const dl = (b[2] - b[0]) * f, dn = (b[3] - b[1]) * f;
  return [b[0] - dl, b[1] - dn, b[2] + dl, b[3] + dn];
}

/** Wartet ms Millisekunden; bricht mit AbortError ab, wenn signal abgebrochen wird. */
export function sleep(ms, signal) {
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

/** Sind die geladenen Kartendaten für diesen Ausschnitt (und Maßstab) ausreichend? */
export function osmFresh(S, plan) {
  return !!(S.osm && bboxCovers(S.osm.bbox, plan.bbox) && DETAIL_RANK[S.osm.detail || 'full'] >= DETAIL_RANK[plan.detail]);
}

/**
 * Kartendaten laden. opts.server: bevorzugter Overpass-Server (URL), opts.busy(text, frac, art): Fortschritt
 * (art 'load' beim Laden, 'wait' beim Warten auf ausgelastete Server).
 * Die öffentlichen Overpass-Server sind oft kurz ausgelastet: alle Server der Reihe nach, dann nach einer
 * Pause wieder von vorn (PAUSEN in osm.js).
 */
export async function fetchOsm(bbox, signal, detail = 'full', opts = {}) {
  const busy = opts.busy || noop;
  const q = buildQuery(bbox, { detail });
  const sel = opts.server;
  const order = [OVERPASS_SERVERS.find((s) => s.url === sel), ...OVERPASS_SERVERS.filter((s) => s.url !== sel)].filter(Boolean);
  let errors = [];
  for (let round = 0; round <= PAUSEN.length; round++) {
    if (round > 0) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break; // Gerät ohne Internet: nicht warten
      for (let sec = PAUSEN[round - 1]; sec > 0; sec--) {
        busy(`Die Kartenserver sind gerade ausgelastet – neuer Versuch in ${sec} s …`, 0.02, 'wait');
        await sleep(1000, signal);
      }
    }
    errors = [];
    for (const srv of order) {
      try {
        busy(`Kartendaten laden (${srv.name}) …`, 0.02, 'load');
        const r = await fetchStart(srv.url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, signal, patience(srv === order[order.length - 1], round));
        if (!r.ok) throw new Error(`antwortet mit ${r.status}${r.status === 429 ? ' (zu viele Anfragen)' : r.status === 504 || r.status === 502 ? ' (ausgelastet)' : ''}`);
        const reader = r.body.getReader();
        const chunks = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          busy(`Kartendaten laden (${srv.name}) … ${fmtNum(got / 1e6, 1)} MB`, Math.min(0.3, 0.02 + got / 6e7), 'load');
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

// ---------------------------------------------------------------------------
// Laserscan: amtliche 3D-Gebäude und Geländemodelle (laserdata.js)
// ---------------------------------------------------------------------------
/** Gibt es bei diesem Maßstab Einzelhäuser (dann passen die amtlichen 3D-Gebäude)? */
export const singleHouses = (plan) => !aggregation(plan.mpmm);
/** Rasterweite des Geländes im Modell in Metern (wie model.js: Zelle ≈ Kartenbreite / 260). */
export const terrainCellM = (plan) => Math.min(2, Math.max(0.5, plan.dims.innerW / 260)) / plan.scale;
/** Größte Kartenbreite mit Einzelhäusern (1:11.000) für die gewählte Form und Größe. */
export const maxSingleWidth = (plan) => Math.floor((11 * plan.dims.innerW) / 50) * 50;

function laserCtx(signal, base, busy) {
  return {
    signal,
    loadDecoder,
    onProgress: (t, f) => busy(t, base + (f || 0) * 0.08, 'load'),
    onWarn: (t) => console.warn('Laserscan:', t),
  };
}

/** Amtliche 3D-Gebäude laden bzw. aus dem Zwischenspeicher nehmen. Ergebnis: Daten oder null. */
export async function ensureLod2(S, plan, signal, busy = noop) {
  if (S.lod2 && bboxCovers(S.lod2.bbox, plan.bbox)) return S.lod2.data;
  busy('Amtliche 3D-Gebäude suchen …', 0.04, 'load');
  const bbox = expandBbox(plan.bbox, 0.04);
  const data = await loadBuildings(bbox, laserCtx(signal, 0.04, busy));
  S.lod2 = { bbox, fetched: new Date().toISOString(), data };
  return data;
}

/**
 * Oberflächenmodelle laden bzw. aus dem Zwischenspeicher nehmen (seit 3.2): damit werden die Häuser aus
 * OpenStreetMap vermessen, wo es keine amtlichen 3D-Gebäude gibt. Ergebnis: Daten oder null.
 */
export async function ensureSurface(S, plan, signal, busy = noop) {
  if (S.surf && bboxCovers(S.surf.bbox, plan.bbox)) return S.surf.data;
  busy('Gebäudehöhen aus dem Laserscan suchen …', 0.12, 'load');
  const bbox = expandBbox(plan.bbox, 0.04);
  const data = await loadSurface(bbox, laserCtx(signal, 0.12, busy));
  S.surf = { bbox, fetched: new Date().toISOString(), data };
  return data;
}

/** Laserscan-Gelände laden (Lücken mit Terrain Tiles gefüllt) bzw. aus dem Zwischenspeicher. */
export async function ensureLaserDem(S, plan, signal, busy = noop) {
  const cellM = terrainCellM(plan);
  if (S.ldem && bboxCovers(S.ldem.bbox, plan.bbox) && S.ldem.cellM <= cellM * 1.05) return S.ldem.dem;
  busy('Gelände aus dem Laserscan laden …', 0.2, 'load');
  const bbox = expandBbox(plan.bbox, 0.05);
  const dem = await loadTerrain(bbox, cellM, { ...laserCtx(signal, 0.2, busy), makeSampler, more: loadMapterhorn, fallback: () => fetchDem(bbox, { signal }) });
  S.ldem = { bbox, cellM, fetched: new Date().toISOString(), dem };
  return dem;
}

/** Höhendaten (Terrain Tiles) laden bzw. aus dem Zwischenspeicher nehmen. */
export async function ensureDem(S, plan, signal, busy = noop) {
  const need = expandBbox(plan.bbox, 0.05);
  if (S.dem && bboxCovers(S.dem.bbox, plan.bbox) && S.dem.z >= chooseZoom(need) - 1) return S.dem;
  busy('Höhendaten laden …', 0.3, 'load');
  S.dem = await fetchDem(need, { signal, onProgress: (f) => busy(`Höhendaten laden … ${Math.round(f * 100)} %`, 0.3, 'load') });
  return S.dem;
}

/** Kopie eines Höhenmodells für den Rechenprozess (Zahlenfelder werden übertragen). */
function demForWorker(dem, transfer) {
  if (!dem) return null;
  if (dem.kind === 'stack') return { ...dem, layers: dem.layers.map((l) => demForWorker(l, transfer)) };
  const data = dem.data.slice();
  transfer.push(data.buffer);
  return { ...dem, data };
}

/** Kopie der Oberflächenmodelle für den Rechenprozess. */
function surfaceForWorker(surf, transfer) {
  if (!surf) return null;
  return { ...surf, layers: surf.layers.map((l) => ({ ...l, dsm: demForWorker(l.dsm, transfer), dtm: demForWorker(l.dtm, transfer) })) };
}

// ---------------------------------------------------------------------------
// Rechenprozess (Worker)
// ---------------------------------------------------------------------------
let wasmBytes = null, fontsData = null, workerUrl = null;

/** Eingebettete Teile der Seite: Rechenkern (WASM), Schriften, Programm des Rechenprozesses. */
function loadAssets() {
  const $ = (s) => document.querySelector(s);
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

/**
 * Startet einen neuen Rechenprozess (der alte wird beendet). onProgress(text, frac) für die Fortschrittsanzeige.
 * Wird ein Rechenprozess beendet (terminate), enden seine offenen Aufrufe mit einem AbortError – sonst
 * bliebe z. B. ein abgebrochenes „Modell erzeugen“ für immer stehen.
 */
export function newWorker(S, onProgress = noop) {
  if (S.worker) S.worker.terminate();
  loadAssets();
  const w = new Worker(workerUrl);
  S.worker = w;
  const pending = new Map();
  let seq = 0;
  const stop = w.terminate.bind(w);
  w.terminate = () => {
    stop();
    for (const pr of pending.values()) pr.reject(new DOMException('Abgebrochen', 'AbortError'));
    pending.clear();
  };
  w.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'progress') { onProgress(m.step + ' …', 0.32 + m.frac * 0.62); return; }
    const key = m.id != null ? m.id : m.type === 'ready' ? 'init' : 'build';
    const pr = pending.get(key);
    if (!pr) return;
    pending.delete(key);
    if (m.type === 'error') {
      const err = new Error(m.message);
      if (m.name && m.name !== 'AbortError') err.name = m.name;
      pr.reject(err);
    } else pr.resolve(m);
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
// Modell erzeugen: Daten laden (falls nötig) und rechnen
// ---------------------------------------------------------------------------
/**
 * Lädt fehlende Daten und erzeugt das Modell. Hooks: busy(text, frac, art) – art 'load' beim Laden der Daten
 * (die Kundenversion zeigt dann nur „Kartendaten laden …“), 'wait' wenn die Kartenserver ausgelastet sind,
 * sonst beim Rechnen –, toast(text, ms),
 * onData() nach einem neuen Kartenabruf, server (bevorzugter Overpass-Server).
 * Ergebnis: Antwort des Rechenprozesses (meshes, plates, meta, report, warnings); außerdem
 * S.built, S.builtParams, S.builtWorker und S.laserNote gesetzt.
 */
export async function buildMap(S, p, { signal, forceFetch = false, busy = noop, toast = noop, onData = noop, server } = {}) {
  const plan = planGeometry(p);
  if (forceFetch || !osmFresh(S, plan)) {
    if (plan.groundW > 5000) toast(`Der Ausschnitt ist ${fmtNum(plan.groundW / 1000, 1)} km breit – das Laden kann eine Weile dauern.`, 5000);
    S.osm = await fetchOsm(expandBbox(plan.bbox, 0.15), signal, plan.detail, { server, busy });
    onData();
  }
  const laser = !!(p.laser && p.laser.enabled);
  let lod2 = null;
  S.laserNote = null;
  if (laser && singleHouses(plan) && p.include.buildings !== false && candidates(plan.bbox).buildings.length) {
    try {
      lod2 = await ensureLod2(S, plan, signal, busy);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      S.laserNote = `Die amtlichen 3D-Gebäude waren nicht erreichbar (${e.message})`;
      toast('Amtliche 3D-Gebäude konnten nicht geladen werden (' + e.message + ') – die Gebäude kommen aus OpenStreetMap.', 8000);
    }
  }
  let surface = null;
  if (laser && singleHouses(plan) && p.include.buildings !== false && surfaceCandidates(plan.bbox).length) {
    try {
      surface = await ensureSurface(S, plan, signal, busy);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      toast('Gebäudehöhen aus dem Laserscan konnten nicht geladen werden (' + e.message + ') – Höhen aus OpenStreetMap.', 8000);
    }
  }
  let dem = null;
  if (p.terrain && p.terrain.enabled) {
    try {
      if (laser) {
        try {
          dem = await ensureLaserDem(S, plan, signal, busy);
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          toast('Laserscan-Gelände nicht verfügbar (' + e.message + ') – Höhen aus den freien Höhendaten.', 7000);
        }
      }
      if (!dem) dem = await ensureDem(S, plan, signal, busy);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      toast('Höhendaten konnten nicht geladen werden (' + e.message + ') – die Karte wird flach erzeugt.', 7000);
    }
  }
  busy('Rechenkern starten …', 0.31);
  // Der bisherige Rechenprozess hält das letzte Modell und wird jetzt beendet: Ab hier gibt es kein
  // exportierbares Modell mehr, bis die neue Berechnung fertig ist (auch nicht nach Abbruch oder Fehler).
  dropBuilt(S);
  const w = await newWorker(S, busy);
  const transfer = [];
  const demMsg = demForWorker(dem, transfer);
  const res = await w.call({ type: 'build', osmText: S.osm.text, params: JSON.parse(JSON.stringify(p)), dem: demMsg, lod2: lod2 || null, surface: surfaceForWorker(surface, transfer) }, transfer, 'build');
  S.built = res;
  S.builtParams = JSON.parse(JSON.stringify(p));
  S.builtWorker = w;
  return res;
}

/** Gibt es ein Modell, das sich exportieren lässt (Rechenprozess mit diesem Modell läuft noch)? */
export function modelReady(S) {
  return !!(S.built && S.worker && S.worker === S.builtWorker);
}

/** Letztes Modell verwerfen (z. B. weil ein anderer Auftrag geöffnet wurde). */
export function dropBuilt(S) {
  S.built = null;
  S.builtParams = null;
  S.builtWorker = null;
}

function liveWorker(S) {
  if (!modelReady(S)) throw new Error('Das Modell ist nicht mehr im Speicher – bitte „Modell erzeugen“ drücken.');
  return S.worker;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------
/** Vorschaubilder der Druckplatten für Bambu Studio (je 512 und 128 Pixel). */
async function thumbs(S, preview) {
  const out = [];
  for (let i = 0; i < S.built.plates.length; i++) {
    const big = await preview.snapshot('plates', 512, 512, i, 'persp');
    const small = await preview.snapshot('plates', 128, 128, i, 'persp');
    out.push([big, small]);
  }
  return out;
}

/** Projektdatei für Bambu Studio (Bytes) aus dem zuletzt erzeugten Modell. */
export async function make3mfBytes(S, preview, busy = noop) {
  const w = liveWorker(S);
  busy('Vorschaubilder für Bambu Studio …', 0.2);
  const th = await thumbs(S, preview);
  busy('Projektdatei schreiben …', 0.6);
  const r = await w.call({ type: 'export3mf', thumbs: th });
  return r.bytes;
}

/** STL-Einzelteile als ZIP (Bytes). */
export async function makeStlZip(S) {
  const r = await liveWorker(S).call({ type: 'exportStl' });
  return r.bytes;
}

export function download(bytes, name, type = 'application/octet-stream') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/** Dateiname ohne Umlaute und Sonderzeichen. */
export function fileSafe(n) {
  return String(n || '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
}

// ---------------------------------------------------------------------------
// Auftragsdatei (auftrag.json): Einstellungen, Kartendaten, Höhen- und Laserscan-Daten
// ---------------------------------------------------------------------------
export function f32ToB64(f) {
  const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function b64ToF32(b, raw = false) {
  const bin = atob(b);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return raw ? u.buffer : new Float32Array(u.buffer);
}

/** Höhenraster als 16-Bit-Zahlen (Schritt 5 cm, bei über 3.200 m Spanne 10 cm): halb so groß wie Float32. */
export function packHeights(f) {
  let lo = Infinity, hi = -Infinity;
  for (const v of f) if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi >= lo)) { lo = 0; hi = 0; }
  const step = hi - lo < 3200 ? 0.05 : 0.1, off = (lo + hi) / 2;
  const a = new Int16Array(f.length);
  for (let i = 0; i < a.length; i++) a[i] = f[i] === f[i] ? Math.round((f[i] - off) / step) : -32768;
  return { __i16: f32ToB64(a), step, off };
}

function unpackHeights(o) {
  const a = new Int16Array(b64ToF32(o.__i16, true)), f = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) f[i] = a[i] === -32768 ? NaN : a[i] * o.step + o.off;
  return f;
}

const packSurface = (s) => (s && s.data ? {
  ...s,
  data: { ...s.data, layers: s.data.layers.map((l) => ({ ...l, dsm: { ...l.dsm, data: packHeights(l.dsm.data) }, dtm: l.dtm ? { ...l.dtm, data: packHeights(l.dtm.data) } : null })) },
} : s || undefined);

// Zahlenfelder als Base64
const packReplacer = (k, v) => (v instanceof Float32Array ? { __f32: f32ToB64(v) } : v);
const unpack = (o) => {
  if (Array.isArray(o)) return o.map(unpack);
  if (o && typeof o === 'object') {
    if (typeof o.__f32 === 'string') return b64ToF32(o.__f32);
    if (typeof o.__i16 === 'string') return unpackHeights(o);
    const r = {};
    for (const [k, v] of Object.entries(o)) r[k] = unpack(v);
    return r;
  }
  return o;
};

/**
 * Auftragsdatei als Text. withData: Kartendaten (und Höhen-/Laserscan-Daten) mitspeichern, damit
 * dieselbe Karte ohne neuen Abruf entsteht. auftrag: Angaben eines Kundenauftrags (Nummer, Wunsch …).
 */
export function orderJson(S, p, withData = true, auftrag = null) {
  const laser = p.laser && p.laser.enabled;
  const terrainOn = p.terrain && p.terrain.enabled;
  return JSON.stringify({
    app: 'Stadtkarten-Generator', version: VERSION, saved: new Date().toISOString(),
    params: p,
    osm: S.osm ? { bbox: S.osm.bbox, server: S.osm.server, fetched: S.osm.fetched, timestamp: S.osm.timestamp, bytes: S.osm.bytes, detail: S.osm.detail || 'full', text: withData ? S.osm.text : undefined } : null,
    dem: S.dem && withData && terrainOn ? { ...S.dem, data: f32ToB64(S.dem.data) } : undefined,
    // Laserscan: amtliche 3D-Gebäude, Oberflächenmodelle und Gelände, damit dieselbe Karte ohne neuen Abruf entsteht
    laser: laser && withData ? { lod2: S.lod2 || undefined, surface: packSurface(S.surf), dem: terrainOn && S.ldem ? S.ldem : undefined } : undefined,
    auftrag: auftrag || undefined,
  }, packReplacer);
}

/**
 * Wahrzeichen auf der Karte (meta.landmarks aus model.js) für die Kundenversion: Namen, die wir nennen dürfen (ohne
 * eingetragene Marken und ohne Bauwerke, deren Rechte angefragt sind), Hauptwerke zuerst, höchstens max.
 * Ergebnis: „Berliner Dom, Nikolaikirche, Rotes Rathaus und 5 weitere“ oder ''.
 */
export function landmarkLine(list, max = 6) {
  const names = [...new Set((list || []).filter((x) => x.zeigen).map((x) => x.name))];
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  // „und 1 weiteres“ lohnt nicht: dann alle nennen
  const cut = names.length > max + 1 ? max : names.length;
  const rest = names.length - cut;
  return rest ? `${names.slice(0, cut).join(', ')} und ${rest} weitere` : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}

/**
 * Berührt die Markierung ein Wahrzeichen (meta.beside aus model.js)? { move: Sie steht direkt daneben, wo: „dem Wahrzeichen
 * (Kölner Dom)“, „der Kirche“ …, was: „das Wahrzeichen (Kölner Dom)“ bzw. „ein Stück von der Kirche“ … (verdeckt sie, wenn
 * sie stehen bleibt) } oder null. Namen nur, wenn wir sie nennen dürfen.
 */
export function besideLandmark(meta) {
  const b = meta && meta.beside;
  if (!b) return null;
  const names = b.at.filter((x) => x.zeigen).map((x) => x.name), { wort } = b.at[0];
  const wo = b.at.some((x) => x.name) ? `dem Wahrzeichen${names.length ? ` (${names.join(', ')})` : ''}` : `${wort === 'Gotteshaus' ? 'dem' : 'der'} ${wort}`;
  return { move: b.move, wo, was: b.most ? wo.replace(/^dem /, 'das ').replace(/^der /, 'die ') : `ein Stück ${wo.replace(/^dem /, 'vom ').replace(/^der /, 'von der ')}` };
}

/** Ist die Version v („3.1“, „2.9.3“) älter als a.b? */
export function before(v, a, b) {
  const [x, y] = String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
  return x < a || (x === a && (y || 0) < b);
}

/**
 * Auftragsdatei (bereits geparst) in den Zustand übernehmen: Einstellungen, Kartendaten, Höhen-
 * und Laserscan-Daten. Ergebnis: { withOsm, withLaser, auftrag }.
 */
export function applyOrder(S, j) {
  if (!j || !j.params) throw new Error('Keine Auftragsdatei des Stadtkarten-Generators');
  // Aufträge aus Version 1.x kennen keinen Laserscan: so erzeugen, wie sie damals entstanden sind
  const old = !j.params.laser;
  // Aufträge bis 3.2 kennen keine Wahrzeichen: Eine Nachbestellung soll aussehen wie das Original (intern in
  // Schritt 6 „Karteninhalt“ einschaltbar)
  const plain = !j.params.landmarks;
  S.params = withDefaults(j.params);
  if (old) S.params.laser = { ...S.params.laser, enabled: false };
  if (plain) S.params.landmarks = { ...S.params.landmarks, enabled: false };
  // Ohne Überschrift bestellt: bleibt so. Sonst trüge der Generator beim Öffnen den Ort ein (applyPlace)
  if (!String(S.params.text.top || '').trim()) S.params.text.topManual = true;
  if (j.osm && j.osm.text) S.osm = { detail: 'full', ...j.osm };
  S.dem = j.dem && j.dem.data ? { ...j.dem, data: b64ToF32(j.dem.data) } : null;
  S.lod2 = j.laser && j.laser.lod2 ? unpack(j.laser.lod2) : null;
  S.surf = j.laser && j.laser.surface ? unpack(j.laser.surface) : null;
  S.ldem = j.laser && j.laser.dem ? unpack(j.laser.dem) : null;
  // Aufträge bis 3.1 kennen weder Oberflächenmodelle noch die Geländemodelle über Mapterhorn: Mit ihren
  // gespeicherten Kartendaten entstehen sie wie damals (neu laden holt die neuen Daten)
  if (before(j.version, 3, 2) && S.osm && S.params.laser.enabled) {
    const none = { bbox: S.osm.bbox, fetched: null };
    if (!S.surf) S.surf = { ...none, data: null };
    if (!S.ldem) S.ldem = { ...none, cellM: 0, dem: null };
  }
  return { withOsm: !!(j.osm && j.osm.text), withLaser: !!(S.lod2 || S.surf), auftrag: j.auftrag && typeof j.auftrag === 'object' ? j.auftrag : null };
}
