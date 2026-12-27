// When trains come past a place: a station, or a point between two neighbouring ones.
import { motion, timeAt, type Train } from './model/engine.ts';
/** `b` and `f` name a point on the way from a to its neighbour b, 0 to 1; without them the place is station a. */
export interface Spot {
  a: string;
  b?: string;
  f?: number;
}
export interface Pass {
  /** Index of the train in the list given. */ x: number;
  /** Second of the train's day at which it comes by; for a stop, when it arrives (departs, where it starts). */ t: number;
  /** When it leaves again; the same as t unless it stops here. */ out: number;
  /** Call it stands at, or the one before the point. */ i: number;
  how: 'pass' | 'stop' | 'start' | 'end';
  /** Neighbouring station it comes from and goes to. */ from?: string;
  to?: string;
  /** Metres per second. */ v: number;
}
export function passes(trains: Train[], spot: Spot): Pass[] {
  const out: Pass[] = [],
    { a, b, f = 0 } = spot;
  trains.forEach((tr, x) => {
    const { calls, legs } = tr,
      legOf = (i: number) => legs.find((l) => l.from <= i && i < l.to);
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i],
        n = calls[i + 1];
      if (!b) {
        if (c.c !== a) continue;
        const l = c.pass ? legOf(i) : undefined,
          first = i === 0,
          last = i === calls.length - 1;
        out.push({
          x,
          i,
          t: first ? c.dep : c.arr,
          out: last ? c.arr : c.dep,
          how: c.pass ? 'pass' : first ? 'start' : last ? 'end' : 'stop',
          from: calls[i - 1]?.c,
          to: n?.c,
          v: l ? motion(l, c.arr).v : 0,
        });
      } else if (n && ((c.c === a && n.c === b) || (c.c === b && n.c === a))) {
        const l = legOf(i);
        if (!l) continue;
        const m = c.m + (n.m - c.m) * (c.c === a ? f : 1 - f) - l.m0,
          t = timeAt(l, m);
        out.push({ x, i, t, out: t, how: 'pass', from: c.c, to: n.c, v: motion(l, t).v });
      }
    }
  });
  return out.sort((p, q) => p.t - q.t);
}
