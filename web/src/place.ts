// Geographic position of a train on the national network (macro view).
import type { Net, Train, Where } from '../../shared/engine.ts';
type P = [number, number];
const cums = new WeakMap<P[], number[]>();
const K = Math.cos(23.7 * Math.PI / 180);
function along(p: P[], f: number): { p: P; q: P } {
  let c = cums.get(p);
  if (!c) { c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot((p[i][0] - p[i - 1][0]) * K, p[i][1] - p[i - 1][1])); cums.set(p, c); }
  const d = f * c.at(-1)!;
  let i = 1;
  while (i < c.length - 1 && c[i] < d) i++;
  const t = Math.max(0, Math.min(1, (d - c[i - 1]) / (c[i] - c[i - 1] || 1))), a = p[i - 1], b = p[i];
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q: [b[0] - a[0], b[1] - a[1]] };
}
/** Position plus the direction of travel as a lon/lat vector. */
export function place(net: Net, tr: Train, w: Where): { p: P; q: P } {
  let i = w.kind === 'run' ? w.from : w.at, f = w.kind === 'run' ? w.frac : 0;
  if (i >= tr.calls.length - 1) { i = tr.calls.length - 2; f = 1; }
  const { s, rev } = net.section.get(`${tr.calls[i].c}>${tr.calls[i + 1].c}`)!, r = along(s.p, rev ? 1 - f : f);
  return rev ? { p: r.p, q: [-r.q[0], -r.q[1]] } : r;
}
