// The way v1 moved its trains (tag backup/v1-before-rewrite, web/src/pace.ts and livepanel.ts), kept to measure the new model against. Not used by the site.
import { locate, type Train } from '../../../shared/model/engine.ts';

const TOP = 140 / 3.6,
  EASE = 150,
  PRESS = 100,
  CREEP = 0.3,
  SWAY = 0.04,
  FAR = 240,
  JUMP = 600;
export interface Step {
  t: number;
  rate: number;
}
export function step(train: Train, from: Step, aim: number, gap: number, hold: boolean, still: boolean): Step | null {
  const off = aim - gap * (hold ? 0 : 1) - from.t;
  if (-off > JUMP || off > FAR) return null;
  if (Math.abs(off) < 0.02 && Math.abs(from.rate - 1) < 0.03 && !hold) return { t: aim, rate: 1 };
  const w = locate(train, from.t),
    v = w?.kind === 'run' ? w.speed : 0,
    moving = v > 0.5,
    most = moving ? Math.max(1, Math.min(1.5, TOP / v)) : 4;
  let want: number;
  if (off >= 0) want = Math.min(most, 1 + Math.max(0.01, off / (moving ? PRESS : 10)));
  else if (hold || still) want = 0;
  else want = moving ? Math.max(CREEP, 1 + Math.min(-0.01, off / EASE)) : 0;
  const rate = moving ? Math.min(most, Math.max(from.rate - SWAY * gap, Math.min(from.rate + SWAY * gap, want))) : want,
    t = from.t + rate * gap;
  if (off >= 0 && t >= aim) return { t: aim, rate: hold ? 0 : Math.min(rate, 1) };
  if (off < 0 && !hold && t <= aim) return { t: aim, rate };
  return { t, rate };
}
/** Seconds late in v1: the last report as it is, and nothing at all once it is too old. */
export const late = (reported: number, age: number, every: number) =>
  age < Math.max(300, every * 1.5 + 120) ? reported : 0;
