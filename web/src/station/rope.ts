// A platform door made of ropes that go up and down, as 高雄 has on side B of platform 2 since November 2026. Sizes and colours are measured from
// photographs of it in service; where exactly the posts stand is an estimate (data/platform-doors.json says which is which).
import { Mesh, type Material, type MeshBasicMaterial, type ShaderMaterial } from 'three';
import { Builder } from '../builder.ts';
import { bar, Wires } from '../overhead.ts';
import { SPACING, type Face } from '../platform.ts';
import { on, rowsOf, spot, type P3, type Row } from './layout.ts';

export interface Spec {
  kind: 'rope';
  platform: string;
  side: string;
  track: number;
  length: number;
  sections: number;
}
const C = {
  post: '#dcdfdd',
  foot: '#8b9193',
  slot: '#16191a',
  trough: '#e3e5e2',
  seam: '#a9adab',
  lamp: '#fff7e2',
  red: '#a8242a',
  eye: '#1b1e20',
  rope: '#ecd21f',
  bar: '#ff5a1f',
  joint: '#c3cbd2',
  cap: '#4c7f5e',
  strap: '#b8564e',
};
/** A post: half its length along the platform, from where to where across it (in from the edge), and its height. */
export const POST = { x: 0.28, y0: 0.58, y1: 0.92, h: 2.57 };
/** Four groups of eight ropes, 6 cm apart; the last rope of one group is level with the first of the next. The lowest hangs 7 cm over the platform. */
const GROUPS = 4,
  ROPES = 8,
  GAP = 0.06,
  LOWEST = 0.07,
  HIGH = GAP * (ROPES - 1),
  THICK = 0.0055;
/** Height of the lowest rope of a group with the door shut, and of every group with it open: then all of them hang behind one another under the trough. */
export const SHUT = (g: number) => LOWEST + HIGH * (GROUPS - 1 - g),
  OPEN = 2.11;
/** How far in from the edge a group runs: each lower one a little nearer to the track. */
export const PLANE = (g: number) => 0.72 - 0.038 * g;
/** Where in a span the upright bars hold the ropes. */
const BARS = [0.21, 0.5, 0.79];
/** The strap from one bar to the next below hangs from here on the upper one to there on the lower one. */
const STRAP = [0.12, 0.3];

/** Where the posts stand, in metres along the edge: evenly, but never on one of the red lamps in the floor, which come every five metres. */
export function stands(spec: Spec, f: Face, len: number): number[] {
  const n = spec.sections * 2,
    from = Math.max(0.5, Math.min(len - spec.length - 0.5, f.reach[0] - spec.length / 2)),
    room = POST.x + 0.2;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = from + (spec.length * i) / n,
      k = Math.round(s / SPACING) * SPACING;
    return Math.abs(s - k) < room ? k + (s < k ? -room : room) : s;
  });
}

export class RopeDoor {
  readonly spec: Spec;
  readonly posts: number[];
  /** Its middle and half its length. */ readonly mid: P3;
  readonly half: number;
  private rows: Row[];
  private up = 0;
  private moving: { m: Mesh; g: number; strap: boolean }[] = [];
  /** Do the sections count up along the edge? */ private along: boolean;
  constructor(spec: Spec, f: Face) {
    this.spec = spec;
    this.rows = rowsOf(f);
    const len = this.rows[this.rows.length - 1].s;
    this.posts = stands(spec, f, len);
    this.half = spec.length / 2;
    this.mid = this.row((this.posts[0] + this.posts[this.posts.length - 1]) / 2).p;
    this.along = this.rows[this.rows.length >> 1].u[0] < 0; // section 1 is at the east end
  }
  private row(s: number): Row {
    return on({ rows: this.rows }, s);
  }
  /** Lifts the door: 0 shut, 1 open. */
  lift(v: number) {
    this.up = v;
    const z = this.mid[2],
      at = (g: number) => SHUT(g) + (OPEN - SHUT(g)) * v;
    for (const { m, g, strap } of this.moving)
      if (!strap) m.position.z = at(g) - SHUT(g);
      else {
        const a = at(g) + STRAP[0],
          b = at(g + 1) + STRAP[1];
        m.position.z = z + a;
        m.scale.z = Math.abs(a - b) < 0.01 ? 0.01 : a - b;
      }
  }
  /** Everything of it. `cover` paints the front of the posts, `ropes` the ropes. */
  make(cover: MeshBasicMaterial, ropes: ShaderMaterial): Mesh[] {
    const still = new Builder(),
      glow = new Builder(),
      front = new Builder(),
      out: Mesh[] = [],
      n = this.posts.length,
      rows = this.posts.map((s) => this.row(s));
    this.moving = [];
    // a beam between two places along the platform, and a block at one
    const beam = (
      b: Builder,
      r: Row,
      q: Row,
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      h0: number,
      h1: number,
      hex: string,
    ) => {
      const c = [
          [y0, h0],
          [y1, h0],
          [y1, h1],
          [y0, h1],
        ].map(([y, h]) => [spot(r, y, x0, h), spot(q, y, x1, h)]),
        m = [0, 1, 2].map((k) => (c[0][0][k] + c[2][1][k]) / 2);
      const side = (p: P3, o: P3, t: P3, v: P3) => {
        const a = [o[0] - p[0], o[1] - p[1], o[2] - p[2]],
          e = [v[0] - p[0], v[1] - p[1], v[2] - p[2]],
          out_ =
            (a[1] * e[2] - a[2] * e[1]) * ((p[0] + t[0]) / 2 - m[0]) +
              (a[2] * e[0] - a[0] * e[2]) * ((p[1] + t[1]) / 2 - m[1]) +
              (a[0] * e[1] - a[1] * e[0]) * ((p[2] + t[2]) / 2 - m[2]) >
            0;
        if (out_) b.quad(p, o, t, v, hex);
        else b.quad(v, t, o, p, hex);
      };
      for (let k = 0; k < 4; k++) {
        const n_ = (k + 1) % 4;
        side(c[k][0], c[k][1], c[n_][1], c[n_][0]);
      }
      for (const e of [0, 1]) side(c[0][e], c[1][e], c[2][e], c[3][e]);
    };
    const block = (
      b: Builder,
      r: Row,
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      h0: number,
      h1: number,
      hex: string,
    ) => beam(b, r, r, x0, x1, y0, y1, h0, h1, hex);
    rows.forEach((r, i) => {
      block(still, r, -POST.x, POST.x, POST.y0, POST.y1, 0.012, POST.h, C.post);
      block(still, r, -POST.x - 0.04, POST.x + 0.04, POST.y0 - 0.03, POST.y1 + 0.04, 0, 0.014, C.foot);
      for (const s of [-1, 1])
        if (i + s >= 0 && i + s < n)
          for (let g = 0; g < GROUPS; g++)
            block(
              still,
              r,
              s * POST.x - 0.003,
              s * POST.x + 0.003,
              PLANE(g) - 0.0115,
              PLANE(g) + 0.0115,
              0.03,
              POST.h - 0.03,
              C.slot,
            ); // the ropes run in slots
      const hand = r.u[0] * r.inn[1] - r.u[1] * r.inn[0] > 0 ? 1 : -1,
        [u0, v0, u1, v1] = cell(i),
        y = POST.y1 + 0.002;
      front.quad(
        spot(r, y, POST.x * hand, 0.012),
        spot(r, y, -POST.x * hand, 0.012),
        spot(r, y, -POST.x * hand, POST.h),
        spot(r, y, POST.x * hand, POST.h),
        '#ffffff',
        [u0, v0, u1, v0, u1, v1, u0, v1],
      );
    });
    for (let i = 1; i < n; i++) {
      const r = rows[i - 1],
        q = rows[i],
        long = this.posts[i] - this.posts[i - 1],
        end = POST.x + 0.005;
      // the trough over the posts, with its seams, and the light along its platform side
      beam(still, r, q, i === 1 ? -end : 0, i === n - 1 ? end : 0, 0.44, 0.76, POST.h, 2.96, C.trough);
      for (const f of [0.02, 0.35, 0.65, 0.98]) {
        const m = this.row(this.posts[i - 1] + long * f);
        block(still, m, -0.006, 0.006, 0.436, 0.764, POST.h - 0.004, 2.9, C.seam);
      }
      const lights = Math.round(long / 1.22);
      for (let j = 0; j < lights; j++) {
        const a = this.row(this.posts[i - 1] + (long * j) / lights),
          m = long / lights;
        block(still, a, 0, m, 0.76, 1.0, 2.83, 2.96, C.trough);
        glow.quad(
          spot(a, 0.79, 0.03, 2.826),
          spot(a, 0.97, 0.03, 2.826),
          spot(a, 0.97, m - 0.03, 2.826),
          spot(a, 0.79, m - 0.03, 2.826),
          C.lamp,
        );
      }
      // in the middle of the span a box with a red lamp and two sensors that look along the edge
      {
        const m = this.row(this.posts[i - 1] + long / 2),
          k = this.along ? 1 : -1;
        block(still, m, -0.65, 0.65, 0.24, 0.55, 2.42, POST.h, C.post);
        block(still, m, k * 0.14 - 0.27, k * 0.14 + 0.27, 0.55, 0.585, 2.485, 2.525, C.red);
        for (const x of [0.1, 0.55]) {
          block(still, m, -k * x - 0.09, -k * x + 0.09, 0.33, 0.5, 2.34, 2.42, C.post);
          block(still, m, -k * x - 0.06, -k * x + 0.06, 0.37, 0.49, 2.21, 2.34, C.post);
          block(still, m, -k * x - 0.022, -k * x + 0.022, 0.489, 0.493, 2.235, 2.315, C.eye);
        }
      }
    }
    const put = (b: Builder, k: 'plat' | 'tube' | null, m?: Material) => {
      for (let i = 1; i < b.n * 2 && k; i += 2) b.uv[i] = 5;
      /* how near a lamp it is, for the paint of tunnels */ const g = b.geometry();
      if (!g) return null;
      const o = new Mesh(g, m);
      o.frustumCulled = false;
      if (k) o.userData.k = k;
      else o.userData.face = true;
      out.push(o);
      return o;
    };
    put(still, 'plat');
    put(glow, 'tube');
    put(front, null, cover);
    for (let g = 0; g < GROUPS; g++) {
      const w = new Wires(),
        b = new Builder(),
        y = PLANE(g),
        z0 = SHUT(g);
      for (let i = 1; i < n; i++) {
        for (let k = 0; k < ROPES; k++)
          w.add(spot(rows[i - 1], y, POST.x, z0 + k * GAP), spot(rows[i], y, -POST.x, z0 + k * GAP), C.rope, THICK);
        for (const f of BARS) {
          const m = this.row(this.posts[i - 1] + (this.posts[i] - this.posts[i - 1]) * f),
            p = (h0: number, h1: number, x: number, d: number, hex: string) =>
              block(b, m, -x, x, y - d, y + d, z0 + h0, z0 + h1, hex);
          p(-0.012, 0.203, 0.014, 0.011, C.bar);
          p(0.203, 0.217, 0.01, 0.008, C.joint);
          p(0.217, HIGH + 0.012, 0.014, 0.011, C.bar);
          p(HIGH + 0.012, HIGH + 0.022, 0.008, 0.008, C.cap);
        }
      }
      const m = w.mesh(ropes);
      if (m) {
        out.push(m);
        this.moving.push({ m, g, strap: false });
      }
      const o = put(b, 'plat');
      if (o) this.moving.push({ m: o, g, strap: false });
      if (g < GROUPS - 1) {
        // straps: a unit high, drawn out or pushed together as the groups move
        const s = new Builder();
        for (let i = 1; i < n; i++)
          for (const f of BARS) {
            const m = this.row(this.posts[i - 1] + (this.posts[i] - this.posts[i - 1]) * f),
              at = (t: number): P3 => {
                const q = spot(m, y - 0.038 * t, 0.024 + 0.018 * Math.sin(Math.PI * t));
                return [q[0], q[1], -t];
              };
            for (let j = 0; j < 5; j++) bar(s, at(j / 5), at((j + 1) / 5), 0.0075, C.strap);
          }
        const q = put(s, 'plat');
        if (q) this.moving.push({ m: q, g, strap: true });
      }
    }
    this.lift(this.up);
    return out;
  }
  /** What the plates on the posts say, in the order of `posts`: one inside a section, one for each section between two. As read from the platform, left first. */
  labels(): string[][] {
    const { platform: p, side: s, sections } = this.spec,
      name = (k: number) => (k < 1 || k > sections ? [] : [`${p}${s}-${k}`]),
      list = this.posts.map((_, i) => (i % 2 ? [`${p}${s}-${(i + 1) / 2}-C1`] : [...name(i / 2), ...name(i / 2 + 1)]));
    return this.along ? list : list.reverse();
  }
}
/** The fronts of the posts are painted side by side on one sheet: this many across, each so many points wide and high. */
export const SHEET = { across: 15, w: 136, h: 512, W: 2048, H: 1024 };
const cell = (i: number): [number, number, number, number] => {
  const x = i % SHEET.across,
    y = Math.floor(i / SHEET.across),
    { w, h, W, H } = SHEET;
  return [(x * w + 1) / W, 1 - ((y + 1) * h - 1) / H, ((x + 1) * w - 1) / W, 1 - (y * h + 1) / H];
};
