// What lies under a finger or the mouse, and what a tap on it does.
import { ZOOM } from '../../../shared/config.ts';
import type { App } from '../core/app.ts';
import type { Edge } from '../scene/station/panel.ts';
import { HoverTip } from '../ui/hover.ts';
import type { Camera } from './camera.ts';
import type { MacroView } from './macro.ts';

export class Taps {
  readonly tip: HoverTip;
  private app: App;
  private macro: MacroView;
  constructor(app: App, macro: MacroView, camera: Camera) {
    this.app = app;
    this.macro = macro;
    const { map } = app,
      tip = (this.tip = new HoverTip(app, this.under));
    map.getContainer().after(tip.el);
    map.on('click', (e) => {
      if (app.riding()) return;
      const { x, y } = e.point,
        finger = (e.originalEvent as PointerEvent).pointerType === 'touch',
        at: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      if (app.pick) {
        const { station } = macro.hit(x, y, finger, true);
        if (station) app.pick(station);
        return;
      }
      const hit = this.under(x, y, finger),
        gate = hit.train || hit.station ? null : this.gate(x, y);
      let edge: Edge | null;
      tip.hide();
      if (hit.train) {
        app.selectRun(hit.train.run);
        if (!app.follow) camera.reveal(camera.of(hit.train)); // the page may just have covered it
      } else if (app.spot?.(at, hit.station)) return;
      else if (hit.station) app.selectStation(hit.station);
      else if (gate) app.selectCrossing(gate);
      else if ((edge = this.edge(x, y, finger))) app.selectPlatform(edge, at);
      else if (app.showing().startsWith('train:')) app.close();
    });
    map.on('mousemove', (e) => {
      if (app.riding()) return tip.hide();
      const { x, y } = e.point,
        held = e.originalEvent.buttons > 0,
        hit = app.pick ? macro.hit(x, y, false, true) : this.under(x, y, false),
        bare = !hit.train && !hit.station && !app.pick && !held,
        gate = bare ? this.gate(x, y) : null,
        edge = bare && !gate && !app.spot ? this.edge(x, y) : null;
      map.getCanvas().style.cursor = hit.train || hit.station || gate || edge ? 'pointer' : '';
      if (gate) tip.gate(x, y, gate);
      else if (edge) tip.platform(x, y, edge);
      else tip.move(x, y, hit.train, held);
    });
    map.on('mouseout', () => tip.hide());
  }
  /** What a tap means, whatever of it is on top: a train's number, a station's name, the 3D train itself, then whatever is close by. */
  under = (x: number, y: number, finger: boolean): ReturnType<MacroView['hit']> => {
    const { macro, app } = this,
      plate = macro.plate(x, y, finger);
    if (plate) return { train: plate };
    const models = app.micro && app.map.getZoom() >= ZOOM.near ? app.micro : null,
      body = models && !macro.nameAt(x, y) ? models.pick(x, y) : null;
    if (body) return { train: body };
    const hit = macro.hit(x, y, finger);
    if (!models || hit.train || hit.named) return hit;
    if (hit.station && hit.away! > 11 && this.edge(x, y)) hit.station = undefined; // on a platform its station's dot is always near
    const near = models.pick(x, y, finger ? 16 : 7);
    return near ? { train: near } : hit;
  };
  /** A platform, or the track beside one, from where they are wide enough to be meant. */
  edge(x: number, y: number, finger = false): Edge | null {
    const { micro, map } = this.app;
    return micro && map.getZoom() >= ZOOM.edge ? micro.edgeAt(x, y, finger ? 8 : 0) : null;
  }
  private gate(x: number, y: number) {
    const { micro, map } = this.app;
    return micro && map.getZoom() >= ZOOM.gate ? micro.gates.pick(x, y, (p) => micro.screen(p)) : null;
  }
}
