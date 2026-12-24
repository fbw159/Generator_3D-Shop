// 3D-Vorschau mit three.js: Zusammenbau oder Druckplatten, Licht an (Durchlicht) / aus (Relief)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { transmissionImage, lidGlow } from './transmission.js';
import { bbox } from '../core/meshutil.js';
import { platesOf } from '../core/model.js';
import { TEALIGHT } from '../core/light.js';

const BED = 256;
const STAGE_OFF = 0xd9dce2, STAGE_ON = 0x0b0f18;
const PLA_WHITE = 0xf2f2ee;

function geometryOf(mesh, withUv = true) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.pos, 3));
  if (withUv && mesh.uv) g.setAttribute('uv', new THREE.BufferAttribute(mesh.uv, 2));
  g.setIndex(new THREE.BufferAttribute(mesh.idx, 1));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function matrixOf(a) { const m = new THREE.Matrix4(); m.fromArray(a); return m; }

export class Viewer {
  constructor(el) {
    this.el = el;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    el.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(STAGE_OFF);
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 8000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-120, -380, 160);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => this.request());

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9196a0, 1.5);
    this.hemi.position.set(0, 0, 1);
    this.key = new THREE.DirectionalLight(0xffffff, 1.9);
    this.key.position.set(-0.5, -1.0, 1.1);
    this.rake = new THREE.DirectionalLight(0xfff6ea, 0.9);   // flaches Streiflicht macht das Relief sichtbar
    this.rake.position.set(1.0, -0.4, 0.25);
    this.scene.add(this.hemi, this.key, this.rake);

    this.back = new THREE.DirectionalLight(0xffc98a, 0);       // Gegenlicht (Fenster/Lampe hinter dem Bild)
    this.back.position.set(0.2, 1.0, 0.5);
    this.scene.add(this.back);

    // Tischfläche, die zum Rand hin ausblendet
    const fade = document.createElement('canvas');
    fade.width = fade.height = 256;
    const fg = fade.getContext('2d');
    const rg = fg.createRadialGradient(128, 128, 10, 128, 128, 128);
    rg.addColorStop(0, '#fff'); rg.addColorStop(0.55, '#bbb'); rg.addColorStop(1, '#000');
    fg.fillStyle = rg; fg.fillRect(0, 0, 256, 256);
    const alpha = new THREE.CanvasTexture(fade);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 96),
      new THREE.MeshStandardMaterial({ color: 0xc9cdd4, roughness: 1, alphaMap: alpha, transparent: true, depthWrite: false }));
    this.ground.position.z = -0.02;
    this.scene.add(this.ground);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.glows = [];
    this.view = 'assembled';
    this.light = { on: true, source: 'tealight', color: 'warm', exposure: 1 };
    this.lithoBasic = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.lithoPlain = new THREE.MeshStandardMaterial({ color: PLA_WHITE, roughness: 0.82, metalness: 0 });
    this.holderMat = new THREE.MeshStandardMaterial({ color: 0x0078bf, roughness: 0.55, metalness: 0 });
    this.whiteMat = new THREE.MeshStandardMaterial({ color: PLA_WHITE, roughness: 0.75, metalness: 0 });     // weiße Teile der Halterung (Lichtkasten)
    // Deckel der Lampe: schimmert im Licht über der Öffnung, der Rand über der Wand bleibt dunkel
    const shine = document.createElement('canvas');
    shine.width = shine.height = 256;
    const sg = shine.getContext('2d'), sr = sg.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, v] of [[0, 255], [0.55, 235], [0.84, 205], [0.9, 60], [1, 40]]) sr.addColorStop(at, `rgb(${v},${v},${v})`);
    sg.fillStyle = sr; sg.fillRect(0, 0, 256, 256);
    this.lidMat = new THREE.MeshStandardMaterial({ color: PLA_WHITE, roughness: 0.75, metalness: 0, toneMapped: false, emissiveMap: new THREE.CanvasTexture(shine) });
    this.boardMat = new THREE.MeshStandardMaterial({ color: 0x3c5a45, roughness: 0.6, metalness: 0 });       // LED-Platten
    this.tealightMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 });
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: false });
    this.tex = null;
    this.model = null;
    this._dirty = true;
    this._framed = false;

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      if (this.controls.update() || this._dirty) {
        this._dirty = false;
        this.renderer.render(this.scene, this.camera);
      }
    };
    loop();
  }

  request() { this._dirty = true; }

  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  dispose3(obj) {
    obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  /** Neues Modell anzeigen. keepCamera: Kamera nicht neu ausrichten */
  setModel(model, opts = {}) {
    this.model = model;
    this.holderMat.color.set(model.p.holderColor || '#0078BF');
    this.dispose3(this.root);
    this.root.clear();
    for (const g of this.glows) this.scene.remove(g);
    this.glows = [];
    this.parts = [];
    for (const part of model.parts) {
      const isLitho = part.key === 'litho';
      const geo = geometryOf(isLitho ? part.render : part.mesh, isLitho);
      const mesh = new THREE.Mesh(geo, isLitho ? this.lithoMaterial() : part.key === 'deckel' ? this.lidMat : part.filament === 1 ? this.whiteMat : this.holderMat);
      if (part.key === 'deckel') {
        const q = part.mesh.pos, uv = new Float32Array(q.length / 3 * 2), r = 2 * part.info.radius;
        for (let i = 0; i < q.length / 3; i++) { uv[2 * i] = 0.5 + q[3 * i] / r; uv[2 * i + 1] = 0.5 + q[3 * i + 1] / r; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      mesh.matrixAutoUpdate = false;
      this.parts.push({ part, mesh });
    }
    this.updateTexture();
    this.layoutScene();
    if (!this._framed || opts.frame) { this.frame(); this._framed = true; }
    this.request();
  }

  lithoMaterial() { return this.light.on && this.view !== 'plates' ? this.lithoBasic : this.lithoPlain; }

  updateTexture() {
    if (!this.model) return;
    const look = { source: this.light.source, color: this.light.color, exposure: this.light.exposure };
    const lit = this.light.on && this.view !== 'plates';
    this.lidMat.color.set(lit ? 0x6f675c : PLA_WHITE);         // im Dunkeln zählt der Schein von innen, nicht das Raumlicht
    this.lidMat.emissive.setRGB(...(lit ? lidGlow(this.model, look) : [0, 0, 0]));
    if (!this.light.on) { this.request(); return; }
    const img = transmissionImage(this.model, look);
    if (this.tex) this.tex.dispose();
    const t = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    this.tex = t;
    this.lithoBasic.map = t;
    this.lithoBasic.needsUpdate = true;
    this.request();
  }

  setLight(light, opts = {}) {
    const was = this.light.on;
    this.light = { ...this.light, ...light };
    const on = this.light.on && this.view !== 'plates';   // Druckplatten immer hell zeigen
    this.scene.background = new THREE.Color(on ? STAGE_ON : STAGE_OFF);
    this.ground.material.color.set(on ? 0x2a3142 : 0xbfc4cc);
    this.hemi.intensity = on ? 0.22 : 1.5;
    this.key.intensity = on ? 0.05 : 1.9;
    this.rake.intensity = on ? 0.0 : 0.9;
    const own = this.model && (this.model.lights.length || this.model.boards.length);       // Halterung mit eigenem Licht
    this.back.intensity = on && !own ? 1.1 : 0;
    for (const { part, mesh } of this.parts || []) if (part.key === 'litho') mesh.material = this.lithoMaterial();
    if (on && !opts.skipTexture) this.updateTexture(); else if (!on) { this.lidMat.color.set(PLA_WHITE); this.lidMat.emissive.setRGB(0, 0, 0); }
    this.layoutGlows();
    if (was !== on) this.request();
    this.request();
  }

  setView(view) {
    this.view = view;
    this.layoutScene();
    this.setLight({});
    this.frame();
  }

  /** Teile je nach Ansicht platzieren. */
  layoutScene() {
    if (!this.parts) return;
    this.root.clear();
    for (const g of this.glows) this.scene.remove(g);
    this.glows = [];
    if (this.view === 'plates') {
      // wie in der Projektdatei: Platte 1 = Lithophanie, danach die Halterung (große Teile auf eigenen Platten)
      const used = platesOf(this.model).map(pl => pl.objects
        .map(o => ({ ...this.parts.find(it => it.part.mesh === o.parts[0].mesh), at: o.x })).filter(it => it.mesh));
      used.forEach((items, pi) => {
        const ox = pi * (BED + 40);
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(BED, BED), new THREE.MeshStandardMaterial({ color: 0x3b4150, roughness: 0.9 }));
        plate.position.set(ox + BED / 2, BED / 2, -0.05);
        this.root.add(plate);
        const grid = [];
        for (let k = 0; k <= BED; k += 32) grid.push(ox + k, 0, 0, ox + k, BED, 0, ox, k, 0, ox + BED, k, 0);
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
        this.root.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x5b6274 })));
        // Teile nebeneinander (wie arrangeRow)
        const boxes = items.map(({ part }) => bbox(part.mesh.pos));
        const gap = 8;
        const total = boxes.reduce((s, b) => s + (b[3] - b[0]), 0) + gap * (items.length - 1);
        let x = ox + BED / 2 - total / 2;
        items.forEach(({ part, mesh, at }, k) => {
          const b = boxes[k];
          const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2;
          const w = b[3] - b[0];
          const m = new THREE.Matrix4().makeTranslation((at === undefined ? x + w / 2 : ox + at) - cx, BED / 2 - cy, -b[2]);
          mesh.matrix.copy(m);
          mesh.matrixWorldNeedsUpdate = true;
          this.root.add(mesh);
          x += w + gap;
        });
      });
      this.ground.visible = false;
    } else {
      for (const { part, mesh } of this.parts) {
        mesh.matrix.copy(matrixOf(part.assembly));
        mesh.matrixWorldNeedsUpdate = true;
        this.root.add(mesh);
      }
      this.ground.visible = true;
      const hasHolder = this.parts.some(({ part }) => part.key !== 'litho');
      // LED-Platten im Bilderrahmen
      for (const b of (hasHolder && this.model && this.model.boards) || []) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(...b.size), this.boardMat);
        m.matrixAutoUpdate = false; m.matrix.copy(matrixOf(b.matrix)); m.matrixWorldNeedsUpdate = true;
        this.root.add(m);
      }
      // Teelicht-Platzhalter in den Mulden
      if (hasHolder && this.model && this.model.lights) {
        const r = Math.min(TEALIGHT.r, this.model.p.lightD / 2 - 1), up = new THREE.Vector3(0, 1, 0);
        for (const l of this.model.lights) {
          const F = new THREE.Vector3(l[0], l[1], l[2]), a = new THREE.Vector3(...(l[3] || [0, 0, 1]));
          const at = (s) => F.clone().addScaledVector(a, s - TEALIGHT.flame);       // s mm über dem Boden des Teelichts
          const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, TEALIGHT.body - 0.4, 48), this.tealightMat);
          body.quaternion.setFromUnitVectors(up, a);
          body.position.copy(at(TEALIGHT.body / 2 + 0.2));
          const flame = new THREE.Mesh(new THREE.SphereGeometry(4.6, 20, 14), this.flameMat);
          flame.scale.set(1, 1.9, 1);
          flame.quaternion.copy(body.quaternion);
          flame.position.copy(at(TEALIGHT.flame - 0.5));
          this.root.add(body, flame);
        }
      }
    }
    this.layoutGlows();
    this.updateGround();
    this.request();
  }

  layoutGlows() {
    for (const g of this.glows) this.scene.remove(g);
    this.glows = [];
    this.flameMat.color.set(this.light.on ? 0xffc46b : 0xd8cbb4);
    if (!this.light.on || this.view !== 'assembled' || !this.model) return;
    for (const l of this.model.lights) {
      const pl = new THREE.PointLight(this.light.color === 'warm' ? 0xffb15c : 0xfff1dd, 9000 * this.light.exposure, 0, 1.6);
      pl.position.set(l[0], l[1], l[2]);
      this.scene.add(pl);
      this.glows.push(pl);
    }
    if (this.model.boards.length) {      // Schein der Leuchtplatten vor dem Bild auf dem Tisch
      const pl = new THREE.PointLight(this.light.color === 'warm' ? 0xffc890 : 0xfff4e4, 2600 * this.light.exposure, 0, 1.5);
      pl.position.set(0, -70, this.model.info.size[2] * 0.55);
      this.scene.add(pl);
      this.glows.push(pl);
    }
  }

  updateGround() {
    const b = new THREE.Box3().setFromObject(this.root);
    if (b.isEmpty()) return;
    const s = b.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y) * 1.6 + 60;
    this.ground.scale.set(r, r, 1);
    const c = b.getCenter(new THREE.Vector3());
    this.ground.position.set(c.x, c.y, -0.02);
  }

  /** Kamera auf den Inhalt ausrichten. dir: Blickrichtung (vom Ziel zur Kamera) */
  frame(dir) {
    const b = new THREE.Box3().setFromObject(this.root);
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3());
    const sph = b.getBoundingSphere(new THREE.Sphere());
    const d = this.view === 'plates' ? new THREE.Vector3(0, -0.9, 1.25) : (dir || new THREE.Vector3(-0.42, -1, 0.42));
    d.normalize();
    const fov = this.camera.fov * Math.PI / 180;
    const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    const dist = sph.radius / Math.sin(fit / 2) * (this.view === 'plates' ? 0.86 : 1.08);
    this.camera.position.copy(c).addScaledVector(d, dist);
    this.camera.near = Math.max(0.5, dist / 100);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(c);
    this.controls.update();
    this.request();
  }

  front() { this.frame(new THREE.Vector3(0, -1, 0.08)); }

  /** Bild der aktuellen Ansicht als PNG (Uint8Array). */
  async snapshot(w, h) {
    const old = new THREE.Vector2();
    this.renderer.getSize(old);
    const oldRatio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    const blob = await new Promise(res => this.renderer.domElement.toBlob(res, 'image/png'));
    this.renderer.setPixelRatio(oldRatio);
    this.renderer.setSize(old.x, old.y, false);
    this.resize();
    return new Uint8Array(await blob.arrayBuffer());
  }

  /** Vorschaubilder je Druckplatte für die Projektdatei: [[png512, png128], …] */
  async plateThumbnails(plates) {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.setPixelRatio(1);
    const out = [];
    for (const plate of plates) {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xe8eaee);
      const hemi = new THREE.HemisphereLight(0xffffff, 0x8f94a0, 1.6); hemi.position.set(0, 0, 1);
      const key = new THREE.DirectionalLight(0xffffff, 1.8); key.position.set(-0.6, -1, 1.2);
      scene.add(hemi, key);
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(BED, BED), new THREE.MeshStandardMaterial({ color: 0x3a3f4c, roughness: 0.9 }));
      pm.position.set(BED / 2, BED / 2, -0.05);
      scene.add(pm);
      const geos = [];
      const boxes = plate.objects.map(o => bbox(o.parts[0].mesh.pos));
      const gap = 8;
      const total = boxes.reduce((s, b) => s + (b[3] - b[0]), 0) + gap * (boxes.length - 1);
      let x = BED / 2 - total / 2;
      plate.objects.forEach((o, k) => {
        const b = boxes[k];
        for (const p of o.parts) {
          const g = geometryOf(p.mesh, false);
          geos.push(g);
          const mat = p.filament === 1 ? new THREE.MeshStandardMaterial({ color: PLA_WHITE, roughness: 0.8 }) :
            new THREE.MeshStandardMaterial({ color: this.holderMat.color.clone(), roughness: 0.55 });
          const m = new THREE.Mesh(g, mat);
          m.position.set((o.x === undefined ? x + (b[3] - b[0]) / 2 : o.x) - (b[0] + b[3]) / 2, BED / 2 - (b[1] + b[4]) / 2, -b[2]);
          scene.add(m);
        }
        x += (b[3] - b[0]) + gap;
      });
      const cam = new THREE.PerspectiveCamera(30, 1, 1, 5000);
      cam.up.set(0, 0, 1);
      const bb = new THREE.Box3().setFromObject(scene);
      const sph = bb.getBoundingSphere(new THREE.Sphere());
      const c = sph.center.clone();
      const d = new THREE.Vector3(-0.55, -1, 0.95).normalize();
      cam.position.copy(c).addScaledVector(d, sph.radius / Math.sin(15 * Math.PI / 180) * 1.02);
      cam.lookAt(c);
      const pngs = [];
      for (const s of [512, 128]) {
        r.setSize(s, s, false);
        cam.aspect = 1; cam.updateProjectionMatrix();
        r.render(scene, cam);
        const blob = await new Promise(res => r.domElement.toBlob(res, 'image/png'));
        pngs.push(new Uint8Array(await blob.arrayBuffer()));
      }
      for (const g of geos) g.dispose();
      out.push(pngs);
    }
    r.dispose();
    r.forceContextLoss && r.forceContextLoss();
    return out;
  }
}

/** Ersatz ohne WebGL: Foto, Ausschnitt, Maße und Export laufen weiter, nur das 3D-Bild fehlt. */
export class NoViewer {
  constructor() { this.light = null; this.holderMat = { color: { set() {} } }; }
  request() {}
  setModel() {}
  updateTexture() {}
  setLight(light) { this.light = light; }
  setView() {}
  frame() {}
  front() {}
  async snapshot() { return null; }
  async plateThumbnails() { return null; }
}
