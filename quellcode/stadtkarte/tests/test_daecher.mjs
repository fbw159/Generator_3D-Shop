// Dächer an Eckhäusern (Node, ohne Netz): künstliche Häuserblöcke wie in einer Altstadt –
// Eckhäuser, deren Flügel sich an der Ecke kreuzen, dazwischen Häuser mit Sattel-, Walm- und
// Flachdach, jedes mit eigener Trauf- und Firsthöhe. Zusammen weit über 1.500 Dachflächen: bis
// Version 2.1 wurden nur die 1.500 größten Flächen mit ihrer Neigung gebaut und alle übrigen flach
// gedrückt – an Eckhäusern stand dann der Giebel des Nachbarflügels als Dreieck heraus.
//
// Geprüft wird die Höhe des erzeugten Dachs an mehreren Punkten jeder Dachfläche (Mitte und Richtung
// Ecken, nicht direkt an Kanten) gegen die Ebene der Fläche, dazu der Prüfbericht.
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_daecher.mjs
import { setup } from './lib.mjs';
import * as G from '../src/core/geo.js';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry, withDefaults } from '../src/core/model.js';
import { makeReport } from '../src/core/export.js';

const LAT0 = 54.0754494, LON0 = 12.0969399;
const M_LAT = 111320, M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const toLL = (x, y) => [LAT0 + y / M_LAT, LON0 + x / M_LON];
const TOL = 0.05; // mm: erlaubte Abweichung der Dachhöhe
const MARGIN = 0.1; // mm: Abstand der Prüfpunkte von den Kanten der Fläche
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };

// ---- Häuser: Flügel (Rechtecke in m) mit Dachebenen; das Dach eines Flügels ist das Minimum seiner Ebenen
let seed = 20261215;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (a, b) => a + (b - a) * rnd();

function wing(x0, y0, x1, y1, dir, he, hr, kind) {
  const P = (a, b, c) => ({ a, b, c });
  if (kind === 'flach') return { x0, y0, x1, y1, planes: [P(0, 0, he)] };
  const planes = [];
  if (dir === 'x') {
    const s = (hr - he) / ((y1 - y0) / 2);
    planes.push(P(0, s, he - s * y0), P(0, -s, he + s * y1));
    if (kind === 'walm') planes.push(P(s, 0, he - s * x0), P(-s, 0, he + s * x1));
  } else {
    const s = (hr - he) / ((x1 - x0) / 2);
    planes.push(P(s, 0, he - s * x0), P(-s, 0, he + s * x1));
    if (kind === 'walm') planes.push(P(0, s, he - s * y0), P(0, -s, he + s * y1));
  }
  return { x0, y0, x1, y1, planes };
}

const zOf = (p, x, y) => p.a * x + p.b * y + p.c;
const keyOf = (p) => `${p.a.toFixed(6)},${p.b.toFixed(6)},${p.c.toFixed(4)}`;
const area = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// konvexes Vieleck auf die Seite schneiden, auf der Ebene p nicht unter Ebene q liegt
function clip(poly, p, q) {
  const f = (v) => zOf(p, v[0], v[1]) - zOf(q, v[0], v[1]);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}

// sichtbare Dachflächen eines Hauses: je Zelle (zwischen den Flügelkanten) und je Kombination der
// Ebenen, die in den Flügeln gerade unten liegen, gewinnt die höchste – alles konvexe Stücke
function housePieces(wings) {
  const X = [...new Set(wings.flatMap((w) => [w.x0, w.x1]))].sort((a, b) => a - b);
  const Y = [...new Set(wings.flatMap((w) => [w.y0, w.y1]))].sort((a, b) => a - b);
  const pieces = [];
  for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
    const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
    const cover = wings.filter((w) => cx > w.x0 && cx < w.x1 && cy > w.y0 && cy < w.y1);
    if (!cover.length) continue;
    const cell = [[X[i], Y[j]], [X[i + 1], Y[j]], [X[i + 1], Y[j + 1]], [X[i], Y[j + 1]]];
    let combos = [[]];
    for (const w of cover) combos = combos.flatMap((c) => w.planes.map((p) => [...c, { p, w }]));
    for (const combo of combos) {
      let reg = cell;
      for (const { p, w } of combo) for (const q of w.planes) if (q !== p && reg.length >= 3) reg = clip(reg, q, p);
      if (reg.length < 3) continue;
      combo.forEach(({ p }, ci) => {
        let pc = reg;
        combo.forEach(({ p: q }, cj) => {
          if (cj === ci || pc.length < 3) return;
          if (keyOf(q) === keyOf(p)) { if (cj < ci) pc = []; return; } // gleiche Ebene nur einmal
          pc = clip(pc, p, q);
        });
        if (pc.length >= 3 && Math.abs(area(pc)) > 1e-3) pieces.push({ poly: pc, pl: p });
      });
    }
  }
  return pieces;
}

// Stücke derselben Ebene zu Dachflächen vereinigen (wie die amtlichen Daten: eine Fläche je Ebene);
// jedes Stück gehört zu der zusammenhängenden Fläche, in der seine Mitte liegt
const inRing = (p, r) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
};
const centroid = (poly) => [poly.reduce((s, v) => s + v[0], 0) / poly.length, poly.reduce((s, v) => s + v[1], 0) / poly.length];
function mergeFaces(pieces) {
  const byKey = new Map();
  for (const pc of pieces) {
    const k = keyOf(pc.pl);
    if (!byKey.has(k)) byKey.set(k, { pl: pc.pl, rings: [], pieces: [] });
    const e = byKey.get(k);
    e.rings.push(area(pc.poly) > 0 ? pc.poly : pc.poly.slice().reverse());
    e.pieces.push(pc);
  }
  const faces = [];
  for (const e of byKey.values()) {
    const cs = G.poly2(e.rings, 'Positive');
    const comps = [];
    for (const comp of cs.decompose()) {
      const rings = comp.toPolygons().map((r) => r.map((v) => [v[0], v[1]]));
      comp.delete();
      if (!rings.length) continue;
      rings.sort((a, b) => area(b) - area(a)); // äußerer Umriss zuerst, dann Löcher
      comps.push({ pl: e.pl, rings, pieces: [] });
    }
    for (const pc of e.pieces) {
      const c = centroid(pc.poly);
      const f = comps.find((cf) => inRing(c, cf.rings[0]) && !cf.rings.slice(1).some((h) => inRing(c, h)));
      if (f) f.pieces.push(pc);
    }
    for (const f of comps) faces.push(f);
  }
  return faces;
}

// ---- Häuserblöcke ----
const N = 8, PITCH = 74;
const houses = [];
for (let bi = 0; bi < N; bi++) for (let bj = 0; bj < N; bj++) {
  const S = pick(52, 62), D = pick(10, 14);
  const x0 = (bi - (N - 1) / 2) * PITCH - S / 2, y0 = (bj - (N - 1) / 2) * PITCH - S / 2, x1 = x0 + S, y1 = y0 + S;
  const height = (corner) => {
    const he = pick(6, 13) + (corner ? pick(0, 4) : 0);
    return [he, he + (D / 2) * Math.tan((pick(28, 52) * Math.PI) / 180)];
  };
  // vier Eckhäuser (L-förmig, Firste über Eck), die Längen der Schenkel je Ecke verschieden
  const arms = [pick(14, 20), pick(14, 20), pick(14, 20), pick(14, 20)]; // Süd/Nord-Schenkel
  const armsY = [pick(14, 20), pick(14, 20), pick(14, 20), pick(14, 20)]; // West/Ost-Schenkel
  const corners = [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]];
  corners.forEach(([cx, cy, sx, sy], k) => {
    const [he, hr] = height(true);
    const kind = rnd() < 0.08 ? 'flach' : 'sattel';
    const ax = arms[k], ay = armsY[k];
    const wx = wing(Math.min(cx, cx + sx * ax), Math.min(cy, cy + sy * D), Math.max(cx, cx + sx * ax), Math.max(cy, cy + sy * D), 'x', he, hr, kind);
    const wy = wing(Math.min(cx, cx + sx * D), Math.min(cy, cy + sy * ay), Math.max(cx, cx + sx * D), Math.max(cy, cy + sy * ay), 'y', he, hr, kind);
    houses.push({ wings: [wx, wy], corner: true });
  });
  // Häuser zwischen den Ecken: ein bis drei je Seite
  const side = (a0, a1, mk) => {
    const n = 1 + Math.floor(rnd() * 3), cuts = [a0];
    for (let k = 1; k < n; k++) cuts.push(a0 + ((a1 - a0) * k) / n + pick(-2, 2));
    cuts.push(a1);
    for (let k = 0; k < n; k++) {
      const [he, hr] = height(false);
      const len = cuts[k + 1] - cuts[k], r = rnd();
      const kind = r < 0.12 ? 'flach' : r < 0.4 && len >= D ? 'walm' : 'sattel';
      houses.push({ wings: [mk(cuts[k], cuts[k + 1], he, hr, kind)], corner: false });
    }
  };
  side(x0 + arms[0], x1 - arms[1], (a, b, he, hr, kd) => wing(a, y0, b, y0 + D, 'x', he, hr, kd));
  side(x0 + arms[3], x1 - arms[2], (a, b, he, hr, kd) => wing(a, y1 - D, b, y1, 'x', he, hr, kd));
  side(y0 + armsY[0], y1 - armsY[3], (a, b, he, hr, kd) => wing(x0, a, x0 + D, b, 'y', he, hr, kd));
  side(y0 + armsY[1], y1 - armsY[2], (a, b, he, hr, kd) => wing(x1 - D, a, x1, b, 'y', he, hr, kd));
}

await setup();
const buildings = [];
let nFaces = 0;
houses.forEach((h, hi) => {
  h.faces = mergeFaces(housePieces(h.wings));
  nFaces += h.faces.length;
  buildings.push({
    id: `TEST${String(hi).padStart(4, '0')}`, base: 0,
    faces: h.faces.map((f) => f.rings.map((r) => r.flatMap(([x, y]) => [...toLL(x, y), zOf(f.pl, x, y)]))),
  });
});
G.freeAll();
const corners = houses.filter((h) => h.corner).length;
console.log(`Dächer an Eckhäusern: ${houses.length} Häuser (${corners} Eckhäuser), ${nFaces} Dachflächen`);

// ---- Modell ----
const PARAMS = { name: 'Dachtest', center: { lat: LAT0, lon: LON0 }, groundWidth: 860, shape: 'square', text: { top: 'DACHTEST', bottom: 'Eckhäuser' }, terrain: { enabled: false } };
const lod2 = { sources: ['test'], label: 'Testgebäude', credits: ['Testdaten'], buildings, stats: {} };
const t0 = Date.now();
const res = buildModel(parseOverpass({ elements: [] }), PARAMS, () => {}, { lod2 });
const ms = Date.now() - t0;
const rep = makeReport(res);
const m = res.meta;
console.log(`     ${ms} ms, Maßstab 1:${m.ratio}, ${m.counts.lod2} LoD2-Gebäude, ${m.lod2.faces} Dachflächen im Modell`);
ok(rep.issues.length === 0, `Prüfbericht ohne Fehler ${rep.issues.join('; ')}`);
ok(m.counts.lod2 === houses.length, `alle ${houses.length} Häuser als amtliche Gebäude`);
ok(m.lod2.faces > 1500, `mehr als 1.500 Dachflächen (${m.lod2.faces})`);

// ---- Höhen prüfen ----
const plan = planGeometry(withDefaults(PARAMS));
const Lr = withDefaults(PARAMS).layers;
const S0 = Math.round((Lr.base + Lr.land) * 5) / 5;
const vz = plan.scale * Lr.bldScale;
const toMM = (x, y) => plan.proj.toMM(...toLL(x, y));
const asm = res.assembled.find((a) => a.key === 'buildings');
const { positions: P, indices: I } = G.meshArrays(asm.mesh);
const oz = (asm.offset && asm.offset[2]) || 0;
const CELL = 2, grid = new Map();
for (let t = 0; t < I.length; t += 3) {
  const xs = [P[I[t] * 3], P[I[t + 1] * 3], P[I[t + 2] * 3]], ys = [P[I[t] * 3 + 1], P[I[t + 1] * 3 + 1], P[I[t + 2] * 3 + 1]];
  for (let gx = Math.floor(Math.min(...xs) / CELL); gx <= Math.floor(Math.max(...xs) / CELL); gx++)
    for (let gy = Math.floor(Math.min(...ys) / CELL); gy <= Math.floor(Math.max(...ys) / CELL); gy++) {
      const k = `${gx},${gy}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t);
    }
}
function topAt(x, y) {
  let best = -Infinity;
  for (const t of grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) || []) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const d = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((P[b + 1] - P[c + 1]) * (x - P[c]) + (P[c] - P[b]) * (y - P[c + 1])) / d;
    const l2 = ((P[c + 1] - P[a + 1]) * (x - P[c]) + (P[a] - P[c]) * (y - P[c + 1])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    best = Math.max(best, l1 * P[a + 2] + l2 * P[b + 2] + l3 * P[c + 2] + oz);
  }
  return best;
}
const segDist = (p, a, b) => {
  const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
};
let samples = 0, bad = 0, missing = 0, maxErr = 0;
const badHouses = new Set(), badCorner = new Set();
houses.forEach((h, hi) => {
  const top = Math.max(...h.faces.flatMap((f) => f.rings[0].map(([x, y]) => zOf(f.pl, x, y))));
  let k = vz, lift = 0;
  if (top * k > Lr.bldMax) k = Lr.bldMax / top;
  if (top * k < Lr.bldMin) lift = Lr.bldMin - top * k;
  for (const f of h.faces) {
    const ringsMM = f.rings.map((r) => r.map(([x, y]) => toMM(x, y)));
    for (const pc of f.pieces) {
      const c = centroid(pc.poly);
      for (const q of [c, ...pc.poly.map((v) => [c[0] + 0.7 * (v[0] - c[0]), c[1] + 0.7 * (v[1] - c[1])])]) {
        const qm = toMM(q[0], q[1]);
        let dmin = Infinity;
        for (const r of ringsMM) for (let i = 0; i < r.length; i++) dmin = Math.min(dmin, segDist(qm, r[i], r[(i + 1) % r.length]));
        if (dmin < MARGIN) continue;
        samples++;
        const want = S0 + lift + zOf(f.pl, q[0], q[1]) * k, got = topAt(qm[0], qm[1]);
        if (!(got > S0 + 0.05)) { missing++; badHouses.add(hi); continue; }
        const err = Math.abs(got - want);
        maxErr = Math.max(maxErr, err);
        if (err > TOL) { bad++; badHouses.add(hi); if (h.corner) badCorner.add(hi); }
      }
    }
  }
});
console.log(`     ${samples} Prüfpunkte, größte Abweichung ${maxErr.toFixed(3)} mm`);
ok(samples > 3 * nFaces, `genug Prüfpunkte (${samples})`);
ok(missing === 0, `kein Dach fehlt (${missing} Punkte ohne Gebäude)`);
ok(bad === 0, `alle Dachflächen mit ihrer Neigung: ${bad} Punkte weiter als ${TOL} mm daneben, in ${badHouses.size} Häusern (${badCorner.size} Eckhäuser)`);
G.freeAll();

console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nalle Dach-Prüfungen in Ordnung');
process.exit(fails ? 1 : 0);
