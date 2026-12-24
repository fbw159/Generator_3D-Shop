// felder.js – mehrere Karten nebeneinander (seit 24.12.2026, Wunsch Lennart): Sechsecke liegen wie Bienenwaben, Quadrate und
// Rechtecke wie Fliesen. Alle Felder zusammen sind EINE Karte: eine Projektion (Mitte des ersten Feldes), ein Maßstab, eine
// Überhöhung, dieselben Grenzen für Fels und Schnee. Erst beim Bauen (model.js) wird sie an den Fugen in Karten zerlegt.
// Ohne Geometriekern – Kartenansicht, Datenabruf und Rechenprozess nutzen dasselbe.
//
// Ein Feld ist ein Paar [i, j], das erste [0, 0]. Sechseck (Spitzen links und rechts): i zählt die Spalten, j die Reihen,
// jede Spalte liegt eine halbe Höhe höher als die links daneben. Viereck: i nach rechts, j nach oben.

export const MAX_FIELDS = 7; // eine Wabe und ihre sechs Nachbarn
export const LETTERS = 'ABCDEFGHIJKL';

/** Lassen sich Karten dieser Form lückenlos aneinanderlegen? */
export const tileable = (shape) => shape === 'hex' || shape === 'square' || shape === 'rect';

/** Kanten eines Feldes: { a: Richtung nach außen (Grad), di, dj: Nachbar dort } */
export const EDGES = {
  hex: [{ a: 30, di: 1, dj: 0 }, { a: 90, di: 0, dj: 1 }, { a: 150, di: -1, dj: 1 }, { a: 210, di: -1, dj: 0 }, { a: 270, di: 0, dj: -1 }, { a: 330, di: 1, dj: -1 }],
  rect: [{ a: 0, di: 1, dj: 0 }, { a: 90, di: 0, dj: 1 }, { a: 180, di: -1, dj: 0 }, { a: 270, di: 0, dj: -1 }],
};
export const edgesOf = (shape) => (shape === 'hex' ? EDGES.hex : EDGES.rect);

/** Mitte eines Feldes (mm) neben dem ersten. w, h: Außenmaße einer Karte. */
export const fieldPos = (shape, w, h, [i, j]) => (shape === 'hex' ? [0.75 * w * i, h * (j + i / 2)] : [w * i, h * j]);

const key = ([i, j]) => `${i},${j}`;

/** Liste der Felder prüfen: ganze Zahlen, jedes nur einmal, das erste [0, 0], alle hängen zusammen, höchstens MAX_FIELDS. */
export function cleanFields(shape, list) {
  if (!tileable(shape) || !Array.isArray(list)) return [];
  const want = new Map();
  for (const f of list) if (Array.isArray(f) && f.length === 2 && f.every((v) => Number.isInteger(+v))) want.set(key([+f[0], +f[1]]), [+f[0], +f[1]]);
  want.delete('0,0');
  const out = [[0, 0]];
  // vom ersten Feld aus: nur, was an einer Kante anliegt (in der Reihenfolge der Liste)
  for (let grown = true; grown && out.length < MAX_FIELDS;) {
    grown = false;
    for (const [k, f] of want) {
      if (out.length >= MAX_FIELDS) break;
      if (!edgesOf(shape).some((e) => out.some((o) => o[0] === f[0] + e.di && o[1] === f[1] + e.dj))) continue;
      out.push(f); want.delete(k); grown = true;
    }
  }
  return out.length > 1 ? out : [];
}

/** Freie Plätze, an die sich eine weitere Karte anlegen lässt. fields: Liste (leer: nur das erste Feld). */
export function freeSpots(shape, fields) {
  if (!tileable(shape)) return [];
  const list = fields.length ? fields : [[0, 0]], have = new Set(list.map(key)), out = new Map();
  if (list.length >= MAX_FIELDS) return [];
  for (const [i, j] of list) for (const e of edgesOf(shape)) { const f = [i + e.di, j + e.dj]; if (!have.has(key(f))) out.set(key(f), f); }
  return [...out.values()];
}

/** Feld wegnehmen. Rückgabe: { list, moved: [i, j] des Feldes, das jetzt das erste ist } – ohne Felder, die dann lose wären. */
export function dropField(shape, fields, gone) {
  const rest = fields.filter((f) => key(f) !== key(gone));
  if (!rest.length) return { list: [], moved: [0, 0] };
  const [a, b] = rest.some((f) => key(f) === '0,0') ? [0, 0] : rest[0];
  return { list: cleanFields(shape, rest.map(([i, j]) => [i - a, j - b])), moved: [a, b] };
}

/**
 * Felder mit Lage und Buchstaben (von oben nach unten, je Reihe von links nach rechts). Eine einzelne Karte: ein Feld ohne
 * Buchstaben. Rückgabe: [{ at, x, y (mm, Mitte), id, near: [{ a, k }] }] – near: Kanten, an denen das Feld k (Platz in der
 * Rückgabe) anliegt, a: Richtung in Grad.
 */
export function layoutFields(shape, w, h, fields) {
  const list = (fields.length ? fields : [[0, 0]]).map((at) => { const [x, y] = fieldPos(shape, w, h, at); return { at, x, y, id: '', near: [] }; });
  if (list.length > 1) list.slice().sort((p, q) => q.y - p.y || p.x - q.x).forEach((f, i) => { f.id = LETTERS[i]; });
  list.sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  for (const f of list) for (const e of edgesOf(shape)) {
    const k = list.findIndex((o) => o.at[0] === f.at[0] + e.di && o.at[1] === f.at[1] + e.dj);
    if (k >= 0) f.near.push({ a: e.a, k });
  }
  return list;
}

/** Kasten um alle Felder (mm): [x0, y0, x1, y1] */
export function fieldsBox(list, w, h) {
  const xs = list.map((f) => f.x), ys = list.map((f) => f.y);
  return [Math.min(...xs) - w / 2, Math.min(...ys) - h / 2, Math.max(...xs) + w / 2, Math.max(...ys) + h / 2];
}

/** Gemeinsame Kanten: [{ i, k (Felder), x, y (Kantenmitte), a (Richtung von i nach k, Grad), len (Länge der Kante) }] */
export function seams(shape, w, h, list) {
  const out = [];
  list.forEach((f, i) => {
    for (const { a, k } of f.near) if (k > i) {
      const o = list[k], len = shape === 'hex' ? w / 2 : a % 180 ? w : h;
      out.push({ i, k, x: (f.x + o.x) / 2, y: (f.y + o.y) / 2, a, len });
    }
  });
  return out;
}
