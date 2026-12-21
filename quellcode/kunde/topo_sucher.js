// topo_sucher.js – Kartenansicht der Reliefkarte (Kundenversion). Wie bei der Stadtkarte (sucher.js) liegt der
// Rahmen fest über der Karte, verschoben und gezoomt wird die Karte darunter – was im Rahmen liegt, wird gedruckt.
// Unterschiede zur Stadtkarte:
//  - Ausschnitte von 1 km bis 6.000 km. Die Webkarte (Mercator) verzerrt große Ausschnitte, das Modell nicht
//    (flächentreue Azimutalprojektion, topografie/src/core/proj.js). Der Rahmen wird deshalb so gezeichnet, wie
//    der gedruckte Ausschnitt auf der Webkarte liegt: bei einem Tal ein Quadrat, bei Europa nach Norden hin
//    breiter und gebogen. So stimmt immer, was im Rahmen zu sehen ist. Damit der verzerrte Rahmen ganz auf den
//    Bildschirm passt, wird er entsprechend kleiner gezeichnet (Faktor _k) – beim Herauszoomen auf Länder und
//    Kontinente schrumpft der Rahmen deshalb etwas.
//  - die eigene Strecke (GPX) als rote Linie.
import L from 'leaflet';
import { Sucher, FONT_FAMILY } from './sucher.js';
import { makeProjection, frameWidthFor, shapePoints, densify, GROUND_MIN, GROUND_MAX, R_EARTH } from '../topografie/src/core/proj.js';

const CAP_RATIO = { 'fira-xb': 0.695, 'fira-b': 0.693, archivo: 0.688, pacifico: 0.84 };
const NS = 'http://www.w3.org/2000/svg';
const MARG = 1.1;       // Abstand der Schrift zu den Rändern des Rahmens (mm), wie im Modell (model.js, frameText)
const SPACING = 0.3;    // Laufweite der Rahmenschrift (mm), wie im Modell
const D2R = Math.PI / 180;
const LAT_MAX = 85.05;  // Rand der Webkarte
const psi = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-LAT_MAX, Math.min(LAT_MAX, lat)) * D2R) / 2));   // Hochwert der Webkarte

/** Einstellungen der Reliefkarte in der Form, die der Sucher der Stadtkarte erwartet. */
function adapt(p) {
  const fw = frameWidthFor(p);
  return {
    shape: p.shape, width: p.width, height: p.height, corner: 0,
    frame: { mode: fw > 0 ? 'integrated' : 'none', width: fw },
    text: p.text, mount: p.mount, layers: { capT: 0.6 },
    marker: { enabled: !!p.mark.enabled, kind: p.mark.shape, lat: p.mark.lat, lon: p.mark.lon, size: p.mark.size },
    center: p.center, groundWidth: p.groundWidth,
  };
}

export class TopoSucher extends Sucher {
  constructor(box, opt) {
    super(box, { ...opt, maxWidth: () => GROUND_MAX });
    this.gwMin = GROUND_MIN;
    this.gwMax = GROUND_MAX;
    this.topo = null;
    this.line = L.polyline([], { color: '#DE4343', weight: 3.5, opacity: 0.95, interactive: false, lineJoin: 'round' }).addTo(this.map);
  }

  /** p: Einstellungen der Reliefkarte (proj.js); look: { frame, text, marker } Farben. */
  setParams(p, look) {
    this.topo = p;
    super.setParams(adapt(p), look);
  }

  /** Strecke (gpx.js) zeigen oder entfernen (null). */
  setTrack(track) {
    this.line.setLatLngs(track ? track.segments.map((seg) => seg.map((q) => [q[1], q[0]])) : []);
  }

  /** Karte bewegt: Bei großen Ausschnitten ändert sich dabei die Form des Rahmens auf der Webkarte – neu zeichnen. */
  _moved(done) {
    super._moved(done);
    if (!this._silent && !this._hidden()) this.draw();
  }

  // ---------------------------------------------------------------- Größe des Rahmens auf dem Bildschirm
  /**
   * Um wie viel muss der Rahmen kleiner gezeichnet werden, damit sein Umriss auf der Webkarte ganz in die Bühne
   * passt (≥ 1)? gw: Kartenbreite in Metern, lat: Breitengrad der Mitte, L0: Maße der Bühne (sucher.js, _layout).
   * Kleine Ausschnitte: 1 (der Rahmen sieht aus wie die Form). Europa mit 4.000 km: etwa 1,9 – der Rahmen ist auf
   * der Webkarte oben fast doppelt so breit wie in der Mitte.
   */
  _k(gw, lat, L0) {
    const p = this.p, d = L0.d;
    if (!p) return 1;
    const proj = makeProjection(lat, 0, d.innerW / gw);
    const R = R_EARTH * Math.cos(lat * D2R) * (d.innerW / gw) * L0.s0;   // Bildpunkte je Bogenmaß auf der Webkarte
    const y0 = psi(lat);
    const raw = shapePoints(p.shape, d.outerW, d.outerH);
    let maxX = 0, maxY = 0;
    for (const [x, y] of p.shape === 'circle' ? raw : densify(raw, 12)) {
      const [la, lo] = proj.toLatLon(x, y);
      maxX = Math.max(maxX, Math.abs(lo * D2R) * R);
      maxY = Math.max(maxY, Math.abs(psi(la) - y0) * R);
    }
    return Math.max(1, (2 * maxX) / L0.availW, (2 * maxY) / L0.availH);
  }

  /** Lage und Maßstab des Rahmens: wie beim Sucher der Stadtkarte, für große Ausschnitte um _k verkleinert. */
  _layout() {
    const L0 = super._layout();
    L0.s0 = L0.s;
    if (this.topo) L0.s = L0.s0 / this._k(this.gw, (this.center || this.topo.center).lat, L0);
    return L0;
  }

  /** Zoomstufe, bei der die Innenfläche des Rahmens gw Meter zeigt. */
  _zoomFor(gw, lat) {
    const L0 = this.L;
    const innerPx = (L0.d.innerW * (L0.s0 || L0.s)) / (this.topo ? this._k(gw, lat, L0) : 1);
    return Math.log2((Sucher.mpp(0, lat) * innerPx) / gw);
  }

  /**
   * Kartenbreite (m) unter dem Rahmen bei der Zoomstufe der Karte. Die Größe des Rahmens hängt selbst von der
   * Kartenbreite ab (_k): gesucht ist gw mit gw · k(gw) = Breite des unverkleinerten Rahmens – k wächst mit gw,
   * die Lösung findet Halbieren.
   */
  sectionWidth() {
    const c = this.sectionCenter(), L0 = this.L;
    const C = L0.d.innerW * (L0.s0 || L0.s) * Sucher.mpp(this.map.getZoom(), c.lat);
    if (!this.topo || this._k(C, c.lat, L0) === 1) return C;
    let lo = C / 60, hi = C;
    for (let i = 0; i < 40; i++) {
      const mid = Math.sqrt(lo * hi);
      if (mid * this._k(mid, c.lat, L0) > C) hi = mid; else lo = mid;
    }
    return Math.sqrt(lo * hi);
  }

  /** Modellpunkte (mm, y nach Norden) -> Bildschirmpunkte der Bühne. */
  _projector() {
    const L0 = this._layout();
    const c = this.center || this.topo.center;
    const proj = makeProjection(c.lat, c.lon, L0.d.innerW / this.gw);
    // Länge immer auf der Kopie der Weltkarte, die gerade unter dem Sucher liegt
    const ref = this.map.containerPointToLatLng([L0.cx, L0.cy]).lng;
    const px = (x, y) => {
      const [lat, lon] = proj.toLatLon(x, y);
      const dl = ((((lon - ref) % 360) + 540) % 360) - 180;
      const pt = this.map.latLngToContainerPoint([Math.max(-85.05, Math.min(85.05, lat)), ref + dl]);
      return [pt.x, pt.y];
    };
    return { L0, px };
  }

  draw() {
    if (!this.p || !this.topo) return;
    const { L0, px } = this._projector();
    const { w, h, d, fw } = L0;
    const p = this.p;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.setAttribute('width', w);
    this.svg.setAttribute('height', h);
    const path = (wmm, hmm) => {
      const raw = shapePoints(p.shape, wmm, hmm);
      const pts = p.shape === 'circle' ? raw : densify(raw, 24);
      return 'M' + pts.map(([x, y]) => { const q = px(x, y); return `${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }).join('L') + 'Z';
    };
    const outer = path(d.outerW, d.outerH), inner = path(d.innerW, d.innerH);
    this.veil.setAttribute('d', `M0 0H${w}V${h}H0Z ${outer}`);
    this.band.setAttribute('d', fw > 0 ? `${outer} ${inner}` : '');
    this.band.setAttribute('fill', this.look ? this.look.frame : '#fff');
    this.edge.setAttribute('d', inner);
    for (const where of ['top', 'bottom']) this._schrift(where, d, fw, px);
  }

  /** Beschriftung auf dem Rahmen (Näherung der Druckdatei: gleiche Schrift, Höhe und Breitengrenze wie model.js). */
  _schrift(where, d, fw, px) {
    const t = this.texts[where];
    const p = this.p;
    const txt = (p.text[where] || '').trim();
    t.textContent = '';
    for (const a of ['x', 'y', 'text-anchor']) t.removeAttribute(a);
    const bandW = fw - 2 * MARG;
    if (!txt || fw <= 0 || !this.look || bandW < 3) return;
    const font = p.text.font;
    const ratio = CAP_RATIO[font] || 0.7;
    const top = where === 'top';
    const cap0 = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62);
    const feet = p.mount && p.mount.feet && p.shape !== 'circle';
    // Grundlinie in Modellkoordinaten: n Punkte von links nach rechts, Versalien mittig im Rahmenband
    let line, maxLen;
    if (p.shape === 'circle') {
      const rMid = (d.outerW / 2 + d.innerW / 2) / 2;
      maxLen = (150 / 180) * Math.PI * rMid;
      line = (cap) => {
        const r = top ? rMid - cap / 2 : rMid + cap / 2;
        return Array.from({ length: 49 }, (_, i) => { const a = Math.PI * (1 - i / 48) * (top ? 1 : -1); return [r * Math.cos(a), r * Math.sin(a)]; });
      };
    } else {
      maxLen = p.shape === 'hex' ? d.innerW / 2 + fw * 0.35 : d.innerW * 0.94;
      if (!top && feet) maxLen = Math.min(maxLen, (p.shape === 'hex' ? d.outerW / 2 - 4 : d.outerW - 4) - 2 * ((p.mount.footWidth || 16) + 5));
      const mid = (d.outerH / 2 + d.innerH / 2) / 2;
      const half = p.shape === 'hex' ? d.outerW / 4 : d.outerW / 2 - 1;
      line = (cap) => {
        const y = (top ? mid : -mid) - cap / 2;
        return Array.from({ length: 33 }, (_, i) => [-half + (2 * half * i) / 32, y]);
      };
    }
    const place = (cap) => {
      const pts = line(cap).map(([x, y]) => px(x, y));
      this.arcs[where].setAttribute('d', 'M' + pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L'));
      // Maßstab an der Schrift (Bildpunkte je mm): Die Webkarte ist im Norden größer als in der Kartenmitte
      const mm = line(cap);
      let lenPx = 0, lenMM = 0;
      for (let i = 1; i < pts.length; i++) { lenPx += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lenMM += Math.hypot(mm[i][0] - mm[i - 1][0], mm[i][1] - mm[i - 1][1]); }
      const s = lenPx / Math.max(1e-6, lenMM);
      t.innerHTML = '';
      const tp = document.createElementNS(NS, 'textPath');
      tp.setAttribute('href', `#${this.arcs[where].id}`);
      tp.setAttribute('startOffset', '50%');
      tp.setAttribute('text-anchor', 'middle');
      tp.textContent = txt;
      t.appendChild(tp);
      t.setAttribute('font-size', ((cap / ratio) * s).toFixed(2));
      t.setAttribute('letter-spacing', (SPACING * s).toFixed(2));
      return { len: t.getComputedTextLength ? t.getComputedTextLength() : 0, max: maxLen * s };
    };
    t.setAttribute('fill', this.look.text);
    t.setAttribute('font-family', `"${FONT_FAMILY[font] || 'Karte Fira'}", "Fira Sans", sans-serif`);
    const m = place(cap0);
    if (m.len > m.max && m.len > 0) place(cap0 * Math.max(0.5, m.max / m.len) * 0.98);
  }
}
