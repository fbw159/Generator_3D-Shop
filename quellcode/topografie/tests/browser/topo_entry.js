// Testbündel für echte Daten im Browser (nicht Teil des Programms): lädt Höhen und Gewässer für einen Ort, rechnet das
// Modell wie die Seite und meldet Kennzahlen – ohne die Seite zu öffnen und ohne gespeicherte Einstellungen anzufassen.
// Stand auf einen Zweig schieben, dann in der Konsole einer https-Seite:
//   const B = 'https://cdn.jsdelivr.net/gh/fbw159/Generator_3D-Shop@<commit>/';
//   const { TOPO } = await import(B + 'quellcode/topografie/tests/browser/topo.mjs');
//   await TOPO.start(B + 'topografie.html');                 // Rechenkern und Schriften aus der gebauten Seite
//   await TOPO.karte({ lat: 46.378, lon: 13.837, km: 8 });   // wie das Programm
//   await TOPO.karte({ lat: 46.378, lon: 13.837, km: 8, official: false });   // „Amtliche Höhen“ aus (Terrain Tiles)
//   await TOPO.karte({ lat: 54.15, lon: 12.08, km: 10, wie: '3.8' });         // danach: Regeln wie in 3.8, '3.5' oder '3.4', gleiche Daten
//   await TOPO.foto('Warnemünde 3.6');                        // 3D-Ansicht des Programms als Bild auf der Seite
//   TOPO.bild();                                             // Relief als Bild auf der Seite
// Neu bauen: node topografie/tests/browser/build_topo.mjs
import { planGeometry, withDefaults } from '../../src/core/proj.js';
import { makeSampler } from '../../src/core/sampler.js';
import { buildTopo, orderJson } from '../../src/ui/engine.js';
import { Preview } from '../../../stadtkarte/src/ui/preview.js';

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const wasser = new Map(), hoehen = new Map(); // Gewässer und Höhen je Ort: alt und neu mit denselben Daten rechnen

/** Fläche für Bilder über der Seite. */
function kiste() {
  let box = document.getElementById('topo-bild');
  if (!box) { box = document.createElement('div'); box.id = 'topo-bild'; box.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99999;display:flex;flex-wrap:wrap;align-content:flex-start;gap:8px;overflow:auto'; document.body.appendChild(box); }
  return box;
}

export const TOPO = {
  last: null,
  speicher: { wasser, hoehen }, // zum Weitergeben an ein anderes Bündel (spart Abrufe)

  /** Rechenkern, Schriften und Programm des Rechenprozesses aus einer gebauten topografie.html übernehmen. */
  async start(url) {
    const doc = new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/html');
    for (const id of ['wasm-b64', 'fonts-data', 'worker-src']) {
      const have = document.getElementById(id);
      if (have) have.remove();
      const s = document.createElement('script');
      s.type = 'text/plain'; s.id = id; s.textContent = doc.getElementById(id).textContent;
      document.body.appendChild(s);
    }
    return 'bereit';
  },

  /** Karte erzeugen. Zeiten in ms: dem (Höhen laden), ganz (alles). gipfel [lat, lon]: Höhe dort im Umkreis von 150 m. */
  async karte({ lat, lon, km, official = true, wie = '', name = 'Test', gipfel = null, params = {} }) {
    const p = withDefaults({ name, center: { lat, lon }, groundWidth: km * 1000, text: { top: name.toUpperCase() }, ...params });
    p.relief = { ...p.relief, official };
    const ort = [lat, lon, km].join();
    const S = { params: p, dem: null, water: wasser.get(ort) || null, worker: null, track: null };
    if (hoehen.has(`${ort},${official}`)) Object.assign(S, hoehen.get(`${ort},${official}`));
    const n0 = performance.getEntriesByType('resource').length;
    const t0 = performance.now();
    let tDem = 0;
    const busy = (t) => { if (S.dem && !tDem) tDem = performance.now() - t0; TOPO.stand = t; };
    if (wie && !S.dem) throw new Error('erst mit dem Programm rechnen, dann wie in einer früheren Version');
    if (wie) S.dem = { ...S.dem, below: undefined, lava: undefined, ...(wie === '3.8' ? {} : { low: undefined, fine: undefined }), ...(wie === '3.4' ? { flat: undefined } : {}) };
    const res = await buildTopo(S, p, { busy, needWater: true });
    if (!wie) { hoehen.set(`${ort},${official}`, { dem: S.dem, demKey: S.demKey, demCellM: S.demCellM }); if (hoehen.size > 3) hoehen.delete(hoehen.keys().next().value); }
    const ganz = performance.now() - t0;
    S.worker.terminate(); // gibt den Speicher des Rechenkerns frei
    wasser.set(ort, S.water);
    const plan = planGeometry(S.builtParams), m = res.meta, pl = res.report.plates[0];
    const sample = makeSampler(S.dem);
    let top = -Infinity, at = null;
    if (gipfel) {
      const c = Math.cos((gipfel[0] * Math.PI) / 180);
      for (let y = -150; y <= 150; y += 3) for (let x = -150; x <= 150; x += 3) { const v = sample(gipfel[0] + y / 111320, gipfel[1] + x / (111320 * c)); if (v > top) top = v; }
      at = r1(top);
    }
    // höchster Wert der Höhendaten im Ausschnitt (feiner als das Raster des Modells)
    let hi = -Infinity;
    const W = plan.dims.innerW, H = plan.dims.innerH, st = plan.cell / 2;
    for (let y = -H / 2; y <= H / 2; y += st) for (let x = -W / 2; x <= W / 2; x += st) { const v = sample(...plan.proj.toLatLon(x, y)); if (v > hi) hi = v; }
    const json = orderJson(S, S.builtParams, true);
    const layers = S.dem.layers || [S.dem];
    TOPO.last = { S, res, plan, json };
    const z = m.zones || {};
    return {
      ort: name, km, official, quelle: m.demLabel || `Terrain Tiles z${S.dem.z}`, ebenen: layers.map((l) => `${l.source} ${l.w || l.nx}×${l.h || l.ny}${l.z != null ? ` z${l.z}` : ''}${l.filled ? ` gefüllt ${l.filled}` : ''}`),
      daten: r1(hi), modell: [r1(m.lo), r1(m.hi)], gipfel: at, relief: r1(m.reliefMM), fach: r2(m.exaggeration), regel: m.relief.rule, grenze: m.relief.limit, flach: m.relief.flat, wald: m.relief.bumps,
      fels: z.rock ? `ab ${z.lines.rock} m, ${r1(z.rock.share)} %` : '–', schnee: z.snow ? `ab ${z.lines.snow} m, ${r1(z.snow.share)} %` : '–',
      wechsel: pl.swaps, zeit: Math.round(res.report.plates.reduce((s, x) => s + x.time_s, 0) / 60), gramm: Math.round(res.report.plates.reduce((s, x) => s + x.material_g, 0)),
      meer: m.seaLevel, seen: m.lakes, gewaesser: S.water && S.water.source ? S.water.source + (S.water.lakesFrom ? '+osm' : '') : null, ms: { dem: Math.round(tDem), ganz: Math.round(ganz), rechnen: m.ms }, auftragMB: r2(json.length / 1e6), abrufe: performance.getEntriesByType('resource').length - n0,
      hinweise: res.warnings, fehler: res.report.issues, ueberschneidung: pl.objects.map((o) => o.overlap_mm3), quellen: m.credits, ausfall: S.dem.outage || null, rueckseite: m.back, summe: await TOPO.summe(), gelaende: await TOPO.summe('Gelände'),
    };
  },

  /** 3D-Ansicht des letzten Modells wie im Programm, als Bild mit Titel auf der Seite. art: 'persp' oder 'top'. */
  async foto(titel, w = 900, h = 640, art = 'persp') {
    if (!TOPO.sicht) TOPO.sicht = new Preview(document.createElement('canvas'));
    const { res } = TOPO.last;
    TOPO.sicht.setData({ meshes: res.meshes, plates: res.plates, colors: res.params.filaments.map((f) => f.color) });
    const png = await TOPO.sicht.snapshot('product', w, h, null, art, 0xf1f4f6);
    const fig = document.createElement('figure'), img = document.createElement('img');
    fig.style.cssText = 'margin:0;font:600 15px/1.4 sans-serif;color:#0a2989'; fig.textContent = titel;
    img.src = URL.createObjectURL(new Blob([png], { type: 'image/png' })); img.style.cssText = `display:block;width:${w / 2}px`; fig.appendChild(img);
    kiste().appendChild(fig);
    await img.decode();
    return [w, h, png.length];
  },

  /** Prüfsumme über die Netze des letzten Modells (gleiche Summe = gleiches Modell); teil: nur Teile mit diesem Namen. */
  async summe(teil = '') {
    const parts = TOPO.last.res.meshes.filter((x) => x.view === 'plate' && x.name.includes(teil)).flatMap((x) => [new Uint8Array(x.positions.buffer), new Uint8Array(x.indices.buffer)]);
    const h = await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer());
    return Array.from(new Uint8Array(h).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
  },

  /** Stufe an der Grenze zwischen der ersten und der nächsten Ebene eines Stapels (m): Unterschied beider Höhen dort. */
  stufe() {
    const { S, plan } = TOPO.last;
    if (S.dem.kind !== 'stack') return null;
    const [a, b] = S.dem.layers.map((l) => makeSampler(l));
    const W = plan.dims.innerW, H = plan.dims.innerH, c = plan.cell, d = [];
    for (let y = -H / 2; y <= H / 2; y += c) for (let x = -W / 2; x < W / 2; x += c) {
      const v = a(...plan.proj.toLatLon(x, y));
      if (!Number.isFinite(v)) continue;
      if ([[c, 0], [-c, 0], [0, c], [0, -c]].every(([i, j]) => Number.isFinite(a(...plan.proj.toLatLon(x + i, y + j))))) continue;
      const w = b(...plan.proj.toLatLon(x, y));
      if (Number.isFinite(w)) d.push(v - w);
    }
    if (!d.length) return { punkte: 0 };
    const s = d.map(Math.abs).sort((x, y) => x - y), mean = d.reduce((x, y) => x + y, 0) / d.length;
    const mm = (m) => r2(m * plan.scale * TOPO.last.res.meta.exaggeration);
    return { punkte: d.length, mittel: r2(mean), median: r2(s[s.length >> 1]), p90: r2(s[Math.floor(s.length * 0.9)]), max: r2(s[s.length - 1]), imDruckMm: { median: mm(s[s.length >> 1]), p90: mm(s[Math.floor(s.length * 0.9)]) } };
  },

  /** Schummerung der Höhendaten im Ausschnitt (Licht von Nordwesten) als Bild auf der Seite, px Pixel breit. */
  bild(px = 700) {
    const { S, plan } = TOPO.last, s = makeSampler(S.dem), W = plan.dims.innerW, H = plan.dims.innerH;
    const w = px, h = Math.round((px * H) / W), v = new Float32Array(w * h), cell = plan.groundW / w;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = s(...plan.proj.toLatLon(((i + 0.5) / w - 0.5) * W, (0.5 - (j + 0.5) / h) * H));
    const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = cv.getContext('2d'), im = c.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = v[j * w + Math.max(0, i - 1)], b = v[j * w + Math.min(w - 1, i + 1)], d = v[Math.max(0, j - 1) * w + i], e = v[Math.min(h - 1, j + 1) * w + i];
      const gx = (b - a) / (2 * cell), gy = (d - e) / (2 * cell), n = Math.sqrt(1 + gx * gx + gy * gy), q = (j * w + i) * 4;
      const g = Number.isFinite(n) ? Math.max(0, Math.min(255, 255 * ((0.5 * gx - 0.5 * gy + 0.7) / n))) : 0;
      im.data[q] = Number.isFinite(n) ? g : 255; im.data[q + 1] = g; im.data[q + 2] = g; im.data[q + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    kiste().appendChild(cv);
    return `${w}×${h}`;
  },
};
