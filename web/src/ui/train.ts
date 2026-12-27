// The page of one train. What it is doing now comes first; below it stand its stops, its cars and its running, one part at a time.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { doingOf, dueOf, type Doing } from '../core/doing.ts';
import { iconSvg } from '../map/shapes.ts';
import { trailOf } from '../live/aftermath.ts';
import { trainNotices } from '../live/noticenotes.ts';
import { special } from './parts.ts';
import { pinKey } from './pins.ts';
import { callList } from './train/calls.ts';
import { nowCard } from './train/now.ts';
import { running } from './train/running.ts';
import { cardLine, noteOf, stockRow } from './train/stock.ts';

/** The part looked at last stays open from one train to the next. */
let part = 0;
/** Tabs with one of their pages in view. The others are made when they are first asked for. */
function parts(list: [string, () => HTMLElement][]) {
  const box = h('div.part', { role: 'tabpanel', id: 'train-part', tabIndex: -1 }),
    made = new Map<number, HTMLElement>(),
    show = (i: number) => {
      part = i;
      tabs.forEach((b, k) => {
        b.setAttribute('aria-selected', String(k === i));
        b.tabIndex = k === i ? 0 : -1;
      });
      if (!made.has(i)) made.set(i, list[i][1]());
      box.replaceChildren(made.get(i)!);
      box.setAttribute('aria-label', list[i][0]);
    },
    tabs = list.map(([name], i) =>
      h('button', { type: 'button', role: 'tab', 'aria-controls': 'train-part', onclick: () => show(i) }, name),
    ),
    bar = h(
      'div.parts',
      {
        role: 'tablist',
        'aria-label': '這班車的資料',
        onkeydown: (e: KeyboardEvent) => {
          const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!by) return;
          show((part + by + list.length) % list.length);
          tabs[part].focus();
        },
      },
      ...tabs,
    );
  show(part);
  return [bar, box];
}
export function trainPanel(app: App, run: Run) {
  const { train } = run,
    first = train.calls[0],
    last = train.calls.at(-1)!,
    notes = h('div'),
    card = nowCard(app, run),
    stops = callList(app, run),
    way = running(app, run),
    start = dueOf(app, run, { phase: 'other' } as Doing, 0, 'dep').plan,
    end = dueOf(app, run, { phase: 'other' } as Doing, train.calls.length - 1, 'arr').plan;
  let noticeSig = '';
  /** Following first, then down beside the train, then letting go: each press goes one step further. */
  const follow = h('button.second', {
      type: 'button',
      onclick: () => {
        if (!following()) app.selectRun(run, { fly: true, panel: false });
        else if (app.map.getZoom() < 17) app.selectRun(run, { near: true, panel: false });
        else app.follow = false;
        sync();
      },
    }),
    following = () => app.follow && app.selected === run.key,
    sync = () => {
      const on = following(),
        text = !on ? '跟隨列車' : app.map.getZoom() < 17 ? '近看列車' : '停止跟隨';
      if (follow.textContent !== text) follow.textContent = text;
      follow.setAttribute('aria-pressed', String(on));
    },
    ride = h('button.second', { type: 'button', onclick: () => app.ride(run) }, '坐進車內');
  const body = h(
    'div.train',
    {},
    card.el,
    notes,
    h(
      'div.actions',
      {},
      follow,
      ride,
      h(
        'button.second',
        {
          type: 'button',
          onclick: () => {
            app.selected = run.key;
            app.showCourse();
          },
        },
        '整條路線',
      ),
    ),
    ...parts([
      ['停靠站', () => h('div', {}, stops.el, cardLine(app, run))],
      [
        '車輛與編組',
        () =>
          h(
            'div',
            {},
            stockRow(app, run),
            h(
              'p.route',
              {},
              `${app.data.typeName(train.cls)}，${app.name(first.c)} ${start} 開，${end} 到${app.name(last.c)}`,
            ),
            run.note ? noteOf(run.note) : null,
          ),
      ],
      ['運轉', () => way.el],
    ]),
  );
  const tick = () => {
    sync();
    const d = doingOf(app, run);
    card.tick(d);
    stops.tick(d);
    way.tick(d);
    const sig = `${app.control.notices?.got}|${app.clock.live}|${trailOf(app, run)?.text}`;
    if (sig !== noticeSig) {
      noticeSig = sig;
      notes.replaceChildren(trainNotices(app, run) ?? '');
    }
    // following and riding along need a train that is on the map now
    const there = d.phase === 'run' || d.phase === 'stop';
    for (const b of [follow, ride]) {
      b.disabled = !there;
      b.title = there ? '' : '這班車現在不在路上';
    }
  };
  tick();
  app.control.look(run, () => {
    noticeSig = '';
    tick();
  }); // TRA's own page may say more of it
  app.open(
    [
      iconSvg(run.kind, 20),
      h('b.no', { style: `color:var(--k-${run.kind})` }, train.no),
      ` 往${app.name(last.c)}`,
      special(app, run) ?? '',
    ],
    body,
    {
      id: `train:${run.key}`,
      tick,
      keys: run.key.includes('#') ? [] : [pinKey(app, 'train', train.no, `${train.no} 次`)],
      onclose: () => {
        app.follow = false;
        app.selectRun(null);
      },
    },
  );
}
