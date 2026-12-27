// How much floor everything on a platform takes. What is drawn elsewhere (stairs, lifts, legs of footbridges, masts of the overhead line; for the
// underground see low.ts) is listed here with its real size, so that name boards, benches and lamps can be put where nothing else stands.
import type { Row, StationFile } from '../zone.ts';

type V = [number, number];
/** A piece of floor: its middle, the way along it, and half its size along and across. */
export interface Box {
  c: V;
  u: V;
  x: number;
  y: number;
}
/** Do two pieces of floor come closer than `gap`? */
export function hit(a: Box, b: Box, gap = 0): boolean {
  const dx = b.c[0] - a.c[0],
    dy = b.c[1] - a.c[1],
    c = Math.abs(a.u[0] * b.u[0] + a.u[1] * b.u[1]),
    s = Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]);
  return (
    Math.abs(dx * a.u[0] + dy * a.u[1]) < a.x + b.x * c + b.y * s + gap &&
    Math.abs(-dx * a.u[1] + dy * a.u[0]) < a.y + b.x * s + b.y * c + gap &&
    Math.abs(dx * b.u[0] + dy * b.u[1]) < b.x + a.x * c + a.y * s + gap &&
    Math.abs(-dx * b.u[1] + dy * b.u[0]) < b.y + a.x * s + a.y * c + gap
  );
}
/** Floor of a footbridge above the rails. */
export const OVER = 7.5;
export const STAIR = 3,
  LIFT = 1.15;
const length = (p: V[]) => p.reduce((l, q, i) => (i ? l + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
/** Is a stair this long in plan believable from `foot` up to the bridge? */
export const climbs = (p: V[], foot: number) => (OVER - foot) / length(p) <= 0.95;
/** Where the legs of a footbridge stand: the middle of each pair, and the pair. */
export function legs(pts: V[], w: number): { p: V; pair: V[] }[] {
  const cum = [0];
  pts.forEach((q, i) => {
    if (i) cum.push(cum[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]));
  });
  const L = cum[cum.length - 1];
  if (L < 1) return [];
  const n = Math.max(2, Math.round(L / 14) + 1);
  return Array.from({ length: n }, (_, j) => {
    const x = (L * j) / (n - 1);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < x) i++;
    const t = (x - cum[i - 1]) / (cum[i] - cum[i - 1] || 1),
      p: V = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    const a = pts[Math.max(0, i - 1)],
      c = pts[Math.min(pts.length - 1, i + 1)],
      l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
      m: V = [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
    return { p, pair: [1, -1].map((s): V => [p[0] + m[0] * w * 0.4 * s, p[1] + m[1] * w * 0.4 * s]) };
  });
}
/** Everything on the ground or a viaduct that stands where a platform may be. `at` turns degrees into metres of this view. */
export function above(
  f: StationFile,
  scene: { bridges: { p: V[]; w: number }[]; stairs: { p: V[]; w: number }[]; lifts: V[] } | null,
  at: (p: V) => V,
): Box[] {
  const out: Box[] = [],
    post = (c: V, r: number) => out.push({ c, u: [1, 0], x: r, y: r });
  for (const b of scene?.bridges ?? []) for (const l of legs(b.p.map(at), b.w)) for (const c of l.pair) post(c, 0.22);
  for (const l of scene?.lifts ?? []) post(at(l), LIFT + 0.1);
  for (const s of scene?.stairs ?? []) {
    // the lower half: further up one can stand below it
    const p = s.p.map(at);
    if (!climbs(p, 0)) continue;
    let left = length(p) / 2;
    for (let i = 1; i < p.length && left > 0.05; i++) {
      const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]),
        k = Math.min(1, left / (d || 1)),
        u: V = [(p[i][0] - p[i - 1][0]) / (d || 1), (p[i][1] - p[i - 1][1]) / (d || 1)];
      out.push({
        c: [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k * 0.5, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k * 0.5],
        u,
        x: (d * k) / 2,
        y: Math.min(s.w, STAIR) / 2 + 0.08,
      });
      left -= d;
    }
  }
  for (const r of f.over ?? []) out.push(...masts(f, r, at));
  return out;
}
/** The masts of one support of the overhead line; those that keep the wire tight have weights beside them. */
function masts(f: StationFile, [dlon, dlat, turn, , , feet]: Row, at: (p: V) => V): Box[] {
  const c = at([f.base[0] + dlon / 1e7, f.base[1] + dlat / 1e7]),
    g = (turn * Math.PI) / 18000,
    n: V = [Math.cos(g), Math.sin(g)],
    u: V = [n[1], -n[0]],
    out: Box[] = [];
  for (let i = 0; i < feet.length; i += 6) {
    if ((feet[i + 2] & 3) === 2) continue;
    const y = feet[i] / 100,
      w = feet[i + 2] & 8 ? 0.7 : 0,
      x = w ? -0.55 : 0;
    out.push({ c: [c[0] + n[0] * y + u[0] * x, c[1] + n[1] * y + u[1] * x], u, x: 0.3 + w, y: 0.3 });
  }
  return out;
}
