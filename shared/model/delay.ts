// What is known of how late a train is, and what that makes of its place now and its times further on.
import type { Train } from './engine.ts';
import { gained, type Gain } from './slack.ts';

/** One report of TRA's board: 0 coming into the station, 1 standing there, 2 left; `t` in seconds of the train's own day, `delay` in minutes. */
export interface Report {
  t: number;
  station: string;
  status: number;
  delay: number;
}
/** The last thing known: at second `t` of its timetable it was `late` seconds late. */
export interface Known {
  t: number;
  late: number;
  /** Second of the train's day this was so. */ seen: number;
}
/** A train this late uses the slack of its timetable; it is content with being one minute late. */
const WORTH = 120,
  CONTENT = 60;
/** For so many seconds a late train wins back what its timetable has to spare; further on something else comes up again, and it is this part of it. */
const SOON = 1200,
  PART = 0.5;
/** The board counts whole minutes, so its delay is nudged by up to this many seconds to agree with where it says the train is. */
const ROUND = 90;

/**
 * Where a report puts a train. The board tells of it when it comes into a station and again when it has left, both times as status 2 (in 14,000 reports
 * of December 2026 it never said anything else), so that it is the time that tells which: the first word comes within half a minute of its arrival, the
 * last about a minute after it leaves.
 */
export function known(tr: Train, x: Report): Known {
  let late = x.delay * 60;
  const c = tr.calls.find((k) => k.c === x.station);
  if (c) {
    const t = x.t - late,
      want = x.status === 0 ? Math.min(t, c.arr) : c.pass ? c.arr : Math.max(t, c.arr);
    if (Math.abs(want - t) <= ROUND) late = x.t - want;
  }
  late = Math.max(0, late);
  return { t: x.t - late, late, seen: x.t };
}
/** Seconds late when it is at second `t` of its timetable. `free`: nothing on the line is in its way, so it makes up time. */
export function lateAt(k: Known, g: Gain, t: number, free: boolean): number {
  if (!free || k.late < WORTH || t <= k.t) return k.late;
  const at = gained(g, k.t),
    soon = gained(g, Math.min(t, k.t + SOON)) - at,
    won = soon + PART * (gained(g, t) - at - soon);
  return Math.max(CONTENT, k.late - won);
}
/** The second of its timetable a train is at when its day is `sec` seconds old: the t for which t + lateAt(t) = sec. */
export function timeOf(k: Known, g: Gain, sec: number, free: boolean): number {
  let lo = sec - k.late;
  if (!free || k.late < WORTH || lo <= k.t) return lo;
  let hi = sec - CONTENT;
  if (lateAt(k, g, lo, free) >= k.late) return lo;
  for (let n = 0; n < 18 && hi - lo > 0.01; n++) {
    const mid = (lo + hi) / 2;
    if (mid + lateAt(k, g, mid, free) < sec) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
