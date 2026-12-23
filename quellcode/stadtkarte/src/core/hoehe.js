// hoehe.js – wie hoch ein Gebäude im Modell wird (seit 3.3, Wahrzeichen und Kirchen neu seit 3.7).
//
// Bis 3.2 war für alles bei layers.bldMax (14 mm) Schluss: Was höher geworden wäre, wurde im Ganzen auf 14 mm
// gestaucht. Auf einer 1,5 km breiten Karte mit 21 cm trifft das alles über 58 m – Dom, Rathausturm und
// Hochhaus waren gleich hoch. Seit 3.7 (Entscheidung von Finn, 23.12.2026) gilt:
//   Wahrzeichen und Kirchen  bis 10 mm im Maßstab, darüber läuft die Höhe sanft auf 20 mm zu (bldMax + LANDMARK) und
//                            bleibt immer darunter. Der höhere Turm bleibt so in jedem Maßstab der höhere.
//   alles andere             bis 14 mm im Maßstab, darüber nur noch ein Viertel, höchstens 18 mm (bldMax + SOFT)
// Von 3.3 bis 3.6 ging es für Wahrzeichen maßstäblich bis 25 mm. Weil alle Gebäude doppelt so hoch sind wie im Maßstab
// (bldScale), war ein Kirchturm damit doppelt so schlank wie in Wirklichkeit: Die Petrikirche in Rostock wurde 23,9 mm
// hoch bei 1,3 mm Dicke und sah aus wie ein Schornstein.
// Platte, Gelände und Wahrzeichen sind zusammen höchstens gut 29 mm hoch, die Karte passt in ein flaches Päckchen.
//
// Gestaucht wird bei Wahrzeichen und Kirchen vor allem der Turm (profile): Würde das ganze Bauwerk gleichmäßig
// niedriger, versänke das Kirchenschiff auf nahen Ausschnitten zwischen den Häusern (Petrikirche bei 1 km: Schiff 5,7 mm,
// Häuser daneben 5 bis 7 mm). Folgte jede Höhe für sich der Kurve, bliebe vom Turmhelm zu wenig. Deshalb die Mitte aus
// beidem. Alle anderen Häuser werden im Ganzen gestaucht, ihre Proportionen bleiben.
// Ohne die Wahrzeichen (landmarks.enabled aus: Aufträge bis 3.2 oder intern abgeschaltet) gilt die alte Regel bis 14 mm.

export const SOFT = 4; // mm über bldMax für gewöhnliche hohe Häuser
export const LANDMARK = 6; // mm über bldMax für Wahrzeichen und Kirchen
const KNEE = 4; // mm unter bldMax: ab hier werden sie gestaucht
const BEND = 0.7; // Steigung der Kurve gleich darüber (1 = ohne Knick, kleiner = früher flach)
const EVEN = 0.5; // so viel davon trägt das ganze Bauwerk gleichmäßig, den Rest vor allem der Turm

/**
 * Höhenregel für eine Karte. Lr: Einstellungen „layers“ (bldMax), on: Wahrzeichen an.
 * Rückgabe: { on, cap (bis hier sind Häuser maßstäblich und dürfen kleine Wahrzeichen wachsen), knee (bis hier sind
 *   Wahrzeichen maßstäblich), max (höchstens, Wahrzeichen), of(mm, landmark), profile(top, vz) }.
 * of() bekommt die Höhe, die das Gebäude im Maßstab hätte, und gibt die Höhe im Modell zurück.
 * profile() verteilt die Stauchung eines Wahrzeichens, das top m hoch ist (vz: mm je m im Maßstab). Rückgabe: Zahl
 *   (mm je m, nichts zu stauchen) oder Funktion (Höhe über dem Boden in m -> mm). toMM() macht aus beidem eine Funktion.
 */
export function heightRule(Lr, on) {
  const cap = Lr.bldMax;
  if (!on) return { on: false, cap, knee: cap, max: cap, of: (mm) => Math.min(cap, mm), profile: (top, vz) => Math.min(cap, top * vz) / top };
  const knee = Math.max(0.7 * cap, cap - KNEE), max = cap + LANDMARK, room = max - knee;
  const curve = (mm) => (mm <= knee ? mm : knee + room * (1 - Math.exp((-BEND * (mm - knee)) / room)));
  return {
    on: true, cap, knee, max,
    of: (mm, landmark) => (landmark ? curve(mm) : mm <= cap ? mm : Math.min(cap + SOFT, cap + (mm - cap) / 4)),
    profile: (top, vz) => {
      if (top * vz <= knee) return vz;
      const k = curve(top * vz) / top;
      return (z) => EVEN * z * k + (1 - EVEN) * curve(z * vz);
    },
  };
}

/** Höhenmaßstab (Zahl oder Funktion aus profile) als Funktion: Höhe über dem Boden in m -> mm. */
export const toMM = (up) => (typeof up === 'function' ? up : (z) => z * up);

/** Umkehrung von profile: In welcher Höhe (m) eines top m hohen Bauwerks liegt mm im Modell? */
export function toM(up, mm, top) {
  if (typeof up !== 'function') return mm / up;
  let lo = 0, hi = top;
  while (up(hi) < mm && hi < top * 8) hi *= 2;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (up(m) < mm) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Höhenmaßstab (mm je m) für ein Gebäude, das top m hoch ist: vz, solange die Regel es zulässt, sonst gestaucht. */
export function heightScale(rule, top, vz, landmark) {
  const mm = top * vz, to = rule.of(mm, landmark);
  return to < mm ? to / top : vz;
}
