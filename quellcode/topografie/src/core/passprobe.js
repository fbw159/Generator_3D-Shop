// passprobe.js – kleiner Testdruck für die Strecke zum Einschieben (einlage.js): ein Block mit vier Nuten, die sich nur im Spiel
// unterscheiden, und vier gleiche Streifen. Wo der Streifen fest sitzt und sich noch eindrücken lässt, stimmt das Spiel –
// diese Zahl kommt in die Feineinstellungen der Strecke. Platte 1: Block (Land), Platte 2: Streifen (Rot), beide einfarbig.
import * as G from '../../../stadtkarte/src/core/geo.js';
import { textStraight } from '../../../stadtkarte/src/core/text.js';
import { layoutPlate } from '../../../stadtkarte/src/core/platte.js';
import { make3mf } from '../../../stadtkarte/src/core/export.js';
import { insertShapes, EINLAGE } from './einlage.js';
import { withDefaults, VERSION } from './proj.js';

export const PASSPROBE = { play: [0.1, 0.15, 0.2, 0.25], w: 70, h: 56, sole: 1.2, top: 9, pitch: 12.5 };

/** Ergebnis wie buildModel (Platten, Einstellungen), so weit es die Projektdatei braucht. */
export function buildFitTest(pIn) {
  const p = withDefaults({ gpx: { ...((pIn && pIn.gpx) || {}), enabled: true, style: 'insert' } });
  const P = PASSPROBE, ins = p.gpx.insert, w = Math.max(EINLAGE.MIN_WIDTH, Math.min(EINLAGE.MAX_WIDTH, +ins.width || 2));
  const inner = G.rect2(P.w, P.h), warnings = [];
  const lane = (k) => (1.5 - k) * P.pitch;
  // geschwungen wie eine Wanderung, dazu Start und Ziel: enge und weite Bögen in einem Stück
  const path = (y0) => Array.from({ length: 141 }, (_, i) => { const x = -17 + (45 * i) / 140; return [x, y0 + (2.8 - i / 140) * Math.sin((x + 17) / 5.2)]; });
  const m = Math.max(3.2, 2.6 * w);
  const marks = (pts) => { const a = pts[0]; return [Array.from({ length: 32 }, (_, t) => [a[0] + (m / 2) * Math.cos((2 * Math.PI * t) / 32), a[1] + (m / 2) * Math.sin((2 * Math.PI * t) / 32)])]; };
  let grooves = G.empty2(), labels = G.empty2();
  P.play.forEach((play, k) => {
    const pts = path(lane(k)), S = insertShapes({ lines: [{ pts }], marks: marks(pts), w, play, noses: true, inner });
    grooves = G.union2([grooves, S.groove]);
    labels = G.union2([labels, textStraight(String(play).replace('.', ','), 'fira-b', 4.2, -27, lane(k), 0.3).cs]);
  });
  const block = G.union3([G.stack3([[0, P.sole, inner], [P.sole, P.top - 0.6, G.diff2(inner, grooves)], [P.top - 0.6, P.top, G.diff2(G.diff2(inner, grooves), labels)]])]);
  // Streifen: unten schmaler, Klemmnasen bis 0,2 mm unter die Oberfläche, oben rise über dem Block
  const pts = path(0), S = insertShapes({ lines: [{ pts }], marks: marks(pts), w, play: 0.2, noses: true, inner }), E = EINLAGE, H = P.top - P.sole;
  const strip = G.union3([G.stack3([[0, E.SOLE_T, S.sole], [E.SOLE_T, H + (Number.isFinite(+ins.rise) ? +ins.rise : 0.8), S.strip]]), G.slab(S.noses, E.NOSE_FROM, H - E.NOSE_BELOW)]);
  const plates = [
    { name: 'Block', objects: [{ name: 'Passprobe Block', parts: [{ key: 'land', name: 'Block mit vier Nuten', slot: p.slots.land, mesh: block }] }] },
    { name: 'Streifen', objects: [{ name: 'Passprobe Streifen', parts: [{ key: 'track', name: 'Vier gleiche Streifen', slot: p.slots.track, mesh: G.union3(P.play.map((_, k) => G.translate3(strip, 0, lane(k), 0))) }] }] },
  ];
  for (const pl of plates) {
    const o = pl.objects[0];
    o.bbox = G.bbox3(o.parts[0].mesh);
    Object.assign(pl, { swaps: { swaps: 0, purgeMM3: 0, maxColorsInLayer: 1, perLayer: [], lastSwapLayer: -1 }, primeTower: false, tower: null, towerRib: null, towerNarrow: null });
    layoutPlate(pl, warnings);
  }
  return { plates, assembled: [], warnings, params: { ...p, name: 'Passprobe Strecke' }, meta: { version: VERSION, ratio: 0 } };
}

export function fitTestFile(pIn) {
  const r = buildFitTest(pIn);
  return make3mf(r, null, { title: 'Passprobe Strecke', description: `Passprobe für die Strecke zum Einschieben: Block mit vier Nuten (Spiel je Seite ${PASSPROBE.play.map((v) => String(v).replace('.', ',')).join(' / ')} mm) und vier gleiche Streifen. Die Zahl, bei der der Streifen fest sitzt und sich noch eindrücken lässt, im Generator eintragen: Strecke, Feineinstellungen, Spiel.` });
}
