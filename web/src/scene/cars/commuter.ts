// Commuter trains: EMU500 and 600, EMU700, EMU800, EMU900, and the two tourist sets rebuilt from EMU500 (Shanlan and Haifeng).
import { ease, flow, Kit, M, oval, round, tint, type Paint, type Sec, type V2, type V3 } from './kit.ts';
import {
  chevrons,
  cooler,
  coupler,
  door,
  farBogies,
  gangway,
  highVoltage,
  hoses,
  lamp,
  mirror,
  pane,
  pantograph,
  plateOf,
  roofRibs,
  side,
  trMark,
  under,
  wiper,
} from './gear.ts';

const STEEL = tint('#b4b5b2', 0.42),
  LEAF = tint('#a9aaa8', 0.36),
  RUST = tint('#8c7c6e', 0.1),
  YEL = tint('#f0c21c', 0.18),
  BOX = tint('#6f6a64', 0.08),
  LIT = tint('#1f2529', 0.35);
export type Unit = 'front' | 'mid' | 'pan' | 'trail';

interface Side {
  doors: number[];
  w: number;
  z0: number;
  z1: number;
  win: [number, number][];
  wz: V2;
  r: number;
  leaf: Paint;
  seam?: Paint;
  top?: Paint;
  frame?: Paint;
  dz?: V2;
  bar?: boolean;
  half: number;
}
/** Double doors and windows along both sides. */
function openings(k: Kit, o: Side) {
  for (const [x, w] of o.win) {
    pane(k, x, w, o.wz[0], o.wz[1], o.r, { frame: o.frame ?? M.rubber, edge: 0.035 });
    if (k.fine && o.bar && w > 0.7) k.rect('S', x - w / 2, x + w / 2, o.wz[1] - 0.3, o.wz[1] - 0.27, M.steel);
  }
  for (const x of o.doors) {
    door(k, x, o.w, o.z0, o.z1, {
      m: o.leaf,
      two: true,
      win: [o.w / 2 - 0.26, ...(o.dz ?? [1.95, 2.8])] as [number, number, number],
      half: o.half,
      r: 0.03,
      seam: o.seam ?? M.dark,
      opens: 'pocket',
    });
    if (o.top && k.fine) k.rect('S', x - o.w / 2, x + o.w / 2, o.z1 - 0.12, o.z1 - 0.01, o.top);
    if (k.fine) k.rect('S', x - o.w / 2 - 0.12, x + o.w / 2 + 0.12, o.z1 + 0.08, o.z1 + 0.095, M.grey);
  }
}
const beads = (k: Kit, x0: number, x1: number, zs: number[], m: Paint, w = 0.022) => {
  if (k.fine) for (const z of zs) k.rect('S', x0, x1, z - w / 2, z + w / 2, m);
};
const roof = (k: Kit, h: number, zt: number, m: Paint, x1 = h) =>
  roofRibs(k, -h + 0.1, x1 - 0.1, [-0.85, -0.5, 0.5, 0.85], (y) => zt - 0.035 * y * y * 2, m, 0.04);
// ---- EMU500 and EMU600 ------------------------------------------------------------------------------------------------
const B5 = tint('#1f4fb4', 0.26),
  W5 = tint('#eceff0', 0.24),
  SEC5: Sec = { w: 1.44, z0: 0.98, zs: 3.08, zt: 3.62, n: 3 };
export function emu500(k: Kit, part: Unit, o: { no?: string; kind?: '500' | '600' } = {}) {
  const front = part === 'front',
    len = 20,
    h = len / 2 - 0.27,
    X = (d: number) => h - d,
    six = o.kind === '600';
  k.body({
    back: -h,
    front: h,
    sec: SEC5,
    m: STEEL,
    end: front ? B5 : STEEL,
    roof: tint('#9d9890', 0.16),
    cuts: [0.5],
    crease: 30,
    face: front ? (y, z) => -0.05 * Math.max(0, Math.abs(y) - 0.6) ** 1.5 - 0.2 * Math.max(0, z - 3.2) ** 2 : undefined,
  });
  k.rect('S', -h, h, 2.0, 2.13, B5);
  k.rect('S', -h, h, 1.93, 1.995, W5);
  k.rect('S', -h, h, 3.17, 3.29, B5);
  beads(k, -h, h, six ? [1.15, 1.32, 1.49, 1.66, 2.95] : [1.12, 1.27, 1.42, 1.57, 1.72, 2.99], tint('#84867f', 0.3));
  if (front) {
    // blue cab: wraps round the corner, its edge runs down and forward
    k.paint(
      'S',
      [
        [X(1.95), 3.8],
        [X(1.5), 2.13],
        [X(0.75), 2.13],
        [X(0.75), 3.8],
      ],
      B5,
    );
    k.paint(
      'S',
      [
        [X(0.75), 0.9],
        [X(0.75), 3.8],
        [h + 1, 3.8],
        [h + 1, 0.9],
      ],
      B5,
    );
    k.paint(
      'S',
      [
        [X(0.75), 0.9],
        [X(0.75), 2.13],
        [X(1.5), 2.13],
        [X(1.28), 1.6],
        [X(0.95), 0.9],
      ],
      B5,
    );
    k.rect('T', X(0.6), h + 1, -2, 2, B5, 0, (_c, n) => n[0] > -0.2);
    k.fill((c, n) => n[0] > 0.25 && c[0] > h - 0.6, B5);
    const lines: [number, number, number][] = [
      [2.07, 2.15, 0.6],
      [1.97, 2.02, 0.71],
      [1.86, 1.93, 0.8],
    ];
    for (const [z0, z1, y] of lines) {
      k.rect('S', X(1.5), h + 1, z0, z1, W5);
      mirror((s) =>
        k.paint(
          'F',
          side(
            [
              [y, z0],
              [1.6, z0],
              [1.6, z1],
              [y, z1],
            ],
            s,
          ),
          W5,
        ),
      );
    }
    if (k.lod < 2)
      mirror((s) =>
        k.paint(
          'F',
          side(
            [
              [0.71, 1.15],
              [0.755, 1.15],
              [0.755, 1.98],
              [0.71, 1.98],
            ],
            s,
          ),
          W5,
        ),
      );
    mirror((s) => {
      if (k.fine) k.paint('F', side(round(0.56, 1.3, 2.15, 3.0, 0.12, 3), s), M.rubber);
      k.paint('F', side(round(0.6, 1.26, 2.19, 2.96, 0.09, 3), s), M.cab);
      wiper(k, [s * 0.92, 3.04], [s * 0.72, 2.5], 0.45);
      lamp(k, s * 0.76, 1.64, 0.095, 'w', { rim: M.bright, out: 0.05 });
      if (k.lod < 2) {
        k.rod([h - 0.04, s * 1.06, 1.64], [h + 0.05, s * 1.06, 1.64], 0.17, B5, 18);
        k.rod([h, s * 1.06, 1.64], [h + 0.06, s * 1.06, 1.64], 0.08, M.tail, 12);
      }
      hoses(k, h + 0.05, [s * 0.72], 1.25);
      hoses(k, h + 0.02, [s * 0.36, s * 0.48], 0.86);
      if (k.fine) {
        k.pipe(
          [
            [h + 0.02, s * 1.37, 1.3],
            [h + 0.05, s * 1.37, 1.34],
            [h + 0.05, s * 1.37, 1.74],
            [h + 0.02, s * 1.37, 1.78],
          ],
          0.012,
          M.dark,
          4,
        );
        k.paint('F', side(round(0.64, 0.78, 3.09, 3.28, 0.01, 1), s), YEL);
      }
    });
    if (k.fine) {
      k.paint('F', round(0.86, 1.16, 3.1, 3.23, 0.06), M.black);
      k.paint('F', round(0.875, 1.145, 3.115, 3.215, 0.05), M.white);
      k.sign('區間車', 1.01, 3.165, 0.1, M.black);
      k.sign(o.no ?? 'EMC515', -0.93, 2.87, 0.1, M.red);
    }
    // gangway portal with the blue door inside it
    const f = tint('#aeb1b0', 0.38),
      d = six ? 0.3 : 0.42,
      x1 = h + d;
    if (k.lod < 2) {
      mirror((s) =>
        k.plate(
          side(
            [
              [0.44, 1.02],
              [0.6, 1.02],
              [0.6, 3.2],
              [0.44, 3.2],
            ],
            s,
          ),
          h - 0.02,
          x1,
          f,
        ),
      );
      k.plate(
        [
          [-0.6, 3.2],
          [0.6, 3.2],
          [0.5, 3.36],
          [-0.5, 3.36],
        ],
        h - 0.02,
        x1,
        f,
      );
      k.box(h - 0.02, x1, -0.75, 0.75, 1.0, 1.1, f);
      const q = h + 0.05;
      k.box(h - 0.02, q, -0.44, 0.44, 1.1, 3.2, B5);
      k.poly(
        round(-0.21, 0.21, 2.2, 2.96, 0.16, k.fine ? 4 : 1).map((p): V3 => [q + 0.012, ...p]),
        M.rubber,
      );
      k.poly(
        round(-0.17, 0.17, 2.24, 2.92, 0.13, k.fine ? 4 : 1).map((p): V3 => [q + 0.018, ...p]),
        M.glass,
      );
      k.quad([q + 0.012, -0.34, 1.68], [q + 0.012, 0.34, 1.68], [q + 0.012, 0.34, 2.1], [q + 0.012, -0.34, 2.1], W5);
      if (k.fine)
        k.poly(
          oval(0, 1.94, 0.2, 0.09, 14).map((p): V3 => [q + 0.018, ...p]),
          B5,
        );
      // warning plate and its side pieces
      chevrons(
        k,
        h + 0.08,
        [
          [-1.4, 0.55],
          [-1.1, 0.2],
          [1.1, 0.2],
          [1.4, 0.55],
        ],
        0.06,
      );
      mirror((s) =>
        chevrons(
          k,
          h + 0.06,
          side(
            [
              [1.02, 0.5],
              [1.4, 0.5],
              [1.42, 1.0],
              [1.02, 1.0],
            ],
            s,
          ),
          0.05,
        ),
      );
      k.box(h - 0.4, h + 0.02, -1.0, 1.0, 0.55, 0.98, M.dark);
      coupler(k, h, 1, 0.52);
    }
    // twin headlamps on the roof edge
    if (k.lod < 2) {
      k.plate(
        ease(
          [
            [-0.32, 3.42],
            [0.32, 3.42],
            [0.34, 3.72],
            [-0.34, 3.72],
          ],
          0.07,
        ),
        h - 0.5,
        h + 0.06,
        B5,
      );
      for (const y of [-0.155, 0.155]) {
        k.rod([h, y, 3.57], [h + 0.09, y, 3.57], 0.13, M.bright, 18);
        k.rod([h, y, 3.57], [h + 0.1, y, 3.57], 0.1, M.lamp, 18);
      }
    }
    pane(k, X(1.15), 0.95, 2.22, 2.86, 0.1, { frame: M.bright, edge: 0.045 });
    if (k.fine) k.rect('S', X(1.17), X(1.13), 2.22, 2.86, M.bright);
    openings(k, {
      doors: [X(4.7), X(10.2), X(15.8)],
      w: 1.3,
      z0: 1.06,
      z1: 3.06,
      win: [
        [X(6.75), 0.9],
        [X(8.2), 0.9],
        [X(12.2), 0.9],
        [X(13.7), 0.9],
        [X(18.0), 1.1],
      ],
      wz: [2.23, 2.86],
      r: 0.12,
      leaf: LEAF,
      top: YEL,
      bar: true,
      half: 1.44,
      frame: M.bright,
    });
  } else
    openings(k, {
      doors: [X(4.2), X(10), X(15.8)],
      w: 1.3,
      z0: 1.06,
      z1: 3.06,
      win: [
        [X(1.9), part === 'pan' ? 0.6 : 1.1],
        [X(6.3), 0.9],
        [X(7.9), 0.9],
        [X(12.1), 0.9],
        [X(13.7), 0.9],
        [X(18.1), 1.1],
      ],
      wz: [2.23, 2.86],
      r: 0.12,
      leaf: LEAF,
      top: YEL,
      bar: true,
      half: 1.44,
      frame: M.bright,
    });
  roof(k, h, 3.62, RUST, front ? h - 0.8 : h);
  const ac = (x: number) => cooler(k, x - 2.2, x + 2.2, 1.14, 3.5, 0.44, RUST, { dx: 0.5, dy: 0.42, fans: 3 });
  if (part === 'pan') {
    pantograph(k, X(3.2), 3.62, 1);
    highVoltage(k, X(5.6), X(7.4), 3.6, 0.45, 4);
    if (k.lod < 2) {
      k.box(X(1.5), X(0.5), -0.5, 0.5, 3.58, 3.98, RUST);
      k.box(X(7), X(5.8), -0.8, -0.1, 3.58, 3.88, M.grey);
    }
    ac(X(10.6));
    ac(X(15.8));
  } else {
    ac(X(front ? 4.0 : 4.6));
    ac(X(15.2));
  }
  under(
    k,
    part === 'front'
      ? [
          [-4.6, -2.9, 'b'],
          [-2.6, -1.5, 't'],
          [-1.2, 1.7, 'g'],
          [2.0, 3.0, 'w'],
          [3.2, 4.5, 'b'],
        ]
      : part === 'pan'
        ? [
            [-4.6, -1.2, 'g'],
            [-0.9, 2.2, 'g'],
            [2.5, 4.4, 'b'],
          ]
        : [
            [-4.5, -2.8, 'b'],
            [-2.4, -0.5, 'b'],
            [-0.2, 1.2, 't'],
            [1.6, 4.2, 'g'],
          ],
    0.98,
    BOX,
  );
  if (k.fine)
    plateOf(
      k,
      { front: '45EMC515', mid: '45EM515', pan: '45EP515', trail: '40ET515' }[part],
      X(11.2),
      1.27,
      1.445,
      B5,
      0.4,
      0.12,
    );
  gangway(k, -h, -1, 3.1);
  if (!front) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, [6.9, -6.9]);
}

// ---- Shanlan and Haifeng: EMU500 sets rebuilt as tourist trains -----------------------------------------------------------
export function seaAndMist(k: Kit, part: Unit, which: 'haifeng' | 'shanlan', shade = 0) {
  const front = part === 'front',
    h = 20 / 2 - 0.27,
    X = (d: number) => h - d,
    sea = which === 'haifeng',
    steps = sea ? ['#7fd6d2', '#8fdad0', '#a9e0d0', '#c3e8d6'] : ['#d3e06a', '#cfdf7a', '#c6dd86', '#bcd992'],
    C = tint(steps[Math.min(3, shade)], 0.26),
    low = sea ? '海風' : '山嵐',
    ink = tint(sea ? '#3d4a3f' : '#4a4d3a', 0.15);
  k.body({
    back: -h,
    front: h,
    sec: SEC5,
    m: C,
    end: C,
    roof: tint('#a9aeab', 0.16),
    cuts: [0.5],
    crease: 30,
    face: front
      ? (y, z) => -0.05 * Math.max(0, Math.abs(y) - 0.6) ** 1.5 - 0.22 * Math.max(0, z - 3.15) ** 2
      : undefined,
  });
  beads(k, -h, front ? X(0.6) : h, [1.12, 1.27, 1.42, 1.57, 1.72], tint(sea ? '#6cc3bf' : '#bccb57', 0.2), 0.016);
  if (front) {
    k.fill((c) => c[0] > h - 0.6 && c[2] > 1, C);
    k.rect('T', X(0.5), h + 1, -2, 2, C);
    const win = (p: V2[], g: V2[]) => {
      k.paint('F', p, M.black);
      if (k.fine) k.paint('F', g, M.cab);
      else k.paint('F', g, M.cab);
    };
    mirror((s) => {
      win(side(round(0.5, 1.32, 1.98, 3.1, 0.16, 4), s), side(round(0.56, 1.26, 2.04, 3.04, 0.12, 4), s));
      wiper(k, [s * 0.95, 3.14], [s * 0.78, 2.52], 0.5);
      if (k.lod < 2) {
        k.plate(
          side(
            ease(
              [
                [0.52, 1.45],
                [1.24, 1.45],
                [1.24, 1.83],
                [0.52, 1.83],
              ],
              0.18,
              5,
            ),
            s,
          ),
          h - 0.06,
          h + 0.035,
          C,
        );
        k.rod([h, s * 1.02, 1.64], [h + 0.055, s * 1.02, 1.64], 0.15, C, 20);
        k.rod([h, s * 1.02, 1.64], [h + 0.07, s * 1.02, 1.64], 0.085, M.black, 16);
        k.rod([h, s * 0.72, 1.64], [h + 0.055, s * 0.72, 1.64], 0.13, M.bright, 20);
        k.rod([h, s * 0.72, 1.64], [h + 0.065, s * 0.72, 1.64], 0.1, M.lamp, 18);
      }
      hoses(k, h + 0.03, [s * 0.8, s * 0.9], 1.3);
      hoses(k, h + 0.02, [s * 0.42], 0.7);
    });
    win(round(-0.32, 0.32, 1.98, 3.08, 0.12, 4), round(-0.27, 0.27, 2.03, 3.03, 0.1, 4));
    if (k.fine) {
      k.rect('F', -0.36, -0.35, 1.0, 3.2, M.grey);
      k.rect('F', 0.35, 0.36, 1.0, 3.2, M.grey);
      k.sign(low[0], 0, 1.78, 0.24, ink);
      k.sign(low[1], 0, 1.3, 0.24, ink);
      k.sign(sea ? 'HAIFENG' : 'SHANLAN', 0, 1.54, 0.065, ink);
      k.paint('F', round(0.82, 1.18, 3.2, 3.34, 0.07), M.black);
      k.paint('F', round(0.835, 1.165, 3.215, 3.325, 0.055), M.white);
      k.sign('觀光專列', 1.0, 3.27, 0.085, M.black);
    }
    if (k.lod < 2) {
      k.plate(
        ease(
          [
            [-0.32, 3.4],
            [0.32, 3.4],
            [0.33, 3.74],
            [-0.33, 3.74],
          ],
          0.08,
        ),
        h - 0.55,
        h + 0.07,
        C,
      );
      for (const y of [-0.155, 0.155]) {
        k.rod([h, y, 3.57], [h + 0.09, y, 3.57], 0.125, M.bright, 18);
        k.rod([h, y, 3.57], [h + 0.1, y, 3.57], 0.098, M.lamp, 18);
      }
      k.plate(
        [
          [-1.4, 1.0],
          [-1.4, 0.55],
          [-1.2, 0.24],
          [1.2, 0.24],
          [1.4, 0.55],
          [1.4, 1.0],
        ],
        h - 0.5,
        h - 0.02,
        M.black,
      );
      coupler(k, h, 1, 0.5);
    }
    pane(k, X(0.95), 0.62, 2.15, 2.82, 0.12, { frame: M.bright, edge: 0.04 });
  }
  if (k.lod < 2) pane(k, X(9.7), 1.15, 1.55, 2.86, 0.1, { frame: M.bright, edge: 0.04 });
  openings(k, {
    doors: [X(3.95), X(15.5)],
    w: 1.1,
    z0: 1.02,
    z1: 3.04,
    win: [
      ...(front ? [] : ([[X(1.6), 1.1]] as [number, number][])),
      [X(5.9), 1.15],
      [X(7.8), 1.15],
      [X(11.6), 1.15],
      [X(13.5), 1.15],
      [X(17.45), 1.15],
    ],
    wz: [2.05, 2.86],
    r: 0.1,
    leaf: C,
    half: 1.44,
    frame: M.bright,
    dz: [1.45, 2.85],
  });
  if (k.fine) {
    k.letters(low, X(2.5), 2.5, 1.442, 0.34, ink);
    k.letters(sea ? 'HAIFENG' : 'SHANLAN', X(2.5), 2.18, 1.442, 0.11, ink);
  }
  roof(k, h, 3.62, M.grey, front ? h - 0.8 : h);
  const ac = (x: number) =>
    cooler(k, x - 2.2, x + 2.2, 1.14, 3.5, 0.44, tint('#b9beba', 0.16), { dx: 0.5, dy: 0.42, fans: 3 });
  if (part === 'pan') {
    pantograph(k, X(3.2), 3.62, 1);
    highVoltage(k, X(5.6), X(7.4), 3.6, 0.45, 4);
    if (k.lod < 2) k.box(X(1.5), X(0.5), -0.5, 0.5, 3.58, 3.98, M.grey);
    ac(X(10.6));
    ac(X(15.8));
  } else {
    ac(X(4.3));
    ac(X(15.2));
  }
  under(
    k,
    [
      [-4.6, -2.6, 'b'],
      [-2.3, -1.2, 't'],
      [-0.9, 1.9, 'g'],
      [2.2, 4.4, 'b'],
    ],
    0.98,
    M.dark,
  );
  gangway(k, -h, -1, 3.1);
  if (!front) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, [6.9, -6.9]);
}

// ---- EMU700 ------------------------------------------------------------------------------------------------------------
const B7 = tint('#1c46b8', 0.3),
  O7 = tint('#f39a2c', 0.24),
  G7 = tint('#b3b3ae', 0.38),
  SEC7: Sec = { w: 1.45, z0: 0.95, zs: 3.05, zt: 3.6, n: 3.2, ws: 1.41, zb: 1.25 };
export function emu700(k: Kit, part: Unit) {
  const front = part === 'front',
    len = front ? 20.741 : 20.3,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.05,
    X = (d: number) => (front ? tip : h) - d,
    top = front ? tip : h;
  k.body({
    back: -h,
    front: top,
    sec: SEC7,
    m: G7,
    end: G7,
    roof: tint('#9a948a', 0.14),
    cuts: [0.5],
    chin: 0.95,
    crease: 26,
    nose: front
      ? [
          [0, 1.27, 0.2, 2.95, 3.48, 3.3, 1.2, 1.2],
          [0.26, 1.42, 0.2, 3.02, 3.58, 3.2, 1.32, 1.25],
          [0.6, 1.45, 0.2, 3.05, 3.6, 3.2, 1.36, 1.25],
          [0.95, 1.45, 0.22, 3.05, 3.6, 3.2, 1.38, 1.25],
          [1.2, 1.45, 0.95, 3.05, 3.6, 3.2, 1.41, 1.25],
        ]
      : undefined,
    face: front
      ? (y, z) => (z > 1.25 ? -0.1 * (z - 1.25) - 0.35 * Math.max(0, z - 3.1) ** 2 : -0.3 * (1.25 - z)) - 0.05 * y * y
      : undefined,
  });
  k.rect('S', -h, top + 1, 1.88, 2.06, B7);
  k.rect('S', -h, top + 1, 1.8, 1.875, W5);
  k.rect('S', -h, top + 1, 1.7, 1.795, O7);
  k.rect('S', -h, top + 1, 3.2, 3.3, B7);
  const slash = (x: number, s: number) =>
    k.paint(
      'S',
      [
        [x, 2.0],
        [x + s * 2.5, 2.0],
        [x + s * 2.35, 2.12],
        [x + s * 0.75, 3.8],
        [x, 3.8],
      ],
      B7,
    );
  slash(-h, 1);
  if (!front) slash(h, -1);
  if (front) {
    k.paint(
      'S',
      [
        [X(1.15), 3.8],
        [X(0.8), 2.0],
        [X(0.42), 0.1],
        [top + 1, 0.1],
        [top + 1, 3.8],
      ],
      B7,
    );
    k.rect('T', X(0.3), top + 1, -2, 2, G7);
    const f = (c: V3, n: V3) => n[0] > 0.55 && c[0] > X(0.9);
    k.paint(
      'F',
      [
        [-2, 0],
        [2, 0],
        [2, 4],
        [-2, 4],
      ],
      B7,
      f,
    );
    k.paint(
      'F',
      [
        [-1.262, 1.4],
        [1.262, 1.4],
        [1.262, 4],
        [-1.262, 4],
      ],
      O7,
      f,
    );
    const smile = flow(
      [
        [-1.262, 1.42],
        [-0.9, 1.22],
        [-0.45, 1.06],
        [0, 1.0],
        [0.45, 1.06],
        [0.9, 1.22],
        [1.262, 1.42],
      ] as V2[],
      k.fine ? 4 : 1,
    );
    k.paint('F', [...smile, [1.262, 1.5], [-1.262, 1.5]], O7, f);
    k.paint(
      'F',
      ease(
        [
          [-1.21, 1.52],
          [1.21, 1.52],
          [1.21, 4],
          [-1.21, 4],
        ],
        [0.06, 0.06, 0, 0],
      ),
      G7,
      f,
    );
    k.paint('F', round(-1.2, 1.2, 2.02, 2.96, 0.09), M.black, f);
    k.paint('F', round(-1.12, 1.12, 2.09, 2.89, 0.06), tint('#31414a', 0.92, 0.12), f);
    k.paint('F', round(-0.34, 0.32, 3.05, 3.36, 0.15, 5), M.black, f);
    for (const y of [-0.17, 0.15]) lamp(k, y, 3.205, 0.1, 'w', { rim: M.grey });
    k.paint('F', round(0.5, 1.03, 3.07, 3.33, 0.02), M.black, f);
    if (k.fine) {
      k.paint('F', round(0.55, 0.98, 3.12, 3.28, 0.01), tint('#3a1512', 0.3), f);
      k.sign('區間車', 0.765, 3.2, 0.11, tint('#ff4a36', 0.1, 1.5));
      k.sign('TRA', -0.78, 3.25, 0.17, B7);
      k.sign('EMC727', -0.8, 2.79, 0.12, M.white);
      wiper(k, [-0.2, 2.05], [-0.86, 2.42], 0.75);
      wiper(k, [0.62, 2.05], [-0.06, 2.4], 0.75);
      k.paint('F', round(0.8, 1.06, 0.55, 0.7, 0.01), M.black, f);
    }
    mirror((s) => {
      lamp(k, s * 0.92, 1.7, 0.09, 'o', { rim: M.pale, out: 0.05 });
      lamp(k, s * 0.63, 1.7, 0.105, 'w', { rim: M.grey, out: 0.03 });
      if (k.fine) {
        const x = k.hit(s * 0.92, 1.7);
        k.rod([x, s * 0.92, 1.7], [x + 0.065, s * 0.92, 1.7], 0.085, M.tail, 14);
      }
    });
    k.rect('U', X(1.3), top + 1, -2, 2, M.dark);
    k.paint(
      'F',
      [
        [-1.0, 0.1],
        [1.0, 0.1],
        [0.95, 0.24],
        [0.5, 0.37],
        [0, 0.42],
        [-0.5, 0.37],
        [-0.95, 0.24],
      ],
      M.dark,
      f,
    );
    if (k.lod < 2) k.box(X(0.75), X(0.38), -0.95, 0.95, 0.12, 0.34, M.dark);
    pane(k, X(1.3), 0.42, 2.15, 2.85, 0.05, { frame: M.bright });
    if (k.fine) for (let i = 0; i < 6; i++) k.rect('S', X(1.9), X(1.62), 2.2 + i * 0.085, 2.24 + i * 0.085, M.dark);
  }
  const at = front ? [X(4.75), X(10.5), X(16.3)] : [X(4.2), X(10.15), X(16.1)];
  openings(k, {
    doors: at,
    w: 1.3,
    z0: 1.05,
    z1: 3.04,
    win: front
      ? [
          [X(6.95), 0.85],
          [X(8.3), 0.85],
          [X(12.65), 0.85],
          [X(14.0), 0.85],
          [X(18.6), 1.2],
        ]
      : [
          [X(1.9), part === 'pan' ? 0.62 : 1.2],
          [X(6.5), 0.85],
          [X(7.85), 0.85],
          [X(12.4), 0.85],
          [X(13.75), 0.85],
          [X(18.4), 1.2],
        ],
    wz: [2.2, 2.86],
    r: 0.14,
    leaf: LEAF,
    top: YEL,
    bar: true,
    half: 1.45,
    frame: M.bright,
  });
  roof(k, h, 3.6, RUST, front ? h - 0.6 : h);
  const ac = (x: number) => cooler(k, x - 2.1, x + 2.1, 1.16, 3.48, 0.42, RUST, { dx: 0.35, dy: 0.45, fans: 3 });
  if (part === 'pan') {
    pantograph(k, X(3.4), 3.6, -1);
    highVoltage(k, X(0.6), X(1.9), 3.58, -0.4, 3);
    highVoltage(k, X(5.2), X(6.4), 3.58, 0.4, 3);
    if (k.lod < 2) k.box(X(1.4), X(0.5), 0, 0.8, 3.56, 3.95, M.dark);
    ac(X(9.8));
    ac(X(15.9));
  } else {
    ac(X(4.4));
    ac(X(15.6));
  }
  under(
    k,
    part === 'front'
      ? [
          [-4.4, -2.6, 'g'],
          [-2.3, -1.2, 't'],
          [-0.9, 1.5, 'g'],
          [1.8, 4.2, 'b'],
        ]
      : part === 'pan'
        ? [
            [-4.5, -1.6, 'g'],
            [-1.2, 1.4, 'g'],
            [1.8, 4.2, 'b'],
          ]
        : [
            [-4.5, -2.6, 'b'],
            [-2.3, -0.2, 'b'],
            [0.2, 1.4, 't'],
            [1.8, 4.2, 'g'],
          ],
    0.95,
    BOX,
  );
  if (k.fine)
    plateOf(
      k,
      { front: '45EMC727', mid: '45EM727', pan: '45EP727', trail: '40ET727' }[part],
      at[1] - 1.5,
      1.14,
      1.452,
      tint('#27408f', 0.2),
      0.38,
      0.13,
    );
  gangway(k, -h, -1, 3.1);
  if (!front) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, [6.9, -6.9]);
}

// ---- EMU800 ------------------------------------------------------------------------------------------------------------
const S8 = tint('#a5a8a9', 0.4),
  Y8 = tint('#f6c21a', 0.28),
  B8 = tint('#2c4bb5', 0.32),
  SEC8: Sec = { w: 1.45, z0: 0.95, zs: 3.0, zt: 3.6, n: 3.4, ws: 1.42, zb: 1.3 };
//                        d     w     sill  should top   round  ws    tuck
const NOSE8: number[][] = [
  [0, 0.62, 0.95, 1.4, 1.62, 2.8, 0.5, 1.15],
  [0.02, 0.82, 0.8, 1.43, 1.68, 3, 0.7, 1.1],
  [0.07, 0.98, 0.64, 1.48, 1.77, 3.1, 0.84, 1.08],
  [0.16, 1.1, 0.5, 1.56, 1.92, 3.2, 0.95, 1.07],
  [0.3, 1.2, 0.38, 1.68, 2.13, 3.3, 1.04, 1.07],
  [0.5, 1.29, 0.3, 1.86, 2.43, 3.4, 1.12, 1.08],
  [0.8, 1.36, 0.26, 2.14, 2.87, 3.5, 1.2, 1.12],
  [1.1, 1.405, 0.25, 2.45, 3.3, 3.6, 1.27, 1.17],
  [1.3, 1.425, 0.25, 2.65, 3.5, 3.6, 1.3, 1.2],
  [1.5, 1.435, 0.42, 2.8, 3.58, 3.5, 1.34, 1.23],
  [1.85, 1.447, 0.95, 2.95, 3.6, 3.4, 1.4, 1.28],
  [2.1, 1.45, 0.95, 3.0, 3.6, 3.4, 1.42, 1.3],
];
export function emu800(k: Kit, part: Unit, o: { blue?: boolean; body?: Paint } = {}) {
  const front = part === 'front',
    len = front ? 21.25 : 20.3,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.08,
    X = (d: number) => (front ? tip : h) - d,
    top = front ? tip : h,
    S = o.body ?? S8;
  k.body({
    back: -h,
    front: top,
    sec: SEC8,
    m: S,
    end: S,
    roof: front ? undefined : tint('#9b978f', 0.16),
    cuts: [0.5],
    chin: 1.45,
    crease: 34,
    nose: front ? NOSE8 : undefined,
  });
  const x1 = front ? X(3.0) : h;
  const seam = o.blue ? 1.945 : 1.885;
  k.rect('S', -h, x1, seam, 2.07, Y8);
  k.rect('S', -h, x1, 1.82, seam, B8);
  k.rect('S', -h, front ? X(1.7) : h, 3.27, 3.32, Y8);
  if (!o.blue) k.rect('S', -h, front ? X(1.7) : h, 3.235, 3.27, B8);
  if (front) k.rect('T', -h, X(2.0), -1.2, 1.2, tint('#9b978f', 0.16));
  if (front) {
    const face = o.blue ? B8 : Y8,
      rim = o.blue ? Y8 : B8,
      f = (c: V3, n: V3) => n[0] > 0.1 && c[0] > X(1.75),
      half = (p: V2[]) => {
        const q = flow(p, k.fine ? 4 : 2);
        for (let i = 0; i + 1 < q.length; i++) {
          const [a, z0] = q[i],
            [b, z1] = q[i + 1];
          if (z1 - z0 > 1e-4)
            k.paint(
              'F',
              [
                [-a, z0],
                [a, z0],
                [b, z1],
                [-b, z1],
              ],
              i < 400 ? paint : paint,
              f,
            );
        }
      };
    let paint = rim;
    half([
      [0.02, 1.13],
      [0.42, 1.2],
      [0.74, 1.4],
      [0.98, 1.7],
      [1.16, 2.06],
      [1.29, 2.5],
      [1.37, 2.95],
      [1.42, 3.3],
      [1.44, 3.8],
    ]);
    paint = face;
    half([
      [0.02, 1.42],
      [0.36, 1.48],
      [0.66, 1.68],
      [0.88, 1.95],
      [1.06, 2.28],
      [1.2, 2.65],
      [1.31, 3.05],
      [1.37, 3.3],
      [1.4, 3.8],
    ]);
    k.paint(
      'F',
      ease(
        [
          [-0.9, 2.26],
          [0.9, 2.26],
          [1.13, 3.06],
          [-1.13, 3.06],
        ],
        [0.1, 0.1, 0.05, 0.05],
      ),
      M.black,
      f,
    );
    k.paint(
      'F',
      ease(
        [
          [-0.86, 2.31],
          [0.86, 2.31],
          [1.07, 3.01],
          [-1.07, 3.01],
        ],
        [0.08, 0.08, 0.04, 0.04],
      ),
      tint('#34444d', 0.94, 0.12),
      f,
    );
    k.paint(
      'F',
      ease(
        [
          [-0.27, 3.13],
          [0.27, 3.13],
          [0.31, 3.41],
          [-0.31, 3.41],
        ],
        0.07,
      ),
      M.dark,
      f,
    );
    if (k.fine) k.sign('區間車', 0, 3.27, 0.14, M.led);
    mirror((s) => {
      k.paint(
        'F',
        side(
          ease(
            [
              [0.5, 3.12],
              [0.94, 3.12],
              [0.99, 3.4],
              [0.52, 3.43],
            ],
            0.11,
          ),
          s,
        ),
        M.dark,
        f,
      );
      lamp(k, s * 0.73, 3.27, 0.1, 'w', { rim: M.grey });
      lamp(k, s * 0.33, 1.84, 0.125, 'w', { rim: M.black });
      lamp(k, s * 0.7, 1.95, 0.125, 'r', { rim: M.black });
      if (k.fine) {
        for (let i = 0; i < 4; i++)
          k.paint('F', side(round(0.47, 0.75, 0.62 + i * 0.062, 0.65 + i * 0.062, 0.012, 1), s), M.black, f);
        const on = (c: V3) => c[0] > X(0.8);
        k.stroke(
          'F',
          flow(
            [
              [0, 0.39],
              [0.5, 0.4],
              [0.76, 0.5],
              [0.88, 0.8],
              [0.92, 1.15],
              [0.9, 1.45],
              [0.78, 1.59],
              [0.45, 1.63],
              [0, 1.64],
            ] as V2[],
            3,
          ).map(([y, z]): V2 => [y * s, z]),
          0.022,
          M.black,
          on,
        );
      }
    });
    if (k.fine) {
      k.stroke(
        'F',
        [
          [0, 0.38],
          [0, 1.64],
        ],
        0.014,
        M.black,
        (c) => c[0] > X(0.8),
      );
      wiper(k, [-0.2, 2.24], [-0.78, 2.48], 0.7);
      wiper(k, [0.52, 2.24], [-0.06, 2.5], 0.7);
      k.sign(o.blue ? 'ED812' : 'ED882', -0.8, 2.94, 0.1, M.white);
    }
    if (k.lod < 2) k.box(X(1.2), X(0.4), -0.95, 0.95, 0.14, 0.32, M.dark);
    const cab = ease(
      [
        [X(0.82), 2.26],
        [X(2.35), 2.26],
        [X(2.35), 3.05],
        [X(1.42), 3.05],
        [X(1.22), 2.92],
      ],
      [0.04, 0.04, 0.04, 0.12, 0.1],
    );
    if (k.fine)
      k.paint(
        'S',
        cab.map(([x, z]): V2 => [X(1.7) + (x - X(1.7)) * 1.03, 2.66 + (z - 2.66) * 1.07]),
        M.rubber,
      );
    k.paint('S', cab, M.glass);
    if (k.fine) k.letters('EMU800', X(1.75), 1.75, 1.44, 0.2, B8);
    door(k, X(2.85), 0.62, 1.05, 3.02, { m: S, win: [0.34, 2.0, 2.8], half: 1.45, r: 0.03, wr: 0.06, seam: M.dark });
  }
  const at = front ? [X(5.15), X(10.9), X(16.65)] : [X(4.2), X(10.15), X(16.1)];
  openings(k, {
    doors: at,
    w: 1.3,
    z0: 1.05,
    z1: 3.04,
    win: front
      ? [
          [X(7.2), 0.95],
          [X(8.75), 0.95],
          [X(12.95), 0.95],
          [X(14.5), 0.95],
          [X(19.0), 1.2],
        ]
      : [
          [X(1.9), part === 'pan' ? 0.62 : 1.2],
          [X(6.45), 0.95],
          [X(7.9), 0.95],
          [X(12.4), 0.95],
          [X(13.85), 0.95],
          [X(18.4), 1.2],
        ],
    wz: [2.2, 2.9],
    r: 0.12,
    leaf: LEAF,
    top: YEL,
    half: 1.45,
    frame: M.dark,
  });
  if (k.fine) for (const x of [at[0] - 2.6, at[1] - 2.6]) k.rect('S', x - 0.4, x + 0.4, 3.02, 3.17, LIT, 0.03);
  if (!front) roof(k, h, 3.6, RUST);
  const A = tint('#9a8f84', 0.14),
    ac = (x: number) => cooler(k, x - 2.3, x + 2.3, 1.1, 3.5, 0.42, A, { dx: 0.4, dy: 0.34, fans: 3 });
  if (part === 'pan') {
    pantograph(k, X(3.4), 3.6, -1);
    highVoltage(k, X(0.7), X(1.9), 3.58, -0.4, 3);
    highVoltage(k, X(5.2), X(6.6), 3.58, 0.4, 3);
    if (k.lod < 2) k.box(X(1.5), X(0.6), 0, 0.8, 3.56, 3.94, M.grey);
    ac(X(10.0));
    ac(X(16.0));
  } else {
    ac(front ? X(5.4) : X(4.8));
    ac(X(15.6));
  }
  under(
    k,
    part === 'front'
      ? [
          [-4.4, -2.2, 'b'],
          [-1.9, -0.8, 't'],
          [-0.4, 2.0, 'b'],
          [2.3, 4.2, 'b'],
        ]
      : part === 'pan'
        ? [
            [-4.5, -1.6, 'g'],
            [-1.2, 1.4, 'g'],
            [1.8, 4.2, 'b'],
          ]
        : [
            [-4.5, -2.0, 'g'],
            [-1.6, 1.0, 'b'],
            [1.4, 2.4, 't'],
            [2.8, 4.3, 'b'],
          ],
    0.95,
    BOX,
  );
  plateOf(
    k,
    { front: '40ED', mid: '45EM', pan: '45EP', trail: '40ET' }[part] + (o.blue ? '812' : '882'),
    at[1] - 1.5,
    1.14,
    1.452,
    tint('#27408f', 0.2),
    0.36,
    0.12,
  );
  gangway(k, -h, -1, 3.1);
  if (!front) gangway(k, h, 1, 3.1);
  if (k.lod) farBogies(k, front ? [6.5, -7.1] : [6.9, -6.9]);
}

// ---- EMU900 ------------------------------------------------------------------------------------------------------------
const S9 = tint('#a0a3a5', 0.44),
  NOSEW = tint('#b3b8bc', 0.52),
  G9 = tint('#6fd32c', 0.26),
  FRIT9 = tint('#14181c', 0.6),
  CAP9 = tint('#29313a', 0.66),
  LENS9 = tint('#0e1114', 0.72),
  GAP9 = tint('#5d646b', 0.3),
  SEC9: Sec = { w: 1.45, z0: 0.95, zs: 2.95, zt: 3.6, n: 3, ws: 1.42, zb: 1.35 };
// Measured from photographs of sets in service (2022 to 2026), front, side and three quarter views, scaled by the width of the body and the places of the doors.
const NOSE9: number[][] = [
  [0, 0.44, 1.2, 1.5, 1.84, 2.2, 0.36, 1.34],
  [0.02, 0.6, 1.08, 1.52, 1.95, 2.2, 0.5, 1.3],
  [0.07, 0.74, 0.92, 1.56, 2.08, 2.2, 0.64, 1.26],
  [0.15, 0.86, 0.72, 1.62, 2.24, 2.2, 0.77, 1.22],
  [0.28, 0.99, 0.55, 1.72, 2.46, 2.2, 0.89, 1.2],
  [0.45, 1.1, 0.48, 1.85, 2.76, 2.2, 0.98, 1.2],
  [0.67, 1.215, 0.46, 2.02, 3.08, 2.2, 1.06, 1.2],
  [0.9, 1.305, 0.455, 2.22, 3.32, 2.25, 1.11, 1.2],
  [1.15, 1.37, 0.455, 2.44, 3.46, 2.35, 1.16, 1.22],
  [1.5, 1.42, 0.47, 2.68, 3.55, 2.55, 1.23, 1.25],
  [1.75, 1.44, 0.63, 2.82, 3.58, 2.75, 1.32, 1.3],
  [2.1, 1.45, 0.95, 2.95, 3.6, 3, 1.42, 1.35],
];
export function emu900(k: Kit, part: Unit) {
  const front = part === 'front',
    len = front ? 21.58 : 20.3,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.08,
    X = (d: number) => (front ? tip : h) - d,
    top = front ? tip : h;
  k.body({
    back: -h,
    front: top,
    sec: SEC9,
    m: S9,
    end: S9,
    roof: tint('#9b9fa2', 0.24),
    cuts: [0.5],
    chin: 1.4,
    crease: 34,
    nose: front ? NOSE9 : undefined,
  });
  if (front) {
    k.fill((c) => c[0] > X(2.1), NOSEW);
    k.rect('S', X(2.112), X(2.1), 0.9, 3.6, M.grey);
  }
  k.rect('S', -h, front ? X(1.7) : h, 1.46, 1.8, G9);
  if (front) {
    const f = (c: V3, n: V3) => n[0] > 0.05 && c[0] > X(1.6),
      both = (p: V2[]): V2[] => [...p, ...p.map(([y, z]): V2 => [-y, z]).reverse()];
    // the green belt swings up and ends at the lamps
    const belt: [number, number, number][] = [
      [1.72, 1.46, 1.8],
      [1.4, 1.455, 1.81],
      [1.1, 1.46, 1.86],
      [0.86, 1.48, 1.95],
      [0.66, 1.52, 2.05],
      [0.48, 1.58, 2.08],
      [0.3, 1.66, 2.08],
    ];
    k.band(
      'S',
      belt.map(([d, z]) => [X(d), z]),
      belt.map(([d, , z]) => [X(d), z]),
      G9,
    );
    // the face: a windscreen in a black surround, a dark cap below it, two slanting lamp glasses and the light bar
    const n = k.fine ? 5 : 2,
      edge = (o: number): V2[] =>
        ease(
          both([
            [0.98 + o, 2.17 - o],
            [1.05 + o, 2.4],
            [1.15 + o, 2.88],
            [1.07 + o, 3.24 + o * 0.6],
            [0.76 + o * 0.6, 3.47 + o],
          ]),
          [0.03, 0.2, 0.22, 0.2, 0.2, 0.2, 0.2, 0.22, 0.2, 0.03],
          n,
        ),
      glass = tint('#3a4851', 0.95, 0.1);
    k.paint('F', edge(0), FRIT9, f);
    k.paint(
      'F',
      ease(
        both([
          [0.9, 2.24],
          [0.98, 2.46],
          [1.05, 2.82],
          [1.0, 3.07],
        ]),
        [0.05, 0.15, 0.15, 0.08, 0.08, 0.15, 0.15, 0.05],
        n,
      ),
      glass,
      f,
    );
    k.paint(
      'F',
      ease(
        both([
          [0.62, 1.52],
          [1.0, 2.19],
        ]),
        0.03,
        2,
      ),
      CAP9,
      f,
    );
    if (k.fine)
      k.stroke(
        'F',
        [
          [-1.0, 2.19],
          [1.0, 2.19],
        ],
        0.016,
        M.black,
        f,
      );
    mirror((s) => {
      const lens = (g: number): V2[] =>
        (
          [
            [1.0 - g * 0.4, 2.215 + g],
            [1.215 + g, 2.02 + g * 0.3],
            [1.13 + g, 1.74],
            [0.99 + g, 1.5],
            [0.82 + g * 0.3, 1.335 - g],
            [0.62 - g * 0.4, 1.545 - g * 0.6],
          ] as V2[]
        ).map(([y, z]) => [s * y, z]);
      if (k.fine) k.paint('F', ease(lens(0.016), 0.04, 3), GAP9, f);
      k.paint('F', ease(lens(0), 0.04, 3), LENS9, f);
    });
    const low: V2[] = flow(
        [
          [-0.78, 1.345],
          [-0.4, 1.255],
          [0, 1.23],
          [0.4, 1.255],
          [0.78, 1.345],
        ] as V2[],
        k.fine ? 4 : 1,
      ),
      high: V2[] = flow(
        [
          [-0.64, 1.6],
          [-0.33, 1.53],
          [0, 1.505],
          [0.33, 1.53],
          [0.64, 1.6],
        ] as V2[],
        k.fine ? 4 : 1,
      );
    if (k.fine)
      k.band(
        'F',
        low.map(([y, z]) => [y * 1.015, z - 0.014]),
        high.map(([y, z]) => [y * 1.015, z + 0.014]),
        GAP9,
        f,
      );
    k.band('F', low, high, LENS9, f);
    const bar = flow(
      [
        [-0.665, 1.4],
        [-0.33, 1.335],
        [0, 1.315],
        [0.33, 1.335],
        [0.665, 1.4],
      ] as V2[],
      k.fine ? 4 : 1,
    );
    k.band(
      'F',
      bar,
      bar.map(([y, z]) => [y * 0.965, z + 0.128 - 0.01 * Math.abs(y)]),
      M.both,
      f,
    );
    mirror((s) => {
      lamp(k, s * 0.73, 3.27, 0.105, 'w', { rim: M.dark });
      lamp(k, s * 0.955, 1.885, 0.088, 'w', { rim: tint('#7d858b', 0.7) });
      lamp(k, s * 0.8, 1.635, 0.088, 'w', { rim: tint('#7d858b', 0.7) });
    });
    if (k.fine) {
      k.rect('F', -0.49, 0.49, 3.12, 3.42, tint('#30383d', 0.5), 0.02, f);
      k.sign('區間車', 0, 3.27, 0.22, tint('#38f06a', 0.1, 1.6), 1, 0.02);
      k.rect('F', -1.0, -0.44, 2.955, 3.075, M.white, 0.012, f);
      k.sign('ED9011', -0.72, 3.015, 0.125, M.black, 1, 0.016);
      trMark(k, 0.04, 1.915, 0.19, tint('#c3c8cc', 0.6), f);
      wiper(k, [0.04, 2.1], [-0.72, 2.31], 0.85);
      wiper(k, [0.76, 2.07], [-0.02, 2.33], 0.85);
      k.stroke(
        'S',
        [
          [X(2.1), 0.93],
          [X(1.2), 0.92],
          [X(0.3), 0.9],
        ],
        0.012,
        M.grey,
      );
    }
    // the mouth is open: the coupler sits in it, a plate below keeps things off the track
    const mouth = ease(
      [
        [-0.92, 0.3],
        [0.92, 0.3],
        [0.74, 0.92],
        [0.67, 1.12],
        [-0.67, 1.12],
        [-0.74, 0.92],
      ],
      [0, 0, 0.12, 0.1, 0.1, 0.12],
      n,
    );
    if (k.lod === 2) k.paint('F', mouth, M.black, (c) => c[0] > X(1.0));
    else {
      const rim = mouth.filter(([, z]) => z > 0.31),
        face = rim.map(([y, z]) => k.hit(y, z)),
        cut = tint('#010203', 0),
        deep = X(1.15);
      k.paint('F', mouth, cut, (c) => c[0] > X(1.0));
      k.rect('U', X(1.15), X(-0.2), -0.88, 0.88, cut);
      k.tris = k.tris.filter((t) => t.m !== cut);
      const pts = [
        [0.875, 0.47, k.hit(0.93, 0.5) || X(0.6)],
        ...rim.map(([y, z], i) => [y, z, face[i] || X(0.4)]),
        [-0.875, 0.47, k.hit(-0.93, 0.5) || X(0.6)],
      ];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [y, z, x] = pts[i],
          [v, w, u] = pts[i + 1];
        k.quad([x, y, z], [deep, y, z], [deep, v, w], [u, v, w], M.under);
      }
      k.box(deep - 0.05, deep, -0.95, 0.95, 0.4, 1.16, M.black);
      k.box(X(0.72), X(0.62), -0.66, 0.66, 0.93, 1.1, tint('#6d6a63', 0.12));
      mirror((s) => k.box(X(0.6), X(0.4), s > 0 ? 0.32 : -0.44, s > 0 ? 0.44 : -0.32, 0.72, 0.9, M.iron));
      coupler(k, X(0.32), 1, 0.45, 0.8);
      hoses(k, X(0.42), [-0.4, 0.4], 0.72);
      k.hip(X(0.95), X(0.88), -1.04, 1.04, 0.1, 0.44, 0, 0, tint('#6f6c66', 0.1));
      mirror((s) =>
        k.hip(
          X(1.95),
          X(1.5),
          s > 0 ? 0.5 : -0.94,
          s > 0 ? 0.94 : -0.5,
          3.45,
          3.615,
          0.05,
          0.05,
          tint('#8d8a84', 0.12),
        ),
      );
      k.rod([X(1.6), 0, 3.52], [X(1.6), 0, 3.74], 0.035, M.dark, 6, 0.02);
    }
    pane(k, X(2.72), 0.42, 2.08, 2.98, 0.2, { frame: M.black });
    door(k, X(3.42), 0.64, 1.15, 3.0, { m: S9, win: [0.32, 2.08, 2.9], half: 1.45, r: 0.04, wr: 0.1, seam: M.dark });
    if (k.fine)
      for (const x of [X(3.0), X(3.86)])
        mirror((s) =>
          k.pipe(
            [
              [x, s * 1.45, 2.7],
              [x, s * 1.5, 2.66],
              [x, s * 1.5, 1.42],
              [x, s * 1.45, 1.38],
            ],
            0.014,
            M.steel,
            4,
          ),
        );
  }
  const at = front ? [X(5.85), X(11.5), X(17.1)] : [X(4.2), X(10.15), X(16.1)];
  openings(k, {
    doors: at,
    w: 1.35,
    z0: 1.05,
    z1: 3.02,
    win: front
      ? [
          [X(7.9), 1.1],
          [X(9.35), 1.1],
          [X(13.6), 1.1],
          [X(15.0), 1.1],
          [X(19.3), 0.95],
        ]
      : [
          [X(1.95), part === 'pan' ? 1.1 : 1.35],
          [X(6.4), 1.15],
          [X(7.85), 1.15],
          [X(12.35), 1.1],
          [X(13.8), 1.1],
          [X(18.5), 0.5],
        ],
    wz: [2.14, 2.84],
    r: 0.17,
    leaf: tint('#b4b8ba', 0.42),
    top: M.steel,
    half: 1.45,
    frame: M.black,
    dz: [1.9, 2.8],
  });
  if (k.fine)
    for (const x of [at[0] - 2.2, at[1] - 2.3]) {
      k.rect('S', x - 0.42, x + 0.42, 2.98, 3.14, LIT, 0.05);
      k.letters('區間車', x, 3.06, 1.44, 0.1, M.led);
    }
  const A = tint('#c6cacc', 0.24),
    ac = (x: number) => {
      cooler(k, x - 2.1, x + 2.1, 1.0, 3.5, 0.42, A, { dx: 0.4, dy: 0.28, fans: 3 });
      if (k.fine) k.box(x - 1.2, x + 1.2, -0.92, 0.92, 3.55, 3.8, M.dark);
    };
  roof(k, h, 3.6, M.grey, front ? X(2.3) : h);
  if (part === 'pan') {
    pantograph(k, X(3.2), 3.6, -1);
    highVoltage(k, X(0.6), X(1.8), 3.58, -0.45, 3);
    highVoltage(k, X(5.0), X(6.6), 3.58, 0.4, 4);
    if (k.lod < 2) k.box(X(1.4), X(0.6), 0, 0.8, 3.56, 3.92, M.grey);
    ac(X(10.0));
    ac(X(15.9));
  } else {
    ac(front ? X(6.2) : X(5.0));
    ac(front ? X(16.4) : X(15.4));
  }
  under(
    k,
    part === 'front'
      ? [
          [-4.4, -2.2, 'b'],
          [-1.9, -0.8, 't'],
          [-0.4, 2.0, 'b'],
          [2.3, 4.0, 'b'],
        ]
      : part === 'pan'
        ? [
            [-4.5, -1.6, 'g'],
            [-1.2, 1.4, 'g'],
            [1.8, 4.2, 'b'],
          ]
        : [
            [-4.5, -2.0, 'g'],
            [-1.6, 1.0, 'b'],
            [1.4, 2.4, 't'],
            [2.8, 4.3, 'b'],
          ],
    0.95,
    tint('#5d666b', 0.1),
  );
  if (k.fine)
    k.letters(
      { front: 'ED9011', mid: 'EM9021', pan: 'EP9021', trail: 'ET9021' }[part],
      front ? X(4.4) : X(1.3),
      1.28,
      1.452,
      0.1,
      M.dark,
    );
  if (k.fine && !front)
    plateOf(
      k,
      '',
      part === 'mid' || part === 'pan' || part === 'trail' ? X(0.62) : 0,
      2.3,
      1.45,
      tint('#3b4146', 0.2),
      0.32,
    );
  gangway(k, -h, -1, 3.1, { m: tint('#6d7274', 0.08) });
  if (!front) gangway(k, h, 1, 3.1, { m: tint('#6d7274', 0.08) });
  if (k.lod) farBogies(k, front ? [6.4, -7.2] : [6.9, -6.9]);
}
