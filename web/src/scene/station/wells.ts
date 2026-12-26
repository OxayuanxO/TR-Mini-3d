// Stairs and escalators that go down through the floor of a platform. OpenStreetMap has those to an underpass and some on viaducts (data/downs.json).
// For the other viaducts nothing says where they are: their places and number follow the length and width of the platform and are estimates. The floor (micro.ts) is cut open here, the layout keeps other things away, build.ts draws them.
import downs from '../../../../data/downs.json' with { type: 'json' };
import type { Builder } from '../builder.ts';
import { bar } from '../overhead.ts';
import type { Face } from '../platform.ts';
import type { StationFile } from '../zone.ts';
import { Deck, ESC, guess, SIDE, STEP, wide, type Flight } from './low.ts';
import type { Box } from './stand.ts';

type V = [number, number];
type P3 = [number, number, number];
/** `u` points down the stair, which begins at `c` minus half its run. */
export interface Well {
  c: V;
  u: V;
  w: number;
  parts: Flight['parts'];
}
const MAPPED = downs.stations as unknown as Record<string, { plat: number; top: V; foot: V; w: number }[]>;
/** Length of the opening, and how far down one can see into it: the track lies not much lower. */
export const RUN = 6.4,
  DEPTH = 1.08;
const kept = new WeakMap<object, Well[]>();
/** `ring` in metres of this view; `faces` are the edges at which trains stop: a stair on a side platform keeps to the back. */
export function wells(
  f: StationFile,
  plat: number,
  ring: number[][],
  faces: Face[],
  /** Turns degrees into metres of this view. */ at: (p: V) => V,
): Well[] {
  const p = f.platforms[plat],
    hit = kept.get(p);
  if (hit) return hit;
  const out: Well[] = [];
  kept.set(p, out);
  if (p.z < -2) return out;
  if (Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01) ring = ring.slice(0, -1);
  const deck = new Deck(ring, f.axis),
    len = deck.hi - deck.lo,
    sides = new Set<number>();
  for (const e of faces)
    if (e.plat === plat && e.spots.length > 3) {
      const q = e.spots[e.spots.length >> 1],
        [s, y] = deck.place([q[0], q[1]]),
        m = deck.cut(s);
      if (m) sides.add(Math.sign(y - deck.place(m.c)[1]));
    }
  for (const m of MAPPED[f.code] ?? []) {
    if (m.plat !== plat) continue;
    const a = at(m.top),
      b = at(m.foot),
      up = Math.sign(deck.place(b)[0] - deck.place(a)[0]) || 1,
      long = Math.hypot(b[0] - a[0], b[1] - a[1]),
      s = Math.max(deck.lo + RUN / 2 + 1.5, Math.min(deck.hi - RUN / 2 - 1.5, deck.place(a)[0] + (up * RUN) / 2)),
      q = deck.cut(s),
      e0 = deck.cut(s - RUN / 2),
      e1 = deck.cut(s + RUN / 2);
    if (!q || !e0 || !e1 || long < 3) continue;
    const w0 = Math.min(q.w, e0.w, e1.w),
      w = Math.min(m.w || 2.6, w0 - (sides.size > 1 ? 2.4 : 1.6)),
      n: V = [-q.u[1], q.u[0]],
      y = sides.size > 1 ? 0 : -[...sides][0] * (w0 / 2 - w / 2 - 0.3) || 0,
      c: V = [q.c[0] + n[0] * y, q.c[1] + n[1] * y];
    if (w < 1.2 || out.some((x) => Math.hypot(x.c[0] - c[0], x.c[1] - c[1]) < RUN + 0.6)) continue;
    out.push({ c, u: [q.u[0] * up, q.u[1] * up], w, parts: ['stair'] });
  }
  if (p.z <= 2 || out.length || len < 60) return out;
  for (const [k, up] of guess(len))
    for (const d of [0, 6, -6, 12, -12]) {
      const s = (deck.hi + deck.lo) / 2 + k * len + d,
        q = deck.cut(s),
        a = deck.cut(s - RUN / 2 - 1),
        b = deck.cut(s + RUN / 2 + 1);
      if (!q || !a || !b) continue;
      const w0 = Math.min(a.w, b.w, q.w),
        free = sides.size > 1 ? w0 - 2 * 1.6 : w0 - 2.1;
      if (free < 1.5 || Math.max(a.w, b.w) > q.w * 1.3) continue;
      const parts = ([['esc', 'stair', 'esc'], ['stair', 'esc'], ['stair']] as Flight['parts'][]).find(
          (x) => wide(x) <= free,
        ) ?? ['stair'],
        w = Math.min(free, wide(parts)),
        n: V = [-q.u[1], q.u[0]],
        y = sides.size > 1 ? 0 : -[...sides][0] * (w0 / 2 - w / 2 - 0.4);
      out.push({ c: [q.c[0] + n[0] * y, q.c[1] + n[1] * y], u: [q.u[0] * -up, q.u[1] * -up], w, parts });
      break;
    }
  return out;
}
export const holeOf = (x: Well): V[] =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => [
    x.c[0] + (x.u[0] * a * RUN) / 2 - (x.u[1] * b * x.w) / 2,
    x.c[1] + (x.u[1] * a * RUN) / 2 + (x.u[0] * b * x.w) / 2,
  ]);
/** The floor it takes, and the room in front of it. */
export const wellBoxes = (x: Well): Box[] => [
  { c: x.c, u: x.u, x: RUN / 2 + 0.1, y: x.w / 2 + 0.1 },
  { c: [x.c[0] - x.u[0] * (RUN / 2 + 1.1), x.c[1] - x.u[1] * (RUN / 2 + 1.1)], u: x.u, x: 1.1, y: x.w / 2 },
];
const C = {
  step: '#c9c9c2',
  rise: '#a7a89f',
  nose: '#d9a92c',
  stair: '#33393c',
  line: '#c8a02c',
  comb: '#9ba3a5',
  rail: '#1c1f21',
  steel: '#8f979a',
  wall: '#c6cac6',
  dark: '#14171a',
  truss: '#b9bfbf',
};
/** There is no room to go down as far as a real stair does, so its steps get lower and darker the further they are, as on a stage. */
const dim = (hex: string, k: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + parseInt(C.dark.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export function well(b: Builder, clear: Builder, x: Well, z: number) {
  const q = (s: number, y: number, h: number): P3 => [
      x.c[0] + x.u[0] * (s - RUN / 2) - x.u[1] * y,
      x.c[1] + x.u[1] * (s - RUN / 2) + x.u[0] * y,
      z + h,
    ],
    W = x.w / 2,
    slope = 0.166 / 0.3;
  const both = (a: P3, c: P3, d: P3, e: P3, hex: string) => {
    b.quad(a, c, d, e, hex);
    b.quad(e, d, c, a, hex);
  };
  for (const y of [-W, W]) both(q(0, y, -DEPTH), q(RUN, y, -DEPTH), q(RUN, y, 0), q(0, y, 0), C.wall);
  both(q(RUN, -W, -DEPTH), q(RUN, W, -DEPTH), q(RUN, W, 0), q(RUN, -W, 0), C.dark);
  b.quad(q(0, -W, -DEPTH), q(RUN, -W, -DEPTH), q(RUN, W, -DEPTH), q(0, W, -DEPTH), C.dark);
  b.quad(q(0, W, -DEPTH), q(RUN, W, -DEPTH), q(RUN, -W, -DEPTH), q(0, -W, -DEPTH), C.dark);
  let y = -W;
  const used = x.parts.reduce((w, p) => w + (p === 'esc' ? ESC : 0), 0),
    wide_ = x.parts.includes('stair') ? x.w - used - SIDE * (x.parts.length + 1) : STEP;
  for (const p of x.parts) {
    const y0 = y + SIDE,
      y1 = y0 + (p === 'esc' ? ESC : wide_);
    y = y1;
    b.quad(
      q(0, y0 - 0.02, 0.004),
      q(0.05, y0 - 0.02, 0.004),
      q(0.05, y1 + 0.02, 0.004),
      q(0, y1 + 0.02, 0.004),
      C.nose,
    );
    if (p === 'stair') {
      for (let i = 0, h = 0, rise = 0.166; i < RUN / 0.3 - 1; i++, h -= rise, rise *= 0.845) {
        const t = i * 0.3,
          d = h - rise,
          k = Math.min(1, i / 17);
        b.quad(q(t, y0, d), q(t + 0.3, y0, d), q(t + 0.3, y1, d), q(t, y1, d), dim(C.step, k));
        b.quad(q(t, y1, d), q(t, y0, d), q(t, y0, h), q(t, y1, h), dim(C.rise, k));
        b.quad(
          q(t + 0.25, y0, d + 0.004),
          q(t + 0.3, y0, d + 0.004),
          q(t + 0.3, y1, d + 0.004),
          q(t + 0.25, y1, d + 0.004),
          dim(C.nose, k),
        );
      }
      for (const v of [y0 + 0.07, y1 - 0.07]) {
        bar(b, q(-0.3, v, 0.95), q(0, v, 0.95), 0.025, C.steel, 5);
        bar(b, q(0, v, 0.95), q((0.95 + DEPTH) / slope, v, -DEPTH), 0.025, C.steel, 5);
      }
    } else {
      const i0 = y0 + 0.13,
        i1 = y1 - 0.13;
      b.quad(q(-0.02, i0, 0.012), q(1, i0, 0.012), q(1, i1, 0.012), q(-0.02, i1, 0.012), C.comb);
      b.quad(q(0.9, i0, 0.016), q(1, i0, 0.016), q(1, i1, 0.016), q(0.9, i1, 0.016), C.line);
      for (let i = 0; i < 6; i++) {
        const t = 1 + i * 0.35,
          h = -i * 0.2;
        b.quad(q(t, i0, h - 0.2), q(t + 0.35, i0, h - 0.2), q(t + 0.35, i1, h - 0.2), q(t, i1, h - 0.2), C.stair);
        b.quad(q(t, i1, h - 0.2), q(t, i0, h - 0.2), q(t, i0, h), q(t, i1, h), '#3a4043');
        b.quad(
          q(t + 0.31, i0, h - 0.196),
          q(t + 0.35, i0, h - 0.196),
          q(t + 0.35, i1, h - 0.196),
          q(t + 0.31, i1, h - 0.196),
          C.line,
        );
        if (h - 0.2 < -DEPTH + 0.25) break;
      }
      const k = 0.2 / 0.35,
        end = 1 + (0.93 + DEPTH) / k;
      for (const v of [y0 + 0.065, y1 - 0.065]) {
        bar(b, q(-0.05, v, 0.93), q(1, v, 0.93), 0.035, C.rail, 5);
        bar(b, q(1, v, 0.93), q(end, v, -DEPTH), 0.035, C.rail, 5);
        clear.quad(q(0, v, 0.05), q(1, v, 0.05), q(1, v, 0.9), q(0, v, 0.9), '#ffffff');
        clear.quad(
          q(1, v, 0.05),
          q(1 + 1.1 / k, v, -DEPTH),
          q(1 + (0.9 + DEPTH) / k, v, -DEPTH),
          q(1, v, 0.9),
          '#ffffff',
        );
        bar(b, q(-0.02, v, 0.06), q(1, v, 0.06), 0.06, C.truss, 5);
        bar(b, q(1, v, 0.06), q(1 + 1.1 / k, v, -DEPTH), 0.06, C.truss, 5);
        let was = q(-0.05, v, 0.93);
        for (let i = 1; i <= 5; i++) {
          const g = (i / 5) * Math.PI,
            now = q(-0.05 - 0.33 * Math.sin(g), v, 0.6 + 0.33 * Math.cos(g));
          bar(b, was, now, 0.035, C.rail, 5);
          was = now;
        }
      }
    }
  }
  // glass around the three sides one must not fall from
  const out = 0.05,
    rail = (s0: number, a: number, s1: number, c: number) => {
      bar(b, q(s0, a, 1.1), q(s1, c, 1.1), 0.03, C.steel, 6);
      bar(b, q(s0, a, 0.08), q(s1, c, 0.08), 0.05, C.wall, 4);
      clear.quad(q(s0, a, 0.12), q(s1, c, 0.12), q(s1, c, 1.07), q(s0, a, 1.07), '#ffffff');
      const n = Math.max(1, Math.round(Math.hypot(s1 - s0, c - a) / 1.5));
      for (let i = 0; i <= n; i++)
        bar(
          b,
          q(s0 + ((s1 - s0) * i) / n, a + ((c - a) * i) / n, 0),
          q(s0 + ((s1 - s0) * i) / n, a + ((c - a) * i) / n, 1.1),
          0.025,
          C.steel,
          5,
        );
    };
  for (const v of [-W - out, W + out]) rail(0, v, RUN + out, v);
  rail(RUN + out, -W - out, RUN + out, W + out);
  b.quad(q(-0.7, -W, 0.02), q(-0.1, -W, 0.02), q(-0.1, W, 0.02), q(-0.7, W, 0.02), '#e8b02c');
}
