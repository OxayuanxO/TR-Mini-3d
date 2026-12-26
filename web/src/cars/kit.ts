// A small workshop for building railway vehicles in code: lofted bodies, liveries cut exactly into the curved shell, and bolted-on parts.
// Every car lies along +X (its front), Y to the left, Z up, centred on the origin and standing on z = 0 (rail top). Units are metres.
import { glyphs } from './glyphs.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];
/** Colour (linear), how much sky it mirrors (0 to 1), and how much it shines by itself: up to 1 = lit at night, above 1 = always on. */
export interface Paint {
  r: number;
  g: number;
  b: number;
  shine: number;
  glow: number;
  /** Lamps: 1 = white at the front of a train, 2 = red at its tail, 3 = white in front and red at the tail; 4 to 6 = the same on the rear end of a car. */ lamp?: number;
}
/** A flat convex face. Faces of the shell can be cut by liveries; the others are parts. */
interface Face {
  p: V3[];
  n: V3[];
  m: Paint;
  uv?: V2[];
  shell?: boolean;
  /** Centre to triangulate from, when neighbours added corners to the edges. */ fan?: Spot;
  /** Part of a door that opens. */ leaf?: Leaf;
}
/** A door leaf: on which side of the car, how it opens, which way it goes along the car (or which way it points from its hinge), and how far (or where the hinge is). */
export interface Leaf {
  side: 1 | -1;
  how: 'plug' | 'pocket' | 'swing';
  dir: 1 | -1;
  far: number;
}
/** A doorway on both sides of the body. */
export interface Way {
  x: number;
  w: number;
  z0: number;
  z1: number;
  two: boolean;
  how: Leaf['how'];
}
/** Left side, right side, both sides, front, back, top. Sides are drawn in (x, z), ends in (y, z), the top in (x, y). W wraps a side drawing around the nose, U is the underside. */
export type View = 'L' | 'R' | 'S' | 'F' | 'B' | 'T' | 'W' | 'U';
type When = (c: V3, n: V3) => boolean;
interface Spot {
  p: V3;
  n: V3;
}

/** Plain arrays, so a worker can build a car and hand it over. */
export interface Raw {
  position: Float32Array;
  normal: Int8Array;
  color: Uint16Array;
  fx: Uint8Array;
  uv: Uint16Array;
  index: Uint16Array | Uint32Array;
}
const memo = new Map<string, Paint>(),
  linear = (hex: string, i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
export function tint(hex: string, shine = 0.16, glow = 0): Paint {
  const key = `${hex}/${shine}/${glow}`;
  let p = memo.get(key);
  if (!p) {
    p = { r: linear(hex, 1), g: linear(hex, 3), b: linear(hex, 5), shine, glow };
    memo.set(key, p);
  }
  return p;
}
export const mix = (a: Paint, b: Paint, t: number): Paint => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
  shine: a.shine + (b.shine - a.shine) * t,
  glow: a.glow + (b.glow - a.glow) * t,
});
export const M = {
  glass: tint('#141d22', 0.85, 0.75),
  cab: tint('#11191e', 0.9, 0.12),
  black: tint('#15191b', 0.35),
  rubber: tint('#1d2123', 0.04),
  steel: tint('#b9bfc2', 0.5),
  bright: tint('#d6dadc', 0.6),
  under: tint('#4b5256', 0.1),
  dark: tint('#2c3134', 0.08),
  grey: tint('#8a9296', 0.14),
  pale: tint('#c9cecf', 0.18),
  white: tint('#f4f6f5', 0.2),
  iron: tint('#5a5450', 0.12),
  copper: tint('#8c4f2e', 0.2),
  clay: tint('#8a3b22', 0.2),
  lamp: { ...tint('#fff6dc', 0.5, 2), lamp: 1 },
  tail: { ...tint('#e0202a', 0.4, 1.7), lamp: 2 },
  both: { ...tint('#fff4d8', 0.5, 2), lamp: 3 },
  red: tint('#c8202c', 0.25),
  yellow: tint('#f2c21a', 0.2),
  brass: tint('#c9a24a', 0.6),
  led: tint('#ff9a2e', 0.1, 1.6),
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a: V3): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const lerp3 = (a: V3, b: V3, t: number): V3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
  lerp2 = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Cross-section of a body: half width, sill, shoulder (where the side ends), roof top, roundness of the roof (2 = round, 5 = boxy), and the half width and height where the side starts to tuck in. */
export interface Sec {
  w: number;
  z0: number;
  zs: number;
  zt: number;
  n?: number;
  ws?: number;
  zb?: number;
  /** Corners of an angular roof, from the shoulder towards the middle. */ ch?: V2[];
}
/** Right to left half outline from sill to roof centre. `cuts` are extra heights on the side, as fractions between tuck and shoulder. */
export function outline(s: Sec, cuts: number[], seg: number): V2[] {
  const n = s.n ?? 3.2,
    zb = s.zb ?? s.z0,
    out: V2[] = [];
  if (zb > s.z0 + 0.01) {
    const k = Math.max(1, Math.round(seg / 2));
    for (let i = 0; i < k; i++) {
      const t = ((i / k) * Math.PI) / 2;
      out.push([(s.ws ?? s.w) + (s.w - (s.ws ?? s.w)) * Math.sin(t), zb - (zb - s.z0) * Math.cos(t)]);
    }
  }
  out.push([zb > s.z0 + 0.01 ? s.w : (s.ws ?? s.w), zb]);
  for (const c of cuts) out.push([s.w, zb + (s.zs - zb) * c]);
  if (s.ch) {
    const p: V2[] = [[s.w, s.zs], ...s.ch, [0, s.zt]];
    for (let i = 0; i + 1 < p.length; i++) {
      const k = seg > 4 ? 2 : 1;
      for (let j = 0; j < k; j++) out.push(lerp2(p[i], p[i + 1], j / k));
    }
    out.push([0, s.zt]);
    return out;
  }
  for (let i = 0; i <= seg; i++) {
    const t = ((i / seg) * Math.PI) / 2;
    out.push([i === seg ? 0 : s.w * Math.cos(t) ** (2 / n), s.zs + (s.zt - s.zs) * Math.sin(t) ** (2 / n)]);
  }
  return out;
}
/** Smooth curve through [distance, ...values] rows (monotone cubic, so it never overshoots). */
export function curve(rows: number[][], d: number): number[] {
  const n = rows.length;
  if (d <= rows[0][0]) return rows[0].slice(1);
  if (d >= rows[n - 1][0]) return rows[n - 1].slice(1);
  let i = 0;
  while (rows[i + 1][0] < d) i++;
  const h = rows[i + 1][0] - rows[i][0],
    t = (d - rows[i][0]) / h,
    out: number[] = [];
  const slope = (k: number, c: number) => (rows[k + 1][c] - rows[k][c]) / (rows[k + 1][0] - rows[k][0]);
  const tan = (k: number, c: number) => {
    if (k === 0) return slope(0, c);
    if (k === n - 1) return slope(n - 2, c);
    const a = slope(k - 1, c),
      b = slope(k, c);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  for (let c = 1; c < rows[0].length; c++) {
    const a = rows[i][c],
      b = rows[i + 1][c],
      ma = tan(i, c) * h,
      mb = tan(i + 1, c) * h,
      t2 = t * t,
      t3 = t2 * t;
    out.push((2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb);
  }
  return out;
}
/** Rectangle with rounded corners as a convex polygon. */
export function round(u0: number, u1: number, v0: number, v1: number, r: number, seg = 3): V2[] {
  const q = Math.min(r, Math.abs(u1 - u0) / 2 - 1e-3, Math.abs(v1 - v0) / 2 - 1e-3);
  if (q < 0.004 || seg < 1)
    return [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
  const out: V2[] = [];
  for (const [cu, cv, a0] of [
    [u1 - q, v0 + q, -90],
    [u1 - q, v1 - q, 0],
    [u0 + q, v1 - q, 90],
    [u0 + q, v0 + q, 180],
  ])
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + (i / seg) * 90) * Math.PI) / 180;
      out.push([cu + q * Math.cos(a), cv + q * Math.sin(a)]);
    }
  return out;
}
export const oval = (u: number, v: number, a: number, b: number, seg = 14): V2[] =>
  Array.from(
    { length: seg },
    (_, i) => [u + a * Math.cos((i / seg) * 2 * Math.PI), v + b * Math.sin((i / seg) * 2 * Math.PI)] as V2,
  );

/** Rounds the corners of a convex outline: r metres at each corner (one value, or one per corner). */
export function ease(p: V2[], r: number | number[], seg = 4): V2[] {
  const out: V2[] = [],
    n = p.length;
  p.forEach((c, i) => {
    const a = p[(i + n - 1) % n],
      b = p[(i + 1) % n],
      la = Math.hypot(a[0] - c[0], a[1] - c[1]),
      lb = Math.hypot(b[0] - c[0], b[1] - c[1]),
      q = typeof r === 'number' ? r : r[i];
    if (q < 0.003) {
      out.push(c);
      return;
    }
    const A = lerp2(c, a, Math.min(0.48, q / la)),
      B = lerp2(c, b, Math.min(0.48, q / lb));
    for (let j = 0; j <= seg; j++) {
      const t = j / seg;
      out.push(lerp2(lerp2(A, c, t), lerp2(c, B, t), t));
    }
  });
  return out;
}
/** Smooth line through points of any dimension (Catmull-Rom). */
export function flow<T extends number[]>(p: T[], n = 5): T[] {
  const out: number[][] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[i + 1],
      d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        b.map(
          (_, k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3),
        ),
      );
    }
  }
  out.push([...p[p.length - 1]]);
  return out as T[];
}

const normal = (p: V3[]): V3 => {
  const s: V3 = [0, 0, 0];
  for (let i = 1; i + 1 < p.length; i++) {
    const c = cross(sub(p[i], p[0]), sub(p[i + 1], p[0]));
    s[0] += c[0];
    s[1] += c[1];
    s[2] += c[2];
  }
  return s;
};
const middle = (p: V3[]): V3 => {
  const s: V3 = [0, 0, 0];
  for (const q of p) {
    s[0] += q[0] / p.length;
    s[1] += q[1] / p.length;
    s[2] += q[2] / p.length;
  }
  return s;
};

export class Kit {
  tris: Face[] = [];
  /** Doorways passengers use. Their leaves are cut out of the finished shell, with whatever livery runs across them. */
  ways: Way[] = [];
  /** Windows in both sides, those in doors too: the inside seen from a seat has its windows in the same places, see ride/room.ts. */
  glass: { x: number; w: number; z0: number; z1: number; r: number }[] = [];
  /** What the inside of a door looks like. */
  lining: Paint = tint('#aeb5b6', 0.2, 1.2);
  /** Cross-section of the last body built. */
  sec: Sec | null = null;
  readonly lod: 0 | 1 | 2;
  constructor(lod: 0 | 1 | 2) {
    this.lod = lod;
  }
  get fine() {
    return this.lod === 0;
  }

  // ---- shell -------------------------------------------------------------------------------------------------------
  private face(p: V3[], m: Paint, out: V3, list: Face[]) {
    const g = normal(p);
    if (Math.hypot(...g) < 1e-8) return;
    let n = unit(g);
    if (dot(n, out) < 0) {
      p = [...p].reverse();
      n = [-n[0], -n[1], -n[2]];
    }
    list.push({ p, n: p.map(() => n), m, shell: true });
  }
  /** Averages the normals of faces that meet at less than `deg`, so curved bodies look curved and edges stay sharp. */
  private smooth(list: Face[], deg: number) {
    const at = new Map<string, V3[]>(),
      key = (p: V3) => `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`,
      lim = Math.cos((deg * Math.PI) / 180);
    for (const t of list) {
      const w = Math.sqrt(Math.hypot(...normal(t.p)));
      for (const p of t.p) {
        const k = key(p),
          v: V3 = [t.n[0][0] * w, t.n[0][1] * w, t.n[0][2] * w];
        (at.get(k) ?? at.set(k, []).get(k)!).push(v);
      }
    }
    for (const t of list) {
      const f = t.n[0];
      t.n = t.p.map((p) => {
        const s: V3 = [0, 0, 0];
        for (const v of at.get(key(p))!)
          if (dot(unit(v), f) > lim) {
            s[0] += v[0];
            s[1] += v[1];
            s[2] += v[2];
          }
        return unit(s);
      });
    }
  }
  /**
   * A closed vehicle body. Between `back` and `front` the section is constant; `face`/`rear` bend the ends (x offset for every y, z),
   * `nose` replaces the front by a streamlined one: rows of [distance from the tip, half width, sill, shoulder, roof top, roundness, width at the sill, height of the tuck].
   */
  body(o: {
    back: number;
    front: number;
    sec: Sec;
    cuts?: number[];
    m: Paint;
    roof?: Paint;
    floor?: Paint;
    end?: Paint;
    face?: (y: number, z: number) => number;
    rear?: (y: number, z: number) => number;
    nose?: number[][];
    chin?: number;
    crease?: number;
  }) {
    this.sec = o.sec;
    const seg = [7, 4, 2][this.lod],
      cols = [10, 6, 3][this.lod],
      list: Face[] = [],
      floor = o.floor ?? M.dark,
      roof = o.roof ?? o.m,
      cuts = this.lod === 2 ? [0.45] : (o.cuts ?? [0.3, 0.55, 0.8]),
      end = o.end ?? M.dark;
    const base = outline(o.sec, cuts, seg),
      full = (h: V2[], x: (y: number, z: number) => number): V3[] => [
        ...h.map(([y, z]): V3 => [x(-y, z), -y, z]),
        ...h
          .slice(0, -1)
          .reverse()
          .map(([y, z]): V3 => [x(y, z), y, z]),
      ];
    const rings: V3[][] = [full(base, (y, z) => o.back - (o.rear?.(y, z) ?? 0))];
    let tip = base,
      tipX = (y: number, z: number) => o.front + (o.face?.(y, z) ?? 0);
    if (o.nose) {
      // rings at every row, plus a few in between, from the back of the nose to the tip
      const keys = o.nose.map((r) => r[0]),
        per = [3, 1, 0][this.lod],
        ds = [
          ...keys.slice(0, -1).flatMap((d, i) => {
            const gap = keys[i + 1] - d,
              n = gap < 0.12 ? 0 : Math.min(per, Math.ceil(gap / 0.25) - 1);
            return Array.from({ length: n + 1 }, (_, j) => d + (gap * j) / (n + 1));
          }),
          keys.at(-1)!,
        ]
          .reverse()
          .filter((d, i, all) => this.lod < 2 || i % 2 === 0 || i === all.length - 1),
        zb0 = o.sec.zb ?? o.sec.z0,
        tuck = (zb0 - o.sec.z0) / (o.sec.zs - o.sec.z0);
      ds.forEach((d, i) => {
        const [w, z0, zs, zt, n, ws, zb] = curve(o.nose!, d),
          h = outline(
            {
              w,
              z0,
              zs,
              zt,
              n,
              ws: ws ?? (w * (o.sec.ws ?? o.sec.w)) / o.sec.w,
              zb: zb ?? (tuck > 0.01 ? z0 + (zs - z0) * tuck : undefined),
            },
            cuts,
            seg,
          ),
          x = o.front - d;
        if (i < ds.length - 1) rings.push(full(h, () => x));
        else {
          tip = h;
          tipX = (y, z) => o.front + (o.face?.(y, z) ?? 0);
          rings.push(full(h, tipX));
        }
      });
    } else rings.push(full(base, tipX));
    for (let i = 0; i + 1 < rings.length; i++) {
      const A = rings[i],
        B = rings[i + 1],
        n = A.length,
        c: V3 = [0, 0, 0];
      for (const p of [...A, ...B]) {
        c[0] += p[0] / (2 * n);
        c[2] += p[2] / (2 * n);
      }
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n,
          mid: V3 = [
            0,
            (A[j][1] + A[k][1] + B[j][1] + B[k][1]) / 4,
            (A[j][2] + A[k][2] + B[j][2] + B[k][2]) / 4 - c[2],
          ],
          under = j === n - 1,
          out: V3 = under ? [0, 0, -1] : mid,
          m = under && Math.min(A[j][0], B[j][0]) < o.front - (o.chin ?? 0) - 1e-3 ? floor : o.m;
        if (i === 0) this.face([A[j], B[j], B[k], A[k]], m, out, list);
        else {
          this.face([A[j], B[j], B[k]], m, out, list);
          this.face([A[j], B[k], A[k]], m, out, list);
        }
      }
    }
    const cap = (h: V2[], x: (y: number, z: number) => number, dir: number, m: Paint, flat: boolean) => {
      if (flat) {
        this.face(full(h, x), m, [dir, 0, 0], list);
        return;
      }
      const grid = h.map(([w, z]) =>
        Array.from({ length: 2 * cols + 1 }, (_, i): V3 => {
          const s = Math.sin((((i - cols) / cols) * Math.PI) / 2),
            y = s * w;
          return [x(y, z), y, z];
        }),
      );
      for (let r = 0; r + 1 < grid.length; r++)
        for (let i = 0; i < 2 * cols; i++) {
          const a = grid[r][i],
            b = grid[r][i + 1],
            c = grid[r + 1][i + 1],
            d = grid[r + 1][i];
          this.face([a, b, c], m, [dir, 0, 0.01], list);
          this.face([a, c, d], m, [dir, 0, 0.01], list);
        }
    };
    cap(tip, tipX, 1, o.face || o.nose ? o.m : end, !o.face);
    cap(base, (y, z) => o.back - (o.rear?.(y, z) ?? 0), -1, o.rear ? o.m : end, !o.rear);
    this.smooth(list, o.crease ?? 38);
    if (roof !== o.m) for (const t of list) if (t.m === o.m && t.p.every((p) => p[2] > o.sec.zs - 0.02)) t.m = roof;
    this.tris.push(...list);
  }
  private static sees(v: View, n: V3) {
    return v === 'L'
      ? n[1] > 0.12
      : v === 'R'
        ? n[1] < -0.12
        : v === 'S'
          ? Math.abs(n[1]) > 0.12
          : v === 'F'
            ? n[0] > 0.14
            : v === 'B'
              ? n[0] < -0.14
              : v === 'W'
                ? n[2] > -0.6
                : v === 'U'
                  ? n[2] < -0.55
                  : n[2] > 0.25;
  }
  /** Paints a convex patch onto the shell. The shell is cut along the patch, so nothing floats and nothing flickers. `when` limits it to parts of the shell. */
  paint(v: View, poly: V2[], m: Paint | Leaf, when?: When) {
    const iu = v === 'F' || v === 'B' ? 1 : 0,
      iv = v === 'T' || v === 'U' ? 1 : 2;
    let area = 0,
      u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      area += p[0] * q[1] - q[0] * p[1];
      u0 = Math.min(u0, p[0]);
      u1 = Math.max(u1, p[0]);
      v0 = Math.min(v0, p[1]);
      v1 = Math.max(v1, p[1]);
    });
    const pts = area < 0 ? [...poly].reverse() : poly,
      edges = pts
        .map((p, i) => [p, pts[(i + 1) % pts.length]] as const)
        .filter(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-5)
        .sort(
          (a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]),
        ),
      next: Face[] = [];
    for (const t of this.tris) {
      let lo = Infinity,
        hi = -Infinity,
        bo = Infinity,
        to = -Infinity;
      if (t.shell)
        for (const p of t.p) {
          lo = Math.min(lo, p[iu]);
          hi = Math.max(hi, p[iu]);
          bo = Math.min(bo, p[iv]);
          to = Math.max(to, p[iv]);
        }
      if (!t.shell || hi <= u0 + 1e-6 || lo >= u1 - 1e-6 || to <= v0 + 1e-6 || bo >= v1 - 1e-6) {
        next.push(t);
        continue;
      }
      const g = unit(normal(t.p));
      if (!Kit.sees(v, g) || (when && !when(middle(t.p), g))) {
        next.push(t);
        continue;
      }
      let inside: Spot[] = t.p.map((p, i) => ({ p, n: t.n[i] }));
      const cut: Face[] = [];
      for (const [a, b] of edges) {
        const ex = b[0] - a[0],
          ey = b[1] - a[1],
          l = Math.hypot(ex, ey),
          side = inside.map(({ p }) => {
            const d = (ex * (p[iv] - a[1]) - ey * (p[iu] - a[0])) / l;
            return Math.abs(d) < 1e-5 ? 0 : d;
          }),
          keep: Spot[] = [],
          drop: Spot[] = [];
        inside.forEach((q, i) => {
          const j = (i + 1) % inside.length,
            s = side[i],
            e = side[j];
          if (s >= 0) keep.push(q);
          if (s <= 0) drop.push(q);
          if (s * e < 0) {
            const k = s / (s - e),
              x = { p: lerp3(q.p, inside[j].p, k), n: unit(lerp3(q.n, inside[j].n, k)) };
            keep.push(x);
            drop.push(x);
          }
        });
        if (side.some((d) => d < 0)) Kit.piece(drop, t.m, cut);
        inside = side.some((d) => d > 0) ? keep : [];
        if (inside.length < 3) break;
      }
      if (inside.length < 3) {
        next.push(t);
        continue;
      }
      next.push(...cut);
      if ('how' in m) {
        const from = next.length;
        Kit.piece(inside, t.m, next);
        for (let i = from; i < next.length; i++) next[i].leaf = m;
      } else Kit.piece(inside, m, next);
    }
    this.tris = next;
  }
  private static piece(q: Spot[], m: Paint, to: Face[]) {
    if (q.length > 2 && Math.hypot(...normal(q.map((x) => x.p))) > 1e-8)
      to.push({ p: q.map((x) => x.p), n: q.map((x) => x.n), m, shell: true });
  }
  /** Rounded rectangle on the shell. */
  rect(v: View, u0: number, u1: number, v0: number, v1: number, m: Paint, r = 0, when?: When) {
    this.paint(v, round(u0, u1, v0, v1, r, this.fine ? 3 : r > 0.15 && this.lod === 1 ? 1 : 0), m, when);
  }
  /** Band between two curves with the same number of points (a stripe that bends). */
  band(v: View, low: V2[], high: V2[], m: Paint, when?: When) {
    for (let i = 0; i + 1 < low.length; i++)
      this.paint(
        v,
        [low[i], low[i + 1], high[i + 1], high[i]].filter(
          (p, k, all) => Math.hypot(p[0] - all[(k + 1) % 4][0], p[1] - all[(k + 1) % 4][1]) > 1e-4,
        ),
        m,
        when,
      );
  }
  /** Line of even width along points. */
  stroke(v: View, pts: V2[], w: number, m: Paint, when?: When) {
    const n = pts.map((p, i): V2 => {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [((-(b[1] - a[1]) / l) * w) / 2, (((b[0] - a[0]) / l) * w) / 2];
    });
    this.band(
      v,
      pts.map((p, i) => [p[0] - n[i][0], p[1] - n[i][1]]),
      pts.map((p, i) => [p[0] + n[i][0], p[1] + n[i][1]]),
      m,
      when,
    );
  }
  /** Brush stroke: rows of [u, v, width], smoothed. */
  brush(v: View, rows: [number, number, number][], m: Paint, n = 5, when?: When) {
    const q = flow(rows, this.fine ? n : 2),
      e = q.map((p, i): V2 => {
        const a = q[Math.max(0, i - 1)],
          b = q[Math.min(q.length - 1, i + 1)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          w = Math.max(0.004, p[2]) / 2;
        return [(-(b[1] - a[1]) / l) * w, ((b[0] - a[0]) / l) * w];
      });
    for (let i = 0; i + 1 < q.length; i++) {
      const p: V2[] = [
        [q[i][0] - e[i][0], q[i][1] - e[i][1]],
        [q[i + 1][0] - e[i + 1][0], q[i + 1][1] - e[i + 1][1]],
        [q[i + 1][0] + e[i + 1][0], q[i + 1][1] + e[i + 1][1]],
        [q[i][0] + e[i][0], q[i][1] + e[i][1]],
      ];
      this.paint(v, p, m, when);
    }
  }
  /** Repaints every shell face for which `test` holds (centre, normal). */
  fill(test: (c: V3, n: V3, m: Paint) => boolean, m: Paint) {
    for (const t of this.tris) if (t.shell && test(middle(t.p), t.n[0], t.m)) t.m = m;
  }
  /** Shell x at a point of the front view (largest x facing forward), or of the back with dir = -1. */
  hit(y: number, z: number, dir = 1): number {
    let best = -Infinity;
    for (const t of this.tris)
      if (t.shell)
        for (let i = 1; i + 1 < t.p.length; i++) {
          const a = t.p[0],
            b = t.p[i],
            c = t.p[i + 1],
            d = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
          if (Math.abs(d) < 1e-9) continue;
          const s = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / d,
            r = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / d;
          if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
          best = Math.max(best, dir * (a[0] + (b[0] - a[0]) * s + (c[0] - a[0]) * r));
        }
    return best === -Infinity ? 0 : dir * best;
  }

  // ---- parts -------------------------------------------------------------------------------------------------------
  tri(a: V3, b: V3, c: V3, m: Paint, n?: [V3, V3, V3]) {
    const g = cross(sub(b, a), sub(c, a));
    if (Math.hypot(...g) < 1e-10) return;
    const f = unit(g);
    this.tris.push({ p: [a, b, c], n: n ?? [f, f, f], m });
  }
  quad(a: V3, b: V3, c: V3, d: V3, m: Paint) {
    this.poly([a, b, c, d], m);
  }
  /** Flat (or nearly flat) convex plate. */
  poly(p: V3[], m: Paint) {
    const g = normal(p);
    if (Math.hypot(...g) < 1e-10) return;
    const n = unit(g);
    this.tris.push({ p, n: p.map(() => n), m });
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Paint, top: Paint = m) {
    this.hip(x0, x1, y0, y1, z0, z1, 0, 0, m, top);
  }
  /** Box whose top is smaller by dx and dy on each side. */
  hip(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    dx: number,
    dy: number,
    m: Paint,
    top: Paint = m,
  ) {
    const a: V3[] = [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
      b: V3[] = [
        [x0 + dx, y0 + dy, z1],
        [x1 - dx, y0 + dy, z1],
        [x1 - dx, y1 - dy, z1],
        [x0 + dx, y1 - dy, z1],
      ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(a[i], a[j], b[j], b[i], m);
    }
    this.quad(b[0], b[1], b[2], b[3], top);
    this.quad(a[3], a[2], a[1], a[0], m);
  }
  /** Solid with a convex outline in the (x, z) plane, from y0 to y1. */
  prism(pts: V2[], y0: number, y1: number, m: Paint) {
    let s = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      s += p[0] * q[1] - q[0] * p[1];
    });
    const q = s < 0 ? [...pts].reverse() : pts,
      n = q.length;
    for (let i = 0; i < n; i++) {
      const a = q[i],
        b = q[(i + 1) % n];
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], m);
    }
    this.poly(
      q.map((p): V3 => [p[0], y0, p[1]]),
      m,
    );
    this.poly(q.map((p): V3 => [p[0], y1, p[1]]).reverse(), m);
  }
  /** Same, with the outline in the (y, z) plane, from x0 to x1. */
  plate(pts: V2[], x0: number, x1: number, m: Paint) {
    let s = 0;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      s += p[0] * q[1] - q[0] * p[1];
    });
    const q = s < 0 ? [...pts].reverse() : pts,
      n = q.length;
    for (let i = 0; i < n; i++) {
      const a = q[i],
        b = q[(i + 1) % n];
      this.quad([x0, a[0], a[1]], [x0, b[0], b[1]], [x1, b[0], b[1]], [x1, a[0], a[1]], m);
    }
    this.poly(
      q.map((p): V3 => [x1, ...p]),
      m,
    );
    this.poly(q.map((p): V3 => [x0, ...p]).reverse(), m);
  }
  /** Cylinder or cone from a to b. */
  rod(a: V3, b: V3, r: number, m: Paint, seg = 10, r2 = r, caps: Paint | null = m) {
    const d = unit(sub(b, a)),
      h: V3 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0],
      u = unit(cross(h, d)),
      w = cross(d, u),
      k = this.fine ? seg : Math.max(4, Math.round(seg / 2)),
      at = (c: V3, q: number, i: number): V3 => {
        const t = (i / k) * 2 * Math.PI;
        return [
          c[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * q,
          c[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * q,
          c[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * q,
        ];
      },
      nn = (i: number): V3 => {
        const t = (i / k) * 2 * Math.PI;
        return [
          u[0] * Math.cos(t) + w[0] * Math.sin(t),
          u[1] * Math.cos(t) + w[1] * Math.sin(t),
          u[2] * Math.cos(t) + w[2] * Math.sin(t),
        ];
      };
    for (let i = 0; i < k; i++) {
      const p = at(a, r, i),
        q = at(a, r, i + 1),
        s = at(b, r2, i + 1),
        t = at(b, r2, i),
        n0 = nn(i),
        n1 = nn(i + 1);
      this.tri(p, q, s, m, [n0, n1, n1]);
      this.tri(p, s, t, m, [n0, n1, n0]);
    }
    if (caps) {
      if (r > 0.001)
        this.poly(
          Array.from({ length: k }, (_, i) => at(a, r, k - 1 - i)),
          caps,
        );
      if (r2 > 0.001)
        this.poly(
          Array.from({ length: k }, (_, i) => at(b, r2, i)),
          caps,
        );
    }
  }
  /** Pipe through points. */
  pipe(pts: V3[], r: number, m: Paint, seg = 5) {
    for (let i = 0; i + 1 < pts.length; i++)
      this.rod(pts[i], pts[i + 1], r, m, seg, r, i === 0 || i + 2 === pts.length ? m : null);
  }
  /** Surface of revolution around an axis along x: rows of [x, radius]. */
  lathe(rows: V2[], y: number, z: number, m: Paint, seg = 20) {
    const k = this.fine ? seg : Math.max(6, Math.round(seg / 2)),
      n = rows.map((_, i): V2 => {
        const a = rows[Math.max(0, i - 1)],
          b = rows[Math.min(rows.length - 1, i + 1)],
          dx = b[0] - a[0],
          dr = b[1] - a[1],
          l = Math.hypot(dx, dr) || 1;
        return [-dr / l, dx / l];
      }),
      s = rows.at(-1)![0] >= rows[0][0] ? 1 : -1;
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j < k; j++) {
        const P = (q: number, t: number): V3 => {
            const a = (t / k) * 2 * Math.PI;
            return [rows[q][0], y + rows[q][1] * Math.sin(a), z + rows[q][1] * Math.cos(a)];
          },
          N = (q: number, t: number): V3 => {
            const a = (t / k) * 2 * Math.PI;
            return [n[q][0] * s, n[q][1] * s * Math.sin(a), n[q][1] * s * Math.cos(a)];
          };
        this.tri(P(i, j), P(i + 1, j), P(i + 1, j + 1), m, [N(i, j), N(i + 1, j), N(i + 1, j + 1)]);
        this.tri(P(i, j), P(i + 1, j + 1), P(i, j + 1), m, [N(i, j), N(i + 1, j + 1), N(i, j + 1)]);
      }
  }
  /** Round glass or plate facing along x (dir) or y. */
  disc(c: V3, r: number, dir: V3, m: Paint, seg = 12, h = 0.02) {
    this.rod(c, [c[0] + dir[0] * h, c[1] + dir[1] * h, c[2] + dir[2] * h], r, m, seg);
  }
  /** Lettering: `o` is the centre, `right` the reading direction, `up` the way up, h the letter height. Only drawn close up. */
  text(s: string, o: V3, right: V3, up: V3, h: number, m: Paint) {
    if (!this.fine) return;
    const g = glyphs(s);
    if (!g) return;
    const w = (h * g.ratio) / 2,
      v = h / 2,
      at = (i: number, j: number): V3 => [
        o[0] + right[0] * i * w + up[0] * j * v,
        o[1] + right[1] * i * w + up[1] * j * v,
        o[2] + right[2] * i * w + up[2] * j * v,
      ],
      n = unit(cross(right, up)),
      [u0, v0, u1, v1] = g.uv,
      N: [V3, V3, V3] = [n, n, n];
    this.tris.push(
      {
        p: [at(-1, -1), at(1, -1), at(1, 1)],
        n: N,
        m,
        uv: [
          [u0, v0],
          [u1, v0],
          [u1, v1],
        ],
      },
      {
        p: [at(-1, -1), at(1, 1), at(-1, 1)],
        n: N,
        m,
        uv: [
          [u0, v0],
          [u1, v1],
          [u0, v1],
        ],
      },
    );
  }
  /** Lettering laid onto the curved front (dir 1) or back (dir -1) at y, z. */
  sign(s: string, y: number, z: number, h: number, m: Paint, dir = 1, lift = 0.012) {
    if (!this.fine) return;
    const g = glyphs(s);
    if (!g) return;
    const w = h * g.ratio,
      nx = Math.max(2, Math.ceil(w / 0.06)),
      nz = Math.max(2, Math.ceil(h / 0.05)),
      [u0, v0, u1, v1] = g.uv;
    const at = (i: number, j: number): V3 => {
        const q = y + dir * (i / nx - 0.5) * w,
          r = z + (j / nz - 0.5) * h;
        return [this.hit(q, r, dir) + dir * lift, q, r];
      },
      uv = (i: number, j: number): V2 => [u0 + ((u1 - u0) * i) / nx, v0 + ((v1 - v0) * j) / nz];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const a = at(i, j),
          b = at(i + 1, j),
          c = at(i + 1, j + 1),
          d = at(i, j + 1),
          n = unit(cross(sub(b, a), sub(d, a))),
          N: V3[] = [n, n, n];
        this.tris.push(
          { p: [a, b, c], n: N, m, uv: [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1)] },
          { p: [a, c, d], n: N, m, uv: [uv(i, j), uv(i + 1, j + 1), uv(i, j + 1)] },
        );
      }
  }
  /** Lettering on both sides of the car at x, z on a side that is `w` from the centre line. */
  letters(s: string, x: number, z: number, w: number, h: number, m: Paint) {
    this.text(s, [x, w + 0.012, z], [-1, 0, 0], [0, 0, 1], h, m);
    this.text(s, [x, -w - 0.012, z], [1, 0, 0], [0, 0, 1], h, m);
  }
  /** Copies everything built since `from` to the other end of the car (turned by 180 degrees), or mirrored left to right. */
  copy(from: number, how: 'turn' | 'mirror') {
    const s: V3 = how === 'turn' ? [-1, -1, 1] : [1, -1, 1],
      f = (p: V3): V3 => [p[0] * s[0], p[1] * s[1], p[2]];
    for (const t of this.tris.slice(from))
      this.tris.push({
        ...t,
        m: how === 'turn' && t.m.lamp ? { ...t.m, lamp: t.m.lamp + 3 } : t.m,
        p: t.p.map(f),
        n: t.n.map(f),
      });
  }
  /** Moves everything built since `from` to the other end of the car. */
  copyOnly(from: number) {
    const n = this.tris.length;
    this.copy(from, 'turn');
    this.tris.splice(from, n - from);
  }
  /** Turns everything built so far by 180 degrees, so the other end can be worked on. */
  turn() {
    const f = (p: V3): V3 => [-p[0], -p[1], p[2]];
    for (const w of [...this.ways, ...this.glass]) w.x = -w.x;
    for (const t of this.tris) {
      if (t.leaf)
        t.leaf = {
          ...t.leaf,
          side: -t.leaf.side as 1 | -1,
          dir: -t.leaf.dir as 1 | -1,
          far: t.leaf.how === 'swing' ? -t.leaf.far : t.leaf.far,
        };
      t.p = t.p.map(f);
      t.n = t.n.map(f);
      if (t.m.lamp) t.m = { ...t.m, lamp: ((t.m.lamp + 2) % 6) + 1 };
    }
  }
  shift(from: number, d: V3) {
    for (const t of this.tris.slice(from)) t.p = t.p.map((p): V3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]);
  }

  /** Half width of the body at a height. */
  wide(z: number): number {
    const s = this.sec!,
      zb = s.zb ?? s.z0,
      n = s.n ?? 3.2,
      ws = s.ws ?? s.w;
    if (z < zb) return ws + (s.w - ws) * Math.sin(Math.acos(Math.min(1, Math.max(0, (zb - z) / (zb - s.z0 || 1)))));
    if (z <= s.zs) return s.w;
    return s.w * (1 - Math.min(1, (z - s.zs) / (s.zt - s.zs)) ** n) ** (1 / n);
  }
  /** Cuts the door leaves out of the shell and gives each its way of moving. */
  private hang() {
    for (const w of this.ways)
      for (const side of [1, -1] as const) {
        const half = w.two ? w.w / 2 : w.w;
        for (const dir of w.two ? ([1, -1] as const) : ([w.x >= 0 ? -1 : 1] as const)) {
          const a = w.two ? (dir > 0 ? w.x : w.x - half) : w.x - half / 2,
            b = a + half,
            how = w.how;
          const leaf: Leaf = {
            side,
            how,
            dir,
            far: how === 'swing' ? (dir > 0 ? b : a) : half * (how === 'pocket' ? 0.95 : 1),
          };
          this.paint(
            side > 0 ? 'L' : 'R',
            [
              [a, w.z0],
              [b, w.z0],
              [b, w.z1],
              [a, w.z1],
            ],
            leaf,
          );
          // the edge that meets the other leaf, or the frame
          const x = dir > 0 ? a : b,
            mid = Math.min(w.z1 - 0.1, Math.max(w.z0 + 0.1, this.sec!.zb ?? w.z0 + 0.5)),
            from = this.tris.length,
            y = (z: number, d: number) => side * (this.wide(z) - d);
          for (const [c, d] of [
            [w.z0, mid],
            [mid, w.z1],
          ])
            this.quad([x, y(c, 0.006), c], [x, y(c, 0.04), c], [x, y(d, 0.04), d], [x, y(d, 0.006), d], M.rubber);
          // its inner face, with the window
          const zs = [w.z0 + 0.01, mid, w.z1 - 0.01],
            g = half * 0.24,
            pane = tint('#93a8b3', 0.5);
          for (let i = 0; i < 2; i++)
            this.quad(
              [a, y(zs[i], 0.034), zs[i]],
              [b, y(zs[i], 0.034), zs[i]],
              [b, y(zs[i + 1], 0.034), zs[i + 1]],
              [a, y(zs[i + 1], 0.034), zs[i + 1]],
              this.lining,
            );
          const v0 = w.z0 + 0.95,
            v1 = w.z1 - 0.2;
          this.quad(
            [a + g, y(v0, 0.042), v0],
            [b - g, y(v0, 0.042), v0],
            [b - g, y(v1, 0.042), v1],
            [a + g, y(v1, 0.042), v1],
            pane,
          );
          for (const t of this.tris.slice(from)) t.leaf = leaf;
        }
      }
  }
  /** Puts the corners of neighbouring faces onto every shell edge they touch, so no hairline gaps show between painted patches. */
  private weld() {
    const shell = this.tris.filter((t) => t.shell),
      seen = new Map<string, V3>();
    for (const t of shell)
      for (const p of t.p) seen.set(`${Math.round(p[0] * 5e3)},${Math.round(p[1] * 5e3)},${Math.round(p[2] * 5e3)}`, p);
    const pts = [...seen.values()].sort((a, b) => a[0] - b[0]),
      first = (x: number) => {
        let lo = 0,
          hi = pts.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (pts[m][0] < x) lo = m + 1;
          else hi = m;
        }
        return lo;
      };
    for (const t of shell) {
      const p: V3[] = [],
        n: V3[] = [];
      let more = false;
      t.p.forEach((a, i) => {
        const j = (i + 1) % t.p.length,
          b = t.p[j],
          d = sub(b, a),
          l2 = dot(d, d);
        p.push(a);
        n.push(t.n[i]);
        if (l2 < 1e-6) return;
        const on: [number, V3][] = [],
          x1 = Math.max(a[0], b[0]) + 1e-4,
          y0 = Math.min(a[1], b[1]) - 1e-4,
          y1 = Math.max(a[1], b[1]) + 1e-4,
          z0 = Math.min(a[2], b[2]) - 1e-4,
          z1 = Math.max(a[2], b[2]) + 1e-4;
        for (let k = first(Math.min(a[0], b[0]) - 1e-4); k < pts.length && pts[k][0] <= x1; k++) {
          const q = pts[k];
          if (q[1] < y0 || q[1] > y1 || q[2] < z0 || q[2] > z1) continue;
          const e = sub(q, a),
            u = dot(e, d) / l2;
          if (u < 1e-4 || u > 1 - 1e-4) continue;
          const r = [e[0] - d[0] * u, e[1] - d[1] * u, e[2] - d[2] * u];
          if (r[0] * r[0] + r[1] * r[1] + r[2] * r[2] < 4e-8 && u * u * l2 > 1e-6 && (1 - u) * (1 - u) * l2 > 1e-6)
            on.push([u, q]);
        }
        on.sort((f, g) => f[0] - g[0]);
        for (const [u, q] of on) {
          p.push(q);
          n.push(unit(lerp3(t.n[i], t.n[j], u)));
          more = true;
        }
      });
      if (more) {
        t.fan = {
          p: middle(t.p),
          n: unit(t.n.reduce((s, v): V3 => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0])),
        };
        t.p = p;
        t.n = n;
      }
    }
  }
  raw(): Raw {
    if (this.lod < 2) this.hang();
    if (this.fine) this.weld();
    const n = this.tris.reduce((s, t) => s + (t.fan ? t.p.length : t.p.length - 2) * 3, 0),
      nv = this.tris.reduce((s, t) => s + t.p.length + (t.fan ? 1 : 0), 0),
      pos = new Float32Array(nv * 3),
      nor = new Int8Array(nv * 4),
      col = new Uint16Array(nv * 4),
      fx = new Uint8Array(nv * 4),
      uv = new Uint16Array(nv * 2),
      index = new Uint32Array(n),
      seen = new Map<string, number>();
    let used = 0,
      k = 0;
    for (const t of this.tris) {
      const l = t.leaf,
        hang = l ? ({ plug: 1, pocket: 2, swing: 3 }[l.how] + (l.side < 0 ? 3 : 0)) * 40 : 0;
      const put = (p: V3, q: V3, uv0: V2) => {
          const w: V2 = l
            ? [l.how === 'swing' ? Math.min(1, Math.abs(p[0] - l.far) / 2) : l.far / 2, l.dir > 0 ? 1 : 0]
            : uv0;
          const nx = Math.round(q[0] * 127),
            ny = Math.round(q[1] * 127),
            nz = Math.round(q[2] * 127),
            key = `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)},${nx},${ny},${nz},${t.m.r},${t.m.g},${t.m.shine},${t.m.glow},${t.m.lamp ?? 0},${hang},${w[0]},${w[1]}`;
          let at = seen.get(key);
          if (at === undefined) {
            at = used++;
            seen.set(key, at);
            pos.set(p, at * 3);
            nor.set([nx, ny, nz, 0], at * 4);
            col.set([t.m.r * 65535, t.m.g * 65535, t.m.b * 65535, 65535], at * 4);
            fx.set([t.m.shine * 255, Math.min(1, t.m.glow / 2) * 255, (t.m.lamp ?? 0) * 40, hang], at * 4);
            uv.set([w[0] * 65535, w[1] * 65535], at * 2);
          }
          return at;
        },
        ids = t.p.map((p, i) => put(p, t.n[i], t.uv?.[i] ?? [0.001, 0.001]));
      if (t.fan) {
        const c = put(t.fan.p, t.fan.n, [0.001, 0.001]);
        ids.forEach((a, i) => {
          index[k++] = c;
          index[k++] = a;
          index[k++] = ids[(i + 1) % ids.length];
        });
        continue;
      }
      for (let i = 1; i + 1 < ids.length; i++) {
        index[k++] = ids[0];
        index[k++] = ids[i];
        index[k++] = ids[i + 1];
      }
    }
    return {
      position: pos.slice(0, used * 3),
      normal: nor.slice(0, used * 4),
      color: col.slice(0, used * 4),
      fx: fx.slice(0, used * 4),
      uv: uv.slice(0, used * 2),
      index: used < 65536 ? new Uint16Array(index.subarray(0, k)) : index.slice(0, k),
    };
  }
}
