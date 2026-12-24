// mapview.js – Kartenansicht der Topografie (Leaflet): Ausschnitt mit gebogenen Kanten (große Karten sind auf der
// Webkarte verzerrt), Mittelpunkt, Markierung, Strecke und Landmassen zum Anklicken. Mehrere Karten nebeneinander: ein + auf
// jedem freien Platz, an den sich eine weitere anlegen lässt, ein × auf jeder Karte.
import L from 'leaflet';
import { BASEMAP_HTML } from '../../../stadtkarte/src/core/quellen.js';

const TILES = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opt: { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>' },
  },
  bm: {
    name: 'basemap.de (nur Deutschland)',
    url: 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
    opt: { maxZoom: 18, attribution: BASEMAP_HTML },
  },
};
const SYM = { heart: '♥', star: '★', dot: '●', pin: '📍' };

export class MapView {
  constructor(el, { onCenter, onMark, onLand, onAdd, onRemove, center }) {
    this.onCenter = onCenter;
    this.onMark = onMark;
    this.onLand = onLand;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
    const c = center ? [center.lat, center.lon] : [47.42, 10.99];
    this.map = L.map(el, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView(c, 9);
    const layers = {};
    for (const [k, t] of Object.entries(TILES)) layers[t.name] = this[k] = L.tileLayer(t.url, t.opt);
    (location.protocol === 'file:' ? this.bm : this.osm).addTo(this.map);
    L.control.layers(layers, null, { position: 'topright' }).addTo(this.map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(this.map);
    this.lands = L.layerGroup().addTo(this.map);
    this.inner = L.polygon([], { color: '#0a2989', weight: 2, fillColor: '#0086d6', fillOpacity: 0.1, interactive: false }).addTo(this.map);
    this.outer = L.polygon([], { color: '#0a2989', weight: 1.5, dashArray: '6 5', fill: false, interactive: false }).addTo(this.map);
    this.fields = L.layerGroup().addTo(this.map);
    this.track = L.polyline([], { color: '#DE4343', weight: 3, opacity: 0.95, interactive: false }).addTo(this.map);
    this.center = L.marker(c, {
      draggable: true, autoPan: true, title: 'Ausschnitt verschieben',
      icon: L.divIcon({ className: '', html: '<div class="handle">⊕</div>', iconSize: [0, 0] }),
    }).addTo(this.map);
    this.center.on('drag', (e) => this.onCenter(e.target.getLatLng(), false));
    this.center.on('dragend', (e) => this.onCenter(e.target.getLatLng(), true));
    this.mark = L.marker(c, {
      draggable: true, autoPan: true, title: 'Markierung verschieben', zIndexOffset: 500,
      icon: L.divIcon({ className: '', html: '<div class="mhandle">♥</div>', iconSize: [24, 24], iconAnchor: [12, 13] }),
    });
    this.mark.on('drag', (e) => this.onMark(e.target.getLatLng(), false));
    this.mark.on('dragend', (e) => this.onMark(e.target.getLatLng(), true));
  }

  /** free: freie Plätze für weitere Karten (proj.js, spots) oder null (nicht anfügen). */
  setSelection(plan, params, free = null) {
    const multi = plan.tiles.length > 1;
    this.inner.setLatLngs(multi ? plan.tiles.map((t) => [t.ll]) : plan.inner);
    this.outer.setLatLngs(params.frame.enabled ? plan.outer : []);
    this.center.setLatLng([params.center.lat, params.center.lon]);
    this.setFields(multi ? plan.tiles : [], free);
    const m = params.mark;
    if (m.enabled) {
      const sym = SYM[m.shape] || '♥';
      const el = this.mark.getElement();
      if (el) el.querySelector('.mhandle').textContent = sym;
      else this.mark.setIcon(L.divIcon({ className: '', html: `<div class="mhandle">${sym}</div>`, iconSize: [24, 24], iconAnchor: [12, 13] }));
      this.mark.setLatLng([m.lat != null ? m.lat : params.center.lat, m.lon != null ? m.lon : params.center.lon]);
      if (!this.map.hasLayer(this.mark)) this.mark.addTo(this.map);
    } else if (this.map.hasLayer(this.mark)) {
      this.map.removeLayer(this.mark);
    }
  }

  /** Buchstaben der Karten; beim Anfügen (free) dazu die freien Plätze mit + und ein × zum Wegnehmen. */
  setFields(tiles, free) {
    // unverändert (z. B. beim Tippen in ein Feld)? Dann bleiben die Knöpfe stehen, sonst ginge ein Antippen verloren
    const key = JSON.stringify([tiles.map((t) => [t.id, t.at, t.ll[0]]), free && free.map((s) => [s.at, s.ll[0]])]);
    if (key === this._fields) return;
    this._fields = key;
    this.fields.clearLayers();
    const mark = (lat, lon, html, title, fn) => {
      const m = L.marker([lat, lon], { icon: L.divIcon({ className: '', html, iconSize: [0, 0] }), interactive: !!fn, keyboard: !!fn, title, alt: title, zIndexOffset: 300 }).addTo(this.fields);
      if (fn) m.on('click', (ev) => { L.DomEvent.stopPropagation(ev); fn(); });
    };
    for (const s of free || []) {
      const poly = L.polygon(s.ll, { color: '#0a2989', weight: 1.2, dashArray: '4 5', fillColor: '#0a2989', fillOpacity: 0.05, className: 'platz' }).addTo(this.fields);
      poly.on('click', (ev) => { L.DomEvent.stopPropagation(ev); this.onAdd(s.at); });
      mark(s.lat, s.lon, '<div class="fplus">+</div>', 'Hier eine Karte anfügen', () => this.onAdd(s.at));
    }
    for (const t of tiles) mark(t.lat, t.lon, `<div class="fname${free ? ' weg' : ''}">${t.id}${free ? '<b>×</b>' : ''}</div>`, free ? `Karte ${t.id} wegnehmen` : `Karte ${t.id}`, free ? () => this.onRemove(t.at) : null);
  }

  /** Strecke (gpx.js) zeichnen oder entfernen (null). */
  setTrack(track) {
    this.track.setLatLngs(track ? track.segments.map((seg) => seg.map((p) => [p[1], p[0]])) : []);
  }

  /** Landmassen zum Anklicken: comps = [{ id, rings, dropped }] oder null (Anzeige schließen). */
  setLands(comps) {
    this.lands.clearLayers();
    for (const c of comps || []) {
      const poly = L.polygon(c.rings, {
        color: c.dropped ? '#0078BF' : '#1c7a4b', weight: c.dropped ? 1 : 2, dashArray: c.dropped ? '4 4' : null,
        fillColor: c.dropped ? '#0078BF' : '#1c7a4b', fillOpacity: c.dropped ? 0.45 : 0.14,
      });
      poly.bindTooltip(c.dropped ? 'ausgeblendet – antippen zum Einblenden' : 'antippen zum Ausblenden', { sticky: true, className: 'landTip' });
      poly.on('click', (ev) => { L.DomEvent.stopPropagation(ev); this.onLand(c); });
      poly.addTo(this.lands);
    }
  }

  /**
   * Karte auf den Ausschnitt stellen. jump: ohne Zoom-Bewegung – beim Seitenstart und wenn ein Auftrag geöffnet wird.
   * Solange die Bewegung läuft, überhört Leaflet jeden neuen Ausschnitt: Ein Auftrag von der Startseite kam bis 3.4.1
   * genau dann an, und die Karte blieb am zuletzt benutzten Ort stehen.
   */
  fitTo(plan, jump = false, free = null) {
    const pts = [...(plan.outer.length ? plan.outer : plan.inner), ...(free || []).flatMap((s) => s.ll)];
    // beim Anfügen müssen alle + frei liegen: oben die Umschalter, unten „Fertig“
    const opt = free ? { paddingTopLeft: [14, 62], paddingBottomRight: [14, 72] } : {};
    this.map.fitBounds(free ? L.latLngBounds(pts) : L.latLngBounds(pts).pad(0.12), jump ? { ...opt, animate: false } : opt);
  }

  viewCenter() {
    const c = this.map.getCenter().wrap();
    return { lat: c.lat, lon: c.lng };
  }

  invalidate() {
    setTimeout(() => this.map.invalidateSize(), 30);
  }
}
