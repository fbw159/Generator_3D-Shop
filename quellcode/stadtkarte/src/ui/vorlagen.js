// vorlagen.js – Farbvorlagen (Bambu PLA Basic/Matte), Bauteile mit eigener Farbe und Filamentarten.
// Gemeinsam für die interne Stadtkarte (main.js) und die Kundenversion (quellcode/kunde/stadtkarte.js).
// Standard (seit 15.12.2026): Weiß, Blau, Schwarz, Grün – die Kundenversion bietet keine Farbwahl an und
// druckt immer so; intern lassen sich für Sonderwünsche die übrigen Vorlagen oder eigene Farben wählen.
// Muss zu DEFAULTS.filaments und DEFAULTS.slots in core/model.js passen.
export const STANDARD = 'standard';
export const PRESETS = {
  standard: {
    label: 'Standard – Weiß, Blau, Schwarz, Grün',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Blau', 'PLA'], ['#000000', 'Schwarz', 'PLA'], ['#3F8E43', 'Grün', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  klassisch: {
    label: 'Klassisch – Weiß, Blau, Anthrazit, Grün',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA'], ['#545454', 'Dunkelgrau', 'PLA'], ['#3F8E43', 'Grün', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  matt: {
    label: 'Matt elegant – Elfenbein, Eisblau, Anthrazit',
    filaments: [['#F2EEE4', 'Elfenbein matt', 'PLA-Matte'], ['#A3D8E1', 'Eisblau matt', 'PLA-Matte'], ['#3B3B3B', 'Anthrazit matt', 'PLA-Matte']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  nacht: {
    label: 'Nacht – Schwarz, Blau, Gold',
    filaments: [['#000000', 'Schwarz', 'PLA'], ['#0A2989', 'Blau', 'PLA'], ['#E4BD68', 'Gold', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 1, buildings: 3, marker: 3, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
  zweifarbig: {
    label: 'Zweifarbig – Weiß mit blauem Wasser',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 1, rail: 1, green: 1, buildings: 1, marker: 2, markerCap: 2, frame: 1, text: 2, feet: 1 },
  },
  einfarbig: {
    label: 'Einfarbig – nur Relief',
    filaments: [['#F4F4F4', 'Weiß', 'PLA']],
    slots: { base: 1, land: 1, water: 1, roads: 1, rail: 1, green: 1, buildings: 1, marker: 1, markerCap: 1, frame: 1, text: 1, feet: 1 },
  },
  romantik: {
    label: 'Herz – Weiß, Blau, Rot, Grau',
    filaments: [['#FFFFFF', 'Weiß', 'PLA'], ['#0086D6', 'Cyan', 'PLA'], ['#C12E1F', 'Rot', 'PLA'], ['#8E9089', 'Grau', 'PLA']],
    slots: { base: 1, land: 1, water: 2, roads: 4, rail: 4, green: 1, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  },
};

export const SLOT_ROWS = [
  ['base', 'Sockel'], ['land', 'Land'], ['water', 'Wasser'], ['roads', 'Straßen'], ['rail', 'Bahn'], ['green', 'Grünflächen'],
  ['buildings', 'Gebäude'], ['marker', 'Markierung'], ['markerCap', 'Markierung oben'], ['frame', 'Rahmen'], ['text', 'Schrift'], ['feet', 'Standfüße'],
];
export const KINDS = [['PLA', 'PLA Basic'], ['PLA-Matte', 'PLA Matte'], ['PETG-HF', 'PETG HF']];

