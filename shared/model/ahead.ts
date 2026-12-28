// What is likely to happen on the line from now on. Every train is run ahead from where it is and as late as it is, and where two of them get in
// each other's way it is decided the way TRA's dispatchers do it: a train that would be caught before the next station with a second track is
// kept where it stands until the faster one is past; otherwise it goes first. Which trains meet where is so worked out from the delays of the
// moment and not from the timetable. The numbers come from two weeks of TRA's records (see docs/v2/model.md). An estimate, and shown as one.
import { lateAt, timeOf, type Known } from './delay.ts';
import type { Train } from './engine.ts';
import { held, type Habits } from './hold.ts';
import type { Gain } from './slack.ts';
import type { Pass } from './traffic.ts';

/** A train and what is known of it. The look-ahead counts in seconds of today; `add` is how many of them its own day began before (-86400 for yesterday's) or after that. */
export interface Going {
  key: string;
  train: Train;
  add: number;
  known: Known;
  gain: Gain;
  /** It makes up time. */ free: boolean;
  /** Nobody knows when it goes on: it is in nobody's way and nobody waits for it. */ stuck?: boolean;
  /** The board had it standing at this call, and it is not likely to leave before that second of its own day. No `until`: it has gone on, unless another train is a reason to stay. */
  stand?: { i: number; until?: number; /** When it came there. */ since?: number };
  /** The last call it makes, if not all. */ last?: number;
}
/** It stands at call `i` for another train, up to `until`. */
export interface Stand {
  i: number;
  key: string;
  kind: 'overtake' | 'meet';
  until: number;
  /** For an overtake: which call of the other one this is. */ j?: number;
}
/** When a train is likely to come to each call and to leave it, seconds of its own day; NaN for those behind it. */
export interface Course {
  /** The call it stands at or comes to next when this begins. */ from: number;
  arr: Float64Array;
  dep: Float64Array;
  waits: Stand[];
  /** How late it is where this ends, to go on from. */ then: Known;
  /** It goes no further than this call: its last one, or where it is kept with nobody knowing for how long. */ last: number;
}
export interface Line {
  /** Tracks a train can use at a station, coming from one neighbour and going on to the other; neighbours as the tables of a yard name them. */
  tracks: (station: string, from: string | null, to: string | null) => number;
  /** The stretches of single track on its way. */ single: (t: Train) => Pass[];
  /** How readily trains are held at a station, by the way ahead. */ habits?: Habits;
  /** Seconds between two trains where they are let through one by one at present ("4120>4130"). */ gap?: (
    section: string,
  ) => number | undefined;
}
/** Seconds between two trains on the same track, and until the one that was overtaken follows. */
const GAP = 120,
  /** Until a train follows one that has cleared the only track, or the platform it needs. */ CLEAR = 30,
  FREE = 60,
  /** A faster train hardly this much faster is no reason to wait. */ FASTER = 20,
  /** Nobody waits for a train further off than this. */ LOOK = 1800,
  /** On single track the one goes first that would else wait longer; the timetable's order counts for so much. */ TURN = 180,
  /** How far ahead it is worked out. */ REACH = 5400;

interface Mover {
  g: Going;
  k: Known;
  /** The call it stands at, or has left. */ at: number;
  /** It stands there. */ in: boolean;
  /** When it could first have gone on from there, and when it can now. */ came: number;
  ready: number;
  last: number;
  out: Course;
  single: Map<number, Pass[]>;
}
type Turn = [t: number, m: Mover, i: number, leaves: boolean];

export function ahead(all: Going[], line: Line, now: number, reach = REACH): Map<string, Course> {
  const out = new Map<string, Course>(),
    way = new Map<string, { m: Mover; i: number }[]>(),
    block = new Map<number, { m: Mover; p: Pass; i: number }[]>(),
    left = new Map<string, number>(),
    came = new Map<string, number>(),
    standing = new Map<string, Set<Mover>>(),
    inside = new Map<number, Map<Mover, { dir: number; i: number; p: Pass }>>(),
    turns: Turn[] = [],
    moving: Mover[] = [],
    end = now + reach;
  const key = (m: Mover, i: number) => {
      const { calls } = m.g.train;
      return `${calls[i].c}>${calls[i + 1].c}${calls[i + 1].alt ? '~' : ''}`;
    },
    /** When it is at second `t` of its timetable if nothing gets in its way, in seconds of today. */
    due = (m: Mover, t: number) => t + lateAt(m.k, m.g.gain, t, m.g.free) + m.g.add,
    /** When it leaves call `i`, not having come there yet; or standing there. */
    leaves = (m: Mover, i: number) =>
      m.at === i && m.in ? Math.max(m.ready, due(m, m.g.train.calls[i].dep)) : due(m, m.g.train.calls[i].dep),
    push = (t: number, m: Mover, i: number, go: boolean) => {
      let n = turns.push([t, m, i, go]) - 1;
      for (let up; n > 0 && turns[(up = (n - 1) >> 1)][0] > t; n = up) [turns[n], turns[up]] = [turns[up], turns[n]];
    },
    pop = (): Turn => {
      const top = turns[0],
        x = turns.pop()!;
      if (turns.length) {
        turns[0] = x;
        for (let n = 0; ;) {
          let c = n * 2 + 1;
          if (c >= turns.length) break;
          if (c + 1 < turns.length && turns[c + 1][0] < turns[c][0]) c++;
          if (turns[c][0] >= turns[n][0]) break;
          [turns[n], turns[c]] = [turns[c], turns[n]];
          n = c;
        }
      }
      return top;
    };
  const loops = new Map<string, number>(),
    tracks = (m: Mover, i: number): number => {
      const { calls } = m.g.train,
        by = (n: number) => (calls[n].alt ? '~' : ''),
        from = i ? calls[i - 1].c + by(i) : null,
        to = i < calls.length - 1 ? calls[i + 1].c + by(i + 1) : null,
        k = `${calls[i].c}|${from}|${to}`;
      let n = loops.get(k);
      if (n === undefined) loops.set(k, (n = line.tracks(calls[i].c, from, to)));
      return n;
    },
    loop = (m: Mover, i: number) => tracks(m, i) > 1,
    /** Those that stand at call `i` having come the same way. */
    beside = (m: Mover, i: number) => {
      const { calls } = m.g.train,
        k = `${calls[i].c}|${i ? calls[i - 1].c : ''}`;
      return standing.get(k) ?? standing.set(k, new Set()).get(k)!;
    };
  const soft: Mover[] = [];
  for (const g of all) {
    const { calls, start } = g.train,
      last = g.last ?? calls.length - 1,
      sec = now - g.add,
      t = timeOf(g.known, g.gain, sec, g.free),
      firm = g.stand?.until !== undefined ? g.stand : null;
    if (last < 1 || t >= calls[last].arr || start > sec + reach) continue;
    const at =
        firm?.i ??
        Math.max(
          0,
          calls.findLastIndex((c) => c.arr <= t),
        ),
      m: Mover = {
        g,
        k: g.known,
        at,
        in: !!firm || t <= calls[at].dep,
        came: NaN,
        ready: Math.max(now, firm ? firm.until! + g.add : now),
        last,
        single: new Map(),
        out: {
          from: 0,
          arr: new Float64Array(calls.length).fill(NaN),
          dep: new Float64Array(calls.length).fill(NaN),
          waits: [],
          then: g.known,
          last: g.stuck ? at : last,
        },
      };
    if (m.in) m.out.arr[at] = arrived(g, at);
    out.set(g.key, m.out);
    if (g.stuck) continue;
    moving.push(m);
    if (g.stand && !firm && g.stand.i < last && g.stand.i <= at && !(m.in && at === g.stand.i)) soft.push(m);
    for (let i = g.stand?.i ?? at; i < last; i++)
      (way.get(key(m, i)) ?? way.set(key(m, i), []).get(key(m, i))!).push({ m, i });
    for (const p of line.single(g.train)) {
      const i = p.gate >= 0 ? p.gate : calls.findLastIndex((c) => c.m <= p.stop);
      if (p.t1 <= t || i >= last) continue;
      (m.single.get(i) ?? m.single.set(i, []).get(i)!).push(p);
      (block.get(p.block) ?? block.set(p.block, []).get(p.block)!).push({ m, p, i });
    }
  }
  // seen standing a moment ago, and a faster one is about to come past: that is what it waits for
  for (const m of soft) {
    const { i } = m.g.stand!;
    if (!caught(m, i, now)) continue;
    m.at = i;
    m.in = true;
    m.out.arr[i] = arrived(m.g, i);
    m.k = { ...m.k, t: m.g.train.calls[i].dep, late: Math.max(0, now - m.g.add - m.g.train.calls[i].dep) };
  }
  for (const m of moving) {
    const { at, g } = m,
      { calls } = g.train;
    m.out.from = m.in ? at : at + 1;
    if (m.in) {
      if (at) beside(m, at).add(m);
      push(Math.max(m.ready, due(m, calls[at].dep)), m, at, true);
      continue;
    }
    for (const [i, l] of m.single) if (i <= at) for (const p of l) enter(m, p, i);
    const k = key(m, at);
    left.set(k, Math.max(left.get(k) ?? -Infinity, due(m, calls[at].dep)));
    push(Math.max(now, due(m, calls[at + 1].arr)), m, at + 1, false);
  }
  /** When it came to the station it stands at. */
  function arrived({ stand, train, known }: Going, i: number): number {
    return stand?.i === i && stand.since !== undefined ? stand.since : train.calls[i].arr + known.late;
  }
  function enter(m: Mover, p: Pass, i: number) {
    (inside.get(p.block) ?? inside.set(p.block, new Map()).get(p.block)!).set(m, { dir: p.dir, i, p });
  }
  /** The faster train it has to let past at call `i` if it is ready to leave at `t`, and when that one is gone. */
  function caught(m: Mover, i: number, t: number): { m: Mover; t: number; j: number } | null {
    if (!loop(m, i)) return null;
    if (Number.isNaN(m.came)) m.came = t;
    const { calls } = m.g.train;
    let best: { m: Mover; t: number; j: number } | null = null;
    for (const { m: f, i: fi } of way.get(key(m, i)) ?? []) {
      if (f === m || f.at > fi || (f.at === fi && !f.in)) continue;
      const goes = leaves(f, fi);
      if (goes > t + LOOK || goes < t - 1 || (best && goes >= best.t)) continue;
      const F = f.g.train.calls;
      // up to where the slower one could next be passed, or where their ways part
      let n = 1;
      while (i + n < m.last && fi + n < f.last && !loop(m, i + n) && calls[i + n + 1].c === F[fi + n + 1].c) n++;
      const own = due(m, calls[i + n].arr) - due(m, calls[i].dep),
        its = due(f, F[fi + n].arr) - due(f, F[fi].dep);
      // meant to be passed here by the timetable, at the next place, or nowhere near
      const add = f.g.add - m.g.add,
        meant = (a: number, b: number) =>
          calls[a].arr <= F[b].arr + add && calls[a].dep >= F[b].dep + add && calls[a].dep > calls[a].arr,
        where = meant(i, fi) ? 'here' : meant(i + n, fi + n) ? 'next' : 'none',
        to = calls[i + n].c;
      if (
        its < own - FASTER &&
        held(
          where,
          goes + its - t - own,
          goes - m.came,
          busy(m, i, n, t + own),
          line.habits?.[`${calls[i].c}>${to}`] ?? 0,
        )
      )
        best = { m: f, t: goes, j: fi };
    }
    return best;
  }
  /** Whether another train that came the same way is still at that next station, `n` calls on, when this one would come there. */
  function busy(m: Mover, i: number, n: number, comes: number): boolean {
    for (const { m: o, i: oi } of way.get(key(m, i + n - 1)) ?? []) {
      const e = oi + 1,
        from = e - n; // the call at the station `m` is at
      if (o === m || o.at < from || (o.at === from && o.in) || o.at > e || (o.at === e && !o.in) || e >= o.last)
        continue;
      if (leaves(o, e) > comes) return true;
    }
    return false;
  }
  /** The train the other way it has to let out of the single track ahead of call `i`. */
  function faced(m: Mover, i: number, t: number): { m: Mover; t: number } | null {
    for (const p of m.single.get(i) ?? []) {
      for (const [o, x] of inside.get(p.block) ?? []) {
        if (o === m || x.dir === p.dir) continue;
        const free = due(o, x.p.t1);
        if (free > t) return { m: o, t: free };
      }
      const first = p.t0 + m.g.add,
        mine = due(m, p.t1);
      for (const { m: o, p: q, i: oi } of block.get(p.block)!) {
        if (o === m || q.dir === p.dir || o.at > oi || (o.at === oi && !o.in)) continue;
        const free = due(o, q.t1),
          its = leaves(o, oi);
        // the one that would have to wait longer goes first; the timetable's order counts for something as well
        if (free > t && its < mine && free - t + (q.t0 + o.g.add < first ? -TURN : TURN) < mine - its)
          return { m: o, t: free };
      }
    }
    return null;
  }
  for (let n = 0; turns.length && n < 400_000; n++) {
    const [t, m, i, go] = pop();
    if (t > end) break;
    const { calls } = m.g.train,
      own = t - m.g.add;
    if (!go) {
      const full = i < m.last ? beside(m, i) : null;
      if (full && full.size >= Math.max(1, tracks(m, i))) {
        let free = Infinity;
        for (const o of full) free = Math.min(free, leaves(o, o.at));
        push(Math.max(free + FREE, t + 20), m, i, false);
        continue;
      }
      full?.add(m);
      for (const l of m.single.values())
        for (const p of l) if (p.t1 <= calls[i].arr + 1) inside.get(p.block)?.delete(m);
      m.out.arr[i] = own;
      if (own > calls[i].arr + lateAt(m.k, m.g.gain, calls[i].arr, m.g.free) + 1)
        m.k = { t: calls[i].arr, late: own - calls[i].arr, seen: m.k.seen };
      came.set(key(m, i - 1), t);
      m.at = i;
      m.in = true;
      m.ready = t;
      m.came = NaN;
      if (i < m.last) push(Math.max(t, due(m, calls[i].dep)), m, i, true);
      continue;
    }
    const k = key(m, i),
      gap = (left.get(k) ?? -Infinity) + Math.max(GAP, line.gap?.(k) ?? 0),
      x = caught(m, i, t),
      o = x ? null : faced(m, i, t),
      wait = x ? x.t + GAP : o ? o.t + CLEAR : gap;
    if (wait > t + 1) {
      const other = x?.m ?? o?.m;
      if (other) {
        const s = m.out.waits.at(-1);
        if (s?.i === i && s.key === other.g.key) s.until = wait - m.g.add;
        else
          m.out.waits.push({
            i,
            key: other.g.key,
            kind: x ? 'overtake' : 'meet',
            until: wait - m.g.add,
            ...(x && { j: x.j }),
          });
      }
      m.ready = Math.max(wait, t + 15);
      push(m.ready, m, i, true);
      continue;
    }
    m.out.dep[i] = own;
    if (own > calls[i].dep + lateAt(m.k, m.g.gain, calls[i].dep, m.g.free) + 1)
      m.k = { t: calls[i].dep, late: own - calls[i].dep, seen: m.k.seen };
    m.in = false;
    if (i) beside(m, i).delete(m);
    left.set(k, t);
    for (const p of m.single.get(i) ?? []) enter(m, p, i);
    push(Math.max(t, due(m, calls[i + 1].arr), (came.get(k) ?? -Infinity) + GAP), m, i + 1, false);
  }
  for (const m of moving) m.out.then = m.k;
  return out;
}
/** Seconds late when it comes to call `i`, or when it leaves. */
export function lateOn(t: Train, c: Course, g: Gain, free: boolean, i: number, leaving: boolean): number {
  const own = t.calls[i][leaving ? 'dep' : 'arr'],
    at = (leaving ? c.dep : c.arr)[i];
  return Math.max(0, Number.isNaN(at) ? lateAt(c.then, g, own, free) : at - own);
}
/** The second of its timetable a train is at when its own day is `sec` seconds old; beyond what was worked out it goes on as late as it was then. */
export function along(t: Train, c: Course, k: Known, g: Gain, free: boolean, sec: number): number {
  const { calls } = t,
    at = on();
  return c.last < calls.length - 1 ? Math.min(at, calls[c.last].dep) : at;
  function on(): number {
    let i = c.from;
    const first = Number.isNaN(c.arr[i]);
    // before the first thing worked out: as it is known, but not past it
    if (Number.isNaN(c.dep[i]) && first) return timeOf(k, g, sec, free);
    if (sec < (first ? c.dep[i] : c.arr[i]))
      return Math.min(timeOf(k, g, sec, free), first ? calls[i].dep : calls[i].arr);
    while (i + 1 < calls.length && c.arr[i + 1] <= sec) i++;
    const beyond = (from: number) => Math.max(from, timeOf(c.then, g, sec, free));
    if (Number.isNaN(c.dep[i])) return beyond(calls[i].arr);
    if (sec <= c.dep[i]) return Math.min(calls[i].dep, Math.max(calls[i].arr, sec - (c.arr[i] - calls[i].arr || 0)));
    if (i + 1 >= calls.length || Number.isNaN(c.arr[i + 1])) return beyond(calls[i].dep);
    const a = c.dep[i];
    return calls[i].dep + ((sec - a) / Math.max(1, c.arr[i + 1] - a)) * (calls[i + 1].arr - calls[i].dep);
  }
}
/** It stands at second `t` of its timetable at `sec`, later than was worked out: so does everything after it, but for what a wait further on takes up. */
export function later(t: Train, c: Course, at: number, sec: number): void {
  const { calls } = t;
  let i = calls.findIndex((x, n) => n >= c.from && x.dep >= at - 1 && !Number.isNaN(c.dep[n]));
  if (i < 0) return;
  let by = sec - (at <= calls[i].arr ? c.arr[i] : c.dep[i]);
  if (Number.isNaN(by)) by = sec - c.dep[i];
  if (at > calls[i].arr && at < calls[i].dep - 1) by -= calls[i].dep - at;
  if (!(by > 1)) return;
  for (; i < calls.length && by > 1; i++) {
    if (calls[i].arr >= at) c.arr[i] += by;
    const w = c.waits.find((x) => x.i === i),
      dep = w ? Math.max(c.dep[i], c.arr[i] + 30 || 0) : c.dep[i] + by;
    by = dep - c.dep[i];
    c.dep[i] = dep;
    if (Number.isNaN(by)) return;
  }
  if (by > 1) c.then = { ...c.then, late: c.then.late + by };
}
