// The first thing on the page of a train: one station, one time, one platform, and whatever is out of the ordinary.
import { h } from '../../core/dom.ts';
import { basis, type App } from '../../core/app.ts';
import { shortDate } from '../../core/clock.ts';
import type { Run } from '../../core/data.ts';
import { dueOf, inText, waitsOf, type Doing } from '../../core/doing.ts';
import { livePanel } from '../../live/settings.ts';
import { lateText } from '../status.ts';
import { platformTag } from '../parts.ts';

/** Puts new children in only when what they say has changed, so that a button is never swapped from under a finger. */
export const filler = (el: HTMLElement) => {
  let was = '';
  return (sig: string, make: () => (Node | string | null)[]) => {
    if (sig === was) return;
    was = sig;
    const kids = make().filter((x) => x !== null);
    el.replaceChildren(...kids);
    el.hidden = !kids.length;
  };
};
/** The card at the top. */
export function nowCard(app: App, run: Run) {
  const { calls } = run.train,
    name = (i: number) => app.name(calls[i].c),
    to = (i: number) =>
      h(
        'button.now-name',
        { type: 'button', title: `看${name(i)}站`, onclick: () => app.selectStation(calls[i].c, { fly: true }) },
        name(i),
      );
  const where = h('div'),
    time = h('span.now-time'),
    sub = h('p.now-sub'),
    plat = h('p.now-plat'),
    track = h('div.now-track', { 'aria-hidden': 'true' }),
    waits = h('div.now-waits'),
    why = h('p.now-why');
  const put = {
    what: filler(where),
    time: filler(time),
    sub: filler(sub),
    plat: filler(plat),
    waits: filler(waits),
    why: filler(why),
  };
  const el = h('section.now', { 'aria-label': '現在的狀況' }, where, time, sub, plat, track, waits, why);
  const tick = (d: Doing) => {
    const c = app.control,
      on = d.phase === 'run' || d.phase === 'stop',
      told = c.reported(run),
      next = d.nexts[0],
      end = on && !d.nexts.length;
    // the first line: one station and one time
    const at = d.phase === 'before' ? d.from : d.phase === 'stop' && !d.hold ? d.at : (next ?? -1),
      what = d.phase === 'before' || (d.phase === 'stop' && !d.hold && !end) ? 'dep' : 'arr',
      t = at >= 0 && d.phase !== 'off' ? dueOf(app, run, d, at, what) : null;
    const head =
      d.phase === 'off'
        ? app.clock.live
          ? '今天停駛'
          : '停駛'
        : d.phase === 'other'
          ? shortDate(run.date)
          : d.phase === 'done'
            ? d.lost
              ? '之後沒有紀錄'
              : d.cut > 0
                ? '提前結束'
                : '已抵達'
            : d.phase === 'before'
              ? '還沒發車'
              : d.phase === 'stop' && !d.hold
                ? end
                  ? '到達終點'
                  : '停靠'
                : next === calls.length - 1
                  ? '終點站'
                  : '下一站';
    const spot = d.phase === 'off' ? -1 : d.phase === 'done' ? d.at : d.phase === 'other' ? 0 : at;
    put.what([head, spot].join('|'), () => [
      h(d.phase === 'off' ? 'b.now-off' : 'span.now-what', {}, head),
      spot >= 0 ? to(spot) : null,
    ]);
    const timed = !!t && !end && d.phase !== 'done';
    put.time(timed ? [t.plan, t.est, t.open, what].join() : '', () =>
      !timed
        ? []
        : t.open
          ? [h('b.open', {}, '時間未定')]
          : [
              t.est ? h('del', { title: `原定 ${t.plan}` }, t.plan) : null,
              h('b.no', {}, t.est ?? t.plan),
              what === 'dep' ? '開' : '到',
            ],
    );
    put.plat(
      spot >= 0 && d.phase !== 'done' && d.phase !== 'other'
        ? `${spot}|${JSON.stringify(app.data.platform(run, spot))}`
        : '',
      () => {
        const tag = spot >= 0 && d.phase !== 'done' && d.phase !== 'other' ? platformTag(app, run, spot) : null;
        return tag
          ? [tag, tag instanceof HTMLElement && tag.classList.contains('estimate') ? basis('estimate') : null]
          : [];
      },
    );
    const left =
      !t || t.open || end || d.phase === 'done' || d.phase === 'other'
        ? ''
        : d.still
          ? what === 'dep'
            ? '等待中'
            : ''
          : what === 'arr'
            ? `${inText(t.left, '即將到站')}${t.left >= 20 ? '到' : ''}`
            : t.left < 5 && on
              ? '準備開車'
              : t.left < 90
                ? `${Math.max(5, Math.round(t.left / 5) * 5)} 秒後開車`
                : `${inText(t.left, '')}開`;
    const min = Math.round(d.late / 60),
      state =
        d.phase === 'off' || d.phase === 'done' || d.phase === 'other'
          ? ''
          : min > 0
            ? lateText(app, run, min)
            : c.later(run)
              ? '可能晚開'
              : told && !d.still
                ? '準點'
                : '';
    const from = calls.slice(0, d.at + 1).findLastIndex((x) => !x.pass),
      between = on && next !== undefined && (d.phase === 'run' || d.hold);
    put.sub([left, state, t?.est, t?.open, t?.plan, head].join('|'), () => [
      left ? h('span', {}, left) : null,
      t?.open ? h('span', {}, `原定 ${t.plan}`) : null,
      state ? h(min > 0 || state === '可能晚開' ? 'span.run-state.late' : 'span.run-state.ok', {}, state) : null,
      t && !t.open && !end && d.phase !== 'done'
        ? basis(t.est || (at > 0 && calls[at].pass) ? 'estimate' : 'official')
        : null,
    ]);
    // how far along it is between two stops
    track.hidden = !between;
    if (between)
      track.style.setProperty(
        '--done',
        `${Math.max(0, Math.min(100, ((d.m - calls[from].m) / (calls[next].m - calls[from].m)) * 100))}%`,
      );
    const own = waitsOf(app, run, d).slice(0, 2);
    put.waits(own.map((w) => w.text.join('') + w.sure).join('|'), () =>
      own.map((w) =>
        h(
          'p',
          {},
          w.text[0],
          h(
            'button.link',
            { type: 'button', title: `看 ${w.other.train.no} 次`, onclick: () => app.selectRun(w.other) },
            w.text[1],
          ),
          w.text[2],
          ' ',
          basis(w.sure ? 'official' : 'estimate'),
        ),
      ),
    );
    // anything out of the ordinary, in TRA's terms
    const quiet = c.silentText(run),
      wait = c.unsure(run),
      still = c.stillFor(run),
      say = [
        c.past.note(run),
        d.phase === 'off' && !c.past.note(run)
          ? `依${d.cut === 0 ? app.control.marks.source(run) : '臺鐵公告'}，${app.clock.live ? '今天' : '當天'}停駛。`
          : '', // where it is cut short, the notice below has TRA's words
        !on
          ? ''
          : quiet
            ? `${quiet}，位置為推估。`
            : c.endText(run)
              ? `${c.endText(run)}，位置為推估。`
              : c.held(run)
                ? `前方路線受阻，停車等待，位置為推估${min > 0 ? `，臺鐵回報晚 ${min} 分` : ''}。`
                : wait
                  ? `臺鐵看板 ${wait} 分鐘沒有更新，先停在這裡等回報。`
                  : c.givesWay(run)
                    ? '前方單線行車，先等對向列車通過，順序為推估。'
                    : still >= 3
                      ? `臺鐵看板顯示它停在原地 ${still} 分鐘，誤點還在增加。`
                      : '',
      ]
        .filter(Boolean)
        .join(''),
      plain =
        on && app.clock.live && !told && !say && !c.later(run)
          ? c.active()
            ? 'unheard'
            : !app.liveState && !c.feed.hope
              ? 'none'
              : ''
          : on && !app.clock.live && !told && !say && c.past.moment() === 'real'
            ? 'silent'
            : '';
    const wins = on && !say && told ? c.winsBack(run) : null;
    put.why(`${say}|${plain}|${wins?.i}/${wins?.late}`, () => [
      say ? h('span.alarm', {}, say) : null,
      plain === 'none'
        ? h(
            'span',
            {},
            '依時刻表推算，沒有誤點資料。',
            h('button.link', { type: 'button', onclick: () => livePanel(c) }, '資料狀態'),
          )
        : plain
          ? plain === 'silent'
            ? c.past.way(run)
              ? '這時還沒有這班車的回報，依之後的回報推算。'
              : '紀錄裡沒有這班車的回報，依時刻表推算。'
            : '臺鐵看板還沒有這班車的回報，先依時刻表推算。'
          : null,
      wins ? h('span', {}, `正在追晚點，順利的話到${name(wins.i)}約晚 ${wins.late} 分 `, basis('estimate')) : null,
      d.cut > 0 && on && d.phase !== 'stop' && !d.nexts.length
        ? `後面的車站${app.clock.live ? '今天' : '當天'}停駛。`
        : null,
    ]);
  };
  return { el, tick };
}
