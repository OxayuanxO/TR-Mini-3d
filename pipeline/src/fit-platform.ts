// Lays a platform against its tracks. OpenStreetMap outlines are traced by hand, separately from the rails, and end up anywhere from
// three metres over the rails to six metres away from them. The rails stay; the edges are moved to the normal distance along their whole length.
import * as G from './track-graph.ts';
type V = G.V;

/** From the middle of the track to the platform edge, in metres: a car is at most 2.9 m wide. */
export const GAP = 1.65;
const STEP = 3,
  REACH = 4.6,
  THIN = 0.8,
  SIDE = 2.5,
  FLOOR = 3,
  SLOPE = 0.2,
  TURN = 0.085;
/** A point on a track found beside a platform, and the direction from the platform to it. */
export interface Seed {
  p: V;
  to: V;
}
export interface Fit {
  pts: V[];
  /** Largest move of an edge and length lost, in metres. */ moved: number;
  lost: number;
}

export function fitPlatform(rings: V[][], c: V, u: V, len: number, z: number, found: Seed[]): Fit | null {
  const n: V = [-u[1], u[0]],
    seeds = found.map(({ p, to }) => ({
      a: (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1],
      y: (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1],
      side: to[0] * n[0] + to[1] * n[1] > 0 ? 1 : (-1 as 1 | -1),
    })),
    K = Math.max(2, Math.round((len - 1) / STEP)),
    al = (k: number) => -len / 2 + 0.5 + ((len - 1) * k) / K,
    put = (a: number, y: number): V => [c[0] + u[0] * a + n[0] * y, c[1] + u[1] * a + n[1] * y];
  // the outline as drawn: lowest and highest point across, at every step
  const lo: number[] = [],
    hi: number[] = [];
  for (let k = 0; k <= K; k++) {
    const ys: number[] = [],
      A = al(k);
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const p = ring[i - 1],
          q = ring[i],
          da = (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] - A,
          db = (q[0] - c[0]) * u[0] + (q[1] - c[1]) * u[1] - A;
        if (da <= 0 === db <= 0) continue;
        const w = G.lerp(p, q, da / (da - db));
        ys.push((w[0] - c[0]) * n[0] + (w[1] - c[1]) * n[1]);
      }
    lo.push(ys.length ? Math.min(...ys) : NaN);
    hi.push(ys.length ? Math.max(...ys) : NaN);
  }
  // ends cut off at an angle: carry the edges on to the end
  const far = Math.min(Math.round(12 / STEP), Math.floor(K / 3)),
    run = Math.min(Math.round(27 / STEP), Math.floor(K / 3));
  if (far && run)
    for (const [k0, d] of [
      [far, -1],
      [K - far, 1],
    ] as const)
      for (let j = 1; j <= far; j++) {
        const k = k0 + d * j,
          on = (l: number[]) => l[k0] + ((l[k0] - l[k0 - d * run]) / run) * j;
        hi[k] = Number.isNaN(hi[k]) ? on(hi) : Math.max(hi[k], on(hi));
        lo[k] = Number.isNaN(lo[k]) ? on(lo) : Math.min(lo[k], on(lo));
      }
  if ([...lo, ...hi].some(Number.isNaN)) return null;
  const rails = lo.map((_, k) =>
    G.crossSection(put(al(k), 0), u, 40)
      .filter((h) => Math.abs(G.heightAt(G.edges[h.e], h.s) - z) < FLOOR)
      .map((h) => {
        const d = G.pointAt(G.edges[h.e], h.s).d;
        return { y: h.y, g: GAP / Math.max(0.5, Math.abs(d[0] * u[0] + d[1] * u[1])) };
      }),
  );
  // a track that ends beside the platform keeps its room for one step more: the platform only grows wider past its end
  const ended = rails.map((r, k) =>
    [rails[k - 1], rails[k + 1]].flatMap((o) => (o ?? []).filter((x) => !r.some((y) => Math.abs(y.y - x.y) < 1.5))),
  );
  ended.forEach((o, k) => rails[k].push(...o));
  const served = (s: 1 | -1) => seeds.some((q) => q.side === s),
    both = served(1) && served(-1);
  const drawn = (k: number, s: 1 | -1) => (s === 1 ? hi[k] : -lo[k]); // edges count outwards on both sides from here on
  const room = (k: number, m: number, s: 1 | -1) =>
    Math.min(...rails[k].filter((r) => s * (r.y - m) > 0).map((r) => s * r.y - r.g), Infinity);
  const first = seeds[0],
    k0 = Math.max(0, Math.min(K, Math.round(((first.a + len / 2 - 0.5) / (len - 1)) * K)));
  const reach = (s: 1 | -1) =>
    Math.max(
      REACH,
      ...seeds
        .filter((q) => q.side === s)
        .map((q) => {
          const k = Math.max(0, Math.min(K, Math.round(((q.a + len / 2 - 0.5) / (len - 1)) * K)));
          return s * q.y - GAP - drawn(k, s) + 1.5;
        }),
    );
  const far1 = reach(1),
    far2 = reach(-1),
    out: ([number, number] | null)[] = lo.map(() => null);
  /** Both edges at step k around middle m, and how far each was moved outwards: an edge stays with its track, but not where that turns away at a switch or ends. */
  const lay = (
    k: number,
    m: number,
    was: [number, number] | null,
  ): { r: [number, number]; by: [number, number] } | null => {
    const e = ([1, -1] as const).map((s, i) => {
      const t = room(k, m, s),
        d = drawn(k, s),
        by = t - d,
        on = served(s) && by <= (s === 1 ? far1 : far2) && (!was || by - was[i] <= TURN * STEP);
      return { t, d, on, by: on ? by : was && served(s) ? Math.min(was[i], by) : Math.min(0, by), side: served(s) };
    });
    const r = e.map((x, i): number => {
      const o = e[1 - i];
      return x.side ? x.d + x.by : Math.min(x.t, x.d - (both ? 0 : o.by));
    }) as [number, number]; // one edge on a track: the other side keeps its width
    e.forEach((x, i) => {
      if (!x.side && r[0] + r[1] < SIDE) r[i] = Math.min(x.t, SIDE - r[1 - i]);
    });
    return r[0] + r[1] < THIN ? null : { r, by: [e[0].by, e[1].by] };
  };
  for (const d of [1, -1]) {
    let m = (lo[k0] + hi[k0]) / 2,
      was: [number, number] | null = null;
    for (let k = k0; k >= 0 && k <= K; k += d) {
      if (k !== k0) {
        m += (lo[k] + hi[k] - lo[k - d] - hi[k - d]) / 2;
        // a corner in the outline is not a turn of the track: the edge stays where it is
        const [a, b] = [drawn(k, 1) - drawn(k - d, 1), drawn(k, -1) - drawn(k - d, -1)];
        if (was && Math.abs(a + b) > 0.6) {
          const i = Math.abs(a) > Math.abs(b) ? 0 : 1;
          was = [...was];
          was[i] -= a + b;
          m -= ((a + b) / 2) * (i ? -1 : 1);
        }
      }
      const l = lay(k, m, was);
      if (!l) break;
      out[k] = l.r;
      was = l.by;
      m = (l.r[0] - l.r[1]) / 2;
    }
  }
  const ks = out.flatMap((r, k) => (r ? [k] : []));
  if (ks.length < 3) return null;
  // edges move gently: a step is spread over some metres, always away from the rails. Measured against the curve of the platform.
  const mid = (k: number) => (out[k]![0] - out[k]![1]) / 2,
    a0 = al(ks[0]),
    a1 = al(ks.at(-1)!),
    am = al(ks[ks.length >> 1]),
    [y0, ym, y1] = [mid(ks[0]), mid(ks[ks.length >> 1]), mid(ks.at(-1)!)];
  const bow = (k: number) => {
    const a = al(k);
    return (
      (y0 * (a - am) * (a - a1)) / ((a0 - am) * (a0 - a1)) +
      (ym * (a - a0) * (a - a1)) / ((am - a0) * (am - a1)) +
      (y1 * (a - a0) * (a - am)) / ((a1 - a0) * (a1 - am))
    );
  };
  ([1, -1] as const).forEach((s, i) => {
    for (const l of [ks, [...ks].reverse()])
      for (let j = 1; j < l.length; j++) {
        const k = l[j],
          p = l[j - 1];
        out[k]![i] = Math.min(out[k]![i], out[p]![i] - s * bow(p) + SLOPE * STEP + s * bow(k));
      }
  });
  const good = ks.filter((k) => out[k]![0] + out[k]![1] >= THIN * 0.8);
  if (good.length < 3) return null;
  let moved = 0;
  for (const k of good) moved = Math.max(moved, Math.abs(out[k]![0] - hi[k]), Math.abs(out[k]![1] + lo[k]));
  const left = good.map((k) => put(al(k), out[k]![0])),
    right = good.map((k) => put(al(k), -out[k]![1])).reverse(),
    pts = [...thin(left), ...thin(right)];
  return { pts: [...pts, pts[0]], moved, lost: len - (al(good.at(-1)!) - al(good[0]) + 1) };
}
/** Drops points that lie within 3 cm of the line through their neighbours. */
function thin(p: V[]): V[] {
  const keep = new Set([0, p.length - 1]),
    stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!,
      l = G.dist(p[i], p[j]) || 1;
    let m = 0.03,
      at = -1;
    for (let q = i + 1; q < j; q++) {
      const d = Math.abs((p[q][0] - p[i][0]) * (p[j][1] - p[i][1]) - (p[q][1] - p[i][1]) * (p[j][0] - p[i][0])) / l;
      if (d > m) {
        m = d;
        at = q;
      }
    }
    if (at > 0) {
      keep.add(at);
      stack.push([i, at], [at, j]);
    }
  }
  return p.filter((_, i) => keep.has(i));
}
