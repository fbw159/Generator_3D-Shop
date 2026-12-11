// Testbündel ldt.mjs neu bauen (echte Daten im Browser prüfen): node stadtkarte/tests/browser/build_ldt.mjs
import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
await esbuild.build({
  entryPoints: [path.join(here, 'ldt_entry.js')],
  bundle: true, format: 'esm', minify: true, outfile: path.join(here, 'ldt.mjs'),
  loader: { '.wasm': 'base64' },
  plugins: [{
    name: 'draco-text',
    setup(b) {
      b.onLoad({ filter: /draco_wasm_wrapper\.js$/ }, async (a) => ({ contents: (await import('node:fs')).readFileSync(a.path, 'utf8'), loader: 'text' }));
    },
  }],
  logLevel: 'warning',
});
console.log('ldt.mjs gebaut');
