// export.js – Prüfbericht, STL-Einzelteile und Bambu-Projekt der Topografie.
// Das Bauergebnis hat dasselbe Format wie das der Stadtkarte (Platten, Objekte, Teile) – Bericht, STL und
// Projektdatei kommen deshalb aus deren export.js; hier stehen nur Name, Titel und Beschreibung.
import { makeReport, make3mf, makeStlFiles, zipFiles, meshesOf } from '../../../stadtkarte/src/core/export.js';
import { fmtInt, fmtFactor, fmtHeights } from './proj.js';

export const GENERATOR = 'Topografie-Generator';
export { makeStlFiles, zipFiles, meshesOf };

export function reportOf(result) {
  return makeReport(result, { generator: GENERATOR });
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
