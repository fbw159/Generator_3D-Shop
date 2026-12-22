// Künstliche Altstadt mit bekannten Dächern (für test_vermessung.mjs): Straßenblöcke mit schiefen Reihenhäusern,
// Häusern mit Hofflügel, Hinterhäusern und Kirchen. Dazu die passenden OpenStreetMap-Daten und ein
// Oberflächenmodell mit Rauschen, wie es ein Laserscan liefert. Liegt in Innsbruck (Österreich).
export const LAT0 = 47.2682, LON0 = 11.3933;
const R = 6371008.8;
const KX = (Math.PI / 180) * R * Math.cos((LAT0 * Math.PI) / 180), KY = (Math.PI / 180) * R;

function inside(r, x, y) {
  let k = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) k = !k;
  }
  return k;
}

/** half: halbe Kantenlänge in m, noise: Streuung des Laserscans in m. */
export function city(half = 260, noise = 0.12) {
  let seed = 5;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const U = (a, b) => a + (b - a) * rnd();
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
  const elements = [], houses = [];
  let id = 1;
  const way = (pts, tags) => elements.push({ type: 'way', id: id++, nodes: pts.map((_, i) => i), geometry: pts.map(([x, y]) => ({ lat: LAT0 + y / KY, lon: LON0 + x / KX })), tags });
  const house = (p, h, tags = { building: 'yes' }) => { way([...p, p[0]], tags); houses.push({ p, h }); };
  // Satteldach: Traufe e, First r, parallel zur Kante „along“, leicht aus der Mitte
  const gable = (p, e, r, along) => {
    const a = p[along], b = p[(along + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let lo = Infinity, hi = -Infinity;
    for (const q of p) { const v = -(q[0] - a[0]) * uy + (q[1] - a[1]) * ux; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const m = (lo + hi) / 2 + U(-0.8, 0.8), w = (hi - lo) / 2;
    return (x, y) => e + (r - e) * Math.max(0, 1 - Math.abs(-(x - a[0]) * uy + (y - a[1]) * ux - m) / w);
  };
  const B = 74; // Blockgröße
  for (let bx = -half; bx < half; bx += B) for (let by = -half; by < half; by += B) {
    const x0 = bx + 5, y0 = by + 5, S = B - 11;
    if (rnd() < 0.04) { // Kirche mit Turm
      const cx = x0 + S / 2, cy = y0 + S / 2, p = [[cx - 20, cy - 8], [cx + 20, cy - 8], [cx + 20, cy + 8], [cx - 20, cy + 8]];
      const f = gable(p, 14, 24, 0);
      house(p, (x, y) => (x < cx - 12 && Math.abs(y - cy) < 4.5 ? Math.max(20, 55 - Math.max(Math.abs(x - cx + 16), Math.abs(y - cy)) * 6) : f(x, y)), { building: 'church' });
      continue;
    }
    for (const side of [0, 1, 2, 3]) {
      let t = side % 2 ? 12 : 0;
      const end = S - (side % 2 ? 12 : 0);
      const map = side === 0 ? ([a, b]) => [x0 + a, y0 + b] : side === 1 ? ([a, b]) => [x0 + S - b, y0 + a] : side === 2 ? ([a, b]) => [x0 + S - a, y0 + S - b] : ([a, b]) => [x0 + b, y0 + S - a];
      while (t < end - 5) {
        let w = U(8, 17);
        if (end - t - w < 6) w = end - t;
        const d1 = U(10.5, 14), d2 = d1 + U(-1, 1), e = U(9, 18), r = e + U(3, 6.5);
        let p = [[t, 0], [t + w, 0], [t + w, d2], [t, d1]].map(map);
        if (rnd() < 0.18) { // Hofflügel, niedriger als das Vorderhaus
          const front = p, back = d1 + U(4, 8), f = gable(front, e, r, 0), hh = e - U(2, 6);
          p = [p[0], p[1], p[2], map([t + w * 0.45, (d1 + d2) / 2]), map([t + w * 0.45, back]), map([t, back])];
          house(p, (x, y) => (inside(front, x, y) ? f(x, y) : hh));
        } else house(p, gable(p, e, r, rnd() < 0.8 ? 0 : 1), rnd() < 0.4 ? { building: 'yes', 'building:levels': String(Math.round(e / 3.2)) } : { building: 'yes' });
        t += w;
      }
    }
    for (let i = 0; i < 4; i++) { // Hinterhäuser mit Flachdach
      const cx = x0 + S / 2 + U(-12, 12), cy = y0 + S / 2 + U(-12, 12), a = U(3, 6), b = U(3, 6), h = U(3, 9);
      house([[cx - a, cy - b], [cx + a, cy - b], [cx + a, cy + b], [cx - a, cy + b]], () => h);
    }
  }
  for (let v = -half; v <= half; v += B) { way([[-half, v], [half, v]], { highway: 'residential' }); way([[v, -half], [v, half]], { highway: 'residential' }); }
  // Oberflächen- und Geländemodell, 1 m; Hang mit sanften Wellen
  const n = 2 * half + 80, X0 = -n / 2, Y1 = n / 2, dsm = new Float32Array(n * n), dtm = new Float32Array(n * n);
  const g = (x, y) => 570 + x * 0.05 + Math.sin(y / 90) * 6;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const z = g(X0 + i + 0.5, Y1 - j - 0.5); dtm[j * n + i] = z; dsm[j * n + i] = z + noise * gauss(); }
  for (const h of houses) {
    const xs = h.p.map((q) => q[0]), ys = h.p.map((q) => q[1]);
    const base = g(xs.reduce((s, v) => s + v, 0) / xs.length, ys.reduce((s, v) => s + v, 0) / ys.length);
    for (let j = Math.max(0, Math.floor(Y1 - Math.max(...ys))); j <= Math.min(n - 1, Y1 - Math.min(...ys)); j++) {
      for (let i = Math.max(0, Math.floor(Math.min(...xs) - X0)); i <= Math.min(n - 1, Math.max(...xs) - X0); i++) {
        const x = X0 + i + 0.5, y = Y1 - j - 0.5;
        if (inside(h.p, x, y)) dsm[j * n + i] = base + h.h(x, y) + noise * gauss();
      }
    }
  }
  const grid = (data, sx = 0, sy = 0) => ({ kind: 'grid', epsg: 4326, x0: LON0 + (X0 + sx) / KX, y1: LAT0 + (Y1 + sy) / KY, dx: 1 / KX, dy: 1 / KY, nx: n, ny: n, data });
  const surface = (sx = 0, sy = 0) => ({
    sources: ['test'], label: 'Test-Oberfläche', credits: ['© Test'],
    layers: [{ source: 'test', label: 'Test-Oberfläche', credit: '© Test', cell: 1, shift: 2.5, heightsOnly: false, dsm: grid(dsm, sx, sy), dtm: grid(dtm, sx, sy) }],
  });
  return { json: { elements, osm3s: { timestamp_osm_base: '2026-12-22T00:00:00Z' } }, houses, surface, dtm: grid(dtm), center: { lat: LAT0, lon: LON0 }, toM: (lat, lon) => [(lon - LON0) * KX, (lat - LAT0) * KY] };
}
