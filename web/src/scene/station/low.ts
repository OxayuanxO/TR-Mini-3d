// What an underground platform is made of: its middle line, the stairs, escalators and lifts that go up from it, and the pillars between them. The hall
// that draws walls and ceiling (tunnel.ts), the models (build.ts) and the layout that puts benches and boards around all this ask here, so that they agree.
// Stairs and lifts come from OpenStreetMap where they are mapped (data/halls.json); elsewhere, and for all pillars, places follow the length and width of the
// platform and are estimates.
import halls from '../../../../data/halls.json' with { type: 'json' };
import type { StationFile } from '../zone.ts';
import { hit, LIFT, type Box } from './stand.ts';

type V = [number, number];
/** From the platform up to its ceiling, and up to the floor above it. */
export const CEILING = 3.55,
  UP = 5.3;
/** Half the size of a pillar, along the platform and across it, with its skirting. */
export const PILLAR = { x: 0.57, y: 0.47 };
/** Colours and shapes, after photographs of the stations named in data/halls.json. */
export interface Look {
  pillar: string;
  round?: true;
  skirt: string;
  wall: string;
  band: string;
  ceiling: 'slats' | 'dark' | 'panels';
  seat: string;
  stool?: true;
  steps: 'glass' | 'solid';
  side: string;
  ink: string;
  clock?: true;
}
const LOOKS: Record<string, Look> = {
  taipei: {
    pillar: '#e6e8e2',
    skirt: '#7f8785',
    wall: '#e2e4dd',
    band: '#2f6ea5',
    ceiling: 'panels',
    seat: '#8d9799',
    steps: 'solid',
    side: '#dcdfd8',
    ink: '#1b2f7d',
  },
  nangang: {
    pillar: '#bdbfb9',
    skirt: '#6d7475',
    wall: '#e4e6e1',
    band: '#2f6ea5',
    ceiling: 'panels',
    seat: '#8d9799',
    steps: 'glass',
    side: '#c6c9c3',
    ink: '#1b2f7d',
  },
  songshan: {
    pillar: '#eceeec',
    skirt: '#565d60',
    wall: '#dde1df',
    band: '#2f6ea5',
    ceiling: 'dark',
    seat: '#8d9799',
    steps: 'glass',
    side: '#cdd2d1',
    ink: '#2a2d30',
    clock: true,
  },
  banqiao: {
    pillar: '#eff0ec',
    skirt: '#6d7475',
    wall: '#e2e4df',
    band: '#e9b92c',
    ceiling: 'slats',
    seat: '#a9b0b1',
    stool: true,
    steps: 'glass',
    side: '#d3d7d5',
    ink: '#1f4f9c',
  },
  tainan: {
    pillar: '#cdd1d1',
    skirt: '#3f4548',
    wall: '#d2d6d6',
    band: '#8b9395',
    ceiling: 'slats',
    seat: '#8a7a63',
    steps: 'solid',
    side: '#b4babb',
    ink: '#24282b',
  },
  kaohsiung: {
    pillar: '#eef0ef',
    round: true,
    skirt: '#747b7d',
    wall: '#dfe3e3',
    band: '#2e7fb8',
    ceiling: 'panels',
    seat: '#3c4347',
    steps: 'glass',
    side: '#cfd5d6',
    ink: '#24282b',
    clock: true,
  },
  /** 高雄 itself, not the small stations beside it: grey panels, a dark mesh under the ceiling, seats of steel. */
  kaohsiungmain: {
    pillar: '#cfd3d3',
    skirt: '#5f6668',
    wall: '#a7adaf',
    band: '#7f8789',
    ceiling: 'dark',
    seat: '#aeb5b6',
    steps: 'glass',
    side: '#b7bcbd',
    ink: '#24282b',
    clock: true,
  },
  xincheng: {
    pillar: '#d6cec2',
    skirt: '#5d5349',
    wall: '#94755a',
    band: '#6b523d',
    ceiling: 'panels',
    seat: '#8a7a63',
    steps: 'glass',
    side: '#c9bfb1',
    ink: '#3b2f26',
  },
};
interface Mapped {
  steps?: [V, V][];
  lifts?: V[];
  whole?: true;
}
/** A way further down, to another railway: the upper and the lower end of the stair, the side with a wall up to the ceiling (1 left of the way the station runs, -1 right), and the lift. */
interface Deeper {
  top: V;
  foot: V;
  wall: 1 | -1;
  stripe: string;
  lift?: V;
}
const HALLS = halls.stations as unknown as Record<
  string,
  { look: string; mapped?: Record<string, Mapped>; down?: Record<string, Deeper> }
>;

/** A platform cut across: the middle of the cut, the way along the platform there, and how wide it is. */
export interface Cut {
  s: number;
  c: V;
  u: V;
  w: number;
}
export class Deck {
  readonly lo: number;
  readonly hi: number;
  private at: number[];
  private ring: number[][];
  private axis: V;
  /** `ring` is the outline without its first point again at the end, `axis` the way the station runs. */
  constructor(ring: number[][], axis: V) {
    this.ring = ring;
    this.axis = axis;
    this.at = ring.map((q) => q[0] * axis[0] + q[1] * axis[1]);
    this.lo = Math.min(...this.at);
    this.hi = Math.max(...this.at);
  }
  private sides(s: number): V | null {
    const {
        at,
        ring,
        axis: [ux, uy],
      } = this,
      ys: number[] = [];
    for (let i = 0, n = ring.length; i < n; i++) {
      const j = (i + 1) % n;
      if (at[i] <= s === at[j] <= s) continue;
      const t = (s - at[i]) / (at[j] - at[i]),
        x = ring[i][0] + (ring[j][0] - ring[i][0]) * t,
        y = ring[i][1] + (ring[j][1] - ring[i][1]) * t;
      ys.push(-x * uy + y * ux);
    }
    return ys.length < 2 ? null : [Math.min(...ys), Math.max(...ys)];
  }
  cut(s: number): Cut | null {
    const q = this.sides(s),
      [ux, uy] = this.axis;
    if (!q) return null;
    const a = this.sides(s - 6),
      b = this.sides(s + 6),
      y = (q[0] + q[1]) / 2,
      lean = a && b ? (b[0] + b[1] - a[0] - a[1]) / 24 : 0,
      l = Math.hypot(1, lean);
    return {
      s,
      c: [s * ux - y * uy, s * uy + y * ux],
      u: [(ux - uy * lean) / l, (uy + ux * lean) / l],
      w: (q[1] - q[0]) / l,
    };
  }
  /** Metres along the platform and across it, the way it runs. */
  place([x, y]: V): V {
    const [ux, uy] = this.axis;
    return [x * ux + y * uy, -x * uy + y * ux];
  }
}
/** To the left of a way. */
const left = ([x, y]: V): V => [-y, x],
  beside = (c: V, n: V, y: number, u: V = [0, 0], x = 0): V => [c[0] + n[0] * y + u[0] * x, c[1] + n[1] * y + u[1] * x];

/** A stair, with escalators beside it where there is room. `u` points up. */
export interface Flight {
  c: V;
  u: V;
  run: number;
  w: number;
  parts: ('stair' | 'esc')[];
  mapped: boolean;
}
export interface Lift {
  c: V;
  u: V;
  mapped: boolean;
  /** It goes down from here. */ down?: true;
}
/** A stair down through the floor. `u` points down; `c` is the middle of the whole stair, of which only the upper part is open to the platform. `wall`: the side with a wall, going up: 1 left, -1 right. `clad` is the pillar beside its head. */
export interface Down {
  c: V;
  u: V;
  run: number;
  w: number;
  parts: Flight['parts'];
  wall: 1 | -1;
  stripe: string;
  clad: Box | null;
}
export interface Low {
  deck: Deck;
  look: Look;
  /** The side with a wall behind the platform, seen along the axis: 1 left, -1 right, 0 none. */ wall: 1 | -1 | 0;
  flights: Flight[];
  downs: Down[];
  lifts: Lift[];
  pillars: { c: V; u: V }[];
  /** Ways out through the wall, where the platform is too narrow for stairs: a point of the wall, the way along it, and the way out of it. */ gates: {
    c: V;
    u: V;
    n: V;
  }[];
}
export const ESC = 1.2,
  STEP = 1.9,
  SIDE = 0.12,
  /** Floor kept free in front of a stair. */ FOOT = 2.4;
export const wide = (parts: Flight['parts']) =>
  parts.reduce((w, p) => w + (p === 'esc' ? ESC : STEP), 0) + SIDE * (parts.length + 1);
/** Where the stairs of a platform are thought to be: the middle of each, as a part of its length from the middle, and which way it goes up. */
export const guess = (len: number): V[] =>
  len >= 340
    ? [
        [-0.31, 1],
        [-0.11, 1],
        [0.11, -1],
        [0.31, -1],
      ]
    : len >= 220
      ? [
          [-0.27, 1],
          [0.05, 1],
          [0.27, -1],
        ]
      : [
          [-0.2, 1],
          [0.2, -1],
        ];
const kept = new WeakMap<object, Low>();
/** `at` turns degrees into metres of this view; `ring` is the outline in those metres. */
export function low(f: StationFile, plat: number, ring: number[][], at: (p: V) => V): Low {
  const p = f.platforms[plat],
    hit_ = kept.get(p);
  if (hit_) return hit_;
  if (Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01) ring = ring.slice(0, -1);
  const deck = new Deck(ring, f.axis),
    hall = HALLS[f.code],
    look = LOOKS[hall?.look ?? 'kaohsiung'],
    len = deck.hi - deck.lo,
    mid = (deck.hi + deck.lo) / 2,
    known = hall?.mapped?.[p.ref ?? ''],
    out: Low = { deck, look, wall: 0, flights: [], downs: [], lifts: [], pillars: [], gates: [] },
    deeper = hall?.down?.[p.ref ?? ''];
  {
    let l = 0,
      side = 0;
    for (const line of p.b ?? [])
      for (let i = 1; i < line.length; i++) {
        const a = at(line[i - 1]),
          b = at(line[i]),
          d = Math.hypot(b[0] - a[0], b[1] - a[1]),
          [s, y] = deck.place([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
          c = deck.cut(s);
        if (!c) continue;
        l += d;
        side += Math.sign(y - deck.place(c.c)[1]) * d;
      }
    if (l > len * 0.5) out.wall = side > 0 ? 1 : -1;
  }
  /** Do all four corners stand on the platform? */
  const stands = (q: Box) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].every(([i, j]) => {
      const [s, y] = deck.place([
          q.c[0] + q.u[0] * i * q.x - q.u[1] * j * q.y,
          q.c[1] + q.u[1] * i * q.x + q.u[0] * j * q.y,
        ]),
        e = deck.cut(s);
      return !!e && Math.abs(y - deck.place(e.c)[1]) < e.w / 2 - 0.02;
    });
  const taken: Box[] = [],
    room = (w: number) => (out.wall ? w - 2.3 : w - 2 * (w >= 5.4 ? 1.75 : 1.45)),
    flight = (s: number, up: number, run: number, from: V | null, mapped: boolean) => {
      const q = deck.cut(s),
        a = deck.cut(s - run / 2),
        b = deck.cut(s + run / 2);
      if (!q || !a || !b) return true;
      const free = room(Math.min(a.w, b.w, q.w)),
        u: V = [q.u[0] * up, q.u[1] * up];
      if (free < 1.3) return true;
      const parts = ([['esc', 'stair', 'esc'], ['stair', 'esc'], ['stair']] as Flight['parts'][]).find(
          (x) => wide(x) <= free,
        ) ?? ['stair'],
        w = Math.min(free, wide(parts)),
        n = left(q.u),
        by = out.wall ? [0.06, 0.2, 0.35, 0.5, 0.7] : [0],
        spots = by.map((d): V => from ?? beside(q.c, n, out.wall * (q.w / 2 - w / 2 - d))),
        c = spots.find((v) => stands({ c: v, u, x: run / 2, y: w / 2 })) ?? spots[0],
        box: Box = { c, u, x: run / 2, y: w / 2 }; // a wall need not run straight
      if (taken.some((t) => hit(t, box, mapped ? 0 : 14))) return true;
      if (!stands(box)) return false;
      const x: Flight = { c, u, run, w, parts, mapped };
      if (
        out.lifts.some((l) => {
          const b_: Box = { c: l.c, u: l.u, x: LIFT + 0.1, y: LIFT + 0.1 };
          return hit(b_, floorOf(x), 0.3) || hit(b_, footOf(x));
        })
      )
        return false;
      out.flights.push(x);
      taken.push(box);
      return true;
    };
  if (deeper) {
    // against the wall side, a passage left free there; the clad pillar on the other side where there is room
    const a = at(deeper.top),
      b = at(deeper.foot),
      run = Math.hypot(b[0] - a[0], b[1] - a[1]),
      s = (deck.place(a)[0] + deck.place(b)[0]) / 2,
      up = Math.sign(deck.place(b)[0] - deck.place(a)[0]),
      q = deck.cut(s)!,
      w0 = Math.min(q.w, deck.cut(s + run / 2)!.w, deck.cut(s - run / 2)!.w),
      parts: Flight['parts'] = ['esc', 'stair', 'esc'],
      w = Math.min(wide(parts) + 0.5, w0 - 4.2),
      n = left(q.u),
      u: V = [q.u[0] * up, q.u[1] * up],
      c = beside(q.c, n, deeper.wall * Math.max(0, w0 / 2 - 2.1 - w / 2)),
      spare = w0 - 2.1 - w - 1.9;
    const clad: Box | null =
        spare > 0.9
          ? {
              c: beside(c, n, -deeper.wall * (w / 2 + 0.12 + Math.min(1.9, spare) / 2), u, -run / 2 + 0.9),
              u,
              x: 1.1,
              y: Math.min(1.9, spare) / 2,
            }
          : null,
      x: Down = { c, u, run, w, parts, wall: (deeper.wall * -up) as 1 | -1, stripe: deeper.stripe, clad };
    out.downs.push(x);
    taken.push(...downBoxes(x));
    if (deeper.lift) {
      const l = deck.cut(deck.place(at(deeper.lift))[0]);
      if (l) out.lifts.push({ c: l.c, u: l.u, mapped: false, down: true });
    }
  }
  for (const [foot, top] of known?.steps ?? []) {
    const a = at(foot),
      b = at(top),
      [s0] = deck.place(a),
      [s1] = deck.place(b);
    flight((s0 + s1) / 2, Math.sign(s1 - s0), Math.hypot(b[0] - a[0], b[1] - a[1]), null, true);
  }
  const lift = (s: number, mapped: boolean) => {
    const q = deck.cut(s);
    if (!q || q.w < 4.9) return false;
    const n = left(q.u),
      spots = (out.wall ? [0.12, 0.25, 0.4, 0.6] : [0]).map((d) => beside(q.c, n, out.wall * (q.w / 2 - LIFT - d))),
      c = spots.find((v) => stands({ c: v, u: q.u, x: LIFT + 0.1, y: LIFT + 0.1 })) ?? spots[0],
      box: Box = { c, u: q.u, x: LIFT + 0.1, y: LIFT + 0.1 };
    if (
      !stands(box) ||
      out.flights.some((x) => hit(box, floorOf(x), 0.3) || hit(box, footOf(x))) ||
      out.downs.some((x) => downBoxes(x).some((q) => hit(box, q, 0.6))) ||
      out.lifts.some((x) => Math.hypot(x.c[0] - c[0], x.c[1] - c[1]) < 6)
    )
      return false;
    out.lifts.push({ c, u: q.u, mapped });
    return true;
  };
  for (const l of known?.lifts ?? [])
    for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) if (lift(deck.place(at(l))[0] + d, true)) break; // moved a little where the stairs next to it are drawn wider than they are
  if (!known?.whole)
    for (const [k, up] of guess(len))
      for (const d of [0, 3, -3, 6, -6, 9, -9, 12, -12])
        if (flight(mid + k * len + d, up, 11.6, null, false) !== false) break; // moved along where a lift stands
  if (!known?.lifts?.length)
    for (const d of [0, 2, -2, 4, -4, 6, -6, 9, -9, 12, -12, 16, -16, 20, -20])
      if (lift(mid - len * 0.05 + d, false)) break;
  if (out.wall && !out.flights.length)
    for (const [k] of guess(len)) {
      const q = deck.cut(mid + k * len);
      if (q) {
        const n = left(q.u),
          y: V = [n[0] * out.wall, n[1] * out.wall];
        out.gates.push({ c: beside(q.c, y, q.w / 2), u: q.u, n: y });
      }
    }
  // a row of pillars down the middle, or two on a very wide platform; none where a stair or a lift stands or people come off it
  for (let s = deck.lo + 12; s < deck.hi - 8; s += 10) {
    const q = deck.cut(s);
    if (!q || q.w < 5.2) continue;
    for (const y of q.w >= 13 ? [-q.w * 0.22, q.w * 0.22] : [0]) {
      const c = beside(q.c, left(q.u), y),
        box: Box = { c, u: q.u, ...PILLAR };
      if (
        !out.flights.some((x) => hit(box, floorOf(x), 0.12) || hit(box, footOf(x))) &&
        !out.downs.some((x) => downBoxes(x).some((e) => hit(box, e, 0.12))) &&
        !out.lifts.some((x) => hit(box, { c: x.c, u: x.u, x: LIFT + 0.1, y: LIFT + 0.1 }, 0.5))
      )
        out.pillars.push({ c, u: q.u });
    }
  }
  kept.set(p, out);
  return out;
}
export const floorOf = (x: Flight): Box => ({ c: x.c, u: x.u, x: x.run / 2, y: x.w / 2 });
const footOf = (x: Flight): Box => ({
  c: beside(x.c, [0, 0], 0, x.u, -(x.run + FOOT) / 2),
  u: x.u,
  x: FOOT / 2,
  y: x.w / 2,
});
/** How much of a stair down is open to the platform: further along people walk above the heads of those on it. */
export const OPEN = 0.6;
/** The opening in the floor, its corners. */
export const downHole = (x: Down): V[] =>
  [
    [0, -1],
    [1, -1],
    [1, 1],
    [0, 1],
  ].map(([a, k]) => beside(x.c, left(x.u), (k * x.w) / 2, x.u, -x.run / 2 + a * x.run * OPEN));
/** The floor a stair down takes: the opening with what stands around it, the room in front, and the pillar. */
export const downBoxes = (x: Down): Box[] => [
  {
    c: beside(x.c, [0, 0], 0, x.u, -x.run / 2 + (x.run * OPEN) / 2),
    u: x.u,
    x: (x.run * OPEN) / 2 + 0.15,
    y: x.w / 2 + 0.2,
  },
  { c: beside(x.c, [0, 0], 0, x.u, -(x.run + FOOT) / 2), u: x.u, x: FOOT / 2, y: x.w / 2 },
  ...(x.clad ? [x.clad] : []),
];
/** Everything of it as pieces of floor, with the room people need in front. */
export const below = (l: Low): Box[] => [
  ...l.pillars.map((q) => ({ ...q, ...PILLAR })),
  ...l.flights.flatMap((x) => [floorOf(x), footOf(x)]),
  ...l.downs.flatMap(downBoxes),
  ...l.lifts.map((x) => ({ c: x.c, u: x.u, x: LIFT + 1.1, y: LIFT + 0.1 })),
  ...l.gates.map((g) => ({ c: beside(g.c, g.n, -1), u: g.u, x: 1.9, y: 1 })),
];
/** How high a stair is `t` metres from its foot: a flat piece halfway; escalators have theirs at both ends. */
export const stairAt = (run: number, t: number) => {
  const half = (run - 1.4) / 2,
    k = UP / (run - 1.4);
  return Math.max(0, Math.min(UP, (t < half ? t : t < half + 1.4 ? half : t - 1.4) * k));
};
export const escAt = (run: number, t: number) => Math.max(0, Math.min(UP, ((t - 1) * UP) / (run - 2)));
/** Where the ceiling opens over a stair: metres from its foot. */
export const opening = (x: Flight): V => [((CEILING - 2.25) / UP) * x.run, x.run];
