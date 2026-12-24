// vorlagen.js – Farbvorlagen und Bauteile mit eigener Farbe der Topografie (interne Fassung).
// Alle Farben aus der Standardpalette des 3D-Druckservice (Bambu PLA Matte, Wissensspeicher Dokument 08).
// „Automatisch“ ist der Standard und gilt auch in der Kundenversion (proj.js, applyPalette): Rahmen, Sockel und
// Schnee weiß, Gewässer, Schrift und Markierung marineblau, Fels grau, Land grün; die Strecke zum Einschieben rot auf einer
// eigenen Platte, eine aufgedruckte Strecke rot statt Grau.
import { FIL, hasSmallParts } from '../core/proj.js';

const f = (...ids) => ids.map((id) => ({ ...FIL[id] }));
export const AUTO = 'auto';
export const PRESETS = {
  alpin_rot: {
    label: 'Markierung rot – Weiß, Marineblau, Rot, Grün (ohne Fels)',
    filaments: f('weiss', 'marine', 'rot', 'gruen'),
    slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 3, track: 3, land: 4, rock: 4 },
  },
  wueste: {
    label: 'Wüste und Canyon – Weiß, Marineblau, Braun, Beige',
    filaments: f('weiss', 'marine', 'braun', 'beige'),
    slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, rock: 3, track: 3, land: 4 },
  },
  schwarz: {
    label: 'Schwarzer Rahmen – Schwarz, Marineblau, Weiß, Grün',
    filaments: f('schwarz', 'marine', 'weiss', 'gruen'),
    slots: { base: 1, frame: 1, feet: 1, snow: 3, text: 3, water: 2, mark: 3, rock: 4, track: 3, land: 4 },
  },
  zweifarbig: {
    label: 'Zweifarbig – Weiß mit blauem Wasser',
    filaments: f('weiss', 'marine'),
    slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 2, text: 2, mark: 2, rock: 1, track: 2, land: 1 },
  },
  einfarbig: {
    label: 'Einfarbig – nur Relief',
    filaments: f('weiss'),
    slots: { base: 1, frame: 1, snow: 1, feet: 1, water: 1, text: 1, mark: 1, rock: 1, track: 1, land: 1 },
  },
};

// Zuordnung Teil → Filament; when: nur zeigen, wenn es das Teil gibt
export const SLOT_ROWS = [
  ['base', 'Sockel'], ['frame', 'Rahmen', (p) => p.frame.enabled], ['land', 'Land'], ['water', 'Gewässer'],
  ['rock', 'Fels', (p) => p.zones.rock], ['snow', 'Schnee', (p) => p.zones.snow],
  ['text', 'Schrift', (p) => p.frame.enabled], ['mark', 'Markierung', (p) => p.mark.enabled],
  ['track', 'Strecke', (p) => p.gpx.enabled && (p.gpx.style === 'color' || p.gpx.style === 'insert')], ['feet', 'Standfüße', (p) => p.frame.enabled && p.mount.feet],
  ['clip', 'Klammern, Aufhänger', hasSmallParts],
];
export const KINDS = [['PLA-Matte', 'PLA Matte'], ['PLA', 'PLA Basic'], ['PETG-HF', 'PETG HF']];
