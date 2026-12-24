// werkzeug.js – gemeinsame Bausteine der Lithophanie für die interne Fassung (app.js) und die
// Kundenversion (quellcode/kunde/lithophanie.js): Foto lesen, Maße ans Foto anpassen, Bildausschnitt
// zeichnen, aufziehen und verschieben, Projektdatei für Bambu Studio, Einstellungsdatei mit Foto.
import { naturalAspect } from '../core/shapes.js';
import { rgbaToGray, cropRect, cropFromRect, MAX_WORK_PX } from '../core/image.js';
import { platesOf, photoOf, photoKey, normalize, layout, lampMaxHeight, lampRepeats } from '../core/model.js';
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
export const FIT_HMAX = 230, FIT_HMIN = 30, LAMP_HMIN = 50;     // Lampe: Unter 50 mm stößt ein hohes Teelicht an den Deckel

/**
 * Maße, bei denen die Bildfläche das Seitenverhältnis des Fotos hat. Die Breite bleibt – außer das
 * Foto würde dafür höher als 230 mm: Dann wird die Lithophanie schmaler statt das Foto zu beschneiden.
 * Herz: feste Form (Höhe aus der Breite). Lampe: Das Foto steht passend oft ringsum (repeatAuto), die Höhe folgt ihm bis zum
 * 1,35-Fachen des Durchmessers (lampMaxHeight), der Rest wird beschnitten; liefert dann auch repeats.
 */
export function fittedSize(p, gray0, ratio = null) {
  const rot = (p.image.rotate || 0) % 2 === 1;
  return sizeForRatio(p, ratio || (rot ? gray0.h / gray0.w : gray0.w / gray0.h));
}

/** Dasselbe für ein Bild mit dem Seitenverhältnis ia (Breite / Höhe), zum Beispiel einen aufgezogenen Ausschnitt. */
export function sizeForRatio(p, ia) {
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
    const per = 2 * Math.PI * (p.diameter / 2 - p.frameT), hMax = Math.min(FIT_HMAX, lampMaxHeight(p.diameter));
    const repeats = p.repeatAuto ? lampRepeats(ia, per, 2 * fw, hMax) : p.repeats;
    return { width, height: Math.round(Math.max(LAMP_HMIN, Math.min(hMax, per / repeats / ia + 2 * fw))), repeats };
  }
  return { width, height: Math.max(FIT_HMIN, Math.min(FIT_HMAX, Math.round(height))) };
}

// ------------------------------------------------------------------ Foto bearbeiten
/**
 * Foto S.gray0 so bearbeiten, wie es eingestellt ist -> S.gray (und das Bild für die Ausschnitt-Vorschau). Rechnet nur, wenn
 * sich etwas geändert hat. Solange der Ausschnitt gezogen wird (S.dragging), bleibt das Bild, wie es ist: Die Tonwerte
 * werden erst nach dem Loslassen neu gemessen, sonst flackert es. S.before: ohne Aufhellen (Vergleich vorher/nachher).
 */
export function updatePhoto(S) {
  const key = photoKey(S.p) + (S.before ? ' vorher' : '');
  if (S.gray && S.photoSrc === S.gray0 && (S.photoKey === key || S.dragging)) return;
  S.gray = photoOf(S.gray0, S.p, { before: S.before });
  S.photoSrc = S.gray0; S.photoKey = key;
  makeGrayCanvas(S);
}

/** Bearbeitetes Foto für die Druckdateien – immer nach den Einstellungen, auch wenn gerade „Vorher“ zu sehen ist. */
export function finalPhoto(S) {
  if (S.photoSrc === S.gray0 && S.photoKey === photoKey(S.p)) return S.gray;
  return photoOf(S.gray0, S.p);
}

/** Zieht jemand am Ausschnitt oder am Zoom, ruhen die Tonwerte; end() misst sie neu, pulse() nach kurzer Pause (Mausrad). */
export function holdPhoto(S, onChange) {
  let t = null;
  const end = () => { clearTimeout(t); if (S.dragging) { S.dragging = false; onChange(); } };
  return { start: () => { clearTimeout(t); S.dragging = true; }, end, pulse: () => { S.dragging = true; clearTimeout(t); t = setTimeout(end, 250); } };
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
 * Ausschnitt-Vorschau: Foto (bearbeitet), außerhalb des Ausschnitts abgedunkelt, Rahmen getönt, mit Griffen zum Anfassen.
 * S: { gray, grayCanvas, model, p, draft (Rahmen, der gerade gezogen wird: {x0, y0, cw, ch, label}) }; setzt S.cropGeom für
 * die Bedienung.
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
  const cr = S.draft || cropRect(img, L.aspect, S.p.image.zoom, S.p.image.panX, S.p.image.panY);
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
  const X = ox + cr.x0 * k, Y = oy + cr.y0 * k, W = cr.cw * k, H = cr.ch * k;
  g.strokeRect(X, Y, W, H);
  // Griffe: Winkel an den Ecken, Striche in der Mitte der Kanten
  const e = Math.min(16, W / 4, H / 4);
  g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  for (const [x, y, sx, sy] of [[X, Y, 1, 1], [X + W, Y, -1, 1], [X + W, Y + H, -1, -1], [X, Y + H, 1, -1]]) { g.moveTo(x + sx * e, y); g.lineTo(x, y); g.lineTo(x, y + sy * e); }
  for (const [x, y, dx, dy] of [[X + W / 2, Y, 1, 0], [X + W / 2, Y + H, 1, 0], [X, Y + H / 2, 0, 1], [X + W, Y + H / 2, 0, 1]]) { g.moveTo(x - dx * e / 2, y - dy * e / 2); g.lineTo(x + dx * e / 2, y + dy * e / 2); }
  g.stroke();
  if (S.draft && S.draft.label) {                 // Größe, die dabei herauskommt
    g.font = '600 13px "Fira Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(S.draft.label).width + 16, tx = clamp(X + W / 2, tw / 2 + 4, cw - tw / 2 - 4), ty = clamp(Y + H / 2, 16, ch - 16);
    g.fillStyle = 'rgba(12,16,28,0.78)'; g.fillRect(tx - tw / 2, ty - 12, tw, 24);
    g.fillStyle = '#fff'; g.fillText(S.draft.label, tx, ty + 0.5);
  }
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Bleibt das Seitenverhältnis des Ausschnitts fest? Herz, Kreis, Lampe und Bilderrahmen haben eine feste Form. */
export const fixedRatio = (p) => p.shape === 'zylinder' || p.holder === 'bilderrahmen' || (p.shape === 'flach' && !!naturalAspect(p.contour));

const MIN_SIDE = 0.12, MIN_LONG = 0.25, MAX_RATIO = 4;     // kleinster Rahmen (Anteil am Foto), schmalster Rahmen (1:4)

/**
 * Rahmen beim Ziehen an einem Griff. g: 'nw', 'n', 'ne' …, r0: Rahmen zu Beginn, (px, py): Zeiger, alles in Bildpunkten des
 * Fotos img, a: festes Seitenverhältnis oder 0. Der Rahmen bleibt im Foto; die gegenüberliegende Ecke oder Kante steht fest.
 */
export function dragRect(g, r0, px, py, img, a = 0) {
  const { w, h } = img, x = clamp(px, 0, w), y = clamp(py, 0, h);
  const W = g.includes('w'), E = g.includes('e'), N = g.includes('n'), S = g.includes('s');
  let x0 = clamp(r0.x0, 0, w), y0 = clamp(r0.y0, 0, h), x1 = clamp(r0.x0 + r0.cw, 0, w), y1 = clamp(r0.y0 + r0.ch, 0, h);
  const ax = W ? x1 : x0, ay = N ? y1 : y0;                 // fester Punkt
  let cw, ch;
  if (a) {
    const full = Math.min(w, h * a);                        // größter Rahmen in diesem Verhältnis
    const roomX = W ? ax : E ? w - ax : w, roomY = N ? ay : S ? h - ay : h;
    cw = Math.max((W || E) ? Math.abs(x - ax) * ((x < ax) === W ? 1 : 0) : 0, (N || S) ? Math.abs(y - ay) * ((y < ay) === N ? 1 : 0) * a : 0);
    cw = Math.max(full * MIN_LONG, Math.min(cw, roomX, roomY * a)); ch = cw / a;
  } else {
    if (W) x0 = Math.min(x, x1 - MIN_SIDE * w);
    if (E) x1 = Math.max(x, x0 + MIN_SIDE * w);
    if (N) y0 = Math.min(y, y1 - MIN_SIDE * h);
    if (S) y1 = Math.max(y, y0 + MIN_SIDE * h);
    cw = x1 - x0; ch = y1 - y0;
    if (cw > MAX_RATIO * ch) { if (W || E) cw = MAX_RATIO * ch; else ch = cw / MAX_RATIO; }
    if (ch > MAX_RATIO * cw) { if (N || S) ch = MAX_RATIO * cw; else cw = ch / MAX_RATIO; }
    const f = Math.max(cw / w, ch / h);
    if (f < MIN_LONG) { cw *= MIN_LONG / f; ch *= MIN_LONG / f; }
  }
  const mx = (r0.x0 + r0.x0 + r0.cw) / 2, my = (r0.y0 + r0.y0 + r0.ch) / 2;
  x0 = W ? ax - cw : E ? ax : a ? mx - cw / 2 : x0;         // an einer Kante gezogen: quer dazu bleibt die Mitte
  y0 = N ? ay - ch : S ? ay : a ? my - ch / 2 : y0;
  return { x0: clamp(x0, 0, Math.max(0, w - cw)), y0: clamp(y0, 0, Math.max(0, h - ch)), cw, ch };
}

const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', move: 'move', new: 'crosshair' };

/** Was liegt an der Stelle (x, y) der Ausschnitt-Vorschau? Griff, 'move' (im Rahmen), 'new' (neuen Rahmen aufziehen) oder null. */
export function cropHit(S, x, y, touch = false) {
  const { k, ox, oy, cr } = S.cropGeom, img = S.gray, X = ox + cr.x0 * k, Y = oy + cr.y0 * k, W = cr.cw * k, H = cr.ch * k;
  const reach = Math.min(touch ? 26 : 11, Math.max(7, Math.min(W, H) / 3.5));
  if (x > X - reach && x < X + W + reach && y > Y - reach && y < Y + H + reach) {
    const full = Math.abs(cr.cw - img.w) < 0.03 * img.w && Math.abs(cr.ch - img.h) < 0.03 * img.h;
    let ns = Math.abs(y - Y) <= reach ? 'n' : Math.abs(y - Y - H) <= reach ? 's' : '', we = Math.abs(x - X) <= reach ? 'w' : Math.abs(x - X - W) <= reach ? 'e' : '';
    if (full && ns && we) {                       // ganzes Foto: Ecke nur dort, wo der Winkel gezeichnet ist, weiter innen beginnt ein neuer Rahmen
      const dx = Math.min(x - X, X + W - x), dy = Math.min(y - Y, Y + H - y);
      if (Math.max(dx, dy) > 16) { if (dx > dy) we = ''; else ns = ''; }
    }
    // Deckt der Rahmen das ganze Foto ab, gibt es nichts zu verschieben: dann einen neuen aufziehen
    return ns + we || (full ? 'new' : 'move');
  }
  return x >= ox && x <= ox + img.w * k && y >= oy && y <= oy + img.h * k ? 'new' : null;
}

/** Liegt die Kante g des Rahmens am Bildrand? Dort fängt oft an, wer einen neuen Rahmen aufziehen will. */
const atBorder = (g, cr, img) => (g === 'n' ? cr.y0 : g === 's' ? img.h - cr.y0 - cr.ch : g === 'w' ? cr.x0 : g === 'e' ? img.w - cr.x0 - cr.cw : 1e9) < 0.03 * Math.max(img.w, img.h);

/**
 * Bedienung des Ausschnitts: Rahmen aufziehen, an Ecken und Kanten anfassen, verschieben, dazu Zoom mit Mausrad oder zwei
 * Fingern. onChange(): Modell neu aufbauen; onZoom(zoom): Zoom-Regler nachführen.
 * opts: draw() zeichnet nur die Vorschau neu, resize(ratio) stellt die Maße auf das Seitenverhältnis des Rahmens (nur bei
 * freier Form), label(ratio) beschreibt die Größe, die dabei herauskommt.
 */
export function bindCropDrag(cv, S, onChange, onZoom = noop, opts = {}) {
  const { draw = noop, resize = noop, label = null } = opts;
  let drag = null;
  const pts = new Map();
  let pinch = null;
  const hold = holdPhoto(S, onChange);
  const at = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  /** Fertig gezogenen Rahmen übernehmen: erst die Maße, dann Zoom und Verschiebung. */
  const apply = (r) => {
    if (!fixedRatio(S.p)) resize(r.cw / r.ch);
    Object.assign(S.p.image, cropFromRect(S.gray, layout(normalize(S.p)).aspect, r));
    onZoom(S.p.image.zoom);
  };
  cv.addEventListener('pointerdown', (e) => {
    if (!S.cropGeom || !S.gray) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
    hold.start();
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: S.p.image.zoom };
      drag = null;
      if (S.draft) { S.draft = null; draw(); }
      return;
    }
    const [x, y] = at(e), what = cropHit(S, x, y, e.pointerType !== 'mouse'), { k, ox, oy, cr } = S.cropGeom;
    const px = (x - ox) / k, py = (y - oy) / k;
    if (!what) { drag = null; return; }
    const start = { x0: clamp(px, 0, S.gray.w), y0: clamp(py, 0, S.gray.h), cw: 0, ch: 0 };
    drag = { what, x: e.clientX, y: e.clientY, panX: S.p.image.panX, panY: S.p.image.panY, from: what === 'new' ? start : { ...cr }, start: atBorder(what, cr, S.gray) ? start : null, far: false };
    // Abstand zwischen Zeiger und Kante mitnehmen, damit der Rahmen beim Anfassen nicht springt
    if (what !== 'new' && what !== 'move') { drag.dx = what.includes('w') ? cr.x0 - px : what.includes('e') ? cr.x0 + cr.cw - px : 0; drag.dy = what.includes('n') ? cr.y0 - py : what.includes('s') ? cr.y0 + cr.ch - py : 0; }
    cv.style.cursor = CURSOR[what];
  });
  cv.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    else if (S.cropGeom && S.gray && e.pointerType === 'mouse') { cv.style.cursor = CURSOR[cropHit(S, ...at(e))] || 'default'; return; }
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      S.p.image.zoom = clamp(pinch.zoom * d / Math.max(1, pinch.d), 0.5, 4);
      onZoom(S.p.image.zoom);
      onChange();
      return;
    }
    if (!drag || !S.cropGeom) return;
    const { k, ox, oy, cr } = S.cropGeom, img = S.gray;
    if (drag.what !== 'move') {
      if (!drag.far) {
        const mx = Math.abs(e.clientX - drag.x), my = Math.abs(e.clientY - drag.y), n = 'ns'.includes(drag.what);
        if (Math.hypot(mx, my) < (e.pointerType === 'mouse' ? 4 : 10)) return;                // nur angetippt
        drag.far = true;
        // Eine Kante am Bildrand schräg oder längs gezogen: Gemeint ist ein neuer Rahmen, nicht die Kante
        if (drag.start && (n ? mx > my / 2 : my > mx / 2)) { Object.assign(drag, { what: 'new', from: drag.start, dx: 0, dy: 0 }); cv.style.cursor = CURSOR.new; }
      }
      const [x, y] = at(e), px = (x - ox) / k + (drag.dx || 0), py = (y - oy) / k + (drag.dy || 0);
      const g = drag.what === 'new' ? (py < drag.from.y0 ? 'n' : 's') + (px < drag.from.x0 ? 'w' : 'e') : drag.what;
      const fix = fixedRatio(S.p) ? S.model.layout.aspect : 0, r = dragRect(g, drag.from, px, py, img, fix);
      S.draft = { ...r, label: !fix && label ? label(r.cw / r.ch) : '' };
      draw();
      return;
    }
    const sx = Math.abs(img.w - cr.cw) / 2, sy = Math.abs(img.h - cr.ch) / 2;
    const dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
    const im = S.p.image;
    im.panX = sx > 0.5 ? clamp(drag.panX + dx / sx, -1, 1) : 0;
    im.panY = sy > 0.5 ? clamp(drag.panY + dy / sy, -1, 1) : 0;
    onChange();
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    const r = S.draft;
    S.draft = null; drag = null;
    if (r && e.type === 'pointerup') { apply(r); onChange(); } else if (r) draw();
    if (!pts.size) hold.end();
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const im = S.p.image;
    im.zoom = clamp(im.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), 0.5, 4);
    hold.pulse();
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
