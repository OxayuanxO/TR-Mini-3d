// Parts that many vehicles share: bogies, roof gear, underfloor boxes, couplers, gangways, doors and windows.
import { CREST } from './glyphs.ts';
import { Kit, M, round, tint, type Leaf, type Paint, type V2, type V3 } from './kit.ts';

export const mirror = (f: (s: 1 | -1) => void) => {
  f(1);
  f(-1);
};
/** Outline of the front view moved to the left (1) or right (-1) half. */
export const side = (p: V2[], s: 1 | -1): V2[] => p.map(([y, z]) => [y * s, z]);

// ---- sides -----------------------------------------------------------------------------------------------------------
/** One side window with its rubber frame. x is the middle. */
export function pane(
  k: Kit,
  x: number,
  w: number,
  z0: number,
  z1: number,
  r = 0.1,
  o: { frame?: Paint; edge?: number; glass?: Paint; view?: 'L' | 'R' | 'S' } = {},
) {
  const e = o.edge ?? 0.03,
    v = o.view ?? 'S';
  if (k.fine) k.rect(v, x - w / 2 - e, x + w / 2 + e, z0 - e, z1 + e, o.frame ?? M.rubber, r + e);
  k.rect(v, x - w / 2, x + w / 2, z0, z1, o.glass ?? M.glass, r);
  if (v === 'S') k.glass.push({ x, w, z0, z1, r });
}
/** A row of equal windows; far away they merge into one strip. */
export function panes(
  k: Kit,
  x0: number,
  x1: number,
  n: number,
  w: number,
  z0: number,
  z1: number,
  r = 0.1,
  o: Parameters<typeof pane>[6] = {},
) {
  if (k.lod === 2) {
    k.rect(o.view ?? 'S', x0, x1, z0, z1, o.glass ?? M.glass);
    return;
  }
  const step = n > 1 ? (x1 - x0 - w) / (n - 1) : 0;
  for (let i = 0; i < n; i++) pane(k, x0 + w / 2 + step * i, w, z0, z1, r, o);
}
/** Passenger door: one leaf or two, with windows, seams and a sill plate. `half` is the body half width. */
export function door(
  k: Kit,
  x: number,
  w: number,
  z0: number,
  z1: number,
  o: {
    m?: Paint;
    two?: boolean;
    win?: [number, number, number];
    r?: number;
    seam?: Paint;
    view?: 'L' | 'R' | 'S';
    frame?: Paint;
    half?: number;
    glass?: Paint;
    handle?: boolean;
    wr?: number;
    /** Passengers use it, so it opens at stations. */ opens?: Leaf['how'];
  } = {},
) {
  const v = o.view ?? 'S';
  if (k.lod === 2) return;
  if (o.opens) k.ways.push({ x, w, z0, z1, two: !!o.two, how: o.opens });
  if (o.frame) k.rect(v, x - w / 2 - 0.07, x + w / 2 + 0.07, z0, z1 + 0.07, o.frame, (o.r ?? 0.06) + 0.05);
  if (k.fine) k.rect(v, x - w / 2 - 0.022, x + w / 2 + 0.022, z0 - 0.01, z1 + 0.022, o.seam ?? M.rubber, o.r ?? 0.06);
  if (o.m) k.rect(v, x - w / 2, x + w / 2, z0, z1, o.m, o.r ?? 0.05);
  else if (k.fine) k.rect(v, x - w / 2, x + w / 2, z0, z1, tint('#e9ecec', 0.2), o.r ?? 0.05);
  const [ww, a, b] = o.win ?? [0.42, 1.9, 2.75];
  if (o.two) {
    if (k.fine) k.rect(v, x - 0.011, x + 0.011, z0, z1, M.rubber);
    for (const s of [-1, 1]) pane(k, x + (s * w) / 4, ww, a, b, 0.09, { view: v, glass: o.glass });
  } else pane(k, x, ww, a, b, o.wr ?? 0.14, { view: v, glass: o.glass });
  if (k.fine && o.half)
    for (const s of v === 'S' ? [1, -1] : v === 'L' ? [1] : [-1]) {
      k.box(
        x - w / 2,
        x + w / 2,
        s > 0 ? o.half - 0.02 : -o.half - 0.05,
        s > 0 ? o.half + 0.05 : -o.half + 0.02,
        z0 - 0.05,
        z0 - 0.015,
        M.grey,
      );
      if (o.handle) {
        const from = k.tris.length,
          dir = x >= 0 ? -1 : 1;
        k.box(
          x + w / 2 - 0.13,
          x + w / 2 - 0.1,
          s > 0 ? o.half : -o.half - 0.025,
          s > 0 ? o.half + 0.025 : -o.half,
          1.75,
          2.0,
          M.bright,
        );
        if (o.opens)
          for (const t of k.tris.slice(from))
            t.leaf = {
              side: s as 1 | -1,
              how: o.opens,
              dir,
              far: o.opens === 'swing' ? x + (dir * w) / 2 : o.opens === 'pocket' ? w * 0.95 : w,
            };
      }
    }
}
/** Louvres on a vertical side plane at y = ±half. */
export function louvre(
  k: Kit,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  half: number,
  n: number,
  m: Paint = M.dark,
  flat = true,
) {
  if (!k.fine) return;
  const h = (z1 - z0) / n;
  for (const s of [1, -1])
    for (let i = 0; i < n; i++) {
      const a = z0 + h * (i + 0.18),
        b = z0 + h * (i + 0.72),
        y = s * (half + 0.006);
      if (flat) k.quad([x0, y, a], [x1, y, a], [x1, y, b], [x0, y, b], m);
    }
}

// ---- underneath ------------------------------------------------------------------------------------------------------
export type BogieKind = 'emu' | 'express' | 'coach' | 'old' | 'co' | 'diesel' | 'a1a' | 'steel';
/** A bogie around its own pivot, axles across. */
export function bogie(k: Kit, kind: BogieKind) {
  const co = kind === 'co' || kind === 'a1a',
    base = { emu: 2.2, express: 2.1, coach: 2.2, old: 2.3, steel: 2.2, co: 3.5, diesel: 2.1, a1a: 3.2 }[kind],
    R = { emu: 0.43, express: 0.43, coach: 0.43, old: 0.43, steel: 0.43, co: 0.535, diesel: 0.43, a1a: 0.46 }[kind],
    axles = co ? [-base / 2, 0, base / 2] : [-base / 2, base / 2],
    modern = kind === 'emu' || kind === 'express' || kind === 'steel' || kind === 'diesel';
  const frame = {
      emu: tint('#62696d', 0.12),
      express: tint('#6c7377', 0.14),
      coach: tint('#3f4447', 0.1),
      old: tint('#2d3134', 0.08),
      steel: tint('#545b5f', 0.12),
      co: tint('#3a3f43', 0.1),
      diesel: tint('#4d5357', 0.1),
      a1a: tint('#26292c', 0.08),
    }[kind],
    tread = tint('#a8aeb0', 0.6),
    web = tint('#4a4542', 0.14),
    box = tint('#5b6165', 0.14);
  for (const x of axles) {
    if (!k.fine) {
      for (const s of [1, -1]) k.rod([x, s * 0.5, R], [x, s * 0.64, R], R, web, 12);
      continue;
    }
    k.rod([x, -1.0, R], [x, 1.0, R], 0.07, M.iron, 8);
    for (const s of [1, -1]) {
      // flange, tread, dished web, hub
      k.rod([x, s * 0.487, R], [x, s * 0.516, R], R + 0.028, M.iron, 26);
      k.rod([x, s * 0.516, R], [x, s * 0.626, R], R, tread, 26, R - 0.005, null);
      k.rod([x, s * 0.6, R], [x, s * 0.6261, R], R - 0.001, tread, 26, R - 0.004, null);
      const ring = (r0: number, y0: number, r1: number, y1: number, m: Paint) => {
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * 2 * Math.PI,
            b = ((i + 1) / 26) * 2 * Math.PI,
            P = (t: number, r: number, y: number): V3 => [x + r * Math.cos(t), s * y, R + r * Math.sin(t)];
          k.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), m);
        }
      };
      ring(R - 0.005, 0.626, R - 0.06, 0.624, tread);
      ring(R - 0.06, 0.624, R - 0.11, 0.585, web);
      ring(R - 0.11, 0.585, 0.15, 0.6, web);
      k.rod([x, s * 0.58, R], [x, s * 0.68, R], 0.14, M.iron, 12, 0.115);
      // axle box hung under the frame, with its cover and springs
      const y = s * 0.96;
      k.prism(
        round(x - 0.15, x + 0.15, R - 0.15, R + 0.15, 0.07),
        Math.min(y - s * 0.11, y + s * 0.09),
        Math.max(y - s * 0.11, y + s * 0.09),
        box,
      );
      k.rod([x, y + s * 0.09, R], [x, y + s * 0.125, R], 0.1, M.grey, 14, 0.085);
      k.rod([x, y + s * 0.125, R], [x, y + s * 0.14, R], 0.04, M.dark, 8);
      if (modern) {
        k.rod([x, y, R + 0.14], [x, y, R + 0.3], 0.1, M.black, 12);
        const q = x - Math.sign(x) * 0.26;
        k.box(
          Math.min(x, q),
          Math.max(x, q),
          Math.min(y - s * 0.05, y + s * 0.05),
          Math.max(y - s * 0.05, y + s * 0.05),
          R - 0.06,
          R + 0.05,
          box,
        );
      } else
        for (const q of [-0.25, 0.25]) {
          for (let i = 0; i < 5; i++)
            k.rod([x + q, y, R - 0.08 + i * 0.068], [x + q, y, R - 0.045 + i * 0.068], 0.083, M.iron, 10);
          k.box(
            x + Math.min(q, 0),
            x + Math.max(q, 0),
            Math.min(y - s * 0.06, y + s * 0.06),
            Math.max(y - s * 0.06, y + s * 0.06),
            R - 0.12,
            R - 0.08,
            box,
          );
        }
    }
  }
  const L = base / 2,
    top = R + 0.36;
  for (const s of [1, -1]) {
    const a = s > 0 ? 0.88 : -1.03,
      b = s > 0 ? 1.03 : -0.88,
      piece = (p: V2[]) => k.prism(p, a, b, frame);
    if (!k.fine) {
      k.box(-L - 0.35, L + 0.35, a, b, R - 0.05, top, frame);
      continue;
    }
    if (co) {
      k.box(-L - 0.4, L + 0.4, a, b, top - 0.1, top + 0.06, frame);
      for (const x of axles)
        piece([
          [x - 0.42, top - 0.08],
          [x + 0.42, top - 0.08],
          [x + 0.3, top - 0.2],
          [x - 0.3, top - 0.2],
        ]);
      for (const x of [-L / 2, L / 2]) {
        k.rod([x, s * 0.97, top + 0.04], [x, s * 0.97, top + 0.34], 0.17, M.dark, 14);
        k.box(x - 0.26, x + 0.26, a, b, R - 0.02, top - 0.1, frame);
        k.rod([x + 0.34, s * 1.1, R], [x + 0.34, s * 1.1, top + 0.25], 0.035, M.grey, 6);
      }
    } else {
      // side frame: raised over the axle boxes, dropped in the middle
      for (const q of [-1, 1]) {
        piece([
          [q * (L + 0.4), top - 0.03],
          [q * (L + 0.32), top + 0.02],
          [q * (L - 0.3), top + 0.02],
          [q * (L - 0.36), top - 0.15],
          [q * (L + 0.4), top - 0.13],
        ]);
        piece([
          [q * (L - 0.3), top + 0.02],
          [q * 0.42, R + 0.1],
          [q * 0.42, R - 0.08],
          [q * (L - 0.36), top - 0.15],
        ]);
      }
      piece([
        [-0.42, R + 0.1],
        [0.42, R + 0.1],
        [0.42, R - 0.08],
        [-0.42, R - 0.08],
      ]);
      if (modern) {
        k.rod([0, s * 0.95, R + 0.1], [0, s * 0.95, R + 0.18], 0.27, frame, 18);
        k.rod([0, s * 0.95, R + 0.18], [0, s * 0.95, R + 0.24], 0.22, M.black, 18, 0.27);
        k.rod([0, s * 0.95, R + 0.24], [0, s * 0.95, R + 0.4], 0.27, M.black, 18, 0.2);
        k.rod([0, s * 0.95, R + 0.4], [0, s * 0.95, R + 0.46], 0.24, frame, 18);
        k.pipe(
          [
            [0.4, s * 1.1, R + 0.02],
            [0.4, s * 1.1, R + 0.46],
          ],
          0.034,
          M.grey,
          8,
        );
        k.pipe(
          [
            [-0.95, s * 1.08, top + 0.06],
            [-0.3, s * 1.08, R + 0.4],
          ],
          0.028,
          M.grey,
          6,
        );
      } else {
        for (const x of [-0.3, 0.3])
          for (let i = 0; i < 5; i++)
            k.rod([x, s * 0.97, R - 0.06 + i * 0.075], [x, s * 0.97, R - 0.02 + i * 0.075], 0.115, M.iron, 12);
        k.box(-0.6, 0.6, a, b, R - 0.17, R - 0.1, M.iron);
        k.box(-0.62, 0.62, a, b, R + 0.3, R + 0.38, frame);
        for (const x of [-0.54, 0.54])
          k.pipe(
            [
              [x, s * 1.06, R - 0.16],
              [x, s * 1.06, R + 0.36],
            ],
            0.022,
            M.grey,
            5,
          );
      }
    }
    // brake blocks beside the wheels
    for (const x of axles)
      if (x !== 0) {
        const q = x - Math.sign(x) * (R + 0.07);
        k.box(q - 0.05, q + 0.05, Math.min(s * 0.5, s * 0.64), Math.max(s * 0.5, s * 0.64), R - 0.14, R + 0.12, M.iron);
        k.pipe(
          [
            [q, s * 0.57, R + 0.1],
            [q, s * 0.57, R + 0.38],
          ],
          0.02,
          M.iron,
          5,
        );
      }
  }
  if (k.fine) {
    k.box(-0.24, 0.24, -0.9, 0.9, R + 0.0, R + 0.2, frame);
    for (const x of axles) {
      const q = x === 0 ? 0.42 : x - Math.sign(x) * 0.44;
      k.rod([q, -0.42, R + 0.02], [q, 0.3, R + 0.02], 0.22, M.dark, 12);
      k.rod([x, 0.3, R], [x, 0.44, R], 0.28, M.dark, 12);
    }
  }
}
/** Underfloor equipment: boxes and tanks between the bogies, [x0, x1, kind]. Kinds: b box, g box with grille, t tank, w two tanks, e open frame. */
export function under(
  k: Kit,
  items: [number, number, 'b' | 'g' | 't' | 'w' | 'e'][],
  z1 = 0.98,
  m: Paint = M.under,
  half = 1.28,
  low = 0.34,
) {
  if (k.lod === 2) return;
  for (const [a, b, t] of items) {
    if (t === 't' || t === 'w') {
      if (!k.fine) {
        k.box(a, b, -half + 0.2, half - 0.2, low + 0.1, z1, m);
        continue;
      }
      const r = t === 't' ? 0.3 : 0.2;
      for (const s of [1, -1])
        for (const dz of t === 'w' ? [0, 0.42] : [0]) {
          k.rod(
            [a + 0.06, s * (half - r), low + 0.06 + r + dz * 0.9],
            [b - 0.06, s * (half - r), low + 0.06 + r + dz * 0.9],
            r,
            M.grey,
            12,
          );
        }
      continue;
    }
    if (t === 'e') {
      if (k.fine)
        for (const s of [1, -1]) {
          k.pipe(
            [
              [a, s * half * 0.9, 0.75],
              [b, s * half * 0.9, 0.75],
            ],
            0.04,
            M.dark,
          );
          k.pipe(
            [
              [a, s * half * 0.8, 0.6],
              [b, s * half * 0.8, 0.6],
            ],
            0.03,
            M.grey,
          );
          k.box(
            (a + b) / 2 - 0.25,
            (a + b) / 2 + 0.25,
            s > 0 ? half - 0.5 : -half + 0.15,
            s > 0 ? half - 0.15 : -half + 0.5,
            0.5,
            z1,
            M.dark,
          );
        }
      continue;
    }
    if (!k.fine) {
      k.box(a, b, -half, half, low, z1, m);
      continue;
    }
    k.hip(a, b, -half, half, low, z1, 0, 0, m);
    k.box(a + 0.03, b - 0.03, -half - 0.015, half + 0.015, low + 0.06, low + 0.1, M.dark);
    const n = Math.max(1, Math.round((b - a) / 0.75)),
      w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const x0 = a + w * i + 0.05,
        x1 = a + w * (i + 1) - 0.05;
      if (t === 'g') louvre(k, x0, x1, low + 0.16, z1 - 0.1, half, 6);
      else
        for (const s of [1, -1]) {
          const y = s * (half + 0.012);
          k.box(x0, x1, Math.min(y, y - s * 0.02), Math.max(y, y - s * 0.02), low + 0.16, z1 - 0.1, m);
          k.box(
            (x0 + x1) / 2 - 0.05,
            (x0 + x1) / 2 + 0.05,
            Math.min(y, y + s * 0.015),
            Math.max(y, y + s * 0.015),
            low + 0.3,
            low + 0.34,
            M.pale,
          );
        }
    }
  }
  if (k.fine)
    for (const s of [1, -1])
      k.pipe(
        [
          [items[0][0] - 1.2, s * 1.05, z1 - 0.06],
          [items.at(-1)![1] + 1.2, s * 1.05, z1 - 0.06],
        ],
        0.028,
        M.dark,
      );
}
/** Wheels for mid-distance cars, where separate bogies are not worth it. */
export function farBogies(k: Kit, xs: number[], wheelbase = 2.2, axles = 2) {
  for (const x of xs) {
    for (let i = 0; i < axles; i++) {
      const q = x - wheelbase / 2 + (wheelbase * i) / (axles - 1);
      for (const s of [1, -1]) k.rod([q, s * 0.5, 0.44], [q, s * 0.68, 0.44], 0.44, M.dark, 12);
    }
    k.box(x - wheelbase / 2 - 0.3, x + wheelbase / 2 + 0.3, -1, 1, 0.42, 0.95, M.under);
  }
}

// ---- ends ------------------------------------------------------------------------------------------------------------
/** Gangway bellows, end door frame, coupler and cables at the end x (dir = +1 front, -1 back). */
export function gangway(
  k: Kit,
  x: number,
  dir: 1 | -1,
  top = 3.15,
  o: { w?: number; m?: Paint; reach?: number; plug?: boolean } = {},
) {
  const w = o.w ?? 0.62,
    r = o.reach ?? 0.27,
    a = dir > 0 ? x - 0.04 : x - r,
    b = dir > 0 ? x + r : x + 0.04;
  if (k.lod === 2) {
    k.box(a, b, -w, w, 1.0, top, M.black);
    return;
  }
  const ring = (g: number, x0: number, x1: number, m: Paint) =>
    k.plate(round(-w - g, w + g, 1.0 - g * 0.5, top + g, 0.14, k.fine ? 3 : 0), x0, x1, m);
  if (k.fine) {
    const n = 4,
      s = (b - a) / n;
    for (let i = 0; i < n; i++) {
      ring(0.06, a + s * i, a + s * (i + 0.55), o.m ?? M.black);
      ring(0, a + s * (i + 0.5), a + s * (i + 1), o.m ?? M.black);
    }
  } else ring(0.04, a, b, o.m ?? M.black);
  coupler(k, x, dir, 0.3);
  if (k.fine)
    for (const s of [1, -1]) {
      k.pipe(
        [
          [x, s * 0.95, 1.15],
          [x + dir * 0.22, s * 0.95, 0.86],
          [x + dir * 0.3, s * 0.95, 0.84],
        ],
        0.035,
        M.black,
      );
      k.pipe(
        [
          [x, s * 0.8, 1.1],
          [x + dir * 0.2, s * 0.8, 0.8],
          [x + dir * 0.3, s * 0.8, 0.78],
        ],
        0.028,
        M.dark,
      );
      k.pipe(
        [
          [x + dir * 0.04, s * 1.3, 1.2],
          [x + dir * 0.04, s * 1.3, 3.0],
        ],
        0.018,
        M.grey,
        4,
      );
    }
}
export function coupler(k: Kit, x: number, dir: 1 | -1, reach = 0.45, z = 0.88) {
  if (k.lod === 2) return;
  const X = (d: number) => x + dir * d,
    b = (p: number, q: number, w: number, h: number, m: Paint) =>
      k.box(Math.min(X(p), X(q)), Math.max(X(p), X(q)), -w, w, z - h, z + h, m);
  b(-0.6, reach - 0.2, 0.09, 0.09, M.iron);
  b(reach - 0.24, reach, 0.16, 0.17, M.iron);
  if (k.fine) {
    b(reach - 0.05, reach + 0.03, 0.1, 0.13, M.dark);
    k.pipe(
      [
        [X(reach - 0.18), -0.1, z - 0.17],
        [X(reach - 0.18), 0.28, z - 0.24],
        [X(reach - 0.3), 0.6, z - 0.2],
      ],
      0.02,
      M.grey,
      4,
    );
  }
}
const YEL = tint('#f0c21c', 0.18);
const area2 = (q: V2[]) =>
  q.reduce((a, p, i) => a + p[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * p[1], 0);
/** Keeps the part of an outline on one side of the centre line. */
const half = (q: V2[], s: number): V2[] => {
  const r: V2[] = [];
  q.forEach((p, i) => {
    const c = q[(i + 1) % q.length],
      u = p[0] * s,
      v = c[0] * s;
    if (u >= 0) r.push(p);
    if (u * v < 0) {
      const t = u / (u - v);
      r.push([0, p[1] + (c[1] - p[1]) * t]);
    }
  });
  return r;
};
/** Yellow and black warning stripes on a plate that leans across the front, between y0 and y1. */
export function chevrons(k: Kit, x: number, pts: V2[], back: number, dark = M.black) {
  k.plate(pts, x - back, x, dark);
  if (k.lod === 2) return;
  const z0 = Math.min(...pts.map((p) => p[1])),
    z1 = Math.max(...pts.map((p) => p[1])),
    clip = (q: V2[]): V2[] => {
      let out = q;
      const n = pts.length,
        area = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * p[1], 0);
      for (let i = 0; i < n; i++) {
        const a = pts[i],
          b = pts[(i + 1) % n],
          f = (p: V2) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * Math.sign(area),
          r: V2[] = [];
        out.forEach((p, j) => {
          const c = out[(j + 1) % out.length],
            u = f(p),
            v = f(c);
          if (u >= 0) r.push(p);
          if (u * v < 0) {
            const t = u / (u - v);
            r.push([p[0] + (c[0] - p[0]) * t, p[1] + (c[1] - p[1]) * t]);
          }
        });
        out = r;
        if (out.length < 3) return [];
      }
      return out;
    };
  const step = 0.36,
    lean = z1 - z0;
  for (let i = -1; i < 7; i++)
    mirror((s) => {
      const a = i * step + 0.02,
        q = clip(
          half(
            side(
              [
                [a, z1],
                [a + step / 2, z1],
                [a + step / 2 - lean, z0],
                [a - lean, z0],
              ],
              s,
            ),
            s,
          ),
        );
      if (q.length > 2) {
        const p = q.map((p): V3 => [x + 0.006, ...p]);
        k.poly(area2(q) > 0 ? p : p.reverse(), YEL);
      }
    });
}
/** Hoses hanging beside an exposed coupler. */
export function hoses(k: Kit, x: number, ys: number[], z = 0.95, m: Paint = M.black) {
  if (k.fine)
    for (const y of ys)
      k.pipe(
        [
          [x - 0.05, y, z + 0.08],
          [x + 0.1, y, z + 0.06],
          [x + 0.17, y, z - 0.12],
          [x + 0.13, y * 0.94, z - 0.34],
          [x + 0.02, y * 0.88, z - 0.42],
        ],
        0.028,
        m,
        5,
      );
}
/** Snow plough / obstacle deflector under a front. */
export function plough(
  k: Kit,
  x: number,
  w: number,
  z0: number,
  z1: number,
  m: Paint,
  o: { back?: number; lean?: number; dir?: 1 | -1 } = {},
) {
  const d = o.dir ?? 1,
    back = o.back ?? 0.5,
    lean = o.lean ?? 0.12,
    p = (a: number, y: number, z: number): V3 => [x + d * a, y, z];
  for (const s of [1, -1]) {
    k.quad(p(0, 0, z0), p(-back, s * w, z0), p(-back - lean, s * w, z1), p(-lean, 0, z1), m);
    k.quad(p(-0.05, 0, z0), p(-back - 0.05, s * w, z0), p(-back - lean - 0.05, s * w, z1), p(-lean - 0.05, 0, z1), m);
  }
}
/** Emblem and number of a car on both sides, one above the other as on the real ones. */
export function plateOf(k: Kit, no: string, x: number, z: number, w: number, m: Paint, d = 0.4, h = 0.13) {
  if (!k.fine) return;
  k.letters(CREST, x, z + h * 0.7 + d / 2, w, d, m);
  if (no) k.letters(no, x, z, w, h, m);
}
/** The TR mark of the company on the front of a car: its middle, height and colour. */
export function trMark(k: Kit, y: number, z: number, h: number, m: Paint, when?: (c: V3, n: V3) => boolean) {
  if (!k.fine) return;
  for (const q of [
    [
      [665, 178],
      [802, 176],
      [802, 197],
      [683, 197],
    ],
    [
      [802, 176],
      [815, 179],
      [827, 191],
      [802, 197],
    ],
    [
      [802, 197],
      [827, 191],
      [822, 208],
      [808, 222],
      [796, 212],
    ],
    [
      [742, 212],
      [797, 212],
      [808, 222],
      [796, 228],
      [731, 228],
    ],
    [
      [737, 228],
      [768, 228],
      [804, 265],
      [775, 265],
    ],
    [
      [703, 210],
      [728, 210],
      [690, 264],
      [657, 264],
    ],
  ] as V2[][])
    k.paint(
      'F',
      q.map(([a, b]): V2 => [y + ((a - 742) / 89) * h, z - ((b - 220) / 89) * h]),
      m,
      when,
    );
}
/** Windscreen wiper lying on the shell, from pivot to tip in the front view. */
export function wiper(k: Kit, a: V2, b: V2, blade = 0.5, dir: 1 | -1 = 1) {
  if (!k.fine) return;
  const X = (p: V2) => k.hit(p[0], p[1], dir) + dir * 0.035,
    mid: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    u: V2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
    p: V2 = [b[0] - u[0] * blade * 0.6 - u[1] * 0.03, b[1] - u[1] * blade * 0.6 + u[0] * 0.03],
    q: V2 = [b[0] + u[0] * blade * 0.4 - u[1] * 0.03, b[1] + u[1] * blade * 0.4 + u[0] * 0.03];
  k.pipe(
    [
      [X(a), ...a],
      [X(mid) + dir * 0.015, ...mid],
      [X(b), ...b],
    ],
    0.013,
    M.black,
    4,
  );
  k.pipe(
    [
      [X(p) - dir * 0.01, ...p],
      [X(q) - dir * 0.01, ...q],
    ],
    0.017,
    M.black,
    4,
  );
}
/** Round lamp: rim and lens, square to the shell where it sits. w = white in front, r = red at the tail, b = both, o = unlit. */
export function lamp(
  k: Kit,
  y: number,
  z: number,
  r: number,
  kind: 'w' | 'r' | 'b' | 'o',
  o: { dir?: 1 | -1; rim?: Paint; out?: number; x?: number } = {},
) {
  if (k.lod === 2) return;
  const d = o.dir ?? 1,
    out = o.out ?? 0.012,
    m = kind === 'w' ? M.lamp : kind === 'r' ? M.tail : kind === 'b' ? M.both : tint('#8f979b', 0.8);
  let x = o.x ?? 0,
    n: V3 = [d, 0, 0];
  if (o.x === undefined) {
    const e = 0.05;
    x = k.hit(y, z, d);
    const a = k.hit(y + e, z, d),
      b = k.hit(y - e, z, d),
      u = k.hit(y, z + e, d),
      v = k.hit(y, z - e, d);
    const gy = a && b ? (a - b) / (2 * e) : 0,
      gz = u && v ? (u - v) / (2 * e) : 0,
      l = Math.hypot(1, gy, gz);
    n = [d / l, (-gy * d) / l, (-gz * d) / l];
  }
  const p = (q: number): V3 => [x + n[0] * q, y + n[1] * q, z + n[2] * q];
  if (k.fine) k.rod(p(-0.06), p(out), r * 1.2, o.rim ?? M.grey, 16);
  k.rod(p(-0.05), p(out + 0.008), r, m, 16);
}

// ---- roof ------------------------------------------------------------------------------------------------------------
/** Roof air conditioner with sloping sides and fans. */
export function cooler(
  k: Kit,
  x0: number,
  x1: number,
  w: number,
  z: number,
  h: number,
  m: Paint,
  o: { dx?: number; dy?: number; fans?: number; slats?: boolean; top?: Paint; fanM?: Paint } = {},
) {
  const dx = o.dx ?? 0.35,
    dy = o.dy ?? 0.16;
  k.hip(x0, x1, -w, w, z, z + h, dx, dy, m, o.top ?? m);
  if (!k.fine) return;
  const n = o.fans ?? 2,
    span = (x1 - x0 - 2 * dx) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + dx + span * (i + 0.5),
      r = Math.min(span * 0.36, w - dy - 0.12);
    k.rod([x, 0, z + h], [x, 0, z + h + 0.03], r + 0.04, M.grey, 16);
    k.disc([x, 0, z + h + 0.03], r, [0, 0, 1], o.fanM ?? M.dark, 16, 0.006);
    for (const a of [0, 1, 2]) {
      const t = (a * Math.PI) / 3,
        c = Math.cos(t) * r,
        s = Math.sin(t) * r;
      k.pipe(
        [
          [x - c, -s, z + h + 0.045],
          [x + c, s, z + h + 0.045],
        ],
        0.011,
        M.grey,
        4,
      );
    }
  }
  if (o.slats !== false)
    for (const s of [1, -1])
      for (let i = 0; i < 5; i++) {
        const t = 0.2 + i * 0.14,
          y = s * (w - dy * t + 0.008),
          y2 = s * (w - dy * (t + 0.07) + 0.008),
          q = dx * t + 0.12;
        k.quad(
          [x0 + q, y, z + h * t],
          [x1 - q, y, z + h * t],
          [x1 - q, y2, z + h * (t + 0.07)],
          [x0 + q, y2, z + h * (t + 0.07)],
          M.dark,
        );
      }
}
/** Single-arm pantograph; the knee points towards `dir`. Raised ones reach the wire. */
export function pantograph(
  k: Kit,
  x: number,
  z: number,
  dir: 1 | -1,
  up = true,
  m: Paint = tint('#8d9396', 0.3),
  reach = 4.98,
) {
  if (k.lod === 2) {
    k.box(x - 0.8, x + 0.8, -0.5, 0.5, z + 0.1, z + 0.3, M.dark);
    return;
  }
  const w = 0.52,
    b = z + 0.3,
    X = (d: number) => x + dir * d;
  for (const sx of [-0.62, 0.62])
    for (const s of [1, -1]) {
      for (let i = 0; i < (k.fine ? 3 : 1); i++)
        k.rod([x + sx, s * w, z + i * 0.085], [x + sx, s * w, z + 0.06 + i * 0.085], 0.075, M.clay, 8);
      k.rod([x + sx, s * w, z], [x + sx, s * w, b], 0.04, M.clay, 6);
    }
  k.pipe(
    [
      [x - 0.75, w, b],
      [x + 0.75, w, b],
    ],
    0.035,
    m,
  );
  k.pipe(
    [
      [x - 0.75, -w, b],
      [x + 0.75, -w, b],
    ],
    0.035,
    m,
  );
  for (const q of [-0.62, 0.62])
    k.pipe(
      [
        [x + q, -w, b],
        [x + q, w, b],
      ],
      0.035,
      m,
    );
  const knee: V3 = up ? [X(0.95), 0, b + (reach - b) * 0.5] : [X(1.15), 0, b + 0.14],
    head: V3 = up ? [X(-0.35), 0, reach - 0.1] : [X(-0.75), 0, b + 0.26],
    foot: V3 = [X(-0.5), 0, b];
  k.rod(foot, knee, 0.055, m, 8, 0.045);
  k.pipe(
    [
      [X(-0.25), 0.1, b],
      [knee[0] + dir * 0.1, 0, knee[2] - 0.12],
    ],
    0.018,
    M.grey,
    4,
  );
  for (const s of [1, -1])
    k.pipe(
      [
        [knee[0], s * 0.07, knee[2]],
        [head[0], s * 0.36, head[2]],
      ],
      0.024,
      m,
    );
  k.pipe(
    [
      [knee[0] - dir * 0.06, 0, knee[2] - 0.05],
      [head[0], 0, head[2] - 0.07],
    ],
    0.012,
    M.grey,
    4,
  );
  for (const q of [-0.16, 0.16]) {
    const h = head[2] + 0.1;
    k.pipe(
      [
        [head[0] + q, -0.82, h - 0.17],
        [head[0] + q, -0.66, h - 0.04],
        [head[0] + q, -0.5, h],
        [head[0] + q, 0.5, h],
        [head[0] + q, 0.66, h - 0.04],
        [head[0] + q, 0.82, h - 0.17],
      ],
      0.024,
      M.copper,
      5,
    );
  }
  k.pipe(
    [
      [head[0], -0.36, head[2]],
      [head[0], 0.36, head[2]],
    ],
    0.022,
    m,
    4,
  );
}
/** Stack of porcelain insulators. */
export function insulator(k: Kit, x: number, y: number, z: number, h = 0.3, m: Paint = M.clay) {
  if (k.fine) {
    k.rod([x, y, z], [x, y, z + h], 0.035, m, 6);
    for (let i = 0; i < 4; i++)
      k.rod([x, y, z + (h * (i + 0.2)) / 4], [x, y, z + (h * (i + 0.62)) / 4], 0.085, m, 9, 0.06);
  } else if (k.lod === 1) k.rod([x, y, z], [x, y, z + h], 0.07, m, 6);
}
/** High-voltage line on the roof with insulators, and a breaker box. */
export function highVoltage(k: Kit, x0: number, x1: number, z: number, y = 0, n = 4) {
  if (k.lod === 2) return;
  for (let i = 0; i < n; i++) insulator(k, x0 + ((x1 - x0) * i) / (n - 1), y, z);
  k.pipe(
    [
      [x0, y, z + 0.32],
      [x1, y, z + 0.32],
    ],
    0.022,
    M.copper,
    5,
  );
}
/** Ribs running along the roof. */
export function roofRibs(k: Kit, x0: number, x1: number, ys: number[], z: (y: number) => number, m: Paint, w = 0.03) {
  if (k.fine) for (const y of ys) k.box(x0, x1, y - w / 2, y + w / 2, z(y) - 0.02, z(y) + 0.02, m);
}
