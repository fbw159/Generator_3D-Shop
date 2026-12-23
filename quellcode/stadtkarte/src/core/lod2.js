// lod2.js – Gebäude aus amtlichen 3D-Gebäudemodellen (LoD2) als genaue Körper.
//
// LoD2 beschreibt jedes Gebäude mit seinen echten Dachflächen (eben, mit gemessenen Trauf- und
// Firsthöhen). Statt Höhe und Dachform zu schätzen, bekommt jede Dachfläche ihre genaue Ebene:
// Der Grundriss der Fläche wird hochgezogen und oben von ihrer Ebene abgeschnitten. Zusammen
// ergeben sich Gebäude mit glatten Dachflächen, Graten, Kehlen und Anbauten unterschiedlicher Höhe.
// (Erprobt im Experiment „Campus AUF Rostock“, Dezember 2026; Bäume aus dem Laserscan sind
// vorerst nicht dabei.)
//
// Seit 2.2 (15.12.2026) behalten alle sichtbaren Dachflächen ihre Ebene. Vorher bekamen nur die
// 1.500 größten Flächen eine genaue Ebene, die übrigen wurden flach auf ihrer mittleren Höhe
// zusammengefasst – in dichten Altbauvierteln war das schon bei 1 km Kartenbreite die Mehrheit.
// Besonders an Eckhäusern (viele kleine Flächen) lagen Teile des Daches dann zu tief, und die
// Giebelwand des Nachbarflügels stand als Dreieck heraus. Nur Dachteile, die schmaler als die
// kleinste druckbare Breite sind und ganz in einem größeren Dach liegen (Kamine, Dachfenster,
// kleine Gauben), gehen in diesem Dach auf – drucken ließen sie sich ohnehin nicht.
//
// Eingabe (aus laserdata.js, gleich für alle Quellen):
//   { source, label, credit, buildings: [{ id, base, faces: [[ring, loch, …], …] }] }
//   ring = [lat, lon, h, lat, lon, h, …] (Höhe h in m, gleicher Bezug wie base = Bodenhöhe des
//   Gebäudes). Der erste Ring einer Dachfläche ist der Umriss, weitere sind Löcher.
import * as G from './geo.js';
import { heightRule, heightScale, toMM } from './hoehe.js';

const EPS = 0.015; // mm: Dachflächen minimal überlappen lassen, damit keine Ritzen entstehen
// Fast ebene Flächen (Höhenunterschied im Modell unter FLAT_TOL mm) werden waagerecht auf ihrer
// mittleren Höhe gebaut – das weicht höchstens FLAT_TOL/2 ab, weniger als eine Druckschicht.
const FLAT_TOL = 0.15;
const GROUP_TOL = 0.02; // mm: Spielraum beim Zusammenfassen von Flächen zu einem Körper (buildLod2)
const IN_TOL = 0.02; // mm: Spielraum für „liegt ganz im Umriss“ (encloses)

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
 *   bands: [{ t, cs }], baseLevel(ringsMM) -> Geländestufe in Schichten (0 ohne Gelände),
 *   rule: Höhenregel (hoehe.js; fehlt sie, gilt layers.bldMax für alle) }.
 * Je Gebäude möglich (wahrzeichen.js): up = eigener Höhenmaßstab aus hoehe.js (Wahrzeichen, Kirchen – für alle Teile derselbe).
 * Ergebnis: { all: CrossSection (Grundrisse), mesh: Manifold (Schichteinheiten), ranges, zTop (mm), stats }
 *
 * Jede Dachfläche behält ihre Ebene. Statt jede Fläche einzeln als Prisma zu bauen und alle Prismen
 * zu vereinigen (etwa 1–3 ms je Prisma – bei Zehntausenden Flächen zu langsam), werden die Flächen
 * eines Gebäudes zu Gruppen zusammengefasst, deren Dach die untere Hülle ihrer Ebenen ist
 * (Satteldach, Walmdach, Mansarddach, flaches Dach mit Rand …). Für eine solche Gruppe ergibt EIN
 * hochgezogener Grundriss, nacheinander von allen ihren Ebenen abgeschnitten, genau dieselbe Form
 * wie die vereinigten Prismen – Schnitte mit Ebenen sind viel billiger als Vereinigungen. Kehlen,
 * Anbauten anderer Höhe und Türme werden eigene Gruppen; vereinigt wird nur noch je Gebäude und
 * zum Schluss alle Gebäude.
 */
export function buildLod2(list, ctx) {
  const W = G.wasm();
  const { scale, layers: Lr, MA, M, minF, S0, bands } = ctx;
  const vz = scale * Lr.bldScale; // mm Modellhöhe je m
  const rule = ctx.rule || heightRule(Lr, false);
  const stats = { buildings: 0, faces: 0, facesSkipped: 0, facesLow: 0, flatFaces: 0, groups: 0, smallParts: 0, roofTypes: {}, maxTopM: 0, scaledDown: 0, raisedSmall: 0, maxPlaneRes: 0, outside: 0 };
  const box = G.bounds2(MA);
  const items = [];
  const foot = [];
  let zMax = S0;
  const zLow = (S0 - 0.6) / G.ZU;
  for (const b of list) {
    if (b.bb[2] < box[0] || b.bb[0] > box[2] || b.bb[3] < box[1] || b.bb[1] > box[3]) { stats.outside++; continue; }
    stats.buildings++;
    for (const f of b.faces) stats.roofTypes[f.roofType || '?'] = (stats.roofTypes[f.roofType || '?'] || 0) + 1;
    stats.maxTopM = Math.max(stats.maxTopM, b.top);
    // Höhenmaßstab je Gebäude: gemessene Form beibehalten, nur ganz hohe bzw. winzige anpassen
    const k = b.up || heightScale(rule, b.top, vz, false), up = toMM(k);
    if (typeof k === 'function' || k < vz) stats.scaledDown++;
    let lift = 0;
    if (up(b.top) < Lr.bldMin) { lift = Lr.bldMin - up(b.top); stats.raisedSmall++; }
    const kb = ctx.baseLevel ? ctx.baseLevel(b.faces.map((f) => f.rings[0])) : 0;
    const zb = S0 + kb * G.LAYER + lift; // Bodenhöhe des Gebäudes im Modell (mm)
    for (const f of b.faces) {
      const outer = f.rings[0];
      const area = outer.length >= 3 ? Math.abs(signedArea(outer)) : 0;
      if (area < 0.004) { stats.facesSkipped++; continue; }
      let pl = fitPlane(f.pts3.map(([x, y, z]) => [x, y, zb + up(z)]));
      if (!pl) { stats.facesSkipped++; continue; }
      // senkrechte oder fast senkrechte „Dachflächen“ (Projektion ohne Fläche) überspringen
      if (Math.hypot(pl.a, pl.b) > 25) { stats.facesSkipped++; continue; }
      stats.maxPlaneRes = Math.max(stats.maxPlaneRes, pl.res);
      let zf = -Infinity, zn = Infinity, zs = 0;
      for (const q of outer) { const z = pl.a * q[0] + pl.b * q[1] + pl.c; zf = Math.max(zf, z); zn = Math.min(zn, z); zs += z; }
      const zm = zs / outer.length;
      const rings = [orient(outer, true), ...f.rings.slice(1).map((r) => orient(r, false))];
      for (const r of rings) foot.push(r);
      // „Dächer“ fast am Boden (Tiefgaragen, Terrassen; oberste Ecke weniger als eine Schicht über dem
      // Gelände) druckt der Slicer ohnehin nicht: kein Körper, der Grundriss zählt aber weiter als bebaut
      // (keine Straße darüber, kein OSM-Gebäude an derselben Stelle) – wie bisher
      if (zf - (zb - lift) < G.LAYER) { stats.facesLow++; continue; }
      // fast eben: waagerecht auf mittlerer Höhe (druckt gleich, fasst sich leichter zusammen)
      const flat = zf - zn < FLAT_TOL;
      if (flat) { pl = { a: 0, b: 0, c: zm, res: pl.res }; zf = zm; zn = zm; stats.flatFaces++; }
      zMax = Math.max(zMax, zf);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of outer) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
      items.push({ rings, pl, zf, zm, rise: zf - zn, flat, area, bi: stats.buildings, bb: [x0, y0, x1, y1] });
      stats.faces++;
    }
  }
  if (!items.length) return { all: G.empty2(), mesh: G.empty3(), ranges: [], zTop: S0, stats };

  // ---- Gruppen je Gebäude ----
  // Dachteile schmaler als die kleinste druckbare Breite (minF), die ganz im Umriss eines größeren
  // Dachteils desselben Gebäudes liegen (Kamine, Dachfenster, kleine Gauben): ihr Grundriss kommt
  // zum größeren Teil und bekommt dessen Dachfläche. Als eigene Körper wären es nur Nadeln, die der
  // Drucker nicht abbilden kann – und bei sehr genauen Daten (Schweiz, Niederlande) der größte Teil
  // der Rechenzeit.
  const tiny = minF || 0.5;
  const byB = new Map();
  for (const it of items) { let l = byB.get(it.bi); if (!l) byB.set(it.bi, (l = [])); l.push(it); }
  const perB = [];
  for (const l of byB.values()) {
    const big = [], small = [];
    for (const g of roofGroups(l)) (Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) < tiny ? small : big).push(g);
    for (const g of small) {
      const host = big.find((h) => encloses(h, g));
      if (!host) { big.push(g); continue; }
      for (const it of g.items) (host.fill || (host.fill = [])).push(it.rings[0]);
      stats.smallParts += g.items.length;
    }
    perB.push(big);
  }
  // ---- Körper: je Gruppe Grundriss hochziehen, mit allen Ebenen der Gruppe abschneiden; je Gebäude
  // gleich vereinigen ----
  // Manifold rechnet Vereinigungen sonst erst ganz am Ende in einem einzigen großen Baum – das ist bei
  // vielen Gruppen deutlich langsamer (künstliche Altstadt mit 29.000 Dachflächen: 52 statt 36 s).
  // Zwischenstände gleich wieder freigeben (Speicher: bei 2 km Kartenbreite sonst über 2 GB – zu viel
  // fürs Handy).
  const solids = [];
  for (const gs of perB) {
    const l = [];
    for (const g of gs) {
      const m = groupSolid(g, zLow);
      if (!m) continue;
      stats.groups++;
      l.push(m);
    }
    if (l.length === 1) solids.push(l[0]);
    else if (l.length > 1) {
      const u = G.track(W.Manifold.union(l));
      u.numTri(); // jetzt rechnen (siehe oben)
      G.free(...l);
      solids.push(u);
    }
  }
  // Grundrisse: vereinigt, auf die Karte beschnitten, nicht druckbare Reste entfernt
  let all = G.inter2(G.offset2(G.poly2(foot, 'NonZero'), EPS, 'Miter'), MA);
  if (M && !M.isEmpty()) all = G.diff2(all, M);
  all = G.clean2(G.opened(all, minF, 12, 'Miter'), 0.3);
  // Körper: Vereinigung aller Gebäude, unten je Geländestufe auf das Land gestellt
  const u = G.track(W.Manifold.union(solids));
  G.free(...solids);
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
  const cut = G.inter3(u, clip);
  const cleaned = G.clean3(cut, 0.05);
  const mesh = smooth3(cleaned);
  G.freeExcept([mesh], u, clip, ...clips, cut, cleaned);
  return { all, mesh, ranges, zTop: Math.round(zMax * 100) / 100, stats };
}

/**
 * Flächen eines Gebäudes zu Gruppen zusammenfassen, deren Dach die untere Hülle ihrer Ebenen ist.
 * Bedingung je Paar (i, j): Ebene i liegt an allen Ecken von Fläche j nicht unter Ebene j und
 * umgekehrt. Da der Abstand zweier Ebenen linear ist, gilt das dann auf der ganzen Fläche – das
 * Abschneiden mit Ebene i nimmt Fläche j also nichts weg (bis auf GROUP_TOL). Große Flächen zuerst.
 * Ergebnis: [{ items, bi, area, rise, flat, bb }]
 */
export function roofGroups(list) {
  const zAt = (pl, q) => pl.a * q[0] + pl.b * q[1] + pl.c;
  const over = (pl, it) => {
    for (const r of it.rings) for (const q of r) if (zAt(pl, q) < zAt(it.pl, q) - GROUP_TOL) return false;
    return true;
  };
  const groups = [];
  for (const it of list.slice().sort((x, y) => y.area - x.area)) {
    let g = null;
    for (const gr of groups) {
      // flache Flächen nur zu Gruppen gleicher Höhe (sonst schneidet die tiefere die höhere ab)
      if (gr.items.every((h) => over(it.pl, h) && over(h.pl, it))) { g = gr; break; }
    }
    if (!g) groups.push((g = { items: [], bi: it.bi, area: 0, rise: 0, flat: true, bb: [Infinity, Infinity, -Infinity, -Infinity] }));
    g.items.push(it);
    g.area += it.area;
    g.rise = Math.max(g.rise, it.rise);
    g.flat = g.flat && it.flat;
    g.bb = [Math.min(g.bb[0], it.bb[0]), Math.min(g.bb[1], it.bb[1]), Math.max(g.bb[2], it.bb[2]), Math.max(g.bb[3], it.bb[3])];
  }
  return groups;
}

/** Körper einer Gruppe: Grundriss (um EPS vergrößert) hochziehen und mit jeder Ebene abschneiden. */
function groupSolid(g, zLow) {
  const rings = [];
  let zTop = -Infinity;
  for (const it of g.items) { for (const r of it.rings) rings.push(r); zTop = Math.max(zTop, it.zf); }
  for (const r of g.fill || []) rings.push(r); // kleine Dachteile darin (buildLod2)
  const cs0 = G.poly2(rings, 'NonZero');
  if (cs0.isEmpty()) { G.free(cs0); return null; }
  const cs = G.offset2(cs0, EPS, 'Miter');
  if (cs !== cs0) G.free(cs0);
  // gleiche Ebenen nur einmal
  const planes = new Map();
  for (const it of g.items) planes.set(`${it.pl.a.toFixed(5)},${it.pl.b.toFixed(5)},${it.pl.c.toFixed(4)}`, it.pl);
  const up = (h) => { const e = G.track(cs.extrude(h - zLow)); const t = G.track(e.translate([0, 0, zLow])); G.free(e, cs); return t; };
  if (planes.size === 1 && g.flat) {
    // flaches Dach: einfach bis zur Dachhöhe hochziehen
    return up(g.items[0].pl.c / G.ZU);
  }
  let m = up((zTop + 1.0) / G.ZU);
  for (const pl of planes.values()) {
    // behalten: z ≤ a·x + b·y + c (in Schichteinheiten)
    const A = pl.a / G.ZU, B = pl.b / G.ZU, C = pl.c / G.ZU;
    const L = Math.hypot(A, B, 1);
    const t = G.track(m.trimByPlane([A / L, B / L, -1 / L], -C / L));
    G.free(m);
    m = t;
  }
  return m;
}

/** Liegt Gruppe g ganz im Umriss (äußere Ringe der Flächen) von Gruppe h? */
function encloses(h, g) {
  const b = g.bb, hb = h.bb;
  if (b[0] < hb[0] - IN_TOL || b[1] < hb[1] - IN_TOL || b[2] > hb[2] + IN_TOL || b[3] > hb[3] + IN_TOL) return false;
  for (const it of g.items) for (const p of it.rings[0]) {
    if (!h.items.some((o) => inRing(p, o.rings[0]) || nearRing(p, o.rings[0], IN_TOL))) return false;
  }
  return true;
}

function inRing(p, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}

function nearRing(p, r, tol) {
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], vx = r[i][0] - a[0], vy = r[i][1] - a[1], L = vx * vx + vy * vy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
    if (Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy) <= tol) return true;
  }
  return false;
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
