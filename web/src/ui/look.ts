// The ◐ button: light or dark interface, and whether the map follows the time of day.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { choice, onTheme, setTheme, type Choice } from '../core/theme.ts';
import { POWER_NOTE, POWERS, power, setPower, type Power } from '../core/power.ts';
import { hms } from '../../../shared/model/engine.ts';

const group = <T extends string>(label: string, list: [T, string][], now: () => T, pick: (v: T) => void) => {
  const all = list.map(([v, t]) =>
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            pick(v);
            sync();
          },
        },
        t,
      ),
    ),
    sync = () => all.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === now())));
  sync();
  return {
    el: h('div.look-row', {}, h('span', {}, label), h('div.tabs', { role: 'group', 'aria-label': label }, ...all)),
    sync,
  };
};
export function lookMenu(app: App): HTMLElement {
  const sun = h('p.note'),
    button = h(
      'button.theme',
      {
        type: 'button',
        title: '外觀',
        'aria-label': '外觀',
        'aria-expanded': 'false',
        onclick: () => show(!!box.hidden),
      },
      '◐',
    );
  const theme = group<Choice>(
      '介面',
      [
        ['auto', '跟隨系統'],
        ['light', '淺色'],
        ['dark', '深色'],
      ],
      choice,
      setTheme,
    ),
    day = group<'on' | 'off'>(
      '地圖',
      [
        ['on', '日夜跟著時間'],
        ['off', '和介面一樣'],
      ],
      () => (app.sky.follow ? 'on' : 'off'),
      (v) => app.sky.setFollow(v === 'on'),
    ),
    town = group<'on' | 'off'>(
      '建物',
      [
        ['on', '立體'],
        ['off', '平面'],
      ],
      () => (app.relief.on ? 'on' : 'off'),
      (v) => app.relief.set(v === 'on'),
    ),
    cost = h('p.note'),
    pace = group<Power>('畫面', POWERS, power, (v) => {
      setPower(v);
      cost.textContent = POWER_NOTE[v];
    });
  const box = h('div.look-menu', { hidden: true }, theme.el, day.el, town.el, sun, pace.el, cost),
    show = (on: boolean) => {
      box.hidden = !on;
      button.setAttribute('aria-expanded', String(on));
      if (on) {
        theme.sync();
        day.sync();
        town.sync();
        pace.sync();
        cost.textContent = POWER_NOTE[power()];
        const t = app.sky.today();
        sun.textContent = `時間軸上這天，地圖中央 ${hms(t.rise)} 日出，${hms(t.set)} 日落。`;
      }
    };
  onTheme(() => theme.sync());
  addEventListener('pointerdown', (e) => {
    if (!box.hidden && !(e.target as HTMLElement).closest?.('.look')) show(false);
  });
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !box.hidden) {
        show(false);
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  return h('div.look', {}, button, box);
}
