// What an underground platform is furnished with: stairs, escalators and lifts, name plates and posters on pillars and walls, signs under the ceiling.
import type { Builder } from '../builder.ts';
import { bar } from '../overhead.ts';
import { descent } from './descent.ts';
import { flight, lift } from './flight.ts';
import { box, on, spot, type P3, type Plan, type Row } from './layout.ts';
import { PILLAR, type Low } from './low.ts';
import { LIFT } from './stand.ts';
import { cutOut, type Sheet } from './sign.ts';

type V = [number, number];
/** Paints: the plain one, clear glass, the sheet of common signs, the plate with the station's name, and the number plate for one side of the platform. */
export interface Kit {
  b: Builder;
  clear: Builder;
  sheet: Builder;
  name: Builder;
  plate(edge: 0 | 1): Builder | null;
}
const WHOLE = [0, 0, 1, 0, 1, 1, 0, 1],
  C = { frame: '#2a2e30', steel: '#8f979a', red: '#b8242b', grey: '#c7ccca' };
/** An upright picture at a point, facing `n`; `w` and `h` its size, `up` its lower side above the platform. */
export function hangUp(b: Builder, c: V, n: V, z: number, up: number, w: number, h: number, uv: number[]) {
  const r: V = [-n[1], n[0]],
    q = (k: number, v: number): P3 => [c[0] + r[0] * k * (w / 2), c[1] + r[1] * k * (w / 2), z + v];
  b.quad(q(-1, up), q(1, up), q(1, up + h), q(-1, up + h), '#ffffff', uv);
}
const add = (c: readonly number[], u: readonly number[], k: number, n: readonly number[] = [0, 0], y = 0): V => [
    c[0] + u[0] * k + n[0] * y,
    c[1] + u[1] * k + n[1] * y,
  ],
  minus = (u: readonly number[]): V => [-u[0], -u[1]],
  left = (u: readonly number[]): V => [-u[1], u[0]];
export function deep(p: Plan, l: Low, from: number, to: number, k: Kit) {
  const here = (s: number) => s >= from && s < to,
    z = p.rows[0].p[2],
    { look } = l,
    slab = (c: V, u: V, x: number, y: number, h0: number, h1: number, hex: string) =>
      box(k.b, { s: 0, p: [c[0], c[1], z], u, inn: left(u), w: 0 }, 0, 0, y, x, h0, h1, hex);
  p.marks.flights.forEach((s, i) => {
    // the stair, what hangs on its end wall and along its sides
    if (!here(s)) return;
    const f = l.flights[i],
      n = left(f.u),
      end = add(f.c, f.u, f.run / 2 + 0.02);
    flight(k.b, k.clear, f, z, look);
    if (f.w > 1.7) {
      const posters: Sheet[] = f.w > 3 ? ['safe', 'help', 'fare'] : ['safe', 'fare'];
      posters.forEach((q, j) => {
        const y = (j - (posters.length - 1) / 2) * 1.05,
          c = add(end, f.u, 0.03, n, y);
        slab(add(c, f.u, -0.012), f.u, 0.02, 0.4, 0.98, 2.1, C.frame);
        hangUp(k.sheet, add(c, f.u, 0.012), f.u, z, 1.01, 0.74, 1.06, cutOut(q));
      });
    }
    for (const y of [1, -1]) {
      const m: V = [n[0] * y, n[1] * y];
      if (
        l.wall &&
        l.wall * y * (f.u[0] * p.rows[0].u[0] + f.u[1] * p.rows[0].u[1]) !== 0 &&
        blocked(l, add(f.c, m, f.w / 2 + 0.4))
      )
        continue;
      for (const x of [f.run * 0.28]) {
        const c = add(f.c, f.u, x, m, f.w / 2 + 0.03);
        slab(add(c, m, -0.012), f.u, 0.4, 0.02, 0.98, 2.1, C.frame);
        hangUp(k.sheet, add(c, m, 0.012), m, z, 1.01, 0.74, 1.06, cutOut(y > 0 ? 'fare' : 'help'));
      }
    }
  });
  p.marks.downs.forEach((s, i) => {
    if (here(s)) descent(k.b, k.clear, k.sheet, l.downs[i], z, look);
  });
  p.marks.lifts.forEach((s, i) => {
    if (!here(s)) return;
    const { c, u, down } = l.lifts[i];
    lift(k.b, k.clear, l.lifts[i], z, look.side, !!down);
    const f = add(c, u, LIFT + 0.12);
    slab(add(f, u, -0.02), u, 0.03, 0.64, 2.38, 2.84, C.frame);
    hangUp(k.sheet, add(f, u, 0.016), u, z, 2.41, 1.2, 0.4, cutOut(down ? 'metrolift' : 'lift'));
  });
  p.marks.pillars.forEach((s, i) => {
    if (!here(s)) return;
    const { c, u } = l.pillars[i],
      n = left(u),
      r = look.round ? PILLAR.y - 0.02 : 0;
    const same = !look.round && p.b && k.plate(0) === k.plate(1);
    for (const d of [1, -1]) {
      // the number for people walking along, the name for those in the train
      const a: V = [u[0] * d, u[1] * d],
        out = look.round ? r : PILLAR.x - 0.02,
        edge = side(p, c, n, d);
      for (const y of look.round || same ? [0] : [-1, 1]) {
        const g = k.plate(
          look.round || same
            ? edge
            : y > 0 === left(a)[0] * p.rows[0].inn[0] + left(a)[1] * p.rows[0].inn[1] > 0
              ? 1
              : 0,
        );
        if (!g || (y > 0 && !p.b)) continue;
        const q = add(c, a, out + 0.03, left(a), y * 0.222);
        slab(add(q, a, -0.02), a, 0.022, 0.2, 1.52, 2.2, C.frame);
        hangUp(g, add(q, a, 0.006), a, z, 1.54, 0.38, 0.64, WHOLE);
      }
      if (i % 2 === 0) {
        const m: V = [n[0] * d, n[1] * d],
          q = add(c, m, (look.round ? r : PILLAR.y - 0.02) + 0.03);
        slab(add(q, m, -0.02), m, 0.022, 0.19, 1.28, 2.68, C.frame);
        hangUp(k.name, add(q, m, 0.006), m, z, 1.3, 0.34, 1.36, WHOLE);
      } else if (i % 4 === 3) {
        const m: V = [n[0] * d, n[1] * d],
          q = add(c, m, (look.round ? r : PILLAR.y - 0.02) + 0.03);
        slab(add(q, m, -0.02), m, 0.022, 0.27, 1.22, 2.0, C.frame);
        hangUp(k.sheet, add(q, m, 0.006), m, z, 1.24, 0.52, 0.74, cutOut(d > 0 ? 'safe' : 'help'));
      }
    }
  });
  for (const s of p.fire)
    if (here(s)) {
      const r = on(p, s),
        i = near(l, r),
        q = l.pillars[i];
      if (!q) continue;
      const c = add(q.c, r.u, 0),
        d: V = r.u,
        f = add(c, d, (look.round ? PILLAR.y : PILLAR.x) + 0.1);
      slab(f, d, 0.12, 0.3, 0.12, 1.05, C.red);
      hangUp(k.sheet, add(f, d, 0.127), d, z, 0.16, 0.56, 0.84, cutOut('hose'));
      slab(add(f, d, -0.03), d, 0.03, 0.27, 2.26, 2.56, C.frame);
      hangUp(k.sheet, add(f, d, 0.006), d, z, 2.28, 0.5, 0.26, cutOut('run'));
    }
  p.marks.gates.forEach((s, i) => {
    if (!here(s)) return;
    const g = l.gates[i],
      c = add(g.c, g.n, -0.04),
      m = minus(g.n);
    slab(c, g.u, 1.72, 0.06, 0, 2.62, C.steel);
    hangUp(k.sheet, add(c, m, 0.07), m, z, 0, 3.2, 2.45, cutOut('gate'));
    slab(add(c, m, 0.1), g.u, 1.05, 0.08, 2.68, 3.1, C.frame);
    hangUp(k.sheet, add(c, m, 0.186), m, z, 2.7, 2.0, 0.4, cutOut('exit'));
  });
  // posters and the name of the station along the wall behind a side platform
  if (l.wall)
    for (let s = Math.max(from, 9); s < Math.min(to, p.len - 6); s += 9) {
      const r = on(p, s),
        c = spot(r, r.w - 0.045),
        m = minus(r.inn),
        at: V = [c[0], c[1]],
        i = Math.round(s / 9);
      if (
        l.gates.some((g) => Math.hypot(g.c[0] - at[0], g.c[1] - at[1]) < 3.6) ||
        l.flights.some((f) => Math.hypot(f.c[0] - at[0], f.c[1] - at[1]) < f.run / 2 + f.w) ||
        l.lifts.some((f) => Math.hypot(f.c[0] - at[0], f.c[1] - at[1]) < 2.6)
      )
        continue;
      slab(add(at, m, -0.02), r.u, i % 3 ? 0.4 : 0.22, 0.02, i % 3 ? 0.98 : 0.98, i % 3 ? 2.1 : 2.42, C.frame);
      if (i % 3)
        hangUp(
          k.sheet,
          add(at, m, 0.006),
          m,
          z,
          1.01,
          0.74,
          1.06,
          cutOut((['safe', 'fare', 'help'] as const)[(i % 5) % 3]),
        );
      else hangUp(k.name, add(at, m, 0.006), m, z, 1.0, 0.35, 1.4, WHOLE);
    }
}
/** The case and rods of something that hangs across the platform. */
export function hung(
  b: Builder,
  r: Row,
  y: number,
  up: number,
  size: { w: number; h: number; d: number },
  top: number,
  hex: string,
) {
  box(b, r, y, 0, size.w / 2, size.d / 2, up, up + size.h, hex);
  if (top > up + size.h + 0.02)
    for (const k of [-0.36, 0.36])
      bar(b, spot(r, y + size.w * k, 0, up + size.h), spot(r, y + size.w * k, 0, top), 0.022, C.steel, 5);
}
const blocked = (l: Low, c: V) => {
  const [s, y] = l.deck.place(c),
    q = l.deck.cut(s);
  return !q || Math.abs(y - l.deck.place(q.c)[1]) > q.w / 2 - 0.3;
};
/** Which edge the trains on that side belong to: the one people see to the left of the plate they read. */
const side = (p: Plan, c: V, n: V, d: number): 0 | 1 => {
  const r = p.rows[0];
  void c;
  return p.b && (n[0] * r.inn[0] + n[1] * r.inn[1]) * d > 0 ? 1 : 0;
};
const near = (l: Low, r: Row) => {
  let best = -1,
    e = 3;
  l.pillars.forEach((q, i) => {
    const mid = (q.c[0] - r.p[0]) * r.u[0] + (q.c[1] - r.p[1]) * r.u[1],
      d = Math.abs(mid + PILLAR.x + 0.15);
    if (d < e) {
      e = d;
      best = i;
    }
  });
  return best;
};
