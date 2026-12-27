// The entrance 車站: what is pinned, the stations nearest to where one stands, the ones looked at last, and all others by line.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { farText, nearest } from '../core/nearest.ts';
import { linePicker } from './lines.ts';
import { pinRows, seen, stationRow } from './pins.ts';

export function stationsPanel(app: App) {
  const pinned = h('div'),
    near = h('div'),
    ask = h(
      'button.second.near',
      {
        type: 'button',
        onclick: async () => {
          ask.disabled = true;
          const l = await nearest(app, 3);
          ask.disabled = false;
          if (!l.length) return;
          near.replaceChildren(h('h3', {}, '最近的車站'), ...l.map((x) => stationRow(app, x.c, farText(x.km))));
        },
      },
      '用我的位置找最近的車站',
    );
  let sig = '';
  // a pinned train says where it is, so its row is written anew now and then
  const tick = () => {
    const s = `${app.clock.date}|${Math.floor(app.clock.sec / 20)}|${app.liveState?.got}`;
    if (s === sig || pinned.matches(':hover, :focus-within')) return;
    sig = s;
    const rows = pinRows(app);
    pinned.replaceChildren(...(rows.length ? [h('h3', {}, '釘選'), ...rows] : []));
  };
  tick();
  const last = seen(app);
  app.open(
    '車站',
    h(
      'div.stations',
      {},
      ask,
      near,
      pinned,
      ...(last.length ? [h('h3', {}, '最近看過'), ...last.map((c) => stationRow(app, c))] : []),
      linePicker(app, (c) => app.selectStation(c, { fly: true })),
      h(
        'p.note',
        {},
        '也可以在上方輸入站名、注音，或直接點地圖上的車站。常看的車站和班次，按頁面右上的書籤就會留在這裡。',
      ),
    ),
    { id: 'stations', tick },
  );
}
