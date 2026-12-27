// When a train has its headlights on. They are the marker of its front and burn by day too. Crews switch them off as they run in to a stop, so
// as not to dazzle people on the platform, and for a train coming the other way; and on again once they have left and that train is past.
// This is the habit of crews as railway fans describe it (see the README). TRA publishes no moment for it, so the distances below are estimates.
import type { Call, Where } from '../../../shared/model/engine.ts';
import { reachAt } from './platform.ts';
import type { P3 } from './zone.ts';
import type { Way } from './way.ts';

/** Metres of track between a train's nose and one coming the other way at which its headlights go off. */
export const SIGHT = 500;
/** How far to the side, in metres, a track can be for a train on it to be met. */
export const BESIDE = 20;
/** Metres before the stopping point where a train without a platform counts as in the station. */
const YARD = 120;
/** Metres more that have to be clear before they go on again, so that they do not flash between two trains or just before a platform. */
const MORE = 150,
  WIDER = 10,
  STEP = 25;

/** Standing in a station, or with its nose beside the platform it is going to stop at. Trains that run through keep their lights on. */
export function atStop(c: Call[], w: Where, k: Int8Array, way: Way, len: number, more = 0): boolean {
  if (w.kind === 'stop') return true;
  const j = w.from + 1,
    to = c[j];
  if (to.pass && !to.hold) return false;
  const { l } = way.legs[0],
    reach = reachAt(l.b.zone, k[j], 'in', c[j - 1].c + (to.alt ? '~' : ''));
  return way.s + len / 2 + more >= l.len - (reach ? reach[0] : YARD);
}

/** One end of a train, in metres, and the way the train is heading there. */
export interface End {
  p: P3;
  u: [number, number];
}
export function endsOf(way: Way, len: number, local: (p: P3) => P3): [head: End, tail: End] {
  const end = (s: number, d: number): End => {
    const p = local(way.at(s, [0, 0, 0])),
      q = local(way.at(s + d, [0, 0, 0])),
      g = Math.sign(d) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
    return { p, u: [(q[0] - p[0]) * g, (q[1] - p[1]) * g] };
  };
  return [end(way.s + len / 2, -12), end(way.s - len / 2, 12)];
}
/** Is any of these trains coming the other way, ahead of the nose of the train on `way`, near enough and not yet past to its last car? */
export function meeting(
  way: Way,
  len: number,
  others: Iterable<[End, End]>,
  local: (p: P3) => P3,
  sight = SIGHT,
  beside = BESIDE,
): boolean {
  const nose = way.s + len / 2,
    start = local(way.at(nose, [0, 0, 0])),
    near: End[] = [];
  for (const o of others)
    for (const e of o) if (Math.hypot(e.p[0] - start[0], e.p[1] - start[1]) < sight + beside) near.push(e);
  if (!near.length) return false;
  const line: P3[] = [start];
  for (let s = STEP; s <= sight; s += STEP) line.push(local(way.at(nose + s, [0, 0, 0])));
  return near.some(({ p, u }) => {
    let best = beside,
      ahead = false;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        x = b[0] - a[0],
        y = b[1] - a[1],
        t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1);
      if ((t < 0 && i === 1) || (t > 1 && i === line.length - 1)) continue;
      const v = Math.max(0, Math.min(1, t)),
        d = Math.hypot(p[0] - a[0] - x * v, p[1] - a[1] - y * v);
      if (d < best && Math.abs(p[2] - a[2]) < 4) {
        best = d;
        ahead = x * u[0] + y * u[1] < 0;
      }
    }
    return ahead;
  });
}
/** Are the headlights of a train on? `was` says whether they were on a moment ago. */
export function headlights(
  was: boolean,
  c: Call[],
  w: Where,
  k: Int8Array,
  way: Way,
  len: number,
  others: Iterable<[End, End]>,
  local: (p: P3) => P3,
): boolean {
  return (
    !atStop(c, w, k, way, len, was ? 0 : MORE) &&
    !meeting(way, len, others, local, was ? SIGHT : SIGHT + MORE, was ? BESIDE : BESIDE + WIDER)
  );
}
