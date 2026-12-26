// Where the map looks, always at the part of it that nothing covers.
import type { Map as MapLibre } from 'maplibre-gl';
import type { App } from '../core/app.ts';
import type { Active } from '../core/data.ts';
import { isPhone, side } from '../core/frame.ts';
import type { Pages } from '../ui/pages.ts';
import { ISLAND, islandFit } from './map.ts';
import { place } from './place.ts';

type P = [number, number];
const low = (q: string) => document.querySelector(`${q}:not([hidden])`)?.getBoundingClientRect().bottom ?? 0;
export class Camera {
  /** A flight is under way until then; nothing else steers the map meanwhile. */
  until = 0;
  private app: App;
  private map: MapLibre;
  private pages: Pages;
  constructor(app: App, pages: Pages) {
    this.app = app;
    this.map = app.map;
    this.pages = pages;
  }
  /** What is covered: rail and page on the left, on a phone the search box above and the sheet below. It asks where the sheet is going, not where it is on its way there. */
  padding = () => {
    const open = this.pages.shown,
      { el } = this.pages,
      phone = isPhone();
    return {
      top: phone ? 64 : 0,
      right: 0,
      left: side(open),
      bottom:
        phone && open
          ? Math.min(parseFloat(el.style.getPropertyValue('--sheet-h')) || el.offsetHeight, innerHeight * 0.5)
          : 0,
    };
  };
  private hold(ms: number) {
    this.until = performance.now() + ms + 50;
    return ms;
  }
  /** Where the camera should look: the 3D train when it is shown, otherwise its place on the national line. */
  of(a: Active): P {
    const { app, map } = this,
      s = app.micro?.shown.find((x) => x.a.run.key === a.run.key);
    if (!s) return place(app.data.net, a.run.train, a.where).p;
    // further out the middle of the train, close by its front; on a viaduct the aim is raised to the height of the train
    const f = 0.5 - 0.44 * Math.max(0, Math.min(1, (map.getZoom() - 16) / 2)),
      at = (k: 0 | 1 | 2) => s.head[k] + (s.tail[k] - s.head[k]) * f,
      lat = (Math.atan(Math.exp((0.5 - at(1)) * 2 * Math.PI)) * 360) / Math.PI - 90,
      lift = ((at(2) + 2) * Math.tan((map.getPitch() * Math.PI) / 180)) / 111320,
      b = (map.getBearing() * Math.PI) / 180;
    return [at(0) * 360 - 180 + (lift * Math.sin(b)) / Math.cos((lat * Math.PI) / 180), lat + lift * Math.cos(b)];
  }
  /** Brings all points into the open part of the map, below the search box and the row with TRA's notices. */
  fit(pts: P[]) {
    const { app, map } = this,
      xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]),
      pad = this.padding(),
      now = map.getPadding(),
      told = low('.notices'),
      phone = isPhone();
    app.follow = false;
    map.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      {
        padding: {
          top: Math.max(phone ? low('.search') + 24 : 48, told + 28) - now.top!,
          bottom: pad.bottom + (phone ? 88 : 40) - now.bottom!,
          left: pad.left + (phone ? 28 : 48) - now.left!,
          right: 68,
        },
        maxZoom: 13.5,
        pitch: 0,
        bearing: 0,
        duration: this.hold(850),
      },
    );
  }
  overview() {
    const now = this.map.getPadding(),
      p = islandFit().padding;
    this.map.fitBounds(ISLAND, {
      padding: {
        top: p.top - now.top!,
        bottom: p.bottom - now.bottom!,
        left: p.left - now.left!,
        right: p.right - now.right!,
      },
      pitch: 0,
      bearing: 0,
      duration: this.hold(900),
    });
  }
  /** Moves only if the page just opened covers the place. */
  reveal(at: P) {
    const p = this.map.project(at),
      pad = this.padding(),
      box = this.map.getContainer();
    if (
      p.x > pad.left + 24 &&
      p.x < box.clientWidth - 24 &&
      p.y > Math.max(pad.top, isPhone() ? low('.notices') : 0) + 24 &&
      p.y < box.clientHeight - pad.bottom - 24
    )
      return;
    this.map.easeTo({ center: at, padding: pad, duration: this.hold(500) });
  }
  /** To a train; `near`: down beside its front. */
  train(a: Active, near: boolean) {
    const { app, map } = this;
    if (!near) {
      map.easeTo({
        padding: this.padding(),
        center: this.of(a),
        zoom: Math.max(map.getZoom(), 11),
        duration: this.hold(700),
      });
      return;
    }
    const { q } = place(app.data.net, a.run.train, a.where),
      head = (Math.atan2(q[0] * Math.cos((map.getCenter().lat * Math.PI) / 180), q[1]) * 180) / Math.PI;
    map.flyTo({
      padding: this.padding(),
      center: this.of(a),
      zoom: isPhone() ? 19.2 : 19.8,
      pitch: 66,
      bearing: head + 180 + 32,
      duration: this.hold(map.getZoom() > 15 ? 900 : 2200),
    });
  }
  fly(to: Parameters<App['fly']>[0]) {
    this.map.flyTo({ padding: this.padding(), ...to, duration: this.hold(1000) });
  }
}
