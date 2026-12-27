// Geographic position of a train on the national network (macro view).
import type { Net, Train, Where } from '../../../shared/model/engine.ts';
type P = [number, number];
const cums = new WeakMap<P[], number[]>();
const K = Math.cos((23.7 * Math.PI) / 180);
const lengths = (p: P[]): number[] => {
  let c = cums.get(p);
  if (!c) {
    c = [0];
    for (let i = 1; i < p.length; i++)
      c.push(c[i - 1] + Math.hypot((p[i][0] - p[i - 1][0]) * K, p[i][1] - p[i - 1][1]));
    cums.set(p, c);
  }
  return c;
};
export function along(p: P[], f: number): { p: P; q: P } {
  const c = lengths(p),
    d = f * c.at(-1)!;
  let i = 1;
  while (i < c.length - 1 && c[i] < d) i++;
  const t = Math.max(0, Math.min(1, (d - c[i - 1]) / (c[i] - c[i - 1] || 1))),
    a = p[i - 1],
    b = p[i];
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q: [b[0] - a[0], b[1] - a[1]] };
}
/** The piece of a line between two fractions of its length. */
export function cutLine(p: P[], f: number, g: number): P[] {
  if (f <= 0 && g >= 1) return p;
  const c = lengths(p),
    all = c.at(-1)!;
  return [along(p, f).p, ...p.filter((_, i) => c[i] > f * all && c[i] < g * all), along(p, g).p];
}
/** Nearest point on a line: how far along it (0 to 1) and how far away, in metres. */
export function nearestOn(p: P[], to: P): { f: number; m: number; p: P } {
  const c = lengths(p);
  let best = { f: 0, m: Infinity, p: p[0] };
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i],
      dx = (b[0] - a[0]) * K,
      dy = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((to[0] - a[0]) * K * dx + (to[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))),
      q: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      m = Math.hypot((q[0] - to[0]) * K, q[1] - to[1]) * 110800;
    if (m < best.m) best = { f: (c[i - 1] + (c[i] - c[i - 1]) * t) / c.at(-1)!, m, p: q };
  }
  return best;
}
/** Position plus the direction of travel as a lon/lat vector. */
export function place(net: Net, tr: Train, w: Where): { p: P; q: P } {
  let i = w.kind === 'run' ? w.from : w.at,
    f = w.kind === 'run' ? w.frac : 0;
  if (i >= tr.calls.length - 1) {
    i = tr.calls.length - 2;
    f = 1;
  }
  const { s, rev } = net.section.get(`${tr.calls[i].c}>${tr.calls[i + 1].c}`)!,
    r = along(s.p, rev ? 1 - f : f);
  return rev ? { p: r.p, q: [-r.q[0], -r.q[1]] } : r;
}
