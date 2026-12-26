// Tunnels as they are built. City tunnels are cut and cover: one wide concrete box around all tracks and platforms, with an open ramp in front.
// Mountain tunnels are arched. Where the walls stand comes from the station files; heights, columns, lamps and pipes are made up after photographs.
import { Color, DoubleSide, ShaderMaterial, ShapeUtils, Vector2, Vector3, type Side, type Texture } from 'three';
import type { Builder } from './builder.ts';
import type { Origin } from './zone.ts';
import { HOLD, LOW, WIRE } from './overhead.ts';
import { CEILING, low, opening, PILLAR, UP } from './station/low.ts';
import { at, mx, my, ROOF, type Line, type Limit, type Zone } from './zone.ts';

type P3 = [number, number, number];
/** Heights in metres above the rails' base: floor, underside of a box, where an arch begins and its crown. */
const FLOOR = -0.28,
  TOP = ROOF,
  SPRING = 2.9,
  CROWN = 6.7,
  WALK = 0.85,
  BENCH = 0.78,
  PARAPET = 0.95,
  DECK = 1.15,
  CLEAR = DECK + CEILING;
const C = {
  floor: '#8f928e',
  slab: '#a9aba6',
  wall: '#b9bab4',
  walk: '#c6c6bf',
  face: '#9a9c97',
  roof: '#a3a5a0',
  beam: '#b0b2ad',
  pillar: '#c3c5c0',
  pipe: '#a5362c',
  tray: '#50575a',
  steel: '#3a4144',
  glass: '#7d4a38',
  rock: '#a09c92',
  vault: '#8f8b82',
  panel: '#cfd5d4',
  skirt: '#59636a',
  fascia: '#dfe3e0',
  hall: '#b6bcbb',
  lamp: '#fff6df',
  cope: '#d3d5cf',
  outer: '#c2c5bf',
  head: '#adb0aa',
};
/** What a tunnel is made of: seen from outside and from the cab; only from the cab; shining; the open ramp; and the street beside it, which hides what lies below. */
export interface Shell {
  walls: Builder;
  lid: Builder;
  lamps: Builder;
  /** Walls and pillars of the platforms, which are brightly lit, and their ceilings, seen only from a train. */ hall: Builder;
  ceil: Builder;
  ramp: Builder;
  /** Frames around the mouths of hill tunnels, for the cab. */ gate: Builder;
  street: Builder;
  /** Hides the rest of a tunnel from a cab that is still outside. */ hill: Builder;
}
/** A place on a track: `c` is its metre along the whole tunnel, by which everything that repeats is placed and lit. */
interface Frame {
  p: P3;
  n: [number, number];
  s: number;
  c: number;
}
type Pt = [y: number, h: number];

const spot = (f: Frame, y: number, h: number): number[] => [f.p[0] + f.n[0] * y, f.p[1] + f.n[1] * y, f.p[2] + h];
/** A four-sided face that is seen from `from`. */
function face(b: Builder, q: number[][], from: number[], hex: string, uv?: number[]) {
  const [p, r, t, u] = q,
    a = [r[0] - p[0], r[1] - p[1], r[2] - p[2]],
    c = [u[0] - p[0], u[1] - p[1], u[2] - p[2]];
  let n = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  if (Math.hypot(...n) < 1e-6) {
    const d = [t[0] - u[0], t[1] - u[1], t[2] - u[2]];
    n = [d[1] * c[2] - d[2] * c[1], d[2] * c[0] - d[0] * c[2], d[0] * c[1] - d[1] * c[0]];
    if (Math.hypot(...n) < 1e-6) return;
  }
  const m = [0, 1, 2].map((i) => from[i] - (p[i] + r[i] + t[i] + u[i]) / 4);
  if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= 0) b.quad(p, r, t, u, hex, uv ?? [0, 0, 0, 0, 0, 0, 0, 0]);
  else
    b.quad(u, t, r, p, hex, uv ? [uv[6], uv[7], uv[4], uv[5], uv[2], uv[3], uv[0], uv[1]] : [0, 0, 0, 0, 0, 0, 0, 0]);
}
/** A bar or block beside the track: along it from a to b (metres from the frame), across from y0 to y1, up from h0 to h1. */
function block(
  b: Builder,
  f: Frame,
  a: number,
  e: number,
  y0: number,
  y1: number,
  h0: number,
  h1: number,
  hex: string,
  ends = true,
) {
  const t = [f.n[1], -f.n[0]],
    q = (x: number, y: number, h: number) => {
      const p = spot(f, y, h);
      return [p[0] + t[0] * x, p[1] + t[1] * x, p[2]];
    },
    mid = q((a + e) / 2, (y0 + y1) / 2, (h0 + h1) / 2),
    uv = [0, f.c, 0, f.c, 0, f.c, 0, f.c];
  const out = (c: number[][]) => {
    const m = [0, 1, 2].map((i) => (c[0][i] + c[1][i] + c[2][i] + c[3][i]) / 4);
    face(b, c, [m[0] * 2 - mid[0], m[1] * 2 - mid[1], m[2] * 2 - mid[2]], hex, uv);
  };
  out([q(a, y0, h0), q(e, y0, h0), q(e, y0, h1), q(a, y0, h1)]);
  out([q(a, y1, h0), q(e, y1, h0), q(e, y1, h1), q(a, y1, h1)]);
  out([q(a, y0, h0), q(e, y0, h0), q(e, y1, h0), q(a, y1, h0)]);
  out([q(a, y0, h1), q(e, y0, h1), q(e, y1, h1), q(a, y1, h1)]);
  if (ends) {
    out([q(a, y0, h0), q(a, y1, h0), q(a, y1, h1), q(a, y0, h1)]);
    out([q(e, y0, h0), q(e, y1, h0), q(e, y1, h1), q(e, y0, h1)]);
  }
}
/** The limit of the space at `s`: just after it, or just before it. */
export function limit(l: Limit[], s: number, after: boolean): { d: number; k: number; up: number } {
  let i = 1;
  if (after) while (i < l.length - 1 && l[i][0] <= s + 1e-4) i++;
  else while (i < l.length - 1 && l[i][0] < s - 1e-4) i++;
  const a = l[i - 1],
    b = l[i],
    t = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0] || 1)));
  return { d: a[1] + (b[1] - a[1]) * t, k: t < 0.5 ? a[2] : b[2], up: (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * t };
}
const ARCH = 7;
/** Where two tracks' halves of a floor or roof meet, each goes on a little under the other, or light would show between them. It dips as it does: two faces at one height would flicker. */
const LIP = 0.16,
  DIP = 0.04;

/** The middle of a track at `s` metres and the way to its left. */
function middle(l: Line, o: Origin, s: number): { p: P3; n: [number, number] } {
  const a = o.local(at(l, s - 0.6, [0, 0, 0])),
    b = o.local(at(l, s + 0.6, [0, 0, 0])),
    d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: o.local(at(l, s, [0, 0, 0])), n: [-(b[1] - a[1]) / d, (b[0] - a[0]) / d] };
}
/** The same place moved onto the outermost track of a switch. */
const swayed = <T extends { p: P3; n: [number, number] }>(f: T, [off, lean]: [number, number]): T => {
  if (!off && !lean) return f;
  const [x, y] = f.n,
    d = Math.hypot(1, lean);
  return { ...f, p: [f.p[0] + x * off, f.p[1] + y * off, f.p[2]], n: [(x - y * lean) / d, (y + x * lean) / d] };
};
/** Where the wall on one side of a track ends at its start (0) or end (1), before it is joined to the next; null if there is no wall. */
function corner(z: Zone, id: number, o: Origin, end: number, sd: 1 | -1): { p: number[]; way: number[] } | null {
  const l = z.edges.get(id)!,
    w = z.f.edges[id].w;
  if (!w || l.len < 0.5) return null;
  const s = end ? l.len : 0,
    q = limit(sd === 1 ? w.l : w.r, s, !end);
  if (q.k !== 1) return null;
  const m = middle(l, o, s),
    g = swayed(m, z.sway(id, s, sd)),
    k = end ? -1 : 1;
  return { p: [g.p[0] + g.n[0] * sd * q.d, g.p[1] + g.n[1] * sd * q.d], way: [m.n[1] * k, -m.n[0] * k] };
}
/** Places along a track below the ground, by the metres of the whole tunnel (counted on from `zero`), and as seen from the wall on either side. */
export function section(z: Zone, id: number, l: Line, o: Origin) {
  const ways = z.f.edges[id].w!.c ?? [
      [0, 0],
      [l.len, l.len],
    ],
    zero = Math.floor(ways[0][1] / 24) * 24,
    metre = (s: number) => {
      let i = 1;
      while (i < ways.length - 1 && ways[i][0] < s) i++;
      const [a, b] = [ways[i - 1], ways[i]];
      return a[1] - zero + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0] || 1);
    };
  const frame = (s: number): Frame => ({ ...middle(l, o, s), s, c: metre(s) });
  // half of what is missing between this wall and the one it goes on in: both move, and meet
  const joins = [0, 1].flatMap((end) =>
    ([1, -1] as const).map((sd) => {
      const a = corner(z, id, o, end, sd);
      if (!a) return null;
      let best = 1.5,
        to: number[] | null = null;
      for (const s of z.beyond(id * 2 + end)) {
        const k = (s & 1) as 0 | 1,
          b = corner(z, s >> 1, o, k, (k === end ? -sd : sd) as 1 | -1);
        if (!b || a.way[0] * b.way[0] + a.way[1] * b.way[1] > -0.8) continue;
        const d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
        if (d < best) {
          best = d;
          to = [(b.p[0] - a.p[0]) / 2, (b.p[1] - a.p[1]) / 2];
        }
      }
      return to;
    }),
  );
  const MEND = Math.min(6, l.len / 2);
  /** The same place seen from the wall on one side, which follows the outermost track through a switch. */
  const beside = (f: Frame, sd: 1 | -1): Frame => {
    const s = Math.max(0, Math.min(l.len, f.s)),
      g = swayed(f, z.sway(id, s, sd));
    let [x, y] = [0, 0];
    for (const end of [0, 1]) {
      const j = joins[end * 2 + (sd === 1 ? 0 : 1)],
        t = 1 - (end ? l.len - s : s) / MEND;
      if (j && t > 0) {
        x += j[0] * t;
        y += j[1] * t;
      }
    }
    return x || y ? { ...g, p: [g.p[0] + x, g.p[1] + y, g.p[2]] } : g;
  };
  /** Where the walls need a corner to do so. */
  const bends = [0, 1].flatMap((end) => {
    const reach = Math.max(z.curve(id * 2 + end)?.reach ?? 0, z.stem(id * 2 + end)?.reach ?? 0),
      d = [
        ...(reach ? [0.25, 0.5, 0.75, 1].map((k) => k * reach) : []),
        ...(joins[end * 2] || joins[end * 2 + 1] ? [MEND] : []),
      ];
    return d.map((x) => (end ? l.len - x : x));
  });
  return { ways, zero, frame, beside, bends };
}

/** Builds the space along one track: its half of everything it shares with the next. `thick`: the most that the headwall may stand out beside a mouth, where tracks run outside. */
export function lay(
  z: Zone,
  id: number,
  l: Line,
  o: Origin,
  sh: Shell,
  thick?: (id: number, s: number, d: number, sd: 1 | -1) => number,
) {
  const w = z.f.edges[id].w,
    parts = z.roof.get(id);
  if (!w || !parts || l.len < 0.5) return;
  const { ways, frame, beside, bends } = section(z, id, l, o);
  /** A place across the track: the middle stays where the track is drawn, the wall where it belongs. */
  const across = (f: Frame, g: Frame, y: number, sd: number, h: number): number[] => {
    if (g === f) return spot(f, y * sd, h);
    const t = Math.max(0, Math.min(1, y / 1.3)),
      q = (i: 0 | 1) => f.p[i] + (g.p[i] - f.p[i]) * t + (f.n[i] + (g.n[i] - f.n[i]) * t) * y * sd;
    return [q(0), q(1), f.p[2] + h];
  };
  const along = (f: Frame, x: number, y: number, h: number) => {
    const p = spot(f, y, h);
    return [p[0] + f.n[1] * x, p[1] - f.n[0] * x, p[2]];
  };
  for (const [from, to, kind] of parts) {
    const box = kind === 2,
      arch = kind === 1,
      cut = kind === 3,
      hidden = kind === 4,
      inner = hidden ? sh.lid : sh.walls,
      marks = [
        ...new Set([
          from,
          to,
          ...bends,
          ...ways.map((x) => x[0]),
          ...l.cum,
          ...w.l.map((x) => x[0]),
          ...w.r.map((x) => x[0]),
        ]),
      ]
        .filter((s) => s >= from && s <= to)
        .sort((a, b) => a - b)
        .filter((s, i, x) => !i || s - x[i - 1] > 0.02),
      frames = marks.map(frame),
      sides = ([1, -1] as const).map((sd) => frames.map((f) => beside(f, sd)));
    if (box)
      for (let i = 1; i < marks.length; i++) {
        const a = frames[i - 1],
          b = frames[i],
          half = (f: Frame, after: boolean, sd: number) => {
            const q = limit(sd === 1 ? w.l : w.r, f.s, after);
            return (q.d + (q.k === 0 ? 0 : 25)) * sd;
          };
        for (const sd of [1, -1])
          face(
            sh.hill,
            [
              spot(a, 0, -a.p[2] - 0.12),
              spot(b, 0, -b.p[2] - 0.12),
              spot(b, half(b, false, sd), -b.p[2] - 0.12),
              spot(a, half(a, true, sd), -a.p[2] - 0.12),
            ],
            [a.p[0], a.p[1], 60],
            '#ffffff',
          );
      }
    for (let i = 1; i < marks.length; i++) {
      const fa = frames[i - 1],
        fb = frames[i],
        mid = [0, 1, 2].map((k) => (fa.p[k] + fb.p[k]) / 2 + (k === 2 ? 2.6 : 0));
      for (const sd of [1, -1]) {
        const own = sd === 1 ? w.l : w.r,
          off = sd === 1 ? w.r : w.l,
          A = limit(own, marks[i - 1], true),
          B = limit(own, marks[i], false),
          OA = limit(off, marks[i - 1], true),
          OB = limit(off, marks[i], false),
          wall = A.k === 1 && B.k === 1,
          open = (A.k === 0 || A.k === 3) && (B.k === 0 || B.k === 3),
          lap = wall || open ? 0 : 0.1,
          D = A.d + lap,
          E = B.d + lap,
          ga = wall ? sides[sd === 1 ? 0 : 1][i - 1] : fa,
          gb = wall ? sides[sd === 1 ? 0 : 1][i] : fb;
        const strip = (b: Builder, a0: Pt, a1: Pt, b0: Pt, b1: Pt, hex: string, joint = 0, from_ = mid) =>
          face(
            b,
            [
              across(fa, ga, a0[0], sd, a0[1]),
              across(fb, gb, b0[0], sd, b0[1]),
              across(fb, gb, b1[0], sd, b1[1]),
              across(fa, ga, a1[0], sd, a1[1]),
            ],
            from_,
            hex,
            [joint, fa.c, joint, fb.c, joint, fb.c, joint, fa.c],
          );
        /** This track's half of a floor (way -1) or a roof (1) towards the next track, which may lie a little higher or lower. */
        const half = (b: Builder, h: number, way: 1 | -1, hex: string, joint = 0) => {
          strip(b, [0, h], [D, h + A.up], [0, h], [E, h + B.up], hex, joint);
          if (open)
            strip(
              b,
              [D, h + A.up],
              [D + LIP, h + A.up + DIP * way],
              [E, h + B.up],
              [E + LIP, h + B.up + DIP * way],
              hex,
              joint,
            );
        };
        const flat = (
          b: Builder,
          y0: number,
          h0: number,
          y1: number,
          h1: number,
          hex: string,
          joint = 0,
          from_ = mid,
        ) => strip(b, [D - y0, h0], [D - y1, h1], [E - y0, h0], [E - y1, h1], hex, joint, from_); // measured from the wall
        if (arch || hidden) {
          // the hill a tunnel runs through: unseen, but from outside it hides the tunnel all along, which would otherwise lie on the plain as a dark band
          const H = (arch ? CROWN : TOP) + 1.1,
            Y = wall ? 0.9 : 0,
            out = spot(fa, (D + 40) * sd, 3);
          if (wall)
            strip(sh.hill, [D + Y, FLOOR - 0.4], [D + Y, H], [E + Y, FLOOR - 0.4], [E + Y, H], '#ffffff', 0, out);
          strip(sh.hill, [0, H], [D + Y, H], [0, H], [E + Y, H], '#ffffff', 0, [mid[0], mid[1], 60]);
        }
        if (cut) {
          half(sh.ramp, FLOOR, -1, C.floor);
          if (!wall) continue;
          const ta = PARAPET - fa.p[2],
            tb = PARAPET - fb.p[2],
            far = [0, 1, 2].map(
              (k) => (spot(fa, (D + 30) * sd, 4 - fa.p[2])[k] + spot(fb, (E + 30) * sd, 4 - fb.p[2])[k]) / 2,
            ),
            up = [mid[0], mid[1], 60];
          strip(sh.ramp, [D, FLOOR], [D, ta], [E, FLOOR], [E, tb], C.wall);
          strip(
            sh.ramp,
            [D - 0.45, FLOOR + 0.3],
            [D, FLOOR + 0.3],
            [E - 0.45, FLOOR + 0.3],
            [E, FLOOR + 0.3],
            C.walk,
            0,
            up,
          );
          strip(
            sh.ramp,
            [D - 0.45, FLOOR],
            [D - 0.45, FLOOR + 0.3],
            [E - 0.45, FLOOR],
            [E - 0.45, FLOOR + 0.3],
            C.face,
          );
          strip(sh.ramp, [D, ta], [D + 0.35, ta], [E, tb], [E + 0.35, tb], C.cope, 0, up);
          strip(
            sh.ramp,
            [D + 0.35, -fa.p[2] - 0.1],
            [D + 0.35, ta],
            [E + 0.35, -fb.p[2] - 0.1],
            [E + 0.35, tb],
            C.outer,
            0,
            far,
          );
          strip(
            sh.street,
            [D + 0.2, -fa.p[2] - 0.12],
            [D + 22, -fa.p[2] - 0.12],
            [E + 0.2, -fb.p[2] - 0.12],
            [E + 22, -fb.p[2] - 0.12],
            '#ffffff',
            0,
            up,
          );
          continue;
        }
        if (arch) {
          if (!wall) {
            half(sh.lid, FLOOR, -1, C.floor);
            if (OA.k !== 1 || OB.k !== 1) half(sh.lid, CROWN, 1, C.vault, 1);
            continue;
          }
          strip(sh.lid, [0, FLOOR], [D - 0.6, FLOOR], [0, FLOOR], [E - 0.6, FLOOR], C.floor);
          flat(sh.lid, 0.6, FLOOR, 0.6, 0.35, C.face);
          flat(sh.lid, 0.6, 0.35, 0, 0.35, C.walk);
          flat(sh.lid, 0, 0.35, 0, SPRING, C.rock, 1);
          const ca = OA.k === 1 ? 0 : -OA.d,
            cb = OB.k === 1 ? 0 : -OB.d;
          let pa: Pt = [D, SPRING],
            pb: Pt = [E, SPRING];
          for (let j = 1; j <= ARCH; j++) {
            const t = (j / ARCH) * (Math.PI / 2),
              qa: Pt = [ca + (D - ca) * Math.cos(t), SPRING + (CROWN + OA.up - SPRING) * Math.sin(t)],
              qb: Pt = [cb + (E - cb) * Math.cos(t), SPRING + (CROWN + OB.up - SPRING) * Math.sin(t)];
            strip(sh.lid, pa, qa, pb, qb, C.vault, 1);
            pa = qa;
            pb = qb;
          }
          if (ca || cb) strip(sh.lid, pa, [pa[0] - LIP, pa[1] + DIP], pb, [pb[0] - LIP, pb[1] + DIP], C.vault, 1);
          flat(sh.lid, 0, 2.2, 0.12, 2.2, C.tray);
          flat(sh.lid, 0.12, 2.2, 0.12, 2.05, C.tray);
          continue;
        }
        if (!wall) {
          half(inner, FLOOR, -1, C.floor);
          half(sh.lid, TOP, 1, C.roof, 1);
          if (A.k === 3 && B.k === 3) {
            for (const y of [0.35, -0.35])
              strip(
                sh.lid,
                [D - y, TOP - 0.55],
                [D - y, TOP + A.up],
                [E - y, TOP - 0.55],
                [E - y, TOP + B.up],
                C.beam,
                1,
                y > 0 ? mid : [spot(fa, (D + 4) * sd, 2)[0], spot(fa, (D + 4) * sd, 2)[1], mid[2]],
              );
            strip(
              sh.lid,
              [D - 0.35, TOP - 0.55],
              [D + 0.35, TOP - 0.55],
              [E - 0.35, TOP - 0.55],
              [E + 0.35, TOP - 0.55],
              C.beam,
            );
          }
          continue;
        }
        // a box with its wall: walkway for escape, fire main, cable trays, and a thickened corner under the roof
        strip(inner, [0, FLOOR], [D - BENCH, FLOOR], [0, FLOOR], [E - BENCH, FLOOR], C.floor);
        flat(inner, BENCH, FLOOR, BENCH, WALK, C.face, 1);
        flat(inner, BENCH, WALK, 0, WALK, C.walk);
        flat(inner, 0, WALK, 0, TOP - 0.5, C.wall, 1);
        flat(sh.lid, 0, TOP - 0.5, 0.6, TOP, C.beam, 1);
        strip(sh.lid, [0, TOP], [D - 0.6, TOP], [0, TOP], [E - 0.6, TOP], C.roof, 1);
        flat(inner, 0, 2.42, 0.17, 2.42, C.pipe, 0, [mid[0], mid[1], mid[2] + 20]);
        flat(inner, 0.17, 2.42, 0.17, 2.26, C.pipe);
        flat(sh.lid, 0.17, 2.26, 0, 2.26, '#7c2820', 0, [mid[0], mid[1], mid[2] - 20]);
        for (const h of [3.05, 3.4]) {
          flat(inner, 0.26, h, 0.26, h + 0.09, C.tray);
          flat(sh.lid, 0.26, h, 0, h, C.tray, 0, [mid[0], mid[1], mid[2] - 20]);
          flat(inner, 0, h + 0.09, 0.26, h + 0.09, C.steel, 0, [mid[0], mid[1], mid[2] + 20]);
        }
      }
      if (box)
        for (const h of [WIRE, WIRE + 0.32]) {
          const strip = (a: Pt, b: Pt, from_: number[]) =>
            face(
              sh.lid,
              [spot(fa, a[0], a[1]), spot(fb, a[0], a[1]), spot(fb, b[0], b[1]), spot(fa, b[0], b[1])],
              from_,
              C.steel,
              [0, fa.c, 0, fb.c, 0, fb.c, 0, fa.c],
            );
          strip([-0.03, h], [0.03, h], [mid[0], mid[1], mid[2] - 20]);
          strip([-0.03, h], [-0.03, h + 0.07], spot(fa, -9, h));
          strip([0.03, h], [0.03, h + 0.07], spot(fa, 9, h));
        } // the conductor
    }
    // where the space gets wider or narrower from one metre to the next, the wall runs straight across: but only if there is a wall where it is narrower.
    // At a switch it is narrower because the other track begins, and a wall there would stand on the rails.
    for (let i = 1; i < marks.length - 1; i++)
      for (const sd of [1, -1]) {
        const own = sd === 1 ? w.l : w.r,
          a = limit(own, marks[i], false),
          b = limit(own, marks[i], true),
          lo = Math.min(a.d, b.d),
          hi = Math.max(a.d, b.d);
        if (hi - lo < 0.3 || (a.d < b.d ? a : b).k !== 1 || a.k === 2 || b.k === 2) continue;
        const f = frames[i],
          top = cut ? PARAPET - f.p[2] : arch ? CROWN : TOP;
        face(
          cut ? sh.ramp : arch || hidden ? sh.lid : sh.walls,
          [spot(f, lo * sd, FLOOR), spot(f, hi * sd, FLOOR), spot(f, hi * sd, top), spot(f, lo * sd, top)],
          along(f, a.d > b.d ? -5 : 5, ((lo + hi) / 2) * sd, 2),
          C.wall,
        );
      }
    // the mouth, seen from outside
    for (const [s, dir] of [
      [from, -1],
      [to, 1],
    ] as const) {
      const edge = s === from ? s < 0.05 && !!((w.m ?? 0) & 1) : s > l.len - 0.05 && !!((w.m ?? 0) & 2),
        next = parts.some((x) => x[2] === 3 && (Math.abs(x[0] - s) < 0.01 || Math.abs(x[1] - s) < 0.01));
      if (cut || !(edge || next)) continue;
      const f = frame(Math.max(0, Math.min(l.len, s))),
        view = (y: number, h: number) => along(f, dir * 20, y, h);
      for (const sd of [1, -1]) {
        const own = limit(sd === 1 ? w.l : w.r, s, s === from),
          other = limit(sd === 1 ? w.r : w.l, s, s === from),
          D = own.d,
          side = own.k === 1;
        if (box) {
          const hi = Math.max(TOP + 0.3, PARAPET - f.p[2]);
          if (side)
            face(
              sh.ramp,
              [
                spot(f, (D - BENCH) * sd, FLOOR),
                spot(f, D * sd, FLOOR),
                spot(f, D * sd, WALK),
                spot(f, (D - BENCH) * sd, WALK),
              ],
              view((D - BENCH / 2) * sd, 0.3),
              C.face,
            ); // the end of the walkway, which is higher than the one along the ramp
          face(
            sh.ramp,
            [spot(f, 0, TOP), spot(f, D * sd, TOP), spot(f, D * sd, hi), spot(f, 0, hi)],
            view(D * sd * 0.5, 4),
            C.head,
          );
          face(
            sh.ramp,
            [
              along(f, 0, 0, hi),
              along(f, 0, (D + (side ? 0.35 : 0)) * sd, hi),
              along(f, -dir * 0.5, (D + (side ? 0.35 : 0)) * sd, hi),
              along(f, -dir * 0.5, 0, hi),
            ],
            [f.p[0], f.p[1], 60],
            C.cope,
          );
          face(
            sh.street,
            [
              along(f, 0, 0, -f.p[2] - 0.12),
              along(f, 0, (D + (side ? 20 : 0)) * sd, -f.p[2] - 0.12),
              along(f, -dir * 2.5, (D + (side ? 20 : 0)) * sd, -f.p[2] - 0.12),
              along(f, -dir * 2.5, 0, -f.p[2] - 0.12),
            ],
            [f.p[0], f.p[1], 60],
            '#ffffff',
          );
        } else if (side) {
          // a ring of concrete around an arch, a plain frame around a cover
          const c = other.k === 1 ? 0 : -other.d,
            B = Math.max(0.02, thick?.(id, Math.max(0, Math.min(l.len, s)), D, sd as 1 | -1) ?? 1.3),
            top = (arch ? CROWN : TOP) + 1.4,
            q = (p: Pt) => spot(f, p[0] * sd, p[1]),
            put = (a: Pt, b: Pt, d: Pt, e: Pt) =>
              face(sh.gate, [q(a), q(b), q(d), q(e)], view(a[0] * sd, a[1]), C.head);
          {
            const g = frame(Math.max(0, Math.min(l.len, s - dir * 8))),
              wide = D + 70,
              see = (y: number) => {
                const v = spot(g, y * sd, 5);
                return [v[0] + g.n[1] * dir * 30, v[1] - g.n[0] * dir * 30, v[2]];
              },
              high = (y0: number, y1: number, h0: number, h1: number) =>
                face(
                  sh.hill,
                  [spot(g, y0 * sd, h0), spot(g, y1 * sd, h0), spot(g, y1 * sd, h1), spot(g, y0 * sd, h1)],
                  see(y0),
                  '#ffffff',
                );
            high(D + 0.4, wide, -30, 60);
            high(c, D + 0.4, TOP + 0.8, 60);
          }
          if (!arch) {
            put([D, FLOOR], [D + B, FLOOR], [D + B, top], [D, top]);
            put([c, TOP], [D, TOP], [D, top], [c, top]);
            continue;
          }
          put([D, FLOOR], [D + B, FLOOR], [D + B, SPRING], [D, SPRING]);
          let p: Pt = [D, SPRING],
            r: Pt = [D + B, SPRING];
          for (let j = 1; j <= ARCH; j++) {
            const t = (j / ARCH) * (Math.PI / 2),
              p2: Pt = [c + (D - c) * Math.cos(t), SPRING + (CROWN - SPRING) * Math.sin(t)],
              k = Math.tan(t),
              r2: Pt =
                j === ARCH
                  ? [c, top]
                  : k * (D + B - c) <= top - SPRING
                    ? [D + B, SPRING + k * (D + B - c)]
                    : [c + (top - SPRING) / k, top];
            if (r[0] === D + B && r2[0] < D + B && r[1] < top) put(r, [D + B, top], r2, r2);
            put(p, r, r2, p2);
            p = p2;
            r = r2;
          }
        }
      }
    }
    /** Calls `f` at every `gap` metres of the tunnel, not of the track. */
    const every = (gap: number, start: number, f: (s: number) => void) => {
      for (let i = 1; i < ways.length; i++) {
        const [s0, c0] = ways[i - 1],
          [s1, c1] = ways[i],
          lo = Math.min(c0, c1),
          hi = Math.max(c0, c1);
        if (hi - lo < 1e-6) continue;
        for (let k = Math.ceil((lo - start) / gap - 1e-9); k * gap + start < hi - 1e-6; k++) {
          const s = s0 + ((s1 - s0) * (k * gap + start - c0)) / (c1 - c0);
          if (s >= from - 1e-6 && s <= to + 1e-6) f(s);
        }
      }
    };
    if (cut) {
      // joints in the walls, a railing on top, and a drain between wall and track
      const stops: number[] = [];
      every(12, 0, (s) => {
        if (s > from + 0.3 && s < to - 0.3) stops.push(s);
      });
      const ends = [from, ...stops.sort((x, y) => x - y), to];
      for (const sd of [1, -1] as const) {
        const own = sd === 1 ? w.l : w.r;
        for (let i = 1; i < ends.length; i++) {
          const s = ends[i - 1],
            e = ends[i],
            q = limit(own, s, true),
            r = limit(own, e, false);
          if (q.k !== 1) continue;
          const f = beside(frame(s), sd),
            g = beside(frame(e), sd),
            top = PARAPET - f.p[2],
            end = PARAPET - g.p[2];
          if (i > 1 && top > 1.6)
            block(sh.ramp, f, -0.03, 0.03, (q.d - 0.012) * sd, (q.d + 0.02) * sd, FLOOR + 0.32, top, C.face, false);
          if (r.k !== 1 || Math.abs(r.d - q.d) > 0.5) continue;
          for (const h of [0.5, 1]) {
            const a = (f_: Frame, d: number, up: number, y: number, v: number) =>
                spot(f_, (d + 0.17 + y) * sd, up + h + v),
              away = spot(f, (q.d - 6) * sd, top + h);
            face(
              sh.ramp,
              [
                a(f, q.d, top, 0, -0.025),
                a(g, r.d, end, 0, -0.025),
                a(g, r.d, end, 0, 0.025),
                a(f, q.d, top, 0, 0.025),
              ],
              away,
              C.tray,
            );
            face(
              sh.ramp,
              [
                a(f, q.d, top, -0.025, 0),
                a(g, r.d, end, -0.025, 0),
                a(g, r.d, end, 0.025, 0),
                a(f, q.d, top, 0.025, 0),
              ],
              [f.p[0], f.p[1], 60],
              C.tray,
            );
            face(
              sh.ramp,
              [
                a(f, q.d, top, 0.01, -0.025),
                a(g, r.d, end, 0.01, -0.025),
                a(g, r.d, end, 0.01, 0.025),
                a(f, q.d, top, 0.01, 0.025),
              ],
              spot(f, (q.d + 8) * sd, top + h),
              C.tray,
            );
          }
        }
        every(2.4, 0, (s) => {
          const q = limit(own, s, true);
          if (q.k !== 1) return;
          const v = beside(frame(s), sd),
            t = PARAPET - v.p[2];
          block(sh.ramp, v, -0.025, 0.025, (q.d + 0.145) * sd, (q.d + 0.195) * sd, t, t + 1.02, C.tray, true);
        });
      }
      continue;
    }
    // lamps, columns and the holders of the overhead line, every few metres
    every(arch ? 24 : 12, 6, (s) => {
      const mid = frame(s);
      for (const sd of [1, -1] as const) {
        const q = limit(sd === 1 ? w.l : w.r, s, true),
          f = beside(mid, sd);
        if (q.k === 1) {
          const y = q.d * sd,
            h = arch ? SPRING - 0.15 : 4.15;
          block(hidden || arch ? sh.lid : sh.lamps, f, -0.65, 0.65, y - sd * 0.16, y - sd * 0.02, h, h + 0.17, C.lamp);
          if (hidden || arch) block(sh.lamps, f, -0.62, 0.62, y - sd * 0.18, y - sd * 0.15, h + 0.02, h + 0.15, C.lamp);
        }
      }
    });
    if (box) {
      every(8, 4, (s) => {
        for (const sd of [1, -1]) {
          const q = limit(sd === 1 ? w.l : w.r, s, true);
          if (q.k === 3)
            block(
              sh.walls,
              frame(s),
              -0.55,
              0.55,
              (q.d - 0.28) * sd,
              (q.d + 0.28) * sd,
              FLOOR,
              TOP - 0.55,
              C.pillar,
              true,
            );
        }
      });
      every(8, 0, (s) => {
        const f = frame(s),
          room = Math.min(limit(w.l, s, true).d, 0.5);
        if (room < 0.3) return;
        block(sh.lid, f, -0.05, 0.05, room - 0.05, room + 0.05, 5.68, TOP, C.steel, true);
        block(sh.lid, f, -0.07, 0.07, room - 0.07, room + 0.07, 5.8, 6.04, C.glass, true);
        block(sh.lid, f, -0.03, 0.03, -0.1, room + 0.05, 5.68, 5.74, C.steel, true);
      });
    } else if (z.f.edges[id].n)
      for (let s = HOLD / 2; s < l.len - 5; s += HOLD)
        if (s >= from && s < to) {
          // two insulators hang from the roof and hold an arm with both wires
          const f = frame(s),
            top = arch ? CROWN : TOP + 0.4;
          block(sh.lid, f, -0.05, 0.05, 0.75, 0.85, LOW - 0.35, top, C.steel);
          for (const h of [LOW, WIRE + 0.22]) {
            block(sh.lid, f, -0.06, 0.06, 0.4, 0.75, h - 0.06, h + 0.06, C.glass);
            block(sh.lid, f, -0.02, 0.02, -0.05, 0.4, h - 0.02, h + 0.02, C.steel);
          }
        }
  }
}

/** An underground platform: a ceiling with a light strip along the edges and openings over the stairs, pillars, and a wall where no track runs behind it. */
export function hall(z: Zone, plat: number, o: Origin, sh: Shell) {
  const p = z.f.platforms[plat],
    flat = ([lon, lat]: [number, number]): [number, number] => {
      const q = o.local([mx(lon), my(lat), p.z]);
      return [q[0], q[1]];
    },
    ring = p.p.map(flat);
  if (Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01) ring.pop();
  const n = ring.length;
  if (n < 4) return;
  const base = p.z,
    roof = base + CLEAR,
    deck = base + DECK,
    here = low(z.f, plat, ring, flat),
    { look } = here;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area < 0) ring.reverse();
  const turn = 1; // counter-clockwise, so that its sides face outwards
  const at = (c: number[], u: number[], x: number, y: number): [number, number] => [
      c[0] + u[0] * x - u[1] * y,
      c[1] + u[1] * x + u[0] * y,
    ],
    holes = here.flights.map((f) => {
      const [a, b] = opening(f),
        w = f.w / 2 - 0.03;
      return {
        f,
        a: a - f.run / 2,
        b: b - f.run / 2,
        q: [
          at(f.c, f.u, a - f.run / 2, -w),
          at(f.c, f.u, a - f.run / 2, w),
          at(f.c, f.u, b - f.run / 2, w),
          at(f.c, f.u, b - f.run / 2, -w),
        ],
      };
    });
  sh.ceil.slab(
    ring.map((q) => [...q]),
    roof,
    TOP - CLEAR,
    C.hall,
    C.fascia,
  );
  const under = (out: number[][], cut: number[][][], h: number, hex: string) => {
    const b = sh.ceil,
      all = [...out, ...cut.flat()],
      from = b.n;
    for (const q of all) b.corner(q[0], q[1], h, 0, 0, -1, hex);
    const v = (l: number[][]) => l.map((q) => new Vector2(q[0], q[1]));
    for (const t of ShapeUtils.triangulateShape(v(out), cut.map(v))) b.tri(from + t[0], from + t[2], from + t[1]);
  };
  const dark = look.ceiling === 'dark',
    slats = look.ceiling === 'slats';
  under(
    ring,
    holes.map((h) => h.q),
    roof,
    dark ? '#2f3436' : slats ? '#8b9291' : '#dfe3e2',
  );
  for (const h of holes) {
    // the shaft a stair goes up through
    const top = deck + UP + 2.5,
      end = h.b + 2.4,
      w = h.f.w / 2 - 0.03,
      q = (x: number, y: number, z: number) => [...at(h.f.c, h.f.u, x, y), z],
      see = q((h.a + end) / 2, 0, (roof + top) / 2),
      put = (a: number[], b: number[], c: number[], d: number[], hex: string) => face(sh.ceil, [a, b, c, d], see, hex);
    for (const y of [w, -w]) {
      put(q(h.a, y, roof), q(h.b, y, roof), q(h.b, y, top), q(h.a, y, top), '#d5d9d8');
      put(q(h.b, y, deck + UP), q(end, y, deck + UP), q(end, y, top), q(h.b, y, top), '#d5d9d8');
    }
    put(q(end, -w, deck + UP), q(end, w, deck + UP), q(end, w, top), q(end, -w, top), '#e6e9e7');
    put(q(h.a, -w, roof), q(h.a, w, roof), q(h.a, w, top), q(h.a, -w, top), '#c9cdcc');
    put(q(h.a, -w, top), q(end, -w, top), q(end, w, top), q(h.a, w, top), '#e9ecea');
    for (const x of [0.35, 0.7]) {
      const c = h.a + (end - h.a) * x;
      face(
        sh.lamps,
        [
          q(c - 0.12, -w * 0.8, top - 0.03),
          q(c + 0.12, -w * 0.8, top - 0.03),
          q(c + 0.12, w * 0.8, top - 0.03),
          q(c - 0.12, w * 0.8, top - 0.03),
        ],
        see,
        C.lamp,
      );
    }
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.5) continue;
    const nx = (-(b[1] - a[1]) / l) * turn,
      ny = ((b[0] - a[0]) / l) * turn,
      q = (c: number[], d: number) => [c[0] + nx * d, c[1] + ny * d, roof - 0.06];
    face(sh.lamps, [q(a, 0.75), q(b, 0.75), q(b, 0.93), q(a, 0.93)], [a[0], a[1], base - 20], C.lamp);
  }
  {
    // slats along the ceiling, or lamps set into it in rows
    const cuts: { c: [number, number]; m: [number, number]; w: number }[] = [];
    for (let s = here.deck.lo + 1.5; s <= here.deck.hi - 1.4; s += 4) {
      const q = here.deck.cut(s);
      if (q) cuts.push({ c: q.c, m: [-q.u[1], q.u[0]], w: q.w });
    }
    const spot_ = (q: (typeof cuts)[number], y: number, h: number) => [q.c[0] + q.m[0] * y, q.c[1] + q.m[1] * y, h],
      open = (x: number[]) =>
        holes.some((h) => {
          const dx = x[0] - h.f.c[0],
            dy = x[1] - h.f.c[1],
            s = dx * h.f.u[0] + dy * h.f.u[1],
            y = Math.abs(-dx * h.f.u[1] + dy * h.f.u[0]);
          return s > h.a - 0.2 && s < h.b + 0.2 && y < h.f.w / 2 + 0.12;
        });
    const strip = (y: number, w: number, h: number, hex: string, to: Builder) => {
      for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1],
          b = cuts[i];
        if (Math.min(a.w, b.w) / 2 < Math.abs(y) + 1.1) continue;
        for (const [k, l] of [
          [0, 0.25],
          [0.25, 0.5],
          [0.5, 0.75],
          [0.75, 1],
        ] as const) {
          const e = (t: number, v: number) => {
            const p0 = spot_(a, v, h),
              p1 = spot_(b, v, h);
            return [0, 1, 2].map((j) => p0[j] + (p1[j] - p0[j]) * t);
          };
          if ([e(k, y - w), e(l, y + w), e((k + l) / 2, y)].some(open)) continue;
          face(to, [e(k, y - w), e(l, y - w), e(l, y + w), e(k, y + w)], [a.c[0], a.c[1], base], hex);
        }
      }
    };
    const widest = Math.max(0, ...cuts.map((q) => q.w)) / 2 - 1.1;
    if (slats || dark)
      for (let y = 0; y < widest; y += slats ? 0.34 : 0.3)
        for (const v of y ? [y, -y] : [0])
          strip(v, slats ? 0.125 : 0.04, roof - 0.05, slats ? '#e4e7e6' : '#6d7577', sh.ceil);
    if (dark) for (const v of [widest - 0.25, 0.25 - widest]) strip(v, 0.25, roof - 0.055, '#eef0ee', sh.ceil);
    for (let i = 1; i < cuts.length; i++)
      for (const y of cuts[i].w > 9
        ? [cuts[i].w * 0.27, -cuts[i].w * 0.27]
        : cuts[i].w > 5
          ? [cuts[i].w * 0.24, -cuts[i].w * 0.24]
          : [0]) {
        const q = cuts[i],
          u = [q.m[1], -q.m[0]],
          c = spot_(q, y, roof - 0.065),
          e = (x: number, v: number) => [c[0] + u[0] * x + q.m[0] * v, c[1] + u[1] * x + q.m[1] * v, c[2]];
        if ([e(-0.7, 0), e(0.7, 0), c].some(open)) continue;
        face(sh.lamps, [e(-0.62, -0.13), e(0.62, -0.13), e(0.62, 0.13), e(-0.62, 0.13)], [c[0], c[1], base], C.lamp);
      }
  }
  for (const line of p.b ?? [])
    for (let i = 1; i < line.length; i++) {
      const [a, b] = area < 0 ? [flat(line[i]), flat(line[i - 1])] : [flat(line[i - 1]), flat(line[i])],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        nx = (-(b[1] - a[1]) / l) * turn,
        ny = ((b[0] - a[0]) / l) * turn,
        see = [(a[0] + b[0]) / 2 + nx * 4, (a[1] + b[1]) / 2 + ny * 4, deck + 1.5],
        put = (h0: number, h1: number, hex: string) =>
          face(
            sh.hall,
            [
              [...a, h0],
              [...b, h0],
              [...b, h1],
              [...a, h1],
            ],
            see,
            hex,
          );
      put(deck, deck + 0.22, look.skirt);
      put(deck + 0.22, deck + 2.5, look.wall);
      put(deck + 2.5, deck + 2.68, look.band);
      put(deck + 2.68, roof, look.wall);
      const back = [(a[0] + b[0]) / 2 - nx * 4, (a[1] + b[1]) / 2 - ny * 4, base + 3];
      face(
        sh.lid,
        [
          [...a, base + FLOOR],
          [...b, base + FLOOR],
          [...b, roof],
          [...a, roof],
        ],
        back,
        C.wall,
      );
    }
  for (const {
    c: [x, y],
    u,
  } of here.pillars) {
    if (look.round) {
      // a round one
      const N = 14,
        r = PILLAR.y,
        post = (h0: number, h1: number, k: number, hex: string) => {
          for (let i = 0; i < N; i++) {
            const [a, b] = [i, i + 1].map((j) => [
              x + Math.cos((j * 2 * Math.PI) / N) * k,
              y + Math.sin((j * 2 * Math.PI) / N) * k,
            ]);
            face(
              sh.hall,
              [
                [...a, base + h0],
                [...b, base + h0],
                [...b, base + h1],
                [...a, base + h1],
              ],
              [((a[0] + b[0]) / 2) * 2 - x, ((a[1] + b[1]) / 2) * 2 - y, base + (h0 + h1) / 2],
              hex,
            );
          }
        };
      post(DECK, DECK + 0.16, r, look.skirt);
      post(DECK + 0.16, CLEAR, r - 0.02, look.pillar);
      continue;
    }
    const f: Frame = { p: [x, y, base], n: [-u[1], u[0]], s: 0, c: 0 };
    block(
      sh.hall,
      f,
      0.02 - PILLAR.x,
      PILLAR.x - 0.02,
      0.02 - PILLAR.y,
      PILLAR.y - 0.02,
      DECK + 0.1,
      CLEAR,
      look.pillar,
      true,
    );
    block(sh.hall, f, -PILLAR.x, PILLAR.x, -PILLAR.y, PILLAR.y, DECK, DECK + 0.2, look.skirt, true);
  }
}

/** Where the eye is, shared by everything lit for a ride through a tunnel. */
export const EYE = { value: new Vector3() };
/** The headlights of the train one rides in: 1 on, 0 off. */
export const BEAM = { value: 1 };
/** Light that falls out of the windows of the train one sits in. */
export const GLOW = { value: 0 };
/** Paint for the inside of a tunnel as the driver sees it: pools of light under the lamps, the train's own headlight near by, and darkness further on. */
export function inTunnel(
  map: Texture | null,
  side: Side = DoubleSide,
  shine = false,
  /** On a platform, under its many lamps. */ lit = false,
): ShaderMaterial {
  return new ShaderMaterial({
    side,
    uniforms: { eye: EYE, beam: BEAM, glow: GLOW, map: { value: map }, warm: { value: new Color('#fff4e2') } },
    defines: { ...(map ? { MAP: 1 } : {}), ...(shine ? { SHINE: 1 } : {}), ...(lit ? { LIT: 1 } : {}) },
    vertexShader:
      'attribute vec3 color; varying vec3 c; varying vec3 w; varying vec3 n; varying vec2 t; void main() { c = color; t = uv; n = normal; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform vec3 eye; uniform float beam; uniform float glow; uniform vec3 warm; uniform sampler2D map; varying vec3 c; varying vec3 w; varying vec3 n; varying vec2 t;
void main() {
  float d = distance(w, eye); vec3 k = c;
  #ifdef SHINE
  gl_FragColor = vec4(k * max(0.3, exp(-d / 420.0)), 1.0);
  #elif defined(LIT)
  vec3 v = abs(normalize(n)); float bright = n.z > 0.5 ? 0.9 : n.z < -0.5 ? 0.86 : 0.8 + 0.12 * v.x;
  gl_FragColor = vec4(k * bright * max(0.42, exp(-d / 520.0)), 1.0);
  #else
  #ifdef MAP
  k *= texture2D(map, t).rgb; float m = 0.5;
  #else
  float x = mod(t.y, 12.0), q = abs(x - 6.0), m = exp(-q * q / 7.0), e = min(x, 12.0 - x);
  if (t.x > 0.5) k *= 1.0 - 0.45 * (1.0 - smoothstep(0.03, 0.05 + fwidth(t.y), e)) / (1.0 + fwidth(t.y) * 14.0);
  #endif
  float up = normalize(n).z, shade = up > 0.5 ? 0.92 : up < -0.5 ? 0.66 : 0.86 + 0.1 * abs(normalize(n).x);
  float lamps = (0.16 + 0.34 * mix(m, 0.42, smoothstep(60.0, 220.0, d))) * exp(-d / 230.0), head = 0.3 * beam * exp(-d / 38.0);
  gl_FragColor = vec4(k * shade * (warm * (lamps + 0.3 * glow * exp(-d / 6.0)) + head), 1.0);
  #endif
  #include <colorspace_fragment>
}`,
  });
}
