// A whole day of TRA's own record, minute by minute, for running the page's model on it: a new board every two minutes, every train drawn, and where each really was.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { events } from '../../../shared/model/events.ts';
import { spot } from '../../../shared/model/engine.ts';
import { known } from '../../../shared/model/delay.ts';
import { outlook, rooms, stands } from '../../../shared/model/outlook.ts';
import { wasAt, wayOf, type Way } from '../../../shared/model/past.ts';
import { Log, type Ran, type Report } from '../../../shared/ran.ts';
import type { Fleet } from '../../../shared/model/fleet.ts';
import { Trouble } from '../../../shared/model/trouble.ts';
import { assign, type Yard } from '../../../shared/model/yard.ts';
import { fleetOf, runsOf, type At, type Run } from './all.ts';
import { days, net, type Day } from './boards.ts';
import { gain } from './play.ts';

export const yards = JSON.parse(
  readFileSync(new URL('../../../data/rail/yard.json', import.meta.url), 'utf8'),
) as Record<string, Yard>;
/** The short record keeps the first and the last word of each stay; while a train stands, the board says it anew every minute. */
const minutes = (l: Report[]) =>
  l.flatMap((x, i) => {
    const n = l[i + 1],
      out = [x];
    // Only a delay that grew with the time is a stand; a first word before its time, and the next an hour later, are not.
    if (
      n?.station === x.station &&
      (n.t - x.t < 300 || Math.abs((n.delay - x.delay) * 60 - (n.t - x.t)) < 0.35 * (n.t - x.t))
    )
      for (let t = x.t + 60; t < n.t - 30; t += 60)
        out.push({ ...x, t, delay: Math.floor(x.delay + ((n.delay - x.delay) * (t - x.t)) / (n.t - x.t)) });
    return out;
  });
export interface Told {
  day: Day;
  runs: Run[];
  log: Log;
  /** Where each train really was. */ ways: Map<string, Way>;
}
export function record(date: string): Told {
  const day = days.find((d) => d.date === date)!,
    ran = JSON.parse(
      gunzipSync(readFileSync(new URL(`../../data/ran-${date}.json.gz`, import.meta.url))).toString(),
    ) as Ran,
    log = new Log(),
    ways = new Map<string, Way>();
  log.hours(ran.hours);
  for (const [no, l] of log.by) {
    const tr = day.trains.get(no),
      w = tr && wayOf(tr, l);
    if (w) ways.set(no, w);
    log.by.set(no, minutes(l));
  }
  return { day, runs: runsOf([...day.trains.values()].filter((t) => ways.has(t.no))), log, ways };
}
export interface Picture {
  t: number;
  at: (At & { t: number })[];
}
/** Draws the trains from `t0` to `t1` with what was known at the time; `look`: with the look-ahead, or only with the delays. */
export function drive(
  { runs, log, ways }: Told,
  t0: number,
  t1: number,
  look: boolean,
  show: (p: Picture) => void,
  every = 120,
  step = 1,
  made?: (f: Fleet<Run>) => void,
) {
  const trains = runs.map((r) => r.train),
    room = rooms(yards, trains, events(net, trains)),
    still = new Set<string>(),
    next = new Map<string, number>(),
    trouble = new Trouble(net);
  let tracks = new Map<string, ArrayLike<number>>();
  const fleet = fleetOf(runs, { still: (r) => still.has(r.key) }, (r, i) => tracks.get(r.key)?.[i] ?? -1);
  made?.(fleet);
  const ahead = (now: number, seen: Log) => {
    const courses = outlook(
      net,
      runs
        .filter((r) => fleet.fact(r) || r.train.start > now - 120)
        .map((r) => ({
          key: r.key,
          train: r.train,
          add: 0,
          known: fleet.fact(r) ?? { t: r.train.start, late: 0, seen: -Infinity },
          gain: fleet.gain(r),
          free: true,
        })),
      seen,
      { tracks: room, single: (t) => fleet.traffic!.way(t) },
      now,
    );
    fleet.foresee(courses);
    fleet.traffic!.order((r, p, add) => {
      const c = courses.get(r.key),
        i = p.gate >= 0 ? p.gate : r.train.calls.findLastIndex((x) => x.m <= p.stop);
      return c && i >= c.from ? p.hold + fleet.lateOn(r as Run, i, true) + add : undefined;
    });
  };
  const board = (now: number) => {
    const seen = new Log();
    still.clear();
    for (const r of runs) {
      const l = log.by.get(r.key)!;
      let k = next.get(r.key) ?? 0;
      while (k < l.length && l[k].t <= now - 20) trouble.add(r.key, l[k].station, l[k].delay, l[k++].t);
      next.set(r.key, k);
      const past = l.slice(Math.max(0, k - 60), k).filter((x) => x.t > now - 5400);
      if (!past.length) continue;
      seen.by.set(r.key, past);
      if (past.at(-1)!.t > now - 900) fleet.report(r, past.at(-1)!);
      if (stands(past, now)) still.add(r.key);
    }
    const rough = trouble.rough(now);
    for (const r of runs) fleet.rough(r, rough ? (c) => rough(r.key, c) : undefined);
    if (look) ahead(now, seen);
    const was = tracks,
      moved = runs.map((r) => ({
        ...r.train,
        calls: r.train.calls.map((c, i) => ({
          ...c,
          arr: c.arr + fleet.lateOn(r, i),
          dep: c.dep + fleet.lateOn(r, i, true),
        })),
      })),
      index = new Map(moved.map((t, i) => [t, i])),
      got = assign(
        yards,
        moved,
        (t, i) => {
          const k = was.get(runs[index.get(t)!].key)?.[i] ?? -1;
          return k >= 0 ? { tracks: [k], src: 'estimate', weight: 1500 } : null;
        },
        undefined,
        [now - 900, now + 5400],
      );
    tracks = new Map(runs.map((r, n) => [r.key, got[n].k.map((x, i) => (x < 0 ? (was.get(r.key)?.[i] ?? -1) : x))]));
  };
  for (let t = t0, asked = -Infinity; t <= t1; t += step) {
    if (t - asked >= every) board((asked = t));
    fleet.frame(t * 1000);
    const at: Picture['at'] = [];
    for (const r of runs) {
      if (!fleet.drawn(r) && (t < r.train.start - 1800 || t - (fleet.fact(r)?.late ?? 0) > r.train.end + 120)) continue;
      const d = fleet.at(r, t);
      if (d.t >= r.train.start && d.t < r.train.end) at.push({ r, m: d.m, t: d.t });
    }
    show({ t, at });
  }
  return fleet;
}
/** Metres along its way where a train really was. */
export const really = (r: Run, w: Way, t: number) => spot(r.train, wasAt(w, gain(r.train), t)).m;
export { known };
