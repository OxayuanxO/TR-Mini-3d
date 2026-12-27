// Where a train really was, from what the board reported of it: told at the reports, in between by going evenly from one to the next.
import type { Report } from '../ran.ts';
import { lateAt, timeOf, type Known } from './delay.ts';
import type { Train } from './engine.ts';
import type { Gain } from './slack.ts';

/** From second to second of the train's own day (`sec`) the second of its timetable it was at (`t`); neither ever goes back. */
export interface Way {
  sec: number[];
  t: number[];
  last: Known;
}
/** The last word of a stop comes when the train is on its way out: seconds after it began to move. */
const OUT = 35,
  /** The report and the timetable agree on where it is to so many seconds. */ NEAR = 150;
/** `reports` in the order they came, seconds of the train's own day. null without any that fit it. */
export function wayOf(tr: Train, reports: Report[]): Way | null {
  const w: Way = { sec: [], t: [], last: { t: 0, late: 0, seen: 0 } },
    put = (sec: number, t: number) => {
      if (sec <= (w.sec.at(-1) ?? -Infinity)) return;
      const to = Math.max(t, w.t.at(-1) ?? -Infinity);
      w.sec.push(sec);
      w.t.push(to);
      w.last = { t: to, late: Math.max(0, sec - to), seen: sec };
    };
  let at = -1;
  for (const [n, x] of reports.entries()) {
    const i = tr.calls.findIndex((c) => c.c === x.station);
    if (i < at || i < 0 || x.t < tr.start - 1800) continue; // the board now and then goes back to an older place
    const c = tr.calls[i],
      first = i > at,
      goes = reports[n + 1]?.station !== x.station,
      t = x.t - x.delay * 60;
    at = i;
    if (Math.abs(t - c.arr) > NEAR && Math.abs(t - c.dep) > NEAR && !(t > c.arr && t < c.dep)) put(x.t, t);
    else if (c.pass) put(x.t, first ? c.arr : Math.max(c.arr, t));
    else if (goes && t >= c.dep + 25 && i < tr.calls.length - 1) {
      // it stood until then
      if (!first && x.t - OUT > w.sec.at(-1)!) put(x.t - OUT, c.dep);
      put(x.t, c.dep + OUT);
    } else put(x.t, first ? c.arr : Math.min(Math.max(t, c.arr), c.dep));
  }
  return w.t.length ? w : null;
}
/** The second of its timetable it was at when its day was `sec` seconds old. */
export function wasAt(w: Way, g: Gain, sec: number): number {
  const { sec: S, t: T } = w;
  if (sec <= S[0]) return sec - (S[0] - T[0]);
  if (sec >= S.at(-1)!) return Math.max(T.at(-1)!, timeOf(w.last, g, sec, true));
  let lo = 0,
    hi = S.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S[mid] <= sec) lo = mid;
    else hi = mid;
  }
  return T[lo] + ((T[hi] - T[lo]) * (sec - S[lo])) / (S[hi] - S[lo]);
}
/** Seconds late at second `t` of its timetable: when it came there, or with `leaving` when it went on. */
export function wasLate(w: Way, g: Gain, t: number, leaving = false): number {
  const { sec: S, t: T } = w;
  if (t < T[0]) return Math.max(0, S[0] - T[0]);
  if (t > T.at(-1)!) return lateAt(w.last, g, t, true);
  let k = leaving ? T.findLastIndex((x) => x <= t) : T.findIndex((x) => x >= t);
  if (T[k] === t) return Math.max(0, S[k] - t);
  if (!leaving) k--;
  return Math.max(0, S[k] + ((S[k + 1] - S[k]) * (t - T[k])) / Math.max(1e-6, T[k + 1] - T[k]) - t);
}
/** The last call it was seen at. */
export const lastCall = (tr: Train, w: Way) => tr.calls.findLastIndex((c) => c.arr <= w.last.t + 60);
