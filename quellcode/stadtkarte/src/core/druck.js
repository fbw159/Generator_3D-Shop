// druck.js – Druckeinstellungen der Stadtkarte (seit 2.5) und Zeilen „Drucken“ für LIESMICH.txt.
// Ohne Abhängigkeiten, damit Rechenprozess (export.js) und beide Oberflächen (interne Fassung und
// Kundenversion) dieselben Angaben nutzen.
//
// Wie bei der Lithophanie stehen sie in der Projektdatei – in Bambu Studio nichts anpassen:
// Bambus Prozess „0.20mm Standard @BBL X1C“ (b3mf.js, PROCESS) und als Objekt-Einstellungen für jedes
// Objekt (Karte, Rahmen, Standfüße, Ständer; Metadata/model_settings.config):
// - layer_height 0,2 mm: Alle Höhen und Farbgrenzen des Modells liegen im 0,2-mm-Raster. Fest am Objekt,
//   damit das Raster auch stimmt, wenn jemand in Bambu Studio einen anderen Prozess wählt.
// - wall_generator „arachne“: Bambus Standard „classic“ (Erkennung dünner Wände aus) kann schmale Teile
//   (0,5–0,8 mm: kleine Häuser, enge Straßen, Buchstaben) nur als Schleife anlegen, die breiter ist als
//   das Teil und sich selbst überlappt; Arachne druckt sie als eine Linie passender Breite.
// Alles andere bleibt beim Prozess (2 Wände, 5 Deckschichten, 15 % Füllung, Naht ausgerichtet). Schlüssel
// und Werte sind gegen bambu_optionen.json geprüft (tests/pylib/lib/verify3mf.py, pro Objekt erlaubt).
export const PRINT_SETTINGS = { layer_height: '0.2', wall_generator: 'arachne' };
export const PRINT_PROCESS_LABEL = '0.20mm Standard';

/**
 * Zeilen „Drucken“ für LIESMICH.txt (Kundenauftrag und „Alles (.zip)“): wie man die Projektdatei öffnet,
 * was darin eingestellt ist und ob der Reinigungsturm an ist. report: makeReport(…), params: Einstellungen.
 */
export function printLines(report, params) {
  const fils = (params.filaments || []).map((f, i) => `${i + 1} ${f.label || f.color} (${f.kind === 'PLA-Matte' ? 'PLA Matte' : f.kind === 'PETG-HF' ? 'PETG HF' : 'PLA Basic'})`);
  const out = [
    'Projektdatei in Bambu Studio mit Datei > Projekt öffnen laden (nicht importieren) -',
    'alle Druckeinstellungen sind hinterlegt, nichts anpassen.',
    `Prozess „${PRINT_PROCESS_LABEL}“, für alle Teile 0,20 mm Schichthöhe und Wandgenerator Arachne; Textured PEI Plate.`,
    `Filamente: ${fils.join(', ')} – im AMS so einlegen oder beim Senden zuordnen.`,
  ];
  // Standfüße bzw. Ständer: in welcher Farbe (seit 3.0 wählbar, Weiß oder Schwarz)
  const feet = ((params.filaments || [])[((params.slots && params.slots.feet) || 1) - 1] || {}).label;
  for (const pl of report.plates || []) {
    const head = `Platte ${pl.index} (${pl.name}${feet && (pl.name === 'Standfüße' || pl.name === 'Ständer') ? `, ${feet}` : ''}):`;
    if (pl.primeTower && pl.tower && pl.tower.narrow) {
      out.push(`${head} ${pl.swaps} Farbwechsel, Reinigungsturm an – schmal und ohne Rippen, damit er neben die Karte passt.`);
    } else if (pl.primeTower) out.push(`${head} ${pl.swaps} Farbwechsel, Reinigungsturm an.`);
    else if (pl.towerBlocked) {
      out.push(`${head} ${pl.swaps} Farbwechsel, Reinigungsturm AUS – er passt nicht mit auf die Platte.`);
      out.push('  Beim Druck auf die Farbwechsel achten (Fäden, Kleckse); bei Problemen kleiner oder zweifarbig drucken.');
    } else out.push(`${head} ${pl.swaps ? `${pl.swaps} Farbwechsel` : 'einfarbig'}, kein Reinigungsturm nötig.`);
  }
  return out;
}
