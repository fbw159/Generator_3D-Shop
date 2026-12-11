// lod2.js – Gebäude aus amtlichen 3D-Gebäudemodellen (LoD2) als genaue Körper.
//
// LoD2 beschreibt jedes Gebäude mit seinen echten Dachflächen (eben, mit gemessenen Trauf- und
// Firsthöhen). Statt Höhe und Dachform zu schätzen, wird jede Dachfläche zu einem Prisma, das
// oben von der Ebene der Dachfläche abgeschnitten wird. Die Vereinigung aller Prismen ergibt das
// Gebäude mit glatten Dachflächen, Graten, Kehlen und Anbauten unterschiedlicher Höhe.
// (Erprobt im Experiment „Campus AUF Rostock“, Dezember 2026; Bäume aus dem Laserscan sind
// vorerst nicht dabei.)
//
// Eingabe (aus laserdata.js, gleich für alle Quellen):
//   { source, label, credit, buildings: [{ id, base, faces: [[ring, loch, …], …] }] }
//   ring = [lat, lon, h, lat, lon, h, …] (Höhe h in m, gleicher Bezug wie base = Bodenhöhe des
//   Gebäudes). Der erste Ring einer Dachfläche ist der Umriss, weitere sind Löcher.
import * as G from './geo.js';

const EPS = 0.015; // mm: Dachflächen minimal überlappen lassen, damit keine Ritzen entstehen

function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function orient(r, ccw) {
  return (signedArea(r) > 0) === ccw ? r : r.slice().reverse();
}

/** Ebene z = a·x + b·y + c durch Punkte [x, y, z] (kleinste Quadrate, zentriert). */
function fitPlane(pts) {
  const n = pts.length;
  let mx = 0, my = 0, mz = 0;
  for (const p of pts) { mx += p[0]; my += p[1]; mz += p[2]; }
  mx /= n; my /= n; mz /= n;
  let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0;
  for (const p of pts) {
    const x = p[0] - mx, y = p[1] - my, z = p[2] - mz;
    sxx += x * x; sxy += x * y; syy += y * y; sxz += x * z; syz += y * z;
  }
  const det = sxx * syy - sxy * sxy;
  if (Math.abs(det) < 1e-12) return null;
  const a = (sxz * syy - syz * sxy) / det;
  const b = (syz * sxx - sxz * sxy) / det;
  let res = 0;
  for (const p of pts) res = Math.max(res, Math.abs(a * (p[0] - mx) + b * (p[1] - my) - (p[2] - mz)));
  return { a, b, c: mz - a * mx - b * my, res };
}

/**
 * Gebäude in Kartenkoordinaten (mm) umrechnen. Ergebnis je Gebäude:
 *   { id, ground (m), faces: [{ rings: [[x,y]…], pts3: [[x,y,zRel]…] }], top (m über Boden), eave (m), bb }
 */
export function prepareLod2(data, proj) {
  const out = [];
  for (const b of data.buildings || []) {
    const g = Number.isFinite(b.base) ? b.base : 0;
    const faces = [];
    let top = 0, eaveMin = Infinity;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of b.faces || []) {
      const rings = [], pts3 = [];
      f.forEach((r, ri) => {
        const rr = [];
        for (let k = 0; k + 2 < r.length; k += 3) {
          const [x, y] = proj.toMM(r[k], r[k + 1]);
          const z = r[k + 2] - g;
          if (ri === 0) pts3.push([x, y, z]);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          rr.push([x, y]);
        }
        if (rr.length >= 3) rings.push(rr);
      });
      if (!rings.length || pts3.length < 3) continue;
      for (const q of pts3) { top = Math.max(top, q[2]); eaveMin = Math.min(eaveMin, q[2]); }
      faces.push({ rings, pts3, roofType: null });
    }
    if (!faces.length) continue;
    out.push({ id: b.id, ground: g, faces, top, eave: eaveMin, bb: [x0, y0, x1, y1] });
  }
  return out;
}

/**
 * Gebäudekörper. ctx: { scale (mm/m), layers (bldScale, bldMin, bldMax), MA, M, minF, S0,
 *   bands: [{ t, cs }], baseLevel(ringsMM) -> Geländestufe in Schichten (0 ohne Gelände) }.
 * Ergebnis: { all: CrossSection (Grundrisse), mesh: Manifold (Schichteinheiten), ranges, zTop (mm), stats }
 */
export function buildLod2(list, ctx) {
  const W = G.wasm();
  const { scale, layers: Lr, MA, M, minF, S0, bands } = ctx;
  const vz = scale * Lr.bldScale; // mm Modellhöhe je m
  const stats = { buildings: 0, faces: 0, facesSkipped: 0, roofTypes: {}, maxTopM: 0, scaledDown: 0, raisedSmall: 0, maxPlaneRes: 0, outside: 0 };
  const box = G.bounds2(MA);
  const prisms = [];
  const foot = [];
  let zMax = S0;
  const zLow = (S0 - 0.6) / G.ZU;
  for (const b of list) {
    if (b.bb[2] < box[0] || b.bb[0] > box[2] || b.bb[3] < box[1] || b.bb[1] > box[3]) { stats.outside++; continue; }
    stats.buildings++;
    for (const f of b.faces) stats.roofTypes[f.roofType || '?'] = (stats.roofTypes[f.roofType || '?'] || 0) + 1;
    stats.maxTopM = Math.max(stats.maxTopM, b.top);
    // Höhenmaßstab je Gebäude: gemessene Form beibehalten, nur ganz hohe bzw. winzige anpassen
    let k = vz;
    if (b.top * k > Lr.bldMax) { k = Lr.bldMax / b.top; stats.scaledDown++; }
    let lift = 0;
    if (b.top * k < Lr.bldMin) { lift = Lr.bldMin - b.top * k; stats.raisedSmall++; }
    const kb = ctx.baseLevel ? ctx.baseLevel(b.faces.map((f) => f.rings[0])) : 0;
    const zb = S0 + kb * G.LAYER + lift; // Bodenhöhe des Gebäudes im Modell (mm)
    for (const f of b.faces) {
      const outer = f.rings[0];
      if (outer.length < 3 || Math.abs(signedArea(outer)) < 0.004) { stats.facesSkipped++; continue; }
      const pl = fitPlane(f.pts3.map(([x, y, z]) => [x, y, zb + z * k]));
      if (!pl) { stats.facesSkipped++; continue; }
      // senkrechte oder fast senkrechte „Dachflächen“ (Projektion ohne Fläche) überspringen
      if (Math.hypot(pl.a, pl.b) > 25) { stats.facesSkipped++; continue; }
      stats.maxPlaneRes = Math.max(stats.maxPlaneRes, pl.res);
      const cs0 = G.poly2([orient(outer, true), ...f.rings.slice(1).map((r) => orient(r, false))], 'NonZero');
      if (cs0.isEmpty()) { stats.facesSkipped++; continue; }
      const cs = G.offset2(cs0, EPS, 'Miter');
      foot.push(cs);
      let zf = -Infinity;
      for (const q of outer) zf = Math.max(zf, pl.a * q[0] + pl.b * q[1] + pl.c);
      const zTopU = (zf + 1.0) / G.ZU;
      zMax = Math.max(zMax, zf);
      const pr = G.track(G.track(cs.extrude(zTopU - zLow)).translate([0, 0, zLow]));
      // behalten: z ≤ a·x + b·y + c (in Schichteinheiten)
      const A = pl.a / G.ZU, B = pl.b / G.ZU, C = pl.c / G.ZU;
      const L = Math.hypot(A, B, 1);
      prisms.push(G.track(pr.trimByPlane([A / L, B / L, -1 / L], -C / L)));
      stats.faces++;
    }
  }
  if (!prisms.length) return { all: G.empty2(), mesh: G.empty3(), ranges: [], zTop: S0, stats };
  // Grundrisse: vereinigt, auf die Karte beschnitten, nicht druckbare Reste entfernt
  let all = G.inter2(G.union2(foot), MA);
  if (M && !M.isEmpty()) all = G.diff2(all, M);
  all = G.clean2(G.opened(all, minF, 12, 'Miter'), 0.3);
  // Körper: Vereinigung aller Prismen, unten je Geländestufe auf das Land gestellt
  const u = G.track(W.Manifold.union(prisms));
  const zTopAll = (zMax + 1.2) / G.ZU;
  const clips = [], ranges = [];
  for (const bd of bands) {
    const piece = G.clean2(G.inter2(all, bd.cs), 0.05);
    if (piece.isEmpty()) continue;
    const z0 = (S0 + bd.t) / G.ZU;
    clips.push(G.track(G.track(piece.extrude(zTopAll - z0)).translate([0, 0, z0])));
    ranges.push([S0 + bd.t, Math.round(zMax * 100) / 100]);
  }
  const clip = G.compose3(clips);
  // Netz entschlacken: Punkte, die weniger als 2 µm von einer Kante abweichen, fallen weg. Sonst
  // entstehen beim Runden auf 0,01 µm im Export Dreiecke ohne Fläche.
  const mesh = smooth3(G.clean3(G.inter3(u, clip), 0.05));
  return { all, mesh, ranges, zTop: Math.round(zMax * 100) / 100, stats };
}

function smooth3(m, tol = 0.002) {
  return m.isEmpty() ? m : G.track(m.simplify(tol));
}

/**
 * Oberflächenhöhe über Boden in einem Grundriss (Ring in Kartenkoordinaten, mm) aus dem Laserscan:
 * Abtastung im 1-m-Raster, Randstreifen von inset_m ausgelassen (Wände, überhängende Bäume).
 * Rückgabe { p50, p90, n } in m oder null.
 */
export function footprintHeights(ring, proj, sample, scale, insetM = 0.8) {
  const st = scale; // mm je m: Abtastung etwa alle 1 m
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const inset = insetM * scale;
  const vals = [];
  for (let y = y0 + st / 2; y < y1; y += st) {
    for (let x = x0 + st / 2; x < x1; x += st) {
      let inside = false, dmin = Infinity;
      for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        const dx = xj - xi, dy = yj - yi, L2 = dx * dx + dy * dy;
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / L2)) : 0;
        dmin = Math.min(dmin, Math.hypot(x - (xi + t * dx), y - (yi + t * dy)));
      }
      if (!inside || dmin < inset) continue;
      const [lat, lon] = proj.toLatLon(x, y);
      const v = sample(lat, lon);
      if (Number.isFinite(v)) vals.push(v);
    }
  }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  const q = (f) => vals[Math.min(vals.length - 1, Math.floor(f * vals.length))];
  return { p50: q(0.5), p90: q(0.9), n: vals.length };
}
