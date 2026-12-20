// vorlagen.js – Farbvorlagen, Bauteile mit eigener Farbe und Filamentarten.
// Gemeinsam für die interne Stadtkarte (main.js) und die Kundenversion (quellcode/kunde/stadtkarte.js).
// Standard (seit 15.12.2026): Weiß, Blau, Schwarz, Grün (seit 3.0 Marineblau) – die Kundenversion bietet keine Farbwahl an und
// druckt immer so; intern lassen sich für Sonderwünsche die übrigen Vorlagen oder eigene Farben wählen.
// Seit 3.0 (20.12.2026) alle Vorlagen aus der Standardpalette des 3D-Druckservice: Bambu PLA Matte Ivory White,
// Marine Blue (das eine Blau), Charcoal, Grass Green, Scarlet Red, Ash Gray, Lemon Yellow, Ice Blue
// (Liste mit Bestelllinks: Allgemein/Filamente_Standardpalette.xlsx im Projektordner).
// Muss zu DEFAULTS.filaments und DEFAULTS.slots in core/model.js passen.
export const STANDARD = 'standard';
export const PRESETS = {
  standard: {
    label: 'Standard – Weiß, Marineblau, Schwarz, Grün',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte'], ['#0078BF', 'Marineblau', 'PLA-Matte'], ['#000000', 'Schwarz', 'PLA-Matte'], ['#61C680', 'Grün', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  klassisch: {
    label: 'Klassisch – Weiß, Marineblau, Grau, Grün',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte'], ['#0078BF', 'Marineblau', 'PLA-Matte'], ['#9B9EA0', 'Grau', 'PLA-Matte'], ['#61C680', 'Grün', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  matt: {
    label: 'Hell – Weiß, Eisblau, Schwarz',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte'], ['#A3D8E1', 'Eisblau', 'PLA-Matte'], ['#000000', 'Schwarz', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  nacht: {
    label: 'Nacht – Schwarz, Marineblau, Gelb',
    filaments: [['#000000', 'Schwarz', 'PLA-Matte'], ['#0078BF', 'Marineblau', 'PLA-Matte'], ['#F7D959', 'Gelb', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 3, marker: 3, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  zweifarbig: {
    label: 'Zweifarbig – Weiß mit blauem Wasser',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte'], ['#0078BF', 'Marineblau', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 1, rail: 1, green: 1, buildings: 1, marker: 2, markerCap: 2, frame: 1, text: 2, feet: 1 },
  },
  einfarbig: {
    label: 'Einfarbig – nur Relief',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 1, roads: 1, rail: 1, green: 1, buildings: 1, marker: 1, markerCap: 1, frame: 1, text: 1, feet: 1 },
  },
  romantik: {
    label: 'Herz – Weiß, Marineblau, Rot, Grau',
    filaments: [['#FFFFFF', 'Weiß', 'PLA-Matte'], ['#0078BF', 'Marineblau', 'PLA-Matte'], ['#DE4343', 'Rot', 'PLA-Matte'], ['#9B9EA0', 'Grau', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 4, rail: 4, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
};

export const SLOT_ROWS = [
  ['base', 'Sockel'], ['land', 'Land'], ['water', 'Wasser'], ['roads', 'Straßen'], ['rail', 'Bahn'], ['green', 'Grünflächen'],
  ['buildings', 'Gebäude'], ['marker', 'Markierung'], ['markerCap', 'Markierung oben'], ['frame', 'Rahmen'], ['text', 'Schrift'], ['feet', 'Standfüße'],
];
export const KINDS = [['PLA', 'PLA Basic'], ['PLA-Matte', 'PLA Matte'], ['PETG-HF', 'PETG HF']];

/** Farben der Standfüße bzw. des Ständers zum Wählen (seit 3.0): Weiß oder Schwarz aus den Filamenten der Karte. */
export const FEET_COLORS = [['weiss', 'Weiß', '#FFFFFF'], ['schwarz', 'Schwarz', '#000000']];

/** Slot (1 …) des Filaments mit dieser Farbe der Standfüße oder 0, wenn die Karte die Farbe nicht hat. */
export function feetSlot(filaments, key) {
  const c = (FEET_COLORS.find((x) => x[0] === key) || [])[2];
  const i = (filaments || []).findIndex((f) => (f.color || '').toUpperCase() === c);
  return i + 1;
}

/** Farbe der Standfüße zu einem Slot: 'weiss', 'schwarz' oder '' (andere Farbe). */
export function feetColorOf(filaments, slot) {
  const f = (filaments || [])[(slot || 1) - 1];
  const c = f && (f.color || '').toUpperCase();
  return (FEET_COLORS.find((x) => x[2] === c) || [''])[0];
}

