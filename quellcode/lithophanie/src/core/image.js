// -*- coding: utf-8 -*-
// image.js – Bildverarbeitung für die Lithophanie
//
// Arbeitet auf Graustufenbildern {w, h, data: Float32Array 0..1} (0 = schwarz, 1 = weiß).
// Reihenfolge der Anpassungen: Drehen/Spiegeln → Glätten → Auto-Tonwert → Helligkeit →
// Kontrast → Gamma → Schärfen → Negativ. Danach wird über einen Bildausschnitt (wie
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

/**
 * Anpassungen anwenden. opts:
 *  rotate (0..3), mirror (bool), smooth (Pixel), auto (bool), brightness (-1..1),
 *  contrast (-1..1), gamma (0.3..3, >1 hellt Mitteltöne auf), sharpen (0..2), invert (bool)
 */
export function adjustImage(src, opts = {}) {
  let img = src;
  if (opts.rotate) img = rotate90(img, opts.rotate);
  if (opts.mirror) img = mirrorX(img);
  if (opts.smooth > 0) img = gaussianBlur(img, opts.smooth);
  const { w, h } = img;
  const out = new Float32Array(w * h);
  let lo = 0, hi = 1;
  if (opts.auto) {
    lo = percentile(img, 0.005);
    hi = percentile(img, 0.995);
    if (hi - lo < 0.05) { lo = 0; hi = 1; }
  }
  const b = (opts.brightness || 0) * 0.5;
  const c = Math.max(-0.99, Math.min(0.99, opts.contrast || 0));
  const cf = Math.tan((c + 1) * Math.PI / 4);
  const g = opts.gamma && opts.gamma > 0 ? opts.gamma : 1;
  const inv = 1 / g;
  const d = img.data;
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
