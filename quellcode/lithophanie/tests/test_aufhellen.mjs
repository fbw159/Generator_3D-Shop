// Dunkle Fotos aufhellen (core/image.js, liftDark): Ziel, unveränderte helle Fotos, Messen nur am sichtbaren Teil, Stärke,
// Negativ, Testbild, keine Flecken in glatten Flächen, gleiches Ergebnis in beiden Fassungen.
//   node lithophanie/tests/test_aufhellen.mjs
import { normalize, photoOf, photoKey, buildModel, forNewPhoto, forTestImage, DEFAULTS } from '../src/core/model.js';
import { LIFT, adjustImage, calibrationImage } from '../src/core/image.js';

let fails = 0, n = 0;
const check = (ok, text) => { n++; console.log((ok ? 'OK     ' : 'FEHLER ') + text); if (!ok) fails++; };
let seed = 3;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Kunstfoto: dunkles Motiv (level = Grundhelligkeit) mit „Gesicht“ (glatter Verlauf), Haaren (feine Linien) und hellem Fenster. */
function photo(level, w = 800, h = 1000, border = 0) {
  const W = w + 2 * border, H = h + 2 * border, data = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - border) / w, v = (y - border) / h;
    let g;
    if (u < 0 || u > 1 || v < 0 || v > 1) g = 1;                                         // breiter weißer Rand außerhalb des Ausschnitts
    else {
      g = level * (0.8 + 0.4 * u) + 0.01 * (rnd() - 0.5);
      const r = Math.hypot((u - 0.45) / 0.2, (v - 0.45) / 0.22);
      if (r < 1) g = level * (2.1 - 0.5 * r) + 0.006 * (rnd() - 0.5);                      // Gesicht
      else if (r < 1.35) g = level * (0.7 + 0.35 * Math.sin(x * 0.9 + y * 0.2));           // Haare
      if (u > 0.8 && v < 0.25) g = 0.95;                                                   // Fenster
    }
    data[y * W + x] = Math.min(1, Math.max(0, g));
  }
  return { w: W, h: H, data };
}
const mean = (p, g) => buildModel(p, g, null, { res: 0.6 }).info.thick.mean;
const fit = { shape: 'flach', contour: 'rechteck', holder: 'keine', width: 120, height: 148 };   // Seitenverhältnis des Kunstfotos

// 1) dunkel -> im Mittel knapp 1,9 mm; hell -> unverändert
for (const level of [0.1, 0.18, 0.28]) {
  const g0 = photo(level), old = normalize(fit), neu = normalize(forNewPhoto(old));
  const a = mean(old, photoOf(g0, old)), img = photoOf(g0, neu), b = mean(neu, img);
  check(b > 1.8 && b < 1.95 && img.tone.lifted, `Grundhelligkeit ${level}: ${a.toFixed(2)} -> ${b.toFixed(2)} mm (Ziel 1,8 bis 1,95)`);
}
{
  const d = photo(0.42), g0 = { ...d, data: d.data.map((v) => v ** 0.35) }, neu = normalize(forNewPhoto(normalize(fit))), img = photoOf(g0, neu), ohne = photoOf(g0, neu, { before: true });
  check(!img.tone.lifted && img.data.every((v, i) => v === ohne.data[i]), `helles Foto bleibt unverändert (Mittel ${img.tone.before.toFixed(2)})`);
}

{
  const g0 = photo(0.05), neu = normalize(forNewPhoto(normalize(fit))), img = photoOf(g0, neu), b = mean(neu, img);
  check(b < 2.25 && img.tone.after > 0.3, `fast schwarzes Foto: so weit wie sinnvoll aufgehellt (${b.toFixed(2)} mm)`);
}

// 2) gemessen wird nur, was zu sehen ist: ein breiter weißer Rand außerhalb des Ausschnitts darf nichts ändern
{
  seed = 3; const g1 = photo(0.1), p1 = normalize(forNewPhoto(normalize(fit)));
  seed = 3; const g2 = photo(0.1, 800, 1000, 500);
  const zoom = 1800 / 800, p2 = normalize({ ...p1, image: { ...p1.image, zoom } });
  const a = mean(p1, photoOf(g1, p1)), b = mean(p2, photoOf(g2, p2));
  check(Math.abs(a - b) < 0.03, `weißer Rand außerhalb des Ausschnitts: ${a.toFixed(3)} und ${b.toFixed(3)} mm`);
  const old = normalize({ ...fit, image: { zoom } });
  check(mean(old, photoOf(g2, old)) > b + 0.3, 'ohne die neuen Felder misst der Rechenkern weiter das ganze Foto (alte Aufträge)');
  const herz = normalize({ ...p1, contour: 'herz', width: 130, height: 101 });
  const h = mean(herz, photoOf(g1, herz));
  check(h > 1.78 && h < 1.97, `Herz: nur die Herzfläche zählt, ${h.toFixed(2)} mm`);
}

// 3) Stärke: halbe Stärke = halber Weg, 0 = aus; Reihenfolge stimmt
{
  const g0 = photo(0.2), p = (lift) => normalize({ ...fit, image: { lift, visible: true } });
  const t = [0, 0.5, 1, 1.5].map((q) => photoOf(g0, p(q)).tone);
  check(!t[0].lifted && Math.abs(t[1].after - (t[0].before + LIFT.target) / 2) < 0.01 && Math.abs(t[2].after - LIFT.target) < 0.005 && t[3].after > LIFT.target + 0.05,
    `Stärke 0 / 50 / 100 / 150 %: ${t.map((x) => x.after.toFixed(2)).join(' / ')}`);
}

// 4) Einzelheiten bleiben mindestens so kräftig, glatte Flächen glatt (keine Flecken im Gesicht)
{
  const g0 = photo(0.1), p = normalize(forNewPhoto(normalize(fit))), a = photoOf(g0, p, { before: true }), b = photoOf(g0, p);
  const spanne = (g, x0, x1, y) => { let lo = 1, hi = 0; for (let x = x0; x < x1; x++) { const v = g.data[y * g.w + x]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
  const haar = [spanne(a, 168, 196, 450), spanne(b, 168, 196, 450)];
  check(haar[1] > 1.2 * haar[0], `Haare: Kontrast ${haar[0].toFixed(3)} -> ${haar[1].toFixed(3)}`);
  // Gesicht: über Felder von 20 × 20 Punkten gemittelt muss die Helligkeit von der Mitte nach außen gleichmäßig fallen
  const feld = (g, x, y) => { let s = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) s += g.data[(y + j) * g.w + x + i]; return s / 400; };
  let buckel = 0;
  for (let x = 360; x < 470; x += 10) buckel = Math.max(buckel, feld(b, x + 10, 440) - feld(b, x, 440));
  check(buckel < 0.012, `Gesicht ohne Flecken (größter Buckel ${buckel.toFixed(4)})`);
  check(b.data.every((v) => v >= 0 && v <= 1), 'alle Werte zwischen 0 und 1');
}

// 5) Negativ: das fertige Bild zählt
{
  const g0 = photo(0.45), hell = { ...g0, data: g0.data.map((v) => 1 - 0.35 * v) };
  const p = normalize({ ...fit, image: { lift: 1, visible: true, invert: true } }), b = mean(p, photoOf(hell, p));
  check(b > 1.8 && b < 1.95, `Negativ eines hellen Fotos: ${b.toFixed(2)} mm`);
}

// 6) Testbild unverändert, auch wenn vorher ein Foto mit Aufhellung geladen war; Vorgaben „wie bisher“
{
  const p = normalize(forTestImage(normalize(forNewPhoto(normalize({ ...fit, image: { brightness: 0.3, gamma: 1.4 } }))))), t = calibrationImage(), g = photoOf(t, p);
  check(g.data.every((v, i) => Math.abs(v - t.data[i]) < 1e-6), 'Testbild bleibt unverändert');
  check(DEFAULTS.image.lift === 0 && DEFAULTS.image.visible === false && normalize({ image: {} }).image.lift === 0, 'fehlende Felder heißen „wie bisher“');
  const g0 = photo(0.1, 300, 380), old = normalize(fit), ref = adjustImage(g0, { auto: true });
  check(photoOf(g0, old).data.every((v, i) => v === ref.data[i]), 'alter Auftrag: Foto Punkt für Punkt wie bisher');
}

// 7) Sonderfälle: winzig, einfarbig, ganz schwarz, gedreht, Lampe mit zwei Bildern
for (const [name, g0, c] of [
  ['winzig 40 × 30', photo(0.1, 40, 30), {}], ['einfarbig', { w: 200, h: 150, data: new Float32Array(30000).fill(0.2) }, {}], ['schwarz', { w: 200, h: 150, data: new Float32Array(30000) }, {}],
  ['gedreht', photo(0.1, 500, 300), { image: { rotate: 1 } }], ['1 Punkt breit', { w: 1, h: 50, data: new Float32Array(50).fill(0.1) }, {}], ['Lampe zweimal', photo(0.1), { shape: 'zylinder', holder: 'lampensockel', repeats: 2 }]]) {
  const p = normalize(forNewPhoto(normalize({ ...fit, ...c }))), g = photoOf(g0, p);
  check(g.data.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && !!photoKey(p), `${name}: gültiges Bild (Mittel ${g.tone.before.toFixed(2)} -> ${g.tone.after.toFixed(2)})`);
}
console.log(fails ? `\n${fails} von ${n} Prüfungen mit Fehlern` : `\nalle ${n} Prüfungen bestanden`);
process.exit(fails ? 1 : 0);
