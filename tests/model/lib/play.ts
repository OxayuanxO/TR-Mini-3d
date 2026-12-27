// Runs every reported train of the recorded days through the model, half a second at a time, as the page would draw it: the new model, or v1.
import { spot, type Train } from '../../../shared/model/engine.ts';
import { known, timeOf, type Known, type Report } from '../../../shared/model/delay.ts';
import { follow, put, type Drawn } from '../../../shared/model/follow.ts';
import { stands } from '../../../shared/model/outlook.ts';
import { gainOf, type Gain } from '../../../shared/model/slack.ts';
import { late, step, type Step } from './pace-v1.ts';
import { days, floor, kind, secOf, windows } from './boards.ts';

/** The board shows a report this long after TRA made it. */
const DELAY = 20,
  TICK = 0.5;
export interface Played {
  /** Kilometres between the drawn train and where its reports, before and after, put it; the same for trains 3 minutes late or more. */ place: number[];
  late: number[];
  /** m/s², over a second. */ bump: number[];
  top: number;
  /** Trains taken to another place: kilometres. */ moved: number[];
  /** How many of them after the last answer, when nothing new was known. */ blind: number;
  back: number;
  trains: number;
}
const gains = new Map<Train, Gain>();
export const gain = (t: Train) => gains.get(t) ?? gains.set(t, gainOf(t, floor[kind(t)])).get(t)!;
/** `every`: seconds between two questions; `cut`: seconds after which there are no more answers. */
export function play(mode: 'v1' | 'v2', every: number, cut = Infinity, only?: string[]): Played {
  const out: Played = { place: [], late: [], bump: [], top: 0, moved: [], blind: 0, back: 0, trains: 0 };
  for (const [date, a, b] of windows) {
    if (only && !only.includes(date)) continue;
    const day = days.find((d) => d.date === date)!,
      t0 = secOf(a),
      t1 = secOf(b);
    for (const [no, all] of day.reports) {
      const tr = day.trains.get(no)!,
        reps = all.filter((x) => x.t >= t0 - 300 && x.t <= t1 + 60);
      if (reps.length < 3 || reps[0].t > t0 + 240) continue;
      out.trains++;
      one(mode, tr, reps, t0, t1, every, cut, out);
    }
  }
  return out;
}
function one(
  mode: 'v1' | 'v2',
  tr: Train,
  reps: Report[],
  t0: number,
  t1: number,
  every: number,
  cut: number,
  out: Played,
) {
  const g = gain(tr),
    facts = reps.map((x) => known(tr, x)),
    truth = (t: number) => {
      let k = 0;
      while (k < reps.length - 2 && reps[k + 1].t <= t) k++;
      const f = Math.max(0, Math.min(1, (t - reps[k].t) / Math.max(1, reps[k + 1].t - reps[k].t)));
      return facts[k].late + (facts[k + 1].late - facts[k].late) * f;
    };
  let has: Known | null = null,
    x: Report | null = null,
    still = false,
    asked = -Infinity,
    got = 0,
    n = 0,
    old: Step | null = null,
    now: Drawn | null = null,
    speed: number[] = [];
  for (let t = t0; t <= t1; t += TICK) {
    if (t - asked >= every && t - t0 <= cut) {
      asked = t;
      while (n < reps.length && reps[n].t <= t - DELAY) n++;
      if (n) {
        const y = reps[n - 1];
        if (y !== x) {
          still = stands(reps.slice(0, n), y.t);
          x = y;
          has = facts[n - 1];
        }
        got = t;
      }
    }
    if (!has) continue;
    const halt = still && t - got < 120;
    let m0: number, m1: number, v: number, moved: boolean, at: number;
    if (mode === 'v1') {
      const aim = t - late(has.late, t - got, every);
      if (!old) {
        old = { t: aim, rate: 1 };
        speed = [spot(tr, aim).v];
        continue;
      }
      const next = step(tr, old, aim, TICK, false, halt),
        to = next ?? { t: aim, rate: 1 };
      m0 = spot(tr, old.t).m;
      const s = spot(tr, to.t);
      m1 = s.m;
      v = s.v * to.rate;
      moved = !next;
      if (next && next.t < old.t - 1e-6) out.back++;
      old = to;
      at = to.t;
    } else {
      const aim = timeOf(has, g, t, true);
      if (!now) {
        now = put(tr, aim);
        speed = [now.v];
        continue;
      }
      const next = follow(tr, now, { t: aim, still: halt }, TICK),
        to = next ?? put(tr, aim);
      m0 = now.m;
      m1 = to.m;
      v = to.v;
      moved = !next;
      if (next && next.m < now.m - 1e-6) out.back++;
      now = to;
      at = to.t;
    }
    if (moved) {
      out.moved.push(Math.abs(m1 - m0) / 1000);
      if (t - t0 > cut + every) out.blind++;
      speed = [];
    } else out.top = Math.max(out.top, v);
    speed.push(v);
    if (speed.length > 2) out.bump.push(Math.abs(v - speed.shift()!));
    if (t % 10 === 0 && t > t0 + 120 && t <= reps.at(-1)!.t) {
      const d = truth(t),
        e = Math.abs(spot(tr, t - d).m - spot(tr, at).m) / 1000;
      out.place.push(e);
      if (d >= 180) out.late.push(e);
    }
  }
}
