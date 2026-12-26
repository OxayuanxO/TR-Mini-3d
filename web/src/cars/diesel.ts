// Diesel railcars: DR1000 on the branch lines and DR3100 sets.
import { Kit, M, round, tint, type Sec, type V3 } from './kit.ts';
import {
  chevrons,
  cooler,
  coupler,
  door,
  farBogies,
  gangway,
  hoses,
  mirror,
  pane,
  plateOf,
  plough,
  side,
  under,
} from './gear.ts';

const STEEL = tint('#b3b2ac', 0.4),
  YEL = tint('#f7c416', 0.22),
  ORG = tint('#f2682a', 0.22),
  HOOD = tint('#6e665d', 0.12),
  RIB = tint('#85847e', 0.3),
  SEC: Sec = { w: 1.43, z0: 1.0, zs: 3.02, zt: 3.58, n: 2.9 };
/** A cab at the front end (x = h): yellow face with orange edges, dark windows with the headlamps behind the glass. */
function cab(k: Kit, h: number, no: string, old: boolean) {
  const X = (d: number) => h - d,
    f = (c: V3, n: V3) => n[0] > 0.3 && c[0] > X(0.6);
  k.fill((c, n) => n[0] > 0.25 && c[0] > X(0.5), YEL);
  k.paint(
    'F',
    [
      [-2, 3.34],
      [2, 3.34],
      [2, 4],
      [-2, 4],
    ],
    ORG,
    (c) => c[0] > X(0.5),
  );
  k.rect('T', X(0.32), h + 1, -2, 2, ORG);
  k.rect('S', X(1.05), h + 1, 2.1, 3.34, YEL);
  k.rect('S', X(0.34), h + 1, 0.9, 2.1, YEL);
  k.rect('S', X(1.05), X(0.34), 1.93, 2.1, ORG);
  k.paint(
    'F',
    [
      [-2, 0.9],
      [2, 0.9],
      [2, 1.13],
      [-2, 1.13],
    ],
    ORG,
    f,
  );
  k.rect('S', X(0.3), h + 1, 0.9, 1.13, ORG);
  mirror((s) => {
    k.paint(
      'F',
      side(
        [
          [1.3, 2.04],
          [0.98, 2.04],
          [0.46, 1.16],
          [0.46, 1.1],
          [0.78, 1.1],
        ],
        s,
      ),
      ORG,
      f,
    );
    k.paint(
      'F',
      side(
        [
          [0.74, 2.04],
          [0.55, 2.04],
          [0.46, 1.88],
          [0.46, 1.56],
        ],
        s,
      ),
      ORG,
      f,
    );
    if (k.fine) k.paint('F', side(round(0.47, 1.31, 2.04, 3.32, 0.14, 4), s), M.rubber, f);
    k.paint('F', side(round(0.5, 1.28, 2.07, 3.29, 0.12, 4), s), tint('#12181c', 0.8, 0.1), f);
    if (k.lod < 2) {
      const x = k.hit(s * 0.88, 3.14);
      k.rod([x - 0.03, s * 0.88, 3.14], [x + 0.012, s * 0.88, 3.14], 0.1, M.grey, 16);
      k.rod([x - 0.03, s * 0.88, 3.14], [x + 0.02, s * 0.88, 3.14], 0.08, M.lamp, 16);
      k.rod([h - 0.05, s * 1.1, 1.5], [h + 0.05, s * 1.1, 1.5], 0.15, YEL, 18);
      k.rod([h, s * 1.1, 1.5], [h + 0.075, s * 1.1, 1.5], 0.075, M.tail, 14);
    }
    if (k.fine) {
      const w = k.hit(s * 0.75, 2.4) + 0.03;
      k.pipe(
        [
          [w, s * 0.95, 2.06],
          [w, s * 0.72, 2.55],
          [w, s * 0.7, 2.75],
        ],
        0.012,
        M.dark,
        4,
      );
      for (const z of [1.35, 1.75])
        k.box(h, h + 0.05, Math.min(s * 0.6, s * 0.72), Math.max(s * 0.6, s * 0.72), z, z + 0.03, ORG);
    }
    hoses(k, h + 0.03, [s * 0.62, s * 0.8, s * 0.98], 1.18);
    if (k.lod < 2) pane(k, X(1.28), 0.42, 2.15, 2.92, 0.06, { edge: 0.02 });
  });
  // end door in its raised frame
  if (k.lod < 2) {
    const q = h + 0.05;
    k.plate(round(-0.43, 0.43, 1.14, 3.26, 0.2, 4), h - 0.05, q, YEL);
    if (k.fine) {
      const o = round(-0.36, 0.36, 1.3, 3.18, 0.14, 4);
      for (let i = 0; i < o.length; i++) {
        const a = o[i],
          b = o[(i + 1) % o.length];
        k.pipe(
          [
            [q, ...a],
            [q, ...b],
          ],
          0.012,
          M.dark,
          4,
        );
      }
    }
    k.poly(
      round(-0.21, 0.21, 2.02, 2.98, 0.13, k.fine ? 4 : 1).map((p): V3 => [q + 0.01, ...p]),
      M.rubber,
    );
    k.poly(
      round(-0.175, 0.175, 2.055, 2.945, 0.1, k.fine ? 4 : 1).map((p): V3 => [q + 0.016, ...p]),
      M.glass,
    );
    k.box(h, h + 0.16, -0.36, 0.36, 1.08, 1.22, M.dark);
  }
  if (k.fine) {
    const x = k.hit(-0.9, 2.93) + 0.01;
    k.quad([x, -1.1, 2.87], [x, -0.7, 2.87], [x, -0.7, 2.99], [x, -1.1, 2.99], M.white);
    k.text(no, [x + 0.008, -0.9, 2.93], [0, 1, 0], [0, 0, 1], 0.1, M.red);
  }
  // coupler, warning plate
  coupler(k, h, 1, 0.5);
  if (k.lod < 2) {
    k.box(h - 0.35, h - 0.02, -1.2, 1.2, 0.5, 1.0, M.dark);
    chevrons(
      k,
      h + 0.06,
      [
        [-1.36, 0.5],
        [-1.1, 0.16],
        [1.1, 0.16],
        [1.36, 0.5],
      ],
      0.05,
    );
    mirror((s) =>
      k.plate(
        side(
          [
            [1.2, 0.48],
            [1.36, 0.48],
            [1.4, 1.0],
            [1.2, 1.0],
          ],
          s,
        ),
        h - 0.02,
        h + 0.05,
        old ? YEL : ORG,
      ),
    );
    plough(k, h + 0.06, 0.9, 0.1, 0.18, M.dark, { back: 0.1, lean: 0 });
  }
}
export function railcar(k: Kit, type: 'dr1000' | 'dr3100', part: 'front' | 'mid' | 'both') {
  const one = type === 'dr1000',
    len = one ? 19.774 : 20.2,
    h = len / 2 - 0.27,
    X = (d: number) => h - d,
    bend = (y: number, z: number) => -0.06 * Math.max(0, Math.abs(y) - 0.5) ** 1.4 - 0.25 * Math.max(0, z - 3.2) ** 2;
  k.body({
    back: -h,
    front: h,
    sec: SEC,
    m: STEEL,
    end: STEEL,
    roof: tint('#a19c94', 0.16),
    cuts: [0.5],
    crease: 30,
    face: part !== 'mid' ? bend : undefined,
    rear: part === 'both' ? bend : undefined,
  });
  const a = part === 'both' ? X(len - 1.6) : -h,
    b = part === 'mid' ? h : X(1.05);
  k.rect('S', a, b, 1.93, 2.1, ORG);
  k.rect('S', a, b, 3.1, 3.16, YEL);
  if (k.fine) for (const z of [1.14, 1.29, 1.44, 1.59, 1.74]) k.rect('S', a, b, z - 0.01, z + 0.01, RIB);
  if (part === 'both') {
    cab(k, h, 'DRC1005', true);
    k.turn();
    cab(k, h, 'DRC1005', true);
  } else if (part === 'front') cab(k, h, one ? 'DRC1005' : 'DR3116', one);
  const leaf = tint('#a5a49e', 0.34),
    doors = part === 'mid' ? [X(1.3), X(len - 1.85)] : one ? [X(5.9), X(14.2)] : [X(4.9), X(len - 1.85)],
    win: [number, number][] = one
      ? [
          [X(3.2), 0.9],
          [X(7.8), 1.35],
          [X(9.6), 1.35],
          [X(11.3), 1.2],
          [X(12.7), 0.6],
          [X(16.2), 1.1],
        ]
      : Array.from({ length: part === 'mid' ? 9 : 7 }, (_, i): [number, number] => [
          X((part === 'mid' ? 3.4 : 6.8) + i * 1.65),
          1.15,
        ]);
  for (const [x, w] of win) pane(k, x, w, 2.2, 2.92, 0.08, { edge: 0.02 });
  for (const x of doors)
    door(k, x, 0.98, 1.06, 3.06, {
      m: leaf,
      win: [0.44, 2.15, 2.9],
      half: 1.43,
      r: 0.02,
      wr: 0.06,
      seam: M.dark,
      opens: one ? 'pocket' : 'plug',
    });
  if (k.fine) {
    mirror((s) => {
      for (const x of part === 'both' ? [X(1.85), X(len - 2.4)] : part === 'front' ? [X(1.85)] : [])
        k.box(x - 0.2, x + 0.2, s > 0 ? 1.41 : -1.46, s > 0 ? 1.46 : -1.41, 2.05, 2.75, M.dark);
    });
    plateOf(
      k,
      one ? 'DRC1005' : part === 'mid' ? '45DR3166' : '45DR3116',
      X(10.4),
      1.3,
      1.44,
      tint('#2a5fb0'),
      0.4,
      0.12,
    );
  }
  // rows of hipped units on the roof
  const ac = (x: number, l: number) =>
    cooler(k, x - l / 2, x + l / 2, 1.05, 3.46, 0.45, HOOD, { dx: 0.35, dy: 0.42, fans: 2 });
  ac(X(3.4), 3.4);
  ac(X(7.4), 3.2);
  ac(X(13.6), 3.2);
  ac(X(17.0), 2.6);
  if (k.fine) {
    k.rod([X(10.3), -0.5, 3.75], [X(10.3), 0.5, 3.75], 0.16, M.dark, 14);
    k.box(X(11.3), X(9.6), -0.6, 0.6, 3.5, 3.64, HOOD);
  }
  under(
    k,
    [
      [-4.6, -2.7, 'g'],
      [-2.4, -0.4, 'b'],
      [-0.1, 1.0, 't'],
      [1.3, 2.9, 'w'],
      [3.1, 4.5, 'g'],
    ],
    1.0,
    tint('#5c5a55', 0.08),
  );
  if (k.fine)
    k.pipe(
      [
        [-3, 0.5, 0.75],
        [3, 0.5, 0.75],
      ],
      0.09,
      M.iron,
      8,
    );
  if (part !== 'both') gangway(k, -h, -1, 3.05);
  if (part === 'mid') gangway(k, h, 1, 3.05);
  if (k.lod) farBogies(k, [6.8, -6.8]);
}
