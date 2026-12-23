// auftragsdatei.js – Aufträge öffnen, egal woher sie kommen (gemeinsam für die Startseite und alle
// Generatoren der internen Fassung):
//   - ZIP aus der Kundenversion („Auftrag abschicken“): enthält auftrag.json
//   - „Alles (.zip)“ der Stadtkarte (auftrag.json) bzw. „Alles als ZIP“ der Lithophanie (einstellungen.json)
//   - die JSON-Dateien selbst („Auftrag speichern“, „Einstellungen sichern“)
// Welcher Generator zuständig ist, sagt die Liste in produkte.js (Kennung „app“, sonst „erkennen“). Ein
// Auftrag für einen anderen Generator wird an dessen Seite übergeben (über IndexedDB, weil Aufträge mit
// Kartendaten oder Fotos zu groß für localStorage sind).
import { unzipSync } from 'fflate';
import { PRODUKTE, produkt as produktVon } from './produkte.js';

const JSON_IN_ZIP = /(^|\/)(auftrag|einstellungen)\.json$/i;
const ORDER_FILE = /\.(zip|json)$/i;

/** Liest eine Auftragsdatei (.zip oder .json). Ergebnis: { json, text, produkt, name }. */
export async function readOrderFile(file) {
  const name = file.name || 'Auftrag';
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files;
    try {
      files = unzipSync(bytes, { filter: (f) => JSON_IN_ZIP.test(f.name) });
    } catch (e) {
      throw new Error(`»${name}« ist keine lesbare ZIP-Datei`);
    }
    const names = Object.keys(files).sort((a, b) => rank(a) - rank(b));
    if (!names.length) throw new Error(`In »${name}« steckt keine Auftragsdatei (auftrag.json oder einstellungen.json)`);
    text = new TextDecoder().decode(files[names[0]]);
  } else {
    text = new TextDecoder().decode(bytes);
  }
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error(`»${name}« ist keine Auftragsdatei (kein gültiges JSON)`); }
  const produkt = productOf(json);
  if (!produkt) throw new Error(`»${name}« ist kein Auftrag eines unserer Generatoren (${PRODUKTE.map((p) => p.name).join(', ')})`);
  return { json, text, produkt, name };
}

// auftrag.json vor einstellungen.json, flache Pfade vor Unterordnern
const rank = (n) => (/auftrag\.json$/i.test(n) ? 0 : 10) + n.split('/').length;

/** id des zuständigen Generators ('stadtkarte', 'lithophanie', …) oder null. */
export function productOf(j) {
  if (!j || typeof j !== 'object' || !j.params || typeof j.params !== 'object') return null;
  const byApp = PRODUKTE.find((p) => p.app === j.app);
  if (byApp) return byApp.id;
  const guess = PRODUKTE.find((p) => { try { return p.erkennen(j); } catch (e) { return false; } });
  return guess ? guess.id : null;
}

/** Name des Generators für Meldungen („Stadtkarte“, „Lithophanie“ …). */
export const productName = (id) => (produktVon(id) || {}).name || id;

// ---------------------------------------------------------------------------
// Übergabe an die andere Seite (IndexedDB)
// ---------------------------------------------------------------------------
const DB = 'generator-3d-shop', STORE = 'uebergabe', KEY = 'auftrag';

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error || new Error('IndexedDB nicht verfügbar'));
  });
}

function run(db, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('abgebrochen'));
  });
}

/** Legt den Auftrag für die nächste Seite ab ({ text, name, produkt }). */
export async function putHandover(value) {
  const db = await openDb();
  try { await run(db, 'readwrite', (s) => s.put(value, KEY)); } finally { db.close(); }
}

/** Holt einen abgelegten Auftrag und löscht ihn (null, wenn keiner da ist). */
export async function takeHandover() {
  const db = await openDb();
  try {
    const v = await run(db, 'readonly', (s) => s.get(KEY));
    await run(db, 'readwrite', (s) => s.delete(KEY));
    return v || null;
  } finally { db.close(); }
}

/** Auftrag ablegen und die Seite des zuständigen Generators öffnen. */
export async function openInTool(order) {
  const p = produktVon(order.produkt);
  if (!p) throw new Error(`Kein Generator für »${order.produkt}«`);
  await putHandover({ text: order.text, name: order.name, produkt: order.produkt });
  location.href = p.datei + '#auftrag';
}

/**
 * Für die Generator-Seiten: Wurde die Seite mit #auftrag geöffnet, den übergebenen Auftrag holen.
 * Ergebnis: { json, name } oder null.
 */
export async function pickupHandover(produkt) {
  if (location.hash !== '#auftrag') return null;
  history.replaceState(null, '', location.pathname + location.search);
  const v = await takeHandover();
  if (!v || v.produkt !== produkt) return null;
  return { json: JSON.parse(v.text), name: v.name };
}

/** Auftrag hier öffnen (load) oder an den zuständigen Generator übergeben. */
async function openHereOrThere(file, produkt, load, onError) {
  try {
    const order = await readOrderFile(file);
    if (order.produkt === produkt) await load(order.json, order.name);
    else await openInTool(order);
  } catch (e) {
    onError('Auftrag ließ sich nicht öffnen: ' + (e.message || e));
  }
}

/**
 * Knopf „Auftrag öffnen“ in der Kopfzeile (#auftraglink, Dateiauswahl #auftraglink-datei).
 * load(json, name): Auftrag in diesem Generator öffnen. Ein Auftrag für einen anderen Generator wird
 * übergeben und dessen Seite geöffnet. onError(text): Meldung anzeigen.
 */
export function bindOrderButton(produkt, load, onError) {
  const btn = document.getElementById('auftraglink');
  const input = document.getElementById('auftraglink-datei');
  if (!btn || !input) return;
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0];
    input.value = '';
    if (f) await openHereOrThere(f, produkt, load, onError);
  });
}

/**
 * Aufträge (.zip, .json) per Ziehen und Ablegen auf die ganze Seite öffnen. overlay: Element, das beim
 * Ziehen erscheint (optional). Andere Dateien (z. B. Fotos) bleiben unberührt, wenn other angegeben ist:
 * other(file) bekommt sie.
 */
export function bindOrderDrop(produkt, load, onError, overlay = null, other = null) {
  let depth = 0;
  const show = (on) => { if (overlay) overlay.hidden = !on; };
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; show(true); });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; show(false); } });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    show(false);
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (ORDER_FILE.test(f.name || '') || /json|zip/.test(f.type || '')) await openHereOrThere(f, produkt, load, onError);
    else if (other) other(f);
    else onError(`»${f.name}« ist keine Auftragsdatei (.zip oder .json).`);
  });
}

/** Kasten „Kundenauftrag“ mit Nummer, Eingang und Wunsch der Kundin / des Kunden (HTML). */
export function customerBoxHtml(a) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = a.eingang ? new Date(a.eingang) : null;
  const date = when && !isNaN(when) ? when.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const wish = String(a.kommentar || '').trim();
  const rights = a.bildrechte && a.bildrechte.bestaetigt;      // Lithophanie, seit 3.8
  return `<div class="kb-head"><b>Kundenauftrag ${esc(a.nummer || '')}</b><button type="button" class="kb-close" title="Kasten ausblenden" aria-label="Kasten ausblenden">×</button></div>`
    + `<div class="kb-meta">${esc([date && 'eingegangen ' + date, a.quelle].filter(Boolean).join(', '))}</div>`
    + (rights ? '<div class="kb-meta">Rechte am Foto vom Kunden bestätigt</div>' : '')
    + (wish ? `<div class="kb-wish"><span>Wunsch:</span> ${esc(wish)}</div>` : '<div class="kb-wish none">Kein Wunsch angegeben.</div>');
}

/** Füllt den Kasten #kunde-box (oder blendet ihn aus, wenn a fehlt). */
export function showCustomerBox(a) {
  const box = document.getElementById('kunde-box');
  if (!box) return;
  if (!a) { box.hidden = true; box.innerHTML = ''; return; }
  box.innerHTML = customerBoxHtml(a);
  box.hidden = false;
  box.querySelector('.kb-close').addEventListener('click', () => { box.hidden = true; });
}
