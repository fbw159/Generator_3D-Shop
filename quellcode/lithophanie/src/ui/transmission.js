// Durchlicht-Simulation für die Vorschau
// Lichtdurchgang nach Beer-Lambert: I = I0 · exp(−a · Dicke). Weißes PLA schluckt Blau etwas stärker
// als Rot – dicke Stellen wirken deshalb warm-dunkel, wie bei echten Lithophanien.
// Die Werte sind Richtwerte für die Anzeige, keine Messung.

export const LIGHT_COLORS = {
  warm: { name: 'Warmweiß', tint: [1.0, 0.70, 0.40] },
  neutral: { name: 'Neutralweiß', tint: [1.0, 0.94, 0.86] },
};
const ABS = [1.30, 1.52, 1.80];     // Absorption je mm (R, G, B)
const D0 = 40;                       // Abklinglänge des Teelichts (mm)

const SRGB = (() => {
  const t = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) {
    const v = i / 4095;
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    t[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }
  return t;
})();

/**
 * model: Ergebnis von buildModel(); opts: {source: 'uniform'|'tealight', color: 'warm'|'neutral',
 * exposure (0.3..3), maxPx}. Liefert {data: Uint8Array RGBA, w, h} – Zeile 0 = Unterkante (v = 0).
 */
export function transmissionImage(model, opts = {}) {
  const { source = 'uniform', color = 'warm', exposure = 1, maxPx = 1400 } = opts;
  const L = model.layout, p = model.p, th = model.thickness;
  const [u0, u1, v0, v1] = L.domain;
  const W = u1 - u0, H = v1 - v0;
  const k = maxPx / Math.max(W, H);
  const tw = Math.max(8, Math.round(W * k)), tht = Math.max(8, Math.round(H * k));
  const n = tw * tht;
  const T = new Float32Array(n);
  const lights = model.lights || [];
  const E = source === 'tealight' && lights.length ? new Float32Array(n) : null;
  const flat = L.kind === 'flach';
  const sdf = flat ? L.shape.sdf : null;
  const lift = model.parts[0].assembly[14];
  let emax = 1e-9;
  for (let j = 0; j < tht; j++) {
    const v = v0 + (j + 0.5) * H / tht;
    for (let i = 0; i < tw; i++) {
      const u = u0 + (i + 0.5) * W / tw;
      const idx = j * tw + i;
      let t = th(u, v);
      if (flat && sdf(u, v) > 0) t = p.frameT;
      T[idx] = t;
      if (E) {
        const P = L.toWorld(u, v, 0);
        const pz = P[2] + lift;
        let e = 0;
        for (const l of lights) {
          const dx = P[0] - l[0], dy = P[1] - l[1], dz = pz - l[2];
          e += (D0 * D0) / (dx * dx + dy * dy + dz * dz + D0 * D0);
        }
        E[idx] = e;
        if (e > emax) emax = e;
      }
    }
  }
  const tint = (LIGHT_COLORS[color] || LIGHT_COLORS.warm).tint;
  const data = new Uint8Array(n * 4);
  const gain = 2.4 * exposure;
  for (let idx = 0; idx < n; idx++) {
    const dt = T[idx] - p.tMin;
    const e = E ? 0.12 + 0.88 * Math.pow(E[idx] / emax, 0.8) : 1;
    const o = idx * 4;
    for (let c = 0; c < 3; c++) {
      const lin = gain * e * tint[c] * Math.exp(-ABS[c] * dt);
      const val = 1 - Math.exp(-lin);
      data[o + c] = SRGB[Math.min(4095, (val * 4095) | 0)];
    }
    data[o + 3] = 255;
  }
  return { data, w: tw, h: tht };
}

/** Graustufen-Vorschau der Dicke (für das kleine Bild in der Seitenleiste nicht nötig, aber für Tests). */
export function thicknessPreview(model, maxPx = 600) {
  const img = transmissionImage(model, { source: 'uniform', color: 'neutral', exposure: 1, maxPx });
  return img;
}
