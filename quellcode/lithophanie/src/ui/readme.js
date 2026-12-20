// Anleitung je Auftrag (README.md im Auftragsordner)
import { HOLDERS, SHAPES, SLOWDOWN, lithoPrint, platesOf } from '../core/model.js';
import { CONTOURS } from '../core/shapes.js';

const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('de-DE');

export function orderReadme(model, files, date = new Date()) {
  const p = model.p, info = model.info;
  const shapeName = p.shape === 'flach' ? `${SHAPES.flach}, ${CONTOURS[p.contour]}` : SHAPES[p.shape];
  const nLights = model.lights.length;
  const wantsLight = ['leuchtsockel', 'bogenfuss_licht', 'lampensockel'].includes(p.holder);
  let holder = HOLDERS[p.shape][p.holder];
  if (wantsLight && !nLights) holder += ' – ohne Teelicht-Mulde (zu eng, siehe Hinweise)';
  else if (nLights > 1) holder += ` (${nLights} Mulden)`;
  const tea = `LED-Teelicht${nLights > 1 ? 'er' : ''} (bis Ø ${f1(p.lightD - 1)} mm)`;
  const s = info.size;
  const lines = [];
  lines.push(`# ${p.name}`, '');
  lines.push(`Lithophanie, erzeugt am ${date.toLocaleDateString('de-DE')} mit dem Lithophanie-Generator.`, '');
  lines.push('| | |', '|---|---|');
  lines.push(`| Form | ${shapeName} |`);
  if (p.shape === 'zylinder') lines.push(`| Lampe | Ø ${f1(info.outerDiameter)} mm außen, ${f1(s[2])} mm hoch |`);
  else if (p.shape === 'bogen') lines.push(`| Bogen | ${f1(p.width)} mm abgewickelt, ${p.angle}° gebogen, ${f1(info.chord)} mm breit, ${f1(s[2])} mm hoch |`);
  else lines.push(`| Maße | ${f1(s[0])} × ${f1(s[2])} mm, ${f1(p.frameT)} mm stark |`);
  lines.push(`| Bildfläche | ${f1(info.imageMM[0])} × ${f1(info.imageMM[1])} mm |`);
  lines.push(`| Dicke | ${f1(p.tMin)} mm (hell) bis ${f1(p.tMax)} mm (dunkel), Rahmen ${f1(p.frameW)} mm breit |`);
  lines.push(`| Halterung | ${holder}${model.parts.some(q => q.key === 'ring') ? ' + Kopfring' : ''} |`);
  lines.push(`| Material | Lithophanie ca. ${Math.round(info.grams)} g weißes PLA (massiv)` +
    (info.holders.length ? `, Halterung ca. ${Math.round(info.holders.reduce((a, h) => a + h.grams, 0))} g` : '') + ' (Richtwerte) |');
  lines.push('');
  lines.push('## Dateien', '');
  for (const f of files) lines.push(`- \`${f.name}\` – ${f.what}`);
  lines.push('');
  lines.push('## Drucken', '');
  const pr = info.print || lithoPrint(p, s);
  const inner = p.fill === 'fuellung' ? '2 Wände und 100 % Füllung (Rectilinear)' : `nur Wände (${pr.walls} Wandlinien je Seite)`;
  const slow = pr.slowdown ? `, ab ${SLOWDOWN.startH / 10} cm Höhe langsamer (ab ${SLOWDOWN.endH / 10} cm höchstens ${SLOWDOWN.endV} mm/s und ${SLOWDOWN.endA.toLocaleString('de-DE')} mm/s²)` : '';
  lines.push('Alle Druckeinstellungen stehen in der Projektdatei – in Bambu Studio muss nichts angepasst werden.', '');
  lines.push('1. Projektdatei in Bambu Studio öffnen: **Datei → Projekt öffnen** (nicht „Importieren“, sonst fehlen die Einstellungen). Hinterlegt sind Drucker P1S 0,4 mm, Prozess „0.12mm High Quality“ und die Textured PEI Plate.');
  lines.push(`2. **Platte 1 – Lithophanie** in **weißem PLA** (Jade White), stehend: 0,12 mm Schichten, ${inner}, Wandgenerator Arachne, Naht hinten, ${pr.brim} mm Rand (Brim)${slow}. ` +
    'Stehend bestimmt die Schichthöhe die Bildauflösung, nicht die Düse.');
  platesOf(model).slice(1).forEach((pl, k) => lines.push(`${k + 3}. **Platte ${k + 2} – ${pl.name}** in ${p.holderColorName} (Bambu PLA Matte): 0,20 mm Schichten im Standard-Tempo, keine Stützen.`));
  lines.push('');
  lines.push('Bei langen Drucken den oberen Glasdeckel abnehmen (oder die Tür öffnen): Staut sich die Wärme im Gehäuse, kann PLA die Düse verstopfen.', '');
  lines.push('Rand nach dem Druck vorsichtig abziehen. Im Durchlicht prüfen: Ränder ohne Lichtspalt, keine Streifen.', '');
  if (p.holder !== 'keine') {
    lines.push('## Zusammenbau', '');
    if (p.shape === 'zylinder') {
      if (nLights) lines.push(`- ${tea} in die Mulde des Sockels setzen, einschalten.`);
      lines.push('- Zylinder in die Ringnut stellen' + (p.topRing ? ', Kopfring oben aufsetzen.' : '.'));
      if (nLights) lines.push('- Zum Ein- und Ausschalten den Zylinder abheben. Von unten lässt sich das Teelicht durch das Loch herausdrücken.');
    } else {
      lines.push('- Lithophanie mit der Steckkante in den Schlitz der Halterung stecken (Relief nach vorn).');
      if (nLights) lines.push(`- ${nLights === 1 ? 'Ein' : nLights} ${tea} in ${nLights === 1 ? 'die Mulde' : 'die Mulden'} hinter dem Bild setzen; von unten lässt sich jedes durch das Loch herausdrücken.`);
    }
    lines.push('');
  }
  lines.push('## Hinweise', '');
  for (const w of model.warnings) lines.push(`- ${w}`);
  lines.push('- **Nur LED-Teelichter – keine echten Kerzen.** PLA wird ab etwa 55–60 °C weich und ist brennbar. Ohne Leuchtmittel und Batterien verkaufen.');
  lines.push('- Das Foto stammt vom Kunden: Rechte am Bild bestätigen lassen, Foto und Dateien nach Abschluss des Auftrags löschen (Löschfrist).');
  lines.push('- Personalisierte Ware nach Kundenfoto ist in der Regel vom Widerrufsrecht ausgenommen (Wissensspeicher 03).');
  lines.push('');
  return lines.join('\n');
}
