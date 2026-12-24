// relief.js – die Automatik der Topografie (ohne Geometriekern, läuft auch im Labor tests/labor.mjs):
//
// 1. Reliefhöhe: aus dem Gelände im Ausschnitt, nicht aus der Kartenbreite. Flaches Land wird sichtbar
//    überhöht, Hochgebirge nicht zur Nadel, kleine Ausschnitte im Gebirge bleiben maßstabsgetreu, solange
//    das Modell nicht zu hoch wird. Ein Regler (relief.adjust, −50 … +50 %) verschiebt das Ergebnis.
// 2. Höhenfarben: Fels (grau) und Schnee (weiß) nach Klima – Baum- und Schneegrenze je Breitengrad –
//    und nach dem, was im Maßstab noch zu sehen ist. Ein Regler (zones.shift, −50 … +50 %) für beide Grenzen.
// 3. Natürliche Übergänge: Die Farbgrenze folgt nicht stur einer Höhenlinie. Schattige Hänge, Mulden und
//    Flachstellen bekommen Schnee etwas tiefer, sonnige Steilhänge später; Fels beginnt an Steilhängen und
//    Graten früher. Die Grenze weicht dabei höchstens BAND mm von ihrer Höhe ab – so liegen beide Farben
//    nur in wenigen Schichten nebeneinander (Farbwechsel kosten Zeit und Spülmaterial).
import { gaussBlur, fillGaps, quantile, components } from './raster.js';

// ---------------------------------------------------------------------------
// 1. Reliefhöhe
// ---------------------------------------------------------------------------
export const RELIEF = {
  // Ziel-Reliefhöhe als Anteil der Geländebreite im Modell: von G_MIN (fast eben) bis G_MAX (Hochgebirge),
  // dazwischen nach dem Höhenunterschied im Ausschnitt mit der Kennhöhe D0 (m)
  G_MIN: 0.020, G_MAX: 0.085, D0: 1500,
  // Zuschlag für niedriges Gelände (seit 3.6): 3 statt 2 % der Breite, damit Kliffküsten und Hügelland zu sehen und zu
  // fühlen sind. Er nimmt gleichmäßig ab und ist bei D_LOW Metern Höhenunterschied null – Mittelgebirge und Alpen bleiben
  G_LOW: 0.010, D_LOW: 600,
  // Maßstabsgetreu (1-fach) bleibt es bis zu dieser Reliefhöhe (Anteil der Breite); darüber wird gestaucht,
  // höchstens bis CAP (Anteil der Breite) und H_ABS (mm, Drucker und Druckzeit)
  COMFORT: 0.11, CAP: 0.15, H_ABS: 60,
  // Flaches Land: höchstens so viele mm je Meter – sonst werden Wald, Häuser und Rauschen der Höhendaten zu Bergen.
  // Geländemodelle aus dem Laserscan zeigen den nackten Boden, dort darf es doppelt so viel sein (seit 3.5) – solange auf
  // höchstens dem Anteil BUMPS des Landes Höhen mit Wald und Häusern mehr als BUMP Meter aufragen (bumpShare)
  K_NOISE: 0.04, K_BARE: 0.08, BUMP: 5, BUMPS: 0.02,
  // Steilheit: das steilste halbe Prozent des Geländes soll im Modell nicht steiler sein als SLOPE_MAX
  // (Tangens; 4,0 ≈ 76°) – sonst stehen Gebirge auf großen Karten als Wände und Nadeln da
  SLOPE_Q: 0.995, SLOPE_MAX: 4.0,
  // Regler: ± ADJ Prozent
  ADJ: 50,
};

/** Überhöhung als „runde“ Zahl (für eine Serie gleicher Karten und die Angabe auf der Rückseite). */
const STEPS = [1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500];
export function niceFactor(f, fine = false) {
  if (!(f > 0)) return 1;
  // gestaucht: in Schritten von 0,01 (bis 3.5: 0,05 – damit lagen steile kleine Karten bis zu 3 mm neben ihrer Zielhöhe)
  if (f < 1) return Math.max(0.05, fine ? Math.round(f * 100) / 100 : Math.round(f * 20) / 20);
  if (f > STEPS[STEPS.length - 1]) return Math.round(f / 100) * 100;
  let best = STEPS[0];
  for (const s of STEPS) if (Math.abs(Math.log(s / f)) < Math.abs(Math.log(best / f))) best = s;
  return best;
}

/** Ziel-Reliefhöhe (mm) für einen Höhenunterschied delta (m) bei Geländebreite innerW (mm); low: Zuschlag (G_LOW oder 0). */
export function targetRelief(delta, innerW, low = 0) {
  const R = RELIEF, d = Math.max(0, delta);
  return innerW * (R.G_MIN + (R.G_MAX - R.G_MIN) * (1 - Math.exp(-d / R.D0)) + low * Math.max(0, 1 - d / R.D_LOW));
}

/**
 * Kennzahlen des Geländes im Ausschnitt.
 * elev: Höhen (m) je Knoten, land: 1 = Land im Ausschnitt (kein Meer), g = { nx, ny, c (mm) }, sea: Meer im Ausschnitt,
 * level: Höhe des Meeresspiegels (m, belowSea).
 * Rückgabe: { n, lo, hi, hiR, delta, slopeQ (m je mm: das steilste halbe Prozent), sorted (Landhöhen aufsteigend) }
 */
export function terrainStats(elev, land, g, sea, level = 0) {
  const { nx, ny, c } = g;
  let n = 0;
  for (let q = 0; q < land.length; q++) if (land[q]) n++;
  const sorted = new Float64Array(n);
  let t = 0;
  for (let q = 0; q < land.length; q++) if (land[q]) sorted[t++] = elev[q];
  sorted.sort();
  if (!n) return { n: 0, lo: 0, hi: 0, hiR: 0, delta: 0, slopeQ: 0, sorted };
  const lo = sea ? Math.min(level, sorted[0]) : sorted[0];
  const hi = sorted[n - 1];
  // robuste Obergrenze: einzelne Ausreißer der Höhendaten sollen die Automatik nicht bestimmen
  const hiR = Math.max(quantile(sorted, 0.9995), lo + 0.85 * (hi - lo));
  // Steilheit (m je mm Modell) aus den mittleren Differenzen, nur wo alle Nachbarn Land sind
  const sl = [];
  const step = n > 400000 ? 2 : 1;
  for (let j = 1; j < ny - 1; j += step) for (let i = 1; i < nx - 1; i += step) {
    const q = j * nx + i;
    if (!land[q] || !land[q - 1] || !land[q + 1] || !land[q - nx] || !land[q + nx]) continue;
    sl.push(Math.hypot(elev[q + 1] - elev[q - 1], elev[q + nx] - elev[q - nx]) / (2 * c));
  }
  const sls = Float64Array.from(sl).sort();
  return { n, lo, hi, hiR, delta: Math.max(0, hiR - lo), slopeQ: sls.length ? quantile(sls, RELIEF.SLOPE_Q) : 0, sorted };
}

/**
 * Ragen Wald und Häuser aus den Höhen? h: Höhen (m) je Knoten, rough: 1 = grobe Höhe (Terrain Tiles, GLO-30), dry: 1 = Land
 * ohne Seen und Flüsse. Verglichen wird mit dem Boden ringsum, aus den genauen Höhen in die Lücken hinein fortgesetzt:
 * Strand, Watt und Hafenbecken liegen auf seiner Höhe und stören nicht. Rückgabe: Anteil von dry, der stört (0 … 1).
 */
export function bumpShare(h, rough, dry, nx, ny) {
  let n = 0, some = false, all = true;
  for (let q = 0; q < h.length; q++) { if (!rough[q]) all = false; if (dry[q]) { n++; if (rough[q]) some = true; } }
  if (!some) return 0;
  if (all) return 1;
  const ground = Float64Array.from(h, (v, q) => (rough[q] ? NaN : v));
  fillGaps(ground, nx, ny);
  let k = 0;
  for (let q = 0; q < h.length; q++) if (dry[q] && rough[q] && Math.abs(h[q] - ground[q]) > RELIEF.BUMP) k++;
  return k / n;
}

/**
 * Land unter dem Meeresspiegel (seit 3.9): Flevoland liegt 4 m darunter, das Tote Meer 430 m. Bis 3.8 galt alles unter null
 * als 0 m, denn an Küsten, in Mündungen und Häfen stecken in den Höhendaten auch Meeres- und Flusstiefen. Die Tiefen zählen
 * nur, wenn mindestens SHARE des trockenen Landes mehr als M Meter unter null liegt, gemessen abseits der Ufer (RIM Zellen vom
 * Meer, BANK von Seen und Flüssen). Dann gilt: Ufer und Gewässer liegen nie tiefer als das tiefste Land in der Nähe (NEAR
 * Zellen), Seen und Flüsse selbst höchstens DIP Meter darunter.
 */
export const BELOW = { M: 1.5, SHARE: 0.02, RIM: 3, BANK: 2, NEAR: 6, DIP: 3, SALT: -10 };

/** Maske (1 = dabei) um r Zellen erweitern. */
function grow(mask, nx, ny, r) {
  let m = mask;
  for (let k = 0; k < r; k++) {
    const next = Uint8Array.from(m);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (!m[q] && ((i && m[q - 1]) || (i < nx - 1 && m[q + 1]) || (j && m[q - nx]) || (j < ny - 1 && m[q + nx]))) next[q] = 1;
    }
    m = next;
  }
  return m;
}

/** Kleinster Wert im Fenster von (2r + 1)² Knoten. */
function boxMin(v, nx, ny, r) {
  const tmp = new Float64Array(v.length), out = new Float64Array(v.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = Infinity; for (let k = Math.max(0, i - r); k <= Math.min(nx - 1, i + r); k++) if (v[j * nx + k] < m) m = v[j * nx + k]; tmp[j * nx + i] = m; }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let m = Infinity; for (let k = Math.max(0, j - r); k <= Math.min(ny - 1, j + r); k++) if (tmp[k * nx + i] < m) m = tmp[k * nx + i]; out[j * nx + i] = m; }
  return out;
}

/**
 * h: Höhen (m, auch negativ) je Knoten, sea / wet: 1 = Meer / See oder Fluss, inside: 1 = auf der Karte.
 * Rückgabe: { h: neue Höhen, level: Meeresspiegel (0; am Kaspischen Meer etwa −28 m) } oder null: Hier zählt nichts unter null.
 */
export function belowSea(h, sea, wet, inside, nx, ny) {
  const N = h.length, B = BELOW, coast = grow(sea, nx, ny, B.RIM), bank = grow(wet, nx, ny, B.BANK);
  const firm = (q) => !coast[q] && !bank[q]; // festes Land abseits der Ufer
  let dry = 0, deep = 0;
  for (let q = 0; q < N; q++) if (inside[q] && !sea[q] && !wet[q]) { dry++; if (firm(q) && h[q] < -B.M) deep++; }
  if (!dry || deep < B.SHARE * dry) return null;
  // tiefstes Land in der Nähe, vom festen Land aus in Ufer und Gewässer hinein fortgesetzt
  const near = boxMin(h.map((v, q) => (firm(q) ? v : Infinity)), nx, ny, B.NEAR), low = new Float64Array(N).fill(NaN), land = [];
  let front = [];
  for (let q = 0; q < N; q++) if (firm(q)) { low[q] = near[q]; front.push(q); if (inside[q]) land.push(h[q]); }
  while (front.length) {
    const add = new Map();
    for (const q of front) {
      const i = q % nx;
      for (const r of [i ? q - 1 : -1, i < nx - 1 ? q + 1 : -1, q - nx, q + nx]) if (r >= 0 && r < N && Number.isNaN(low[r]) && !(add.get(r) <= low[q])) add.set(r, low[q]);
    }
    front = [];
    for (const [r, v] of add) { low[r] = v; front.push(r); }
  }
  // Meeresspiegel: null – nur am Kaspischen Meer liegt die ganze Küste weit darunter
  const rim = [];
  for (let q = 0; q < N; q++) if (coast[q] && !sea[q] && !wet[q]) rim.push(Math.max(h[q], low[q]));
  rim.sort((a, b) => a - b);
  const mid = rim.length ? rim[rim.length >> 1] : 0, level = mid < B.SALT ? mid : 0;
  const floor = quantile(Float64Array.from(land).sort(), 0.0005); // einzelne Ausreißer der Daten zählen nicht
  const out = new Float64Array(N);
  for (let q = 0; q < N; q++) out[q] = sea[q] ? level : Math.max(floor, firm(q) ? h[q] : Math.max(h[q], Math.min(0, low[q] - (wet[q] ? B.DIP : 0))));
  return { h: out, level };
}

/**
 * Automatische Reliefhöhe.
 * st: terrainStats, scale: mm je m (Maßstab), innerW: Geländebreite im Modell (mm),
 * opt: { adjust (−50 … +50 %), factor (> 0: feste Überhöhung, die Automatik entfällt), flat (mm je Meter, die flaches
 * Land höchstens bekommt; sonst K_NOISE), low (Zuschlag für niedriges Gelände, G_LOW), fine (gestaucht in Schritten
 * von 0,01 statt 0,05) }.
 * Rückgabe: { k (mm je m), exag (Überhöhung), auto (Überhöhung der Automatik, gerundet), reliefMM (tiefster bis
 * höchster Punkt), target, real, rule: 'flach' | 'ziel' | 'real' | 'gestaucht', limit: null | 'steil' | 'rauschen' | 'hoch' }
 */
export function autoRelief(st, scale, innerW, opt = {}) {
  const R = RELIEF, flat = opt.flat || R.K_NOISE;
  const span = Math.max(1e-6, st.hi - st.lo);
  const hAbs = Math.min(R.H_ABS, R.CAP * innerW * 2); // äußerste Grenze auch für feste Überhöhung und Regler
  // f: Überhöhung (genau, ohne Umweg über den Maßstab – sonst steht 1,6999999 statt 1,7 im Bericht)
  const out = (f, extra) => {
    let limit = extra.limit || null;
    if (f * scale * span > hAbs) { f = hAbs / span / scale; limit = 'hoch'; }
    return { k: f * scale, exag: f, reliefMM: f * scale * span, ...extra, limit };
  };
  const real = st.delta * scale;
  const target = targetRelief(st.delta, innerW, opt.low || 0);
  if (opt.factor > 0) return out(+opt.factor, { auto: null, target, real, rule: 'fest' });
  if (!(st.delta > 0.5)) return out(1, { auto: 1, target, real, rule: 'flach' });
  let k, rule, limit = null;
  if (real < target) {
    k = target / st.delta; rule = 'ziel';
    if (k > flat && k > scale) { k = Math.max(scale, flat); limit = 'rauschen'; }
    // Steilheit begrenzen, aber nie unter maßstabsgetreu
    if (st.slopeQ > 0 && k * st.slopeQ > R.SLOPE_MAX && k > scale) { k = Math.max(scale, R.SLOPE_MAX / st.slopeQ); limit = 'steil'; }
  } else {
    const comfort = R.COMFORT * innerW, cap = R.CAP * innerW;
    if (real <= comfort) { k = scale; rule = 'real'; }
    else { k = Math.min(cap, comfort * Math.sqrt(real / comfort)) / st.delta; rule = 'gestaucht'; }
  }
  // runde Überhöhung; „real“ bleibt genau 1
  let f = niceFactor(k / scale, !!opt.fine);
  if (rule === 'ziel' && f < 1) f = 1;
  if (f > 0.9 && f < 1.1) f = 1; // fast maßstabsgetreu: dann genau
  const auto = f;
  const adj = Math.max(-R.ADJ, Math.min(R.ADJ, +opt.adjust || 0));
  return out(Math.round(f * (100 + adj)) / 100, { auto, target, real, rule, limit });
}

// ---------------------------------------------------------------------------
// 2. Höhenfarben: Baum- und Schneegrenze nach Breitengrad (Richtwerte in m, linear dazwischen)
// ---------------------------------------------------------------------------
// Nordhalbkugel: Alpen (46°) Schnee etwa 2.900 m, Baumgrenze etwa 2.050 m; nach Norden 85 m je Grad tiefer
// (Südnorwegen 1.600–1.700 m, Nordnorwegen unter 900 m), in den trockenen Subtropen am höchsten.
const SNOW_N = [[0, 4800], [10, 4900], [20, 5300], [30, 5400], [35, 4900], [40, 3900], [43, 3300], [46, 2900], [50, 2560], [60, 1710], [70, 860], [78, 300], [90, 0]];
const TREE_N = [[0, 3800], [10, 3900], [20, 4000], [30, 3700], [35, 3100], [40, 2700], [43, 2400], [46, 2050], [50, 1650], [60, 1050], [70, 400], [78, 0], [90, 0]];
// Südhalbkugel: ab etwa 35° Süd viel tiefer (Meeresklima): Neuseeland etwa 1.900 m, Patagonien etwa 1.300 m
const SNOW_S = [[0, 4800], [10, 4900], [20, 5300], [30, 5100], [33, 4700], [36, 3200], [39, 2300], [43.5, 1900], [49, 1300], [55, 1000], [60, 600], [65, 300], [70, 0], [90, 0]];
const TREE_S = [[0, 3800], [10, 3900], [20, 4000], [30, 3200], [33, 2500], [36, 2000], [39, 1650], [43.5, 1200], [49, 900], [55, 600], [60, 300], [65, 0], [90, 0]];
const ROCK_SHARE = 0.25; // Fels beginnt auf einem Viertel des Wegs von der Baum- zur Schneegrenze

function lerpTable(tab, a) {
  if (a <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) {
    if (a <= tab[i][0]) {
      const [a0, v0] = tab[i - 1], [a1, v1] = tab[i];
      return v0 + ((a - a0) / (a1 - a0)) * (v1 - v0);
    }
  }
  return tab[tab.length - 1][1];
}

/** Klimatische Grenzen (m) für einen Breitengrad: { tree, rock, snow }. */
export function climateLines(lat) {
  const a = Math.abs(lat), south = lat < 0;
  const snow = lerpTable(south ? SNOW_S : SNOW_N, a), tree = Math.min(snow, lerpTable(south ? TREE_S : TREE_N, a));
  return { tree, snow, rock: tree + ROCK_SHARE * (snow - tree) };
}

/**
 * Vulkane, an denen der Fels viel tiefer beginnt, als es das Klima erwarten lässt: Lava und Asche lassen kaum etwas wachsen
 * (seit 3.9; bis dahin war der Ätna bis 3.250 m grün und am Teide gab es gar keinen Fels). [Breite, Länge, Umkreis in km, Fels
 * ab m]; die Höhen sind Richtwerte nach Satellitenbild und Baumgrenze.
 */
export const LAVA = [
  [37.75, 15.0, 25, 2200], // Ätna
  [40.82, 14.43, 5, 1000], // Vesuv
  [38.79, 15.21, 3, 650], // Stromboli
  [28.27, -16.64, 20, 2300], // Teide
  [38.47, -28.4, 8, 1900], // Pico (Azoren)
  [14.95, -24.34, 12, 1800], // Fogo (Kap Verde)
  [35.36, 138.73, 15, 2500], // Fuji
  [19.82, -155.47, 25, 3100], // Mauna Kea
  [19.47, -155.6, 30, 2600], // Mauna Loa
  [20.71, -156.22, 12, 2500], // Haleakalā
  [-21.24, 55.71, 10, 2050], // Piton de la Fournaise (Réunion)
];

/** Felsgrenze (m) durch Lava an einem Ort oder Infinity. list: LAVA oder die Einträge in der Nähe (lavaNear). */
export function lavaLine(lat, lon, list = LAVA) {
  let m = Infinity;
  for (const [la, lo, km, rock] of list) {
    let d = Math.abs(lon - lo);
    if (d > 180) d = 360 - d;
    if (Math.hypot((lat - la) * 110.6, d * 111.3 * Math.cos((la * Math.PI) / 180)) <= km && rock < m) m = rock;
  }
  return m;
}

/** Einträge aus LAVA, deren Umkreis in den Bereich [s, w, n, e] reicht. */
export function lavaNear([s, w, n, e]) {
  return LAVA.filter(([la, lo, km]) => {
    const dy = km / 110.6, dx = km / (111.3 * Math.cos((la * Math.PI) / 180));
    return la + dy > s && la - dy < n && [lo, lo + 360, lo - 360].some((l) => l + dx > w && l - dx < e);
  });
}

export const ZONES = {
  // Je gröber das Raster, desto niedriger erscheinen Gipfel und Kämme (gemittelte Höhen): Was in der Natur über
  // der Grenze liegt, verschwindet im Raster darunter. Ausgleich je Knoten: die Streuung der Höhen in seiner
  // Umgebung (ein Maß für das Relief unterhalb der Rasterweite) mal GEN_K je Kilometer Rasterweite, höchstens
  // GEN_CAP-fach und GEN_MAX Meter. Gemessen an den Alpen (30-m-Daten gemittelt: der Flächenanteil über einer
  // Höhe bleibt mit 0,135 je km gleich) und verdoppelt, damit Gebirge auf Länder- und Europakarten als Gebirge
  // erscheinen (Verallgemeinerung wie in der Kartografie). Hochflächen (kaum Streuung) bleiben, wie sie sind.
  GEN_K: 0.27, GEN_CAP: 1.5, GEN_MAX: 700,
  // Regler: bei ±50 % wandern die Grenzen um SHIFT der Höhe über dem tiefsten Punkt
  SHIFT: 0.35,
  // Zone entfällt, wenn sie kleiner bliebe (mm² und Anteil der Landfläche)
  MIN_AREA: 12, MIN_SHARE: 0.002,
  // Natürliche Übergänge: die Grenze weicht höchstens BAND mm von ihrer Höhe ab; SKIN mm Farbe mindestens
  BAND: 0.5, SKIN: 0.4,
  SPECK: 1.5, // mm²: kleinere Flecken und Löcher verschwinden
};

/** Summe über ein Fenster von (2r + 1)² Knoten (Ränder: was da ist). */
function boxSum(v, nx, ny, r) {
  const tmp = new Float64Array(v.length), out = new Float64Array(v.length);
  for (let j = 0; j < ny; j++) {
    let s = 0;
    const o = j * nx;
    for (let i = 0; i <= Math.min(r, nx - 1); i++) s += v[o + i];
    for (let i = 0; i < nx; i++) {
      tmp[o + i] = s;
      if (i + r + 1 < nx) s += v[o + i + r + 1];
      if (i - r >= 0) s -= v[o + i - r];
    }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let j = 0; j <= Math.min(r, ny - 1); j++) s += tmp[j * nx + i];
    for (let j = 0; j < ny; j++) {
      out[j * nx + i] = s;
      if (j + r + 1 < ny) s += tmp[(j + r + 1) * nx + i];
      if (j - r >= 0) s -= tmp[(j - r) * nx + i];
    }
  }
  return out;
}

/** Streuung der Landhöhen (m) um jeden Knoten im Fenster ±r Knoten. */
export function localSpread(elev, land, nx, ny, r) {
  const N = nx * ny;
  const a = new Float64Array(N), b = new Float64Array(N), w = new Float64Array(N);
  for (let q = 0; q < N; q++) if (land[q]) { a[q] = elev[q]; b[q] = elev[q] * elev[q]; w[q] = 1; }
  const A = boxSum(a, nx, ny, r), B = boxSum(b, nx, ny, r), W = boxSum(w, nx, ny, r);
  const out = new Float32Array(N);
  for (let q = 0; q < N; q++) if (W[q] > 1.5) { const m = A[q] / W[q]; out[q] = Math.sqrt(Math.max(0, B[q] / W[q] - m * m)); }
  return out;
}

/** Grenze m (Meter) mit dem Regler verschieben (−50 … +50 %: mehr Fels und Schnee = tiefer); lo: tiefster Punkt der Karte. */
export const moveLine = (m, lo, shift) => (m == null ? null : lo + (m - lo) * (1 - (ZONES.SHIFT * Math.max(-50, Math.min(50, +shift || 0))) / 50));

/**
 * Grenzen in Metern für die Karte: eine Höhe je Grenze, passend zum Klima aller Stellen der Karte.
 * elev: Höhen (m), land: Landmaske, g = { nx, ny }, latOf: Breitengrad (Zahl: überall gleich, sonst Funktion des Knotens),
 * cellM: Rasterweite des Modells in der Natur (m), dataM: Rasterweite der Höhendaten (m),
 * opt: { rock, snow (ein/aus), shift (−50 … +50 %), lo (tiefster Punkt, m), lava (Funktion des Knotens: Felsgrenze durch
 * Lava in m oder Infinity) }; seit 24.12.2026 (zonen.js): early { share, max } – Schnee beginnt um diesen Anteil des Wegs
 * zur Baumgrenze tiefer als der ewige Schnee, höchstens um max Meter; cap { snow, both } – so viel der Landfläche liegt höchstens über den automatischen Grenzen;
 * rockAt, snowAt – von Hand gesetzte Grenzen in m.
 * Rückgabe: { rock: m | null, snow: m | null, auto: { rock, snow } (ohne Regler), clim: { tree, rock, snow } (Mitte der
 * Karte), gen (mittlerer Ausgleich in m dort, wo er zählt) }
 */
export function zoneLines(elev, land, g, latOf, cellM, dataM, opt = {}) {
  const Zc = ZONES;
  const { nx, ny } = g, N = nx * ny;
  const L = Math.max(cellM, dataM || 0);
  const kGen = Math.min(Zc.GEN_CAP, Zc.GEN_K * (L / 1000));
  const spread = kGen > 0.01 ? localSpread(elev, land, nx, ny, Math.max(1, Math.min(12, Math.round(L / cellM)))) : null;
  const fixed = typeof latOf === 'number';
  const cFix = fixed ? climateLines(latOf) : null;
  const idx = [];
  for (let q = 0; q < N; q++) if (land[q]) idx.push(q);
  idx.sort((a, b) => elev[a] - elev[b]);
  const n = idx.length;
  let genSum = 0, genN = 0;
  const lineOf = (cl, key) => (key === 'snow' && opt.early ? cl.snow - Math.min(opt.early.max, opt.early.share * (cl.snow - cl.tree)) : cl[key]);
  // Wahrheit je Knoten: liegt er (mit Ausgleich, nach dem Klima seines Breitengrads) über der Grenze?
  const fit = (key) => {
    if (!n) return null;
    const truth = new Uint8Array(n);
    let above = 0;
    for (let t = 0; t < n; t++) {
      const q = idx[t];
      const gen = spread ? Math.min(Zc.GEN_MAX, kGen * spread[q]) : 0;
      let lim = lineOf(fixed ? cFix : climateLines(latOf(q)), key);
      if (opt.lava && key === 'rock') lim = Math.min(lim, opt.lava(q));
      if (elev[q] + gen >= lim) { truth[t] = 1; above++; genSum += gen; genN++; }
    }
    if (!above) return null;
    // beste gemeinsame Höhe: möglichst wenige Knoten auf der falschen Seite.
    // Schwelle vor Knoten t: Fehler = (wahr darunter) + (nicht wahr darüber)
    let below1 = 0, best = Infinity, bt = n;
    for (let t = 0; t <= n; t++) {
      const err = below1 + ((n - t) - (above - below1));
      if (err < best) { best = err; bt = t; }
      if (t < n && truth[t]) below1++;
    }
    return bt >= n ? null : elev[idx[bt]];
  };
  const lo = Number.isFinite(opt.lo) ? opt.lo : (n ? elev[idx[0]] : 0);
  const move = (m) => moveLine(m, lo, opt.shift);
  const auto = { rock: fit('rock'), snow: fit('snow') };
  if (opt.cap && n) {
    const above = (share) => elev[idx[Math.min(n - 1, Math.floor((1 - share) * n))]];
    if (auto.snow != null) auto.snow = Math.max(auto.snow, above(opt.cap.snow));
    if (auto.rock != null) auto.rock = Math.max(auto.rock, above(opt.cap.both));
  }
  const byHand = (v) => typeof v === 'number' && Number.isFinite(v);
  let rock = opt.rock === false ? null : byHand(opt.rockAt) ? opt.rockAt : move(auto.rock);
  let snow = opt.snow === false ? null : byHand(opt.snowAt) ? opt.snowAt : move(auto.snow);
  if (rock != null && snow != null && snow < rock && !byHand(opt.rockAt) && !byHand(opt.snowAt)) snow = rock;
  const mid = fixed ? cFix : climateLines(latOf(n ? idx[n >> 1] : 0));
  return { rock, snow, auto, gen: genN ? genSum / genN : 0, clim: { rock: mid.rock, snow: lineOf(mid, 'snow'), tree: mid.tree } };
}

// ---------------------------------------------------------------------------
// 3. Natürliche Übergänge
// ---------------------------------------------------------------------------
/** Ruhiges Zufallsmuster (Werte −1 … 1) mit Wellenlänge wave (in Rasterzellen), fest (kein Zufall je Lauf). */
export function smoothNoise(nx, ny, wave, seed = 7) {
  const cw = Math.ceil(nx / wave) + 3, ch = Math.ceil(ny / wave) + 3;
  const lat = new Float32Array(cw * ch);
  let s = (seed * 2654435761) >>> 0;
  for (let i = 0; i < lat.length; i++) { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; lat[i] = ((s >>> 8) / 8388608) - 1; }
  const out = new Float32Array(nx * ny);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let j = 0; j < ny; j++) {
    const y = j / wave, j0 = Math.floor(y), fy = sm(y - j0);
    for (let i = 0; i < nx; i++) {
      const x = i / wave, i0 = Math.floor(x), fx = sm(x - i0), q = j0 * cw + i0;
      out[j * nx + i] = (lat[q] * (1 - fx) + lat[q + 1] * fx) * (1 - fy) + (lat[q + cw] * (1 - fx) + lat[q + cw + 1] * fx) * fy;
    }
  }
  return out;
}

/**
 * Versatz der Farbgrenzen in mm je Knoten (−band … +band; positiv = die obere Farbe reicht hier tiefer).
 * Z: Modellhöhen (mm), g = { nx, ny, c }, land: Landmaske (für die Mitte des Musters), south: Südhalbkugel
 * (Schattenseite ist dann Süden). Das Muster ist um null ausgewogen und nutzt das Band aus: etwa ein Fünftel
 * der Fläche liegt am Anschlag – mehr Bewegung in der Grenze kostet keine Schicht mehr.
 * Rückgabe: { rock: Float32Array, snow: Float32Array }
 */
export function naturalOffsets(Z, g, band, land = null, south = false) {
  const { nx, ny, c } = g, N = nx * ny;
  const rock = new Float32Array(N), snow = new Float32Array(N);
  if (!(band > 0)) return { rock, snow };
  // geglättetes Gelände: Hangrichtung, Steilheit und Wölbung im Maß von etwa 2 mm
  const sig = Math.max(1.2, 1.1 / c);
  const S = gaussBlur(Z, nx, ny, sig);
  const S2 = gaussBlur(S, nx, ny, sig * 2.5);
  const n1 = smoothNoise(nx, ny, Math.max(6, 9 / c), 11), n2 = smoothNoise(nx, ny, Math.max(3, 3.5 / c), 23);
  const clamp = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = j * nx + i;
    const zx = (S[q + 1] - S[q - 1]) / (2 * c), zy = (S[q + nx] - S[q - nx]) / (2 * c);
    const sl = Math.hypot(zx, zy);
    // Schattenseite: Hang fällt nach Norden (Südhalbkugel: nach Süden); flaches Gelände zählt nicht
    const shade = ((south ? zy : -zy) / Math.sqrt(sl * sl + 0.09)) * Math.min(1, sl / 0.35);
    // Steilheit −1 (eben) … +1 (über etwa 60°)
    const steep = clamp((sl - 0.75) / 0.9);
    // Wölbung: Mulde (+) oder Grat und Kuppe (−)
    const hollow = clamp((S2[q] - S[q]) / 0.4);
    const noise = 0.65 * n1[q] + 0.35 * n2[q];
    // Schnee: Schattenhänge, Mulden und Flachstellen tiefer, sonnige Steilhänge und Grate höher
    snow[q] = 0.55 * shade + 0.45 * hollow - 0.35 * steep + 0.5 * noise;
    // Fels: Steilhänge, Grate und Schattenseiten früher, sanfte Sonnenhänge bleiben länger grün
    rock[q] = 0.45 * steep - 0.35 * hollow + 0.4 * shade + 0.55 * noise;
  }
  const out = {};
  for (const [key, raw] of [['rock', rock], ['snow', snow]]) {
    // weich, damit die Grenze keine Zacken bekommt; dann um die Mitte ausgewogen und aufs Band gestreckt
    const b = gaussBlur(raw, nx, ny, Math.max(1, 0.6 / c));
    const vals = [];
    for (let q = 0; q < N; q += 3) if (!land || land[q]) vals.push(b[q]);
    const sorted = Float64Array.from(vals).sort();
    const med = quantile(sorted, 0.5);
    const dev = Float64Array.from(vals, (v) => Math.abs(v - med)).sort();
    const span = Math.max(1e-6, quantile(dev, 0.8));
    const o = new Float32Array(N);
    for (let q = 0; q < N; q++) o[q] = band * clamp((b[q] - med) / span);
    out[key] = o;
  }
  return out;
}

/**
 * Knoten einer Zone: Gelände (mm) plus Versatz über der Grenzhöhe z, ohne Flecken und Löcher unter speck mm².
 * Regeln für wenige Schichten mit zwei Farben: nichts unter z − band kommt dazu, alles über z + band gehört dazu.
 * Z: Modellhöhen, off: Versatz (oder null), land: Landmaske, within: nur innerhalb dieser Maske (oder null).
 * Rückgabe: { on: Uint8Array, n, specks, holes }
 */
export function zoneMask(Z, off, g, land, z, band, within = null, speck = ZONES.SPECK) {
  const { nx, ny, c } = g, N = nx * ny;
  const on = new Uint8Array(N);
  let n = 0;
  for (let q = 0; q < N; q++) {
    if (!land[q] || (within && !within[q])) continue;
    if (Z[q] + (off ? off[q] : 0) >= z) { on[q] = 1; n++; }
  }
  if (!n) return { on, n: 0, specks: 0, holes: 0 };
  const minN = Math.max(1, Math.ceil(speck / (c * c)));
  // Flecken: kleine Gebiete entfernen – außer sie ragen über das Band hinaus (dort gäbe es sonst wieder zwei Farben)
  let specks = 0;
  const A = components(on, nx, ny, true);
  if (A.list.some((cp) => cp.n < minN)) {
    const top = new Float64Array(A.list.length).fill(-Infinity);
    for (let q = 0; q < N; q++) { const id = A.comp[q]; if (id >= 0 && Z[q] > top[id]) top[id] = Z[q]; }
    const drop = A.list.map((cp) => cp.n < minN && top[cp.id] < z + band);
    for (let q = 0; q < N; q++) { const id = A.comp[q]; if (id >= 0 && drop[id]) { on[q] = 0; n--; } }
    specks = drop.filter(Boolean).length;
  }
  // Löcher: kleine Inseln der unteren Farbe füllen – außer sie liegen tiefer als das Band
  let holes = 0;
  const off0 = new Uint8Array(N);
  for (let q = 0; q < N; q++) off0[q] = land[q] && (!within || within[q]) && !on[q] ? 1 : 0;
  const B = components(off0, nx, ny, false);
  if (B.list.some((cp) => cp.n < minN)) {
    const low = new Float64Array(B.list.length).fill(Infinity);
    for (let q = 0; q < N; q++) { const id = B.comp[q]; if (id >= 0 && Z[q] < low[id]) low[id] = Z[q]; }
    const fill = B.list.map((cp) => cp.n < minN && low[cp.id] >= z - band);
    for (let q = 0; q < N; q++) { const id = B.comp[q]; if (id >= 0 && fill[id]) { on[q] = 1; n++; } }
    holes = fill.filter(Boolean).length;
  }
  return { on, n, specks, holes };
}
