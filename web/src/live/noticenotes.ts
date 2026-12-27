// What the notices mean for one train or one station, said on its page.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Page } from '../../../shared/live.ts';
import { trailBox, trailOf } from './aftermath.ts';
import { clock, headline, severity } from './notices.ts';
import { noticePanel } from './noticepanel.ts';

/** On a train page: what the notices mean for it, and why it is late or is going to be. */
export function trainNotices(app: App, run: Run): HTMLElement | null {
  const said = named(app, run),
    t = trailOf(app, run),
    trail = t && trailBox(app, t, (id) => noticePanel(app, id));
  return said && trail ? h('div', {}, said, trail) : (said ?? trail);
}
/** Whether a notice stops it, and the notices that name it. */
function named(app: App, run: Run): HTMLElement | null {
  const c = app.control,
    list = c.forTrain(run),
    at = c.offAt(run),
    m = c.incidents.meet(run);
  const page = c.marks.page(run),
    cutBy = c.marks.parts(run),
    note = page && (page.note || page.late.length) ? pageNote(page) : null;
  if (!list.length && !at.length && !cutBy) return note && h('div.notice-box', {}, note);
  const named = list.some((a) => a.trains.includes(run.train.no)),
    off = c.cancelled(run),
    part = c.partly(run),
    k = off ? 0 : c.cutAt(run),
    from = off ? 0 : c.fromAt(run),
    maybe = c.doubts(run),
    end = run.train.calls.at(-1)!.c;
  const where = m ? `${app.name(run.train.calls[m.i0].c)}–${app.name(run.train.calls[m.i1].c)}` : '';
  const n = (i: number) => app.name(run.train.calls[i].c),
    gap = cutBy?.gaps[0],
    by = `${c.marks.source(run)}${cutBy ? '寫著' : '標示'}這班車`;
  const say = off
    ? cutBy
      ? `${by}今天停駛，不建議搭乘`
      : at.length && !named
        ? `臺鐵車站看板標示這班車在 ${at.map((x) => app.name(x)).join('、')} 取消，不建議搭乘`
        : '臺鐵公告今天這班車停駛，不建議搭乘'
    : from > 0
      ? `${by}${app.name(run.train.calls[0].c)}到${app.name(run.train.calls[from].c)}間取消，今天從${app.name(run.train.calls[from].c)}開始行駛`
      : k > 0
        ? `${by}${maybe.length ? '最晚' : ''}從${app.name(run.train.calls[k].c)}起取消${at.includes(end) ? `，不會開到${app.name(end)}` : ''}${maybe.length ? `。${maybe.map((i) => app.name(run.train.calls[i].c)).join('、')}過了表定時間，看板的標示可能已經撤下，也可能不停` : ''}${c.lastSeen(run) ? `。${c.lastSeen(run)}` : ''}`
        : gap
          ? `${by}${n(gap[0])}到${n(gap[1])}間停駛`
          : at.length
            ? `${by}在 ${at.map((x) => app.name(x)).join('、')} 取消`
            : part
              ? '臺鐵公告這班車部分區間停駛'
              : m && m.s.blocked
                ? `這班車預定 ${hms(m.due % 86400).slice(0, 5)} 經過 ${where}，這段目前路線不通。${c.held(run) ? '地圖上讓它停在進入這段前的車站，或臺鐵最後回報的位置，並畫淡；實際位置以臺鐵公布為準' : '可能延誤或停駛'}`
                : m
                  ? `這班車預定 ${hms(m.due % 86400).slice(0, 5)} 經過 ${where}，公告指出這段有狀況，可能延誤`
                  : '臺鐵公告提到這班車';
  const cause = list.flatMap((a) =>
    a.impact === 'restored' ? [] : a.cause.filter((x) => x.no === run.train.no).map((x) => ({ a, what: x.what })),
  )[0];
  // another set may have taken over the rest of the run: 132 came off the rails at 柳營 and was reported at 汐止 three hours later
  const x = c.reported(run) ? app.liveState!.trains[run.train.no] : null,
    at_ = x ? run.train.calls.findIndex((q) => q.c === x.station) : -1,
    gone =
      cause &&
      at_ >
        Math.max(
          ...c.incidents
            .where(cause.a)
            .flat()
            .map((s) => run.train.calls.findIndex((q) => q.c === s)),
        )
        ? app.name(x!.station)
        : '';
  const word = cause
    ? cause.what
    : off
      ? '停駛'
      : at.length || part || gap
        ? '部分停駛'
        : m?.s.blocked
          ? '受阻'
          : '受影響';
  return h(
    'div.notice-box',
    {},
    h(
      'p',
      {},
      h(`span.sev.${off || cause || m?.s.blocked ? 'stop' : 'heavy'}`, {}, word),
      cause
        ? ` 臺鐵${cause.a.news ? '消息' : '公告'}說，${{ 故障: '故障的', 出軌: '出軌的', 碰撞: '發生碰撞的' }[cause.what] ?? '出事的'}就是這班車。${gone ? `看板後來仍有這個車次的回報，最後在${gone}。` : ''}${off || at.length || part ? `${say}。` : ''}`
        : ` ${say}。`,
      m && !named && !cause && !cutBy ? h('span.basis.estimate', {}, '推估') : '',
    ),
    note,
    list.length
      ? h(
          'details',
          {},
          h('summary', {}, `相關公告 ${list.length} 則`),
          ...list.map((a) =>
            h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, headline(app, a)),
          ),
        )
      : '',
  );
}
/** What TRA's own page of this train says today. */
const pageNote = (x: Page) =>
  h(
    'p',
    {},
    x.note ? `臺鐵說明：${x.note}。` : '',
    x.late.length ? `單一車次頁上最近的誤點是${x.late.at(-1)![0]} ${x.late.at(-1)![1]} 分。` : '',
    ` ${clock(x.at * 1000)} 讀取 `,
    h('span.basis.official', {}, '官方'),
  );
export function stationNotices(app: App, code: string): HTMLElement | null {
  const list = app.control.forStation(code);
  if (!list.length) return null;
  return h(
    'div.notice-box',
    {},
    h(
      'details',
      {},
      h(
        'summary',
        {},
        h(`span.sev.${severity(list[0]).tone}`, {}, severity(list[0]).word),
        ` 與本站有關的公告 ${list.length} 則`,
      ),
      ...list.map((a) => h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, headline(app, a))),
    ),
  );
}
