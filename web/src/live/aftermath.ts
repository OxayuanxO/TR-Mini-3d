// The words for what one trouble does to other trains: before anyone has spoken of it, while it lasts, and after it is over.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { dateOf } from '../core/clock.ts';
import { nowMs } from '../core/now.ts';
import type { Run } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Event } from './merge.ts';
import { clock, headline } from './notices.ts';
import type { Suspect } from './told.ts';

const FIRST = 6,
  estimate = () => h('span.basis.estimate', {}, '推估'),
  at = (sec: number) => hms(((sec % 86400) + 86400) % 86400).slice(0, 5),
  chip = (app: App, run: Run, text: string) =>
    h('button.chip', { type: 'button', onclick: () => app.selectRun(run, { fly: true }) }, text);
/** The first few, the others behind a line that opens. */
const some = (all: Node[]) => [
  h('div', {}, ...(all.length > FIRST + 2 ? all.slice(0, FIRST) : all)),
  all.length > FIRST + 2
    ? h('details.rest', {}, h('summary', {}, `其餘 ${all.length - FIRST} 班`), h('div', {}, ...all.slice(FIRST)))
    : '',
];
/** On the page of a notice: the trains late from it, and those that wait for their cars. */
export function wakeOf(app: App, e: Event) {
  const c = app.control,
    hits = c.wake.of(e),
    over = e.impact === 'restored',
    reach = c.active() ? c.wake.reach(e) : null,
    next = reach
      ? app.data
          .day(dateOf(nowMs()))
          .flatMap((run) => {
            const l = c.later(run);
            return l && reach(l.by) ? [{ run, l }] : [];
          })
          .sort((a, b) => a.run.train.start - b.run.train.start)
      : [];
  if (!hits.length && !next.length) return null;
  return h(
    'div.due',
    {},
    hits.length
      ? h(
          'p',
          {},
          h(
            'b',
            {},
            over
              ? `${e.passed ? '公告撤下後' : '恢復後'}還有 ${hits.length} 班車晚點`
              : `目前有 ${hits.length} 班車因此晚點`,
          ),
          `，最多晚 ${hits[0].min} 分 `,
          estimate(),
        )
      : '',
    ...(hits.length
      ? some(hits.map(({ run, min, by }) => chip(app, run, `${run.train.no} 晚 ${min} 分${by ? '，接續' : ''}`)))
      : []),
    next.length ? h('p', {}, h('b', {}, '接下來可能晚開'), ' ', estimate()) : '',
    ...some(
      next.map(({ run, l }) =>
        chip(app, run, `${run.train.no} ${at(run.train.calls[0].dep)} 開，約晚 ${l.late / 60} 分`),
      ),
    ),
    h(
      'p.note',
      {},
      `分鐘數是臺鐵看板的，哪些車算在內是本站推估：${over ? `事故期間到${e.passed ? '公告撤下' : '恢復'}後兩小時內經過那裡` : '已經開到那裡附近，或事故後經過'}、晚 10 分以上的車；「接續」是用同一組車的下一班。可能晚開的車，要用的車還在晚點的列車上，臺鐵也可能改派別的車準時開。`,
    ),
  );
}
/** "公告預計 12/27 09:00 恢復（先前說 05:30、07:00），已過 12 分" */
export function hopes(e: Event): string {
  if (typeof e.expect !== 'number' || e.impact === 'restored') return '';
  const was = [...new Set(e.said.flatMap((s) => (s.expect && s.expect !== e.expect ? [s.expect] : [])))].sort(
      (a, b) => a - b,
    ),
    over = Math.floor((nowMs() - e.expect) / 60_000);
  return `公告預計 ${clock(e.expect)} 恢復${was.length ? `（先前說 ${was.map((x) => clock(x)).join('、')}）` : ''}${over >= 1 ? `，已過 ${over} 分，還沒有恢復的消息` : ''}`;
}
/** Under a place that only the board shows to be in trouble: who comes there next. */
export function heading(app: App, s: Suspect) {
  const next = app.control.told.into(s);
  return next.length
    ? [
        h('p', {}, h('b', {}, '一個半小時內會開到這裡的車'), ' ', estimate()),
        ...some(next.map(({ run, due }) => chip(app, run, `${run.train.no} ${at(due)}`))),
      ]
    : [];
}
export const placeText = (app: App, s: { where: string[] }) =>
  s.where.length > 1 ? `${app.name(s.where[0])}到${app.name(s.where.at(-1)!)}` : `${app.name(s.where[0])}附近`;
/** Why this train is late, or is going to be, where that can be told from the others. */
export interface Trail {
  word: string;
  text: string;
  event: Event | null;
}
export function trailOf(app: App, run: Run): Trail | null {
  const c = app.control;
  if (!c.active() || c.cancelled(run) || c.ended(run)) return null;
  const events = c.current(),
    later = c.later(run);
  if (later) {
    const { by, late } = later,
      min = c.reportedMinutes(by),
      end = by.train.calls.at(-1)!,
      comes = at(end.arr + c.lateAt(by, by.train.calls.length - 1)),
      event = events.find((e) => c.wake.reach(e)?.(by)) ?? null;
    return {
      word: '可能晚開',
      text: `這班車要用的車還在 ${by.train.no} 次上${min ? `，那班目前晚 ${min} 分` : ''}，約 ${comes} 才到${app.name(end.c)}。等這組車的話約晚 ${late / 60} 分開；臺鐵也可能改派別的車準時開，請照原定時間到站。`,
      event,
    };
  }
  for (const e of events) {
    const hit = c.wake.of(e).find((x) => x.run.key === run.key);
    if (!hit || (e.impact !== 'restored' && c.incidents.meet(run))) continue;
    const over =
      e.impact === 'restored' && e.since
        ? e.passed
          ? `，公告 ${clock(e.since)} 撤下`
          : `，那裡 ${clock(e.since)} 恢復`
        : '';
    return {
      word: '連鎖延誤',
      text: hit.by
        ? `這班車接著用 ${hit.by.train.no} 次的車，那班受「${headline(app, e)}」影響${over}。`
        : `這班車經過「${headline(app, e)}」的地點${over}，可能因此晚點。`,
      event: e,
    };
  }
  for (const s of c.suspects()) {
    const x = c.told.into(s).find((y) => y.run.key === run.key);
    if (x)
      return {
        word: '前方有狀況',
        text: `約 ${at(x.due)} 會開進${placeText(app, s)}${s.where.length > 1 ? '這段' : ''}，看板顯示那裡有 ${s.runs.length} 班車${s.still ? '停住或沒有更新' : '大幅誤點'}，臺鐵還沒發公告，可能延誤。`,
        event: null,
      };
  }
  return null;
}
export const trailBox = (app: App, t: Trail, open: (id: string) => void) =>
  h(
    'div.notice-box',
    {},
    h('p', {}, h('span.sev.heavy', {}, t.word), ` ${t.text} `, estimate()),
    t.event
      ? h('button.link', { type: 'button', onclick: () => open(t.event!.id) }, `看公告：${headline(app, t.event)}`)
      : '',
  );
