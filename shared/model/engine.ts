// Train movement shared by the web app, the checks and the diagram. Times are half-minutes (timetable) or seconds (motion) from 00:00 of the service day.
export type Pattern = [string, string, string, number, number, string, (string | number)[]];
export interface NetStation {
  c: string;
  n: string;
  en: string;
  p: [number, number];
  level: string;
  signal?: true;
  /** Put in from its official position (see grow.ts): no tracks or platforms of it are known. */ bare?: true;
}
export interface Section {
  a: string;
  b: string;
  line: string;
  km: number;
  m: number;
  single: boolean;
  /** Stretches (metres from a) that both directions share. */ one: [number, number][];
  /** Second line: 1 a→b, 2 b→a, 4 both use the same middle track. */ alt?: number;
  p: [number, number][];
}
export interface Network {
  source: string;
  stations: NetStation[];
  sections: Section[];
  lines: { name: string; stops: [string, number][] }[];
}
/** One station on a train's way. `pass` = runs through without stopping: its time is an estimate, never official. */
export interface Call {
  c: string;
  arr: number;
  dep: number;
  pass: boolean;
  m: number;
  /** Estimated operational stop, not in the timetable. */ hold?: true;
  /** Reached over the section's second line. */ alt?: true;
}
/** A point a leg must go through: metres and arrival/departure seconds (equal when it runs through). */
export interface Knot {
  m: number;
  ta: number;
  td: number;
}
export interface Leg {
  from: number;
  to: number;
  t0: number;
  t1: number;
  m0: number;
  m1: number;
  v: number;
  a: number;
  /** Piecewise curve [t, m, speed] when passing times were adjusted. */ k?: Knotted[];
}
export interface Train {
  id: number;
  no: string;
  cls: string;
  line: number;
  dir: number;
  flags: string;
  calls: Call[];
  legs: Leg[];
  start: number;
  end: number;
}
export type Where =
  { kind: 'stop'; at: number } | { kind: 'run'; from: number; frac: number; speed: number; braking: boolean };

/** 1001 臺北-環島 is a ticketing code for 1000 臺北. */
export const site = (c: string) => (c === '1001' ? '1000' : c);

export class Net {
  stations = new Map<string, NetStation>();
  section = new Map<string, { s: Section; rev: boolean }>();
  private near = new Map<string, string[]>();
  private cache = new Map<string, string[] | null>();
  private mountain = new Set<string>();
  private coast = new Set<string>();
  data: Network;
  constructor(data: Network) {
    this.data = data;
    for (const s of data.stations) this.stations.set(s.c, s);
    for (const s of data.sections) {
      this.section.set(`${s.a}>${s.b}`, { s, rev: false });
      this.section.set(`${s.b}>${s.a}`, { s, rev: true });
      for (const [x, y] of [
        [s.a, s.b],
        [s.b, s.a],
      ])
        (this.near.get(x) ?? this.near.set(x, []).get(x)!).push(y);
    }
    const west = data.lines.find((l) => l.name === '西部幹線')!.stops,
      i = west.findIndex(([c]) => c === '1250'),
      j = west.findIndex(([c]) => c === '3360');
    for (let k = i; k < j; k++) this.mountain.add(`${west[k][0]}-${west[k + 1][0]}`);
    for (const s of data.sections) if (s.line === '西部幹線 (海線)') this.coast.add(`${s.a}-${s.b}`);
  }
  neighbours(c: string) {
    return this.near.get(c) ?? [];
  }
  /** Stations from a to b inclusive. Line 1 = mountain, 2 = coast (official `Line` field). */
  path(a: string, b: string, line: number): string[] | null {
    const key = `${a}>${b}>${line}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const best = new Map([[a, 0]]),
      prev = new Map<string, string>(),
      open = new Set([a]);
    while (open.size) {
      let u = '',
        d = Infinity;
      for (const c of open)
        if (best.get(c)! < d) {
          d = best.get(c)!;
          u = c;
        }
      open.delete(u);
      if (u === b) break;
      for (const v of this.near.get(u) ?? []) {
        const { s } = this.section.get(`${u}>${v}`)!,
          k = `${s.a}-${s.b}`,
          avoid = (line === 2 && this.mountain.has(k)) || (line === 1 && this.coast.has(k));
        const c = d + s.km + (avoid ? 500 : 0);
        if (c < (best.get(v) ?? Infinity)) {
          best.set(v, c);
          prev.set(v, u);
          open.add(v);
        }
      }
    }
    let out: string[] | null = null;
    if (best.has(b)) {
      out = [b];
      while (out[0] !== a) out.unshift(prev.get(out[0])!);
    }
    this.cache.set(key, out);
    return out;
  }
}

const ACCEL = 0.45; // m/s², a typical service acceleration; used only to estimate positions between official times
/** Speed profile covering `d` metres in `t` seconds: accelerate, cruise, brake. */
export function profile(d: number, t: number): { v: number; a: number } {
  const a = Math.max(ACCEL, ((4 * d) / (t * t)) * 1.02),
    q = Math.sqrt(Math.max(0, (a * t) ** 2 - 4 * a * d));
  return { v: (a * t - q) / 2, a };
}
/** A point a train is known to go through: second, metre, speed there, then the cruising speed and acceleration used since the point before. */
export type Knotted = [t: number, m: number, v: number, cruise: number, a: number];
/** Cruising speed that covers `d` metres in `t` seconds, entering at `v0` and leaving at `v1`, with no more acceleration than that takes. */
function cruise(d: number, t: number, v0: number, v1: number): [number, number] {
  const lo = Math.min(v0, v1),
    hi = Math.max(v0, v1),
    sum = v0 + v1,
    sq = (v0 * v0 + v1 * v1) / 2;
  for (let a = ACCEL, n = 0; n < 40; n++, a *= 1.2) {
    if (hi - lo > a * t) continue;
    const turn = (hi - lo) ** 2 / (2 * a); // ground lost, or won, by changing from one speed to the other late or early
    if (d >= hi * t - turn) {
      const S = a * t + sum,
        q = S * S - 4 * (sq + a * d);
      if (q >= 0) return [(S - Math.sqrt(q)) / 2, a];
    } else if (d >= lo * t + turn) return [(d - (hi * hi - lo * lo) / (2 * a)) / (t - (hi - lo) / a), a];
    else {
      const S = a * t - sum,
        q = S * S - 4 * (sq - a * d),
        v = (Math.sqrt(Math.max(0, q)) - S) / 2;
      if (q >= 0 && v >= 0) return [v, a];
    }
  }
  return [d / t, 99];
}
const between = (p: Knotted, q: Knotted, t: number): { m: number; v: number; braking: boolean } => {
  const T = q[0] - p[0],
    x = Math.max(0, Math.min(T, t - p[0])),
    [, , v1, c, a] = q,
    v0 = p[2],
    up = Math.abs(c - v0) / a,
    down = Math.abs(c - v1) / a,
    s0 = Math.sign(c - v0),
    s1 = Math.sign(c - v1),
    y = T - x;
  if (x < up) return { m: p[1] + v0 * x + (s0 * a * x * x) / 2, v: v0 + s0 * a * x, braking: s0 < 0 };
  if (y >= down) return { m: p[1] + ((v0 + c) / 2) * up + c * (x - up), v: c, braking: false };
  return { m: q[1] - v1 * y - (s1 * a * y * y) / 2, v: v1 + s1 * a * y, braking: s1 > 0 };
};
/** Metres covered and speed at time t within a leg. */
export function motion(l: Leg, t: number): { m: number; v: number; braking: boolean } {
  if (l.k) {
    let i = 1;
    while (i < l.k.length - 1 && t > l.k[i][0]) i++;
    return between(l.k[i - 1], l.k[i], t);
  }
  const T = l.t1 - l.t0,
    x = Math.max(0, Math.min(T, t - l.t0)),
    up = l.v / l.a;
  if (x < up) return { m: (l.a * x * x) / 2, v: l.a * x, braking: false };
  if (x <= T - up) return { m: l.v * (x - up / 2), v: l.v, braking: false };
  return { m: l.m1 - l.m0 - (l.a * (T - x) ** 2) / 2, v: l.a * (T - x), braking: true };
}
export const covered = (l: Leg, t: number) => motion(l, t).m;
/** When the train is `m` metres into the leg. */
export function timeAt(l: Leg, m: number): number {
  if (l.k) {
    let i = 1;
    while (i < l.k.length - 1 && m > l.k[i][1]) i++;
    let lo = l.k[i - 1][0],
      hi = l.k[i][0];
    if (m >= l.k[i][1]) return hi;
    for (let n = 0; n < 24; n++) {
      const mid = (lo + hi) / 2;
      if (between(l.k[i - 1], l.k[i], mid).m < m) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const D = l.m1 - l.m0,
    up = l.v / l.a,
    ramp = (l.v * up) / 2;
  if (m <= ramp) return l.t0 + Math.sqrt((2 * Math.max(0, m)) / l.a);
  if (m <= D - ramp) return l.t0 + m / l.v + up / 2;
  return l.t1 - Math.sqrt((2 * Math.max(0, D - m)) / l.a);
}
/** The run of a leg that goes through the knots, and the highest speed it takes (m/s). */
export function shape(l: Leg, knots: Knot[]): { k: Knotted[]; top: number } {
  const pts: [number, number, boolean][] = [[l.t0, 0, true]];
  for (const k of knots) {
    pts.push([k.ta, k.m - l.m0, k.td > k.ta]);
    if (k.td > k.ta) pts.push([k.td, k.m - l.m0, true]);
  }
  pts.push([l.t1, l.m1 - l.m0, true]);
  const avg = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / Math.max(1, p[0] - pts[i][0]));
  // speed at a point in between: start from what both sides need on average, then settle on what they cruise at
  const at = pts.map(([, , stop], i) => (stop ? 0 : (2 * avg[i - 1] * avg[i]) / (avg[i - 1] + avg[i] || 1))),
    legs = () =>
      avg.map((_, i) => cruise(pts[i + 1][1] - pts[i][1], Math.max(1, pts[i + 1][0] - pts[i][0]), at[i], at[i + 1]));
  let way = legs();
  for (let n = 0; n < 4; n++) {
    pts.forEach(([, , stop], i) => {
      if (!stop) at[i] = (at[i] + (way[i - 1][0] + way[i][0]) / 2) / 2;
    });
    way = legs();
  }
  return {
    k: pts.map(([t, m], i) => [t, m, at[i], ...(i ? way[i - 1] : ([0, ACCEL] as [number, number]))]),
    top: Math.max(...at, ...way.map((w) => w[0])),
  };
}
/** Bend a leg so it goes through the knots. */
export function bend(tr: Train, l: Leg, knots: Knot[], k = shape(l, knots).k) {
  l.k = k;
  for (let i = l.from + 1; i < l.to; i++) {
    const c = tr.calls[i],
      k = knots.find((q) => Math.abs(q.m - c.m) < 0.5);
    delete c.hold;
    if (k) {
      c.arr = k.ta;
      c.dep = k.td;
      if (k.td > k.ta) c.hold = true;
    } else c.arr = c.dep = Math.round(timeAt(l, c.m - l.m0));
  }
}

export function makeTrain(net: Net, id: number, p: Pattern): Train | null {
  const [, no, cls, line, dir, flags, raw] = p,
    calls: Call[] = [],
    legs: Leg[] = [];
  let m = 0;
  for (let i = 0; i < raw.length; i += 3) {
    const c = site(raw[i] as string),
      arr = (raw[i + 1] as number) * 30,
      dep = (raw[i + 2] as number) * 30;
    if (!net.stations.has(c)) continue; // a stop nobody can place yet: better a train without it than no train
    if (calls.length) {
      const way = net.path(calls.at(-1)!.c, c, line);
      if (!way || way.length < 2) return null;
      const from = calls.length - 1,
        m0 = m,
        marks: [string, number][] = [];
      for (let k = 1; k < way.length; k++) {
        m += net.section.get(`${way[k - 1]}>${way[k]}`)!.s.m;
        if (k < way.length - 1) marks.push([way[k], m]);
      }
      const t0 = calls[from].dep,
        t1 = Math.max(arr, t0 + 30),
        leg: Leg = { from, to: 0, t0, t1, m0, m1: m, ...profile(m - m0, t1 - t0) };
      for (const [s, at] of marks) {
        const t = Math.round(timeAt(leg, at - m0));
        calls.push({ c: s, arr: t, dep: t, pass: true, m: at });
      }
      leg.to = calls.length;
      legs.push(leg);
    }
    calls.push({ c, arr, dep, pass: false, m });
  }
  if (calls.length < 2) return null;
  return { id, no, cls, line, dir, flags, calls, legs, start: calls[0].arr, end: calls.at(-1)!.dep };
}

/** Where a train is at `t` seconds; null before departure time window or after arrival. Waits 60 s at both ends so it does not blink in and out. */
export function locate(tr: Train, t: number): Where | null {
  if (t < tr.start - 60 || t > tr.end + 60) return null;
  let lo = 0,
    hi = tr.legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t < tr.legs[mid].t1) hi = mid;
    else lo = mid + 1;
  }
  const l = tr.legs[lo];
  if (!l || t <= l.t0) return { kind: 'stop', at: l ? l.from : 0 };
  if (t >= l.t1) return { kind: 'stop', at: l.to };
  const { m, v, braking } = motion(l, t),
    at = l.m0 + m;
  let i = l.from;
  while (i + 1 < l.to && tr.calls[i + 1].m <= at) i++;
  if (tr.calls[i].hold && t <= tr.calls[i].dep) return { kind: 'stop', at: i };
  return {
    kind: 'run',
    from: i,
    frac: Math.max(0, Math.min(1, (at - tr.calls[i].m) / (tr.calls[i + 1].m - tr.calls[i].m))),
    speed: v,
    braking,
  };
}

/** How far along its way a train is at second `t`, how fast it goes, and the call it stands at (-1 on the move). */
export function spot(tr: Train, t: number): { m: number; v: number; at: number; leg: number } {
  let lo = 0,
    hi = tr.legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t < tr.legs[mid].t1) hi = mid;
    else lo = mid + 1;
  }
  const l = tr.legs[lo];
  if (t <= l.t0) return { m: l.m0, v: 0, at: l.from, leg: lo };
  if (t >= l.t1) return { m: l.m1, v: 0, at: l.to, leg: lo };
  const { m, v } = motion(l, t);
  if (l.k)
    for (let i = l.from + 1; i < l.to; i++) {
      const c = tr.calls[i];
      if (c.hold && t >= c.arr && t <= c.dep) return { m: c.m, v: 0, at: i, leg: lo };
    }
  return { m: l.m0 + m, v, at: -1, leg: lo };
}

export const hms = (s: number, sec = false) => {
  const v = ((Math.round(s) % 86400) + 86400) % 86400,
    h = Math.floor(v / 3600),
    m = Math.floor(v / 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${sec ? `:${String(v % 60).padStart(2, '0')}` : ''}`;
};
