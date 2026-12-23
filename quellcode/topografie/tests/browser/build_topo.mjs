// Testbündel topo.mjs neu bauen (echte Daten im Browser prüfen): node topografie/tests/browser/build_topo.mjs [ziel]
import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outfile = path.resolve(process.argv[2] || path.join(here, 'topo.mjs'));
await esbuild.build({ entryPoints: [path.join(here, 'topo_entry.js')], bundle: true, format: 'esm', minify: true, outfile, logLevel: 'warning' });
console.log(`${path.basename(outfile)} gebaut`);
