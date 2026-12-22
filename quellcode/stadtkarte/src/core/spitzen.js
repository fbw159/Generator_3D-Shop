// spitzen.js – Turmspitzen, die der Drucker auch wirklich druckt (seit 3.3).
//
// Arachne, der Wandgenerator unserer Projektdateien (druck.js), legt in jede Fläche Bahnen passender Breite. Eine
// rundliche Fläche unter rund 0,7 mm ist ihm zu klein: Für einen Ring reicht sie nicht, und eine Linie hätte dort keine
// Länge – also lässt er sie weg. Ein spitzer Turmhelm endet im Druck deshalb zu früh. Gemessen am 22.12.2026 mit einem
// Probeschnitt: Kölner Dom 3,6 mm, Petrikirche Rostock 2 mm; über dem schmalen Hals einer Haube fehlten Schichten.
//
// slimCores() geht einen Körper Schicht für Schicht von oben nach unten durch, so wie ihn der Slicer schneidet, und steckt
// in Spitzen und schlanke Türme einen achteckigen Kern: 0,76 mm dick, bei hohen Türmen nach unten kräftiger (bis 1,1 mm),
// damit sie nicht abbrechen. Auf einem breiten Turmdach sieht das aus wie ein Turmknauf, ein steiler Helm endet stumpf.
// Die Höhe ändert sich dadurch nicht. Firste, Mauern und Pfeiler unter einem Dach bleiben, wie sie sind: Dort findet
// Arachne eine Linie.
import * as G from './geo.js';

const TIP = 0.76; // mm: Kern an der Spitze (ab 0,68 mm legt Arachne einen Ring, der Rest ist Reserve)
const FULL = 1.1; // mm: dicker muss kein Turm werden
const SLIM = 4; // mm: so hoch darf ein Türmchen mit TIP allein stehen, darunter wird es kräftiger
const GROW = 0.05; // mm je mm
const need = (d) => Math.min(FULL, TIP + GROW * Math.max(0, d - SLIM));
const LONG = 1.6; // länger als das 1,6-Fache der nötigen Dicke: Wand oder First, kein Turm
const LEAST = 2; // Schichten: Fehlt an der Spitze nur eine, bekommt sie keinen Kern
const GAP = 0.098; // mm: Fugen bis hierhin schließt der Slicer selbst (slice_closing_radius 0,049 mm)
const FOOT = 5; // Schichten: So weit über dem Boden wird ein Turm nur verstärkt, wenn er sonst gar nicht gedruckt würde

const area = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inRing = (r, x, y) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Umriss einer Schicht: Fläche, größte Ausdehnung, Mitte und ob er rundlich ist (kein Splitter, kein First). */
function shape(r) {
  const A = area(r);
  let x = 0, y = 0, a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n], k = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k;
    a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]);
  }
  const long = Math.max(c - a, d - b);
  return { r, A, long, round: A >= 0.3 * long * long, c: A > 1e-7 ? [x / (6 * A), y / (6 * A)] : [(a + c) / 2, (b + d) / 2] };
}

/** Passt ein Kreis mit Durchmesser w in den Umriss? */
function fits(r, w) {
  const p = G.poly2([r]), q = p.offset(-w / 2, 'Miter', 2, 8), yes = !q.isEmpty();
  q.delete();
  G.free(p);
  return yes;
}

/** Achteckiger Stumpf von Schicht z0 bis z1 (Schlüsselweiten w0 unten, w1 oben, mm). */
function stump(c, z0, z1, w0, w1) {
  const k = 0.5 / Math.cos(Math.PI / 8), m = G.track(G.wasm().Manifold.cylinder(z1 - z0, w0 * k, w1 * k, 8));
  const t = G.track(m.translate([c[0], c[1], z0]));
  G.free(m);
  return t;
}

/**
 * Kerne für Spitzen und schlanke Türme. mesh: Körper (Z in Schichten), zFrom: nur darüber suchen (mm; über
 * Durchfahrten, damit Torpfeiler schmal bleiben). Rückgabe: { mesh (nur die Kerne), foot (Grundriss), ground (Grundriss
 * der Kerne, die am Boden stehen, sonst null), count } oder null.
 */
export function slimCores(mesh, zFrom = 0) {
  if (!mesh || mesh.isEmpty()) return null;
  const U = G.LAYER, zTop = G.bbox3(mesh)[5], n0 = Math.max(0, Math.ceil(zFrom / U - 1e-6)), n1 = Math.ceil(zTop / U - 0.5 - 1e-6) - 1;
  const towers = []; // { top, last: oberste und zuletzt gesehene Schicht, s: Umriss dort, thin: [{ i, c, round, must }], ground }
  let live = [], above = [];
  for (let i = n1; i >= n0; i--) {
    const raw = G.track(mesh.slice(i + 0.5)), cs = G.closed(raw, GAP, 8, 'Miter');
    const here = cs.toPolygons().map(shape).filter((s) => s.A > 0);
    G.free(raw, cs);
    const next = [], used = new Set();
    for (const s of here) {
      if (s.long > LONG * FULL) continue; // Dach, Schiff, breiter Turm: Hier endet die Spitze
      // Turm der Schicht darüber, der hier weitergeht: Er wird breiter (dann liegt seine Mitte darin) oder schnürt sich
      // unter einer Haube ein (dann bleibt die Mitte, wo sie war)
      let t = null;
      for (const q of live) if (!used.has(q) && (far(s.c, q.s.c) < 0.12 || (s.A >= 0.9 * q.s.A && inRing(s.r, q.s.c[0], q.s.c[1]))) && (!t || q.top > t.top)) t = q;
      if (!t) {
        // Neue Spitze nur, wenn nichts darüber steht (sonst ist es ein Pfeiler)
        if (above.some((o) => inRing(o.r, s.c[0], s.c[1]))) continue;
        t = { top: i, thin: [] };
        towers.push(t);
      }
      used.add(t);
      const w = need((t.top - i) * U);
      if ((s.round ? s.long <= LONG * w : s.long <= TIP) && !fits(s.r, w - 0.04)) t.thin.push({ i, c: s.c, round: s.round, must: !fits(s.r, TIP - 0.04) });
      t.s = s;
      t.last = i;
      next.push(t);
    }
    // Steht ein Turm am Boden (dort liegen Straßen und Grün) oder auf etwas Breiterem?
    for (const t of live) if (!used.has(t) && !here.some((s) => inRing(s.r, t.s.c[0], t.s.c[1]))) t.ground = true;
    live = next;
    above = here;
  }
  for (const t of live) t.ground = true;
  const out = [], feet = [], ground = [];
  for (const t of towers) {
    const low = t.ground ? t.last + FOOT : -1, list = t.thin.filter((q) => q.i >= low || q.must);
    // Zusammenhängende Schichten mit (fast) gleicher Mitte werden ein Stumpf; er steht dort, wo er unten aufsitzt
    for (let a = 0, b; a < list.length; a = b) {
      for (b = a + 1; b < list.length && list[b].i === list[b - 1].i - 1 && far(list[b].c, list[a].c) < 0.25; b++);
      const hi = list[a].i, lo = list[b - 1].i, atTop = hi === t.top, round = list.slice(a, b).filter((q) => q.round).length;
      if (round < (atTop ? LEAST : 1)) continue; // nur Splitter, oder es fehlt höchstens eine Schicht
      const c = list[b - 1].c, w0 = need((t.top - lo) * U), w1 = need((t.top - hi) * U);
      out.push(stump(c, lo < low ? lo : lo - 0.1, atTop ? hi + 0.65 : hi + 1.1, w0, w1)); // oben nicht höher als der Turm
      feet.push(G.circle2(w0 / 2 / Math.cos(Math.PI / 8), 8, c[0], c[1]));
      if (lo < low) ground.push(feet[feet.length - 1]);
    }
  }
  return out.length ? { mesh: G.union3(out), foot: G.union2(feet), ground: ground.length ? G.union2(ground) : null, count: out.length } : null;
}
