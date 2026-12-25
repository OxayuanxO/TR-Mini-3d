// Gathers triangles into one mesh.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Mesh, ShapeUtils, Vector2, type Material, type Object3D } from 'three';
import { at, type Line, type Origin, type P3 } from './zone.ts';

/** The colours used so far, as the numbers a shader wants: reading them from their name takes longer than all the rest. */
const tones = new Map<string, Color>(); export const tone = (hex: string) => { let c = tones.get(hex); if (!c) tones.set(hex, (c = new Color(hex))); return c; };
export class Builder {
  pos: number[] = []; col: number[] = []; uv: number[] = []; nor: number[] = []; idx: number[] = [];
  private c = new Color();
  /** Flat band along a line. `off` shifts it sideways (left positive). */
  ribbon(l: Line, o: Origin, w: number, dz: number, hex: string, off = 0, from = 0, to = l.len) {
    const pts: { p: P3; s: number }[] = [{ p: at(l, from, [0, 0, 0]), s: from }];
    for (let i = 0; i < l.cum.length; i++) if (l.cum[i] > from + 0.05 && l.cum[i] < to - 0.05) pts.push({ p: [l.p[i * 3], l.p[i * 3 + 1], l.p[i * 3 + 2]], s: l.cum[i] });
    pts.push({ p: at(l, to, [0, 0, 0]), s: to });
    const q = pts.map(({ p }) => o.local(p)), base = this.pos.length / 3;
    this.c = tone(hex);
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
      for (const k of [off + w, off - w]) { this.pos.push(p[0] + nx * k, p[1] + ny * k, p[2] + dz); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(k === off + w ? 0 : 1, pts[i].s / 2.6); }
      if (i) { const n = base + i * 2; this.idx.push(n - 2, n - 1, n, n - 1, n + 1, n); }
    });
  }
  /** Flat band along the middle of a track, `w` metres to each side. */
  band(m: { s: number; p: number[]; n: number[] }[], w: number, dz: number, hex: string) {
    const base = this.pos.length / 3; this.c = tone(hex);
    m.forEach((q, i) => { for (const k of [w, -w]) { this.pos.push(q.p[0] + q.n[0] * k, q.p[1] + q.n[1] * k, q.p[2] + dz); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(k > 0 ? 0 : 1, q.s / 2.6); } if (i) { const n = base + i * 2; this.idx.push(n - 2, n - 1, n, n - 1, n + 1, n); } });
  }
  quad(a: number[], b: number[], c: number[], d: number[], hex: string, uv?: number[]) { // called a million times for a large station: written out for speed
    const n = this.pos.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], kx = uy * vz - uz * vy, ky = uz * vx - ux * vz, kz = ux * vy - uy * vx, l = Math.sqrt(kx * kx + ky * ky + kz * kz) || 1, x = kx / l, y = ky / l, z = kz / l, { r, g, b: h } = tone(hex);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); this.nor.push(x, y, z, x, y, z, x, y, z, x, y, z); this.col.push(r, g, h, r, g, h, r, g, h, r, g, h);
    if (uv) this.uv.push(uv[0] ?? 0, uv[1] ?? 0, uv[2] ?? 0, uv[3] ?? 0, uv[4] ?? 0, uv[5] ?? 0, uv[6] ?? 0, uv[7] ?? 0); else this.uv.push(0, 0, 0, 0, 0, 0, 0, 0); this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  slab(ring: number[][], z: number, h: number, top: string, side: string, /** Openings in the top. */ holes: number[][][] = []) {
    if (ring.length > 2 && Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01) ring = ring.slice(0, -1);
    const n = this.pos.length / 3;
    this.c = tone(top);
    for (const p of holes.length ? [...ring, ...holes.flat()] : ring) { this.pos.push(p[0], p[1], z + h); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(0, 0); }
    for (const t of ShapeUtils.triangulateShape(ring.map((p) => new Vector2(p[0], p[1])), holes.map((q) => q.map((p) => new Vector2(p[0], p[1]))))) this.idx.push(n + t[0], n + t[1], n + t[2]);
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; this.quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h], side); });
  }
  mesh(m: Material): Mesh | null { const g = this.geometry(); return g && new Mesh(g, m); }
  geometry(): BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry(), n = this.pos.length / 3, nor = new Int8Array(n * 4), col = new Uint16Array(n * 4); // a phone has to hold a few million of these corners: 24 bytes each instead of 44
    for (let i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) { const { nor: N, col: C } = this; nor[k] = Math.round(N[j] * 127); nor[k + 1] = Math.round(N[j + 1] * 127); nor[k + 2] = Math.round(N[j + 2] * 127); col[k] = C[j] * 65535 + 0.5; col[k + 1] = C[j + 1] * 65535 + 0.5; col[k + 2] = C[j + 2] * 65535 + 0.5; col[k + 3] = 65535; }
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(nor, 4, true)); g.setAttribute('color', new BufferAttribute(col, 4, true));
    if (this.uv.some((x) => x !== 0)) g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.idx);
    return g;
  }
}
const NONE = new Float32Array(0); function free(this: BufferAttribute) { this.array = NONE; }
/** For shapes that never change: once the graphics card has them, the copy in memory is let go. The page reloads if the card loses its own (main.ts). */
export function handOver(...roots: Object3D[]) {
  for (const r of roots) r.traverse((o) => { if (!(o instanceof Mesh) || o instanceof InstancedMesh || o.userData.moves) return; const g = o.geometry as BufferGeometry; if (!g.boundingSphere) g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])]) (a as BufferAttribute).onUpload(free); });
}
