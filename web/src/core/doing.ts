// What a train is doing at this moment, worked out once for its panel, the map's hover tip and the driver's cab.
// No page elements in here, so that the checks can run it as well.
import type { Run } from './data.ts';
import { shift, shortDate } from './clock.ts';
import { hms, locate } from '../../../shared/model/engine.ts';
import type { Event } from '../../../shared/model/events.ts';
import type { Real } from './data.ts';

/** The part of the app these look at. */
export interface Seen {
  clock: { date: string; sec: number };
  name(code: string): string;
  delayOf(r: Run): number;
  data: { events(date: string): { runs: Run[]; of: Map<string, Real[]>; plan?: Event[] } };
  control: {
    fromAt(r: Run): number;
    cutAt(r: Run): number;
    cancelled(r: Run): boolean;
    ended(r: Run): boolean;
    /** The call at which the record of a past day breaks off, once that is behind it; -1 otherwise. */
    lostAt?(r: Run): number;
    held(r: Run): boolean;
    unsure(r: Run): number;
    stuckNow(r: Run): boolean;
    speedOf(r: Run): number | undefined;
    lateAt(r: Run, i: number, leaving?: boolean): number;
    rangeAt(r: Run, i: number): { before: number; after: number } | null;
    lateMinutes(r: Run): number;
    reported(r: Run): boolean;
    openAt(r: Run, i: number, beyond?: boolean): string;
    /** Seconds late it really was when it came to a call behind it, or left there; null if TRA did not tell. */
    was?(r: Run, i: number, leaving: boolean): number | null;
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
  /** Nobody took down what became of it after `at`. */
  lost: boolean;
}
export function doingOf(app: Seen, run: Run): Doing {
  const { control: c, clock } = app,
    { calls } = run.train,
    cut = c.cutAt(run),
    first = c.fromAt(run),
    start = first ? calls[first].arr : run.train.start,
    day = run.date === clock.date ? 0 : run.date === shift(clock.date, -1) ? 86400 : NaN,
    now = clock.sec + day;
  const stops = calls.flatMap((x, i) => (x.pass || i < first || (cut >= 0 && i >= cut) ? [] : [i])),
    d: Doing = {
      phase: 'off',
      at: -1,
      m: 0,
      kmh: 0,
      hold: false,
      nexts: [],
      now,
      late: 0,
      still: false,
      cut,
      from: first,
      lost: false,
    };
  if (c.cancelled(run)) return d;
  if (c.ended(run)) return { ...d, phase: 'done', at: stops.at(-1) ?? 0 };
  if (Number.isNaN(day)) return { ...d, phase: 'other', nexts: stops };
  const lost = c.lostAt?.(run) ?? -1;
  if (lost >= 0) return { ...d, phase: 'done', at: lost, lost: true };
  const t = now - app.delayOf(run),
    w = locate(run.train, t),
    late = c.lateMinutes(run) * 60;
  if (!w || (first > 0 && t < start))
    return t < start ? { ...d, phase: 'before', nexts: stops, late } : { ...d, phase: 'done', at: calls.length - 1 };
  const still = c.held(run) || c.unsure(run) > 0 || c.stuckNow(run),
    from = w.kind === 'run' ? w.from : w.at,
    m = calls[from].m + (w.kind === 'run' ? (calls[from + 1].m - calls[from].m) * w.frac : 0),
    speed = w.kind === 'run' ? (c.speedOf(run) ?? w.speed) : 0,
    // standing at a station it would run through: another train goes first there
    held = w.kind === 'run' && speed < 0.3 ? [from, from + 1].find((i) => Math.abs(calls[i].m - m) < 120) : undefined,
    at = held ?? from,
    stands = w.kind === 'stop' || held !== undefined;
  return {
    ...d,
    phase: stands ? 'stop' : 'run',
    at,
    m,
    kmh: stands || still ? 0 : speed * 3.6,
    hold: stands && calls[at].pass,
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
  /** `est` is what TRA reported when it was there, not an estimate. */ real?: boolean;
  /** Seconds from now, by the estimate if there is one. */ left: number;
}
export function dueOf(app: Seen, run: Run, d: Doing, i: number, what: 'arr' | 'dep'): Due {
  const t = run.train.calls[i][what],
    on = d.phase === 'run' || d.phase === 'stop',
    ahead =
      d.phase === 'before' ||
      (d.lost && i > d.at) ||
      (on && (i > d.at || (i === d.at && d.phase === 'stop' && what === 'dep')));
  if (i < d.from || (d.cut >= 0 && i >= d.cut)) return { plan: hms(t), est: null, open: false, left: t - d.now };
  if (!ahead) {
    // behind it: when it really came and went, as far as TRA told
    const was = d.phase === 'other' || d.phase === 'off' ? 0 : (app.control.was?.(run, i, what === 'dep') ?? 0);
    return { plan: hms(t), est: was >= 60 ? hms(t + was) : null, real: true, open: false, left: t + was - d.now };
  }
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
/** Waiting where it stands now; while it runs, what awaits it up to its next stop. With the delays of the moment another train may go first, or in another place, than the timetable has it. */
export function waitsOf(app: Seen, run: Run, d: Doing): Wait[] {
  if ((d.phase !== 'run' && d.phase !== 'stop') || run.key.includes('#')) return [];
  const { runs, of, plan } = app.data.events(run.date),
    { calls } = run.train,
    c = app.control,
    to = d.nexts[0] ?? d.at,
    here = d.phase === 'stop',
    mine = (e: Event) => runs[e.wait].train.no === run.train.no,
    near = (e: Event) => (here ? e.wi === d.at : e.wi > d.at && e.wi <= to),
    makes = (r: Run, i: number) => {
      const cut = c.cutAt(r);
      return !c.cancelled(r) && !c.ended(r) && (cut < 0 || i < cut) && i >= c.fromAt(r);
    },
    list = of.get(run.train.no) ?? [],
    out = list.flatMap((e): Wait[] => {
      if (!mine(e) || !near(e)) return [];
      const other = runs[e.go];
      if (!makes(other, e.gi)) return [];
      const x = other.train.calls[e.gi],
        min = c.lateMinutes(other),
        comes = x.arr + c.lateAt(other, e.gi),
        goes = x.dep + c.lateAt(other, e.gi, true),
        leaves = calls[e.wi].dep + c.lateAt(run, e.wi, true),
        meet = e.kind === 'meet',
        no = `${other.train.no} 次`,
        verb = x.pass ? '通過' : '到',
        sure = e.sure && !min && !d.late,
        place = `在${app.name(e.c)}`,
        was = e.was ? `，原訂在${app.name(e.was)}` : '';
      const say = (a: string, b: string): Wait[] => [{ e, other, text: [a, no, b], sure }];
      if (here ? d.now > (meet ? comes : goes) + 15 : (meet ? comes : goes) < calls[e.wi].arr + c.lateAt(run, e.wi))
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
          comes <= d.now ? '，它正停在這一站' : `${meet ? '交會' : ''}，預計 ${hms(comes)} ${verb}${was}`,
        );
      return say(
        `接著${'guess' in e ? '可能' : ''}${place}${meet ? '等 ' : '待避 '}`,
        `${meet ? '交會' : ''}，約停 ${Math.max(1, Math.round(e.secs / 60))} 分${was}`,
      );
    });
  // what the timetable has in this place and is not likely to happen here any more
  for (const e of plan ?? []) {
    if (!mine(e) || !near(e) || out.some((w) => w.other.key === runs[e.go].key) || out.length > 1) continue;
    const other = runs[e.go],
      now = list.find((x) => mine(x) && x.go === e.go),
      min = c.lateMinutes(other);
    if (now?.c === e.c || !makes(other, e.gi) || (!now && min < 1 && d.late < 60)) continue;
    // long gone, or it has been overtaken elsewhere
    if (other.train.calls[e.gi].dep + c.lateAt(other, e.gi, true) < d.now) continue;
    out.push({
      e,
      other,
      sure: false,
      text: [
        `原訂${here ? '在這裡' : `在${app.name(e.c)}`}${e.kind === 'meet' ? '等 ' : '讓 '}`,
        `${other.train.no} 次`,
        `${e.kind === 'meet' ? '交會' : '先走'}${min > 0 ? `，它晚 ${min} 分` : ''}，${now ? `可能改在${app.name(now.c)}` : '可能不等它'}`,
      ],
    });
  }
  return out;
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
  if (d.phase === 'off') return '停駛';
  if (d.phase === 'other') return `${shortDate(run.date)} 的班次`;
  if (d.lost) return '之後沒有紀錄';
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
