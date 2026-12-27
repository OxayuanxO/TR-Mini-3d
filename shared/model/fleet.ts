// Every train as it is drawn, from one picture to the next: what is known of its delay, what holds it, who is in its way, and how it moves there.
import { spot, type Train } from './engine.ts';
import { along, later, lateOn, type Course } from './ahead.ts';
import { known, lateAt, timeOf, type Known, type Report } from './delay.ts';
import { follow, put, type Drawn } from './follow.ts';
import { gainOf, type Floors, type Gain } from './slack.ts';
import type { Runner, Traffic } from './traffic.ts';

/** ms to fade a train out of a wrong place, and as long to fade it in where it belongs. */
export const FADE = 350;
/** Not drawn for this long (a hidden tab): straight to its place. */
const AWAY = 5000;
/** Seconds of its timetable a train keeps queueing behind another that stands; further off, the reports have it past it. */
const QUEUE = 900;
/** Metres beyond the place where it waits behind another. */ const PAST = 600;
/** Seconds more it waits for one that is drawn coming up but has not gone past yet, and from how many metres off. */
const PASSING = 240,
  NEAR = 6000;

export interface Rules<R extends Runner> {
  /** The slack of its kind of train. */ floor: (r: R) => Floors[string] | undefined;
  /** Seconds to add because something holds it: a closed line, silence. */ hold?: (
    r: R,
    sec: number,
    late: number,
  ) => number;
  /** Seconds late it is likely to leave while the board has not reported it yet. */ guess?: (r: R) => number;
  /** Nothing is wrong on its line, so it makes up time. */ free?: (r: R) => boolean;
  /** The board says it is standing. */ still?: (r: R) => boolean;
  /** It broke down and stands on the track that is shut: the others pass it. */ aside?: (r: R) => boolean;
}
interface Memo {
  now: number;
  d: Drawn;
  hold: number;
  /** What was known when it was last drawn. */ fact: Known | undefined;
  /** When it began to fade out, 0 if it does not. */ left: number;
  gated: boolean;
  /** It stands behind another train. */ queued: boolean;
}
export class Fleet<R extends Runner> {
  readonly traffic: Traffic | null;
  private rules: Rules<R>;
  private facts = new Map<string, Known>();
  private memo = new Map<string, Memo>();
  private gains = new WeakMap<Train, Gain>();
  private courses = new Map<string, Course>();
  private now = 0;
  private sorted = 0;
  /** Until when something is fading, so that the picture is drawn again. */ fadeUntil = 0;
  constructor(rules: Rules<R>, traffic: Traffic | null) {
    this.rules = rules;
    this.traffic = traffic;
  }
  gain(r: R): Gain {
    let g = this.gains.get(r.train);
    if (!g) this.gains.set(r.train, (g = gainOf(r.train, this.rules.floor(r))));
    return g;
  }
  /** Stations on its way where trains are losing time now: it makes none up there. Without `at`: nowhere. */
  rough(r: R, at?: (station: string) => boolean) {
    this.gains.set(r.train, gainOf(r.train, this.rules.floor(r), at));
  }
  /** What the board says of a train, and when TRA saw it. An older report than the last one says nothing. */
  report(r: R, x: Report) {
    const old = this.facts.get(r.key);
    if (!old || x.t > old.seen) this.facts.set(r.key, known(r.train, x));
  }
  /** What is likely to happen from now on, worked out from the newest board (see ahead.ts): who waits where for whom, and when each comes. */
  foresee(c: Map<string, Course>) {
    this.courses = c;
  }
  course(r: R): Course | undefined {
    return this.courses.get(r.key);
  }
  /** Every train there may be, `add` seconds from midnight of today to that of its own day. Forgets all others. */
  expect(runs: { run: R; add: number }[]) {
    const keys = new Set(runs.map((x) => x.run.key));
    for (const m of [this.facts, this.memo, this.courses]) for (const k of m.keys()) if (!keys.has(k)) m.delete(k);
    this.whole = new Map(runs.map((x) => [x.run.key, x.run]));
    this.traffic?.expect(runs);
  }
  /** Whether it has been placed since the last start. */
  drawn(r: R): boolean {
    return this.memo.has(r.key);
  }
  fact(r: R): Known | undefined {
    return this.facts.get(r.key);
  }
  /** The same, or what it is likely to be. */
  private basis(r: R): Known | undefined {
    const k = this.facts.get(r.key);
    if (k) return k;
    const late = this.rules.guess?.(r) ?? 0;
    return late > 0 ? { t: r.train.start, late, seen: -Infinity } : undefined;
  }
  forget(key?: string) {
    if (key) this.facts.delete(key);
    else this.facts.clear();
  }
  /** Start afresh: every train goes straight to its place. */
  clear() {
    this.memo.clear();
    this.traffic?.clear();
  }
  /** A new picture, `now` in ms. */
  frame(now: number) {
    if (now === this.now) return;
    const gap = now - this.now;
    this.now = now;
    if (now - this.sorted >= 1000 || now < this.sorted) {
      this.sorted = now;
      this.traffic?.sort(now, gap);
    }
  }
  /** Seconds late when it gets to second `t` of its timetable, by what is known now. */
  lateAt(r: R, t: number): number {
    const k = this.basis(r);
    return k ? lateAt(k, this.gain(r), t, this.rules.free?.(r) ?? true) : 0;
  }
  /** Seconds late when it comes to call `i`, or when it leaves it: with the waits for other trains that are likely on the way. */
  lateOn(r: R, i: number, leaving = false): number {
    const c = this.courses.get(r.key),
      { calls } = r.train;
    return c && i >= c.from
      ? lateOn(r.train, c, this.gain(r), this.rules.free?.(r) ?? true, i, leaving)
      : this.lateAt(r, leaving ? calls[i].dep : calls[i].arr);
  }
  /** The second of its timetable it is likely to be at when its day is `sec` seconds old, whatever holds it. */
  goal(r: R, sec: number): number {
    const k = this.basis(r),
      c = this.courses.get(r.key),
      free = this.rules.free?.(r) ?? true;
    if (c) return along(r.train, c, k ?? { t: r.train.start, late: 0, seen: -Infinity }, this.gain(r), free, sec);
    return k ? timeOf(k, this.gain(r), sec, free) : sec;
  }
  /** The call where it is likely to wait for another train now, or is coming up to. */
  private stands(r: R, m: number, sec: number, now: number): number | undefined {
    const c = this.courses.get(r.key),
      { calls } = r.train,
      w = c?.waits.find((w) => sec < w.until + PASSING && calls[w.i].m >= m - 1);
    if (!w || sec < c!.arr[w.i] - 120) return undefined;
    if (sec < w.until) return w.i;
    // it should be past by now: if it is drawn close behind, that one goes first all the same
    const o = w.j === undefined ? undefined : this.traffic?.where(w.key, now),
      at = this.whole.get(w.key)?.train.calls[w.j ?? 0].m;
    return o !== undefined && at !== undefined && o < at + 300 && o > at - NEAR ? w.i : undefined;
  }
  private whole = new Map<string, R>();
  /** Where to draw it, when its day is `sec` seconds old and today's `today`. */
  at(r: R, sec: number, today = sec): Drawn {
    const { now } = this,
      was = this.memo.get(r.key);
    if (was && was.now === now) return was.d;
    const tr = r.train,
      fact = this.facts.get(r.key);
    let goal = this.goal(r, sec);
    const hold = this.rules.hold?.(r, sec, sec - goal) ?? 0;
    // let go with no newer word of it: it goes on as late as it has become
    if (was && (was.hold > 0 || was.gated || was.queued) && !hold && was.fact === fact) this.carry(r, was.d.t, sec);
    goal = hold > 0 ? goal - hold : this.goal(r, sec);
    const gap = was ? now - was.now : Infinity,
      away = gap > AWAY || gap < 0;
    let d: Drawn | null,
      gated = false,
      queued = false,
      left = was?.left ?? 0;
    const lanes = this.rules.aside?.(r) ? null : this.traffic,
      set = (t: number) => {
        const to = lanes?.place(r, t, now) ?? t;
        gated = to !== t;
        const last = lanes?.behind(r, to, now) ?? { t: to, v: Infinity },
          d = put(tr, last.t);
        queued = last.t !== to;
        d.v = Math.min(d.v, last.v);
        return d;
      };
    if (!was || away) d = set(goal);
    else {
      const limit = lanes?.limit(r, was.d.m, was.d.v, goal, fact?.t ?? -Infinity, today, now) ?? {},
        wait = this.stands(r, was.d.m, sec, now),
        stop = limit.t !== undefined && goal > limit.t;
      gated = stop;
      // behind another that stands: it stays there, however late that makes it, unless its place is far beyond
      queued =
        limit.room !== undefined &&
        was.d.v < 0.5 &&
        limit.room - was.d.m < 100 &&
        goal > (was.d.at < 0 ? was.d.t : tr.calls[was.d.at].dep) + gap / 1000 && // it would be going
        goal - was.d.t < QUEUE &&
        // reported beyond that place it is not behind anybody there: what is drawn is wrong
        !(fact && spot(tr, fact.t).m > limit.room + PAST);
      d = follow(
        tr,
        was.d,
        {
          t: stop ? limit.t! : queued ? Math.min(goal, was.d.t + gap / 1000 + 60) : goal,
          hold: hold > 0 || stop,
          still: this.rules.still?.(r),
          gate: limit.gate === undefined ? wait : Math.min(limit.gate, wait ?? Infinity),
          room: limit.room,
        },
        gap / 1000,
      );
      if (!d) {
        // too far off to run there: fades out where it is, and in where it belongs
        left ||= now;
        this.fadeUntil = now + FADE * 2 + 100;
        if (now - left < FADE) d = { ...was.d, v: 0 };
        else {
          d = set(goal);
          left = now - FADE;
        }
      } else if (left && now - left > FADE * 2) left = 0;
    }
    this.memo.set(r.key, { now, d, hold, fact: this.facts.get(r.key), left, gated, queued });
    // before it comes to its first station and after it has left the last it is not there to be in anybody's way
    if (d.t >= tr.start - 60 && d.t <= tr.end + 60) lanes?.mark(r, d.m, d.v, d.at, sec - d.t, now);
    return d;
  }
  private carry(r: R, t: number, sec: number) {
    if (t < (this.facts.get(r.key)?.t ?? -Infinity) - 30) return; // drawn short of where it was reported: the report stands
    const c = this.courses.get(r.key);
    if (c) later(r.train, c, t, sec);
    this.facts.set(r.key, { t, late: Math.max(0, sec - t), seen: this.facts.get(r.key)?.seen ?? -Infinity });
  }
  /** Whether it is drawn waiting for a train the other way on the only track. */
  waits(r: R): boolean {
    const m = this.memo.get(r.key);
    return !!m?.gated && m.d.v < 0.1;
  }
  /** Whether something keeps it where it stands. */
  kept(r: R): boolean {
    const m = this.memo.get(r.key);
    return !!m && (m.hold > 0 || m.gated || m.queued) && m.d.v < 0.1;
  }
  speed(r: R): number | undefined {
    return this.memo.get(r.key)?.d.v;
  }
  /** How solid to draw it: below 1 while it fades out of one place and into another. */
  solid(r: R): number {
    const left = this.memo.get(r.key)?.left;
    return left ? Math.min(1, Math.abs(1 - (this.now - left) / FADE)) : 1;
  }
}
