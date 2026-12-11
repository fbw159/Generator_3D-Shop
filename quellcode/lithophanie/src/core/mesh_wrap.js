// -*- coding: utf-8 -*-
// mesh_wrap.js – geschlossene Netze für gebogene Lithophanien und Zylinder (Lampe)
//
// Abwicklung: u = Bogenlänge auf dem Innenradius R (0..W), v = Höhe (0..H).
// Die Innenseite (Radius R) ist glatt, das Relief zeigt nach außen (Radius R + Dicke).
// Bogen: Krümmungsmittelpunkt im Ursprung, Bildmitte bei −y (zum Betrachter).
// Zylinder: Achse = z-Achse, Naht (u = 0) hinten bei +y, Bildmitte vorne bei −y.

import { Buf } from './meshutil.js';

/**
 * geo: {closed, W, H, R}
 * thickness(u, v) -> mm
 * res: Rasterweite in mm
 * opts.render: true -> Naht doppelt anlegen (für Texturkoordinaten), Netz dann nicht geschlossen
 */
export function meshWrap(geo, thickness, res, opts = {}) {
  const { W, H, R } = geo;
  const closed = !!geo.closed;
  const render = !!opts.render;
  const periodic = closed && !render;
  const sides = !closed;                    // Seitenwände nur beim offenen Bogen
  const nu = closed ? Math.max(12, Math.ceil(W / res)) + (render ? 1 : 0) : Math.max(3, Math.ceil(W / res) + 1);
  const nv = Math.max(3, Math.ceil(H / res) + 1);
  const du = closed ? W / (render ? nu - 1 : nu) : W / (nu - 1);
  const dv = H / (nv - 1);
  const theta0 = closed ? Math.PI : 0;
  const ang = (u) => (closed ? u / R + theta0 : (u - W / 2) / R);

  const P = new Buf(Float64Array, 3 * (nu * nv + 4 * (nu + nv)) + 64);
  const UV = new Buf(Float32Array, 2 * (nu * nv + 4 * (nu + nv)) + 64);
  const I = new Buf(Uint32Array, 6 * nu * nv + 24 * (nu + nv));
  let nvx = 0;
  const addV = (u, v, r) => {
    const t = ang(u);
    P.push3(r * Math.sin(t), -r * Math.cos(t), v);
    UV.push2(u / W, v / H);
    return nvx++;
  };

  // Vorderseite (Relief)
  const F = new Int32Array(nu * nv);
  const h = new Float64Array(nu * nv);
  for (let j = 0; j < nv; j++) {
    const v = j * dv;
    for (let i = 0; i < nu; i++) {
      const u = i * du;
      const t = thickness(render && closed && i === nu - 1 ? 0 : u, v);
      h[j * nu + i] = t;
      F[j * nu + i] = addV(u, v, R + t);
    }
  }
  const cols = periodic ? nu : nu - 1;
  const col = (i) => (i % nu);
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < cols; i++) {
      const i1 = col(i + 1);
      const a = j * nu + i, b = j * nu + i1, c = (j + 1) * nu + i1, d = (j + 1) * nu + i;
      if (Math.abs(h[a] - h[c]) <= Math.abs(h[b] - h[d])) {
        I.push3(F[a], F[b], F[c]); I.push3(F[a], F[c], F[d]);
      } else {
        I.push3(F[a], F[b], F[d]); I.push3(F[b], F[c], F[d]);
      }
    }
  }

  // Rückseite: Punkte unten/oben (und beim Bogen an beiden Seitenkanten)
  const Bb = new Int32Array(nu), Bt = new Int32Array(nu);
  for (let i = 0; i < nu; i++) { Bb[i] = addV(i * du, 0, R); Bt[i] = addV(i * du, H, R); }
  const Bl = new Int32Array(nv), Br = new Int32Array(nv);
  if (sides) {
    for (let j = 0; j < nv; j++) {
      Bl[j] = j === 0 ? Bb[0] : j === nv - 1 ? Bt[0] : addV(0, j * dv, R);
      Br[j] = j === 0 ? Bb[nu - 1] : j === nv - 1 ? Bt[nu - 1] : addV(W, j * dv, R);
    }
  }

  const wall = (pf, qf, pb, qb) => { I.push3(qf, pf, pb); I.push3(qf, pb, qb); };
  // Unterkante (Rand läuft in +u) und Oberkante (Rand läuft in −u)
  for (let i = 0; i < cols; i++) {
    const i1 = col(i + 1);
    wall(F[i], F[i1], Bb[i], Bb[i1]);
    const top = (nv - 1) * nu;
    wall(F[top + i1], F[top + i], Bt[i1], Bt[i]);
  }
  if (sides) {
    for (let j = 0; j < nv - 1; j++) {
      // links: Rand läuft nach unten, rechts: nach oben
      wall(F[(j + 1) * nu], F[j * nu], Bl[j + 1], Bl[j]);
      wall(F[j * nu + nu - 1], F[(j + 1) * nu + nu - 1], Br[j], Br[j + 1]);
    }
  }

  // Innenfläche als senkrechte Streifen (eben); in (u, v) im Uhrzeigersinn
  for (let i = 0; i < cols; i++) {
    const i1 = col(i + 1);
    const left = sides && i === 0, right = sides && i === cols - 1;
    if (!left && !right) {
      I.push3(Bb[i], Bt[i], Bt[i1]);
      I.push3(Bb[i], Bt[i1], Bb[i1]);
      continue;
    }
    const poly = [];
    if (left) for (let j = 0; j < nv; j++) poly.push(Bl[j]); else { poly.push(Bb[i]); poly.push(Bt[i]); }
    if (right) for (let j = nv - 1; j >= 0; j--) poly.push(Br[j]); else { poly.push(Bt[i1]); poly.push(Bb[i1]); }
    // Mittelpunkt des ebenen Streifens als zusätzlicher Punkt, dann Fächer
    const pa = P.a;
    let cx = 0, cy = 0, cz = 0;
    const corners = [Bb[i], Bt[i], Bt[i1], Bb[i1]];
    for (const v of corners) { cx += pa[v * 3]; cy += pa[v * 3 + 1]; cz += pa[v * 3 + 2]; }
    P.push3(cx / 4, cy / 4, cz / 4);
    UV.push2((i + 0.5) * du / W, 0.5);
    const s = nvx++;
    for (let k = 0; k < poly.length; k++) I.push3(s, poly[k], poly[(k + 1) % poly.length]);
  }

  const pos = new Float32Array(P.n);
  for (let i = 0; i < P.n; i++) pos[i] = P.a[i];
  return { pos, idx: I.out(), uv: UV.out(), stats: { grid: [nu, nv], cell: [du, dv] } };
}

/** Position eines Punktes der Abwicklung (u, v, Dicke) im Raum. */
export function wrapPoint(geo, u, v, t = 0) {
  const r = geo.R + t;
  const th = geo.closed ? u / geo.R + Math.PI : (u - geo.W / 2) / geo.R;
  return [r * Math.sin(th), -r * Math.cos(th), v];
}
