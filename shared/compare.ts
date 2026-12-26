// Differences between two timetables, and what is out of the ordinary on one day.
import type { Pattern } from './model/engine.ts';
export interface Version {
  trains: number[];
  notes: Record<string, string>;
}
export type Patterns = Record<string, Pattern>;
export interface StopTime {
  c: string;
  arr: number;
  dep: number;
}
/** Times are half-minutes in the archive; seconds here. */
export interface Plain {
  id: number;
  no: string;
  cls: string;
  stops: StopTime[];
}
export interface Change {
  no: string;
  kind: 'added' | 'removed' | 'changed';
  a?: Plain;
  b?: Plain;
  /** Seconds, positive when later. */ shift?: { uniform: boolean; max: number; stops: number };
  plus?: string[];
  minus?: string[];
  cls?: boolean;
  ends?: boolean;
}

export function plain(patterns: Patterns, id: number): Plain {
  const p = patterns[id],
    l = p[6],
    stops: StopTime[] = [];
  for (let i = 0; i < l.length; i += 3)
    stops.push({ c: String(l[i]), arr: (l[i + 1] as number) * 30, dep: (l[i + 2] as number) * 30 });
  return { id, no: p[1], cls: p[2], stops };
}
export function diff(patterns: Patterns, a: Version, b: Version): Change[] {
  const A = new Map(a.trains.map((i) => [patterns[i][1], i])),
    B = new Map(b.trains.map((i) => [patterns[i][1], i])),
    out: Change[] = [];
  for (const [no, i] of A) {
    const j = B.get(no);
    if (j === i) continue;
    const x = plain(patterns, i);
    if (j === undefined) {
      out.push({ no, kind: 'removed', a: x });
      continue;
    }
    const y = plain(patterns, j),
      at = new Map(y.stops.map((s) => [s.c, s])),
      had = new Set(x.stops.map((s) => s.c)),
      ds: number[] = [];
    let same = 0;
    x.stops.forEach((s, k) => {
      const t = at.get(s.c);
      if (!t) return;
      const first = k === 0 || t === y.stops[0],
        last = k === x.stops.length - 1 || t === y.stops.at(-1),
        d = first
          ? t.dep - s.dep
          : last
            ? t.arr - s.arr
            : Math.abs(t.dep - s.dep) >= Math.abs(t.arr - s.arr)
              ? t.dep - s.dep
              : t.arr - s.arr;
      if (d) ds.push(d);
      else same++;
    });
    out.push({
      no,
      kind: 'changed',
      a: x,
      b: y,
      cls: x.cls !== y.cls,
      ends: x.stops[0].c !== y.stops[0].c || x.stops.at(-1)!.c !== y.stops.at(-1)!.c,
      plus: y.stops.filter((s) => !had.has(s.c)).map((s) => s.c),
      minus: x.stops.filter((s) => !at.has(s.c)).map((s) => s.c),
      shift: ds.length
        ? {
            uniform: same === 0 && new Set(ds).size === 1,
            max: ds.reduce((m, d) => (Math.abs(d) > Math.abs(m) ? d : m), 0),
            stops: ds.length,
          }
        : undefined,
    });
  }
  for (const [no, j] of B) if (!A.has(no)) out.push({ no, kind: 'added', b: plain(patterns, j) });
  return out.sort((p, q) => +p.no - +q.no);
}
const apart = (a: Version, b: Version) => {
  const s = new Set(a.trains);
  let n = 0;
  for (const i of b.trains) if (!s.delete(i)) n++;
  return n + s.size;
};
export type Days = Record<string, Version[]>;
export type Shift = (date: string, days: number) => string;
/** Dates on which many trains change compared with a week before, while the day before was still as usual. */
export function changeDates(days: Days, shift: Shift, least = 60): { from: string; to: string; n: number }[] {
  const last = (d: string) => days[d]?.at(-1),
    n = (d: string) => {
      const a = last(shift(d, -7)),
        b = last(d);
      return a && b ? apart(a, b) : 0;
    };
  return Object.keys(days)
    .sort()
    .flatMap((d) => {
      const k = n(d);
      return k >= least && n(shift(d, -1)) < least ? [{ from: shift(d, -7), to: d, n: k }] : [];
    });
}
export interface Special {
  no: string;
  plain: Plain;
  why: string;
  /** The reason is quoted from the official note, not worked out by comparing dates. */ official: boolean;
  was?: Plain;
}
export interface Day {
  extra: Special[];
  cancelled: Special[];
  changed: Special[];
  weekly: Special[];
  /** Set when a new timetable starts on this date. */ starts?: {
    from: string;
    added: number;
    removed: number;
    changed: number;
  };
  compared: string[];
}
/** The part of an official note that says when the train runs. */
export const runsWhen = (note: string | undefined) => (note ?? '').match(/^[^。]*(行駛|停駛)/)?.[0] ?? '';
/** A remark the railway added after ※ explains a change better than we can. */
const because = (note: string | undefined, otherwise: string) => {
  const m = note?.match(/※(.+)/)?.[1];
  return { why: m ?? otherwise, official: !!m };
};
const WEEK = '日一二三四五六';
/** Weekdays (0 = Sunday) named in a rule such as 逢週一、五至日. */
export function weekdays(rule: string): Set<number> {
  const out = new Set<number>(),
    m = rule.match(/週([日一二三四五六、至]+)/)?.[1] ?? '',
    order = '一二三四五六日';
  for (const part of m.split('、')) {
    const [x, y] = part.split('至');
    if (!x) continue;
    const i = order.indexOf(x),
      j = y ? order.indexOf(y) : i;
    for (let k = i; k <= j; k++) out.add(WEEK.indexOf(order[k]));
  }
  return out;
}
/** Dates written out in a rule such as 民國115年12月4、6、11-13日. */
export function datesIn(rule: string): Set<string> {
  const out = new Set<string>();
  for (const m of rule.matchAll(/民國(\d+)年(\d+)月([\d、-]+)日/g))
    for (const part of m[3].split('、')) {
      const [x, y] = part.split('-').map(Number);
      for (let d = x; d <= (y || x); d++)
        out.add(`${+m[1] + 1911}${m[2].padStart(2, '0')}${String(d).padStart(2, '0')}`);
    }
  return out;
}
export function special(patterns: Patterns, days: Days, shift: Shift, date: string): Day {
  const now = days[date].at(-1)!,
    byNo = (v: Version) => new Map(v.trains.map((i) => [patterns[i][1], i])),
    today = byNo(now),
    at = (n: number) => {
      const v = days[shift(date, n)]?.at(-1);
      return v ? [{ d: shift(date, n), v, m: byNo(v) }] : [];
    };
  const before = [...at(-7), ...at(-14)],
    after = [...at(7), ...at(14)],
    same = [...before, ...after],
    old = at(-1)[0],
    week = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6))).getUTCDay();
  const out: Day = { extra: [], cancelled: [], changed: [], weekly: [], compared: same.map((x) => x.d).sort() };
  if (before.length && old) {
    // a new timetable: differs from last week, agrees with next week, and yesterday was still the old one
    const d = diff(patterns, before[0].v, now),
      fresh = d.filter(
        (c) => c.kind === 'changed' && old.m.get(c.no) !== c.b!.id && after.every((x) => x.m.get(c.no) === c.b!.id),
      ).length;
    if (before[0].d === shift(date, -7) && fresh >= 30)
      out.starts = {
        from: before[0].d,
        added: d.filter((c) => c.kind === 'added').length,
        removed: d.filter((c) => c.kind === 'removed').length,
        changed: d.filter((c) => c.kind === 'changed').length,
      };
  }
  // How often each schedule of a train number is used in the four weeks around this day.
  const used = new Map<string, Map<number, number>>();
  for (let n = -14; n <= 14; n++)
    for (const { m } of at(n))
      for (const [no, id] of m) {
        const u = used.get(no) ?? used.set(no, new Map()).get(no)!;
        u.set(id, (u.get(id) ?? 0) + 1);
      }
  for (const [no, id] of today) {
    const when = runsWhen(now.notes[id]),
      p = plain(patterns, id);
    if (/^民國.*行駛$/.test(when)) {
      out.extra.push({ no, plain: p, why: when, official: true });
      continue;
    }
    if (/^逢.*行駛$/.test(when)) out.weekly.push({ no, plain: p, why: when, official: true });
    const u = used.get(no)!,
      [usual, times] = [...u].reduce((x, y) => (y[1] > x[1] ? y : x)),
      all = (l: typeof same) => l.length > 0 && l.every((x) => x.m.get(no) === id);
    if (!/^逢|^每日/.test(when) && same.length > 1 && same.every((x) => !x.m.has(no))) {
      out.extra.push({ no, plain: p, why: '前後幾週的同一天都沒有這班車', official: false });
      continue;
    }
    if (usual !== id && times >= 2 * u.get(id)! && !all(before) && !all(after))
      out.changed.push({ no, plain: p, was: plain(patterns, usual), ...because(now.notes[id], '和平常的時刻不同') });
    else if (
      !out.starts &&
      all(after) &&
      old?.m.has(no) &&
      old.m.get(no) !== id &&
      before[0]?.m.has(no) &&
      before[0].m.get(no) !== id
    )
      out.changed.push({
        no,
        plain: p,
        was: plain(patterns, before[0].m.get(no)!),
        why: '今天起改時刻',
        official: false,
      });
  }
  const seen = new Set(today.keys()),
    earlier = new Set<string>();
  let past = false; // trains that only start later are not cancelled today
  for (let n = -14; n < 0; n++)
    for (const { m } of at(n)) {
      past = true;
      for (const no of m.keys()) earlier.add(no);
    }
  for (const { m, v } of same)
    for (const [no, id] of m) {
      if (seen.has(no) || (past && !earlier.has(no))) continue;
      seen.add(no);
      const when = runsWhen(v.notes[id]),
        add = (why: string, official: boolean) => out.cancelled.push({ no, plain: plain(patterns, id), why, official });
      if (/^民國.*停駛$/.test(when) && datesIn(when).has(date)) {
        add(when, true);
        continue;
      }
      if (/^民國.*行駛$/.test(when) || (/^逢.*行駛$/.test(when) && !weekdays(when).has(week))) continue;
      if (/^逢.*停駛$/.test(when)) {
        if (/例假日/.test(when) && !weekdays(when).has(week)) add(when, true);
        continue;
      } // a weekday running as a holiday
      if (same.length > 1 && before.every((x) => x.m.has(no)) && after.every((x) => x.m.has(no)))
        add('前後幾週的同一天有開，今天沒有', false);
    }
  for (const k of ['extra', 'cancelled', 'changed', 'weekly'] as const)
    out[k].sort((p, q) => p.plain.stops[0].dep - q.plain.stops[0].dep);
  return out;
}
