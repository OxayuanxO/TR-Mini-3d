// A stair that leads from an underground platform further down to another railway: escalators beside steps, the shaft around them, a wall up to the ceiling on one
// side and glass on the others, and the clad pillar with the way to the metro. After photographs of 高雄 (data/halls.json).
import type { Builder } from '../builder.ts';
import { bar } from '../overhead.ts';
import { flight } from './flight.ts';
import { CEILING, OPEN, UP, type Down, type Look } from './low.ts';
import { cutOut, type Sheet } from './sign.ts';

type P3 = [number, number, number];
const C = {
  panel: '#b9bebf',
  seam: '#8d9496',
  floor: '#c4c5c1',
  soffit: '#d5d9d8',
  lamp: '#fdfbf0',
  steel: '#9fa7a9',
  black: '#202327',
  frame: '#2a2e30',
};
/** How far one can look into the hall below, and its ceiling above that floor. */
const HALL = 5.5,
  SOFFIT = UP - 0.9;
export function descent(b: Builder, clear: Builder, signs: Builder, x: Down, z: number, look: Look) {
  const u = [-x.u[0], -x.u[1]],
    R = x.run,
    W = x.w / 2,
    t0 = R * (1 - OPEN),
    s = x.wall,
    foot = z - UP,
    q = (t: number, y: number, h: number): P3 => [
      x.c[0] + u[0] * (t - R / 2) - u[1] * y,
      x.c[1] + u[1] * (t - R / 2) + u[0] * y,
      foot + h,
    ]; // from the foot up, to the left of that, above the floor below
  const both = (a: P3, c: P3, d: P3, e: P3, hex: string) => {
      b.quad(a, c, d, e, hex);
      b.quad(e, d, c, a, hex);
    },
    flat = (t: number, e: number, y0: number, y1: number, h: number, hex: string) =>
      b.quad(q(t, y0, h), q(e, y0, h), q(e, y1, h), q(t, y1, h), hex),
    under = (t: number, e: number, y0: number, y1: number, h: number, hex: string) =>
      b.quad(q(t, y1, h), q(e, y1, h), q(e, y0, h), q(t, y0, h), hex);
  const box = (t: number, e: number, y0: number, y1: number, h0: number, h1: number, hex: string) => {
    flat(t, e, y0, y1, h1, hex);
    b.quad(q(t, y0, h0), q(e, y0, h0), q(e, y0, h1), q(t, y0, h1), hex);
    b.quad(q(e, y1, h0), q(t, y1, h0), q(t, y1, h1), q(e, y1, h1), hex);
    b.quad(q(t, y1, h0), q(t, y0, h0), q(t, y0, h1), q(t, y1, h1), hex);
    b.quad(q(e, y0, h0), q(e, y1, h0), q(e, y1, h1), q(e, y0, h1), hex);
  };
  /** A picture that is read from the side `k` points to along the stair. */
  const facing = (t: number, y: number, h: number, w: number, high: number, k: 1 | -1, of: Sheet) =>
    signs.quad(
      q(t, y - (k * w) / 2, h),
      q(t, y + (k * w) / 2, h),
      q(t, y + (k * w) / 2, h + high),
      q(t, y - (k * w) / 2, h + high),
      '#ffffff',
      cutOut(of),
    );
  flight(b, clear, { c: x.c, u: [u[0], u[1]], run: R, w: x.w, parts: x.parts, mapped: false }, foot, look, true);
  // the shaft, and what one sees of the hall at its foot
  for (const y of [-W, W]) {
    both(q(-HALL, y, 0), q(t0, y, 0), q(t0, y, SOFFIT), q(-HALL, y, SOFFIT), C.panel);
    both(q(t0, y, 0), q(R, y, 0), q(R, y, UP), q(t0, y, UP), C.panel);
    const o = y - Math.sign(y) * 0.012;
    for (let t = -4; t < R; t += 1.6)
      both(
        q(t - 0.012, o, Math.max(0, (t / R) * UP)),
        q(t + 0.012, o, Math.max(0, (t / R) * UP)),
        q(t + 0.012, o, t < t0 ? SOFFIT : UP),
        q(t - 0.012, o, t < t0 ? SOFFIT : UP),
        C.seam,
      );
  }
  flat(-HALL, 0, -W, W, 0, C.floor);
  under(-HALL, t0, -W, W, SOFFIT, C.soffit);
  for (let t = -4.6; t < t0 - 0.8; t += 2.6) under(t, t + 1.3, -0.16, 0.16, SOFFIT - 0.01, C.lamp);
  both(q(t0, -W, SOFFIT), q(t0, W, SOFFIT), q(t0, W, UP), q(t0, -W, UP), C.soffit);
  signs.quad(q(-HALL, W, 0), q(-HALL, -W, 0), q(-HALL, -W, SOFFIT), q(-HALL, W, SOFFIT), '#ffffff', cutOut('gate'));
  // on the platform: the wall, with a kerb and glass on the other side and at the end
  const wall = s * (W + 0.07);
  box(t0 - 0.1, R - 0.4, wall - 0.07, wall + 0.07, UP, UP + CEILING, C.panel);
  for (let t = t0 + 1.2; t < R - 0.6; t += 1.2)
    for (const k of [-1, 1]) {
      const o = wall + k * 0.076;
      both(
        q(t - 0.01, o, UP + 0.02),
        q(t + 0.01, o, UP + 0.02),
        q(t + 0.01, o, UP + CEILING),
        q(t - 0.01, o, UP + CEILING),
        C.seam,
      );
    }
  const rail = (a: [number, number], e: [number, number]) => {
    const n = Math.max(1, Math.round(Math.hypot(e[0] - a[0], e[1] - a[1]) / 1.4)),
      p = (k: number, h: number) => q(a[0] + (e[0] - a[0]) * k, a[1] + (e[1] - a[1]) * k, UP + h);
    bar(b, p(0, 1.12), p(1, 1.12), 0.028, C.steel, 6);
    bar(b, p(0, 0.06), p(1, 0.06), 0.06, C.steel, 4);
    clear.quad(p(0, 0.1), p(1, 0.1), p(1, 1.08), p(0, 1.08), '#ffffff');
    for (let i = 0; i <= n; i++) bar(b, p(i / n, 0), p(i / n, 1.12), 0.024, C.steel, 4);
  };
  const free = -s * (W + 0.07);
  rail([t0 - 0.06, free], [R - 0.3, free]);
  rail([t0 - 0.06, -W - 0.07], [t0 - 0.06, W + 0.07]);
  b.quad(
    q(R + 0.06, -W, UP + 0.02),
    q(R + 0.66, -W, UP + 0.02),
    q(R + 0.66, W, UP + 0.02),
    q(R + 0.06, W, UP + 0.02),
    '#e8b02c',
  ); // for the blind
  for (const k of [-1, 1]) {
    const y = k * (x.w >= 4.4 ? 1.13 : 0),
      t = R + 0.35;
    if (!y && k > 0) break;
    box(t - 0.06, t + 0.06, y - 1.08, y + 1.08, UP + 2.7, UP + 3.13, C.frame);
    under(t - 0.06, t + 0.06, y - 1.08, y + 1.08, UP + 2.7, C.frame);
    facing(t + 0.066, y, UP + 2.71, 2.08, 0.41, 1, 'metro');
    for (const d of [-0.7, 0.7]) bar(b, q(t, y + d, UP + 3.13), q(t, y + d, UP + CEILING), 0.022, C.steel, 5);
  }
  if (x.clad) {
    // black, with a band in the colour of the platform
    const { c, x: hx, y: hy } = x.clad,
      d = [c[0] - x.c[0], c[1] - x.c[1]],
      t = d[0] * u[0] + d[1] * u[1] + R / 2,
      y = -d[0] * u[1] + d[1] * u[0];
    box(t - hx, t + hx, y - hy, y + hy, UP, UP + CEILING, C.black);
    for (const k of [0, 1])
      box(
        t - hx - 0.012,
        t + hx + 0.012,
        y - hy - 0.012,
        y + hy + 0.012,
        UP + (k ? 0.16 : 0),
        UP + (k ? 0.62 : 0.14),
        k ? x.stripe : C.seam,
      );
    const w = Math.min(1.1, hy * 1.7);
    facing(t + hx + 0.016, y, UP + 1.35, w, w * 1.22, 1, 'metrowall');
  }
}
