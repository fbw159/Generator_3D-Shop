// wahrzeichen.js – Wahrzeichen auf der Stadtkarte (seit 3.3, Plan vom 22.12.2026).
//
// Drei Dinge machen Bauwerke wiedererkennbar:
//   1. Höhe      Wahrzeichen und Kirchen werden bis 20 mm hoch statt 14 mm, gestaucht wird vor allem der Turm (hoehe.js).
//                Kirchen erkennt der Generator selbst an ihren OSM-Angaben, die übrigen stehen in wahrzeichen_liste.js.
//   2. Form      Wo das amtliche 3D-Modell nur einen Klotz kennt oder ein Bauwerk fehlt, steht die eigene Form auf der
//                Karte: geprüfte Teile aus OpenStreetMap (wahrzeichen_osm.js, ODbL) oder selbst gebaute
//                (wahrzeichen_formen.js). Das amtliche Gebäude an dieser Stelle entfällt.
//   3. Größe     Kleine Wahrzeichen (w) wachsen bis 1,6-fach, wenn ringsum Platz ist – aber nur, solange sie im Maßstab
//                nicht über 14 mm kämen (nach der Höhenregel sind das gut 12 mm).
// Ein Bauwerk aus der Liste erscheint nur, wenn es ganz auf der Karte steht. Sonst bleibt alles wie ohne Liste.
//
// Rechte: In der Liste stehen nur Bauwerke, deren Architektur frei ist (Urheber über 70 Jahre tot oder historischer Bau).
// Die neun Türme der Deutschen Funkturm (a: angefragt) dürfen nur so hoch werden, wie es die Höhenregel erlaubt; eine
// eigene Form bekommen sie erst mit Erlaubnis. tests/test_wahrzeichen.mjs prüft das bei jedem Lauf.
import * as G from './geo.js';
import { placeParts, buildForm } from './form.js';
import { R_EARTH } from './features.js';
import { LISTE } from './wahrzeichen_liste.js';
import { OSM_TEILE } from './wahrzeichen_osm.js';
import { EIGENE_TEILE } from './wahrzeichen_formen.js';

export const GROW = 1.6; // so stark dürfen kleine Wahrzeichen wachsen
const EDGE = 0.3; // mm: Abstand zum Kartenrand
const GAP = 0.3; // mm: so viel Luft bleibt beim Vergrößern zu den Nachbarn
const SMALL = 1; // mm²: Kapellen und Wegkreuze darunter zählen an der Markierung wie ein Haus

/** Listeneintrag [Kürzel, Name, Ort, Breite, Länge, Höhe in m, Rechte, Zusätze] als Objekt. */
export const entry = ([k, name, ort, lat, lon, h, recht, z]) => ({ k, name, ort, lat, lon, h, recht, ...(z || {}) });

/** Darf der Name auf die Karte der Kund:innen („Auf Ihrer Karte: …“)? Nicht bei Marken und nicht ohne Erlaubnis. */
export const publicName = (e) => !e.m && !e.a;

const DACH = ['flach', 'sattel', 'walm', 'spitz', 'kuppel', 'zwiebel', 'haube', 'helm', 'pult', 'tonne', 'mansarde', 'kugel', 'zelt'];

/** Teile eines Wahrzeichens im Format von form.js (m vom Ankerpunkt) oder null. */
export function partsOf(k) {
  if (EIGENE_TEILE[k]) return { teile: EIGENE_TEILE[k](), quelle: 'eigen' };
  const o = OSM_TEILE[k];
  if (!o) return null;
  const ring = (d) => { const r = []; let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; r.push([x / 10, y / 10]); } return r; };
  return { teile: o.map(([z0, z1, h, d, w, r, ...l]) => ({ r: ring(r), l: l.map(ring), z0: z0 / 10, z1: z1 / 10, h: h / 10, d: DACH[d], w: w == null ? null : w })), quelle: 'osm' };
}

const boxOf = (rings) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const r of rings) for (const q of r) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };
const hits = (a, b, m = 0) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
const inRing = (r, x, y) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s; };
const area = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const ccw = (r) => (area(r) > 0 ? r : r.slice().reverse());

/** Grundriss eines amtlichen Gebäudes (lod2.js) bzw. eines OSM-Gebäudes als Fläche. */
const footOf = (b) => (b.faces
  ? G.offset2(G.poly2(b.faces.map((f) => ccw(f.rings[0])), 'NonZero'), 0.015, 'Miter')
  : G.poly2([...b.outer.map(ccw), ...b.inner.map((r) => ccw(r).slice().reverse())], 'NonZero'));

/**
 * Wahrzeichen einer Karte. ctx:
 *   proj, scale (mm je m), vz (mm Höhe je m), rule (hoehe.js), MA (Kartenfläche), S0 (Oberkante Land, mm),
 *   lods: amtliche Gebäude aus prepareLod2 oder null, osm: Gebäude aus extractFeatures (mm),
 *   bands: Geländebänder [{ t, cs }].
 * Trägt an den Gebäuden ein: up (Höhenmaßstab aus hoehe.js, amtliche) bzw. landmark (OSM), dazu wz: Kürzel des Wahrzeichens
 * bzw. „kirche1“, „kirche2“ …
 * Rückgabe: { lods (ohne ersetzte, mit vergrößerten), osm (ohne ersetzte), forms: [{ mesh, foot, ground, top, k }],
 *   foot (alle eigenen Formen), cut (dort keine anderen Gebäude), slim: Grundrisse aller Wahrzeichen und Kirchen ohne eigene
 *   Form (ihre Spitzen verstärkt model.js), list: Angaben für Prüfbericht und Oberfläche,
 *   guard(Kasten): Wahrzeichen und Kirchen (ab SMALL mm²), die in den Kasten ragen (für die Markierung), je Bauwerk
 *   { id, cs, info: { k, name, zeigen } bei Bauwerken der Liste, sonst { wort: „Kirche“, „Moschee“ … } } }
 */
export function landmarks(ctx) {
  const { proj, scale, vz, rule, MA } = ctx;
  const maR = MA.toPolygons(), maBox = G.bounds2(MA), notch = G.isConcave(MA);
  const onMap = (rings, m = 0) => rings.every((r) => r.every((q) => q[0] >= maBox[0] && q[0] <= maBox[2] && q[1] >= maBox[1] && q[1] <= maBox[3])) && (() => {
    // Konvexe Kartenformen: alle Punkte innen genügt; mit Abstand m zum Rand. Beim Herz kann ein Bauwerk mit allen Ecken auf
    // der Karte liegen und trotzdem in die Kerbe ragen
    const cs = m ? G.offset2(MA, -m, 'Miter') : MA, lim = m ? cs.toPolygons() : maR;
    return rings.every((r) => r.every((q) => lim.some((p) => inRing(p, q[0], q[1])))) && (!notch || G.diff2(G.poly2(rings), cs).area() < 1e-3);
  })();
  let lods = ctx.lods, osm = ctx.osm || [];
  const res = { forms: [], list: [] };
  const feet = [], cuts = [];

  const today = ctx.heute || new Date().toISOString().slice(0, 10);
  const own = []; // [{ e, o (Ankerpunkt, mm), p (eigene Form oder null), ex, ny (mm je m nach Osten und Norden) }]
  for (const row of LISTE) {
    const e = entry(row);
    const o = proj.toMM(e.lat, e.lon);
    if (o[0] < maBox[0] || o[0] > maBox[2] || o[1] < maBox[1] || o[1] > maBox[3]) continue;
    if (e.ab && today < e.ab) continue; // Rechte laufen erst noch ab
    // Achsen der Karte an dieser Stelle (die Drehung der Karte steckt darin)
    const d = 1e-3, g = (Math.PI / 180) * R_EARTH * d, c = Math.cos((e.lat * Math.PI) / 180);
    const N = proj.toMM(e.lat + d, e.lon), E = proj.toMM(e.lat, e.lon + d);
    own.push({ e, o, p: partsOf(e.k), ex: [(E[0] - o[0]) / (g * c), (E[1] - o[1]) / (g * c)], ny: [(N[0] - o[0]) / g, (N[1] - o[1]) / g] });
  }

  // ---- 1. Eigene Formen ----
  for (const { e, o, p, ex, ny } of own) {
    if (!p) continue;
    const turn = (Math.atan2(ex[1], ex[0]) * 180) / Math.PI;
    const teile = p.teile.map((t) => (t.w == null ? t : { ...t, w: t.w + turn }));
    const bb = boxOf(teile.map((t) => t.r)), mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const M = [o[0] + mid[0] * ex[0] + mid[1] * ny[0], o[1] + mid[0] * ex[1] + mid[1] * ny[1]];
    const at = (f) => (x, y) => { const a = (x - mid[0]) * f, b = (y - mid[1]) * f; return [M[0] + a * ex[0] + b * ny[0], M[1] + a * ex[1] + b * ny[1]]; };
    const H = Math.max(...teile.map((t) => t.z1 + (t.h || 0)));
    const up = (f) => rule.profile(H, vz * f); // Höhenmaßstab bei f-facher Größe
    const base = footprint(placeParts(teile, at(1), scale, up(1)));
    if (!base || !onMap(base.toPolygons(), EDGE)) continue; // nicht ganz auf der Karte: wie ohne Liste
    // Was steht dort heute? Gebäude, die überwiegend im Grundriss liegen, ersetzt die Form
    const wide = G.offset2(base, 0.25, 'Miter'), wb = G.bounds2(wide);
    const drop = new Set(), part = [], near = [];
    const sort = (list) => {
      for (const b of list) {
        const q = b.bb || (b.bb = boxOf(b.outer));
        if (!hits(q, wb, (GROW - 1) * Math.max(wb[2] - wb[0], wb[3] - wb[1]))) continue;
        const cs = footOf(b), a = cs.area();
        if (a < 0.005) continue;
        const s = hits(q, wb) ? G.inter2(cs, wide).area() / a : 0;
        if (s >= 0.5) drop.add(b);
        else { near.push(cs); if (s > 0) part.push({ b, cs, s }); }
      }
    };
    if (lods) sort(lods);
    sort(osm);
    // Kleine Wahrzeichen vergrößern, solange sie niemandem näher kommen
    const others = near.concat(feet), r1 = H * vz;
    let f = e.w && r1 < rule.cap ? Math.min(GROW, rule.cap / r1) : 1, foot = base;
    const clash = (cs) => { const w = G.offset2(cs, GAP, 'Miter'), wbx = G.bounds2(w); let s = 0; for (const q of others) if (hits(G.bounds2(q), wbx)) s += G.inter2(w, q).area(); return s; };
    const was = f > 1 ? clash(base) : 0;
    for (; f > 1; f = Math.max(1, Math.round((f - 0.1) * 100) / 100)) {
      foot = footprint(placeParts(teile, at(f), scale * f, up(f)));
      if (onMap(foot.toPolygons(), EDGE) && (e.g || clash(foot) <= was + 0.03 * base.area())) break;
    }
    if (f <= 1) { f = 1; foot = base; }
    const list = placeParts(teile, at(f), scale * f, up(f));
    foot = footprint(list);
    // Boden: höchste Geländestufe unter dem Grundriss
    let t = 0;
    for (const bd of ctx.bands) if (bd.t > t && G.inter2(foot, bd.cs).area() > 1e-3) t = bd.t;
    const zb = ctx.S0 + t, zLow = ctx.S0 - 0.6;
    const m = buildForm(list, zb, zLow);
    if (!m) continue;
    // Unten auf das Land stellen: Wo es unter dem Wahrzeichen tiefer liegt, reichen die Wände bis dorthin
    const under = [G.slab(m.foot, zb, 1000)];
    for (const bd of ctx.bands) {
      if (ctx.S0 + bd.t > zb - 1e-6) continue;
      const q = G.clean2(G.inter2(m.foot, bd.cs), 0.05);
      if (!q.isEmpty()) under.push(G.slab(q, ctx.S0 + bd.t, zb));
    }
    m.mesh = G.inter3(m.mesh, G.union3(under));
    // Reste halb verdeckter Nachbarn: Streifen unter 1 mm neben dem Wahrzeichen fallen weg
    for (const q of part) {
      const rest = G.diff2(q.cs, m.foot);
      if (rest.isEmpty()) continue;
      const solid = G.offset2(G.opened(rest, 1.0, 12, 'Miter'), 0.02, 'Miter');
      cuts.push(G.inter2(G.diff2(rest, solid), G.offset2(m.foot, 1.2, 'Round')));
    }
    if (lods) {
      lods = lods.filter((b) => !drop.has(b));
      // Steht nur der Turm als eigene Form auf dem amtlichen Gebäude, staucht sich das Gebäude mit ihm
      if (rule.of(r1 * f, true) < r1 * 0.999) for (const q of part) if (q.b.faces && (q.s > 0.03 || inFoot(q.b, M))) q.b.up = up(f);
      // … und gehört zum Wahrzeichen
      for (const q of part) if (q.b.faces && G.inter2(q.cs, base).area() >= 0.5 * base.area()) q.b.wz = e.k;
    }
    osm = osm.filter((b) => !drop.has(b));
    feet.push(m.foot);
    res.forms.push({ ...m, zb, k: e.k });
    res.list.push({ k: e.k, name: e.name, ort: e.ort, art: p.quelle, mm: r2(m.top - zb), f: r2(f), zeigen: publicName(e) });
  }

  // ---- 2. Amtliche Form: Höhe, fehlende Turmhöhe, Größe ----
  for (const { e, o, p, ex, ny } of own) {
    if (p) continue;
    const pts = [o];
    for (let i = 0; e.p && i < e.p.length; i += 2) pts.push([o[0] + e.p[i] * ex[0] + e.p[i + 1] * ny[0], o[1] + e.p[i] * ex[1] + e.p[i + 1] * ny[1]]);
    if (!lods) {
      // nur OSM-Grundrisse (Dienst mit den 3D-Gebäuden nicht erreichbar): ob es höher werden darf, entscheidet buildings.js
      for (const b of osm) { const q = b.bb || (b.bb = boxOf(b.outer)); if (pts.some((x) => hits(q, [x[0], x[1], x[0], x[1]]) && b.outer.some((r) => inRing(r, x[0], x[1]))) && onMap(b.outer)) { b.landmark = true; b.wz = e.k; } }
      continue;
    }
    if (e.o) {
      // Bodenplatte im Hof (Zitadelle Spandau: 6 ha, 1,7 m hoch) ist kein Gebäude
      const flat = new Set(lods.filter((b) => pts.some((q) => inFoot(b, q)))), high = (f) => Math.max(...f.pts3.map((q) => q[2])) > e.o;
      lods = lods.flatMap((b) => { if (!flat.has(b)) return [b]; const faces = b.faces.filter(high); return faces.length ? [{ ...b, faces, bb: boxOf(faces.map((f) => f.rings[0])) }] : []; });
    }
    const grp = lods.filter((b) => pts.some((q) => inFoot(b, q)));
    if (!grp.length || !grp.every((b) => onMap(b.faces.map((x) => x.rings[0])))) continue;
    let top = Math.max(...grp.map((b) => b.top)), stretched = false;
    if (top < 3) continue;
    let set = grp;
    if (e.s && top < 0.92 * e.s[1]) {
      // Der Turm ist im amtlichen Modell zu niedrig: nur den Teil über dem Kirchendach strecken
      const [ab, hoch] = e.s, q = (hoch - ab) / (top - ab);
      if (top > ab + 1) {
        set = set.map((b) => (b.top <= ab ? b : warp(b, (x) => x, (z) => (z > ab ? ab + (z - ab) * q : z))));
        top = hoch; stretched = true;
      }
    }
    const r1 = top * vz, bb = boxOf(grp.map((b) => [[b.bb[0], b.bb[1]], [b.bb[2], b.bb[3]]])), M = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    let f = e.w && r1 < rule.cap ? Math.min(GROW, rule.cap / r1) : 1;
    const foot = G.union2(grp.map(footOf));
    if (f > 1) {
      const near = [];
      for (const b of lods) if (!grp.includes(b) && hits(b.bb, bb, (GROW - 1) * Math.max(bb[2] - bb[0], bb[3] - bb[1]))) near.push(footOf(b));
      const others = near.concat(feet), size = (s) => G.translate2(G.scale2(G.translate2(foot, -M[0], -M[1]), s), M[0], M[1]);
      const clash = (cs) => { const w = G.offset2(cs, GAP, 'Miter'); let s = 0; for (const q of others) s += G.inter2(w, q).area(); return s; };
      const was = clash(foot);
      for (; f > 1; f = Math.max(1, Math.round((f - 0.1) * 100) / 100)) { const g = size(f); if (onMap(g.toPolygons(), EDGE) && clash(g) <= was + 0.03 * foot.area()) break; }
      if (f <= 1) f = 1;
      else set = set.map((b) => warp(b, (q) => [M[0] + (q[0] - M[0]) * f, M[1] + (q[1] - M[1]) * f], (z) => z * f));
    }
    const to = rule.of(r1 * f, true), up = rule.profile(top * f, vz);
    for (const b of set) { b.up = up; b.wz = e.k; }
    if (set !== grp) { const old = new Map(grp.map((b, i) => [b, set[i]])); lods = lods.map((b) => old.get(b) || b); }
    res.list.push({ k: e.k, name: e.name, ort: e.ort, art: 'amtlich', mm: r2(to), f: r2(f), ...(stretched ? { gestreckt: true } : {}), zeigen: publicName(e) });
  }

  // ---- 3. Kirchen (automatisch) ----
  const wort = churches(lods, osm, rule, vz, onMap);

  // Reihenfolge wie im Katalog: je Stadt stehen die Hauptwerke vorn
  const place = new Map(LISTE.map((r, i) => [r[0], i]));
  res.list.sort((a, b) => place.get(a.k) - place.get(b.k));
  res.lods = lods;
  res.osm = osm;
  res.foot = G.union2(feet);
  res.cut = G.union2([...feet, ...cuts]);
  const memo = new Map(), print = (b) => memo.get(b) || memo.set(b, footOf(b)).get(b);
  res.slim = G.union2([...(lods || []).filter((b) => b.up || b.kirche).map(print), ...osm.filter((b) => b.landmark).map(print)]);
  const at = (b, q, m = 0) => hits(b.bb || (b.bb = boxOf(b.outer)), q, m);
  // Steht statt des OSM-Gebäudes b schon ein amtliches oder eine eigene Form da (wie in model.js)?
  const done = new Map(), drawn = (b) => {
    if (!done.has(b)) {
      const near = lods.filter((x) => at(x, b.bb, 0.3)), over = (l) => G.inter2(print(b), G.union2([res.foot, ...l.map(print)])).area() > 0.3 * print(b).area();
      done.set(b, over(near.filter((x) => x.wz)) || over(near));
    }
    return done.get(b);
  };
  // Je Bauwerk ein Grundriss: eigene Form, amtliche Gebäude und die OSM-Gebäude, die dort fehlen
  res.guard = (q) => {
    const by = new Map(), put = (id, cs) => (by.get(id) || by.set(id, []).get(id)).push(cs);
    const ids = new Set([...(lods || []), ...osm].filter((b) => b.wz && at(b, q)).map((b) => b.wz));
    for (const f of res.forms) if (ids.has(f.k) || hits(G.bounds2(f.foot), q)) { ids.add(f.k); put(f.k, f.foot); }
    for (const b of lods || []) if (ids.has(b.wz)) put(b.wz, print(b));
    for (const b of osm) if (ids.has(b.wz) && !(lods && drawn(b))) put(b.wz, print(b));
    const info = (id) => { const x = own.find((o) => o.e.k === id); return x ? { k: id, name: x.e.name, zeigen: publicName(x.e) } : { wort: wort.get(id) }; };
    return [...by].map(([id, l]) => ({ id, cs: G.union2(l), info: info(id) })).filter((g) => g.info.k || g.cs.area() >= SMALL);
  };
  return res;
}

const r2 = (v) => Math.round(v * 100) / 100;
/** Liegt der Punkt q im Grundriss des amtlichen Gebäudes b? */
const inFoot = (b, q) => q[0] >= b.bb[0] && q[0] <= b.bb[2] && q[1] >= b.bb[1] && q[1] <= b.bb[3] && b.faces.some((f) => inRing(f.rings[0], q[0], q[1]));
const footprint = (list) => G.union2(list.map((q) => G.offset2(G.poly2([q.ring, ...q.holes], 'NonZero'), 0.015 + q.grow, q.ring.length > 9 ? 'Round' : 'Miter', 32)));

/** Kopie eines amtlichen Gebäudes mit verschobenen Punkten: xy([x, y]) und z(Höhe über dem Boden). */
function warp(b, xy, z) {
  const faces = b.faces.map((f) => ({ ...f, rings: f.rings.map((r) => r.map(xy)), pts3: f.pts3.map(([x, y, h]) => [...xy([x, y]), z(h)]) }));
  return { ...b, faces, top: z(b.top), eave: z(b.eave), bb: boxOf(faces.flatMap((f) => f.rings)) };
}

/**
 * Kirchen: Jedes Gotteshaus aus OpenStreetMap, das ganz auf der Karte steht, zählt bei der Höhe als Wahrzeichen. Seine
 * amtlichen Gebäude bekommen denselben Höhenmaßstab, damit Turm und Schiff zusammenpassen.
 * Rückgabe: Map vom Kürzel („kirche1“) zum Wort für die Oberfläche („Kirche“, „Moschee“ …)
 */
function churches(lods, osm, rule, vz, onMap) {
  const list = osm.filter((b) => b.sacral && onMap(b.outer));
  const wort = new Map();
  for (const c of list) {
    const q = c.bb || (c.bb = boxOf(c.outer)), inC = (x, y) => c.outer.some((r) => inRing(r, x, y));
    // Liegt das amtliche Gebäude b überwiegend (oder mit seinem höchsten Dach) in der Kirche?
    const lies = (b) => {
      let a = 0, s = 0, hi = null;
      for (const f of b.faces) {
        const r = f.rings[0], A = Math.abs(area(r)), x = r.reduce((t, p) => t + p[0], 0) / r.length, y = r.reduce((t, p) => t + p[1], 0) / r.length, inside = inC(x, y);
        a += A;
        if (inside) s += A;
        const z = Math.max(...f.pts3.map((p) => p[2]));
        if (!hi || z > hi.z + 0.01) hi = { z, inside };
      }
      return s >= 0.5 * a || (hi && hi.inside && s >= 0.2 * a);
    };
    // Anbauten einer Kirche aus der Liste gehören zu ihr
    const main = c.wz ? null : (lods || []).find((b) => b.wz && !wort.has(b.wz) && hits(b.bb, q) && lies(b));
    if (main) c.wz = main.wz;
    if (!c.wz) { c.wz = `kirche${wort.size + 1}`; wort.set(c.wz, c.sacral); }
    const wz = c.wz;
    c.landmark = true;
    for (const b of osm) {
      if (!b.part) continue;
      const w = b.bb || (b.bb = boxOf(b.outer)), x = (w[0] + w[2]) / 2, y = (w[1] + w[3]) / 2;
      if (x > q[0] && x < q[2] && y > q[1] && y < q[3] && inC(x, y)) { b.landmark = true; b.wz = b.wz || wz; }
    }
    if (!lods) continue;
    const grp = lods.filter((b) => !b.up && hits(b.bb, q) && onMap(b.faces.map((f) => f.rings[0])) && lies(b));
    const top = Math.max(0, ...grp.map((b) => b.top));
    for (const b of grp) { b.kirche = true; b.wz = b.wz || wz; }
    if (top * vz <= rule.knee) continue;
    const up = rule.profile(top, vz);
    for (const b of grp) b.up = up;
  }
  return wort;
}
