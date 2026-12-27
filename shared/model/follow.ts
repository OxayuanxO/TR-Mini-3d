// How a drawn train gets from where it is to where the latest report puts it: the way a train would, and never backwards.
//
// Reports come every minute or more, and the delay in them moves in whole minutes, so the place they give wobbles by kilometres for a fast
// train. The drawn train runs its timetable a little faster or slower until it agrees, speeds up and brakes no harder than a real one, stops at
// every stop, and makes up the rest by standing longer or shorter there. One that is much too far off is put in its place instead (`null`).
import { motion, spot, timeAt, type Train } from './engine.ts';

export const TOP = 140 / 3.6; // m/s: no train of TRA's runs faster
/** Seconds: how gently a gap to the reported place is closed, when behind it and when ahead of it. */
const PRESS = 60,
  EASE = 90,
  /** As much faster than its timetable at most; ahead of its reported place it runs slowly rather than stopping between stations. */ MOST = 1.5,
  CREEP = 0.2;
/** m/s²: how hard it starts and brakes. Timetabled runs mostly need less than half of it. */
const START = 0.8,
  BRAKE = 0.8,
  HARD = 1;
/** Seconds it stands at a stop at least, however late. */
const STAND = 25;
/** Seconds of its timetable it may be behind its reported place and still run there, and ahead of it and still wait for it. */
export const FAR = 240,
  JUMP = 420,
  /** The same for one that the board says is standing: it will not be coming on to where it is drawn for a while. */ STANDS = 90;
/** Longest step in one go, seconds. */ const TICK = 0.5;

export interface Drawn {
  /** Second of its timetable. */ t: number;
  /** Metres along its way. */ m: number;
  /** m/s. */ v: number;
  /** The call it stands at, -1 on the way. */ at: number;
  /** Seconds it has stood there. */ stood: number;
}
export interface Aim {
  /** Second of its timetable it should be at when this step ends. */ t: number;
  /** That does not move on: it is to come to a stand there. */ hold?: boolean;
  /** The board says it is standing. */ still?: boolean;
  /** A call it may not go on from. */ gate?: number;
  /** Metres along its way that it must stay short of: the train ahead. */ room?: number;
}
export function put(tr: Train, t: number): Drawn {
  const { m, v, at } = spot(tr, t);
  return { t, m, v, at, stood: at < 0 ? 0 : Math.max(0, t - tr.calls[at].arr) };
}
/** The most speed at the end of this tick from which a train going `v` now can still stop within `d` metres. */
const canStop = (d: number, a: number, dt: number, v: number) => {
  const left = d - (v * dt) / 2,
    half = (a * dt) / 2;
  return left <= 0 ? 0 : Math.sqrt(half * half + 2 * a * left) - half;
};

export function follow(tr: Train, from: Drawn, aim: Aim, gap: number): Drawn | null {
  const off = aim.t - (aim.hold ? 0 : gap) - from.t;
  if (off > FAR || -off > (aim.still ? STANDS : JUMP)) return null;
  const n = Math.max(1, Math.ceil(gap / TICK - 1e-6)),
    dt = gap / n,
    d = { ...from };
  for (let k = 1; k <= n; k++) tick(tr, d, aim, aim.hold ? aim.t : aim.t - gap + dt * k, dt);
  return d;
}
function tick(tr: Train, d: Drawn, aim: Aim, goal: number, dt: number) {
  if (dt <= 0) return;
  const { calls } = tr,
    last = calls.length - 1;
  if (d.at >= 0) {
    const c = calls[d.at];
    d.stood += dt;
    d.v = 0;
    const stay =
      d.at === last || d.at === aim.gate || (d.at > 0 && c.dep > c.arr && d.stood < Math.min(STAND, c.dep - c.arr));
    if (stay || goal <= c.dep) {
      d.t = d.at === last ? Math.max(d.t, goal) : Math.max(d.t, Math.min(goal, c.dep));
      return;
    }
    if (aim.room !== undefined && aim.room < c.m + 1) return;
    d.t = c.dep;
    d.at = -1;
    d.stood = 0;
  }
  let li = 0;
  while (li < tr.legs.length - 1 && d.m >= tr.legs[li].m1 - 1e-6) li++;
  const l = tr.legs[li];
  let next = l.to;
  for (let i = l.from + 1; i < l.to; i++)
    if (calls[i].m > d.m + 1e-6 && (calls[i].hold || i === aim.gate)) {
      next = i;
      break;
    }
  const stop = calls[next].m,
    off = goal - d.t,
    // its timetable at this point of the way, a moment on, so that it gets going from a stand
    own = motion(l, Math.min(l.t1, d.t + dt)).v,
    most = Math.min(MOST, Math.max(1, Math.sqrt(HARD / l.a))),
    halt = aim.hold || aim.still;
  let want = own * (off >= 0 ? Math.min(most, 1 + off / PRESS) : halt ? 0 : Math.max(CREEP, 1 + off / EASE));
  // back under way after a stand its timetable does not have
  const up = Math.max(START, Math.min(HARD, l.a * 1.05)),
    down = Math.max(BRAKE, Math.min(0.95, l.a * 1.05));
  want = Math.min(want, canStop(stop - d.m, down, dt, d.v), TOP);
  if (halt && off >= 0) want = Math.min(want, canStop(spot(tr, goal).m - d.m, down, dt, d.v));
  if (aim.room !== undefined) want = Math.min(want, canStop(aim.room - d.m, down, dt, d.v));
  // the last centimetres at a walk, not ever slower
  if (want < 0.4 && stop - d.m < 1 && !(halt && off < 0)) want = 0.4;
  const v = Math.max(0, Math.max(d.v - HARD * dt, Math.min(d.v + up * dt, want)));
  const m = d.m + ((d.v + v) / 2) * dt;
  if (m >= stop - 0.02 || (m >= stop - 0.3 && d.v <= 0.5)) {
    d.m = stop;
    d.v = 0;
    d.at = next;
    d.t = Math.max(d.t, calls[next].arr);
    d.stood = 0;
    return;
  }
  d.m = m;
  d.v = v;
  d.t = Math.max(d.t, timeAt(l, m - l.m0));
}
