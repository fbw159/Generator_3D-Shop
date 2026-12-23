// -*- coding: utf-8 -*-
// image.js – Bildverarbeitung für die Lithophanie
//
// Arbeitet auf Graustufenbildern {w, h, data: Float32Array 0..1} (0 = schwarz, 1 = weiß).
// Reihenfolge der Anpassungen: Drehen/Spiegeln → Glätten → Auto-Tonwert → dunkle Fotos aufhellen →
// Helligkeit → Kontrast → Gamma → Schärfen → Negativ. Danach wird über einen Bildausschnitt (wie
// "cover": füllt die Fläche, überstehende Ränder werden abgeschnitten) abgetastet.

export const MAX_WORK_PX = 2000; // längste Bildseite für die Verarbeitung

/** RGBA-Pixel (Uint8ClampedArray) in Graustufen umrechnen; Transparenz zählt als weiß. */
export function rgbaToGray(rgba, w, h) {
  const data = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    const l = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
    data[i] = l * a + (1 - a);
  }
  return { w, h, data };
}

/** Um k·90° im Uhrzeigersinn drehen. */
export function rotate90(img, k) {
  k = ((k % 4) + 4) % 4;
  if (k === 0) return img;
  const { w, h, data } = img;
  const W = k % 2 ? h : w, H = k % 2 ? w : h;
  const out = new Float32Array(W * H);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let X, Y;
      if (k === 1) { X = h - 1 - y; Y = x; }
      else if (k === 2) { X = w - 1 - x; Y = h - 1 - y; }
      else { X = y; Y = w - 1 - x; }
      out[Y * W + X] = data[y * w + x];
    }
  }
  return { w: W, h: H, data: out };
}

/** Links/rechts spiegeln. */
export function mirrorX(img) {
  const { w, h, data } = img;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) out[r + x] = data[r + w - 1 - x];
  }
  return { w, h, data: out };
}

/** Separierbarer Gauß-Weichzeichner (sigma in Pixeln). */
export function gaussianBlur(img, sigma) {
  if (!(sigma > 0.05)) return img;
  const { w, h, data } = img;
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        let xx = x + i;
        if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1;
        acc += data[row + xx] * k[i + r];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        let yy = y + i;
        if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1;
        acc += tmp[yy * w + x] * k[i + r];
      }
      out[y * w + x] = acc;
    }
  }
  return { w, h, data: out };
}

/** Wert unterhalb dessen der Anteil p (0..1) der Pixel liegt (Histogramm mit 1024 Klassen). */
export function percentile(img, p) {
  const N = 1024;
  const hist = new Uint32Array(N);
  const d = img.data;
  for (let i = 0; i < d.length; i++) {
    let b = Math.floor(d[i] * (N - 1) + 0.5);
    if (b < 0) b = 0; else if (b >= N) b = N - 1;
    hist[b]++;
  }
  const target = p * d.length;
  let acc = 0;
  for (let b = 0; b < N; b++) {
    acc += hist[b];
    if (acc >= target) return b / (N - 1);
  }
  return 1;
}

// ------------------------------------------------------------------ Dunkle Fotos aufhellen
// Ein dunkles Foto wird fast überall dick und lässt kaum Licht durch. Deshalb werden die Mitteltöne angehoben, bis der
// sichtbare Teil im Mittel so hell ist wie LIFT.target. Damit das Bild dabei nicht flau wird, trennt ein Filter, der
// Kanten erhält (Guided Filter), Grundhelligkeit und Einzelheiten: Angehoben wird nur die Grundhelligkeit, die
// Einzelheiten bleiben mindestens so kräftig wie im Foto. Gesichter bleiben glatt, es entstehen keine Flecken.
// Fotos, die schon hell genug sind, bleiben unverändert.

/** Startwerte – nach den Testdrucken hier nachstellen. */
export const LIFT = {
  target: 0.52,   // mittlere Helligkeit des sichtbaren Teils (0 schwarz … 1 weiß); bei 0,8 bis 3,0 mm sind das 1,86 mm Dicke
  kMax: 6,        // stärkste Anhebung der Mitteltöne (1 = keine)
  toe: 0.02,      // bremst die Anhebung fast schwarzer Stellen, sonst wird Bildrauschen sichtbar (bei sehr dunklen Fotos weniger)
  detail: 1.25,   // Einzelheiten in stark aufgehellten Fotos um diesen Faktor kräftiger
  radius: 0.03,   // Umgebung für die Grundhelligkeit, Anteil der längeren Bildseite
  edge: 0.1,      // Helligkeitsunterschiede ab etwa diesem Wert gelten als Kante und bleiben scharf
  strong: 0.15,   // um so viel heller im Mittel: „stark aufgehellt“ (Hinweis)
};
const MAP_PX = 360;       // längste Seite der kleinen Karte für die Grundhelligkeit
const SAMPLES = 300000;   // so viele Bildpunkte genügen zum Messen
const LUT_N = 2048;

/** Mittelton-Kurve: 0 → 0, 1 → 1, dazwischen angehoben (k > 1); toe begrenzt die Steigung bei Schwarz. */
function curveAt(v, k, toe) {
  const a = 1 / k, n0 = Math.pow(toe, a);
  return (Math.pow(v + toe, a) - n0) / (Math.pow(1 + toe, a) - n0);
}

/** Kleinstes x in [a, b], mit dem die wachsende Funktion f das Ziel erreicht (b, wenn es nicht reicht). */
function solveUp(f, goal, a, b) {
  if (f(a) >= goal) return a;
  if (f(b) <= goal) return b;
  for (let i = 0; i < 28; i++) { const m = (a + b) / 2; if (f(m) < goal) a = m; else b = m; }
  return (a + b) / 2;
}

/** Mittelwert über das Fenster (2r + 1)², am Rand mit dem Randwert fortgesetzt (laufende Summen). */
function boxMean(src, w, h, r) {
  const n = 2 * r + 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * Tonwerte messen und, wenn das Bild zu dunkel ist, aufhellen. Gemessen wird nur, wo visible(x, y) wahr ist
 * (Bildpunkte; null = ganzes Bild). opts: auto (Tonwerte spreizen), lift (Stärke: 1 = bis zum Ziel, 0 = aus), invert.
 * Liefert {lo, hi, data (gespreizt und aufgehellt; null, wenn nichts aufzuhellen war), before, after (mittlere
 * Helligkeit des sichtbaren Teils vorher und nachher)}.
 */
export function liftDark(img, opts = {}, visible = null) {
  const { w, h, data } = img;
  // 1) sichtbare Bildpunkte auswählen
  const step = Math.max(1, Math.floor(Math.sqrt(w * h / SAMPLES)));
  const ids = new Int32Array(Math.ceil(w / step) * Math.ceil(h / step));
  let n = 0;
  const pickIds = (test) => {
    n = 0;
    for (let y = step >> 1; y < h; y += step) for (let x = step >> 1; x < w; x += step) if (!test || test(x + 0.5, y + 0.5)) ids[n++] = y * w + x;
  };
  pickIds(visible);
  if (n < 16) pickIds(null);
  // 2) Tonwerte spreizen (wie adjustImage, nur am sichtbaren Teil gemessen)
  let lo = 0, hi = 1;
  if (opts.auto) {
    const s = { data: new Float32Array(n) };
    for (let i = 0; i < n; i++) s.data[i] = data[ids[i]];
    lo = percentile(s, 0.005); hi = percentile(s, 0.995);
    if (hi - lo < 0.05) { lo = 0; hi = 1; }
  }
  const inv = 1 / (hi - lo), neg = !!opts.invert;
  const spread = (g) => { const v = (g - lo) * inv, c = v <= 0 ? 0 : v >= 1 ? 1 : v; return neg ? 1 - c : c; };   // Negativ: das fertige Bild zählt
  // 3) wie hell ist der sichtbare Teil?
  const hist = new Float64Array(LUT_N + 1);
  const meanOf = (f) => { let s = 0; for (let b = 0; b <= LUT_N; b++) if (hist[b]) s += hist[b] * f(b / LUT_N); return s / n; };
  for (let i = 0; i < n; i++) hist[Math.round(spread(data[ids[i]]) * LUT_N)]++;
  const before = meanOf((v) => v);
  const lift = opts.lift > 0 ? opts.lift : 0;
  const goal = Math.min(0.85, before + lift * (LIFT.target - before));
  if (!lift || before >= LIFT.target - 0.002) return { lo, hi, data: null, before, after: before };
  const toe = LIFT.toe * Math.min(1, Math.max(0.1, before / 0.2));
  const k = solveUp((q) => meanOf((v) => curveAt(v, q, toe)), goal, 1, LIFT.kMax);

  // 4) Grundhelligkeit = A · v + B (Guided Filter, auf einer kleinen Karte gerechnet)
  const sm = downscale(img, MAP_PX), sw = sm.w, sh = sm.h;
  const r = Math.max(2, Math.round(LIFT.radius * Math.max(sw, sh)));
  const v0 = new Float32Array(sw * sh), v2 = new Float32Array(sw * sh);
  for (let i = 0; i < v0.length; i++) { const v = spread(sm.data[i]); v0[i] = v; v2[i] = v * v; }
  const m1 = boxMean(v0, sw, sh, r), m2 = boxMean(v2, sw, sh, r);
  for (let i = 0; i < v0.length; i++) {
    const va = Math.max(0, m2[i] - m1[i] * m1[i]), a = va / (va + LIFT.edge * LIFT.edge);
    v0[i] = a; v2[i] = m1[i] * (1 - a);
  }
  const A = boxMean(v0, sw, sh, r), B = boxMean(v2, sw, sh, r);
  // 5) Kurve für die Grundhelligkeit und Verstärkung der Einzelheiten
  const strength = Math.min(1, (k - 1) / 1.5);
  const C = new Float32Array(LUT_N + 1), G = new Float32Array(LUT_N + 1);
  for (let b = 0; b <= LUT_N; b++) {
    const x = b / LUT_N, e = 1e-3, x0 = Math.max(0, x - e), x1 = Math.min(1, x + e);
    C[b] = curveAt(x, k, toe);
    G[b] = Math.max(1, (curveAt(x1, k, toe) - curveAt(x0, k, toe)) / (x1 - x0)) * (1 + (LIFT.detail - 1) * strength);
  }
  const ix = new Int32Array(w), fx = new Float32Array(w);
  for (let x = 0; x < w; x++) { const q = Math.min(sw - 1, Math.max(0, (x + 0.5) * sw / w - 0.5)); ix[x] = Math.min(Math.max(0, sw - 2), Math.floor(q)); fx[x] = q - ix[x]; }
  const ra = new Float32Array(sw), rb = new Float32Array(sw), dx = sw > 1 ? 1 : 0;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const q = Math.min(sh - 1, Math.max(0, (y + 0.5) * sh / h - 0.5)), j = Math.min(Math.max(0, sh - 2), Math.floor(q)), f = q - j;
    const o0 = j * sw, o1 = Math.min(sh - 1, j + 1) * sw;
    for (let i = 0; i < sw; i++) { ra[i] = A[o0 + i] + (A[o1 + i] - A[o0 + i]) * f; rb[i] = B[o0 + i] + (B[o1 + i] - B[o0 + i]) * f; }
    const o = y * w;
    for (let x = 0; x < w; x++) {
      const v = spread(data[o + x]), i = ix[x], t = fx[x];
      let base = (ra[i] + (ra[i + dx] - ra[i]) * t) * v + rb[i] + (rb[i + dx] - rb[i]) * t;
      base = base <= 0 ? 0 : base >= 1 ? 1 : base;
      const b = (base * LUT_N + 0.5) | 0;
      const u = C[b] + (v - base) * G[b];
      out[o + x] = u <= 0 ? 0 : u >= 1 ? 1 : u;
    }
  }
  // 6) genau aufs Ziel: kleine Nachkorrektur (die Einzelheiten verschieben den Mittelwert etwas)
  hist.fill(0);
  for (let i = 0; i < n; i++) hist[Math.round(out[ids[i]] * LUT_N)]++;
  const k2 = solveUp((q) => meanOf((v) => Math.pow(v, 1 / q)), goal, 0.7, 1.4);
  const after = meanOf((v) => Math.pow(v, 1 / k2));
  const P = new Float32Array(LUT_N + 2);
  for (let b = 0; b <= LUT_N; b++) P[b] = Math.pow(b / LUT_N, 1 / k2);
  P[LUT_N + 1] = 1;
  for (let i = 0; i < out.length; i++) {
    const q = out[i] * LUT_N, b = q | 0, v = P[b] + (P[b + 1] - P[b]) * (q - b);
    out[i] = neg ? 1 - v : v;
  }
  return { lo, hi, data: out, before, after };
}

/**
 * Anpassungen anwenden. opts:
 *  rotate (0..3), mirror (bool), smooth (Pixel), auto (bool), lift (0..1.5, dunkle Fotos aufhellen), brightness (-1..1),
 *  contrast (-1..1), gamma (0.3..3, >1 hellt Mitteltöne auf), sharpen (0..2), invert (bool)
 * visible(x, y): welche Bildpunkte (nach dem Drehen) zu sehen sind – nur dort werden die Tonwerte gemessen. Ohne visible
 * und ohne lift wird gerechnet wie bis 3.7 (am ganzen Foto), damit alte Aufträge gleich bleiben.
 * Mit visible oder lift hat das Ergebnis zusätzlich tone: {before, after, lifted} – mittlere Helligkeit vorher/nachher.
 */
export function adjustImage(src, opts = {}, visible = null) {
  let img = src;
  if (opts.rotate) img = rotate90(img, opts.rotate);
  if (opts.mirror) img = mirrorX(img);
  if (opts.smooth > 0) img = gaussianBlur(img, opts.smooth);
  const { w, h } = img;
  const out = new Float32Array(w * h);
  let lo = 0, hi = 1, d = img.data, tone = null;
  if (visible || opts.lift > 0) {
    const t = liftDark(img, opts, visible);
    if (t.data) d = t.data; else { lo = t.lo; hi = t.hi; }
    tone = { before: t.before, after: t.after, lifted: !!t.data };
  } else if (opts.auto) {
    lo = percentile(img, 0.005);
    hi = percentile(img, 0.995);
    if (hi - lo < 0.05) { lo = 0; hi = 1; }
  }
  const b = (opts.brightness || 0) * 0.5;
  const c = Math.max(-0.99, Math.min(0.99, opts.contrast || 0));
  const cf = Math.tan((c + 1) * Math.PI / 4);
  const g = opts.gamma && opts.gamma > 0 ? opts.gamma : 1;
  const inv = 1 / g;
  for (let i = 0; i < d.length; i++) {
    let v = (d[i] - lo) / (hi - lo);
    v += b;
    v = (v - 0.5) * cf + 0.5;
    v = v <= 0 ? 0 : v >= 1 ? 1 : v;
    if (g !== 1) v = Math.pow(v, inv);
    out[i] = v;
  }
  let res = { w, h, data: out };
  if (opts.sharpen > 0) {
    const bl = gaussianBlur(res, 1.6);
    const a = opts.sharpen;
    for (let i = 0; i < out.length; i++) {
      const v = out[i] + a * (out[i] - bl.data[i]);
      out[i] = v <= 0 ? 0 : v >= 1 ? 1 : v;
    }
  }
  if (opts.invert) for (let i = 0; i < out.length; i++) out[i] = 1 - out[i];
  if (tone) res.tone = tone;
  return res;
}

/** Verkleinert ein Graustufenbild auf höchstens maxPx Kantenlänge (Flächenmittel). */
export function downscale(img, maxPx = MAX_WORK_PX) {
  const { w, h, data } = img;
  const f = Math.max(w, h) / maxPx;
  if (f <= 1) return img;
  const W = Math.max(1, Math.round(w / f)), H = Math.max(1, Math.round(h / f));
  const out = new Float32Array(W * H);
  const fx = w / W, fy = h / H;
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor(Y * fy), y1 = Math.max(y0 + 1, Math.floor((Y + 1) * fy));
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor(X * fx), x1 = Math.max(x0 + 1, Math.floor((X + 1) * fx));
      let s = 0, n = 0;
      for (let y = y0; y < y1 && y < h; y++) for (let x = x0; x < x1 && x < w; x++) { s += data[y * w + x]; n++; }
      out[Y * W + X] = n ? s / n : 1;
    }
  }
  return { w: W, h: H, data: out };
}

/**
 * Zuschnitt berechnen: Die Bildfläche (aspect = Breite/Höhe in mm) wird gefüllt.
 * zoom >= 1 vergrößert, pan (-1..1) verschiebt den Ausschnitt. zoom < 1 lässt weiße Ränder.
 * Liefert {x0, y0, cw, ch} in Bildpixeln (y nach unten).
 */
export function cropRect(img, aspect, zoom = 1, panX = 0, panY = 0) {
  const { w, h } = img;
  let cw, ch;
  if (w / h > aspect) { ch = h / zoom; cw = ch * aspect; }
  else { cw = w / zoom; ch = cw / aspect; }
  const cx = w / 2 + panX * Math.abs(w - cw) / 2;
  const cy = h / 2 + panY * Math.abs(h - ch) / 2;
  return { x0: cx - cw / 2, y0: cy - ch / 2, cw, ch };
}

/** Gegenstück zu cropRect(): Zoom und Verschiebung, mit denen der Ausschnitt (Seitenverhältnis aspect) das Rechteck r trifft. */
export function cropFromRect(img, aspect, r) {
  const { w, h } = img, cw = r.cw, ch = cw / aspect;
  const zoom = Math.min(4, Math.max(0.5, w / h > aspect ? h / ch : w / cw));
  const c = cropRect(img, aspect, zoom), pan = (mid, full, part) => { const s = Math.abs(full - part) / 2; return s > 0.5 ? Math.min(1, Math.max(-1, (mid - full / 2) / s)) : 0; };
  return { zoom, panX: pan(r.x0 + r.cw / 2, w, c.cw), panY: pan(r.y0 + r.ch / 2, h, c.ch) };
}

/**
 * Abtastfunktion (u, v) -> Grauwert, u = 0..1 von links nach rechts, v = 0..1 von unten nach oben.
 * Außerhalb des Bildes: weiß (1). Bilineare Interpolation.
 */
export function makeSampler(img, crop) {
  const { w, h, data } = img;
  const { x0, y0, cw, ch } = crop;
  return function sample(u, v) {
    const px = x0 + u * cw - 0.5;
    const py = y0 + (1 - v) * ch - 0.5;
    if (px < -0.5 || py < -0.5 || px > w - 0.5 || py > h - 0.5) return 1;
    let ix = Math.floor(px), iy = Math.floor(py);
    let fx = px - ix, fy = py - iy;
    let ix1 = ix + 1, iy1 = iy + 1;
    if (ix < 0) { ix = 0; fx = 0; }
    if (iy < 0) { iy = 0; fy = 0; }
    if (ix1 >= w) ix1 = w - 1;
    if (iy1 >= h) iy1 = h - 1;
    const a = data[iy * w + ix], b = data[iy * w + ix1];
    const c = data[iy1 * w + ix], d = data[iy1 * w + ix1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

/** Testbild für die Kalibrierung: Graustufenkeil in 11 Stufen, Verlauf und feine Linien. */
export function calibrationImage(w = 1200, h = 800) {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v;
      const fy = y / h;
      if (fy < 0.42) {
        v = Math.floor((x / w) * 11) / 10;              // 11 Stufen 0 %..100 %
      } else if (fy < 0.62) {
        v = x / (w - 1);                                 // stufenloser Verlauf
      } else {
        const fx = x / w;                                // feine Linien unterschiedlicher Breite
        const period = 4 + Math.floor(fx * 5) * 4;       // 4..20 px
        v = (Math.floor(x / (period / 2)) % 2) ? 1 : 0;
        if (fy > 0.82) v = (Math.floor(y / (period / 2)) % 2) ? 1 : 0;
      }
      data[y * w + x] = v;
    }
  }
  return { w, h, data };
}
