// Gemeinsame Test-Hilfen (Node): Geometriekern starten, Schriften laden.
// Pfade relativ zu dieser Datei, damit die Tests aus jedem Ordner heraus laufen.
// Der Stadtkarten-Rechenkern nutzt manifold-3d 3.5.5 (Paketname manifold-3d-stadt).
import Module from 'manifold-3d-stadt';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initGeo } from '../src/core/geo.js';
import { registerFont } from '../src/core/text.js';

export const TESTS = path.dirname(fileURLToPath(import.meta.url));
export const STADT = path.join(TESTS, '..');
export const NODE_MODULES = path.join(STADT, '..', 'node_modules');

export async function setup() {
  const wasm = fs.readFileSync(path.join(NODE_MODULES, 'manifold-3d-stadt', 'manifold.wasm'));
  await initGeo(Module, wasm);
  const kern = JSON.parse(fs.readFileSync(path.join(STADT, 'src/fonts/kern.json'), 'utf8'));
  for (const f of JSON.parse(fs.readFileSync(path.join(STADT, 'src/fonts/fonts.json'), 'utf8'))) {
    const b = fs.readFileSync(path.join(STADT, `src/fonts/${f.id}.ttf`));
    registerFont(f.id, f.label, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), kern[f.id]);
  }
}
