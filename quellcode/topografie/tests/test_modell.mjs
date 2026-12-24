// Baut Testvarianten der Topografie aus den Testdaten (echte Höhen aus Tirol, künstliche Insel) und prüft
// Netze, Farbschichten, Farbwechsel, Platten und die Regeln der Automatik – ohne dem.look, also wie Aufträge von vor dem
// 24.12.2026 (das neue Aussehen prüft test_aussehen.mjs, die Strecke zum Einschieben test_einlage.mjs). Schreibt je Variante 3MF,
// STL-Einzelteile und Prüfbericht nach tests/tmp/varianten (für pruefe_dateien.py).
// Aufruf: node topografie/tests/test_modell.mjs [Filter]
import fs from 'node:fs';
import path from 'node:path';
import { setup, fixtureDem, synthIsland, layerRuns, ok, done, TESTS } from './lib.mjs';
import { buildModel, LIFT } from '../src/core/model.js';
import { reportOf, projectFile, makeStlFiles } from '../src/core/export.js';
import { planGeometry, withDefaults, frameWidthFor } from '../src/core/proj.js';
import { ZONES, RELIEF } from '../src/core/relief.js';
import { freeAll, translate3 } from '../../stadtkarte/src/core/geo.js';
import { PRINT_SETTINGS } from '../../stadtkarte/src/core/druck.js';

await setup();
const tirol = fixtureDem('tirol');
const T = { center: { lat: 47.27, lon: 11.45 }, groundWidth: 45000, name: 'Innsbruck', text: { top: 'INNSBRUCK', bottom: 'Tirol' } };
const insel = synthIsland({ lat: 54.4, lon: 13.4 }, 60);
const I = { center: { lat: 54.4, lon: 13.4 }, groundWidth: 60000, name: 'Insel', text: { top: 'INSEL', bottom: '' } };
const kueste = synthIsland({ lat: 54.17, lon: 12.09 }, 10, { top: 25 }); // flaches Land am Meer, Höhen aus dem Laserscan
// Strecke quer durch das Inntal hinauf ins Gebirge (Punkte [lon, lat, Höhe, Zeit])
const track = { name: 'Testtour', segments: [Array.from({ length: 60 }, (_, k) => [11.36 + 0.004 * k, 47.26 - 0.0022 * k + 0.004 * Math.sin(k / 4), null, null])], points: 60, hasEle: false, hasTime: false, start: null };
const tirolSee = { source: 'osm', lakes: [{ rings: [[[11.40, 47.262], [11.43, 47.262], [11.43, 47.268], [11.40, 47.268]]], river: false, name: 'Testsee im Tal' }], rivers: [{ pts: [[11.20, 47.262], [11.35, 47.262], [11.50, 47.283], [11.70, 47.30]], w: 1, name: 'Inn (ungefähr)' }] };

export const VARIANTEN = {
  tirol_quadrat: { p: { ...T }, dem: tirol, water: tirolSee },
  tirol_kreis_wand: { p: { ...T, shape: 'circle', width: 190, mount: { keyholes: true } }, dem: tirol },
  tirol_sechseck_fuesse: { p: { ...T, shape: 'hex', width: 200, mount: { feet: true }, mark: { enabled: true, shape: 'heart' } }, dem: tirol },
  tirol_rechteck_strecke: { p: { ...T, shape: 'rect', width: 220, height: 160, gpx: { enabled: true, style: 'color', name: 'Testtour' } }, dem: tirol, track },
  tirol_strecke_rinne: { p: { ...T, width: 160, gpx: { enabled: true, style: 'carve' } }, dem: tirol, track },
  tirol_gerade: { p: { ...T, zones: { natural: false } }, dem: tirol, water: tirolSee },
  tirol_mehr: { p: { ...T, relief: { adjust: 50 }, zones: { shift: 50 } }, dem: tirol },
  tirol_weniger: { p: { ...T, relief: { adjust: -50 }, zones: { shift: -50 } }, dem: tirol },
  tirol_klein: { p: { ...T, width: 120, groundWidth: 20000, center: { lat: 47.16, lon: 11.33 }, frame: { width: 10 } }, dem: tirol },
  tirol_ohne_rahmen: { p: { ...T, frame: { enabled: false }, mount: { keyholes: true } }, dem: tirol },
  insel: { p: { ...I }, dem: insel.dem, water: insel.water },
  insel_nur_mitte: { p: { ...I, land: { keepOnly: I.center } }, dem: insel.dem, water: insel.water },
  insel_ohne_nachbar: { p: { ...I, land: { drop: [{ lat: insel.isl2[1], lon: insel.isl2[0] }] } }, dem: insel.dem, water: insel.water },
  // Ausschnitt um die Nachbarinsel: Die Hauptinsel ragt von Westen herein und wird vom Kartenrand angeschnitten
  insel_angeschnitten: { p: { ...I, center: { lat: insel.isl2[1], lon: insel.isl2[0] }, groundWidth: 36000, name: 'Nachbarinsel', text: { top: 'NACHBARINSEL', bottom: '' }, land: { keepOnly: { lat: insel.isl2[1], lon: insel.isl2[0] } } }, dem: insel.dem, water: insel.water },
  insel_fluesse_alle: { p: { ...I, water: { rivers: 'colorAll' }, mark: { enabled: true, shape: 'pin', lat: 54.42, lon: 13.5 } }, dem: insel.dem, water: insel.water },
  kueste_flach: { p: { center: { lat: 54.17, lon: 12.09 }, groundWidth: 10000, name: 'Küste', text: { top: 'KÜSTE', bottom: '' } }, dem: { ...kueste.dem, flat: RELIEF.K_BARE }, water: kueste.water },
  flach: { p: { ...I, name: 'Flach', text: { top: 'FLACH', bottom: '' } }, dem: null, water: null },
  einfarbig: { p: { ...T, palette: 'manual', filaments: [{ color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' }], slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 1, text: 1, mark: 1, rock: 1, track: 1, land: 1 } }, dem: tirol, water: tirolSee },
  zweifarbig: { p: { ...T, palette: 'manual', filaments: [{ color: '#FFFFFF', label: 'Weiß', kind: 'PLA-Matte' }, { color: '#0078BF', label: 'Marineblau', kind: 'PLA-Matte' }], slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, rock: 1, track: 1, land: 1 } }, dem: tirol, water: tirolSee },
};

const filter = process.argv[2] || '';
const OUT = process.env.OUT || path.join(TESTS, 'tmp', 'varianten');
const sum = [];
for (const [name, v] of Object.entries(VARIANTEN)) {
  if (filter && !name.includes(filter)) continue;
  console.log(`\n${name}`);
  const t0 = Date.now();
  const res = buildModel(v.p, v.dem, v.water || null, () => {}, v.track || null);
  const rep = reportOf(res);
  const ms = Date.now() - t0;
  const p = res.params, m = res.meta, pl = res.plates[0], r0 = rep.plates[0];
  const runs = layerRuns(pl);
  const S = p.slots;
  console.log(`  ${ms} ms · 1:${m.ratio} · Relief ${m.reliefMM.toFixed(1)} mm (${m.exaggeration}-fach, ${m.relief.rule}${m.relief.limit ? '/' + m.relief.limit : ''}) · ${r0.swaps} Wechsel · ${r0.layers} Schichten · ~${r0.material_g} g · ${Math.round(r0.time_s / 60)} min`);
  console.log('  Schichten: ' + runs.map((r) => `${r.z0.toFixed(1)}–${r.z1.toFixed(1)}:[${r.key}]`).join(' '));
  if (m.zones.rock || m.zones.snow) console.log(`  Zonen: Fels ${m.zones.rock ? m.zones.rock.m + ' m ' + m.zones.rock.share + ' %' : '–'}, Schnee ${m.zones.snow ? m.zones.snow.m + ' m ' + m.zones.snow.share + ' %' : '–'}, Band ${m.zones.band}`);
  for (const w of res.warnings) console.log('  Hinweis: ' + w);

  // --- Prüfungen ---
  ok(rep.issues.length === 0, 'Netze geschlossen, keine Überschneidung' + (rep.issues.length ? ': ' + rep.issues.join('; ') : ''));
  ok(rep.plates.every((x) => x.objects.every((o) => o.parts.every((q) => q.openEdges === 0 && q.slivers === 0 && q.invertedBodies === 0))), 'keine offenen Kanten, keine Splitter');
  const d = m.dims;
  // (Sechseck: die gerundeten Spitzen sind etwas kürzer)
  ok(Math.abs(r0.objects[0].size[0] - d.outerW) < (p.shape === 'hex' ? 0.8 : 0.3) && Math.abs(r0.objects[0].size[1] - d.outerH) < 0.3, `Außenmaß ${r0.objects[0].size.slice(0, 2).join(' × ')} mm`);
  const o0 = pl.objects[0];
  ok(o0.x - d.outerW / 2 >= 0.9 && o0.x + d.outerW / 2 <= 255.1 && o0.y - d.outerH / 2 >= 0.9 && o0.y + d.outerH / 2 <= 255.1, 'liegt auf der Platte');
  const multi = p.filaments.length > 1 && pl.swaps.maxColorsInLayer > 1;
  ok(!multi || (pl.primeTower && pl.towerPos && pl.towerGap >= 2), multi ? `Reinigungsturm steht (${pl.tower.narrow ? 'schmal' : 'mit Rippen'}, ${pl.towerGap} mm Abstand)` : 'kein Turm nötig');
  // Sockel: bis zW nur die Sockelfarbe
  const zW = m.heights.sole;
  ok(runs.filter((r) => r.z1 <= zW + 1e-6).every((r) => r.slots.length === 1 && r.slots[0] === S.base), `Sockel bis ${zW} mm einfarbig`);
  ok(Math.abs(m.heights.base - zW - 0.8) < 1e-6, 'Sockel endet 0,8 mm unter dem Meeresspiegel');
  if (p.frame.enabled) ok(Math.abs((m.heights.frame - m.heights.base) - (Math.max(p.frame.height, p.relief.base + 0.6) - Math.max(1.6, p.relief.base))) < 1e-6, `Gelände sitzt gleich tief im Rahmen (Rahmen ${m.heights.frame} mm, Meeresspiegel ${m.heights.base} mm)`);
  // Farben: höchstens vier, je Schicht höchstens drei
  ok(p.filaments.length <= 4 && pl.swaps.maxColorsInLayer <= (name.includes('strecke') && !name.includes('rinne') ? 4 : 3), `${p.filaments.length} Filamente, höchstens ${pl.swaps.maxColorsInLayer} je Schicht`);
  // Zonen: über der Grenze plus Band keine Landfarbe mehr; zwei Geländefarben nur im Band
  for (const [key, slotUnder] of [['rock', S.land], ['snow', m.zones.rock ? S.rock : S.land]]) {
    const z = m.zones[key];
    if (!z) continue;
    const band = m.zones.band, top = z.z + band + 0.21;
    const above = runs.filter((r) => r.z0 >= top - 1e-6 && r.slots.includes(slotUnder));
    // Auflagen (Strecke, Markierung in Landfarbe) können darüber liegen – hier sind sie farbig oder fehlen
    ok(above.length === 0, `${key === 'rock' ? 'Fels' : 'Schnee'} ab ${z.m} m: darüber (ab ${top.toFixed(1)} mm) keine untere Farbe mehr`);
    const both = runs.filter((r) => r.slots.includes(slotUnder) && r.slots.includes(S[key])).reduce((s, r) => s + r.n, 0);
    const want = m.zones.band ? Math.round((2 * band + ZONES.SKIN) / 0.2) : 1;
    ok(both <= want + 1 + (key === 'snow' && S.snow === S.frame ? 99 : 0), `${key === 'rock' ? 'Fels' : 'Schnee'}: beide Farben in ${both} Schichten (geplant ${want})`);
  }
  if (name === 'tirol_quadrat') {
    ok(m.zones.rock && m.zones.snow && m.zones.band === 0.5, 'Fels und Schnee mit natürlichem Rand');
    ok(m.relief.rule === 'ziel' && m.exaggeration >= 1.1 && m.exaggeration <= 2 && m.reliefMM > 10 && m.reliefMM < 16, `Automatik: ${m.reliefMM.toFixed(1)} mm`);
    ok(r0.swaps <= 55, `Farbwechsel im Rahmen: ${r0.swaps}`);
    ok(p.filaments.map((f) => f.label).join() === 'Weiß,Marineblau,Grau,Grün' && S.frame === 1 && S.base === 1 && S.snow === 1 && S.text === 2 && S.water === 2 && S.rock === 3 && S.land === 4, 'Farben: Rahmen, Sockel und Schnee weiß, Schrift und Wasser marineblau, Fels grau, Land grün');
    ok(m.lakes === 1 && m.rivers && !!res.plates[0].objects[0].parts.find((q) => q.key.includes('water')), 'See und Fluss in Wasserfarbe');
  }
  if (name === 'tirol_gerade') {
    ok(m.zones.band === 0 && m.zones.layers <= 2, `gerade Grenzen: ${m.zones.layers} Schichten mit zwei Geländefarben`);
    sum.gerade = r0.swaps;
  }
  if (name === 'tirol_quadrat') sum.natuerlich = r0.swaps;
  if (name === 'tirol_kreis_wand') {
    ok(m.keyholes === 2 && m.heights.frame === 7 && m.heights.base === 5 && m.frameW === 13, 'Schlüssellöcher: Rahmen 7 mm dick und 13 mm breit, Sockel wächst mit');
    ok(res.warnings.some((w) => /13 mm breit/.test(w)), 'Hinweis auf den breiteren Rahmen');
  }
  if (name === 'tirol_sechseck_fuesse') {
    ok(res.plates.length === 2 && res.plates[1].name === 'Standfüße' && res.plates[1].objects.length === 2 && m.stand === 'feet', 'zweite Platte mit zwei Standfüßen');
    ok(Math.abs(m.feet.slotW - (m.heights.frame + 0.6)) < 1e-6, `Nut ${m.feet.slotW} mm für den ${m.heights.frame} mm dicken Rahmen`);
    ok(!!m.mark && res.plates[0].objects[0].parts.some((q) => q.key.includes('mark')), 'Markierung als eigenes Teil');
  }
  if (name === 'tirol_rechteck_strecke') {
    ok(p.filaments.map((f) => f.label).join() === 'Weiß,Marineblau,Rot,Grün' && S.track === 3 && S.rock === S.land && !m.zones.rock, 'Strecke rot statt Fels grau (vier Farben)');
    ok(res.plates[0].objects[0].parts.some((q) => q.key.includes('track') && q.slot === 3) && m.gpx && m.gpx.distKm > 10, `Strecke ${m.gpx.distKm.toFixed(1)} km als rotes Teil`);
  }
  if (name === 'tirol_strecke_rinne') ok(!!m.zones.rock && !res.plates[0].objects[0].parts.some((q) => q.key.includes('track')), 'Strecke eingetieft: kein eigenes Teil, Fels bleibt grau');
  if (name === 'tirol_mehr' || name === 'tirol_weniger') sum[name] = { relief: m.reliefMM, rock: m.zones.rock ? m.zones.rock.m : null };
  if (name === 'tirol_ohne_rahmen') ok(m.keyholes === 0 && m.heights.frame === 0 && res.warnings.some((w) => /brauchen den Rahmen/.test(w)), 'ohne Rahmen: keine Schlüssellöcher, Hinweis');
  if (name === 'insel') {
    ok(m.sea && m.lakes === 1 && m.land.total === 2 && m.land.dropped === 0, 'Meer, See und zwei Landmassen');
    ok(runs.some((r) => r.slots.includes(S.water) && r.z0 < m.heights.base && r.z1 > m.heights.base - 0.61), 'Meer: Wasserfarbe in den 0,6 mm unter dem Meeresspiegel');
    ok(m.riverColor && m.riverColor.colored < 100, `Fluss nur bis zur Rahmenhöhe farbig (${m.riverColor && m.riverColor.colored} %)`);
    sum.inselSwaps = r0.swaps;
  }
  if (name === 'insel_nur_mitte') ok(m.land.dropped === 0, 'nur die Landmasse in der Mitte: die Nachbarinsel liegt ganz auf der Karte und bleibt');
  if (name === 'insel_ohne_nachbar') ok(m.land.dropped === 1, 'angeklickte Nachbarinsel wird zu Meer');
  if (name === 'insel_angeschnitten') {
    ok(m.land.total === 2 && m.land.dropped === 1, 'nur die Landmasse in der Mitte: die angeschnittene Hauptinsel wird zu Meer');
    // Wo die Hauptinsel war, ragt nichts mehr aus dem Meer – auch kein Grat am Kartenrand (dort läuft die Fläche
    // zum nächsten Rasterpunkt außerhalb der Karte, der mit eingeebnet sein muss)
    const rIsl = 0.16 * insel.R * m.scale + 3;
    let weit = 0, hoch = 0;
    for (const q of res.plates[0].objects[0].parts) {
      const P = q.arrays.positions, Ix = q.arrays.indices;
      for (let t = 0; t < Ix.length; t += 3) {
        const [a, b, cc] = [Ix[t], Ix[t + 1], Ix[t + 2]].map((v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]]);
        const nz = (b[0] - a[0]) * (cc[1] - a[1]) - (b[1] - a[1]) * (cc[0] - a[0]);
        const cx = (a[0] + b[0] + cc[0]) / 3, cy = (a[1] + b[1] + cc[1]) / 3, cz = (a[2] + b[2] + cc[2]) / 3;
        if (nz <= 0 || Math.abs(cx) > d.innerW / 2 - 0.01 || Math.abs(cy) > d.innerH / 2 - 0.01 || cz < m.heights.base + 0.2 || Math.hypot(cx, cy) < rIsl) continue;
        weit += nz / 2; hoch = Math.max(hoch, cz - m.heights.base);
      }
    }
    ok(weit < 0.5, `kein Rest der Hauptinsel und kein Grat am Kartenrand (${weit.toFixed(2)} mm² über dem Meer, bis ${hoch.toFixed(1)} mm hoch)`);
  }
  if (name === 'insel_fluesse_alle') ok(m.riverColor === null && r0.swaps > sum.inselSwaps, `Flüsse überall farbig: ${r0.swaps} Wechsel statt ${sum.inselSwaps}`);
  if (name === 'kueste_flach') ok(m.relief.flat === RELIEF.K_BARE && m.relief.limit === 'rauschen' && m.relief.bumps === 0 && m.reliefMM / (m.hi - m.lo) > 0.07 && m.reliefMM / (m.hi - m.lo) < 0.09, `flaches Land mit Höhen aus dem Laserscan: ${Math.round(m.hi - m.lo)} m Höhenunterschied, ${m.reliefMM.toFixed(1)} mm`);
  if (name === 'flach') ok(m.reliefMM < 0.01 && !m.zones.rock && !m.zones.snow && rep.issues.length === 0, 'ohne Höhendaten: flach, keine Zonen');
  if (name === 'einfarbig') ok(res.plates[0].objects[0].parts.length === 1 && r0.swaps === 0 && !pl.primeTower, 'ein Teil, kein Wechsel, kein Turm');
  if (name === 'zweifarbig') ok(res.plates[0].objects[0].parts.length === 2, 'zwei Teile');

  // Dateien für die Gegenprobe
  const stl = makeStlFiles(res);
  const mf = projectFile(res);
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
  for (const [fn, b] of Object.entries(stl)) fs.writeFileSync(path.join(dir, 'stl', fn), b);
  fs.writeFileSync(path.join(dir, `${name}.3mf`), mf.bytes);
  const layout = res.plates.map((q, i) => ({ plate: i + 1, name: q.name, primeTower: q.primeTower, towerPos: q.towerPos, objects: q.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((x) => ({ name: x.name, slot: x.slot })) })) }));
  fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout, settings: PRINT_SETTINGS }, null, 1));
  if (name === 'insel') {
    // Gegenprobe zum Schluss: Rutscht das Wasser 0,2 mm ins Land, meldet es der Prüfbericht
    const w = o0.parts.find((q) => /Gewässer/.test(q.name));
    w.mesh = translate3(w.mesh, 0, 0, -0.2); res._meshes = null; o0.unionArrays = null;
    const b = reportOf(res), mm3 = b.plates[0].objects[0].overlap_mm3;
    ok(mm3 > 1000 && b.issues.some((t) => /Teile überschneiden sich/.test(t)), `eine echte Überschneidung wird gemeldet (${Math.round(mm3)} mm³)`);
  }
  freeAll();
}
if (!filter) {
  console.log('\nVergleiche');
  ok(sum.tirol_mehr.relief > sum.tirol_weniger.relief * 2.9 && sum.tirol_mehr.relief < sum.tirol_weniger.relief * 3.1, `Regler Relief: ${sum.tirol_weniger.relief.toFixed(1)} mm … ${sum.tirol_mehr.relief.toFixed(1)} mm`);
  ok(sum.tirol_mehr.rock != null && (sum.tirol_weniger.rock == null || sum.tirol_mehr.rock < sum.tirol_weniger.rock), `Regler Höhenfarben: Fels ab ${sum.tirol_mehr.rock} m … ${sum.tirol_weniger.rock ?? '– (keiner)'} m`);
  ok(sum.natuerlich - sum.gerade >= 8 && sum.natuerlich - sum.gerade <= 16, `natürliche Übergänge kosten ${sum.natuerlich - sum.gerade} Farbwechsel mehr (${sum.natuerlich} statt ${sum.gerade})`);
  // Planung: Rahmenbreite für Schlüssellöcher
  ok(frameWidthFor(withDefaults({ shape: 'hex', mount: { keyholes: true } })) === 14 && frameWidthFor(withDefaults({ shape: 'square', mount: { keyholes: true } })) === 12 && planGeometry({ frame: { enabled: false } }).frameW === 0, 'Rahmenbreite: Sechseck 14 mm, Quadrat 12 mm, ohne Rahmen 0');
}
done('test_modell');
