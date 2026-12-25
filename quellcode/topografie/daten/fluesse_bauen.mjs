// fluesse_bauen.mjs – baut das Flussnetz für große Karten (über 60 km): src/core/fluss_daten.js
//
//   node fluesse_bauen.mjs <ordner mit den Natural-Earth-Dateien> <welt.f32> [--teilen] [--netz]
//   --teilen nennt die Linien, die an einer Wasserscheide geteilt wurden, --netz schreibt das Netz mit Namen nach /tmp/netz.json
//   danach prüfen: node ../tests/test_fluesse.mjs
//
// Natural Earth zeichnet Flüsse als viele Stücke. Ein Teil davon zeigt flussaufwärts, manche enden kurz vor dem nächsten Stück oder
// vor einem See, und einzelne Linien laufen über eine Wasserscheide. Deshalb wird das Netz einmal gebaut und geprüft statt in jedem
// Browser neu geraten: Das Wasser sucht sich den Weg zum Meer; bergauf zu laufen oder gegen die gezeichnete Richtung kostet.
//
// Eingabe: ne_10m_rivers_lake_centerlines, ne_10m_rivers_europe, ne_10m_land, ne_10m_lakes, ne_10m_lakes_europe (GeoJSON, v5.1.2,
// gemeinfrei) und ein Höhenraster der Welt mit 10 Bogenminuten (aus ETOPO1, NOAA, gemeinfrei; float32, 2161 × 1081, ab 180° W, 90° N).
// Die Höhen bestimmen nur die Fließrichtung, sie stecken nicht im Ergebnis. Dazu warnow.json: Die Warnow fehlt in Natural Earth.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toSeg, kmOf, at, bins, Heap, riverGraph, riverStems, thin, PACK, STEP } from '../src/core/fluesse.js';

const [NE, HOEHEN] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url)), log = (...a) => console.log(...a);
const feat = (n) => JSON.parse(fs.readFileSync(path.join(NE, `${n}.geojson`), 'utf8')).features.filter((f) => f.geometry);
const polys = (n) => feat(n).flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => ({ name: f.properties.name_de || f.properties.name || '', rings: p.map((r) => r.slice(0, -1)) })));
const f2 = (p) => p.map((v) => v.toFixed(2)).join('/');

// ---------------------------------------------------------------- Höhen: tiefster Wert der Umgebung (Täler sind schmaler als eine Zelle)
const G = { nx: 2161, ny: 1081, d: 1 / 6, x0: -180 - 1 / 12, y1: 90 + 1 / 12 }, buf = fs.readFileSync(HOEHEN), H10 = new Float32Array(buf.buffer, buf.byteOffset, G.nx * G.ny);
const cell = (i, j) => Math.max(0, H10[Math.min(G.ny - 1, Math.max(0, j)) * G.nx + (((i % 2160) + 2160) % 2160)]);
const h3 = (p) => { const i = Math.floor((p[0] - G.x0) / G.d), j = Math.floor((G.y1 - p[1]) / G.d); let v = Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v = Math.min(v, cell(i + a, j + b)); return v; };

// ---------------------------------------------------------------- Eingabe
const L = [];
for (const n of ['ne_10m_rivers_lake_centerlines', 'ne_10m_rivers_europe']) for (const f of feat(n)) {
  if (/ntermittent/.test(f.properties.featurecla || '') || /canal|kanal|csatorna/i.test(f.properties.name || '')) continue; // Trockenflüsse, Kanäle
  for (const l of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) if (l.length > 1) L.push({ pts: f.properties.name === 'Ouémé' ? l.slice().reverse() : l, name: f.properties.name_en || f.properties.name || '' });
}
// Lücken in den Daten, von Hand geschlossen (grober Verlauf): Mologa, Hrasdan → Aras, Wyg vom Wygosero zum Weißen Meer
for (const [name, ...pts] of [['Mologa', [35.999, 57.643], [36.175, 57.568]], ['Hrasdan', [44.39, 40.079], [44.42, 40.012]], ['Wyg', [34.42, 63.81], [34.3, 64], [34.5, 64.35], [34.78, 64.51]]]) L.push({ pts, name });
// Unser Fluss fehlt in Natural Earth
{ const { name, pts } = JSON.parse(fs.readFileSync(path.join(here, 'warnow.json'), 'utf8')); L.push({ pts, name }); }
const land = polys('ne_10m_land'), lakes = [...polys('ne_10m_lakes'), ...polys('ne_10m_lakes_europe')];
for (const l of lakes) { const b = [999, 999, -999, -999]; for (const p of l.rings[0]) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } l.box = b; }
const inRings = (p, rings) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const lakeOf = (p) => lakes.find((l) => p[0] >= l.box[0] && p[0] <= l.box[2] && p[1] >= l.box[1] && p[1] <= l.box[3] && inRings(p, l.rings)) || null;
/** Abstand der Punkte zu den Rändern der Flächen, bis reach km: [Abstand, Punkt am Rand, Fläche] oder null */
function toShore(points, areas, reach) {
  const hit = bins(points, 0.5), out = points.map(() => null);
  for (const A of areas) for (const r of A.rings) for (let s = 0, m = r.length; s < m; s++) {
    const p = r[s], q = r[(s + 1) % m];
    if (Math.abs(p[0] - q[0]) > 20) continue; // Naht an der Datumsgrenze
    hit(p, q, reach, (k) => { const [d, t] = toSeg(points[k], p, q); if (d <= reach && (!out[k] || d < out[k][0])) out[k] = [d, at(p, q, t), A]; });
  }
  return out;
}
const other = (e, n) => (e.a === n ? e.b : e.a);
const lenOf = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += kmOf(p[i - 1], p[i]); return s; };

// ---------------------------------------------------------------- Seen: Zuflüsse und Abfluss hängen zusammen
/** Weg von p nach q durch den See (Raster, möglichst mit Abstand zum Ufer). */
function lakePath(lake, p, q) {
  const kx = Math.cos((p[1] * Math.PI) / 180), [w, s, e, n] = lake.box, D = Math.max((e - w) * kx, n - s) / 140, nx = Math.ceil(((e - w) * kx) / D) + 1, ny = Math.ceil((n - s) / D) + 1;
  const X = (i) => w + (i * D) / kx, Y = (j) => s + j * D, inn = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) inn[j * nx + i] = inRings([X(i), Y(j)], lake.rings) ? 1 : 0;
  const rim = (k) => { const i = k % nx, j = (k - i) / nx; let v = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < ny && inn[(j + b) * nx + i + a]) v++; return v; };
  const nearest = (r) => { let best = -1, bd = Infinity; for (let k = 0; k < nx * ny; k++) if (inn[k]) { const i = k % nx, j = (k - i) / nx, d = Math.hypot((X(i) - r[0]) * kx, Y(j) - r[1]); if (d < bd) { bd = d; best = k; } } return best; };
  const a = nearest(p), b = nearest(q);
  if (a < 0 || a === b) return [p, q];
  const dist = new Float64Array(nx * ny).fill(Infinity), prev = new Int32Array(nx * ny).fill(-1), H = new Heap();
  dist[a] = 0; H.push([0, a]);
  while (H.size) { const [d, k] = H.pop(); if (k === b) break; if (d > dist[k]) continue; const i = k % nx, j = (k - i) / nx; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj, m = jj * nx + ii; if ((!di && !dj) || ii < 0 || jj < 0 || ii >= nx || jj >= ny || !inn[m]) continue; const v = d + Math.hypot(di, dj) * (1 + (1.5 * (25 - rim(m))) / 25); if (v < dist[m]) { dist[m] = v; prev[m] = k; H.push([v, m]); } } }
  if (!Number.isFinite(dist[b])) return [p, q];
  const line = [q]; for (let k = b; k >= 0; k = prev[k]) { const i = k % nx; line.push([X(i), Y((k - i) / nx)]); } line.push(p); line.reverse();
  return thin(line, D * 1.2).map((k) => line[k]);
}
/** Flüsse am selben See verbinden: Gruppen, die schon eine Linie durch den See haben, bleiben; die anderen hängen sich an. */
function lakeLinks(g, near = 2.5) {
  const nodes = [...g.adj.keys()], P = nodes.map((n) => g.pos.get(n)), D = toShore(P, lakes, near), byLake = new Map();
  g.hub = new Map();
  nodes.forEach((n, k) => { const lk = lakeOf(P[k]) || (D[k] && D[k][2]); if (lk) (byLake.get(lk) || byLake.set(lk, []).get(lk)).push(n); });
  const link = (a, b, lake) => { const e = { a, b, pts: [g.pos.get(a), g.pos.get(b)], len: kmOf(g.pos.get(a), g.pos.get(b)), line: -1, lake }; g.E.push(e); g.adj.get(a).push(e); g.adj.get(b).push(e); };
  const loose = (n) => { const es = g.adj.get(n).filter((e) => !e.lake); return es.length === 1 || es.every((e) => e.b === n) || es.every((e) => e.a === n); };
  for (const [lk, ns] of byLake) {
    const own = new Set(ns), seen = new Set(), groups = [];
    for (const n0 of ns) if (!seen.has(n0)) { const q = [n0]; seen.add(n0); for (let k = 0; k < q.length; k++) for (const e of g.adj.get(q[k])) { const o = other(e, q[k]); if (own.has(o) && !seen.has(o)) { seen.add(o); q.push(o); } } groups.push(q); }
    // eine Gruppe zählt nur, wenn ein Ende am See liegt (nicht ein Fluss, der daran vorbeiläuft)
    const G2 = groups.filter((q) => q.some(loose)).sort((a, b) => b.length - a.length);
    if (G2.length < 2) continue;
    const d = (a, b) => kmOf(g.pos.get(a), g.pos.get(b)), pick = (q, c) => q.filter(loose).reduce((a, b) => (d(b, c) < d(a, c) ? b : a));
    if (G2[0].length > 1) for (const q of G2.slice(1)) { const n = q.find(loose), m = G2[0].reduce((a, b) => (d(n, b) < d(n, a) ? b : a)); link(pick(q, m), m, lk); }
    else { const h = `See ${lk.name || f2(lk.rings[0][0])} ${g.hub.size}`, c = G2.map((q) => g.pos.get(q[0])); g.hub.set(h, lk); g.adj.set(h, []); g.pos.set(h, [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length]); for (const q of G2) link(q[0], h, lk); }
  }
  return g;
}

// ---------------------------------------------------------------- Fließrichtung
/** Wasser sucht vom Meer aus rückwärts den billigsten Weg: Länge, dazu bergauf und gegen die gezeichnete Richtung. e.dir = 1 | -1 | 0 */
function orient(g) {
  const { E, adj, pos } = g, nodes = [...adj.keys()], z = new Map(nodes.map((n) => [n, h3(pos.get(n))]));
  for (const e of E) { let top = -Infinity; if (!e.lake) for (const p of e.pts) top = Math.max(top, h3(p)); e.top = Math.max(0, top - Math.max(z.get(e.a), z.get(e.b))); }
  const last = (n) => adj.get(n).every((e) => e.lake || e.b === n), first = (n) => adj.get(n).every((e) => e.lake || e.a === n);
  const free = nodes.filter((n) => !g.hub.has(n) && (adj.get(n).length === 1 || last(n) || first(n))), C = toShore(nodes.map((n) => pos.get(n)), land, 80), coast = new Map(nodes.map((n, i) => [n, C[i]])), isFree = new Set(free);
  const cost = (e, o) => { if (e.lake) return e.len; const up = z.get(other(e, o)) - z.get(o); return e.len + (e.a === o ? 0 : 60 + 0.5 * e.len) + 10 * Math.max(0, up - 25) + 2 * Math.max(0, e.top - 60); };
  const dist = new Map(), down = new Map(), done = new Set(), H = new Heap(), out = new Map();
  const seed = (n, v) => { if (dist.get(n) <= v) return; dist.set(n, v); out.set(n, v); H.push([v, n]); };
  const seen = new Set(), comps = [];
  for (const n0 of nodes) if (!seen.has(n0)) { const list = [n0]; seen.add(n0); for (let k = 0; k < list.length; k++) for (const e of adj.get(list[k])) { const o = other(e, list[k]); if (!seen.has(o)) { seen.add(o); list.push(o); } } comps.push(list); }
  for (const list of comps) {
    let any = false; const cand = [];
    for (const n of list) {
      if (g.hub.has(n)) { cand.push([n, 0, 0]); continue; }
      if (!isFree.has(n) || adj.get(n).some((e) => e.lake)) continue; // am See geht es weiter
      const c = coast.get(n), l = last(n);
      // Liegt ein Nachbar deutlich tiefer, ist das Ende eher eine Quelle.
      const src = Math.max(0, ...adj.get(n).map((e) => z.get(n) - z.get(other(e, n)) - 25));
      if (c && c[0] <= 8) { seed(n, (l ? 0 : 150) + 5 * Math.max(0, z.get(n) - 60) + (src ? (l ? 300 + 2 * src : 1500 + 10 * src) : 0)); any = true; }
      else if (c && l) { seed(n, 100 + 4 * c[0] + 15 * z.get(n) + (src ? 1000 + 10 * src : 0)); any = true; }
      else cand.push([n, 20 * src, l ? 0 : 300]);
    }
    // Ohne Meer: die tiefste Stelle. Mit Meer: Binnenmündungen nur, wenn der Weg zum Meer sehr weit bergauf führte.
    const low = Math.min(...(cand.length ? cand.map((q) => q[0]) : list).map((n) => z.get(n)));
    if (any) { for (const [n, v, f] of cand) if (!f) seed(n, 20000 + v); }
    else if (cand.length) for (const [n, v, f] of cand) seed(n, v + f + 10 * (z.get(n) - low));
    else seed(list.find((n) => z.get(n) === low), 0);
  }
  while (H.size) { const [d, n] = H.pop(); if (done.has(n)) continue; done.add(n); for (const e of adj.get(n)) { const o = other(e, n); if (done.has(o)) continue; const v = d + cost(e, o); if (!(dist.get(o) <= v)) { dist.set(o, v); down.set(o, e); H.push([v, o]); } } }
  for (const e of E) e.dir = down.get(e.a) === e ? 1 : down.get(e.b) === e ? -1 : 0;
  return { z, coast, dist, down, out };
}

const SCHEIDEN = [[15.26, 49.22]]; // Jihlava | Nežárka: genaue Lage der Wasserscheide
/** Stücke in Fließrichtung; Linien über eine Wasserscheide werden am höchsten Punkt geteilt, Wege durch Seen ausgeführt. */
function directed(g, o) {
  const P = [], root = new Map(), rootOf = (n) => { const p = []; while (!root.has(n) && o.down.has(n)) { p.push(n); n = other(o.down.get(n), n); } const r = root.get(n) ?? n; for (const q of p) root.set(q, r); root.set(n, r); return r; };
  const note = [];
  for (const e of g.E) {
    if (e.lake) continue;
    const name = L[e.line].name, back = () => e.pts.slice().reverse();
    if (e.dir) { const n = e.dir > 0 ? e.b : e.a, c = o.coast.get(n); P.push({ pts: e.dir > 0 ? e.pts : back(), name, mouth: !o.down.has(n) && !!c && c[0] <= 8 }); continue; }
    const za = o.z.get(e.a), zb = o.z.get(e.b);
    if (rootOf(e.a) !== rootOf(e.b) && e.top > 20) {
      let k = 0, m = -1; e.pts.forEach((p, i) => { const v = SCHEIDEN.some((q) => kmOf(p, q) < 3) ? 9999 : h3(p); if (v > m) { m = v; k = i; } });
      const j = Math.min(e.pts.length - 2, Math.max(1, k)); note.push(`${name || '?'} ${Math.round(e.len)} km: ${f2(e.pts[0])} (${Math.round(za)} m) | ${f2(e.pts[j])} (${Math.round(m)} m) | ${f2(e.pts[e.pts.length - 1])} (${Math.round(zb)} m)`);
      if (j > 1) P.push({ pts: e.pts.slice(0, j).reverse(), name }); if (j < e.pts.length - 2) P.push({ pts: e.pts.slice(j + 1), name });
    } else { const r = zb - za > 60, c = o.coast.get(r ? e.a : e.b); P.push({ pts: r ? back() : e.pts, name, arm: true, mouth: !!c && c[0] <= 8 }); }
  }
  // Seen: von jedem Zufluss zum Abfluss (bzw. zu der Stelle, an der es weitergeht)
  for (const e of g.E) if (e.lake && e.dir) {
    const from = e.dir > 0 ? e.a : e.b, to = e.dir > 0 ? e.b : e.a;
    if (g.hub.has(from)) continue; // Mitte → Abfluss: steckt schon im Weg der Zuflüsse
    let end = to; if (g.hub.has(to)) { const x = o.down.get(to); if (!x) continue; end = other(x, to); }
    P.push({ pts: lakePath(e.lake, g.pos.get(from), g.pos.get(end)), name: '', lake: true });
  }
  return { P, note, rootOf };
}

const g1 = lakeLinks(riverGraph(L, (l, e) => (e ? 3 : 0.75))), o1 = orient(g1), d1 = directed(g1, o1);
log(`${L.length} Linien, ${g1.E.length} Kanten, umgedreht ${g1.E.filter((e) => e.dir < 0 && !e.lake).length}, Seen verbunden ${g1.hub.size}, geteilt ${d1.note.length}`);
if (process.argv.includes('--teilen')) log(d1.note.join('\n'));
// Zweiter Durchgang: Alle Stücke zeigen jetzt flussabwärts, also dürfen Enden großzügig anschließen, Anfänge nur an Enden
const g2 = riverGraph(d1.P, (l, e) => (l.lake ? 0.2 : !e ? 1.5 : l.mouth ? 0.03 : 3), { startsAtEnds: true });
const ends = [...g2.adj.keys()].filter((n) => g2.adj.get(n).every((e) => e.b === n)), C2 = toShore(ends.map((n) => g2.pos.get(n)), land, 90), mouth = new Map(ends.map((n, i) => [n, C2[i]]));
const net = riverStems(g2, { seed: (n) => { const c = mouth.get(n); return c ? (c[0] <= 8 ? 0 : 4 * c[0]) : 5000; }, extra: (n) => { const c = mouth.get(n); return c && c[0] > 0.05 ? c[1] : null; }, nameOf: (e) => d1.P[e.line].name })
  .filter((r) => r.len >= (r.arm ? 10 : 5)); // Splitter weg
log(`${net.length} Flüsse, ${Math.round(net.reduce((s, r) => s + r.len, 0))} km, im Meer enden ${net.filter((r) => r.end != null && mouth.get(r.end)).length}, im Binnenland ${net.filter((r) => r.end != null && !mouth.get(r.end)).length}`);

// ---------------------------------------------------------------- Ausgabe: Punkte in Schritten von 0,002°, als Differenzen in einer Zeichenkette
const TOL = 0.003, Z = PACK.length / 2;
const num = (v) => { let s = ''; while (v >= Z) { s += PACK[Z + (v % Z)]; v = Math.floor(v / Z); } return s + PACK[v]; }, sig = (v) => num(v >= 0 ? 2 * v : -2 * v - 1);
let out = '', points = 0;
for (const r of net) {
  const q = thin(r.pts, TOL).map((k) => r.pts[k].map((v) => Math.round(v / STEP))).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  if (q.length < 2) continue;
  points += q.length;
  out += num(q.length) + num(2 * Math.round(r.km[0]) + (r.end != null && mouth.get(r.end) ? 1 : 0)); // Strecke bis hierher (Nebenarme), Mündung im Meer
  let x = 0, y = 0;
  for (const p of q) { out += sig(p[0] - x) + sig(p[1] - y); [x, y] = p; }
}
fs.writeFileSync(path.join(here, '../src/core/fluss_daten.js'), `// fluss_daten.js – Flussnetz der Welt für große Karten, gebaut von daten/fluesse_bauen.mjs (nicht von Hand ändern).\n// Quelle: Natural Earth 1:10 Mio. v5.1.2 (gemeinfrei), dazu die Warnow (daten/warnow.json). ${net.length} Flüsse von der Quelle bis zur Mündung, ${points} Punkte; lesen: fluesse.js, unpackRivers.\nexport const FLUESSE = '${out}';\n`);
log(`fluss_daten.js: ${points} Punkte, ${Math.round(out.length / 1024)} KB`);

// ---------------------------------------------------------------- Prüfen
if (process.argv.includes('--netz')) { for (const r of net) { r.sea = r.end != null && !!mouth.get(r.end); if (r.end != null && !r.sea) r.see = (lakeOf(r.pts[r.pts.length - 1]) || (toShore([r.pts[r.pts.length - 1]], lakes, 3)[0] || [])[2] || {}).name; } fs.writeFileSync('/tmp/netz.json', JSON.stringify(net)); }
