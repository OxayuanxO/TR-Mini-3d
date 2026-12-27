// Where a train is on the exact tracks: the leg it is on, joined to the ones before and after it.
import type { Call, Where } from '../../../shared/model/engine.ts';
import { standAt } from './platform.ts';
import { at, leanAt, roofAt, type Leg, type P3, type Zones } from './zone.ts';

export interface Way {
  /** The point `s` metres along the way, in mercator x/y and metres. */ at: (s: number, o: P3) => P3;
  /** What is over the track there, see Roof. */ roof: (s: number) => number;
  /** How much higher the left rail is there, metres. */ cant: (s: number) => number;
  /** Where the middle of the train is. */ s: number;
  legs: { l: Leg; off: number }[];
}
/** Leg i → i+1 with the tracks assigned to its two ends, if both station files are here. */
export const legOf = (zones: Zones, c: Call[], i: number, k: Int8Array): Leg | null =>
  i < 0 || i >= c.length - 1 ? null : zones.leg(c[i].c, c[i + 1].c, k[i], k[i + 1], !!c[i + 1].alt, zones.turns(c, i));
/** Does the train change direction at call i? */
export function turnsAt(zones: Zones, c: Call[], i: number, k: Int8Array): boolean {
  const z = zones.get(c[i].c);
  if (!z || i === 0 || i === c.length - 1) return false;
  const a = z.f.in[c[i - 1].c + (c[i].alt ? '~' : '')]?.[k[i]],
    b = z.f.out[c[i + 1].c + (c[i + 1].alt ? '~' : '')]?.[k[i]];
  return !!a && !!b && a[0] !== b[0];
}
const on = (l: Leg, s: number, o: P3): P3 =>
  s < 0
    ? at(l.a.ext, l.a.ext.len + s, o)
    : s <= l.a.len
      ? at(l.a, s, o)
      : s <= l.len
        ? at(l.b, s - l.a.len, o)
        : at(l.b.ext, s - l.len, o);
const past = new WeakMap<Leg, number>();
/** From how far along a leg the other track, as trains get onto it there, is a train's width away: one that broke down and is being passed stands beyond that, wherever it was last reported. */
function clear(own: Leg, other: Leg | null): number {
  if (!other || other === own) return 0;
  let s = past.get(own);
  if (s !== undefined) return s;
  s = 0;
  const p: P3 = [0, 0, 0],
    q: P3 = [0, 0, 0],
    u = own.a.zone.u;
  for (let x = 0; x < Math.min(own.len / 2, 2500); x += 10) {
    on(own, x, p);
    let d = Infinity;
    for (let y = x - 40; y <= x + 40; y += 5) {
      on(other, y, q);
      d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1]) / u);
    }
    if (d < 3.4) s = x + 10;
  }
  past.set(own, s);
  return s;
}
/** The way of a train `len` metres long that is at `w`. */
export function wayOf(zones: Zones, c: Call[], w: Where, k: Int8Array, len: number): Way | null {
  const i = w.kind === 'run' ? w.from : Math.min(w.at, c.length - 2),
    end = w.kind === 'stop' && w.at === c.length - 1;
  if (w.kind === 'run') zones.setOut(c, i);
  const now = legOf(zones, c, i, k);
  if (!now) return null;
  const prev = i > 0 && !turnsAt(zones, c, i, k) ? legOf(zones, c, i - 1, k) : null,
    next = i + 2 < c.length && !turnsAt(zones, c, i + 1, k) ? legOf(zones, c, i + 1, k) : null;
  // trains too long for where the stop point is stand in the middle of the platform, and clear of a buffer stop
  const alt = c[i + 1].alt ? '~' : '',
    oA = standAt(now.a.zone, k[i], 'out', c[i + 1].c + alt, len),
    oB = standAt(now.b.zone, k[i + 1], 'in', c[i].c + alt, len);
  let s = end ? now.len + oB : w.kind === 'run' ? oA + w.frac * (now.len + oB - oA) : oA;
  if (w.kind === 'run' && zones.stuck(c, i)) {
    const from = clear(now, zones.leg(c[i].c, c[i + 1].c, k[i], k[i + 1], !!c[i + 1].alt, true));
    if (from && from + len / 2 + 5 < now.len / 2) s = Math.max(s, from + len / 2 + 5);
  }
  const legs = [{ l: now, off: 0 }];
  if (next) legs.push({ l: next, off: now.len });
  if (prev) legs.push({ l: prev, off: -prev.len });
  const over = (l: Leg, x: number) => (x <= l.a.len ? roofAt(l.a, x) : roofAt(l.b, x - l.a.len));
  const tilt = (l: Leg, x: number) => (x <= l.a.len ? leanAt(l.a, x) : leanAt(l.b, x - l.a.len));
  return {
    s,
    legs,
    cant: (x) =>
      x < 0 && prev ? tilt(prev, prev.len + x) : x > now.len && next ? tilt(next, x - now.len) : tilt(now, x),
    roof: (x) =>
      x < 0 && prev ? over(prev, prev.len + x) : x > now.len && next ? over(next, x - now.len) : over(now, x),
    at: (x, o) =>
      x < 0 && prev ? on(prev, prev.len + x, o) : x > now.len && next ? on(next, x - now.len, o) : on(now, x, o),
  };
}
