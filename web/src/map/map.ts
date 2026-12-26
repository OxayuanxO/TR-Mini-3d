import {
  Map as MapLibre,
  AttributionControl,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Net } from '../../../shared/model/engine.ts';
import { houseColour, tall } from './relief.ts';
import { ground, pal, scene } from '../core/theme.ts';
import coast from '../../../data/coast.json';
import { URLS } from '../../../shared/config.ts';
import { hillsAt, HILLS_FROM } from '../../../shared/hills.ts';

setWorkerUrl(new URL(workerUrl, location.href).href);
const omt = (id: string, type: 'fill' | 'line' | 'fill-extrusion', layer: string, paint: object, extra: object = {}) =>
  ({ id, type, source: 'omt', 'source-layer': layer, paint, ...extra }) as never;
/** A deliberately faint base map: land, water, and roads only when close. Tiles need no key. */
const style = (PAPER = pal.map.paper, WATER = pal.map.water): StyleSpecification => ({
  version: 8,
  sources: {
    sea: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [100, 5],
              [100, 45],
              [145, 45],
              [145, 5],
              [100, 5],
            ],
            ...(coast as [number, number][][]),
          ],
        },
      },
    },
    omt: {
      type: 'vector',
      url: `${URLS.tiles}/planet`,
      attribution:
        '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'paper', type: 'background', paint: { 'background-color': PAPER } },
    // our own small outline of the island, until the first tiles are there and when there is no network
    {
      id: 'sea',
      type: 'fill',
      source: 'sea',
      maxzoom: 11,
      paint: {
        'fill-color': WATER,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 1, 11, 0],
        'fill-antialias': false,
      },
    },
    omt(
      'town',
      'fill',
      'landuse',
      { 'fill-color': pal.map.town, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 0.9] },
      {
        filter: [
          'in',
          ['get', 'class'],
          [
            'literal',
            ['residential', 'commercial', 'industrial', 'retail', 'school', 'university', 'hospital', 'railway'],
          ],
        ],
      },
    ),
    omt('farm', 'fill', 'landcover', { 'fill-color': pal.map.farm }, { filter: ['==', ['get', 'class'], 'farmland'] }),
    omt(
      'grass',
      'fill',
      'landcover',
      { 'fill-color': pal.map.grass },
      { filter: ['in', ['get', 'class'], ['literal', ['grass', 'wetland']]] },
    ),
    omt(
      'sand',
      'fill',
      'landcover',
      { 'fill-color': pal.map.sand },
      { filter: ['in', ['get', 'class'], ['literal', ['sand', 'rock']]] },
    ),
    omt(
      'wood',
      'fill',
      'landcover',
      { 'fill-color': pal.map.wood, 'fill-opacity': 0.85 },
      { filter: ['==', ['get', 'class'], 'wood'] },
    ),
    omt('water', 'fill', 'water', { 'fill-color': WATER }),
    omt('river', 'line', 'waterway', { 'line-color': WATER, 'line-width': 1 }, { minzoom: 9 }),
    omt(
      'road-minor',
      'line',
      'transportation',
      { 'line-color': pal.map.road, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 0.6, 18, 10] },
      { minzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'track']]] },
    ),
    omt(
      'road-major',
      'line',
      'transportation',
      { 'line-color': pal.map.road, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 9, 0.5, 18, 18] },
      { minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary']]] },
    ),
    omt(
      'building',
      'fill',
      'building',
      { 'fill-color': pal.map.building, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, 0.9] },
      { minzoom: 14 },
    ),
    // shown by relief.ts: solid from a cab, half see-through elsewhere, so that no train is hidden
    omt(
      'building-3d',
      'fill-extrusion',
      'building',
      {
        'fill-extrusion-color': houseColour(pal.map.building, 0),
        'fill-extrusion-height': tall(),
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 1,
      },
      { minzoom: 14, layout: { visibility: 'none' } },
    ),
    omt(
      'county',
      'line',
      'boundary',
      { 'line-color': pal.map.county, 'line-width': 0.7, 'line-dasharray': [3, 3] },
      { minzoom: 7, filter: ['==', ['get', 'admin_level'], 4] },
    ),
  ],
});

/** The part of the world the site is about, and the room its frame takes. */
export const ISLAND: [[number, number], [number, number]] = [
    [119.6, 21.85],
    [122.2, 25.35],
  ],
  islandFit = () => ({
    padding: { top: innerWidth <= 760 ? 116 : 34, bottom: innerWidth <= 760 ? 96 : 62, left: 12, right: 12 },
  });
export function createMap(
  net: Net,
  camera?: { center: [number, number]; zoom: number; bearing: number; pitch: number },
): MapLibre {
  const map = new MapLibre({
    container: 'map',
    style: style(),
    attributionControl: false,
    maxPitch: 75,
    minZoom: 5.5,
    maxZoom: 23.5,
    pixelRatio: Math.min(devicePixelRatio || 1, 2),
    canvasContextAttributes: { antialias: true },
    transformRequest: (url) => {
      const own = hillsAt(url);
      return { url: own ? new URL(own, document.baseURI).href : url };
    },
    ...(camera ?? { bounds: ISLAND, fitBoundsOptions: islandFit() }),
  });
  map.addControl(new AttributionControl({ compact: true, customAttribution: '臺鐵開放資料' }), 'top-right');
  map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
  // the rough outline steps back once there are tiles, and returns where they fail to come
  let bare = false;
  map.on('error', (e) => {
    if ((e as { sourceId?: string }).sourceId === 'omt') bare = true;
    else if (e.error) console.warn(e.error.message);
  });
  map.on('idle', () => {
    const v = bare ? 'visible' : 'none';
    if (map.getLayer('sea') && map.getLayoutProperty('sea', 'visibility') !== v)
      map.setLayoutProperty('sea', 'visibility', v);
  });
  addEventListener('online', () => {
    if (bare) {
      bare = false;
      map.refreshTiles('omt');
      map.refreshTiles('dem');
    }
  });
  map.on('load', () => {
    if (innerWidth <= 760)
      document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    const line = (single: boolean) => ({
      type: 'FeatureCollection' as const,
      features: net.data.sections
        .filter((s) => s.single === single)
        .map((s) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'LineString' as const, coordinates: s.p },
        })),
    });
    map.addSource('double', { type: 'geojson', data: line(false) });
    map.addSource('single', { type: 'geojson', data: line(true) });
    const fade = (v: number) => ['interpolate', ['linear'], ['zoom'], 15, v, 16, 0] as never,
      wide = (a: number, b: number) => ['interpolate', ['linear'], ['zoom'], 6, a, 14, b] as never;
    // Double track is drawn as two lines, single track as one: the same convention as a working diagram.
    map.addLayer({
      id: 'double',
      type: 'line',
      maxzoom: 16,
      source: 'double',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.map.rail, 'line-width': wide(2.6, 6), 'line-opacity': fade(0.9) },
    });
    map.addLayer({
      id: 'double-core',
      type: 'line',
      maxzoom: 16,
      source: 'double',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.map.paper, 'line-width': wide(0.8, 2.8), 'line-opacity': fade(1) },
    });
    map.addLayer({
      id: 'single',
      type: 'line',
      maxzoom: 16,
      source: 'single',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': pal.map.rail, 'line-width': wide(1.2, 2.4), 'line-opacity': fade(0.9) },
    });
    // the journey picked in 乘車查詢
    map.addSource('trip', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer(
      {
        id: 'trip-edge',
        type: 'line',
        maxzoom: 16,
        source: 'trip',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': pal.map.paper, 'line-width': wide(8, 18), 'line-opacity': fade(0.95) },
      },
      'double',
    );
    map.addLayer(
      {
        id: 'trip-line',
        type: 'line',
        maxzoom: 16,
        source: 'trip',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': wide(5, 13), 'line-opacity': fade(0.6) },
      },
      'double',
    );
    // the way of the selected train (filled from course.ts): what it has done, what lies ahead, and what is cancelled
    map.addSource('course', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const part = (k: string) => ['==', ['get', 'kind'], k] as never,
      gone = (v: number) => ['interpolate', ['linear'], ['zoom'], 14.6, v, 15.6, 0] as never,
      round = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({
      id: 'course-done',
      type: 'line',
      maxzoom: 15.6,
      source: 'course',
      filter: part('done'),
      layout: round,
      paint: { 'line-color': ['get', 'color'], 'line-width': wide(2.6, 6), 'line-opacity': gone(0.32) },
    });
    map.addLayer({
      id: 'course-edge',
      type: 'line',
      maxzoom: 15.6,
      source: 'course',
      filter: part('ahead'),
      layout: round,
      paint: { 'line-color': pal.map.paper, 'line-width': wide(7, 13), 'line-opacity': gone(1) },
    });
    map.addLayer({
      id: 'course-ahead',
      type: 'line',
      maxzoom: 15.6,
      source: 'course',
      filter: part('ahead'),
      layout: round,
      paint: { 'line-color': ['get', 'color'], 'line-width': wide(4, 8), 'line-opacity': gone(1) },
    });
    map.addLayer({
      id: 'course-off',
      type: 'line',
      maxzoom: 15.6,
      source: 'course',
      filter: part('off'),
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': pal.off, 'line-width': wide(4, 8), 'line-dasharray': [1.2, 1], 'line-opacity': gone(1) },
    });
    // stretches a current notice closes or disrupts (filled from notices.ts): a wide pale band and a dashed line over the rails
    map.addSource('incident', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'incident-band',
      type: 'line',
      source: 'incident',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': wide(9, 22), 'line-opacity': 0.28 },
    });
    map.addLayer({
      id: 'incident-line',
      type: 'line',
      source: 'incident',
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': wide(3, 6), 'line-dasharray': [1.2, 1] },
    });
    // how far off the blue dot may be (here.ts); the dot itself lies over the map
    map.addSource('here', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'here-area',
      type: 'fill',
      source: 'here',
      paint: { 'fill-color': '#1580ff', 'fill-opacity': 0.13 },
    });
    map.addLayer({
      id: 'here-edge',
      type: 'line',
      source: 'here',
      paint: { 'line-color': '#1580ff', 'line-width': 1.2, 'line-opacity': 0.45 },
    });
    // hills: open elevation tiles, no key; in Taiwan they hold SRTM and GMTED2010. Up to zoom level 10 they come with the site (shared/hills.ts), a tenth of the size;
    // the finer ones, ten times as heavy each, are left out on phones
    map.addSource('dem', {
      type: 'raster-dem',
      tiles: [`${HILLS_FROM}{z}/{x}/{y}.png`],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: Math.min(screen.width, screen.height) <= 760 ? 10 : 12,
      attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">地形 USGS</a>',
    });
    map.addLayer(
      {
        id: 'hills',
        type: 'hillshade',
        source: 'dem',
        maxzoom: 15,
        paint: {
          'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 6, 0.42, 11, 0.34, 13, 0.2, 15, 0],
          'hillshade-shadow-color': pal.map.shade,
          'hillshade-highlight-color': '#ffffff',
          'hillshade-accent-color': pal.map.shade,
          'hillshade-illumination-direction': 320,
        },
      } as never,
      'water',
    );
    // the place picked in 拍車助手
    map.addSource('spot', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'spot-ring',
      type: 'circle',
      source: 'spot',
      paint: {
        'circle-radius': 15,
        'circle-color': '#f2bd3b',
        'circle-opacity': 0.28,
        'circle-stroke-color': '#b4122f',
        'circle-stroke-width': 2.5,
      },
    });
    map.addLayer({
      id: 'spot-dot',
      type: 'circle',
      source: 'spot',
      paint: {
        'circle-radius': 4,
        'circle-color': '#b4122f',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    });
    for (const id of Object.keys(OWN)) hush(map, id, true);
  });
  return map;
}
/** What a source of our own shows. Its layers are switched off while there is nothing in it, or the map would work out tiles for it in every picture. */
export function put(map: MapLibre, source: string, features: object[]): boolean {
  const src = map.getSource(source) as GeoJSONSource | undefined;
  if (!src) return false;
  src.setData({ type: 'FeatureCollection', features: features as never });
  hush(map, source, !features.length);
  return true;
}
const OWN: Record<string, string[]> = {
  trip: ['trip-edge', 'trip-line'],
  course: ['course-done', 'course-edge', 'course-ahead', 'course-off'],
  incident: ['incident-band', 'incident-line'],
  here: ['here-area', 'here-edge'],
  spot: ['spot-ring', 'spot-dot'],
};
function hush(map: MapLibre, source: string, off: boolean) {
  const v = off ? 'none' : 'visible';
  for (const id of OWN[source])
    if ((map.getLayoutProperty(id, 'visibility') ?? 'visible') !== v) map.setLayoutProperty(id, 'visibility', v);
}
/** Paints the base map for a given darkness, 0 day to 1 night, without reloading tiles; a low sun warms it a little. */
export function paintGround(map: MapLibre, dark: number, low = 0) {
  const m = ground(dark, low),
    set = (id: string, k: string, v: unknown) => {
      if (map.getLayer(id)) map.setPaintProperty(id, k as never, v as never);
    };
  set('paper', 'background-color', m.paper);
  set('sea', 'fill-color', m.water);
  set('wood', 'fill-color', m.wood);
  set('grass', 'fill-color', m.grass);
  set('farm', 'fill-color', m.farm);
  set('sand', 'fill-color', m.sand);
  set('town', 'fill-color', m.town);
  set('hills', 'hillshade-shadow-color', m.shade);
  set('hills', 'hillshade-accent-color', m.shade);
  set('hills', 'hillshade-highlight-color', dark > 0.5 ? '#24363d' : '#ffffff');
  set('water', 'fill-color', m.water);
  set('river', 'line-color', m.water);
  set('road-minor', 'line-color', m.road);
  set('road-major', 'line-color', m.road);
  set('building', 'fill-color', m.building);
  set('building-3d', 'fill-extrusion-color', houseColour(m.building, dark));
  set('county', 'line-color', m.county);
  set('trip-edge', 'line-color', m.paper);
  set('course-edge', 'line-color', m.paper);
  set('course-off', 'line-color', scene.off);
  set('double', 'line-color', m.rail);
  set('double-core', 'line-color', m.paper);
  set('single', 'line-color', m.rail);
}
