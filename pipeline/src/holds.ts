// Where dispatchers like to hold trains. From the record of a day come all the moments at which a slower train was ready to leave a station with
// a second track while a faster one was behind it, and what became of them; they are counted by the way ahead and by how strongly the general
// rule (shared/model/hold.ts) spoke for holding. What a station does more, or less, often than the rule expects is its habit. Counts fade, so
// that the habits follow the timetable.
import { events } from '../../shared/model/events.ts';
import type { Net, Train } from '../../shared/model/engine.ts';
import { BUSY, forHolding, RULE, type Habits, type Meant } from '../../shared/model/hold.ts';
import { rooms } from '../../shared/model/outlook.ts';
import type { Yard } from '../../shared/model/yard.ts';
import type { Report } from '../../shared/ran.ts';

export interface Moment {
  way: string;
  meant: Meant;
  /** Seconds that would lie between the two at the next station with a second track; seconds it would stand here. */ between: number;
  stand: number;
  busy: boolean;
  held: boolean;
}
/** `ways`: by way, and by how strongly the rule spoke for holding (in halves), how many moments there were and how many trains were held. */
export interface Holds {
  /** The numbers of the rule it was counted with: with others it has to be counted anew. */ rule: string;
  days: string[];
  ways: Record<string, Record<string, [number, number]>>;
}
/** Half of a count is gone after 45 days. */
const FADE = 0.985,
  /** Days that are remembered as counted. */ DAYS = 60,
  /** Moments a habit needs, how far it may go, and what is too little to be told. */ LEAST = 6,
  MOST = 2.5,
  LITTLE = 0.15,
  FASTER = 20,
  /** How much is held against a way being unlike the others. */ PRIOR = 0.4;
const basis = JSON.stringify([RULE, BUSY]);
export const none = (): Holds => ({ rule: basis, days: [], ways: {} });

interface Seen {
  train: Train;
  /** Seconds of the day it came to a call, as first told, and left it. */ came: Float64Array;
  left: Float64Array;
  /** Minutes late when it came, where it was reported. */ late: Float64Array;
}
/** When a train came to its calls and left them; between two stations that report it, by how late it was at either. */
function seen(train: Train, list: Report[]): Seen | null {
  const { calls } = train,
    nan = () => new Float64Array(calls.length).fill(NaN),
    out: Seen = { train, came: nan(), left: nan(), late: nan() },
    stays: { i: number; t: number; first: number; last: number }[] = [];
  for (const x of list) {
    if (x.t < train.start - 1800) continue;
    const i = calls.findIndex((c) => c.c === x.station),
      s = stays.at(-1);
    if (i < 0 || (s && i < s.i)) continue;
    if (s?.i === i) s.last = x.delay;
    else stays.push({ i, t: x.t, first: x.delay, last: x.delay });
  }
  if (stays.length < 3) return null;
  stays.forEach((s, k) => {
    out.came[s.i] = s.t;
    out.late[s.i] = s.first;
    out.left[s.i] = Math.max(calls[s.i].dep + s.last * 60, s.t - 30);
    const n = stays[k + 1];
    for (let i = s.i + 1; i < (n?.i ?? 0); i++) {
      const part = (calls[i].dep - calls[s.i].dep) / Math.max(1, calls[n.i].arr - calls[s.i].dep);
      out.left[i] = calls[i].dep + (s.last + (n.first - s.last) * part) * 60;
    }
  });
  return out;
}
export function moments(net: Net, yards: Record<string, Yard>, trains: Train[], by: Map<string, Report[]>): Moment[] {
  const out: Moment[] = [],
    tracks = rooms(yards, trains, events(net, trains)),
    name = (t: Train, i: number) => `${t.calls[i].c}>${t.calls[i + 1].c}${t.calls[i + 1].alt ? '~' : ''}`,
    ways = new Map<string, { s: Seen; i: number; t: number }[]>();
  for (const train of trains) {
    const s = seen(train, by.get(train.no) ?? []);
    if (!s) continue;
    for (let i = 0; i < train.calls.length - 1; i++) {
      const k = name(train, i);
      if (Number.isFinite(s.left[i])) (ways.get(k) ?? ways.set(k, []).get(k)!).push({ s, i, t: s.left[i] });
    }
  }
  const loop = ({ calls }: Train, i: number) => {
    const by = (n: number) => (calls[n].alt ? '~' : '');
    return (
      tracks(calls[i].c, i ? calls[i - 1].c + by(i) : null, i < calls.length - 1 ? calls[i + 1].c + by(i + 1) : null) >
      1
    );
  };
  for (const list of ways.values()) {
    list.sort((a, b) => a.t - b.t);
    for (const { s, i, t } of list) {
      const { calls } = s.train,
        c = calls[i];
      if (!i || c.pass || Number.isNaN(s.came[i]) || !loop(s.train, i)) continue;
      const least = Math.min(45, c.dep - c.arr),
        ready = Math.max(c.dep, s.came[i] + least, c.arr + s.late[i] * 60 + least);
      for (const { s: f, i: fi, t: goes } of list) {
        if (f === s || goes < ready - 60) continue;
        if (goes > ready + 1500) break;
        const F = f.train.calls;
        let n = 1;
        while (
          i + n < calls.length - 1 &&
          fi + n < F.length - 1 &&
          !loop(s.train, i + n) &&
          calls[i + n + 1].c === F[fi + n + 1].c
        )
          n++;
        const own = calls[i + n].arr - c.dep,
          its = F[fi + n].arr - F[fi].dep;
        if (its > own - FASTER) continue;
        if (i + n < calls.length - 1) {
          const meant = (a: number, b: number) =>
              calls[a].arr <= F[b].arr && calls[a].dep >= F[b].dep && calls[a].dep > calls[a].arr,
            comes = ready + own;
          out.push({
            way: `${c.c}>${calls[i + n].c}`,
            meant: meant(i, fi) ? 'here' : meant(i + n, fi + n) ? 'next' : 'none',
            between: goes + its - comes,
            stand: goes - ready,
            busy: (ways.get(name(s.train, i + n - 1)) ?? []).some(
              ({ s: o, i: oi }) => o !== s && o !== f && o.left[oi + 1 - n] < ready && o.left[oi + 1] > comes,
            ),
            held: t > goes,
          });
        }
        break; // the first faster one is the one that matters
      }
    }
  }
  return out;
}
/** Close calls: with more or less between the two nobody would think twice. */
export const close = (m: Moment) => m.between > -240 && m.between < 360;
/** Adds a day; false if it is counted already. */
export function count(h: Holds, day: string, list: Moment[]): boolean {
  if (h.days.includes(day)) return false;
  for (const w of Object.values(h.ways)) for (const x of Object.values(w)) for (const k of [0, 1]) x[k] *= FADE;
  for (const m of list) {
    if (!close(m)) continue;
    const half = Math.max(-6, Math.min(6, Math.round(forHolding(m.meant, m.between, m.stand, m.busy) * 2) / 2)),
      x = ((h.ways[m.way] ??= {})[half] ??= [0, 0]);
    x[0]++;
    if (m.held) x[1]++;
  }
  for (const [way, w] of Object.entries(h.ways)) {
    for (const [k, x] of Object.entries(w)) {
      x[0] = +x[0].toFixed(2);
      x[1] = Math.min(x[0], +x[1].toFixed(2));
      if (x[0] < 0.05) delete w[k];
    }
    if (!Object.keys(w).length) delete h.ways[way];
  }
  h.days = [...h.days, day].sort().slice(-DAYS);
  return true;
}
/** What must be added to the rule for a way to come out as it did; few cases say little. */
export function habit(w: Record<string, [number, number]>): number {
  let x = 0;
  for (let n = 0; n < 20; n++) {
    let up = -x * PRIOR,
      bend = PRIOR;
    for (const [k, [all, held]] of Object.entries(w)) {
      const p = 1 / (1 + Math.exp(-(+k + x)));
      up += held - all * p;
      bend += all * p * (1 - p);
    }
    x += Math.max(-1, Math.min(1, up / bend));
  }
  return Math.max(-MOST, Math.min(MOST, x));
}
export function habits(h: Holds): Habits {
  const out: Habits = {};
  for (const way of Object.keys(h.ways).sort()) {
    const w = h.ways[way],
      x = habit(w);
    if (Object.values(w).reduce((s, [n]) => s + n, 0) >= LEAST && Math.abs(x) >= LITTLE) out[way] = +x.toFixed(2);
  }
  return out;
}
/** The numbers of the general rule from many days, the habits of the stations taken into account: what RULE and BUSY should be. */
export function fit(list: Moment[]): Record<string, number> {
  const names = (['here', 'next', 'none'] as const).flatMap((m) => [m, `${m} between`, `${m} stand`]).concat('busy'),
    rows = list.filter((m) => m.between > -600 && m.between < 480),
    X = rows.map((m) =>
      names.map((n) =>
        n === 'busy'
          ? +m.busy
          : n.split(' ')[0] !== m.meant
            ? 0
            : n.endsWith('between')
              ? m.between / 60
              : n.endsWith('stand')
                ? Math.min(12, m.stand / 60)
                : 1,
      ),
    ),
    N = names.length,
    own = new Map<string, number>();
  let w = names.map(() => 0);
  const dot = (x: number[]) => x.reduce((s, v, i) => s + v * w[i], 0);
  for (let round = 0; round < 25; round++) {
    const g = names.map(() => 0),
      H = names.map((_, i) => names.map((_, j) => (i === j ? 1e-3 : 0)));
    rows.forEach((m, r) => {
      const x = X[r],
        p = 1 / (1 + Math.exp(-dot(x) - (own.get(m.way) ?? 0)));
      for (let i = 0; i < N; i++)
        if (x[i]) {
          g[i] += (+m.held - p) * x[i];
          for (let j = 0; j < N; j++) H[i][j] += p * (1 - p) * x[i] * x[j];
        }
    });
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        const f = H[j][i] / H[i][i];
        for (let k = i; k < N; k++) H[j][k] -= f * H[i][k];
        g[j] -= f * g[i];
      }
    const d = names.map(() => 0);
    for (let i = N - 1; i >= 0; i--) d[i] = (g[i] - d.reduce((s, v, k) => s + (k > i ? v * H[i][k] : 0), 0)) / H[i][i];
    w = w.map((v, i) => v + d[i]);
    const by = new Map<string, Record<string, [number, number]>>();
    rows.forEach((m, r) => {
      const t = by.get(m.way) ?? by.set(m.way, {}).get(m.way)!,
        x = (t[(Math.round(dot(X[r]) * 4) / 4).toString()] ??= [0, 0]);
      x[0]++;
      if (m.held) x[1]++;
    });
    for (const [way, t] of by) own.set(way, habit(t));
  }
  return Object.fromEntries(names.map((n, i) => [n, +w[i].toFixed(3)]));
}
