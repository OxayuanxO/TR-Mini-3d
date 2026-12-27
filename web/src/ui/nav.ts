// The four entrances, on the left of a wide screen and at the foot of a phone.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { icon, type Icon } from './icons.ts';

export type Entry = 'map' | 'trip' | 'stations' | 'hub';
const ENTRIES: [Entry, Icon, string][] = [
  ['map', 'map', '地圖'],
  ['trip', 'trip', '乘車查詢'],
  ['stations', 'station', '車站'],
  ['hub', 'train', '鐵道迷'],
];
/** Under which entrance a page belongs. */
export const entryOf = (id: string, diagram: boolean): Entry =>
  /^(hub|special|spot|yields|compare|live|about)/.test(id) || (diagram && !id)
    ? 'hub'
    : id === 'trip'
      ? 'trip'
      : /^(stations|station:|platform:)/.test(id)
        ? 'stations'
        : 'map';
export function navBar(app: App, go: Record<Entry, () => void>) {
  const all = ENTRIES.map(([id, sign, text]) =>
    h('button', { type: 'button', onclick: () => go[id]() }, icon(sign), text),
  );
  let was = '';
  return {
    el: h('nav.nav', { 'aria-label': '主要功能' }, ...all),
    update() {
      const on = entryOf(app.showing(), app.diagram.open);
      if (on === was) return;
      was = on;
      all.forEach((b, i) =>
        ENTRIES[i][0] === on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'),
      );
    },
  };
}
