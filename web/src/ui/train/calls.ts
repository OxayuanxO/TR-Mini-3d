// 停靠站: every stop with its two times, drawn along the line; the stations already behind are folded away, and a mark stands where the train is.
import { h } from '../../core/dom.ts';
import { basis, type App } from '../../core/app.ts';
import type { Run } from '../../core/data.ts';
import { doingOf, dueOf, kmText, type Doing, type Due } from '../../core/doing.ts';
import { platformTag, toggle } from '../parts.ts';

let showPass = false,
  showGone = false;
/** A time: the timetable's own, struck out with the new one below it once the train is late. */
const timeOf = (t: Due, open: string) =>
  t.open
    ? [h('span.t-was', {}, t.plan), h('span.t-open', {}, open)]
    : t.est
      ? [
          h('del', { title: `原定 ${t.plan}` }, t.plan),
          h('ins', { title: t.real ? '依臺鐵當時的回報' : '原定時刻加上臺鐵回報的誤點，是推估' }, t.est),
        ]
      : [t.plan];
interface Line {
  el: HTMLElement;
  i: number;
  arr: HTMLElement | null;
  dep: HTMLElement | null;
  tag: HTMLElement;
}
export function callList(app: App, run: Run) {
  const { calls } = run.train,
    n = calls.length - 1,
    list = h('ol.calls'),
    text = h('p'),
    mark = h('li.here-mark', { 'aria-current': 'location' }, h('span.line-mark'), text),
    fold = h('button.link.fold', {
      type: 'button',
      hidden: true,
      onclick: () => {
        showGone = !showGone;
        sig = '';
        tick(doingOf(app, run));
      },
    });
  let rows: Line[] = [],
    sig = '';
  const fill = () => {
    sig = '';
    rows = calls.flatMap((c, i) => {
      if (c.pass && !showPass) return [];
      const only = c.pass || i === 0 || i === n,
        arr = i === 0 ? null : h(only ? 'span.t.only' : 'span.t'),
        dep = c.pass || i === n ? null : h(only ? 'span.t.only' : 'span.t'),
        tag = h('small', { hidden: true }, '停靠中'),
        el = h(
          c.pass ? 'li.pass' : 'li',
          {},
          arr,
          dep,
          h('span.line-mark'),
          h(
            'button.name',
            { type: 'button', onclick: () => app.selectStation(c.c, { fly: true }) },
            app.name(c.c),
            c.pass ? '（通過）' : '',
            tag,
          ),
          platformTag(app, run, i),
        );
      return [{ el, i, arr, dep, tag }];
    });
    list.replaceChildren(...rows.map((r) => r.el));
  };
  /** Who it lets by, and where, changes with the delays. */
  const others = () => {
    if (run.key.includes('#')) return '';
    const { of } = app.data.events(run.date);
    return (of.get(run.train.no) ?? []).map((e) => `${e.kind}${e.c}${e.wait}/${e.go}`).join();
  };
  let had = '';
  const tick = (d: Doing) => {
    const now = others();
    if (now !== had) {
      had = now;
      fill();
    }
    const on = d.phase === 'run' || d.phase === 'stop',
      next = d.nexts[0],
      s = [
        d.phase,
        d.at,
        d.late,
        d.cut,
        d.from,
        d.still,
        showPass,
        showGone,
        app.control.openAt(run, n),
        app.control.openAt(run, d.at, true),
        app.clock.live,
        app.clock.live ? app.liveState?.at : app.control.past.version(run.date),
      ].join('|');
    if (s !== sig) {
      sig = s;
      const gone = (i: number) =>
          i >= d.from &&
          (d.phase === 'done'
            ? d.lost
              ? i <= d.at
              : d.cut < 0 || i < d.cut
            : on && (d.phase === 'run' ? i <= d.at : i < d.at)),
        behind = rows.filter((r) => gone(r.i)),
        last = behind.at(-1),
        stands = d.phase === 'stop' ? rows.find((r) => r.i === d.at) : undefined,
        many = on ? behind.length - 1 : 0;
      fold.hidden = many < 2;
      fold.textContent = showGone ? '收起已經過的站' : `顯示已經過的 ${many} 站`;
      list.classList.toggle('folded', many >= 2 && !showGone);
      // of a past day it is not that nobody knows yet, but that nobody took it down
      const open = app.clock.live || app.control.past.ahead() ? '未定' : '無紀錄';
      for (const r of rows) {
        r.el.classList.toggle('past', gone(r.i));
        r.el.classList.toggle('last', r === last);
        r.el.classList.toggle('cut', (d.cut >= 0 && r.i >= d.cut) || r.i < d.from);
        r.el.classList.toggle('here', r === stands);
        r.tag.hidden = r !== stands;
        if (r === stands) r.el.setAttribute('aria-current', 'location');
        else r.el.removeAttribute('aria-current');
        r.arr?.replaceChildren(...timeOf(dueOf(app, run, d, r.i, 'arr'), open));
        r.dep?.replaceChildren(...timeOf(dueOf(app, run, d, r.i, 'dep'), open));
      }
      if (on && !stands && last) last.el.after(mark);
      else mark.remove();
    }
    if (mark.isConnected) {
      const say = [
        placeOf(app, run, d),
        next === undefined
          ? ''
          : `${next === d.at + 1 ? '還有' : `離${app.name(calls[next].c)}`} ${kmText(calls[next].m - d.m)}`,
      ];
      if (text.textContent !== say.join('')) text.replaceChildren(...say.map((x) => h('span', {}, x)));
    }
  };
  fill();
  return {
    el: h(
      'div',
      {},
      h(
        'div.calls-head',
        { 'aria-hidden': 'true' },
        h('span', {}, '到'),
        h('span', {}, '開'),
        h('span'),
        h('span', {}, '車站'),
        h('span', {}, '月台'),
      ),
      fold,
      list,
      h(
        'div.list-head.foot',
        {},
        toggle('顯示通過站', showPass, (v) => {
          showPass = v;
          fill();
          tick(doingOf(app, run));
        }),
        h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過、誤點後、虛線框的月台'),
      ),
    ),
    tick,
  };
}
/** "在板橋與浮洲之間", or the station it stands at. */
export function placeOf(app: App, run: Run, d: Doing) {
  const name = (i: number) => app.name(run.train.calls[i].c);
  if (d.phase === 'stop') return `${d.hold ? '停車等候' : '停靠'}在${name(d.at)}`;
  if (d.phase !== 'run') return '';
  return `${d.still ? '停在' : '在'}${name(d.at)}與${name(d.at + 1)}之間`;
}
