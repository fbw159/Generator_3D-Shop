// -*- coding: utf-8 -*-
// nurled.js – „NUR LED“, vertieft in die Halterungen (seit 3.12)
//
// PLA wird ab etwa 55–60 °C weich und ist brennbar. Deshalb steht der Hinweis dort, wo jemand eine Kerze hinstellen könnte: im
// Boden jeder Schale und Mulde, bei Füßen ohne Licht hinter dem Bild. Er ist nur vertieft, das Teelicht steht gerade wie bisher.
// Der Bilderrahmen braucht ihn nicht, dort ist kein Platz für eine Kerze.
//
// Umrisse: Fira Sans ExtraBold (SIL Open Font License 1.1), gesetzt nach den Mindestmaßen unserer Modelle: bei 7,5 mm Höhe ist kein
// Strich schmaler als 1,0 mm. Einheit ist die Versalhöhe, jedes Wort liegt mittig auf 0/0, y zeigt nach oben.
const WORDS = {
  NUR: [
    [[-1.4438,0.5],[-1.4438,-0.5],[-1.208,-0.5],[-1.2081,-0.1345],[-1.2111,-0.0326],[-1.2179,0.0579],[-1.2424,0.2525],[-0.9893,-0.5],[-0.6541,-0.5],[-0.6541,0.5],[-0.8899,0.5],[-0.8897,0.1097],[-0.8863,0.0072],[-0.8807,-0.0612],[-0.8539,-0.2554],[-1.1158,0.5]],
    [[-0.423,0.5],[-0.4229,-0.1752],[-0.4205,-0.2152],[-0.4149,-0.2531],[-0.4062,-0.2888],[-0.3942,-0.3224],[-0.379,-0.3537],[-0.3607,-0.3829],[-0.3272,-0.4226],[-0.3009,-0.4461],[-0.2559,-0.4757],[-0.222,-0.4916],[-0.1852,-0.5045],[-0.1453,-0.5144],[-0.1024,-0.5212],[-0.012,-0.5258],[0.0503,-0.5222],[0.1075,-0.5127],[0.1598,-0.4973],[0.2069,-0.4761],[0.2487,-0.45],[0.2848,-0.4195],[0.3153,-0.3846],[0.3345,-0.3556],[0.355,-0.3136],[0.3699,-0.2688],[0.3792,-0.2214],[0.3826,-0.1777],[0.3828,0.5],[0.115,0.5],[0.1149,-0.167],[0.1119,-0.2073],[0.105,-0.2419],[0.0956,-0.2674],[0.0813,-0.2911],[0.0725,-0.3009],[0.0449,-0.3194],[0.0171,-0.3282],[-0.0113,-0.3314],[-0.0416,-0.3306],[-0.072,-0.3246],[-0.0975,-0.3134],[-0.1134,-0.3015],[-0.1302,-0.281],[-0.1429,-0.2544],[-0.1506,-0.2262],[-0.1567,-0.1672],[-0.1568,0.5]],
    [[0.6122,0.5],[0.6122,-0.5],[0.8784,-0.5],[0.8784,-0.1317],[0.9517,-0.1317],[1.1473,-0.5],[1.4438,-0.5],[1.195,-0.0827],[1.2292,-0.0634],[1.2691,-0.0362],[1.3133,0.0038],[1.3429,0.043],[1.3601,0.0781],[1.3718,0.1173],[1.378,0.1604],[1.379,0.1991],[1.3766,0.2368],[1.3708,0.2718],[1.3619,0.3044],[1.3497,0.3343],[1.3252,0.3744],[1.3048,0.398],[1.2812,0.4189],[1.2543,0.4374],[1.224,0.4535],[1.1904,0.4672],[1.1534,0.4785],[1.0694,0.494],[0.972,0.4999]],
    [[0.8728,0.0667],[0.8728,0.2972],[0.8784,0.3081],[0.8784,0.3143],[0.8847,0.3143],[0.8955,0.3199],[0.964,0.3208],[0.9958,0.3182],[1.0261,0.3119],[1.0455,0.3048],[1.0656,0.2938],[1.0889,0.2717],[1.1018,0.2492],[1.1078,0.2306],[1.1123,0.1956],[1.1113,0.1661],[1.1046,0.1302],[1.0912,0.0996],[1.075,0.0791],[1.0563,0.0644],[1.0395,0.0557],[1.0057,0.0461],[0.9779,0.0433],[0.8955,0.0441],[0.8847,0.0497],[0.8784,0.0497],[0.8784,0.0559]],
  ],
  LED: [
    [[-1.2503,0.5],[-1.2503,-0.5],[-0.6289,-0.5],[-0.6002,-0.2927],[-0.9842,-0.2927],[-0.9842,0.5]],
    [[-0.4165,0.5],[-0.4165,-0.5],[0.2136,-0.5],[0.2136,-0.3116],[-0.1503,-0.3116],[-0.1503,-0.0841],[0.1473,-0.0841],[0.1473,0.0985],[-0.1503,0.0985],[-0.1503,0.3116],[0.1905,0.3116],[0.2179,0.5]],
    [[0.4259,0.5],[0.4259,-0.5],[0.7608,-0.4999],[0.821,-0.4969],[0.8773,-0.49],[0.9295,-0.4792],[0.9779,-0.4645],[1.0223,-0.4458],[1.0627,-0.4232],[1.0993,-0.3966],[1.1318,-0.3661],[1.1733,-0.313],[1.1959,-0.2727],[1.2147,-0.2284],[1.2295,-0.1802],[1.2403,-0.1281],[1.2473,-0.072],[1.2502,-0.012],[1.2491,0.0549],[1.2435,0.1186],[1.2284,0.1972],[1.2121,0.2479],[1.1913,0.2931],[1.166,0.3329],[1.1362,0.3672],[1.1196,0.3823],[1.0787,0.4119],[1.039,0.4345],[0.9965,0.4538],[0.951,0.4697],[0.9026,0.4823],[0.8513,0.4915],[0.7971,0.4974],[0.7399,0.4999]],
    [[0.6921,-0.31],[0.6921,0.31],[0.7685,0.3099],[0.8021,0.3075],[0.8325,0.3018],[0.8598,0.293],[0.8868,0.279],[0.9054,0.264],[0.924,0.2421],[0.94,0.215],[0.9533,0.1828],[0.9635,0.1443],[0.9706,0.0991],[0.9745,0.047],[0.9753,-0.0073],[0.9712,-0.0867],[0.9605,-0.1529],[0.9433,-0.2057],[0.9194,-0.2453],[0.8971,-0.2679],[0.8612,-0.2905],[0.8181,-0.3046],[0.7679,-0.31]],
  ],
};
const HALF = { NUR: 1.4438, LED: 1.2503 };     // halbe Breite der Wörter

export const LED_MARK = {
  cap: 9,          // Versalhöhe in Schalen und im geschlossenen Lampensockel (mm)
  small: 7.5,      // … neben dem Drückloch einer Mulde und auf Füßen ohne Licht
  min: 4,          // noch kleiner wird nicht geprägt
  depth: 0.8,      // Tiefe in mm, …
  shallow: 0.6,    //   … in Böden unter 2,4 mm Dicke
  row: 1.36,       // Zeilenabstand, wenn NUR über LED steht (in Versalhöhen)
  gap: 0.5,        // Abstand der Wörter in einer Zeile (in Versalhöhen)
  hole: 1.4,       // Steg zum Drückloch (mm)
  edge: 1.2,       // Abstand zum Rand der Mulde (mm)
};

/** Schrift als Fläche, mittig auf 0/0. kind: 'block' (NUR über LED), 'zeile' (NUR LED), 'loch' (NUR über, LED unter einem Loch mit Halbmesser hole). */
function words(MF, T, kind, cap, hole = 0) {
  const at = kind === 'zeile' ? [[-(HALF.LED + LED_MARK.gap / 2) * cap, 0], [(HALF.NUR + LED_MARK.gap / 2) * cap, 0]]
    : [1, -1].map((s) => [0, s * (kind === 'loch' ? hole + LED_MARK.hole + cap / 2 : LED_MARK.row * cap / 2)]);
  const [a, b] = ['NUR', 'LED'].map((w, i) => T(T(T(new MF.CrossSection(WORDS[w])).scale([cap, cap])).translate(at[i])));
  return T(a.add(b));
}
const size = (kind, cap) => (kind === 'zeile' ? [(2 * (HALF.NUR + HALF.LED) + LED_MARK.gap) * cap, cap] : [2 * HALF.NUR * cap, (LED_MARK.row + 1) * cap]);

/** Größte Versalhöhe (höchstens max), bei der die Schrift in einen Kreis mit Halbmesser r passt; 0 = passt nicht. */
function capIn(kind, r, max, hole = 0) {
  for (let cap = max; cap >= LED_MARK.min - 1e-9; cap -= 0.25) {
    if (Math.hypot(HALF.NUR * cap, kind === 'loch' ? hole + LED_MARK.hole + cap : (LED_MARK.row + 1) * cap / 2) <= r - LED_MARK.edge) return cap;
  }
  return 0;
}
const depthIn = (floor) => (floor >= 2.4 - 1e-9 ? LED_MARK.depth : LED_MARK.shallow);
const sink = (T, cs, z, depth) => T(T(cs.extrude(depth + 1)).translate([0, 0, z - depth]));

/** Boden einer geneigten Schale: l = {foot, axis} aus tiltedLight(), r = Halbmesser. Aufrecht, wenn man von vorn hineinsieht. */
export function markCup(MF, T, l, r, floor) {
  const cap = capIn('block', r, LED_MARK.cap);
  if (!cap) return null;
  const a = l.axis, s = Math.hypot(a[0], a[1]), e1 = s > 1e-9 ? [-a[1] / s, a[0] / s, 0] : [1, 0, 0];
  const e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]];
  const cut = T(sink(T, words(MF, T, 'block', cap), 0, depthIn(floor)).transform([...e1, 0, ...e2, 0, ...a, 0, ...l.foot, 1]));
  return { cut, cap, where: 'schale' };
}

/** Ebener Boden einer Mulde in (x, y, z), r = Halbmesser, hole = Halbmesser des Drücklochs (0 = keins). */
export function markWell(MF, T, x, y, z, r, floor, hole = 0) {
  const kind = hole > 0 ? 'loch' : 'block', cap = capIn(kind, r, hole > 0 ? LED_MARK.small : LED_MARK.cap, hole);
  if (!cap) return null;
  return { cut: sink(T, T(words(MF, T, kind, cap, hole).translate([x, y])), z, depthIn(floor)), cap, where: hole > 0 ? 'mulde' : 'sockel' };
}

/**
 * Oberseite eines Fußes ohne Licht, hinter dem Bild und von hinten zu lesen. outline: Umriss, slot: Schlitz (Flächen von oben),
 * y0: Hinterkante des Schlitzes in der Mitte, z: Oberkante, bevel: Fase oben. Eine Zeile, wenn sie passt, sonst zwei.
 */
export function markFoot(MF, T, outline, slot, y0, z, bevel) {
  const area = T(T(outline.offset(-(bevel + 0.6), 'Round', 2, 48)).subtract(T(slot.offset(1.2, 'Round', 2, 48))));
  if (area.isEmpty()) return null;
  const y1 = area.bounds().max[1];
  const place = (kind, cap) => {
    const [w, h] = size(kind, cap), rect = T(MF.CrossSection.square([w, h], true));
    let from = null, to = null;
    for (let y = y0 + h / 2; y <= y1 - h / 2 + 1e-9; y += 0.5) {
      const ok = T(T(rect.translate([0, y])).subtract(area)).area() < 0.01;
      if (ok) { if (from === null) from = y; to = y; } else if (from !== null) break;
    }
    return from === null ? null : { cut: sink(T, T(T(words(MF, T, kind, cap).rotate(180)).translate([0, (from + to) / 2])), z, LED_MARK.depth), cap, where: 'fuss' };
  };
  for (const [hi, lo] of [[LED_MARK.small, 5.5], [5, LED_MARK.min]]) for (const kind of ['zeile', 'block']) {
    for (let cap = hi; cap >= lo - 1e-9; cap -= 0.5) { const m = place(kind, cap); if (m) return m; }
  }
  return null;
}
