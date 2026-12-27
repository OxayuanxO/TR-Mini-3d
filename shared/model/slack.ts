// How much time a late train can win back. A timetable has slack in it: the same kind of train runs the same stretch faster at other hours, and
// stands longer at some stations than it has to. The quickest timetabled run and the shortest stand are worked out from the timetable every day.
import type { Train } from './engine.ts';

/** Seconds, by kind of train: the quickest run between two stops ("1000>1020"), and the shortest stand at a stop. */
export type Floors = Record<string, { run: Record<string, number>; stand: Record<string, number> }>;
/** How much of the slack late trains used, fitted to the board reports of six days (see docs/v2/model.md). */
export const USED = { run: 0.5, stand: 0.9 };
/** Too few trains to tell how fast it can go: a little is always possible. */
const FEW = 4,
  ANY = 0.04,
  /** No train makes up more than this part of a run. */ MOST = 0.25,
  /** Nobody gets on or off faster than this. */ STAND = 60;

const quickest = (l: number[], p: number) => l.sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(p * l.length))];
export function floors(trains: Iterable<Train>, kind: (t: Train) => string): Floors {
  const runs = new Map<string, number[]>(),
    stands = new Map<string, number[]>(),
    put = (m: Map<string, number[]>, k: string, v: number) => (m.get(k) ?? m.set(k, []).get(k)!).push(v),
    out: Floors = {};
  for (const t of trains) {
    const k = kind(t);
    for (const l of t.legs) put(runs, `${k}|${t.calls[l.from].c}>${t.calls[l.to].c}`, l.t1 - l.t0);
    t.calls.forEach((c, i) => {
      if (!c.pass && i && i < t.calls.length - 1) put(stands, `${k}|${c.c}`, c.dep - c.arr);
    });
  }
  const of = (k: string) => (out[k] ??= { run: {}, stand: {} });
  for (const [key, l] of runs) {
    const [k, way] = key.split('|');
    if (l.length >= FEW) of(k).run[way] = quickest(l, 0.08);
  }
  for (const [key, l] of stands) {
    const [k, c] = key.split('|'),
      s = quickest(l, 0.1);
    if (s > STAND) of(k).stand[c] = s;
  }
  return out;
}
/** Seconds a late train can win back from its start up to each arrival and departure, one pair of numbers for each run between two stops: when it leaves, when it gets there. */
export interface Gain {
  t: Float64Array;
  g: Float64Array;
}
/** `rough`: stations where trains are losing time at the moment. Nothing is won back there, nor on a run that touches one of them. */
export function gainOf(t: Train, f: Floors[string] | undefined, rough?: (station: string) => boolean): Gain {
  const n = t.legs.length * 2,
    out: Gain = { t: new Float64Array(n), g: new Float64Array(n) };
  let sum = 0;
  t.legs.forEach((l, i) => {
    const from = t.calls[l.from],
      T = l.t1 - l.t0,
      bad = rough && t.calls.slice(l.from, l.to + 1).some((c) => rough(c.c)),
      best = f?.run[`${from.c}>${t.calls[l.to].c}`] ?? T * (1 - ANY);
    if (i && !rough?.(from.c))
      sum += USED.stand * Math.max(0, from.dep - from.arr - Math.max(STAND, f?.stand[from.c] ?? 0));
    out.t[i * 2] = l.t0;
    out.g[i * 2] = sum;
    if (!bad) sum += USED.run * Math.max(0, Math.min(T * MOST, T - best));
    out.t[i * 2 + 1] = l.t1;
    out.g[i * 2 + 1] = sum;
  });
  return out;
}
/** Seconds that can be won back up to second `t` of its timetable. */
export function gained({ t, g }: Gain, at: number): number {
  let lo = 0,
    hi = t.length - 1;
  if (hi < 0 || at <= t[0]) return 0;
  if (at >= t[hi]) return g[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= at) lo = mid;
    else hi = mid;
  }
  return g[lo] + ((g[hi] - g[lo]) * (at - t[lo])) / Math.max(1e-6, t[hi] - t[lo]);
}
