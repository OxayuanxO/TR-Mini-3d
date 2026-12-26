// How a drawn train gets from where it is to where the latest report puts it.
//
// Reports come about once a minute and the delay in them moves in whole minutes, so the place they give wobbles back and forth by
// kilometres for a fast train. Drawn straight, it would stop dead between stations and then race. So the train only ever eases off or
// presses on a little, as a driver would, and makes up the rest where nobody can see it: by standing longer or shorter at a station.
import { locate, type Train } from '../../shared/engine.ts';

const TOP = 140 / 3.6; // m/s: no train is drawn faster than this to make up time
const EASE = 150,
  PRESS = 100; // seconds: how gently a gap to the reported place is closed, ahead of it and behind it
const CREEP = 0.3; // ahead of the reported place but not known to be standing: runs slowly, does not stop
const SWAY = 0.04; // how much the pace may change per second, about as hard as a train brakes
/** Seconds of timetable a train may be behind its reported place and still run there. Further than this it is put there, fading out and in. */
export const FAR = 240;
/** Seconds ahead of its reported place past which it is put back. */
export const JUMP = 600;

export interface Step {
  /** Second of its timetable the train is drawn at. */ t: number;
  /** Seconds of timetable per second of real time. */ rate: number;
}
/**
 * The next step from `t` towards `aim`, `gap` seconds later. `hold`: `aim` does not move on, the train is to stop. `still`: the board
 * says it is standing. Null when the place is too far off to run to.
 */
export function step(train: Train, from: Step, aim: number, gap: number, hold: boolean, still: boolean): Step | null {
  const off = aim - gap * (hold ? 0 : 1) - from.t; // how far the reported place was ahead when this step began
  if (-off > JUMP || off > FAR) return null;
  if (Math.abs(off) < 0.02 && Math.abs(from.rate - 1) < 0.03 && !hold) return { t: aim, rate: 1 }; // half a metre
  const w = locate(train, from.t),
    v = w?.kind === 'run' ? w.speed : 0,
    moving = v > 0.5,
    most = moving ? Math.max(1, Math.min(1.5, TOP / v)) : 4;
  let want: number;
  if (off >= 0)
    want = Math.min(most, 1 + Math.max(0.01, off / (moving ? PRESS : 10))); // at a station: leaves sooner
  else if (hold || still) want = 0;
  else want = moving ? Math.max(CREEP, 1 + Math.min(-0.01, off / EASE)) : 0; // at a station: leaves later
  const rate = moving ? Math.min(most, Math.max(from.rate - SWAY * gap, Math.min(from.rate + SWAY * gap, want))) : want,
    t = from.t + rate * gap;
  // there: at the reported place, and from here on with it
  if (off >= 0 && t >= aim) return { t: aim, rate: hold ? 0 : Math.min(rate, 1) };
  if (off < 0 && !hold && t <= aim) return { t: aim, rate };
  return { t, rate };
}
