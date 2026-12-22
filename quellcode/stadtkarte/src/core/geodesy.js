// geodesy.js – Koordinaten für die Laserscan-Daten: ECEF (3D-Tiles), Web-Mercator (Kacheln) und die
// Landeskoordinaten der Geländedienste (UTM, RD, LV95, Lambert 93, Belgischer Lambert 72 und 2008; seit 3.2
// auch LAEA Europa, British National Grid, Estland und Kanada).
//
// Genauigkeit: Die Datenquellen beziehen sich auf ETRS89 bzw. WGS84; der Unterschied (wenige
// Dezimeter) ist bei Kartenmaßstäben ab 1:1.000 unsichtbar. RD und LV95 nutzen die amtlichen
// Näherungsformeln (Genauigkeit unter 1 m), Lambert-Abbildungen auf GRS80 rechnen exakt. Netze mit
// eigenem Bezugssystem (Großbritannien, Belgischer Lambert 72) rechnen mit dem Datumsübergang mit
// sieben Parametern: Belgien etwa 0,2 m genau, Großbritannien 2–3 m – den Rest gleicht beim Messen der
// Häuser die Lagekorrektur aus (hausform.js, findShift).

const A = 6378137.0;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const B = A * (1 - F);
const EP2 = (A * A - B * B) / (B * B);
const D2R = Math.PI / 180;

/** ECEF (m) -> [lat, lon (Grad), h (m über Ellipsoid)], Bowring mit einer Verbesserung. */
export function ecefToGeo(x, y, z) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let th = Math.atan2(z * A, p * B);
  let lat = Math.atan2(z + EP2 * B * Math.sin(th) ** 3, p - E2 * A * Math.cos(th) ** 3);
  // eine Verbesserung (Restfehler < 1 mm auf der Erdoberfläche)
  let s = Math.sin(lat);
  let N = A / Math.sqrt(1 - E2 * s * s);
  let h = p / Math.cos(lat) - N;
  lat = Math.atan2(z, p * (1 - (E2 * N) / (N + h)));
  s = Math.sin(lat);
  N = A / Math.sqrt(1 - E2 * s * s);
  h = Math.abs(lat) < 1.5 ? p / Math.cos(lat) - N : z / s - N * (1 - E2);
  return [lat / D2R, lon / D2R, h];
}

/** [lat, lon (Grad), h] -> ECEF (m). */
export function geoToEcef(lat, lon, h = 0) {
  const la = lat * D2R, lo = lon * D2R;
  const s = Math.sin(la), c = Math.cos(la);
  const N = A / Math.sqrt(1 - E2 * s * s);
  return [(N + h) * c * Math.cos(lo), (N + h) * c * Math.sin(lo), (N * (1 - E2) + h) * s];
}

// ---------------------------------------------------------------------------
// Transversale Mercator (UTM) nach Krüger, Reihe 6. Ordnung (Fehler < 1 mm)
// ---------------------------------------------------------------------------
const nTM = F / (2 - F);
const A_TM = (A / (1 + nTM)) * (1 + nTM ** 2 / 4 + nTM ** 4 / 64 + nTM ** 6 / 256);
const ALPHA = [
  nTM / 2 - (2 / 3) * nTM ** 2 + (5 / 16) * nTM ** 3 + (41 / 180) * nTM ** 4 - (127 / 288) * nTM ** 5 + (7891 / 37800) * nTM ** 6,
  (13 / 48) * nTM ** 2 - (3 / 5) * nTM ** 3 + (557 / 1440) * nTM ** 4 + (281 / 630) * nTM ** 5 - (1983433 / 1935360) * nTM ** 6,
  (61 / 240) * nTM ** 3 - (103 / 140) * nTM ** 4 + (15061 / 26880) * nTM ** 5 + (167603 / 181440) * nTM ** 6,
  (49561 / 161280) * nTM ** 4 - (179 / 168) * nTM ** 5 + (6601661 / 7257600) * nTM ** 6,
  (34729 / 80640) * nTM ** 5 - (3418889 / 1995840) * nTM ** 6,
  (212378941 / 319334400) * nTM ** 6,
];

export function tmForward(lat, lon, lon0, k0 = 0.9996, fe = 500000, fn = 0) {
  const phi = lat * D2R, lam = (lon - lon0) * D2R;
  const e = Math.sqrt(E2);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam));
  const eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  for (let j = 1; j <= 6; j++) {
    x += ALPHA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    y += ALPHA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
  }
  return [fe + k0 * A_TM * x, fn + k0 * A_TM * y];
}

export function utmForward(lat, lon, zone) {
  return tmForward(lat, lon, zone * 6 - 183, 0.9996, 500000, lat < 0 ? 10000000 : 0);
}

// ---------------------------------------------------------------------------
// Lambert konform-konisch mit zwei Breitenkreisen (GRS80)
// ---------------------------------------------------------------------------
function lccFactory({ lat1, lat2, lat0, lon0, fe, fn, a = A, e2 = E2 }) {
  const e = Math.sqrt(e2);
  const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  const t = (p) => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const p1 = lat1 * D2R, p2 = lat2 * D2R, p0 = lat0 * D2R;
  const n = (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)));
  const Fc = m(p1) / (n * t(p1) ** n);
  const r0 = lat0 >= 90 ? 0 : a * Fc * t(p0) ** n;
  return (lat, lon) => {
    const r = a * Fc * t(lat * D2R) ** n;
    const th = n * (lon - lon0) * D2R;
    return [fe + r * Math.sin(th), fn + r0 - r * Math.cos(th)];
  };
}
const LAMBERT93 = lccFactory({ lat1: 49, lat2: 44, lat0: 46.5, lon0: 3, fe: 700000, fn: 6600000 });
const LAMBERT2008 = lccFactory({ lat1: 49.8333333333, lat2: 51.1666666667, lat0: 50.797815, lon0: 4.359215833, fe: 649328, fn: 665262 });
const ESTLAND97 = lccFactory({ lat1: 59.3333333333333, lat2: 58, lat0: 57.5175539305556, lon0: 24, fe: 500000, fn: 6375000 });

// ---------------------------------------------------------------------------
// Netze mit eigenem Bezugssystem: Datumsübergang mit sieben Parametern (Helmert) davor
// ---------------------------------------------------------------------------
const SEC = D2R / 3600;

/**
 * WGS84 (lat, lon) -> [lat, lon] im örtlichen Bezugssystem. t: Parameter des Übergangs örtlich → WGS84
 * („position vector“: tx, ty, tz in m, rx, ry, rz in Bogensekunden, s in ppm); a, f: örtliches Ellipsoid.
 */
function datumInverse({ tx, ty, tz, rx, ry, rz, s }, a, f) {
  const k = 1 + s * 1e-6, x = rx * SEC, y = ry * SEC, z = rz * SEC;
  // Inverse der (fast) Drehmatrix [[1,−z,y],[z,1,−x],[−y,x,1]] über die Adjunkte
  const m = [[1, -z, y], [z, 1, -x], [-y, x, 1]];
  const c = (i, j) => { const r = [0, 1, 2].filter((q) => q !== i), t = [0, 1, 2].filter((q) => q !== j); return ((i + j) % 2 ? -1 : 1) * (m[r[0]][t[0]] * m[r[1]][t[1]] - m[r[0]][t[1]] * m[r[1]][t[0]]); };
  const det = m[0][0] * c(0, 0) + m[0][1] * c(0, 1) + m[0][2] * c(0, 2);
  const inv = [0, 1, 2].map((i) => [0, 1, 2].map((j) => c(j, i) / det));
  const e2 = f * (2 - f), b = a * (1 - f), ep2 = (a * a - b * b) / (b * b);
  return (lat, lon) => {
    const q = geoToEcef(lat, lon, 0);
    const d = [(q[0] - tx) / k, (q[1] - ty) / k, (q[2] - tz) / k];
    const [X, Y, Z] = inv.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]);
    const p = Math.hypot(X, Y), th = Math.atan2(Z * a, p * b);
    let la = Math.atan2(Z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3);
    for (let it = 0; it < 2; it++) {
      const sn = Math.sin(la), N = a / Math.sqrt(1 - e2 * sn * sn), h = p / Math.cos(la) - N;
      la = Math.atan2(Z, p * (1 - (e2 * N) / (N + h)));
    }
    return [la / D2R, Math.atan2(Y, X) / D2R];
  };
}

/** Transversale Mercator-Abbildung auf einem beliebigen Ellipsoid mit Ursprungsbreite lat0. */
function tmFactory({ a, f, lat0, lon0, k0, fe, fn }) {
  const n = f / (2 - f), e = Math.sqrt(f * (2 - f));
  const R = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const al = [
    n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3 + (41 / 180) * n ** 4,
    (13 / 48) * n ** 2 - (3 / 5) * n ** 3 + (557 / 1440) * n ** 4,
    (61 / 240) * n ** 3 - (103 / 140) * n ** 4,
    (49561 / 161280) * n ** 4,
  ];
  const raw = (lat, lon) => {
    const phi = lat * D2R, lam = (lon - lon0) * D2R;
    const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
    const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
    let x = eta, y = xi;
    for (let j = 1; j <= 4; j++) {
      x += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      y += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    }
    return [k0 * R * x, k0 * R * y];
  };
  const y0 = raw(lat0, lon0)[1];
  return (lat, lon) => { const [x, y] = raw(lat, lon); return [fe + x, fn + y - y0]; };
}

const chain = (datum, map) => (lat, lon) => { const [la, lo] = datum(lat, lon); return map(la, lo); };

// Großbritannien: OSGB36 / British National Grid (EPSG:27700), Übergang „OSGB36 to WGS 84 (6)“
const AIRY = { a: 6377563.396, f: 1 - 6356256.909 / 6377563.396 };
const BNG = chain(
  datumInverse({ tx: 446.448, ty: -125.157, tz: 542.06, rx: 0.15, ry: 0.247, rz: 0.842, s: -20.489 }, AIRY.a, AIRY.f),
  tmFactory({ ...AIRY, lat0: 49, lon0: -2, k0: 0.9996012717, fe: 400000, fn: -100000 }),
);
// Belgien: BD72 / Lambert 72 (EPSG:31370), Übergang „BD72 to WGS 84 (3)“
const HAYFORD = { a: 6378388, f: 1 / 297 };
const LAMBERT72 = chain(
  datumInverse({ tx: -106.8686, ty: 52.2978, tz: -103.7239, rx: 0.3366, ry: -0.457, rz: 1.8422, s: -1.2747 }, HAYFORD.a, HAYFORD.f),
  lccFactory({ lat1: 51.16666723333333, lat2: 49.8333339, lat0: 90, lon0: 4.367486666666666, fe: 150000.013, fn: 5400088.438, a: HAYFORD.a, e2: HAYFORD.f * (2 - HAYFORD.f) }),
);
// Kanada: NAD83(CSRS) / Canada Atlas Lambert (EPSG:3979), Übergang „NAD83(CSRS) to WGS 84 (2)“ (gut 1 m)
const KANADA_ATLAS = chain(
  datumInverse({ tx: -0.991, ty: 1.9072, tz: 0.5129, rx: 0.0257899, ry: 0.0096501, rz: 0.0116599, s: 0 }, A, F),
  lccFactory({ lat1: 49, lat2: 77, lat0: 49, lon0: -95, fe: 0, fn: 0 }),
);

// ---------------------------------------------------------------------------
// ETRS89-LAEA Europa (EPSG:3035): flächentreue Azimutalabbildung, z. B. Höhenraster des BEV (Österreich)
// ---------------------------------------------------------------------------
const LAEA = (() => {
  const e = Math.sqrt(E2), lat0 = 52 * D2R;
  const q = (p) => { const s = Math.sin(p); return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s))); };
  const qp = q(Math.PI / 2), Rq = A * Math.sqrt(qp / 2), b0 = Math.asin(q(lat0) / qp);
  const D = (A * Math.cos(lat0)) / Math.sqrt(1 - E2 * Math.sin(lat0) ** 2) / (Rq * Math.cos(b0));
  return (lat, lon) => {
    const b = Math.asin(q(lat * D2R) / qp), l = (lon - 10) * D2R;
    const B1 = Rq * Math.sqrt(2 / (1 + Math.sin(b0) * Math.sin(b) + Math.cos(b0) * Math.cos(b) * Math.cos(l)));
    return [4321000 + B1 * D * Math.cos(b) * Math.sin(l), 3210000 + (B1 / D) * (Math.cos(b0) * Math.sin(b) - Math.sin(b0) * Math.cos(b) * Math.cos(l))];
  };
})();

// ---------------------------------------------------------------------------
// Niederlande: RD New (EPSG:28992), Näherungsformeln von Schreutelkamp/Strang van Hees (< 1 m)
// ---------------------------------------------------------------------------
const RD_X = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705], [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
const RD_Y = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788], [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
export function rdForward(lat, lon) {
  const dphi = 0.36 * (lat - 52.1551744), dlam = 0.36 * (lon - 5.38720621);
  let x = 155000, y = 463000;
  for (const [p, q, c] of RD_X) x += c * dphi ** p * dlam ** q;
  for (const [p, q, c] of RD_Y) y += c * dphi ** p * dlam ** q;
  return [x, y];
}

// ---------------------------------------------------------------------------
// Schweiz: LV95 (EPSG:2056), Näherungsformeln von swisstopo (Genauigkeit ~1 m)
// ---------------------------------------------------------------------------
export function lv95Forward(lat, lon) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3;
  const N = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3;
  return [E, N];
}

// ---------------------------------------------------------------------------
// Web-Mercator (EPSG:3857)
// ---------------------------------------------------------------------------
export function mercForward(lat, lon) {
  const r = 6378137;
  return [r * lon * D2R, r * Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2))];
}

/** Vorwärtsabbildung (lat, lon) -> [x, y] für einen EPSG-Code; null, wenn unbekannt. */
export function projector(epsg) {
  const c = typeof epsg === 'string' ? parseInt(epsg.replace(/^EPSG:/i, ''), 10) : epsg;
  if (c === 4326 || c === 4258 || c === 4269 || c === 4979) return (lat, lon) => [lon, lat];
  if (c === 3857 || c === 900913) return mercForward;
  if (c === 28992 || c === 7415) return rdForward;
  if (c === 2056) return lv95Forward;
  if (c === 2154) return LAMBERT93;
  if (c === 3812) return LAMBERT2008;
  if (c === 31370) return LAMBERT72;
  if (c === 3035) return LAEA;
  if (c === 27700) return BNG;
  if (c === 3301) return ESTLAND97;
  if (c === 3979) return KANADA_ATLAS;
  // ETRS89 / UTM (258xx), WGS84 / UTM Nord (326xx) und Süd (327xx)
  if (c >= 25828 && c <= 25838) return (lat, lon) => utmForward(lat, lon, c - 25800);
  if (c >= 3040 && c <= 3049) return (lat, lon) => utmForward(lat, lon, c - 3012); // dieselben Zonen, Achsen Nord/Ost
  if (c >= 32601 && c <= 32660) return (lat, lon) => utmForward(lat, lon, c - 32600);
  if (c >= 32701 && c <= 32760) return (lat, lon) => tmForward(lat, lon, (c - 32700) * 6 - 183, 0.9996, 500000, 10000000);
  return null;
}

/** Ost-Nord-Hoch-Basis an (lat, lon): [e, n, u] als Einheitsvektoren in ECEF. */
export function enuBasis(lat, lon) {
  const la = lat * D2R, lo = lon * D2R;
  const sl = Math.sin(la), cl = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo);
  return { e: [-so, co, 0], n: [-sl * co, -sl * so, cl], u: [cl * co, cl * so, sl] };
}
