// The page of one level crossing: how long until the arms come down next, or go up again, and for which trains.
// The times come from the same reckoning that moves the arms in the picture, so the two always agree.
import { h } from '../../core/dom.ts';
import { basis, type App } from '../../core/app.ts';
import { iconSvg } from '../../map/macro.ts';
import { markOf, markTag } from '../../ui/special.ts';
import { shift } from '../../core/clock.ts';
import type { Run } from '../../core/data.ts';
import { hms } from '../../../../shared/model/engine.ts';
import { lastStop } from '../../../../shared/model/cancel.ts';
import { CLEAR, spans, WAIT, type Crossing, type Span } from '../../../../shared/crossing.ts';

const ROWS = 6;
export const titleOf = (c: Crossing) => (c.n ? `${c.n}平交道` : '平交道');
/** Where it is and what kind, in TRA's words. */
const official = (c: Crossing) =>
  [
    c.km !== undefined
      ? `${c.line ?? ''} K${Math.floor(c.km / 1000)}+${String(c.km % 1000).padStart(3, '0')}`
      : (c.line ?? ''),
    c.type?.replace(/平交道$/, '') ?? '不在臺鐵清單',
  ]
    .filter(Boolean)
    .join('，');
const wide = (c: Crossing) => `路寬約 ${c.w.toFixed(c.w < 10 ? 1 : 0)} 公尺`;
export const postOf = (c: Crossing) => `${official(c)}，${wide(c)}`;

/** A train on its way, in seconds from now. `open`: why nobody can say when it comes, '' when its time stands. */
interface Coming {
  run: Run;
  on: number;
  off: number;
  open: string;
}
export interface Outlook {
  /** Closed at this moment. */ now: Span<Coming> | null;
  next: Span<Coming>[];
  /** Trains that would come but are held up. */ open: Coming[];
  /** Tracks still loading: there may be more. */ ready: boolean;
}

const calls = new Map<string, { runs: Run[]; pairs: Set<string>; list: { run: Run; j: number }[] }>();
/** The trains of a day that run between the stations on either side. */
function users(app: App, i: number, date: string, pairs: Set<string>) {
  const key = `${i}|${date}`,
    runs = app.data.day(date),
    hit = calls.get(key);
  if (hit && hit.runs === runs && hit.pairs.size === pairs.size) return hit.list;
  const list: { run: Run; j: number }[] = [];
  for (const run of runs) {
    const c = run.train.calls;
    for (let j = 0; j < c.length - 1; j++) if (pairs.has(`${c[j].c}>${c[j + 1].c}`)) list.push({ run, j });
  }
  if (calls.size > 12) calls.clear();
  calls.set(key, { runs, pairs, list });
  return list;
}
/** What a crossing does now and next. */
export function outlook(app: App, c: Crossing, rows = ROWS): Outlook | null {
  const { micro, data, clock, control } = app,
    i = micro?.gates.list.indexOf(c) ?? -1;
  if (!micro || i < 0) return null;
  const { pairs, ready } = micro.waysOver(i),
    sure: Coming[] = [],
    open: Coming[] = [],
    known = () => spans(sure).filter((s) => s.on > 0);
  for (const add of [86400, 0, -86400]) {
    // last night's trains still out, today's, and tomorrow's only when today has too few left
    const date = shift(clock.date, -add / 86400);
    if (!data.has(date) || (add < 0 && known().length >= rows)) continue;
    const list = users(app, i, date, pairs)
      .flatMap(({ run, j }) => {
        const t = clock.sec + add,
          x = run.train.calls;
        if (
          x[j + 1].arr < t - 43200 ||
          control.cancelled(run) ||
          control.ended(run) ||
          j < control.fromAt(run) ||
          (app.hidden.has(run.kind) && run.key !== app.selected)
        )
          return [];
        const cut = control.cutAt(run);
        if (cut >= 0 && j >= lastStop(x, cut)) return [];
        const at = t - app.delayOf(run);
        return x[j + 1].arr < at - 900 ? [] : [{ run, j, at }];
      })
      .sort((p, q) => p.run.train.calls[p.j].dep - p.at - q.run.train.calls[q.j].dep + q.at);
    for (const { run, j, at } of list) {
      const k = data.tracks(run)?.k;
      if (!k) continue;
      const far = known()[rows]?.on;
      if (far !== undefined && run.train.calls[j].dep - at > far + 1800) break; // the rest leave the station before it later than that
      for (const m of micro.meetAt(run, j, i, k)) {
        const on = Math.max(m.on, run.train.start - 60) - at,
          off = Math.min(m.off, run.train.end + 60) - at;
        if (off + CLEAR <= 0) continue;
        const why = add < 0 ? '' : control.openAt(run, j, true);
        (why && on > 0 ? open : sure).push({ run, on, off, open: why });
      }
    }
  }
  const all = spans(sure);
  return { now: all.find((s) => s.on <= 0) ?? null, next: all.filter((s) => s.on > 0).slice(0, rows), open, ready };
}

/** "3 分 20 秒", for something that lies `s` seconds ahead. */
export const spell = (s: number) => {
  const n = Math.max(0, Math.ceil(s));
  return n < 60
    ? `${n} 秒`
    : n < 3600
      ? `${Math.floor(n / 60)} 分${n % 60 ? ` ${n % 60} 秒` : ''}`
      : `${Math.floor(n / 3600)} 小時${Math.floor((n % 3600) / 60) ? ` ${Math.floor((n % 3600) / 60)} 分` : ''}`;
};
const nos = (s: Span<Coming>) => [...new Set(s.by.map((q) => q.run.train.no))].join('、');
/** Its state in one line, for the hover tip. */
export function stateLine(app: App, c: Crossing): string {
  const o = outlook(app, c, 1);
  if (!o) return '';
  const { now, next } = o;
  if (now) return now.on + WAIT > 0 ? `警報響起，${spell(now.on + WAIT)}後放下` : `${nos(now)} 次通過，遮斷桿放下`;
  return next[0] ? `${spell(next[0].on + WAIT)}後放下` : o.ready ? '接下來沒有列車經過' : '目前開放通行';
}

export function crossingPanel(app: App, c: Crossing) {
  const what = h('span.now-what'),
    big = h('b.shut-big'),
    sub = h('p.now-sub'),
    held = h('p.now-why', { hidden: true }),
    rows = h('ol.shuts'),
    empty = h('p.empty', { hidden: true }),
    hid = h('p.note', { hidden: true }, '隱藏的車種沒有算進來。');
  let o: Outlook | null = null,
    sig = '',
    got = -Infinity,
    base = 0,
    counts: { el: HTMLElement; at: number }[] = [];
  const train = (q: Coming) => {
    const m = markOf(app, q.run);
    return h(
      'button.shut-train',
      { type: 'button', title: '看這班車', onclick: () => app.selectRun(q.run, { fly: true }) },
      iconSvg(q.run.kind, 15),
      h('b.no', { style: `color:var(--k-${q.run.kind})` }, q.run.train.no),
      m ? markTag(m) : '',
      h('span', {}, `往${app.name(q.run.train.calls.at(-1)!.c)}`),
    );
  };
  const put = (el: HTMLElement, t: string) => {
    if (el.textContent !== t) el.textContent = t;
  };
  /** The clock on the wall at the moment that lies `s` seconds ahead. */
  const wall = (s: number) => hms(Math.round(app.clock.sec + s + 86400) % 86400);
  const tick = () => {
    // worked out afresh twice a second, or at once when the clock has been moved; counted down in between
    const real = performance.now(),
      ran = (app.clock.ms - base) / 1000;
    if (!o || real - got > 500 || ran < 0 || ran > 30) {
      o = outlook(app, c);
      got = real;
      base = app.clock.ms;
    }
    if (!o) return;
    const gone = (app.clock.ms - base) / 1000,
      { now, next } = o,
      first = next[0];
    if (now && now.on + WAIT - gone > 0) {
      put(what, '警報響起');
      put(big, `${spell(now.on + WAIT - gone)}後放下`);
      put(sub, `${nos(now)} 次接近`);
    } else if (now) {
      const stuck = now.by.some((q) => q.open);
      put(what, '已放下');
      put(big, stuck ? '升起時間未定' : `${spell(now.off + CLEAR - gone)}後升起`);
      put(sub, `${nos(now)} 次經過`);
    } else if (first) {
      put(what, '下次放下');
      put(big, `${spell(first.on + WAIT - gone)}後`);
      put(sub, `約 ${wall(first.on + WAIT - gone)}，${nos(first)} 次`);
    } else {
      put(what, '目前開放');
      put(big, o.ready ? '沒有下一班' : '正在載入');
      put(sub, '');
    }
    if (sub.lastElementChild?.className !== 'basis estimate') sub.append(basis('estimate'));
    const s = `${o.ready}|${next.map((x) => `${Math.round((x.on + app.clock.ms / 1000 - gone) / 3)}:${nos(x)}`).join()}|${o.open.map((q) => q.run.key + q.open).join()}|${app.hidden.size}`;
    if (s !== sig) {
      sig = s;
      counts = [];
      rows.replaceChildren(
        ...next.map((x) => {
          const left = h('small');
          counts.push({ el: left, at: app.clock.ms + (x.on + WAIT - gone) * 1000 });
          return h(
            'li',
            {},
            h('span.shut-time', {}, h('b.no', {}, wall(x.on + WAIT - gone)), left),
            h('span.shut-by', {}, ...x.by.map(train), h('small', {}, `放下約 ${spell(x.off + CLEAR - x.on - WAIT)}`)),
          );
        }),
      );
      empty.hidden = !!next.length;
      put(empty, o.ready ? '時刻表上接下來沒有列車經過這裡。' : '正在載入附近的軌道。');
      hid.hidden = !app.hidden.size;
      held.hidden = !o.open.length;
      held.replaceChildren(
        ...o.open
          .slice(0, 3)
          .map((q) =>
            h(
              'span.alarm',
              {},
              `${q.run.train.no} 次${q.open === '前方不通' || q.open === '受阻' ? '因路線不通受阻' : '沒有新的回報'}，經過這裡的時間未定。`,
            ),
          ),
      );
    }
    for (const r of counts) put(r.el, `${spell((r.at - app.clock.ms) / 1000)}後`);
  };
  const body = h(
    'div.crossing',
    {},
    h('section.now', { 'aria-label': '下次放下' }, h('div.now-main', {}, what, big), sub, held),
    h(
      'p.route',
      {},
      official(c),
      c.no ? `，編號 ${c.no}` : '',
      c.type ? [' ', basis('official')] : '',
      h('br'),
      wide(c),
      c.est ? [' ', basis('estimate')] : '',
    ),
    h('div.list-head', {}, h('span', {}, '接下來放下的時刻'), h('span', {}, basis('estimate'))),
    rows,
    empty,
    hid,
    h('p.note', {}, '依時刻表與畫面上列車的位置推算，誤點時跟著改。這不是現場訊號，過平交道請看現場的警報與遮斷機。'),
  );
  tick();
  app.open(titleOf(c), body, { id: `crossing:${c.p.join()}`, tick });
}
