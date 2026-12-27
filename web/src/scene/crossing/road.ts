// The road over the tracks: asphalt that rises to the height of the rails, the paint on it, and the panels between and beside the rails.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { beyond, half, rail, roadAt, roadEnds, type Crossing, type Layout } from '../../../../shared/crossing.ts';
import { at, type Zone } from '../zone.ts';
import type { Builder } from '../builder.ts';
import type { Origin } from '../zone.ts';

/** Rails are drawn 0.3 m above the track's height; the road ends just below their heads. */
const TOP = 0.272,
  LOW = 0.05,
  APRON = 0.9;
export const heightOf =
  (c: Crossing) =>
  (x: number, y: number): number => {
    const d = beyond(c, x, y) - APRON,
      t = Math.max(0, Math.min(1, d / Math.max(7, Math.abs(c.z) * 14))),
      k = t * t * (3 - 2 * t);
    return (c.z + TOP) * (1 - k) + LOW * k;
  };
const grain = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e9e9';
  g.fillRect(0, 0, 128, 128);
  let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    const v = 196 + Math.floor(r() * 60);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 128, r() * 128, 1.4, 1.4);
  }
  g.strokeStyle = 'rgba(120,120,120,0.35)';
  g.lineWidth = 0.8;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    let x = r() * 128,
      y = r() * 128;
    g.moveTo(x, y);
    for (let j = 0; j < 7; j++) {
      x += (r() - 0.3) * 18;
      y += (r() - 0.5) * 16;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  return t;
};
export const roadPaints = () => ({
  asphalt: new MeshLambertMaterial({ map: grain(), vertexColors: true, transparent: true }),
  paint: new MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  }),
});
const INK = { white: '#eceee9', yellow: '#e8b51f', red: '#b5473a' },
  OLD = '#8b8e8d',
  NEW = '#5d6162';

class Sheet {
  pos: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  put(x: number, y: number, z: number, c: Color, a: number) {
    this.pos.push(x, y, z);
    this.col.push(c.r, c.g, c.b, a);
    this.uv.push(x / 3.2, y / 3.2);
    return this.pos.length / 3 - 1;
  }
  geometry() {
    const g = new BufferGeometry(),
      n = this.pos.length / 3,
      up = new Float32Array(n * 3);
    for (let i = 2; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(up, 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.idx);
    return g;
  }
}
/** Asphalt and paint, in metres east and north of the middle of the crossing. */
export function roadOf(c: Crossing, plan: Layout): { asphalt: BufferGeometry; paint: BufferGeometry | null } {
  const to = roadAt(c),
    [e0, e1] = roadEnds(c),
    H = heightOf(c),
    ca = Math.cos((c.a * Math.PI) / 180),
    sa = Math.sin((c.a * Math.PI) / 180),
    W = c.w / 2 + 0.12,
    n = Math.max(2, Math.ceil(c.w / 2)),
    black = new Sheet(),
    ink = new Sheet(),
    old = new Color(OLD),
    fresh = new Color(NEW);
  const fade = (s: number) => Math.max(0, Math.min(1, Math.min(s - e0, e1 - s) / 6)),
    put = (to_: Sheet, s: number, y: number, up: number, k: Color, a: number) => {
      const [x, v] = to(s, y);
      return to_.put(x * ca - v * sa, x * sa + v * ca, H(x, v) + up, k, a * fade(s));
    };
  const grid = (rows: ((y: number) => number)[], k: Color) => {
    const base = black.pos.length / 3;
    for (const r of rows)
      for (let j = 0; j <= n; j++) {
        const y = -W + (2 * W * j) / n;
        put(black, r(y), y, 0, k, 1);
      }
    for (let i = 1; i < rows.length; i++)
      for (let j = 0; j < n; j++) {
        const a = base + (i - 1) * (n + 1) + j;
        black.idx.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1);
      }
  };
  const edge = (s: 1 | -1) => (y: number) => rail(c, s, y) + s * APRON,
    left = edge(-1),
    right = edge(1);
  grid([left, right], fresh);
  for (const s of [1, -1] as const) {
    const from = s === 1 ? right : left,
      end = s === 1 ? e1 : e0,
      far = Math.max(...[-W, 0, W].map((y) => from(y) * s)) + 8.5,
      rows: ((y: number) => number)[] = [];
    for (let i = 0; i <= 9; i++) rows.push((y) => from(y) + ((far * s - from(y)) * i) / 9); // from the slant of the tracks to square across the road
    for (let q = far + 1.5; q < end * s - 0.2; q += 1.5) rows.push(() => q * s);
    rows.push(() => Math.max(end * s, far + 0.5) * s);
    grid(s === 1 ? rows : rows.reverse(), old);
  }
  for (const { a, b, w, c: k } of plan.stripes) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      m = Math.max(1, Math.ceil(l / 0.8)),
      nx = (-(b[1] - a[1]) / l) * (w / 2),
      ny = ((b[0] - a[0]) / l) * (w / 2),
      tone = new Color(INK[k]),
      base = ink.pos.length / 3;
    if (l < 0.05) continue;
    for (let i = 0; i <= m; i++) {
      const s = a[0] + ((b[0] - a[0]) * i) / m,
        y = a[1] + ((b[1] - a[1]) * i) / m;
      put(ink, s + nx, y + ny, 0.012, tone, 0.94);
      put(ink, s - nx, y - ny, 0.012, tone, 0.94);
      if (i) {
        const q = base + i * 2;
        ink.idx.push(q - 2, q - 1, q, q - 1, q + 1, q);
      }
    }
  }
  return { asphalt: black.geometry(), paint: ink.idx.length ? ink.geometry() : null };
}
/** Rubber panels and the grooves for the wheels, along each track that crosses. */
export function panels(c: Crossing, i: number, z: Zone, o: Origin, b: Builder): number {
  let found = 0;
  const reach = half(c) - 1.2;
  for (const [id, l] of z.edges)
    for (const [k, s] of z.f.edges[id].x ?? []) {
      if (k !== i) continue;
      found++;
      const from = Math.max(0, s - reach),
        to = Math.min(l.len, s + reach);
      if (to - from < 0.5) continue;
      const up = 0.004 + TOP;
      b.ribbon(l, o, 0.395, up, '#484c4e', 0, from, to);
      for (const e of [1, -1]) {
        b.ribbon(l, o, 0.034, up + 0.003, '#15181a', e * 0.428, from, to);
        b.ribbon(l, o, 0.2, up, '#484c4e', e * 0.812, from, to);
        b.ribbon(l, o, 0.036, 0.304, '#a4adb0', e * 0.5335, from, to);
      } // the last one: rail heads worn bright
      const p: [number, number, number] = [0, 0, 0],
        q: [number, number, number] = [0, 0, 0];
      for (let x = from + 0.6; x < to - 0.3; x += 1.2) {
        const A = o.local(at(l, x, p)),
          B = o.local(at(l, x + 0.03, q)),
          d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
          nx = -(B[1] - A[1]) / d,
          ny = (B[0] - A[0]) / d,
          h = A[2] + up + 0.003;
        for (const [u, v] of [
          [-0.39, 0.39],
          [0.62, 1.0],
          [-1.0, -0.62],
        ])
          b.quad(
            [A[0] + nx * v, A[1] + ny * v, h],
            [A[0] + nx * u, A[1] + ny * u, h],
            [B[0] + nx * u, B[1] + ny * u, h],
            [B[0] + nx * v, B[1] + ny * v, h],
            '#24282a',
          );
      }
    }
  return found;
}
