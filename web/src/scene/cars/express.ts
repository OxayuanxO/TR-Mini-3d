// Limited expresses built as multiple units: EMU3000, TEMU1000 (Taroko) and TEMU2000 (Puyuma).
import { ease, flow, Kit, M, oval, round, tint, type Paint, type Sec, type V2, type V3 } from './kit.ts';
import {
  cooler,
  door,
  farBogies,
  gangway,
  highVoltage,
  insulator,
  lamp,
  mirror,
  pane,
  panes,
  pantograph,
  plateOf,
  under,
  wiper,
} from './gear.ts';

// ---- EMU3000 ---------------------------------------------------------------------------------------------------------
// Measured from side and front photographs of sets in service, scaled by wheelbase and wheel diameter.
const W3 = tint('#f1f3f4', 0.24),
  ROOF3 = tint('#343d48', 0.25),
  MASK3 = tint('#1d2631', 0.55),
  AC3 = tint('#c4c9cb', 0.2),
  BOX3 = tint('#8b9296', 0.14),
  DISPLAY = tint('#1b2226', 0.5);
const SEC3: Sec = { w: 1.45, z0: 0.95, zs: 2.96, zt: 3.47, n: 3.1, ws: 1.4, zb: 1.07 };
//                        d     w     sill  should top   round  ws    tuck
const NOSE3: number[][] = [
  [0, 0.34, 0.93, 1.12, 1.34, 2.2, 0.2, 1.02],
  [0.06, 0.52, 0.79, 1.15, 1.41, 2.3, 0.28, 1.0],
  [0.2, 0.69, 0.6, 1.22, 1.52, 2.4, 0.38, 0.96],
  [0.4, 0.81, 0.42, 1.36, 1.7, 2.9, 0.5, 0.95],
  [0.57, 0.88, 0.35, 1.46, 1.85, 3.1, 0.58, 0.95],
  [0.83, 0.98, 0.45, 1.55, 2.09, 3.1, 0.76, 0.95],
  [1.23, 1.1, 0.59, 1.68, 2.41, 3.1, 0.95, 0.96],
  [1.64, 1.2, 0.7, 1.82, 2.69, 3.1, 1.08, 0.99],
  [2.04, 1.27, 0.77, 1.92, 2.97, 2.9, 1.18, 1.01],
  [2.45, 1.33, 0.82, 2.08, 3.26, 3, 1.26, 1.03],
  [2.87, 1.385, 0.87, 2.28, 3.5, 3.1, 1.32, 1.05],
  [3.28, 1.42, 0.91, 2.5, 3.65, 3.2, 1.36, 1.06],
  [3.8, 1.445, 0.95, 2.72, 3.72, 3.2, 1.39, 1.07],
  [4.25, 1.45, 0.95, 2.86, 3.69, 3.2, 1.4, 1.07],
  [4.6, 1.45, 0.95, 2.92, 3.57, 3.1, 1.4, 1.07],
  [5.2, 1.45, 0.95, 2.96, 3.48, 3.1, 1.4, 1.07],
  [5.6, 1.45, 0.95, 2.96, 3.47, 3.1, 1.4, 1.07],
];
const EDGE3: V2[] = [
  [-0.1, 1.295],
  [0.012, 1.3],
  [0.23, 1.42],
  [0.55, 1.62],
  [0.83, 1.76],
  [1.23, 2.02],
  [1.64, 2.27],
  [1.97, 2.47],
  [2.45, 2.77],
  [2.87, 2.97],
  [3.28, 3.11],
  [3.7, 3.2],
  [4.5, 3.31],
  [5.35, 3.37],
  [5.8, 3.38],
];
const rail = (k: Kit, x: number, z0: number, z1: number) => {
  if (k.fine)
    mirror((s) =>
      k.pipe(
        [
          [x, s * 1.44, z0],
          [x, s * 1.49, z0 + 0.04],
          [x, s * 1.49, z1 - 0.04],
          [x, s * 1.44, z1],
        ],
        0.014,
        M.bright,
        4,
      ),
    );
};
/**
 * The colour band over the car ends. Each set wears one colour; four sets wear all of them, cut from photographs of EMU3250 in
 * service and of EMU3230 side on. Along the band 0 is the inner end and 1 the end of the car, up the band 0 is its lower edge.
 */
export type Tone = 'red' | 'green' | 'blue' | 'mix';
const HUES = { red: '#d4283a', green: '#4a7f69', blue: '#68b1e9', yellow: '#e9da36', rose: '#dd4059' };
type Patch = [keyof typeof HUES, ...V2[]];
// painted one over the other; every patch is convex, so the curved joints are put together from slices
const LONG: Patch[] = [
  ['yellow', [0.008, 0], [0.12, 0], [0.102, 1], [0, 1]],
  ['blue', [0.12, 0], [0.207, 0], [0.236, 1], [0.102, 1]],
  ['green', [0.207, 0], [0.308, 0], [0.306, 1], [0.236, 1]],
  ['yellow', [0.308, 0], [0.446, 0], [0.434, 1], [0.306, 1]],
  ['green', [0.392, 1], [0.405, 0.5], [0.418, 0.42], [0.43, 0.62], [0.434, 1]],
  ['rose', [0.446, 0], [0.6, 0], [0.613, 1], [0.434, 1]],
  ['blue', [0.521, 0], [0.595, 0], [0.595, 0.62], [0.56, 0.46], [0.534, 0.3]],
  ['blue', [0.595, 0], [0.645, 0], [0.625, 1], [0.613, 1], [0.595, 0.62]],
  ['yellow', [0.645, 0], [0.717, 0], [0.727, 1], [0.625, 1]],
  ['green', [0.717, 0], [0.85, 0], [0.85, 1], [0.727, 1]],
  ['blue', [0.787, 1], [0.8, 0.68], [0.82, 0.55], [0.82, 1]],
  ['blue', [0.82, 0.55], [0.842, 0.3], [0.842, 1], [0.82, 1]],
  ['blue', [0.842, 0.3], [0.85, 0], [0.863, 1], [0.842, 1]],
  ['rose', [0.85, 0], [1, 0], [1, 1], [0.863, 1]],
];
const SHORT: Patch[] = [
  ['yellow', [0.022, 0], [0.277, 0], [0.176, 1], [0, 1]],
  ['green', [0.277, 0], [0.6, 0], [0.714, 1], [0.176, 1]],
  ['blue', [0.513, 0], [0.79, 0], [0.714, 1], [0.62, 0.72], [0.54, 0.4]],
  ['rose', [0.79, 0], [1, 0], [1, 1], [0.714, 1]],
];
export function emu3000(k: Kit, part: 'ed' | 'ed2' | 'em' | 'ep' | 'et' | 'ms', tone: Tone = 'red') {
  const head = part === 'ed' || part === 'ed2',
    len = head ? 21.35 : 20.3,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.08,
    T = (d: number) => tip - d,
    L = (x: number) => -h + x;
  k.body({
    back: -h,
    front: head ? tip : h,
    sec: SEC3,
    m: W3,
    end: W3,
    cuts: [0.35, 0.7],
    chin: 0.57,
    crease: 55,
    nose: head ? NOSE3 : undefined,
  });
  k.rect('W', -h, head ? T(5.8) : h, 3.38, 4, ROOF3);
  // from the car's end inwards; the long one reaches past the door
  const stripe = (end: number, inner: number, patches: Patch[]) => {
    if (tone !== 'mix')
      return k.rect('S', Math.min(end, inner), Math.max(end, inner), 3.3, 3.38, tint(HUES[tone], 0.25));
    for (const [hue, ...pts] of patches) {
      const p = pts.map(([u, v]): V2 => [inner + (end - inner) * u, 3.3 + 0.08 * v]);
      k.paint('S', p, tint(HUES[hue], 0.25));
    }
  };
  if (head) {
    const edge = EDGE3.map(([d, z]): V2 => [T(d), z]);
    k.band(
      'W',
      edge,
      edge.map(([x]): V2 => [x, 4]),
      MASK3,
      (_c, n) => n[2] > -0.3,
    );
    // windscreen: wide at the top, narrow at the bottom
    const black = tint('#0e1317', 0.4),
      glass = tint('#33464f', 0.95, 0.12),
      front = (c: number[]) => c[0] > T(3.4);
    if (k.fine)
      k.paint(
        'F',
        [
          [-0.67, 2.3],
          [-0.4, 2.24],
          [0.4, 2.24],
          [0.67, 2.3],
          [1.02, 3.2],
          [0.5, 3.27],
          [0, 3.285],
          [-0.5, 3.27],
          [-1.02, 3.2],
        ],
        black,
        front,
      );
    k.paint(
      'F',
      [
        [-0.63, 2.36],
        [0.63, 2.36],
        [0.95, 3.17],
        [0.5, 3.225],
        [0, 3.24],
        [-0.5, 3.225],
        [-0.95, 3.17],
      ],
      glass,
      front,
    );
    // headlamps over the windscreen, second pair low in the mask
    k.paint(
      'F',
      [
        [-0.3, 3.35],
        [0.3, 3.35],
        [0.34, 3.58],
        [-0.34, 3.58],
      ],
      tint('#55626b', 0.8),
      (c) => c[0] > T(3.6),
    );
    mirror((s) => {
      const at = (p: V2[]): V2[] => p.map(([y, z]) => [y * s, z]);
      k.paint(
        'F',
        at([
          [0.54, 1.86],
          [0.82, 1.88],
          [1.03, 2.28],
          [0.99, 2.33],
          [0.75, 2.32],
        ]),
        tint('#39444d', 0.75),
        front,
      );
      lamp(k, s * 0.15, 3.46, 0.1, 'w', { rim: M.dark });
      lamp(k, s * 0.8, 2.13, 0.1, 'b', { rim: M.bright });
      lamp(k, s * 0.7, 1.95, 0.055, 'o', { rim: M.grey });
    });
    if (k.fine) {
      // seam around the coupler cover, joint down its middle, towing eye
      k.rect('W', T(0.565), T(0.545), 0, 1.95, M.black);
      k.stroke(
        'F',
        [
          [0, 0.3],
          [0, 1.28],
        ],
        0.01,
        M.grey,
        (c) => c[0] > T(0.5),
      );
      k.stroke(
        'F',
        [
          [0, 1.28],
          [0, 1.83],
        ],
        0.01,
        M.black,
        (c) => c[0] > T(0.55),
      );
      k.paint('F', round(-0.22, -0.06, 0.42, 0.52, 0.015), M.black, (c) => c[0] > T(0.6));
      k.text('ED3011', [k.hit(-0.55, 3.1) + 0.03, -0.55, 3.1], [0, 1, 0], [-0.6, 0, 0.8], 0.1, M.white);
      wiper(k, [0.02, 2.33], [0.48, 2.5], 0.5);
      wiper(k, [0.1, 2.33], [0.62, 2.72], 0.6);
    }
    // dark deflector and steps under the nose
    if (k.lod < 2) {
      k.prism(
        [
          [T(0.72), 0.36],
          [T(0.95), 0.22],
          [T(1.9), 0.22],
          [T(2.1), 0.78],
          [T(1.64), 0.72],
        ],
        -0.78,
        0.78,
        M.dark,
      );
      k.box(T(2.3), T(2.1), -1.15, 1.15, 0.28, 0.75, tint('#9aa1a4', 0.14));
    }
    // drop-shaped cab window, crew door, passenger doors, saloon windows
    for (const [g, m] of [
      [0.03, M.rubber],
      [0, M.glass],
    ] as [number, Paint][]) {
      if (g && !k.fine) continue;
      k.band(
        'S',
        [
          [T(3.44 + g), 3.06],
          [T(3.31 + g), 2.7 - g],
          [T(3.16), 2.57 - g],
          [T(2.87), 2.49 - g],
          [T(2.4), 2.42 - g],
          [T(2.14), 2.4 - g],
          [T(1.97 - g * 2), 2.42 - g],
        ],
        [
          [T(3.44 + g), 3.07 + g],
          [T(3.31 + g), 3.04 + g],
          [T(3.16), 2.98 + g],
          [T(2.87), 2.86 + g],
          [T(2.4), 2.64 + g],
          [T(2.14), 2.5 + g],
          [T(1.97 - g * 2), 2.43],
        ],
        m,
      );
    }
    door(k, T(3.83), 0.58, 1.1, 3.06, { m: W3, win: [0.35, 2.21, 2.84], half: 1.45, r: 0.03, wr: 0.04, seam: M.grey });
    rail(k, T(3.45), 1.4, 2.55);
    rail(k, T(4.22), 1.4, 2.55);
    door(k, T(5.5), 1.0, 1.09, 3.08, { m: W3, win: [0.5, 2.3, 3.0], half: 1.45, seam: M.grey, opens: 'plug' });
    if (k.fine) k.rect('S', T(6.05), T(4.95), 3.17, 3.185, M.grey);
    k.rect('S', T(8.08), T(7.26), 2.95, 3.14, DISPLAY, 0.02);
    panes(k, T(17.35), T(7.26), 10, 0.81, 1.98, 2.6, 0.08);
    k.rect('S', T(17.3), T(16.75), 2.95, 3.14, DISPLAY, 0.02);
    door(k, T(18.2), 0.95, 1.09, 3.08, { m: W3, win: [0.48, 2.3, 3.0], half: 1.45, seam: M.grey, opens: 'plug' });
    pane(k, T(20.35), 0.45, 2.36, 2.74, 0.06);
    if (part === 'ed') stripe(-h, T(14.7), LONG);
    else stripe(-h, L(2.2), SHORT); // car 12 only has the short one
    if (k.lod < 2) {
      k.hip(T(5.6), T(5.0), -0.5, 0.5, 3.44, 3.68, 0.06, 0.05, AC3);
      k.hip(T(20.2), T(18.8), -0.6, 0.6, 3.44, 3.62, 0.1, 0.1, AC3);
    }
    for (const [a, b] of [
      [10.7, 6.65],
      [18.2, 14.3],
    ])
      cooler(k, T(a), T(b), 1.12, 3.43, 0.42, AC3, { dx: 0.42, dy: 0.3, fans: 3 });
    under(
      k,
      [
        [T(12.0), T(7.3), 'b'],
        [T(13.8), T(12.3), 'g'],
        [T(15.4), T(14.6), 't'],
      ],
      0.9,
      BOX3,
      1.3,
      0.3,
    );
    if (k.fine) k.letters('45ED3011', T(11.8), 1.3, 1.45, 0.1, M.dark);
  } else {
    const n = part === 'ms' ? 9 : 12,
      wide = (x: number, w: number, ww: number) => {
        door(k, x, w, 1.09, 3.08, { m: W3, win: [ww, 2.3, 3.0], half: 1.45, seam: M.grey, opens: 'plug' });
        if (k.fine) k.rect('S', x - w / 2 - 0.05, x + w / 2 + 0.05, 3.17, 3.185, M.grey);
      };
    pane(k, L(1.15), 0.46, 2.36, 2.74, 0.06);
    wide(L(3.95), 1.0, 0.5);
    wide(L(19.05), 0.75, 0.36);
    k.rect('S', L(5.3), L(6.15), 2.95, 3.14, DISPLAY, 0.02);
    k.rect('S', L(17.3), L(17.85), 2.95, 3.14, DISPLAY, 0.02);
    panes(k, L(5.3), L(17.85), n, part === 'ms' ? 1.0 : 0.81, 1.98, 2.6, 0.08);
    stripe(L(0), L(2.2), SHORT);
    stripe(h, L(14.1), LONG);
    if (part === 'ep') {
      pantograph(k, L(3.0), 3.45, -1);
      highVoltage(k, L(4.7), L(6.6), 3.44, 0.5, 3);
      if (k.lod < 2) k.box(L(5.2), L(6.6), -0.85, 0.15, 3.42, 3.74, M.grey);
      cooler(k, L(7.6), L(12.4), 1.12, 3.43, 0.42, AC3, { dx: 0.42, dy: 0.3, fans: 3 });
      cooler(k, L(13.4), L(18.4), 1.12, 3.43, 0.42, AC3, { dx: 0.42, dy: 0.3, fans: 3 });
    } else {
      cooler(k, L(4.4), L(10.6), 1.12, 3.43, 0.42, AC3, { dx: 0.5, dy: 0.3, fans: 4 });
      cooler(k, L(12.7), L(18.6), 1.12, 3.43, 0.42, AC3, { dx: 0.5, dy: 0.3, fans: 4 });
      if (k.lod < 2) k.hip(L(0.5), L(1.7), -0.6, 0.6, 3.44, 3.62, 0.1, 0.1, AC3);
    }
    under(
      k,
      part === 'em' || part === 'ms'
        ? [
            [-4.7, -2.0, 'b'],
            [-1.8, -1.0, 't'],
            [-0.6, 1.1, 'b'],
            [1.5, 4.8, 'g'],
          ]
        : part === 'ep'
          ? [
              [-4.6, -2.8, 'b'],
              [-2.5, -1.4, 't'],
              [-1.1, 2.3, 'g'],
              [2.6, 4.4, 'b'],
            ]
          : [
              [-4.4, -2.6, 'b'],
              [-2.3, -1.1, 't'],
              [-0.8, 0.9, 'w'],
              [1.3, 4.4, 'b'],
            ],
      0.9,
      BOX3,
      1.3,
      0.3,
    );
    if (k.fine)
      k.letters(
        `45${{ em: 'EM', ep: 'EP', et: 'ET', ms: 'EM' }[part]}301${part === 'ms' ? 3 : 1}`,
        0.6,
        1.3,
        1.45,
        0.1,
        M.dark,
      );
  }
  gangway(k, -h, -1, 3.1);
  if (!head) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, head ? [6.5, -7.5] : [7, -7], 2.1);
}

// ---- TEMU1000 ----------------------------------------------------------------------------------------------------------
// The tilting body is widest at the orange line and leans in towards roof and floor.
const W1 = tint('#f0f2f4', 0.28),
  ORANGE1 = tint('#f5891f', 0.22),
  BAND1 = tint('#464a52', 0.3),
  PANE1 = tint('#101417', 0.5, 0.75),
  AC1 = tint('#a39789', 0.1),
  SEC1: Sec = { w: 1.45, z0: 0.95, zs: 2.0, zt: 3.5, n: 4.3, ws: 1.26, zb: 1.7 };
const NOSE1: number[][] = [
  [0, 0.26, 0.84, 1.06, 1.26, 2.3, 0.14, 0.95],
  [0.014, 0.42, 0.75, 1.08, 1.35, 2.4, 0.22, 0.95],
  [0.04, 0.6, 0.65, 1.11, 1.45, 2.6, 0.3, 0.95],
  [0.09, 0.75, 0.55, 1.16, 1.56, 2.8, 0.38, 0.95],
  [0.16, 0.88, 0.46, 1.22, 1.68, 2.9, 0.46, 0.96],
  [0.35, 1.01, 0.36, 1.33, 1.88, 3.1, 0.58, 0.98],
  [0.65, 1.15, 0.28, 1.45, 2.08, 3.3, 0.76, 1.02],
  [1.0, 1.27, 0.23, 1.56, 2.28, 3.6, 0.88, 1.08],
  [1.35, 1.35, 0.22, 1.66, 2.55, 3.9, 0.96, 1.14],
  [1.8, 1.4, 0.22, 1.75, 2.88, 4.1, 1.02, 1.24],
  [2.05, 1.415, 0.22, 1.8, 3.05, 4.2, 1.05, 1.3],
  [2.5, 1.435, 0.52, 1.87, 3.32, 4.3, 1.13, 1.42],
  [3.0, 1.448, 0.84, 1.94, 3.49, 4.3, 1.21, 1.58],
  [3.2, 1.45, 0.95, 1.97, 3.51, 4.3, 1.25, 1.66],
  [4.0, 1.45, 0.95, 2.0, 3.5, 4.3, 1.26, 1.7],
];
/** Half width of the Taroko body at height z. */
const wide1 = (z: number) => {
  if (z < 1.7) {
    const t = Math.acos(Math.min(1, (1.7 - z) / 0.75));
    return 1.26 + 0.19 * Math.sin(t);
  }
  if (z < 2) return 1.45;
  const t = Math.asin(((z - 2) / 1.5) ** 2.15);
  return 1.45 * Math.cos(t) ** 0.465;
};
export function taroko(k: Kit, part: 'ted' | 'tem' | 'tep') {
  const head = part === 'ted',
    len = head ? 21.995 : 20.5,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.1,
    T = (d: number) => tip - d,
    L = (x: number) => -h + x;
  k.body({
    back: -h,
    front: head ? tip : h,
    sec: SEC1,
    m: W1,
    end: W1,
    cuts: [0.5],
    chin: 2.1,
    crease: 55,
    nose: head ? NOSE1 : undefined,
  });
  const x1 = head ? T(4.55) : h;
  k.rect('S', -h, x1, 1.94, 2.5, BAND1);
  k.rect('S', -h, head ? T(3.3) : h, 1.7, 1.94, ORANGE1);
  if (head) {
    const path: [number, number, number][] = [
      [3.3, 1.7, 1.94],
      [2.9, 1.69, 1.91],
      [2.4, 1.62, 1.81],
      [1.9, 1.51, 1.68],
      [1.4, 1.38, 1.54],
      [0.95, 1.26, 1.41],
      [0.6, 1.17, 1.31],
      [0.3, 1.085, 1.21],
      [0.12, 1.035, 1.145],
      [0.01, 1.02, 1.125],
      [-0.1, 1.02, 1.125],
    ];
    const line = flow(path, k.fine ? 3 : 1);
    k.band(
      'W',
      line.map(([d, z]) => [T(d), z]),
      line.map(([d, , z]) => [T(d), z]),
      ORANGE1,
    );
    const black = tint('#191d21', 0.55),
      front = (c: number[], n: number[]) => c[0] > T(3.6) && n[0] > 0.12;
    // windscreen across the whole face under an arched black brow
    k.paint(
      'F',
      ease(
        [
          [-1.21, 2.22],
          [1.21, 2.22],
          [1.31, 2.75],
          [1.3, 3.3],
          [0.72, 3.49],
          [-0.72, 3.49],
          [-1.3, 3.3],
          [-1.31, 2.75],
        ],
        [0.12, 0.12, 0.2, 0.3, 0.5, 0.5, 0.3, 0.2],
        5,
      ),
      black,
      front,
    );
    k.paint(
      'F',
      ease(
        [
          [-1.11, 2.34],
          [1.11, 2.34],
          [1.18, 3.07],
          [0, 3.15],
          [-1.18, 3.07],
        ],
        [0.08, 0.08, 0.08, 1, 0.08],
      ),
      tint('#3b4850', 0.95, 0.12),
      front,
    );
    if (k.lod < 2) {
      const x = T(2.22),
        m = M.black;
      k.plate(
        ease(
          [
            [-0.31, 3.1],
            [0.31, 3.1],
            [0.34, 3.42],
            [-0.34, 3.42],
          ],
          0.08,
        ),
        x - 1.0,
        x + 0.16,
        m,
      );
      for (const y of [-0.135, 0.135]) {
        k.rod([x, y, 3.27], [x + 0.165, y, 3.27], 0.105, M.grey, 18);
        k.rod([x, y, 3.27], [x + 0.18, y, 3.27], 0.088, M.lamp, 18);
      }
      if (k.fine) {
        k.box(x - 0.75, x - 0.45, -0.09, 0.02, 3.52, 3.62, M.black);
        k.box(x - 0.5, x - 0.42, -0.05, -0.02, 3.6, 3.74, M.black);
      }
    }
    mirror((s) => {
      const at = (p: V2[]): V2[] => p.map(([y, z]) => [y * s, z]),
        q: V2[] = ease(
          [
            [0.5, 1.87],
            [0.6, 1.8],
            [0.84, 1.82],
            [1.04, 1.93],
            [1.14, 2.21],
            [0.82, 2.21],
          ],
          [0.03, 0.06, 0.1, 0.12, 0.05, 0.1],
        ),
        mid: V2 = [0.83, 2.02];
      if (k.fine)
        k.paint('F', at(q.map(([y, z]) => [mid[0] + (y - mid[0]) * 1.1, mid[1] + (z - mid[1]) * 1.14])), M.grey, front);
      k.paint('F', at(q), tint('#2b333a', 0.85), front);
      lamp(k, s * 0.97, 2.06, 0.075, 'r', { rim: M.grey });
      if (k.fine) lamp(k, s * 0.76, 1.95, 0.05, 'o', { rim: M.grey });
    });
    if (k.fine) {
      {
        const on = (c: V3) => c[0] > T(0.9),
          half: V2[] = [
            [0, 0.385],
            [0.45, 0.39],
            [0.72, 0.47],
            [0.88, 0.7],
            [0.96, 1.05],
            [0.98, 1.35],
            [0.93, 1.56],
            [0.78, 1.68],
            [0.45, 1.76],
            [0, 1.78],
          ];
        mirror((s) =>
          k.stroke(
            'F',
            flow(half, 3).map(([y, z]): V2 => [y * s, z]),
            0.024,
            M.black,
            on,
          ),
        );
        k.stroke(
          'F',
          [
            [0, 0.38],
            [0, 1.78],
          ],
          0.012,
          M.grey,
          on,
        );
      } // coupler cover
      const seam: V2[] = [
        [T(3.2), 0.955],
        [T(2.4), 0.945],
        [T(1.4), 0.93],
        [T(0.4), 0.92],
      ];
      k.stroke('W', seam, 0.014, M.grey);
      k.rect('W', T(1.72), T(1.71), 0.2, 0.94, M.grey);
      const ink = tint('#2f373d');
      k.sign('TRA', 0, 2.035, 0.2, ink);
      k.stroke('F', [...round(-0.27, 0.27, 1.935, 2.135, 0.06, 3), [0.21, 1.935]], 0.014, ink, front);
      k.sign('TED1012', -0.86, 2.96, 0.1, M.red);
      mirror((s) => {
        wiper(k, [s * 0.5, 2.29], [s * 1.02, 2.58], 0.75);
        k.paint('F', oval(s * 1.36, 1.25, 0.03, 0.06, 10), M.grey);
      });
    }
    // step plate under the cover
    if (k.lod < 2) k.hip(T(1.4), T(0.3), -0.92, 0.92, 0.2, 0.37, 0.02, 0, W1);
    const cab: V2[] = [
      [T(4.0), 2.14],
      [T(2.55), 2.14],
      [T(2.72), 2.36],
      [T(3.0), 2.62],
      [T(3.2), 2.7],
      [T(4.0), 2.7],
    ];
    if (k.fine)
      k.paint(
        'S',
        cab.map(([x, z]) => [x + (x - T(3.3)) * 0.04, 2.42 + (z - 2.42) * 1.1]),
        M.rubber,
      );
    k.paint('S', cab, M.glass);
    // leaves and name beside the cab
    if (k.lod < 2) {
      const g = tint('#3f8f46', 0.12),
        y = tint('#f0cf1e', 0.12);
      k.paint(
        'S',
        [
          [T(4.52), 1.95],
          [T(4.12), 1.95],
          [T(4.3), 2.36],
        ],
        y,
      );
      k.paint(
        'S',
        [
          [T(4.28), 1.95],
          [T(3.98), 1.95],
          [T(4.1), 2.26],
        ],
        g,
      );
      if (k.fine)
        mirror((s) => k.text('Taroko', [T(3.45), s * (wide1(2.0) + 0.012), 2.0], [-s, 0, 0], [0, 0, 1], 0.24, g));
    }
  }
  // doors carry the bands; their outline runs down to the sill
  const entry = (x: number, w: number) => {
    if (k.lod === 2) return;
    k.ways.push({ x, w, z0: 0.95, z1: 3.0, two: false, how: 'plug' });
    if (k.fine) {
      k.rect('S', x - w / 2 - 0.018, x + w / 2 + 0.018, 0.95, 3.02, M.black, 0.05);
      k.rect('S', x - w / 2, x + w / 2, 0.95, 3.0, W1, 0.04);
      k.rect('S', x - w / 2, x + w / 2, 1.94, 2.5, BAND1);
      k.rect('S', x - w / 2, x + w / 2, 1.7, 1.94, ORANGE1);
      k.rect('S', x - w / 2 - 0.1, x + w / 2 + 0.1, 3.1, 3.115, M.grey);
    }
    pane(k, x, 0.36, 1.9, 2.6, 0.11, { frame: M.black, glass: PANE1 });
  };
  const win = (x: number, split = false) => {
    if (k.lod === 2) return;
    pane(k, x, 0.66, 1.985, 2.455, 0.07, { edge: 0.014, frame: tint('#2c3036'), glass: PANE1 });
    if (split && k.fine) k.rect('S', x - 0.3, x + 0.3, 2.22, 2.25, M.grey);
  };
  if (head) {
    entry(T(7.75), 0.98);
    entry(T(20.3), 0.9);
    pane(k, T(5.75), 0.72, 1.985, 2.455, 0.07, { edge: 0.014, frame: tint('#2c3036'), glass: PANE1 });
    win(T(9.4));
    win(T(11.1), true);
    for (let i = 0; i < 7; i++) win(T(12.15 + i * 1.01));
    win(T(19.2), true);
    k.rect('S', T(11.9), T(10.9), 2.92, 3.06, DISPLAY, 0.02);
    k.rect('S', T(18.9), T(18.0), 2.92, 3.06, DISPLAY, 0.02);
  } else {
    entry(L(2.2), 1.1);
    entry(L(18.95), 0.85);
    for (let i = 0; i < 13; i++) win(L(5.4 + i * 1.0), i === 1 || i === 12);
    k.rect('S', L(6.2), L(7.3), 2.92, 3.06, DISPLAY, 0.02);
    k.rect('S', L(16.4), L(17.2), 2.92, 3.06, DISPLAY, 0.02);
  }
  // long hipped air conditioners with dark grilles on their slopes
  const ac = (x: number, l = 5.3) => {
    if (k.lod < 2) k.box(x - l / 2 - 0.1, x + l / 2 + 0.1, -1.04, 1.04, 3.36, 3.5, AC1);
    k.hip(x - l / 2, x + l / 2, -1.0, 1.0, 3.49, 3.98, 1.35, 0.42, AC1);
    if (!k.fine) return;
    for (const f of [-0.62, 0.62]) {
      k.disc([x + f, 0, 3.98], 0.45, [0, 0, 1], M.dark, 18, 0.012);
      k.rod([x + f, 0, 3.98], [x + f, 0, 4.005], 0.09, AC1, 8);
    }
    mirror((s) => {
      for (const f of [-0.8, 0.8])
        k.quad(
          [x + f - 0.55, s * 0.895, 3.63],
          [x + f + 0.55, s * 0.895, 3.63],
          [x + f + 0.55, s * 0.7, 3.86],
          [x + f - 0.55, s * 0.7, 3.86],
          M.dark,
        );
    });
  };
  if (part === 'tep') {
    ac(L(6.0));
    ac(L(11.8));
    pantograph(k, L(17.2), 3.5, 1);
    highVoltage(k, L(14.9), L(16.1), 3.48, -0.55, 3);
    if (k.lod < 2) k.box(L(14.8), L(16.1), 0.1, 0.8, 3.46, 3.85, M.dark);
  } else {
    ac(head ? T(9.05) : L(6.6));
    ac(head ? T(16.3) : L(14.0));
  }
  // apron under the floor between the bogies
  if (k.lod < 2)
    mirror((s) =>
      k.quad([-5.3, s * 1.262, 0.955], [5.3, s * 1.262, 0.955], [4.9, s * 1.22, 0.83], [-4.9, s * 1.22, 0.83], W1),
    );
  under(
    k,
    part === 'tep'
      ? [
          [-4.4, -2.6, 'b'],
          [-2.3, 1.6, 'g'],
          [1.9, 3.0, 't'],
          [3.2, 4.4, 'b'],
        ]
      : part === 'tem'
        ? [
            [-4.5, -2.6, 't'],
            [-2.3, -0.4, 'b'],
            [0, 4.4, 'g'],
          ]
        : [
            [-4.5, -2.2, 'b'],
            [-1.9, 0.6, 'b'],
            [0.9, 2.3, 't'],
            [2.6, 4.4, 'b'],
          ],
    0.86,
    tint('#6f665c', 0.08),
    1.16,
    0.3,
  );
  if (k.fine)
    plateOf(
      k,
      { ted: '40TED1012', tem: '40TEM1023', tep: '45TEP1011' }[part],
      0.4,
      1.12,
      wide1(1.3) + 0.012,
      M.dark,
      0.34,
      0.1,
    );
  gangway(k, -h, -1, 3.0);
  if (!head) gangway(k, h, 1, 3.0);
  if (k.lod) farBogies(k, head ? [6.6, -7.4] : [7.1, -7.1]);
}

// ---- TEMU2000 ----------------------------------------------------------------------------------------------------------
const W2 = tint('#f4f5f4', 0.28),
  RED2 = tint('#c9142d', 0.26),
  FACE2 = tint('#e0182f', 0.4),
  AC2 = tint('#8f8375', 0.12),
  SEC2: Sec = { w: 1.45, z0: 0.92, zs: 2.6, zt: 3.55, n: 3.9, ws: 1.39, zb: 1.5 };
//                        d     w     sill  should top   round  ws    tuck
const NOSE2: number[][] = [
  [0, 0.42, 0.72, 1.0, 1.2, 2.6, 0.34, 0.9],
  [0.02, 0.6, 0.66, 1.03, 1.26, 2.8, 0.5, 0.92],
  [0.07, 0.78, 0.58, 1.08, 1.34, 3, 0.66, 0.95],
  [0.16, 0.94, 0.48, 1.16, 1.46, 3.2, 0.8, 0.98],
  [0.31, 1.07, 0.38, 1.28, 1.63, 3.4, 0.92, 1.02],
  [0.5, 1.16, 0.29, 1.42, 1.87, 3.5, 1.02, 1.07],
  [0.76, 1.23, 0.23, 1.6, 2.18, 3.6, 1.09, 1.14],
  [1.22, 1.31, 0.18, 1.9, 2.68, 3.7, 1.18, 1.25],
  [1.5, 1.35, 0.17, 2.08, 2.93, 3.7, 1.22, 1.32],
  [1.74, 1.375, 0.53, 2.22, 3.1, 3.8, 1.26, 1.37],
  [1.97, 1.395, 0.9, 2.33, 3.25, 3.8, 1.3, 1.41],
  [2.13, 1.41, 0.91, 2.4, 3.35, 3.8, 1.32, 1.43],
  [2.46, 1.435, 0.92, 2.52, 3.49, 3.8, 1.36, 1.47],
  [2.87, 1.448, 0.92, 2.58, 3.545, 3.9, 1.385, 1.49],
  [3.3, 1.45, 0.92, 2.6, 3.55, 3.9, 1.39, 1.5],
];
/** The brush lettering on the first and last car, as strokes of [x, z, width] measured from the tip. */
const MARK2: [number, number, number][][] = (
  [
    [
      [337, 264, 1],
      [450, 258, 7],
      [560, 238, 11],
      [700, 205, 9],
      [820, 183, 12],
      [920, 177, 15],
      [972, 183, 26],
      [972, 208, 24],
      [930, 228, 14],
      [850, 250, 9],
      [720, 277, 7],
      [550, 297, 1],
    ],
    [
      [512, 248, 15],
      [440, 295, 11],
      [380, 335, 8],
      [354, 362, 14],
      [330, 376, 2],
    ],
    [
      [775, 205, 3],
      [690, 265, 9],
      [620, 310, 10],
      [585, 340, 9],
      [572, 360, 2],
    ],
    [
      [795, 262, 18],
      [830, 290, 14],
      [890, 300, 7],
      [960, 275, 9],
      [1030, 215, 9],
      [1100, 150, 11],
      [1130, 136, 2],
    ],
    [
      [908, 262, 1],
      [1000, 252, 5],
      [1085, 232, 6],
    ],
    [
      [1108, 148, 8],
      [1088, 190, 10],
      [1085, 235, 12],
      [1110, 262, 12],
      [1150, 256, 8],
      [1184, 238, 1],
    ],
  ] as [number, number, number][][]
).map((s) => s.map(([x, y, w]) => [(x - 42) / 135.5, 2.0 - (y - 264) * 0.00777, w / 132]));
export function puyuma(k: Kit, part: 'ted' | 'tem' | 'tep') {
  const head = part === 'ted',
    len = head ? 22.095 : 20.7,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.1,
    T = (d: number) => tip - d,
    L = (x: number) => -h + x;
  k.body({
    back: -h,
    front: head ? tip : h,
    sec: SEC2,
    m: W2,
    end: W2,
    cuts: [0.5],
    chin: 1.75,
    crease: 34,
    nose: head ? NOSE2 : undefined,
  });
  // two red bands; they stop on both sides of the emblem with a rounded upper corner
  const gap = head ? T(11.33) : L(13.6),
    top = 1.585,
    lines = (a: number, b: number, round0: boolean, round1: boolean) => {
      const c = (x: number, s: number): V2[] => [
        [x, 1.3],
        [x + s * 0.02, 1.37],
        [x + s * 0.1, 1.46],
        [x + s * 0.22, 1.53],
        [x + s * 0.42, top],
      ];
      k.paint(
        'S',
        [
          ...(round0
            ? c(a, 1)
            : ([
                [a, 1.3],
                [a, top],
              ] as V2[])),
          ...(round1
            ? c(b, -1).reverse()
            : ([
                [b, top],
                [b, 1.3],
              ] as V2[])),
        ],
        RED2,
      );
      k.rect('S', a, b, 1.11, 1.255, RED2);
    };
  if (head) {
    lines(-h, gap - 0.6, false, true);
    lines(gap + 0.6, T(5.1), true, false);
    k.paint(
      'S',
      [
        [T(5.1), 1.3],
        [T(4.43), 1.3],
        [T(4.88), top],
        [T(5.1), top],
      ],
      RED2,
    );
    k.paint(
      'S',
      [
        [T(5.1), 1.11],
        [T(4.2), 1.11],
        [T(4.4), 1.255],
        [T(5.1), 1.255],
      ],
      RED2,
    );
  } else {
    lines(-h, gap - 0.6, false, true);
    lines(gap + 0.6, h, true, false);
  }
  const entry = (x: number, w: number, ww = 0.42) => {
    if (k.lod === 2) return;
    k.ways.push({ x, w, z0: 1.17, z1: 3.12, two: false, how: 'pocket' });
    if (k.fine) {
      k.rect('S', x - w / 2 - 0.02, x + w / 2 + 0.02, 1.15, 3.14, M.grey, 0.16);
      k.rect('S', x - w / 2, x + w / 2, 1.17, 3.12, W2, 0.14);
      k.rect('S', x - w / 2, x + w / 2, 1.3, top, RED2);
      k.rect('S', x - w / 2, x + w / 2, 1.17, 1.255, RED2);
      k.rect('S', x - w / 2 - 0.12, x + w / 2 + 0.12, 3.22, 3.235, M.grey);
      mirror((s) => k.box(x - w / 2, x + w / 2, s > 0 ? 1.4 : -1.47, s > 0 ? 1.47 : -1.4, 1.11, 1.14, M.grey));
    }
    pane(k, x, ww, 2.12, 2.94, 0.09, { glass: M.glass });
  };
  const win = (x: number, w = 0.72) => pane(k, x, w, 2.03, 2.7, 0.1);
  if (head) {
    const face = (c: V3, n: V3) => n[0] > 0.1 && c[0] > T(2.95),
      frame = tint('#23282b', 0.3);
    const edge: V2[] = [
        [0.52, 0.6],
        [0.53, 0.8],
        [0.56, 1.02],
        [0.68, 1.32],
        [0.84, 1.67],
        [0.98, 1.9],
        [1.12, 2.18],
        [1.24, 2.52],
        [1.3, 2.9],
        [1.31, 3.6],
      ],
      side = flow(edge, k.fine ? 3 : 1); // the red face narrows towards the chin
    for (let i = 0; i + 1 < side.length; i++) {
      const [y0, z0] = side[i],
        [y1, z1] = side[i + 1];
      k.paint(
        'F',
        [
          [-y0, z0],
          [y0, z0],
          [y1, z1],
          [-y1, z1],
        ],
        FACE2,
        face,
      );
    }
    k.paint(
      'F',
      ease(
        [
          [-0.7, 2.4],
          [0.7, 2.4],
          [1.24, 2.58],
          [1.28, 3.02],
          [0.6, 3.13],
          [-0.6, 3.13],
          [-1.28, 3.02],
          [-1.24, 2.58],
        ],
        [0.3, 0.3, 0.06, 0.06, 0.6, 0.6, 0.06, 0.06],
      ),
      frame,
      face,
    );
    k.paint(
      'F',
      ease(
        [
          [-0.69, 2.45],
          [0.69, 2.45],
          [1.19, 2.62],
          [1.22, 2.98],
          [0.6, 3.08],
          [-0.6, 3.08],
          [-1.22, 2.98],
          [-1.19, 2.62],
        ],
        [0.3, 0.3, 0.05, 0.05, 0.6, 0.6, 0.05, 0.05],
      ),
      tint('#2c3a42', 0.95, 0.12),
      face,
    );
    // display and lamps on the brow, lamp pods below the windscreen
    k.paint('F', round(-0.31, 0.31, 3.19, 3.45, 0.07), frame, face);
    if (k.fine) {
      k.paint('F', round(-0.26, 0.26, 3.225, 3.415, 0.04), M.black, face);
      k.sign('普悠瑪', 0, 3.32, 0.15, M.led);
      k.sign('TED2028', -0.84, 2.93, 0.1, M.white);
    }
    mirror((s) => {
      const at = (p: V2[]): V2[] => p.map(([y, z]) => [y * s, z]);
      k.paint('F', at(round(0.58, 1.02, 3.18, 3.46, 0.12, 4)), frame, face);
      if (k.fine) k.paint('F', at(round(0.63, 0.97, 3.21, 3.43, 0.1, 4)), tint('#5d686e', 0.85), face);
      lamp(k, s * 0.8, 3.32, 0.1, 'w', { rim: M.bright });
      const pod = (g: number): V2[] =>
        ease(
          [
            [0.24 + g, 1.75 + g],
            [0.82, 1.73 + g],
            [0.98 - g, 1.86],
            [0.98 - g, 2.12 - g * 0.4],
            [0.8, 2.2 - g],
            [0.62, 2.17 - g],
            [0.24 + g, 1.94 - g * 0.6],
          ],
          [0.08, 0.1, 0.08, 0.08, 0.06, 0.08, 0.08],
        );
      k.paint('F', at(pod(0)), frame, face);
      if (k.fine) k.paint('F', at(pod(0.035)), tint('#3a444b', 0.9), face);
      lamp(k, s * 0.775, 1.975, 0.125, 'w', { rim: M.grey });
      lamp(k, s * 0.45, 1.88, 0.065, 'r', { rim: M.dark });
      if (k.fine) {
        for (let i = 0; i < 6; i++)
          k.rect('S', T(1.48), T(1.28 - i * 0.065), 0.72 - i * 0.052, 0.735 - i * 0.052, M.black);
        k.paint('S', oval(T(0.9), 1.28, 0.09, 0.045, 12), M.grey);
      }
    });
    if (k.fine) {
      const front = (c: V3) => c[0] > T(1.2);
      k.stroke(
        'F',
        flow(
          [
            [0, 0.36],
            [0.5, 0.365],
            [0.8, 0.45],
            [0.98, 0.68],
            [1.07, 1.02],
            [1.06, 1.35],
            [0.99, 1.57],
            [0.9, 1.65],
            [0.6, 1.685],
            [0, 1.69],
          ] as V2[],
          3,
        ),
        0.02,
        M.black,
        front,
      );
      k.stroke(
        'F',
        flow(
          [
            [0, 0.36],
            [-0.5, 0.365],
            [-0.8, 0.45],
            [-0.98, 0.68],
            [-1.07, 1.02],
            [-1.06, 1.35],
            [-0.99, 1.57],
            [-0.9, 1.65],
            [-0.6, 1.685],
            [0, 1.69],
          ] as V2[],
          3,
        ),
        0.02,
        M.black,
        front,
      );
      k.stroke(
        'F',
        [
          [0, 0.34],
          [0, 1.69],
        ],
        0.014,
        M.black,
        front,
      );
      k.stroke(
        'W',
        [
          [T(2.0), 0.905],
          [T(0.74), 0.905],
        ],
        0.012,
        M.grey,
      );
      k.rect('S', T(0.747), T(0.735), 0.15, 0.905, M.grey);
      wiper(k, [-0.12, 2.41], [-0.6, 2.62], 0.75);
      wiper(k, [0.72, 2.42], [0.24, 2.58], 0.75);
    }
    if (k.lod < 2) {
      k.prism(
        [
          [T(0.46), 0.17],
          [T(0.52), 0.33],
          [T(1.45), 0.33],
          [T(1.45), 0.16],
        ],
        -1.02,
        1.02,
        W2,
      );
    }
    // cab side window, crew door with its hand rails
    const cab: V2[] = [
        [T(1.26), 2.3],
        [T(1.4), 2.25],
        [T(2.47), 2.25],
        [T(2.47), 2.89],
        [T(1.84), 2.89],
        [T(1.62), 2.78],
      ],
      r = [0.1, 0.06, 0.1, 0.1, 0.12, 0.12],
      mid = [T(1.9), 2.58];
    if (k.fine)
      k.paint(
        'S',
        ease(
          cab.map(([x, z]): V2 => [mid[0] + (x - mid[0]) * 1.05, mid[1] + (z - mid[1]) * 1.08]),
          r,
        ),
        M.rubber,
      );
    k.paint('S', ease(cab, r), M.glass);
    door(k, T(3.16), 0.58, 1.14, 3.05, { m: W2, win: [0.36, 2.2, 2.87], half: 1.4, r: 0.03, wr: 0.06, seam: M.black });
    rail(k, T(2.83), 1.28, 2.55);
    rail(k, T(3.5), 1.28, 2.55);
    win(T(4.4), 0.66);
    entry(T(7.53), 0.92);
    for (let i = 0; i < 9; i++) win(T(8.9 + i * 1.055));
    entry(T(19.25), 0.92);
    win(T(20.75), 0.5);
    k.rect('S', T(10.6), T(9.2), 3.0, 3.18, DISPLAY, 0.03);
    k.rect('S', T(17.6), T(16.8), 3.0, 3.18, DISPLAY, 0.03);
    if (k.lod < 2)
      for (const st of MARK2) {
        k.brush(
          'L',
          st.map(([d, z, w]) => [T(d), z, w]),
          RED2,
        );
        k.brush(
          'R',
          st.map(([d, z, w]) => [T(10.6 - d), z, w]),
          RED2,
        );
      }
  } else {
    const tp = part === 'tep';
    entry(L(tp ? 5.0 : 2.0), 1.1, 0.5);
    if (tp) win(L(1.3), 0.8);
    for (let i = 0; i < (tp ? 11 : 13); i++) win(L((tp ? 6.95 : 4.45) + i * 1.055));
    entry(L(19.2), 0.85);
    k.rect('S', L(tp ? 7.6 : 4.8), L(tp ? 8.8 : 6.1), 3.0, 3.18, DISPLAY, 0.03);
    k.rect('S', L(16.9), L(17.5), 3.0, 3.18, DISPLAY, 0.03);
  }
  // arched covers over the air conditioners, flat along the middle and sloping at both ends
  const hump = (x: number, l: number) => {
    const n = k.fine ? 10 : k.lod ? 4 : 6,
      arch = (f: number, g: number): V3[] =>
        Array.from({ length: n + 1 }, (_, i) => {
          const t = (i / n) * Math.PI;
          return [f, Math.cos(t) * 1.0, 3.42 + g * Math.sin(t) ** 0.8];
        }),
      rings = [arch(x - l / 2, 0.06), arch(x - l / 2 + 0.5, 0.42), arch(x + l / 2 - 0.5, 0.42), arch(x + l / 2, 0.06)];
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < n; i++) k.quad(rings[r][i], rings[r][i + 1], rings[r + 1][i + 1], rings[r + 1][i], AC2);
    if (!k.fine) return;
    for (const f of [-0.85, 0.85]) {
      k.disc([x + f, 0, 3.835], 0.46, [0, 0, 1], M.dark, 18, 0.015);
      k.rod([x + f, 0, 3.84], [x + f, 0, 3.865], 0.1, AC2, 8);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        k.rod(
          [x + f - Math.cos(a) * 0.45, -Math.sin(a) * 0.45, 3.855],
          [x + f + Math.cos(a) * 0.45, Math.sin(a) * 0.45, 3.855],
          0.008,
          AC2,
          4,
        );
      }
    }
    mirror((s) => {
      for (let j = 0; j < 4; j++) {
        const p = (t: number): [number, number] => {
            const a = (t * Math.PI) / 180;
            return [s * Math.cos(a) * 1.008, 3.42 + 0.42 * Math.sin(a) ** 0.8 + 0.005];
          },
          [y0, z0] = p(14 + j * 8),
          [y1, z1] = p(18 + j * 8);
        k.quad([x - 1.1, y0, z0], [x + 1.1, y0, z0], [x + 1.1, y1, z1], [x - 1.1, y1, z1], M.dark);
      }
    });
  };
  if (part === 'tep') {
    hump(L(10.2), 3.5);
    hump(L(14.0), 3.5);
    pantograph(k, L(4.3), 3.55, 1);
    highVoltage(k, L(1.6), L(2.9), 3.53, 0.3, 3);
    if (k.lod < 2) k.box(L(0.5), L(1.4), -0.6, 0.6, 3.5, 3.95, M.grey);
    insulator(k, L(2.2), -0.5, 3.53, 0.4);
  } else {
    for (const x of head ? [T(9.5), T(13.1), T(16.9)] : [L(4.6), L(10.2), L(15.8)]) hump(x, 3.4);
  }
  under(
    k,
    part === 'tep'
      ? [
          [-4.3, -1.8, 'g'],
          [-1.5, 1.6, 'g'],
          [1.9, 2.9, 't'],
          [3.1, 4.4, 'b'],
        ]
      : part === 'tem'
        ? [
            [-4.5, -2.4, 'b'],
            [-2.1, -0.9, 't'],
            [-0.6, 2.4, 'g'],
            [2.7, 4.4, 'b'],
          ]
        : [
            [-4.5, -2.6, 'b'],
            [-2.3, -0.2, 'b'],
            [0.1, 1.5, 't'],
            [1.8, 4.3, 'b'],
          ],
    0.92,
    tint('#6f665c', 0.08),
    1.2,
    0.3,
  );
  if (k.fine)
    plateOf(
      k,
      { ted: '40TED2028', tem: '40TEMB2011', tep: '45TEP2031' }[part],
      gap,
      1.13,
      1.435,
      tint('#1f3a78', 0.2),
      0.34,
      0.11,
    );
  gangway(k, -h, -1, 3.1);
  if (!head) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, head ? [6.5, -7.6] : [7.2, -7.2]);
}
