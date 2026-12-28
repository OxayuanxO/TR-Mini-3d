// Puts together what the look-ahead (ahead.ts) needs from what is known: how long trains have been standing, and how fast they are let through
// where the line is not free. Nothing here knows of any one incident: it is all read off the board.
import type { Log, Report } from '../ran.ts';
import { ahead, type Course, type Going, type Line } from './ahead.ts';
import { lateAt, type Known } from './delay.ts';
import { REPORTING } from './board.ts';
import type { Net, Train } from './engine.ts';
import type { Event } from './events.ts';
import type { Gain } from './slack.ts';
import { candidates, type Yard } from './yard.ts';

/** The board tells of a standing train every minute: after a longer silence it is another stand, unless the delay grew by all of it. */
const TOLD = 420,
  /** A report older than this says nothing of whether it still stands. */ NEW = 200;
/** A train by itself that stands with a growing delay: nothing more up to `after` minutes, then this part of what goes beyond, at most `most`. */
const ALONE = { from: 9, after: 8, part: 0.3, most: 20 };
/** Where others stand as well it does not matter how long it has stood, but how fast trains get away there: so many did in the last while, in so many
 * minutes of standing, `least` minutes each not counted. To begin with, as if `known` had taken `usual` minutes each. Half of them go on after 0.7 of
 * the mean; a little more than that, since the ones that stand longest are in the way of the most. Over the disordered ones of 33 days this was half
 * as far off as going by the time it has stood; see docs/v2/model.md. */
const AMONG = { others: 2, least: 3, known: 4, usual: 6, part: 0.9, most: 60 };
/** No word yet of a train from the next station that the board reports from: then it is not there yet. Of late trains this was so in seven to nine
 * cases of ten, and the longer it was overdue, the longer it still took; those on time are too often left out. Seconds late from which, and overdue from and up to which. */
const UNHEARD = { from: 300, least: 45, most: 2700 },
  STILL = 40,
  MORE = 0.4,
  /** The board is so many seconds behind. */ BEHIND = 25;
/** Others standing within so many stations, for so many minutes. */
const NEAR = 4,
  STANDS = 4;
/** How fast trains come out of a stretch: looked at for so long, where at least two lost three minutes in the last forty; the usual time between two of them, a little less. */
const WHILE = 4500,
  LOST = 3,
  LATELY = 2400,
  PART = 0.9,
  MOST = 1500;

/** How many tracks a train can use at a station on its way: by the tables of the yards, and two at least where the timetable has one pass another. */
export function rooms(yards: Record<string, Yard>, trains: Train[], list: Event[]): Line['tracks'] {
  const by = (c: Train['calls'][number] | undefined) => (c ? c.c + (c.alt ? '~' : '') : null),
    planned = new Set(
      list
        .filter((e) => e.kind === 'overtake')
        .map(({ c, wait, wi }) => {
          const { calls } = trains[wait];
          return `${c}|${by(calls[wi - 1])}|${by(calls[wi + 1])}`;
        }),
    );
  return (c, from, to) =>
    Math.max(yards[c] ? candidates(yards[c], from, to, true).length : 0, planned.has(`${c}|${from}|${to}`) ? 2 : 0);
}
/** Whether it stood all the time between two reports: nothing may have been taken down in between, but then its delay has grown by as much. */
const still = (a: Report, b: Report) =>
  a.station === b.station && b.delay >= a.delay && (b.t - a.t <= TOLD || (b.delay - a.delay) * 60 >= b.t - a.t - 90);
/** Seconds a train has stood where it was last reported, by a delay that grew from report to report; 0 if it has not. */
export function stood(l: Report[]): number {
  const last = l.at(-1);
  if (!last) return 0;
  let from = last.t; // the start of the first minute that made it later: its stop by the timetable does not count
  for (let i = l.length - 1; i > 0; i--) {
    const a = l[i - 1],
      b = l[i];
    if (!still(a, b)) break;
    if (b.delay > a.delay) from = a.t;
  }
  return last.t - from;
}
/** A time a train stood with a growing delay, from the third minute on; `gone`: it was reported further on since. */
export interface Stint {
  station: string;
  from: number;
  to: number;
  gone: boolean;
}
export function stints(l: Report[]): Stint[] {
  const out: Stint[] = [];
  let from = NaN;
  for (let i = 1; i <= l.length; i++) {
    const a = l[i - 1],
      b = l[i];
    if (b && still(a, b)) {
      if (b.delay > a.delay && Number.isNaN(from)) from = a.t;
      continue;
    }
    if (a.t - from >= AMONG.least * 60)
      out.push({ station: a.station, from: from + AMONG.least * 60, to: a.t, gone: !!b });
    from = NaN;
  }
  return out;
}
/** Seconds a train among others is likely to go on standing at `now`, by what became of those standing within `near` in the last while. */
export function going(list: Stint[], near: Set<string>, now: number): number {
  let stood = AMONG.known * AMONG.usual * 60,
    gone = AMONG.known;
  for (const x of list) {
    if (!near.has(x.station) || x.to < now - WHILE || x.from > now) continue;
    stood += Math.max(0, Math.min(x.to, now) - Math.max(x.from, now - WHILE));
    if (x.gone) gone++;
  }
  return Math.min(AMONG.most * 60, (AMONG.part * stood) / gone);
}
/** Whether the board says at `now` that a train is standing: two minutes and more, and a delay that has grown by as much. One more minute alone is what a train loses by leaving a little late. */
export function stands(l: Report[], now: number): boolean {
  const last = l.at(-1);
  if (!last || now - last.t > NEW) return false;
  const from = l.findLast((x) => x.station !== last.station || x.delay <= last.delay - 2);
  return from?.station === last.station && stood(l) >= 120;
}
/** The same knowledge of a train, seeing that at `at` (seconds of its own day) the board had not yet reported it at the next station where it does. */
export function unheard(tr: Train, k: Known, g: Gain, free: boolean, from: number, at: number): Known {
  const { calls } = tr,
    n = calls.findIndex((c, i) => i > from && REPORTING.has(c.c));
  if (n < 0 || n >= calls.length - 1) return k;
  if (k.late < UNHEARD.from) return k;
  const over = at - BEHIND - calls[n].arr - lateAt(k, g, calls[n].arr, free);
  if (over < UNHEARD.least || over > UNHEARD.most) return k;
  const late = at + STILL + MORE * over - calls[n].arr;
  return { t: Math.max(k.t, Math.min(at - late, calls[n].arr - 1)), late, seen: k.seen };
}
/** Seconds between two trains on each stretch ("4120>4130") where they are let through one by one. */
export function rhythm(log: Log, trains: Map<string, Train>, now: number): Map<string, number> {
  const went = new Map<string, number[]>(),
    lost = new Map<string, number>(),
    out = new Map<string, number>();
  for (const [no, l] of log.by) {
    const tr = trains.get(no);
    if (!tr) continue;
    let i = l.length - 1;
    while (i > 0 && l[i - 1].t > now - WHILE) i--;
    for (let first = l[i]; i < l.length - 1; i++) {
      if (l[i + 1].station === l[i].station) continue;
      const k = tr.calls.findIndex((c) => c.c === l[i].station);
      if (k >= 0 && k < tr.calls.length - 1 && l[i].t <= now) {
        const way = `${tr.calls[k].c}>${tr.calls[k + 1].c}`;
        (went.get(way) ?? went.set(way, []).get(way)!).push(l[i].t);
        if (l[i].delay - first.delay >= LOST && l[i].t > now - LATELY) lost.set(way, (lost.get(way) ?? 0) + 1);
      }
      first = l[i + 1];
    }
  }
  for (const [way, l] of went) {
    if ((lost.get(way) ?? 0) < 2 || l.length < 3) continue;
    const gaps = l
      .sort((a, b) => a - b)
      .slice(1)
      .map((t, i) => t - l[i])
      .slice(-6)
      .sort((a, b) => a - b);
    out.set(way, Math.min(MOST, gaps[gaps.length >> 1] * PART));
  }
  return out;
}
/** A train as the page knows it. */
export interface Known1 {
  key: string;
  train: Train;
  /** Seconds from today's midnight to that of its own day. */ add: number;
  /** What is known of its delay; for one not yet reported, what it is likely to be. */ known: Known;
  gain: Gain;
  free: boolean;
  stuck?: boolean;
  last?: number;
}
/** Every train from now on. `log`: the reports of the last hour and more, in seconds of today; `now` too. */
export function outlook(
  net: Net,
  all: Known1[],
  log: Log,
  line: Omit<Line, 'gap'>,
  now: number,
  reach?: number,
): Map<string, Course> {
  const by = new Map(all.map((x) => [x.train.no, x.train])),
    stands = new Map<string, { station: string; secs: number; t: number }>();
  for (const x of all) {
    const l = log.by.get(x.train.no),
      last = l?.at(-1);
    if (!l || !last || now - last.t > TOLD || !Number.isFinite(x.known.seen)) continue;
    const secs = stood(l);
    if (secs >= 60) stands.set(x.key, { station: last.station, secs, t: last.t });
  }
  const around = new Map<string, Set<string>>(),
    wide = (c: string) => {
      let s = around.get(c);
      if (!s) {
        s = new Set([c]);
        for (let n = 0, edge = [c]; n < NEAR; n++)
          for (const x of (edge = edge.flatMap((e) => net.neighbours(e)).filter((e) => !s!.has(e)))) s.add(x);
        around.set(c, s);
      }
      return s;
    };
  let past: Stint[] | undefined;
  const movers = all.map((one): Going => {
    const l = log.by.get(one.train.no),
      from = l && Number.isFinite(one.known.seen) ? one.train.calls.findIndex((c) => c.c === l.at(-1)!.station) : -1,
      x = from < 0 ? one : { ...one, known: unheard(one.train, one.known, one.gain, one.free, from, now - one.add) };
    const s = stands.get(x.key),
      i = s ? x.train.calls.findIndex((c) => c.c === s.station) : -1;
    if (!s || i < 0 || i >= (x.last ?? x.train.calls.length - 1) || now - s.t > NEW) return x;
    let others = 0;
    if (s.secs >= AMONG.least * 60)
      for (const [key, o] of stands)
        if (key !== x.key && o.secs >= STANDS * 60 && wide(s.station).has(o.station)) others++;
    const among = others >= AMONG.others,
      seen = s.t - x.add,
      since = seen - s.secs;
    if (!among && s.secs < ALONE.from * 60) return { ...x, stand: { i, since } };
    const rest = among
      ? going((past ??= [...log.by.values()].flatMap(stints)), wide(s.station), now)
      : Math.min(ALONE.most * 60, (s.secs - ALONE.after * 60) * ALONE.part);
    const { dep } = x.train.calls[i];
    return {
      ...x,
      stand: { i, since, until: seen + rest },
      known: { t: dep, late: Math.max(0, seen - dep), seen: x.known.seen },
    };
  });
  const gaps = rhythm(log, by, now);
  return ahead(movers, { ...line, gap: (way) => gaps.get(way.replace('~', '')) }, now, reach);
}
