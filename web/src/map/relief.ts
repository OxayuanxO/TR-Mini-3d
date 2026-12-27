// The third dimension of the base map: hills when seen from afar, houses when close. The railway is drawn on flat ground, so the hills sink back
// into the plane before the tracks appear.
import { ZOOM } from '../../../shared/config.ts';
import type { Map as MapLibre } from 'maplibre-gl';
import type { App } from '../core/app.ts';
import type { Active } from '../core/data.ts';
import { mixColor } from '../core/theme.ts';

const KEY = 'tra-houses',
  HIGH = 13.2,
  LOW = 11.6,
  UP = 1.5;
/** Houses grow out of the ground as the view comes closer. */
export const tall = (from = 14.7, to = 15.5) =>
  ['interpolate', ['linear'], ['zoom'], from, 0, to, ['coalesce', ['get', 'render_height'], 6]] as never;
export const houseColour = (base: string, dark: number) => {
  const top = dark > 0.5 ? '#435963' : '#dde3e1',
    low = mixColor(base, dark > 0.5 ? '#2c4048' : '#eceeea', 0.6);
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', 'render_height'], 6],
    4,
    low,
    24,
    mixColor(low, top, 0.6),
    80,
    mixColor(top, dark > 0.5 ? '#6f8791' : '#c4d2d8', 0.7),
  ] as never;
};
export class Relief {
  /** Whether houses are wanted in the ordinary view. */ on = localStorage.getItem(KEY) !== 'off';
  private app: App;
  private map: MapLibre;
  private look = '';
  private town = '';
  private lift = 0;
  private raised = false;
  private readonly calm = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  constructor(app: App, map: MapLibre) {
    this.app = app;
    this.map = map;
  }
  set(on: boolean) {
    this.on = on;
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'off');
  }
  /** `cab`: the train being looked out of; `deep`: well inside a tunnel; `glass`: the ground is see-through. */
  update(cab: Active | null, deep: boolean, glass: boolean) {
    const { map } = this,
      zoom = map.getZoom();
    if (!map.getLayer('building-3d')) return;
    this.hills(cab ? 99 : zoom);
    const show = cab ? !deep : this.on && !glass && zoom > ZOOM.houses && !!this.app.micro,
      look = show ? (cab ? 'cab' : 'map') : 'off';
    if (look !== this.look) {
      const was = this.look;
      this.look = look;
      map.setLayoutProperty('building-3d', 'visibility', show ? 'visible' : 'none');
      if (show && was !== look) {
        map.setPaintProperty('building-3d', 'fill-extrusion-opacity', cab ? 1 : 0.58);
        map.setPaintProperty(
          'building-3d',
          'fill-extrusion-height',
          cab ? ['coalesce', ['get', 'render_height'], 6] : tall(),
        );
        map.moveLayer('building-3d', cab && map.getLayer('micro') ? 'micro' : undefined);
      }
    }
    if (!show) return;
    const near = this.app.micro?.nearest ?? '',
      key = cab ? `${cab.run.key}${cab.where.kind === 'run' ? cab.where.from : cab.where.at}` : near;
    if (!key || key === this.town) return;
    this.town = key;
    // houses the tracks run through (stations, mostly) are left out, or they would hide the platforms
    const { net } = this.app.data,
      legs: string[] = [];
    if (cab) {
      const c = cab.run.train.calls,
        i = cab.where.kind === 'run' ? cab.where.from : cab.where.at;
      for (let k = Math.max(1, i); k < Math.min(c.length, i + 3); k++) legs.push(`${c[k - 1].c}>${c[k].c}`);
    } else
      for (const a of [near, ...net.neighbours(near)])
        for (const b of net.neighbours(a)) if (!legs.includes(`${b}>${a}`)) legs.push(`${a}>${b}`);
    const line = legs.map((k) => net.section.get(k)?.s.p).filter((p) => p !== undefined);
    if (line.length)
      map.setFilter('building-3d', ['>', ['distance', { type: 'MultiLineString', coordinates: line }], 13] as never);
  }
  /** Hills stand up when the map is tilted and seen from far enough. */
  private hills(zoom: number) {
    const { map } = this;
    if (this.calm || !map.getSource('dem') || !map.getSource('spot')) return;
    const h =
        UP *
        Math.max(0, Math.min(1, (HIGH - zoom) / (HIGH - LOW))) *
        Math.max(0, Math.min(1, (map.getPitch() - 12) / 18)),
      t = map.terrain;
    if (Math.abs(h - this.lift) < 0.02 && (h === 0) === (this.lift === 0)) return;
    this.lift = h;
    if (!h) {
      if (this.raised) {
        this.raised = false;
        map.setTerrain(null);
      }
      return;
    }
    if (!this.raised || !t) {
      this.raised = true;
      map.setTerrain({ source: 'dem', exaggeration: h });
      return;
    }
    t.exaggeration = h;
    t.resetElevationCache?.();
    map.triggerRepaint();
  }
}
