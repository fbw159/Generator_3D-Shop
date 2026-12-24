// Anleitung je Auftrag (README.md im Auftragsordner)
import { HOLDERS, SHAPES, SLOWDOWN, lithoPrint, platesOf } from '../core/model.js';
import { CONTOURS } from '../core/shapes.js';

const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('de-DE');
const f2 = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function orderReadme(model, files, date = new Date()) {
  const p = model.p, info = model.info;
  const shapeName = p.shape === 'flach' ? `${SHAPES.flach}, ${CONTOURS[p.contour]}` : SHAPES[p.shape];
  const nLights = model.lights.length, column = p.stand === 'saeule' && p.shape !== 'zylinder';
  const wantsLight = ['leuchtsockel', 'bogenfuss_licht', 'lampensockel'].includes(p.holder);
  let holder = HOLDERS[p.shape][p.holder];
  if (wantsLight && !nLights) holder += ' – ohne Teelicht-Mulde (zu eng, siehe Hinweise)';
  else if (nLights > 1) holder += ` (${nLights} ${column ? 'Säulen' : 'Mulden'})`;
  const tea = `LED-Teelicht${nLights > 1 ? 'er' : ''} (bis Ø ${f1(p.lightD - 1)} mm)`;
  const s = info.size;
  const lines = [];
  lines.push(`# ${p.name}`, '');
  lines.push(`Lithophanie, erzeugt am ${date.toLocaleDateString('de-DE')} mit dem Lithophanie-Generator.`, '');
  lines.push('| | |', '|---|---|');
  lines.push(`| Form | ${shapeName} |`);
  if (p.shape === 'zylinder') lines.push(`| Lampe | Ø ${f1(info.outerDiameter)} mm außen, ${f1(s[2])} mm hoch${p.repeats > 1 ? `, Foto ${p.repeats}× ringsum` : ''} |`);
  else if (p.shape === 'bogen') lines.push(`| Bogen | ${f1(p.width)} mm abgewickelt, ${p.angle}° gebogen, ${f1(info.chord)} mm breit, ${f1(s[2])} mm hoch |`);
  else lines.push(`| Maße | ${f1(s[0])} × ${f1(s[2])} mm, ${f1(p.frameT)} mm stark |`);
  lines.push(`| Bildfläche | ${f1(info.imageMM[0] / (p.shape === 'zylinder' ? p.repeats : 1))} × ${f1(info.imageMM[1])} mm |`);
  lines.push(`| Dicke | ${f1(p.tMin)} mm (hell) bis ${f1(p.tMax)} mm (dunkel), im Mittel ${f2(info.thick.mean)} mm, Rahmen ${f1(p.frameW)} mm breit |`);
  lines.push(`| Halterung | ${holder}${model.parts.some(q => q.key === 'ring') ? ' + Kopfring' : model.parts.some(q => q.key === 'deckel') ? ' + weißer Deckel' : ''} |`);
  if (info.frame) lines.push(`| Rahmen | außen ${info.frame.outer.map(f1).join(' × ')} mm, für ${info.frame.boards} Leuchtplatten (Bambu „Lithophane LED Backlight Board Kit“, ${info.frame.kit}) |`);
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
  platesOf(model).slice(1).forEach((pl, k) => {
    const white = pl.objects[0].parts[0].filament === 1;
    lines.push(`${k + 3}. **Platte ${k + 2} – ${pl.name}** in ${white ? 'demselben weißen PLA wie die Lithophanie' : `${p.holderColorName} (Bambu PLA Matte)`}: 0,20 mm Schichten im Standard-Tempo, keine Stützen.`);
  });
  lines.push('');
  lines.push('Bei langen Drucken den oberen Glasdeckel abnehmen (oder die Tür öffnen): Staut sich die Wärme im Gehäuse, kann PLA die Düse verstopfen.', '');
  lines.push('Rand nach dem Druck vorsichtig abziehen. Im Durchlicht prüfen: Ränder ohne Lichtspalt, keine Streifen.', '');
  if (p.holder !== 'keine') {
    lines.push('## Zusammenbau', '');
    if (info.frame) {
      lines.push('1. Vorderrahmen mit der Vorderseite nach unten auf ein Tuch legen und die Lithophanie hineinlegen, das Relief zeigt nach unten zur Blende.');
      lines.push('2. Weißen Lichtkasten daraufsetzen, die Seite ohne Auflagen nach unten.');
      lines.push(`3. ${info.frame.boards} Leuchtplatten mit den LEDs nach unten auf die Auflagen im Lichtkasten legen, untereinander und mit dem Kabel verbinden. Einmal kurz einschalten: Leuchten alle?`);
      lines.push('4. Kabel in die offene Aussparung am Rand der Rückwand legen (hoch: unten, quer: an der Seite, die unten liegt) und die Rückwand eindrücken, bis sie an allen vier Seiten einrastet.');
      lines.push(p.rahmenFuss ? '5. Rahmen in die Rinne des Fußes stellen. Zum Aufhängen den Fuß weglassen: Schraube bis 4 mm, Kopf bis 8,5 mm, zwischen Kopf und Wand 5 bis 6 mm Abstand lassen.' : '5. Aufhängen: Schraube bis 4 mm, Kopf bis 8,5 mm, zwischen Kopf und Wand 5 bis 6 mm Abstand lassen.');
      lines.push('', 'Zum Öffnen die Rückwand an der Kabelaussparung anheben.');
    } else if (p.shape === 'zylinder') {
      if (nLights) lines.push(`- ${tea} in die Mulde des Sockels setzen, einschalten.`);
      lines.push('- Zylinder in die Ringnut stellen' + (!p.topRing ? '.' : p.lid ? ', Deckel oben auflegen. Er wirft das Licht zurück, ohne ihn wird es oben dunkler.' : ', Kopfring oben aufsetzen.'));
      if (nLights) lines.push(`- Zum Ein- und Ausschalten den Zylinder abheben${p.topRing && p.lid ? ' und dabei am Bild anfassen, der Deckel liegt nur lose auf' : ''}. Von unten lässt sich das Teelicht durch das Loch herausdrücken.`);
    } else {
      lines.push('- Lithophanie mit der Steckkante in den Schlitz der Halterung stecken (Relief nach vorn).');
      if (nLights && column) lines.push(`- ${nLights === 1 ? 'Ein' : nLights} ${tea} in ${nLights === 1 ? 'die Schale' : 'die Schalen'} auf der Säule setzen. Die Schale ist zum Bild geneigt, damit das ganze Bild Licht bekommt. Zum Ein- und Ausschalten das Teelicht am Gehäuse greifen und herausheben.`);
      else if (nLights) lines.push(`- ${nLights === 1 ? 'Ein' : nLights} ${tea} in ${nLights === 1 ? 'die Mulde' : 'die Mulden'} hinter dem Bild setzen; von unten lässt sich jedes durch das Loch herausdrücken.`);
    }
    lines.push('');
  }
  lines.push('## Hinweise', '');
  for (const w of model.warnings) lines.push(`- ${w}`);
  if (info.frame) lines.push('- **Wärme:** Leuchtplatten dieser Art können bis etwa 70 °C warm werden, PLA wird ab 55–60 °C weich. Schlitze und Aussparungen hinten frei lassen, nicht in ein enges Regalfach stellen. Beim ersten Gerät nach einer Stunde prüfen, ob die Auflagen im Lichtkasten warm und weich werden.', '- Verkauft wird der Rahmen ohne Leuchtplatten, Kabel und Netzteil.');
  else lines.push('- **Nur LED-Teelichter – keine echten Kerzen.** PLA wird ab etwa 55–60 °C weich und ist brennbar. Ohne Leuchtmittel und Batterien verkaufen.'
    + (info.ledMark ? ' In der Halterung steht vertieft „NUR LED“.' : p.holder !== 'keine' ? ' In dieser Halterung steht kein Hinweis: „NUR LED“ als festen Aufkleber anbringen.' : ''));
  lines.push('- Das Foto stammt vom Kunden: Rechte am Bild bestätigen lassen, Foto und Dateien nach Abschluss des Auftrags löschen (Löschfrist).');
  lines.push('- Personalisierte Ware nach Kundenfoto ist in der Regel vom Widerrufsrecht ausgenommen (Wissensspeicher 03).');
  lines.push('');
  return lines.join('\n');
}
