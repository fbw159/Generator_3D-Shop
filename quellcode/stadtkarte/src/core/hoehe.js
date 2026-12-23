// hoehe.js – wie hoch ein Gebäude im Modell wird (seit 3.3).
//
// Bis 3.2 war für alles bei layers.bldMax (14 mm) Schluss: Was höher geworden wäre, wurde im Ganzen auf 14 mm
// gestaucht. Auf einer 1,5 km breiten Karte mit 21 cm trifft das alles über 58 m – Dom, Rathausturm und
// Hochhaus waren gleich hoch. Seit 3.3 (Entscheidung vom 22.12.2026) gilt:
//   Wahrzeichen und Kirchen  so hoch, wie sie im Maßstab wären, höchstens 25 mm (bldMax + LANDMARK)
//   alles andere             bis 14 mm im Maßstab, darüber nur noch ein Viertel, höchstens 18 mm (bldMax + SOFT)
// 25 mm, weil Platte, Gelände und Wahrzeichen dann zusammen höchstens gut 34 mm hoch sind und die Karte weiter in ein
// flaches Päckchen passt. Gestaucht wird immer das ganze Gebäude, seine Proportionen bleiben.
// Ohne die Wahrzeichen (landmarks.enabled aus: Aufträge bis 3.2 oder intern abgeschaltet) gilt die alte Regel.

export const SOFT = 4; // mm über bldMax für gewöhnliche hohe Häuser
export const LANDMARK = 11; // mm über bldMax für Wahrzeichen und Kirchen

/**
 * Höhenregel für eine Karte. Lr: Einstellungen „layers“ (bldMax), on: Wahrzeichen an.
 * Rückgabe: { on, cap (bis hier maßstäblich), max (höchstens, Wahrzeichen), of(mm, landmark) }.
 * of() bekommt die Höhe, die das Gebäude im Maßstab hätte, und gibt die Höhe im Modell zurück.
 */
export function heightRule(Lr, on) {
  const cap = Lr.bldMax;
  if (!on) return { on: false, cap, max: cap, of: (mm) => Math.min(cap, mm) };
  return {
    on: true, cap, max: cap + LANDMARK,
    of: (mm, landmark) => (mm <= cap ? mm : landmark ? Math.min(cap + LANDMARK, mm) : Math.min(cap + SOFT, cap + (mm - cap) / 4)),
  };
}

/** Höhenmaßstab (mm je m) für ein Gebäude, das top m hoch ist: vz, solange die Regel es zulässt, sonst gestaucht. */
export function heightScale(rule, top, vz, landmark) {
  const mm = top * vz, to = rule.of(mm, landmark);
  return to < mm ? to / top : vz;
}
