// Aussehen seit 24.12.2026 (dem.look, core/zonen.js): Fels und Schnee mit natürlichen Zungen, Grenzen und Übergang einzeln
// einstellbar, Obergrenze in Skandinavien, kleine Bergseen in Landfarbe. Alte Aufträge (ohne dem.look) prüft test_modell.mjs.
// Aufruf: node topografie/tests/test_aussehen.mjs [Filter]
import fs from 'node:fs';
import path from 'node:path';
import { setup, fixtureDem, ok, done, TESTS } from './lib.mjs';
import { buildModel, LAKE_BLUE } from '../src/core/model.js';
import { reportOf, projectFile, makeStlFiles } from '../src/core/export.js';
import { ZONEN, LOOK, bands, northCap, pickZones } from '../src/core/zonen.js';
import { climateLines, moveLine } from '../src/core/relief.js';
import { withDefaults } from '../src/core/proj.js';
import { freeAll } from '../../stadtkarte/src/core/geo.js';
import { PRINT_SETTINGS } from '../../stadtkarte/src/core/druck.js';

await setup();
const fx = fixtureDem('tirol');
const neu = { ...fx, look: LOOK, fine: true, low: 0.01 };
const T = { center: { lat: 47.16, lon: 11.45 }, groundWidth: 32000, name: 'Stubai', text: { top: 'STUBAI', bottom: '' } };
// dieselben Berge, nur an anderer Stelle der Erde: Jotunheimen (Binnenland von Norwegen)
const norden = { ...neu, x0: 8.0, y1: 62.0, dx: fx.dx * 1.42, dy: fx.dy };
const N = { center: { lat: 61.55, lon: 8.64 }, groundWidth: 45000, name: 'Jotunheimen', text: { top: 'JOTUNHEIMEN', bottom: '' } };
// Seen: einer im Tal, ein großer und drei kleine oben am Berg
const box = (lon, lat, w, h, name) => ({ rings: [[[lon, lat], [lon + w, lat], [lon + w, lat + h], [lon, lat + h]]], river: false, name });
const seen = { source: 'osm', lakes: [box(11.40, 47.262, 0.03, 0.006, 'Talsee'), box(11.56, 47.10, 0.03, 0.012, 'großer Bergsee'), box(11.62, 47.13, 0.006, 0.003, 'klein 1'), box(11.33, 47.09, 0.006, 0.003, 'klein 2'), box(11.52, 47.15, 0.006, 0.003, 'klein 3')], rivers: [] };

const VARIANTEN = {
  neu_standard: { p: { ...T }, dem: neu },
  neu_gerade: { p: { ...T, zones: { blend: 0 } }, dem: neu },
  neu_stark: { p: { ...T, zones: { blend: 100 } }, dem: neu },
  neu_von_hand: { p: { ...T, zones: { rockAt: 1900, snowAt: 2300 } }, dem: neu },
  neu_winter: { p: { ...T, zones: { rockAt: 2100, snowAt: 1300, blend: 80 } }, dem: neu },
  neu_nur_schnee: { p: { ...T, zones: { rock: false } }, dem: neu },
  neu_nur_fels: { p: { ...T, zones: { snow: false } }, dem: neu },
  neu_regler: { p: { ...T, zones: { shift: 30 } }, dem: neu },
  neu_norden: { p: { ...N }, dem: norden },
  neu_seen: { p: { ...T }, dem: neu, water: seen },
  neu_seen_blau: { p: { ...T, water: { smallLakes: true } }, dem: neu, water: seen },
};
const filter = process.argv[2] || '';
const OUT = process.env.OUT || path.join(TESTS, 'tmp', 'varianten');
const sum = {};
for (const [name, v] of Object.entries(VARIANTEN)) {
  if (filter && !name.includes(filter)) continue;
  console.log(`\n${name}`);
  const t0 = Date.now();
  const res = buildModel(v.p, v.dem, v.water || null);
  const rep = reportOf(res), m = res.meta, p = res.params, z = m.zones, S = p.slots, r0 = rep.plates[0];
  sum[name] = { swaps: r0.swaps, z, m };
  console.log(`  ${Date.now() - t0} ms · Relief ${m.reliefMM.toFixed(1)} mm · ${r0.swaps} Wechsel · Fels ${z.rock ? `${z.rock.m} m, ${z.rock.share} %, ${z.rock.layers} Schichten` : '–'} · Schnee ${z.snow ? `${z.snow.m} m, ${z.snow.share} %, ${z.snow.layers} Schichten` : '–'}`);
  ok(rep.issues.length === 0, 'Netze geschlossen, keine Überschneidung' + (rep.issues.length ? ': ' + rep.issues.join('; ') : ''));
  ok(res.plates[0].swaps.maxColorsInLayer <= 4 && p.filaments.length <= 4, `höchstens ${res.plates[0].swaps.maxColorsInLayer} Farben je Schicht`);
  // Farben halten ihr Band ein: Fels und Schnee nie tiefer als ihre Unterkante
  const B = bands(p.zones.blend, m.reliefMM);
  for (const key of ['rock', 'snow']) {
    const q = res.plates[0].objects[0].parts.find((x) => x.key.split('+').includes(key));
    if (!z[key] || !q || S[key] === S.frame) continue;
    let lo = Infinity;
    for (let i = 2; i < q.arrays.positions.length; i += 3) lo = Math.min(lo, q.arrays.positions[i]);
    ok(lo >= z[key].z - B[key].down - ZONEN.SKIN - 0.11, `${key === 'rock' ? 'Fels' : 'Schnee'}: Unterkante ${lo.toFixed(1)} mm, Grenze ${z[key].z.toFixed(1)} mm`);
  }
  // Sofortvorschau rechnet dasselbe wie das Modell
  const L = res.live;
  const zOf = (mm) => (mm == null ? null : Math.max(0, Math.round((L.z0 + (mm - L.lo) * L.k) * 5) / 5));
  const at = (key) => (!L.want[key] ? null : p.zones[key + 'At'] != null ? p.zones[key + 'At'] : moveLine(L.auto[key], L.lo, p.zones.shift));
  const M = pickZones({ F: L.F, Z: L.Z, g: L, land: L.land, show: L.show, z: { rock: zOf(at('rock')), snow: zOf(at('snow')) }, B: bands(p.zones.blend, L.relief), minN: L.minN, zTop: L.zTop });
  ok(Math.abs(M.share.rock - (z.rock ? z.rock.share : 0)) < 0.3 && Math.abs(M.share.snow - (z.snow ? z.snow.share : 0)) < 0.3, `Sofortvorschau wie Modell: Fels ${M.share.rock} %, Schnee ${M.share.snow} %`);

  if (name === 'neu_standard') {
    ok(z.look === LOOK && z.rock && z.snow && z.band > 1, `Übergang ±${z.band} mm`);
    ok(z.snow.m > z.rock.m && z.snow.m < climateLines(47.16).snow, 'Schnee beginnt über dem Fels und etwas unter dem ewigen Schnee');
  }
  if (name === 'neu_von_hand') ok(Math.abs(z.rock.m - 1900) < 1 && Math.abs(z.snow.m - 2300) < 1 && z.lines.rock === 1900 && z.lines.snow === 2300, 'Grenzen von Hand gelten genau');
  if (name === 'neu_winter') ok(z.snow.share > 40 && z.rock && z.rock.share > 1, `Winter: Schnee auch unter der Felsgrenze (${z.snow.share} %), steile Wände bleiben grau (${z.rock.share} %)`);
  if (name === 'neu_nur_schnee') ok(!z.rock && z.snow && p.filaments.length === 3, 'ohne Fels: Schnee direkt auf Grün, drei Farben');
  if (name === 'neu_nur_fels') ok(z.rock && !z.snow, 'ohne Schnee: nur Fels');
  if (name === 'neu_norden') {
    ok(northCap(N.center) && z.snow.share <= 22 && z.rock.share + z.snow.share <= 53, `Skandinavien: Schnee ${z.snow.share} %, mit Fels ${(z.rock.share + z.snow.share).toFixed(1)} %`);
    ok(z.auto.snow > climateLines(61.55).snow, 'Grenze liegt höher als nach dem Breitengrad');
  }
  if (name === 'neu_seen') ok(m.lakes === 5 && m.plainLakes === 3, `${m.plainLakes} von ${m.lakes} Seen in Landfarbe (unter ${LAKE_BLUE} mm² und über dem Rahmen)`);
  if (name === 'neu_seen_blau') ok(m.plainLakes === 0, 'Schalter „kleine Bergseen blau“');
  if (z.look && !name.startsWith('neu_seen')) {
    const dir = path.join(OUT, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
    for (const [fn, q] of Object.entries(makeStlFiles(res))) fs.writeFileSync(path.join(dir, 'stl', fn), q);
    fs.writeFileSync(path.join(dir, `${name}.3mf`), projectFile(res).bytes);
    const layout = res.plates.map((q, i) => ({ plate: i + 1, name: q.name, primeTower: q.primeTower, towerPos: q.towerPos, objects: q.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((x) => ({ name: x.name, slot: x.slot })) })) }));
    fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout, settings: PRINT_SETTINGS }, null, 1));
  }
  freeAll();
}
if (!filter) {
  console.log('\nVergleiche');
  const w = (k) => sum[k].swaps;
  ok(w('neu_gerade') < w('neu_standard') && w('neu_standard') < w('neu_stark'), `Übergang gerade ${w('neu_gerade')}, Standard ${w('neu_standard')}, stark ${w('neu_stark')} Farbwechsel`);
  ok(sum.neu_regler.z.rock.m < sum.neu_standard.z.rock.m && sum.neu_regler.z.snow.m < sum.neu_standard.z.snow.m, `Regler „mehr“: Fels ab ${sum.neu_regler.z.rock.m} statt ${sum.neu_standard.z.rock.m} m, Schnee ab ${sum.neu_regler.z.snow.m} statt ${sum.neu_standard.z.snow.m} m`);
  ok(w('neu_seen') < w('neu_seen_blau'), `kleine Bergseen in Landfarbe: ${w('neu_seen')} statt ${w('neu_seen_blau')} Farbwechsel`);
  ok(bands(0, 15).rock.down === 0 && bands(50, 15).rock.down === ZONEN.ROCK[0] && bands(100, 30).rock.down === ZONEN.ROCK[1] && bands(50, 3).rock.down === ZONEN.ROCK[0] * ZONEN.MIN_SCALE, 'Band: gerade 0, Standard, stark; flaches Relief anteilig');
  ok(!northCap({ lat: 47, lon: 11 }) && !northCap({ lat: 64.5, lon: -18 }) && !!northCap({ lat: 67.9, lon: 18.5 }), 'Obergrenze nur in Skandinavien (nicht in den Alpen, nicht auf Island)');
  const q = withDefaults({ zones: { rockAt: '', snowAt: '2400', blend: 'x' } }).zones;
  ok(q.rockAt === null && q.snowAt === 2400 && q.blend === 50, 'leere Felder: Automatik');
}
done('test_aussehen');
