// sucher.js – Kartenansicht der Kundenversion. Über der Karte liegt fest der „Sucher“: die gewählte
// Form mit dem Rahmen in seiner Farbe und der Beschriftung. Die Kundin / der Kunde verschiebt und zoomt
// die Karte darunter – was im Rahmen liegt, wird gedruckt. Mitte und Kartenbreite (in Metern) ergeben
// sich aus Kartenmitte und Zoomstufe.
import L from 'leaflet';
import { BASEMAP_HTML } from '../stadtkarte/src/core/quellen.js';
import { shapeDims, shapePoints, CRADLE_FRONT, heartTextFit } from '../stadtkarte/src/core/shapes.js';

const NS = 'http://www.w3.org/2000/svg';
const EARTH = 40075016.686;                 // Erdumfang (Web-Mercator), m
export const GW_MIN = 150;                  // kleinste Kartenbreite in Metern
// Größter Ausschnitt (seit 15.12.2026): Maßstab höchstens 1:10.000 – so bleiben es einzelne Häuser
// mit Dachformen. Bei kleineren Maßstäben fallen immer mehr Häuser unter die druckbare Breite, ab
// 1:11.000 fasst der Generator sie zu Blöcken zusammen (ohne Dächer und ohne amtliche 3D-Gebäude).
// Je nach Größe der Karte: klein 1,2 km, mittel 1,5 km, groß 1,8–2,0 km (Tests siehe Liste_naechste_Version.md).
export const MAX_RATIO = 10000;
// Mit „Größeren Ausschnitt erlauben“: bis etwa 1:27.500, höchstens 5 km – Häuser als Blöcke, ab
// 1:22.000 Nebenstraßen nur noch als Fugen; erst ab 1:40.000 zeigte die Karte nur noch Siedlungsflächen.
// Klein 3,3 km, mittel 4,1 km, groß 5 km.
export const WIDE_RATIO = 27500;
export const WIDE_MAX = 5000;
/** Pin wie die Markierung „Pin“ im Modell (shapes.js): Kopf mit Loch, Spitze unten auf dem Ort. */
export const PIN_SVG = '<svg viewBox="0 0 22 31" aria-hidden="true"><path fill-rule="evenodd" d="M11 30L2.5 16.26A10 10 0 1 1 19.5 16.26ZM15.2 11A4.2 4.2 0 1 0 6.8 11A4.2 4.2 0 1 0 15.2 11Z"/></svg>';

/**
 * Größte Kartenbreite (m) für eine Karte mit innerW mm Innenbreite, auf 100 m abgerundet;
 * wide: Kundin / Kunde hat „Größeren Ausschnitt erlauben“ gewählt.
 */
export function maxGroundWidth(innerW, wide = false) {
  if (wide) return Math.min(WIDE_MAX, Math.floor((WIDE_RATIO * innerW) / 1000 / 100) * 100);
  return Math.max(500, Math.floor((MAX_RATIO * innerW) / 1000 / 100) * 100);
}
const CAP_RATIO = { 'fira-xb': 0.695, 'fira-b': 0.693, archivo: 0.688, pacifico: 0.84 };
export const FONT_FAMILY = { 'fira-xb': 'Karte Fira', archivo: 'Karte Archivo', pacifico: 'Karte Pacifico', 'fira-b': 'Karte Fira' };

const TILES = {
  osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>' }],
  bm: ['https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png', { maxZoom: 21, maxNativeZoom: 18, attribution: BASEMAP_HTML }],
};

const el = (name, attrs = {}, parent = null) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

export class Sucher {
  /**
   * box: Element der Bühne. onChange(center, groundWidth, done): Ausschnitt verschoben/gezoomt
   * (done = Bewegung beendet). onMarker(latlng, done): Markierung gezogen. maxWidth(p): größter
   * Ausschnitt in Metern für die Parameter p (ohne Angabe: maxGroundWidth der Innenbreite).
   */
  constructor(box, { onChange, onMarker, maxWidth = null }) {
    this.box = box;
    this.onChange = onChange;
    this.onMarker = onMarker;
    this.maxWidth = maxWidth;
    this.p = null;
    this.look = null;
    this.gw = 1500;
    this.gwMin = GW_MIN;                // kleinster Ausschnitt (die Reliefkarte setzt ihren eigenen, topo_sucher.js)
    this.gwMax = maxGroundWidth(152);   // bis setParams die echte Größe kennt
    this.center = null;
    const mapEl = document.createElement('div');
    mapEl.className = 'karte';
    box.appendChild(mapEl);
    this.map = L.map(mapEl, {
      zoomControl: false, attributionControl: true, zoomSnap: 0, zoomDelta: 0.5,
      wheelPxPerZoomLevel: 110, wheelDebounceTime: 25, boxZoom: false, minZoom: 2, maxZoom: 21,
    }).setView([54.0887, 12.1405], 14);
    this.map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Näher heran', zoomOutTitle: 'Weiter weg' }).addTo(this.map);
    const t = location.protocol === 'file:' ? TILES.bm : TILES.osm;   // OSM-Kacheln brauchen eine Webadresse als Herkunft
    L.tileLayer(t[0], t[1]).addTo(this.map);

    this.svg = el('svg', { class: 'sucher', 'aria-hidden': 'true' });
    box.appendChild(this.svg);
    const defs = el('defs', {}, this.svg);
    const f = el('filter', { id: 'rahmen-schatten', x: '-10%', y: '-10%', width: '120%', height: '120%' }, defs);
    el('feDropShadow', { dx: '0', dy: '2', stdDeviation: '3', 'flood-color': '#16202a', 'flood-opacity': '.35' }, f);
    this.veil = el('path', { class: 'schleier', 'fill-rule': 'evenodd' }, this.svg);
    this.band = el('path', { class: 'band', 'fill-rule': 'evenodd', filter: 'url(#rahmen-schatten)' }, this.svg);
    this.edge = el('path', { class: 'kante' }, this.svg);
    this.arcs = { top: el('path', { id: 'bogen-oben', fill: 'none' }, defs), bottom: el('path', { id: 'bogen-unten', fill: 'none' }, defs) };
    this.texts = { top: el('text', { class: 'schrift' }, this.svg), bottom: el('text', { class: 'schrift' }, this.svg) };

    // Herz und Stern sitzen mit der Mitte auf dem Ort, der Pin mit seiner Spitze (wie im Modell, shapes.js)
    this.icons = {
      mitte: L.divIcon({ className: 'mk-wrap', html: '<div class="mk">♥</div>', iconSize: [32, 32], iconAnchor: [16, 16] }),
      spitze: L.divIcon({ className: 'mk-wrap', html: `<div class="mk">${PIN_SVG}</div>`, iconSize: [32, 32], iconAnchor: [16, 32] }),
    };
    this.marker = L.marker([54.0887, 12.1405], {
      draggable: true, autoPan: false, title: 'Markierung verschieben', keyboard: false, icon: this.icons.mitte,
    });
    this.marker.on('drag', (e) => this.onMarker(e.target.getLatLng(), false));
    this.marker.on('dragend', (e) => this.onMarker(e.target.getLatLng(), true));

    this._silent = false;
    this.map.on('move', () => this._moved(false));
    this.map.on('moveend', () => this._moved(true));
    new ResizeObserver(() => this._resize()).observe(box);
    this._layout();
  }

  // ---------------------------------------------------------------- Geometrie des Suchers
  /** Lage des Suchers im Bühnenbereich: Mitte (px), Maßstab px je mm, Maße der Form. */
  _layout() {
    const w = this.box.clientWidth || 600, h = this.box.clientHeight || 400;
    const p = this.p || { shape: 'square', width: 200, height: 200, frame: { mode: 'integrated', width: 14 } };
    const fw = p.frame.mode === 'none' ? 0 : p.frame.width;
    const d = shapeDims(p.shape, p.width, p.height, fw);
    const top = 64, bottom = 54, side = Math.max(16, Math.min(40, w * 0.05));
    const availW = Math.max(80, w - 2 * side), availH = Math.max(80, h - top - bottom);
    const s = Math.min(availW / d.outerW, availH / d.outerH);
    this.L = { w, h, d, fw, s, cx: w / 2, cy: top + availH / 2, availW, availH };
    return this.L;
  }

  /** Meter je Bildschirmpunkt bei Zoomstufe z und Breitengrad lat. */
  static mpp(z, lat) {
    return (EARTH * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
  }

  /** Zoomstufe, bei der die Innenfläche des Suchers gw Meter zeigt. */
  _zoomFor(gw, lat) {
    const innerPx = this.L.d.innerW * this.L.s;
    return Math.log2((EARTH * Math.cos((lat * Math.PI) / 180) * innerPx) / (256 * gw));
  }

  _limits(lat) {
    this.map.setMinZoom(this._zoomFor(this.gwMax, lat));
    this.map.setMaxZoom(Math.min(21, this._zoomFor(this.gwMin, lat)));
  }

  /** Mitte des Ausschnitts (unter der Suchermitte). */
  sectionCenter() {
    const ll = this.map.containerPointToLatLng([this.L.cx, this.L.cy]);
    return { lat: ll.lat, lon: L.Util.wrapNum(ll.lng, [-180, 180], true) };
  }

  sectionWidth() {
    const c = this.sectionCenter();
    return this.L.d.innerW * this.L.s * Sucher.mpp(this.map.getZoom(), c.lat);
  }

  /** Ausschnitt setzen: Mitte und Kartenbreite in Metern. */
  setSection(center, gw) {
    this.center = { lat: center.lat, lon: center.lon };
    this.gw = Math.max(this.gwMin, Math.min(this.gwMax, gw));
    if (this._hidden()) return;          // wird beim nächsten Einblenden gesetzt
    this._layout();
    this._limits(center.lat);
    const z = this._zoomFor(this.gw, center.lat);
    // Karte so legen, dass die Suchermitte (nicht die Bühnenmitte) auf center liegt
    const pt = this.map.project([center.lat, center.lon], z).add([this.L.w / 2 - this.L.cx, this.L.h / 2 - this.L.cy]);
    this._silent = true;
    this.map.setView(this.map.unproject(pt, z), z, { animate: false });
    this._silent = false;
    this.draw();
  }

  /** Bühne ausgeblendet (z. B. während der 3D-Vorschau)? Dann stimmen die Bildschirmmaße nicht. */
  _hidden() {
    return !this.box.clientWidth || !this.box.clientHeight;
  }

  _moved(done) {
    if (this._silent || this._hidden()) return;
    this.center = this.sectionCenter();
    this.gw = this.sectionWidth();
    this.onChange(this.center, this.gw, done);
  }

  _resize() {
    if (!this.p || this._hidden()) return;
    this._silent = true;
    this.map.invalidateSize({ animate: false });
    this._silent = false;
    this.setSection(this.center, this.gw);
  }

  invalidate() {
    setTimeout(() => this._resize(), 30);
  }

  // ---------------------------------------------------------------- Zeichnen
  /**
   * p: Parameter der Karte; look: { frame, text, marker } Farben, schrift (Font-ID).
   * keep: Ausschnitt (Meter) beibehalten, wenn sich Form oder Größe ändern.
   */
  setParams(p, look) {
    const c = this.p && this.center ? this.center : { lat: p.center.lat, lon: p.center.lon };
    const fw = p.frame.mode === 'none' ? 0 : p.frame.width;
    // größter Ausschnitt hängt an Form und Größe (Maßstab höchstens 1:MAX_RATIO) und daran, ob ein
    // größerer Ausschnitt erlaubt ist (maxWidth der Seite)
    this.gwMax = this.maxWidth ? this.maxWidth(p) : maxGroundWidth(shapeDims(p.shape, p.width, p.height, fw).innerW);
    // p ist das Parameter-Objekt der Seite, das dort verändert wird – Form, Größe und Grenze deshalb als
    // Wert merken (ein Vergleich mit this.p sähe nie eine Änderung)
    const key = `${p.shape}|${p.width}|${p.height}|${fw}|${this.gwMax}`;
    const shapeChanged = this._key !== key;
    this._key = key;
    this.p = p;
    this.look = look;
    // neue Form, Größe oder Grenze: Ausschnitt in Metern beibehalten, so wie ihn die Seite führt (dort
    // schon auf den größten Ausschnitt begrenzt); setSection setzt auch die Zoomgrenzen neu
    if (shapeChanged) this.setSection(c, p.groundWidth || this.gw);
    else if (!this._hidden()) this.draw();
    this.setMarker(p.marker, look);
  }

  draw() {
    if (!this.p) return;
    const { w, h, d, fw, s, cx, cy } = this._layout();
    const p = this.p;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.setAttribute('width', w);
    this.svg.setAttribute('height', h);
    const outer = this._shapePath(p.shape, d.outerW, d.outerH, p.corner || 0, cx, cy, s);
    // Herz: Die Öffnung ist der um die Rahmenbreite versetzte Umriss, kein kleineres Herz
    const inner = p.shape === 'heart' ? this._shapePath('heart', d.outerW, 0, 0, cx, cy, s, fw)
      : this._shapePath(p.shape, d.innerW, d.innerH, Math.max(0, (p.corner || 0) - fw), cx, cy, s);
    this.veil.setAttribute('d', `M0 0H${w}V${h}H0Z ${outer}`);
    this.band.setAttribute('d', fw > 0 ? `${outer} ${inner}` : '');
    this.band.setAttribute('fill', this.look ? this.look.frame : '#fff');
    this.edge.setAttribute('d', inner);
    for (const where of ['top', 'bottom']) this._text(where, d, fw, s, cx, cy);
  }

  _shapePath(shape, wmm, hmm, corner, cx, cy, s, inset = 0) {
    if (shape === 'circle') {
      const r = (wmm / 2) * s;
      return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    }
    if ((shape === 'square' || shape === 'rect') && corner > 0.05) {
      const W = wmm * s, H = (shape === 'square' ? wmm : hmm) * s, r = Math.min(corner, Math.min(wmm, hmm) / 4) * s;
      const x0 = cx - W / 2, y0 = cy - H / 2;
      return `M${x0 + r} ${y0}H${x0 + W - r}A${r} ${r} 0 0 1 ${x0 + W} ${y0 + r}V${y0 + H - r}A${r} ${r} 0 0 1 ${x0 + W - r} ${y0 + H}H${x0 + r}A${r} ${r} 0 0 1 ${x0} ${y0 + H - r}V${y0 + r}A${r} ${r} 0 0 1 ${x0 + r} ${y0}Z`;
    }
    const pts = shapePoints(shape, wmm, hmm, 0, 0, inset);
    return 'M' + pts.map(([x, y]) => `${(cx + x * s).toFixed(1)} ${(cy - y * s).toFixed(1)}`).join('L') + 'Z';
  }

  /** Beschriftung auf dem Rahmen (Näherung der Druckdatei: gleiche Schrift, Höhe und Breitengrenze). */
  _text(where, d, fw, s, cx, cy) {
    const t = this.texts[where];
    const p = this.p;
    const txt = (p.text[where] || '').trim();
    t.textContent = '';
    // x/y einer geraden Zeile würden bei Text auf dem Bogen die Lage entlang des Pfades verschieben
    for (const a of ['x', 'y', 'text-anchor']) t.removeAttribute(a);
    if (!txt || fw <= 0 || !this.look) return;
    const font = p.text.font;
    const ratio = CAP_RATIO[font] || 0.7;
    const marg = (p.layers ? p.layers.capT : 0.6) + 0.5;
    const bandW = fw - 2 * marg;
    if (bandW < 3) return;
    let cap = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62);
    t.setAttribute('fill', this.look.text);
    t.setAttribute('font-family', `"${FONT_FAMILY[font] || 'Karte Fira'}", "Fira Sans", sans-serif`);
    t.setAttribute('letter-spacing', ((p.text.spacing || 0) * s).toFixed(2));
    const feet = p.mount && p.mount.feet;
    if (p.shape === 'heart') { this._heartText(where, d, fw, s, cx, cy, cap, ratio); return; }
    if (p.shape === 'circle') {
      let rMid = (d.outerW / 2 + d.innerW / 2) / 2;
      if (where === 'bottom' && feet) {
        const rLo = d.innerW / 2 + marg, rHi = d.outerW / 2 - CRADLE_FRONT - 0.8;
        if (rHi - rLo < 2) return;
        rMid = (rLo + rHi) / 2;
        cap = Math.min(cap, (rHi - rLo) * 0.86);
      }
      const top = where === 'top';
      const draw = (c) => {
        const r = (top ? rMid - c / 2 : rMid + c / 2) * s;
        this.arcs[where].setAttribute('d', `M${cx - r} ${cy}A${r} ${r} 0 0 ${top ? 1 : 0} ${cx + r} ${cy}`);
        t.innerHTML = '';
        const tp = el('textPath', { href: `#${this.arcs[where].id}`, startOffset: '50%', 'text-anchor': 'middle' }, t);
        tp.textContent = txt;
        t.setAttribute('font-size', ((c / ratio) * s).toFixed(2));
        return { len: t.getComputedTextLength ? t.getComputedTextLength() : 0, max: (150 / 180) * Math.PI * rMid * s };
      };
      let m = draw(cap);
      if (m.len > m.max && m.len > 0) m = draw(cap * Math.max(0.5, m.max / m.len) * 0.98);
      return;
    }
    let maxLen = p.shape === 'hex' ? d.innerW / 2 + fw * 0.35 : d.innerW * 0.94;
    if (where === 'bottom' && feet) {
      const flatBottom = p.shape === 'hex' ? d.outerW / 2 - 2 * (p.corner || 0) : d.outerW - 2 * (p.corner || 0);
      maxLen = Math.min(maxLen, flatBottom - 2 * ((p.mount.footWidth || 16) + 5));
    }
    const band = (d.outerH / 2 + d.innerH / 2) / 2;
    const yMid = where === 'top' ? cy - band * s : cy + band * s;
    t.setAttribute('x', cx);
    t.setAttribute('text-anchor', 'middle');
    t.textContent = txt;
    const place = (c) => {
      t.setAttribute('font-size', ((c / ratio) * s).toFixed(2));
      t.setAttribute('y', (yMid + (c / 2) * s).toFixed(2));
    };
    place(cap);
    const len = t.getComputedTextLength ? t.getComputedTextLength() : 0;
    if (len > maxLen * s && len > 0) place(cap * Math.max(0.5, (maxLen * s) / len) * 0.98);
  }

  /** Herz: Text oben auf dem linken, Text unten auf dem rechten Bogen (heartTextFit, wie im Modell). */
  _heartText(where, d, fw, s, cx, cy, capMax, ratio) {
    const p = this.p, t = this.texts[where], gap = p.text.spacing || 0;
    // Länge je mm Versalhöhe ohne Zusatzabstand, mit der Schrift des Rahmens gemessen (in 100 Einheiten je Geviert)
    const measure = (txt) => {
      if (!txt) return null;
      t.textContent = txt;
      t.setAttribute('font-size', '100');
      t.setAttribute('letter-spacing', '0');
      const len = t.getComputedTextLength ? t.getComputedTextLength() : 0;
      return len > 0 ? { k: len * (1 / ratio) / 100, c: Math.max(0, Array.from(txt).length - 1) * gap } : null;
    };
    const txt = ['top', 'bottom'].map((k) => (p.text[k] || '').trim()), i = where === 'top' ? 0 : 1;
    const fit = heartTextFit(d.outerW, fw, txt.map(measure), capMax), cap = fit.cap[i];
    t.textContent = '';
    if (!(cap > 0)) return;
    const mid = ((i ? fit.mid : 180 - fit.mid) * Math.PI) / 180, r = (fit.r - cap / 2) * s;
    const x0 = cx + (i ? fit.g.a : -fit.g.a) * s, y0 = cy - fit.g.yc * s;
    // Bogen von links nach rechts, die Textmitte genau in seiner Mitte (je 85° zu beiden Seiten)
    const at = (a) => `${(x0 + r * Math.cos(a)).toFixed(2)} ${(y0 - r * Math.sin(a)).toFixed(2)}`, half = (85 * Math.PI) / 180;
    this.arcs[where].setAttribute('d', `M${at(mid + half)}A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${at(mid - half)}`);
    t.setAttribute('font-size', ((cap / ratio) * s).toFixed(2));
    t.setAttribute('letter-spacing', (gap * s).toFixed(2));
    el('textPath', { href: `#${this.arcs[where].id}`, startOffset: '50%', 'text-anchor': 'middle' }, t).textContent = txt[i];
  }

  // ---------------------------------------------------------------- Markierung
  setMarker(m, look) {
    if (!m || !m.enabled) {
      if (this.map.hasLayer(this.marker)) this.map.removeLayer(this.marker);
      return;
    }
    const pin = m.kind === 'pin';
    const icon = pin ? this.icons.spitze : this.icons.mitte;
    if (this.marker.options.icon !== icon) this.marker.setIcon(icon);
    const c = this.center || this.sectionCenter();
    const ll = m.lat != null && m.lon != null ? [m.lat, m.lon] : [c.lat, c.lon];
    this.marker.setLatLng(ll);
    if (!this.map.hasLayer(this.marker)) this.marker.addTo(this.map);
    const e = this.marker.getElement();
    const box = e && e.querySelector('.mk');
    if (box) {
      if (!pin) box.textContent = { heart: '♥', star: '★' }[m.kind] || '♥';
      box.style.color = look ? look.marker : '#c12e1f';
    }
  }
}
