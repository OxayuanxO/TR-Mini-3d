// Rails that cross the rails of another track: at plain crossings, in the middle of a scissors crossover, and behind switches that follow each other so
// closely that the frog of one lies in the tracks of the next. A rail makes room there for the flanges of the other track; the end of it is bent aside as
// a wing rail, and a check rail holds the wheels on the other side. Turnouts that have room for it make their own frog (rails.ts).
import { GAUGE } from './turnout.ts';
import { off, on, type Mid, type P3 } from './mid.ts';
import type { Rail, Spot } from './rails.ts';

const H = GAUGE / 2,
  HEAD = 0.065,
  WING = 0.046,
  CHECK = 0.041;
/** Another track beside a rail: the part of its middle that is near. */
export interface Other {
  id: number;
  line: Mid[];
}
interface Hit {
  o: Other;
  /** Which rail of the other track, 1 = its left one. */ e: 1 | -1;
  /** Metres along the other track. */ s: number;
  /** Way from the middle of the other track to that side. */ u: number;
}

/** Where a place lies beside a line: metres along it and to its left; null beyond its ends. */
export function beside(l: Mid[], p: P3): { s: number; y: number; n: [number, number]; z: number } | null {
  let best = Infinity,
    out: { s: number; y: number; n: [number, number]; z: number } | null = null;
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1],
      b = l[i],
      x = b.p[0] - a.p[0],
      y = b.p[1] - a.p[1],
      m = Math.hypot(x, y);
    if (m < 1e-6) continue;
    const t = ((p[0] - a.p[0]) * x + (p[1] - a.p[1]) * y) / m,
      d = ((p[1] - a.p[1]) * x - (p[0] - a.p[0]) * y) / m;
    if (t < (i === 1 ? -0.02 : -0.3) || t > m + (i === l.length - 1 ? 0.02 : 0.3)) continue;
    const far = Math.abs(d) + Math.max(0, -t, t - m);
    if (far < best) {
      best = far;
      const k = Math.max(0, Math.min(1, t / m));
      out = { s: a.s + (b.s - a.s) * k, y: d, n: [-y / m, x / m], z: a.p[2] + (b.p[2] - a.p[2]) * k };
    }
  }
  return out;
}
const mix = (a: Spot, b: Spot, t: number): Spot => {
  const v = (x: number, y: number) => x + (y - x) * t,
    d: [number, number] = [v(a.d[0], b.d[0]), v(a.d[1], b.d[1])],
    l = Math.hypot(...d) || 1;
  return {
    p: [v(a.p[0], b.p[0]), v(a.p[1], b.p[1]), v(a.p[2], b.p[2])],
    d: [d[0] / l, d[1] / l],
    w: v(a.w, b.w),
    low: v(a.low ?? 0, b.low ?? 0),
  };
};
/** Whether the head of a rail lies in the way of the flanges of other tracks. `w` is how wide it may be to stay clear. */
function test(q: Spot, others: Other[]): { cut: Hit | null; w: number } {
  let w = q.w,
    cut: Hit | null = null;
  for (const o of others) {
    const r = beside(o.line, q.p);
    if (!r || Math.abs(r.y) > H + 0.2 || Math.abs(r.z - q.p[2]) > 0.4) continue;
    const c = q.d[0] * r.n[0] + q.d[1] * r.n[1];
    for (const e of [1, -1] as const) {
      const u = r.y * e,
        v = u + c * e * q.w,
        lo = Math.min(u, v),
        hi = Math.max(u, v);
      if (hi <= H - WING + 1e-4 || lo >= H - 1e-4) continue;
      if (u >= H - 1e-4 && v < H) {
        w = Math.min(w, Math.max(0.006, (u - H) / 2 + 0.003));
        continue;
      }
      cut = { o, e, s: r.s, u };
    }
  }
  return { cut, w };
}
/** Is any of the rails between these two places near enough to the rails of another track to look closer? */
const close = (a: Spot, b: Spot, others: Other[]) =>
  others.some((o) => {
    const x = beside(o.line, a.p),
      y = beside(o.line, b.p);
    if (!x && !y) return Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > 1 && !!beside(o.line, mix(a, b, 0.5).p);
    if (!x || !y) return true;
    return ([H, -H] as const).some((h) => Math.min(x.y, y.y) < h + 0.13 && Math.max(x.y, y.y) > h - 0.18);
  });

interface End {
  at: Spot;
  /** Way the rail would go on. */ way: [number, number];
  hit: Hit;
}
/** The rail without what lies in the way of others, and the ends that this leaves. */
export function clear(r: Rail, others: Other[], least = 0.1): { rails: Rail[]; ends: End[] } {
  if (!others.length || r.spots.length < 2) return { rails: [r], ends: [] };
  const rails: Rail[] = [],
    ends: End[] = [];
  let now: Spot[] = [],
    cut: Hit | null = null,
    was: Spot | null = null,
    any = false;
  const flush = () => {
    let l = 0;
    for (let i = 1; i < now.length; i++) l += Math.hypot(now[i].p[0] - now[i - 1].p[0], now[i].p[1] - now[i - 1].p[1]);
    if (l >= least) rails.push({ ...r, spots: now });
    now = [];
  };
  const step = (q: Spot) => {
    const t = test(q, others),
      way = (k: 1 | -1): [number, number] => {
        const d = was ? [q.p[0] - was.p[0], q.p[1] - was.p[1]] : [0, 0],
          l = Math.hypot(d[0], d[1]) || 1;
        return [(d[0] / l) * k, (d[1] / l) * k];
      };
    if (t.cut) {
      any = true;
      if (!cut && now.length) {
        ends.push({ at: now[now.length - 1], way: way(1), hit: t.cut });
        flush();
      }
      cut = t.cut;
    } else {
      const s = t.w < q.w ? { ...q, w: t.w } : q;
      if (s !== q) any = true;
      if (cut) {
        ends.push({ at: s, way: way(-1), hit: cut });
        cut = null;
      }
      now.push(s);
    }
    was = q;
  };
  step(r.spots[0]);
  for (let i = 1; i < r.spots.length; i++) {
    const a = r.spots[i - 1],
      b = r.spots[i];
    if (close(a, b, others)) {
      const n = Math.max(1, Math.ceil(Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) / 0.08));
      for (let k = 1; k < n; k++) step(mix(a, b, k / n));
    }
    step(b);
  }
  flush();
  return any ? { rails, ends } : { rails: [r], ends: [] };
}

/** What a rail needs where it is cut: a wing rail along the other track, and a check rail on its own. `own` is the middle of the track the rail belongs to. */
export function guards(end: End, own: Mid[], others: Other[]): Rail[] {
  const { hit, at: q, way } = end,
    l = hit.o.line,
    r = beside(l, q.p),
    m = beside(own, q.p);
  if (!r || !m || Math.abs(Math.abs(m.y) - H) > 0.03) return [];
  const e = hit.e,
    u = r.y * e;
  if (u > H - WING + 0.02) return []; // the end behind the frog: its point
  const tan: [number, number] = [r.n[1], -r.n[0]],
    k = way[0] * tan[0] + way[1] * tan[1] < 0 ? -1 : 1,
    sin = Math.max(0.02, Math.abs(way[0] * r.n[0] + way[1] * r.n[1])),
    side = m.y > 0 ? 1 : -1,
    inward = (q.d[0] * r.n[0] + q.d[1] * r.n[1]) * e < 0,
    out: Rail[] = [],
    run = (from: number, to: number) => {
      const n = Math.max(2, Math.ceil(Math.abs(to - from) / 0.25));
      return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
    },
    s0 = l[0].s,
    s1 = l[l.length - 1].s,
    t0 = own[0].s,
    t1 = own[own.length - 1].s;
  const mt: [number, number] = [m.n[1], -m.n[0]],
    j = way[0] * mt[0] + way[1] * mt[1] < 0 ? -1 : 1,
    gap = (H - u) / sin; // to where the running edges cross
  const check = (sd: number, a: number, b: number) => {
    const from = Math.max(t0, Math.min(t1, a)),
      to = Math.max(t0, Math.min(t1, b)),
      lo = Math.min(from, to),
      hi = Math.max(from, to);
    if (hi - lo < 0.5) return;
    const flare = Math.min(0.4, (hi - lo) / 4),
      open = (s: number) => CHECK + Math.max(0, lo + flare - s, s - hi + flare) * 0.13;
    out.push({
      run: false,
      spots: run(lo, hi).map((s) => {
        const x = on(own, s);
        return { p: off(x, (H - open(s)) * sd), d: [-x.n[0] * sd, -x.n[1] * sd] as [number, number], w: HEAD * 0.8 };
      }),
    });
  };
  if (inward) {
    const len = gap + Math.min(2.1, 0.25 / sin),
      a = r.s,
      b = Math.max(s0, Math.min(s1, r.s + k * len));
    if (Math.abs(b - a) > 0.15)
      out.push({
        run: false,
        spots: run(a, b).map((s) => {
          const x = on(l, s),
            far = Math.max(0, Math.abs(s - a) - len + 0.5) * 0.16;
          return { p: off(x, e * (H - WING - far)), d: [-x.n[0] * e, -x.n[1] * e] as [number, number], w: HEAD };
        }),
      });
    check(-side, m.s - j * Math.min(1.1, 0.12 / sin), m.s + j * (gap + Math.min(1.5, 0.15 / sin)));
  } else check(side, m.s - j * Math.min(0.9, 0.12 / sin), m.s + j * (gap + Math.min(0.9, 0.12 / sin)));
  return out.flatMap((x) => clear(x, others, 0.4).rails);
}
