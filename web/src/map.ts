import { Map as MapLibre, AttributionControl, NavigationControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Net } from '../../shared/engine.ts';
import { onTheme, pal } from './theme.ts';

setWorkerUrl(new URL(workerUrl, location.href).href);
const omt = (id: string, type: 'fill' | 'line', layer: string, paint: object, extra: object = {}) => ({ id, type, source: 'omt', 'source-layer': layer, paint, ...extra }) as never;
/** A deliberately faint base map: land, water, and roads only when close. Tiles need no key. */
const style = (PAPER = pal.map.paper, WATER = pal.map.water): StyleSpecification => ({
  version: 8,
  sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } },
  layers: [
    { id: 'paper', type: 'background', paint: { 'background-color': PAPER } },
    omt('wood', 'fill', 'landcover', { 'fill-color': pal.map.wood, 'fill-opacity': 0.8 }, { filter: ['==', ['get', 'class'], 'wood'] }),
    omt('water', 'fill', 'water', { 'fill-color': WATER }),
    omt('river', 'line', 'waterway', { 'line-color': WATER, 'line-width': 1 }, { minzoom: 9 }),
    omt('road-minor', 'line', 'transportation', { 'line-color': pal.map.road, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 0.6, 18, 10] }, { minzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'track']]] }),
    omt('road-major', 'line', 'transportation', { 'line-color': pal.map.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 0.5, 18, 18] }, { minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]] }),
    omt('building', 'fill', 'building', { 'fill-color': pal.map.building, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, 0.9] }, { minzoom: 14 }),
    omt('county', 'line', 'boundary', { 'line-color': pal.map.county, 'line-width': 0.7, 'line-dasharray': [3, 3] }, { minzoom: 7, filter: ['==', ['get', 'admin_level'], 4] }),
  ],
});

export function createMap(net: Net, camera?: { center: [number, number]; zoom: number; bearing: number; pitch: number }): MapLibre {
  const map = new MapLibre({ container: 'map', style: style(), attributionControl: false, maxPitch: 75, minZoom: 5.5, maxZoom: 20.5, canvasContextAttributes: { antialias: true }, ...(camera ?? { bounds: [[119.6, 21.85], [122.2, 25.35]], fitBoundsOptions: { padding: { top: 34, bottom: 62, left: 12, right: 12 } } }) });
  map.addControl(new AttributionControl({ compact: true, customAttribution: '臺鐵開放資料' }), 'top-right');
  map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
  map.on('load', () => {
    if (innerWidth <= 760) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    const line = (single: boolean) => ({ type: 'FeatureCollection' as const, features: net.data.sections.filter((s) => s.single === single).map((s) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: s.p } })) });
    map.addSource('double', { type: 'geojson', data: line(false) });
    map.addSource('single', { type: 'geojson', data: line(true) });
    const fade = (v: number) => ['interpolate', ['linear'], ['zoom'], 15, v, 16, 0] as never, wide = (a: number, b: number) => ['interpolate', ['linear'], ['zoom'], 6, a, 14, b] as never;
    // Double track is drawn as two lines, single track as one: the same convention as a working diagram.
    map.addLayer({ id: 'double', type: 'line', source: 'double', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.map.rail, 'line-width': wide(2.6, 6), 'line-opacity': fade(0.9) } });
    map.addLayer({ id: 'double-core', type: 'line', source: 'double', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.map.paper, 'line-width': wide(0.8, 2.8), 'line-opacity': fade(1) } });
    repaint();
    map.addLayer({ id: 'single', type: 'line', source: 'single', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.map.rail, 'line-width': wide(1.2, 2.4), 'line-opacity': fade(0.9) } });
    // stretches a current notice closes or disrupts (filled from notices.ts): a wide pale band and a dashed line over the rails
    map.addSource('incident', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'incident-band', type: 'line', source: 'incident', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': wide(9, 22), 'line-opacity': 0.28 } });
    map.addLayer({ id: 'incident-line', type: 'line', source: 'incident', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': wide(3, 6), 'line-dasharray': [1.2, 1] } });
  });
  // the base map follows the theme without reloading tiles
  const repaint = () => { const m = pal.map, set = (id: string, k: string, v: string) => { if (map.getLayer(id)) map.setPaintProperty(id, k as never, v as never); };
    set('paper', 'background-color', m.paper); set('wood', 'fill-color', m.wood); set('water', 'fill-color', m.water); set('river', 'line-color', m.water); set('road-minor', 'line-color', m.road); set('road-major', 'line-color', m.road);
    set('building', 'fill-color', m.building); set('county', 'line-color', m.county); set('double', 'line-color', m.rail); set('double-core', 'line-color', m.paper); set('single', 'line-color', m.rail); };
  onTheme(() => { if (map.isStyleLoaded()) repaint(); else map.once('idle', repaint); });
  return map;
}
