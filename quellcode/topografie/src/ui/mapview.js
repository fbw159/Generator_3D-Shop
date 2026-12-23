// mapview.js – Kartenansicht der Topografie (Leaflet): Ausschnitt mit gebogenen Kanten (große Karten sind auf der
// Webkarte verzerrt), Mittelpunkt, Markierung, Strecke und Landmassen zum Anklicken.
import L from 'leaflet';

const TILES = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opt: { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>' },
  },
  bm: {
    name: 'basemap.de (nur Deutschland)',
    url: 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
    opt: { maxZoom: 18, attribution: '© <a href="https://basemap.de" target="_blank" rel="noopener">basemap.de / BKG</a> (CC BY 4.0)' },
  },
};
const SYM = { heart: '♥', star: '★', dot: '●', pin: '📍' };

export class MapView {
  constructor(el, { onCenter, onMark, onLand, center }) {
    this.onCenter = onCenter;
    this.onMark = onMark;
    this.onLand = onLand;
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

  setSelection(plan, params) {
    this.inner.setLatLngs(plan.inner);
    this.outer.setLatLngs(params.frame.enabled ? plan.outer : []);
    this.center.setLatLng([params.center.lat, params.center.lon]);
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
  fitTo(plan, jump = false) {
    this.map.fitBounds(L.latLngBounds(plan.outer.length ? plan.outer : plan.inner).pad(0.12), jump ? { animate: false } : {});
  }

  viewCenter() {
    const c = this.map.getCenter().wrap();
    return { lat: c.lat, lon: c.lng };
  }

  invalidate() {
    setTimeout(() => this.map.invalidateSize(), 30);
  }
}
