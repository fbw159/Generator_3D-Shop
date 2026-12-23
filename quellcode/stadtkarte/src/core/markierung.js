// markierung.js – Die Markierung direkt neben ein Wahrzeichen stellen (seit 3.3.1, Entscheidung von Finn vom 22.12.2026).
//
// Ein Wahrzeichen (auch jede Kirche) bleibt ganz und in der Farbe der Gebäude. Berührt die Markierung eins, rückt sie an die
// nächste freie Stelle daneben, mit BESIDE.gap mm Luft.
//   Steht sie darauf (ihr Punkt liegt auf dem Bauwerk oder in seinem Hof, oder sie verdeckt es mindestens zur Hälfte), geht
//   ein Platz vor Häusern und Wasser, und seitlich ist besser als davor oder dahinter – auch wenn die Stelle ein paar mm
//   weiter weg ist. Ragt sie nur hinein, zählt der kürzeste Weg: Der gewählte Ort liegt daneben und soll möglichst unter ihr
//   bleiben.
//   Beim Pin zählt nur die Spitze, sie zeigt genau auf den Ort: Steht sie neben dem Wahrzeichen, rückt er nicht. Ragt sein
//   Kopf hinein, ist es unter ihm ausgespart wie bisher (ebenso, wenn ringsum gar kein Platz ist).
import * as G from './geo.js';
import { rasterCells } from './terrain.js';

// gap: Luft zum Wahrzeichen in mm (höchstens far, solange dort Platz ist); reach: so weit wird höchstens gesucht; house,
// water, view: so viele mm Umweg ist eine Stelle ohne Häuser, ohne Wasser bzw. eine wert, an der sich Markierung und
// Wahrzeichen von vorn (Süden) gesehen nicht verdecken; rim: weißer Rand um die verschobene Markierung, wo sonst Straße
// oder Platz (schwarz wie ihre Spitze) anschließt (model.js)
export const BESIDE = { gap: 1, far: 2.5, reach: 60, house: 8, water: 4, view: 3, rim: 0.8 };
const CELL = 0.25; // mm: Raster der Suche; geprüft wird jede zweite Stelle, die gewählte zum Schluss mit den genauen Flächen

/**
 * ctx: kind, MF (Umriss der Markierung ohne Loch an ihrem Ort), at ([x, y] ihres Punkts), area (dort darf sie stehen),
 *      guard(Kasten) -> [{ id, cs, … }] (Wahrzeichen, die in den Kasten ragen, wahrzeichen.js),
 *      houses ([{ bb, polys: [Ringe, …] }] andere Gebäude), water (Fläche)
 * Rückgabe: null = sie berührt kein Wahrzeichen; sonst { on: Einträge aus guard, die sie berührt, move, dx, dy, most } mit der
 * Verschiebung in mm; bei move = false bleibt sie stehen und verdeckt es ganz oder überwiegend (most) oder ein Stück davon.
 */
export function beside({ kind, MF, at, area, guard, houses, water }) {
  const b = G.bounds2(MF);
  const hit = guard(b).filter((g) => G.inter2(g.cs, MF).area() > 0.02);
  if (!hit.length) return null;
  const dot = G.circle2(0.4, 16, at[0], at[1]), pin = kind === 'pin';
  const half = new Set(hit.filter((g) => G.inter2(MF, g.cs).area() >= 0.5 * g.cs.area()));
  const on = hit.filter((g) => G.inter2(dot, G.filled2(g.cs)).area() > 0.02 || (!pin && half.has(g)));
  const res = { on: on.length ? on : half.size ? [...half] : hit, move: false, dx: 0, dy: 0, most: half.size > 0 };
  if (!on.length && pin) return res;
  const reach = BESIDE.reach, w = on.length ? BESIDE : { house: 0.5, water: 0.5, view: 0 };

  // Raster um den Punkt der Markierung; der Punkt selbst liegt auf der Rasterstelle (n, n)
  const m = 0.15 + Math.max(at[0] - b[0], b[2] - at[0], at[1] - b[1], b[3] - at[1]);
  const n = Math.ceil((reach + m) / CELL) + 1, N = 2 * n + 1, x0 = at[0] - n * CELL, y0 = at[1] - n * CELL;
  const raster = (polys) => { const v = new Uint8Array(N * N); for (const r of polys) for (const q of rasterCells(r, x0, y0, CELL, N, N)) v[q] = 1; return v; };
  const near = [x0, y0, x0 + 2 * n * CELL, y0 + 2 * n * CELL], all = guard(near);
  // Umriss 0,15 mm größer, sonst fallen die Spitzen von Stern und Herz durchs Raster; den Abstand entsprechend kleiner
  const wide = G.union2(all.map((g) => G.offset2(g.cs, BESIDE.gap - 0.15, 'Round', 24)));
  const bad = raster([wide.toPolygons()]), free = raster([G.offset2(area, -0.1, 'Miter').toPolygons()]);
  for (let i = 0; i < bad.length; i++) if (!free[i]) bad[i] = 1;
  const mask = rasterCells(G.offset2(MF, 0.15, 'Round', 24).toPolygons(), x0, y0, CELL, N, N).map((q) => q - n * N - n);

  // Alle Stellen in der Reihenfolge ihrer Entfernung (halbe mm), zuerst nur solche direkt am Wahrzeichen. Wer weiter weg ist,
  // als eine bessere Stelle wert ist, zählt nicht mehr
  const steps = [], R = Math.floor(reach / (2 * CELL));
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j) * 2 * CELL; if (d <= reach) steps.push([d, i * 2, j * 2]); }
  steps.sort((p, q) => p[0] - q[0] || p[2] - q[2] || p[1] - q[1]);
  const own = G.union2(res.on.map((q) => q.cs)), edge = raster([G.offset2(own, BESIDE.far - 0.15, 'Round', 24).toPolygons()]);
  const find = (next) => {
    const l = [];
    let lim = Infinity;
    for (const [d, i, j] of steps) {
      if (d > lim) break;
      const c = (n + j) * N + n + i;
      if (mask.some((q) => bad[c + q]) || (next && !mask.some((q) => edge[c + q]))) continue;
      if (lim === Infinity) lim = d + w.house + w.water + w.view;
      l.push({ d, i, j, c });
    }
    return l;
  };
  let spots = find(true);
  if (!spots.length) spots = find(false);
  if (!spots.length) return res;

  const hs = raster(houses.filter((h) => h.bb[0] < near[2] && h.bb[2] > near[0] && h.bb[1] < near[3] && h.bb[3] > near[1]).flatMap((h) => h.polys));
  const wt = raster([water.toPolygons()]);
  const share = (v, c) => { let s = 0; for (const q of mask) s += v[c + q]; return s / mask.length; };
  // Von vorn gesehen: Davor verdeckt sie einen Teil der Breite des Wahrzeichens, dahinter verschwindet sie zum Teil selbst
  const g = G.bounds2(own);
  const hidden = (dx, dy) => Math.max(0, Math.min(b[2] + dx, g[2]) - Math.max(b[0] + dx, g[0])) / ((b[1] + b[3]) / 2 + dy < (g[1] + g[3]) / 2 ? g[2] - g[0] : b[2] - b[0]);
  for (const s of spots) s.cost = s.d + w.house * share(hs, s.c) + w.water * share(wt, s.c) + (pin ? 0.5 : 1) * w.view * hidden(s.i * CELL, s.j * CELL);
  spots.sort((p, q) => p.cost - q.cost || p.d - q.d);
  // Die Stelle zählt nur, wenn sie auch genau gerechnet frei ist
  const close = G.union2(all.map((g) => G.offset2(g.cs, BESIDE.gap - 0.2, 'Round', 24)));
  for (const s of spots.slice(0, 80)) {
    const dx = s.i * CELL, dy = s.j * CELL, T = G.translate2(MF, dx, dy);
    if (G.inter2(T, close).area() < 1e-4 && G.diff2(T, area).area() < 1e-3) return { ...res, move: true, dx, dy };
  }
  return res;
}
