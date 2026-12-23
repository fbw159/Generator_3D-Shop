// wahrzeichen_formen.js – selbst gebaute Wahrzeichen (seit 3.3).
//
// Bauwerke, die weder im amtlichen 3D-Modell noch in OpenStreetMap brauchbar vorliegen. Eigene, stark vereinfachte
// Entwürfe aus einfachen Teilen (form.js), nach veröffentlichten Maßen und der Lage in der Karte; keine fremden
// 3D-Dateien. Alle Bauwerke sind frei (Rechte je Eintrag in wahrzeichen_liste.js). Figuren sind einfache Spitzen.
//
// Einheit Meter, Ursprung ist der Ankerpunkt des Eintrags, x nach Osten, y nach Norden, w in Grad gegen den
// Uhrzeigersinn ab Osten. Höhen über dem Boden. Teile: siehe form.js. Neue Form: hier eintragen, Kürzel wie in der Liste,
// danach „node stadtkarte/tests/test_wahrzeichen.mjs“ (prüft Wandstärken, Überhang und geschlossene Netze).
import { rect, round, riss } from './form.js';

const teil = (r, z0, z1, d = 'flach', h = 0, mehr = {}) => ({ r, z0, z1, d, h, ...mehr });
const quader = (x, y, l, b, w, z0, z1, d, h, mehr) => teil(rect(x, y, l, b, w), z0, z1, d, h, mehr);
const zyl = (x, y, r, z0, z1, d, h, n = 20, mehr) => teil(round(x, y, r, n), z0, z1, d, h, mehr);
/** Figur, Quadriga, Kreuz: einfache Spitze. */
const spitze = (x, y, r, z0, h) => zyl(x, y, r, z0, z0, 'spitz', h, 8);
/** Punkt von (x, y) aus: a m in Richtung w, b m nach links davon. */
const weiter = (x, y, w, a, b = 0) => { const c = Math.cos((w * Math.PI) / 180), s = Math.sin((w * Math.PI) / 180); return [x + a * c - b * s, y + a * s + b * c]; };

/** Öffnung in einer Ansicht: Mitte s, Breite b, Höhe bis zum Kämpfer z, Bogen rund (r), spitz (p) oder gerade. */
function bogen(s, b, z, art = 'r') {
  const u = [[s - b / 2, -1], [s + b / 2, -1], [s + b / 2, z]];
  if (art === 'r') for (let i = 1; i < 8; i++) { const a = (Math.PI * i) / 8; u.push([s + (b / 2) * Math.cos(a), z + (b / 2) * Math.sin(a)]); }
  if (art === 'p') u.push([s + b * 0.32, z + b * 0.5], [s, z + b * 0.9], [s - b * 0.32, z + b * 0.5]);
  u.push([s - b / 2, z]);
  return u;
}
/** Ansicht: Rechteck von -b/2 bis b/2, Höhe z. */
const flaeche = (b, z) => [[-b / 2, 0], [b / 2, 0], [b / 2, z], [-b / 2, z]];

/** Stahlbögen einer Brücke als volle Wände: Felder [[s0, s1, Höhe am Lager, Scheitelhöhe], …]. */
function boegen(felder, n = 14) {
  const oben = [];
  for (const [a, b, u, h] of felder) for (let i = 0; i <= n; i++) { const t = i / n; oben.push([a + (b - a) * t, u + (h - u) * 4 * t * (1 - t)]); }
  const p = [[oben[0][0], 0], [oben[oben.length - 1][0], 0], ...oben.reverse()];
  return p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.01);
}

/** Hängewerk, Fachwerk mit Pylonen: Umriss aus Stützpunkten [s, Höhe], dazwischen durchhängende Kurven. */
function kette(p, n = 8, bauch = 0.3) {
  const oben = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, u] = p[i], [b, v] = p[i + 1];
    for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, hi = Math.max(u, v), lo = Math.min(u, v), f = u > v ? 1 - t : t; oben.push([a + (b - a) * t, lo + (hi - lo) * ((1 - bauch) * f * f + bauch * f)]); }
  }
  return [[p[0][0], 0], [p[p.length - 1][0], 0], ...oben.reverse()];
}
/**
 * Pfeiler einer Steinbrücke: spitze Vorlagen links und rechts der Fahrbahn, eine Schicht hoch. orte: Pfeilermitten [x, y],
 * w: Richtung der Brücke, frei: halbe Breite der Fahrbahn, lang: so weit reichen die Spitzen, b: Breite.
 */
const vorlagen = (orte, w, frei, lang, b, z = 1) => orte.flatMap(([x, y]) => [1, -1].map((q) => teil([
  [-b / 2, frei * q], [b / 2, frei * q], [b / 2, (lang - b * 0.6) * q], [0, lang * q], [-b / 2, (lang - b * 0.6) * q],
].map(([a, c]) => weiter(x, y, w, a, c)), 0, z, 'flach', 0, { min: 0.6 })));

export const EIGENE_TEILE = {
  // Brandenburger Tor, Berlin: fünf Durchgänge, Attika, Quadriga als Spitze. Die Pfeiler sind breiter, die Durchgänge
  // schmaler als in Wirklichkeit – im Maßstab der Karte wären sie nur 0,3 mm dick.
  B02() {
    const [x, y, w] = [-1.2, 0.3, 96];
    const g = [-12.7, -6.55, 0, 6.55, 12.7], b = [2.9, 2.9, 3.7, 2.9, 2.9];
    return [
      riss(x, y, w, 11.5, flaeche(33.6, 16.5), g.map((s, i) => bogen(s, b[i], 13, 'g'))),
      quader(x, y, 25, 8.5, w, 16.5, 20.5),
      quader(x, y, 6, 6, w, 20.5, 23),
      spitze(x, y, 2.2, 23, 3.5),
    ];
  },
  // Oberbaumbrücke, Berlin: Hochbahnviadukt mit den beiden Türmen in der Mitte
  B08() {
    const w = 51.3, turm = (x, y) => [
      quader(x, y, 6.8, 6.8, w, 0, 15), teil(round(x, y, 5.2, 8, w - 22.5), 14.5, 18, 'spitz', 3),
      zyl(x, y, 2.7, 15, 26, 'spitz', 8, 8),
    ];
    return [riss(14.3, -31.8, w, 8, flaeche(146, 9.5)), ...turm(10.6, -45.4), ...turm(28.8, -22.2)];
  },
  // Schloss Charlottenburg, Berlin: der Kuppelturm auf dem Mittelbau (das übrige Schloss steht im amtlichen Modell)
  B10() {
    const [x, y] = [-7.8, -25.4];
    return [
      quader(x, y, 13, 13, 6, 0, 24), teil(round(x, y, 5.8, 16, 6), 24, 33.5, 'kuppel', 7),
      zyl(x, y, 2.1, 38, 43.5, 'spitz', 4.5, 10),
    ];
  },
  // Hohenzollernbrücke, Köln: vier Reihen Stahlbögen über drei Felder, die Gleise laufen dazwischen durch
  K02() {
    const [x, y] = [0, 5], w = -0.3;
    const ansicht = boegen([[-192, -76, 4, 19], [-74, 92, 4, 26], [94, 214, 4, 19]]);
    return [16.4, 5.6, -5.2, -16].map((d) => riss(...weiter(x, y, w, 0, d), w, 4, ansicht, [], 0.65));
  },
  // Kröpeliner Tor, Rostock: Torturm mit Durchfahrt, vier Giebeln und steilem Helm
  R02() {
    const [x, y, w] = [18.8, -5.8, 110];
    return [
      riss(x, y, w, 9.6, flaeche(11.2, 33), [bogen(0, 4.4, 5, 'p')]),
      quader(x, y, 11.2, 9.6, w, 32, 33, 'sattel', 8, { w }), quader(x, y, 11.2, 9.6, w, 32, 33, 'sattel', 8, { w: w + 90 }),
      quader(x, y, 8.4, 7.6, w, 33, 35, 'spitz', 19),
    ];
  },
  // Wasserkunst, Wismar: zwölfeckiger Pavillon mit geschweifter Haube
  WI4() {
    return [zyl(63.4, -5.2, 4.5, 0, 5.2, 'haube', 7.3, 12)];
  },
  // Seebrücke Ahlbeck: Pavillon mit vier Ecktürmchen
  AH1() {
    const [x, y, w] = [-35.4, -89.2, 139], e = [[12.6, 7.6], [12.6, -7.6], [-12.6, 7.6], [-12.6, -7.6]];
    return [
      quader(x, y, 28, 18, w, 0, 6.2, 'walm', 4.3),
      ...e.map(([a, b]) => quader(...weiter(x, y, w, a, b), 5.2, 5.2, w, 0, 8.6, 'spitz', 4.6)),
    ];
  },
  // Marienkirche, Frankfurt (Oder): Dach der Hallenkirche (den Turm hat das amtliche Modell)
  BB04() {
    return [
      teil([[-28, -20.5], [31, -20], [33.5, -14], [39, -11], [41.5, -4], [39, 3], [33.5, 7.5], [10, 8.5], [10, 15], [7, 20.5], [1.5, 20.5], [-1.5, 15], [-28, 14]], 0, 19, 'zelt', 21),
    ];
  },
  // St. Lambertus, Düsseldorf: der Westturm mit seinem hohen Helm (die Kirche hat das amtliche Modell)
  D04() {
    const [x, y, w] = [-8, 13.6, 22];
    return [quader(x, y, 9.4, 9.4, w, 0, 33), teil(round(x, y, 5, 8, w), 33, 34, 'spitz', 38)];
  },
  // St. Cosmae, Stade: Barockhaube auf dem Vierungsturm
  NI09() {
    const [x, y] = [-12.4, -3.6];
    return [teil(round(x, y, 6.6, 8, 0), 0, 34, 'haube', 28.5)];
  },
  // Siegestor, München: drei Bögen, Quadriga als Spitze
  M08() {
    const [x, y, w] = [0.6, 0.8, 162];
    return [
      riss(x, y, w, 9.6, flaeche(24, 20.7), [bogen(0, 5.6, 8.6), bogen(-7.6, 3.2, 5.6), bogen(7.6, 3.2, 5.6)]),
      quader(x, y, 6.6, 6, w, 20.7, 22.2), spitze(x, y, 2.4, 22.2, 4),
    ];
  },
  // Friedensengel, München: kleine Halle, Säule, der Engel als Spitze (zählt erst, wenn die Rechte abgelaufen sind)
  M12() {
    const [x, y, w] = [7, -6.3, 72];
    return [quader(x, y, 9.4, 9.4, w, 0, 2), quader(x, y, 8.3, 8.3, w, 0, 9), zyl(x, y, 1.2, 9, 32, 'flach', 0, 12), spitze(x, y, 1.7, 32, 6)];
  },
  // Feldherrnhalle, München: offene Halle mit drei Bögen vor dem Häuserblock
  X29() {
    const w = -16.4, f = [0, 6];
    const vorn = weiter(...f, w, 0, -3.6), hinten = weiter(...f, w, 0, -9.6);
    return [riss(...vorn, w, 7.4, flaeche(35, 19.5), [-10.6, 0, 10.6].map((s) => bogen(s, 6.2, 9.5))), quader(...hinten, 35, 5, w, 0, 19.5)];
  },
  // Brandenburger Tor, Potsdam
  P06() {
    const [x, y, w] = [5.1, 5.9, 102];
    return [
      riss(x, y, w, 8.4, flaeche(19.6, 12.6), [bogen(0, 4.8, 5.4), bogen(-6.4, 2.5, 3.4), bogen(6.4, 2.5, 3.4)]),
      quader(x, y, 9.4, 6, w, 12.6, 14.4), spitze(x, y, 2.2, 14.4, 3),
    ];
  },
  // Einsteinturm, Potsdam
  P05() {
    const [x, y] = [17, -2.7];
    return [
      teil([[13.6, 4.6], [13.4, -10], [14.2, -13.4], [17, -14.8], [19.8, -13.4], [20.6, -10], [20.4, 4.6], [17, 5.4]], 0, 5.6),
      teil(round(x, y, 3.9, 16), 0, 9), teil(round(x, y, 3.3, 16), 9, 16, 'kuppel', 4),
    ];
  },
  // Blauer Turm, Bad Wimpfen: Bergfried mit neugotischem Helm
  BW11() {
    const [x, y, w] = [-1.2, 1.8, 167], e = [[4.4, 4.4], [4.4, -4.4], [-4.4, 4.4], [-4.4, -4.4]];
    return [
      quader(x, y, 11, 11, w, 0, 34), ...e.map(([a, b]) => zyl(...weiter(x, y, w, a, b), 2.3, 30, 39, 'spitz', 6, 8)),
      quader(x, y, 8, 8, w, 34, 40, 'spitz', 18),
    ];
  },
  // Niederwalddenkmal, Rüdesheim: Sockel in Stufen, Germania als Spitze
  HE02() {
    const [x, y, w] = [-5.2, 10.8, 27.4];
    return [
      quader(-4.4, 9.4, 32, 13.5, w, 0, 3), quader(x, y, 19, 13, w, 0, 8), quader(x, y, 11.5, 9.6, w, 8, 17),
      quader(x, y, 7.2, 6.6, w, 17, 25.5), spitze(x, y, 2.9, 25.5, 12.5),
    ];
  },
  // Igeler Säule: römisches Pfeilergrab
  RP04() {
    const [x, y] = [7.2, -3.3];
    return [quader(x, y, 6.4, 5.6, 0, 0, 2.4), quader(x, y, 5, 4.3, 0, 2.4, 15.5), quader(x, y, 5.4, 4.7, 0, 15.5, 17.4), quader(x, y, 4.4, 3.8, 0, 17.4, 18, 'spitz', 5)];
  },
  // Kugelbake, Cuxhaven: hölzernes Seezeichen auf vier Beinen, oben zwei runde Körper
  X19() {
    return [
      teil(rect(0, 0, 9, 9, 45), 0, 0.5, 'spitz', 24, { nadel: true }), quader(0, 0, 4.6, 4.6, 45, 15, 17), zyl(0, 0, 2.5, 20.5, 22, 'kuppel', 2.4, 12), zyl(0, 0, 1.9, 24.4, 26, 'kuppel', 2.4, 12),
    ];
  },
  // Leuchtturm Dornbusch, Hiddensee
  X16() {
    return [zyl(0, 0, 3.3, 0, 9), zyl(0, 0, 2.9, 9, 20.5), zyl(0, 0, 3.8, 20, 21.4), zyl(0, 0, 2.3, 21.4, 25, 'kuppel', 3)];
  },
  // Deutsches Eck, Koblenz: Sockel in Stufen, der Reiter als einfache Form
  KO1() {
    const [x, y, w] = [-2.9, -7.8, 58.8];
    return [
      quader(x, y, 24, 20, w, 0, 6), quader(x, y, 17.5, 14.5, w, 6, 17), quader(x, y, 12.5, 9.5, w, 17, 30),
      quader(x, y, 9, 4.4, w, 30, 37.5), spitze(x, y, 2, 37.5, 6.5),
    ];
  },
  // Klosterruine Eldena, Greifswald: die Westwand mit dem großen Spitzbogenfenster, Mauerreste und der Grundriss
  GW2() {
    return [
      teil([[-31, 53.6], [34.7, 54], [34.8, 43], [29.4, 43], [30.8, -10.3], [18.4, -10.6], [17, 42.9], [-31.2, 42.6]], 0, 0.9),
      riss(-29.6, 48.1, 90, 3.2, [[-5.5, 0], [5.5, 0], [5.5, 13.5], [0, 19], [-5.5, 13.5]], [bogen(0, 5.2, 8, 'p').map(([a, z]) => [a, Math.max(z, 2.2)])], 0.9),
      quader(24, 48.5, 11, 9.5, 0, 0, 11), quader(24, 30, 3.4, 22, 0, 0, 8.5), quader(24.6, 2, 9.5, 12, 1, 0, 7.5), quader(-8, 43.8, 9, 3, 0, 0, 7), quader(7, 53, 7, 3, 0, 0, 6),
    ];
  },
  // Alte Brücke, Heidelberg: Brückentor mit den zwei Türmen und die Pfeiler im Neckar
  HD2() {
    const p = [-96.8, -81.9, -54.4, -27, 0.5, 27.7, 54.9, 77.8].map((y) => [3 - 0.0287 * (y + 103), y]);
    return [
      riss(3.3, -108.7, 0, 5, flaeche(9, 10.5), [bogen(0, 4.2, 4)]), zyl(-0.9, -109, 3.3, 0, 18.5, 'haube', 9.5, 14), zyl(7.4, -108.3, 3.3, 0, 18.5, 'haube', 9.5, 14),
      ...vorlagen(p, 91.6, 4.4, 11, 5.4),
    ];
  },
  // Steinerne Brücke, Regensburg: die Pfeilerinseln in der Donau (den Brückturm hat das amtliche Modell)
  RE2() {
    const lauf = [[-15.1, -40.6], [-6.2, 45.9], [-3.4, 88.9], [-1.8, 111.6], [-1.9, 151.2], [-1.5, 204.8], [2, 249]];
    const bei = (y) => { let i = 0; while (i < lauf.length - 2 && lauf[i + 1][1] < y) i++; const [a, b] = [lauf[i], lauf[i + 1]]; return [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]; };
    return [-23, -2.5, 19.5, 43, 66, 88.5, 111.5, 132.5, 154, 175.5, 197, 218].flatMap((y) => vorlagen([bei(y)], 88, 4.6, 14, 9));
  },
  // Alte Mainbrücke, Würzburg: Pfeiler mit spitzen Vorlagen
  WU5() {
    return vorlagen([-86, -62, -38.6, -13, 12.5, 35.7].map((x) => [x, -1.3 + 0.1127 * x]), 6.4, 4.6, 12.5, 7);
  },
  // Römerbrücke, Trier
  RP03() {
    return vorlagen([-82, -58, -28.8, 0, 26.4, 53.6, 82].map((x) => [x, -0.6 - 0.0815 * x]), -4.7, 4.6, 12, 6.6);
  },
  // Blaues Wunder, Dresden: die beiden Tragwände der Loschwitzer Brücke mit ihren Pylonen
  DD6() {
    const [x, y, w] = [-51.6, -25.3, 31.85], ansicht = kette([[-133, 3], [-71.3, 24], [2, 5], [75.3, 24], [135, 3]]);
    return [6.3, -6.3].map((d) => riss(...weiter(x, y, w, 0, d), w, 1.5, ansicht, [], 0.65));
  },
  // Glienicker Brücke, Potsdam: Fachwerk mit den typischen Bögen über den Pfeilern
  P07() {
    const ansicht = kette([[-74, 2.5], [-37, 11], [-0.4, 3], [36.2, 11], [74, 2.5]], 8, 0.5);
    return [23, 6.2].map((y) => riss(-3.8, y, -0.2, 1.5, ansicht, [], 0.65));
  },
  // Eiserner Steg, Frankfurt: schmal – eine Wand mit der Linie der Hängegurte
  HE06() {
    return [riss(1.5, -5.1, -77.3, 5.4, kette([[-87, 2.5], [-44, 11], [0, 3], [43, 11], [87, 2.5]], 8, 0.4), [], 0.7)];
  },
  // Kaiser-Wilhelm-Brücke, Wilhelmshaven: Drehbrücke mit zwei Pylonen
  NI06() {
    return [riss(22.6, -13.4, -72.9, 6, kette([[-79, 2.5], [-40, 20.4], [0, 3], [40, 20.4], [79, 2.5]], 8, 0.8), [], 0.8)];
  },
  // Rakotzbrücke, Gablenz: der Halbkreisbogen über dem See
  SA12() {
    const n = 14, a = [], i = [];
    for (let k = 0; k <= n; k++) { const t = (Math.PI * k) / n; a.push([13.5 * Math.cos(t), 1 + 11.5 * Math.sin(t)]); i.push([8.6 * Math.cos(t), 0.2 + 8.6 * Math.sin(t)]); }
    return [riss(3.9, 15.3, 72.2, 2.6, [[-17, 0], [17, 0], [17, 1.6], ...a, [-17, 1.6]], [[[8.6, -1], ...i, [-8.6, -1]]], 0.8)];
  },
};
