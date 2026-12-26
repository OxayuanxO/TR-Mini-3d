// Hauled coaches: push-pull sets, 莒光, the blue coaches and the tourist trains.
import { flow, Kit, M, mix, oval, tint, type Paint, type Sec, type V2 } from './kit.ts';
import { cooler, door, farBogies, gangway, louvre, mirror, pane, plateOf, under } from './gear.ts';

const HOOD = tint('#6d6963', 0.12),
  STEEL = tint('#b6b5b0', 0.42);
type Win = [number, number];
/** Openable pane: the upper third slides down behind a bright bar. */
const sash = (k: Kit, x: number, w: number, z0: number, z1: number) => {
  pane(k, x, w, z0, z1, 0.09, { frame: M.bright, edge: 0.04 });
  if (k.fine) k.rect('S', x - w / 2, x + w / 2, z0 + (z1 - z0) * 0.6, z0 + (z1 - z0) * 0.6 + 0.03, M.bright);
};
/** Slanted air conditioners at both ends of the roof. */
const hoods = (k: Kit, h: number, m: Paint, z: number) => {
  for (const s of [1, -1])
    cooler(k, s > 0 ? h - 4.3 : -h + 0.9, s > 0 ? h - 0.9 : -h + 4.3, 1.12, z - 0.2, 0.42, m, {
      dx: 0.3,
      dy: 0.4,
      fans: 2,
    });
};
const brakes = (k: Kit, half: number) => {
  if (k.fine)
    mirror((s) => {
      for (const d of [1, -1])
        k.pipe(
          [
            [d * (half - 0.05), s * 1.43, 1.2],
            [d * (half - 0.05), s * 1.47, 1.3],
            [d * (half - 0.05), s * 1.47, 2.6],
            [d * (half - 0.05), s * 1.43, 2.7],
          ],
          0.016,
          M.bright,
          5,
        );
    });
};

// ---- push-pull coaches ---------------------------------------------------------------------------------------------------
const SEC_P: Sec = { w: 1.45, z0: 1.0, zs: 3.06, zt: 3.64, n: 2.6, ws: 1.41, zb: 1.35 };
/** t = PPT1000 seat car, h = PPH1300 with a wheelchair place, c = PPC1400 with the guard's room, bike = PPM2500 multi-purpose car, family = PPP2500. The last two were buffet cars: hardly any windows in one half. */
export function ppCoach(k: Kit, kind: 't' | 'h' | 'c' | 'bike' | 'family' = 't') {
  const h = 20.3 / 2 - 0.27,
    X = (d: number) => h - d,
    OR = tint('#ec622a', 0.24),
    RD = tint('#b5202e', 0.22);
  k.body({
    back: -h,
    front: h,
    sec: SEC_P,
    m: STEEL,
    end: tint('#8f8d88', 0.3),
    roof: tint('#9c9a94', 0.2),
    cuts: [0.4, 0.7],
  });
  k.rect('S', -h, h, 2.0, 2.96, OR);
  k.rect('S', -h, h, 1.9, 1.955, RD);
  k.rect('S', -h, h, 1.42, 1.475, RD);
  if (kind === 'family') {
    // own drawing: hills, clouds and balloons in clear colours
    k.rect('S', -h, h, 1.0, 2.96, tint('#8fd3ee', 0.2));
    const hill = (x: number, w: number, t: number, m: Paint) => {
      const top: V2[] = Array.from({ length: 13 }, (_, i): V2 => [
        x - w / 2 + (w * i) / 12,
        1.0 + t * Math.sin((Math.PI * i) / 12),
      ]);
      k.band(
        'S',
        top.map(([a]): V2 => [a, 0.9]),
        top,
        m,
      );
    };
    for (let i = 0; i < 6; i++)
      hill(
        -8.4 + i * 3.5,
        4.6,
        0.75 + (i % 3) * 0.14,
        [tint('#6cbf5a', 0.2), tint('#8fd06a', 0.2), tint('#f6c945', 0.2)][i % 3],
      );
    if (k.lod < 2)
      for (let i = 0; i < 7; i++) {
        const x = -8.2 + i * 2.75;
        k.paint('S', oval(x, 1.95, 0.4, 0.13), M.white);
        k.paint('S', oval(x + 0.28, 2.02, 0.24, 0.15), M.white);
        k.paint('S', oval(x + 1.3, 1.75, 0.15, 0.19), [M.red, M.yellow, tint('#e86fa2', 0.2)][i % 3]);
      }
  }
  const ends: Win[] = [
      [X(2.75), 0.62],
      [X(4.2), 0.5],
      [-X(2.75), 0.62],
      [-X(4.2), 0.5],
    ],
    seats: Win[] = [X(5.95), X(7.95), X(9.95), X(11.95), X(13.95)].map((x): Win => [x, 1.5]);
  if (kind === 'bike' || kind === 'family') {
    pane(k, X(3.5), 0.78, 2.12, 2.82, 0.16);
    sash(k, X(6.5), 0.86, 2.06, 2.86);
    pane(k, X(8.85), 2.2, 2.1, 2.84, 0.12);
    pane(k, X(11.45), 1.95, 2.1, 2.84, 0.12);
    if (kind === 'family')
      for (const [x, w] of [
        [13.75, 1.4],
        [15.7, 1.2],
        [17.35, 0.95],
      ] as Win[])
        pane(k, X(x), w, 2.1, 2.84, 0.12);
    else if (k.fine)
      for (const x of [11.0, 13.6, 14.6, 16.1]) k.rect('S', X(x) - 0.14, X(x) + 0.14, 3.06, 3.19, M.dark, 0.02);
  } else {
    for (const [x, w] of ends) pane(k, x, w, 2.2, 2.82, 0.12);
    for (const [x, w] of seats) pane(k, x, w, 2.12, 2.84, 0.14);
  }
  for (const s of [1, -1])
    door(k, s * (h - 1.15), 0.8, 1.06, 3.02, {
      m: kind === 'family' ? tint('#f4f1e8', 0.2) : tint('#aaa8a3', 0.34),
      win: [0.42, 2.02, 2.84],
      half: 1.45,
      r: 0.04,
      wr: 0.1,
      seam: M.dark,
      handle: true,
      opens: 'plug',
    });
  if (k.fine) {
    k.rect('S', 2.3, 2.95, 2.9, 3.03, M.black, 0.02);
    k.text('自強', [2.62, 1.462, 2.965], [-1, 0, 0], [0, 0, 1], 0.09, M.led);
    k.text('自強', [2.62, -1.462, 2.965], [1, 0, 0], [0, 0, 1], 0.09, M.led);
    plateOf(
      k,
      { t: '35PPT1127', h: '35PPH1322', c: '35PPC1417', bike: '40PPM2523', family: '40PPP2508' }[kind],
      -2.4,
      1.3,
      1.45,
      tint('#27408f', 0.2),
      0.36,
      0.12,
    );
    for (const z of [1.14, 1.25, 1.36, 1.55, 1.66, 1.77])
      if (kind !== 'family')
        k.rect('S', -h, h, z - 0.006, z + 0.006, tint('#8d8c87', 0.3), 0, (c) => Math.abs(c[0]) < h - 1.6);
  }
  hoods(k, h, HOOD, 3.6);
  under(
    k,
    [
      [-5.0, -3.0, 'g'],
      [-2.6, -0.4, 'b'],
      [0, 1.4, 'w'],
      [1.8, 3.4, 'g'],
      [3.7, 4.9, 'b'],
    ],
    1.0,
    tint('#4c4b48', 0.08),
  );
  gangway(k, h, 1, 3.05);
  gangway(k, -h, -1, 3.05);
  if (k.lod) farBogies(k, [7, -7]);
}

// ---- 莒光, blue coaches, Future, Formosa Express ------------------------------------------------------------------------------
const SEC_C: Sec = { w: 1.43, z0: 1.0, zs: 3.02, zt: 3.72, n: 2.1 };
export type Coach = 'chukuang' | 'blue' | 'bluetp' | 'future' | 'formosa';
/** bluetp = 35TP32850, the blue coach with wide doors a quarter of the way in; the other blue one has narrow doors at its ends. */
export function coach(k: Kit, type: Coach, no = 0) {
  const wide = type === 'bluetp',
    kind = wide ? 'blue' : type;
  const h = 20 / 2 - 0.25,
    ORG = tint('#e8531f', 0.26),
    CRM = tint('#ece0c2', 0.22),
    BLUE = tint('#175a7c', 0.24),
    INK = tint('#17181d', 0.46),
    RED = tint('#f06c26', 0.3),
    W = tint('#f2f0ea', 0.2);
  const base = { chukuang: ORG, blue: BLUE, future: INK, formosa: PALE[no][0] }[kind],
    roof = {
      chukuang: tint('#8b8d8c', 0.14),
      blue: tint('#a39f95', 0.12),
      future: INK,
      formosa: tint('#c3c8ca', 0.26),
    }[kind];
  k.body({
    back: -h,
    front: h,
    sec: SEC_C,
    m: base,
    end: kind === 'chukuang' ? ORG : kind === 'blue' ? BLUE : kind === 'future' ? INK : ORG,
    roof,
    cuts: [0.35, 0.65],
  });
  if (kind === 'chukuang') {
    cream(k, -h + 2.45, h - 2.45, 0.85, CRM, W, h);
  }
  if (kind === 'blue') {
    k.rect('S', -h, h, 1.86, 1.97, W);
    if (k.fine) k.rect('S', -h, h, 2.99, 3.02, tint('#114663', 0.2));
  }
  if (kind === 'future') {
    k.rect('S', -h, h, 0.9, 1.93, RED);
    k.rect('S', -h, h, 1.98, 2.04, RED);
  }
  const wins: Win[] = wide
      ? [1.35, 2.75, 4.05, 5.35, 8.45, 9.55, 10.65, 11.75, 12.85, 15.85, 17.0, 18.0, 19.15].map((d): Win => [
          10 - d,
          0.76,
        ])
      : kind === 'blue'
        ? Array.from({ length: 15 }, (_, i): Win => [-7.35 + i * 1.05, 0.72])
        : kind === 'formosa'
          ? [
              [7.1, 0.7],
              [4.9, 1.75],
              [2.45, 1.75],
              [0, 1.75],
              [-2.45, 1.75],
              [-4.9, 1.75],
              [-7.1, 0.7],
            ]
          : kind === 'future'
            ? [
                [7.35, 0.7],
                [5.75, 1.45],
                [3.85, 1.45],
                [1.95, 1.45],
                [0.05, 1.45],
                [-1.85, 1.45],
                [-3.75, 1.45],
                [-5.65, 1.45],
                [-7.35, 0.7],
              ]
            : [[7.3, 0.6], ...Array.from({ length: 8 }, (_, i): Win => [5.75 - i * 1.64, 1.22]), [-7.3, 0.6]],
    wz: V2 = kind === 'blue' ? [2.06, 2.84] : [2.16, 2.86];
  if (kind === 'formosa') scenery(k, h, no);
  if (kind === 'blue') for (const [x, w] of wins) sash(k, x, w, ...wz);
  else
    for (const [x, w] of wins)
      pane(k, x, w, ...wz, kind === 'formosa' ? 0.06 : 0.1, { frame: kind === 'future' ? M.black : M.rubber });
  if (wide)
    for (const x of [10 - 6.95, 10 - 14.35]) {
      door(k, x, 1.3, 1.04, 2.95, {
        m: tint('#1a4a45', 0.24),
        two: true,
        win: [0.36, 1.98, 2.62],
        half: 1.43,
        r: 0.03,
        seam: M.dark,
        opens: 'pocket',
      });
    }
  else
    for (const s of [1, -1])
      door(k, s * (h - 0.95), 0.74, 1.04, 2.98, {
        m: { chukuang: ORG, blue: tint('#1c7fa0', 0.24), future: INK, formosa: PALE[no][0] }[kind],
        win: kind === 'blue' ? [0.4, 2.06, 2.8] : [0.36, 1.95, 2.84],
        half: 1.43,
        r: 0.03,
        wr: 0.06,
        seam: M.dark,
        handle: true,
        opens: kind === 'blue' ? 'swing' : 'plug',
      });
  if (kind === 'future')
    for (const s of [1, -1]) k.rect('S', s * (h - 0.95) - 0.37, s * (h - 0.95) + 0.37, 1.04, 1.93, RED);
  brakes(k, h - 1.4);
  if (k.fine) {
    if (kind === 'formosa') k.letters('35FPK11506', 6.2, 1.22, 1.43, 0.12, tint('#31406b', 0.2));
    else
      plateOf(
        k,
        kind === 'chukuang' ? '35FP11235' : kind === 'future' ? '35BCK10608' : wide ? '35TP32859' : '35SP32717',
        wide ? -0.7 : -2.6,
        1.26,
        1.43,
        kind === 'future' ? M.black : W,
        kind === 'future' ? 0.3 : 0.38,
        kind === 'future' ? 0.09 : 0.12,
      );
    if (kind === 'formosa') k.letters('環島之星', -3.6, 1.42, 1.43, 0.42, tint('#31406b', 0.2));
    if (kind === 'future') k.letters('商務車', 7.95, 2.72, 1.43, 0.13, RED);
    for (let i = 0; i < 2; i++)
      k.rect('S', -h + 1.6, h - 1.6, 1.16 + i * 1.86, 1.168 + i * 1.86, mix(base, M.black, 0.35));
  }
  // roof: ventilators on the blue coaches, slanted units on the others
  if (kind === 'blue') {
    if (k.lod < 2)
      for (let i = 0; i < 7; i++) {
        const x = -7.2 + i * 2.4;
        k.hip(x - 0.32, x + 0.32, -0.28, 0.28, 3.66, 3.88, 0.08, 0.1, tint('#6f787c', 0.12));
        if (k.fine) k.rod([x + 1.2, 0, 3.7], [x + 1.2, 0, 3.76], 0.16, M.grey, 12);
      }
  } else hoods(k, h, kind === 'future' ? tint('#bcc0c1', 0.2) : HOOD, 3.66);
  if (kind !== 'blue' && k.lod < 2)
    for (const s of [1, -1])
      mirror((q) =>
        k.prism(
          [
            [s * h, 0.98],
            [s * h, 0.76],
            [s * (h - 2.1), 0.76],
            [s * (h - 2.6), 0.98],
          ],
          q * 1.395,
          q * 1.42,
          kind === 'chukuang' ? ORG : kind === 'future' ? RED : PALE[no][0],
        ),
      );
  under(
    k,
    kind === 'blue'
      ? [
          [-2.6, -1.2, 'b'],
          [-0.6, 1.0, 't'],
          [1.6, 2.6, 'b'],
        ]
      : [
          [-4.6, -2.6, 'g'],
          [-2.2, -0.2, 'b'],
          [0.2, 1.6, 'w'],
          [2, 4.4, 'g'],
        ],
    1.0,
    kind === 'future' ? M.dark : tint('#45484a', 0.08),
  );
  gangway(k, h, 1, 3.0);
  gangway(k, -h, -1, 3.0);
  if (k.lod) farBogies(k, [6.9, -6.9]);
}
/** Cream upper half that ends on a slant, wider at the top, with the white line under it. */
function cream(k: Kit, x0: number, x1: number, lean: number, m: Paint, line: Paint, h: number) {
  k.paint(
    'S',
    [
      [x0, 2.1],
      [x1, 2.1],
      [x1 + lean, 3.12],
      [x0 - lean, 3.12],
    ],
    m,
  );
  k.rect('S', -h, h, 1.95, 2.03, line);
}

/** Body, hills and fields of the six cars: peach, mint, pink, lilac, pale yellow, pale blue. */
const PALE = (
  [
    ['#f8dcc6', '#f0a98a', '#f6c9a6'],
    ['#d3ecdf', '#7fc4a8', '#aedcc3'],
    ['#f8d8e0', '#ee9fb6', '#f5bfcd'],
    ['#e2daf0', '#a995d0', '#c8b9e2'],
    ['#f9eec6', '#efc85f', '#f5dc93'],
    ['#d3e6f4', '#86b8dc', '#b0d2ea'],
  ] as const
).map((c) => c.map((x) => tint(x, 0.24)));
/** Own drawing for the round-the-island train, after its pastel scheme but without any licensed figure: hills, trees, balloons, clouds and lilies. */
function scenery(k: Kit, h: number, no: number) {
  const [, far, near] = PALE[no],
    land = (f: (x: number) => number, m: Paint) => {
      const c = k.lod === 2 ? 8 : 26,
        p: V2[] = Array.from({ length: c + 1 }, (_, i): V2 => {
          const x = -h + (2 * h * i) / c;
          return [x, f(x)];
        });
      k.band(
        'S',
        p.map(([x]): V2 => [x, 0.9]),
        p,
        m,
      );
    },
    q = no * 1.7;
  land((x) => 1.72 + 0.2 * Math.sin(x * 0.55 + q) + 0.08 * Math.sin(x * 1.7 + q), far);
  land((x) => 1.3 + 0.12 * Math.sin(x * 0.75 + 2 + q), near);
  if (k.lod === 2) return;
  const GREEN = tint('#5fae7d', 0.2),
    TRUNK = tint('#7a5a44', 0.16),
    SUN = tint('#f6b93d', 0.22),
    hot = [tint('#e4574c', 0.22), tint('#4f8fcf', 0.22), tint('#f2a33a', 0.22)],
    at = (i: number) => -7.9 + ((i * 2.63 + no * 1.1) % 15.8);
  const taken = (x: number) => Math.abs(Math.abs(x) - 3.2) < 1.25; // the name of the train is there, on either side
  for (let i = 0; i < 6; i++) {
    const x = at(i);
    if (taken(x)) continue;
    const z = 1.28 + 0.12 * Math.sin(x * 0.75 + 2 + q);
    k.paint(
      'S',
      [
        [x - 0.045, z - 0.05],
        [x + 0.045, z - 0.05],
        [x + 0.045, z + 0.28],
        [x - 0.045, z + 0.28],
      ],
      TRUNK,
    );
    k.paint('S', oval(x, z + 0.42, 0.26, 0.24), GREEN);
    k.paint('S', oval(x + 0.17, z + 0.33, 0.17, 0.16), GREEN);
  }
  for (let i = 0; i < 3; i++) {
    const x = at(i * 2 + 1) + 0.9;
    if (taken(x + 1.35) || x + 1.35 > h - 2.8) continue;
    const m = hot[(i + no) % 3];
    k.paint('S', oval(x, 2.98 - (i % 2) * 0.07, 0.6, 0.085), M.white);
    k.paint('S', oval(x + 1.35, 1.93, 0.19, 0.17), m);
    k.paint(
      'S',
      [
        [x + 1.3, 1.64],
        [x + 1.4, 1.64],
        [x + 1.43, 1.71],
        [x + 1.27, 1.71],
      ],
      TRUNK,
    );
    if (k.fine) k.paint('S', oval(x + 1.35, 1.93, 0.065, 0.17), M.white);
  }
  if (no % 2 === 0) k.paint('S', oval(h - 2.1, 2.0, 0.21, 0.21, 18), SUN);
  if (k.fine)
    for (let i = 0; i < 9; i++) {
      const x = -h + 1.75 + i * 1.97 + (i % 3) * 0.13,
        z = 1.13 + (i % 2) * 0.09;
      for (let j = 0; j < 6; j++) {
        const a = (j / 6) * 2 * Math.PI;
        k.paint('S', oval(x + 0.06 * Math.cos(a), z + 0.06 * Math.sin(a), 0.04, 0.04, 7), M.white);
      }
      k.paint('S', oval(x, z, 0.03, 0.03, 8), SUN);
    }
}

// ---- vans that run with the coaches -------------------------------------------------------------------------------------------
/** pbk = 45PBK10500 generator and baggage car in 莒光 colours, mbk = 45MBK80000 mail and baggage car in blue. The guard's door is at the front. */
export function van(k: Kit, kind: 'pbk' | 'mbk', dark = false) {
  const h = 20 / 2 - 0.25,
    X = (d: number) => h - d,
    P = kind === 'pbk',
    ORG = tint('#e8531f', 0.26),
    CRM = tint('#ece0c2', 0.22),
    BLUE = dark ? tint('#20262e', 0.22) : tint('#175a7c', 0.24),
    W = tint('#f2f0ea', 0.2),
    m = P ? ORG : BLUE,
    deep = P ? tint('#cf4718', 0.2) : dark ? tint('#181d24', 0.2) : tint('#134a68', 0.2);
  k.body({
    back: -h,
    front: h,
    sec: SEC_C,
    m,
    end: m,
    roof: P ? tint('#6f7476', 0.14) : tint('#a8a596', 0.12),
    cuts: [0.35, 0.65],
  });
  if (P) cream(k, X(15.6), X(4.3), 0.75, CRM, W, h);
  else k.rect('S', -h, h, 1.86, 1.98, W);
  door(k, X(1.1), 0.78, 1.04, 2.98, {
    m: deep,
    win: [0.5, 2.0, 2.82],
    half: 1.43,
    r: 0.03,
    wr: 0.09,
    seam: M.dark,
    handle: true,
  });
  /** Loading door in the colours of the side around it. */
  const hatch = (x: number, w: number, win: number) => {
    if (k.lod === 2) return;
    const a = x - w / 2,
      b = x + w / 2;
    k.rect('S', a - 0.03, b + 0.03, 1.02, 2.95, M.dark, 0.02);
    k.rect('S', a, b, 1.04, 1.95, ORG);
    k.rect('S', a, b, 1.95, 2.03, W);
    k.rect('S', a, b, 2.03, 2.1, ORG);
    k.rect('S', a, b, 2.1, 2.92, CRM);
    if (w > 1) {
      k.rect('S', x - 0.012, x + 0.012, 1.04, 2.92, M.dark);
      for (const s of [-1, 1]) pane(k, x + (s * w) / 4, win, 2.14, 2.8, 0.09);
    } else pane(k, x, win, 2.14, 2.78, 0.09);
  };
  if (P) {
    pane(k, X(3.05), 1.15, 2.06, 2.84, 0.1);
    pane(k, X(5.35), 0.9, 2.1, 2.8, 0.1);
    hatch(X(8.0), 1.5, 0.3);
    hatch(X(10.2), 0.62, 0.24);
    // the engine room: grilles above and below the line, two small windows and a door to lift things in and out
    for (const [x, w] of [
      [11.45, 0.6],
      [12.95, 0.6],
      [15.15, 0.75],
      [17.4, 1.1],
    ] as Win[])
      for (const [z0, z1, u] of [
        [2.2, 2.8, w === 1.1 ? ORG : CRM],
        [1.2, 1.88, ORG],
      ] as [number, number, Paint][]) {
        k.rect('S', X(x) - w / 2, X(x) + w / 2, z0, z1, mix(u, M.black, 0.45), 0.03);
        louvre(k, X(x) - w / 2 + 0.03, X(x) + w / 2 - 0.03, z0 + 0.02, z1 - 0.02, 1.43, 8, u);
      }
    pane(k, X(12.2), 0.42, 2.26, 2.8, 0.06);
    pane(k, X(16.25), 0.6, 2.2, 2.82, 0.08);
    k.rect('S', X(16.25) - 0.3, X(16.25) + 0.3, 1.2, 1.88, mix(ORG, M.black, 0.45), 0.03);
    louvre(k, X(16.25) - 0.27, X(16.25) + 0.27, 1.22, 1.86, 1.43, 8, ORG);
    hatch(X(13.95), 1.2, 0.28);
    cooler(k, X(4.5), X(1.0), 1.12, 3.46, 0.42, HOOD, { dx: 0.3, dy: 0.4, fans: 2 });
    if (k.lod < 2) {
      k.hip(X(15.8), X(13.2), -0.75, 0.75, 3.6, 3.92, 0.25, 0.2, tint('#3b3733', 0.1));
      if (k.fine) for (const x of [13.9, 15.1]) k.rod([X(x), 0, 3.9], [X(x), 0, 4.05], 0.16, M.dark, 14);
    }
  } else {
    sash(k, X(3.2), 1.2, 2.06, 2.84);
    sash(k, X(5.15), 0.95, 2.06, 2.84);
    sash(k, X(6.75), 0.85, 2.06, 2.84);
    door(k, X(9.2), 1.6, 1.04, 2.9, { m: BLUE, two: true, win: [0.46, 2.15, 2.78], half: 1.43, r: 0.02, seam: M.dark });
    for (const x of [11.35, 12.0, 12.65]) sash(k, X(x), 0.52, 2.16, 2.78);
    door(k, X(14.5), 1.05, 1.04, 2.9, {
      m: BLUE,
      two: true,
      win: [0.28, 2.15, 2.78],
      half: 1.43,
      r: 0.02,
      seam: M.dark,
    });
    for (const x of [16.4, 17.1, 17.8]) sash(k, X(x), 0.5, 2.16, 2.78);
    for (const x of [9.2, 14.5]) k.rect('S', X(x) - (x < 10 ? 0.8 : 0.52), X(x) + (x < 10 ? 0.8 : 0.52), 1.86, 1.98, W);
    if (k.lod < 2)
      for (let i = 0; i < 6; i++)
        k.hip(-7.4 + i * 2.9, -6.9 + i * 2.9, -0.42, 0.42, 3.68, 3.82, 0.06, 0.08, tint('#5a5f60', 0.12));
  }
  if (k.fine) plateOf(k, P ? '45PBK10501' : '45MBK80006', X(11.6), 1.26, 1.43, W, 0.38, 0.12);
  brakes(k, h - 0.4);
  under(
    k,
    P
      ? [
          [-5.0, -2.2, 'g'],
          [-1.8, 0.6, 'b'],
          [1.0, 2.4, 't'],
          [2.8, 4.6, 'b'],
        ]
      : [
          [-3.6, -1.6, 'b'],
          [-0.9, 0.7, 't'],
          [1.4, 3.2, 'b'],
        ],
    1.0,
    tint('#45484a', 0.08),
  );
  gangway(k, h, 1, 3.0);
  gangway(k, -h, -1, 3.0);
  if (k.lod) farBogies(k, [6.9, -6.9]);
}
