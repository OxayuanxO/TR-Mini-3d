// Places beside the line for the 拍車助手: finding one, naming it, marking it on the map, and the ones kept in this browser.
import type { App } from '../core/app.ts';
import { put } from '../map/map.ts';
import { along, nearestOn } from '../map/place.ts';
import type { Spot } from '../../../shared/spotting.ts';

export type P = [number, number];
const KEY = 'tra-spots';
export const saved = (): Spot[] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Spot[]).filter((s) => s && typeof s.a === 'string');
  } catch {
    return [];
  }
};
export const same = (p: Spot, q: Spot) => p.a === q.a && p.b === q.b && Math.abs((p.f ?? 0) - (q.f ?? 0)) < 0.02;
export const keep = (s: Spot) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([s, ...saved().filter((x) => !same(x, s))].slice(0, 8)));
  } catch {
    /* private mode */
  }
};
/** The place nearest to a point on the map: a station if it is close to one, otherwise a point on the line. */
export function nearestSpot(app: App, at: P): { spot: Spot; m: number } {
  let best = { f: 0, m: Infinity, a: '', b: '', len: 1 };
  for (const s of app.data.net.data.sections) {
    const r = nearestOn(s.p, at);
    if (r.m < best.m) best = { f: r.f, m: r.m, a: s.a, b: s.b, len: s.m };
  }
  const d = best.f * best.len,
    e = (1 - best.f) * best.len,
    near = d < 150 ? best.a : e < 150 ? best.b : '';
  return {
    spot: near && !app.data.net.stations.get(near)?.signal ? { a: near } : { a: best.a, b: best.b, f: best.f },
    m: best.m,
  };
}
/** Where the place is and which way the line runs there, as the bearing from a towards b (or its first neighbour). */
export function lay(app: App, s: Spot): { p: P; bearing: number } {
  const { net } = app.data,
    b = s.b ?? net.neighbours(s.a)[0],
    { s: sec, rev } = net.section.get(`${s.a}>${b}`)!,
    f = s.b ? (s.f ?? 0) : 0.02,
    r = along(sec.p, rev ? 1 - f : f),
    k = rev ? -1 : 1;
  return {
    p: s.b ? r.p : net.stations.get(s.a)!.p,
    bearing: (Math.atan2(r.q[0] * k * Math.cos((r.p[1] * Math.PI) / 180), r.q[1] * k) * 180) / Math.PI,
  };
}
export function nameOf(app: App, s: Spot): string {
  if (!s.b) return `${app.name(s.a)}站`;
  const len = app.data.net.section.get(`${s.a}>${s.b}`)!.s.m,
    d = (s.f ?? 0) * len,
    near = d <= len / 2;
  return `${app.name(s.a)}與${app.name(s.b)}之間，離${app.name(near ? s.a : s.b)} ${(Math.min(d, len - d) / 1000).toFixed(1)} 公里`;
}
/** The pin on the map; null takes it away. */
export function pin(app: App, s: Spot | null) {
  put(
    app.map,
    'spot',
    s ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lay(app, s).p } }] : [],
  );
}
/** Bearing of the line as it leaves one station for the next. */
export const turnTo = (app: App, a: string, b: string) => {
  const { s, rev } = app.data.net.section.get(`${a}>${b}`)!,
    r = along(s.p, rev ? 0.98 : 0.02),
    k = rev ? -1 : 1;
  return (Math.atan2(r.q[0] * k * Math.cos((r.p[1] * Math.PI) / 180), r.q[1] * k) * 180) / Math.PI;
};
