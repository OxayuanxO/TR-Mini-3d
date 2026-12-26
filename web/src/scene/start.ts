// The 3D view is fetched only once someone zooms in, and the ground turns to glass where the railway runs below it.
import { ZOOM } from '../../../shared/config.ts';
import type { App } from '../core/app.ts';
import { Departures } from '../core/departures.ts';
import { missing } from '../live/errors.ts';
import type { MacroView } from '../map/macro.ts';
import { glassKey } from '../ui/keys.ts';
import type { Micro } from './micro.ts';

export class Models {
  readonly key: HTMLButtonElement;
  private app: App;
  private labels: typeof import('./microlabels.ts') | null = null;
  private loading = false;
  /** Not before this time again, after it could not be fetched. */
  private again = 0;
  /** A choice by hand holds until the railway goes below the ground or comes up. */
  private free = true;
  private deep = false;
  constructor(app: App) {
    this.app = app;
    this.key = glassKey(() => {
      this.free = false;
      this.glass(!app.micro!.glass);
    });
  }
  private glass(on: boolean) {
    const { map, micro } = this.app;
    if (!micro) return;
    micro.glass = on;
    this.key.setAttribute('aria-pressed', String(on));
    for (const [id, prop, v] of [
      ['building', 'fill-opacity', on ? 0.15 : 0.9],
      ['road-minor', 'line-opacity', on ? 0.3 : 1],
      ['road-major', 'line-opacity', on ? 0.3 : 1],
    ] as const)
      if (map.getLayer(id)) map.setPaintProperty(id, prop, v);
  }
  async load() {
    const { app } = this,
      { map, data } = app;
    if (this.loading || map.getZoom() < ZOOM.load || !map.getSource('spot') || performance.now() < this.again) return;
    this.loading = true;
    try {
      const [m, l] = await Promise.all([import('./micro.ts'), import('./microlabels.ts')]);
      this.labels = l;
      const layer: Micro = new m.Micro(data, data.rolling);
      map.addLayer(layer as never);
      map.addLayer(layer.top as never);
      app.micro = layer;
      const due = (app.due = new Departures(app));
      layer.feed = (code, track) => due.at(code, track);
      app.sky.onchange((x) => layer.light(x));
    } catch (e) {
      this.loading = false;
      this.again = performance.now() + 20_000;
      app.toast(missing('3D 畫面', e, '等一下會再試'));
    }
  }
  /** After the trains were placed: whether one can see through the ground. */
  ground(zoom: number) {
    const micro = this.app.micro!;
    if (micro.deep !== this.deep) {
      this.deep = micro.deep;
      this.free = true;
    }
    this.key.hidden = zoom < ZOOM.near;
    if (this.free && zoom >= ZOOM.near && this.deep !== micro.glass) this.glass(this.deep);
  }
  names(macro: MacroView) {
    this.labels!.microLabels(this.app, this.app.micro!, macro);
  }
}
