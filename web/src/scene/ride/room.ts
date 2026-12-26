// The inside of a passenger car, seen from a seat by the window. Its windows and doors are those of the car's own model, so what passes outside is seen through the
// places where the car has glass. Colours, seats, racks and where the displays hang follow photographs taken inside TRA's trains in service; sizes that no source gives are estimates.
import { Kit, outline, type Sec } from '../cars/kit.ts';
import { insideOf } from '../cars/inside.ts';
import { STOCK } from '../cars/stock.ts';

type V3 = [number, number, number];
type V2 = [number, number];
export const CLOTH = 1,
  FLOOR = 2,
  LAMP = 3,
  METAL = 4,
  GLOSS = 5;
/** What a car looks like inside. */
interface Look {
  /** Rows across, or benches along the walls. */ rows: boolean;
  seat: string;
  seat2?: string;
  /** Sides of the seats. */ flank?: string;
  /** Back of the backrest. */ shell?: string;
  /** Cloth over the headrest. */ cover?: string;
  /** Seats to the left and right of the aisle. */ abreast?: [number, number];
  pitch?: number;
  stripes?: string;
  wall: string;
  low?: string;
  ceil?: string;
  floor: string;
  aisle?: string;
  trim: string;
  bulk: string;
  head: string;
  rack: 'shelf' | 'bars';
  edge?: string;
  /** Lamps: two bands in the ceiling, bands hidden above the racks, or single tubes. */ lamps:
    'band' | 'cove' | 'tube';
  strap?: string;
  tone?: string;
  /** The seat itself, where it is lighter than the back. */ cushion?: string;
  /** Upper part of the backrests along the walls, and of those kept for people who need them. */ cap?: string;
  cap2?: string;
  /** Pairs of seats across the car: beside every door, or only at the ends of the car. */ cross?: 'doors' | 'ends';
  curtain?: string;
  fans?: boolean;
  /** Low, flat backs that fold over to face the other way. */ flat?: boolean;
  /** Where the display is: over the door at the end of the room or over the side doors. */ show:
    'end' | 'door' | 'none';
}
const W = '#e9ebea',
  LOOKS: [RegExp, Partial<Look>][] = [
    [
      /^emu3000.*-ms$/,
      {
        seat: '#34363e',
        cushion: '#6b6a72',
        cover: '#b9bdbf',
        shell: '#26282c',
        abreast: [2, 1],
        pitch: 1.16,
        floor: '#1b1c1f',
        bulk: '#3d3936',
        head: '#17191b',
        trim: '#c9cccb',
        lamps: 'band',
        rack: 'shelf',
      },
    ],
    [
      /^emu3000/,
      {
        seat: '#44464d',
        cover: '#73767b',
        shell: '#36383d',
        floor: '#1e1f22',
        bulk: '#d8d5cf',
        head: '#17191b',
        trim: '#cfd3d2',
        lamps: 'band',
        rack: 'shelf',
      },
    ],
    [
      /^temu1000/,
      {
        seat: '#33508c',
        cover: '#cfe0ea',
        shell: '#2c4577',
        floor: '#4a4e52',
        aisle: '#565b5f',
        bulk: '#a9662c',
        head: '#8f959a',
        trim: '#cdd2d4',
        lamps: 'band',
        rack: 'shelf',
      },
    ],
    [
      /^temu2000/,
      {
        seat: '#33405a',
        stripes: '#5d6a86',
        flank: '#b32c37',
        shell: '#cdc6b7',
        floor: '#8f5a55',
        bulk: '#e6e3dc',
        head: '#c9cbca',
        trim: '#d8d8d3',
        wall: '#ecebe5',
        lamps: 'cove',
        rack: 'shelf',
        tone: '#fff6ea',
      },
    ],
    [
      /^pp-family/,
      {
        seat: '#e0a03c',
        cover: '#f4f1e6',
        floor: '#6d7276',
        bulk: '#e4dcc4',
        head: '#2a2d30',
        lamps: 'band',
        rack: 'bars',
      },
    ],
    [
      /^pp/,
      {
        seat: '#b3243a',
        cover: '#e4e7ec',
        shell: '#a99f88',
        floor: '#767d7a',
        aisle: '#7f9a84',
        bulk: '#e2e3df',
        head: '#2a2d30',
        wall: '#e6e6e1',
        trim: '#b9bab4',
        lamps: 'band',
        rack: 'bars',
        curtain: '#dfe3dd',
      },
    ],
    [
      /^dr3100/,
      {
        seat: '#c22a35',
        shell: '#8f2630',
        floor: '#5f6569',
        bulk: '#dcd9cd',
        head: '#2a2d30',
        wall: '#e4e3dc',
        lamps: 'tube',
        rack: 'bars',
      },
    ],
    [
      /^(chukuang|formosa)/,
      {
        seat: '#b02338',
        cover: '#eee9d6',
        shell: '#9d8f78',
        floor: '#5d5650',
        aisle: '#8a3c32',
        bulk: '#d2c6a9',
        head: '#2a2622',
        wall: '#e6dfcd',
        ceil: '#f1ead9',
        trim: '#b9b3a4',
        lamps: 'tube',
        rack: 'bars',
        curtain: '#a9b8bc',
        tone: '#fff4df',
      },
    ],
    [
      /^blue-tp/,
      {
        rows: false,
        seat: '#3f7d63',
        seat2: '#3f7d63',
        floor: '#5b9080',
        wall: '#cfe0d3',
        low: '#bcd3c4',
        bulk: '#c6dacb',
        head: '#c6dacb',
        trim: '#a9b8ae',
        lamps: 'tube',
        show: 'none',
        fans: true,
        strap: '#d9d4c2',
      },
    ],
    [
      /^blue-/,
      {
        seat: '#4a645d',
        shell: '#4a645d',
        floor: '#7b6c60',
        bulk: '#2f7fb2',
        head: '#8a9a90',
        wall: '#dfe2da',
        low: '#d3d8cf',
        trim: '#a9aba6',
        lamps: 'tube',
        rack: 'bars',
        show: 'none',
        fans: true,
        flat: true,
      },
    ],
    [
      /^future/,
      {
        seat: '#2b408f',
        cover: '#a7abb3',
        shell: '#3a3c44',
        floor: '#7f6860',
        bulk: '#7a6552',
        head: '#221f1c',
        wall: '#94806b',
        ceil: '#d9d0c2',
        trim: '#4a4038',
        lamps: 'band',
        rack: 'shelf',
        show: 'none',
        tone: '#fff0da',
        curtain: '#cfcac0',
      },
    ],
    [
      /^haifeng/,
      {
        seat: '#4fa09e',
        shell: '#3f8583',
        floor: '#a58a66',
        bulk: '#d9cfb8',
        head: '#5d7f80',
        wall: '#e6e3d8',
        trim: '#b39b78',
        lamps: 'cove',
        rack: 'bars',
        show: 'none',
        tone: '#fff0d8',
      },
    ],
    [
      /^shanlan/,
      {
        seat: '#8aa24e',
        shell: '#728840',
        floor: '#a58a66',
        bulk: '#d9cfb8',
        head: '#6f7f52',
        wall: '#e6e3d8',
        trim: '#b39b78',
        lamps: 'cove',
        rack: 'bars',
        show: 'none',
        tone: '#fff0d8',
      },
    ],
    [
      /^emu900/,
      {
        rows: false,
        cross: 'doors',
        seat: '#7c90c8',
        cap: '#8abbd6',
        seat2: '#d06aa6',
        cap2: '#b9688a',
        floor: '#7f888d',
        wall: '#e8ebeb',
        bulk: '#e2e6e6',
        head: '#3a4045',
        trim: '#c5cbcd',
        lamps: 'band',
        strap: '#8ea2b4',
        show: 'door',
      },
    ],
    [
      /^emu800/,
      {
        rows: false,
        cross: 'ends',
        seat: '#26437f',
        cap: '#34508c',
        seat2: '#8a2c64',
        cap2: '#97366f',
        floor: '#86a8bf',
        wall: '#ecebe4',
        bulk: '#e6e5dd',
        head: '#dcdcd4',
        trim: '#c2c6c6',
        edge: '#2c5aa0',
        lamps: 'tube',
        strap: '#dcdedc',
        show: 'door',
      },
    ],
    [
      /^emu700/,
      {
        rows: false,
        cross: 'ends',
        seat: '#21408a',
        seat2: '#c2242f',
        floor: '#87938f',
        wall: '#f0f0ec',
        bulk: '#e9e9e4',
        head: '#dfe0dc',
        trim: '#c2c6c6',
        edge: '#33527c',
        lamps: 'tube',
        strap: '#eceae0',
        show: 'door',
      },
    ],
    [
      /^emu600/,
      {
        rows: false,
        seat: '#1f3d7a',
        seat2: '#b3203c',
        floor: '#3f9669',
        wall: '#ebe5df',
        bulk: '#e6d9d0',
        head: '#dcd9d0',
        trim: '#b9c0c2',
        lamps: 'tube',
        strap: '#e6d9ae',
        show: 'door',
      },
    ],
    [
      /^emu500/,
      {
        rows: false,
        seat: '#20493e',
        seat2: '#20493e',
        floor: '#418857',
        wall: '#e6e0cd',
        bulk: '#ddd7c5',
        head: '#d5d0bf',
        trim: '#7f978a',
        lamps: 'tube',
        strap: '#e6d9ae',
        show: 'door',
      },
    ],
    [
      /^dr1000/,
      {
        rows: false,
        seat: '#1f4e53',
        seat2: '#1f4e53',
        floor: '#93ab94',
        wall: '#e3d4c8',
        bulk: '#dccdc2',
        head: '#dccdc2',
        trim: '#b7bab6',
        lamps: 'tube',
        strap: '#9a9c98',
        show: 'none',
        curtain: '#8d8f78',
      },
    ],
  ];
export const lookOf = (id: string): Look => {
  const o = LOOKS.find(([r]) => r.test(id))?.[1] ?? {},
    s = insideOf(id);
  return {
    rows: true,
    seat: s.seat,
    wall: W,
    floor: '#5f6569',
    trim: '#c9cdcd',
    bulk: '#dcdcd6',
    head: '#2a2d30',
    rack: 'bars',
    lamps: 'tube',
    show: 'end',
    ...o,
  };
};

/** Collects faces for one mesh: places, directions, colours as the screen shows them, and what each is made of. */
class Shop {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  mat: number[] = [];
  /** A flat or curved face with its corners in order; `go` is how far it slides along the car when the doors on its side open. */
  face(p: V3[], hex: string, kind = 0, n?: V3[], go = 0) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
      u = p[1].map((v, i) => v - p[0][i]),
      w = p[p.length - 1].map((v, i) => v - p[0][i]),
      f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      l = Math.hypot(...f) || 1,
      m = f.map((v) => v / l) as V3;
    for (let i = 1; i + 1 < p.length; i++)
      for (const k of [0, i, i + 1]) {
        this.pos.push(...p[k]);
        this.nor.push(...(n?.[k] ?? m));
        this.col.push(...c);
        this.mat.push(kind, go);
      }
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string, kind = 0, go = 0) {
    const q = (x: number, y: number, z: number): V3 => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0],
      f = (a: V3, b: V3, c: V3, d: V3) => this.face([a, b, c, d], hex, kind, undefined, go);
    f(q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1));
    f(q(0, 1, 0), q(1, 1, 0), q(1, 0, 0), q(0, 0, 0));
    f(q(0, 0, 0), q(1, 0, 0), q(1, 0, 1), q(0, 0, 1));
    f(q(1, 1, 0), q(0, 1, 0), q(0, 1, 1), q(1, 1, 1));
    f(q(1, 0, 0), q(1, 1, 0), q(1, 1, 1), q(1, 0, 1));
    f(q(0, 1, 0), q(0, 0, 0), q(0, 0, 1), q(0, 1, 1));
  }
  /** A cushion: its outline seen from the side (x, z, anticlockwise from the right side), drawn across from y0 to y1 with softly rounded edges. `crown` rounds the two corners at the top, in metres. */
  soft(side: V2[], y0: number, y1: number, hex: string, kind = CLOTH, r = 0.025, crown = 0) {
    const peak = Math.max(...side.map((p) => p[1])),
      inset = (z: number) => {
        const d = Math.max(0, z - peak + crown);
        return crown ? crown - Math.sqrt(Math.max(0, crown * crown - d * d)) : 0;
      },
      n = side.length,
      mx = side.reduce((t, p) => t + p[0], 0) / n,
      mz = side.reduce((t, p) => t + p[1], 0) / n,
      out = side.map((p, i): V2 => {
        const a = side[(i + n - 1) % n],
          b = side[(i + 1) % n],
          x = b[1] - a[1],
          z = a[0] - b[0],
          l = Math.hypot(x, z) || 1;
        return [x / l, z / l];
      });
    const ring = (y: number, d: number, t: number, s: number) =>
        side.map((p, i): { p: V3; n: V3 } => ({
          p: [p[0] - out[i][0] * d, y + (y < (y0 + y1) / 2 ? 1 : -1) * inset(p[1]), p[1] - out[i][1] * d],
          n: [out[i][0] * t, s, out[i][1] * t],
        })),
      rings = [
        ring(y0, r, 0.35, -0.94),
        ring(y0 + r * 0.4, r * 0.35, 0.75, -0.66),
        ring(y0 + r, 0, 1, 0),
        ring(y1 - r, 0, 1, 0),
        ring(y1 - r * 0.4, r * 0.35, 0.75, 0.66),
        ring(y1, r, 0.35, 0.94),
      ];
    for (let k = 0; k + 1 < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          a = rings[k][i],
          b = rings[k][j],
          c = rings[k + 1][j],
          d = rings[k + 1][i];
        this.face([a.p, d.p, c.p, b.p], hex, kind, [a.n, d.n, c.n, b.n]);
      }
    for (const [ri, s] of [
      [0, -1],
      [5, 1],
    ] as const)
      for (let i = 0; i < n; i++) {
        const a = rings[ri][i].p,
          b = rings[ri][(i + 1) % n].p,
          m: V3 = [mx, a[1], mz],
          q: V3 = [0, s, 0];
        this.face(s < 0 ? [m, a, b] : [m, b, a], hex, kind, [q, q, q]);
      }
  }
  /** A round bar through points. */
  bar(p: V3[], r: number, hex: string, kind = METAL, seg = 7) {
    const ring = p.map((o, i) => {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(p.length - 1, i + 1)],
        d = b.map((v, k) => v - a[k]),
        l = Math.hypot(...d) || 1,
        t = d.map((v) => v / l),
        h = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
        u0 = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]],
        ul = Math.hypot(...u0),
        u = u0.map((v) => v / ul),
        w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      return Array.from({ length: seg }, (_, j) => {
        const g = (j / seg) * Math.PI * 2,
          n = u.map((v, k) => v * Math.cos(g) + w[k] * Math.sin(g)) as V3;
        return { p: o.map((v, k) => v + n[k] * r) as V3, n };
      });
    });
    for (let i = 0; i + 1 < ring.length; i++)
      for (let j = 0; j < seg; j++) {
        const k = (j + 1) % seg,
          a = ring[i][j],
          b = ring[i][k],
          c = ring[i + 1][k],
          d = ring[i + 1][j];
        this.face([a.p, b.p, c.p, d.p], hex, kind, [a.n, b.n, c.n, d.n]);
      }
  }
}
const shade = (hex: string, k: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** Cuts the corners off an outline; twice is enough for a cushion. */
const smooth = (p: V2[], times: number, open = false): V2[] => {
  for (let k = 0; k < times; k++) {
    const q: V2[] = open ? [p[0]] : [],
      n = p.length;
    for (let i = 0; i < (open ? n - 1 : n); i++) {
      const a = p[i],
        b = p[(i + 1) % n];
      q.push(
        [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    if (open) q.push(p[n - 1]);
    p = q;
  }
  return p;
};
/** Points along a rounded corner. */
const arc = (x: number, z: number, r: number, a0: number, n = 5): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + (i / n) * 90) * Math.PI) / 180;
    return [x + r * Math.cos(a), z + r * Math.sin(a)];
  });

export interface Pane {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  side: 1 | -1;
}
/** A screen in the room: its middle, which way it faces (along the car or into it), how far it is tilted down, and its size. */
export interface Screen {
  at: V3;
  face: V3;
  w: number;
  h: number;
}
export interface Room {
  solid: Shop;
  glass: Shop;
  look: Look;
  /** Where a passenger's eyes are, for either side. */ eye: (side: 1 | -1) => V3;
  /** Where they look at first: degrees from straight ahead. */ aim: number;
  screens: Screen[];
  panes: Pane[];
  /** Half width at the windows, floor, ceiling, and how far to the side the lamps are. */ size: {
    wide: number;
    floor: number;
    ceil: number;
    lamp: number;
    from: number;
    to: number;
  };
}
/** Shape of the display, width over height. */
export type Shape = number;

export function buildRoom(id: string, flip: boolean, shape: Shape): Room {
  const k = new Kit(1),
    look = lookOf(id),
    L = STOCK[id].len;
  STOCK[id].build(k);
  const sec = k.sec as Sec,
    m = flip ? -1 : 1,
    S = new Shop(),
    G = new Shop();
  const ways = k.ways.map((w) => ({ ...w, x: w.x * m })).sort((a, b) => a.x - b.x),
    z0 = ways[0].z0,
    F = z0,
    all = k.glass.map((g) => ({ ...g, x: g.x * m })),
    door = (x: number) => ways.some((w) => Math.abs(x - w.x) < w.w / 2 + 0.02);
  // the room: between the walls next to the doors, or the whole car where people sit along the walls
  const ends = L / 2 - 0.55;
  let from = -ends,
    to = ends;
  if (look.rows) {
    const cut = [-ends, ...ways.flatMap((w) => [w.x - w.w / 2 - 0.3, w.x + w.w / 2 + 0.3]), ends];
    let best = 0;
    for (let i = 0; i + 1 < cut.length; i += 2)
      if (cut[i + 1] - cut[i] > best) {
        best = cut[i + 1] - cut[i];
        [from, to] = [cut[i], cut[i + 1]];
      }
  }
  if (id === 'dr1000') {
    from += 1.9;
    to -= 1.9;
  } else if (/front|ed2?$|ted$/.test(id) && !look.rows) {
    const cab = 3.1;
    if (m > 0) to -= cab;
    else from += cab;
  }
  const side = outline(sec, [0.15, 0.3, 0.45, 0.6, 0.75, 0.9], 8),
    wide = (z: number) => {
      let i = 0;
      while (i + 2 < side.length && side[i + 1][1] < z) i++;
      const [a, b] = [side[i], side[i + 1]],
        t = Math.max(0, Math.min(1, (z - a[1]) / (b[1] - a[1] || 1)));
      return a[0] + (b[0] - a[0]) * t;
    },
    Y = (z: number) => Math.min(wide(z), sec.w) - 0.075;
  const C = Math.min(sec.zt - 0.16, F + 2.25),
    wins = all
      .filter((g) => !door(g.x) && g.x - g.w / 2 > from + 0.05 && g.x + g.w / 2 < to - 0.05 && g.w > 0.35)
      .sort((a, b) => a.x - b.x),
    lintel = wins.length ? Math.max(...wins.map((g) => g.z1)) : F + 1.6,
    sill = wins.length ? Math.min(...wins.map((g) => g.z0)) : F + 0.9,
    top = Math.min(Math.max(sec.zs + 0.02, lintel + 0.1), C - 0.2);
  const both = (f: (s: 1 | -1) => void) => {
      f(1);
      f(-1);
    },
    low = look.low ?? shade(look.wall, 0.93),
    ceil = look.ceil ?? '#f3f4f2',
    panes: Pane[] = [],
    half = Y(F + 0.5),
    screens: Screen[] = [];
  /** A piece of side wall between two places along the car and two heights, following the curve of the body; `out` moves it outwards. */
  const wall = (
    s: 1 | -1,
    a: number,
    b: number,
    z1: number,
    z2: number,
    hex: string,
    kind = GLOSS,
    out = 0,
    go = 0,
  ) => {
    if (b - a < 1e-3 || z2 - z1 < 1e-3) return;
    const cuts = [
      z1,
      ...[sec.zb ?? 0, F + 0.35, sill, (sill + lintel) / 2, lintel, sec.zs].filter(
        (z) => z > z1 + 0.02 && z < z2 - 0.02,
      ),
      z2,
    ];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [p, q] = [cuts[i], cuts[i + 1]],
        y1 = s * (Y(p) + out),
        y2 = s * (Y(q) + out),
        c: V3[] = [
          [a, y1, p],
          [b, y1, p],
          [b, y2, q],
          [a, y2, q],
        ];
      S.face(s > 0 ? c : c.reverse(), hex, kind, undefined, go);
    }
  };
  const skirt = F + 0.14;
  let spot = 99;
  /** Wall with holes for the windows, a frame round each and the depth of the wall in it. */
  const pierced = (s: 1 | -1, a: number, b: number) => {
    const list = wins.filter((g) => g.x - g.w / 2 >= a - 0.01 && g.x + g.w / 2 <= b + 0.01),
      cols = [a, ...list.flatMap((g) => [g.x - g.w / 2, g.x + g.w / 2]), b],
      bottom = Math.min(sill - 0.1, F + 0.75);
    wall(s, a, b, F, skirt, shade(look.floor, 0.7));
    wall(s, a, b, skirt, bottom, low);
    for (let i = 0; i < cols.length; i += 2) wall(s, cols[i], cols[i + 1], bottom, top, look.wall);
    for (const g of list) {
      const x0 = g.x - g.w / 2,
        x1 = g.x + g.w / 2,
        r = Math.min(g.r, 0.14);
      wall(s, x0, x1, bottom, g.z0, look.wall);
      wall(s, x0, x1, g.z1, top, look.wall);
      const ring = [
          ...arc(x1 - r, g.z0 + r, r, -90),
          ...arc(x1 - r, g.z1 - r, r, 0),
          ...arc(x0 + r, g.z1 - r, r, 90),
          ...arc(x0 + r, g.z0 + r, r, 180),
        ],
        n = ring.length,
        put = ([x, z]: V2, out: number): V3 => [x, s * (Y(z) + out), z],
        grow = ([x, z]: V2, d: number): V2 => {
          const cx = Math.max(x0 + r, Math.min(x1 - r, x)),
            cz = Math.max(g.z0 + r, Math.min(g.z1 - r, z)),
            l = Math.hypot(x - cx, z - cz) || 1;
          return [x + ((x - cx) / l) * d, z + ((z - cz) / l) * d];
        };
      for (const [cx, cz, i] of [
        [x1, g.z0, 0],
        [x1, g.z1, 6],
        [x0, g.z1, 12],
        [x0, g.z0, 18],
      ] as const)
        for (let j = i; j < i + 5; j++) {
          const f: V3[] = [put([cx, cz], 0), put(ring[j + 1], 0), put(ring[j], 0)];
          S.face(s > 0 ? f : f.reverse(), look.wall, GLOSS);
        }
      for (let i = 0; i < n; i++) {
        const p = ring[i],
          q = ring[(i + 1) % n],
          P = grow(p, 0.035),
          Q = grow(q, 0.035),
          f = (c: V3[], hex: string, kind = GLOSS) => S.face(s > 0 ? c : c.reverse(), hex, kind);
        f([put(P, -0.012), put(Q, -0.012), put(q, -0.012), put(p, -0.012)], look.trim);
        f([put(p, -0.012), put(q, -0.012), put(q, 0.062), put(p, 0.062)], shade(look.trim, 0.72));
        f([put(P, 0.004), put(Q, 0.004), put(Q, -0.012), put(P, -0.012)], shade(look.trim, 0.85));
      }
      {
        const f = ring.map((p) => put(p, 0.05));
        G.face(s > 0 ? f : [...f].reverse(), '#ffffff');
      }
      panes.push({ x0, x1, z0: g.z0, z1: g.z1, side: s });
      if (look.curtain && g.w > 0.5)
        for (const [e, d] of [
          [x0, 1],
          [x1, -1],
        ] as const) {
          const n = 7,
            w = 0.17,
            zt = g.z1 + 0.05,
            zb = g.z0 - 0.1,
            q = (i: number, z: number): V3 => [
              e - d * 0.05 + ((d * w * i) / n) * (z < (zt + zb) / 2 ? 0.62 : 1),
              s * (Y(z) - 0.03 - (i % 2) * 0.022),
              z,
            ],
            zs = [zb, zb + (zt - zb) * 0.28, zb + (zt - zb) * 0.36, zt];
          for (let i = 0; i < n; i++)
            for (let k = 0; k < 3; k++) {
              const f = [q(i, zs[k]), q(i + 1, zs[k]), q(i + 1, zs[k + 1]), q(i, zs[k + 1])];
              S.face(s > 0 === d > 0 ? f : f.reverse(), i % 2 ? shade(look.curtain, 0.86) : look.curtain, CLOTH);
            }
        } // curtains tied back
      if (look.rows && !look.curtain && !look.flat) {
        // a blind in its box, drawn down a little at some of the windows
        const drop = Math.abs(g.x - spot - 0.4) < 1.5 ? 0 : (Math.abs(Math.sin(g.x * 12.9 + s * 4.1)) * 43.7) % 1,
          down = drop > 0.72 ? 0.32 : drop > 0.5 ? 0.12 : 0.03,
          z = g.z1 - (g.z1 - g.z0) * down,
          f: V3[] = [
            put([x0 + 0.012, z], 0.03),
            put([x1 - 0.012, z], 0.03),
            put([x1 - 0.012, g.z1], 0.03),
            put([x0 + 0.012, g.z1], 0.03),
          ];
        S.face(s > 0 ? f : f.reverse(), '#cfc9ba', CLOTH);
        const y = s * (Y(z) + 0.022);
        S.box(
          x0 + 0.012,
          x1 - 0.012,
          Math.min(y, y + s * 0.012),
          Math.max(y, y + s * 0.012),
          z - 0.016,
          z,
          '#b9b4a6',
          GLOSS,
        );
        if (g.w > 0.6) {
          const yy = s * (Y(g.z0) - 0.028);
          S.box(
            x0 + 0.03,
            x1 - 0.03,
            Math.min(yy, yy + s * 0.05),
            Math.max(yy, yy + s * 0.05),
            g.z0 - 0.052,
            g.z0 - 0.034,
            look.trim,
            GLOSS,
          );
        }
      }
    }
  };
  // ---- shell
  {
    const w = Y(F + 0.1),
      a = look.aisle ?? look.floor;
    S.face(
      [
        [from, -w, F],
        [to, -w, F],
        [to, w, F],
        [from, w, F],
      ],
      look.floor,
      FLOOR,
    );
    if (look.rows)
      S.face(
        [
          [from, -0.27, F + 0.003],
          [to, -0.27, F + 0.003],
          [to, 0.27, F + 0.003],
          [from, 0.27, F + 0.003],
        ],
        look.aisle ? a : shade(a, 1.08),
        FLOOR,
      );
  }
  const shelf = look.rack === 'shelf',
    lamp = look.lamps === 'cove' ? 0.8 : look.lamps === 'band' ? 0.46 : 0.5,
    up = Math.min(top, lintel + 0.34);
  both((s) => {
    // the ceiling: a cove from the wall, then flat to the middle, with its lamps
    const yw = Y(top),
      prof: V2[] = [[yw, top]];
    for (let i = 1; i <= 6; i++) {
      const t = ((i / 6) * Math.PI) / 2;
      prof.push([0.72 + (yw - 0.72) * Math.cos(t), top + (C - 0.05 - top) * Math.sin(t)]);
    }
    prof[6] = [0.72, C - 0.05];
    prof.push([0.62, C - 0.02], [0, C]);
    for (let i = 0; i + 1 < prof.length; i++) {
      const [p, q] = [prof[i], prof[i + 1]],
        n = (j: number): V3 => {
          const a = prof[Math.max(0, j - 1)],
            b = prof[Math.min(prof.length - 1, j + 1)],
            x = a[0] - b[0],
            z = b[1] - a[1],
            l = Math.hypot(x, z) || 1;
          return [0, (-s * z) / l, -x / l];
        },
        f: V3[] = [
          [from, s * p[0], p[1]],
          [to, s * p[0], p[1]],
          [to, s * q[0], q[1]],
          [from, s * q[0], q[1]],
        ],
        N = [n(i), n(i), n(i + 1), n(i + 1)];
      S.face(s > 0 ? f : [...f].reverse(), ceil, GLOSS, s > 0 ? N : [...N].reverse());
    }
    const lit = look.tone ?? '#fbfcff',
      strip = (a: number, b: number, y: number, w: number, z: number) => {
        const f: V3[] = [
          [a, y - w / 2, z],
          [a, y + w / 2, z],
          [b, y + w / 2, z],
          [b, y - w / 2, z],
        ];
        S.face(f, lit, LAMP);
      };
    if (look.lamps === 'band') {
      strip(from + 0.25, to - 0.25, s * lamp, 0.13, C - 0.022);
      for (const d of [-0.075, 0.075])
        S.box(from + 0.2, to - 0.2, s * lamp + d - 0.01, s * lamp + d + 0.01, C - 0.035, C, look.trim, GLOSS);
    } else if (look.lamps === 'tube')
      for (let x = from + 0.5; x + 1.2 < to; x += 1.62) {
        S.box(x - 0.04, x + 1.28, s * lamp - 0.1, s * lamp + 0.1, C - 0.05, C, '#e6e7e3', GLOSS);
        strip(x, x + 1.24, s * lamp, 0.14, C - 0.052);
      }
    else strip(from + 0.2, to - 0.2, s * lamp, 0.2, C - 0.062);
    // luggage racks
    const y1 = Y(up) + 0.01,
      depth = look.rows ? 0.43 : 0.36,
      y2 = y1 - depth,
      z = up,
      box = (a: number, b: number, p: number, q: number, u: number, v: number, hex: string, kind = GLOSS) =>
        S.box(a, b, Math.min(s * p, s * q), Math.max(s * p, s * q), u, v, hex, kind);
    const spans: V2[] = look.rows
      ? [[from + 0.05, to - 0.05]]
      : ways.concat({ x: to + 9 } as never).reduce<{ at: number; out: V2[] }>(
          (t, w) => {
            const a = w.x - (w.w ?? 0) / 2 - 0.2,
              b = Math.min(to - 0.1, a);
            if (b - t.at > 0.7) t.out.push([t.at, b]);
            return { at: w.x + (w.w ?? 0) / 2 + 0.2, out: t.out };
          },
          { at: from + 0.1, out: [] },
        ).out;
    for (const [a, b] of spans)
      if (shelf) {
        // closed underneath, with a rounded edge
        const pr: V2[] = [
          [y1, z - 0.03],
          [y2 + 0.05, z + 0.015],
          [y2, z + 0.04],
          [y2 + 0.005, z + 0.075],
          [y2 + 0.05, z + 0.07],
          [y1, z + 0.03],
        ];
        for (let i = 0; i + 1 < pr.length; i++) {
          const f: V3[] = [
            [a, s * pr[i][0], pr[i][1]],
            [a, s * pr[i + 1][0], pr[i + 1][1]],
            [b, s * pr[i + 1][0], pr[i + 1][1]],
            [b, s * pr[i][0], pr[i][1]],
          ];
          S.face(s > 0 ? f.reverse() : f, i === 1 || i === 2 ? look.trim : look.wall, GLOSS);
        }
        for (let x = a + 1; x < b; x += 1.96)
          box(x - 0.045, x + 0.045, y2 + 0.13, y2 + 0.2, z - 0.012, z + 0.02, '#fff7e6', LAMP); // reading lamps
      } else {
        S.bar(
          [
            [a, s * y2, z + 0.05],
            [b, s * y2, z + 0.05],
          ],
          0.02,
          look.edge ?? '#c9cfd2',
          look.edge ? GLOSS : METAL,
        );
        for (let i = 1; i < 6; i++)
          S.bar(
            [
              [a, s * (y2 + (depth * i) / 6), z + 0.03 - i * 0.006],
              [b, s * (y2 + (depth * i) / 6), z + 0.03 - i * 0.006],
            ],
            0.008,
            '#c3c9cc',
            METAL,
            5,
          );
        for (let x = a + 0.1; x < b; x += Math.max(0.6, (b - a - 0.2) / Math.max(1, Math.round((b - a) / 1.1))))
          box(x - 0.012, x + 0.012, y1, y2, z - 0.05, z + 0.04, '#b6bdc0', METAL);
      }
  });
  if (look.fans)
    for (let x = from + 1.7; x < to - 1; x += 3.1) {
      const z = C - 0.2,
        n = 18,
        at = (i: number, r: number, d: number): V3 => [
          x + r * Math.cos((i / n) * 2 * Math.PI),
          r * Math.sin((i / n) * 2 * Math.PI),
          z + d,
        ];
      S.bar(
        [
          [x, 0, C],
          [x, 0, z],
        ],
        0.018,
        '#8f9697',
      );
      S.box(x - 0.05, x + 0.05, -0.05, 0.05, z - 0.05, z + 0.05, '#7f8788', METAL); // ceiling fans in their cages
      for (const [r, d] of [
        [0.27, -0.02],
        [0.27, 0.05],
        [0.16, -0.06],
      ])
        S.bar(
          Array.from({ length: n + 1 }, (_, i) => at(i, r, d)),
          0.005,
          '#9aa1a2',
          METAL,
          4,
        );
      for (let i = 0; i < n; i += 2)
        S.bar(
          [at(i, 0.05, -0.07), at(i, 0.16, -0.06), at(i, 0.27, -0.02), at(i, 0.27, 0.05)],
          0.004,
          '#9aa1a2',
          METAL,
          4,
        );
      for (let i = 0; i < 4; i++) {
        const a = i * 4.5;
        S.face(
          [at(a, 0.05, 0), at(a, 0.24, 0.015), at(a + 2.6, 0.24, -0.02), at(a + 2.6, 0.05, -0.01)],
          '#5f6b6c',
          GLOSS,
        );
      }
    }
  else
    for (let x = from + 1.7; x < to - 1; x += 3.1) {
      S.box(x - 0.34, x + 0.34, -0.2, 0.2, C - 0.03, C - 0.005, shade(ceil, 0.96), GLOSS);
      for (let i = -5; i <= 5; i++)
        for (const y of [-0.1, 0.1])
          S.box(x + i * 0.055 - 0.014, x + i * 0.055 + 0.014, y - 0.075, y + 0.075, C - 0.032, C - 0.029, '#6e7476');
    } // air outlets

  // ---- ends of the room: a wall with a door in it
  for (const [x, d] of [
    [from, 1],
    [to, -1],
  ] as const) {
    const q = (y: number, z: number, o = 0): V3 => [x + d * o, y, z],
      f = (a: V3, b: V3, c: V3, e: V3, hex: string, kind = GLOSS) =>
        S.face(d > 0 ? [a, b, c, e] : [e, c, b, a], hex, kind),
      D = look.rows ? 0.4 : 0.38,
      H = Math.min(F + 1.95, C - 0.36),
      yz = (z: number) => Math.min(Y(z), z > top ? Y(top) : 9);
    both((s) => {
      for (const [a, b] of [
        [F, F + 0.9],
        [F + 0.9, H],
        [H, top],
      ] as V2[]) {
        const c: [V3, V3, V3, V3] = [q(s * D, a), q(s * yz(a), a), q(s * yz(b), b), q(s * D, b)];
        if (s > 0) f(...c, look.bulk);
        else f(c[1], c[0], c[3], c[2], look.bulk);
      }
    });
    f(q(-Y(top), top), q(Y(top), top), q(Y(top), C), q(-Y(top), C), look.bulk);
    f(q(-D, H), q(D, H), q(D, top), q(-D, top), look.bulk);
    S.box(Math.min(x, x + d * 0.03), Math.max(x, x + d * 0.03), -D - 0.05, -D, F, H + 0.05, '#aeb4b6', METAL);
    S.box(Math.min(x, x + d * 0.03), Math.max(x, x + d * 0.03), D, D + 0.05, F, H + 0.05, '#aeb4b6', METAL);
    S.box(Math.min(x, x + d * 0.03), Math.max(x, x + d * 0.03), -D, D, H, H + 0.05, '#aeb4b6', METAL);
    f(q(-D, F, -0.02), q(D, F, -0.02), q(D, H, -0.02), q(-D, H, -0.02), look.rows ? '#b9bfc0' : '#c6cbcb', METAL);
    f(
      q(-0.24, F + 0.55, -0.012),
      q(0.24, F + 0.55, -0.012),
      q(0.24, H - 0.16, -0.012),
      q(-0.24, H - 0.16, -0.012),
      '#2a3338',
      GLOSS,
    );
    S.box(Math.min(x, x + d * 0.03), Math.max(x, x + d * 0.03), 0.3, 0.325, F + 0.85, F + 1.25, '#d5dadb', METAL);
    if (look.show === 'end') {
      const h = Math.min(0.3, C - H - 0.1),
        w = Math.min(1.5, (h - 0.07) * shape),
        zc = (H + 0.07 + C - 0.03) / 2;
      S.box(
        Math.min(x, x + d * 0.09),
        Math.max(x, x + d * 0.09),
        -Math.max(w / 2 + 0.22, 0.74),
        Math.max(w / 2 + 0.22, 0.74),
        zc - h / 2,
        zc + h / 2,
        look.head,
        GLOSS,
      );
      screens.push({ at: [x + d * 0.094, 0, zc], face: [d, 0, 0], w, h: w / shape });
    }
    S.box(Math.min(x, x + d * 0.02), Math.max(x, x + d * 0.02), -1.02, -0.72, F + 1.25, F + 1.65, '#f2f3ef', GLOSS);
    S.box(Math.min(x, x + d * 0.024), Math.max(x, x + d * 0.024), -0.99, -0.75, F + 1.52, F + 1.62, '#2f6f57', GLOSS); // a notice
  }

  // ---- seats
  let eye: Room['eye'],
    aim = 56;
  if (look.rows) {
    const P = look.pitch ?? 0.98,
      n = Math.floor((to - from - 1.0) / P),
      [nl, nr] = look.abreast ?? [2, 2],
      AISLE = 0.29,
      cover = look.cover,
      shell = look.shell ?? shade(look.seat, 0.9),
      flank = look.flank ?? shade(look.seat, 0.86),
      xs = Array.from({ length: n + 1 }, (_, i) => from + 0.62 + i * P);
    // the seat with the best view: a window that fills as much as possible of what lies beside and ahead, not at either end
    const mid = (from + to) / 2,
      seat =
        xs
          .slice(1, -2)
          .map((x) => {
            const deg = (d: number) => (Math.atan2(0.5, d) * 180) / Math.PI,
              seen =
                wins.reduce(
                  (t, g) =>
                    t + Math.max(0, Math.min(104, deg(g.x - g.w / 2 - x)) - Math.max(30, deg(g.x + g.w / 2 - x))),
                  0,
                ) / 74;
            return { x, v: seen - Math.abs(x - mid - 1) * 0.02 };
          })
          .sort((a, b) => b.v - a.v)[0]?.x ?? mid;
    spot = seat;
    both((s) => pierced(s, from, to));
    const chair = (x: number, y0: number, y1: number, detail: number) => {
      // the backrest leans back 14 degrees; x is where it meets the cushion
      const lean = look.flat ? 0.16 : 0.25,
        bz = F + 0.42,
        h = look.flat ? 0.56 : 0.74,
        T = 0.09,
        at = (u: number, v: number): V2 => [x - lean * u + v, bz + u];
      S.soft(
        smooth(
          [
            [x - 0.03, F + 0.3],
            [x + 0.42, F + 0.33],
            [x + 0.47, F + 0.37],
            [x + 0.46, F + 0.43],
            [x + 0.38, F + 0.462],
            [x + 0.15, F + 0.452],
            [x - 0.02, F + 0.44],
          ],
          detail,
        ),
        y0,
        y1,
        look.cushion ?? look.seat,
        CLOTH,
        0.03,
      );
      S.soft(
        smooth(
          [
            at(-0.04, -T),
            at(0, 0.0),
            at(0.18, 0.045),
            at(0.4, 0.02),
            at(0.56, 0.02),
            at(h - 0.13, 0.05),
            at(h - 0.02, 0.035),
            at(h + 0.02, -0.02),
            at(h + 0.005, -T + 0.01),
            at(h - 0.07, -T - 0.004),
            at(h - 0.2, -T),
          ],
          detail,
        ),
        y0,
        y1,
        look.seat,
        CLOTH,
        0.035,
        0.09,
      );
      if (look.stripes)
        for (let i = 1; i < 6; i++) {
          const y = y0 + ((y1 - y0) * i) / 6;
          for (const [a, b] of [
            [at(0.05, 0.02), at(0.18, 0.047)],
            [at(0.18, 0.047), at(0.4, 0.022)],
            [at(0.4, 0.022), at(h - 0.08, 0.036)],
          ] as [V2, V2][])
            S.face(
              [
                [a[0] + 0.002, y - 0.006, a[1]],
                [a[0] + 0.002, y + 0.006, a[1]],
                [b[0] + 0.002, y + 0.006, b[1]],
                [b[0] + 0.002, y - 0.006, b[1]],
              ],
              look.stripes,
              CLOTH,
            );
        }
      if (cover) {
        // a cloth over the headrest, front and back
        const o = 0.007,
          w0 = y0 + 0.05,
          w1 = y1 - 0.05,
          c = smooth(
            [
              at(h - 0.3, 0.032 + o),
              at(h - 0.13, 0.05 + o),
              at(h - 0.02, 0.035 + o),
              at(h + 0.02 + o, -0.02),
              at(h + 0.005 + o, -T + 0.01),
              at(h - 0.07, -T - 0.004 - o),
              at(h - 0.24, -T - o),
            ],
            detail,
            true,
          ),
          N = c.map((p, k): V3 => {
            const a = c[Math.max(0, k - 1)],
              b = c[Math.min(c.length - 1, k + 1)],
              u = b[1] - a[1],
              v = a[0] - b[0],
              l = Math.hypot(u, v) || 1;
            return [u / l, 0, v / l];
          }),
          z = (p: V2) => Math.max(0, p[1] - (at(h, 0)[1] - 0.05)) * 0.9;
        for (let i = 0; i + 1 < c.length; i++)
          S.face(
            [
              [c[i][0], w0 + z(c[i]), c[i][1]],
              [c[i][0], w1 - z(c[i]), c[i][1]],
              [c[i + 1][0], w1 - z(c[i + 1]), c[i + 1][1]],
              [c[i + 1][0], w0 + z(c[i + 1]), c[i + 1][1]],
            ],
            cover,
            CLOTH,
            [N[i], N[i], N[i + 1], N[i + 1]],
          );
      }
      // its back: a shell with a folding table and a pocket
      S.soft(
        [
          at(-0.08, -T + 0.004),
          at(h - (cover ? 0.24 : 0.02), -T + 0.004),
          at(h - (cover ? 0.26 : 0.05), -T - 0.022),
          at(0.02, -T - 0.03),
          at(-0.08, -T - 0.02),
        ],
        y0 + 0.012,
        y1 - 0.012,
        shell,
        GLOSS,
        0.012,
      );
      if (detail) {
        const b = (u0: number, u1: number, w: number, v: number, hex: string, kind = GLOSS) =>
          S.soft(
            [at(u0, -T - 0.02), at(u1, -T - 0.02), at(u1 - 0.01, -T - v), at(u0 + 0.01, -T - v)],
            y0 + w,
            y1 - w,
            hex,
            kind,
            0.008,
          );
        b(0.2, h - (cover ? 0.28 : 0.12), 0.045, 0.045, shade(shell, shell > '#8' ? 1.05 : 1.28));
        b(-0.06, 0.15, 0.05, 0.05, shade(shell, 0.72), CLOTH);
        const y = (y0 + y1) / 2,
          c = at(h - (cover ? 0.3 : 0.14), -T - 0.05);
        S.box(c[0] - 0.012, c[0], y - 0.03, y + 0.03, c[1] - 0.02, c[1] + 0.02, '#8d9396', METAL);
      }
    };
    const block = (s: 1 | -1, count: number, x: number, detail: number) => {
      // one, two seats side by side, with their rests and what they stand on
      if (look.flat) {
        // a bench for two whose back swings over, so that both sides of it are upholstered
        const o_ = Y(F + 0.6) - 0.05,
          y0 = s > 0 ? AISLE + 0.04 : -o_,
          y1 = s > 0 ? o_ : -AISLE - 0.04,
          e = s * (AISLE + 0.02),
          n = detail + 1;
        S.soft(
          smooth(
            [
              [x - 0.06, F + 0.32],
              [x + 0.42, F + 0.32],
              [x + 0.46, F + 0.37],
              [x + 0.44, F + 0.44],
              [x + 0.2, F + 0.455],
              [x - 0.04, F + 0.44],
            ],
            n,
          ),
          y0,
          y1,
          look.seat,
          CLOTH,
          0.03,
        );
        S.soft(
          smooth(
            [
              [x - 0.05, F + 0.5],
              [x + 0.03, F + 0.5],
              [x + 0.03, F + 0.62],
              [x - 0.04, F + 0.98],
              [x - 0.07, F + 1.05],
              [x - 0.13, F + 1.05],
              [x - 0.15, F + 0.98],
              [x - 0.09, F + 0.62],
            ],
            n,
          ),
          y0,
          y1,
          look.seat,
          CLOTH,
          0.035,
          0.05,
        );
        S.bar(
          [
            [x + 0.36, e, F + 0.34],
            [x + 0.38, e, F + 0.62],
            [x + 0.3, e, F + 0.66],
            [x - 0.02, e, F + 0.66],
          ],
          0.014,
          '#b9bfc0',
        );
        S.bar(
          [
            [x + 0.14, e, F + 0.36],
            [x - 0.02, e, F + 0.62],
            [x - 0.09, e, F + 0.98],
          ],
          0.012,
          '#a3aaab',
        );
        S.box(x - 0.02, x + 0.38, y0 + 0.04, y1 - 0.04, F + 0.24, F + 0.32, '#5a6160', GLOSS);
        for (const u of [y0 + 0.1, y1 - 0.14]) S.box(x + 0.12, x + 0.2, u, u + 0.04, F, F + 0.24, '#5a6160', GLOSS);
        return;
      }
      const o = Y(F + 0.6) - 0.05,
        w = (o - AISLE - 0.05 * (count + 1)) / count,
        tall = F + 0.64;
      for (let i = 0; i < count; i++) {
        const a = AISLE + 0.05 + i * (w + 0.05),
          b = a + w;
        chair(x, s > 0 ? a : -b, s > 0 ? b : -a, detail);
      }
      for (let i = 0; i <= count; i++) {
        const c = AISLE + 0.025 + i * (w + 0.05),
          y = s * c;
        S.soft(
          [
            [x - 0.02, tall - 0.045],
            [x + 0.36, tall - 0.045],
            [x + 0.4, tall - 0.02],
            [x + 0.36, tall],
            [x - 0.04, tall + 0.005],
          ],
          y - 0.026,
          y + 0.026,
          i === 0 || i === count ? shade(look.seat, 0.55) : shade(look.seat, 0.62),
          GLOSS,
          0.012,
        );
        if (i === 0 || i === count)
          S.soft(
            [
              [x - 0.1, F + 0.24],
              [x + 0.36, F + 0.24],
              [x + 0.4, F + 0.34],
              [x + 0.34, tall - 0.04],
              [x - 0.05, tall - 0.04],
            ],
            y - 0.02,
            y + 0.02,
            flank,
            look.flank ? CLOTH : GLOSS,
            0.01,
          );
      }
      const y0 = s > 0 ? AISLE + 0.12 : -o + 0.1,
        y1 = s > 0 ? o - 0.1 : -AISLE - 0.12;
      S.box(x + 0.02, x + 0.34, y0, y1, F + 0.05, F + 0.3, '#3b4043', GLOSS);
      S.box(x - 0.02, x + 0.38, y0 - 0.02, y1 + 0.02, F + 0.004, F + 0.05, '#2f3336', GLOSS);
      S.bar(
        [
          [x - 0.36, y0, F + 0.16],
          [x - 0.36, y1, F + 0.16],
        ],
        0.02,
        '#4a5053',
        METAL,
        6,
      );
      S.bar(
        [
          [x - 0.36, (y0 + y1) / 2, F + 0.16],
          [x, (y0 + y1) / 2, F + 0.2],
        ],
        0.014,
        '#4a5053',
        METAL,
        5,
      );
    };
    for (const x of xs)
      if (x + 0.45 < to) {
        const d = Math.abs(x - seat - 0.6) < 2.6 ? 2 : 1;
        block(1, flip ? nr : nl, x, d);
        block(-1, flip ? nl : nr, x, d);
      }
    eye = (s) => [seat + 0.02, s * (Y(sill) - 0.46), F + 1.2];
    {
      const ex = seat + 0.02,
        deg = (x: number) => (Math.atan2(0.5, x - ex) * 180) / Math.PI,
        g = wins
          .map((w) => [deg(w.x + w.w / 2), deg(w.x - w.w / 2)])
          .filter(([a, b]) => b > 40 && a < 70)
          .sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
      if (g) aim = Math.max(44, Math.min(62, (g[0] + Math.min(120, g[1])) / 2));
    } // towards the middle of the window, but not so far to the side that one's own seat comes into view
  } else {
    const steel = '#c3c9cb';
    let at = from;
    const gaps: V2[] = [];
    for (const w of ways) {
      if (w.x - w.w / 2 > to || w.x + w.w / 2 < from) continue;
      gaps.push([at, w.x - w.w / 2]);
      at = w.x + w.w / 2;
    }
    gaps.push([at, to]);
    both((s) => {
      gaps.forEach(([a, b], g) => {
        pierced(s, a, b);
        const l = b - a,
          o = Y(F + 0.6),
          end = g === 0 || g === gaps.length - 1,
          near = g % 2 === 1;
        if (l < 0.9) return;
        let x0 = a + (g ? 0.3 : 0.12),
          x1 = b - (g < gaps.length - 1 ? 0.3 : 0.12);
        const y_ = (u: number, v: number) => [Math.min(s * u, s * v), Math.max(s * u, s * v)] as const;
        /** Two seats across the car, their backs at x, facing forwards (1) or back (-1). */
        const pair = (x: number, d: 1 | -1, kept: boolean) => {
          const pr = (l_: V2[]) =>
              d > 0 ? l_.map(([u, z]): V2 => [x + u, F + z]) : l_.map(([u, z]): V2 => [x - u, F + z]).reverse(),
            hex = kept ? (look.seat2 ?? look.seat) : look.seat,
            cap = (kept ? look.cap2 : look.cap) ?? hex;
          for (let i = 0; i < 2; i++) {
            const [p, q] = y_(o - 0.03 - i * 0.46, o - 0.47 - i * 0.46);
            S.soft(
              smooth(
                pr([
                  [0.08, 0.32],
                  [0.44, 0.34],
                  [0.5, 0.38],
                  [0.48, 0.445],
                  [0.38, 0.465],
                  [0.08, 0.44],
                ]),
                1,
              ),
              p,
              q,
              hex,
              CLOTH,
              0.022,
            );
            S.soft(
              smooth(
                pr([
                  [0.0, 0.4],
                  [0.14, 0.42],
                  [0.13, 0.6],
                  [0.1, 0.86],
                  [0.01, 0.86],
                ]),
                1,
              ),
              p,
              q,
              hex,
              CLOTH,
              0.022,
            );
            S.soft(
              smooth(
                pr([
                  [-0.005, 0.86],
                  [0.1, 0.86],
                  [0.095, 1.0],
                  [0.07, 1.1],
                  [0.02, 1.12],
                  [-0.005, 1.08],
                ]),
                1,
              ),
              p,
              q,
              cap,
              CLOTH,
              0.025,
              0.05,
            );
          }
          const [p, q] = y_(o - 0.04, o - 0.92),
            e = s * (o - 0.955);
          S.box(
            Math.min(x + d * 0.14, x + d * 0.4),
            Math.max(x + d * 0.14, x + d * 0.4),
            ...y_(o - 0.3, o - 0.7),
            F,
            F + 0.33,
            '#c9ced0',
            GLOSS,
          );
          S.box(
            Math.min(x - d * 0.012, x + d * 0.002),
            Math.max(x - d * 0.012, x + d * 0.002),
            p,
            q,
            F + 0.36,
            F + 1.06,
            '#d9dddd',
            GLOSS,
          );
          S.bar(
            [
              [x + d * 0.42, e, F + 0.36],
              [x + d * 0.44, e, F + 0.6],
              [x + d * 0.3, e, F + 0.66],
              [x + d * 0.1, e, F + 0.7],
            ],
            0.014,
            steel,
          );
          S.bar(
            [
              [x + d * 0.03, e - s * -0.02, F + 1.08],
              [x + d * 0.03, e - s * -0.02, F + 1.18],
              [x + d * 0.03, e + s * 0.18, F + 1.18],
              [x + d * 0.03, e + s * 0.18, F + 1.08],
            ],
            0.014,
            '#8b9aa8',
          );
        };
        if (look.cross === 'doors' && l > 3.4) {
          const D = 0.66;
          if (g) {
            pair(x0 + 0.56, -1, near);
            pair(x0 + 0.6, 1, false);
            x0 += 0.6 + D;
          }
          if (g < gaps.length - 1) {
            pair(x1 - 0.56, 1, near);
            pair(x1 - 0.6, -1, false);
            x1 -= 0.6 + D;
          }
        } else if (look.cross && end && l > 1.9) {
          const n = Math.max(1, Math.floor((x1 - x0 + 0.2) / 1.62));
          for (let i = 0; i < n; i++) {
            const m_ = x0 + ((i + 0.5) * (x1 - x0)) / n;
            pair(m_ - 0.76, 1, false);
            pair(m_ + 0.76, -1, false);
          }
          return;
        }
        if (x1 - x0 < 0.8) return;
        const n = Math.max(2, Math.round((x1 - x0) / 0.47)),
          w = (x1 - x0) / n,
          y = (v: number) => s * v;
        // seats along the wall, each with its own hollow
        for (let i = 0; i < n; i++) {
          const p = x0 + i * w,
            kept =
              !!look.seat2 &&
              look.seat2 !== look.seat &&
              look.cross !== 'doors' &&
              ((i < 2 && g > 0) || (i > n - 3 && g < gaps.length - 1)) &&
              g % 2 === 1,
            hex = kept ? look.seat2! : look.seat,
            cap = kept ? look.cap2 : look.cap,
            put = (pr: V2[], kind = CLOTH, hex_ = hex) => {
              const c = pr.length,
                N = pr.map((q, j) => {
                  const e = pr[(j + c - 1) % c],
                    f = pr[(j + 1) % c],
                    u = f[1] - e[1],
                    v = e[0] - f[0],
                    ll = Math.hypot(u, v) || 1;
                  return [u / ll, v / ll];
                });
              for (let j = 0; j < c; j++) {
                const e = (j + 1) % c,
                  q = (x: number, t: number, k_: number): V3 => [
                    x,
                    y(pr[t][0] - N[t][0] * k_),
                    pr[t][1] - N[t][1] * k_,
                  ],
                  nn = (t: number, u: number): V3 => [u, s * N[t][0], N[t][1]],
                  R = 0.022;
                for (const [xa, xb, ka, kb, ua, ub] of [
                  [p + 0.004, p + R, R * 0.8, 0, -0.8, 0],
                  [p + R, p + w - R, 0, 0, 0, 0],
                  [p + w - R, p + w - 0.004, 0, R * 0.8, 0, 0.8],
                ]) {
                  const f = [q(xa, j, ka), q(xb, j, kb), q(xb, e, kb), q(xa, e, ka)],
                    m_ = [nn(j, ua), nn(j, ub), nn(e, ub), nn(e, ua)];
                  S.face(s > 0 ? f.reverse() : f, hex_, kind, s > 0 ? m_.reverse() : m_);
                }
              }
            };
          put([
            [o - 0.03, F + 0.33],
            [o - 0.45, F + 0.35],
            [o - 0.49, F + 0.39],
            [o - 0.47, F + 0.44],
            [o - 0.3, F + 0.455],
            [o - 0.05, F + 0.44],
          ]);
          put([
            [o - 0.1, F + 0.42],
            [o - 0.13, F + 0.5],
            [o - 0.11, F + 0.7],
            [o - 0.075, F + 0.86],
            [o - 0.04, F + 0.885],
            [o - 0.01, F + 0.86],
            [o - 0.01, F + 0.42],
          ]);
          if (cap)
            put(
              [
                [o - 0.105, F + 0.76],
                [o - 0.112, F + 0.8],
                [o - 0.09, F + 0.95],
                [o - 0.05, F + 0.985],
                [o - 0.012, F + 0.96],
                [o - 0.012, F + 0.76],
              ],
              CLOTH,
              cap,
            );
        }
        S.box(
          x0 + 0.01,
          x1 - 0.01,
          Math.min(y(o - 0.05), y(o - 0.012)),
          Math.max(y(o - 0.05), y(o - 0.012)),
          F + 0.42,
          F + 0.86,
          shade(look.seat, 0.6),
          CLOTH,
        );
        S.box(
          x0 + 0.02,
          x1 - 0.02,
          Math.min(y(o - 0.42), y(o - 0.02)),
          Math.max(y(o - 0.42), y(o - 0.02)),
          F + 0.1,
          F + 0.33,
          '#8b9396',
          METAL,
        );
        if (look.cross === 'doors')
          for (const [x, d] of [
            [a + 0.09, g > 0],
            [b - 0.09, g < gaps.length - 1],
          ] as const) {
            if (d) {
              S.box(x - 0.05, x + 0.05, ...y_(o + 0.06, o - 0.12), F + 0.35, Math.min(top, F + 1.9), '#e4e8e8', GLOSS);
              S.box(x - 0.045, x + 0.045, ...y_(o - 0.12, o - 0.5), F + 0.42, F + 0.86, '#dfe4e5', GLOSS);
              S.box(x - 0.055, x + 0.055, ...y_(o - 0.1, o - 0.52), F + 0.86, F + 0.92, '#9fb0bf', GLOSS);
              S.bar(
                [
                  [x, y(o - 0.5), F],
                  [x, y(o - 0.5), F + 1.5],
                  [x, y(o - 0.44), F + 1.75],
                  [x, y(o - 0.42), C - 0.05],
                ],
                0.017,
                steel,
              );
            }
          }
        else
          for (const [x, d] of [
            [x0 - 0.03, g > 0],
            [x1 + 0.03, g < gaps.length - 1],
          ] as const)
            if (d) {
              // a screen beside the door, and a pole up to the ceiling
              S.box(
                x - 0.012,
                x + 0.012,
                Math.min(y(o - 0.5), y(o)),
                Math.max(y(o - 0.5), y(o)),
                F + 0.3,
                F + 1.28,
                '#dfe4e4',
                GLOSS,
              );
              S.bar(
                [
                  [x, y(o - 0.52), F],
                  [x, y(o - 0.52), F + 1.3],
                  [x, y(o - 0.5), F + 1.5],
                  [x, y(o - 0.42), F + 1.75],
                  [x, y(o - 0.4), C - 0.05],
                ],
                0.017,
                steel,
              );
            }
        const R = o - 0.42,
          zr = F + 1.86;
        S.bar(
          [
            [a + 0.05, y(R), zr],
            [b - 0.05, y(R), zr],
          ],
          0.016,
          steel,
        );
        for (let x = a + 0.35; x < b - 0.2; x += 0.42) {
          S.box(
            x - 0.014,
            x + 0.014,
            Math.min(y(R) - 0.006, y(R) + 0.006),
            Math.max(y(R) - 0.006, y(R) + 0.006),
            zr - 0.2,
            zr,
            '#d9dad4',
            CLOTH,
          );
          S.bar(
            [
              [x, y(R), zr - 0.2],
              [x - 0.06, y(R), zr - 0.3],
              [x + 0.06, y(R), zr - 0.3],
              [x, y(R), zr - 0.2],
            ],
            0.011,
            look.strap ?? '#e8e6da',
            GLOSS,
            6,
          );
        }
      });
      for (const w of ways) {
        // doorways: a leaf or two that slide into the wall, a sill, and a box over them
        if (w.x - w.w / 2 > to || w.x + w.w / 2 < from) continue;
        const a = w.x - w.w / 2,
          b = w.x + w.w / 2,
          z1 = Math.min(w.z1, top - 0.04),
          n = w.two ? 2 : 1,
          lw = (b - a) / n,
          own = all.filter((g) => Math.abs(g.x - w.x) < w.w / 2);
        wall(s, a, b, z1, top, look.wall);
        for (const x of [a, b])
          for (const [p, q] of [
            [F, F + 0.9],
            [F + 0.9, z1],
          ] as V2[]) {
            const f: V3[] = [
              [x, s * Y(p), p],
              [x, s * (Y(p) + 0.075), p],
              [x, s * (Y(q) + 0.075), q],
              [x, s * Y(q), q],
            ];
            S.face((x === a) === s > 0 ? f : f.reverse(), '#b3babc', METAL);
          }
        for (let i = 0; i < n; i++) {
          const p = a + i * lw,
            q = p + lw,
            go = (n === 2 ? (i ? 1 : -1) : 1) * lw * 0.96,
            g = own.find((x) => x.x > p && x.x < q),
            O = 0.035,
            put = (x: number, z: number, o = O): V3 => [x, s * (Y(z) + o), z],
            quad = (x0: number, x1: number, u: number, v: number, hex: string, kind: number, o = O) => {
              if (x1 - x0 < 0.004 || v - u < 0.004) return;
              const f = [put(x0, u, o), put(x1, u, o), put(x1, v, o), put(x0, v, o)];
              S.face(s > 0 ? f : f.reverse(), hex, kind, undefined, go);
            };
          const gx0 = g ? g.x - g.w / 2 : p + lw * 0.25,
            gx1 = g ? g.x + g.w / 2 : q - lw * 0.25,
            gz0 = g?.z0 ?? F + 0.85,
            gz1 = Math.min(g?.z1 ?? F + 1.7, z1 - 0.12),
            leaf = '#b9bfc1';
          quad(p, gx0, F, z1, leaf, METAL);
          quad(gx1, q, F, z1, leaf, METAL);
          quad(gx0, gx1, F, gz0, leaf, METAL);
          quad(gx0, gx1, gz1, z1, leaf, METAL);
          quad(gx0 - 0.02, gx1 + 0.02, gz0 - 0.02, gz0, '#33393c', GLOSS, O - 0.004);
          quad(gx0 - 0.02, gx1 + 0.02, gz1, gz1 + 0.02, '#33393c', GLOSS, O - 0.004);
          quad(gx0 - 0.02, gx0, gz0, gz1, '#33393c', GLOSS, O - 0.004);
          quad(gx1, gx1 + 0.02, gz0, gz1, '#33393c', GLOSS, O - 0.004);
          quad(p, q, F + 0.72, F + 0.75, '#e7b93a', GLOSS, O - 0.003);
          if (n === 2) quad(i ? p : q - 0.014, i ? p + 0.014 : q, F, z1, '#2a2f32', 0, O - 0.003);
          {
            const f = [
              put(gx0, gz0, O + 0.01),
              put(gx1, gz0, O + 0.01),
              put(gx1, gz1, O + 0.01),
              put(gx0, gz1, O + 0.01),
            ];
            G.face(s > 0 ? f : f.reverse(), '#ffffff', 0, undefined, go);
          }
          panes.push({ x0: gx0, x1: gx1, z0: gz0, z1: gz1, side: s });
        }
        {
          const y = Y(F),
            c = '#d9a92f',
            f: V3[] = [
              [a, s * (y - 0.32), F + 0.004],
              [b, s * (y - 0.32), F + 0.004],
              [b, s * (y - 0.03), F + 0.004],
              [a, s * (y - 0.03), F + 0.004],
            ];
          S.face(s > 0 ? f : f.reverse(), c, FLOOR);
        }
        {
          const y1 = Y(z1) - 0.005,
            y2 = y1 - 0.15,
            zb = z1 - 0.02,
            zt = Math.min(C - 0.1, z1 + 0.27),
            f = (p: V3[], hex: string) => S.face(s > 0 ? p : p.reverse(), hex, GLOSS),
            A = a - 0.12,
            B = b + 0.12;
          f(
            [
              [A, s * y2, zb + 0.03],
              [B, s * y2, zb + 0.03],
              [B, s * (y2 - 0.05), zt],
              [A, s * (y2 - 0.05), zt],
            ],
            look.head,
          );
          f(
            [
              [A, s * y1, zb],
              [B, s * y1, zb],
              [B, s * y2, zb + 0.03],
              [A, s * y2, zb + 0.03],
            ],
            shade(look.head, 0.8),
          );
          f(
            [
              [A, s * (y2 - 0.05), zt],
              [B, s * (y2 - 0.05), zt],
              [B, s * y1, zt + 0.02],
              [A, s * y1, zt + 0.02],
            ],
            shade(look.head, 1.1),
          );
          for (const x of [A, B])
            (S.face(
              [
                [x, s * y1, zb],
                [x, s * y2, zb + 0.03],
                [x, s * (y2 - 0.05), zt],
                [x, s * y1, zt + 0.02],
              ],
              look.head,
              GLOSS,
            ),
              S.face(
                [
                  [x, s * y1, zt + 0.02],
                  [x, s * (y2 - 0.05), zt],
                  [x, s * y2, zb + 0.03],
                  [x, s * y1, zb],
                ],
                look.head,
                GLOSS,
              ));
          if (look.show === 'door') {
            const h = zt - zb - 0.03,
              H = Math.min(h - 0.06, (w.w - 0.1) / shape),
              t = Math.hypot(h, 0.05);
            screens.push({
              at: [w.x, s * (y2 - 0.025 - 0.006), (zb + 0.03 + zt) / 2],
              face: [0, (-s * h) / t, -0.05 / t],
              w: H * shape,
              h: H,
            });
          }
        }
      }
    });
    for (const w of ways)
      if (w.x > from && w.x < to)
        S.bar(
          [
            [w.x, 0, F],
            [w.x, 0, C],
          ],
          0.019,
          steel,
        );
    // standing before a window between two doors
    const mid = (from + to) / 2,
      g = wins
        .filter((x) => x.w > 0.6)
        .sort((a, b) => Math.abs(a.x - mid) / 4 - a.w - (Math.abs(b.x - mid) / 4 - b.w))[0] ?? { x: mid };
    eye = (s) => [g.x - 0.22, s * (Y(sill) - 0.78), F + 1.47];
  }
  return {
    solid: S,
    glass: G,
    look,
    eye,
    aim,
    screens,
    panes,
    size: { wide: Y((sill + lintel) / 2), floor: F, ceil: C, lamp, from, to },
  };
}
