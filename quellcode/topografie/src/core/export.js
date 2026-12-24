// export.js – Prüfbericht, STL-Einzelteile und Bambu-Projekt der Topografie.
// Das Bauergebnis hat dasselbe Format wie das der Stadtkarte (Platten, Objekte, Teile) – Bericht, STL und
// Projektdatei kommen deshalb aus deren export.js; hier stehen nur Name, Titel und Beschreibung.
import { makeReport, make3mf, makeStlFiles, zipFiles, meshesOf } from '../../../stadtkarte/src/core/export.js';
import { fmtInt, fmtFactor, fmtHeights } from './proj.js';

export const GENERATOR = 'Topografie-Generator';
export { makeStlFiles, zipFiles, meshesOf };

/**
 * Ein Sockel mit Taschen (klammer.js) ist dicker als alle Karten, an denen die Zeitformel geeicht ist – sie macht den Druck dann
 * kürzer statt länger. Mit PrusaSlicer gemessen (drei Karten, 24.12.2026): 13 bis 15 Minuten mehr, nicht 10 bis 14 weniger.
 */
const THICK_S = 0.019; // s je mm³ Sockel über dem eingestellten
export function reportOf(result) {
  const rep = makeReport(result, { generator: GENERATOR }), m = result.meta, p = result.params;
  if (m.clips || (m.hangers || []).length) for (const [i, pl] of rep.plates.entries()) if (/^Topografie/.test(pl.name)) {
    const b = result.plates[i].objects[0].bbox, box = (b[3] - b[0]) * (b[4] - b[1]), area = box * ({ hex: 0.75, circle: Math.PI / 4 }[p.shape] || 1);
    pl.time_s += Math.round(THICK_S * Math.max(0, m.base - p.relief.base) * area);
  }
  return rep;
}

/** Titel und Beschreibung für die Projektdatei. */
export function projectInfo(result) {
  const p = result.params, m = result.meta;
  const title = `Topografie ${p.name || ''}`.trim();
  const hoehen = fmtHeights(m.exaggeration);
  return { title, description: `${title} – Maßstab 1:${fmtInt(m.ratio)}, ${hoehen}. ${(m.credits || []).join(' · ')}` };
}

/** Bambu-Studio-Projekt. thumbs: [[png512, png128]] je Platte oder null. */
export function projectFile(result, thumbs = null) {
  return make3mf(result, thumbs, projectInfo(result));
}
