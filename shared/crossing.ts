// How a level crossing is laid out: which equipment stands where, and what is painted on the road. Pure geometry, shared by the page and the checks.
// All in metres around the middle of the crossing: x along the road, y to its left. Traffic keeps to the right.
// Where things stand follows photographs of crossings in service, the aerial photographs, and the traffic sign regulation; which of them a single
// crossing has is an estimate from its official kind and the width of the road.
export type V2 = [number, number];
export interface Crossing {
  n: string;
  no?: string;
  km?: number;
  line?: string;
  type?: string;
  p: V2;
  z: number;
  /** Direction of the road, degrees anticlockwise from east. */ a: number;
  w: number;
  /** The width is an estimate from the kind of road. */ est?: 1;
  /** 0 a road over the track without equipment, 1 alarm and barriers, 2 the same with posts in the road that keep cars out, 3 with a keeper. */ g:
    0 | 1 | 2 | 3;
  /** Tracks: where each crosses the middle of the road, and its direction there against that of the road, degrees. */ t: [
    x: number,
    turn: number,
  ][];
  /** Middle of the road from one end to the other. */ r: V2[];
  /** Two carriageways side by side. */ two?: 1;
  /** One way: 1 along x, -1 against it. */ one?: 1 | -1;
  /** Height limit, metres. */ h?: number;
  /** Paths have no markings. */ path?: 1;
  /** Overhead line above it. */ e?: 1;
  /** Things from the layout below that have no room here (a track or a platform is in the way), by their place in the list. */ x?: number[];
}
export type Kind =
  'mast' | 'cabinet' | 'camera' | 'machine' | 'stop' | 'name' | 'warn' | 'jersey' | 'stake' | 'hut' | 'gate';
/** `turn` is where its face looks, radians from x. */
export interface Item {
  k: Kind;
  x: number;
  y: number;
  turn: number;
  /** Side of the tracks it belongs to: 1 = towards +x. */ s: 1 | -1;
  /** Barrier: which way the arm points from the machine as seen from the traffic (1 = its left), its length, and whether it closes the lane that leads to the tracks. */ hand?:
    1 | -1;
  len?: number;
  entry?: boolean;
}
/** Painted on the road: outlines in road metres (along the middle line, and to its left). */
export interface Stripe {
  a: V2;
  b: V2;
  w: number;
  c: 'white' | 'yellow' | 'red';
}
export interface Layout {
  items: Item[];
  stripes: Stripe[];
  /** Outermost rails, as far out as they get anywhere on the road. */ lo: number;
  hi: number;
}

const R = Math.PI / 180,
  GAUGE = 0.6;
export const ARMS = [2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 9];
const cot = (turn: number) => Math.max(-6, Math.min(6, 1 / Math.tan(turn * R)));
/** Where the outer rail lies at `y` metres to the left of the middle of the road, on one side of the tracks. */
export const rail = (c: Crossing, s: 1 | -1, y: number): number =>
  c.t.reduce((m, [x, turn]) => {
    const q = (x + y * cot(turn)) * s + GAUGE / Math.sin(turn * R);
    return Math.max(m, q);
  }, -Infinity) * s;
/** Metres from the outer rail, outwards; below 0 between the rails. */
export const beyond = (c: Crossing, x: number, y: number): number => Math.max(x - rail(c, 1, y), rail(c, -1, y) - x);
/** Points on the ground a thing takes up. */
export const feet = (q: Item, w: number): V2[] => {
  const b: V2[] =
    q.k === 'jersey'
      ? [
          [-1.2, 0],
          [1.2, 0],
          [0, 0],
        ]
      : q.k === 'gate'
        ? [
            [0, w / 2 + 0.4],
            [0, -w / 2 - 0.4],
          ]
        : q.k === 'hut'
          ? [
              [-1.2, -1.5],
              [1.2, 1.5],
              [1.2, -1.5],
              [-1.2, 1.5],
            ]
          : [[0, 0]];
  return b.map(([x, y]): V2 => [q.x + x, q.y + y]);
};
/** How far a train keeps the road closed either side of the middle, along the track. */
export const half = (c: Crossing) => Math.max(...c.t.map(([, turn]) => c.w / 2 / Math.sin(turn * R))) + 1.5;

export function layout(c: Crossing): Layout {
  const items: Item[] = [],
    stripes: Stripe[] = [],
    H = c.w / 2,
    reach = (s: 1 | -1) => Math.max(rail(c, s, H) * s, rail(c, s, -H) * s, rail(c, s, 0) * s),
    hi = reach(1),
    lo = -reach(-1),
    ends: Record<string, number> = { 1: c.r.at(-1)![0], '-1': -c.r[0][0] };
  const cars = !c.path && c.w >= 3,
    to = roadAt(c),
    along = new Set<Kind>(['stop', 'name', 'warn', 'jersey', 'gate', 'stake']); // these follow the road where it bends; what belongs to the tracks does not
  const middle: V2[] = [],
    [e0, e1] = roadEnds(c);
  for (let q = e0; q < e1; q += 0.5) middle.push(to(q, 0));
  for (const s of [1, -1] as const) {
    const face = s === 1 ? 0 : Math.PI,
      put = (k: Kind, x: number, y: number, more: Partial<Item> = {}) => {
        const out = y < 0 ? -1 : 1,
          bend = along.has(k); // beside a bend a place may lie on the road further on: then further out, and if there is no room, not at all
        for (let i = 0; i <= 6; i++) {
          const [X, Y] = bend ? to(x * s, y + out * i * 0.5) : [x * s, y + out * i * 0.5];
          if (k !== 'stake' && k !== 'gate' && middle.some((p) => Math.hypot(p[0] - X, p[1] - Y) < H + 0.32)) continue;
          if (k === 'jersey' && items.some((q) => q.k === 'jersey' && Math.hypot(q.x - X, q.y - Y) < 2.3)) return; // on the inside of a bend there is room for one barrier only
          const a = bend ? to(x * s - 0.5, 0) : [0, 0],
            b = bend ? to(x * s + 0.5, 0) : [1, 0];
          items.push({ k, x: X, y: Y, turn: (more.turn ?? face) + Math.atan2(b[1] - a[1], b[0] - a[0]), s });
          return;
        }
      };
    const enters = c.one ? c.one === -s : true,
      leaves = c.one ? c.one === s : true;
    // the line the arms lie on: along the tracks, but never slanting more than 45 degrees across the road
    const outer = c.t.reduce((m, t) => (t[0] * s > m[0] * s ? t : m)),
      slope = Math.max(-1, Math.min(1, cot(outer[1]))),
      room = 2.2 / Math.max(0.5, Math.sin(outer[1] * R)),
      arm = (y: number) => base + slope * y * s,
      base = Math.max(...[-H - 1.3, 0, H + 1.3].map((y) => (rail(c, s, y) - slope * y) * s)) + room,
      clear = (y: number, d: number) => Math.max(arm(y) + d, rail(c, s, y) * s + room);
    // the traffic that comes up on this side has its right at y = +s
    const wide = c.w >= 6 || (c.one !== undefined && c.w >= 5.5);
    if (c.g) {
      const lean = Math.atan(slope),
        swing = (y: number, to: number, entry: boolean) => {
          // machine at y, the arm ends at y = to
          const cover = Math.abs(to - y) / Math.cos(lean),
            len = ARMS.find((q) => q >= cover - 0.35) ?? ARMS.at(-1)!,
            left = (to - y) * s > 0 ? 1 : -1;
          items.push({ k: 'machine', x: arm(y) * s, y, turn: face - lean, s, hand: left, len, entry });
        };
      const off = H + 0.55;
      if (wide && (off - 0.12) / Math.cos(lean) > 9.4) {
        // too wide for one arm from each side: a second pair in the middle
        swing(s * off, s * (H / 2 + 0.1), true);
        swing(s * 0.45, s * (H / 2 - 0.1), true);
        swing(-s * off, -s * (H / 2 + 0.1), false);
        swing(-s * 0.45, -s * (H / 2 - 0.1), false);
      } else if (wide) {
        swing(s * off, s * 0.12, enters);
        swing(-s * off, -s * 0.12, !leaves || !!(c.one && enters));
      } else swing(s * off, -s * (H + 0.1), true);
      const m = clear(s * (H + 1.3), 1.0);
      put('mast', m, s * (H + 1.3));
      if (c.w >= 12) put('mast', clear(-s * (H + 1.3), 1.0), -s * (H + 1.3));
      put('cabinet', clear(s * (H + 4.1), 1.2), s * (H + 4.1));
      put('stop', m + 0.9, s * (H + 2.2));
      put('name', m + 0.7, s * (H + 3.05)); // side by side with the mast, so that a driver sees all three
      if (cars) {
        const n = c.w >= 5.5 ? 2 : 1;
        for (const y of [1, -1])
          for (let i = 0; i < n; i++)
            put('jersey', arm(y * H) + 2.3 + i * 2.44, y * (H + 0.5), { turn: y * (Math.PI / 2) });
      }
      if (c.g === 2)
        for (let n = Math.max(1, Math.floor((c.w - 0.6) / 1.6)), i = 0; i < n; i++) {
          const y = (i - (n - 1) / 2) * 1.6;
          put('stake', arm(y) + 0.9, y);
        }
      if (s === 1) {
        put('camera', clear(-(H + 2.4), 0.6), -(H + 2.4));
        if (c.g === 3) put('hut', Math.max(clear(H + 7.9, 2.4), clear(H + 5.3, 2.4)), H + 6.6);
      }
      if (c.h) put('gate', Math.min(base + 7, ends[s] - 1.5), 0);
      if (cars && ends[s] > base + 13) put('warn', base + 11, s * (H + 0.9));
    }
    if (!cars) continue;
    // --- paint. Yellow box from beside the tracks to where cars stop, slanting with the tracks on the inside
    const span = s === 1 ? hi : -lo,
      box = span + (c.w >= 5.5 ? 8.2 : 6.6),
      y0 = H - 0.45,
      inner = (y: number) => rail(c, s, y) * s + 1.9,
      clip = 0.1;
    const line = (a: V2, b: V2, w: number, col: Stripe['c']) =>
      stripes.push({ a: [a[0] * s, a[1]], b: [b[0] * s, b[1]], w, c: col });
    if (c.g) {
      line([inner(-y0), -y0], [inner(y0), y0], 0.2, 'yellow');
      line([box, -y0], [box, y0], 0.2, 'yellow');
      for (const y of [y0, -y0]) line([inner(y), y], [box, y], 0.2, 'yellow');
      const step = c.w >= 6 ? 1.9 : 1.35,
        in0 = Math.min(inner(y0), inner(-y0)),
        slant = (inner(y0) - inner(-y0)) / (2 * y0),
        mid = inner(0);
      for (const d of [1, -1])
        for (let q = in0 - y0 * 2 - 40; q < box + y0 * 2 + 40; q += step * Math.SQRT2) {
          // x = q + d·y, cut by the four sides
          let a = -y0 + clip,
            b = y0 - clip;
          const cut = (k: number, m: number) => {
            if (Math.abs(k) < 1e-6) {
              if (m < 0) a = b + 1;
            } else if (k > 0) a = Math.max(a, -m / k);
            else b = Math.min(b, -m / k);
          }; // keep k·y + m ≥ 0
          cut(-d, box - clip - q);
          cut(d - slant, q - mid - clip);
          if (b - a > 0.15) line([q + d * a, a], [q + d * b, b], 0.1, 'yellow');
        }
    }
    const from = c.g ? box + 1.1 : span + 3.2,
      lane: V2 = c.one ? [-(H - 0.4), H - 0.4] : s === 1 ? [0.15, H - 0.35] : [-(H - 0.35), -0.15];
    if (enters && (c.w >= 4.4 || c.one)) {
      line([from, lane[0]], [from, lane[1]], 0.35, 'white');
      if (c.g && c.w >= 5.4 && ends[s] > from + 8.5) {
        const m = (lane[0] + lane[1]) / 2,
          q = Math.min(1.25, (lane[1] - lane[0]) / 2 - 0.1);
        for (const d of [1, -1]) line([from + 2.2, m - d * q], [from + 7.4, m + d * q], 0.32, 'white');
      }
    }
    if (!c.one && c.w >= 6)
      for (const y of c.two ? [0.3, -0.3] : [0.1, -0.1]) line([from, y], [ends[s] + 2, y], 0.1, 'yellow');
    if (c.w >= 4.4)
      for (const y of [1, -1]) {
        line([0, y * (H - 0.17)], [Math.min(ends[s] + 2, box + 9), y * (H - 0.17)], 0.13, 'white');
        if (c.g) line([inner(y * H), y * (H - 0.04)], [Math.min(ends[s] + 2, box + 6), y * (H - 0.04)], 0.1, 'red');
      }
  }
  return { items: c.x ? items.filter((_, i) => !c.x!.includes(i)) : items, stripes, lo, hi };
}

/** Metres along the middle line of the road, measured as x is over the tracks, to a place: the point, and the way the road runs there. */
export function roadAt(c: Crossing): (s: number, y: number) => V2 {
  const r = c.r,
    cum = [0];
  for (let i = 1; i < r.length; i++) cum.push(cum[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]));
  let zero = 0;
  for (let i = 1; i < r.length; i++) if (r[i - 1][0] <= 0 && r[i][0] > 0) zero = cum[i - 1] - r[i - 1][0];
  // the direction changes evenly from one piece to the next, so that lines beside the middle have no gaps
  const dir = r.map((_, i): V2 => {
    const a = r[Math.max(0, i - 1)],
      b = r[Math.min(r.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  return (s, y) => {
    const q = s + zero;
    let i = 1;
    while (i < r.length - 1 && cum[i] < q) i++;
    const t = (q - cum[i - 1]) / (cum[i] - cum[i - 1] || 1),
      h = Math.max(0, Math.min(1, t)),
      dx = dir[i - 1][0] + (dir[i][0] - dir[i - 1][0]) * h,
      dy = dir[i - 1][1] + (dir[i][1] - dir[i - 1][1]) * h,
      l = Math.hypot(dx, dy) || 1;
    return [
      r[i - 1][0] + (r[i][0] - r[i - 1][0]) * t - (dy / l) * y,
      r[i - 1][1] + (r[i][1] - r[i - 1][1]) * t + (dx / l) * y,
    ];
  };
}
/** Length of the road either side of the middle, in the same metres. */
export function roadEnds(c: Crossing): [number, number] {
  let a = 0,
    b = 0;
  for (let i = 1; i < c.r.length; i++) {
    const p = c.r[i - 1],
      q = c.r[i],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (q[0] <= 0 && b === 0) a -= l;
    else if (p[0] >= 0) b += l;
    else {
      a += p[0];
      b += q[0];
    }
  }
  return [a, b];
}

// --- when it closes. The alarm starts at least 30 seconds before a train (Regulations on railway level crossings), with a keeper one to two minutes;
// the arms over the lanes towards the tracks start down 6 to 8 seconds later, those behind them after that.
export const LEAD = 35,
  LEAD_KEPT = 75,
  WAIT = 7,
  DROP = 6,
  BEHIND = 4,
  CLEAR = 1,
  RISE = 5;
/** How far the arms are down (0 to 1) and whether the lamps flash, `t` seconds on the clock of a train that starts the alarm at `on` and is clear of the road at `off`. */
export function closing(t: number, on: number, off: number): { lamp: boolean; entry: number; exit: number } {
  const at = (late: number) => {
    const down = Math.max(0, Math.min(1, (Math.min(t, off) - on - WAIT - late) / DROP));
    return Math.max(0, down - Math.max(0, (t - off - CLEAR) / RISE));
  };
  return t < on ? { lamp: false, entry: 0, exit: 0 } : { lamp: t < off + CLEAR, entry: at(0), exit: at(BEHIND) };
}
/** One stretch of time during which the road is closed, and for which trains. */
export interface Span<T> {
  on: number;
  off: number;
  by: T[];
}
/** Puts trains together that close the road once: while the next one is already on its way, it stays closed behind the last. */
export function spans<T extends { on: number; off: number }>(trains: T[]): Span<T>[] {
  const out: Span<T>[] = [];
  for (const q of [...trains].sort((a, b) => a.on - b.on)) {
    const s = out.at(-1);
    if (s && q.on <= s.off + CLEAR) {
      s.off = Math.max(s.off, q.off);
      s.by.push(q);
    } else out.push({ on: q.on, off: q.off, by: [q] });
  }
  return out;
}
/** How far the arms are down for several trains, each with the times (seconds from now) it starts the alarm and is clear. */
export function closed(trains: { on: number; off: number }[]): { lamp: boolean; entry: number; exit: number } {
  const out = { lamp: false, entry: 0, exit: 0 };
  for (const q of spans(trains.filter((x) => x.on <= 0))) {
    const s = closing(0, q.on, q.off);
    out.lamp ||= s.lamp;
    out.entry = Math.max(out.entry, s.entry);
    out.exit = Math.max(out.exit, s.exit);
  }
  return out;
}
