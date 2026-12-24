// Gathers triangles into one mesh.
import { BufferAttribute, BufferGeometry, Color, Mesh, ShapeUtils, Vector2, type Material } from 'three';
import { at, type Line, type Origin, type P3 } from './zone.ts';

export class Builder {
  pos: number[] = []; col: number[] = []; uv: number[] = []; nor: number[] = []; idx: number[] = [];
  private c = new Color();
  /** Flat band along a line. `off` shifts it sideways (left positive). */
  ribbon(l: Line, o: Origin, w: number, dz: number, hex: string, off = 0, from = 0, to = l.len) {
    const pts: { p: P3; s: number }[] = [{ p: at(l, from, [0, 0, 0]), s: from }];
    for (let i = 0; i < l.cum.length; i++) if (l.cum[i] > from + 0.05 && l.cum[i] < to - 0.05) pts.push({ p: [l.p[i * 3], l.p[i * 3 + 1], l.p[i * 3 + 2]], s: l.cum[i] });
    pts.push({ p: at(l, to, [0, 0, 0]), s: to });
    const q = pts.map(({ p }) => o.local(p)), base = this.pos.length / 3;
    this.c.set(hex);
    q.forEach((p, i) => {
      const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
      for (const k of [off + w, off - w]) { this.pos.push(p[0] + nx * k, p[1] + ny * k, p[2] + dz); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(k === off + w ? 0 : 1, pts[i].s / 2.6); }
      if (i) { const n = base + i * 2; this.idx.push(n - 2, n - 1, n, n - 1, n + 1, n); }
    });
  }
  /** Flat band along the middle of a track, `w` metres to each side. */
  band(m: { s: number; p: number[]; n: number[] }[], w: number, dz: number, hex: string) {
    const base = this.pos.length / 3; this.c.set(hex);
    m.forEach((q, i) => { for (const k of [w, -w]) { this.pos.push(q.p[0] + q.n[0] * k, q.p[1] + q.n[1] * k, q.p[2] + dz); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(k > 0 ? 0 : 1, q.s / 2.6); } if (i) { const n = base + i * 2; this.idx.push(n - 2, n - 1, n, n - 1, n + 1, n); } });
  }
  quad(a: number[], b: number[], c: number[], d: number[], hex: string, uv?: number[]) {
    const n = this.pos.length / 3, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...k) || 1;
    this.c.set(hex);
    for (const [i, p] of [a, b, c, d].entries()) { this.pos.push(p[0], p[1], p[2]); this.nor.push(k[0] / l, k[1] / l, k[2] / l); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(uv?.[i * 2] ?? 0, uv?.[i * 2 + 1] ?? 0); }
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  slab(ring: number[][], z: number, h: number, top: string, side: string) {
    if (ring.length > 2 && Math.hypot(ring[0][0] - ring.at(-1)![0], ring[0][1] - ring.at(-1)![1]) < 0.01) ring = ring.slice(0, -1);
    const n = this.pos.length / 3;
    this.c.set(top);
    for (const p of ring) { this.pos.push(p[0], p[1], z + h); this.nor.push(0, 0, 1); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(0, 0); }
    for (const t of ShapeUtils.triangulateShape(ring.map((p) => new Vector2(p[0], p[1])), [])) this.idx.push(n + t[0], n + t[1], n + t[2]);
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; this.quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h], side); });
  }
  mesh(m: Material): Mesh | null { const g = this.geometry(); return g && new Mesh(g, m); }
  geometry(): BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.idx);
    return g;
  }
}
