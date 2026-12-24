// zonen.js – Fels und Schnee seit dem 24.12.2026 (Wunsch Lennart: natürlicher, und wirklich einstellbar).
//
// Bis dahin durfte die Farbgrenze nur 0,5 mm von ihrer Höhe abweichen (relief.js, naturalOffsets) – der Schnee sah aus wie
// ein Klecks. Jetzt läuft er in Zungen die Rinnen hinunter, steile Wände bleiben grau, und das Grün zieht sich zwischen den
// Felsrippen hinauf. Dafür zählen Steilheit, Rinnen und Rippen sowie die Himmelsrichtung, gemittelt ENTLANG DER FALLLINIE:
// So entstehen Streifen den Hang hinunter statt runder Flecken.
//
// Jede Schicht, in der zwei Geländefarben liegen, kostet einen Farbwechsel. Wie weit eine Farbe von ihrer Grenzhöhe abweichen
// darf, steht deshalb als Band in Millimetern fest (bands): unter z − down gibt es sie nie, über z + up immer.
// Ohne Geometriekern: Rechenprozess (model.js) und die Sofortvorschau der Oberflächen (ui/vorschau.js) nutzen dasselbe.
// Alte Aufträge (dem.look fehlt) rechnen weiter mit relief.js.
import { gaussBlur, quantile, components } from './raster.js';
import { smoothNoise } from './relief.js';

export const LOOK = 2; // dem.look: Regeln, die mit den Höhendaten gespeichert werden (engine.js, ensureDem)

export const ZONEN = {
  // Schnee beginnt wie im Frühsommer etwas unter der Grenze des ewigen Schnees: um 29 % des Wegs bis zur Baumgrenze,
  // höchstens 250 m (sonst wäre das trockene Hochland von Tibet ganz weiß). In den Alpen sind das rund 2.550 statt
  // 2.800 m (Bild C, Lennart 24.12.2026).
  EARLY: { share: 0.29, max: 250 },
  // Skandinavien: Die Tabelle kennt nur den Breitengrad, im Binnenland liegt die Schneegrenze aber höher als an der Küste.
  // Deshalb höchstens ein Fünftel der Landfläche weiß, mit Fels zusammen höchstens die Hälfte (Lennart 24.12.2026).
  NORD: { lat: [57, 71.5], lon: [4, 32], snow: 0.2, both: 0.5 },
  // Band bei „Übergang“ 50 (Standard) und 100 in mm, ab 15 mm Reliefhöhe; darunter anteilig, mindestens MIN_SCALE
  ROCK: [1.6, 3.0], SNOW: [1.6, 2.6],
  // Schnee: So viele Bänder hoch dürfen steile Wände über der Schneegrenze noch grau bleiben
  WALLS: [2, 3.5],
  FULL_RELIEF: 15, MIN_SCALE: 0.4,
  SKIN: 0.4, // mm: So dick ist die Farbe mindestens
  // mm²: kleinere Flecken und Löcher verschwinden
  SPECK: 1.2, HOLE: 2.0,
  HALO: 0.7, // mm: So breit ist der Felssaum um den Schnee mindestens
  // Merkmale: Fels (Steilheit, Rippe, Schattenseite, Streuung) und Schnee (sanft, Rinne, Schattenseite, Streuung)
  W_ROCK: [0.5, 0.5, 0.3, 0.35], W_SNOW: [0.6, 0.35, 0.3, 0.35],
  // Übersichtskarten: Ist ein Rasterpunkt einen halben Kilometer und mehr breit, zeigt er keine Wände und Rinnen mehr, sondern
  // Gebirgszüge und Hochflächen. Dann liegt der Schnee auf den Kämmen (Rippe), nicht im Flachen – sonst wäre Tibet weiß.
  FAR: [250, 1000], W_SNOW_FAR: [0, -0.7, 0.2, 0.35],
  FALL: 1.8, // mm: So weit wird den Hang hinauf und hinunter gemittelt
  NEAR: 3, // mm: Vergleichsmaß sind die Hänge so nah an der Grenze
};

/** Gilt die Obergrenze für Skandinavien? center: { lat, lon } der Kartenmitte. Rückgabe: { snow, both } oder null. */
export function northCap(center) {
  const N = ZONEN.NORD;
  return center.lat >= N.lat[0] && center.lat <= N.lat[1] && center.lon >= N.lon[0] && center.lon <= N.lon[1] ? { snow: N.snow, both: N.both } : null;
}

/** Bänder (mm) zum Regler „Übergang“ (0 gerade … 50 Standard … 100 stark): { rock: { down, up }, snow: { down, up } } */
export function bands(blend, reliefMM) {
  const b = Math.max(0, Math.min(100, Number.isFinite(+blend) ? +blend : 50)) / 50;
  const s = Math.max(ZONEN.MIN_SCALE, Math.min(1, reliefMM / ZONEN.FULL_RELIEF));
  const at = ([mid, max]) => (b <= 1 ? mid * b : mid + (max - mid) * (b - 1));
  const r = at(ZONEN.ROCK) * s, w = at(ZONEN.SNOW) * s, k = b <= 1 ? ZONEN.WALLS[0] : at(ZONEN.WALLS);
  const zero = r < 0.1;
  return zero ? { rock: { down: 0, up: 0 }, snow: { down: 0, up: 0 } } : { rock: { down: r, up: r }, snow: { down: w, up: w * k } };
}

/** Mittel der Felder entlang der Falllinie (± len mm). land: nur diese Knoten; andere bleiben 0. */
function alongSlope(Z, g, fields, land, len = ZONEN.FALL) {
  const { nx, ny, c } = g, N = nx * ny, m = fields.length;
  const S = gaussBlur(Z, nx, ny, Math.max(0.6, 0.7 / c));
  const ux = new Float32Array(N), uy = new Float32Array(N), step = new Float32Array(N);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = j * nx + i, gx = (S[q + 1] - S[q - 1]) / (2 * c), gy = (S[q + nx] - S[q - nx]) / (2 * c), L = Math.hypot(gx, gy) + 1e-6;
    ux[q] = gx / L; uy[q] = gy / L; step[q] = Math.min(1, L / 0.12); // im Flachen gibt es keine Falllinie
  }
  const n = Math.max(1, Math.round(len / c));
  const out = fields.map(() => new Float32Array(N)), sum = new Float64Array(m);
  let W = 1;
  for (let t = 1; t <= n; t++) W += 2 * (1 - t / (n + 1));
  for (let q0 = 0; q0 < N; q0++) {
    if (!land[q0]) continue;
    const i0 = q0 % nx, j0 = (q0 - i0) / nx;
    for (let k = 0; k < m; k++) sum[k] = fields[k][q0];
    for (let sg = -1; sg <= 1; sg += 2) {
      let x = i0, y = j0, ax = ux[q0], ay = uy[q0];
      for (let t = 1; t <= n; t++) {
        x += sg * ax * step[q0]; y += sg * ay * step[q0];
        const xc = x < 0 ? 0 : x > nx - 1.001 ? nx - 1.001 : x, yc = y < 0 ? 0 : y > ny - 1.001 ? ny - 1.001 : y;
        const i = xc | 0, j = yc | 0, fx = xc - i, fy = yc - j, q = j * nx + i;
        const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, wt = 1 - t / (n + 1);
        for (let k = 0; k < m; k++) { const f = fields[k]; sum[k] += wt * (f[q] * w0 + f[q + 1] * w1 + f[q + nx] * w2 + f[q + nx + 1] * w3); }
        ax = ux[q] * w0 + ux[q + 1] * w1 + ux[q + nx] * w2 + ux[q + nx + 1] * w3;
        ay = uy[q] * w0 + uy[q + 1] * w1 + uy[q + nx] * w2 + uy[q + nx + 1] * w3;
      }
    }
    for (let k = 0; k < m; k++) out[k][q0] = sum[k] / W;
  }
  return out;
}

/**
 * Merkmale des Geländes je Knoten – hängen nicht von den Grenzen ab, deshalb nur einmal je Relief.
 * Z: Modellhöhen (mm), g = { nx, ny, c }, land: Landmaske, south: Südhalbkugel (Schattenseite ist dann Süden),
 * cellM: Rasterweite in der Natur (m).
 * Rückgabe: { slope, fine, coarse (Rippe +, Rinne −, im Maß von 0,8 und 2,2 mm), shade, noise, far (0 … 1: Übersichtskarte) }
 */
export function zoneFeatures(Z, g, land, south = false, cellM = 0) {
  const { nx, ny, c } = g, N = nx * ny;
  const S = gaussBlur(Z, nx, ny, Math.max(0.6, 0.4 / c));
  const A = gaussBlur(S, nx, ny, 0.8 / c), B = gaussBlur(S, nx, ny, 2.2 / c);
  const slope = new Float32Array(N), fine = new Float32Array(N), coarse = new Float32Array(N), shade = new Float32Array(N);
  const noise = smoothNoise(nx, ny, Math.max(2, 1.1 / c), 9);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = j * nx + i, zx = (S[q + 1] - S[q - 1]) / (2 * c), zy = (S[q + nx] - S[q - nx]) / (2 * c), sl = Math.hypot(zx, zy);
    slope[q] = sl; fine[q] = S[q] - A[q]; coarse[q] = S[q] - B[q];
    shade[q] = ((south ? zy : -zy) / Math.sqrt(sl * sl + 0.09)) * Math.min(1, sl / 0.35);
    noise[q] *= Math.min(1, sl / 0.25);
  }
  const [s, f, k, h, r] = alongSlope(Z, g, [slope, fine, coarse, shade, noise], land);
  const [n0, n1] = ZONEN.FAR;
  return { slope: s, fine: f, coarse: k, shade: h, noise: r, far: Math.max(0, Math.min(1, (cellM - n0) / (n1 - n0))) };
}

/** Mitte und Streuung (Anteil p) von f auf den Knoten list. */
function spreadOf(f, list, p) {
  const v = Float64Array.from(list, (q) => f[q]).sort(), med = quantile(v, 0.5);
  const d = v.map((x) => Math.abs(x - med)).sort();
  return [med, Math.max(1e-6, quantile(d, p))];
}

/**
 * Feld (mm) einer Zone: > 0 gehört dazu. key: 'rock' | 'snow', z: Grenzhöhe im Modell (mm), b = { down, up }.
 * Vergleichsmaß für „steil“ und „Rinne“ sind die Hänge an der Grenze selbst – so passt es für jeden Maßstab.
 */
export function zoneField(F, Z, g, land, key, z, b) {
  const { nx, ny, c } = g, N = nx * ny, f = new Float32Array(N).fill(-9);
  if (!(b.down > 0)) { for (let q = 0; q < N; q++) if (land[q]) f[q] = Z[q] - z; return f; }
  const rock = key === 'rock', w = rock ? ZONEN.W_ROCK : ZONEN.W_SNOW.map((v, i) => v + (ZONEN.W_SNOW_FAR[i] - v) * F.far), sg = rock ? 1 : -1;
  const near = [];
  let all = 0;
  for (let q = 0; q < N; q++) if (land[q]) { const d = Z[q] - z; if (rock ? Math.abs(d) < ZONEN.NEAR : d > -b.down) all++; }
  const every = Math.max(1, Math.floor(all / 15000));
  for (let q = 0, t = 0; q < N; q++) if (land[q]) { const d = Z[q] - z; if ((rock ? Math.abs(d) < ZONEN.NEAR : d > -b.down) && t++ % every === 0) near.push(q); }
  if (near.length < 50) { for (let q = 0; q < N; q++) if (land[q]) f[q] = Z[q] - z; return f; }
  const [ms, ds] = spreadOf(F.slope, near, 0.85), [mf, df] = spreadOf(F.fine, near, 0.85), [mc, dc] = spreadOf(F.coarse, near, 0.85);
  const cl = (v) => (v < -1.6 ? -1.6 : v > 1.6 ? 1.6 : v);
  const raw = new Float32Array(N);
  for (let q = 0; q < N; q++) {
    if (!land[q]) continue;
    raw[q] = sg * (w[0] * cl((F.slope[q] - ms) / ds) + w[1] * 0.5 * (cl((F.fine[q] - mf) / df) + cl((F.coarse[q] - mc) / dc))) + w[2] * F.shade[q] + w[3] * 1.6 * F.noise[q];
  }
  const [mr, dr] = spreadOf(raw, near, 0.8);
  const v = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    if (!land[q]) { v[q] = Z[q] - z; continue; }
    // Fels: bis down tiefer oder up höher als die Grenze; Schnee: in Rinnen bis down tiefer, in Wänden bis up höher
    const o = (raw[q] - mr) / dr;
    v[q] = Z[q] - z + (o < 0 ? Math.max(-1, o) * b.up : Math.min(1, o) * b.down);
  }
  const sm = gaussBlur(v, nx, ny, 0.22 / c);
  for (let q = 0; q < N; q++) if (land[q]) f[q] = sm[q];
  return f;
}

/** Maske aufräumen: kleine Flecken weg, kleine Löcher zu – außer dort, wo die Farbe feststeht (must: 1 ja, −1 nein). */
function tidy(on, must, g, land) {
  const { nx, ny, c } = g, N = nx * ny;
  const run = (mask, minMM2, keep, val, eight) => {
    const A = components(mask, nx, ny, eight), min = minMM2 / (c * c);
    if (!A.list.some((cp) => cp.n < min)) return;
    const fixed = new Uint8Array(A.list.length);
    for (let q = 0; q < N; q++) if (A.comp[q] >= 0 && must[q] === keep) fixed[A.comp[q]] = 1;
    for (let q = 0; q < N; q++) { const id = A.comp[q]; if (id >= 0 && A.list[id].n < min && !fixed[id]) on[q] = val; }
  };
  run(on, ZONEN.SPECK, 1, 0, true);
  const off = new Uint8Array(N);
  for (let q = 0; q < N; q++) off[q] = land[q] && !on[q] ? 1 : 0;
  run(off, ZONEN.HOLE, -1, 1, false);
}

/** Maske um r mm erweitern. */
function growMM(on, g, r) {
  const { nx, ny, c } = g, k = Math.max(1, Math.round(r / c)), out = Uint8Array.from(on), disc = [];
  for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) if ((di || dj) && di * di + dj * dj <= k * k + 0.5) disc.push([di, dj]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i;
    if (!on[q] || (i && i < nx - 1 && j && j < ny - 1 && on[q - 1] && on[q + 1] && on[q - nx] && on[q + nx])) continue; // nur der Rand
    for (const [di, dj] of disc) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny) out[b * nx + a] = 1; }
  }
  return out;
}

/**
 * Fels und Schnee für die Karte. F: zoneFeatures, land: alle Knoten außer Meer, z = { rock, snow }: Grenzhöhen im Modell (mm)
 * oder null, B: bands(). Rückgabe: { rock: { on, f } | null, snow: { on, f } | null } – f (mm) mit dem Vorzeichen von on,
 * daraus entsteht die Grenzlinie zwischen den Knoten.
 */
export function zones(F, Z, g, land, z, B) {
  const N = g.nx * g.ny, out = { rock: null, snow: null };
  const mask = (key, floor, b = B[key]) => {
    const zz = z[key], f = zoneField(F, Z, g, land, key, zz, b), on = new Uint8Array(N), must = new Int8Array(N);
    for (let q = 0; q < N; q++) {
      if (!land[q]) continue;
      const d = Z[q] - zz;
      must[q] = d <= -b.down || (floor && !floor[q]) ? -1 : d >= b.up ? 1 : 0;
      on[q] = must[q] > 0 || (must[q] === 0 && f[q] > 0) ? 1 : 0;
      if (!(b.down > 0)) { must[q] = 0; on[q] = d >= 0 && !(floor && !floor[q]) ? 1 : 0; }
    }
    if (b.down > 0) tidy(on, must, g, land); // gerade Grenze: nichts wegräumen, sonst lägen darüber wieder zwei Farben
    return { on, f, must };
  };
  if (z.rock != null) out.rock = mask('rock', null);
  if (z.snow != null) {
    // Liegt die Schneegrenze über der Felsgrenze (Normalfall), gibt es Schnee nur dort, wo auch Fels möglich ist
    let floor = null;
    if (out.rock && z.snow - B.snow.down >= z.rock - B.rock.down) { floor = new Uint8Array(N); for (let q = 0; q < N; q++) floor[q] = out.rock.must[q] >= 0 ? 1 : 0; }
    // Schnee unter der Felsgrenze (Winter): Steile Wände schauen dann mindestens bis zwei Bänder über die Felsgrenze heraus
    const over = out.rock && B.rock.down > 0 && z.rock > z.snow ? z.rock - z.snow + 2 * B.rock.up : 0;
    out.snow = mask('snow', floor, { ...B.snow, up: Math.max(B.snow.up, over) });
    if (out.rock && B.rock.down > 0) {
      // um den Schnee ein schmaler Saum Fels, sonst stoßen Weiß und Grün in lauter Zipfeln aneinander
      const halo = growMM(out.snow.on, g, ZONEN.HALO), R = out.rock;
      for (let q = 0; q < N; q++) if (halo[q] && land[q] && R.must[q] >= 0) R.on[q] = 1;
    }
  }
  for (const M of [out.rock, out.snow]) if (M) {
    for (let q = 0; q < N; q++) M.f[q] = M.on[q] ? Math.max(M.f[q], 0.02) : Math.min(M.f[q], -0.02);
    delete M.must;
  }
  return out;
}

/**
 * Fels und Schnee samt Mindestgröße – für Modell und Sofortvorschau gleich. show: Land auf der Karte (zum Zählen), minN: so
 * viele Knoten braucht eine Farbe mindestens, zTop: höchster Punkt (mm).
 * Rückgabe wie zones(), dazu z (Grenzhöhen, die gelten) und share (Anteil der Landfläche in %, Fels ohne den Schnee darauf).
 */
export function pickZones({ F, Z, g, land, show, z, B, minN, zTop }) {
  const at = (v) => (v != null && v < zTop - 0.2 ? v : null);
  const zz = { rock: at(z.rock), snow: at(z.snow) };
  let total = 0;
  for (let q = 0; q < show.length; q++) if (show[q]) total++;
  const count = (M, not) => { let n = 0; for (let q = 0; q < show.length; q++) if (M.on[q] && show[q] && !(not && not.on[q])) n++; return n; };
  let M = zones(F, Z, g, land, zz, B);
  if (M.snow && count(M.snow) < minN) { zz.snow = null; M = zones(F, Z, g, land, zz, B); }
  if (M.rock && count(M.rock) < minN) { zz.rock = null; M = zones(F, Z, g, land, zz, B); }
  const pc = (n) => Math.round((1000 * n) / Math.max(1, total)) / 10;
  return { ...M, z: zz, share: { rock: M.rock ? pc(count(M.rock, M.snow)) : 0, snow: M.snow ? pc(count(M.snow)) : 0 } };
}

/** In wie vielen Schichten liegt neben Fels bzw. Schnee noch eine andere Geländefarbe? Jede davon kostet einen Farbwechsel. */
export function mixedLayers(M, Z, land, z, B) {
  let n = 0;
  for (const key of ['rock', 'snow']) {
    if (!M[key]) continue;
    // von der Unterkante der Farbe bis zum höchsten Punkt, der sie nicht hat
    let hi = -Infinity;
    for (let q = 0; q < Z.length; q++) if (land[q] && !M[key].on[q] && Z[q] > hi) hi = Z[q];
    const lo = z[key] - B[key].down - (B[key].down > 0 ? ZONEN.SKIN : 0);
    n += Math.max(1, Math.ceil((hi - lo) / 0.2 - 1e-6));
  }
  return n;
}
