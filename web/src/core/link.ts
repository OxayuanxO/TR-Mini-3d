// The address of the page holds what is on show, so that it can be sent to someone, put on the home screen, or loaded again.
import type { Cab } from '../ui/cab.ts';
import { compareHash, comparePanel } from '../ui/compare.ts';
import { hubPanel } from '../ui/hub.ts';
import { specialPanel } from '../ui/special.ts';
import { spotHash, spotPanel } from '../ui/spot.ts';
import { stationsPanel } from '../ui/stations.ts';
import { tripHash, tripPanel } from '../ui/trip.ts';
import type { Here } from '../map/here.ts';
import type { App } from './app.ts';
import { msOf } from './clock.ts';
import type { Clock } from './clock.ts';
import type { Data } from './data.ts';

const params = new URLSearchParams(location.hash.slice(1));
export const asks = (k: string) => params.get(k);

/** Longitude, latitude, zoom, bearing and pitch. */
export const cameraOf = () => {
  const c = params.get('v')?.split(',').map(Number);
  return c?.length === 5 && c.every(Number.isFinite)
    ? { center: [c[0], c[1]] as [number, number], zoom: c[2], bearing: c[3], pitch: c[4] }
    : undefined;
};
export function clockOf(clock: Clock, data: Data) {
  const d = params.get('d');
  if (!d || !data.has(d)) return;
  const [hh, mm, ss] = (params.get('t') ?? '8:00').split(':').map(Number);
  clock.set(msOf(d, hh * 3600 + (mm || 0) * 60 + (ss || 0)));
}
/** Opens what the address asks for. */
export function openLink(app: App, cab: Cab) {
  const { data, clock, diagram, map } = app,
    tr = params.get('train'),
    st = params.get('station'),
    seat = params.get('cab'),
    r = tr ? data.pick(clock.date, clock.sec, tr, app.delayOf) : undefined;
  if (r && seat) map.once('load', () => cab.enter(r, seat === 'L' ? 1 : seat === 'R' ? -1 : 0));
  else if (r) app.selectRun(r);
  else if (st && data.net.stations.has(st)) app.selectStation(st);
  else if (params.get('trip')) tripPanel(app, params.get('trip')!);
  else if (params.get('spot')) {
    spotPanel(app, params.get('spot')!);
    map.once('load', () => spotPanel(app));
  } else if (params.get('diff')) {
    const [x, y] = params.get('diff')!.split('-');
    comparePanel(app, diagram, x, y);
  } else
    (
      ({
        trip: () => tripPanel(app),
        special: () => specialPanel(app, diagram),
        spot: () => spotPanel(app),
        stations: () => stationsPanel(app),
        hub: () => hubPanel(app),
      }) as Record<string, (() => void) | undefined>
    )[params.get('open') ?? '']?.();
  const g = params.get('g');
  if (g) {
    diagram.setAxis(g);
    diagram.toggle(true);
    diagram.setAxis(g, true);
  }
  addEventListener('hashchange', () => location.reload()); // only fires for links typed or pasted; our own updates use replaceState
}
/** While the map follows the blue dot the address keeps the view from before, or a shared link would tell where its sender is. */
export function saver(app: App, here: Here, cab: Cab) {
  let view = params.get('v') ?? '',
    last = 0;
  return (now: number) => {
    if (now - last < 1500) return;
    last = now;
    const { map, clock, diagram } = app,
      page = app.showing(),
      c = map.getCenter(),
      q = new URLSearchParams();
    if (!clock.live) {
      q.set('d', clock.date);
      q.set('t', new Date(clock.ms + 288e5).toISOString().slice(11, 19));
    }
    if (!here.follow)
      view = [
        c.lng.toFixed(5),
        c.lat.toFixed(5),
        map.getZoom().toFixed(2),
        map.getBearing().toFixed(0),
        map.getPitch().toFixed(0),
      ].join(',');
    if (!cab.run && view) q.set('v', view);
    if (app.selected && !app.selected.includes('#') && page !== 'spot' && page !== 'compare')
      q.set('train', app.selected.split('/')[1]);
    else if (page.startsWith('station:')) q.set('station', page.slice(8));
    else if (page === 'stations' || page === 'hub') q.set('open', page);
    const way = page === 'trip' ? tripHash() : '';
    if (way) q.set('trip', way);
    if (page === 'spot' && spotHash()) q.set('spot', spotHash());
    if (page === 'compare' && compareHash()) q.set('diff', compareHash());
    if (diagram.open) q.set('g', diagram.axis.id);
    if (cab.run) q.set('cab', cab.seat ? (cab.seat > 0 ? 'L' : 'R') : '1');
    history.replaceState(null, '', `#${q.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')}`);
  };
}
