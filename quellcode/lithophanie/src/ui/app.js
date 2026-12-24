// Lithophanie-Generator – Oberfläche
import Module from 'manifold-3d';
import { DEFAULTS, normalize, buildModel, HOLDERS, lightOptions, SLOWDOWN, forNewPhoto, forTestImage, frameFacts, partLabel, lampMaxHeight } from '../core/model.js';
import { FRAMES, LED } from '../core/rahmen.js';
import { CONTOURS, naturalAspect } from '../core/shapes.js';
import { rgbaToGray, downscale, calibrationImage, cropRect, LIFT } from '../core/image.js';
import { safeName } from '../core/export3mf.js';
import { stlBinary } from '../core/stl.js';
import { ZipWriter } from '../core/zip.js';
import { Viewer, NoViewer } from './viewer.js';
import { drawDemo } from './demo.js';
import { orderReadme } from './readme.js';
import {
  VERSION, COLORS, readPhoto, notImageMessage, formatLabel, fittedSize as fitSize, sizeForRatio, FIT_HMAX,
  updatePhoto, finalPhoto, holdPhoto, drawCrop as drawCropOn, bindCropDrag as bindCrop,
  makeProject as projectOf, settingsData, photoFromSettings, tick,
} from './werkzeug.js';
import { readOrderFile, bindOrderButton, pickupHandover, showCustomerBox, openInTool } from '../../../gemeinsam/auftragsdatei.js';

const STORE_KEY = 'lithophanie-generator.v1';
const UI_KEY = 'lithophanie-generator.ui';      // offene Bereiche, eingeklappte Maße

const $ = (id) => document.getElementById(id);
const $q = (sel) => document.querySelector(sel);
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: d });
const fix2 = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const S = {
  p: null, gray0: null, gray: null, srcName: 'Beispielmotiv', srcDataURL: null,
  srcPhoto: false, srcW: 0, srcH: 0,   // eigenes Foto geladen? Pixelmaße des Originals
  test: false,                         // eingebautes Testbild (bleibt immer unverändert)
  ratio: null,                         // Seitenverhältnis eines aufgezogenen Ausschnitts (null = ganzes Foto)
  before: false, dragging: false,      // Vergleich „Vorher“ gewählt, Ausschnitt wird gerade gezogen (werkzeug.js, updatePhoto)
  ui: loadUi(),
  MF: null, viewer: null, model: null, holderCache: new Map(),
  light: { on: true, source: 'tealight', color: 'warm', exposure: 1 }, view: 'assembled',
  grayCanvas: null,
  // Als claude.ai-Seite (Artifact) laufen Downloads über die Fähigkeit "downloads" (nur bestimmte Dateitypen)
  inArtifact: !!(window.claude && typeof window.claude.use === 'function'),
  dl: null,
  auftrag: null,   // Angaben eines Kundenauftrags (Nummer, Eingang, Wunsch) – bleiben beim Speichern erhalten
};
const ARTIFACT_TYPES = /\.(zip|json|png|md|txt|html|pdf|csv)$/i;

// ------------------------------------------------------------------ Start
async function main() {
  S.p = normalize(forNewPhoto(normalize(loadStored() || DEFAULTS)));   // beim Start liegt das Beispielmotiv im Bild
  ledColor();
  try {
    S.viewer = new Viewer($('view3d'));
  } catch (e) {
    // ohne WebGL (z. B. Hardwarebeschleunigung aus) weiterarbeiten, nur ohne 3D-Bild
    S.viewer = new NoViewer();
    $('stage').classList.add('nogl');
    const note = document.createElement('div');
    note.className = 'nogl-note';
    note.textContent = 'Dieser Browser stellt kein WebGL bereit, deshalb fehlt die 3D-Vorschau. '
      + 'Meist ist in den Browser-Einstellungen die Hardwarebeschleunigung ausgeschaltet. '
      + 'Foto, Ausschnitt, Maße und die Dateien für den Druck funktionieren trotzdem.';
    $('view3d').appendChild(note);
  }
  busy('Lade das Geometrie-Modul …');
  try {
    const b64 = $('manifold-wasm').textContent.trim();
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    S.MF = await Module({ wasmBinary: bin, locateFile: () => 'manifold.wasm' });
    S.MF.setup();
  } catch (e) {
    console.error(e);
    fatal('Das Geometrie-Modul ließ sich nicht laden: ' + e.message);
    return;
  }
  bindUI();
  useDemo(false);
  syncUI();
  S.viewer.setLight(S.light);
  schedule({ image: true, model: true, frame: true });
  busy(null);
  // Auftrag, den die Startseite übergeben hat (#auftrag)
  pickupHandover('lithophanie').then((h) => { if (h) openSettings(h.json); }).catch((e) => toast('Übergabe des Auftrags fehlgeschlagen: ' + e.message, 7000));
}

function fatal(msg) {
  busy(null);
  const f = $('facts');
  f.innerHTML = `<div class="warn">${msg}</div>`;
}

// ------------------------------------------------------------------ Bild
function setGraySource(gray, name, dataURL, photo = null, test = false) {
  S.gray0 = downscale(gray);
  S.test = test; S.before = false; S.ratio = null;
  S.srcName = name;
  S.srcDataURL = dataURL || null;
  S.srcPhoto = !!photo;
  S.srcW = photo ? photo.w : gray.w; S.srcH = photo ? photo.h : gray.h;
  $('fileName').textContent = name;
  $('fileName').title = name;
  $('fileInfo').textContent = photo ? `${photo.w} × ${photo.h} Pixel · ${formatLabel(photo.w, photo.h)}` : '';
}

function useDemo(rebuild = true) {
  const c = drawDemo();
  const g = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  setGraySource(rgbaToGray(g.data, c.width, c.height), 'Beispielmotiv (Leuchtturm)', null);
  if (rebuild) { fitToImage(); syncUI(); schedule({ image: true, model: true }); }
}

function useTestImage() {
  setGraySource(calibrationImage(), 'Testbild (Graustufenkeil)', null, null, true);
  S.p = forTestImage(S.p);
  fitToImage();
  syncUI();
  schedule({ image: true, model: true });
}

async function loadImageFile(file) {
  if (!file) return;
  const name = file.name || 'Foto';
  const ext = (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
  if (ext === 'json' || ext === 'zip' || file.type === 'application/json' || file.type === 'application/zip') { loadSettingsFile(file); return; }
  busy('Lese das Foto …');
  try {
    const ph = await readPhoto(file);
    if (S.test) S.p.image = { ...DEFAULTS.image };          // nach dem Testbild wieder mit den normalen Werten
    setGraySource(ph.gray, name, ph.dataURL, { w: ph.w, h: ph.h });
    S.p = forNewPhoto(S.p);
    S.p.image = { ...S.p.image, zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false };
    fitToImage(true);
    syncUI();
    schedule({ image: true, model: true, frame: true });
  } catch (e) {
    console.warn(e);
    toast(e.message && !/^(The source image|Failed|Load failed|EncodingError)/i.test(e.message) ? e.message : notImageMessage(name), 9000);
  } finally {
    busy(null);
  }
}

/** Maße, bei denen die Bildfläche das Seitenverhältnis des Fotos (oder des aufgezogenen Ausschnitts) hat (werkzeug.js). */
function fittedSize(p) {
  return fitSize(p, S.gray0, S.ratio);
}

/** Ist das (gedrehte) Foto oder der aufgezogene Ausschnitt breiter als hoch? */
function photoIsWide() {
  if (S.ratio) return S.ratio > 1;
  const g = S.gray0, turned = (S.p.image.rotate || 0) % 2 === 1;
  return !!g && (turned ? g.h > g.w : g.w > g.h);
}

/**
 * Halterung wechseln. Der Bilderrahmen gibt Umriss, Maße und Rand vor; danach gelten wieder die Werte von vorher.
 * Seine Leuchtplatten sind heller und weißer als ein Teelicht, die Vorschau stellt die Lichtfarbe mit um.
 */
const FRAME_SETS = ['contour', 'width', 'height', 'frameW', 'frameT'];
function setHolder(h) {
  const was = S.p.holder === 'bilderrahmen', is = h === 'bilderrahmen';
  if (is && !was) { S.beforeFrame = Object.fromEntries(FRAME_SETS.map((k) => [k, S.p[k]])); S.p.quer = photoIsWide(); }
  S.p.holder = h;
  if (was && !is) Object.assign(S.p, S.beforeFrame || Object.fromEntries(FRAME_SETS.map((k) => [k, DEFAULTS[k]])));
  S.p = normalize(S.p);
  if (was && !is) { S.beforeFrame = null; fitToImage(); }
  if (was !== is) ledColor();
}
function ledColor() { S.light.color = S.p.holder === 'bilderrahmen' ? LED.color : 'warm'; }

/** Aufgezogenen Ausschnitt verwerfen: wieder das ganze Foto. */
function wholePhoto() {
  Object.assign(S.p.image, { zoom: 1, panX: 0, panY: 0 });
  if (S.ratio) { S.ratio = null; fitToImage(); }
}

/** Maße ans Foto anpassen; tell: Hinweis zeigen, wenn dafür die Breite geändert wurde. */
function fitToImage(tell = false) {
  if (!S.gray0) return;
  if (S.p.holder === 'bilderrahmen') { S.p.quer = photoIsWide(); S.p = normalize(S.p); return; }     // Größe fest, nur hoch oder quer
  const before = S.p.width;
  const f = fittedSize(S.p);
  S.p = normalize({ ...S.p, ...f });
  if (tell && S.p.width !== before) {
    toast(`Das Foto ist sehr hoch: Breite auf ${S.p.width} mm verringert, damit es ganz zu sehen ist (höchstens ${FIT_HMAX} mm hoch).`, 7000);
  }
}

// ------------------------------------------------------------------ Aufbau & Vorschau
let pending = null, running = false;
function schedule(kind) {
  pending = { ...(pending || {}), ...kind };
  if (!running) requestAnimationFrame(run);
}

async function run() {
  if (!pending) return;
  const k = pending; pending = null; running = true;
  try {
    if (k.image || k.model) {
      updatePhoto(S);
      const res = 0.3;
      S.model = buildModel(S.p, S.gray, S.MF, { res, maxCells: 140000, render: true, holderCache: S.holderCache });
      S.viewer.light = effectiveLight();
      syncLightUI();
      S.viewer.setModel(S.model, { frame: !!k.frame });
      S.viewer.setLight(S.viewer.light, { skipTexture: true });
      drawCrop();
      syncLift();
      syncFlame();
      updateFacts();
      syncSummaries();
      store();
    } else if (k.light) {
      S.viewer.updateTexture();
    }
  } catch (e) {
    console.error(e);
    $('facts').innerHTML = `<div class="warn">Fehler beim Aufbau: ${escapeHtml(e.message)}</div>`;
  }
  running = false;
  if (pending) requestAnimationFrame(run);
}

// Ausschnitt-Vorschau: Foto (bearbeitet), außerhalb des Ausschnitts abgedunkelt, Rahmen getönt
function drawCrop() {
  drawCropOn($('cropCanvas'), S);
}

function bindCropDrag() {
  bindCrop($('cropCanvas'), S, () => schedule({ model: true }), (z) => { $('zoom').value = z; outputOf($('zoom')); }, {
    draw: drawCrop,
    resize: (ratio) => { S.ratio = ratio; S.p = normalize({ ...S.p, ...sizeForRatio(S.p, ratio) }); syncUI(); schedule({ frame: true }); },
    label: (ratio) => { const q = normalize({ ...S.p, ...sizeForRatio(S.p, ratio) }); return `${fmt(q.width, 0)} × ${fmt(q.height, 0)} mm`; },
  });
  const hold = holdPhoto(S, () => schedule({ model: true }));
  $('zoom').addEventListener('input', hold.start);
  $('zoom').addEventListener('change', hold.end);
}

/** Aufhellen: Regler, Vergleich vorher/nachher und ein Satz dazu, was mit dem Foto geschehen ist. */
function syncLift() {
  const im = S.p.image, t = S.gray && S.gray.tone, m = S.model.p;
  const mm = (v) => fix2(m.tMax - v * (m.tMax - m.tMin));             // mittlere Helligkeit -> mittlere Dicke
  const now = fix2(S.model.info.thick.mean);
  const dark = !!t && t.before < LIFT.target - 0.002;
  let text;
  if (S.test) text = 'Das Testbild bleibt immer unverändert, damit stellt ihr die Dicke ein.';
  else if (!t) text = 'Foto wie in älteren Aufträgen, ohne Aufhellen. Der Regler schaltet es ein.';
  else if (!dark) text = 'Das Foto ist hell genug und bleibt unverändert.';
  else if (S.before) text = `Vorher: ohne Aufhellen wäre das Bild im Mittel ${now} mm dick.`;
  else if (t.lifted) text = `Dunkles Foto aufgehellt: im Mittel ${now} statt ${mm(t.before)} mm dick.`;
  else text = `Nicht aufgehellt: Das Bild ist im Mittel ${now} mm dick und wirkt dunkel.`;
  $('liftHint').textContent = text;
  $('lift').disabled = S.test;
  $('beforeRow').hidden = S.test || !dark || !(im.lift > 0);
  document.querySelectorAll('#beforeSeg button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.v === '1') === S.before)));
}

// ------------------------------------------------------------------ Kennzahlen
function updateFacts() {
  const m = S.model, p = m.p, i = m.info;
  const rows = [];
  const s = i.size;
  let dims;
  if (p.shape === 'zylinder') dims = `Ø ${fmt(i.outerDiameter)} × ${fmt(s[2])} mm`;
  else if (p.shape === 'bogen') dims = `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm`;
  else dims = `${fmt(s[0])} × ${fmt(s[2])} mm`;
  rows.push(['Lithophanie', dims, `ca. ${fmt(i.grams, 0)} g`]);
  const n = p.shape === 'zylinder' ? p.repeats : 1;
  rows.push(['Bildfläche', `${fmt(i.imageMM[0] / n)} × ${fmt(i.imageMM[1])} mm` + (n > 1 ? `, ${n}× ringsum` : ''), '']);
  rows.push(['Dicke im Bild', `im Mittel ${fix2(i.thick.mean)} mm, ${fmt(i.thick.thick * 100, 0)} % über ${fmt(p.tMax - 0.5)} mm`, '']);
  if (i.print) {
    // Druckeinstellungen der Lithophanie, wie sie in der Projektdatei stehen
    const pr = i.print;
    const druck = [p.fill === 'fuellung' ? '2 Wände + Füllung' : `nur Wände (${pr.walls} je Seite)`, `Rand ${pr.brim} mm`,
      pr.slowdown ? `ab ${SLOWDOWN.startH / 10} cm langsamer` : ''].filter(Boolean).join(' · ');
    rows.push(['Druck', druck, '']);
  }
  for (const h of i.holders) {
    const hs = h.size;
    const nm = partLabel(h.name).replace(' mit Teelicht', '');
    rows.push([nm, ['Lampensockel', 'Kopfring', 'Deckel'].includes(h.name) ? `Ø ${fmt(hs[0])} × ${fmt(hs[2])} mm` : `${fmt(hs[0])} × ${fmt(hs[1])} × ${fmt(hs[2])} mm`,
      `ca. ${fmt(h.grams, 0)} g`]);
  }
  let html = '<table>' + rows.map(r => `<tr><th>${escapeHtml(r[0])}</th><td>${r[1]}</td><td class="g">${r[2]}</td></tr>`).join('') + '</table>';
  const notes = [...m.warnings, ...photoNotes(m)];
  if (notes.length) html += notes.map(w => `<div class="warn">${escapeHtml(w)}</div>`).join('');
  // Kopfzeile zum Ein- und Ausklappen; eingeklappt steht nur die Kurzfassung da
  const collapsed = !!S.ui.factsCollapsed;
  const total = i.grams + i.holders.reduce((a, h) => a + h.grams, 0);
  const sum = `${dims} · ca. ${fmt(total, 0)} g` + (notes.length ? ` · ${notes.length} ${notes.length === 1 ? 'Hinweis' : 'Hinweise'}` : '');
  const head = `<button type="button" class="facts-head" id="factsToggle" aria-expanded="${!collapsed}" title="${collapsed ? 'Maße und Hinweise zeigen' : 'Einklappen'}">` +
    `<span>${collapsed ? escapeHtml(sum) : 'Maße und Gewicht'}</span><span class="chev" aria-hidden="true"></span></button>`;
  $('facts').innerHTML = head + (collapsed ? '' : html);
  $('facts').classList.toggle('collapsed', collapsed);
  $('slotInfo').textContent = m.layout.slotDepth > 0 ? `Steckzone unten: ${fmt(m.layout.slotDepth)} mm (steckt in der Halterung)` : '';
}

/** Hinweise zum eigenen Foto: viel abgeschnitten, zu wenig Pixel für die Größe. */
function photoNotes(m) {
  if (!S.srcPhoto || !S.gray) return [];
  const out = [];
  const L = m.layout, p = m.p, img = S.gray;
  const tileW = m.info.imageMM[0] / (L.repeats || 1);
  // 1) Anteil des Fotos, der ohne Zoom sichtbar bleibt
  const c1 = cropRect(img, L.aspect, 1, 0, 0);
  const frac = Math.min(1, (Math.min(c1.cw, img.w) * Math.min(c1.ch, img.h)) / (img.w * img.h));
  if (frac < 0.7 && !S.ratio) {          // selbst aufgezogen: kein Hinweis
    const where = c1.cw < img.w - 1 ? 'links und rechts' : 'oben und unten';
    const f = fittedSize(p);
    let tip = '';
    if (p.holder === 'bilderrahmen') tip = ' Der Bilderrahmen hat ein festes Format: Den Ausschnitt im Bild durch Ziehen wählen, oder eine andere Größe.';
    else if (Math.abs(f.height - p.height) > 1 || f.width !== p.width) tip = ' »Höhe ans Bild anpassen« zeigt das ganze Foto.';
    else if (p.shape === 'zylinder' && where === 'oben und unten' && p.repeats < 4) tip = ' Mit »Bild ringsum: automatisch« ist mehr davon zu sehen.';
    else if (p.shape === 'flach' && p.contour === 'herz') tip = ' Das Herz hat eine feste Form – den Ausschnitt im Bild links durch Ziehen wählen.';
    out.push(`Vom Foto bleiben etwa ${Math.round(frac * 100)} % sichtbar, ${where} wird abgeschnitten.${tip}`);
  }
  // 2) Auflösung: Pixel des Ausschnitts je mm Bildbreite
  const cr = cropRect(img, L.aspect, p.image.zoom, p.image.panX, p.image.panY);
  const ppm = Math.min(cr.cw, img.w) / tileW;
  if (ppm < 2.5) {
    const need = Math.ceil(4 * tileW * (img.w / Math.min(cr.cw, img.w)) / 100) * 100;
    out.push(`Für diese Größe hat das Foto wenig Pixel (etwa ${fmt(ppm, 1)} je mm) – feine Details werden weich. Gut wäre ein Foto mit mindestens ${need} Pixel Breite.`);
  }
  return out;
}

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ------------------------------------------------------------------ Bedienelemente
function outputOf(input) {
  const out = input.parentElement.querySelector('output');
  if (!out) return;
  const v = Number(input.value) * (Number(input.dataset.scale) || 1);
  const unit = input.dataset.unit || '';
  const d = input.dataset.dec !== undefined ? Number(input.dataset.dec) : (Number(input.step) < 1 ? 2 : 0);
  out.textContent = input.dataset.zero && v === 0 ? input.dataset.zero : (input.dataset.sign && v > 0 ? '+' : '') + fmt(v, d) + unit;
}

function bindUI() {
  // Datei laden
  if ($('btnOpen')) $('btnOpen').addEventListener('click', () => $('fileInput').click());
  $('btnOpenImage').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => { loadImageFile(e.target.files[0]); e.target.value = ''; });
  $('btnDemo').addEventListener('click', () => { S.p = forNewPhoto({ ...S.p, image: { ...DEFAULTS.image } }); useDemo(true); });
  $('btnTest').addEventListener('click', useTestImage);
  // Drag & Drop auf das ganze Fenster
  let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('dropHint').hidden = false; });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('dropHint').hidden = true; } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; $('dropHint').hidden = true;
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadImageFile(f);
  });
  bindCropDrag();

  // Bildwerkzeuge
  $('btnRotate').addEventListener('click', () => { S.ratio = null; S.p.image.rotate = ((S.p.image.rotate || 0) + 1) % 4; S.p.image.panX = S.p.image.panY = 0; fitToImage(true); syncUI(); schedule({ image: true, model: true, frame: true }); });
  $('btnMirror').addEventListener('click', () => { S.p.image.mirror = !S.p.image.mirror; schedule({ image: true }); });
  $('btnResetCrop').addEventListener('click', () => { const own = !!S.ratio; wholePhoto(); syncUI(); schedule(own ? { model: true, frame: true } : { model: true }); });
  $('btnResetAdj').addEventListener('click', () => {
    Object.assign(S.p.image, { auto: !S.test, brightness: 0, contrast: 0, gamma: 1, sharpen: 0, smooth: 0, invert: false });
    syncUI(); schedule({ image: true });
  });

  // generische Felder: data-img (Bild), data-p (Modell)
  document.querySelectorAll('[data-img]').forEach((el) => {
    const key = el.dataset.img;
    const ev = el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      S.p.image[key] = el.type === 'checkbox' ? el.checked : Number(el.value);
      if (key === 'lift') { S.p.image.visible = true; S.before = false; }     // auch bei älteren Aufträgen nur am sichtbaren Teil messen
      if (el.type === 'range') outputOf(el);
      schedule(key === 'zoom' ? { model: true } : { image: true });
    });
  });
  document.querySelectorAll('[data-p]').forEach((el) => {
    const key = el.dataset.p;
    const isNum = el.type === 'number' || el.type === 'range' || el.dataset.num !== undefined;
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'number' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (isNum) {
        const raw = String(el.value).trim().replace(',', '.');
        v = Number(raw);
        if (raw === '' || !isFinite(v)) { el.value = S.p[key]; return; }   // leeres oder ungültiges Feld: alten Wert zeigen
        if (el.type === 'number') {
          if (el.min !== '') v = Math.max(Number(el.min), v);
          if (el.max !== '') v = Math.min(Number(el.max), v);
        }
      }
      S.p[key] = v;
      // Herz und Kreis haben eine feste Form: Breite und Höhe ändern sich gemeinsam (in den Grenzen der Felder)
      const nat = S.p.shape === 'flach' ? naturalAspect(S.p.contour) : null;
      if (nat && (key === 'width' || key === 'height')) {
        const wMax = Number($q('input[data-p=width]').max) || 240, hMax = Number($q('input[data-p=height]').max) || 240;
        let w = key === 'width' ? v : v * nat;
        if (w > wMax) w = wMax;
        if (w / nat > hMax) w = hMax * nat;
        S.p.width = Math.round(w); S.p.height = Math.round(S.p.width / nat);
      }
      S.p = normalize(S.p);
      if (el.type === 'range') outputOf(el);
      if (el.type === 'number' && Number(el.value) !== S.p[key]) el.value = S.p[key];
      // Lampe: Die Höhe folgt dem Durchmesser, sonst wäre das Foto beschnitten oder die Lampe zu hoch
      if (key === 'diameter') { fitToImage(); syncUI(false); schedule({ model: true, frame: true }); }
      else if (key !== 'name') { syncUI(false); schedule({ model: true }); } else store();
    });
  });

  // Lampe: Zahl der Bilder ringsum (danach passt die Höhe wieder zum Foto) und was oben draufkommt
  $('repeatSelect').addEventListener('change', (e) => {
    const n = Number(e.target.value);
    S.p.repeatAuto = n === 0;
    if (n) S.p.repeats = n;
    fitToImage();
    syncUI(false); schedule({ model: true, frame: true });
  });
  $('topSelect').addEventListener('change', (e) => {
    S.p.topRing = e.target.value !== 'offen';
    if (S.p.topRing) S.p.lid = e.target.value === 'deckel';
    S.p = normalize(S.p);
    syncUI(false); schedule({ model: true });
  });

  // Vergleich vorher/nachher: nur die Ansicht, die Druckdateien entstehen immer mit dem aufgehellten Foto
  document.querySelectorAll('#beforeSeg button').forEach((b) => b.addEventListener('click', () => { S.before = b.dataset.v === '1'; schedule({ image: true }); }));

  // Form, Umriss, Halterung, Farbe
  document.querySelectorAll('#shapeSeg button').forEach((b) => b.addEventListener('click', () => {
    if (S.p.shape === b.dataset.v) return;
    if (S.p.holder === 'bilderrahmen') setHolder('standfuss');
    S.p.shape = b.dataset.v;
    S.p.holder = Object.keys(HOLDERS[S.p.shape])[0];
    S.p = normalize(S.p);
    fitToImage();
    syncUI(); schedule({ model: true, frame: true });
  }));
  document.querySelectorAll('#contourTiles button').forEach((b) => b.addEventListener('click', () => {
    if (S.p.holder === 'bilderrahmen' && b.dataset.v !== 'rechteck') {
      setHolder('standfuss');
      toast('Den Bilderrahmen gibt es nur für das Rechteck. Als Halterung steht jetzt wieder der Standfuß da.', 6000);
    }
    const prev = S.p.contour;
    S.p.contour = b.dataset.v;
    S.p = normalize(S.p);
    // Herz (feste Form) und Rundbogen (Mindesthöhe) verändern die Höhe – beim Wechsel neu ans Foto anpassen
    if (prev !== S.p.contour && ['herz', 'kreis', 'rundbogen'].some((c) => c === prev || c === S.p.contour)) fitToImage();
    syncUI(); schedule({ model: true, frame: true });
  }));
  // Bilderrahmen: Größe und Lage
  $('frameSize').innerHTML = Object.entries(FRAMES).map(([k, f]) => `<button type="button" data-v="${k}" title="${f.name}: ${f.a} × ${f.b} mm mit Rand">${fmt(f.a / 10)} × ${fmt(f.b / 10)}</button>`).join('');
  $('frameSize').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.p.rahmen = b.dataset.v; S.p = normalize(S.p); syncUI(false); schedule({ model: true, frame: true }); } });
  $('frameTurn').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.p.quer = b.dataset.v === '1'; S.p = normalize(S.p); syncUI(false); schedule({ model: true, frame: true }); } });
  $('btnFitAspect').addEventListener('click', () => { if (S.ratio) wholePhoto(); fitToImage(true); syncUI(); schedule({ model: true, frame: true }); });

  // Ansicht und Licht
  document.querySelectorAll('#viewSeg button').forEach((b) => b.addEventListener('click', () => {
    S.view = b.dataset.v;
    document.querySelectorAll('#viewSeg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    S.viewer.setView(S.view);
  }));
  $('btnFront').addEventListener('click', () => S.viewer.front());
  $('btnFrame').addEventListener('click', () => S.viewer.frame());
  $('lightSwitch').addEventListener('click', () => {
    S.light.on = !S.light.on;
    applyLight();
  });
  $('lightSource').addEventListener('change', (e) => { S.light.source = e.target.value; applyLight(); });
  $('lightColor').addEventListener('change', (e) => { S.light.color = e.target.value; applyLight(); });
  let expT = null;
  $('exposure').addEventListener('input', (e) => {
    S.light.exposure = Number(e.target.value);
    clearTimeout(expT);
    expT = setTimeout(applyLight, 60);
  });

  // Export
  $('btn3mf').addEventListener('click', () => guarded(exportProject));
  $('btnStl').addEventListener('click', () => guarded(exportStl));
  if (S.inArtifact) {
    // claude.ai-Seite: kein Ordnerzugriff – stattdessen alles als ein ZIP
    $('btnFolder').hidden = false;
    $('btnFolder').textContent = 'Alles als ZIP';
    $('btnFolder').addEventListener('click', () => guarded(exportZipAll));
    window.claude.use('downloads').then((d) => { S.dl = d; }).catch(() => { S.dl = null; });
  } else if (window.showDirectoryPicker) {
    $('btnFolder').hidden = false;
    $('btnFolder').addEventListener('click', () => guarded(exportFolder));
  }
  $('btnSaveSettings').addEventListener('click', () => guarded(saveSettings));
  bindOrderButton('lithophanie', (json) => openSettings(json), (t) => toast(t, 7000));
  $('btnLoadSettings').addEventListener('click', () => $('settingsInput').click());
  $('settingsInput').addEventListener('change', (e) => { loadSettingsFile(e.target.files[0]); e.target.value = ''; });

  // aufklappbare Bereiche: Zustand merken
  document.querySelectorAll('details.acc, details.more').forEach((d) => {
    if (S.ui.open && d.id && d.id in S.ui.open) d.open = !!S.ui.open[d.id];
    d.addEventListener('toggle', () => {
      if (!d.id) return;
      (S.ui.open ||= {})[d.id] = d.open;
      storeUi();
      if (d.id === 'accFoto' && d.open) drawCrop();
    });
  });
  // Anzahl Teelichter
  document.querySelectorAll('#lightCount button').forEach((b) => b.addEventListener('click', () => {
    if (b.disabled) return;
    S.p.lights = Number(b.dataset.v);
    S.p = normalize(S.p);
    syncUI(false); schedule({ model: true });
  }));
  // Maße und Hinweise ein-/ausklappen
  $('facts').addEventListener('click', (e) => {
    if (!e.target.closest('#factsToggle')) return;
    S.ui.factsCollapsed = !S.ui.factsCollapsed;
    storeUi();
    updateFacts();
  });

  window.addEventListener('resize', () => drawCrop());
}

function loadUi() {
  try { const u = JSON.parse(localStorage.getItem(UI_KEY)); return u && typeof u === 'object' ? u : {}; } catch { return {}; }
}
function storeUi() {
  try { localStorage.setItem(UI_KEY, JSON.stringify(S.ui)); } catch { /* privat */ }
}

const HOLDER_SHORT = { standfuss: 'Standfuß', leuchtsockel: 'Leuchtsockel', bilderrahmen: 'Bilderrahmen', keine: 'ohne Halterung', bogenfuss_licht: 'Bogenfuß', bogenfuss: 'Bogenfuß', lampensockel: 'Lampensockel' };
const WITH_LIGHT = ['leuchtsockel', 'bogenfuss_licht', 'lampensockel'];

/** Kurzinfo in den Köpfen der Bereiche (sichtbar, solange sie eingeklappt sind). */
function syncSummaries() {
  const p = S.p;
  $('sumFoto').textContent = S.srcName || '';
  let form;
  if (p.shape === 'flach') form = `${CONTOURS[p.contour].replace(' (Fenster)', '')} · ${fmt(p.width, 0)} × ${fmt(p.height, 0)} mm`;
  else if (p.shape === 'bogen') form = `Gebogen ${fmt(p.angle, 0)}° · ${fmt(p.width, 0)} × ${fmt(p.height, 0)} mm`;
  else form = `Lampe · Ø ${fmt(p.diameter, 0)} × ${fmt(p.height, 0)} mm` + (p.repeats > 1 ? ` · ${p.repeats}× ringsum` : '');
  $('sumForm').textContent = form;
  const parts = [HOLDER_SHORT[p.holder] || ''];
  if (p.holder !== 'keine') {
    const n = S.model && S.model.p.holder === p.holder ? S.model.lights.length : 0;
    if (n) parts.push(n === 1 ? '1 Teelicht' : `${n} Teelichter`);
    parts.push((COLORS.find((c) => c.hex.toUpperCase() === p.holderColor.toUpperCase()) || {}).label || '');
  } else if (p.eyelet) parts.push('mit Öse');
  $('sumHalter').textContent = parts.filter(Boolean).join(' · ');
  $('sumFein').textContent = `${fmt(p.tMin, 1)}–${fmt(p.tMax, 1)} mm · Rahmen ${fmt(p.frameW, 1)} mm` + (p.fill === 'fuellung' ? ' · Füllung' : '');
  $('sumAuftrag').textContent = p.name || '';
}

/** Auswahl der Teelicht-Anzahl: passende Anzahlen anbieten, Grund für die übrigen zeigen. */
function syncLightCount() {
  const opt = WITH_LIGHT.includes(S.p.holder) ? lightOptions(S.p) : null;
  if (!opt) { $('lightHint').textContent = ''; return; }
  const sel = S.p.lights;
  $('lightCount').querySelectorAll('button').forEach((b) => {
    const n = Number(b.dataset.v);
    const ok = n === 0 || !!opt.ok[n];
    b.setAttribute('aria-pressed', String(n === sel));
    b.disabled = !ok && n !== sel;
    b.title = n === 0 ? `Automatisch: ${opt.auto || 'keines'}` : (ok ? '' : opt.why[n]);
  });
  const where = S.p.shape === 'flach' ? ' – eines je etwa 80 mm Bildbreite.' : S.p.shape === 'bogen' ? (S.p.stand === 'saeule' ? ' – nebeneinander im Bogen.' : ' – über den Bogen verteilt.') : ' in der Mitte.';
  let hint = '';
  if (sel === 0) {
    hint = opt.auto ? `Automatisch ${opt.auto === 1 ? 'ein Teelicht' : opt.auto + ' Teelichter'}${where}`
      : (S.p.shape === 'bogen' ? 'Für ein Teelicht ist der Bogen zu eng.' : 'Für ein Teelicht ist die Lampe zu schmal.');
  } else if (!opt.ok[sel]) {
    hint = `${opt.why[sel]} Es werden weniger eingesetzt.`;
  } else if (S.p.shape === 'flach' && opt.len && opt.len[sel] > opt.len0 + 0.5) {
    hint = `Für ${sel} Teelichter wird der Leuchtsockel ${fmt(opt.len[sel], 0)} mm lang – breiter als das Bild.`;
  }
  $('lightHint').textContent = hint;
}

/** Wo steht die Flamme, und wie viel Licht kommt oben und in der dunkelsten Ecke an? */
function syncFlame() {
  const l = S.model.info.light, pct = (v) => fmt(v * 100, 0) + '\u00a0%';
  if (l && l.led) $('flameHint').textContent = `Die LEDs leuchten gleichmäßig, zum Rand hin wird es dunkler: Oben in der Mitte kommen ${pct(l.top)} des hellsten Lichts an, in den Ecken ${pct(l.low)}.`;
  else $('flameHint').textContent = l ? `Flamme ${fmt(l.d, 0)} mm ${S.p.shape === 'zylinder' ? 'von der Wand' : 'hinter dem Bild'}, ${fmt(l.z, 0)} mm über dem Tisch. Oben kommen ${pct(l.top)} des hellsten Lichts an, an der dunkelsten Stelle ${pct(l.low)}.` : '';
}

/** Ohne Licht in der Halterung wird gleichmäßig von hinten beleuchtet (Fenster, Lichtbox). */
function effectiveLight() {
  const own = S.model && !!S.model.info.light;
  return { ...S.light, source: own ? S.light.source : 'uniform' };
}

function syncLightUI() {
  const own = S.model && !!S.model.info.light;
  const sel = $('lightSource');
  $('ownLight').disabled = !own;
  $('ownLight').textContent = S.p.holder === 'bilderrahmen' ? 'LED-Platten' : 'Teelicht';
  sel.value = own ? S.light.source : 'uniform';
  sel.title = own ? '' : 'Diese Halterung hat kein Teelicht – Licht kommt gleichmäßig von hinten.';
  $('lightColor').value = S.light.color;
}

function applyLight() {
  $('lightSwitch').setAttribute('aria-pressed', String(S.light.on));
  document.body.classList.toggle('lights-on', S.light.on);
  $('lightOpts').classList.toggle('off', !S.light.on);
  syncLightUI();
  S.viewer.setLight(effectiveLight());
}

/** Bedienelemente aus S.p füllen und je nach Form ein-/ausblenden */
function syncUI(all = true) {
  const p = S.p;
  document.querySelectorAll('[data-p]').forEach((el) => {
    const v = p[el.dataset.p];
    if (el === document.activeElement && el.type === 'number') return;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
    if (el.type === 'range') outputOf(el);
  });
  if (all) {
    document.querySelectorAll('[data-img]').forEach((el) => {
      const v = p.image[el.dataset.img];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
      if (el.type === 'range') outputOf(el);
    });
  }
  document.querySelectorAll('#shapeSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === p.shape)));
  document.querySelectorAll('#contourTiles button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === p.contour)));
  // Halterungen der Form
  const hl = $('holderList');
  const opts = HOLDERS[p.shape];
  if (hl.dataset.shape !== p.shape) {
    hl.dataset.shape = p.shape;
    hl.innerHTML = Object.entries(opts).map(([k, label]) =>
      `<label class="radio"><input type="radio" name="holder" value="${k}"><span>${label}</span></label>`).join('');
    hl.querySelectorAll('input').forEach((r) => r.addEventListener('change', () => { setHolder(r.value); syncUI(false); schedule({ model: true, frame: true }); }));
  }
  hl.querySelectorAll('input').forEach((r) => { r.checked = r.value === p.holder; });
  // Bilderrahmen: Größe und Lage; Maße, Rand und Umriss sind dann fest
  const rahmen = p.holder === 'bilderrahmen';
  $('frameSize').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === p.rahmen)));
  $('frameTurn').querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', String((b.dataset.v === '1') === p.quer)); b.disabled = FRAMES[p.rahmen].a === FRAMES[p.rahmen].b; });
  for (const k of ['width', 'height', 'frameW', 'frameT']) $q(`input[data-p=${k}]`).disabled = rahmen;
  if (rahmen) {
    const f = frameFacts(p);
    $('frameHint').textContent = `Für ${f.boards} Leuchtplatten „Lithophane LED Backlight Board Kit“ von Bambu (${f.kit}). Außen ${f.outer.map((v) => fmt(v, 0)).join(' × ')} mm. Die Platten gehören nicht dazu, verkauft wird der Rahmen ohne LED.`;
  }
  // Sichtbarkeit
  const show = (sel, on) => document.querySelectorAll(sel).forEach((el) => { el.hidden = !on; });
  show('[data-show~="flach"]', p.shape === 'flach');
  show('[data-show~="bogen"]', p.shape === 'bogen');
  show('[data-show~="zylinder"]', p.shape === 'zylinder');
  show('[data-show~="breite"]', p.shape !== 'zylinder');
  show('[data-show~="abgerundet"]', p.shape === 'flach' && p.contour === 'abgerundet');
  show('[data-show~="lampensockel"]', p.holder === 'lampensockel');
  show('[data-show~="eyelet"]', p.shape === 'flach' && p.holder === 'keine');
  show('[data-show~="halter"]', p.holder !== 'keine');
  show('[data-show~="schlitz"]', p.holder !== 'keine' && !rahmen);
  show('[data-show~="rahmen"]', rahmen);
  show('[data-show~="frei"]', !rahmen);
  show('[data-show~="ausgleich"]', WITH_LIGHT.includes(p.holder) || rahmen);
  show('[data-show~="licht"]', WITH_LIGHT.includes(p.holder));
  show('[data-show~="stand"]', ['leuchtsockel', 'bogenfuss_licht'].includes(p.holder));
  show('[data-show~="saeule"]', ['leuchtsockel', 'bogenfuss_licht'].includes(p.holder) && p.stand === 'saeule');
  $('widthLabel').textContent = p.shape === 'bogen' ? 'Breite abgewickelt' : 'Breite';
  $('repeatSelect').value = p.repeatAuto ? '0' : String(p.repeats);
  $('repeatSelect').options[0].textContent = p.repeatAuto && p.shape === 'zylinder' ? `automatisch (${p.repeats}×)` : 'automatisch';
  $('repeatHint').textContent = p.repeatAuto
    ? 'Querformat 2×, Hochformat 3× oder 4×: So ist das Motiv von vorn ganz zu sehen. Ein Panorama läuft einmal herum.'
    : 'Von vorn sieht man nur etwa ein Drittel des Umfangs gut.';
  $('repeatHint').textContent += ` Bei diesem Durchmesser höchstens ${fmt(lampMaxHeight(p.diameter), 0)} mm hoch, sonst wird es oben dunkel.`;
  $('topSelect').value = !p.topRing ? 'offen' : p.lid ? 'deckel' : 'ring';
  // Farben
  document.querySelectorAll('#holderColors button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.hex.toUpperCase() === p.holderColor.toUpperCase())));
  $('holderColorName').textContent = (COLORS.find(c => c.hex.toUpperCase() === p.holderColor.toUpperCase()) || {}).label || '';
  syncLightCount();
  syncSummaries();
}

function buildColorSwatches() {
  const box = $('holderColors');
  box.innerHTML = COLORS.map(c => `<button type="button" class="swatch" data-hex="${c.hex}" title="${c.label}" aria-label="${c.label}" style="--c:${c.hex}"></button>`).join('');
  box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const c = COLORS.find(x => x.hex === b.dataset.hex);
    S.p.holderColor = c.hex; S.p.holderColorName = c.file;
    syncUI(false);
    if (S.model) { S.model.p.holderColor = c.hex; S.viewer.holderMat.color.set(c.hex); S.viewer.request(); }
    syncSummaries();
    store();
  }));
}

// ------------------------------------------------------------------ Speichern / Laden
function store() {
  clearTimeout(store.t);
  store.t = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(S.p)); } catch { /* privat */ } }, 300);
}
function loadStored() {
  try { const s = localStorage.getItem(STORE_KEY); return s ? JSON.parse(s) : null; } catch { return null; }
}

async function saveSettings() {
  const data = settingsData(S.p, S.srcName, S.srcDataURL, S.auftrag);
  if (await deliver(`${safeName(S.p.name)}_Einstellungen.json`, new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))) {
    toast('Einstellungen gespeichert.');
  }
}

async function loadSettingsFile(file) {
  if (!file) return;
  try {
    let order;
    try { order = await readOrderFile(file); } catch (e) { throw new Error(/JSON|ZIP|Auftrag/.test(e.message) ? 'keine gültige Einstellungsdatei' : e.message); }
    // Auftrag eines anderen Generators (z. B. Stadtkarte): dort öffnen
    if (order.produkt !== 'lithophanie') { await openInTool(order); return; }
    await openSettings(order.json);
  } catch (e) {
    toast('Die Datei ließ sich nicht laden: ' + e.message);
  }
}

/** Einstellungen (geparste Datei) übernehmen: Maße, Foto, Kundenangaben. */
async function openSettings(d) {
  try {
    if (!d || typeof d !== 'object' || !d.params || typeof d.params !== 'object') throw new Error('keine Einstellungen gefunden');
    const photo = await photoFromSettings(d);
    S.p = normalize(d.params);
    S.before = false; S.beforeFrame = null; S.ratio = null;
    ledColor();
    if (photo) setGraySource(photo.gray, typeof d.imageName === 'string' && d.imageName ? d.imageName : 'Foto', d.image, photo);
    S.auftrag = d.auftrag && typeof d.auftrag === 'object' ? d.auftrag : null;
    showCustomerBox(S.auftrag);
    syncUI();
    schedule({ image: true, model: true, frame: true });
    toast(S.auftrag ? `Kundenauftrag ${S.auftrag.nummer || ''} geladen${photo ? ' (mit Foto).' : ' (ohne Foto).'}` : photo ? 'Einstellungen und Foto geladen.' : 'Einstellungen geladen (ohne Foto).', S.auftrag ? 6000 : 4200);
  } catch (e) {
    toast('Die Datei ließ sich nicht laden: ' + e.message);
  }
}

// ------------------------------------------------------------------ Export
async function guarded(fn) {
  try { await fn(); }
  catch (e) {
    if (e && e.name === 'AbortError') return;
    console.error(e);
    toast('Export fehlgeschlagen: ' + (e.message || e));
  } finally { busy(null); }
}

function fullModel() {
  return buildModel(S.p, finalPhoto(S), S.MF, { res: S.p.res, maxCells: 500000, holderCache: S.holderCache });
}

async function makeProject(model) {
  return projectOf(model, S.viewer, busy);
}

async function makeStls(model) {
  const out = [];
  const slug = safeName(model.p.name);
  for (const part of model.parts) {
    const color = part.filament === 1 ? 'Weiss' : model.p.holderColorName;
    out.push({ name: `${slug}__${safeName(part.name)}__F${part.filament}-${safeName(color)}.stl`, bytes: stlBinary(part.mesh) });
  }
  return out;
}

async function exportProject() {
  busy('Erzeuge die Netze in Druckauflösung …');
  await tick();
  const model = fullModel();
  const bytes = await makeProject(model);
  if (await deliver(`${safeName(S.p.name)}.3mf`, new Blob([bytes], { type: 'model/3mf' }))) {
    toast(`Projektdatei gespeichert (${fmt(bytes.length / 1e6)} MB).`);
  }
}

async function exportStl() {
  busy('Erzeuge die Netze in Druckauflösung …');
  await tick();
  const model = fullModel();
  const stls = await makeStls(model);
  busy('Packe die STL-Dateien …');
  await tick();
  const zip = new ZipWriter();
  for (const s of stls) await zip.add(s.name, s.bytes);
  const bytes = zip.finish();
  if (await deliver(`${safeName(S.p.name)}_STL.zip`, new Blob([bytes], { type: 'application/zip' }))) toast('STL-Dateien gespeichert.');
}

/** Alle Dateien eines Auftrags: Projektdatei, STL, Vorschau, Einstellungen, Anleitung. */
async function buildPackage() {
  busy('Erzeuge die Netze in Druckauflösung …');
  await tick();
  const slug = safeName(S.p.name);
  const model = fullModel();
  const proj = await makeProject(model);
  const stls = await makeStls(model);
  busy('Zeichne die Vorschau …');
  await tick();
  const was = { view: S.view, light: { ...S.light } };
  if (S.view !== 'assembled') S.viewer.setView('assembled');
  if (!S.light.on) S.viewer.setLight({ ...effectiveLight(), on: true });
  const png = await S.viewer.snapshot(1600, 1200);
  if (was.view !== 'assembled') S.viewer.setView(was.view);
  if (!was.light.on) S.viewer.setLight(effectiveLight());
  const settings = settingsData(S.p, S.srcName, S.srcDataURL, S.auftrag);
  const files = [
    { name: `${slug}.3mf`, bytes: proj, what: 'Projektdatei für Bambu Studio – damit drucken' },
    ...stls.map(s => ({ name: `stl/${s.name}`, bytes: s.bytes, what: 'Einzelteil als STL (Ausweichweg)' })),
    ...(png ? [{ name: 'vorschau.png', bytes: png, what: 'Vorschau im Durchlicht (gerendert, kein Foto)' }] : []),
    { name: 'einstellungen.json', bytes: new TextEncoder().encode(JSON.stringify(settings, null, 1)), what: 'Einstellungen und Foto – im Generator über „Einstellungen laden“ wieder öffnen' },
  ];
  files.push({ name: 'README.md', bytes: new TextEncoder().encode(orderReadme(model, files)), what: '' });
  return { slug, files };
}

async function exportFolder() {
  const dir = await window.showDirectoryPicker({ id: 'lithophanie', mode: 'readwrite' });
  const { slug, files } = await buildPackage();
  busy('Schreibe die Dateien …');
  const sub = await dir.getDirectoryHandle(slug, { create: true });
  for (const f of files) {
    const parts = f.name.split('/');
    let d = sub;
    for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg, { create: true });
    const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(f.bytes);
    await w.close();
  }
  toast(`Gespeichert im Ordner „${slug}“.`);
}

async function exportZipAll() {
  const { slug, files } = await buildPackage();
  busy('Packe alles in eine ZIP-Datei …');
  await tick();
  const zip = new ZipWriter();
  for (const f of files) await zip.add(`${slug}/${f.name}`, f.bytes, !/\.(3mf|png)$/i.test(f.name));
  if (await deliver(`${slug}.zip`, new Blob([zip.finish()], { type: 'application/zip' }))) toast('ZIP-Datei gespeichert.');
}

/**
 * Datei an den Nutzer geben. Als Datei geöffnet: normaler Download. Als claude.ai-Seite: über die
 * Fähigkeit "downloads"; Dateitypen außerhalb der erlaubten Liste (3MF, STL) kommen in ein ZIP.
 */
async function deliver(name, blob) {
  if (!S.inArtifact) { download(blob, name); return true; }
  if (!S.dl) { toast('Speichern ist in dieser Ansicht nicht möglich. Öffne den Generator auf dem Rechner (Generator starten.bat).'); return false; }
  let fname = name, data = blob;
  if (!ARTIFACT_TYPES.test(name)) {
    const z = new ZipWriter();
    await z.add(name, new Uint8Array(await blob.arrayBuffer()), !/\.3mf$/i.test(name));
    fname = name.replace(/\.[^.]+$/, '') + '.zip';
    data = new Blob([z.finish()], { type: 'application/zip' });
  }
  busy(null);
  try {
    await S.dl.save({ filename: fname, data });
    return true;
  } catch (e) {
    if (e && e.code === 'declined') return false;
    if (e && e.code === 'rate_limited') { toast('Es ist schon ein Speichern-Dialog offen.'); return false; }
    toast('Speichern nicht möglich: ' + (e && (e.message || e.code)));
    return false;
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

function busy(text) {
  const b = $('busy');
  if (!text) { b.hidden = true; return; }
  $('busyText').textContent = text;
  b.hidden = false;
}

function toast(msg, ms = 4200) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

window.addEventListener('DOMContentLoaded', () => {
  buildColorSwatches();
  main();
});

// für Tests im Browser
window.__litho = S;
