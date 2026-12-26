// Steam locomotives that still run special trains: the Pacific CT273 with its tender and the tank engine CK124.
import { ease, flow, Kit, M, tint, type Paint, type V2, type V3 } from './kit.ts';
import { coupler, mirror } from './gear.ts';

const INK = tint('#1b1d1f', 0.34),
  MATT = tint('#25282a', 0.1),
  WHITE = tint('#eceae2', 0.16),
  ROD = tint('#b4b8ba', 0.6),
  RED = tint('#b8242a', 0.24),
  BRASS = tint('#c9a24a', 0.66),
  COAL = tint('#121314', 0.12);
/** Spoked wheel on both sides, with a white tyre edge, a balance weight and the crank at angle a. */
function wheel(k: Kit, x: number, R: number, spokes: number, crank = 0, a = 0, weight = false) {
  if (k.lod === 2) return;
  k.rod([x, -0.95, R], [x, 0.95, R], 0.08, M.iron, 8);
  mirror((s) => {
    const y = s * 0.56,
      n = k.fine ? 32 : 14,
      P = (t: number, r: number, q: number): V3 => [x + r * Math.cos(t), q, R + r * Math.sin(t)],
      ring = (r0: number, r1: number, q0: number, q1: number, m: Paint) => {
        for (let i = 0; i < n; i++) {
          const t = (i / n) * 2 * Math.PI,
            u = ((i + 1) / n) * 2 * Math.PI;
          k.quad(
            ...((s > 0
              ? [P(u, r0, q0), P(t, r0, q0), P(t, r1, q1), P(u, r1, q1)]
              : [P(t, r0, q0), P(u, r0, q0), P(u, r1, q1), P(t, r1, q1)]) as [V3, V3, V3, V3]),
            m,
          );
        }
      };
    k.rod([x, s * 0.487, R], [x, s * 0.515, R], R + 0.028, M.iron, 30);
    ring(R, R, s * 0.515, s * 0.63, M.steel);
    ring(R - 0.045, R, s * 0.63, s * 0.63, WHITE);
    ring(R - 0.13, R - 0.045, s * 0.63, s * 0.63, INK);
    if (!k.fine) {
      k.rod([x, y, R], [x, s * 0.61, R], R - 0.12, MATT, 14);
      return;
    }
    for (let i = 0; i < spokes; i++) {
      const t = (i / spokes) * 2 * Math.PI;
      k.rod(P(t, 0.1, y + s * 0.02), P(t, R - 0.1, y + s * 0.02), 0.034, INK, 5);
    }
    k.rod([x, y - s * 0.04, R], [x, s * 0.68, R], 0.15, INK, 16, 0.12);
    if (weight) {
      const q: V2[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = a + Math.PI - 0.75 + (i / 8) * 1.5;
        q.push([x + (R - 0.12) * Math.cos(t), R + (R - 0.12) * Math.sin(t)]);
      }
      k.prism(q, Math.min(y, y + s * 0.05), Math.max(y, y + s * 0.05), INK);
    }
    if (crank)
      k.rod(
        [x + crank * Math.cos(a), y, R + crank * Math.sin(a)],
        [x + crank * Math.cos(a), s * 0.84, R + crank * Math.sin(a)],
        0.075,
        ROD,
        10,
      );
  });
}
/** Cylinders, piston, connecting and coupling rods, valve gear. */
function motion(k: Kit, cyl: number, xs: number[], R: number, crank: number, a: number, red = false) {
  mirror((s) => {
    const y = s * 1.12,
      pin = (x: number): V3 => [x + crank * Math.cos(a), s * 0.8, R + crank * Math.sin(a)];
    k.rod([cyl - 0.6, y, R + 0.02], [cyl + 0.6, y, R + 0.02], 0.34, INK, 22);
    k.rod([cyl - 0.66, y, R + 0.02], [cyl - 0.6, y, R + 0.02], 0.3, M.iron, 22);
    k.rod([cyl + 0.6, y, R + 0.02], [cyl + 0.68, y, R + 0.02], 0.31, M.iron, 22, 0.24);
    k.rod([cyl - 0.7, y, R + 0.55], [cyl + 0.7, y, R + 0.55], 0.19, INK, 18);
    if (!k.fine) return;
    k.box(cyl - 0.5, cyl + 0.5, Math.min(s * 0.6, y), Math.max(s * 0.6, y), R - 0.25, R + 0.6, MATT);
    const bar = (p: V3, q: V3, w: number, m: Paint) => {
      const d: V3 = [q[0] - p[0], 0, q[2] - p[2]],
        l = Math.hypot(d[0], d[2]),
        u = [(-d[2] / l) * w, (d[0] / l) * w],
        y0 = p[1] - 0.025,
        y1 = p[1] + 0.025;
      k.prism(
        [
          [p[0] - u[0], p[2] - u[1]],
          [q[0] - u[0], q[2] - u[1]],
          [q[0] + u[0], q[2] + u[1]],
          [p[0] + u[0], p[2] + u[1]],
        ],
        y0,
        y1,
        m,
      );
      if (red)
        k.prism(
          [
            [p[0] + d[0] * 0.1 - u[0] * 0.45, p[2] + d[2] * 0.1 - u[1] * 0.45],
            [p[0] + d[0] * 0.9 - u[0] * 0.45, p[2] + d[2] * 0.9 - u[1] * 0.45],
            [p[0] + d[0] * 0.9 + u[0] * 0.45, p[2] + d[2] * 0.9 + u[1] * 0.45],
            [p[0] + d[0] * 0.1 + u[0] * 0.45, p[2] + d[2] * 0.1 + u[1] * 0.45],
          ],
          y0 - 0.004,
          y1 + 0.004,
          RED,
        );
    };
    for (let i = 0; i + 1 < xs.length; i++) bar(pin(xs[i]), pin(xs[i + 1]), 0.065, ROD);
    for (const x of xs) k.rod([pin(x)[0], s * 0.76, pin(x)[2]], [pin(x)[0], s * 0.9, pin(x)[2]], 0.1, ROD, 14);
    const cross: V3 = [cyl - 1.35, s * 0.96, R + 0.02],
      main = pin(xs[1]);
    main[1] = s * 0.9;
    bar([cross[0], s * 0.9, cross[2]], main, 0.075, ROD);
    k.rod([cyl - 0.6, y, R + 0.02], [cross[0], y, R + 0.02], 0.035, ROD, 8);
    k.box(
      cross[0] - 0.13,
      cross[0] + 0.13,
      Math.min(s * 0.88, s * 1.16),
      Math.max(s * 0.88, s * 1.16),
      R - 0.14,
      R + 0.2,
      M.iron,
    );
    for (const z of [R - 0.2, R + 0.22])
      k.box(cyl - 2.0, cyl - 0.6, Math.min(s * 1.0, s * 1.12), Math.max(s * 1.0, s * 1.12), z, z + 0.05, ROD);
    k.pipe(
      [
        [cross[0], s * 1.14, R - 0.1],
        [cross[0] + 0.1, s * 1.14, R - 0.38],
        [cross[0] + 0.45, s * 1.14, R - 0.3],
      ],
      0.03,
      ROD,
      6,
    );
    k.pipe(
      [
        [cross[0] + 0.5, s * 1.14, R - 0.3],
        [cross[0] + 0.62, s * 1.14, R + 0.55],
      ],
      0.028,
      ROD,
      6,
    );
    k.pipe(
      [
        [cyl - 0.7, y, R + 0.55],
        [xs[0] + 0.1, s * 1.1, R + 0.5],
      ],
      0.028,
      ROD,
      6,
    );
    k.prism(
      ease(
        [
          [xs[0] - 0.05, R + 0.15],
          [xs[0] + 0.12, R + 0.15],
          [xs[0] + 0.2, R + 0.5],
          [xs[0] + 0.12, R + 0.85],
          [xs[0] - 0.05, R + 0.85],
        ],
        0.05,
      ),
      Math.min(s * 1.06, s * 1.12),
      Math.max(s * 1.06, s * 1.12),
      ROD,
    );
    k.pipe(
      [
        [xs[0], s * 1.12, R + 0.18],
        [main[0] + 0.15, s * 1.0, main[2] + 0.12],
      ],
      0.026,
      ROD,
      6,
    );
  });
}
/** Smokebox front: door with hinges and hand wheel, number plate, headlamp. */
function face(k: Kit, x: number, z: number, r: number, no: string, gold: boolean, lampZ: number) {
  k.rod([x - 0.04, 0, z], [x + 0.03, 0, z], r, INK, 36);
  k.rod([x + 0.03, 0, z], [x + 0.06, 0, z], r - 0.1, MATT, 34, r - 0.12);
  k.lathe(
    [
      [x + 0.06, r - 0.14],
      [x + 0.14, r * 0.62],
      [x + 0.19, r * 0.3],
      [x + 0.2, 0.001],
    ],
    0,
    z,
    INK,
    34,
  );
  if (k.fine) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      k.rod(
        [x + 0.03, (r - 0.05) * Math.cos(a), z + (r - 0.05) * Math.sin(a)],
        [x + 0.055, (r - 0.05) * Math.cos(a), z + (r - 0.05) * Math.sin(a)],
        0.016,
        M.iron,
        6,
      );
    }
    const w = 14,
      q = z - r * 0.26;
    for (let i = 0; i < w; i++) {
      const a = (i / w) * 2 * Math.PI,
        b = ((i + 1) / w) * 2 * Math.PI;
      k.pipe(
        [
          [x + 0.27, 0.11 * Math.cos(a), q + 0.11 * Math.sin(a)],
          [x + 0.27, 0.11 * Math.cos(b), q + 0.11 * Math.sin(b)],
        ],
        0.014,
        gold ? BRASS : M.red,
        4,
      );
    }
    k.rod([x + 0.1, 0, q], [x + 0.29, 0, q], 0.025, gold ? BRASS : M.red, 8);
    for (const a of [0, 1.05, 2.1])
      k.pipe(
        [
          [x + 0.27, -0.1 * Math.cos(a), q - 0.1 * Math.sin(a)],
          [x + 0.27, 0.1 * Math.cos(a), q + 0.1 * Math.sin(a)],
        ],
        0.01,
        gold ? BRASS : M.red,
        4,
      );
    k.pipe(
      [
        [x + 0.16, r - 0.1, z + 0.18],
        [x + 0.17, 0, z + 0.18],
      ],
      0.018,
      M.iron,
      5,
    );
    k.pipe(
      [
        [x + 0.16, r - 0.1, z - 0.4],
        [x + 0.17, 0, z - 0.4],
      ],
      0.018,
      M.iron,
      5,
    );
  }
  if (k.lod < 2) {
    const p = z + r * 0.28;
    k.box(x + 0.1, x + 0.215, -0.36, 0.36, p - 0.13, p + 0.13, gold ? BRASS : WHITE);
    k.box(x + 0.1, x + 0.222, -0.335, 0.335, p - 0.105, p + 0.105, RED);
    k.text(no, [x + 0.228, 0, p], [0, 1, 0], [0, 0, 1], 0.17, gold ? BRASS : WHITE);
    k.rod([x - 0.32, 0, lampZ], [x - 0.02, 0, lampZ], 0.19, INK, 22);
    k.rod([x - 0.02, 0, lampZ], [x + 0.02, 0, lampZ], 0.205, gold ? BRASS : M.bright, 22);
    k.rod([x + 0.0, 0, lampZ], [x + 0.03, 0, lampZ], 0.165, M.lamp, 22);
    k.box(x - 0.28, x - 0.06, -0.08, 0.08, z + r - 0.03, lampZ - 0.15, INK);
  }
}
/** Elongated dome on top of the boiler. */
const hump = (k: Kit, x0: number, x1: number, z: number, w: number, t: number) => {
  const p = flow(
      [
        [x0 - 0.03, z - 0.1],
        [x0, z + t * 0.55],
        [x0 + 0.16, z + t * 0.93],
        [x0 + 0.4, z + t],
        [x1 - 0.4, z + t],
        [x1 - 0.16, z + t * 0.93],
        [x1, z + t * 0.55],
        [x1 + 0.03, z - 0.1],
      ] as V2[],
      k.fine ? 3 : 1,
    ),
    n = k.fine ? 8 : 4;
  for (let i = 0; i + 1 < p.length; i++)
    for (let j = -n; j < n; j++) {
      const at = (q: V2, s: number): V3 => {
        const a = (s / n) * (Math.PI / 2),
          hgt = q[1] - z + 0.25;
        return [q[0], Math.sin(a) * w * Math.min(1, Math.max(0.25, hgt / t)), z - 0.25 + hgt * Math.cos(a) ** 0.7];
      };
      k.quad(at(p[i], j), at(p[i + 1], j), at(p[i + 1], j + 1), at(p[i], j + 1), INK);
    }
};
const board = (k: Kit, pts: V2[], y0: number, y1: number, edge: Paint) =>
  mirror((s) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        u: V2 = [(-(b[1] - a[1]) / l) * 0.03, ((b[0] - a[0]) / l) * 0.03];
      const q: V2[] = [a, b, [b[0] + u[0], b[1] + u[1]], [a[0] + u[0], a[1] + u[1]]];
      k.prism(q, Math.min(s * y0, s * y1), Math.max(s * y0, s * y1), MATT);
      k.prism(
        [
          [a[0] - u[0], a[1] - u[1]],
          [b[0] - u[0], b[1] - u[1]],
          [b[0] + u[0], b[1] + u[1]],
          [a[0] + u[0], a[1] + u[1]],
        ],
        Math.min(s * y1, s * (y1 + 0.02)),
        Math.max(s * y1, s * (y1 + 0.02)),
        edge,
      );
    }
  });
/** Cab with a round roof, side windows and a red number plate. */
function cab(k: Kit, x0: number, x1: number, z0: number, zs: number, zt: number, w: number, no: string, gold: boolean) {
  k.body({ back: x0, front: x1, sec: { w, z0, zs, zt, n: 2.1 }, m: INK, end: MATT, cuts: [0.5] });
  const c = (x0 + x1) / 2,
    l = x1 - x0;
  k.rect(
    'S',
    c - l * 0.36,
    c + l * 0.36,
    zs - 0.78,
    zs - 0.16,
    gold ? BRASS : WHITE,
    0.05,
    (p) => p[0] > x0 && p[0] < x1,
  );
  k.rect('S', c - l * 0.36 + 0.035, c - 0.02, zs - 0.745, zs - 0.195, M.cab, 0.03, (p) => p[0] > x0 && p[0] < x1);
  k.rect('S', c + 0.02, c + l * 0.36 - 0.035, zs - 0.745, zs - 0.195, M.cab, 0.03, (p) => p[0] > x0 && p[0] < x1);
  if (k.fine)
    mirror((s) => {
      const y0 = Math.min(s * w, s * (w + 0.025)),
        y1 = Math.max(s * w, s * (w + 0.025));
      k.box(c - 0.3, c + 0.3, y0, y1, zs - 1.14, zs - 0.94, gold ? BRASS : WHITE);
      k.box(
        c - 0.28,
        c + 0.28,
        Math.min(s * w, s * (w + 0.03)),
        Math.max(s * w, s * (w + 0.03)),
        zs - 1.12,
        zs - 0.96,
        RED,
      );
      k.text(no, [c, s * (w + 0.036), zs - 1.04], [-s, 0, 0], [0, 0, 1], 0.13, gold ? BRASS : WHITE);
      k.pipe(
        [
          [x0 - 0.03, s * (w - 0.05), z0 + 0.1],
          [x0 - 0.03, s * (w - 0.05), zs - 0.1],
        ],
        0.018,
        gold ? BRASS : WHITE,
        5,
      );
      k.box(
        x0 - 0.05,
        x1 + 0.12,
        Math.min(s * (w - 0.02), s * (w + 0.05)),
        Math.max(s * (w - 0.02), s * (w + 0.05)),
        zs - 0.04,
        zs,
        INK,
      );
    });
}
const pilot = (k: Kit, x: number, bars: Paint) => {
  k.box(x - 0.25, x, -1.3, 1.3, 0.92, 1.22, INK);
  coupler(k, x, 1, 0.42);
  if (!k.fine) return;
  for (let i = -5; i <= 5; i++)
    if (i)
      k.pipe(
        [
          [x - 0.02, i * 0.2, 0.92],
          [x + 0.06, i * 0.205, 0.5],
          [x + 0.12, i * 0.21, 0.2],
        ],
        0.022,
        bars,
        4,
      );
  k.pipe(
    [
      [x + 0.12, -1.06, 0.2],
      [x + 0.12, 1.06, 0.2],
    ],
    0.026,
    bars,
    5,
  );
  k.pipe(
    [
      [x - 0.04, -1.2, 1.22],
      [x - 0.02, -1.2, 1.5],
      [x - 0.02, 1.2, 1.5],
      [x - 0.04, 1.2, 1.22],
    ],
    0.02,
    bars === RED ? INK : bars,
    5,
  );
  mirror((s) => {
    k.pipe(
      [
        [x, s * 0.4, 0.95],
        [x + 0.14, s * 0.4, 0.8],
        [x + 0.12, s * 0.36, 0.5],
      ],
      0.028,
      M.black,
      5,
    );
    k.box(x - 0.2, x, Math.min(s * 1.0, s * 1.25), Math.max(s * 1.0, s * 1.25), 0.35, 0.39, bars);
  });
};
const pipes = (k: Kit, x0: number, x1: number, z: number, r: number) => {
  if (k.fine)
    mirror((s) => {
      k.pipe(
        [
          [x0, s * (r + 0.03), z + 0.28],
          [x1, s * (r + 0.03), z + 0.28],
        ],
        0.018,
        WHITE,
        5,
      );
      k.pipe(
        [
          [x0, s * (r * 0.96), z - 0.22],
          [x1, s * (r * 0.96), z - 0.22],
        ],
        0.032,
        M.iron,
        6,
      );
    });
};

export function ct273(k: Kit) {
  const tip = 20.28 / 2 - 0.35,
    T = (d: number) => tip - d,
    z = 2.62,
    r = 0.84,
    D = 0.875,
    drv = [T(4.75), T(6.65), T(8.55)],
    A = -0.6;
  // boiler: smokebox, lagged barrel with bands, firebox
  k.lathe(
    [
      [T(8.6), 0.9],
      [T(7.8), 0.9],
      [T(6.6), 0.86],
      [T(3.2), 0.82],
      [T(3.15), r],
      [T(1.4), r],
    ],
    0,
    z,
    INK,
    40,
  );
  if (k.fine)
    for (const d of [3.16, 4.2, 5.3, 6.4, 7.7]) {
      const q = d < 6.6 ? 0.825 + (d - 3.2) * 0.012 : 0.885;
      k.lathe(
        [
          [T(d + 0.03), q + 0.004],
          [T(d + 0.03), q + 0.014],
          [T(d - 0.03), q + 0.014],
          [T(d - 0.03), q + 0.004],
        ],
        0,
        z,
        tint('#34383a', 0.4),
        40,
      );
    }
  k.body({ back: T(10.3), front: T(8.5), sec: { w: 0.95, z0: 1.3, zs: 2.7, zt: 3.52, n: 2 }, m: INK, end: INK });
  face(k, T(1.4), z, r, 'CT273', false, 3.66);
  k.rod([T(2.25), 0, 3.3], [T(2.25), 0, 3.95], 0.23, INK, 20, 0.2);
  k.rod([T(2.25), 0, 3.88], [T(2.25), 0, 3.95], 0.25, INK, 20);
  hump(k, T(6.5), T(4.4), 3.38, 0.5, 0.48);
  k.rod([T(8.9), 0, 3.5], [T(8.9), 0, 3.72], 0.09, BRASS, 10);
  pipes(k, T(9.8), T(1.8), z, 0.88);
  // smoke deflectors with white edges
  if (k.lod < 2)
    mirror((s) => {
      const p = ease(
          [
            [T(3.35), 1.98],
            [T(1.25), 1.98],
            [T(1.1), 2.15],
            [T(1.1), 3.3],
            [T(1.35), 3.46],
            [T(3.35), 3.46],
          ] as V2[],
          [0.04, 0.1, 0.1, 0.1, 0.1, 0.12],
        ),
        g = p.map(([a, b]): V2 => [T(2.2) + (a - T(2.2)) * 0.965, 2.72 + (b - 2.72) * 0.955]),
        y = s * 1.34;
      k.prism(p, Math.min(y, y - s * 0.02), Math.max(y, y - s * 0.02), WHITE);
      k.prism(g, Math.min(y + s * 0.006, y - s * 0.026), Math.max(y + s * 0.006, y - s * 0.026), INK);
    });
  board(
    k,
    [
      [T(0.25), 1.28],
      [T(0.95), 1.32],
      [T(1.25), 1.94],
      [T(3.6), 1.94],
      [T(10.3), 1.94],
    ],
    0.85,
    1.36,
    WHITE,
  );
  k.box(T(1.5), T(0.2), -0.9, 0.9, 1.22, 1.34, MATT);
  if (k.lod < 2) k.hip(T(1.4), T(0.75), -0.85, 0.85, 1.34, 1.78, 0.06, 0.02, MATT);
  k.box(T(10.4), T(0.4), -0.42, 0.42, 0.85, 1.3, MATT);
  if (k.lod < 2) {
    k.rod([T(7.3), 1.06, 2.22], [T(5.0), 1.06, 2.22], 0.2, INK, 18);
    k.rod([T(7.3), -1.06, 2.22], [T(5.0), -1.06, 2.22], 0.2, INK, 18);
  }
  pilot(k, T(0.05), RED);
  for (const d of [1.25, 3.0]) wheel(k, T(d), 0.43, 10);
  for (const x of drv) wheel(k, x, D, 18, 0.33, A, true);
  wheel(k, T(10.75), 0.43, 10);
  motion(k, T(2.15), drv, D, 0.33, A, true);
  cab(k, T(11.95), T(10.2), 1.75, 3.2, 3.82, 1.38, 'CT273', false);
  k.box(T(12.2), T(10.2), -1.3, 1.3, 1.2, 1.78, INK);
  // tender
  k.box(T(19.6), T(12.5), -1.3, 1.3, 1.02, 1.2, MATT);
  k.body({
    back: T(19.55),
    front: T(12.6),
    sec: { w: 1.36, z0: 1.2, zs: 2.85, zt: 2.9, n: 8 },
    m: INK,
    end: INK,
    cuts: [0.5],
  });
  k.rect('S', T(19.5), T(12.65), 1.2, 1.235, WHITE, 0, (c) => c[0] < T(12.4));
  if (k.lod < 2) {
    k.box(T(16.6), T(12.65), -1.34, 1.34, 2.88, 3.2, INK);
    k.hip(T(16.4), T(12.8), -1.2, 1.2, 3.1, 3.5, 0.8, 0.55, COAL);
  }
  if (k.fine) {
    for (const d of [13.8, 15, 16.2, 17.4, 18.6])
      for (let i = 0; i < 9; i++)
        mirror((s) => k.rod([T(d), s * 1.36, 1.35 + i * 0.18], [T(d), s * 1.372, 1.35 + i * 0.18], 0.013, M.iron, 5));
    k.letters('CT273', T(13.2), 1.6, 1.362, 0.16, WHITE);
    for (let i = 0; i < 40; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453,
        b = Math.sin(i * 78.233) * 12345.678,
        u = a - Math.floor(a),
        v = b - Math.floor(b),
        x = T(13.5 + u * 2.3),
        y = (v - 0.5) * 1.5;
      k.hip(x - 0.12, x + 0.12, y - 0.1, y + 0.1, 3.44, 3.58 + u * 0.06, 0.04, 0.04, COAL);
    }
    k.rod([T(18), 0, 2.9], [T(18), 0, 3.02], 0.3, INK, 18);
  }
  for (const c of [14.3, 17.8]) {
    for (const q of [-0.9, 0.9]) wheel(k, T(c + q), 0.43, 10);
    mirror((s) =>
      k.prism(
        [
          [T(c + 1.3), 0.6],
          [T(c + 1.05), 0.35],
          [T(c - 1.05), 0.35],
          [T(c - 1.3), 0.6],
          [T(c - 1.1), 0.82],
          [T(c + 1.1), 0.82],
        ],
        Math.min(s * 0.85, s * 0.98),
        Math.max(s * 0.85, s * 0.98),
        MATT,
      ),
    );
  }
  if (k.lod < 2) {
    k.rod([T(19.56), 0.9, 2.6], [T(19.64), 0.9, 2.6], 0.1, { ...M.tail, lamp: 5 }, 12);
    k.rod([T(19.5), 0, 3.05], [T(19.7), 0, 3.05], 0.15, { ...M.lamp, lamp: 4 }, 14);
  }
  coupler(k, T(19.6), -1, 0.4);
}
export function ck124(k: Kit) {
  const tip = 11.35 / 2 - 0.4,
    T = (d: number) => tip - d,
    z = 2.5,
    r = 0.72,
    D = 0.7,
    drv = [T(3.35), T(5.15), T(6.95)],
    A = -0.7,
    B = BRASS;
  k.lathe(
    [
      [T(7.2), 0.78],
      [T(5.8), 0.74],
      [T(2.6), 0.7],
      [T(2.55), r],
      [T(1.1), r],
    ],
    0,
    z,
    INK,
    36,
  );
  face(k, T(1.1), z, r, 'CK124', true, 3.5);
  k.rod([T(1.75), 0, 3.1], [T(1.75), 0, 3.82], 0.2, INK, 18, 0.18);
  k.rod([T(1.75), 0, 3.75], [T(1.75), 0, 3.82], 0.22, INK, 18);
  hump(k, T(3.5), T(2.4), 3.15, 0.36, 0.5);
  hump(k, T(5.3), T(4.2), 3.15, 0.36, 0.5);
  k.rod([T(6.4), 0, 3.2], [T(6.4), 0, 3.6], 0.07, B, 10);
  pipes(k, T(7.2), T(1.4), z, 0.78);
  // side tanks with brass edging
  k.box(T(9.9), T(0.5), -0.42, 0.42, 0.8, 1.3, MATT);
  board(
    k,
    [
      [T(0.25), 1.22],
      [T(0.75), 1.26],
      [T(1.0), 1.62],
      [T(2.4), 1.62],
    ],
    0.6,
    1.3,
    B,
  );
  k.box(T(1.2), T(0.2), -0.85, 0.85, 1.16, 1.28, MATT);
  if (k.lod < 2) k.hip(T(1.1), T(0.6), -0.8, 0.8, 1.28, 1.66, 0.05, 0.02, MATT);
  mirror((s) => {
    const y0 = s * 0.66,
      y1 = s * 1.36;
    k.box(T(7.2), T(2.4), Math.min(y0, y1), Math.max(y0, y1), 1.45, 2.72, INK);
    if (k.fine) {
      const q = y1 + s * 0.008;
      for (const [a, b] of [
        [
          [T(7.1), 1.53],
          [T(2.5), 1.53],
        ],
        [
          [T(2.5), 1.53],
          [T(2.5), 2.64],
        ],
        [
          [T(2.5), 2.64],
          [T(7.1), 2.64],
        ],
        [
          [T(7.1), 2.64],
          [T(7.1), 1.53],
        ],
      ] as [V2, V2][])
        k.pipe(
          [
            [a[0], q, a[1]],
            [b[0], q, b[1]],
          ],
          0.012,
          B,
          4,
        );
      k.rod([T(3.4), s * 1.0, 2.72], [T(3.4), s * 1.0, 2.82], 0.18, INK, 14);
    }
  });
  pilot(k, T(0.05), M.iron);
  wheel(k, T(1.35), 0.43, 10);
  for (const x of drv) wheel(k, x, D, 15, 0.28, A, true);
  wheel(k, T(9.0), 0.43, 10);
  motion(k, T(1.9), drv, D, 0.28, A);
  cab(k, T(8.8), T(7.15), 1.45, 3.08, 3.68, 1.38, 'CK124', true);
  k.body({
    back: T(10.35),
    front: T(8.75),
    sec: { w: 1.32, z0: 1.3, zs: 2.75, zt: 2.8, n: 8 },
    m: INK,
    end: INK,
    cuts: [0.5],
  });
  if (k.lod < 2) {
    k.hip(T(10.25), T(8.85), -1.2, 1.2, 2.75, 3.1, 0.4, 0.4, COAL);
    k.rod([T(10.35), 0, 3.0], [T(10.5), 0, 3.0], 0.16, { ...M.lamp, lamp: 4 }, 14);
    k.rod([T(10.35), 0.9, 2.4], [T(10.42), 0.9, 2.4], 0.09, { ...M.tail, lamp: 5 }, 12);
    k.box(T(10.55), T(10.3), -1.3, 1.3, 0.92, 1.3, INK);
  }
  coupler(k, T(10.5), -1, 0.4);
}
