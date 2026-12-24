// vorschau.js – 3D-Vorschau der Topografie für beide Fassungen: wie die der Stadtkarte, dazu Fels und Schnee SOFORT beim
// Schieben der Regler. Die Regler färben das gezeigte Gelände um (Farbfeld im Grafikprogramm der Karte), ohne neu zu rechnen;
// die Grenzen kommen aus denselben Regeln wie im Modell (core/zonen.js). In die Druckdatei gelangen sie erst mit dem
// nächsten Modell – die Oberflächen rechnen es vor dem Herunterladen bzw. Abschicken von selbst neu.
import * as THREE from 'three';
import { Preview } from '../../../stadtkarte/src/ui/preview.js';
import { bands, pickZones, mixedLayers } from '../core/zonen.js';
import { moveLine } from '../core/relief.js';

/** Grenzen in m, die mit den Einstellungen z (params.zones) gelten. L: Raster aus dem Rechenprozess (model.js, live). */
export function limitsOf(L, z) {
  const at = (key) => (!z[key] ? null : z[key + 'At'] != null ? z[key + 'At'] : moveLine(L.auto[key], L.lo, z.shift));
  let rock = at('rock'), snow = at('snow');
  if (rock != null && snow != null && snow < rock && z.rockAt == null && z.snowAt == null) snow = rock;
  return { rock, snow };
}

/**
 * Fels und Schnee zu den Einstellungen z, ohne Modell. Rückgabe: { limits (m), share (% der Landfläche), layers (Schichten mit
 * mehreren Geländefarben: je eine ein Farbwechsel), rock, snow (Masken und Felder) }
 */
export function zonesNow(L, z) {
  const limits = limitsOf(L, z), B = bands(z.blend, L.relief);
  const mm = (m) => (m == null ? null : Math.max(0, Math.round((L.z0 + (m - L.lo) * L.k) * 5) / 5));
  const M = pickZones({ F: L.F, Z: L.Z, g: L, land: L.land, show: L.show, z: { rock: mm(limits.rock), snow: mm(limits.snow) }, B, minN: L.minN, zTop: L.zTop });
  return { limits, share: M.share, layers: mixedLayers(M, L.Z, L.land, M.z, B), rock: M.rock, snow: M.snow };
}

export class TopoPreview extends Preview {
  constructor(canvas) {
    super(canvas);
    this.live = null;
    this.uni = {
      zTex: { value: null }, zBox: { value: new THREE.Vector4(0, 0, 1, 1) }, zOn: { value: 0 }, zMin: { value: 0 },
      cLand: { value: new THREE.Color() }, cRock: { value: new THREE.Color() }, cSnow: { value: new THREE.Color() },
    };
  }

  /** Neues Modell zeigen. keep: Blickrichtung behalten (nur die Farben oder das Relief haben sich geändert). */
  setData(data, keep = false) {
    const cam = keep && this.data ? [this.camera.position.clone(), this.controls.target.clone()] : null;
    this.liveOff();
    super.setData(data);
    if (!cam) return;
    this.camera.position.copy(cam[0]);
    this.controls.target.copy(cam[1]);
    this.controls.update();
    this._dirty = true;
  }

  _addMesh(m, off) {
    super._addMesh(m, off);
    if (!m.key || !/land|rock|snow/.test(m.key)) return;
    const mat = this.meshes[this.meshes.length - 1].material, uni = this.uni;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTopo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTopo = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTopo;\nuniform sampler2D zTex;\nuniform vec4 zBox;\nuniform float zOn;\nuniform float zMin;\nuniform vec3 cLand;\nuniform vec3 cRock;\nuniform vec3 cSnow;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (zOn > 0.5 && vTopo.z > zMin) {
    vec4 zq = texture2D(zTex, (vTopo.xy - zBox.xy) / zBox.zw);
    if (zq.b > 0.5) diffuseColor.rgb = zq.g > 0.5 ? cSnow : zq.r > 0.5 ? cRock : cLand;
  }`);
    };
    mat.customProgramCacheKey = () => 'topo-zonen';
  }

  /**
   * Farben sofort zeigen. L: Raster (live), Z: Ergebnis von zonesNow, colors: { land, rock, snow } als #RRGGBB.
   * Rot und Grün des Farbfelds sind die Abstände zur Grenze (±1 mm um 0,5), Blau: Land auf der Karte – so wird die Grenze
   * zwischen den Rasterpunkten genauso glatt wie im Modell.
   */
  showZones(L, Z, colors) {
    const { nx, ny, c } = L, N = nx * ny;
    let t = this.uni.zTex.value;
    if (!t || t.image.width !== nx || t.image.height !== ny) {
      if (t) t.dispose();
      t = new THREE.DataTexture(new Uint8Array(N * 4), nx, ny, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      this.uni.zTex.value = t;
    }
    const d = t.image.data, enc = (M, q) => (M ? Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * M.f[q] + (M.on[q] ? 0.6 : -0.6)))) : 0);
    for (let q = 0; q < N; q++) { d[q * 4] = enc(Z.rock, q); d[q * 4 + 1] = enc(Z.snow, q); d[q * 4 + 2] = L.show[q] ? 255 : 0; d[q * 4 + 3] = 255; }
    t.needsUpdate = true;
    this.uni.zBox.value.set(L.x0 - c / 2, L.y0 - c / 2, nx * c, ny * c);
    this.uni.zMin.value = L.z0 - 0.35; // Sockel und Rahmen darunter behalten ihre Farbe
    this.uni.cLand.value.set(colors.land); this.uni.cRock.value.set(colors.rock); this.uni.cSnow.value.set(colors.snow);
    this.uni.zOn.value = this.useColors ? 1 : 0;
    this.live = true;
    this._dirty = true;
  }

  liveOff() {
    this.live = null;
    this.uni.zOn.value = 0;
    this._dirty = true;
  }

  recolor(colors, useColors) {
    super.recolor(colors, useColors);
    this.uni.zOn.value = this.live && useColors ? 1 : 0;
  }
}

/**
 * Handy: Solange die Regler zu sehen sind, bleibt die 3D-Vorschau oben stehen – sonst sähe man nicht, was sie ändern. Ein
 * Abstand in der alten Höhe hält die Seite dabei ruhig. stage: Bühne, from/to: erstes und letztes Element der Regler,
 * active: gibt es ein Modell mit Sofortvorschau?, onDock: vor dem Andocken (richtige Ansicht zeigen).
 * Rückgabe: Funktion, die nach einer Änderung der Seite neu prüft.
 */
export function bindDock(stage, from, to, active, onDock = () => {}) {
  const main = stage.parentElement, SHARE = 0.34; // Höhe der angedockten Bühne wie .buehne.angedockt im Stil
  const check = () => {
    const was = stage.classList.contains('angedockt'), H = window.innerHeight;
    const full = was ? parseFloat(main.style.paddingTop) || 0 : stage.offsetHeight;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const shown = b.height > 0 && a.top < 0.72 * H && b.bottom > (SHARE + 0.02) * H;
    const on = active() && shown && getComputedStyle(main).display === 'block' && main.getBoundingClientRect().top + full < SHARE * H;
    if (on === was) return;
    if (on) onDock();
    main.style.paddingTop = on ? `${full}px` : '';
    stage.classList.toggle('angedockt', on);
  };
  window.addEventListener('scroll', check, { passive: true });
  window.addEventListener('resize', check);
  return check;
}
