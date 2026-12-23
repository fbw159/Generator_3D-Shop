// Wahrzeichen (seit 3.3) – Node, ohne Netz:
//   A. Katalog: jeder Eintrag vollständig, Rechte frei (Urheber über 70 Jahre tot oder historischer Bau), angefragte
//      Bauwerke ohne eigene Form, eingetragene Marken und angefragte Namen nie auf der Karte der Kund:innen
//   B. Formen: alle eigenen und OSM-Formen in vier Maßstäben – geschlossen, so hoch wie geplant, ohne Überhang über
//      45 Grad, nirgends dünner als eine Bahn, frei stehende Türme dick genug, Spitzen dick genug für Arachne; dazu die
//      Kerne aus spitzen.js an Säule, Turmhelm und Mauer und die Turmform (seit 3.7): nicht zu schlank, gerader Helm,
//      Zwillingstürme getrennt, Umgänge sichtbar
//   C. Höhenregel (seit 3.7): Häuser 14 / 18 mm, Wahrzeichen und Kirchen ab 10 mm sanft bis 20 mm, vor allem der Turm;
//      abgeschaltet wie bis 3.2
//   D. Kleine Karte mit dem Kröpeliner Tor: abgeschaltet Byte für Byte wie in 3.2, eingeschaltet eigene Form statt
//      Klotz, Kartenrand, gedrehte Karte, Kirche und Hochhaus, Häuserblöcke, alte Aufträge
//   E. Markierung (seit 3.3.1): rückt neben Wahrzeichen und Kirchen, statt darauf zu stehen; Bauwerk bleibt ganz und weiß
// Aufruf (im Ordner quellcode): node stadtkarte/tests/test_wahrzeichen.mjs
import crypto from 'node:crypto';
import { setup } from './lib.mjs';
import * as G from '../src/core/geo.js';
import { LISTE } from '../src/core/wahrzeichen_liste.js';
import { OSM_TEILE } from '../src/core/wahrzeichen_osm.js';
import { EIGENE_TEILE } from '../src/core/wahrzeichen_formen.js';
import { entry, publicName, partsOf, GROW } from '../src/core/wahrzeichen.js';
import { placeParts, buildForm } from '../src/core/form.js';
import { slimCores } from '../src/core/spitzen.js';
import { heightRule, heightScale, toMM, toM } from '../src/core/hoehe.js';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, DEFAULTS } from '../src/core/model.js';
import { makeReport } from '../src/core/export.js';
import { applyOrder, landmarkLine, besideLandmark } from '../src/ui/engine.js';

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ok ' : '  !! '} ${msg}`); if (!cond) fails++; };
const near = (a, b, eps) => Math.abs(a - b) <= eps;

await setup();

// ---------------------------------------------------------------------------
console.log('A. Katalog');
const L = LISTE.map(entry), byKey = new Map(L.map((e) => [e.k, e]));
ok(byKey.size === L.length, `${L.length} Einträge, kein Kürzel doppelt`);
ok(L.every((e) => e.name && e.ort && e.recht && e.lat > 47.2 && e.lat < 55.1 && e.lon > 5.8 && e.lon < 15.1 && e.h >= 0 && e.h < 400), 'Name, Ort, Rechte, Lage in Deutschland und Höhe überall da');
{
  // Urheber: jedes Todesjahr über 70 Jahre her. Was nach „Nicht nachgebaut“ steht, ist nicht Teil unserer Form.
  const year = new Date().getFullYear(), bad = [];
  for (const e of L) {
    const own = e.recht.split('Nicht nachgebaut')[0];
    const limit = (e.ab ? +e.ab.slice(0, 4) : year) - 71;
    const died = [...own.matchAll(/† (\d{4})/g)].map((m) => +m[1]);
    const free = died.length ? Math.max(...died) <= limit : /Historisch|historisch|Bau von 1[0-8]\d\d|Bau von etwa 19[0-1]\d|Bau von 190\d|Industrie|Seezeichen|Wiederaufbau bis 1877/.test(own);
    if (!e.a && !free) bad.push(`${e.k} ${e.name}: ${e.recht}`);
  }
  ok(!bad.length, `Rechte: alle Bauwerke frei${bad.length ? ' – NICHT: ' + bad.join('; ') : ''}`);
}
const asked = L.filter((e) => e.a);
ok(asked.length === 9 && asked.every((e) => !partsOf(e.k)), `${asked.length} angefragte Türme (Deutsche Funkturm) ohne eigene Form`);
{
  const marks = /Fernsehturm|Elbphilharmonie|Semperoper|Allianz|Zollverein|Ostseestadion|Neuschwanstein|Sanssouci|Nymphenburg|Linderhof|Burg Eltz/;
  const leak = L.filter((e) => publicName(e) && (marks.test(e.name) || (e.name === 'Frauenkirche' && e.ort === 'Dresden')));
  ok(!leak.length, `keine eingetragene Marke in der Zeile für Kund:innen${leak.length ? ': ' + leak.map((e) => e.name).join(', ') : ''}`);
  ok(L.filter((e) => e.m).length >= 4, 'Marken sind im Katalog gekennzeichnet');
}
const forms = [...Object.keys(OSM_TEILE), ...Object.keys(EIGENE_TEILE)];
ok(new Set(forms).size === forms.length && forms.every((k) => byKey.has(k)), `${Object.keys(OSM_TEILE).length} Formen aus OpenStreetMap, ${Object.keys(EIGENE_TEILE).length} selbst gebaut, alle mit Eintrag, keine doppelt`);
ok(L.every((e) => !(e.s && partsOf(e.k))), 'Turm strecken nur bei amtlicher Form');

// ---------------------------------------------------------------------------
/**
 * Höhen (mm), in denen ein rundliches Stück zu dünn für Arachne ist, sodass der Slicer es weglässt (einzelne Schichten zählen
 * nicht). Gemessen mit einem Probeschnitt: Ein Ring braucht 0,68 mm, eine Linie rund 0,2 mm Länge.
 */
function lost(mesh, zFrom = 0) {
  const out = [], n = Math.ceil(G.bbox3(mesh)[5] / G.LAYER - 0.5 - 1e-6);
  let before = [];
  for (let i = n - 1; i >= zFrom / G.LAYER; i--) {
    const now = [];
    for (const r of G.closed(mesh.slice(i + 0.5), 0.098, 8, 'Miter').toPolygons()) {
      const p = G.poly2([r]), a = r.reduce((s, q, i) => s + (q[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * q[1]) / 2, 0);
      if (a <= 0) continue; // Loch
      const x = r.map((q) => q[0]), y = r.map((q) => q[1]), long = Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y));
      const w = [0.68, 0.6, 0.5, 0.4, 0.3, 0].find((d) => !d || !G.offset2(p, -d / 2, 'Miter').isEmpty());
      if (w >= 0.68 || long > w + 0.2 || a < 0.3 * long * long) continue; // Ring, Linie oder Splitter
      const c = [x.reduce((s, v) => s + v, 0) / x.length, y.reduce((s, v) => s + v, 0) / y.length];
      now.push(c);
      if (before.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 0.2)) out.push((i + 1) * G.LAYER);
    }
    before = now;
  }
  return out;
}

// ---------------------------------------------------------------------------
console.log('B. Formen');
{
  const rule = heightRule(DEFAULTS.layers, true);
  const base = 0.12133; // mm je m: Quadrat 21 cm mit 1,5 km Ausschnitt (1:8.242)
  const slices = (m, z) => m.slice(z / G.ZU);
  const signed = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const problems = [];
  let tips = 0;
  let n = 0, worst = { over: [0, ''], thin: [9, ''], free: [9, ''] };
  for (const s of [0.092, base, 0.25, 0.6]) { // 1:10.900 (kleinster Maßstab mit Einzelhäusern) bis 1:1.700
    for (const k of forms) {
      const e = byKey.get(k), teile = partsOf(k).teile, H = Math.max(...teile.map((t) => t.z1 + (t.h || 0)));
      const vz = s * DEFAULTS.layers.bldScale, r1 = H * vz, f = e.w && r1 < rule.cap ? Math.min(GROW, rule.cap / r1) : 1;
      const to = rule.of(r1 * f, true), say = (t) => problems.push(`${k} ${e.name} (1:${Math.round(1000 / s)}): ${t}`);
      const m = buildForm(placeParts(teile, (x, y) => [x * s * f, y * s * f], s * f, rule.profile(H, vz * f)), 0, -0.6);
      n++;
      if (!m || m.mesh.status() !== 'NoError' || m.mesh.isEmpty()) { say('kein Körper'); G.freeAll(); continue; }
      const { positions: P, indices: I } = G.meshArrays(m.mesh);
      // geschlossen: jede Kante genau zweimal, einmal in jeder Richtung
      const edges = new Map();
      for (let t = 0; t < I.length; t += 3) for (let q = 0; q < 3; q++) { const a = I[t + q], b = I[t + ((q + 1) % 3)], key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1)); }
      if ([...edges.values()].some((v) => v !== 0)) say('Netz offen');
      if (!near(m.top, to, 0.12)) say(`${m.top.toFixed(2)} statt ${to.toFixed(2)} mm hoch`);
      // Überhang: Flächen, die steiler als 45 Grad nach unten schauen. Erlaubt sind schmale Ränder (0,4 mm) und Durchfahrten.
      const gate = teile.some((t) => t.riss && (t.loch || []).length);
      let over = 0;
      if (!gate) {
        const flat = new Map(); // je Höhe: Schrägen aus Stufen haben viele schmale Ränder übereinander
        for (let t = 0; t < I.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((q) => [P[I[t + q] * 3], P[I[t + q] * 3 + 1], P[I[t + q] * 3 + 2]]);
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], l = Math.hypot(nx, ny, nz);
          if (l < 1e-9 || nz / l > -0.75 || Math.min(a[2], b[2], c[2]) < 0.05) continue;
          const z = ((a[2] + b[2] + c[2]) / 3).toFixed(1);
          if (!flat.has(z)) flat.set(z, []);
          flat.get(z).push([[a[0], a[1]], [c[0], c[1]], [b[0], b[1]]]);
        }
        // breiter als 2 × 0,45 mm: hinge frei in der Luft
        for (const l of flat.values()) over = Math.max(over, G.offset2(G.poly2(l, 'NonZero'), -0.45, 'Round', 24).area());
      }
      if (over > worst.over[0]) worst.over = [over, `${k} 1:${Math.round(1000 / s)}`];
      if (over > 0.05) say(`Überhang ${over.toFixed(2)} mm²`);
      // Wandstärke: Jedes Stück hat in jeder Höhe einen Kern von mindestens 0,38 mm (eine Bahn der 0,4-mm-Düse).
      // Firste und Kanten laufen naturgemäß dünn aus: Gemeint ist, was auch 0,8 mm tiefer noch so dünn ist
      const core = (p) => [1.2, 1.0, 0.8, 0.6, 0.5, 0.38, 0.3, 0].find((d) => !d || !G.offset2(p, -d / 2, 'Miter').isEmpty());
      for (let z = 0.9; z < m.top - 0.9; z += Math.max(0.4, m.top / 24)) {
        const cs = G.track(slices(m.mesh, z)), low = G.track(slices(m.mesh, z - 0.8));
        for (const r of cs.toPolygons()) {
          if (signed(r) < 0.02) continue; // Löcher laufen andersherum
          const p = G.poly2([r]);
          let w = core(p);
          if (w < 0.38) w = Math.max(w, core(G.inter2(low, G.offset2(p, 0.35, 'Miter'))));
          if (w < worst.thin[0]) worst.thin = [w, `${k} 1:${Math.round(1000 / s)} bei ${z.toFixed(1)} mm`];
          if (w < 0.38) say(`nur ${w} mm dick bei ${z.toFixed(1)} mm`);
        }
      }
      // Frei stehender Turm: Was 10 mm unter der Spitze steht, ist mindestens 1 mm dick
      if (m.top >= 14 && !teile.some((t) => t.riss)) {
        const cs = G.track(slices(m.mesh, m.top - 10));
        const zt = G.track(slices(m.mesh, m.top - 0.3)).toPolygons()[0];
        const at = zt ? [zt.reduce((q, p) => q + p[0], 0) / zt.length, zt.reduce((q, p) => q + p[1], 0) / zt.length] : null;
        const under = at ? cs.toPolygons().map((r) => G.poly2([r])).find((p) => !G.inter2(p, G.circle2(0.1, 8, at[0], at[1])).isEmpty()) : null;
        if (under) {
          const w = [1.4, 1.2, 1.1, 1.0, 0.9, 0.8, 0.6, 0].find((d) => !d || !G.offset2(under, -d / 2, 'Miter').isEmpty());
          if (w < worst.free[0]) worst.free = [w, `${k} 1:${Math.round(1000 / s)}`];
          if (w < 1.0) say(`Turm 10 mm unter der Spitze nur ${w} mm dick`);
        }
      }
      // Spitzen: Rundliche Stücke unter 0,68 mm lässt der Slicer weg (spitzen.js). Pfeiler neben Durchfahrten zählen nicht
      if (!gate) {
        const l = lost(m.mesh);
        tips = Math.max(tips, l.length);
        if (l.length) say(`${l.length} Stücke druckt der Slicer nicht, z. B. bei ${l[0].toFixed(1)} mm`);
      }
      G.freeAll();
    }
  }
  ok(!problems.length, `${forms.length} Formen in vier Maßstäben: geschlossen, richtig hoch, kein Überhang, dick genug (dünnste Stelle ${worst.thin[0]} mm: ${worst.thin[1]}; dünnster Turm ${worst.free[0]} mm: ${worst.free[1]})`);
  for (const p of problems.slice(0, +process.env.MAX || 40)) console.log('       ' + p);
  if (problems.length > 40 && !process.env.MAX) console.log(`       … und ${problems.length - 40} weitere`);
}

{
  // Kerne in Spitzen (spitzen.js) an einfachen Körpern: Säule am Boden, Turmhelm auf breitem Turm, Mauer
  const round = (r) => G.circle2(r, 24), both = (m) => { const c = slimCores(m, 3); return { c, m: c ? G.union3([m, c.mesh]) : m }; };
  const pole = both(G.slab(round(0.28), 3, 18)), at = (m, z) => m.slice(z / G.ZU);
  ok(lost(G.slab(round(0.28), 3, 18)).length > 50 && !lost(pole.m).length, 'dünne Säule (0,56 mm): Der Slicer ließe sie weg, mit Kern wird sie gedruckt');
  ok(pole.c.ground && near(G.bbox3(pole.m)[2], 3, 0.001) && !G.offset2(at(pole.m, 3.1), -0.35, 'Miter').isEmpty(), 'ihr Kern steht am Boden und beginnt nicht in der Luft');
  ok(near(G.bbox3(pole.m)[5], 18, 0.04), 'die Höhe bleibt gleich');
  const helm = both(G.union3([G.slab(G.rect2(3, 3), 3, 13), G.track(G.track(G.wasm().Manifold.cylinder(8 / G.ZU, 1.5, 0, 16)).translate([0, 0, 13 / G.ZU]))]));
  ok(helm.c && helm.c.count === 1 && !helm.c.ground && !lost(helm.m).length && near(G.bbox3(helm.m)[5], 21, 0.04), 'spitzer Turmhelm: ein Kern bis zur Spitze, gleiche Höhe');
  const [, , , , y1] = G.bbox3(helm.c.mesh), z0 = G.bbox3(helm.c.mesh)[2];
  ok(y1 < 0.45 && z0 > 17, `er steckt nur im dünnen Stück (ab ${(21 - z0).toFixed(1)} mm unter der Spitze)`);
  ok(!slimCores(G.slab(G.rect2(0.5, 6), 3, 12), 3) && !slimCores(G.slab(round(0.8), 3, 12), 3), 'Mauern und dicke Türme bekommen keinen');
  G.freeAll();
}

{
  // Turmform (seit 3.7), gemessen an fertigen Körpern: k Bauwerk, s mm je m
  const rule = heightRule(DEFAULTS.layers, true);
  const bau = (k, s) => {
    const teile = partsOf(k).teile, H = Math.max(...teile.map((t) => t.z1 + (t.h || 0))), vz = s * DEFAULTS.layers.bldScale, r1 = H * vz;
    const f = byKey.get(k).w && r1 < rule.cap ? Math.min(GROW, rule.cap / r1) : 1, up = toMM(rule.profile(H, vz * f));
    const m = buildForm(placeParts(teile, (x, y) => [x * s * f, y * s * f], s * f, rule.profile(H, vz * f)), 0, -0.6);
    /** Umrisse z m über dem Boden, größter zuerst: Breite des größten Kreises darin. */
    const dick = (z) => m.mesh.slice(up(z) / G.ZU).toPolygons().filter((r) => r.length > 2).map((r) => { let lo = 0, hi = 8; for (let i = 0; i < 20; i++) { const d = (lo + hi) / 2, q = G.poly2([r]).offset(-d / 2, 'Miter', 2, 8); if (q.isEmpty()) hi = d; else lo = d; } return lo; }).sort((a, b) => b - a);
    return { up, H, top: m.top, dick };
  };
  const S18 = 182 / 1780; // Quadrat 21 cm, 1,8 km (1:9.780) – die Karte, auf der die Petrikirche auffiel
  const p = bau('R03', S18), turm = p.dick(45)[0], frei = p.top - p.up(35);
  ok(near(p.top, 16.2, 0.1) && turm > 1.65 && turm < 1.95 && frei / turm < 6.3, `Petrikirche ${p.top.toFixed(1)} mm hoch, Turm ${turm.toFixed(2)} mm breit: ragt ${(frei / turm).toFixed(1)}-mal so hoch frei auf wie breit (in echt gut 6-mal, bis 3.6 13-mal)`);
  const helm = [58, 75, 92, 109, 115].map((z) => p.dick(z)[0]);
  ok(helm.every((d, i) => !i || d < helm[i - 1] - 0.02) && helm[4] > 0.68 && helm[4] < 0.9, `ihr Helm wird gleichmäßig schlanker und endet nicht als Rohr (${helm.map((d) => d.toFixed(2)).join(', ')} mm)`);
  // Marktkirche Goslar: zwei Türme dicht beieinander; Leuchtturm Timmendorf: Umgang ragt über den Schaft
  const goslar = L.find((e) => e.ort === 'Goslar' && e.name === 'Marktkirche').k;
  ok([S18, 0.12133, 0.184].every((s) => bau(goslar, s).dick(40).length === 2), 'Zwillingstürme wachsen nicht zusammen (Marktkirche Goslar)');
  ok([S18, 0.12133, 0.184].every((s) => { const t = bau('PO1', s); return t.dick(17)[0] > t.dick(12)[0] + 0.3; }), 'der Umgang eines verbreiterten Leuchtturms bleibt sichtbar (Timmendorf)');
  G.freeAll();
}

// ---------------------------------------------------------------------------
console.log('C. Höhenregel');
{
  const on = heightRule({ bldMax: 14 }, true), off = heightRule({ bldMax: 14 }, false);
  ok([5, 14, 20, 60].every((v) => off.of(v, true) === Math.min(14, v) && off.of(v, false) === Math.min(14, v)), 'abgeschaltet: höchstens 14 mm wie bis 3.2');
  const mms = Array.from({ length: 400 }, (_, i) => i / 2), wz = mms.map((v) => on.of(v, true));
  ok(on.of(8, true) === 8 && on.of(10, true) === 10 && near(on.of(23.9, true), 16.2, 0.05) && near(on.of(17.6, true), 14.1, 0.05), 'Wahrzeichen maßstäblich bis 10 mm, darüber sanft gestaucht (Petrikirche 16,2 statt 23,9 mm, Marienkirche 14,1 statt 17,6)');
  ok(wz.every((v, i) => !i || v > wz[i - 1]) && Math.max(...wz) < 20 && on.max === 20, `nie über 20 mm, und der höhere Turm bleibt der höhere (200 mm im Maßstab werden ${on.of(200, true).toFixed(3)} mm)`);
  ok(on.of(10, false) === 10 && on.of(18, false) === 15 && on.of(60, false) === 18, 'andere Häuser über 14 mm gestaucht, höchstens 18 mm');
  ok(near(heightScale(on, 95, 0.24, false), on.of(22.8, false) / 95, 1e-9) && heightScale(on, 50, 0.24, false) === 0.24, 'andere Häuser: das ganze Gebäude wird gestaucht, seine Proportionen bleiben');
  // Petrikirche (117 m, Schiff 35 m) auf einer 1 km breiten Karte: Das Schiff überragt die Häuser daneben (15 m)
  const v1 = (182 / 1000) * 2, up = toMM(on.profile(117, v1)), even = (35 * on.of(117 * v1, true)) / 117;
  ok(near(up(117), on.of(117 * v1, true), 1e-9) && up(35) > even + 2 && up(35) > 1.4 * 15 * v1 && up(35) < 35 * v1, `Kirche: gestaucht wird vor allem der Turm, das Schiff bleibt ${up(35).toFixed(1)} mm hoch (gleichmäßig wären es ${even.toFixed(1)} mm, ein Haus mit 15 m hat ${(15 * v1).toFixed(1)} mm)`);
  ok(on.profile(40, 0.2) === 0.2 && off.profile(100, 0.24) === 0.14 && [0.5, 3, 9, 14, 18].every((mm) => near(up(toM(up, mm, 117)), mm, 1e-6)) && toM(0.2, 5, 40) === 25, 'niedrige Bauwerke bleiben im Maßstab, Umkehrung stimmt');
}

// ---------------------------------------------------------------------------
console.log('D. Kleine Karte am Kröpeliner Tor (Rostock)');
const tor = byKey.get('R02'), RE = 6371008.8;
const lat0 = tor.lat, lon0 = tor.lon, kx = (Math.PI / 180) * RE * Math.cos((lat0 * Math.PI) / 180), ky = (Math.PI / 180) * RE;
const ll = (x, y) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx });
let id = 1;
const way = (pts, tags, closed = true) => { const g = pts.map(([x, y]) => ll(x, y)); if (closed) g.push(g[0]); return { type: 'way', id: id++, tags, geometry: g }; };
const quad = (cx, cy, a, b = a, w = 0) => { const c = Math.cos((w * Math.PI) / 180), s = Math.sin((w * Math.PI) / 180); return [[-a / 2, -b / 2], [a / 2, -b / 2], [a / 2, b / 2], [-a / 2, b / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]); };
/** Amtliches Gebäude mit flachem Dach (Format von laserdata.js). */
const lod = (name, pts, h) => ({ id: name, base: 10, faces: [[pts.flatMap(([x, y]) => { const q = ll(x, y); return [q.lat, q.lon, 10 + h]; })]] });
// Tor (18,8 | −5,8), Wohnhäuser, Kirche mit Turm, Hochhaus; Straße und Park
const osm = parseOverpass(JSON.stringify({ version: 0.6, elements: [
  way(quad(18.8, -5.8, 11.2, 9.6, 110), { building: 'yes', height: '36' }),
  way(quad(-150, 100, 60, 25), { building: 'church', amenity: 'place_of_worship', height: '95' }),
  way(quad(150, 100, 25, 25), { building: 'apartments', height: '95' }),
  way(quad(0, -150, 200, 60), { leisure: 'park' }),
  way([[-300, 40], [300, 40]], { highway: 'secondary' }, false),
] }));
const lod2 = { sources: ['test'], label: 'Test', credits: [], buildings: [
  lod('tor', quad(18.8, -5.8, 11.2, 9.6, 110), 36), lod('haus1', quad(-60, 0, 14, 10), 11), lod('haus2', quad(90, -20, 14, 10), 11),
  lod('schiff', quad(-140, 100, 40, 25), 30), lod('turm', quad(-170, 100, 14, 14), 95), lod('hoch', quad(150, 100, 25, 25), 95),
] };
const MITTE = [-200, 0]; // Kartenmitte (m vom Ankerpunkt des Tors): So steht die Marienkirche nicht mit auf der Karte
const params = (o = {}) => ({
  name: 'Test', center: ll(...MITTE), groundWidth: 1500, width: 210, shape: 'square', terrain: { enabled: false }, text: { top: '', bottom: '' },
  marker: { enabled: false }, ...o,
});
const build = (o, x = { lod2 }) => buildModel(osm, params(o), () => {}, x);
// Der Sockel zählt nicht mit: Seit 3.9 steht auf der Rückseite die Adresse openstreetmap.org/copyright
const hashOf = (res) => { const h = crypto.createHash('md5'); for (const a of res.assembled) { if (a.key === 'base') continue; const m = G.meshArrays(a.mesh); h.update(a.key); h.update(Buffer.from(m.positions.buffer, m.positions.byteOffset, m.positions.byteLength)); h.update(Buffer.from(m.indices.buffer, m.indices.byteOffset, m.indices.byteLength)); } return h.digest('hex'); };
const part = (res, key) => res.assembled.filter((q) => q.key === key);
/** Höchster Punkt eines Teils in einem Kreis um (x, y) in m vom Tor aus, in mm über dem Land. */
const topAt = (res, keys, x, y, r = 8, turn = 0) => {
  const s = res.meta.dims.innerW / res.meta.groundW, c = Math.cos((turn * Math.PI) / 180), q = Math.sin((turn * Math.PI) / 180);
  const u = x - MITTE[0], v = y - MITTE[1], X = (u * c - v * q) * s, Y = (u * q + v * c) * s;
  let t = 0;
  for (const a of res.assembled) {
    if (!keys.includes(a.key)) continue;
    const o = a.offset || [0, 0, 0], cut = G.inter3(a.mesh, G.slab(G.circle2(r * s, 24, X - o[0], Y - o[1]), 0, 1000));
    if (!cut.isEmpty()) t = Math.max(t, G.bbox3(cut)[5] + o[2] - res.meta.heights.land);
  }
  return t;
};
const VZ = (182 / 1500) * DEFAULTS.layers.bldScale; // mm je m
const RULE = heightRule(DEFAULTS.layers, true), TOR = RULE.of(RULE.cap, true); // so hoch wird ein kleines Wahrzeichen höchstens
{
  const r = build({ landmarks: { enabled: false } }), h = hashOf(r);
  ok(h === '48c02574a984db94ca466e79b7b76a77', `abgeschaltet: Netze Byte für Byte wie in Version 3.2 (${h.slice(0, 8)})`);
  ok(r.meta.landmarks === null && !part(r, 'landmark').length, 'abgeschaltet: keine Wahrzeichen im Modell');
  ok(near(topAt(r, ['buildings'], -170, 100), 14, 0.05) && near(topAt(r, ['buildings'], 150, 100), 14, 0.05), 'abgeschaltet: Kirchturm und Hochhaus bei 14 mm');
  G.freeAll();
}
{
  const r = build(), l = r.meta.landmarks;
  ok(l.length === 1 && l[0].k === 'R02' && l[0].art === 'eigen' && l[0].zeigen, `eingeschaltet: ${l.map((x) => x.name).join(', ')} mit eigener Form`);
  const top = topAt(r, ['landmark'], 18.8, -5.8);
  ok(near(top, TOR, 0.15) && near(l[0].mm, TOR, 0.15) && l[0].f > 1, `Tor ${top.toFixed(1)} mm hoch: vergrößert (${l[0].f}-fach), nach der Höhenregel höchstens ${TOR.toFixed(1)} mm`);
  ok(topAt(r, ['buildings'], 18.8, -5.8, 4) === 0, 'der amtliche Klotz an seiner Stelle ist weg');
  ok(topAt(r, ['landmark', 'buildings', 'land'], 18.8, -5.8, 0.6) > 10, 'über der Durchfahrt steht der Turm');
  const z = part(r, 'landmark')[0], gate = G.track(z.mesh.slice((r.meta.heights.land + 0.4) / G.ZU)).toPolygons();
  ok(gate.length === 2, `Durchfahrt unten offen: ${gate.length} Pfeiler`);
  const kirche = topAt(r, ['buildings'], -170, 100), schiff = topAt(r, ['buildings'], -130, 100, 4), hoch = topAt(r, ['buildings'], 150, 100);
  ok(near(kirche, RULE.of(95 * VZ, true), 0.1) && kirche > 14.5, `Kirche zählt von selbst als Wahrzeichen: Turm ${kirche.toFixed(1)} mm`);
  ok(near(schiff, toMM(RULE.profile(95, VZ))(30), 0.05) && schiff / kirche > 30 / 95 + 0.03 && schiff < 30 * VZ, `Schiff weniger gestaucht als der Turm (${schiff.toFixed(1)} mm)`);
  ok(near(hoch, Math.min(18, 14 + (95 * VZ - 14) / 4), 0.1), `Hochhaus daneben gestaucht: ${hoch.toFixed(1)} mm`);
  ok(!makeReport(r).issues.length, 'Prüfbericht ohne Fehler');
  ok(near(topAt(r, ['buildings'], -60, 0), 11 * VZ, 0.05), 'gewöhnliche Häuser unverändert');
  G.freeAll();
}
{
  // Amtliche Kirche mit spitzem Helm (60 bis 95 m) und dünner, frei stehender Glockenturm dicht an der Straße: Der Slicer
  // druckt beide ganz, der Kern des Glockenturms steht am Boden und weicht der Straße
  const spitz = (name, cx, cy, b, z0, z1) => { const q = quad(cx, cy, b), f = (pts) => [pts.flatMap(([x, y, h]) => { const w = ll(x, y); return [w.lat, w.lon, 10 + h]; })]; return { id: name, base: 10, faces: q.map((p, i) => f([[...p, z0], [...q[(i + 1) % 4], z0], [cx, cy, z1]])) }; };
  const mehr = parseOverpass(JSON.stringify({ version: 0.6, elements: [
    way(quad(-150, 100, 60, 25), { building: 'church', amenity: 'place_of_worship' }), way(quad(0, 47, 5.2, 5.2), { building: 'church', amenity: 'place_of_worship' }),
    way([[-300, 40], [300, 40]], { highway: 'secondary' }, false),
  ] }));
  const x = { lod2: { ...lod2, buildings: [lod('schiff', quad(-140, 100, 40, 25), 30), spitz('turm', -170, 100, 10, 60, 95), lod('glocken', quad(0, 47, 5, 5), 50)] } };
  const r = buildModel(mehr, params(), () => {}, x), land = r.meta.heights.land, s = r.meta.dims.innerW / r.meta.groundW;
  const b = part(r, 'buildings')[0], um = (X, Y) => G.inter3(b.mesh, G.slab(G.circle2(8 * s, 24, (X - MITTE[0]) * s - (b.offset || [0, 0])[0], (Y - MITTE[1]) * s - (b.offset || [0, 0])[1]), 0, 1000));
  const turm = um(-170, 100), glocke = um(0, 47);
  ok(!lost(turm, land).length && near(G.bbox3(turm)[5] - land, RULE.of(95 * VZ, true), 0.1), `amtlicher Kirchturm: Spitze wird bis ${(G.bbox3(turm)[5] - land).toFixed(1)} mm gedruckt`);
  ok(!lost(glocke, land).length && near(G.bbox3(glocke)[5] - land, RULE.of(50 * VZ, true), 0.1) && !G.offset2(glocke.slice((land + 1.3) / G.ZU), -0.45, 'Miter').isEmpty(), 'dünner Glockenturm an der Straße (0,6 mm): vom Boden bis zur Spitze gedruckt, unten kräftiger');
  ok(!makeReport(r).issues.length, 'Prüfbericht ohne Fehler, keine Überschneidung mit der Straße');
  G.freeAll();
}
{
  // Tor am Kartenrand: nicht ganz auf der Karte, also wie ohne Katalog
  const r = build({ center: ll(18.8 - 746, -5.8) });
  ok(r.meta.landmarks.length === 0 && !part(r, 'landmark').length, 'am Kartenrand angeschnitten: kein Wahrzeichen, amtliche Form bleibt');
  G.freeAll();
}
{
  const r = build({ rotation: -30 });
  ok(r.meta.landmarks.length === 1 && near(topAt(r, ['landmark'], 18.8, -5.8, 8, -30), TOR, 0.15), 'gedrehte Karte: Tor steht an seiner Stelle');
  G.freeAll();
}
{
  const r = build({ groundWidth: 2400 });
  ok(r.meta.landmarks === null && r.meta.lod.blocks, 'Häuserblöcke ab etwa 1:11.000: keine Wahrzeichen');
  G.freeAll();
  // Dienst mit den 3D-Gebäuden nicht erreichbar: nur Umrisse aus OpenStreetMap
  const q = build({}, {});
  ok(q.meta.landmarks.length === 1 && near(topAt(q, ['landmark'], 18.8, -5.8), TOR, 0.15), 'ohne amtliche 3D-Gebäude: eigene Form steht trotzdem');
  ok(topAt(q, ['buildings'], -150, 100) <= 14.01, 'Kirche nur als Umriss mit Turmhöhe: kein Klotz über 14 mm');
  ok(!makeReport(q).issues.length, 'Prüfbericht ohne Fehler');
  G.freeAll();
}
{
  // Rechte laufen erst noch ab: Der Eintrag zählt vor dem Stichtag nicht
  const later = L.filter((e) => e.ab);
  ok(later.length === 2 && later.every((e) => /^\d{4}-01-01$/.test(e.ab)), `${later.map((e) => e.name).join(' und ')}: erst ab ${later[0].ab}`);
}
{
  const S = {}, old = params(); // gespeichert von 3.2: ohne landmarks
  delete old.landmarks;
  applyOrder(S, { version: '3.2', params: old });
  ok(S.params.landmarks.enabled === false, 'Auftrag aus 3.2: Wahrzeichen bleiben aus, die Nachbestellung sieht aus wie das Original');
  applyOrder(S, { version: '3.3', params: { ...old, landmarks: { enabled: true } } });
  ok(S.params.landmarks.enabled === true, 'Auftrag aus 3.3: Wahrzeichen an');
  const l = ['Dom', 'Rathaus', 'Tor', 'Brücke', 'Schloss', 'Turm', 'Museum', 'Oper'].map((name) => ({ name, zeigen: true }));
  ok(landmarkLine([]) === '' && landmarkLine(l.slice(0, 1)) === 'Dom' && landmarkLine(l.slice(0, 3)) === 'Dom, Rathaus und Tor', 'Zeile „Auf Ihrer Karte“');
  ok(landmarkLine(l) === 'Dom, Rathaus, Tor, Brücke, Schloss, Turm und 2 weitere' && landmarkLine(l.slice(0, 7)).endsWith('Turm und Museum'), 'viele Wahrzeichen werden zusammengefasst');
  ok(landmarkLine([{ name: 'Fernsehturm', zeigen: false }, { name: 'Dom', zeigen: true }]) === 'Dom', 'geschützte Namen fehlen in der Zeile');
}

// ---------------------------------------------------------------------------
console.log('E. Markierung neben dem Wahrzeichen (seit 3.3.1)');
{
  const M0 = { heart: 'Herz', star: 'Stern', dot: 'Punkt', pin: 'Pin' };
  const SCALE = 182 / 1500; // mm je m am Boden
  /** Karte mit einer Markierung bei (x, y) m vom Tor: Werte zum Prüfen (alles in mm). */
  const mit = (kind, x, y, o = {}, daten = { lod2 }, wo = osm) => {
    const c = ll(x, y), r = buildModel(wo, params({ marker: { enabled: true, kind, lat: c.lat, lon: c.lon, size: 7, height: 4, ...(o.marker || {}) }, ...o.params }), () => {}, daten);
    const um = (keys) => { const l = r.assembled.filter((q) => keys.includes(q.key)); return l.length ? G.union2(l.map((q) => G.track(q.mesh.project()))) : G.empty2(); };
    const turn = ((o.params && o.params.rotation) || 0) * Math.PI / 180, u = (x - MITTE[0]) * SCALE, v = (y - MITTE[1]) * SCALE;
    const ort = [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn)], pos = r.meta.marker;
    const Mk = um(['marker', 'markerCap']), luft = (cs) => { if (cs.isEmpty()) return 99; for (let d = 0; d < 12; d += 0.05) if (!G.inter2(G.offset2(Mk, d, 'Round', 32), cs).isEmpty()) return d; return 12; };
    return { r, um, luft, Mk, b: r.meta.beside, weg: pos ? Math.hypot(pos[0] - ort[0], pos[1] - ort[1]) : null, dx: pos ? pos[0] - ort[0] : 0, dy: pos ? pos[1] - ort[1] : 0, hoch: r.meta.heights.markerTop - r.meta.heights.land, ok: !makeReport(r).issues.length };
  };
  const frei = build(), torFrei = part(frei, 'landmark')[0], volFrei = G.vol3(torFrei.mesh), torUm = G.bounds2(G.track(torFrei.mesh.project()));
  for (const kind of ['heart', 'star', 'dot', 'pin']) {
    const q = mit(kind, 18.8, -5.8), l = part(q.r, 'landmark'), d = q.luft(q.um(['landmark']));
    ok(l.length === 1 && l[0].slot === DEFAULTS.slots.buildings && near(G.vol3(l[0].mesh), volFrei, 1e-6) && part(q.r, 'marker').length === 1 && part(q.r, 'markerCap').length === 1 && !q.r.assembled.some((a) => a.key === 'landmarkOn'),
      `${M0[kind]} auf dem Tor: Tor ganz und in der Farbe der Gebäude, ${M0[kind]} vollständig`);
    ok(q.b && q.b.move && q.b.at[0].k === 'R02' && d >= 0.75 && d <= 2.6 && q.ok && near(q.hoch, 4, 0.01), `… ${d.toFixed(2)} mm daneben (${q.weg.toFixed(1)} mm vom Ort), 4 mm hoch neben dem ${TOR.toFixed(1)} mm hohen Tor`);
    if (kind === 'heart') {
      ok(q.r.warnings.some((w) => /hätte ein Wahrzeichen \(Kröpeliner Tor\) verdeckt.*direkt daneben/.test(w)) && besideLandmark(q.r.meta).wo === 'dem Wahrzeichen (Kröpeliner Tor)' && besideLandmark(q.r.meta).move, 'Prüfbericht und Zusammenfassung sagen es');
    }
    G.freeAll();
  }
  {
    // Zwei Meter neben der Wand: Das Herz ragt hinein und rückt nur so weit wie nötig, der Ort bleibt unter ihm
    const x = (torUm[2] / SCALE) + MITTE[0] + 2, q = mit('heart', x, -5.8);
    ok(q.b && q.b.move && q.weg > 0.5 && q.weg < 4.6 && q.luft(q.um(['landmark'])) >= 0.75 && near(G.vol3(part(q.r, 'landmark')[0].mesh), volFrei, 1e-6), `Herz ragt nur hinein: ${q.weg.toFixed(1)} mm zur Seite, Tor ganz`);
    G.freeAll();
    // Pin mit der Spitze südlich vom Tor: Sie zeigt auf den Ort, der Pin bleibt stehen
    const p = mit('pin', 18.8, (torUm[1] / SCALE) - 12);
    ok(p.b && !p.b.move && p.weg < 1e-6 && !part(p.r, 'landmark').length && p.ok, 'Pin mit der Spitze neben dem Tor: bleibt genau dort, auch wenn sein Kopf das Tor verdeckt');
    ok(p.r.warnings.some((w) => /Der Pin verdeckt ein Wahrzeichen \(Kröpeliner Tor\)/.test(w)) && besideLandmark(p.r.meta).was === 'das Wahrzeichen (Kröpeliner Tor)', '… mit Hinweis');
    G.freeAll();
    const k = mit('pin', -128, 100 - 12.5 - 12);
    ok(k.b && !k.b.move && k.b.at[0].wort === 'Kirche' && k.r.warnings.some((w) => /Der Pin ragt in eine Kirche hinein/.test(w)) && besideLandmark(k.r.meta).was === 'ein Stück von der Kirche' && k.ok, 'Pin mit der Spitze vor der Kirche: ragt hinein, bleibt stehen, mit Hinweis');
    G.freeAll();
  }
  {
    // Kirche (nicht in der Liste): genauso, das Herz steht neben Turm und Schiff
    const q = mit('heart', -150, 100), B = q.um(['buildings']), cx = (-150 - MITTE[0]) * SCALE, cy = 100 * SCALE, kirche = G.inter2(B, G.rect2(8, 4, cx, cy));
    ok(q.b && q.b.move && q.b.at[0].wort === 'Kirche' && besideLandmark(q.r.meta).wo === 'der Kirche' && q.r.warnings.some((w) => /hätte eine Kirche verdeckt/.test(w)), 'Herz auf der Kirche: rückt daneben, „der Kirche“');
    ok(near(kirche.area(), (40 * 25 + 14 * 14) * SCALE * SCALE, 0.4) && q.luft(kirche) >= 0.75 && q.luft(kirche) <= 2.6 && near(q.hoch, 4, 0.01) && q.ok, `Kirche ganz, Herz ${q.luft(kirche).toFixed(2)} mm daneben und nicht so hoch wie ihr Turm`);
    G.freeAll();
    // nur OSM-Umrisse (Dienst mit den 3D-Gebäuden nicht erreichbar)
    const o = mit('heart', -150, 100, {}, {});
    ok(o.b && o.b.move && o.b.at[0].wort === 'Kirche' && o.ok, 'ohne amtliche 3D-Gebäude: genauso');
    G.freeAll();
  }
  {
    // Bauwerk der Liste mit amtlicher Form (Universität) – und dasselbe nur mit OSM-Umriss: Der Name stimmt in beiden Fällen
    const u = byKey.get('R12'), ux = (u.lon - lon0) * kx, uy = (u.lat - lat0) * ky, q0 = quad(ux, uy, 45, 20);
    const o = parseOverpass(JSON.stringify({ version: 0.6, elements: [way(q0, { building: 'university', height: '23' })] }));
    for (const [d, was] of [[{ lod2: { ...lod2, buildings: [lod('uni', q0, 23)] } }, 'amtliche Form'], [{}, 'nur OSM-Umriss']]) {
      const q = mit('heart', ux, uy, {}, d, o);
      ok(!OSM_TEILE.R12 && !EIGENE_TEILE.R12 && q.b && q.b.move && q.b.at.length === 1 && q.b.at[0].name === 'Universität' && q.b.at[0].zeigen && q.luft(q.um(['buildings'])) >= 0.75 && near(q.hoch, 4, 0.01) && q.ok
        && q.r.warnings.some((w) => /hätte ein Wahrzeichen \(Universität\) verdeckt/.test(w)), `Bauwerk der Liste, ${was}: Herz ${q.luft(q.um(['buildings'])).toFixed(2)} mm daneben, Name „${q.b.at[0].name}“`);
      G.freeAll();
    }
  }
  {
    // Dicht daneben gesetzt, aber ohne Berührung: bleibt stehen; ein Wahrzeichen hebt die Markierung nicht an, ein Haus schon
    const k = mit('heart', -170 - 7 - 29 - 10, 100), w = mit('heart', 150 + 12.5 + 29 + 6, 100);
    ok(!k.b && k.weg < 1e-6 && near(k.hoch, 4, 0.01) && k.ok, `Herz neben dem ${RULE.of(95 * VZ, true).toFixed(0)} mm hohen Kirchturm: bleibt am Ort und ${k.hoch.toFixed(1)} mm hoch`);
    ok(!w.b && w.hoch >= 14 + (95 * VZ - 14) / 4 + 1 - 1e-6 && w.hoch < 18 && w.ok, `Herz neben dem Hochhaus: ${w.hoch.toFixed(1)} mm, 1 mm darüber wie seit 2.9.2`);
    G.freeAll();
  }
  {
    // Weit weg von jedem Wahrzeichen: dieselben Dreiecke wie in 3.3 (nur ihre Reihenfolge hängt vom Speicher ab). Tor und
    // Kirche sehen seit 3.7 anders aus, Gebäude und Wahrzeichen zählen deshalb nicht mit, ebenso der Sockel (Rückseite seit 3.9 neu)
    const kanon = (res) => {
      const h = crypto.createHash('md5');
      for (const a of res.assembled) {
        if (a.key === 'buildings' || a.key === 'landmark' || a.key === 'base') continue;
        const { positions: P, indices: I } = G.meshArrays(a.mesh), T = [], v = (i) => `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
        for (let t = 0; t < I.length; t += 3) { const q = [v(I[t]), v(I[t + 1]), v(I[t + 2])], k = q.indexOf([...q].sort()[0]); T.push([q[k], q[(k + 1) % 3], q[(k + 2) % 3]].join(' ')); }
        h.update(`${a.key}\n${T.sort().join('\n')}`);
      }
      return h.digest('hex');
    };
    const alt = { heart: 'bc1313296f7f6198b33056093ace1c3a', pin: 'bff57b15f32fb0f585e086718d4e6c26' };
    ok(Object.entries(alt).every(([kind, h]) => { const q = mit(kind, 90, -20), g = kanon(q.r) === h; G.freeAll(); return g; }), 'Herz und Pin auf einem Wohnhaus: Dreieck für Dreieck wie in Version 3.3');
  }
  {
    const q = mit('heart', 18.8, -5.8, { params: { rotation: -30 } });
    ok(q.b && q.b.move && q.luft(q.um(['landmark'])) >= 0.75 && q.luft(q.um(['landmark'])) <= 2.6 && q.ok, 'gedrehte Karte: Herz steht neben dem Tor');
    G.freeAll();
  }
  {
    // Platz rings um das Tor (schwarze Fläche): um das Herz bleibt ein weißer Rand
    const platz = parseOverpass(JSON.stringify({ version: 0.6, elements: [way(quad(18.8, -5.8, 11.2, 9.6, 110), { building: 'yes', height: '36' }), way(quad(18.8, -5.8, 220, 220), { highway: 'pedestrian', area: 'yes' })] }));
    const q = mit('heart', 18.8, -5.8, {}, {}, platz), R = q.um(['roads']);
    ok(q.b && q.b.move && !R.isEmpty() && q.luft(R) >= 0.7 && q.luft(R) <= 1.1 && q.ok, `Herz auf einem schwarzen Platz: ${q.luft(R).toFixed(2)} mm weißer Rand ringsum`);
    G.freeAll();
  }
  {
    // Hof einer großen Kirchenanlage: Passt das Herz hinein, bleibt es dort und steigt über die Dächer; ist er zu eng, rückt es hinaus
    const hof = (innen, h) => {
      const a = innen + 24, o = parseOverpass(JSON.stringify({ version: 0.6, elements: [way(quad(-200, 0, a, a), { building: 'monastery', amenity: 'place_of_worship', religion: 'christian' })] }));
      const t = innen / 2 + 6; // vier Flügel, 12 m tief
      return [o, { lod2: { ...lod2, buildings: [lod('s', quad(-200, -t, a, 12), h), lod('n', quad(-200, t, a, 12), h), lod('w', quad(-200 - t, 0, 12, innen), h), lod('o', quad(-200 + t, 0, 12, innen), h)] } }];
    };
    const [o1, d1] = hof(84, 30), weit = mit('heart', -200, 0, {}, d1, o1);
    ok(!weit.b && weit.weg < 1e-6 && weit.hoch >= 30 * VZ + 1 - 1e-6 && weit.hoch < 30 * VZ + 1.3 && weit.ok, `Herz im Hof: bleibt dort, ${weit.hoch.toFixed(1)} mm hoch über den ${(30 * VZ).toFixed(1)} mm hohen Flügeln`);
    G.freeAll();
    const [o2, d2] = hof(40, 30), eng = mit('heart', -200, 0, {}, d2, o2);
    ok(eng.b && eng.b.move && eng.weg > 7 && eng.luft(eng.um(['buildings'])) >= 0.75 && eng.ok, `Hof zu eng: Herz steht ${eng.weg.toFixed(1)} mm weiter vor der Anlage`);
    G.freeAll();
  }
  {
    // Riesige Markierung, kein Platz: bleibt stehen wie bis 3.2, mit Hinweis
    const q = mit('dot', 18.8, -5.8, { marker: { size: 170 } });
    ok(q.b && !q.b.move && q.r.warnings.some((w) => /Ringsum ist kein Platz/.test(w)), 'kein Platz: Markierung bleibt, Prüfbericht sagt es');
    G.freeAll();
  }
  const wo = (at) => besideLandmark({ beside: { move: true, at } });
  ok(besideLandmark({ beside: null }) === null && besideLandmark(null) === null && wo([{ name: 'Fernsehturm', zeigen: false }]).wo === 'dem Wahrzeichen' && wo([{ wort: 'Gotteshaus' }]).wo === 'dem Gotteshaus' && wo([{ wort: 'Synagoge' }]).wo === 'der Synagoge', 'geschützte Namen fehlen, Gotteshäuser heißen richtig');
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles in Ordnung.');
process.exit(fails ? 1 : 0);
