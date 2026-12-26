// Trains and stations someone comes back to. They are kept in this browser and nowhere else.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { briefOf } from '../core/doing.ts';
import { english } from '../core/seek.ts';
import { iconSvg } from '../map/shapes.ts';
import { goRow, headKey } from './parts.ts';
import { icon } from './icons.ts';

type Kind = 'train' | 'station';
/** A train is pinned by its number, so the pin holds on every day it runs. */
type Pin = [Kind, string];
const KEY = 'tra-pins',
  SEEN = 'tra-stations',
  MOST = 12,
  LAST = 6;
const read = <T>(key: string, good: (x: unknown) => x is T): T[] => {
  try {
    const l: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(l) ? l.filter(good) : [];
  } catch {
    return [];
  }
};
const write = (key: string, l: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(l));
  } catch {
    /* private mode: kept until the page is left */
  }
};
const isPin = (x: unknown): x is Pin =>
  Array.isArray(x) && (x[0] === 'train' || x[0] === 'station') && typeof x[1] === 'string';
let pins: Pin[] | null = null;
const all = () => (pins ??= read(KEY, isPin));
const has = (kind: Kind, id: string) => all().some(([k, x]) => k === kind && x === id);

/** The button at the head of a train's or a station's page. */
export function pinKey(app: App, kind: Kind, id: string, name: string) {
  const show = () => {
    const on = has(kind, id),
      text = on ? `取消釘選${name}` : `釘選${name}`;
    b.title = text;
    b.setAttribute('aria-label', text);
    b.setAttribute('aria-pressed', String(on));
  };
  const b = headKey('button.pin', 'pin', '', () => {
    const on = has(kind, id);
    pins = on ? all().filter(([k, x]) => k !== kind || x !== id) : [[kind, id] as Pin, ...all()].slice(0, MOST);
    write(KEY, pins);
    show();
    app.toast(on ? `已取消釘選${name}` : `已釘選${name}，在「車站」頁或點搜尋列就看得到`);
  });
  show();
  return b;
}
export const trainRow = (app: App, no: string) => {
  const run = app.data.pick(app.clock.date, app.clock.sec, no, app.delayOf);
  return run
    ? goRow(
        iconSvg(run.kind, 20),
        [h('span.no', { style: `color:var(--k-${run.kind})` }, no), ` 往${app.name(run.train.calls.at(-1)!.c)}`],
        briefOf(app, run),
        () => app.selectRun(run, { fly: true }),
      )
    : goRow(icon('train'), `${no} 次`, '這天沒有行駛', () => app.toast(`${no} 次這天沒有行駛`));
};
export const stationRow = (app: App, c: string, aside = '') =>
  goRow(
    icon('station'),
    `${app.name(c)}站`,
    english(app.data.net.stations.get(c)!),
    () => app.selectStation(c, { fly: true }),
    aside,
  );
/** Everything pinned that still exists, as rows. */
export const pinRows = (app: App) =>
  all().flatMap(([k, id]) =>
    k === 'train' ? [trainRow(app, id)] : app.data.net.stations.has(id) ? [stationRow(app, id)] : [],
  );
export const anyPin = () => all().length > 0;

const isCode = (x: unknown): x is string => typeof x === 'string';
export const seen = (app: App) => read(SEEN, isCode).filter((c) => app.data.net.stations.has(c));
export const see = (c: string) => write(SEEN, [c, ...read(SEEN, isCode).filter((x) => x !== c)].slice(0, LAST));
