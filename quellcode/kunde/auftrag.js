// auftrag.js – gemeinsam für beide Seiten der Kundenversion: Warten-Anzeige, Meldungen,
// Auftragsnummer, Auftragspaket (ZIP) und Bestätigung nach „Auftrag abschicken“.
//
// Testbetrieb: „Auftrag abschicken“ sendet noch nichts, sondern lädt das Auftragspaket herunter –
// genau die Dateien, die später beim 3D-Druckservice ankommen sollen:
//   <Nummer>_<Produkt>_<Name>.3mf   druckfertiges Projekt für Bambu Studio (P1S)
//   auftrag.json                    alle Einstellungen und Daten (im Generator 3D-Shop mit „Auftrag öffnen“)
//   vorschau.png                    Ansicht des Produkts
//   LIESMICH.txt                    Zusammenfassung mit dem Wunsch der Kundin / des Kunden
import { zipSync, strToU8 } from 'fflate';

export const SHOP = '3D-Druckservice Rostock';
export const KUNDEN_VERSION = '3.13';

export const $ = (s) => document.querySelector(s);
export const $$ = (s) => Array.from(document.querySelectorAll(s));
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtNum = (v, d = 0) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

// ------------------------------------------------------------------ Warten und Meldungen
let cancelFn = null;
/** Warten-Anzeige: busy(titel, text, anteil) – busy(null) blendet aus. onCancel: Knopf „Abbrechen“. */
export function busy(title, text = '', frac = null, onCancel = undefined) {
  const el = $('#busy');
  if (title == null) { el.hidden = true; cancelFn = null; return; }
  el.hidden = false;
  $('#busy-title').textContent = title;
  $('#busy-text').textContent = text || '';
  if (frac != null) $('#busy-bar').style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
  if (onCancel !== undefined) cancelFn = onCancel;
  $('#busy-cancel').hidden = !cancelFn;
}

export function bindBusy() {
  $('#busy-cancel').addEventListener('click', () => { if (cancelFn) cancelFn(); });
}

let toastTimer = null;
export function toast(text, ms = 4500, bad = false) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.toggle('bad', !!bad);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ------------------------------------------------------------------ Arbeitsspeicher
// Handys geben einem Browser-Tab oft nur 1–2 GB Arbeitsspeicher. Reicht das für eine Berechnung nicht,
// gibt es zwei Wege:
//  - Die Berechnung bricht mit einem Speicherfehler ab (der Rechenkern bekommt keinen Speicher mehr).
//    isMemoryError erkennt das, die Seite zeigt eine verständliche Meldung statt des technischen Textes.
//  - Der Browser beendet die ganze Seite (iPhone: Safari lädt sie neu; Android: Absturzseite von Chrome).
//    Dann kann die Seite nichts mehr anzeigen. Deshalb vermerkt runStart vor der Berechnung „läuft“ im
//    Browser-Speicher, runEnd löscht den Vermerk danach – und beim normalen Verlassen der Seite
//    (pagehide, siehe watchRuns). Steht er beim nächsten Laden noch da (runCrashed), wurde die Seite
//    mitten in der Berechnung beendet.
const MEMORY_RE = /out of memory|\boom\b|bad_alloc|cannot enlarge memory|maximum memory|allocation failed|cannot allocate|out of bounds memory|memory access out of bounds|invalid array length|invalid string length|fehler im rechenprozess/i;

/**
 * Ist e (wahrscheinlich) ein Speicherfehler? Fehler des WebAssembly-Rechenkerns (RuntimeError, z. B.
 * „memory access out of bounds“, wenn er keinen Speicher mehr bekommt) und nackte Zahlen (C++-Ausnahme,
 * meist std::bad_alloc) zählen dazu – für die Kundschaft ist die Empfehlung dieselbe.
 */
export function isMemoryError(e) {
  if (!e || e.name === 'AbortError') return false;
  const msg = String(e.message != null ? e.message : e).trim();
  return e.name === 'RuntimeError' || MEMORY_RE.test(msg) || /^\d+$/.test(msg);
}

/** Vermerk „Berechnung läuft“ setzen (what: Angaben für die Meldung, z. B. Ausschnitt). */
export function runStart(key, what = {}) {
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), ...what })); } catch (e) { /* ohne Browser-Speicher */ }
}

export function runEnd(key) {
  try { localStorage.removeItem(key); } catch (e) { /* ohne Browser-Speicher */ }
}

/**
 * Wurde die Seite mitten in einer Berechnung beendet? Liefert die Angaben des Vermerks (und löscht
 * ihn) oder null. Vermerke älter als maxAgeH Stunden zählen nicht mehr.
 */
export function runCrashed(key, maxAgeH = 12) {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { v = null; }
  runEnd(key);
  if (!v || !v.t || Date.now() - v.t > maxAgeH * 3600e3 || Date.now() < v.t) return null;
  return v;
}

/**
 * Normales Verlassen der Seite (anderer Link, Tab schließen, neu laden) löscht den Vermerk; kommt die
 * Seite aus dem Zurück-Speicher des Browsers zurück und rechnet noch, wird er wieder gesetzt.
 * running(): Angaben der laufenden Berechnung oder null.
 */
export function watchRuns(key, running) {
  window.addEventListener('pagehide', () => runEnd(key));
  window.addEventListener('pageshow', (e) => { const r = e.persisted && running(); if (r) runStart(key, r); });
}

// ------------------------------------------------------------------ Auftrag
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Auftragsnummer, z. B. SK-261211-7Q4M (SK = Stadtkarte, LI = Lithophanie, dann Datum und vier Zeichen). */
export function orderNumber(prefix, d = new Date()) {
  const r = new Uint8Array(4);
  crypto.getRandomValues(r);
  const tail = Array.from(r, (b) => B32[b % B32.length]).join('');
  const ymd = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  return `${prefix}-${ymd}-${tail}`;
}

/** Angaben, die in auftrag.json mitgehen und im internen Generator angezeigt werden. */
export function orderInfo(nummer, produkt, kommentar, rows) {
  return {
    nummer, produkt,
    eingang: new Date().toISOString(),
    kommentar: String(kommentar || '').trim(),
    quelle: `Kundenversion ${KUNDEN_VERSION} (Testbetrieb)`,
    zusammenfassung: rows,
  };
}

/** Dateiname ohne Umlaute und Sonderzeichen. */
export function fileSafe(n) {
  return String(n || '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
}

function readme(info, files, credits, drucken, hinweise) {
  const L = [];
  const when = new Date(info.eingang).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  L.push(`Auftrag ${info.nummer} – ${info.produkt}`);
  L.push(`Eingegangen: ${when}`);
  L.push(`Quelle: ${SHOP}, ${info.quelle}`);
  L.push('');
  L.push('Wunsch der Kundin / des Kunden:');
  L.push(info.kommentar ? info.kommentar.split(/\r?\n/).map((s) => '  ' + s).join('\r\n') : '  (keiner)');
  L.push('');
  L.push('Zusammenfassung:');
  for (const [k, v] of info.zusammenfassung) L.push(`  ${k}: ${v}`);
  L.push('');
  L.push('Dateien:');
  const w = Math.max(...files.map((f) => f[0].length)) + 2;
  for (const [n, what] of files) L.push(`  ${n.padEnd(w)}${what}`);
  L.push('');
  if (drucken && drucken.length) {
    L.push('Drucken:');
    for (const d of drucken) L.push('  ' + d);
    L.push('');
  }
  if (hinweise && hinweise.length) {
    L.push('Vor dem Druck beachten:');
    for (const h of hinweise) L.push('  ' + h);
    L.push('');
  }
  L.push('Bearbeiten: Im Generator 3D-Shop (interne Fassung) oben links „Auftrag öffnen“ wählen und diese');
  L.push('ZIP-Datei oder auftrag.json laden. Der passende Generator öffnet sich mit allen Einstellungen,');
  L.push('der Wunsch steht oben in der Seitenleiste.');
  if (credits && credits.length) {
    L.push('');
    L.push('Quellen (gehören ins Angebot und auf den Beileger):');
    for (const c of credits) L.push('  ' + c);
    L.push('  Die Daten wurden für das Modell vereinfacht und in der Höhe angepasst.');
  }
  return L.join('\r\n') + '\r\n';
}

/**
 * Auftragspaket packen. parts: { mf (Bytes der 3MF), mfName, mfWhat (Beschreibung der 3MF, sonst Standard),
 * json (Text), png (Bytes), credits, drucken (Zeilen zum Drucken für LIESMICH.txt), hinweise (was beim Laden der Daten
 * fehlte, seit 3.9) }.
 * Ergebnis: { bytes, name }.
 */
export function packOrder(info, parts) {
  const files = [
    [parts.mfName, parts.mfWhat || 'druckfertiges Projekt für Bambu Studio (P1S, Filamente und Platten vorbelegt)'],
    ['auftrag.json', 'alle Einstellungen und Daten – im Generator 3D-Shop mit „Auftrag öffnen“ laden'],
  ];
  if (parts.png) files.push(['vorschau.png', 'Ansicht des Produkts (gerendert)']);
  files.push(['LIESMICH.txt', 'diese Übersicht']);
  const z = {
    [parts.mfName]: [parts.mf, { level: 0 }],
    'auftrag.json': strToU8(parts.json),
    'LIESMICH.txt': strToU8(readme(info, files, parts.credits, parts.drucken, parts.hinweise)),
  };
  if (parts.png) z['vorschau.png'] = [parts.png, { level: 0 }];
  return { bytes: zipSync(z, { level: 6 }), name: `Auftrag_${info.nummer}.zip` };
}

export function download(bytes, name, type = 'application/zip') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/** Bestätigung nach dem Abschicken (Dialog #fertig). */
export function showDone(info, png, zipName, onAgain) {
  const dlg = $('#fertig');
  const url = png ? URL.createObjectURL(new Blob([png], { type: 'image/png' })) : '';
  const rows = info.zusammenfassung.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  dlg.innerHTML = `${url ? `<img class="bild" src="${url}" alt="Vorschau Ihres Auftrags">` : ''}
    <div class="inhalt">
      <h2>Auftrag abgeschickt</h2>
      <p class="nummer">Ihre Auftragsnummer: <b>${esc(info.nummer)}</b></p>
      <dl>${rows}${info.kommentar ? `<dt>Ihr Wunsch</dt><dd>${esc(info.kommentar)}</dd>` : ''}</dl>
      <p class="test">Testbetrieb: Der Auftrag wird noch nicht übertragen. Ihr Browser hat ihn stattdessen als Datei „${esc(zipName)}“ gespeichert – mit der druckfertigen 3MF-Datei und allen Auftragsdaten.</p>
      <div class="knoepfe">
        <a class="btn" href="index.html">Zur Startseite</a>
        <button type="button" class="btn primary" id="fertig-ok">Weiter gestalten</button>
      </div>
    </div>`;
  dlg.querySelector('#fertig-ok').addEventListener('click', () => { dlg.close(); if (onAgain) onAgain(); });
  dlg.addEventListener('close', () => { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); }, { once: true });
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
}

/** Zusammenfassung (Liste aus [Bezeichnung, Wert]) in ein dl-Element schreiben. */
export function renderSummary(el, rows) {
  el.innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}

/** Hinweis unter der 3D-Ansicht, wenn beim Laden Daten fehlten: Text und Knopf „Noch einmal laden“; ohne Text ausgeblendet. */
export function renderDataNote(el, text, onAgain) {
  el.hidden = !text;
  el.textContent = text ? `${text} ` : '';
  if (!text) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn small quiet';
  b.id = 'daten-neu';
  b.textContent = 'Noch einmal laden';
  b.addEventListener('click', onAgain);
  el.appendChild(b);
}

/** Quellen der Karten- und Höhendaten unter der 3D-Ansicht: aufklappbar (<details>), Internetadressen als Links. */
export function renderCredits(el, credits) {
  const link = (t) => esc(t).replace(/(^|[\s(])((?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[\w./-]*[\w/])?)(?=[\s),.;]|$)/g, (m, pre, u) => `${pre}<a href="https://${u}" target="_blank" rel="noopener">${u}</a>`);
  el.innerHTML = `<summary>Quellen der Kartendaten</summary><ul>${credits.map((c) => `<li>${link(c)}</li>`).join('')}</ul>`;
}

/**
 * Kamera der 3D-Ansicht näher heran (f < 1) oder weiter weg (f > 1) bewegen – für die Knöpfe + und −
 * (Drehen und Zoomen mit Maus oder Fingern übernehmen die OrbitControls der Vorschau).
 */
export function zoomCamera(camera, controls, f) {
  const off = camera.position.clone().sub(controls.target);
  const d = off.length() * f;
  const min = controls.minDistance || 0, max = Number.isFinite(controls.maxDistance) ? controls.maxDistance : Infinity;
  off.setLength(Math.max(Math.max(min, 1), Math.min(max, d)));
  camera.position.copy(controls.target).add(off);
  controls.update();
}

/** Zeichenzähler unter dem Wunschfeld. */
export function bindWishCounter(ta, out) {
  const upd = () => { out.textContent = `${ta.value.length} / ${ta.maxLength}`; };
  ta.addEventListener('input', upd);
  upd();
}
