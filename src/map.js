// La mappa: MapLibre + tessere OpenFreeMap (gratuite, senza chiave).
import maplibregl from 'maplibre-gl';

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

const LOCALE = {
  'NavigationControl.ResetBearing': 'Orienta la mappa a nord',
  'NavigationControl.ZoomIn': 'Avvicina',
  'NavigationControl.ZoomOut': 'Allontana',
  'GeolocateControl.FindMyLocation': 'Mostra la mia posizione',
  'GeolocateControl.LocationNotAvailable': 'Posizione non disponibile',
};

export function createMap(el, { bbox, loadBenches, onBench, onReport, onEmpty, onZoom }) {
  const map = new maplibregl.Map({
    container: el, style: STYLE, bounds: bbox, fitBoundsOptions: { padding: 20 },
    attributionControl: { compact: true }, locale: LOCALE,
  });
  // Bussola: l'ago segue la rotazione della mappa; un tocco la riporta a nord.
  map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
  map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');

  let ready = false, placing = false, timer;
  let benches = new Map(), reports = new Map(), pendingReports = null;

  map.on('load', () => {
    map.addSource('benches', { type: 'geojson', data: EMPTY });
    map.addSource('reports', { type: 'geojson', data: EMPTY });
    map.addSource('acc', { type: 'geojson', data: EMPTY });
    map.addSource('route', { type: 'geojson', data: EMPTY });
    map.addSource('me', { type: 'geojson', data: EMPTY });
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
        'circle-color': '#1e4d3a',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3.5, 18, 8],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: 'reports', type: 'circle', source: 'reports',
      paint: {
        'circle-color': ['case',
          ['in', ['get', 'type'], ['literal', ['rotta', 'rimossa']]], '#d6402b',
          ['==', ['get', 'status'], 'verificata'], '#2f8a55',
          '#f2a900'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4, 18, 10],
        'circle-stroke-color': '#14211c', 'circle-stroke-width': 1.5,
      },
    });
    // Panchina evidenziata (la più vicina o quella scelta)
    map.addLayer({
      id: 'target', type: 'circle', source: 'route', filter: ['==', ['get', 'role'], 'target'],
      paint: { 'circle-radius': 13, 'circle-color': 'rgba(242,169,0,0.25)', 'circle-stroke-color': '#f2a900', 'circle-stroke-width': 3 },
    });
    map.addLayer({
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-radius': 7, 'circle-color': '#3d7bd9', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 },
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
      map.getSource('benches').setData(fc(rows.map(r => point(r.lon, r.lat, { id: r.id }))));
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
    map.getSource('reports').setData(fc(list.map(r => point(r.lon, r.lat, { id: r.id, type: r.type, status: r.status }))));
  }

  return {
    setReports,
    rememberBench: b => benches.set(b.id, b),
    center: () => { const c = map.getCenter(); return [c.lng, c.lat]; },
    flyTo: (lon, lat, zoom = 18) => map.flyTo({ center: [lon, lat], zoom, speed: 1.6 }),
    jumpTo: (lon, lat, zoom = 19) => map.jumpTo({ center: [lon, lat], zoom }),
    fitBbox: bbox => map.fitBounds(bbox, { padding: 20, duration: 1200 }),
    showAccuracy: (lon, lat, acc) => ready && map.getSource('acc').setData(circle(lon, lat, acc)),
    clearAccuracy: () => ready && map.getSource('acc').setData(EMPTY),
    showMe: (lon, lat) => ready && map.getSource('me').setData(fc([point(lon, lat)])),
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
