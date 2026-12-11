// Lithophanie-Generator – Oberfläche
import Module from 'manifold-3d';
import { DEFAULTS, normalize, buildModel, platesOf, HOLDERS, layout, BED, MAX_H, DENSITY_PLA, lightOptions } from '../core/model.js';
import { CONTOURS, naturalAspect } from '../core/shapes.js';
import { rgbaToGray, adjustImage, downscale, calibrationImage, cropRect, MAX_WORK_PX } from '../core/image.js';
import { write3mf, safeName } from '../core/export3mf.js';
import { stlBinary } from '../core/stl.js';
import { ZipWriter } from '../core/zip.js';
import { Viewer, NoViewer } from './viewer.js';
import { drawDemo } from './demo.js';
import { orderReadme } from './readme.js';

const VERSION = '1.0';
const STORE_KEY = 'lithophanie-generator.v1';
const UI_KEY = 'lithophanie-generator.ui';      // offene Bereiche, eingeklappte Maße

export const COLORS = [
  { label: 'Marineblau', file: 'Marineblau', hex: '#0A2989' },
  { label: 'Schwarz', file: 'Schwarz', hex: '#161616' },
  { label: 'Weiß', file: 'Weiss', hex: '#FFFFFF' },
  { label: 'Holzbraun', file: 'Holzbraun', hex: '#9D6B3F' },
  { label: 'Sand', file: 'Sand', hex: '#E8DBB7' },
  { label: 'Türkis', file: 'Tuerkis', hex: '#00B1B7' },
  { label: 'Grau', file: 'Grau', hex: '#8E9089' },
  { label: 'Rot', file: 'Rot', hex: '#C12E1F' },
];

const $ = (id) => document.getElementById(id);
const $q = (sel) => document.querySelector(sel);
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: d });

const S = {
  p: null, gray0: null, gray: null, srcName: 'Beispielmotiv', srcDataURL: null,
  srcPhoto: false, srcW: 0, srcH: 0,   // eigenes Foto geladen? Pixelmaße des Originals
  ui: loadUi(),
  MF: null, viewer: null, model: null, holderCache: new Map(),
  light: { on: true, source: 'tealight', color: 'warm', exposure: 1 }, view: 'assembled',
  grayCanvas: null,
  // Als claude.ai-Seite (Artifact) laufen Downloads über die Fähigkeit "downloads" (nur bestimmte Dateitypen)
  inArtifact: !!(window.claude && typeof window.claude.use === 'function'),
  dl: null,
};
const ARTIFACT_TYPES = /\.(zip|json|png|md|txt|html|pdf|csv)$/i;

// ------------------------------------------------------------------ Start
async function main() {
  S.p = normalize(loadStored() || DEFAULTS);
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
}

function fatal(msg) {
  busy(null);
  const f = $('facts');
  f.innerHTML = `<div class="warn">${msg}</div>`;
}

// ------------------------------------------------------------------ Bild
function setGraySource(gray, name, dataURL, photo = null) {
  S.gray0 = downscale(gray);
  S.srcName = name;
  S.srcDataURL = dataURL || null;
  S.srcPhoto = !!photo;
  S.srcW = photo ? photo.w : gray.w; S.srcH = photo ? photo.h : gray.h;
  $('fileName').textContent = name;
  $('fileName').title = name;
  $('fileInfo').textContent = photo ? `${photo.w} × ${photo.h} Pixel · ${formatLabel(photo.w, photo.h)}` : '';
}

/** "Querformat 4:3", "Hochformat 2:3", "quadratisch" … */
function formatLabel(w, h) {
  const a = w / h;
  if (Math.abs(a - 1) < 0.015) return 'quadratisch';
  const r = a > 1 ? a : 1 / a;
  const known = [[5 / 4, 5, 4], [4 / 3, 4, 3], [3 / 2, 3, 2], [16 / 10, 16, 10], [16 / 9, 16, 9], [2, 2, 1], [21 / 9, 21, 9], [3, 3, 1]];
  const k = known.find(([v]) => Math.abs(r / v - 1) < 0.015);
  const ratio = k ? (a > 1 ? `${k[1]}:${k[2]}` : `${k[2]}:${k[1]}`) : (a > 1 ? `${fmt(r, 2)}:1` : `1:${fmt(r, 2)}`);
  return `${a > 1 ? 'Querformat' : 'Hochformat'} ${ratio}`;
}

function useDemo(rebuild = true) {
  const c = drawDemo();
  const g = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  setGraySource(rgbaToGray(g.data, c.width, c.height), 'Beispielmotiv (Leuchtturm)', null);
  if (rebuild) { fitToImage(); syncUI(); schedule({ image: true, model: true }); }
}

function useTestImage() {
  setGraySource(calibrationImage(), 'Testbild (Graustufenkeil)', null);
  S.p.image = { ...S.p.image, auto: false, brightness: 0, contrast: 0, gamma: 1, sharpen: 0, smooth: 0, invert: false, zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false };
  fitToImage();
  syncUI();
  schedule({ image: true, model: true });
}

const NOT_IMAGE = [
  [/^(heic|heif)$/, 'Fotos im HEIC-Format (iPhone) kann dieser Browser nicht öffnen. Bitte vorher als JPG speichern – oder am iPhone unter Einstellungen › Kamera › Formate »Maximale Kompatibilität« wählen.'],
  [/^(tif|tiff)$/, 'TIFF-Dateien kann der Browser nicht öffnen. Bitte als JPG oder PNG speichern.'],
  [/^(cr2|cr3|nef|nrw|arw|srf|sr2|dng|raf|orf|rw2|pef|srw|raw)$/, 'Das ist eine RAW-Datei der Kamera. Bitte vorher als JPG exportieren.'],
  [/^(psd|xcf|ai|eps)$/, 'Dateien aus Bildbearbeitungsprogrammen kann der Browser nicht öffnen. Bitte als JPG oder PNG exportieren.'],
  [/^pdf$/, 'PDF-Dateien sind keine Fotos. Bitte das Bild als JPG oder PNG speichern.'],
];

/** Bild dekodieren: zuerst mit EXIF-Drehung, sonst ohne, zuletzt über ein img-Element (z. B. SVG). */
async function decodeImage(file) {
  for (const opts of [{ imageOrientation: 'from-image' }, undefined]) {
    try {
      const bmp = await createImageBitmap(file, opts);
      if (bmp.width > 0 && bmp.height > 0) return { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch { /* nächster Weg */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000;
    return { src: img, w, h, done: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

async function loadImageFile(file) {
  if (!file) return;
  const name = file.name || 'Foto';
  const ext = (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
  if (ext === 'json' || file.type === 'application/json') { loadSettingsFile(file); return; }
  busy('Lese das Foto …');
  let dec = null;
  try {
    try { dec = await decodeImage(file); } catch (e) {
      const known = NOT_IMAGE.find(([re]) => re.test(ext) || (ext === '' && re.test((file.type || '').split('/').pop())));
      throw new Error(known ? known[1] : `»${name}« lässt sich nicht als Bild öffnen. Geeignet sind JPG, PNG, WebP, GIF, BMP und AVIF.`);
    }
    const k = Math.min(1, MAX_WORK_PX / Math.max(dec.w, dec.h));
    const w = Math.max(1, Math.round(dec.w * k)), h = Math.max(1, Math.round(dec.h * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);          // Transparenz wird weiß (= dünn)
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(dec.src, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h);
    setGraySource(rgbaToGray(data.data, w, h), name, c.toDataURL('image/jpeg', 0.9), { w: dec.w, h: dec.h });
    S.p.image = { ...S.p.image, zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false };
    fitToImage(true);
    syncUI();
    schedule({ image: true, model: true, frame: true });
  } catch (e) {
    console.warn(e);
    toast(e.message && !/^(The source image|Failed|Load failed|EncodingError)/i.test(e.message) ? e.message : `»${name}« lässt sich nicht als Bild öffnen. Geeignet sind JPG, PNG, WebP, GIF, BMP und AVIF.`, 9000);
  } finally {
    if (dec) dec.done();
    busy(null);
  }
}

const FIT_HMAX = 230, FIT_HMIN = 30, LAMP_HMAX = 160;

/**
 * Maße, bei denen die Bildfläche das Seitenverhältnis des Fotos hat. Die Breite bleibt – außer das
 * Foto würde dafür höher als 230 mm: Dann wird die Lithophanie schmaler statt das Foto zu beschneiden.
 * Herz: feste Form (Höhe aus der Breite). Lampe: höchstens 160 mm hoch, der Rest wird beschnitten.
 */
function fittedSize(p) {
  const rot = (p.image.rotate || 0) % 2 === 1;
  const ia = rot ? S.gray0.h / S.gray0.w : S.gray0.w / S.gray0.h;    // Breite / Höhe des Fotos
  const fw = p.frameW;
  let width = p.width, height;
  if (p.shape === 'flach' && naturalAspect(p.contour)) {
    height = width / naturalAspect(p.contour);
  } else if (p.shape === 'flach' || p.shape === 'bogen') {
    height = (width - 2 * fw) / ia + 2 * fw;
    if (height > FIT_HMAX) {
      width = Math.max(30, Math.round((FIT_HMAX - 2 * fw) * ia + 2 * fw));
      height = (width - 2 * fw) / ia + 2 * fw;
    }
  } else {
    const R = p.diameter / 2 - p.frameT;
    const per = 2 * Math.PI * R / p.repeats;
    height = Math.min(LAMP_HMAX, per / ia + 2 * fw);
  }
  return { width, height: Math.max(FIT_HMIN, Math.min(FIT_HMAX, Math.round(height))) };
}

/** Maße ans Foto anpassen; tell: Hinweis zeigen, wenn dafür die Breite geändert wurde. */
function fitToImage(tell = false) {
  if (!S.gray0) return;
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
    if (k.image) {
      S.gray = adjustImage(S.gray0, S.p.image);
      makeGrayCanvas();
    }
    if (k.image || k.model) {
      const res = 0.3;
      S.model = buildModel(S.p, S.gray, S.MF, { res, maxCells: 140000, render: true, holderCache: S.holderCache });
      S.viewer.light = effectiveLight();
      syncLightUI();
      S.viewer.setModel(S.model, { frame: !!k.frame });
      S.viewer.setLight(S.viewer.light, { skipTexture: true });
      drawCrop();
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

function makeGrayCanvas() {
  const g = S.gray;
  const c = S.grayCanvas || (S.grayCanvas = document.createElement('canvas'));
  c.width = g.w; c.height = g.h;
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(g.w, g.h);
  for (let i = 0, o = 0; i < g.data.length; i++, o += 4) {
    const v = Math.round(g.data[i] * 255);
    id.data[o] = id.data[o + 1] = id.data[o + 2] = v; id.data[o + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
}

// Ausschnitt-Vorschau: Foto (bearbeitet), außerhalb des Ausschnitts abgedunkelt, Rahmen getönt
function drawCrop() {
  const cv = $('cropCanvas');
  if (!S.gray || !S.grayCanvas || !S.model) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = cv.clientWidth, ch = cv.clientHeight;
  if (!cw || !ch) return;                       // Bereich „Foto“ eingeklappt
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1d2230'; g.fillRect(0, 0, cw, ch);
  const img = S.gray;
  const k = Math.min(cw / img.w, ch / img.h) * 0.96;
  const ox = (cw - img.w * k) / 2, oy = (ch - img.h * k) / 2;
  g.imageSmoothingQuality = 'high';
  g.drawImage(S.grayCanvas, ox, oy, img.w * k, img.h * k);
  const L = S.model.layout;
  const cr = cropRect(img, L.aspect, S.p.image.zoom, S.p.image.panX, S.p.image.panY);
  S.cropGeom = { k, ox, oy, cr };
  // Maske: außerhalb des Ausschnitts dunkel, Rahmen/außerhalb der Form halbdunkel
  const mw = 220, mh = Math.max(20, Math.round(220 * ch / cw));
  const mask = document.createElement('canvas');
  mask.width = mw; mask.height = mh;
  const mg = mask.getContext('2d');
  const md = mg.createImageData(mw, mh);
  const [ix0, ix1, iz0, iz1] = L.imageRect;
  const flat = L.kind === 'flach';
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const px = ((x + 0.5) / mw * cw - ox) / k, py = ((y + 0.5) / mh * ch - oy) / k;   // Bildpixel
      const fu = (px - cr.x0) / cr.cw, fv = 1 - (py - cr.y0) / cr.ch;
      let a = 0;
      if (fu < 0 || fu > 1 || fv < 0 || fv > 1) a = 170;
      else if (flat) {
        const u = ix0 + fu * (ix1 - ix0), v = iz0 + fv * (iz1 - iz0);
        const s = L.shape.sdf(u, v);
        if (s >= 0) a = 150; else if (L.shape.isFrame(u, v, s)) a = 90;
      }
      const o = (y * mw + x) * 4;
      md.data[o] = 12; md.data[o + 1] = 16; md.data[o + 2] = 28; md.data[o + 3] = a;
    }
  }
  mg.putImageData(md, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, 0, 0, cw, ch);
  g.strokeStyle = 'rgba(255,214,150,0.95)';
  g.lineWidth = 1.5;
  g.strokeRect(ox + cr.x0 * k, oy + cr.y0 * k, cr.cw * k, cr.ch * k);
}

function bindCropDrag() {
  const cv = $('cropCanvas');
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    if (!S.cropGeom) return;
    drag = { x: e.clientX, y: e.clientY, panX: S.p.image.panX, panY: S.p.image.panY };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || !S.cropGeom) return;
    const { k, cr } = S.cropGeom;
    const img = S.gray;
    const sx = Math.abs(img.w - cr.cw) / 2, sy = Math.abs(img.h - cr.ch) / 2;
    const dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
    const im = S.p.image;
    im.panX = sx > 0.5 ? clamp(drag.panX + dx / sx, -1, 1) : 0;
    im.panY = sy > 0.5 ? clamp(drag.panY + dy / sy, -1, 1) : 0;
    schedule({ model: true });
  });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const im = S.p.image;
    im.zoom = clamp(im.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 0.5, 4);
    $('zoom').value = im.zoom;
    outputOf($('zoom'));
    schedule({ model: true });
  }, { passive: false });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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
  rows.push(['Bildfläche', `${fmt(i.imageMM[0])} × ${fmt(i.imageMM[1])} mm` + (p.shape === 'zylinder' && p.repeats > 1 ? ` (${p.repeats}× ringsum)` : ''), '']);
  for (const h of i.holders) {
    const hs = h.size;
    const nm = h.name.replace(/_/g, ' ').replace('Standfuss', 'Standfuß').replace('Bogenfuss', 'Bogenfuß').replace(' mit Teelicht', '');
    rows.push([nm, h.name === 'Lampensockel' || h.name === 'Kopfring' ? `Ø ${fmt(hs[0])} × ${fmt(hs[2])} mm` : `${fmt(hs[0])} × ${fmt(hs[1])} × ${fmt(hs[2])} mm`,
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
  $('slotInfo').textContent = p.holder !== 'keine' ? `Steckzone unten: ${fmt(m.layout.slotDepth)} mm (steckt in der Halterung)` : '';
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
  if (frac < 0.7) {
    const where = c1.cw < img.w - 1 ? 'links und rechts' : 'oben und unten';
    const f = fittedSize(p);
    let tip = '';
    if (Math.abs(f.height - p.height) > 1 || f.width !== p.width) tip = ' »Höhe ans Bild anpassen« zeigt das ganze Foto.';
    else if (p.shape === 'zylinder' && where === 'oben und unten') tip = ' Für Hochformat-Fotos eignet sich »Bild ringsum: zweimal« oder eine flache Form.';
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
  const v = Number(input.value);
  const unit = input.dataset.unit || '';
  const d = input.dataset.dec !== undefined ? Number(input.dataset.dec) : (Number(input.step) < 1 ? 2 : 0);
  out.textContent = (input.dataset.sign && v > 0 ? '+' : '') + fmt(v, d) + unit;
}

function bindUI() {
  // Datei laden
  $('btnOpen').addEventListener('click', () => $('fileInput').click());
  $('btnOpenImage').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => { loadImageFile(e.target.files[0]); e.target.value = ''; });
  $('btnDemo').addEventListener('click', () => { S.p.image = { ...DEFAULTS.image }; useDemo(true); });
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
  $('btnRotate').addEventListener('click', () => { S.p.image.rotate = ((S.p.image.rotate || 0) + 1) % 4; S.p.image.panX = S.p.image.panY = 0; fitToImage(true); syncUI(); schedule({ image: true, model: true, frame: true }); });
  $('btnMirror').addEventListener('click', () => { S.p.image.mirror = !S.p.image.mirror; schedule({ image: true }); });
  $('btnResetCrop').addEventListener('click', () => { Object.assign(S.p.image, { zoom: 1, panX: 0, panY: 0 }); syncUI(); schedule({ model: true }); });
  $('btnResetAdj').addEventListener('click', () => {
    Object.assign(S.p.image, { auto: true, brightness: 0, contrast: 0, gamma: 1, sharpen: 0, smooth: 0, invert: false });
    syncUI(); schedule({ image: true });
  });

  // generische Felder: data-img (Bild), data-p (Modell)
  document.querySelectorAll('[data-img]').forEach((el) => {
    const key = el.dataset.img;
    const ev = el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      S.p.image[key] = el.type === 'checkbox' ? el.checked : Number(el.value);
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
      if (key !== 'name') { syncUI(false); schedule({ model: true }); } else store();
    });
  });

  // Form, Umriss, Halterung, Farbe
  document.querySelectorAll('#shapeSeg button').forEach((b) => b.addEventListener('click', () => {
    if (S.p.shape === b.dataset.v) return;
    S.p.shape = b.dataset.v;
    S.p.holder = Object.keys(HOLDERS[S.p.shape])[0];
    S.p = normalize(S.p);
    fitToImage();
    syncUI(); schedule({ model: true, frame: true });
  }));
  document.querySelectorAll('#contourTiles button').forEach((b) => b.addEventListener('click', () => {
    const prev = S.p.contour;
    S.p.contour = b.dataset.v;
    S.p = normalize(S.p);
    // Herz (feste Form) und Rundbogen (Mindesthöhe) verändern die Höhe – beim Wechsel neu ans Foto anpassen
    if (prev !== S.p.contour && ['herz', 'kreis', 'rundbogen'].some((c) => c === prev || c === S.p.contour)) fitToImage();
    syncUI(); schedule({ model: true, frame: true });
  }));
  $('btnFitAspect').addEventListener('click', () => { fitToImage(true); syncUI(); schedule({ model: true, frame: true }); });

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

const HOLDER_SHORT = { standfuss: 'Standfuß', leuchtsockel: 'Leuchtsockel', keine: 'ohne Halterung', bogenfuss_licht: 'Bogenfuß', bogenfuss: 'Bogenfuß', lampensockel: 'Lampensockel' };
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
  $('sumFein').textContent = `${fmt(p.tMin, 1)}–${fmt(p.tMax, 1)} mm · Rahmen ${fmt(p.frameW, 1)} mm`;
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
  const where = S.p.shape === 'flach' ? ' – eines je etwa 80 mm Bildbreite.' : S.p.shape === 'bogen' ? ' – über den Bogen verteilt.' : ' in der Mitte.';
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

/** Ohne Teelicht in der Halterung wird gleichmäßig von hinten beleuchtet (Fenster, Lichtbox). */
function effectiveLight() {
  const tea = S.model && S.model.info.hasTealight;
  return { ...S.light, source: tea ? S.light.source : 'uniform' };
}

function syncLightUI() {
  const tea = S.model && S.model.info.hasTealight;
  const sel = $('lightSource');
  sel.querySelector('option[value=tealight]').disabled = !tea;
  sel.value = tea ? S.light.source : 'uniform';
  sel.title = tea ? '' : 'Diese Halterung hat kein Teelicht – Licht kommt gleichmäßig von hinten.';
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
    hl.querySelectorAll('input').forEach((r) => r.addEventListener('change', () => {
      S.p.holder = r.value; S.p = normalize(S.p); syncUI(false); schedule({ model: true, frame: true });
    }));
  }
  hl.querySelectorAll('input').forEach((r) => { r.checked = r.value === p.holder; });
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
  show('[data-show~="licht"]', WITH_LIGHT.includes(p.holder));
  $('widthLabel').textContent = p.shape === 'bogen' ? 'Breite abgewickelt' : 'Breite';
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
  const data = { app: 'Lithophanie-Generator', version: VERSION, saved: new Date().toISOString(), params: S.p, imageName: S.srcName, image: S.srcDataURL };
  if (await deliver(`${safeName(S.p.name)}_Einstellungen.json`, new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))) {
    toast('Einstellungen gespeichert.');
  }
}

async function loadSettingsFile(file) {
  if (!file) return;
  try {
    let d;
    try { d = JSON.parse(await file.text()); } catch { throw new Error('keine gültige Einstellungsdatei'); }
    if (!d || typeof d !== 'object' || !d.params || typeof d.params !== 'object') throw new Error('keine Einstellungen gefunden');
    let photo = null;
    if (typeof d.image === 'string' && /^data:image\/(png|jpe?g|webp|gif|bmp|avif);base64,/i.test(d.image)) {
      const img = new Image();
      img.src = d.image;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0);
      photo = { gray: rgbaToGray(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), w: c.width, h: c.height };
    }
    S.p = normalize(d.params);
    if (photo) setGraySource(photo.gray, typeof d.imageName === 'string' && d.imageName ? d.imageName : 'Foto', d.image, photo);
    syncUI();
    schedule({ image: true, model: true, frame: true });
    toast(photo ? 'Einstellungen und Foto geladen.' : 'Einstellungen geladen (ohne Foto).');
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
  return buildModel(S.p, S.gray, S.MF, { res: S.p.res, maxCells: 500000, holderCache: S.holderCache });
}

function filamentsOf(model, plates) {
  const f = [{ color: model.p.lithoColor, label: 'Weiss', kind: 'PLA' }];
  if (plates.length > 1) f.push({ color: model.p.holderColor, label: model.p.holderColorName, kind: 'PLA' });
  return f;
}

async function makeProject(model) {
  const plates = platesOf(model);
  busy('Zeichne Vorschaubilder der Druckplatten …');
  await tick();
  let thumbs = null;
  try { thumbs = await S.viewer.plateThumbnails(plates); } catch (e) { console.warn('Vorschaubilder', e); }
  busy('Schreibe die Projektdatei …');
  await tick();
  const { bytes } = await write3mf({
    title: model.p.name, plates, filaments: filamentsOf(model, plates), thumbs,
    process: { enable_prime_tower: '0' },
    description: 'Lithophanie – erzeugt mit dem Lithophanie-Generator, 3D-Druckservice Rostock',
  });
  return bytes;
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
  const settings = { app: 'Lithophanie-Generator', version: VERSION, saved: new Date().toISOString(), params: S.p, imageName: S.srcName, image: S.srcDataURL };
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
  if (!S.dl) { toast('Speichern ist in dieser Ansicht nicht möglich. Öffne die Datei Lithophanie_Generator.html auf dem Rechner.'); return false; }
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

const tick = () => new Promise((r) => setTimeout(r, 30));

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
