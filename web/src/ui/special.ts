// Special trains: which runs are tourist, chartered or extra trains, how the map marks them, and the list for the day.
import { nowMs } from '../core/now.ts';
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { iconSvg, STAR } from '../map/shapes.ts';
import { dateOf, msOf, shift, shortDate } from '../core/clock.ts';
import { noticePanel } from '../live/noticepanel.ts';
import { stateOf, stateTag } from './status.ts';
import { describe, route } from './changes.ts';
import { comparePanel } from './compare.ts';
import type { Diagram } from './diagram.ts';
import { hms } from '../../../shared/model/engine.ts';
import { diff, runsWhen, special, type Special } from '../../../shared/compare.ts';

/** `tour` runs a themed tourist set, `charter` is another special train, `extra` an additional ordinary one. */
export interface Mark {
  kind: 'tour' | 'charter' | 'extra';
  name: string;
  /** The railway itself says it is this train; otherwise the set is our estimate. */ sure: boolean;
}
const memo = new Map<number, Mark | null>();
export function markOf(app: App, run: Run): Mark | null {
  const hit = memo.get(run.train.id);
  if (hit !== undefined) return hit;
  const { data } = app,
    t = run.train,
    type = data.typeName(t.cls),
    c = data.rolling.guess(run),
    set = data.rolling.sets[c.id];
  let m: Mark | null = null;
  if (/專開|郵輪/.test(type)) {
    const own = set.group === '觀光列車' && !/表示$/.test(c.why);
    m = own
      ? {
          kind: 'tour',
          name: set.name.replace(/（.*/, ''),
          sure: c.src === 'official' || !!run.note?.includes(set.name),
        }
      : { kind: 'charter', name: '專開列車', sure: true };
  } else if (t.flags.includes('X') || /^民國.*行駛$/.test(runsWhen(run.note)))
    m = { kind: 'extra', name: '加班車', sure: true };
  memo.set(t.id, m);
  return m;
}
export const star = (size = 16) => {
  const ns = 'http://www.w3.org/2000/svg',
    s = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('class', 'star');
  s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', STAR);
  s.append(p);
  return s;
};
/** The name of a special train with how sure it is, for lists and panels. */
export const markTag = (m: Mark) =>
  m.kind === 'extra'
    ? h('span.tag', { title: '臺鐵加開的班次' }, '加班')
    : h('span.tour', {}, star(13), m.name, m.kind === 'tour' && !m.sure ? h('small', {}, '推估') : '');

/** What is running comes first, then what is still to come. */
const ORDER = { on: 0, before: 1, done: 2, off: 3, other: 4 };
type Tab = 'tour' | 'extra' | 'change';
let tab: Tab = 'tour';
export function specialPanel(app: App, diagram: Diagram, open?: Tab) {
  if (open) tab = open;
  const { data } = app,
    body = h('div.special'),
    tabs = new Map<Tab, HTMLButtonElement>(),
    list = h('div');
  let sig = '',
    lines: { run: Run; el: HTMLElement }[] = [];
  const go = (r: Run) => app.selectRun(r, { fly: true });
  const line = (r: Run, m: Mark) => {
    const c = r.train.calls,
      state = h('div.line-state', {});
    lines.push({ run: r, el: state });
    const art = h('span.line-art', {});
    if (m.kind === 'tour') {
      const set = data.rolling.sets[data.rolling.guess(r).id],
        net = (navigator as { connection?: { saveData?: boolean } }).connection;
      if (!net?.saveData)
        void import('./sprites.ts').then((s) => art.replaceChildren(s.strip(set, 300, 4.2))).catch(() => art.remove());
    }
    return h(
      'button.line',
      { type: 'button', onclick: () => go(r) },
      h(
        'span.line-head',
        {},
        iconSvg(r.kind, 17),
        h('b.no', { style: `color:var(--k-${r.kind})` }, r.train.no),
        markTag(m),
      ),
      state,
      h(
        'span.line-way',
        {},
        `${app.name(c[0].c)} ${hms(c[0].dep)} 開，${hms(c.at(-1)!.arr)} 到${app.name(c.at(-1)!.c)}`,
      ),
      m.kind === 'tour' ? art : '',
      m.kind !== 'extra' && r.note ? h('span.line-note', {}, r.note) : '',
    );
  };
  const fill = () => {
    const { date } = app.clock,
      runs = data
        .day(date)
        .flatMap((r) => {
          const m = markOf(app, r);
          return m ? [{ r, m }] : [];
        })
        .sort(
          (p, q) =>
            ORDER[stateOf(app, p.r).phase] - ORDER[stateOf(app, q.r).phase] || p.r.train.start - q.r.train.start,
        ),
      tours = runs.filter((x) => x.m.kind === 'tour'),
      charter = runs.filter((x) => x.m.kind === 'charter'),
      extra = runs.filter((x) => x.m.kind === 'extra');
    const s = special(data.patterns, data.versions, shift, date),
      off = data
        .day(date)
        .filter((r) => app.control.cancelled(r) || app.control.cutAt(r) > 0 || app.control.fromAt(r) > 0),
      n = {
        tour: tours.length + charter.length,
        extra: extra.length,
        change: off.length + s.cancelled.length + s.changed.length,
      };
    lines = [];
    for (const [k, t] of [
      ['tour', '觀光與專開'],
      ['extra', '加班車'],
      ['change', '停駛與改時刻'],
    ] as const) {
      const b = tabs.get(k)!;
      b.textContent = `${t} ${n[k]}`;
      b.setAttribute('aria-pressed', String(tab === k));
    }
    const part = (title: string, l: typeof runs) =>
      l.length ? [h('h3', {}, title), ...l.map((x) => line(x.r, x.m))] : [];
    if (tab === 'tour') {
      const next = n.tour
        ? null
        : data.dates.find(
            (d) =>
              d > date &&
              data.day(d).some((r) => {
                const k = markOf(app, r)?.kind;
                return k === 'tour' || k === 'charter';
              }),
          );
      list.replaceChildren(
        ...(n.tour
          ? [
              ...part('觀光主題列車', tours),
              ...part('其他專開列車', charter),
              h(
                'p.note',
                {},
                '專開列車與行駛日期取自臺鐵時刻表。標示「推估」的是依車種和路線推測由哪一組車擔任，當天可能換車。地圖上以金色星號標示。',
              ),
            ]
          : [
              h('p.empty', {}, '這天沒有觀光列車或專開列車。'),
              next
                ? h(
                    'button.second',
                    { type: 'button', onclick: () => app.clock.set(msOf(next, app.clock.sec)) },
                    `看下一個有開的日子：${shortDate(next)}`,
                  )
                : '',
            ]),
      );
    } else if (tab === 'extra')
      list.replaceChildren(
        ...(extra.length
          ? [
              ...extra.map((x) => line(x.r, x.m)),
              h('p.note', {}, '臺鐵時刻表標為加班車，或註明只在指定日期行駛的班次。'),
            ]
          : [h('p.empty', {}, '這天沒有加班車。')]),
      );
    else
      list.replaceChildren(
        ...changes(app, diagram, date, s, off, (r) => {
          const m = markOf(app, r),
            el = line(r, m ?? { kind: 'extra', name: '', sure: true });
          if (!m) el.querySelector('.tag')?.remove();
          return el;
        }),
      );
    title.textContent = `${shortDate(date)}，全部 ${data.day(date).length} 班車。`;
  };
  const title = h('p.route', {}),
    tick = () => {
      const k = `${app.clock.date}|${app.control.stopsKey()}|${tab}|${lines.map((l) => ORDER[stateOf(app, l.run).phase]).join('')}`;
      if (k !== sig) {
        fill();
        sig = k.slice(0, k.lastIndexOf('|') + 1) + lines.map((l) => ORDER[stateOf(app, l.run).phase]).join('');
      }
      for (const l of lines) {
        const s = stateOf(app, l.run),
          key = s.tone + s.text;
        if (l.el.dataset.k !== key) {
          l.el.dataset.k = key;
          l.el.replaceChildren(stateTag(s));
        }
      }
    };
  const bar = h('div.tabs', { role: 'group', 'aria-label': '分類' });
  for (const k of ['tour', 'extra', 'change'] as const) {
    const b = h('button', {
      type: 'button',
      onclick: () => {
        tab = k;
        tick();
      },
    });
    tabs.set(k, b);
    bar.append(b);
  }
  body.append(title, bar, list);
  tick();
  app.open('今日特殊車', body, { id: 'special', tick });
}
/** Trains that do not run or run at other times than usual on this day: first what TRA says now, then what the timetable shows. */
function changes(
  app: App,
  diagram: Diagram,
  date: string,
  s: ReturnType<typeof special>,
  off: Run[],
  line: (r: Run) => HTMLElement,
): (Node | string)[] {
  const { data } = app,
    v = data.versions[date],
    live = date === dateOf(nowMs()) ? app.control.current() : [];
  const row = (x: Special, gone = false) => {
    const r = gone ? undefined : data.find(date, x.no),
      k = data.kind(x.plain.cls),
      why = x.was
        ? `${x.why}（${describe(app, diff(data.patterns, { trains: [x.was.id], notes: {} }, { trains: [x.plain.id], notes: {} })[0])}）`
        : x.why.length > 60
          ? `${x.why.slice(0, 58)}…`
          : x.why;
    const kids = [
      iconSvg(k, 15),
      h('b.no', { style: `color:var(--k-${k})` }, x.no),
      h('span', {}, route(app, x.plain), h('small', {}, why, ' ', basis(x.official ? 'official' : 'estimate'))),
    ];
    return r
      ? h('button.item', { type: 'button', title: x.why, onclick: () => app.selectRun(r, { fly: true }) }, ...kids)
      : h('div.item.gone', { title: x.why }, ...kids);
  };
  const part = (title: string, l: Special[], none: string | null, open = true, gone = false) =>
    l.length || none
      ? [
          h(
            'details',
            { open: open && l.length > 0 },
            h('summary', {}, h('h3', {}, title), h('b.no', {}, String(l.length))),
            l.length ? h('div', {}, ...l.map((x) => row(x, gone))) : h('p.empty', {}, none!),
          ),
        ]
      : [];
  const part0 = off.filter((r) => !app.control.cancelled(r)).length,
    holiday = s.cancelled.filter((x) => x.official && /例假日/.test(x.why)).length;
  return [
    ...(off.length
      ? [
          h('h3', {}, `臺鐵現在標示停駛 ${off.length} 班${part0 ? `，其中 ${part0} 班只停駛一段` : ''}`),
          ...off.map(line),
        ]
      : []),
    live.length
      ? h(
          'p.banner.alert',
          {},
          `目前有 ${live.length} 則臺鐵營運公告。`,
          h('button.link', { type: 'button', onclick: () => noticePanel(app) }, '看公告'),
        )
      : '',
    s.starts
      ? h(
          'p.banner',
          {},
          `這天起時刻表有調整：${s.starts.changed} 班改時刻，新增 ${s.starts.added} 班，取消 ${s.starts.removed} 班。`,
          h(
            'button.link',
            { type: 'button', onclick: () => comparePanel(app, diagram, s.starts!.from, date) },
            '看改了什麼',
          ),
        )
      : '',
    holiday > 5 ? h('p.banner', {}, `這天按例假日行駛，${holiday} 班平日列車停駛。`) : '',
    v.length > 1
      ? h('p.note', {}, `臺鐵改過這天的時刻表 ${v.length - 1} 次，最後更新 ${v.at(-1)!.updated}。這裡用的是最新版。`)
      : '',
    ...part('時刻表上停駛', s.cancelled, '和平常相比，這天沒有少開的班次。', holiday <= 5, true),
    ...part('改時刻', s.changed, '這天沒有臨時改時刻的班次。'),
    ...part('只在特定星期行駛', s.weekly, null, false),
    h(
      'p.note',
      {},
      basis('official'),
      ' 引自臺鐵時刻表備註。',
      basis('estimate'),
      ` 由${s.compared.length ? s.compared.map(shortDate).join('、') : '鄰近日期'}的時刻表比對得出。`,
    ),
  ];
}
