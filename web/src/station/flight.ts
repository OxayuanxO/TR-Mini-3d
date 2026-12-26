// Stairs with escalators, and lifts, of underground platforms. Built in metres from the foot of the stair: along it, to its left, and up from the platform.
import type { Builder } from '../builder.ts';
import { bar } from '../overhead.ts';
import { CEILING, ESC, escAt, SIDE, stairAt, STEP, UP, type Flight, type Lift, type Look } from './low.ts';
import { LIFT } from './stand.ts';

type P3 = [number, number, number];
const C = {
  step: '#c9c9c2',
  rise: '#a7a89f',
  nose: '#d9a92c',
  stair: '#33393c',
  line: '#c8a02c',
  comb: '#9ba3a5',
  rail: '#1c1f21',
  steel: '#9fa7a9',
  truss: '#b9bfbf',
  cabin: '#eef1ef',
  door: '#aeb6b8',
  dark: '#3a4043',
};
/** A frame at a point: metres along `u`, to the left of it, and up. */
const frame =
  (c: readonly number[], u: readonly number[], z: number, from = 0) =>
  (x: number, y: number, h: number): P3 => [
    c[0] + u[0] * (x + from) - u[1] * y,
    c[1] + u[1] * (x + from) + u[0] * y,
    z + h,
  ];
type Q = ReturnType<typeof frame>;
/** A solid between two heights at each end: from a to b along, from y0 to y1 across. */
function wedge(
  b: Builder,
  q: Q,
  a: number,
  e: number,
  y0: number,
  y1: number,
  [a0, a1]: [number, number],
  [e0, e1]: [number, number],
  hex: string,
  ends = true,
) {
  b.quad(q(a, y0, a1), q(e, y0, e1), q(e, y1, e1), q(a, y1, a1), hex);
  b.quad(q(a, y0, a0), q(e, y0, e0), q(e, y0, e1), q(a, y0, a1), hex);
  b.quad(q(e, y1, e0), q(a, y1, a0), q(a, y1, a1), q(e, y1, e1), hex);
  if (ends) {
    b.quad(q(a, y1, a0), q(a, y0, a0), q(a, y0, a1), q(a, y1, a1), hex);
    b.quad(q(e, y0, e0), q(e, y1, e0), q(e, y1, e1), q(e, y0, e1), hex);
  }
}
/** `clear` takes the panes of glass. */
export function flight(
  b: Builder,
  clear: Builder,
  f: Flight,
  z: number,
  look: Look,
  /** Only the steps: its sides belong to a shaft. */ bare = false,
) {
  const q = frame(f.c, f.u, z, -f.run / 2),
    R = f.run,
    W = f.w / 2,
    glass = look.steps === 'glass',
    line = (t: number) => Math.max(0, (t / R) * UP),
    over = 2.4;
  let y = -W;
  const walls = [y + SIDE / 2],
    used = f.parts.reduce((w, p) => w + (p === 'esc' ? ESC : 0), 0),
    step = f.parts.includes('stair') ? f.w - used - SIDE * (f.parts.length + 1) : STEP;
  for (const [n, p] of f.parts.entries()) {
    const y0 = y + SIDE,
      y1 = y0 + (p === 'esc' ? ESC : step);
    y = y1;
    walls.push(y + SIDE / 2);
    if (p === 'stair') {
      const slope = R - 1.4,
        k = Math.round(UP / 0.166),
        tread = slope / k,
        half = slope / 2;
      let t = 0;
      for (let i = 0; i < k; i++) {
        const h0 = (UP * i) / k,
          h1 = (UP * (i + 1)) / k;
        b.quad(q(t, y0, h0), q(t, y0, h1), q(t, y1, h1), q(t, y1, h0), C.rise);
        const flat = t < half && t + tread >= half ? 1.4 : 0,
          e = t + tread + flat;
        b.quad(q(t, y0, h1), q(e, y0, h1), q(e, y1, h1), q(t, y1, h1), C.step);
        b.quad(
          q(t, y0, h1 + 0.004),
          q(t + 0.05, y0, h1 + 0.004),
          q(t + 0.05, y1, h1 + 0.004),
          q(t, y1, h1 + 0.004),
          C.nose,
        );
        t = e;
      }
      if (step > 1.5)
        for (const v of [y0 + 0.07, y1 - 0.07])
          for (const [a, e] of [
            [0, half],
            [half, half + 1.4],
            [half + 1.4, R],
          ])
            bar(b, q(a, v, stairAt(R, a) + 0.95), q(e, v, stairAt(R, e) + 0.95), 0.025, C.steel, 5);
    } else {
      const i0 = y0 + 0.13,
        i1 = y1 - 0.13,
        k = Math.round(UP / 0.21);
      for (const [a, e, h] of [
        [0, 1, 0.012],
        [R - 1, R, UP + 0.012],
      ]) {
        b.quad(q(a, i0, h), q(e, i0, h), q(e, i1, h), q(a, i1, h), C.comb);
        b.quad(
          q(a + (h > 1 ? 0 : 0.86), i0, h + 0.003),
          q(a + (h > 1 ? 0.14 : 1), i0, h + 0.003),
          q(a + (h > 1 ? 0.14 : 1), i1, h + 0.003),
          q(a + (h > 1 ? 0 : 0.86), i1, h + 0.003),
          C.line,
        );
      }
      for (let i = 0; i < k; i++) {
        const t0 = 1 + ((R - 2) * i) / k,
          t1 = 1 + ((R - 2) * (i + 1)) / k,
          h0 = (UP * i) / k,
          h1 = (UP * (i + 1)) / k;
        b.quad(q(t0, i0, h0), q(t0, i0, h1), q(t0, i1, h1), q(t0, i1, h0), C.dark);
        b.quad(q(t0, i0, h1), q(t1, i0, h1), q(t1, i1, h1), q(t0, i1, h1), C.stair);
        b.quad(
          q(t0, i0, h1 + 0.004),
          q(t0 + 0.035, i0, h1 + 0.004),
          q(t0 + 0.035, i1, h1 + 0.004),
          q(t0, i1, h1 + 0.004),
          C.line,
        );
      }
      for (const s of [0, 1]) {
        // the two sides: a steel skirt, glass, and the moving handrail
        const v = s ? y1 - 0.065 : y0 + 0.065;
        for (const [a, e] of [
          [0, 1],
          [1, R - 1],
          [R - 1, R],
        ]) {
          const h = (t: number) => escAt(R, t);
          wedge(b, q, a, e, v - 0.06, v + 0.06, [h(a), h(a) + 0.18], [h(e), h(e) + 0.18], C.truss, false);
          clear.quad(q(a, v, h(a) + 0.18), q(e, v, h(e) + 0.18), q(e, v, h(e) + 0.9), q(a, v, h(a) + 0.9), '#ffffff');
          bar(b, q(a, v, h(a) + 0.93), q(e, v, h(e) + 0.93), 0.035, C.rail, 5);
        }
        for (const [t, d] of [
          [0, -1],
          [R, 1],
        ]) {
          const h = escAt(R, t),
            n = 5;
          let was = q(t, v, h + 0.93);
          for (let i = 1; i <= n; i++) {
            const g = (i / n) * Math.PI,
              now = q(t + d * 0.36 * Math.sin(g), v, h + 0.57 + 0.36 * Math.cos(g));
            bar(b, was, now, 0.035, C.rail, 5);
            was = now;
          }
          bar(b, q(t, v, h + 0.1), q(t + d * 0.2, v, h + 0.1), 0.06, C.truss, 5);
        }
      }
    }
    void n;
  }
  // the sides: closed down to the platform; above the steps a parapet, or glass with a handrail
  const top = glass ? 0.16 : 1.02;
  for (const [i, w] of walls.entries()) {
    const outer = !bare && (i === 0 || i === walls.length - 1),
      v0 = w - SIDE / 2,
      v1 = w + SIDE / 2,
      hex = outer ? look.side : C.truss;
    wedge(b, q, 0, R, v0, v1, [0, outer ? top : 0.2], [0, UP + (outer ? top : 0.2)], hex);
    if (!outer) continue;
    b.quad(q(R, v0, UP - 0.25), q(R + over, v0, UP - 0.25), q(R + over, v0, UP + top), q(R, v0, UP + top), hex);
    b.quad(q(R + over, v1, UP - 0.25), q(R, v1, UP - 0.25), q(R, v1, UP + top), q(R + over, v1, UP + top), hex);
    b.quad(q(R, v0, UP + top), q(R + over, v0, UP + top), q(R + over, v1, UP + top), q(R, v1, UP + top), hex);
    if (glass) {
      clear.quad(q(0, w, top), q(R, w, UP + top), q(R, w, UP + 1.04), q(0, w, 1.04), '#ffffff');
      clear.quad(q(R, w, UP + top), q(R + over, w, UP + top), q(R + over, w, UP + 1.04), q(R, w, UP + 1.04), '#ffffff');
      bar(b, q(0, w, 1.05), q(R, w, UP + 1.05), 0.028, C.steel, 5);
      for (let t = 0; t <= R; t += R / Math.round(R / 1.6))
        bar(b, q(t, w, line(t) + top), q(t, w, line(t) + 1.05), 0.02, C.steel, 4);
    }
    {
      const o = i === 0 ? v0 - 0.006 : v1 + 0.006;
      for (let t = R / 6; t < R - 0.1; t += R / 6)
        b.quad(
          q(t - 0.012, o, 0.02),
          q(t + 0.012, o, 0.02),
          q(t + 0.012, o, line(t) + (glass ? 0.1 : 0.96)),
          q(t - 0.012, o, line(t) + (glass ? 0.1 : 0.96)),
          look.skirt,
        );
      b.quad(q(0, o, 0), q(R, o, 0), q(R, o, 0.14), q(0, o, 0.14), look.skirt);
    }
  }
  if (bare) return;
  b.quad(q(R, W, 0), q(R, -W, 0), q(R, -W, UP + 0.02), q(R, W, UP + 0.02), look.side);
  b.quad(q(R + 0.006, W, 0), q(R + 0.006, -W, 0), q(R + 0.006, -W, 0.14), q(R + 0.006, W, 0.14), look.skirt);
  b.quad(q(R, -W, UP), q(R + over, -W, UP), q(R + over, W, UP), q(R, W, UP), C.step);
  b.quad(q(R, -W, UP - 0.25), q(R + over, -W, UP - 0.25), q(R + over, W, UP - 0.25), q(R, W, UP - 0.25), look.side);
  b.quad(q(R + over, -W, UP - 0.25), q(R + over, W, UP - 0.25), q(R + over, W, UP), q(R + over, -W, UP), look.side);
  b.quad(q(-0.65, -W, 0.02), q(-0.05, -W, 0.02), q(-0.05, W, 0.02), q(-0.65, W, 0.02), '#e8b02c'); // for the blind, before the first step
}
/** A lift in a shaft of glass and steel, its cabin standing at the platform. Doors on the side it is entered from. */
export function lift(
  b: Builder,
  clear: Builder,
  l: Lift,
  z: number,
  side: string,
  /** Its shaft ends above this floor: it comes from below. */ last = false,
) {
  const q = frame(l.c, l.u, z),
    r = LIFT,
    top = last ? 2.95 : UP + 2.9;
  for (const x of [-r, r])
    for (const y of [-r, r]) wedge(b, q, x - 0.07, x + 0.07, y - 0.07, y + 0.07, [0, top], [0, top], C.steel);
  for (const h of last ? [0.04, 2.35, top - 0.06] : [0.04, 2.35, CEILING - 0.08, UP, top - 0.06])
    for (const k of [-r, r]) {
      wedge(b, q, -r, r, k - 0.05, k + 0.05, [h - 0.04, h + 0.06], [h - 0.04, h + 0.06], C.steel, false);
      wedge(b, q, k - 0.05, k + 0.05, -r, r, [h - 0.04, h + 0.06], [h - 0.04, h + 0.06], C.steel);
    }
  for (const k of [-r, r]) {
    clear.quad(q(-r, k, 0.1), q(r, k, 0.1), q(r, k, top), q(-r, k, top), '#ffffff');
    if (k < 0) clear.quad(q(k, -r, 0.1), q(k, r, 0.1), q(k, r, top), q(k, -r, top), '#ffffff');
    else clear.quad(q(k, -r, 2.4), q(k, r, 2.4), q(k, r, top), q(k, -r, top), '#ffffff');
  }
  const c = r - 0.2;
  wedge(b, q, -c, c, -c, c, [0.02, 0.06], [0.02, 0.06], C.dark);
  wedge(b, q, -c, c, -c, c, [2.28, 2.4], [2.28, 2.4], C.cabin);
  b.quad(q(-c, -c, 0.06), q(-c, c, 0.06), q(-c, c, 1), q(-c, -c, 1), C.cabin);
  for (const y of [-c, c]) b.quad(q(-c, y, 0.06), q(c, y, 0.06), q(c, y, 1), q(-c, y, 1), C.cabin);
  for (const s of [-1, 1]) {
    wedge(b, q, r - 0.03, r + 0.05, s > 0 ? 0.01 : -0.5, s > 0 ? 0.5 : -0.01, [0.02, 2.12], [0.02, 2.12], C.door);
    wedge(b, q, r - 0.03, r + 0.06, s > 0 ? 0.5 : -r, s > 0 ? r : -0.5, [0, 2.3], [0, 2.3], side);
  }
  wedge(b, q, r - 0.03, r + 0.06, -0.5, 0.5, [2.12, 2.3], [2.12, 2.3], side);
  wedge(b, q, r + 0.05, r + 0.08, 0.62, 0.78, [0.95, 1.3], [0.95, 1.3], C.dark);
  b.quad(
    q(-r - 0.08, -r - 0.08, top),
    q(r + 0.08, -r - 0.08, top),
    q(r + 0.08, r + 0.08, top),
    q(-r - 0.08, r + 0.08, top),
    '#dfe3e1',
  );
}
