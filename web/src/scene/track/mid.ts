// Middles of tracks in metres around a station, with the curves of the turnouts in them, and what lies beside a track.
import { at, type Origin, type Zone } from '../zone.ts';
import { bend, type Turnout } from './turnout.ts';
import { cantAt, tip } from '../../../../shared/cant.ts';

export type P3 = [number, number, number];
/** A place on the middle of a track: `n` points to its left. */
export interface Mid {
  s: number;
  p: P3;
  n: [number, number];
  /** How much higher the left rail is, metres. */ c?: number;
}
const between = (a: Mid, b: Mid, s: number): Mid => {
  const t = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s),
    nx = a.n[0] + (b.n[0] - a.n[0]) * t,
    ny = a.n[1] + (b.n[1] - a.n[1]) * t,
    l = Math.hypot(nx, ny) || 1;
  return {
    s,
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t],
    n: [nx / l, ny / l],
    c: (a.c ?? 0) + ((b.c ?? 0) - (a.c ?? 0)) * t,
  };
};
export const on = (m: Mid[], s: number): Mid => {
  let lo = 1,
    hi = m.length - 1;
  while (lo < hi) {
    const k = (lo + hi) >> 1;
    if (m[k].s < s) lo = k + 1;
    else hi = k;
  }
  return between(m[lo - 1], m[lo], s);
};
/** The places from `from` to `to`, both included. */
export const part = (m: Mid[], from: number, to: number): Mid[] =>
  to - from < 0.02 ? [] : [on(m, from), ...m.filter((q) => q.s > from + 0.02 && q.s < to - 0.02), on(m, to)];
export const flip = (q: Mid): Mid => ({ s: q.s, p: q.p, n: [-q.n[0], -q.n[1]], c: -(q.c ?? 0) });
export const off = (q: Mid, y: number, up = 0): P3 => [q.p[0] + q.n[0] * y, q.p[1] + q.n[1] * y, q.p[2] + up];
/** The same on a track that lies higher on the outside of a curve. */
export const laid = (q: Mid, y: number, up = 0): P3 => off(q, y, up + (q.c ? tip(q.c, y) : 0));

/** Where the drawn line has a corner, the rails stay square to each side of it up to a metre before, so that they keep their gauge. */
const kinks = (m: Mid[]): Mid[] => {
  const side = m.slice(1).map((q, i): [number, number] => {
    const a = m[i].p,
      d = Math.hypot(q.p[0] - a[0], q.p[1] - a[1]) || 1;
    return [-(q.p[1] - a[1]) / d, (q.p[0] - a[0]) / d];
  });
  return m.flatMap((q, i) => {
    const a = side[i - 1],
      b = side[i];
    if (!a || !b || a[0] * b[0] + a[1] * b[1] > 0.9976) return [q];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1,
      near = (o: Mid, n: [number, number]): Mid[] => {
        const d = Math.abs(o.s - q.s),
          k = 1 / d;
        return d < 2.1
          ? []
          : [
              {
                s: q.s + (o.s - q.s) * k,
                p: [q.p[0] + (o.p[0] - q.p[0]) * k, q.p[1] + (o.p[1] - q.p[1]) * k, q.p[2] + (o.p[2] - q.p[2]) * k],
                n,
                c: q.c,
              },
            ];
      };
    return [
      ...near(m[i - 1], a),
      { ...q, n: [(a[0] + b[0]) / l, (a[1] + b[1]) / l] as [number, number] },
      ...near(m[i + 1], b),
    ];
  });
};

const cell = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
export class Mids {
  private done = new Map<number, Mid[]>();
  /** By square of the ground: the pieces of track in it, track times 4096 plus the number of the piece. */ private cells: Map<
    number,
    number[]
  > | null = null;
  private o: Origin;
  private z: Zone;
  /** By track: how much of its start and end belongs to a turnout. */ cuts = new Map<number, [number, number]>();
  constructor(z: Zone, o: Origin) {
    this.z = z;
    this.o = o;
  }
  of(id: number): Mid[] {
    const hit = this.done.get(id);
    if (hit) return hit;
    const l = this.z.edges.get(id)!,
      first = this.z.curve(id * 2),
      last = this.z.curve(id * 2 + 1),
      bank = this.z.f.edges[id].i,
      s = new Set<number>(l.cum);
    if (bank) for (let i = 0; i < bank.length; i += 2) s.add(Math.min(l.len, bank[i] / 10));
    for (const [c, end] of [
      [first, 0],
      [last, l.len],
    ] as const)
      if (c) for (let d = 0; d <= c.reach; d += c.reach / 8) s.add(end ? end - d : d);
    const q = [...s]
        .filter((x) => x >= 0 && x <= l.len)
        .sort((a, b) => a - b)
        .filter((x, i, a) => !i || x - a[i - 1] > 0.01),
      out: Mid[] = q.map((x) => ({ s: x, p: this.o.local(at(l, x, [0, 0, 0])), n: [0, 1], c: cantAt(bank, x) }));
    const turn = () =>
      out.forEach((m, i) => {
        const a = out[Math.max(0, i - 1)].p,
          b = out[Math.min(out.length - 1, i + 1)].p,
          d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        m.n = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
      });
    turn();
    if (first || last) {
      const moved = out.map(
        (m) => (first ? bend(first.turn, first.reach, m.s) : 0) - (last ? bend(last.turn, last.reach, l.len - m.s) : 0),
      );
      out.forEach((m, i) => {
        m.p = off(m, moved[i]);
      });
      turn();
    }
    const all = kinks(out);
    this.done.set(id, all);
    return all;
  }
  /** The way through a turnout: `s` metres past the point where its tracks part, from `-reach` on the stem to the end of the leg. */
  leg(t: Turnout, k: number, s: number): Mid {
    const id = (st: number) => st >> 1,
      L = (st: number) => this.z.edges.get(id(st))!.len;
    if (s >= 0) {
      const st = t.legs[k].state,
        m = on(this.of(id(st)), st & 1 ? L(st) - s : s);
      return st & 1 ? flip(m) : m;
    }
    const st = t.stem,
      m = on(this.of(id(st)), st & 1 ? L(st) + s : -s),
      q = st & 1 ? m : flip(m),
      lean = (t.legs[k].turn * (t.reach + s)) / (2 * t.reach),
      l = Math.hypot(1, lean),
      [x, y] = q.n;
    return { s: q.s, p: off(q, bend(t.legs[k].turn, t.reach, s)), n: [(x - y * lean) / l, (y + x * lean) / l] }; // square to the curve, not to the stem
  }
  /** How far gravel lies to the left and right of a track: halfway to the next one at the same height, or a little past the sleepers. */
  gravel(q: Mid, id: number): [number, number] {
    const near = this.beside(q, 9.2, id),
      half = (k: 1 | -1) => {
        const n = near.find((x) => x.y * k > 0.02);
        return n && Math.abs(n.z - q.p[2]) < 0.25 && this.z.f.edges[n.id].t !== 't'
          ? { y: Math.max(0, (n.y * k) / 2), join: true }
          : { y: 2.1, join: false };
      },
      l = half(1),
      r = half(-1);
    return [l.join ? l.y : -l.y, r.join ? r.y : -r.y];
  }
  /** Places along a track with the gravel beside them, closer together where another track comes near: what lies between two tracks changes quickly there. */
  bed(id: number, at: number[]): { row: Mid[]; side: [number, number][] } {
    const m = this.of(id),
      row: Mid[] = [],
      side: [number, number][] = [],
      put = (s: number) => {
        const q = on(m, s),
          g = this.gravel(q, id);
        row.push(q);
        side.push(g);
        return g;
      },
      near = (g: [number, number]) => g.some((v) => v >= 0 && v < 1.6);
    let was: [number, number] | null = null;
    for (let i = 0; i < at.length; i++) {
      const q = on(m, at[i]),
        g = this.gravel(q, id);
      if (was && (near(was) || near(g))) {
        const n = Math.ceil((at[i] - at[i - 1]) / 0.8);
        for (let k = 1; k < n; k++) put(at[i - 1] + ((at[i] - at[i - 1]) * k) / n);
      }
      row.push(q);
      side.push(g);
      was = g;
    }
    return { row, side };
  }
  /** Tracks that cross the line to the left and right of a place, nearest first; `y` is metres to its left. */
  beside(q: Mid, range: number, self = -1): { id: number; y: number; z: number; s: number }[] {
    const C = 25;
    if (!this.cells) {
      this.cells = new Map();
      for (const id of this.z.edges.keys()) {
        const m = this.of(id);
        for (let i = 1; i < m.length; i++) {
          const a = m[i - 1].p,
            b = m[i].p,
            n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12) || 1,
            what = id * 4096 + i;
          for (let k = 0; k <= n; k++) {
            const key = cell(
                Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / C),
                Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / C),
              ),
              l = this.cells.get(key);
            if (!l) this.cells.set(key, [what]);
            else if (!l.includes(what)) l.push(what);
          }
        }
      }
    }
    const out: { id: number; y: number; z: number; s: number }[] = [],
      done = new Set<number>(),
      r = Math.ceil(range / C),
      cx = Math.floor(q.p[0] / C),
      cy = Math.floor(q.p[1] / C),
      ux = q.n[1],
      uy = -q.n[0];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++)
        for (const what of this.cells.get(cell(cx + i, cy + j)) ?? []) {
          const k = what % 4096,
            id = (what - k) / 4096;
          if (id === self || done.has(what)) continue;
          done.add(what);
          const m = this.of(id),
            a = m[k - 1],
            b = m[k],
            da = (a.p[0] - q.p[0]) * ux + (a.p[1] - q.p[1]) * uy,
            db = (b.p[0] - q.p[0]) * ux + (b.p[1] - q.p[1]) * uy;
          if (da <= 0 === db <= 0) continue;
          const t = da / (da - db),
            x = a.p[0] + (b.p[0] - a.p[0]) * t - q.p[0],
            y = a.p[1] + (b.p[1] - a.p[1]) * t - q.p[1],
            v = x * q.n[0] + y * q.n[1];
          if (Math.abs(v) <= range) out.push({ id, y: v, z: a.p[2] + (b.p[2] - a.p[2]) * t, s: a.s + (b.s - a.s) * t });
        }
    return out.sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
  }
  /** Forgets what can be worked out again in a moment, for a station nobody is near. */
  rest() {
    this.cells = null;
  }
}
