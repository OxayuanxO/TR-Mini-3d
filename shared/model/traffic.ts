// Trains keep out of each other's way: on single track one waits where there is a second track until the other has come through, and a train
// behind another keeps its distance. Who goes first is up to TRA; here the one already on the stretch does, then the one the timetable has first,
// unless that would cost the other ten minutes. An estimate, and shown as one.
import { spot, timeAt, type Net, type Train } from './engine.ts';

/** Metres of a train before and behind its middle, more or less. */
const HALF = 150;
/** Middle of one train to the middle of the next on the same track; metres short of a station whose track is taken. */
const GAP = 550,
  OUTSIDE = 450,
  LOOK = 2500;
/** Seconds one train is made to wait for another that the timetable has first. */
const WAIT = 600;

/** The second of its timetable a train is `m` metres along its way. */
function timeAlong(tr: Train, m: number): number {
  const l = tr.legs.find((l) => m <= l.m1) ?? tr.legs.at(-1)!;
  return m <= l.m0 ? l.t0 : m >= l.m1 ? l.t1 : timeAt(l, m - l.m0);
}

/** One time a train goes over a stretch of single track: where on its way, and by its timetable when. */
export interface Pass {
  block: number;
  dir: 1 | -1;
  m0: number;
  m1: number;
  t0: number;
  t1: number;
  /** The call it waits at, or -1 to wait on the line at `stop` metres. */ gate: number;
  stop: number;
  /** The second of its timetable it waits at. */ hold: number;
}
export interface Runner {
  key: string;
  train: Train;
}
export interface Limit {
  t?: number;
  gate?: number;
  room?: number;
}
/** A train as it is drawn now. `late`: seconds; `add`: seconds from midnight of today to that of its own day. */
interface Seen {
  run: Runner;
  m: number;
  v: number;
  /** Index of the call it stands at, or -1. */ at: number;
  /** Index of the call it is at or has left. */ i: number;
  late: number;
  now: number;
}
export class Traffic {
  private net: Net;
  /** Stretches of single track: for each section the ones on it as [from, to, block], metres from its first station. */
  private one = new Map<string, [number, number, number][]>();
  private ways = new WeakMap<Train, Pass[]>();
  /** `t`: when it is likely to go onto it, seconds of today. */
  private plan = new Map<number, { run: Runner; p: Pass; add: number; t: number }[]>();
  private on = new Map<number, Map<string, { dir: number; now: number }>>();
  private seen = new Map<string, Seen>();
  private lines = new Map<string, Seen[]>();
  private stands = new Map<string, Seen[]>();
  private waited = new Map<string, number>();
  /** The longest time between two pictures, ms: a train not drawn since is gone. */
  private lapse = 3000;
  private track: (r: Runner, i: number) => number;
  private loop: (c: string) => boolean;

  /** `loop`: whether trains can pass each other at a station; `track`: the track a train is given there, -1 if not known. */
  constructor(net: Net, loop: (c: string) => boolean, track: (r: Runner, i: number) => number = () => -1) {
    this.net = net;
    this.track = track;
    this.loop = loop;
    this.build();
  }
  private extra = new Set<string>();
  /** Stretches between two neighbouring stations ("a|b", codes in order) where a notice says that both directions share one track for now. */
  single(pairs: Set<string>) {
    if (pairs.size === this.extra.size && [...pairs].every((p) => this.extra.has(p))) return;
    this.extra = new Set(pairs);
    this.build();
    this.clear();
  }
  private build() {
    this.one.clear();
    this.ways = new WeakMap();
    const { net, loop } = this;
    // stretches that meet at a station with one track are one
    const parent: number[] = [],
      root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]))),
      ends = new Map<string, number[]>();
    for (const s of net.data.sections) {
      const shut = this.extra.has(s.a < s.b ? `${s.a}|${s.b}` : `${s.b}|${s.a}`);
      if (!s.single && !shut) continue;
      const list = (shut ? [[0, s.m] as [number, number]] : s.one).map(([a, b]): [number, number, number] => [
        a,
        b,
        parent.push(parent.length) - 1,
      ]);
      this.one.set(`${s.a}>${s.b}`, list);
      if (shut) continue; // for now each stretch between two stations is one of its own
      for (const [a, b, id] of list) {
        if (a < 500 && !loop(s.a)) (ends.get(s.a) ?? ends.set(s.a, []).get(s.a)!).push(id);
        if (b > s.m - 500 && !loop(s.b)) (ends.get(s.b) ?? ends.set(s.b, []).get(s.b)!).push(id);
      }
    }
    for (const ids of ends.values()) for (const id of ids) parent[root(id)] = root(ids[0]);
    for (const list of this.one.values()) for (const x of list) x[2] = root(x[2]);
  }
  /** The stretches of single track on a train's way, in order. */
  way(tr: Train): Pass[] {
    const hit = this.ways.get(tr);
    if (hit) return hit;
    const out: Pass[] = [],
      { calls } = tr,
      at = (m: number) => timeAlong(tr, m);
    for (let i = 0; i < calls.length - 1; i++) {
      const hit = this.net.section.get(`${calls[i].c}>${calls[i + 1].c}`);
      if (!hit) continue;
      const { s, rev } = hit,
        list = this.one.get(`${s.a}>${s.b}`);
      if (!list) continue;
      for (const [a, b, block] of rev ? [...list].reverse() : list) {
        const m0 = calls[i].m + (rev ? s.m - b : a),
          m1 = calls[i].m + (rev ? s.m - a : b),
          last = out.at(-1);
        if (last?.block === block) {
          last.m1 = m1;
          last.t1 = at(m1);
          continue;
        }
        // close to a station it waits there; further out, short of the points
        const near = m0 - calls[i].m < 2500,
          stop = near ? calls[i].m : m0 - HALF - 50,
          // where it only passes, the moment it is there to the centimetre: put there, it must not be past it
          hold = near && calls[i].dep > calls[i].arr ? calls[i].dep : at(stop);
        out.push({
          block,
          dir: rev ? -1 : 1,
          m0,
          m1,
          t0: near ? hold : at(m0),
          t1: at(m1),
          gate: near ? i : -1,
          stop,
          hold,
        });
      }
    }
    // a stretch that ends at a station is left behind there, not a train's length beyond
    for (const p of out) {
      const end = calls.find((c) => c.m >= p.m1 - 1);
      p.m1 = Math.min(p.m1 + HALF, end && end.m - p.m1 < 1500 ? end.m : Infinity);
    }
    this.ways.set(tr, out);
    return out;
  }
  /** The trains of today, and yesterday's that may still be out: who the timetable has first on each stretch. */
  expect(runs: { run: Runner; add: number }[]) {
    this.plan.clear();
    for (const { run, add } of runs)
      for (const p of this.way(run.train))
        (this.plan.get(p.block) ?? this.plan.set(p.block, []).get(p.block)!).push({ run, p, add, t: p.t0 + add });
    this.order();
  }
  /** Who is likely to come first on each stretch: `when` gives the second of today a train goes onto it, undefined where only the timetable says. */
  order(when?: (run: Runner, p: Pass, add: number) => number | undefined) {
    for (const l of this.plan.values()) {
      for (const x of l) x.t = when?.(x.run, x.p, x.add) ?? x.p.t0 + x.add;
      l.sort((a, b) => a.t - b.t);
    }
  }
  /** Metres along its way of a train that is drawn now. */
  where(key: string, now: number): number | undefined {
    const s = this.seen.get(key);
    return s && this.fresh(s.now, now) ? s.m : undefined;
  }
  clear() {
    this.on.clear();
    this.seen.clear();
    this.lines.clear();
    this.stands.clear();
    this.waited.clear();
  }
  private fresh(at: number, now: number) {
    return now - at <= this.lapse;
  }
  private taken(p: Pass, key: string, now: number): boolean {
    for (const [k, x] of this.on.get(p.block) ?? [])
      if (k !== key && x.dir !== p.dir && this.fresh(x.now, now)) return true;
    return false;
  }
  private enter(p: Pass, key: string, now: number) {
    (this.on.get(p.block) ?? this.on.set(p.block, new Map()).get(p.block)!).set(key, { dir: p.dir, now });
  }
  /** Whether a train may go onto the stretch now, `sec` seconds after midnight of today. */
  private may(run: Runner, p: Pass, sec: number, now: number): boolean {
    if (this.taken(p, run.key, now)) return false;
    const since = this.waited.get(run.key) ?? now;
    if (now - since > WAIT * 1000) return true;
    const own = this.plan.get(p.block)?.find((x) => x.run.key === run.key),
      first = own ? own.t : p.t0;
    for (const o of this.plan.get(p.block) ?? []) {
      if (o.t >= first) break;
      if (o.p.dir === p.dir || o.run.key === run.key) continue;
      const s = this.seen.get(o.run.key),
        out = s && this.fresh(s.now, now);
      if (out ? s.m >= o.p.m1 : o.p.t1 + o.add < sec) continue;
      if (!out && o.run.train.start + o.add < sec) continue; // under way by the timetable and nowhere to be seen: it does not run
      const through = o.p.t1 + o.add + (out ? s.late : 0);
      if (through - sec <= WAIT) return false;
    }
    return true;
  }
  /**
   * How far a train may go: `t`, a second of its timetable it must wait at, with the call if that is at a station; `room`, metres along its
   * way it must stay short of. `m`: where it is drawn now; `goal`: the second of its timetable it should be at; `sure`: the second at which it
   * was last reported, so that everything before is behind it.
   */
  limit(run: Runner, m: number, v: number, goal: number, sure: number, sec: number, now: number): Limit {
    const out: Limit = {},
      brake = (v * v) / 1.2 + 60;
    let waits = false;
    for (const p of this.way(run.train)) {
      if (m >= p.m1) {
        this.on.get(p.block)?.delete(run.key);
        continue;
      }
      const has = this.on.get(p.block)?.get(run.key);
      if ((has && this.fresh(has.now, now)) || m > p.stop + 1) {
        this.enter(p, run.key, now);
        continue;
      }
      const c = p.gate < 0 ? null : run.train.calls[p.gate],
        stops = !!c && (!c.pass || !!c.hold);
      if (p.stop > m + brake || (stops && goal < p.hold - 2)) break; // not there yet, or not leaving yet
      const past = sure >= p.t1;
      if (past ? !this.taken(p, run.key, now) : this.may(run, p, sec, now)) {
        this.enter(p, run.key, now);
        continue;
      }
      if (!past) out.t = p.hold;
      if (p.gate >= 0) out.gate = p.gate;
      else out.room = p.stop;
      waits = m >= p.stop - 5;
      break;
    }
    if (!waits) this.waited.delete(run.key);
    else if (!this.waited.has(run.key)) this.waited.set(run.key, now);
    const room = this.ahead(run, m);
    if (room !== undefined) out.room = Math.min(out.room ?? Infinity, room);
    return out;
  }
  /** Where to put a train that belongs at second `t` of its timetable: there, or where it waits if another is on that track. */
  place(run: Runner, t: number, now: number): number {
    for (const x of this.on.values()) x.delete(run.key);
    const p = this.way(run.train).find((p) => t > p.hold && t < p.t1);
    if (!p) return t;
    if (this.taken(p, run.key, now)) return p.hold;
    this.enter(p, run.key, now);
    return t;
  }
  /**
   * The same for the trains around it: if one is drawn where it would go, it is put behind that one, or at the station before. `v`: no faster
   * than from where it can still stop behind the next.
   */
  behind(run: Runner, t: number, now: number): { t: number; v: number } {
    const tr = run.train,
      { calls } = tr;
    let v = Infinity;
    for (let n = 0; n < 4; n++) {
      const { m, at } = spot(tr, t);
      if (at >= 0) return { t, v };
      const j = calls.findLastIndex((c) => c.m <= m);
      if (j < 0 || j + 1 >= calls.length) return { t, v };
      let free = Infinity,
        ahead = Infinity;
      for (const o of this.seen.values()) {
        const c = o.run.train.calls[o.i],
          to = o.run.train.calls[o.i + 1];
        if (
          o.run.key === run.key ||
          !this.fresh(o.now, now) ||
          o.at >= 0 ||
          c.c !== calls[j].c ||
          to?.c !== calls[j + 1].c
        )
          continue;
        if (!!calls[j + 1].alt !== !!to.alt || (calls[j].dep - c.dep) * (calls[j + 1].arr - to.arr) < 0) continue;
        const x = calls[j].m + o.m - c.m;
        // one coming up from behind must still be able to stop
        if (x > m - GAP / 2 - (o.v * o.v) / 1.6 && x < m + GAP) free = Math.min(free, x - GAP);
        else if (x > m) ahead = Math.min(ahead, x - GAP - m);
      }
      v = Math.sqrt(1.6 * ahead);
      if (free === Infinity) return { t, v };
      v = 0;
      if (free <= calls[j].m) return { t: Math.min(t, calls[j].dep), v };
      t = timeAlong(tr, free);
    }
    return { t, v };
  }
  /** Where the train is drawn, for the others. */
  mark(run: Runner, m: number, v: number, at: number, late: number, now: number) {
    const { calls } = run.train,
      s = this.seen.get(run.key);
    let i = s?.i ?? 0;
    if (i >= calls.length || calls[i].m > m + 0.01) i = 0;
    while (i + 1 < calls.length && calls[i + 1].m <= m + 0.01) i++;
    if (s) Object.assign(s, { m, v, at, i, late, now });
    else this.seen.set(run.key, { run, m, v, at, i, late, now });
  }
  /** Once a second is enough: who is on which section, and who stands on which track. */
  sort(now: number, lapse: number) {
    this.lapse = Math.max(3000, lapse * 2);
    this.lines.clear();
    this.stands.clear();
    for (const [key, s] of this.seen) {
      if (!this.fresh(s.now, now)) {
        this.seen.delete(key);
        this.waited.delete(key);
        continue;
      }
      const { calls } = s.run.train;
      if (s.at >= 0) {
        const k = this.track(s.run, s.at),
          id = `${calls[s.at].c}|${k}`;
        if (k >= 0) (this.stands.get(id) ?? this.stands.set(id, []).get(id)!).push(s);
      } else if (s.i + 1 < calls.length) {
        const id = `${calls[s.i].c}>${calls[s.i + 1].c}`;
        (this.lines.get(id) ?? this.lines.set(id, []).get(id)!).push(s);
      }
    }
  }
  /** Metres along its way that it must stay short of for the train ahead. */
  private ahead(run: Runner, m: number): number | undefined {
    const own = this.seen.get(run.key),
      { calls } = run.train;
    if (!own) return undefined;
    let best: number | undefined;
    for (let j = own.i; j + 1 < calls.length && calls[j].m - m < LOOK; j++) {
      const id = `${calls[j].c}>${calls[j + 1].c}`;
      for (const o of this.lines.get(id) ?? []) {
        const c = o.run.train.calls[o.i],
          to = o.run.train.calls[o.i + 1];
        if (o === own || c.c !== calls[j].c || !to || !!calls[j + 1].alt !== !!to.alt) continue; // it may have gone on since they were sorted
        const at = calls[j].m + o.m - c.m; // the same section, the same metres into it
        if (at <= m || (at - m < 1 && o.run.key < run.key)) continue;
        if ((calls[j].dep - c.dep) * (calls[j + 1].arr - to.arr) < 0) continue; // one passes the other here by the timetable: a track each
        best = Math.min(best ?? Infinity, at - GAP);
      }
      if (best !== undefined) break;
      const next = calls[j + 1];
      if (next.m - m > LOOK) break;
      const k = this.track(run, j + 1);
      if (k >= 0 && m < next.m - 1 && (this.stands.get(`${next.c}|${k}`) ?? []).some((o) => o !== own))
        return next.m - OUTSIDE;
    }
    return best;
  }
}
