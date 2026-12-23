// form.js – Körper für Wahrzeichen aus einfachen Teilen (seit 3.3).
//
// Ein Wahrzeichen besteht aus Teilen: Grundriss, Unterkante, Oberkante der Wand und eine Dachform. So beschreibt
// OpenStreetMap seine 3D-Teile (building:part), und so sind auch die selbst gebauten Formen angelegt
// (wahrzeichen_formen.js). Aus jedem Teil wird ein geschlossener Körper, alle zusammen werden vereinigt.
//
// Druckregeln (Plan vom 22.12.2026), gerechnet in Modell-mm, also passend zu jedem Maßstab:
//   - Was schmaler ist als DROP, fällt weg (Zierrat) – außer der Spitze, sonst schrumpfte der Turm bei großen Ausschnitten.
//   - Was frei steht, ist mindestens 0,6 bis 1,2 mm dick – je höher es über seine Umgebung ragt, desto dicker.
//   - Türme ragen höchstens rund sechsmal so hoch frei auf, wie sie breit sind (seit 3.7, bis 1,9 mm Breite). Das sind etwa
//     die echten Proportionen; ohne die Regel wären sie doppelt so schlank, weil alle Gebäude doppelt so hoch sind.
//   - Turmhelme laufen nicht ins Nichts aus: Sie werden nach oben schlanker, aber nicht dünner als 0,45 mm. Damit der
//     Slicer die letzten Millimeter auch druckt, steckt darin am Ende noch ein Kern von 0,76 mm (spitzen.js). Bei langen,
//     schlanken Helmen sähe der wie ein Rohr aus; sie werden deshalb gleichmäßig schlanker und enden 0,78 mm breit (seit 3.7).
//   - Teile, die in der Luft beginnen, stehen auf dem Teil darunter. Kragt eins weiter aus, als der Drucker ohne
//     Stütze schafft, bekommt es eine Schräge von 45 Grad; schwebt es, reicht es bis zum Boden.
//     Nur Durchfahrten (offen: true) bleiben unten offen.
//
// Teil: { r: [[x, y], …] Umriss in m (Osten, Norden, vom Ankerpunkt aus), l: [Löcher], z0, z1 (m über dem Boden:
//   Unterkante, Traufe), d: Dachform (DACH), h: Dachhöhe in m, w: Richtung in Grad (First bzw. Gefälle, gegen den
//   Uhrzeigersinn ab Osten), offen, min: eigene Mindestbreite in mm, fest: nie weglassen, nadel: Helm läuft ganz spitz zu }
// Aufriss: Für Tore, Brücken und Bogenwände ist die Ansicht einfacher als der Grundriss. riss() macht aus einer Ansicht
//   (mit Durchfahrten als Löchern oder Buchten) eine Wand: { riss: [[s, z], …], loch: [[…]], m: [x, y], w, tief }.
import * as G from './geo.js';
import { mabr } from './buildings.js';
import { slimCores } from './spitzen.js';
import { toMM } from './hoehe.js';

const EPS = 0.015; // mm: Teile minimal überlappen lassen, damit keine Ritzen entstehen (wie lod2.js)
const DROP = 0.35; // mm: schmalere Teile druckt die 0,4-mm-Düse nicht
const REACH = 0.4; // mm: so weit darf ein Teil ohne Schräge überstehen (knapp eine Bahn)
const WIDE = 1.2; // mm: dicker muss nichts werden
const PIER = 0.5; // mm: so dick bleiben Pfeiler neben Durchfahrten (gut eine Bahn)
const RATIO = 6; // so viele Male so hoch wie breit ragt ein Turm höchstens frei auf
const TOWER = 1.9; // mm: breiter macht ihn diese Regel nicht
const APART = 0.35; // mm: so viel Luft bleibt dabei zwischen zwei Türmen
const BLUNT = 0.78; // mm: so breit endet ein langer, schlanker Turmhelm (das druckt Arachne noch)

/** Mindestbreite (mm) eines Teils, das free mm frei steht (samt allem, was darauf sitzt). */
const slim = (free) => Math.min(WIDE, 0.6 + 0.06 * Math.max(0, free));
/** Mindestbreite (mm) eines Turmhelms d mm unter seiner Spitze. */
const tip = (d) => Math.min(WIDE, 0.45 + 0.1 * d);

/** Dachformen als Profil [Breite, Höhe] von der Traufe (1, 0) bis zur Spitze (0, 1). */
const arc = (n) => Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI / 2) * (i / n); return [i === n ? 0 : Math.cos(a), Math.sin(a)]; });
export const PROFIL = {
  spitz: [[1, 0], [0, 1]],
  kuppel: arc(7),
  zwiebel: [[1, 0], [1.1, 0.12], [1.08, 0.26], [0.8, 0.47], [0.42, 0.66], [0.16, 0.84], [0, 1]],
  // geschweifte Haube („welsche Haube“) mit Laterne
  haube: [[1, 0], [0.94, 0.14], [0.72, 0.3], [0.46, 0.42], [0.36, 0.5], [0.36, 0.66], [0.3, 0.74], [0.12, 0.86], [0, 1]],
  // Zeltdach, das unten flacher beginnt (Turmhelme mit Knick)
  helm: [[1, 0], [0.62, 0.12], [0, 1]],
};
/** Dächer aus Ebenen (untere Hülle). */
const EBEN = new Set(['sattel', 'walm', 'pult', 'tonne', 'mansarde']);

const area = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const orient = (r, ccw) => ((area(r) > 0) === ccw ? r : r.slice().reverse());
const boxOf = (r) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of r) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };
const hit = (a, b, m) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;

/** Abstand zweier Umrisse (mm), 0 wenn sie sich berühren oder überlappen. */
function gapOf(a, b) {
  const inside = (r, [x, y]) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const p = r[i], q = r[j]; if ((p[1] > y) !== (q[1] > y) && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) s = !s; } return s; };
  if (a.some((q) => inside(b, q)) || b.some((q) => inside(a, q))) return 0;
  let d = Infinity;
  for (const [u, v] of [[a, b], [b, a]]) for (const [x, y] of u) for (let i = 0, n = v.length; i < n; i++) {
    const p = v[i], q = v[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l)) : 0;
    d = Math.min(d, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
  }
  return d;
}

/** Schwerpunkt eines Rings. */
function center(r) {
  const A = area(r);
  if (Math.abs(A) < 1e-9) return [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
  let x = 0, y = 0;
  for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n], c = p[0] * q[1] - q[0] * p[1]; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }
  return [x / (6 * A), y / (6 * A)];
}

/** Dicke eines Grundrisses (mm): größter Kreis, der hineinpasst. Bei Ringen und Winkeln ist das die Wand, nicht der Umriss. */
function thick(cs, max) {
  let lo = 0, hi = max / 2;
  for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2, c = cs.offset(-m, 'Miter', 2, 8); if (c.isEmpty()) hi = m; else lo = m; c.delete(); }
  return 2 * lo;
}

/** Körper, dessen Querschnitt nach oben ähnlich kleiner oder größer wird. lv: [[Breite, z in Schichten], …]. */
function loft(ring, lv) {
  const W = G.wasm(), n = ring.length, [cx, cy] = center(ring);
  const vp = [], tv = [], at = [];
  for (const [s, z] of lv) {
    at.push(vp.length / 3);
    if (s < 1e-6) vp.push(cx, cy, z);
    else for (const q of ring) vp.push(cx + (q[0] - cx) * s, cy + (q[1] - cy) * s, z);
  }
  const caps = W.triangulate([ring]); // Boden und Deckel
  for (const [a, b, c] of caps) tv.push(at[0] + a, at[0] + c, at[0] + b);
  for (let i = 0; i + 1 < lv.length; i++) {
    const a = at[i], b = at[i + 1], tip = lv[i + 1][0] < 1e-6;
    for (let k = 0; k < n; k++) {
      const m = (k + 1) % n;
      if (tip) tv.push(a + k, a + m, b);
      else tv.push(a + k, a + m, b + m, a + k, b + m, b + k);
    }
    if (tip) break;
  }
  if (lv[lv.length - 1][0] >= 1e-6) { const t = at[at.length - 1]; for (const [a, b, c] of caps) tv.push(t + a, t + b, t + c); }
  let m = null;
  try { m = G.track(new W.Manifold(new W.Mesh({ numProp: 3, vertProperties: new Float32Array(vp), triVerts: new Uint32Array(tv) }))); } catch (e) { return null; }
  if (m.status() !== 'NoError' || m.isEmpty() || m.volume() <= 0) { G.free(m); return null; }
  return m;
}

/** Ebenen eines Daches über dem kleinsten Rechteck: z ≤ a·x + b·y + c (mm). */
function planesOf(form, box, z1, h, dir) {
  let { ax, ay } = box, hw = box.short / 2, hl = box.long / 2;
  const { cx, cy } = box;
  if (dir != null) {
    // Richtung ist angegeben: Achse des Rechtecks nehmen, die ihr am nächsten liegt
    const dx = Math.cos((dir * Math.PI) / 180), dy = Math.sin((dir * Math.PI) / 180);
    if (Math.abs(dx * ax + dy * ay) < Math.abs(-dx * ay + dy * ax)) { [ax, ay] = [-ay, ax]; [hw, hl] = [hl, hw]; }
    if (form === 'pult' && dx * ax + dy * ay < 0) { ax = -ax; ay = -ay; }
  }
  const nx = -ay, ny = ax, out = [];
  // Ebene, die in Richtung (ux, uy) fällt: Höhe z bei Abstand d von der Mitte, Gefälle g
  const down = (ux, uy, d, z, g) => out.push([-g * ux, -g * uy, z + g * (d + cx * ux + cy * uy)]);
  if (form === 'pult') { down(ax, ay, 0, z1 + h / 2, h / (2 * hl)); return out; }
  if (form === 'tonne') {
    for (const t of [12, 34, 56, 76]) {
      const a = (t * Math.PI) / 180, d = hw * Math.sin(a), z = z1 + h * Math.cos(a), g = (h / hw) * Math.tan(a);
      down(nx, ny, d, z, g); down(-nx, -ny, d, z, g);
    }
    return out;
  }
  if (form === 'mansarde') {
    const g = (h * 0.72) / (hw * 0.3), f = (h * 0.28) / (hw * 0.7);
    for (const s of [1, -1]) {
      down(s * nx, s * ny, hw, z1, g); down(s * nx, s * ny, 0, z1 + h, f); down(s * ax, s * ay, hl, z1, g);
    }
    return out;
  }
  const g = h / hw;
  for (const s of [1, -1]) { down(s * nx, s * ny, 0, z1 + h, g); if (form === 'walm') down(s * ax, s * ay, Math.max(0, hl - hw), z1 + h, h / Math.min(hw, hl)); }
  return out;
}

/** Ein Teil als Körper (Z in Schichten). cs: Grundriss in mm, zu: Unterkante, z1: Traufe, h: Dachhöhe (mm), nadel: Helm ganz spitz. */
function solidOf(cs, form, zu, z1, h, dir, nadel) {
  const U = G.ZU, bottom = zu / U;
  const up = (top) => { const e = G.track(cs.extrude((top - zu) / U)), t = G.track(e.translate([0, 0, bottom])); G.free(e); return t; };
  if (!(h > 0.05) || !form || form === 'flach') return up(z1 + (h > 0 ? h : 0));
  const polys = cs.toPolygons();
  if (form === 'zelt') {
    // Walmdach über beliebigem Grundriss (Flügel, Innenhöfe): Schicht für Schicht nach innen gerückt
    let lo = 0, hi = 0.5 * Math.min(...[G.bounds2(cs)].map((b) => Math.max(b[2] - b[0], b[3] - b[1])));
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, c = cs.offset(-m, 'Miter', 2, 8); if (c.isEmpty()) hi = m; else lo = m; c.delete(); }
    const n = Math.max(1, Math.round(h / G.LAYER)), st = [up(z1)];
    for (let i = 1; i <= n; i++) {
      const c = G.offset2(cs, (-lo * i) / (n + 0.5), 'Miter', 8);
      if (c.isEmpty()) break;
      const t = z1 + ((i - 1) * h) / n - 0.02;
      st.push(G.track(G.track(c.extrude((h / n + 0.02) / U)).translate([0, 0, t / U])));
    }
    return G.union3(st);
  }
  if (EBEN.has(form)) {
    const box = mabr(polys.flat());
    if (!box) return up(z1);
    let m = up(z1 + h);
    for (const [a, b, c] of planesOf(form, box, z1, h, dir)) {
      const A = a / U, B = b / U, C = c / U, L = Math.hypot(A, B, 1);
      const t = G.track(m.trimByPlane([A / L, B / L, -1 / L], -C / L));
      G.free(m);
      m = t;
    }
    return m;
  }
  const outer = polys.filter((r) => area(r) > 0);
  if (form === 'kugel') {
    // Kugel oder Ellipsoid zwischen Unterkante und Oberkante; unten mit Schräge zum Schaft
    const lv = [], n = 12;
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n; lv.push([Math.max(i === n ? 0 : 0.12, Math.cos(a)), (zu + ((z1 + h - zu) * (1 + Math.sin(a))) / 2) / U]); }
    return G.union3(outer.map((r) => loft(r, lv)).filter(Boolean));
  }
  const prof = PROFIL[form] || PROFIL.spitz;
  const at = (t) => { let i = 0; while (i < prof.length - 2 && prof[i + 1][1] < t) i++; const [a, b] = [prof[i], prof[i + 1]]; return a[0] + ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]); };
  const parts = [];
  for (const r of outer) {
    const box = mabr(r), w = box ? box.short : 1;
    // Steile Helme: zusätzliche Stützstellen unter der Spitze für die Mindestbreite (flache Dächer enden von selbst breit)
    const ts = new Set(prof.map((q) => q[1])), steep = form !== 'kuppel' && h > 1.5 * w;
    if (steep) for (const d of [0, 1, 2, 3.5, 5, 7]) if (d < h) ts.add(1 - d / h);
    // Liefe ein spitzer Helm ins Nichts aus, wäre er auf den obersten pipe mm dünner als BLUNT und bekäme dort ein Rohr. Ist es
    // länger als 1,5 bis 2,5 mm, läuft er stattdessen gleichmäßig auf BLUNT zu – sofern er unten breit genug ist (ab 1,1 bis 1,4 mm),
    // sonst würde ein Klotz daraus
    const pipe = (h * BLUNT) / w, part = (v) => Math.max(0, Math.min(1, v));
    const end = steep && !nadel && (form === 'spitz' || form === 'helm') ? (part(pipe - 1.5) * part((w - 1.1) / 0.3) * BLUNT) / w : 0;
    const lv = [...ts].sort((a, b) => a - b).map((t) => [steep ? Math.max(end + (1 - end) * at(t), Math.min(1, tip((1 - t) * h) / w)) : at(t), (z1 + t * h) / U]);
    const m = loft(r, [[1, bottom], ...lv]);
    parts.push(m || up(z1));
  }
  return G.union3(parts);
}

/**
 * Teile in Modell-mm: Umrisse gedreht und verschoben, Höhen im Maßstab, zu Feines entfernt, zu Dünnes verstärkt.
 * at(x, y): Punkt in m -> mm; k: Höhenmaßstab aus hoehe.js (mm je m oder Funktion m -> mm); s: mm je m in der Fläche.
 */
export function placeParts(teile, at, s, k) {
  const list = [], up = toMM(k), even = typeof k !== 'function';
  for (const t of teile) {
    if (t.riss) {
      // Ansicht: s längs der Wand, z nach oben; die Tiefe steht quer dazu
      const o = at(...t.m), c = Math.cos((t.w * Math.PI) / 180), q = Math.sin((t.w * Math.PI) / 180);
      const e = at(t.m[0] + c, t.m[1] + q), L = Math.hypot(e[0] - o[0], e[1] - o[1]), dir = [(e[0] - o[0]) / L, (e[1] - o[1]) / L];
      const xs = t.riss.map((p) => p[0] * L), top = up(Math.max(...t.riss.map((p) => p[1])));
      const w = Math.max(t.tief * L, t.min || 0.6);
      const quad = (a, b, d) => [[a, -d / 2], [b, -d / 2], [b, d / 2], [a, d / 2]].map(([u, v]) => [o[0] + u * dir[0] - v * dir[1], o[1] + u * dir[1] + v * dir[0]]);
      const ring = quad(Math.min(...xs), Math.max(...xs), w);
      list.push({ t, ring, holes: [], box: mabr(ring), bb: boxOf(ring), z0: 0, z1: top, h: 0, top, w, grow: 0, wall: { o, dir, L, up, quad } });
      continue;
    }
    const ring = orient(t.r.map(([x, y]) => at(x, y)), true);
    if (ring.length < 3) continue;
    const box = mabr(ring);
    if (!box || box.short < 1e-3) continue;
    const top = t.z1 + (t.h || 0);
    let holes = (t.l || []).map((r) => orient(r.map(([x, y]) => at(x, y)), false));
    // Verwinkelt oder mit Innenhof: Es zählt die Dicke der Wand, und weglassen darf man so etwas nicht
    const thin = holes.length || Math.abs(area(ring)) < 0.62 * box.short * box.long;
    let w = thin ? Math.min(box.short, thick(G.poly2([ring, ...holes], 'NonZero'), box.short)) : box.short;
    // Zinnenkranz oder Brüstung: lieber eine volle Platte als ein dicker Ring
    if (holes.length && w < 0.6 && box.long < 6) { holes = []; w = box.short; }
    list.push({ t, ring, holes, box, bb: boxOf(ring), z0: up(t.z0), z1: up(t.z1), h: even ? (t.h || 0) * k : up(top) - up(t.z1), top: up(top), w, wide: thin && box.short >= DROP });
  }
  // Zu Feines fällt weg, nur die Spitze nicht: Was bis in die obersten 10 Prozent reicht, wird unten dicker statt entfernt
  const peak = Math.max(0, ...list.map((q) => q.top));
  const keep = list.filter((q) => q.t.fest || q.wide || q.w >= DROP || q.top >= 0.9 * peak);
  for (const q of keep) {
    if (q.wall) continue;
    // Wie weit ragt q frei auf? Oben zählt mit, was darauf sitzt; unten hält der höchste Nachbar, der daneben steht
    let near = 0, high = q.top;
    for (const o of keep) {
      if (o === q || !hit(q.bb, o.bb, 0.6)) continue;
      const inside = o.bb[0] > q.bb[0] - 0.05 && o.bb[1] > q.bb[1] - 0.05 && o.bb[2] < q.bb[2] + 0.05 && o.bb[3] < q.bb[3] + 0.05;
      const cx = (o.bb[0] + o.bb[2]) / 2, cy = (o.bb[1] + o.bb[3]) / 2, over = cx > q.bb[0] && cx < q.bb[2] && cy > q.bb[1] && cy < q.bb[3];
      if (over && o.top > q.top && o.z0 >= q.z0 - 1e-6) high = Math.max(high, o.top);
      else if (!inside && o.top < q.top - 1e-6) near = Math.max(near, o.top);
    }
    const free = high - Math.max(near, Math.min(q.z0, q.top)), need = q.t.min != null ? q.t.min : slim(free);
    q.grow = Math.max(0, (need - q.w) / 2);
    // Turm, der am Boden steht: höchstens RATIO-mal so hoch wie breit (nicht bei verwinkelten Grundrissen und Höfen)
    q.more = q.t.min != null || q.wide || q.z0 > 0.05 ? 0 : Math.max(0, (Math.min(TOWER, free / RATIO) - q.w) / 2 - q.grow);
  }
  // Dabei wachsen Türme, die dicht beieinander stehen, nicht zusammen (Marktkirche Goslar)
  for (const q of keep) {
    if (!(q.more > 0)) continue;
    for (const o of keep) {
      if (o === q || o.wall || o.z0 > 0.05 || o.top < 0.6 * q.top || !hit(q.bb, o.bb, 2 * TOWER)) continue;
      const gap = gapOf(q.ring, o.ring);
      if (gap > 0.02) q.more = Math.min(q.more, Math.max(0, (gap - APART) / 2 - Math.max(q.grow, o.grow)));
    }
  }
  for (const q of keep) if (q.more > 0) q.grow += q.more;
  // Was genau auf einem verstärkten Teil steht (Helm auf dem Turm), wächst mit
  for (const q of keep.slice().sort((a, b) => a.z0 - b.z0)) {
    if (!(q.z0 > 0) || q.wall) continue;
    for (const o of keep) {
      if (o === q || !(o.grow > q.grow)) continue;
      if (Math.abs(o.z1 - q.z0) < 0.6 && hit(q.bb, o.bb, 0) && q.w > 0.7 * o.w && q.w < 1.4 * o.w) q.grow = o.grow;
      // … ebenso ein Umgang rings um einen verbreiterten Turm (Leuchttürme), sonst verschwände er darin
      const x = (q.bb[0] + q.bb[2]) / 2, y = (q.bb[1] + q.bb[3]) / 2;
      if (o.more > 0 && q.z0 < o.z1 + 0.6 && q.w > 0.7 * o.w && q.w < 2.5 * o.w && x > o.bb[0] && x < o.bb[2] && y > o.bb[1] && y < o.bb[3]) q.grow = o.grow;
    }
  }
  return keep;
}

/**
 * Öffnungen einer Ansicht: Bleibt zwischen ihnen (oder am Rand) weniger als PIER mm stehen, werden sie schmaler;
 * was dann enger als 0,3 mm wäre, wird zugemauert. mm: mm je Einheit der Ansicht.
 */
function doors(t, mm) {
  const xs = t.riss.map((p) => p[0]), ends = [Math.min(...xs), Math.max(...xs)];
  const list = (t.loch || []).map((r) => { const x = r.map((p) => p[0]); return { r, a: Math.min(...x), b: Math.max(...x) }; }).sort((p, q) => p.a - q.a);
  const cut = list.map(() => [0, 0]);
  for (let i = 0; i <= list.length; i++) {
    const from = i ? list[i - 1].b : ends[0], to = i < list.length ? list[i].a : ends[1], lack = PIER / mm - (to - from);
    if (lack <= 0) continue;
    if (i && i < list.length) { cut[i - 1][1] = lack / 2; cut[i][0] = lack / 2; } else if (i) cut[i - 1][1] = lack; else cut[0][0] = lack;
  }
  return list.map(({ r, a, b }, i) => {
    const A = a + cut[i][0], B = b - cut[i][1];
    if (B - A < 0.3 / mm) return null;
    return cut[i][0] || cut[i][1] ? r.map(([x, z]) => [A + ((x - a) * (B - A)) / (b - a), z]) : r;
  }).filter(Boolean);
}

/** Wand aus einer Ansicht: Körper (Z in Schichten) und die Stellen, an denen sie am Boden steht. */
function wallOf(q, zb, zLow) {
  const { o, dir, L, up, quad } = q.wall, U = G.ZU;
  const map = (r) => r.map(([a, z]) => [a * L, (z <= 1e-6 ? zLow : zb + up(z)) / U]);
  const face = G.poly2([orient(map(q.t.riss), true), ...doors(q.t, L).map((r) => orient(map(r), false))], 'NonZero');
  if (face.isEmpty()) return null;
  const d = q.w + 2 * EPS, e = G.track(face.extrude(d));
  // Ansicht (längs, hoch, Tiefe) in die Karte drehen
  const m = [dir[0], dir[1], 0, 0, 0, 0, 1, 0, dir[1], -dir[0], 0, 0, o[0] - (dir[1] * d) / 2, o[1] + (dir[0] * d) / 2, 0, 1];
  const mesh = G.track(e.transform(m));
  // Wo steht sie auf? Schnitt der Ansicht dicht über dem Boden
  const zc = (zb + 0.02) / U, cut = G.inter2(face, G.rect2(4000, 0.02 / U, 0, zc)).toPolygons();
  const feet = cut.filter((r) => area(r) > 0).map((r) => { const b = boxOf(r); return quad(b[0], b[2], d); });
  return { mesh, ground: G.union2(feet.map((r) => G.poly2([r]))) };
}

/** Querschnitt eines Teils in der Höhe z (mm über dem Boden): Dächer werden nach oben schmaler. */
function sectionAt(o, z) {
  const t = o.h > 0 ? (z - o.z1) / o.h : 0;
  if (t <= 0) return o.cs;
  const c = Math.max(0.02, o.t.d === 'kuppel' ? Math.sqrt(Math.max(0, 1 - t * t)) : 1 - t), [x, y] = center(o.ring);
  return G.translate2(G.scale2(G.translate2(o.cs, -x, -y), c), x, y);
}

/**
 * Körper eines Wahrzeichens. list: Ergebnis von placeParts, zb: Boden im Modell (mm), zLow: so tief reichen die Wände
 * (mm, unter das tiefste Gelände am Bau; abgeschnitten wird in model.js).
 * Rückgabe: { mesh (Z in Schichten), foot (Grundriss von oben), ground (was am Boden steht), top (mm) } oder null.
 */
export function buildForm(list, zb, zLow) {
  const items = [];
  for (const q of list) {
    const c0 = G.poly2([q.ring, ...q.holes], 'NonZero');
    if (c0.isEmpty()) continue;
    const cs = G.offset2(c0, EPS + q.grow, q.ring.length > 9 ? 'Round' : 'Miter', 32);
    if (cs !== c0) G.free(c0);
    if (!cs.isEmpty()) items.push({ ...q, cs, bb: G.bounds2(cs) });
  }
  if (!items.length) return null;
  const solids = [], ground = [];
  for (const q of items) {
    if (q.wall) {
      const w = wallOf(q, zb, zLow);
      if (w) { solids.push(w.mesh); ground.push(w.ground); }
      continue;
    }
    let zu = zLow, onGround = true;
    if (q.z0 > 0.05) {
      if (q.t.offen) { zu = zb + q.z0; onGround = false; }
      else {
        // Was steht direkt unter der Unterkante?
        const below = items.filter((o) => o !== q && o.z0 < q.z0 - 0.02 && o.z1 + 0.6 * o.h > q.z0 - 0.45 && hit(o.bb, q.bb, 0.1)).map((o) => sectionAt(o, Math.min(q.z0, o.z1 + 0.45 > q.z0 ? o.z1 : q.z0)));
        const base = below.length ? G.union2(below) : null, a = q.cs.area();
        const wide = base ? G.offset2(base, REACH, 'Round') : null;
        const over = wide ? G.diff2(q.cs, wide) : q.cs;
        const share = base ? G.inter2(q.cs, base).area() / a : 0;
        // Was trägt in der Höhe z (mm über dem Boden)?
        const held = (z) => G.union2(items.filter((o) => o !== q && !o.wall && o.z0 < z - 0.05 && o.z1 + o.h > z && hit(o.bb, q.bb, 0.1)).map((o) => sectionAt(o, z)));
        if (share > 0.2) {
          zu = zb + q.z0 - Math.min(0.4, q.z0 / 2);
          onGround = false;
          if (over !== q.cs && over.area() > 0.02) {
            // auskragend: Schräge von 45 Grad aus Schichten, bis alles auf dem Teil darunter steht
            const st = [];
            for (let i = 1; i <= 60; i++) {
              const c = G.offset2(q.cs, -i * G.LAYER, 'Round', 24);
              if (c.isEmpty() || G.offset2(c, -0.2, 'Miter').isEmpty()) break; // dünner als eine Bahn: ein Punkt in der Luft
              const z = zb + q.z0 - i * G.LAYER;
              st.push(G.track(G.track(c.extrude(1.02)).translate([0, 0, z / G.ZU])));
              if (G.diff2(c, held(z - zb)).area() < 0.02) break;
              if (z < zLow) break;
            }
            if (st.length) solids.push(G.union3(st));
          }
        }
      }
    }
    const m = solidOf(q.cs, q.t.d, zu, zb + q.z1, q.h, q.t.w, q.t.nadel);
    if (m && !m.isEmpty()) solids.push(m);
    if (onGround) ground.push(q.cs);
  }
  if (!solids.length) return null;
  let mesh = G.track(G.union3(solids).simplify(0.002));
  const top = G.bbox3(mesh)[5], foot = G.union2(items.map((q) => q.cs));
  // Spitzen und schlanke Türme verstärken, aber nur über Durchfahrten: Torpfeiler bleiben schmal
  const open = Math.max(0, ...items.map((q) => (q.wall ? q.wall.up(Math.max(0, ...(q.t.loch || []).flat().map((p) => p[1]))) : q.t.offen ? q.z0 : 0)));
  const core = slimCores(mesh, zb + open);
  if (core) mesh = G.track(G.union3([mesh, core.mesh]).simplify(0.002));
  if (core && core.ground) ground.push(core.ground);
  return { mesh, foot: core ? G.union2([foot, core.foot]) : foot, ground: ground.length ? G.union2(ground) : foot, top };
}

// ---------------------------------------------------------------------------
// Bausteine für die selbst gebauten Formen (m)
// ---------------------------------------------------------------------------
/** Wand aus einer Ansicht: Mitte (x, y), Richtung w der Ansicht, Tiefe, Umriss [[s, z], …] (s = 0 in der Mitte), Löcher. */
export const riss = (x, y, w, tief, umriss, loch = [], min = 0.6) => ({ riss: umriss, loch, m: [x, y], w, tief, min, z0: 0, z1: Math.max(...umriss.map((p) => p[1])), h: 0, r: rect(x, y, Math.max(...umriss.map((p) => p[0])) - Math.min(...umriss.map((p) => p[0])), tief, w) });

/** Rechteck: Mitte, Länge in Richtung w (Grad gegen den Uhrzeigersinn ab Osten), Breite quer dazu. */
export function rect(cx, cy, l, b, w = 0) {
  const c = Math.cos((w * Math.PI) / 180), s = Math.sin((w * Math.PI) / 180);
  return [[-l / 2, -b / 2], [l / 2, -b / 2], [l / 2, b / 2], [-l / 2, b / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

/** Regelmäßiges Vieleck (Kreis: n = 24) mit Radius r; w dreht. */
export function round(cx, cy, r, n = 24, w = 0) {
  return Array.from({ length: n }, (_, i) => { const a = (w * Math.PI) / 180 + (2 * Math.PI * (i + 0.5)) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
}
