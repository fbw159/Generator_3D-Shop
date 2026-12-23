// sampler.js – Höhe (m) an (lat, lon) aus den geladenen Höhendaten, NaN = keine Daten.
// Formate wie in der Stadtkarte: Kachelraster (kind 'tiles', Web-Mercator), Raster in Landes- oder
// Gradkoordinaten (kind 'grid') und Stapel (kind 'stack': die erste Ebene mit gültigem Wert zählt).
// Anders als der Abtaster der Stadtkarte verträgt dieser Lücken (NaN) in den Kacheln: Auf großen Karten
// fehlen über dem Meer oft ganze Kacheln; an der Küste zählen dann nur die gültigen Nachbarwerte.
import { projector } from '../../../stadtkarte/src/core/geodesy.js';

const D2R = Math.PI / 180;

function bilinear(data, w, h, x, y, strict) {
  if (strict && (x < -0.5 || y < -0.5 || x > w - 0.5 || y > h - 0.5)) return NaN;
  x = Math.min(w - 1.0001, Math.max(0, x));
  y = Math.min(h - 1.0001, Math.max(0, y));
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, q = j * w + i;
  const a = data[q], b = data[q + 1], c = data[q + w], e = data[q + w + 1];
  if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(e)) return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
  let s = 0, ws = 0;
  const add = (v, wt) => { if (Number.isFinite(v) && wt > 0) { s += v * wt; ws += wt; } };
  add(a, (1 - fx) * (1 - fy)); add(b, fx * (1 - fy)); add(c, (1 - fx) * fy); add(e, fx * fy);
  return ws > 0.25 ? s / ws : NaN;
}

export function makeSampler(dem) {
  if (!dem) return () => NaN;
  if (typeof dem.sampler === 'function') return dem.sampler;
  if (dem.kind === 'stack') {
    const ss = dem.layers.map((d) => makeSampler(d));
    return (lat, lon) => {
      for (const s of ss) { const v = s(lat, lon); if (Number.isFinite(v)) return v; }
      return NaN;
    };
  }
  if (dem.kind === 'grid') {
    const fwd = projector(dem.epsg);
    if (!fwd) throw new Error('Unbekanntes Koordinatensystem EPSG:' + dem.epsg);
    const { x0, y1, dx, dy, nx, ny, data } = dem, x2 = x0 + nx * dx, grad = dem.epsg === 4326;
    return (lat, lon) => {
      let [X, Y] = fwd(lat, lon);
      if (grad) { if (X < x0 && X + 360 < x2) X += 360; else if (X > x2 && X - 360 > x0) X -= 360; } // über die Datumsgrenze
      return bilinear(data, nx, ny, (X - x0) / dx - 0.5, (y1 - Y) / dy - 0.5, true);
    };
  }
  // Web-Mercator-Kacheln (Terrain Tiles): über den Rand hinaus gilt der Randwert
  const { z, tx0, ty0, w, h, data } = dem;
  const n = 256 * 2 ** z, ox = tx0 * 256, oy = ty0 * 256;
  return (lat, lon) => {
    const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * D2R);
    let x = ((lon + 180) / 360) * n - ox - 0.5;
    // Raster über die Datumsgrenze: dieselbe Länge einmal um die Erde weiter
    if (x < -1 && x + n < w + 1) x += n; else if (x > w && x - n > -2) x -= n;
    const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - oy - 0.5;
    return bilinear(data, w, h, x, y, false);
  };
}
