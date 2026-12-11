// decoders.js – Dekoder für komprimierte 3D-Kacheln, erst bei Bedarf geladen.
//   meshopt (3D BAG, Niederlande): kleiner WASM-Dekoder aus three.js
//   Draco (swisstopo, Schweiz): Google-Draco-Dekoder (WASM), in der HTML-Datei eingebettet
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let draco = null;
let dracoSrc = null; // { js: Quelltext des Wrappers, wasm: Uint8Array }

/** Quelle des Draco-Dekoders festlegen (Oberfläche: aus eingebetteten Skript-Blöcken). */
export function setDracoSource(src) {
  dracoSrc = src;
}

export async function loadDecoder(kind) {
  if (kind === 'meshopt') {
    await MeshoptDecoder.ready;
    return MeshoptDecoder;
  }
  if (kind === 'draco') {
    if (draco) return draco;
    if (!dracoSrc) throw new Error('Draco-Dekoder nicht eingebettet');
    // eslint-disable-next-line no-new-func
    const factory = new Function(`${dracoSrc.js}\nreturn DracoDecoderModule;`)();
    const mod = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Draco-Dekoder startet nicht')), 20000);
      // Das Modul ist „thenable“: in ein Objekt verpacken, damit Promise es nicht auspackt
      factory({ wasmBinary: dracoSrc.wasm, onModuleLoaded: (m) => { clearTimeout(t); resolve({ m }); } });
    });
    draco = mod.m;
    return draco;
  }
  throw new Error('unbekannter Dekoder ' + kind);
}
