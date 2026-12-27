// Locomotives: E500, E200/E400, the push-pull E1000, R100 and R200.
import { ease, flow, Kit, M, oval, round, tint, type Paint, type Sec, type V2, type V3 } from './kit.ts';
import {
  chevrons,
  coupler,
  door,
  highVoltage,
  insulator,
  lamp,
  mirror,
  pane,
  pantograph,
  plateOf,
  plough,
  side,
  trMark,
  under,
  wiper,
} from './gear.ts';

const ORG = tint('#ee5a20', 0.17),
  SLATE = tint('#2f3439', 0.3),
  ROOFG = tint('#878c96', 0.2),
  BLACKISH = tint('#22262a', 0.1),
  CREAM = tint('#f1e3c4', 0.24),
  GLASS = tint('#33424a', 0.94, 0.12),
  BRASS = tint('#c8a552', 0.7);
const rails = (k: Kit, pts: V3[], m: Paint = M.white, r = 0.016) => {
  if (k.fine) k.pipe(pts, r, m, 5);
};
const steps = (k: Kit, x: number, y: number, z0: number, z1: number) => {
  if (k.lod === 2) return;
  mirror((s) => {
    const a = s * y,
      b = s * (y - 0.18);
    for (let i = 0; i < 4; i++) {
      const z = z0 + ((z1 - z0) * i) / 3;
      k.box(x - 0.22, x + 0.22, Math.min(a, b), Math.max(a, b), z - 0.015, z + 0.015, M.grey);
    }
    if (k.fine)
      for (const q of [-0.23, 0.23])
        k.pipe(
          [
            [x + q, a, z0],
            [x + q, a, z1 + 0.1],
          ],
          0.015,
          M.dark,
          4,
        );
  });
};
/** Hook-up gear below an open front: coupler, jumper cables and air hoses with coloured taps. */
function nose(k: Kit, x: number, z: number, w: number) {
  coupler(k, x, 1, 0.55);
  if (!k.fine) return;
  const tap = [tint('#c8352e', 0.2), tint('#3b78c2', 0.2), M.white, M.yellow];
  mirror((s) =>
    [0.42, 0.56, 0.78, 0.94]
      .filter((y) => y < w)
      .forEach((y, i) => {
        const Y = s * y;
        k.box(x - 0.02, x + 0.07, Y - 0.05, Y + 0.05, z - 0.18, z, M.grey);
        const L = Math.min(0.98, z - 0.4);
        k.pipe(
          [
            [x + 0.06, Y, z - 0.16],
            [x + 0.16, Y, z - 0.2 - L * 0.2],
            [x + 0.17, Y * 0.97, z - L * 0.76],
            [x + 0.08, Y * 0.92, z - L],
          ],
          0.03,
          M.black,
          6,
        );
        k.box(x + 0.05, x + 0.12, Y * 0.92 - 0.03, Y * 0.92 + 0.03, z - L - 0.04, z - L + 0.04, tap[i]);
      }),
  );
}

// ---- E500 --------------------------------------------------------------------------------------------------------------
const SEC_E5: Sec = { w: 1.38, z0: 1.0, zs: 3.32, zt: 3.95, ch: [[0.9, 3.9]] };
/** `mark` adds the plain brass disc that E527 carries on the nose when it pulls 鳴日號. */
export function e500(k: Kit, no = 'E501', mark = false) {
  const ROOFG = tint('#5c6167', 0.2),
    h = 20.77 / 2 - 0.55,
    X = (d: number) => h - d,
    f = (c: V3, n: V3) => n[0] > 0.3 && c[0] > X(0.9),
    lean = (_y: number, z: number) => -0.14 * Math.max(0, z - 2.6) ** 1.2 - 0.05 * _y * _y;
  k.body({ back: 0, front: h, sec: SEC_E5, m: ORG, end: ORG, roof: SLATE, cuts: [0.42, 0.75], crease: 26, face: lean });
  // dark mask: an octagon round the windscreen that folds over on to the sides
  k.paint(
    'F',
    [
      [-1.5, 2.98],
      [-0.96, 2.56],
      [0.96, 2.56],
      [1.5, 2.98],
      [1.5, 5],
      [-1.5, 5],
    ],
    SLATE,
    f,
  );
  k.paint(
    'S',
    [
      [X(0.95), 3.3],
      [X(0.3), 2.9],
      [h + 1, 2.9],
      [h + 1, 5],
      [X(2.0), 5],
      [X(2.0), 3.3],
    ],
    SLATE,
  );
  k.rect('S', -1, X(2.0), 3.3, 5, ROOFG);
  k.rect('T', -1, X(2.0), -1.3, 1.3, ROOFG);
  k.rect('T', X(2.0), h + 1, -1.36, 1.36, SLATE);
  k.paint(
    'F',
    ease(
      [
        [-0.92, 2.62],
        [0.92, 2.62],
        [1.2, 2.92],
        [1.2, 3.42],
        [0.98, 3.64],
        [-0.98, 3.64],
        [-1.2, 3.42],
        [-1.2, 2.92],
      ],
      0.1,
    ),
    M.black,
    f,
  );
  k.paint(
    'F',
    ease(
      [
        [-0.9, 2.66],
        [0.9, 2.66],
        [1.15, 2.93],
        [1.15, 3.4],
        [0.95, 3.6],
        [-0.95, 3.6],
        [-1.15, 3.4],
        [-1.15, 2.93],
      ],
      0.09,
    ),
    GLASS,
    f,
  );
  k.paint('F', round(-0.3, 0.3, 3.67, 3.87, 0.05), M.black, f);
  for (const y of [-0.14, 0.14]) lamp(k, y, 3.77, 0.08, 'w', { rim: M.bright });
  mirror((s) => {
    k.paint('F', side(round(0.62, 1.2, 1.99, 2.29, 0.15, 5), s), M.black, f);
    lamp(k, s * 1.04, 2.14, 0.1, 'w', { rim: M.grey });
    lamp(k, s * 0.78, 2.14, 0.1, 'r', { rim: M.dark });
  });
  if (k.fine) {
    wiper(k, [-0.1, 2.6], [-0.7, 2.76], 0.7);
    wiper(k, [0.66, 2.6], [0.06, 2.76], 0.7);
    k.sign(no, -0.74, 3.44, 0.21, M.white);
    if (!mark) trMark(k, 0.02, 2.14, 0.21, M.white, f);
    k.stroke(
      'F',
      [
        [-1.3, 1.78],
        [1.3, 1.78],
      ],
      0.02,
      M.dark,
      f,
    );
  }
  // open front below the lamps, with side skirts and plough
  k.paint(
    'F',
    [
      [-1.2, 0.9],
      [1.2, 0.9],
      [1.2, 1.74],
      [-1.2, 1.74],
    ],
    BLACKISH,
    f,
  );
  if (k.lod < 2) {
    mirror((s) => {
      k.prism(
        [
          [X(1.3), 1.0],
          [X(1.05), 0.6],
          [X(0.15), 0.6],
          [h + 0.02, 1.0],
          [h + 0.02, 1.72],
          [X(0.1), 1.72],
          [X(0.1), 1.0],
        ],
        s > 0 ? 1.3 : -1.42,
        s > 0 ? 1.42 : -1.3,
        ORG,
      );
    });
    k.box(X(0.7), X(0.15), -1.25, 1.25, 0.5, 1.0, BLACKISH);
    nose(k, h, 1.62, 1.2);
    rails(
      k,
      [
        [h + 0.06, -0.95, 1.5],
        [h + 0.1, -0.3, 1.5],
        [h + 0.1, 0.3, 1.5],
        [h + 0.06, 0.95, 1.5],
      ],
      M.dark,
    );
    plough(k, h + 0.3, 1.28, 0.14, 0.52, tint('#5b6066', 0.3), { back: 0.42, lean: 0.14 });
  }
  // cab window and recessed door
  k.rect('S', X(1.5), X(0.85), 2.3, 3.2, SLATE);
  k.rect('S', X(1.43), X(0.92), 2.36, 3.12, M.glass, 0.04);
  door(k, X(1.95), 0.6, 1.12, 3.2, {
    m: tint('#d94e1b', 0.24),
    win: [0.36, 2.4, 3.08],
    half: 1.38,
    r: 0.02,
    wr: 0.03,
    seam: M.dark,
  });
  mirror((s) => {
    for (const x of [X(1.6), X(2.3)])
      rails(
        k,
        [
          [x, s * 1.4, 1.2],
          [x, s * 1.45, 1.25],
          [x, s * 1.45, 2.3],
          [x, s * 1.4, 2.35],
        ],
        M.dark,
      );
  });
  if (k.fine) {
    for (const x of [X(2.75), 3.2]) k.rect('S', x - 0.006, x + 0.006, 1.0, 3.3, tint('#b9451a', 0.2));
    k.rect('S', 0, X(2.75), 1.17, 1.185, tint('#b9451a', 0.2));
    plateOf(k, no, X(1.18), 1.4, 1.39, tint('#5a2a14', 0.2), 0.3, 0.13);
  }
  // grey roof equipment behind the cab
  if (k.lod < 2) {
    k.hip(0, 2.1, -1.3, 1.3, 3.36, 4.02, 0.02, 0.42, ROOFG);
    k.hip(2.4, 5.2, -1.3, 1.3, 3.36, 4.0, 0.2, 0.42, ROOFG);
    if (k.fine) {
      for (let i = 0; i < 9; i++)
        mirror((s) =>
          k.quad(
            [2.65 + i * 0.28, s * 1.24, 3.47],
            [2.8 + i * 0.28, s * 1.24, 3.47],
            [2.8 + i * 0.28, s * 0.97, 3.89],
            [2.65 + i * 0.28, s * 0.97, 3.89],
            M.dark,
          ),
        );
      for (const x of [0.7, 1.5]) {
        k.rod([x, 0, 4.01], [x, 0, 4.05], 0.4, M.grey, 18);
        k.disc([x, 0, 4.05], 0.35, [0, 0, 1], M.dark, 18);
      }
      k.box(X(1.2), X(0.7), -0.35, 0.35, 3.96, 4.08, ROOFG);
      k.rod([X(0.5), 0.5, 3.9], [X(0.5), 0.5, 4.06], 0.05, M.dark, 8);
    }
  }
  under(
    k,
    [
      [0.1, 1.6, 'b'],
      [1.75, 2.3, 'g'],
    ],
    1.0,
    BLACKISH,
    1.28,
    0.28,
  );
  k.copy(0, 'turn');
  pantograph(k, 6.6, 3.95, 1, true);
  pantograph(k, -6.6, 3.95, -1, false);
  highVoltage(k, -5.4, 5.4, 3.95, 0.55, 8);
  insulator(k, 5.6, -0.4, 3.95, 0.35);
  if (mark && k.lod < 2) {
    const x = k.hit(0, 2.12);
    k.rod([x - 0.03, 0, 2.12], [x + 0.05, 0, 2.12], 0.2, BRASS, 26);
    k.rod([x, 0, 2.12], [x + 0.058, 0, 2.12], 0.15, tint('#a9873d', 0.7), 26);
    k.rod([x, 0, 2.12], [x + 0.064, 0, 2.12], 0.1, BRASS, 22);
  }
}

// ---- E200, E300 and E400 -------------------------------------------------------------------------------------------------
const SEC_E2: Sec = { w: 1.47, z0: 1.15, zs: 3.18, zt: 3.84, n: 2.2 };
/** One half with its cab at the front. `smile` and `band` are the two ends of the Future locomotive. */
function cabHalf(k: Kit, look: 'orange' | 'smile' | 'band', no: string) {
  const h = 17.049 / 2 - 0.5,
    X = (d: number) => h - d,
    f = (c: V3, n: V3) => n[0] > 0.25 && c[0] > X(0.9),
    here = (c: V3) => c[0] > 0,
    INK = tint('#15171c', 0.45),
    RED = tint('#ec4e18', 0.18),
    base = look === 'orange' ? ORG : look === 'smile' ? RED : INK,
    top = look === 'orange' ? CREAM : INK;
  k.body({
    back: 0,
    front: h,
    sec: SEC_E2,
    m: base,
    end: base,
    roof: top,
    cuts: [0.35, 0.62],
    crease: 24,
    face: (y, z) =>
      -0.1 * Math.abs(y) - 0.32 * Math.max(0, Math.abs(y) - 0.95) ** 1.3 - 0.2 * Math.max(0, z - 2.85) ** 1.3,
  });
  k.fill((c) => here(c) && c[2] > 3.18, top);
  k.rect('S', 0, h + 1, 2.88, 5, top);
  k.paint(
    'F',
    [
      [-2, 2.88],
      [2, 2.88],
      [2, 5],
      [-2, 5],
    ],
    top,
    f,
  );
  if (look === 'orange') {
    k.rect('S', 0, X(0.27), 2.55, 2.67, CREAM);
    mirror((s) =>
      k.band(
        'F',
        side(
          [
            [0, 1.5],
            [0.75, 2.12],
            [1.1, 2.42],
            [1.6, 2.55],
          ],
          s,
        ),
        side(
          [
            [0, 1.71],
            [0.72, 2.3],
            [1.05, 2.56],
            [1.6, 2.67],
          ],
          s,
        ),
        CREAM,
        f,
      ),
    );
  }
  if (look === 'smile') {
    const a = flow(
        [
          [0, 2.27],
          [0.35, 2.29],
          [0.8, 2.38],
          [1.6, 2.52],
        ] as V2[],
        3,
      ),
      b = flow(
        [
          [0, 1.95],
          [0.3, 1.97],
          [0.75, 2.12],
          [1.6, 2.36],
        ] as V2[],
        3,
      );
    mirror((s) => {
      k.band(
        'F',
        side(a, s),
        side(
          a.map(([y]): V2 => [y, 2.9]),
          s,
        ),
        INK,
        f,
      );
      k.band(
        'F',
        side(b, s),
        side(
          b.map(([y, z]): V2 => [y, z + 0.075]),
          s,
        ),
        INK,
        f,
      );
    });
    k.rect('S', 0, X(0.27), 2.5, 2.9, INK);
    k.rect('S', 0, X(0.27), 2.35, 2.42, INK);
  }
  if (look === 'band') {
    const A = tint('#ee6a2a', 0.28);
    k.paint(
      'F',
      [
        [-0.36, 0.9],
        [0.36, 0.9],
        [0.36, 5],
        [-0.36, 5],
      ],
      A,
      f,
    );
  }
  // windscreens, number plates, brow lamps
  mirror((s) => {
    k.paint(
      'F',
      side(
        ease(
          [
            [0.07, 3.0],
            [1.28, 3.0],
            [1.36, 3.08],
            [1.28, 3.5],
            [0.13, 3.57],
          ],
          0.07,
        ),
        s,
      ),
      look === 'orange' ? M.rubber : M.bright,
      f,
    );
    k.paint(
      'F',
      side(
        ease(
          [
            [0.1, 3.03],
            [1.26, 3.03],
            [1.32, 3.1],
            [1.25, 3.47],
            [0.16, 3.54],
          ],
          0.06,
        ),
        s,
      ),
      GLASS,
      f,
    );
    if (k.fine) k.paint('F', side(round(0.44, 0.92, 2.59, 2.81, 0.04), s), M.black, f);
    lamp(k, s * 0.84, 3.66, 0.05, 'r', { rim: M.dark });
    wiper(k, [s * 1.0, 3.6], [s * 0.62, 3.2], 0.4);
  });
  if (k.fine) {
    k.sign(no, -0.68, 2.7, 0.17, M.white);
    k.sign(no, 0.68, 2.7, 0.17, M.white);
    rails(
      k,
      [
        [k.hit(-1.1, 1.48) + 0.06, -1.1, 1.48],
        [k.hit(-0.5, 1.48) + 0.08, -0.5, 1.48],
        [k.hit(0, 1.42) + 0.09, 0, 1.4],
        [k.hit(0.5, 1.48) + 0.08, 0.5, 1.48],
        [k.hit(1.1, 1.48) + 0.06, 1.1, 1.48],
      ],
      look === 'band' ? M.dark : base,
    );
    for (const s of [1, -1])
      rails(
        k,
        [
          [h - 0.15, s * 1.0, 1.45],
          [h + 0.0, s * 1.0, 1.62],
          [h + 0.0, s * 0.5, 1.62],
          [h - 0.1, s * 0.5, 1.45],
        ],
        look === 'band' ? M.dark : base,
      );
  }
  if (look !== 'orange' && k.lod < 2) {
    const y = look === 'band' ? -0.9 : 0,
      z = look === 'band' ? 2.25 : 2.56,
      x = k.hit(y, z);
    k.rod([x - 0.05, y, z], [x + 0.05, y, z], 0.23, BRASS, 26);
    k.rod([x, y, z], [x + 0.06, y, z], 0.16, tint('#a9873d', 0.7), 26);
    k.rod([x, y, z], [x + 0.065, y, z], 0.11, BRASS, 22);
  }
  if (k.lod < 2) {
    const x = X(0.28);
    k.plate(
      ease(
        [
          [-0.28, 3.62],
          [0.28, 3.62],
          [0.28, 3.97],
          [-0.28, 3.97],
        ],
        0.07,
      ),
      x - 0.35,
      x + 0.1,
      look === 'orange' ? tint('#b99a78', 0.2) : INK,
    );
    for (const y of [-0.135, 0.135]) {
      k.rod([x, y, 3.8], [x + 0.13, y, 3.8], 0.125, M.bright, 18);
      k.rod([x, y, 3.8], [x + 0.14, y, 3.8], 0.095, M.lamp, 18);
    }
    if (k.fine)
      for (const y of [-0.42, 0.36]) {
        k.rod([x - 0.42, y, 4.02], [x - 0.1, y, 4.02], 0.035, look === 'orange' ? BRASS : M.dark, 10, 0.12);
        k.box(x - 0.45, x - 0.3, y - 0.04, y + 0.04, 3.82, 4.0, M.dark);
      }
  }
  // warning stripes, bumper step and hoses
  if (k.lod < 2) {
    const plate: V2[] = [
        [-1.42, 1.15],
        [-1.42, 0.75],
        [-1.18, 0.42],
        [1.18, 0.42],
        [1.42, 0.75],
        [1.42, 1.15],
      ],
      x = X(0.1);
    if (look === 'orange') chevrons(k, x, plate, 0.08);
    else k.plate(plate, x - 0.08, x, look === 'smile' ? RED : M.black);
    k.box(X(0.9), x - 0.08, -1.35, 1.35, 0.55, 1.15, M.black);
    k.plate(
      [
        [-1.12, 0.2],
        [1.12, 0.2],
        [1.2, 0.43],
        [-1.2, 0.43],
      ],
      X(0.5),
      h + 0.14,
      look === 'smile' ? RED : tint('#4a4f54', 0.2),
    );
    nose(k, x + 0.02, 1.15, 1.1);
  }
  // cab side
  k.paint(
    'S',
    ease(
      [
        [X(1.75), 2.9],
        [X(0.55), 2.9],
        [X(0.68), 3.32],
        [X(1.75), 3.32],
      ],
      0.05,
    ),
    M.rubber,
    here,
  );
  k.paint(
    'S',
    ease(
      [
        [X(1.7), 2.94],
        [X(0.61), 2.94],
        [X(0.72), 3.28],
        [X(1.7), 3.28],
      ],
      0.04,
    ),
    M.glass,
    here,
  );
  const line = look === 'orange' ? tint('#b9441b', 0.2) : M.dark;
  if (k.fine) {
    for (const x of [X(1.98), X(2.62)]) k.rect('S', x - 0.012, x + 0.012, 1.2, 3.26, line, 0, here);
    k.rect('S', X(2.62), X(1.98), 3.24, 3.265, line, 0, here);
  }
  pane(k, X(2.3), 0.36, 2.62, 3.12, 0.04);
  steps(k, X(2.3), 1.46, 0.4, 1.1);
  mirror((s) => {
    for (const x of [X(1.92), X(2.68)])
      rails(
        k,
        [
          [x, s * 1.48, 1.25],
          [x, s * 1.53, 1.3],
          [x, s * 1.53, 2.4],
          [x, s * 1.48, 2.45],
        ],
        look === 'band' ? M.dark : base,
      );
  });
  if (k.fine) {
    k.letters(no, X(1.1), 1.75, 1.472, 0.17, look === 'orange' ? M.white : look === 'smile' ? INK : RED);
    for (const x of [1.7, 4.6]) k.rect('S', x - 0.006, x + 0.006, 1.15, 3.18, line, 0, here);
    for (let i = 0; i < 4; i++) k.rect('S', 2.2 + i * 0.6, 2.65 + i * 0.6, 3.22, 3.38, M.dark, 0, here);
  }
  if (k.lod < 2) {
    k.box(0, 2.6, -0.8, 0.8, 3.72, 3.96, M.dark, M.grey);
    if (k.fine)
      for (const x of [0.7, 1.9]) {
        k.rod([x, 0, 3.96], [x, 0, 4.0], 0.42, M.grey, 18);
        k.disc([x, 0, 4.0], 0.36, [0, 0, 1], M.dark, 18);
      }
  }
  under(k, [[0.1, 2.0, 'g']], 1.15, BLACKISH, 1.3, 0.3);
  return h;
}
/** Cream and orange, or the Future livery with a smile at one end, an orange band at the other and a long orange panel between them. */
export function e200(k: Kit, future = false, no = future ? 'E405' : 'E223') {
  if (!future) {
    cabHalf(k, 'orange', no);
    k.copy(0, 'turn');
  } else {
    cabHalf(k, 'band', no);
    k.turn();
    const h = cabHalf(k, 'smile', no),
      INK = tint('#15171c', 0.45),
      RED = tint('#ec4e18', 0.18);
    k.paint(
      'S',
      ease(
        [
          [0.01, 0.9],
          [-3.4, 0.9],
          [-2.5, 2.35],
          [0.01, 2.35],
        ],
        [0, 0, 0.6, 0],
      ),
      RED,
      (c) => c[0] < 0 && c[0] > -h,
    );
    k.rect('S', -2.2, 0, 2.42, 2.5, RED, 0, (c) => c[0] < 0);
    void INK;
  }
  pantograph(k, 4.9, 3.8, -1, true);
  pantograph(k, -4.9, 3.8, 1, false);
  highVoltage(k, 2.9, -2.9, 3.95, 0.6, 5);
  insulator(k, 3.3, -0.5, 3.82, 0.35);
}

// ---- E1000, the power car of the push-pull sets -----------------------------------------------------------------------------
const SIL = tint('#c3c5c6', 0.42),
  OR1 = tint('#ef6a2b', 0.24),
  RD1 = tint('#b31f2c', 0.22),
  SEC_E1: Sec = { w: 1.45, z0: 1.0, zs: 2.85, zt: 3.72, n: 2.5, ws: 1.4, zb: 1.4 };
const NOSE1K: number[][] = [
  [0, 0.7, 0.62, 1.2, 1.62, 2.6, 0.46, 1.0],
  [0.03, 0.95, 0.46, 1.28, 1.75, 2.8, 0.62, 1.06],
  [0.1, 1.12, 0.38, 1.4, 1.9, 2.9, 0.74, 1.14],
  [0.24, 1.24, 0.33, 1.58, 2.2, 2.8, 0.83, 1.24],
  [0.5, 1.33, 0.32, 1.9, 2.75, 2.6, 0.91, 1.34],
  [0.85, 1.39, 0.32, 2.25, 3.2, 2.4, 1.0, 1.4],
  [1.3, 1.43, 0.34, 2.55, 3.5, 2.3, 1.12, 1.44],
  [1.7, 1.445, 0.6, 2.7, 3.64, 2.3, 1.26, 1.42],
  [2.05, 1.45, 1.0, 2.8, 3.71, 2.4, 1.38, 1.4],
  [2.4, 1.45, 1.0, 2.85, 3.72, 2.5, 1.4, 1.4],
];
export function e1000(k: Kit) {
  const len = 17.5,
    h = len / 2 - 0.27,
    tip = len / 2 - 0.1,
    T = (d: number) => tip - d,
    f = (c: V3, n: V3) => n[0] > 0.06 && c[0] > T(2.2);
  k.body({ back: -h, front: tip, sec: SEC_E1, m: SIL, end: SIL, cuts: [0.5], chin: 1.5, crease: 34, nose: NOSE1K });
  k.rect('T', -h, T(2.6), -1.1, 1.1, tint('#5f5a54', 0.1));
  const curve = (a: number, b: number, c: number): [number, number][] => [
      [2.4, a],
      [1.6, a],
      [0.9, a * 0.7 + b * 0.3],
      [0.4, a * 0.3 + b * 0.7],
      [0.12, b],
      [-0.1, c],
    ],
    strip = (lo: [number, number][], hi: [number, number][], m: Paint) => {
      const p = flow(lo, k.fine ? 3 : 1),
        q = flow(hi, k.fine ? 3 : 1);
      k.band(
        'W',
        p.map(([d, z]): V2 => [T(d), z]),
        q.map(([d, z]): V2 => [T(d), z]),
        m,
      );
    };
  k.rect('S', -h, T(2.4), 1.75, 2.95, OR1);
  k.rect('S', -h, T(2.4), 1.5, 1.56, RD1);
  strip(
    curve(1.75, 1.06, 0.94),
    [
      [2.4, 2.95],
      [1.9, 2.5],
      [1.4, 2.05],
      [0.9, 1.78],
      [0.4, 1.62],
      [-0.1, 1.55],
    ],
    OR1,
  );
  strip(curve(1.5, 0.92, 0.78), curve(1.57, 0.99, 0.85), RD1);
  mirror((s) => {
    k.paint(
      'F',
      side(
        ease(
          [
            [0.03, 2.42],
            [1.08, 2.42],
            [1.13, 2.5],
            [1.05, 3.02],
            [0.03, 3.05],
          ],
          0.05,
        ),
        s,
      ),
      M.black,
      f,
    );
    k.paint(
      'F',
      side(
        ease(
          [
            [0.08, 2.48],
            [1.04, 2.48],
            [1.07, 2.54],
            [1.0, 2.96],
            [0.08, 2.99],
          ],
          0.04,
        ),
        s,
      ),
      GLASS,
      f,
    );
    wiper(k, [s * 0.6, 3.14], [s * 0.2, 2.7], 0.4);
    k.paint('F', side(round(0.48, 0.88, 1.23, 1.43, 0.09, 4), s), M.black, f);
    lamp(k, s * 0.59, 1.33, 0.075, 'w', { rim: M.dark });
    lamp(k, s * 0.77, 1.33, 0.075, 'r', { rim: M.dark });
    if (k.fine)
      for (let i = 0; i < 3; i++)
        k.paint('F', side(round(0.17 + i * 0.05, 0.195 + i * 0.05, 1.25, 1.38, 0.01, 1), s), M.black, f);
  });
  k.paint('F', round(-0.22, 0.22, 3.14, 3.34, 0.1, 5), M.black, f);
  for (const y of [-0.095, 0.095]) lamp(k, y, 3.24, 0.07, 'w', { rim: M.grey });
  if (k.fine) {
    k.paint(
      'F',
      [
        [-1.0, 2.83],
        [-0.6, 2.83],
        [-0.6, 2.95],
        [-1.0, 2.95],
      ],
      M.white,
      f,
    );
    k.sign('E1035', -0.8, 2.89, 0.1, M.red);
  }
  k.paint(
    'F',
    ease(
      [
        [-0.28, 0.62],
        [0.28, 0.62],
        [0.26, 1.12],
        [-0.26, 1.12],
      ],
      0.05,
    ),
    M.black,
    (c) => c[0] > T(0.4),
  );
  coupler(k, T(0.12), 1, 0.35);
  if (k.lod < 2)
    chevrons(
      k,
      T(0.28),
      [
        [-0.95, 0.34],
        [-0.85, 0.2],
        [0.85, 0.2],
        [0.95, 0.34],
      ],
      0.3,
    );
  door(k, T(3.1), 0.62, 1.12, 2.95, { m: SIL, win: [0.36, 2.1, 2.75], half: 1.45, r: 0.02, wr: 0.04, seam: M.dark });
  if (k.fine)
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 8; i++)
        k.rect('S', T(6.2 + j * 2.2), T(4.6 + j * 2.2), 1.85 + i * 0.12, 1.91 + i * 0.12, tint('#b9461c', 0.15));
  if (k.lod < 2) {
    k.box(T(7.6), T(5.2), -0.95, 0.95, 3.55, 4.1, M.dark);
    k.hip(T(14.8), T(11.2), -0.95, 0.95, 3.55, 4.0, 0.2, 0.3, tint('#5f5a54', 0.1));
    if (k.fine)
      mirror((s) => {
        for (let i = 0; i < 5; i++)
          k.quad(
            [T(7.5), s * 0.956, 3.7 + i * 0.075],
            [T(5.3), s * 0.956, 3.7 + i * 0.075],
            [T(5.3), s * 0.956, 3.74 + i * 0.075],
            [T(7.5), s * 0.956, 3.74 + i * 0.075],
            M.grey,
          );
      });
  }
  pantograph(k, T(9.4), 3.7, 1);
  highVoltage(k, T(11), T(8), 3.7, -0.55, 3);
  under(
    k,
    [
      [-2.6, -0.2, 'g'],
      [0.1, 2.6, 'b'],
    ],
    1.0,
    BLACKISH,
  );
  coupler(k, -h, -1, 0.3);
}

// ---- R100 --------------------------------------------------------------------------------------------------------------
export function r100(k: Kit, blue = false, no = blue ? 'R101' : 'R124') {
  const C = blue ? tint('#152f5e', 0.18) : tint('#ea4f16', 0.16),
    TOP = blue ? tint('#18335c', 0.22) : tint('#a3a8ab', 0.18),
    W = M.white,
    DK = blue ? tint('#12305a', 0.2) : tint('#bd3a10', 0.2),
    roof: V2[] = [[0.74, 3.84]],
    hood: Sec = { w: 1.32, z0: 1.73, zs: 3.36, zt: 3.86, ch: roof },
    cab: Sec = { w: 1.4, z0: 1.73, zs: 3.42, zt: 3.88, ch: roof },
    low: Sec = { w: 1.16, z0: 1.73, zs: 2.66, zt: 2.88, n: 4 },
    inHood = (c: V3) => c[0] < 4.35,
    inCab = (c: V3) => c[0] > 4.35 && c[0] < 6.28,
    inNose = (c: V3) => c[0] > 6.28;
  k.body({ back: -7.05, front: 4.4, sec: hood, m: C, end: C, roof: TOP, cuts: [0.5], crease: 26 });
  k.body({ back: 4.35, front: 6.3, sec: cab, m: C, end: C, roof: TOP, cuts: [0.5], crease: 26 });
  k.body({ back: 6.25, front: 7.34, sec: low, m: C, end: C, cuts: [0.5], face: (y) => -0.15 * y * y });
  k.box(-7.4, 7.4, -1.44, 1.44, 1.34, 1.73, M.black);
  if (k.lod < 2) {
    k.plate(
      [
        [-0.95, 1.74],
        [0, 1.5],
        [0.95, 1.74],
      ],
      7.28,
      7.4,
      C,
    );
    k.hip(-1.9, 1.7, -1.2, 1.2, 0.45, 1.34, 0.1, 0, M.dark);
    for (const s of [1, -1]) k.rod([-1.9, s * 0.9, 0.85], [1.7, s * 0.9, 0.85], 0.4, M.iron, 18);
  }
  // white line: straight along cab and hood, then down in a curve near the far end; a V on the nose
  k.rect('S', -5.2, 7.4, 2.46, 2.61, W, 0, (c) => c[0] > -5.21);
  k.stroke(
    'S',
    flow(
      [
        [-5.15, 2.535],
        [-5.55, 2.46],
        [-5.75, 2.15],
        [-5.95, 1.88],
        [-6.4, 1.83],
        [-7.05, 1.83],
      ] as V2[],
      4,
    ),
    0.13,
    W,
    inHood,
  );
  mirror((s) =>
    k.band(
      'F',
      side(
        flow(
          [
            [0.0, 1.8],
            [0.1, 2.02],
            [0.32, 2.26],
            [0.7, 2.42],
            [1.25, 2.46],
          ] as V2[],
          3,
        ),
        s,
      ),
      side(
        flow(
          [
            [0.0, 2.1],
            [0.14, 2.3],
            [0.36, 2.47],
            [0.72, 2.58],
            [1.25, 2.61],
          ] as V2[],
          3,
        ),
        s,
      ),
      W,
      inNose,
    ),
  );
  const front = (c: V3) => c[0] > 6.2 && c[0] < 6.35;
  mirror((s) => {
    const A = ease(
        [
          [0.12, 2.98],
          [0.78, 2.98],
          [0.8, 3.38],
          [0.17, 3.42],
        ] as V2[],
        0.07,
      ),
      B = ease(
        [
          [0.93, 2.72],
          [1.34, 2.72],
          [1.34, 3.3],
          [1.2, 3.38],
          [0.93, 3.38],
        ] as V2[],
        0.07,
      ),
      shrink = (p: V2[], c: V2, q: number): V2[] => p.map(([y, z]) => [c[0] + (y - c[0]) * q, c[1] + (z - c[1]) * q]);
    for (const [p, c] of [
      [A, [0.46, 3.19]],
      [B, [1.14, 3.05]],
    ] as [V2[], V2][]) {
      k.paint('F', side(p, s), M.rubber, front);
      k.paint('F', side(shrink(p, c, 0.88), s), GLASS, front);
    }
    k.paint('F', side(round(0.22, 0.8, 3.52, 3.78, 0.05), s), M.black, front);
    lamp(k, s * 0.72, 2.56, 0.075, 'r', { rim: DK, out: 0.05 });
    wiper(k, [s * 0.4, 3.44], [s * 0.5, 3.1], 0.25);
  });
  if (k.fine) {
    k.sign(no, -0.51, 3.65, 0.19, W);
    k.sign(no, 0.51, 3.65, 0.19, W);
  }
  for (const z of [3.57, 3.76]) lamp(k, 0, z, 0.085, 'w', { rim: M.bright, out: 0.06 });
  k.rect('S', 4.72, 5.72, 2.78, 3.36, M.rubber, 0.02, inCab);
  k.rect('S', 4.76, 5.2, 2.82, 3.32, GLASS, 0, inCab);
  k.rect('S', 5.25, 5.68, 2.82, 3.32, GLASS, 0, inCab);
  if (k.fine) {
    for (const [x0, x1, z0, n] of [
      [3.1, 3.6, 2.68, 8],
      [2.45, 2.95, 2.68, 8],
      [3.1, 3.6, 1.88, 6],
      [2.45, 2.95, 1.88, 6],
      [3.8, 4.15, 1.88, 6],
    ] as [number, number, number, number][]) {
      k.rect('S', x0 - 0.04, x1 + 0.04, z0 - 0.04, z0 + n * 0.085, C, 0, inHood);
      for (let i = 0; i < n; i++) k.rect('S', x0, x1, z0 + i * 0.085, z0 + 0.045 + i * 0.085, DK, 0, inHood);
    }
    for (let x = -4.8; x < 2.4; x += 0.72) {
      k.rect('S', x - 0.006, x + 0.006, 1.78, 3.32, DK, 0, inHood);
      for (const s of [1, -1])
        k.box(x + 0.08, x + 0.11, s > 0 ? 1.31 : -1.35, s > 0 ? 1.35 : -1.31, 2.15, 2.21, M.dark);
    }
    for (let i = 0; i < 12; i++) k.rect('S', -6.85, -5.5, 1.98 + i * 0.112, 2.03 + i * 0.112, M.black, 0, inHood);
    plateOf(k, no, 5.3, 1.98, 1.402, W, 0.46, 0.2);
    for (const x of [-4.6, -2.9, -1.2]) {
      k.rod([x, 0, 3.84], [x, 0, 3.9], 0.45, M.grey, 18);
      k.disc([x, 0, 3.9], 0.4, [0, 0, 1], M.dark, 18);
    }
    k.box(0.6, 1.6, -0.2, 0.2, 3.84, 3.96, M.dark);
    k.box(4.8, 5.5, -0.35, 0.35, 3.86, 3.98, M.grey);
    for (const y of [0.95]) {
      k.rod([6.2, y, 3.5], [6.6, y, 3.5], 0.035, C, 10, 0.12);
      k.box(6.2, 6.3, y - 0.03, y + 0.03, 3.45, 3.62, C);
    }
    k.rect('S', 6.5, 6.95, 2.2, 2.4, DK, 0, inNose);
  }
  // ends: warning plate, plough, hand rails, steps
  for (const d of [1, -1]) {
    const from = k.tris.length;
    if (k.lod < 2) {
      chevrons(
        k,
        7.46,
        [
          [-1.44, 1.73],
          [-1.44, 0.7],
          [1.44, 0.7],
          [1.44, 1.73],
        ],
        0.1,
      );
      if (d > 0)
        k.poly(
          [
            [7.48, -0.8, 1.74],
            [7.48, 0, 1.52],
            [7.48, 0.8, 1.74],
          ],
          C,
        );
      plough(k, 7.74, 1.3, 0.12, 0.72, tint('#8d9295', 0.3), { back: 0.22, lean: 0.12 });
      nose(k, 7.45, 1.3, 1.2);
      mirror((s) => {
        rails(
          k,
          [
            [7.46, s * 1.4, 1.0],
            [7.56, s * 1.42, 1.1],
            [7.5, s * 1.42, 2.72],
            [7.42, s * 1.3, 2.78],
            [7.2, s * 0.95, 2.78],
          ],
          W,
          0.024,
        );
        rails(
          k,
          [
            [6.4, s * 1.42, 1.75],
            [6.4, s * 1.42, 2.72],
            [7.2, s * 1.42, 2.72],
            [7.35, s * 1.42, 2.6],
            [7.35, s * 1.42, 1.75],
          ],
          W,
          0.02,
        );
      });
      steps(k, 6.95, 1.42, 0.45, 1.4);
    }
    if (d < 0) k.copyOnly(from);
  }
}

// ---- R200 --------------------------------------------------------------------------------------------------------------
const SEC_R2: Sec = { w: 1.42, z0: 1.3, zs: 3.25, zt: 4.05, ch: [[0.86, 3.98]] };
export function r200(k: Kit, no = 'R201') {
  const WH = tint('#eef0f1', 0.32),
    NAVY = tint('#0f3560', 0.14),
    h = 20.01 / 2 - 0.55,
    X = (d: number) => h - d,
    f = (c: V3, n: V3) => n[0] > 0.25 && c[0] > X(1.2);
  k.body({
    back: 0,
    front: h,
    sec: SEC_R2,
    m: WH,
    end: WH,
    roof: WH,
    cuts: [0.4, 0.75],
    crease: 24,
    face: (y, z) => -0.16 * Math.max(0, z - 2.5) ** 1.35 - 0.12 * Math.abs(y) ** 1.6 - 0.18 * Math.max(0, 2.3 - z),
  });
  k.paint(
    'F',
    [
      [0, 2.5],
      [1.22, 2.76],
      [1.32, 3.55],
      [0.78, 3.94],
      [-0.78, 3.94],
      [-1.32, 3.55],
      [-1.22, 2.76],
    ],
    M.black,
    f,
  );
  k.paint(
    'F',
    ease(
      [
        [-1.08, 2.88],
        [1.08, 2.88],
        [1.18, 3.5],
        [1.12, 3.58],
        [-1.12, 3.58],
        [-1.18, 3.5],
      ],
      0.04,
    ),
    GLASS,
    f,
  );
  if (k.fine) {
    k.paint('F', round(-0.36, 0.36, 3.7, 3.9, 0.02), tint('#3a4146', 0.7), f);
    k.sign(no, -0.84, 3.48, 0.13, WH);
    wiper(k, [-0.15, 2.84], [-0.7, 3.0], 0.6);
    wiper(k, [0.7, 2.84], [0.15, 3.0], 0.6);
  }
  for (const y of [-0.2, -0.07, 0.07, 0.2]) lamp(k, y, 3.8, 0.05, 'w', { rim: M.dark });
  mirror((s) => {
    k.paint(
      'F',
      side(
        [
          [0.76, 2.08],
          [1.5, 2.14],
          [1.5, 2.56],
          [0.82, 2.46],
        ],
        s,
      ),
      M.black,
      f,
    );
    if (k.lod < 2)
      for (const q of [0.92, 1.04, 1.16])
        for (const z of [2.24, 2.36])
          k.paint('F', side(round(q - 0.05, q + 0.05, z - 0.05, z + 0.05, 0.01, 1), s), q < 1 ? M.tail : M.lamp, f);
    if (k.fine) {
      const x = k.hit(s * 0.98, 2.5) + 0.04;
      rails(
        k,
        [
          [x, s * 0.72, 2.45],
          [x + 0.02, s * 0.7, 2.68],
        ],
        M.white,
      );
      rails(
        k,
        [
          [X(0.3), s * 1.45, 1.6],
          [X(0.3), s * 1.5, 1.65],
          [X(0.3), s * 1.5, 2.7],
          [X(0.3), s * 1.45, 2.75],
        ],
        M.grey,
      );
    }
  });
  k.paint(
    'F',
    [
      [-0.66, 1.2],
      [0.66, 1.2],
      [0.72, 2.0],
      [0.62, 2.12],
      [-0.62, 2.12],
      [-0.72, 2.0],
    ],
    M.black,
    f,
  );
  if (k.fine)
    for (let i = 0; i < 5; i++)
      k.paint(
        'F',
        [
          [-0.6, 1.72 + i * 0.075],
          [0.6, 1.72 + i * 0.075],
          [0.6, 1.75 + i * 0.075],
          [-0.6, 1.75 + i * 0.075],
        ],
        M.dark,
        f,
      );
  if (k.lod < 2) {
    k.box(X(1.2), X(0.22), -1.36, 1.36, 0.5, 1.3, BLACKISH);
    nose(k, X(0.16), 1.45, 1.2);
    k.plate(
      [
        [-1.3, 0.16],
        [1.3, 0.16],
        [1.34, 0.62],
        [-1.34, 0.62],
      ],
      X(0.24),
      X(0.12),
      tint('#474d52', 0.3),
    );
    if (k.fine) k.rod([X(0.12), -0.35, 0.5], [X(0.1), -0.35, 0.5], 0.02, M.grey, 6);
  }
  // long dark blue panel between the white cabs
  k.rect('S', -1, X(3.2), 3.12, 5, tint('#2b3035', 0.12));
  k.rect('T', -1, X(3.2), -1.2, 1.2, tint('#2b3035', 0.12));
  k.paint(
    'S',
    [
      [-1, 1.8],
      [X(2.95), 1.8],
      [X(3.5), 2.95],
      [-1, 2.95],
    ],
    NAVY,
  );
  k.paint(
    'S',
    [
      [-1, 1.6],
      [X(2.86), 1.6],
      [X(2.9), 1.7],
      [-1, 1.7],
    ],
    tint('#1d2a25', 0.2),
  );
  if (k.fine) {
    for (let x = 0.6; x < X(3.6); x += 1.15) {
      k.rect('S', x - 0.005, x + 0.005, 1.8, 2.93, tint('#0d2644', 0.3));
      for (let i = 0; i < 6; i++) k.paint('S', oval(x + 0.1, 1.9 + i * 0.19, 0.012, 0.012, 6), M.pale);
    }
    for (let i = 0; i < 9; i++) k.rect('S', X(5.4), X(3.75), 2.0 + i * 0.095, 2.04 + i * 0.095, tint('#0d2644', 0.3));
    plateOf(k, no, X(1.2), 1.86, 1.425, M.dark, 0.3, 0.17);
    k.letters('STADLER', X(3.5), 1.22, 1.385, 0.13, M.white);
    trMark(k, 0.01, 2.31, 0.19, M.black, f);
  }
  k.paint(
    'S',
    ease(
      [
        [X(1.72), 2.58],
        [X(0.62), 2.58],
        [X(0.92), 3.16],
        [X(1.72), 3.16],
      ],
      0.05,
    ),
    M.black,
  );
  k.paint(
    'S',
    ease(
      [
        [X(1.67), 2.63],
        [X(0.71), 2.63],
        [X(0.95), 3.11],
        [X(1.67), 3.11],
      ],
      0.04,
    ),
    M.glass,
  );
  if (k.fine) k.rect('S', X(1.24), X(1.2), 2.63, 3.11, M.grey);
  door(k, X(2.2), 0.62, 1.35, 3.08, { m: WH, win: [0.34, 2.55, 2.98], half: 1.42, r: 0.02, wr: 0.03, seam: M.grey });
  steps(k, X(2.2), 1.4, 0.5, 1.2);
  mirror((s) => {
    for (const x of [X(1.82), X(2.58)])
      rails(
        k,
        [
          [x, s * 1.44, 1.4],
          [x, s * 1.49, 1.45],
          [x, s * 1.49, 2.5],
          [x, s * 1.44, 2.55],
        ],
        M.grey,
      );
  });
  k.box(0, X(0.7), -1.38, 1.38, 1.1, 1.32, BLACKISH);
  under(k, [[0.1, 2.5, 'b']], 1.1, BLACKISH, 1.3, 0.28);
  if (k.lod < 2) {
    k.hip(0, 2.6, -0.9, 0.9, 3.9, 4.06, 0.1, 0.1, M.dark);
    if (k.fine)
      for (const x of [0.7, 1.9]) {
        k.rod([x, 0, 4.05], [x, 0, 4.08], 0.48, M.grey, 20);
        k.disc([x, 0, 4.08], 0.42, [0, 0, 1], M.dark, 20);
      }
    k.box(3.4, 4.6, -0.3, 0.3, 3.98, 4.08, M.grey);
  }
  k.copy(0, 'turn');
}
