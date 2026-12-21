// werkzeug.js – gemeinsame Bausteine der Lithophanie für die interne Fassung (app.js) und die
// Kundenversion (quellcode/kunde/lithophanie.js): Foto lesen, Maße ans Foto anpassen, Bildausschnitt
// zeichnen und verschieben, Projektdatei für Bambu Studio, Einstellungsdatei mit Foto.
import { naturalAspect } from '../core/shapes.js';
import { rgbaToGray, cropRect, MAX_WORK_PX } from '../core/image.js';
import { platesOf } from '../core/model.js';
import { write3mf } from '../core/export3mf.js';

export const VERSION = '1.0';

/**
 * Farben der Halterung: die Standardpalette des 3D-Druckservice (seit 3.0, 20.12.2026), alle Bambu PLA Matte –
 * Ivory White, Marine Blue, Charcoal, Grass Green, Scarlet Red, Ash Gray, Desert Tan, Caramel, Ice Blue.
 * Nur Farben, die wir auf Vorrat haben (Liste: Allgemein/Filamente_Standardpalette.xlsx im Projektordner) –
 * Gelb (Lemon Yellow) seit 3.0.3 nicht mehr (21.12.2026). Die Lithophanie selbst bleibt weißes PLA Basic
 * (Jade White), weil es mehr Licht durchlässt.
 */
export const COLORS = [
  { label: 'Marineblau', file: 'Marineblau', hex: '#0078BF' },
  { label: 'Schwarz', file: 'Schwarz', hex: '#000000' },
  { label: 'Weiß', file: 'Weiss', hex: '#FFFFFF' },
  { label: 'Braun', file: 'Braun', hex: '#AE835B' },
  { label: 'Beige', file: 'Beige', hex: '#E8DBB7' },
  { label: 'Eisblau', file: 'Eisblau', hex: '#A3D8E1' },
  { label: 'Grau', file: 'Grau', hex: '#9B9EA0' },
  { label: 'Rot', file: 'Rot', hex: '#DE4343' },
  { label: 'Grün', file: 'Gruen', hex: '#61C680' },
];

const noop = () => {};
export const tick = () => new Promise((r) => setTimeout(r, 30));
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: d });

// ------------------------------------------------------------------ Foto lesen
export const NOT_IMAGE = [
  [/^(heic|heif)$/, 'Fotos im HEIC-Format (iPhone) kann dieser Browser nicht öffnen. Bitte vorher als JPG speichern – oder am iPhone unter Einstellungen › Kamera › Formate »Maximale Kompatibilität« wählen.'],
  [/^(tif|tiff)$/, 'TIFF-Dateien kann der Browser nicht öffnen. Bitte als JPG oder PNG speichern.'],
  [/^(cr2|cr3|nef|nrw|arw|srf|sr2|dng|raf|orf|rw2|pef|srw|raw)$/, 'Das ist eine RAW-Datei der Kamera. Bitte vorher als JPG exportieren.'],
  [/^(psd|xcf|ai|eps)$/, 'Dateien aus Bildbearbeitungsprogrammen kann der Browser nicht öffnen. Bitte als JPG oder PNG exportieren.'],
  [/^pdf$/, 'PDF-Dateien sind keine Fotos. Bitte das Bild als JPG oder PNG speichern.'],
];

export const notImageMessage = (name) => `»${name}« lässt sich nicht als Bild öffnen. Geeignet sind JPG, PNG, WebP, GIF, BMP und AVIF.`;

/** Bild dekodieren: zuerst mit EXIF-Drehung, sonst ohne, zuletzt über ein img-Element (z. B. SVG). */
export async function decodeImage(file) {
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

/**
 * Foto aus einer Datei lesen: Graustufen in Arbeitsgröße, JPEG-Kopie (für die Einstellungsdatei),
 * Pixelmaße des Originals. Wirft einen Fehler mit verständlicher Meldung, wenn es kein Bild ist.
 */
export async function readPhoto(file) {
  const name = file.name || 'Foto';
  const ext = (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
  let dec;
  try { dec = await decodeImage(file); } catch (e) {
    const known = NOT_IMAGE.find(([re]) => re.test(ext) || (ext === '' && re.test((file.type || '').split('/').pop())));
    throw new Error(known ? known[1] : notImageMessage(name));
  }
  try {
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
    return { gray: rgbaToGray(data.data, w, h), dataURL: c.toDataURL('image/jpeg', 0.9), w: dec.w, h: dec.h, name };
  } finally {
    dec.done();
  }
}

/** "Querformat 4:3", "Hochformat 2:3", "quadratisch" … */
export function formatLabel(w, h) {
  const a = w / h;
  if (Math.abs(a - 1) < 0.015) return 'quadratisch';
  const r = a > 1 ? a : 1 / a;
  const known = [[5 / 4, 5, 4], [4 / 3, 4, 3], [3 / 2, 3, 2], [16 / 10, 16, 10], [16 / 9, 16, 9], [2, 2, 1], [21 / 9, 21, 9], [3, 3, 1]];
  const k = known.find(([v]) => Math.abs(r / v - 1) < 0.015);
  const ratio = k ? (a > 1 ? `${k[1]}:${k[2]}` : `${k[2]}:${k[1]}`) : (a > 1 ? `${fmt(r, 2)}:1` : `1:${fmt(r, 2)}`);
  return `${a > 1 ? 'Querformat' : 'Hochformat'} ${ratio}`;
}

// ------------------------------------------------------------------ Maße ans Foto
export const FIT_HMAX = 230, FIT_HMIN = 30, LAMP_HMAX = 160;

/**
 * Maße, bei denen die Bildfläche das Seitenverhältnis des Fotos hat. Die Breite bleibt – außer das
 * Foto würde dafür höher als 230 mm: Dann wird die Lithophanie schmaler statt das Foto zu beschneiden.
 * Herz: feste Form (Höhe aus der Breite). Lampe: höchstens 160 mm hoch, der Rest wird beschnitten.
 */
export function fittedSize(p, gray0) {
  const rot = (p.image.rotate || 0) % 2 === 1;
  const ia = rot ? gray0.h / gray0.w : gray0.w / gray0.h;    // Breite / Höhe des Fotos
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

// ------------------------------------------------------------------ Bildausschnitt
/** Graustufen-Bild S.gray als Canvas (S.grayCanvas) für die Ausschnitt-Vorschau. */
export function makeGrayCanvas(S) {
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

/**
 * Ausschnitt-Vorschau: Foto (bearbeitet), außerhalb des Ausschnitts abgedunkelt, Rahmen getönt.
 * S: { gray, grayCanvas, model, p }; setzt S.cropGeom für das Verschieben.
 */
export function drawCrop(cv, S, colors = {}) {
  if (!S.gray || !S.grayCanvas || !S.model) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = cv.clientWidth, ch = cv.clientHeight;
  if (!cw || !ch) return;                       // Bereich eingeklappt
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = colors.bg || '#1d2230'; g.fillRect(0, 0, cw, ch);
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
  const [mr, mgc, mb] = colors.mask || [12, 16, 28];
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
      md.data[o] = mr; md.data[o + 1] = mgc; md.data[o + 2] = mb; md.data[o + 3] = a;
    }
  }
  mg.putImageData(md, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, 0, 0, cw, ch);
  g.strokeStyle = colors.line || 'rgba(255,214,150,0.95)';
  g.lineWidth = 1.5;
  g.strokeRect(ox + cr.x0 * k, oy + cr.y0 * k, cr.cw * k, cr.ch * k);
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Ausschnitt im Bild verschieben (Ziehen) und zoomen (Mausrad, zwei Finger).
 * onChange(): Modell neu aufbauen; onZoom(zoom): Zoom-Regler nachführen.
 */
export function bindCropDrag(cv, S, onChange, onZoom = noop) {
  let drag = null;
  const pts = new Map();
  let pinch = null;
  cv.addEventListener('pointerdown', (e) => {
    if (!S.cropGeom) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: S.p.image.zoom };
      drag = null;
    } else {
      drag = { x: e.clientX, y: e.clientY, panX: S.p.image.panX, panY: S.p.image.panY };
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      S.p.image.zoom = clamp(pinch.zoom * d / Math.max(1, pinch.d), 0.5, 4);
      onZoom(S.p.image.zoom);
      onChange();
      return;
    }
    if (!drag || !S.cropGeom) return;
    const { k, cr } = S.cropGeom;
    const img = S.gray;
    const sx = Math.abs(img.w - cr.cw) / 2, sy = Math.abs(img.h - cr.ch) / 2;
    const dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
    const im = S.p.image;
    im.panX = sx > 0.5 ? clamp(drag.panX + dx / sx, -1, 1) : 0;
    im.panY = sy > 0.5 ? clamp(drag.panY + dy / sy, -1, 1) : 0;
    onChange();
  });
  const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const im = S.p.image;
    im.zoom = clamp(im.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 0.5, 4);
    onZoom(im.zoom);
    onChange();
  }, { passive: false });
}

// ------------------------------------------------------------------ Projektdatei
export function filamentsOf(model, plates) {
  // Lithophanie: PLA Basic Jade White (lichtdurchlässiger als Matte); Halterung: PLA Matte der Standardpalette
  const f = [{ color: model.p.lithoColor, label: 'Weiss', kind: 'PLA' }];
  if (plates.length > 1) f.push({ color: model.p.holderColor, label: model.p.holderColorName, kind: 'PLA-Matte' });
  return f;
}

/** Projektdatei (3MF) für Bambu Studio; step(text) meldet den Fortschritt. */
export async function makeProject(model, viewer, step = noop) {
  const plates = platesOf(model);
  step('Zeichne Vorschaubilder der Druckplatten …');
  await tick();
  let thumbs = null;
  try { thumbs = await viewer.plateThumbnails(plates); } catch (e) { console.warn('Vorschaubilder', e); }
  step('Schreibe die Projektdatei …');
  await tick();
  const { bytes } = await write3mf({
    title: model.p.name, plates, filaments: filamentsOf(model, plates), thumbs,
    process: { enable_prime_tower: '0' },
    description: 'Lithophanie – erzeugt mit dem Lithophanie-Generator, 3D-Druckservice Rostock',
  });
  return bytes;
}

// ------------------------------------------------------------------ Einstellungsdatei
/** Inhalt der Einstellungsdatei: Einstellungen und Foto (data-URL), bei Kundenaufträgen deren Angaben. */
export function settingsData(p, imageName, image, auftrag = null) {
  const d = { app: 'Lithophanie-Generator', version: VERSION, saved: new Date().toISOString(), params: p, imageName, image };
  if (auftrag) d.auftrag = auftrag;
  return d;
}

/** Foto aus einer Einstellungsdatei (data-URL) dekodieren: { gray, w, h } oder null. */
export async function photoFromSettings(d) {
  if (!(typeof d.image === 'string' && /^data:image\/(png|jpe?g|webp|gif|bmp|avif);base64,/i.test(d.image))) return null;
  const img = new Image();
  img.src = d.image;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  return { gray: rgbaToGray(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), w: c.width, h: c.height };
}
