// Gathers triangles into one mesh.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedMesh,
  Mesh,
  ShapeUtils,
  Sphere,
  Vector2,
  Vector3,
  type CanvasTexture,
  type Material,
  type Object3D,
} from 'three';
import { at, type Line, type Origin, type P3 } from './zone.ts';

const NONE = new Float32Array(0);
/** The colours used so far, as the numbers a shader wants: reading them from their name takes longer than all the rest. */
const tones = new Map<string, Color>();
export const tone = (hex: string) => {
  let c = tones.get(hex);
  if (!c) tones.set(hex, (c = new Color(hex)));
  return c;
};
/** The same as a graphics card keeps them: whole numbers up to 65535. */
const inks = new Map<string, [number, number, number]>(),
  ink = (hex: string) => {
    let c = inks.get(hex);
    if (!c) {
      const { r, g, b } = tone(hex);
      inks.set(hex, (c = [r * 65535 + 0.5, g * 65535 + 0.5, b * 65535 + 0.5]));
    }
    return c;
  };
/** Lists that a finished shape no longer needs, by their length: used again for the next one, or the browser would hold on to a pile of torn-up memory. */
const spare = new Map<string, (Float32Array | Int8Array | Uint16Array | Uint32Array)[]>();
let kept = 0;
const SPARE = 6e6;
const take = <T extends Float32Array | Int8Array | Uint16Array | Uint32Array>(old: T, size: number): T => {
  const k = old.constructor as new (n: number) => T,
    b = (spare.get(k.name + size)?.pop() as T | undefined) ?? null;
  if (b) {
    kept -= b.byteLength;
    b.fill(0, old.length);
    b.set(old as never);
  }
  const out = b ?? new k(size);
  if (!b) out.set(old as never);
  give(old);
  return out;
};
const give = (a: Float32Array | Int8Array | Uint16Array | Uint32Array) => {
  if (a.length < 512 || kept + a.byteLength > SPARE) return;
  const k = a.constructor.name + a.length;
  (spare.get(k) ?? spare.set(k, []).get(k)!).push(a);
  kept += a.byteLength;
};
/** The lists are longer than what is in them: `n` corners and `m` numbers for the triangles. Lists of plain numbers would take four times the room, which a phone feels. */
export class Builder {
  n = 0;
  m = 0;
  pos = new Float32Array(0);
  uv = new Float32Array(0);
  /** Four for each corner, up to 127. */ nor = new Int8Array(0);
  /** Four for each corner, up to 65535. */ col = new Uint16Array(0);
  idx = new Uint32Array(0);
  /** Room for so many more corners and numbers. */
  private room(n: number, m: number) {
    if ((this.n + n) * 3 > this.pos.length) {
      const k = 2 ** Math.ceil(Math.log2(Math.max(this.n + n, 64)));
      this.pos = take(this.pos, k * 3);
      this.uv = take(this.uv, k * 2);
      this.nor = take(this.nor, k * 4);
      this.col = take(this.col, k * 4);
    }
    if (this.m + m > this.idx.length) this.idx = take(this.idx, 2 ** Math.ceil(Math.log2(Math.max(this.m + m, 128))));
  }
  /** One corner; gives its number. */
  corner(x: number, y: number, z: number, nx: number, ny: number, nz: number, hex: string, u = 0, v = 0): number {
    this.room(1, 0);
    const i = this.n++,
      c = ink(hex);
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.nor[i * 4] = Math.round(nx * 127);
    this.nor[i * 4 + 1] = Math.round(ny * 127);
    this.nor[i * 4 + 2] = Math.round(nz * 127);
    this.col[i * 4] = c[0];
    this.col[i * 4 + 1] = c[1];
    this.col[i * 4 + 2] = c[2];
    this.col[i * 4 + 3] = 65535;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = v;
    return i;
  }
  tri(a: number, b: number, c: number) {
    this.room(0, 3);
    this.idx[this.m++] = a;
    this.idx[this.m++] = b;
    this.idx[this.m++] = c;
  }
  /** The three corners of the triangle that begins at place `i` of the list. */
  corners(i: number): number[] {
    const { idx, pos } = this,
      out: number[] = [];
    for (let k = i; k < i + 3; k++) {
      const j = idx[k] * 3;
      out.push(pos[j], pos[j + 1], pos[j + 2]);
    }
    return out;
  }
  /** Flat band along a line. `off` shifts it sideways (left positive). */
  ribbon(l: Line, o: Origin, w: number, dz: number, hex: string, off = 0, from = 0, to = l.len) {
    const pts: { p: P3; s: number }[] = [{ p: at(l, from, [0, 0, 0]), s: from }];
    for (let i = 0; i < l.cum.length; i++)
      if (l.cum[i] > from + 0.05 && l.cum[i] < to - 0.05)
        pts.push({ p: [l.p[i * 3], l.p[i * 3 + 1], l.p[i * 3 + 2]], s: l.cum[i] });
    pts.push({ p: at(l, to, [0, 0, 0]), s: to });
    const q = pts.map(({ p }) => o.local(p)),
      base = this.n;
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)],
        b = q[Math.min(q.length - 1, i + 1)],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        d = Math.hypot(dx, dy) || 1,
        nx = -dy / d,
        ny = dx / d;
      for (const k of [off + w, off - w])
        this.corner(p[0] + nx * k, p[1] + ny * k, p[2] + dz, 0, 0, 1, hex, k === off + w ? 0 : 1, pts[i].s / 2.6);
      if (i) {
        const n = base + i * 2;
        this.tri(n - 2, n - 1, n);
        this.tri(n - 1, n + 1, n);
      }
    });
  }
  /** Flat band along the middle of a track, `w` metres to each side. */
  band(m: { s: number; p: number[]; n: number[] }[], w: number, dz: number, hex: string) {
    const base = this.n;
    m.forEach((q, i) => {
      for (const k of [w, -w])
        this.corner(q.p[0] + q.n[0] * k, q.p[1] + q.n[1] * k, q.p[2] + dz, 0, 0, 1, hex, k > 0 ? 0 : 1, q.s / 2.6);
      if (i) {
        const n = base + i * 2;
        this.tri(n - 2, n - 1, n);
        this.tri(n - 1, n + 1, n);
      }
    });
  }
  quad(a: number[], b: number[], c: number[], d: number[], hex: string, uv?: number[]) {
    // called a million times for a large station: written out for speed
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2],
      kx = uy * vz - uz * vy,
      ky = uz * vx - ux * vz,
      kz = ux * vy - uy * vx,
      l = 127 / (Math.sqrt(kx * kx + ky * ky + kz * kz) || 1),
      x = Math.round(kx * l),
      y = Math.round(ky * l),
      z = Math.round(kz * l),
      hue = ink(hex);
    this.room(4, 6);
    const n = this.n,
      { pos: P, nor: N, col: C, uv: U, idx: I } = this;
    let i = n * 3,
      j = n * 4,
      m = this.m;
    P[i++] = a[0];
    P[i++] = a[1];
    P[i++] = a[2];
    P[i++] = b[0];
    P[i++] = b[1];
    P[i++] = b[2];
    P[i++] = c[0];
    P[i++] = c[1];
    P[i++] = c[2];
    P[i++] = d[0];
    P[i++] = d[1];
    P[i++] = d[2];
    for (let k = 0; k < 4; k++) {
      N[j] = x;
      C[j++] = hue[0];
      N[j] = y;
      C[j++] = hue[1];
      N[j] = z;
      C[j++] = hue[2];
      C[j++] = 65535;
    }
    if (uv) for (let k = 0; k < 8; k++) U[n * 2 + k] = uv[k] ?? 0;
    I[m++] = n;
    I[m++] = n + 1;
    I[m++] = n + 2;
    I[m++] = n;
    I[m++] = n + 2;
    I[m++] = n + 3;
    this.n += 4;
    this.m = m;
  }
  slab(
    ring: number[][],
    z: number,
    h: number,
    top: string,
    side: string,
    /** Openings in the top. */ holes: number[][][] = [],
  ) {
    if (ring.length > 2 && Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01)
      ring = ring.slice(0, -1);
    const n = this.n;
    for (const p of holes.length ? [...ring, ...holes.flat()] : ring) this.corner(p[0], p[1], z + h, 0, 0, 1, top);
    for (const t of ShapeUtils.triangulateShape(
      ring.map((p) => new Vector2(p[0], p[1])),
      holes.map((q) => q.map((p) => new Vector2(p[0], p[1]))),
    ))
      this.tri(n + t[0], n + t[1], n + t[2]);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      this.quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h], side);
    });
  }
  mesh(m: Material): Mesh | null {
    const g = this.geometry();
    return g && new Mesh(g, m);
  }
  geometry(): BufferGeometry | null {
    const r = this.raw();
    return r && wrap(r);
  }
  /** The shape as plain numbers, which a worker can hand over to the page. The builder is empty again afterwards. */
  raw(): Raw | null {
    if (!this.m) return null;
    const r = this.cut();
    for (const a of [this.pos, this.uv, this.nor, this.col, this.idx]) give(a);
    this.pos = this.uv = NONE;
    this.nor = new Int8Array(0);
    this.col = new Uint16Array(0);
    this.idx = new Uint32Array(0);
    this.n = this.m = 0;
    return r;
  }
  private cut(): Raw {
    const { n, pos: P } = this,
      lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < n * 3; j += 3)
      for (let c = 0; c < 3; c++) {
        const v = P[j + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    const x = (lo[0] + hi[0]) / 2,
      y = (lo[1] + hi[1]) / 2,
      z = (lo[2] + hi[2]) / 2;
    let far = 0,
      flat = true;
    for (let j = 0; j < n * 3; j += 3) far = Math.max(far, (P[j] - x) ** 2 + (P[j + 1] - y) ** 2 + (P[j + 2] - z) ** 2);
    for (let j = 0; flat && j < n * 2; j++) flat = this.uv[j] === 0;
    return {
      position: P.slice(0, n * 3),
      normal: this.nor.slice(0, n * 4),
      color: this.col.slice(0, n * 4),
      uv: flat ? null : this.uv.slice(0, n * 2),
      index: n > 65535 ? this.idx.slice(0, this.m) : Uint16Array.from(this.idx.subarray(0, this.m)),
      ball: [x, y, z, Math.sqrt(far)],
      box: [lo[0], lo[1], hi[0], hi[1]],
    }; // 24 bytes a corner instead of 44: a phone has to hold a few million of them
  }
}
export interface Raw {
  position: Float32Array;
  normal: Int8Array;
  color: Uint16Array;
  uv: Float32Array | null;
  index: Uint16Array | Uint32Array;
  /** Its middle, and how far it reaches from there. */ ball: [number, number, number, number];
  /** Outline on the map: west, south, east, north. */ box: [number, number, number, number];
}
export function wrap(r: Raw): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(r.position, 3));
  g.setAttribute('normal', new BufferAttribute(r.normal, 4, true));
  g.setAttribute('color', new BufferAttribute(r.color, 4, true));
  if (r.uv) g.setAttribute('uv', new BufferAttribute(r.uv, 2));
  g.setIndex(new BufferAttribute(r.index, 1));
  g.boundingSphere = new Sphere(new Vector3(r.ball[0], r.ball[1], r.ball[2]), r.ball[3]);
  return g;
}
/** Takes everything and keeps nothing: for the parts of a shape nobody can see from where they are. */
export class Void extends Builder {
  override corner() {
    return 0;
  }
  override tri() {}
  override ribbon() {}
  override band() {}
  override quad() {}
  override slab() {}
}
/** Bytes a shape takes on the graphics card. */
export const weigh = (r: object) => {
  let n = 0;
  for (const v of Object.values(r)) if (ArrayBuffer.isView(v)) n += v.byteLength;
  return n;
};
/** The same for a picture that is painted once: its canvas is emptied when the graphics card has it. To paint it again, give the canvas its size back first. */
export const once = (t: CanvasTexture) => {
  t.onUpdate = () => {
    const c = t.image as HTMLCanvasElement;
    c.width = c.height = 1;
  };
  return t;
};
function free(this: BufferAttribute) {
  this.array = NONE;
}
/** For shapes that never change: once the graphics card has them, the copy in memory is let go. The page reloads if the card loses its own (main.ts). */
export function handOver(...roots: Object3D[]) {
  for (const r of roots)
    r.traverse((o) => {
      if (!(o instanceof Mesh) || o instanceof InstancedMesh || o.userData.moves) return;
      const g = o.geometry as BufferGeometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])])
        (a as BufferAttribute).onUpload(free);
    });
}
