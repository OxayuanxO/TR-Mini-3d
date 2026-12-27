// What a train is doing at this moment, worked out once for its panel, the map's hover tip and the driver's cab.
// No page elements in here, so that the checks can run it as well.
import type { Run } from './data.ts';
import { shift, shortDate } from './clock.ts';
import { hms, locate } from '../../../shared/model/engine.ts';
import type { Event } from '../../../shared/model/events.ts';

/** The part of the app these look at. */
export interface Seen {
  clock: { date: string; sec: number };
  name(code: string): string;
  delayOf(r: Run): number;
  data: { events(date: string): { runs: Run[]; of: Map<string, Event[]> } };
  control: {
    fromAt(r: Run): number;
    cutAt(r: Run): number;
    cancelled(r: Run): boolean;
    ended(r: Run): boolean;
    held(r: Run): boolean;
    unsure(r: Run): number;
    stuckNow(r: Run): boolean;
    speedOf(r: Run): number | undefined;
    lateAt(r: Run, i: number, leaving?: boolean): number;
    rangeAt(r: Run, i: number): { before: number; after: number } | null;
    lateMinutes(r: Run): number;
    reported(r: Run): boolean;
    openAt(r: Run, i: number, beyond?: boolean): string;
  };
}
export interface Doing {
  /** off: cancelled. other: another day's run. stop: standing at a station. */
  phase: 'off' | 'other' | 'before' | 'stop' | 'run' | 'done';
  /** The call it stands at or left last, how far along the whole run it is in metres, and how fast it goes. */
  at: number;
  m: number;
  kmh: number;
  /** Standing where the timetable has no stop: an estimated wait for another train. */
  hold: boolean;
  /** The stops it still makes after this point. */
  nexts: number[];
  /** Second of the run's own day, and the seconds it runs late by TRA's word. */
  now: number;
  late: number;
  /** Kept standing: the line ahead is closed, or the board shows no movement. */
  still: boolean;
  /** First call that is cancelled, -1 if none. */
  cut: number;
  /** First call it makes: more than 0 when the beginning of its run is cancelled. */
  from: number;
}
export function doingOf(app: Seen, run: Run): Doing {
  const { control: c, clock } = app,
    { calls } = run.train,
    cut = c.cutAt(run),
    from = c.fromAt(run),
    start = from ? calls[from].arr : run.train.start,
    day = run.date === clock.date ? 0 : run.date === shift(clock.date, -1) ? 86400 : NaN,
    now = clock.sec + day;
  const stops = calls.flatMap((x, i) => (x.pass || i < from || (cut >= 0 && i >= cut) ? [] : [i])),
    d: Doing = { phase: 'off', at: -1, m: 0, kmh: 0, hold: false, nexts: [], now, late: 0, still: false, cut, from };
  if (c.cancelled(run)) return d;
  if (c.ended(run)) return { ...d, phase: 'done', at: stops.at(-1) ?? 0 };
  if (Number.isNaN(day)) return { ...d, phase: 'other', nexts: stops };
  const t = now - app.delayOf(run),
    w = locate(run.train, t),
    late = c.lateMinutes(run) * 60;
  if (!w || (from > 0 && t < start))
    return t < start ? { ...d, phase: 'before', nexts: stops, late } : { ...d, phase: 'done', at: calls.length - 1 };
  const still = c.held(run) || c.unsure(run) > 0 || c.stuckNow(run),
    at = w.kind === 'run' ? w.from : w.at,
    m = calls[at].m + (w.kind === 'run' ? (calls[at + 1].m - calls[at].m) * w.frac : 0);
  return {
    ...d,
    phase: w.kind,
    at,
    m,
    kmh: w.kind === 'run' && !still ? (c.speedOf(run) ?? w.speed) * 3.6 : 0,
    hold: w.kind === 'stop' && calls[at].pass,
    nexts: stops.filter((i) => i > at),
    late,
    still,
  };
}

/** A time of the timetable as it stands now. `est`: what it is likely to become, while it still lies ahead; two times when it is far off for a late train. `open`: nobody can say. */
export interface Due {
  plan: string;
  est: string | null;
  open: boolean;
  /** Seconds from now, by the estimate if there is one. */ left: number;
}
export function dueOf(app: Seen, run: Run, d: Doing, i: number, what: 'arr' | 'dep'): Due {
  const t = run.train.calls[i][what],
    on = d.phase === 'run' || d.phase === 'stop',
    ahead = d.phase === 'before' || (on && (i > d.at || (i === d.at && d.phase === 'stop' && what === 'dep')));
  if (!ahead || i < d.from || (d.cut >= 0 && i >= d.cut))
    return { plan: hms(t), est: null, open: false, left: t - d.now };
  if (app.control.openAt(run, i, what === 'dep')) return { plan: hms(t), est: null, open: true, left: NaN };
  const late = app.control.lateAt(run, i, what === 'dep'),
    about = app.control.rangeAt(run, i),
    likely = t + late,
    early = about ? Math.max(t, likely - about.before * 60) : t;
  // far ahead for a late train nobody can give one time: from when to when it is likely to come, never before its timetable
  const est = about
    ? about.after === Infinity
      ? `${hms(early)} 後`
      : `${hms(early)}～${hms(likely + about.after * 60)}`
    : late >= 60
      ? hms(likely)
      : null;
  return { plan: hms(t), est, open: false, left: likely - d.now };
}
/** "約 12 分後" and the like, for a moment that lies `s` seconds ahead. */
export const inText = (s: number, soon: string) =>
  s < 20
    ? soon
    : s < 60
      ? '1 分鐘內'
      : s < 5400
        ? `約 ${Math.round(s / 60)} 分後`
        : `約 ${Math.floor(s / 3600)} 小時${Math.round((s % 3600) / 60) ? ` ${Math.round((s % 3600) / 60)} 分` : ''}後`;
export const kmText = (m: number) =>
  m >= 950 ? `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} 公里` : `${Math.max(0, Math.round(m / 50) * 50)} 公尺`;

/** This train lets another one go first, or waits for one on single line. The words come in three parts: the middle one names the other train. */
export interface Wait {
  e: Event;
  other: Run;
  text: [string, string, string];
  sure: boolean;
}
/** Waiting where it stands now; while it runs, what awaits it up to its next stop. Delays of both trains are taken into account. */
export function waitsOf(app: Seen, run: Run, d: Doing): Wait[] {
  if ((d.phase !== 'run' && d.phase !== 'stop') || run.key.includes('#')) return [];
  const { runs, of } = app.data.events(run.date),
    { calls } = run.train,
    c = app.control,
    to = d.nexts[0] ?? d.at;
  return (of.get(run.train.no) ?? []).flatMap((e): Wait[] => {
    if (runs[e.wait].train.no !== run.train.no || (d.phase === 'stop' ? e.wi !== d.at : e.wi <= d.at || e.wi > to))
      return [];
    const other = runs[e.go],
      cut = c.cutAt(other);
    if (c.cancelled(other) || c.ended(other) || (cut >= 0 && e.gi >= cut) || e.gi < c.fromAt(other)) return [];
    const x = other.train.calls[e.gi],
      min = c.lateMinutes(other),
      comes = x.arr + min * 60,
      goes = x.dep + min * 60,
      leaves = calls[e.wi].dep + d.late,
      meet = e.kind === 'meet',
      no = `${other.train.no} 次`,
      verb = x.pass ? '通過' : '到',
      sure = e.sure && !min && !d.late,
      here = d.phase === 'stop',
      place = `在${app.name(e.c)}`;
    const say = (a: string, b: string): Wait[] => [{ e, other, text: [a, no, b], sure }];
    if (here ? d.now > (meet ? comes : goes) + 15 : (meet ? comes : goes) < calls[e.wi].arr + d.late)
      return here ? say('', meet ? '已經到了，交會完成' : '已經先走') : [];
    if (c.openAt(other, e.gi)) return say(here ? '正在等 ' : `原訂${place}等 `, '，它什麼時候到還不知道');
    if (comes > leaves + 60 && min * 60 > d.late)
      return say(
        `原訂${here ? '在這裡' : place}${meet ? '等 ' : '讓 '}`,
        `${meet ? '交會' : '先走'}，但它晚 ${min} 分，實際順序由臺鐵調度`,
      );
    if (here)
      return say(
        meet ? '正在等 ' : '正在待避 ',
        comes <= d.now ? '，它正停在這一站' : `${meet ? '交會' : ''}，預計 ${hms(comes)} ${verb}`,
      );
    return say(
      `接著${place}${meet ? '等 ' : '待避 '}`,
      `${meet ? '交會' : ''}，約停 ${Math.max(1, Math.round(e.secs / 60))} 分`,
    );
  });
}

/** One line that says it all, for the hover tip. */
export function briefOf(app: Seen, run: Run, d = doingOf(app, run)): string {
  const { calls } = run.train,
    name = (i: number) => app.name(calls[i].c),
    time = (i: number, what: 'arr' | 'dep') => {
      const x = dueOf(app, run, d, i, what);
      return x.open ? '時間未定' : `${x.est ?? x.plan} ${what === 'arr' ? '到' : '開'}`;
    };
  const late = d.late >= 60 ? `晚 ${Math.round(d.late / 60)} 分` : app.control.reported(run) ? '準點' : '',
    wait = waitsOf(app, run, d)[0];
  if (d.phase === 'off') return '今天停駛';
  if (d.phase === 'other') return `${shortDate(run.date)} 的班次`;
  if (d.phase === 'done') return d.cut > 0 ? `${name(d.cut)}起取消，已提前結束` : '已抵達終點';
  const main =
    d.phase === 'before'
      ? `${name(d.from)} ${time(d.from, 'dep')}`
      : d.phase === 'stop'
        ? d.nexts.length
          ? d.hold
            ? `在${name(d.at)}停車等候`
            : `停靠${name(d.at)}，${time(d.at, 'dep')}`
          : `已到終點${name(d.at)}`
        : d.nexts.length
          ? `下一站${name(d.nexts[0])}，${time(d.nexts[0], 'arr')}`
          : '';
  return [main, late, d.phase === 'stop' && wait ? wait.text.join('') : ''].filter(Boolean).join('，');
}
