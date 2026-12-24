// passprobe.js – kleiner Testdruck für die Strecke zum Einschieben (einlage.js): ein Block mit vier Nuten, die sich nur im Spiel
// unterscheiden, und vier gleiche Streifen. Wo der Streifen fest sitzt und sich noch eindrücken lässt, stimmt das Spiel –
// diese Zahl kommt in die Feineinstellungen der Strecke. Platte 1: Block (Land), Platte 2: Streifen (Rot), beide einfarbig.
// Unten dasselbe für die Klammern und Aufhänger der Karten ohne Rahmen (klammer.js).
import * as G from '../../../stadtkarte/src/core/geo.js';
import { textStraight } from '../../../stadtkarte/src/core/text.js';
import { layoutPlate } from '../../../stadtkarte/src/core/platte.js';
import { make3mf } from '../../../stadtkarte/src/core/export.js';
import { insertShapes, EINLAGE } from './einlage.js';
import { KLAMMER, POCKET_BASE, clipSolid, hangerSolid, clipPocket, hangerPocket, pocketLevels, pocketsAt } from './klammer.js';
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

// ---------------------------------------------------------------------------
// Klammern und Aufhänger (klammer.js)
// ---------------------------------------------------------------------------
export const KLICKPROBE = { clip: [0.1, 0.15, 0.2, 0.25, 0.3], hanger: [0.1, 0.2, 0.3] };

/**
 * Zwei Blöcke wie Stücke einer Karte: Der große hat die Tasche für den Aufhänger und eine halbe für die Klammer, der kleine die
 * andere Hälfte – mit einer Klammer werden sie verbunden. Dazu Klammern und Aufhänger, die sich nur im Spiel unterscheiden (die
 * Zahl steht darauf). Platte 1: Blöcke in Sockelfarbe, Platte 2: die kleinen Teile in PLA Basic.
 */
export function buildClickTest(pIn) {
  const p = withDefaults({ mount: { hanger: true }, frame: { enabled: false } }), K = KLAMMER, T = POCKET_BASE, warnings = [];
  const block = (h, y, pockets) => {
    const cs = G.rect2(40, h, 0, y), lv = [...new Set([0, 0.2, 0.4, T, ...pocketLevels(pockets)])].sort((a, b) => a - b), stack = [];
    for (let i = 0; i + 1 < lv.length; i++) {
      const z = (lv[i] + lv[i + 1]) / 2, base = z < 0.4 ? G.offset2(cs, z < 0.2 ? -0.4 : -0.2, 'Miter') : cs, hole = pocketsAt(pockets, z);
      stack.push([lv[i], lv[i + 1], hole ? G.diff2(base, hole) : base]);
    }
    return G.stack3(stack);
  };
  // Fuge bei y = 0: die Blöcke sind dort wie die Karten je GAP schmaler
  const clip = clipPocket(0, 0), big = block(56, 28 + K.GAP, [clip, hangerPocket(0, 40)]), small = block(26, -13 - K.GAP, [clip]);
  const txt = (v) => v.toFixed(2).replace('.', ','), row = (list, w) => G.union3(list.map((m, i) => G.translate3(m, i * w, 0, 0)));
  const plates = [
    { name: 'Blöcke', objects: [{ name: 'Block groß', parts: [{ key: 'base', name: 'Block mit beiden Taschen', slot: p.slots.base, mesh: big }] }, { name: 'Block klein', parts: [{ key: 'base', name: 'Block mit einer halben Tasche', slot: p.slots.base, mesh: small }] }] },
    { name: 'Klammern und Aufhänger', objects: [
      { name: 'Klammern', parts: [{ key: 'clip', name: `Klammern ${KLICKPROBE.clip.map(txt).join(' / ')}`, slot: p.slots.clip, mesh: row(KLICKPROBE.clip.map((v) => clipSolid(v, txt(v))), 25) }] },
      { name: 'Aufhänger', parts: [{ key: 'hanger', name: `Aufhänger ${KLICKPROBE.hanger.map(txt).join(' / ')}`, slot: p.slots.clip, mesh: row(KLICKPROBE.hanger.map((v) => hangerSolid(v, txt(v))), 37) }] },
    ] },
  ];
  for (const pl of plates) {
    for (const o of pl.objects) o.bbox = G.bbox3(o.parts[0].mesh);
    Object.assign(pl, { swaps: { swaps: 0, purgeMM3: 0, maxColorsInLayer: 1, perLayer: [], lastSwapLayer: -1 }, primeTower: false, tower: null, towerRib: null, towerNarrow: null });
    layoutPlate(pl, warnings);
  }
  return { plates, assembled: [], warnings, params: { ...p, name: 'Passprobe Klammern' }, meta: { version: VERSION, ratio: 0 } };
}

export function fitTestFile(pIn, kind = 'strecke') {
  if (kind === 'klick') return make3mf(buildClickTest(pIn), null, { title: 'Passprobe Klammern', description: `Passprobe für Klammern und Aufhänger der Karten ohne Rahmen. Auf jedem Teil steht sein Spiel je Seite (mm). Die Zahl, bei der es hörbar einklickt und fest sitzt, im Generator eintragen: Rahmen und Aufhängen, Feineinstellungen, Spiel.` });
  const r = buildFitTest(pIn);
  return make3mf(r, null, { title: 'Passprobe Strecke', description: `Passprobe für die Strecke zum Einschieben: Block mit vier Nuten (Spiel je Seite ${PASSPROBE.play.map((v) => String(v).replace('.', ',')).join(' / ')} mm) und vier gleiche Streifen. Die Zahl, bei der der Streifen fest sitzt und sich noch eindrücken lässt, im Generator eintragen: Strecke, Feineinstellungen, Spiel.` });
}
