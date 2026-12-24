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

/** Zeilen „Drucken“ für LIESMICH.txt, wenn die Strecke zum Einschieben dabei ist (einlage.js). */
export function insertLines(meta, report) {
  if (!meta.insert) return [];
  const pl = (report.plates || []).find((q) => q.name === 'Strecke');
  return [
    `Rot wird nur für Platte ${pl ? pl.index : 2} (Strecke) gebraucht: erst dafür einlegen. Einen Rand (Brim) nach dem Druck sauber abziehen.`,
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
  if (meta.gpx) out.push(`Strecke: ${de(meta.gpx.distKm)} km${meta.gpx.up != null ? `, ${fmtInt(meta.gpx.up)} m bergauf` : ''}${meta.insert ? ', als eigenes Teil zum Einschieben' : ''}.`);
  if (meta.stand === 'feet') out.push(`Standfüße: Nut ${de(meta.feet.slotW)} mm breit für den ${de(meta.heights.frame)} mm dicken Rahmen – links und rechts neben den unteren Text stellen.`);
  if (meta.keyholes) out.push('Zum Aufhängen: zwei Schlüssellöcher auf der Rückseite (Schraubenkopf bis 8 mm).');
  return out;
}
