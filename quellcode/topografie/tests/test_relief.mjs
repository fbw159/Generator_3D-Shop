// Prüft die Automatik (relief.js): Reliefhöhe, Regler, Klimagrenzen, Farbzonen und ihre Regeln.
// Aufruf: node topografie/tests/test_relief.mjs
import { ok, done } from './lib.mjs';
import { autoRelief, bumpShare, terrainStats, targetRelief, niceFactor, climateLines, zoneLines, naturalOffsets, zoneMask, smoothNoise, RELIEF, ZONES } from '../src/core/relief.js';

console.log('Reliefhöhe');
{
  const W = 176;
  const st = (lo, hi, slope = 0) => ({ n: 1000, lo, hi, hiR: hi, delta: hi - lo, slopeQ: slope });
  const mm = (a) => +a.reliefMM.toFixed(1), zahl = (v) => Math.round(v * 10) / 10;
  // Hochgebirge 60 km: leicht überhöht, etwa 13 mm
  const alp = autoRelief(st(500, 3000), W / 60000, W);
  ok(alp.rule === 'ziel' && alp.exag >= 1.5 && alp.exag <= 2 && mm(alp) > 11 && mm(alp) < 15, `Alpen 60 km: ${mm(alp)} mm, ${alp.exag}-fach`) && ok(alp.exag === 1.7, 'Überhöhung ist eine runde Zahl');
  // dieselben Berge, kleiner Ausschnitt: maßstabsgetreu
  const tal = autoRelief(st(600, 2600), W / 25000, W);
  ok(tal.rule === 'real' && tal.exag === 1, `Tal 25 km: maßstabsgetreu, ${mm(tal)} mm`);
  // sehr kleiner Ausschnitt mit viel Höhe: gestaucht, höchstens 15 % der Breite
  const eng = autoRelief(st(1600, 4400), W / 6000, W);
  ok(eng.rule === 'gestaucht' && eng.exag < 1 && eng.reliefMM <= RELIEF.CAP * W * 1.2, `Gipfel 6 km: gestaucht auf ${mm(eng)} mm (${eng.exag}-fach)`);
  // Mittelgebirge: deutlich überhöht, aber niedriger als Hochgebirge
  const harz = autoRelief(st(120, 1140), W / 60000, W);
  ok(harz.exag >= 2.5 && mm(harz) > 7 && mm(harz) < mm(alp), `Harz 60 km: ${mm(harz)} mm, ${harz.exag}-fach`);
  // flaches Land: sichtbar, aber Rauschen bleibt klein
  const flach = autoRelief(st(0, 40), W / 30000, W);
  ok(flach.limit === 'rauschen' && mm(flach) >= 1 && mm(flach) <= 2.2, `Küste 30 km, 40 m Höhenunterschied: ${mm(flach)} mm`);
  // … mit Höhen aus dem Laserscan (nackter Boden) bis etwa 45 m Höhenunterschied doppelt so hoch, ab etwa 110 m wie bisher
  const kahl = (s, m) => autoRelief(s, W / m, W, { flat: RELIEF.K_BARE });
  const k40 = kahl(st(0, 40), 30000), k70 = kahl(st(0, 70), 20000), w70 = autoRelief(st(0, 70), W / 20000, W);
  ok(k40.limit === 'rauschen' && k40.k <= RELIEF.K_BARE * 1.15 && Math.abs(k40.reliefMM / flach.reliefMM - 2) < 0.35, `… nackter Boden: ${mm(k40)} mm`);
  ok(k70.limit === null && w70.limit === 'rauschen' && mm(k70) > mm(w70) * 1.2 && mm(k70) < targetRelief(70, W) * 1.15, `… 70 m Höhenunterschied: ${mm(k70)} statt ${mm(w70)} mm, bis zum Ziel der Automatik`);
  ok([[[0, 115], 20000], [[120, 1140], 60000], [[500, 3000], 60000], [[600, 2600], 25000], [[1600, 4400], 6000]].every(([[a, b], m]) => kahl(st(a, b), m).exag === autoRelief(st(a, b), W / m, W).exag), '… Hügel und Berge bleiben, wie sie waren');
  // Kliffküsten und Hügelland (seit 3.6): mindestens 3 statt 2 % der Breite; Mittelgebirge und Alpen bleiben
  const huegel = (s, m) => autoRelief(s, W / m, W, { flat: RELIEF.K_BARE, low: RELIEF.G_LOW, fine: true });
  const h158 = huegel(st(0, 158), 8000), k158 = kahl(st(0, 158), 8000), h129 = huegel(st(0, 129), 15000), k129 = kahl(st(0, 129), 15000);
  ok(h158.reliefMM > 0.03 * W && h129.reliefMM > 0.03 * W && k158.reliefMM < 0.03 * W && k129.reliefMM < 0.03 * W, `Kliff 8 km, 158 m: ${mm(h158)} statt ${mm(k158)} mm; Hügel 15 km, 129 m: ${mm(h129)} statt ${mm(k129)} mm`);
  ok(huegel(st(0, 40), 30000).exag === k40.exag, '… fast ebenes Land: weiter durch die Grenze je Höhenmeter gehalten');
  let gleich = 0, karten = 0;
  for (let d = 600; d <= 4000; d += 20) for (const m of [10000, 15000, 25000, 40000, 60000, 150000, 900000]) { const a = kahl(st(0, d), m), b = huegel(st(0, d), m); if (a.rule === 'gestaucht') continue; karten++; if (a.exag === b.exag) gleich++; }
  ok(gleich === karten && karten > 800, `… ab 600 m Höhenunterschied (Mittelgebirge, Alpen, Länderkarten) wie bisher: ${gleich} von ${karten} Karten`);
  let steigt = true;
  for (let d = 0; d < 6000; d += 5) if (!(targetRelief(d + 5, W, RELIEF.G_LOW) > targetRelief(d, W, RELIEF.G_LOW))) steigt = false;
  ok(steigt && targetRelief(0, W, RELIEF.G_LOW) === 0.03 * W && targetRelief(600, W, RELIEF.G_LOW) === targetRelief(600, W), '… höheres Gelände wird nie niedriger als flacheres');
  // Länderkarte: stark überhöht, ähnliche Höhe wie die Alpenkarte
  const land = autoRelief(st(0, 2900, 600), W / 900000, W);
  ok(land.exag >= 15 && land.exag <= 40 && mm(land) > 9 && mm(land) < 16, `Land 900 km: ${mm(land)} mm, ${land.exag}-fach`);
  // Steilheit begrenzt: sehr steiles Gelände auf einer Europakarte
  const eu = autoRelief(st(0, 4000, 6000), W / 4000000, W);
  ok(eu.limit === 'steil' && eu.k * 6000 <= RELIEF.SLOPE_MAX * 1.25, `Europa mit steilem Gebirge: begrenzt auf ${mm(eu)} mm (${eu.exag}-fach)`);
  // Regler ±50 %
  const plus = autoRelief(st(500, 3000), W / 60000, W, { adjust: 50 }), minus = autoRelief(st(500, 3000), W / 60000, W, { adjust: -50 });
  ok(Math.abs(plus.reliefMM / alp.reliefMM - 1.5) < 1e-6 && Math.abs(minus.reliefMM / alp.reliefMM - 0.5) < 1e-6, `Regler: +50 % = ${mm(plus)} mm, −50 % = ${mm(minus)} mm`);
  // feste Überhöhung schlägt die Automatik
  const fest = autoRelief(st(500, 3000), W / 60000, W, { factor: 3 });
  ok(fest.rule === 'fest' && Math.abs(fest.exag - 3) < 1e-9, 'feste Überhöhung 3-fach');
  // äußerste Grenze
  const hoch = autoRelief(st(0, 8000), W / 20000, W, { factor: 5 });
  ok(hoch.limit === 'hoch' && hoch.reliefMM <= RELIEF.H_ABS + 1e-6, `Grenze: ${mm(hoch)} mm`);
  ok(targetRelief(0, W) < targetRelief(500, W) && targetRelief(500, W) < targetRelief(3000, W) && targetRelief(8000, W) < RELIEF.G_MAX * W + 1e-9, 'Ziel wächst mit dem Höhenunterschied und sättigt');
  ok(niceFactor(1.62) === 1.7 && niceFactor(0.93) === 0.95 && niceFactor(27) === 25, 'runde Überhöhungen');
  // gestaucht (seit 3.6): in Schritten von 0,01 statt 0,05, damit steile kleine Karten ihre Zielhöhe treffen
  ok(niceFactor(0.583, true) === 0.58 && niceFactor(0.583) === 0.6 && niceFactor(0.004, true) === 0.05 && niceFactor(1.62, true) === 1.7, '… gestaucht feiner');
  let grobAb = 0, feinAb = 0;
  for (let d = 900; d <= 3200; d += 50) for (const m of [4000, 5000, 6000, 8000]) {
    const s = st(1000, 1000 + d), g = kahl(s, m), f = huegel(s, m);
    if (g.rule !== 'gestaucht') continue;
    const soll = Math.min(RELIEF.CAP * W, RELIEF.COMFORT * W * Math.sqrt(g.real / (RELIEF.COMFORT * W)));
    grobAb = Math.max(grobAb, Math.abs(g.reliefMM - soll)); feinAb = Math.max(feinAb, f.exag === 1 ? 0 : Math.abs(f.reliefMM - soll));
  }
  ok(grobAb > 1 && feinAb < 0.75, `… Gipfel auf 4–8 km: höchstens ${zahl(feinAb)} statt ${zahl(grobAb)} mm neben dem Ziel`);
}

console.log('Wald und Häuser in den Höhen');
{
  // 100 × 100 Knoten, Boden 10–12 m; die rechten zehn Spalten haben nur grobe Höhen
  const nx = 100, ny = 100, N = nx * ny, boden = (q) => 11 + Math.sin(q / 7), rough = Uint8Array.from({ length: N }, (_, q) => (q % nx >= 90 ? 1 : 0)), dry = new Uint8Array(N).fill(1);
  const mit = (f) => Float64Array.from({ length: N }, (_, q) => boden(q) + (rough[q] ? f(q) : 0)), wald = (q) => (Math.floor(q / nx / 5) % 2 ? 15 : 1);
  ok(bumpShare(mit(() => 0), new Uint8Array(N), dry, nx, ny) === 0 && bumpShare(mit(() => 0), new Uint8Array(N).fill(1), dry, nx, ny) === 1, 'nur Laserscan: 0 %, nur Terrain Tiles: 100 %');
  ok(bumpShare(mit((q) => 3 * Math.cos(q)), rough, dry, nx, ny) === 0, 'Streifen auf der Höhe ringsum (Strand, Watt, Hafen): stört nicht');
  ok(Math.abs(bumpShare(mit(wald), rough, dry, nx, ny) - 0.05) < 1e-9, 'Streifen, zur Hälfte Wald: 5 % des Landes');
  ok(Math.abs(bumpShare(mit((q) => -wald(q)), rough, dry, nx, ny) - 0.05) < 1e-9, '… Löcher zählen genauso');
  ok(bumpShare(mit(wald), rough, dry.map((v, q) => (q % nx >= 90 ? 0 : 1)), nx, ny) === 0, 'im Meer und in Seen zählt nichts');
}

console.log('Klimagrenzen');
{
  const a = climateLines(46.5), n = climateLines(61), s = climateLines(-43.5), h = climateLines(28), q = climateLines(0);
  ok(a.snow > 2700 && a.snow < 3000 && a.tree > 1800 && a.tree < 2200 && a.rock > a.tree && a.rock < a.snow, `Alpen: Baum ${Math.round(a.tree)}, Fels ${Math.round(a.rock)}, Schnee ${Math.round(a.snow)} m`);
  ok(n.snow > 1400 && n.snow < 1900 && n.tree < 1200, `Norwegen 61°: Schnee ${Math.round(n.snow)} m`);
  ok(s.snow < 2200 && s.snow < climateLines(43.5).snow - 800, `Neuseeland: Schnee ${Math.round(s.snow)} m (Südhalbkugel tiefer)`);
  ok(h.snow > 5000 && q.snow > 4500, `Himalaya ${Math.round(h.snow)} m, Äquator ${Math.round(q.snow)} m`);
  let mono = true;
  for (let la = 46; la < 80; la += 2) if (climateLines(la + 2).snow > climateLines(la).snow) mono = false;
  ok(mono, 'nach Norden sinkt die Schneegrenze');
}

console.log('Farbzonen');
{
  // Kegelberg 0 … 3.200 m auf 200 × 200 Knoten
  const nx = 200, ny = 200, c = 0.4, N = nx * ny;
  const g = { nx, ny, c, x0: 0, y0: 0 };
  const elev = new Float64Array(N), land = new Uint8Array(N).fill(1), Z = new Float64Array(N);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const r = Math.hypot(i - 100, j - 100) / 100;
    elev[j * nx + i] = Math.max(0, 3200 * (1 - r)) + 40 * Math.sin(i / 7) * Math.cos(j / 9);
    Z[j * nx + i] = 2.4 + elev[j * nx + i] * 0.005;
  }
  const zl = zoneLines(elev, land, g, 46.5, 100, 30, {});
  const cl = climateLines(46.5);
  ok(Math.abs(zl.rock - cl.rock) < 40 && Math.abs(zl.snow - cl.snow) < 40, `feines Raster: Grenzen wie das Klima (Fels ${Math.round(zl.rock)}, Schnee ${Math.round(zl.snow)} m)`);
  const grob = zoneLines(elev, land, g, 46.5, 6000, 6000, {});
  ok(grob.rock < zl.rock - 30 && grob.snow < zl.snow - 30 && grob.rock > zl.rock - ZONES.GEN_MAX - 1, `grobes Raster (6 km): Grenzen tiefer (Fels ${Math.round(grob.rock)}, Schnee ${Math.round(grob.snow)} m)`);
  const mehr = zoneLines(elev, land, g, 46.5, 100, 30, { shift: 50 }), weniger = zoneLines(elev, land, g, 46.5, 100, 30, { shift: -50 });
  ok(mehr.rock < zl.rock && weniger.rock > zl.rock && Math.abs(mehr.rock - zl.rock * (1 - ZONES.SHIFT)) < 60, `Regler: +50 % ab ${Math.round(mehr.rock)} m, −50 % ab ${Math.round(weniger.rock)} m`);
  const ohne = zoneLines(elev, land, g, 46.5, 100, 30, { rock: false });
  ok(ohne.rock === null && ohne.snow != null, 'Fels abschaltbar');
  const flach = zoneLines(elev.map((v) => v * 0.3), land, g, 46.5, 100, 30, {});
  ok(flach.rock === null && flach.snow === null, 'Mittelgebirge (960 m): keine Zonen');
  // Breitengrad je Knoten: Norden der Karte bekommt tiefere Grenzen, die gemeinsame Höhe liegt dazwischen
  const weit = zoneLines(elev, land, g, (q) => 44 + 10 * (Math.floor(q / nx) / ny), 100, 30, {});
  ok(weit.snow < climateLines(44).snow && weit.snow > climateLines(54).snow, `Karte über 10 Breitengrade: gemeinsame Schneegrenze ${Math.round(weit.snow)} m`);

  // Versatz: im Band, ausgewogen
  const band = 0.5;
  const off = naturalOffsets(Z, g, band, land, false);
  let mx = 0, sum = 0;
  for (let q = 0; q < N; q++) { mx = Math.max(mx, Math.abs(off.snow[q]), Math.abs(off.rock[q])); sum += off.rock[q]; }
  ok(mx <= band + 1e-6 && Math.abs(sum / N) < 0.15 * band, `Versatz bleibt im Band (größter ${mx.toFixed(2)} mm) und ist ausgewogen`);
  // Schattenseite: Nordhang (j größer = Norden) bekommt Schnee tiefer als der Südhang
  let north = 0, south = 0, nn = 0;
  for (let i = 80; i < 120; i++) { north += off.snow[150 * nx + i]; south += off.snow[50 * nx + i]; nn++; }
  ok(north / nn > south / nn + 0.05, `Schnee reicht am Nordhang tiefer (Versatz Nord ${(north / nn).toFixed(2)}, Süd ${(south / nn).toFixed(2)} mm)`);
  const offS = naturalOffsets(Z, g, band, land, true);
  let n2 = 0, s2 = 0;
  for (let i = 80; i < 120; i++) { n2 += offS.snow[150 * nx + i]; s2 += offS.snow[50 * nx + i]; }
  ok(s2 > n2, 'Südhalbkugel: Schattenseite ist der Südhang');

  // Zonenmaske: nichts unter z − band, alles über z + band (auch kleine Spitzen), kleine Flecken im Band weg
  const zr = 2.4 + 2400 * 0.005;
  const Zs = Float64Array.from(Z);
  Zs[20 * nx + 20] = zr + 2; // Nadel weit über dem Band
  Zs[30 * nx + 170] = zr + 0.2; // einzelner Knoten knapp über der Grenze
  const M = zoneMask(Zs, off.rock, g, land, zr, band);
  let low = 0, high = 0;
  for (let q = 0; q < N; q++) { if (M.on[q] && Zs[q] < zr - band - 1e-9) low++; if (!M.on[q] && Zs[q] >= zr + band) high++; }
  ok(low === 0 && high === 0, 'Zone: nichts unter dem Band, alles über dem Band gehört dazu');
  // dieselbe Regel ohne Versatz geprüft (dann hängt nichts vom Muster ab)
  const R = zoneMask(Zs, null, g, land, zr, band);
  ok(R.on[20 * nx + 20] === 1 && R.on[30 * nx + 170] === 0 && R.specks >= 1, 'Nadel über dem Band bleibt in der Zone, Fleck im Band entfällt');
  const hart = zoneMask(Zs, null, g, land, zr, 0);
  let diff = 0;
  for (let q = 0; q < N; q++) if (hart.on[q] !== M.on[q]) diff++;
  ok(diff > 200, `natürliche Grenze weicht von der Höhenlinie ab (${diff} Knoten)`);
  const s1 = smoothNoise(64, 64, 8, 3), s2b = smoothNoise(64, 64, 8, 3);
  ok(s1.every((v, i) => v === s2b[i] && Math.abs(v) <= 1), 'Zufallsmuster ist fest (kein Zufall je Lauf)');

  // Kennzahlen des Geländes
  const st = terrainStats(elev, land, g, false);
  ok(st.n === N && st.hi > 3100 && st.lo >= -41 && st.delta > 0.85 * (st.hi - st.lo) && st.slopeQ > 0, `Kennzahlen: ${Math.round(st.lo)}–${Math.round(st.hi)} m, Steilheit ${st.slopeQ.toFixed(0)} m/mm`);
}
done('test_relief');
