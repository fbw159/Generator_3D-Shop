// texte.js – Angaben zum erzeugten Modell als Text, für beide Oberflächen, LIESMICH.txt und den Prüfbericht.
// Ohne Geometriekern. meta: Ergebnis von buildModel (meta), params: Einstellungen des erzeugten Modells.
import { fmtInt, fmtSpan, fmtFactor, fmtHeights, fmtKm } from './proj.js';

const de = (v, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ',');

/** „Relief 13,5 mm hoch, Höhen 1,3-fach überhöht“ */
export function reliefText(meta) {
  return `Relief ${de(meta.reliefMM)} mm hoch, ${fmtHeights(meta.exaggeration)}`;
}

/** Was die Automatik getan hat – ein Satz für die interne Fassung. */
export function reliefWhy(meta) {
  const r = meta.relief || {};
  if (r.fixed) return 'Feste Überhöhung (Automatik aus).';
  const adj = r.adjust ? ` Regler ${r.adjust > 0 ? '+' : '−'}${Math.abs(r.adjust)} %.` : '';
  const span = fmtSpan(meta.lo, meta.hi);
  if (r.rule === 'flach') return `Gelände eben (${span}).${adj}`;
  if (r.rule === 'real') return `Automatik: Gelände ${span}, maßstabsgetreu ergibt das schon ${de(r.real)} mm – keine Überhöhung nötig.${adj}`;
  if (r.rule === 'gestaucht') return `Automatik: Gelände ${span}, maßstabsgetreu wären es ${de(r.real)} mm – etwas gestaucht, damit das Modell nicht zu hoch wird.${adj}`;
  const lim = r.limit === 'steil' ? ' Begrenzt, damit die Berge nicht zu Nadeln werden.' : r.limit === 'rauschen' ? ` Begrenzt, weil das Gelände fast eben ist (sonst würden ${r.flat > 0.05 ? 'Dämme und Böschungen' : 'Wald und Häuser'} zu Hügeln).` : '';
  return `Automatik: Gelände ${span}, maßstabsgetreu wären es nur ${de(r.real)} mm – auf ${fmtFactor(r.auto)} überhöht.${lim}${adj}`;
}

/** „Fels ab 2.140 m, Schnee ab 2.790 m“ oder warum es keine Höhenfarben gibt. */
export function zoneText(meta, params) {
  const z = meta.zones || {};
  const out = [];
  if (z.rock) out.push(`Fels ab ${fmtInt(Math.round(z.rock.m / 10) * 10)} m`);
  if (z.snow) out.push(`Schnee ab ${fmtInt(Math.round(z.snow.m / 10) * 10)} m`);
  if (out.length) return out.join(', ');
  const want = params && params.zones && (params.zones.rock || params.zones.snow);
  if (!want) return 'Höhenfarben aus';
  const c = z.clim;
  return c ? `alles grün – Fels gäbe es hier ab etwa ${fmtInt(Math.round(c.rock / 100) * 100)} m, Schnee ab etwa ${fmtInt(Math.round(c.snow / 100) * 100)} m (höchster Punkt ${fmtInt(meta.hi)} m)` : 'alles grün';
}

/** Platten mit einer Karte darauf im Prüfbericht: bei mehreren Karten nebeneinander eine je Karte. */
export const mapPlates = (report) => ((report && report.plates) || []).filter((q) => /^Topografie/.test(q.name));
/** Farbwechsel aller Karten zusammen */
export const mapSwaps = (report) => mapPlates(report).reduce((n, q) => n + q.swaps, 0);

const cmOf = (mm) => de(mm / 10, 1);
/** „3 Karten (A, B, C), zusammen 35 × 26 cm“ */
export function fieldsText(meta) {
  const F = meta.fields;
  return F ? `${F.list.length} Karten (${F.list.map((t) => t.id).join(', ')}), zusammen ${cmOf(F.w)} × ${cmOf(F.h)} cm` : '';
}

/** Wo die Schrauben sitzen, vom ersten Aufhänger aus, von vorn gesehen: „C 150 mm rechts und 87 mm höher“ */
export function screwText(meta) {
  const [a, ...rest] = meta.hangers || [];
  if (!rest.length) return '';
  const at = (q) => {
    const x = Math.round(q.x - a.x), y = Math.round(q.y - a.y);
    return `${q.id} ${[x && `${Math.abs(x)} mm ${x > 0 ? 'rechts' : 'links'}`, y && `${Math.abs(y)} mm ${y > 0 ? 'höher' : 'tiefer'}`].filter(Boolean).join(' und ')}`;
  };
  return `Schrauben, von vorn gesehen und von ${a.id} aus gemessen: ${rest.map(at).join(', ')}.`;
}

/** Zeilen „Drucken“ für LIESMICH.txt: Klammern und Aufhänger (klammer.js) und wie man die Karten zusammensetzt. */
export function smallLines(meta, report) {
  const n = (meta.hangers || []).length, out = [];
  if (meta.clips || n) {
    const pl = (report.plates || []).find((q) => /Klammern|Aufhänger/.test(q.name));
    out.push(`Jadeweiß (PLA Basic) wird nur für Platte ${pl ? pl.index : ''} (${pl ? pl.name : 'Klammern'}) gebraucht: erst dafür einlegen. Es geht auch jedes andere PLA Basic, aber kein Matte (zu spröde zum Einklicken).`);
  }
  if (meta.fields) out.push(`Karten mit dem Relief nach unten auf eine weiche Decke legen, so wie es der Lageplan auf der Rückseite zeigt, und zusammenschieben.${meta.clips ? ' Die Klammern über den Fugen in die Taschen drücken, bis sie einklicken.' : ''}`);
  if (n) out.push(`Aufhänger in die Tasche${n > 1 ? 'n' : ''} auf der Rückseite drücken, bis ${n > 1 ? 'sie einklicken' : 'er einklickt'} („OBEN“ zeigt zum oberen Rand). Senkkopfschraube (Kopf bis 8 mm) oder flachen Nagel knapp 4 mm vorstehen lassen.`);
  if (n > 1) out.push(screwText(meta));
  return out;
}

/** Zeilen „Drucken“ für LIESMICH.txt, wenn die Strecke zum Einschieben dabei ist (einlage.js). */
export function insertLines(meta, report) {
  if (!meta.insert) return [];
  const pls = (report.plates || []).filter((q) => /^Strecke/.test(q.name));
  return [
    `Rot wird nur für Platte ${pls.length ? pls.map((q) => q.index).join(', ') : 2} (Strecke) gebraucht: erst dafür einlegen. Einen Rand (Brim) nach dem Druck sauber abziehen.`,
    `Strecke von oben in die Nut drücken, am besten vom runden Start aus${meta.insert.pieces > 1 ? ` (${meta.insert.pieces} Stücke)` : ''}. ${meta.insert.noses ? 'Sie klemmt ohne Kleber; sitzt sie locker, mit zwei bis drei Punkten Sekundenkleber sichern.' : 'Mit ein paar Punkten Sekundenkleber sichern.'}`,
  ];
}

/** Zeilen für LIESMICH.txt: was es ist. */
export function modelLines(meta, params) {
  const out = [
    `Mitte: ${params.center.lat.toFixed(5)}, ${params.center.lon.toFixed(5)} · Breite ${fmtKm(meta.groundW)} · Maßstab 1:${fmtInt(meta.ratio)}`,
    `${reliefText(meta)} (Gelände ${fmtSpan(meta.lo, meta.hi)}).`,
    `Höhenfarben: ${zoneText(meta, params)}.`,
  ];
  if (meta.fields) out.splice(1, 0, `${fieldsText(meta)}, in der Natur ${fmtKm(meta.fields.groundW)} × ${fmtKm(meta.fields.groundH)}.${meta.clips ? ` Hinten mit ${meta.clips} Klammern verbunden.` : ''}`);
  if (meta.gpx) out.push(`Strecke: ${de(meta.gpx.distKm)} km${meta.gpx.up != null ? `, ${fmtInt(meta.gpx.up)} m bergauf` : ''}${meta.insert ? ', als eigenes Teil zum Einschieben' : ''}.`);
  if (meta.stand === 'feet') out.push(`Standfüße: Nut ${de(meta.feet.slotW)} mm breit für den ${de(meta.heights.frame)} mm dicken Rahmen – links und rechts neben den unteren Text stellen.`);
  if (meta.keyholes) out.push('Zum Aufhängen: zwei Schlüssellöcher auf der Rückseite (Schraubenkopf bis 8 mm).');
  if ((meta.hangers || []).length) out.push(`Ohne Rahmen, zum Aufhängen: ${meta.hangers.length > 1 ? `${meta.hangers.length} Aufhänger` : 'Aufhänger'} zum Einklicken auf der Rückseite (Senkkopfschraube mit Kopf bis 8 mm).`);
  return out;
}
