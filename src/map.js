// La mappa: MapLibre + tessere OpenFreeMap (gratuite, senza chiave).
import maplibregl from 'maplibre-gl';
import { t } from './i18n.js';

const STYLE = import.meta.env.VITE_MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty';
export const MIN_BENCH_ZOOM = 14;

const EMPTY = { type: 'FeatureCollection', features: [] };
const point = (lon, lat, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });
const fc = features => ({ type: 'FeatureCollection', features });

function circle(lon, lat, meters, steps = 48) {
  const dLat = meters / 111320, dLon = meters / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring = Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI;
    return [lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]);
}

const NAV_LABELS = {
  it: { 'NavigationControl.ResetBearing': 'Orienta la mappa a nord', 'NavigationControl.ZoomIn': 'Avvicina', 'NavigationControl.ZoomOut': 'Allontana' },
  fr: { 'NavigationControl.ResetBearing': 'Orienter la carte vers le nord', 'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer' },
  en: { 'NavigationControl.ResetBearing': 'Point the map north', 'NavigationControl.ZoomIn': 'Zoom in', 'NavigationControl.ZoomOut': 'Zoom out' },
  de: { 'NavigationControl.ResetBearing': 'Karte nach Norden ausrichten', 'NavigationControl.ZoomIn': 'Vergrößern', 'NavigationControl.ZoomOut': 'Verkleinern' },
};

// Pulsante "centra su di me" nello stesso stile dei controlli di MapLibre.
class LocateControl {
  constructor(onClick) { this.onClick = onClick; }
  onAdd() {
    this.el = document.createElement('div');
    this.el.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    this.el.innerHTML = `<button type="button" class="locate-btn" title="${t('locate')}" aria-label="${t('locate')}">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg></button>`;
    this.el.querySelector('button').addEventListener('click', () => this.onClick());
    return this.el;
  }
  onRemove() { this.el.remove(); }
}

export function createMap(el, { center, zoom, lang, loadBenches, onBench, onReport, onEmpty, onZoom, onLocate }) {
  const map = new maplibregl.Map({
    container: el, style: STYLE, center, zoom,
    attributionControl: { compact: true }, locale: NAV_LABELS[lang] || NAV_LABELS.en,
  });
  // Bussola: l'ago segue la rotazione della mappa; un tocco la riporta a nord.
  map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
  map.addControl(new LocateControl(() => onLocate?.()), 'top-right');

  // Pallino blu "Sei qui"
  const meEl = document.createElement('div');
  meEl.className = 'me-marker';
  meEl.innerHTML = `<span class="me-dot"></span><span class="me-label">${t('me.here')}</span>`;
  const meMarker = new maplibregl.Marker({ element: meEl, anchor: 'center' });
  let meShown = false;

  let ready = false, placing = false, timer;
  let benches = new Map(), reports = new Map(), pendingReports = null;

  map.on('load', () => {
    map.addSource('benches', { type: 'geojson', data: EMPTY });
    map.addSource('reports', { type: 'geojson', data: EMPTY });
    map.addSource('acc', { type: 'geojson', data: EMPTY });
    map.addSource('route', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': '#3d7bd9', 'fill-opacity': 0.15 } });
    map.addLayer({ id: 'acc-line', type: 'line', source: 'acc', paint: { 'line-color': '#3d7bd9', 'line-width': 1.5 } });
    map.addLayer({
      id: 'route', type: 'line', source: 'route',
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': '#1f3c78', 'line-width': 3, 'line-dasharray': [1, 2] },
    });
    map.addLayer({
      id: 'benches', type: 'circle', source: 'benches', minzoom: MIN_BENCH_ZOOM - 0.5,
      paint: {
        // verde = ok · arancio = danneggiata · grigio = non più presente
        'circle-color': ['match', ['get', 'state'], 'rotta', '#e07b00', 'rimossa', '#8f9893', '#1e4d3a'],
        'circle-opacity': ['match', ['get', 'state'], 'rimossa', 0.75, 1],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3.5, 18, 8],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: 'reports', type: 'circle', source: 'reports',
      paint: {
        // in attesa: ambra (rosso se è un problema) · nuove panchine verificate: colore del loro stato
        'circle-color': ['case',
          ['==', ['get', 'status'], 'verifica'],
          ['case', ['in', ['get', 'type'], ['literal', ['rotta', 'rimossa']]], '#d6402b', '#f2a900'],
          ['==', ['get', 'state'], 'rotta'], '#e07b00',
          ['==', ['get', 'state'], 'rimossa'], '#8f9893',
          '#2f8a55'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4, 18, 10],
        'circle-stroke-color': '#14211c', 'circle-stroke-width': 1.5,
      },
    });
    // Panchina evidenziata (la più vicina o quella scelta)
    map.addLayer({
      id: 'target', type: 'circle', source: 'route', filter: ['==', ['get', 'role'], 'target'],
      paint: { 'circle-radius': 13, 'circle-color': 'rgba(242,169,0,0.25)', 'circle-stroke-color': '#f2a900', 'circle-stroke-width': 3 },
    });
    ready = true;
    if (pendingReports) setReports(pendingReports);
    refresh();
  });

  async function refresh() {
    const z = map.getZoom();
    onZoom?.(z);
    if (!ready || z < MIN_BENCH_ZOOM) return;
    const b = map.getBounds();
    try {
      const rows = await loadBenches([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
      for (const r of rows) benches.set(r.id, r);
      map.getSource('benches').setData(fc(rows.map(r => point(r.lon, r.lat, { id: r.id, state: r.state || '' }))));
    } catch (e) {
      console.error('Caricamento panchine non riuscito', e);
    }
  }
  map.on('moveend', () => { clearTimeout(timer); timer = setTimeout(refresh, 250); });

  map.on('click', e => {
    if (!ready || placing) return;
    const p = 14, box = [[e.point.x - p, e.point.y - p], [e.point.x + p, e.point.y + p]];
    const [f] = map.queryRenderedFeatures(box, { layers: ['reports', 'benches'] });
    if (!f) return onEmpty?.();
    if (f.layer.id === 'reports') onReport?.(reports.get(f.properties.id));
    else onBench?.(benches.get(f.properties.id));
  });

  function setReports(list) {
    reports = new Map(list.map(r => [r.id, r]));
    if (!ready) { pendingReports = list; return; }
    map.getSource('reports').setData(fc(list.map(r => point(r.lon, r.lat, { id: r.id, type: r.type, status: r.status, state: r.state || '' }))));
  }

  return {
    setReports,
    rememberBench: b => benches.set(b.id, b),
    reload: () => refresh(),
    center: () => { const c = map.getCenter(); return [c.lng, c.lat]; },
    flyTo: (lon, lat, zoom = 18) => map.flyTo({ center: [lon, lat], zoom, speed: 1.6 }),
    jumpTo: (lon, lat, zoom = 19) => map.jumpTo({ center: [lon, lat], zoom }),
    fitBbox: bbox => map.fitBounds(bbox, { padding: 20, duration: 1200 }),
    goTo: (center, zoom) => map.flyTo({ center, zoom, speed: 1.8 }),
    showAccuracy: (lon, lat, acc) => ready && map.getSource('acc').setData(circle(lon, lat, acc)),
    clearAccuracy: () => ready && map.getSource('acc').setData(EMPTY),
    showMe(lon, lat) {
      meMarker.setLngLat([lon, lat]);
      if (!meShown) { meMarker.addTo(map); meShown = true; }
    },
    // Linea tratteggiata da me alla panchina, e inquadratura di entrambi.
    showRoute(from, to) {
      if (!ready) return;
      const features = [point(to[0], to[1], { role: 'target' })];
      if (from) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [from, to] } });
      map.getSource('route').setData(fc(features));
      if (from) {
        const pad = Math.min(120, Math.round(Math.min(el.clientWidth, el.clientHeight) / 4));
        map.fitBounds([[Math.min(from[0], to[0]), Math.min(from[1], to[1])], [Math.max(from[0], to[0]), Math.max(from[1], to[1])]],
          { padding: { top: pad, left: pad, right: pad, bottom: pad + 140 }, maxZoom: 18, duration: 1200 });
      }
    },
    clearRoute: () => ready && map.getSource('route').setData(EMPTY),
    setPlacing: v => { placing = v; },
    onMove: cb => map.on('move', cb),
    offMove: cb => map.off('move', cb),
    onMoveEnd: cb => map.on('moveend', cb),
    resize: () => map.resize(),
  };
}
