// -*- coding: utf-8 -*-
// mesh_flat.js – geschlossenes Netz einer flachen Lithophanie mit beliebigem Umriss
//
// Vorderseite: Höhenfeld auf einem regelmäßigen Raster; am Umriss werden die Rasterzellen
// nach dem Marching-Squares-Verfahren beschnitten (gemeinsame Schnittpunkte je Rasterkante,
// dadurch lückenlos). Rückseite: eben bei y = 0, als Polygon mit allen Randpunkten
// trianguliert (earcut). Gerade Randstücke werden vorher ausgedünnt und danach wieder
// eingefügt, damit kein Randpunkt fehlt und keine entarteten Dreiecke entstehen.
// Seitenwände verbinden Vorder- und Rückseite entlang des Umrisses.

import earcut from 'earcut';
import { Buf } from './meshutil.js';

const T_MIN = 0.02, T_MAX = 0.98;   // Schnittpunkte nie näher als 2 % einer Zelle an einem Knoten

/**
 * shape: Ergebnis von flatShape(); thickness(x, z, s) liefert die Dicke in mm (> 0)
 * res: Rasterweite in mm. MF: Manifold-Modul für die Triangulierung der Rückseite
 * (ohne MF: earcut mit Ausdünnung gerader Randstücke). Rückgabe {pos, idx, uv, stats}
 */
export function meshFlat(shape, thickness, res, MF = null) {
  const { sdf, x0, x1, z0, z1 } = shape;
  const ncx = Math.max(2, Math.ceil((x1 - x0) / res - 1e-9));
  const ncz = Math.max(2, Math.ceil((z1 - z0) / res - 1e-9));
  const sx = (x1 - x0) / ncx, sz = (z1 - z0) / ncz;
  const NX = ncx + 2, NZ = ncz + 2;
  const gx = new Float64Array(NX), gz = new Float64Array(NZ);
  for (let i = 0; i < NX; i++) gx[i] = x0 + (i - 0.5) * sx;
  for (let j = 0; j < NZ; j++) gz[j] = z0 + (j - 0.5) * sz;

  // Abstandswerte; Randknoten immer außen, damit jeder Umriss geschlossen ist
  const S = new Float64Array(NX * NZ);
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      let s = sdf(gx[i], gz[j]);
      if (i === 0 || j === 0 || i === NX - 1 || j === NZ - 1) s = Math.max(s, 1e-6);
      S[j * NX + i] = s;
    }
  }

  const P = new Buf(Float64Array, 3 * NX * NZ + 1024);   // Punkte (x, y, z)
  const I = new Buf(Uint32Array, 6 * NX * NZ + 1024);     // Dreiecke
  const nodeV = new Int32Array(NX * NZ).fill(-1);
  const edgeV = new Int32Array(2 * NX * NZ).fill(-1);
  const isCut = new Buf(Uint8Array, NX * 8 + 1024);       // je Punkt: 1 = Randpunkt
  let nv = 0;
  const addV = (x, y, z, cut) => { P.push3(x, y, z); isCut.push1(cut ? 1 : 0); return nv++; };

  // Knotenpunkte (innen)
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      const s = S[k];
      if (s < 0) nodeV[k] = addV(gx[i], -thickness(gx[i], gz[j], s), gz[j], false);
    }
  }

  // Schnittpunkt auf Rasterkante (ka innen, kb außen)
  const cutVertex = (key, ka, kb) => {
    let v = edgeV[key];
    if (v >= 0) return v;
    const sa = S[ka], sb = S[kb];
    let t = sa / (sa - sb);
    if (t < T_MIN) t = T_MIN; else if (t > T_MAX) t = T_MAX;
    const ia = ka % NX, ja = (ka - ia) / NX, ib = kb % NX, jb = (kb - ib) / NX;
    const x = gx[ia] + t * (gx[ib] - gx[ia]);
    const z = gz[ja] + t * (gz[jb] - gz[ja]);
    v = addV(x, -thickness(x, z, 0), z, true);
    edgeV[key] = v;
    return v;
  };
  const edgeCut = (key, k1, k2) => (S[k1] < 0 ? cutVertex(key, k1, k2) : cutVertex(key, k2, k1));

  const bFrom = new Buf(Uint32Array, 4096), bTo = new Buf(Uint32Array, 4096);
  const poly = new Int32Array(8), polyCut = new Uint8Array(8);

  const emitPoly = (n) => {
    // Randkanten: aufeinanderfolgende Schnittpunkte (Richtung: innen links)
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      if (polyCut[k] && polyCut[k2]) { bFrom.push1(poly[k]); bTo.push1(poly[k2]); }
    }
    for (let k = 1; k + 1 < n; k++) I.push3(poly[0], poly[k], poly[k + 1]);
  };

  for (let j = 0; j < NZ - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const c0 = j * NX + i, c1 = c0 + 1, c2 = c0 + NX + 1, c3 = c0 + NX;
      const in0 = S[c0] < 0, in1 = S[c1] < 0, in2 = S[c2] < 0, in3 = S[c3] < 0;
      const cs = (in0 ? 1 : 0) | (in1 ? 2 : 0) | (in2 ? 4 : 0) | (in3 ? 8 : 0);
      if (cs === 0) continue;
      if (cs === 15) {
        const v0 = nodeV[c0], v1 = nodeV[c1], v2 = nodeV[c2], v3 = nodeV[c3];
        const pa = P.a;
        const d02 = Math.abs(pa[v0 * 3 + 1] - pa[v2 * 3 + 1]);
        const d13 = Math.abs(pa[v1 * 3 + 1] - pa[v3 * 3 + 1]);
        if (d02 <= d13) { I.push3(v0, v1, v2); I.push3(v0, v2, v3); }
        else { I.push3(v0, v1, v3); I.push3(v1, v2, v3); }
        continue;
      }
      const eKey = [2 * c0, 2 * c1 + 1, 2 * c3, 2 * c0 + 1];      // unten, rechts, oben, links
      const corners = [c0, c1, c2, c3];
      const ins = [in0, in1, in2, in3];
      if (cs === 5 || cs === 10) {
        const center = (S[c0] + S[c1] + S[c2] + S[c3]) / 4;
        const e = [edgeCut(eKey[0], c0, c1), edgeCut(eKey[1], c1, c2), edgeCut(eKey[2], c2, c3), edgeCut(eKey[3], c3, c0)];
        if (center < 0) {
          // zusammenhängend: Sechseck
          let n = 0;
          for (let k = 0; k < 4; k++) {
            if (ins[k]) { poly[n] = nodeV[corners[k]]; polyCut[n++] = 0; }
            poly[n] = e[k]; polyCut[n++] = 1;
          }
          emitPoly(n);
        } else if (cs === 5) {
          poly[0] = nodeV[c0]; polyCut[0] = 0; poly[1] = e[0]; polyCut[1] = 1; poly[2] = e[3]; polyCut[2] = 1; emitPoly(3);
          poly[0] = nodeV[c2]; polyCut[0] = 0; poly[1] = e[2]; polyCut[1] = 1; poly[2] = e[1]; polyCut[2] = 1; emitPoly(3);
        } else {
          poly[0] = nodeV[c1]; polyCut[0] = 0; poly[1] = e[1]; polyCut[1] = 1; poly[2] = e[0]; polyCut[2] = 1; emitPoly(3);
          poly[0] = nodeV[c3]; polyCut[0] = 0; poly[1] = e[3]; polyCut[1] = 1; poly[2] = e[2]; polyCut[2] = 1; emitPoly(3);
        }
        continue;
      }
      let n = 0;
      for (let k = 0; k < 4; k++) {
        if (ins[k]) { poly[n] = nodeV[corners[k]]; polyCut[n++] = 0; }
        const k2 = (k + 1) & 3;
        if (ins[k] !== ins[k2]) { poly[n] = edgeCut(eKey[k], corners[k], corners[k2]); polyCut[n++] = 1; }
      }
      emitPoly(n);
    }
  }

  const nFront = nv;
  // ---------------- Randschleifen ----------------
  const nb = bFrom.n;
  const nextOf = new Int32Array(nFront).fill(-1);
  for (let k = 0; k < nb; k++) {
    const a = bFrom.a[k];
    if (nextOf[a] !== -1) throw new Error('Umriss nicht eindeutig (Punkt mit zwei Randkanten)');
    nextOf[a] = bTo.a[k];
  }
  const visited = new Uint8Array(nFront);
  const loops = [];
  const pa = () => P.a;
  for (let k = 0; k < nb; k++) {
    const s = bFrom.a[k];
    if (visited[s]) continue;
    const loop = [];
    let v = s;
    while (!visited[v]) {
      visited[v] = 1;
      loop.push(v);
      v = nextOf[v];
      if (v < 0) throw new Error('Umriss offen');
    }
    if (v !== s) throw new Error('Umriss verzweigt');
    let area = 0;
    const p = pa();
    for (let m = 0; m < loop.length; m++) {
      const a = loop[m] * 3, b = loop[(m + 1) % loop.length] * 3;
      area += p[a] * p[b + 2] - p[b] * p[a + 2];
    }
    loops.push({ ids: loop, area: area / 2 });
  }

  // Rückseiten-Punkte (y = 0) für alle Randpunkte
  const backOf = new Int32Array(nFront).fill(-1);
  for (const L of loops) {
    for (const v of L.ids) {
      const p = P.a;
      backOf[v] = addV(p[v * 3], 0, p[v * 3 + 2], true);
    }
  }

  // Seitenwände
  for (let k = 0; k < nb; k++) {
    const pf = bFrom.a[k], qf = bTo.a[k];
    const pb = backOf[pf], qb = backOf[qf];
    I.push3(qf, pf, pb);
    I.push3(qf, pb, qb);
  }

  // ---------------- Rückseite ----------------
  const holes = loops.filter(l => l.area < 0);
  if (MF && MF.triangulate) {
    // Robuste Triangulierung von Manifold: benutzt jede Randkante genau einmal (kein Punkt fällt weg)
    const p = P.a;
    const polys = loops.map(L => L.ids.map(v => [p[v * 3], p[v * 3 + 2]]));
    const flat = loops.flatMap(L => L.ids);
    const tris = MF.triangulate(polys, 1e-6).map(t => [backOf[flat[t[0]]], backOf[flat[t[2]]], backOf[flat[t[1]]]]);
    fixFlatTriangles(tris, P.a);
    for (const t of tris) I.push3(t[0], t[1], t[2]);
  } else {
    const outers = loops.filter(l => l.area > 0).sort((a, b) => a.area - b.area);
    for (const o of outers) o.holes = [];
    for (const h of holes) {
      const p = P.a, v = h.ids[0];
      const hx = p[v * 3], hz = p[v * 3 + 2];
      const owner = outers.find(o => pointInLoop(o.ids, p, hx, hz));
      if (!owner) throw new Error('Loch ohne äußeren Umriss');
      owner.holes.push(h);
    }
    for (const o of outers) triangulateBack(o, P, I, backOf, addV);
  }

  // ---------------- Ausgabe ----------------
  const pos = new Float32Array(P.n);
  const src = P.a;
  for (let i = 0; i < P.n; i++) pos[i] = src[i];
  const idx = I.out();
  const uv = new Float32Array((P.n / 3) * 2);
  const W = x1 - x0, H = z1 - z0;
  for (let v = 0, n = P.n / 3; v < n; v++) {
    uv[v * 2] = (src[v * 3] - x0) / W;
    uv[v * 2 + 1] = (src[v * 3 + 2] - z0) / H;
  }
  return {
    pos, idx, uv,
    stats: { grid: [NX, NZ], cell: [sx, sz], loops: loops.length, holes: holes.length, frontVerts: nFront },
  };
}

/**
 * Entfernt Dreiecke ohne Fläche (drei Randpunkte auf einer Geraden) durch Umklappen der Kante:
 * Liegt c zwischen a und b, werden (a, b, c) und das Nachbardreieck (b, a, d) zu (c, a, d) und (c, d, b).
 * Die Randkanten bleiben erhalten, das Netz bleibt geschlossen. Arbeitet in der Ebene (x, z).
 */
function fixFlatTriangles(tris, p) {
  const area2 = (a, b, c) => Math.abs((p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]) - (p[c * 3] - p[a * 3]) * (p[b * 3 + 2] - p[a * 3 + 2]));
  for (let pass = 0; pass < 30; pass++) {
    const bad = [];
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      if (area2(a, b, c) < 1e-5) bad.push(i);
    }
    if (!bad.length) return;
    const edge = new Map();
    tris.forEach((t, i) => { for (let k = 0; k < 3; k++) edge.set(t[k] + ',' + t[(k + 1) % 3], i); });
    for (const i of bad) {
      const t = tris[i];
      if (area2(t[0], t[1], t[2]) >= 1e-5) continue;
      // mittleren Punkt finden: der mit der größten Entfernung der beiden anderen zueinander
      let best = -1, bestLen = -1;
      for (let k = 0; k < 3; k++) {
        const u = t[(k + 1) % 3], v = t[(k + 2) % 3];
        const l = (p[u * 3] - p[v * 3]) ** 2 + (p[u * 3 + 2] - p[v * 3 + 2]) ** 2;
        if (l > bestLen) { bestLen = l; best = k; }
      }
      const c = t[best], a = t[(best + 1) % 3], b = t[(best + 2) % 3];   // Dreieck (c, a, b): Kante a -> b gegenüber c
      const j = edge.get(b + ',' + a);
      if (j === undefined || j === i) continue;
      const u = tris[j];
      const k = u.indexOf(b);
      if (k < 0 || u[(k + 1) % 3] !== a) continue;            // Eintrag veraltet: nächster Durchlauf
      const d = u[(k + 2) % 3];
      if (area2(c, a, d) < 1e-5 || area2(c, d, b) < 1e-5) continue;
      // (c, a, b) hat die Kanten c->a, a->b, b->c; Nachbar (b, a, d) -> zusammen das Viereck c, a, d, b
      tris[i] = [c, a, d];
      tris[j] = [c, d, b];
      for (const q of [i, j]) { const t2 = tris[q]; for (let m = 0; m < 3; m++) edge.set(t2[m] + ',' + t2[(m + 1) % 3], q); }
    }
  }
}

function pointInLoop(ids, p, x, z) {
  let inside = false;
  for (let i = 0, j = ids.length - 1; i < ids.length; j = i++) {
    const xi = p[ids[i] * 3], zi = p[ids[i] * 3 + 2];
    const xj = p[ids[j] * 3], zj = p[ids[j] * 3 + 2];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Ausgedünnte Eckpunkte einer Schleife (gerade Stücke entfallen). */
function keptOf(ids, p) {
  const n = ids.length, keep = [];
  for (let k = 0; k < n; k++) {
    const a = ids[(k - 1 + n) % n] * 3, b = ids[k] * 3, c = ids[(k + 1) % n] * 3;
    const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[b], vz = p[c + 2] - p[b + 2];
    const cr = ux * vz - uz * vx;
    const l = Math.sqrt((ux * ux + uz * uz) * (vx * vx + vz * vz));
    if (Math.abs(cr) > 1e-7 * l) keep.push(k);
  }
  return keep;
}

function triangulateBack(outer, P, I, backOf, addV) {
  const loops = [outer, ...outer.holes];
  const p = P.a;
  const coords = [], holeIdx = [];
  const ref = [];           // je earcut-Index: {L, k (Position im Ring), r (Rang in kept)}
  const kepts = [];
  loops.forEach((L, li) => {
    const kept = keptOf(L.ids, p);
    if (kept.length < 3) throw new Error('Umriss zu klein');
    kepts.push(kept);
    if (li > 0) holeIdx.push(coords.length / 2);
    kept.forEach((k, r) => {
      const v = L.ids[k];
      coords.push(p[v * 3], p[v * 3 + 2]);
      ref.push({ li, k, r });
    });
  });
  const tris = earcut(coords, holeIdx.length ? holeIdx : undefined, 2);
  if (!tris.length) throw new Error('Rückseite ließ sich nicht triangulieren');

  // Kette der ausgedünnten Punkte zwischen zwei Eckpunkten A -> B (falls Randkante)
  const chain = (ea, eb) => {
    const A = ref[ea], B = ref[eb];
    if (A.li !== B.li) return null;
    const L = loops[A.li].ids, kept = kepts[A.li], K = kept.length, n = L.length;
    if ((A.r + 1) % K === B.r) {
      const out = [];
      for (let k = (A.k + 1) % n; k !== B.k; k = (k + 1) % n) out.push(L[k]);
      return out;
    }
    if ((B.r + 1) % K === A.r) {
      const out = [];
      for (let k = (B.k + 1) % n; k !== A.k; k = (k + 1) % n) out.push(L[k]);
      return out.reverse();
    }
    return null;
  };
  const vid = (e) => loops[ref[e].li].ids[ref[e].k];

  for (let t = 0; t < tris.length; t += 3) {
    const e = [tris[t], tris[t + 1], tris[t + 2]];
    const seq = [];
    let extra = false;
    for (let m = 0; m < 3; m++) {
      seq.push(vid(e[m]));
      const ch = chain(e[m], e[(m + 1) % 3]);
      if (ch && ch.length) { extra = true; for (const v of ch) seq.push(v); }
    }
    // Orientierung: Rückseite zeigt nach +y -> in (x, z) im Uhrzeigersinn
    const a = seq[0] * 3, b = vid(e[1]) * 3, c = vid(e[2]) * 3;
    const pp = P.a;
    const area = (pp[b] - pp[a]) * (pp[c + 2] - pp[a + 2]) - (pp[c] - pp[a]) * (pp[b + 2] - pp[a + 2]);
    if (area > 0) seq.reverse();
    if (!extra) {
      I.push3(backOf[seq[0]], backOf[seq[1]], backOf[seq[2]]);
      continue;
    }
    const cx = (pp[a] + pp[b] + pp[c]) / 3, cz = (pp[a + 2] + pp[b + 2] + pp[c + 2]) / 3;
    const s = addV(cx, 0, cz, false);
    for (let m = 0; m < seq.length; m++) {
      I.push3(s, backOf[seq[m]], backOf[seq[(m + 1) % seq.length]]);
    }
  }
}
