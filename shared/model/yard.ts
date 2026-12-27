// Gives every train a track at every station for a whole day, so that no two trains hold the same track at once.
import type { Train } from './engine.ts';

/** [class, platform refs…]; `*` = made-up platform, `?` = OSM platform without a number. */
export type YardTrack = [string, ...string[]];
type Table = Record<string, Record<string, [number, number]>>; // neighbour → track → [running direction, extra cost]
export interface Yard {
  t: YardTrack[];
  in: Table;
  out: Table;
  x?: [number, number][];
  /** Stop point of each track, lon/lat. */ p: [number, number][];
  /** Tracks whose platform was set by hand. */ manual?: number[];
  rules?: Rule[];
  /** What the platforms are used for, where a table is published. */ u?: Use[];
}
/** Track, the neighbour its trains leave for, stations they go to, and flags: w = where trains wait, p = where they mostly run through, e = end, s = start, l = locals only, x = expresses only. */
export type Use = [number, string, string[], string];
/** Hand corrections for one station. Tracks are recognised by position, so they survive a rebuild of the rail data. */
export interface Override {
  code: string;
  tracks: { at: [number, number]; platform?: string; use?: 'all' | 'pass' | 'none' }[];
  rules: { at: [number, number]; no?: string; dir?: 1 | 2; cls?: string }[];
  note?: string;
}
export interface Rule {
  track: number;
  no?: string;
  dir?: number;
  cls?: string;
}
export const trackAt = (y: Yard, [lon, lat]: [number, number]) => {
  let best = -1,
    d = 3;
  y.p.forEach(([a, b], i) => {
    const v = Math.hypot((a - lon) * 102000, (b - lat) * 110800);
    if (v < d) {
      d = v;
      best = i;
    }
  });
  return best;
};
export function applyOverride(y: Yard, o: Override | undefined): Yard {
  if (!o) return y;
  const out: Yard = {
    ...y,
    t: y.t.map((t) => [...t] as YardTrack),
    in: structuredClone(y.in),
    out: structuredClone(y.out),
    manual: [],
    rules: [],
  };
  for (const t of o.tracks) {
    const k = trackAt(y, t.at);
    if (k < 0) continue;
    if (t.platform !== undefined && t.platform !== '') {
      out.t[k] = [out.t[k][0], ...t.platform.split(/[,、・\s]+/).filter(Boolean)];
      out.manual!.push(k);
    }
    if (t.use === 'pass') out.t[k] = [out.t[k][0]];
    if (t.use === 'none')
      for (const tab of [...Object.values(out.in), ...Object.values(out.out)])
        if (Object.keys(tab).length > 1) delete tab[k];
  }
  for (const { at, ...r } of o.rules) {
    const track = trackAt(y, at);
    if (track >= 0) out.rules!.push({ ...r, track });
  }
  return out;
}
/** Manual rules for a train at a station, most specific first. */
export const ruleFor = (y: Yard | undefined, t: Train): number | null => {
  const r = y?.rules
    ?.filter((x) => (!x.no || x.no === t.no) && (!x.dir || x.dir === t.dir) && (!x.cls || x.cls === t.cls))
    .sort((a, b) => Number(!!b.no) - Number(!!a.no) || Number(!!b.cls) - Number(!!a.cls))[0];
  return r ? r.track : null;
};
export type Source = 'manual' | 'live' | 'history' | 'estimate';
export interface Hint {
  tracks: number[];
  src: Source;
  weight: number;
}
/** Track per call (-1 = none usable) and where the choice came from. */
export interface Assigned {
  k: Int8Array;
  src: Source[];
}
export type Hinter = (t: Train, i: number) => Hint | null;

interface Event {
  t: number;
  i: number;
  a: number;
  b: number;
  stop: boolean;
  w: number;
  opts: { k: number; c: number }[];
  hint: Hint | null;
  /** What each track costs by the published use of its platform, and what it costs a train that is overtaken here. */ aim:
    number[] | null;
  aside: number[] | null;
  /** The event of the same cars: where they arrived, or where they leave. */ was: number;
  then: number;
}
interface State {
  free: number[];
  cost: number;
  from: State | null;
  pick: number;
  /** Cars that stay at the platform until their next train: event of the arrival → track. */ held: [number, number][];
}
/** How much a train's straight run matters: limited expresses before 區間快, 區間快 before locals. */
const rank = (cls: string) => (/^11[01]/.test(cls) ? 1.5 : cls === '1132' ? 1.25 : 1);
const BARE = 9000; // calling at a track without a platform is the last resort, whoever has to wait
const SIDING = 900; // a track the map calls a siding is not the main line, however straight it looks

export function candidates(y: Yard, from: string | null, to: string | null, stop: boolean): { k: number; c: number }[] {
  const A = from === null ? null : (y.in[from] ?? {}),
    B = to === null ? null : (y.out[to] ?? {}),
    through: { k: number; c: number }[] = [],
    back: { k: number; c: number }[] = [];
  y.t.forEach((t, k) => {
    const a = A?.[k],
      b = B?.[k];
    if ((A && !a) || (B && !b)) return;
    const c = (a?.[1] ?? 0) + (b?.[1] ?? 0) + (stop && t.length < 2 ? BARE : 0) + (A && B && t[0] !== 'm' ? SIDING : 0);
    (a && b && a[0] !== b[0] ? back : through).push({ k, c });
  });
  // Changing direction is only possible for a train that stops, and only when no straight way exists.
  return through.length ? through : stop ? back.map((o) => ({ k: o.k, c: o.c + 2000 })) : [];
}

/** The neighbours a call is reached from and left for, as the tables of a yard name them; null at the end of the way. A station whose tracks are not known is looked past. */
export function ways(yards: Record<string, Yard>, c: Train['calls'], i: number): [string | null, string | null] {
  let a = i - 1,
    b = i + 1;
  while (a >= 0 && !yards[c[a].c]) a--;
  while (b < c.length && !yards[c[b].c]) b++;
  return [a < 0 ? null : c[a].c + (c[i].alt ? '~' : ''), b >= c.length ? null : c[b].c + (c[i + 1].alt ? '~' : '')];
}

/** What the published use of the platforms says for one call: nothing for the right ones, more the less a track is meant for it. Null = the table has no line for this way. */
function aim(y: Yard, t: Train, i: number, to: string | null, ahead: Set<string>, waits: boolean): number[] | null {
  const local = t.cls.startsWith('113'),
    hop = to?.replace('~', ''),
    rows = y.u!.filter(([, h, , f]) => (hop ? h === hop : f.includes('e')));
  if (!rows.length) return null;
  const out = new Array<number>(y.t.length).fill(3000),
    starts = !i && rows.some(([, , l, f]) => f.includes('s') && l.some((c) => ahead.has(c)));
  for (const [k, , l, f] of rows)
    out[k] = Math.min(
      out[k],
      (hop && !l.some((c) => ahead.has(c)) ? 350 : 0) +
        (waits
          ? f.includes('w')
            ? 0
            : f.includes('p')
              ? 900
              : 500
          : f.includes('w') && i
            ? 250
            : f.includes('p')
              ? 150
              : 0) +
        ((local ? f.includes('x') : f.includes('l')) ? 400 : 0) +
        (f.includes('s') ? (i ? 300 : 0) : starts ? 200 : 0),
    );
  return out;
}
/** Cars that go back within this time wait at the platform, if nobody else needs it. */
const STAY = 45 * 60,
  AWAY = 4000; // taking them to the yard and back is more trouble than any crossover

const BEAM = 24;
/** `next`: position of the train that goes on with the cars of each train, -1 = none (see turns.ts). `during`: only calls that touch these seconds of the day; the rest stay at -1. */
export function assign(
  yards: Record<string, Yard>,
  trains: Train[],
  hinter?: Hinter,
  next?: ArrayLike<number>,
  during?: [number, number],
): Assigned[] {
  const out = trains.map((t) => ({
      k: new Int8Array(t.calls.length).fill(-1),
      src: new Array<Source>(t.calls.length).fill('estimate'),
    })),
    at = new Map<string, Event[]>(),
    memo = new Map<string, { k: number; c: number }[]>();
  trains.forEach((t, ti) => {
    const ahead = new Set<string>();
    for (let i = t.calls.length - 1; i >= 0; ahead.add(t.calls[i].c), i--) {
      const c = t.calls[i],
        y = yards[c.c];
      if (!y || (during && (c.dep < during[0] || c.arr > during[1]))) continue;
      const last = i === t.calls.length - 1,
        stop = !c.pass || !!c.hold,
        [from, to] = ways(yards, t.calls, i),
        key = `${c.c}|${from}|${to}|${c.pass}`;
      let opts = memo.get(key);
      if (!opts) memo.set(key, (opts = candidates(y, from, to, !c.pass)));
      const list = at.get(c.c) ?? at.set(c.c, []).get(c.c)!;
      list.push({
        t: ti,
        i,
        a: i === 0 ? Math.min(c.arr, c.dep) - 60 : c.arr - (stop ? 20 : 12),
        b: last ? Math.max(c.arr, c.dep) + 60 : c.dep + (stop ? 15 : 12),
        stop,
        w: !stop ? 3 : rank(t.cls),
        opts,
        hint: hinter?.(t, i) ?? null,
        aim: y.u && !c.pass && opts.length > 1 ? aim(y, t, i, to, ahead, false) : null,
        aside: y.u && !c.pass && opts.length > 1 && c.dep - c.arr >= 90 ? aim(y, t, i, to, ahead, true) : null,
        was: -1,
        then: -1,
      });
    }
  });
  for (const [code, events] of at) {
    const y = yards[code],
      n = y.t.length,
      twin: number[][] = Array.from({ length: n }, () => []);
    for (const [p, q] of y.x ?? []) {
      twin[p].push(q);
      twin[q].push(p);
    }
    events.sort((p, q) => p.a - q.a || p.b - q.b);
    if (next) {
      const first = new Map<number, number>();
      events.forEach((e, x) => {
        if (!e.i) first.set(e.t, x);
      });
      events.forEach((e, x) => {
        if (e.i !== trains[e.t].calls.length - 1 || !e.i) return;
        const y = first.get(next[e.t]) ?? -1;
        if (y > x && events[y].b - e.a < STAY && e.opts.some((o) => events[y].opts.some((p) => p.k === o.k))) {
          e.then = y;
          events[y].was = x;
        }
      });
    }
    // A train that stands while another comes and goes, or runs through, makes way: the main line belongs to the one that does not wait.
    const times = (e: Event) => trains[e.t].calls[e.i];
    events.forEach((p, x) => {
      const a = times(p);
      if (!p.stop) return;
      for (let y = x + 1; y < events.length && events[y].a < p.b; y++) {
        const q = events[y],
          b = times(q);
        if (b.arr >= a.arr && b.dep <= a.dep && b.dep - b.arr < a.dep - a.arr) {
          p.w = Math.min(p.w, 0.5);
          p.aim = p.aside ?? p.aim;
          if (q.stop) q.w = Math.max(q.w, 2);
        }
      }
    });
    let beam: State[] = [{ free: new Array(n).fill(-1e9), cost: 0, from: null, pick: -1, held: [] }];
    for (const [x, e] of events.entries()) {
      const more: State[] = [];
      for (const s of beam) {
        if (!e.opts.length) {
          more.push({ free: s.free, cost: s.cost, from: s, pick: -1, held: s.held });
          continue;
        }
        const stood = e.was < 0 ? undefined : s.held.find(([w]) => w === e.was);
        if (stood) {
          more.push({ free: s.free, cost: s.cost, from: s, pick: stood[1], held: s.held.filter((h) => h !== stood) });
          continue;
        }
        for (const { k, c } of e.opts) {
          let busy = s.free[k];
          for (const q of twin[k]) busy = Math.max(busy, s.free[q]);
          const over = busy - e.a,
            cost =
              s.cost +
              (c >= BARE ? BARE + (c - BARE) * e.w : c * e.w) +
              (over > 0 ? 40000 + over * 20 : over > -60 ? (over + 60) * 3 : 0) +
              (e.hint && !e.hint.tracks.includes(k) ? e.hint.weight : 0) +
              (e.aim?.[k] ?? 0),
            free = s.free.slice();
          free[k] = Math.max(free[k], e.b);
          more.push({ free, cost: cost + (e.then < 0 ? 0 : AWAY), from: s, pick: k, held: s.held }); // the cars are taken away and come back on whatever track is free then
          const go = e.then < 0 ? undefined : events[e.then],
            on = go?.opts.find((o) => o.k === k);
          if (!go || !on) continue;
          const stay = s.free.slice();
          stay[k] = Math.max(stay[k], go.b);
          more.push({
            free: stay,
            cost:
              cost + on.c * go.w + (go.aim?.[k] ?? 0) + (go.hint && !go.hint.tracks.includes(k) ? go.hint.weight : 0),
            from: s,
            pick: k,
            held: [...s.held, [x, k]],
          });
        }
      }
      more.sort((p, q) => p.cost - q.cost);
      const seen = new Set<string>();
      beam = [];
      for (const s of more) {
        const sig = `${s.free.map((f) => (f > e.a - 60 ? Math.round(f) : 0)).join()}/${s.held.join()}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        beam.push(s);
        if (beam.length >= BEAM) break;
      }
    }
    let s: State | null = beam[0];
    for (let i = events.length - 1; i >= 0 && s; i--) {
      const e = events[i];
      out[e.t].k[e.i] = s.pick;
      if (e.hint && e.hint.tracks.includes(s.pick)) out[e.t].src[e.i] = e.hint.src;
      s = s.from;
    }
  }
  return out;
}
/** Tracks of one train as a short text for the timetable file, one letter for each call. */
export const tracksText = (k: ArrayLike<number>) => Array.from(k, (x) => String.fromCharCode(49 + x)).join('');
export const tracksFrom = (s: string): Assigned => {
  const k = new Int8Array(s.length);
  for (let i = 0; i < s.length; i++) k[i] = s.charCodeAt(i) - 49;
  return { k, src: new Array<Source>(s.length).fill('estimate') };
};
/** Platform labels of a track: numbers known from OSM or corrections, or null when unknown. */
export const platformOf = (t: YardTrack | undefined): string | null => {
  const r = t?.slice(1).filter((x) => x !== '*' && x !== '?');
  return r?.length ? [...new Set(r)].sort().join('・') : null;
};
