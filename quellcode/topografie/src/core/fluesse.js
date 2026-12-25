// fluesse.js – Flussnetz (seit 25.12.2026, Hinweis Lennart: „bei Europa ein riesiger Fluss und sonst keiner, teils hören sie
// einfach auf“). Aus vielen Linienstücken der Kartendaten werden durchgehende Flüsse von der Quelle bis zur Mündung:
//  - Jeder Fluss endet im Meer, in einem See, in einem größeren Fluss oder am Rand der geladenen Karte.
//  - Welche Flüsse auf die Karte kommen, entscheidet ihre Länge im Verhältnis zur Kartenbreite – nicht die Zoomstufe der Quelle.
//  - Zu jedem Punkt gehört die Strecke seit der Quelle (u, in Kartenbreiten): Damit wird der Fluss zur Mündung hin breiter.
// Große Karten (über 60 km): fertiges Netz aus Natural Earth (fluss_daten.js, gebaut von daten/fluesse_bauen.mjs).
// Kleine Karten: Linien aus OpenStreetMap, die immer flussabwärts zeigen (osmRivers). Geprüft an 8.400 echten Wegen von 152 deutschen
// Flüssen auf 2.700 Karten: Kein Stück fehlt, kein Fluss reißt ab.
// Ohne Geometriekern; läuft beim Laden der Daten (data.js). Lage im Tal, Gefälle und Farbe: fluss_modell.js.

export const KM = 111.32;
const D2R = Math.PI / 180;

export const NETZ = { // Anteile der Kartenbreite
  MAIN: 0.08, // so lang muss ein Fluss mindestens sein, der ins Meer mündet (sie kommen zuerst dran) …
  LONG: 0.15, // … ein Nebenfluss …
  ARM: 0.06, // … und ein Nebenarm (Rheindelta)
  LONE: 0.045, // In leeren Gegenden reicht so viel (Themse, Shannon und Tiber auf der Europakarte) …
  FAR: 0.05, // … leer heißt: So weit ringsum (knapp 1 cm) liegt noch kein Fluss
  SEEN: 0.05, // so viel davon muss auf der Karte liegen
  GAP: 0.015, // näher neben einem größeren Fluss gilt ein Fluss als doppelt (rund 2 mm auf der Karte) …
  SHARE: 0.45, // … wenn das für diesen Teil seiner Länge gilt: dann entfällt er
  ROOM: 0.03, // so viel Platz (rund 5 mm) braucht ein Nebenfluss neben den größeren – so verteilen sie sich über die Karte …
  FREE: 0.45, // … mindestens auf diesem Teil seiner Länge
  INK: 18, // zusammen höchstens so viele Kartenbreiten Fluss …
  MAX: 80, // … und so viele Flüsse, die längsten zuerst
  SMOOTH: 0.01, // Schlingen, die auf der Karte kleiner als etwa eineinhalb Millimeter wären, werden geglättet
  PIPE: 0.012, // unterirdische Stücke (Rohr, Stollen) bis zu dieser Länge (knapp 2 mm) werden immer gezeichnet
  EDGE: 0.3, // Fluss, der von außen kommt und dessen Quelle die Daten nicht kennen (OpenStreetMap): so weit von der Quelle
  // Lücken in OpenStreetMap: An Wehren und Kraftwerken fehlt oft ein Stück Fluss (bridged)
  GAP_KM: 0.3, // unter demselben Namen so weit (km) überbrückt …
  NEAR: 0.005, // … sonst so weit (Anteil der Kartenbreite, knapp 1 mm), mindestens 15 m
  AGAIN: 3, // fängt ein Fluss so nah (km) am Ende eines gleichnamigen an (See, Kanal dazwischen), geht er so breit weiter, wie er war
};

/** Abstand (km) von Punkt p zur Strecke a–b, dazu t (0 … 1). Punkte [lon, lat]. */
export function toSeg(p, a, b) {
  const kx = KM * Math.cos(p[1] * D2R), ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * KM, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * KM;
  const q = dx * dx + dy * dy, t = q > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
  return [Math.hypot(ax + t * dx, ay + t * dy), t];
}
export const kmOf = (a, b) => Math.hypot((b[0] - a[0]) * KM * Math.cos(((a[1] + b[1]) / 2) * D2R), (b[1] - a[1]) * KM);
export const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Punkte im Gitter (Zellen von cell Grad); near(a, b, km, fn): alle Punkte, deren Zelle die Strecke a–b mit Abstand km streift. */
export function bins(points, cell) {
  const M = new Map(), key = (i, j) => i * 100003 + j;
  points.forEach((p, k) => { const q = key(Math.floor(p[0] / cell), Math.floor(p[1] / cell)); if (M.has(q)) M.get(q).push(k); else M.set(q, [k]); });
  return (a, b, km, fn) => {
    const dy = km / KM, dx = dy / Math.max(0.05, Math.cos(Math.min(89, Math.max(Math.abs(a[1]), Math.abs(b[1])) + dy) * D2R));
    const i1 = Math.floor((Math.max(a[0], b[0]) + dx) / cell), j1 = Math.floor((Math.max(a[1], b[1]) + dy) / cell);
    for (let i = Math.floor((Math.min(a[0], b[0]) - dx) / cell); i <= i1; i++) for (let j = Math.floor((Math.min(a[1], b[1]) - dy) / cell); j <= j1; j++) { const l = M.get(key(i, j)); if (l) for (const k of l) fn(k); }
  };
}

/** Kleinster Eintrag zuerst: [Wert, …]. */
export class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(x) { const a = this.a; a.push(x); for (let i = a.length - 1; i;) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], l = a.pop();
    if (a.length) { a[0] = l; for (let i = 0; ;) { const x = 2 * i + 1, y = x + 1; let m = i; if (x < a.length && a[x][0] < a[m][0]) m = x; if (y < a.length && a[y][0] < a[m][0]) m = y; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
}

/**
 * Knoten und Kanten aus Linien [{ pts, name, … }]: Enden, die eine andere Linie berühren (oder fast, höchstens snapOf(Linie, Ende)
 * km, Ende 0 = Anfang), werden mit ihr verbunden; mitten in einer Linie wird sie dort geteilt. startsAtEnds: Anfänge nur an Enden.
 * exact: so nah (km) gilt es als Berührung, tiny: kürzere Stücke fallen weg.
 * Rückgabe: { E: [{ a, b, pts, len, line }], adj: Knoten → Kanten, pos: Knoten → Ort }
 */
export function riverGraph(L, snapOf, { startsAtEnds = false, exact = 0.03, tiny = 0.05 } = {}) {
  const uf = [], find = (a) => { while (uf[a] !== a) a = uf[a] = uf[uf[a]]; return a; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) uf[a] = b; }, node = () => { uf.push(uf.length); return uf.length - 1; };
  const ends = [], cuts = L.map(() => []);
  let max = 0;
  L.forEach((l, i) => { for (const e of [0, 1]) { const s = snapOf(l, e); if (s > max) max = s; ends.push({ line: i, e, p: l.pts[e ? l.pts.length - 1 : 0], n: node(), best: s, reach: s, hit: null, zero: [], link: null }); } });
  const near = bins(ends.map((q) => q.p), Math.min(0.1, Math.max(0.002, max / 30)));
  L.forEach((l, j) => {
    const n = l.pts.length - 1;
    for (let s = 0; s < n; s++) near(l.pts[s], l.pts[s + 1], max, (k) => {
      const E = ends[k];
      if (E.line === j) return;
      const [d, t] = toSeg(E.p, l.pts[s], l.pts[s + 1]);
      if (d < exact) { E.zero.push([j, s + t]); return; }
      if (d >= E.best || (startsAtEnds && E.e === 0 && kmOf(at(l.pts[s], l.pts[s + 1], t), l.pts[n]) > 0.3)) return;
      E.best = d; E.hit = [j, s + t];
    });
  });
  // Berührt ein Ende eine Linie genau, gilt das. Eine Lücke zählt, wenn es sonst nicht weitergeht: Dort enden nur weitere Linien
  // (bei Anfängen: Dort fangen nur weitere an) – oder sie ist winzig.
  const connect = (E, [j, w], gap) => {
    const l = L[j], n = l.pts.length - 1, s = Math.min(n - 1, Math.floor(w));
    let p = at(l.pts[s], l.pts[s + 1], w - s);
    if (gap) { const d0 = kmOf(E.p, l.pts[0]), d1 = kmOf(E.p, l.pts[n]); if (Math.min(d0, d1) < E.reach) p = l.pts[d0 < d1 ? 0 : n]; } // lieber an ein Ende der Linie
    const k = kmOf(p, l.pts[0]) < tiny ? 2 * j : kmOf(p, l.pts[n]) < tiny ? 2 * j + 1 : -1;
    // am Ende der anderen Linie: derselbe Knoten, sonst wird sie dort geteilt
    if (k >= 0) join(E.n, ends[k].n); else cuts[j].push([w, E.n, p]);
    if (gap && !(k >= 0 && ends[k].link === E.p)) E.link = k >= 0 ? ends[k].p : p;
  };
  for (const E of ends) {
    for (const h of E.zero) connect(E, h, false);
    if (!E.hit) continue;
    const dead = E.zero.every(([j, w]) => (E.e ? w > L[j].pts.length - 1 - 1e-6 : w < 1e-6));
    if (!E.zero.length || (startsAtEnds ? dead : E.best < 10 * exact)) connect(E, E.hit, true);
  }
  const edges = [];
  L.forEach((l, i) => {
    const a = ends[2 * i], b = ends[2 * i + 1], pts = l.pts, C = [[0, a.n, pts[0]], ...cuts[i].sort((x, y) => x[0] - y[0]), [pts.length - 1, b.n, pts[pts.length - 1]]];
    for (let k = 0; k + 1 < C.length; k++) {
      const [w0, n0, p0] = C[k], [w1, n1, p1] = C[k + 1], line = [p0];
      for (let s = Math.floor(w0) + 1; s < w1; s++) line.push(pts[s]);
      line.push(p1);
      if (k === 0 && a.link) line.unshift(a.link);
      if (k + 2 === C.length && b.link) line.push(b.link);
      let len = 0;
      for (let s = 1; s < line.length; s++) len += kmOf(line[s - 1], line[s]);
      if (len < tiny) join(n0, n1); else edges.push({ a: n0, b: n1, pts: line, len, line: i });
    }
  });
  for (const e of edges) { e.a = find(e.a); e.b = find(e.b); }
  const E = edges.filter((e) => e.a !== e.b), adj = new Map(), pos = new Map(), add = (n, e) => { if (adj.has(n)) adj.get(n).push(e); else adj.set(n, [e]); };
  for (const e of E) { add(e.a, e); add(e.b, e); pos.set(e.a, e.pts[0]); pos.set(e.b, e.pts[e.pts.length - 1]); }
  return { E, adj, pos };
}

/**
 * Durchgehende Flüsse aus einem Netz, dessen Kanten flussabwärts zeigen (a → b). seed(Knoten): Aufschlag einer Mündung (km) –
 * verzweigt sich ein Fluss, ist der Arm mit dem kürzeren Weg der Hauptarm. extra(Knoten): Punkt, bis zu dem die Mündung reicht.
 * nameOf(Kante): Name des Stücks, under(Kante): liegt unter der Erde.
 * Rückgabe: [{ name, pts (Quelle → Mündung), km: [Strecke seit der Quelle je Punkt], under: [[von, bis] Punkte unter der Erde], len,
 * arm, top, end }], die längsten zuerst.
 * Ein Nebenarm beginnt am größeren Fluss, also gleich breiter.
 */
export function riverStems({ E, adj }, { seed = () => 0, extra = () => null, nameOf = () => '', under = () => false } = {}) {
  const dist = new Map(), down = new Map(), done = new Set(), order = [], H = new Heap();
  // An einer Gabelung geht es unter demselben Namen weiter (Mississippi, nicht der kürzere Bayou)
  const turn = (e) => { const es = adj.get(e.a), on = (q) => { const v = nameOf(q); return v && es.some((x) => x.b === e.a && nameOf(x) === v); }; return es.some((q) => q !== e && q.a === e.a && on(q)) && !on(e) ? 500 : 0; };
  for (const [n, es] of adj) if (es.every((e) => e.b === n)) { const v = seed(n); dist.set(n, v); H.push([v, n]); }
  const walk = () => {
    while (H.size) {
      const [d, n] = H.pop();
      if (done.has(n)) continue;
      done.add(n); order.push(n);
      for (const e of adj.get(n)) { if (e.b !== n || done.has(e.a)) continue; const v = d + e.len + turn(e); if (!(dist.get(e.a) <= v)) { dist.set(e.a, v); down.set(e.a, e); H.push([v, e.a]); } }
    }
  };
  walk();
  // Ringe ohne Mündung (Kanäle, Arme, die im Kreis führen): abwärts bis in den Ring, dort liegt die Mündung
  for (const n0 of adj.keys()) if (!done.has(n0)) {
    let n = n0;
    for (const seen = new Set(); !seen.has(n);) { seen.add(n); const e = adj.get(n).find((q) => q.a === n); if (e) n = e.b; }
    H.push([0, n]); walk();
  }
  // längster Lauf oberhalb jedes Knotens; ihm folgt der Hauptfluss – außer ein anderer Zufluss heißt wie der Fluss unterhalb und ist
  // nicht viel kürzer (Oder statt Warthe, Elbe statt Moldau, Seine statt Marne)
  const up = new Map(), from = new Map(), same = new Map();
  for (let i = order.length - 1; i >= 0; i--) {
    const n = order[i], e = down.get(n);
    if (!up.has(n)) up.set(n, 0);
    if (same.has(n) && same.get(n)[0] >= 0.7 * up.get(n)) from.set(n, same.get(n)[1]);
    if (!e) continue;
    const v = up.get(n) + e.len, d = down.get(e.b), name = nameOf(e);
    if (!(up.get(e.b) >= v)) { up.set(e.b, v); from.set(e.b, n); }
    if (d && name && nameOf(d) === name && !(same.has(e.b) && same.get(e.b)[0] >= v)) same.set(e.b, [v, n]);
  }
  const out = [];
  const run = (top, off, first) => {
    const pts = [], km = [], names = new Map(), low = [];
    const add = (e) => { const nm = nameOf(e); if (nm) names.set(nm, (names.get(nm) || 0) + e.len); if (under(e)) { const a = Math.max(0, pts.length - 1), b = a + e.pts.length - 1, l = low[low.length - 1]; if (l && l[1] === a) l[1] = b; else low.push([a, b]); } e.pts.forEach((p, i) => { if (i === 0 && pts.length) return; km.push(pts.length ? km[km.length - 1] + kmOf(pts[pts.length - 1], p) : off); pts.push(p); }); };
    let n = top;
    if (first) { add(first); n = first.b; }
    // abwärts, solange dieser Lauf der Hauptfluss ist
    for (let e = first && !fed.delete(n) ? null : down.get(n); e; e = down.get(n)) { add(e); if (from.get(e.b) !== n) { n = null; break; } n = e.b; }
    if (pts.length < 2) return;
    if (n != null && (down.has(n) || first && n !== first.b && from.has(n))) n = null;
    const x = n != null ? extra(n) : null;
    if (x) { km.push(km[km.length - 1] + kmOf(pts[pts.length - 1], x)); pts.push(x); }
    const own = [...names].sort((a, b) => b[1] - a[1])[0];
    out.push({ name: own ? own[0] : '', pts, km, under: low, len: km[km.length - 1] - off, arm: off > 0, top, end: n });
  };
  // Kanten, die nicht zum Weg des Hauptarms gehören; fed: Knoten, an denen es nur mit einem solchen Arm weitergeht
  const arms = E.filter((e) => down.get(e.a) !== e && done.has(e.a) && done.has(e.b)), fed = new Set(arms.map((e) => e.b).filter((n) => up.get(n) === 0 && down.has(n)));
  for (const n of order) if (up.get(n) === 0 && down.has(n) && !fed.has(n)) run(n, 0, null);
  for (const e of arms) run(e.a, 0.6 * up.get(e.a), e);
  return out.sort((a, b) => b.len - a.len);
}

/**
 * Lücken schließen. Linien aus OpenStreetMap hängen an gemeinsamen Punkten zusammen; hört eine im Nichts auf, geht es mit einem geraden
 * Stück weiter: zu einer Linie, die in der Nähe im Nichts anfängt (gleicher Name: bis wide km, sonst bis snap km), oder in eine Linie, die
 * höchstens snap km daneben liegt. Nicht, wenn das Wasser dann im Kreis liefe. Rückgabe: L mit den neuen Stücken am Ende.
 */
function bridged(lines, snap, wide) {
  const L = lines.slice(), last = (i) => L[i].pts.length - 1, key = (p) => `${p[0]},${p[1]}`, on = new Map(); // on: Ort → [Linie, Punkt]
  const enter = (i) => L[i].pts.forEach((p, k) => { const q = key(p); if (on.has(q)) on.get(q).push([i, k]); else on.set(q, [[i, k]]); });
  L.forEach((_, i) => enter(i));
  // lose Enden (tail: dort hört alles auf) und lose Anfänge (dort fängt alles an): [{ p, lines, names }]
  const loose = (tail) => {
    const M = new Map(), end = (i) => (tail ? last(i) : 0);
    L.forEach((l, i) => {
      const p = l.pts[end(i)], k = key(p);
      if (!on.get(k).every(([j, m]) => m === end(j))) return;
      if (!M.has(k)) M.set(k, { p, lines: [], names: new Set() });
      M.get(k).lines.push(i);
      if (l.name) M.get(k).names.add(l.name);
    });
    return [...M.values()];
  };
  // Kommt das Wasser von den Stellen from ([Linie, Punkt]) irgendwann ans Ende einer der Linien to?
  const flows = (from, to) => {
    const seen = new Map(), todo = [], go = (i, k) => { if (!(seen.get(i) <= k)) { seen.set(i, k); todo.push([i, k]); } };
    for (const [i, k] of from) go(i, k);
    while (todo.length) {
      const [i, k0] = todo.pop();
      if (to.includes(i)) return true;
      for (let k = k0; k <= last(i); k++) for (const [j, m] of on.get(key(L[i].pts[k]))) if (j !== i && m < last(j)) go(j, m);
    }
    return false;
  };
  const link = (a, b, name) => { L.push({ pts: [a, b], name }); enter(L.length - 1); };
  const E = loose(true), S = loose(false), far = Math.max(snap, wide), pairs = [], used = new Set();
  const near = bins(S.map((q) => q.p), 0.02);
  for (const e of E) near(e.p, e.p, far, (k) => { const d = kmOf(e.p, S[k].p), name = [...e.names].find((n) => S[k].names.has(n)); if (d < (name ? far : snap)) pairs.push([name ? d : 3 * d, e, S[k], name || '']); });
  // jedes Ende einmal; danach Anfänge, die leer ausgingen (zwei Abflüsse an einem Wehr)
  pairs.sort((a, b) => a[0] - b[0]);
  for (const k of [1, 2]) for (const pair of pairs) if (!used.has(pair[k]) && !flows(pair[2].lines.map((i) => [i, 0]), pair[1].lines)) { used.add(pair[1]).add(pair[2]); link(pair[1].p, pair[2].p, pair[3]); }
  const open = E.filter((e) => !used.has(e)), hits = open.map(() => []), beside = bins(open.map((e) => e.p), 0.02);
  lines.forEach((l, j) => { for (let i = 0; i < last(j); i++) beside(l.pts[i], l.pts[i + 1], snap, (k) => { if (open[k].lines.includes(j)) return; const [d, t] = toSeg(open[k].p, l.pts[i], l.pts[i + 1]); if (d < snap) hits[k].push([d, [j, i + 1], at(l.pts[i], l.pts[i + 1], t)]); }); });
  open.forEach((e, k) => { const h = hits[k].sort((a, b) => a[0] - b[0]), q = h.length && h[0][0] > 0.002 ? h.find(([, j]) => !flows([j], e.lines)) : null; if (q) link(e.p, q[2], ''); });
  return L;
}

/** Linien aus OpenStreetMap (zeigen flussabwärts) zu Flüssen verbinden: [{ pts, name, under }] → riverStems. snap, wide: Lücken (km). */
export function riverNet(lines, snap = 0.015, wide = 0) {
  const L = bridged(lines.filter((l) => l.pts.length > 1), snap, wide);
  return L.length ? riverStems(riverGraph(L, () => 0.015, { exact: 0.002, tiny: 0.004 }), { nameOf: (e) => L[e.line].name || '', under: (e) => !!L[e.line].under }) : [];
}

/** Linie vereinfachen (Douglas-Peucker), Toleranz tol in Grad Breite; Rückgabe: Nummern der Punkte, die bleiben. */
export function thin(pts, tol) {
  const keep = new Uint8Array(pts.length), st = [[0, pts.length - 1]], kx = Math.cos(pts[0][1] * D2R);
  keep[0] = keep[pts.length - 1] = 1;
  while (st.length) {
    const [i, j] = st.pop();
    let m = -1, best = tol;
    const ax = pts[i][0] * kx, ay = pts[i][1], dx = pts[j][0] * kx - ax, dy = pts[j][1] - ay, q = dx * dx + dy * dy;
    for (let k = i + 1; k < j; k++) { const px = pts[k][0] * kx - ax, py = pts[k][1] - ay, t = q > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / q)) : 0, d = Math.hypot(px - t * dx, py - t * dy); if (d > best) { best = d; m = k; } }
    if (m > 0) { keep[m] = 1; st.push([i, m], [m, j]); }
  }
  return pts.map((_, k) => k).filter((k) => keep[k]);
}

// ---------------------------------------------------------------- Netz für große Karten (fluss_daten.js)
/** Zeichenvorrat der Daten: die erste Hälfte schließt eine Zahl ab, bei der zweiten geht sie weiter. Schrittweite in Grad. */
export const PACK = (() => { let s = ''; for (let c = 33; c < 127; c++) { const z = String.fromCharCode(c); if (!'"\'`\\<>&$'.includes(z)) s += z; } return s; })();
export const STEP = 0.002;

/** Zeichenkette → [{ pts, off (km bis zur Quelle am ersten Punkt, bei Nebenarmen), sea (mündet ins Meer), box: [w, s, e, n] }] */
export function unpackRivers(str) {
  const code = new Int16Array(128).fill(-1), Z = PACK.length / 2, out = [];
  for (let i = 0; i < PACK.length; i++) code[PACK.charCodeAt(i)] = i;
  let at = 0;
  const num = () => { let v = 0, m = 1; for (;;) { const c = code[str.charCodeAt(at++)]; if (c < Z) return v + c * m; v += (c - Z) * m; m *= Z; } }, sig = () => { const v = num(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  while (at < str.length) {
    const n = num(), o = num(), pts = [], box = [Infinity, Infinity, -Infinity, -Infinity];
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) { x += sig(); y += sig(); const p = [x * STEP, y * STEP]; pts.push(p); if (p[0] < box[0]) box[0] = p[0]; if (p[1] < box[1]) box[1] = p[1]; if (p[0] > box[2]) box[2] = p[0]; if (p[1] > box[3]) box[3] = p[1]; }
    out.push({ pts, off: o >> 1, sea: o % 2 === 1, box });
  }
  return out;
}

/** Linie glätten: alle s/2 km ein Punkt, jeder als Mittel über ± s (Glocke); Anfang und Ende bleiben. Rückgabe [Punkte, km]. */
function calm(pts, km, s) {
  const len = km[km.length - 1] - km[0], n = Math.min(20000, Math.ceil(len / (s / 2)));
  if (n < 4) return [pts, km];
  const P = [], K = [];
  for (let i = 0, q = 0; i <= n; i++) { const v = km[0] + (len * i) / n; while (q + 2 < km.length && km[q + 1] < v) q++; const d = km[q + 1] - km[q]; P.push(at(pts[q], pts[q + 1], d > 0 ? Math.max(0, Math.min(1, (v - km[q]) / d)) : 0)); K.push(v); }
  const w = [6, 4, 1];
  return [P.map((p, i) => { let x = 0, y = 0, g = 0; const m = Math.min(2, i, n - i); for (let k = -m; k <= m; k++) { const f = w[Math.abs(k)]; x += f * P[i + k][0]; y += f * P[i + k][1]; g += f; } return [x / g, y / g]; }), K];
}
/** Teile eines Flusses { pts, km, sea, arm } im Bereich box, je mit einem Punkt davor und danach; geglättet (smooth) und ausgedünnt (tol, Grad). */
function pieces(r, box, W, smooth, tol) {
  const out = [], n = r.pts.length;
  for (let i = 0; i + 1 < n; i++) {
    if (!crosses(r.pts[i], r.pts[i + 1], box)) continue;
    let j = i + 1;
    while (j + 1 < n && crosses(r.pts[j], r.pts[j + 1], box)) j++;
    const [P, K] = calm(r.pts.slice(i, j + 1), r.km.slice(i, j + 1), smooth * W), k = thin(P, tol), end = j + 1 === n;
    out.push({ pts: k.map((q) => P[q]), u: k.map((q) => +(K[q] / W).toFixed(4)), ...(end ? { end: true } : {}), ...(end && r.sea ? { sea: true } : {}), ...(r.arm ? { arm: true } : {}) });
    i = j;
  }
  return out;
}
/** Streift die Strecke a–b den Bereich [s, w, n, e]? (grob: ihr Kasten) */
const crosses = (a, b, [s, w, n, e]) => Math.max(a[0], b[0]) >= w && Math.min(a[0], b[0]) <= e && Math.max(a[1], b[1]) >= s && Math.min(a[1], b[1]) <= n;

/**
 * Flüsse für eine Karte auswählen und zuschneiden. net: [{ pts, off | km, box?, arm? }], die längsten zuerst; box: Bereich der Daten
 * [s, w, n, e], view: Bereich der Karte (danach richtet sich die Auswahl), groundW: Kartenbreite in Metern.
 * Rückgabe: [{ pts, u: [Strecke seit der Quelle in Kartenbreiten], end?: letzter Punkt ist die Mündung, sea?: im Meer, arm?: Nebenarm }]
 */
export function pickRivers(net, box, groundW, view = box) {
  const W = groundW / 1000, N = NETZ, out = [], tol = (0.0005 * W) / KM;
  const inn = (p, b) => p[1] >= b[0] && p[1] <= b[2] && p[0] >= b[1] && p[0] <= b[3];
  // Belegt: Zellen (halb so breit wie GAP), in denen schon ein größerer Fluss liegt; ring: Nachbarzellen bis ROOM
  const kx = Math.cos((((view[0] + view[2]) / 2) * Math.PI) / 180), c = (0.5 * N.GAP * W) / KM, taken = new Set(), cellOf = (p) => Math.floor((p[0] * kx) / c) * 1e6 + Math.floor(p[1] / c);
  const rings = (room) => { const l = [], R = (2 * room) / N.GAP, n = Math.floor(R); for (let dx = -n; dx <= n; dx++) for (let dy = -n; dy <= n; dy++) if (Math.hypot(dx, dy) <= R) l.push([dx * 1e6 + dy, Math.hypot(dx, dy) < 1.9]); return l.sort((a, b) => b[1] - a[1]); };
  const ring = rings(N.ROOM);
  // Mehrere Karten nebeneinander: entsprechend mehr Flüsse
  const more = Math.max(1, ((view[2] - view[0]) * KM * (view[3] - view[1]) * KM * kx) / (W * W));
  const kmOn = (r) => { const km = [r.off || 0]; for (let i = 1; i < r.pts.length; i++) km.push(km[i - 1] + kmOf(r.pts[i - 1], r.pts[i])); return km; };
  // Den sichtbaren Lauf in kleinen Schritten abgehen: fn(Zelle, Schrittlänge in km)
  const walk = (r, km, fn, i0 = 0) => {
    for (let i = i0 + 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      if (!crosses(a, b, view)) continue;
      const d = km[i] - km[i - 1], m = Math.max(1, Math.ceil(d / (0.35 * N.GAP * W)));
      for (let k = 0; k < m; k++) { const p = at(a, b, (k + 0.5) / m); if (inn(p, view)) fn(cellOf(p), d / m); }
    }
  };
  const chosen = [];
  let ink = 0;
  for (const r of [...net.filter((q) => q.sea && !q.off), ...net.filter((q) => !q.sea || q.off)]) {
    if (chosen.length >= N.MAX * more || ink > N.INK * more) break;
    if (r.box && (r.box[0] > box[3] || r.box[2] < box[1] || r.box[1] > box[2] || r.box[3] < box[0])) continue;
    const km = kmOn(r), len = km[km.length - 1] - km[0];
    if (len < (km[0] ? N.ARM : r.sea ? N.MAIN : N.LONG) * W) continue;
    // Was sieht man davon, und wie viel liegt dicht neben einem größeren Fluss?
    let seen = 0, twin = 0, tight = 0; const cells = [];
    walk(r, km, (q, d) => { const hit = ring.find(([v]) => taken.has(q + v)); seen += d; if (hit) { tight += d; if (hit[1]) twin += d; } cells.push(q); });
    if (seen < N.SEEN * W || twin > N.SHARE * seen || (!km[0] && !r.sea && seen - tight < N.FREE * seen)) continue;
    for (const q of cells) taken.add(q);
    ink += seen / W;
    chosen.push({ r, km, i0: 0 });
  }
  // Kein Fluss endet im Nichts: Mündet er in einen, der nicht ausgewählt ist, kommt dessen Unterlauf dazu
  const D = 0.006 * W, dist = (p, r, i0 = 0) => { let best = Infinity, at0 = 0; for (let i = i0 + 1; i < r.pts.length; i++) { const [d] = toSeg(p, r.pts[i - 1], r.pts[i]); if (d < best) { best = d; at0 = i - 1; } } return [best, at0]; };
  for (let k = 0; k < chosen.length && k < 400; k++) {
    const { r } = chosen[k], p = r.pts[r.pts.length - 1];
    if (r.sea || !inn(p, box) || chosen.some((q) => q.r !== r && dist(p, q.r, q.i0)[0] < D)) continue;
    let best = 1.5, hit = null;
    for (const q of net) { if (q === r || (q.box && (q.box[0] > p[0] + 0.03 || q.box[2] < p[0] - 0.03 || q.box[1] > p[1] + 0.03 || q.box[3] < p[1] - 0.03))) continue; const [d, i] = dist(p, q); if (d < best && i < q.pts.length - 2) { best = d; hit = { r: q, km: kmOn(q), i0: i }; } }
    if (!hit) continue;
    const was = chosen.find((q) => q.r === hit.r);
    if (was) was.i0 = Math.min(was.i0, hit.i0); else chosen.push(hit);
  }
  // Leere Gegenden: der jeweils längste Fluss dort, auch wenn er kürzer ist
  for (const { r, km, i0 } of chosen) walk(r, km, (q) => taken.add(q), i0);
  const wide = rings(N.FAR);
  for (const r of net) {
    if (!r.sea || r.off || (r.box && (r.box[0] > view[3] || r.box[2] < view[1] || r.box[1] > view[2] || r.box[3] < view[0]))) continue;
    const km = kmOn(r), len = km[km.length - 1];
    if (len < N.LONE * W || len >= N.MAIN * W) continue;
    let seen = 0, near = false; const cells = [];
    walk(r, km, (q, d) => { seen += d; near = near || wide.some(([v]) => taken.has(q + v)); cells.push(q); });
    if (near || seen < 0.9 * len) continue;
    for (const q of cells) taken.add(q);
    chosen.push({ r, km, i0: 0 });
  }
  for (const { r, km, i0 } of chosen) out.push(...pieces({ pts: r.pts.slice(i0), km: km.slice(i0), sea: r.sea, arm: km[0] > 0 }, box, W, N.SMOOTH, tol));
  return out;
}

/**
 * Flüsse aus OpenStreetMap: ways [{ pts, w: 1 Fluss, 0,8 Kanal, 0,6 Bach, name, under: unter der Erde }] zeigen flussabwärts und werden
 * zu durchgehenden Flüssen verbunden, auf box [s, w, n, e] zugeschnitten. Kanäle und Bäche behalten eine feste Breite (k). Rückgabe wie
 * pickRivers.
 */
export function osmRivers(ways, box, groundW) {
  const W = groundW / 1000, out = [], [s, w, n, e] = box, all = [];
  for (const k of [1, 0.8, 0.6]) for (const r of riverNet(ways.filter((q) => (q.w || 1) === k), ...(k === 1 ? [Math.max(0.015, NETZ.NEAR * W), NETZ.GAP_KM] : []))) all.push([k, r]);
  const outside = ({ arm, pts: [p] }) => !arm && (p[0] <= w || p[0] >= e || p[1] <= s || p[1] >= n);
  const lastOf = (r) => r.pts[r.pts.length - 1], near = bins(all.map(([, r]) => lastOf(r)), 0.05), known = new Map();
  /** Strecke (km), die ein Fluss an seinem ersten Punkt schon hinter sich hat, soweit sie nicht in den Daten steckt */
  const before = (r) => {
    if (known.has(r)) return known.get(r);
    known.set(r, 0); // falls es im Kreis geht
    // Kommt er von außen, kennen die Daten seine Quelle nicht: Er ist dann schon ein Stück gewachsen
    let v = r.arm ? (NETZ.EDGE / 2) * W : outside(r) ? NETZ.EDGE * W : 0;
    if (!v && r.name) {
      let prev = null;
      near(r.pts[0], r.pts[0], NETZ.AGAIN, (i) => { const q = all[i][1]; if (q !== r && q.name === r.name && (!prev || q.len > prev.len) && kmOf(lastOf(q), r.pts[0]) < NETZ.AGAIN) prev = q; });
      if (prev) v = before(prev) + prev.km[prev.km.length - 1];
    }
    known.set(r, v);
    return v;
  };
  for (const [k, r] of all) {
    const from = k === 1 ? before(r) : 0, km = from ? r.km.map((v) => v + from) : r.km, last = r.pts.length - 1; // Kanäle und Bäche: feste Breite
    // Unter der Erde: nicht am Anfang (die Quelle liegt dort, wo der Bach ans Licht kommt) und nicht lang. Ein Fluss, der sonst zu sehen
    // ist, geht trotzdem durch: Die Nahe fließt 1,9 km unter Idar-Oberstein, und der Inn ist in Innsbruck auf 14 km als Rohr eingetragen.
    let a = 0; const parts = [], far = outside(r), open = r.len - r.under.reduce((v, [i, j]) => v + r.km[j] - r.km[i], 0);
    for (const [i, j] of r.under) { const d = r.km[j] - r.km[i]; if (k === 1 && far) break; if (i === 0 || (d > NETZ.PIPE * W && (k < 1 || d > open))) { if (i > a) parts.push([a, i]); a = j; } }
    if (a < last) parts.push([a, last]);
    for (const [i, j] of parts) out.push(...pieces({ pts: r.pts.slice(i, j + 1), km: km.slice(i, j + 1), arm: r.arm }, box, W, 0.002, (0.0002 * W) / KM).map((q) => { if (j < last) delete q.end; return k === 1 ? q : { ...q, k }; }));
  }
  return out;
}
