// How far the outer rail lies higher in curves (超高). Where it does is known from the shape of the tracks; how much is an estimate after the rule for 1067 mm lines, C = 8.4 V² / R
// for a train whose weight presses square to the track, of which about two thirds is laid because trains run at different speeds; TRA lays 105 mm at most.
// Tracks lie level through switches, along platforms and over level crossings, and between those and a curve the rail rises evenly.
import * as G from './track-graph.ts';

/** Millimetres: the most that is laid; what is too little to draw. Metres of track over which it rises by 1 mm. */
const MOST = 105,
  LEAST = 8,
  RISE = 0.6;
/** Speeds on running lines and on the branches in the hills, km/h; in a curve √R times this at most. */
const FAST = 110,
  SLOW = 45,
  CURVE = 4.1,
  STEP = 5;

/** For every running line with a curve: places along the track, 0.1 m, and how much higher its left rail is there, mm (below 0: the right one). `level` gives the stretches that must lie level. */
export function cants(level: Map<number, [number, number][]>): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const e of G.edges) {
    if (e.cls !== 'm' || e.len < 60) continue;
    const n = Math.ceil(e.len / STEP),
      d = e.len / n,
      at = (s: number) => G.pointAt(e, Math.max(0, Math.min(e.len, s))).p,
      bend: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = Math.max(14, Math.min(e.len - 14, i * d)),
        a = at(s - 14),
        b = at(s),
        c = at(s + 14),
        x = b[0] - a[0],
        y = b[1] - a[1],
        u = c[0] - b[0],
        v = c[1] - b[1];
      bend.push(Math.atan2(x * v - y * u, x * u + y * v) / 14);
    }
    const smooth = bend.map((_, i) => {
      let t = 0,
        w = 0;
      for (let k = -4; k <= 4; k++)
        if (bend[i + k] !== undefined) {
          t += bend[i + k];
          w++;
        }
      return t / w;
    });
    const want = smooth.map((k) => {
      const R = 1 / Math.max(1e-6, Math.abs(k)),
        V = Math.min(e.wire ? FAST : SLOW, CURVE * Math.sqrt(R));
      return R > 4000 ? 0 : -Math.sign(k) * Math.min(MOST, (0.65 * 8.4 * V * V) / R);
    }); // in a left turn the right rail is higher
    const flat = [[-1, 16], [e.len - 16, e.len + 1], ...(level.get(e.id) ?? [])];
    for (let i = 0, last = -1; i <= n; i++) {
      if (!want[i]) continue;
      if (last >= 0 && want[i] * want[last] < 0) flat.push([((i + last) / 2) * d, ((i + last) / 2) * d]);
      last = i;
    } // level for a moment between a left turn and a right one
    const free = want.map((_, i) => Math.min(...flat.map(([a, b]) => Math.max(0, a - i * d, i * d - b))) / RISE);
    const side = (k: 1 | -1) => {
        const c = want.map((v, i) => Math.min(Math.max(0, v * k), free[i]));
        for (let i = 1; i <= n; i++) c[i] = Math.min(c[i], c[i - 1] + d / RISE);
        for (let i = n - 1; i >= 0; i--) c[i] = Math.min(c[i], c[i + 1] + d / RISE);
        return c;
      },
      l = side(1),
      r = side(-1),
      mm = l.map((v, i) => v - r[i]);
    if (!mm.some((v) => Math.abs(v) >= LEAST)) continue;
    const keep = new Set([0, n]),
      split = (a: number, b: number) => {
        let far = 2.5,
          k = -1;
        for (let i = a + 1; i < b; i++) {
          const o = Math.abs(mm[i] - mm[a] - ((mm[b] - mm[a]) * (i - a)) / (b - a));
          if (o > far) {
            far = o;
            k = i;
          }
        }
        if (k < 0) return;
        keep.add(k);
        split(a, k);
        split(k, b);
      };
    split(0, n);
    out.set(
      e.id,
      [...keep].sort((a, b) => a - b).flatMap((i) => [Math.round(i * d * 10), Math.round(mm[i])]),
    );
  }
  return out;
}
