// The close-up track on the screen: takes the squares near.ts has worked out, keeps those around the eye, and moves the tongues of the turnouts.
import {
  BufferAttribute,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  RepeatWrapping,
  Sphere,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Group,
} from 'three';
import { Builder, handOver, wrap } from '../builder.ts';
import { SIDE, type Moving, type Near } from './near.ts';
import { beam, STEEL } from './rails.ts';
import { GAUGE } from './turnout.ts';

const LOCKED = '#35b27c',
  MOVING = '#ffd45e';
/** Broken stone seen from above, a little brown from the brakes. */
export const stones = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a39c91';
  g.fillRect(0, 0, 256, 256);
  let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    TONE = ['#d3cdc3', '#c0b9ae', '#e0dbd2', '#b0a89d', '#cbc1b4', '#bab0a2', '#ebe7e0', '#c4bdb4'];
  for (let i = 0; i < 1700; i++) {
    const x = r() * 256,
      y = r() * 256,
      a = r() * 6.3,
      w = 3 + r() * 4.5,
      n = 5 + Math.floor(r() * 2),
      hex = TONE[Math.floor(r() * TONE.length)];
    for (const [dx, dy] of [
      [0, 0],
      [256, 0],
      [-256, 0],
      [0, 256],
      [0, -256],
    ]) {
      if (x + dx < -9 || x + dx > 265 || y + dy < -9 || y + dy > 265) continue;
      const path = (k: number, ox: number, oy: number) => {
        g.beginPath();
        for (let j = 0; j < n; j++) {
          const q = a + (j / n) * 6.283,
            l = w * k * (0.75 + 0.25 * Math.cos(j * 2.4 + a));
          g.lineTo(x + dx + ox + Math.cos(q) * l, y + dy + oy + Math.sin(q) * l * 0.8);
        }
        g.closePath();
        g.fill();
      };
      g.fillStyle = 'rgba(80,70,60,0.36)';
      path(1.08, 0.8, 1);
      g.fillStyle = hex;
      path(1, 0, 0);
      g.fillStyle = 'rgba(255,255,255,0.14)';
      path(0.55, -0.7, -0.8);
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  return t;
};
/** One sleeper lying across a track that runs along x: concrete with a waist, or timber. Clips hold the rails. */
const sleeper = (wood: boolean): BufferGeometry => {
  const b = new Builder(),
    H = GAUGE / 2 + 0.033,
    T = 0.147;
  if (wood) beam(b, { p: [0, 0, 0], n: [0, 1], len: 2.1 }, 0.2, 0.02, T, STEEL.timber, '#4f3f33');
  else {
    for (const k of [1, -1])
      beam(b, { p: [0, k * 0.665, 0], n: [0, 1], len: 0.77 }, 0.23, 0.02, T, '#d0ccc2', '#aca79d');
    beam(b, { p: [0, 0, 0], n: [0, 1], len: 0.58 }, 0.19, 0.02, T - 0.022, '#c8c4ba', '#a6a197');
  }
  for (const k of [1, -1])
    for (const s of [1, -1]) {
      const y = k * H + s * 0.1;
      b.quad(
        [-0.055, y - 0.035, T],
        [0.055, y - 0.035, T],
        [0.04, y - 0.018, T + 0.045],
        [-0.04, y - 0.018, T + 0.045],
        '#3d3a37',
      );
      b.quad(
        [0.055, y + 0.035, T],
        [-0.055, y + 0.035, T],
        [-0.04, y + 0.018, T + 0.045],
        [0.04, y + 0.018, T + 0.045],
        '#3d3a37',
      );
      b.quad(
        [-0.04, y - 0.018, T + 0.045],
        [0.04, y - 0.018, T + 0.045],
        [0.04, y + 0.018, T + 0.045],
        [-0.04, y + 0.018, T + 0.045],
        '#55504b',
      );
    }
  return b.geometry()!;
};
const shared: { pc?: BufferGeometry; wood?: BufferGeometry } = {};

type Swing = Moving & { pos: number; tint: string };
interface Built {
  on: Mesh[];
  moving: Swing[];
  mesh: Mesh | null;
}
interface Square {
  x: number;
  y: number;
  built: Built | null;
  /** Asked for, and not there yet. */ asked: object | null;
}

export class Tracks {
  private squares: Square[];
  private home = new Map<number, Square>();
  private ask: (i: number, done: (n: Near) => void) => void;
  private group: Group;
  private under: Group;
  constructor(
    grid: { x: number; y: number; t: number[] }[],
    ask: (i: number, done: (n: Near) => void) => void,
    group: Group,
    under: Group,
  ) {
    this.ask = ask;
    this.group = group;
    this.under = under;
    this.squares = grid.map(({ x, y, t }) => {
      const q: Square = { x, y, built: null, asked: null };
      for (const i of t) this.home.set(i, q);
      return q;
    });
  }
  /** Keeps what is within `range` metres of `eye` on the screen, and asks for what is missing: the nearest first, a few at a time. */
  keep(eye: number[], range: number) {
    const near = this.squares.map((q, i) => ({
      q,
      i,
      d: Math.max(0, Math.hypot(q.x - eye[0], q.y - eye[1]) - SIDE * 0.6),
    }));
    let open = 0;
    for (const { q, d } of near) {
      if (d > range + 90) {
        q.asked = null;
        if (q.built) {
          for (const m of q.built.on) {
            m.removeFromParent();
            if (m instanceof InstancedMesh) m.dispose();
            else m.geometry.dispose();
          }
          q.built = null;
        }
      }
      if (q.asked) open++;
    }
    if (open < 3)
      for (const { q, i } of near
        .filter((x) => !x.q.built && !x.q.asked && x.d < range)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3 - open)) {
        const mark = (q.asked = {});
        this.ask(i, (n) => {
          if (q.asked !== mark) return;
          q.asked = null;
          q.built = this.raise(n);
        });
      }
  }
  private raise(n: Near): Built {
    const out: Built = { on: [], moving: n.moving.map((m) => ({ ...m, pos: -1, tint: '' })), mesh: null },
      add = (m: Mesh, k: string, deep: boolean, keep: boolean) => {
        m.userData = { k, near: true, keep };
        (deep ? this.under : this.group).add(m);
        out.on.push(m);
        return m;
      };
    for (const { wood, keep, at, ball } of n.ties) {
      const i = new InstancedMesh(
        wood ? (shared.wood ??= sleeper(true)) : (shared.pc ??= sleeper(false)),
        undefined,
        0,
      );
      i.instanceMatrix = new InstancedBufferAttribute(at, 16);
      i.count = at.length / 16;
      i.boundingSphere = new Sphere(new Vector3(ball[0], ball[1], ball[2]), ball[3]);
      add(i, 'rail', false, keep);
    }
    for (const p of n.parts) add(new Mesh(wrap(p.raw)), p.k, p.deep, p.keep);
    if (n.tongues) {
      out.mesh = add(new Mesh(wrap(n.tongues.raw)), 'rail', n.tongues.deep, n.tongues.keep);
      out.mesh.userData.moves = true;
      out.mesh.frustumCulled = false;
      for (const m of out.moving) this.place(out.mesh, m, 0, '');
    }
    handOver(...out.on);
    return out;
  }
  private c = new Color();
  private place(mesh: Mesh, m: Swing, pos: number, tint: string) {
    if (m.pos === pos && m.tint === tint) return;
    const P = mesh.geometry.getAttribute('position') as BufferAttribute,
      A = P.array as Float32Array,
      k = m.from * 3;
    const last = m.order.length - 1;
    for (let i = 0; i < m.base.length; i++)
      A[k + i] =
        m.base[i] + m.go[i] * (m.pair ? Math.max(0, Math.min(1, pos * last - m.pair[Math.floor(i / 3)])) : pos);
    for (const s of m.spin) {
      const a = (pos * Math.PI) / 2,
        cs = Math.cos(a),
        sn = Math.sin(a);
      for (let i = s.from; i < s.from + s.n; i++) {
        const x = m.base[i * 3] - s.x,
          y = m.base[i * 3 + 1] - s.y;
        A[k + i * 3] = s.x + x * cs - y * sn;
        A[k + i * 3 + 1] = s.y + x * sn + y * cs;
      }
    }
    P.addUpdateRange(k, m.base.length);
    P.needsUpdate = true;
    if (m.tint !== tint) {
      const C = mesh.geometry.getAttribute('color') as BufferAttribute;
      this.c.set(tint || STEEL.top);
      for (const v of m.tops) C.setXYZ(v, this.c.r, this.c.g, this.c.b);
      C.needsUpdate = true;
    }
    m.pos = pos;
    m.tint = tint;
  }
  /** Sets a switch that is in sight: `pos` 0 for the first leg of the station file up to 1 for the last. */
  set(i: number, pos: number, locked: boolean, moving: boolean) {
    const b = this.home.get(i)?.built,
      m = b?.moving.find((x) => x.t === i);
    if (b?.mesh && m) {
      const x = m.order.indexOf(Math.floor(pos)),
        y = m.order.indexOf(Math.ceil(pos)),
        k = (x + (y - x) * (pos - Math.floor(pos))) / (m.order.length - 1);
      this.place(b.mesh, m, k, moving ? MOVING : locked ? LOCKED : '');
    }
  }
  get ready() {
    let n = 0;
    for (const q of this.squares) if (q.built) n++;
    return n;
  }
}
