// Equipment of a level crossing, built part by part. Every part stands on z = 0 with its face towards +X (the traffic that comes up to it),
// Y to its left as seen from the track, Z up. Metres. Sizes were measured on photographs of crossings in service, with the lamps and a 3.6 m
// height gate as rulers; where the traffic sign regulation gives a size (signs, height of the lamps), that size.
import { Kit, M, round, tint, type Paint, type V2, type V3 } from '../cars/kit.ts';

export const C = {
  orange: tint('#ee8a1f', 0.12),
  black: tint('#1d2021', 0.16),
  yellow: tint('#efc01c', 0.12),
  red: tint('#c4222b', 0.14),
  white: tint('#eef0ec', 0.12),
  grey: tint('#8d9494', 0.18),
  pale: tint('#c3c8c5', 0.14),
  steel: tint('#a7adae', 0.4),
  dark: tint('#2a2e30', 0.1),
  lens: tint('#5b1216', 0.5),
  concrete: tint('#a9aaa4', 0.04),
  cable: tint('#17191a', 0.05),
  screen: tint('#241f1e', 0.45),
  green: tint('#4d6b5d', 0.1),
  glass: tint('#1a2429', 0.8, 0.7),
  rail: tint('#8a6a4f', 0.1),
};
const cut = (p: V2[], a: number, b: number, c: number): V2[] => {
  const out: V2[] = [];
  for (let i = 0; i < p.length; i++) {
    const q = p[i],
      r = p[(i + 1) % p.length],
      s = a * q[0] + b * q[1] - c,
      t = a * r[0] + b * r[1] - c;
    if (s >= 0) out.push(q);
    if (s >= 0 !== t >= 0) {
      const k = s / (s - t);
      out.push([q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k]);
    }
  }
  return out;
};
/** Fills a flat outline with slanting stripes. `at` places a drawing point (u, v) in space; `wide` is the width of a stripe measured along u. */
export function hatch(
  k: Kit,
  shape: V2[],
  at: (u: number, v: number) => V3,
  wide: number,
  slant: number,
  a: Paint,
  b: Paint,
) {
  const s = shape.map(([u, v]) => u - v * slant),
    lo = Math.floor(Math.min(...s) / wide),
    hi = Math.ceil(Math.max(...s) / wide);
  for (let i = lo; i < hi; i++) {
    const p = cut(cut(shape, 1, -slant, i * wide), -1, slant, -(i + 1) * wide);
    if (p.length > 2)
      k.poly(
        p.map(([u, v]) => at(u, v)),
        i & 1 ? b : a,
      );
  }
}
const box2 = (u0: number, u1: number, v0: number, v1: number): V2[] => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];
/** A pole in bands of two colours. */
const banded = (
  k: Kit,
  r: number,
  z0: number,
  z1: number,
  step: number,
  a: Paint,
  b: Paint,
  x = 0,
  y = 0,
  seg = 14,
) => {
  for (let z = z0, i = 0; z < z1 - 0.01; z += step, i++)
    k.rod(
      [x, y, z],
      [x, y, Math.min(z1, z + step)],
      r,
      i & 1 ? b : a,
      seg,
      r,
      z + step >= z1 - 0.01 ? (i & 1 ? b : a) : null,
    );
};
const bolts = (k: Kit, r: number, z: number, n = 4, x = 0, y = 0) => {
  if (k.fine)
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      k.rod(
        [x + r * Math.cos(a), y + r * Math.sin(a), z],
        [x + r * Math.cos(a), y + r * Math.sin(a), z + 0.05],
        0.014,
        C.steel,
        6,
      );
    }
};

/** Where the lamps of a mast sit: both sides of the pole, showing to the front and to the back. */
export const LAMP = { y: 0.41, z: 2.56, x: 0.17, r: 0.108 };
export const PANEL = { z: 1.97, w: 0.38, h: 0.64, x: 0.2 };
/** Warning signal: bell, crossbuck, two lamps, arrow panel, emergency button. */
export function mast(k: Kit) {
  const r = 0.07;
  k.box(-0.26, 0.26, -0.26, 0.26, -0.3, 0.1, C.concrete);
  k.box(-0.17, 0.17, -0.17, 0.17, 0.1, 0.125, C.steel);
  bolts(k, 0.18, 0.12);
  banded(k, r, 0.12, 4.2, 0.255, C.black, C.orange);
  if (k.fine) k.rod([0, 0, 0.36], [0, 0, 0.4], 0.17, C.orange, 12);
  // loudspeaker and its hood on top
  k.rod([0, 0, 4.2], [0, 0, 4.24], 0.085, C.black, 12);
  k.rod([-0.03, 0, 4.12], [0.2, 0.0, 4.06], 0.06, C.black, 12, 0.115);
  if (k.fine) {
    k.rod([0.195, 0, 4.061], [0.2, 0, 4.06], 0.1, C.dark, 12);
    k.hip(-0.1, 0.12, -0.1, 0.1, 4.2, 4.29, 0.02, 0.02, C.black);
  }
  // crossbuck: two boards, black in the middle, then in turn
  const buck = 3.4,
    half = 0.73,
    w = 0.12,
    marks = [0, 0.13, 0.33, 0.53, half];
  for (const [n, s] of [1, -1].entries()) {
    const x = 0.095 + n * 0.022,
      c = Math.cos(0.68),
      e = Math.sin(0.68) * s,
      P = (u: number, v: number): V2 => [u * c - v * e, buck + u * e + v * c];
    for (const side of [1, -1])
      for (let i = 0; i + 1 < marks.length; i++) {
        const a = marks[i] * side,
          b = marks[i + 1] * side,
          end = i === marks.length - 2,
          lo = Math.min(a, b),
          hi = Math.max(a, b),
          shape = end && k.fine ? round(lo, hi, -w, w, 0.035).filter(([u]) => true) : box2(lo, hi, -w, w);
        k.plate(
          shape.map(([u, v]) => P(u, v)),
          x,
          x + 0.018,
          i & 1 ? C.orange : C.black,
        );
      }
  }
  if (k.fine) {
    for (const [y, z] of [
      [0.05, 0],
      [-0.05, 0],
      [0, 0.05],
      [0, -0.05],
    ])
      k.rod([0.13, y, buck + z], [0.142, y, buck + z], 0.011, C.steel, 6);
    for (const z of [buck - 0.09, buck + 0.09]) k.box(-0.085, 0.1, -0.09, 0.09, z - 0.02, z + 0.02, C.dark);
  }
  // cross-arm with the lamps
  const z = LAMP.z + 0.2;
  k.box(-0.03, 0.03, -0.5, 0.5, z - 0.02, z + 0.02, C.black);
  if (k.fine) {
    k.pipe(
      [
        [0, -0.41, LAMP.z - 0.19],
        [0, 0, LAMP.z - 0.25],
        [0, 0.41, LAMP.z - 0.19],
      ],
      0.014,
      C.black,
    );
    k.box(-0.09, 0.09, -0.09, 0.09, z - 0.05, z + 0.05, C.black);
  }
  for (const s of [1, -1]) {
    const y = LAMP.y * s;
    k.rod([-0.11, y, LAMP.z], [0.11, y, LAMP.z], 0.125, C.black, 18);
    k.rod([0, y, LAMP.z + 0.1], [0, y, z], 0.022, C.black, 6);
    for (const f of [1, -1]) {
      k.rod([f * 0.105, y, LAMP.z], [f * 0.125, y, LAMP.z], 0.2, C.black, 22);
      k.disc([f * 0.125, y, LAMP.z], LAMP.r + 0.012, [f, 0, 0], C.dark, 18, 0.01);
      k.disc([f * 0.134, y, LAMP.z], LAMP.r, [f, 0, 0], C.lens, 18, 0.01);
      if (k.lod === 2) continue;
      const n = k.fine ? 12 : 6; // hood over the glass
      for (let i = 0; i < n; i++) {
        const a = (-0.12 + (1.24 * i) / n) * Math.PI,
          b = (-0.12 + (1.24 * (i + 1)) / n) * Math.PI,
          q = (t: number, x: number, R: number): V3 => [f * x, y + R * Math.cos(t), LAMP.z + R * Math.sin(t)],
          reach = (t: number) => 0.2 + 0.15 * Math.max(0, Math.sin(t));
        k.quad(q(a, 0.12, 0.132), q(b, 0.12, 0.132), q(b, reach(b), 0.132), q(a, reach(a), 0.132), C.black);
        k.quad(q(b, 0.12, 0.128), q(a, 0.12, 0.128), q(a, reach(a), 0.128), q(b, reach(b), 0.128), C.dark);
      }
    }
  }
  // panel with the arrow and the words
  const p = PANEL,
    u = p.w / 2 + 0.03,
    v = p.h / 2 + 0.035;
  k.box(0.075, p.x - 0.01, -u, u, p.z - v, p.z + v, C.black);
  k.box(p.x - 0.012, p.x - 0.006, -p.w / 2, p.w / 2, p.z - p.h / 2, p.z + p.h / 2, C.screen);
  if (k.fine) {
    for (const s of [1, -1]) k.box(p.x - 0.01, p.x + 0.05, s * u - 0.008, s * u + 0.008, p.z - v, p.z + v, C.black);
    k.box(p.x - 0.01, p.x + 0.07, -u, u, p.z + v - 0.012, p.z + v, C.black);
    k.box(-0.08, 0.08, -0.1, 0.1, p.z + 0.18, p.z + 0.23, C.dark);
    k.box(-0.08, 0.08, -0.1, 0.1, p.z - 0.23, p.z - 0.18, C.dark);
  }
  // emergency button and speaker
  k.box(0.07, 0.24, -0.15, 0.15, 0.98, 1.5, C.black);
  if (k.lod < 2) {
    k.box(0.24, 0.246, -0.1, 0.1, 1.22, 1.46, C.pale);
    k.rod([0.24, 0.03, 1.08], [0.262, 0.03, 1.08], 0.05, C.red, 12);
    k.rod([0.24, 0.03, 1.08], [0.25, 0.03, 1.08], 0.066, C.white, 12);
    k.box(0.24, 0.246, -0.11, -0.04, 1.03, 1.13, C.orange);
  }
  if (k.fine) {
    k.pipe(
      [
        [0.02, 0.09, 0.3],
        [0.02, 0.1, 0.9],
        [0.1, 0.12, 1.0],
      ],
      0.016,
      C.cable,
    );
    k.pipe(
      [
        [0.02, -0.085, 1.5],
        [0.0, -0.095, 2.3],
        [0.0, -0.09, 2.7],
        [0.02, -0.12, 3.1],
        [0.0, -0.08, 3.9],
      ],
      0.012,
      C.cable,
    );
    k.pipe(
      [
        [0, 0.3, z],
        [0.02, 0.2, z - 0.12],
        [0.0, 0.08, z - 0.05],
      ],
      0.009,
      C.cable,
    );
  }
}
/** Control cabinet at the foot of a mast. */
export function cabinet(k: Kit) {
  k.box(-0.28, 0.28, -0.34, 0.34, -0.3, 0.12, C.concrete);
  k.box(-0.22, 0.22, -0.28, 0.28, 0.12, 1.12, C.pale);
  k.hip(-0.25, 0.25, -0.31, 0.31, 1.12, 1.18, 0.05, 0.05, C.pale);
  if (k.lod < 2) {
    k.box(0.22, 0.228, -0.25, 0.25, 0.18, 1.06, C.pale);
    k.box(0.228, 0.232, -0.004, 0.004, 0.18, 1.06, C.grey);
    k.box(0.228, 0.25, 0.03, 0.05, 0.6, 0.74, C.dark);
    for (let i = 0; i < 5; i++) k.box(0.228, 0.234, -0.2, -0.05, 0.24 + i * 0.03, 0.25 + i * 0.03, C.grey);
  }
}
/** Camera on its own pole. */
export function camera(k: Kit) {
  k.box(-0.2, 0.2, -0.2, 0.2, -0.3, 0.08, C.concrete);
  k.rod([0, 0, 0.05], [0, 0, 5.2], 0.055, C.steel, 10);
  k.rod([0, 0, 5.05], [0.5, 0, 5.15], 0.025, C.steel, 6);
  k.box(0.3, 0.72, -0.07, 0.07, 5.0, 5.13, C.white);
  if (k.fine) {
    k.box(0.28, 0.78, -0.085, 0.085, 5.13, 5.145, C.white);
    k.rod([0.72, 0, 5.065], [0.735, 0, 5.065], 0.05, C.black, 12);
    k.box(-0.12, 0.09, -0.13, 0.13, 1.5, 2.0, C.pale);
  }
}

/** Height of the axle the arm turns on. */
export const PIVOT = 0.98;
/** Barrier machine; the arm points to +Y when down. */
export function machine(k: Kit) {
  k.box(-0.32, 0.32, -0.46, 0.3, -0.3, 0.1, C.concrete);
  k.box(-0.2, 0.2, -0.17, 0.17, 0.1, 0.14, C.steel);
  bolts(k, 0.22, 0.12);
  // post, striped on all four sides
  const s = 0.13,
    z0 = 0.14,
    z1 = 1.2;
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    hatch(k, box2(-s, s, z0, z1), (u, v) => (x ? [x * s, u * x, v] : [-u * y, y * s, v]), 0.2, 1, C.yellow, C.black);
  k.poly(
    [
      [-s, -s, z1],
      [s, -s, z1],
      [s, s, z1],
      [-s, s, z1],
    ],
    C.yellow,
  );
  // drive box behind the axle
  const b0 = -0.62,
    b1 = -0.13,
    h0 = 0.72,
    h1 = 1.24;
  for (const f of [1, -1]) hatch(k, box2(b0, b1, h0, h1), (u, v) => [f * 0.17, u, v], 0.17, -1, C.yellow, C.black);
  k.box(-0.168, 0.168, b0, b1, h0, h1, C.dark, C.yellow);
  if (k.fine) {
    k.rod([-0.2, 0, PIVOT], [0.24, 0, PIVOT], 0.045, C.steel, 12);
    k.rod([0.17, -0.4, 0.98], [0.19, -0.4, 0.98], 0.03, C.steel, 8);
    k.pipe(
      [
        [0, -0.3, 0.72],
        [0.02, -0.3, 0.4],
        [0.05, -0.2, 0.1],
      ],
      0.02,
      C.cable,
    );
    for (const y of [b0 + 0.05, b1 - 0.05])
      for (const z of [h0 + 0.05, h1 - 0.05]) k.rod([0.17, y, z], [0.178, y, z], 0.012, C.steel, 6);
  }
}
export const ARMS = [2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 9];
/** Arm of a barrier, down, from the axle at the origin along +Y: red and white, thinner towards the end, with its counterweights. */
export function arm(k: Kit, len: number) {
  const n = Math.round(len / 0.42),
    at = (i: number) => 0.18 + ((len - 0.18) * i) / n,
    rad = (y: number) => 0.036 - (0.016 * y) / len;
  k.box(0.13, 0.19, -0.5, 0.42, -0.055, 0.055, C.dark);
  for (let i = 0; i < n; i++)
    k.rod(
      [0.16, at(i), 0],
      [0.16, at(i + 1), 0],
      rad(at(i)),
      i & 1 ? C.white : C.red,
      10,
      rad(at(i + 1)),
      i === n - 1 ? C.red : null,
    );
  for (const x of [0.12, 0.2]) k.box(x - 0.02, x + 0.02, -0.74, -0.36, -0.15, 0.15, C.black);
  if (k.fine) {
    for (const y of [-0.62, -0.48]) k.rod([0.08, y, 0], [0.24, y, 0], 0.02, C.steel, 6);
    for (let y = 1; y < len - 0.3; y += 1.2) k.rod([0.12, y, 0], [0.2, y, 0], 0.045, C.red, 8);
  }
}
/** The strip of cloth that hangs from the arm: its place along the arm and its size; the words are on the sign sheet. */
export const CLOTH = { w: 1.9, h: 0.3 };

const bordered = (k: Kit, pts: V2[], inner: V2[], x: number, rim: Paint, m: Paint) => {
  k.plate(pts, x, x + 0.014, rim);
  k.plate(inner, x + 0.01, x + 0.0175, m);
};
/** 「停看聽」 sign: cross, a chevron below where there is more than one track, the lightning disc where the line is electrified. The two boards with words are on the sign sheet. */
export const STOP = {
  look: { z: 1.86, w: 0.98, h: 0.38 },
  warn: { z: 1.1, w: 0.46, h: 0.94 },
  bolt: { z: 2.95, r: 0.17 },
};
export function stopSign(k: Kit, tracks: 1 | 2) {
  k.box(-0.18, 0.18, -0.18, 0.18, -0.3, 0.06, C.concrete);
  banded(k, 0.045, 0.05, 3.2, 0.255, C.black, C.orange, 0, 0, 10);
  const z = STOP.bolt.z,
    a = 0.47,
    L = 0.6,
    w = 0.1,
    t = 0.022;
  for (const [n, s] of [1, -1].entries()) {
    const c = Math.cos(a),
      e = Math.sin(a) * s,
      P = ([u, v]: V2): V2 => [u * c - v * e, z + u * e + v * c],
      o = (d: number): V2[] => [
        [-L + 0.05 + d, -w + d],
        [L - 0.05 - d, -w + d],
        [L - d * 1.4, 0],
        [L - 0.05 - d, w - d],
        [-L + 0.05 + d, w - d],
        [-L + d * 1.4, 0],
      ];
    bordered(k, o(0).map(P), o(t).map(P), 0.06 + n * 0.012, C.red, C.white);
  }
  if (tracks === 2) {
    const y = z - 0.42;
    for (const s of [1, -1]) {
      const e = 0.5,
        P = (u: number, v: number): V2 => [s * u * Math.cos(e), y - u * Math.sin(e) + v];
      bordered(
        k,
        [P(0, -0.1), P(L, -0.1), P(L + 0.03, 0.02), P(L, 0.12), P(0, 0.12)],
        [P(0, -0.1 + t), P(L - 0.03, -0.1 + t), P(L, 0.02), P(L - 0.03, 0.12 - t), P(0, 0.12 - t)],
        0.06,
        C.red,
        C.white,
      );
    }
  }
  if (k.fine)
    for (const q of [z, STOP.look.z + 0.1, STOP.look.z - 0.1, STOP.warn.z + 0.3, STOP.warn.z - 0.3])
      k.box(-0.055, 0.062, -0.06, 0.06, q - 0.015, q + 0.015, C.steel);
}
/** Post for a board: name of the crossing, or the triangular warning sign further out. */
export function post(k: Kit, h: number, bands: boolean) {
  k.box(-0.16, 0.16, -0.16, 0.16, -0.3, 0.05, C.concrete);
  if (bands) banded(k, 0.04, 0.04, h, 0.255, C.black, C.yellow, 0, 0, 10);
  else k.rod([0, 0, 0.04], [0, 0, h], 0.038, C.steel, 10);
  if (k.fine) for (const z of [h - 0.2, h - 0.9]) k.box(-0.05, 0.05, -0.055, 0.055, z - 0.015, z + 0.015, C.steel);
}
export const BOARD = { z: 2.35, w: 0.76, h: 1.46 },
  WARN25 = { z: 2.75, side: 0.9, plate: { z: 1.98, w: 0.36, h: 0.72 } };

/** Concrete barrier beside the road, along Y, painted in slanting bands, with round reflectors on top. */
export const JERSEY = 2.4;
export function jersey(k: Kit) {
  const L = JERSEY / 2,
    p: V2[] = [
      [0.3, 0],
      [0.3, 0.08],
      [0.17, 0.33],
      [0.1, 0.84],
    ];
  for (const s of [1, -1])
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]];
      hatch(
        k,
        [
          [-L, a[1]],
          [L, a[1]],
          [L, b[1]],
          [-L, b[1]],
        ],
        (u, v) => {
          const t = (v - a[1]) / (b[1] - a[1]);
          return [s * (a[0] + (b[0] - a[0]) * t), s * u, v];
        },
        0.3,
        0.75,
        C.orange,
        C.black,
      );
    }
  k.quad([-0.1, -L, 0.84], [0.1, -L, 0.84], [0.1, L, 0.84], [-0.1, L, 0.84], C.orange);
  for (const s of [1, -1])
    k.poly(
      [...p, ...[...p].reverse().map(([x, z]): V2 => [-x, z])].map(([x, z]): V3 => [x, s * L, z]),
      C.orange,
    );
  if (k.lod < 2)
    for (const y of [-L + 0.3, L - 0.3]) {
      k.rod([0, y, 0.84], [0, y, 0.9], 0.012, C.steel, 6);
      for (const s of [1, -1]) {
        k.disc([s * 0.008, y, 0.95], 0.062, [s, 0, 0], C.pale, 14, 0.012);
        k.disc([s * 0.016, y, 0.95], 0.05, [s, 0, 0], C.red, 14, 0.01);
      }
    }
  if (k.fine)
    for (const y of [-0.45, 0.45])
      k.pipe(
        [
          [0, y - 0.09, 0.83],
          [0, y - 0.07, 0.91],
          [0, y + 0.07, 0.91],
          [0, y + 0.09, 0.83],
        ],
        0.011,
        C.steel,
      );
}
/** Length of rail set upright in the road, which keeps cars out. */
export function stake(k: Kit) {
  for (let i = 0; i < 4; i++) {
    const z = i * 0.24,
      m = i & 1 ? C.black : C.yellow;
    k.box(-0.055, 0.055, -0.055, -0.03, z, z + 0.24, m);
    k.box(-0.035, 0.035, 0.03, 0.06, z, z + 0.24, m);
    k.box(-0.012, 0.012, -0.03, 0.03, z, z + 0.24, m);
  }
}
/** Cabin of the crossing keeper. */
export function hut(k: Kit) {
  const wall = tint('#d9d6c8', 0.06),
    roof = tint('#5f7f78', 0.12);
  k.box(-1.1, 1.1, -1.4, 1.4, -0.3, 0.15, C.concrete);
  k.box(-0.95, 0.95, -1.25, 1.25, 0.15, 2.45, wall);
  k.hip(-1.2, 1.2, -1.5, 1.5, 2.45, 2.75, 0.9, 0.9, roof);
  if (k.lod === 2) return;
  const pane = (at: (u: number, v: number) => V3, u0: number, u1: number, v0: number, v1: number) => {
    k.poly(
      [at(u0 - 0.05, v0 - 0.05), at(u1 + 0.05, v0 - 0.05), at(u1 + 0.05, v1 + 0.05), at(u0 - 0.05, v1 + 0.05)],
      C.pale,
    );
  };
  for (const [s, a, b] of [
    [1, -1.05, -0.05],
    [1, 0.05, 1.05],
    [-1, -1.05, 1.05],
  ] as const) {
    pane((u, v) => [s * 0.955, u * s, v], a * 1, b * 1, 1.05, 2.1);
    k.poly(
      [
        [s * 0.96, a * s, 1.05],
        [s * 0.96, b * s, 1.05],
        [s * 0.96, b * s, 2.1],
        [s * 0.96, a * s, 2.1],
      ],
      C.glass,
    );
  }
  k.poly(
    [
      [-0.75, 1.255, 0.15],
      [-0.05, 1.255, 0.15],
      [-0.05, 1.255, 2.15],
      [-0.75, 1.255, 2.15],
    ],
    tint('#7b9aa0', 0.2),
  );
  k.poly(
    [
      [0.15, 1.256, 1.05],
      [0.8, 1.256, 1.05],
      [0.8, 1.256, 2.1],
      [0.15, 1.256, 2.1],
    ],
    C.glass,
  );
  k.poly(
    [
      [-0.8, -1.256, 1.05],
      [0.8, -1.256, 1.05],
      [0.8, -1.256, 2.1],
      [-0.8, -1.256, 2.1],
    ],
    C.glass,
  );
  if (k.fine) {
    k.box(-0.4, 0.4, -1.62, -1.26, 0.3, 0.85, C.white);
    k.rod([0, -1.63, 0.57], [0, -1.62, 0.57], 0.2, C.dark, 16);
    k.rod([1.0, 1.1, 2.4], [1.0, 1.1, 0.2], 0.03, C.pale, 8);
  }
}
/** Height gate over the road: two legs and a striped beam. `w` is the clear width, `h` the clear height. */
export function gate(k: Kit, w: number, h: number) {
  const L = w / 2 + 0.2,
    a = 0.18,
    faces = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, along: 'y' | 'z') => {
      for (const s of [1, -1]) {
        hatch(
          k,
          box2(y0, y1, z0, z1),
          (u, v) => [s > 0 ? x1 : x0, u, v],
          along === 'y' ? 0.26 : 0.36,
          along === 'y' ? -0.7 : 1,
          C.orange,
          C.black,
        );
      }
      hatch(k, box2(x0, x1, y0, y1), (u, v) => [u, v, z1], 9, 0, C.orange, C.orange);
      hatch(k, box2(x0, x1, y0, y1), (u, v) => [u, v, z0], 9, 0, C.dark, C.dark);
      for (const y of [y0, y1]) hatch(k, box2(x0, x1, z0, z1), (u, v) => [u, y, v], 0.36, 1, C.orange, C.black);
    };
  for (const s of [1, -1]) {
    k.box(-0.3, 0.3, s * L - 0.3, s * L + 0.3, -0.3, 0.08, C.concrete);
    faces(-a, a, s * L - a, s * L + a, 0.08, h + 0.02, 'z');
  }
  faces(-a, a, -L - a, L + a, h + 0.02, h + 0.5, 'y');
}
export const LIMIT = 0.62;
