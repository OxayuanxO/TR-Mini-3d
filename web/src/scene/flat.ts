// The 3D view of a line on which a station has been opened since its tracks were mapped (shared/grow.ts). There the tracks still run straight
// from one mapped station to the next, so a train goes over them as before and stands at the right spot of them for its stop at the new one.
import type { Call, Knotted, Leg, Train, Where } from '../../../shared/model/engine.ts';
import type { Active } from '../core/data.ts';

interface Flat {
  train: Train;
  /** Which calls of the full train these are. */ keep: number[];
  tracks: WeakMap<Int8Array, Int8Array>;
}
const memo = new WeakMap<Train, Flat | null>();

/** A leg made of several, with the stops in between as moments at which it stands. */
function join(legs: Leg[], from: number, to: number): Leg {
  const a = legs[0],
    b = legs.at(-1)!;
  if (legs.length === 1) return { ...a, from, to };
  const k: Knotted[] = [[a.t0, 0, 0, 0, 1]];
  for (const l of legs) {
    const off = l.m0 - a.m0;
    if (l !== a) k.push([l.t0, off, 0, 0, 1]);
    k.push(
      ...(l.k
        ? l.k.slice(1).map(([t, m, v, c, x]): Knotted => [t, m + off, v, c, x])
        : [[l.t1, l.m1 - a.m0, 0, l.v, l.a] as Knotted]),
    );
  }
  return { ...a, from, to, t1: b.t1, m1: b.m1, k };
}
function flat(t: Train, bare: (c: string) => boolean): Flat | null {
  const keep = t.calls.flatMap((c, i) => (bare(c.c) ? [] : [i]));
  if (keep.length === t.calls.length || keep.length < 2) return null;
  const calls: Call[] = keep.map((i) => t.calls[i]),
    at = new Map(keep.map((i, n) => [i, n])),
    legs: Leg[] = [];
  let open: Leg[] = [];
  for (const l of t.legs) {
    if (!open.length && !at.has(l.from)) continue;
    open.push(l);
    if (at.has(l.to)) {
      legs.push(join(open, at.get(open[0].from)!, at.get(l.to)!));
      open = [];
    }
  }
  return legs.length
    ? { train: { ...t, calls, legs, start: calls[0].arr, end: calls.at(-1)!.dep }, keep, tracks: new WeakMap() }
    : null;
}
const of = (t: Train, bare: (c: string) => boolean) => {
  let f = memo.get(t);
  if (f === undefined) memo.set(t, (f = flat(t, bare)));
  return f;
};

/** The same train as seen by the tracks: unchanged if it passes no such station, null while it is on a stretch without tracks at the end of the line. */
export function flatten(a: Active, bare: (c: string) => boolean): Active | null {
  const { train } = a.run,
    f = of(train, bare);
  if (!f) return train.calls.some((c) => bare(c.c)) ? null : a;
  const w = a.where,
    i = w.kind === 'stop' ? w.at : w.from,
    n = f.keep.indexOf(i),
    run = { ...a.run, train: f.train };
  if (w.kind === 'stop' && n >= 0) return { ...a, run, where: { kind: 'stop', at: n } };
  const m = train.calls[i].m + (w.kind === 'run' ? w.frac * (train.calls[i + 1].m - train.calls[i].m) : 0),
    from = f.keep.findLastIndex((k) => k <= i),
    x = f.train.calls[from],
    y = f.train.calls[from + 1];
  if (!x || !y) return null;
  const where: Where = {
    kind: 'run',
    from,
    frac: (m - x.m) / (y.m - x.m || 1),
    speed: w.kind === 'run' ? w.speed : 0,
    braking: w.kind === 'run' && w.braking,
  };
  return { ...a, run, where };
}
/** The tracks of its calls, to go with `flatten`. */
export function flatTracks(t: Train, k: Int8Array, bare: (c: string) => boolean): Int8Array {
  const f = of(t, bare);
  if (!f) return k;
  let out = f.tracks.get(k);
  if (!out) f.tracks.set(k, (out = Int8Array.from(f.keep, (i) => k[i])));
  return out;
}
