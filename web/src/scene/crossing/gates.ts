// Level crossings in the 3D view: puts the equipment in place, draws the road, and moves arms and lamps for the trains that come.
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { layout, type Crossing, type Item, type Layout } from '../../../../shared/crossing.ts';
import { depot as cars, wrap, type Depot } from '../cars/depot.ts';
import { Kit, type Raw } from '../cars/kit.ts';
import type { Lod } from '../cars/stock.ts';
import { getJson } from '../../core/http.ts';
import { Builder } from '../builder.ts';
import { Origin } from '../zone.ts';
import { mx, my, type Zone } from '../zone.ts';
import { Boards, FACES, type Put } from './faces.ts';
import { arm, cabinet, camera, gate, hut, jersey, LAMP, machine, mast, PIVOT, post, stake, stopSign } from './parts.ts';
import { heightOf, panels, roadOf, roadPaints } from './road.ts';
import { limitBoard, nameBoard, sheet } from './sheet.ts';

type P3 = [number, number, number];
/** What a crossing shows: how far the arms are down over the lanes towards the tracks and behind them, whether it warns, and which ways trains come (1 = towards the left of the road). */
export interface Shut {
  lamp: boolean;
  entry: number;
  exit: number;
  up: boolean;
  down: boolean;
}
interface Built {
  c: Crossing;
  i: number;
  o: Origin;
  g: Group;
  plan: Layout;
  /** Places of its things, in metres east and north of its middle. */ at: { q: Item; m: Matrix4 }[];
  names: { m: Matrix4[]; limits: Matrix4[]; made: boolean; made_: (Mesh | Texture)[] };
}
const UPRIGHT = (84 * Math.PI) / 180,
  TALL: Partial<Record<Item['k'], (k: Kit) => void>> = {
    mast,
    cabinet,
    camera,
    stake,
    jersey,
    hut,
    name: (k) => post(k, 3.1, true),
    warn: (k) => post(k, 3.0, false),
  };
/** Turns a part into its mirror image: left and right change places, and faces still look outwards. */
const mirror = (r: Raw): Raw => {
  for (let i = 1; i < r.position.length; i += 3) r.position[i] = -r.position[i];
  for (let i = 1; i < r.normal.length; i += 4) r.normal[i] = -r.normal[i];
  for (let i = 0; i < r.index.length; i += 3) {
    const t = r.index[i];
    r.index[i] = r.index[i + 1];
    r.index[i + 1] = t;
  }
  return r;
};

interface Pool {
  mesh: InstancedMesh;
  n: number;
  cap: number;
}
/** Draws one part many times over. */
class Stamps {
  private pools = new Map<string, Pool>();
  private shapes = new Map<string, BufferGeometry>();
  private root: Object3D;
  constructor(root: Object3D) {
    this.root = root;
  }
  begin() {
    for (const p of this.pools.values()) p.n = 0;
  }
  put(key: string, make: () => BufferGeometry, mat: Material, m: Matrix4) {
    let p = this.pools.get(key);
    if (!p || p.n >= p.cap) {
      const cap = p ? p.cap * 2 : 16,
        was = p;
      let src = this.shapes.get(key);
      if (!src) {
        src = make();
        this.shapes.set(key, src);
      }
      const g = new BufferGeometry();
      g.setIndex(src.index);
      for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
      if (src.getAttribute('fx')) g.setAttribute('ends', new InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      const mesh = new InstancedMesh(g, mat, cap);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      if (was) {
        mesh.instanceMatrix.array.set(was.mesh.instanceMatrix.array);
        this.root.remove(was.mesh);
        was.mesh.dispose();
      }
      this.root.add(mesh);
      p = { mesh, n: was?.n ?? 0, cap };
      this.pools.set(key, p);
    }
    p.mesh.setMatrixAt(p.n++, m);
  }
  end() {
    for (const p of this.pools.values()) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (!p.n) continue;
      const i = p.mesh.instanceMatrix;
      i.clearUpdateRanges();
      i.addUpdateRange(0, p.n * 16);
      i.needsUpdate = true;
    }
  }
}

export class Gates {
  list: Crossing[] = [];
  /** Something arrived, so the picture has to be made again. */ onload: (() => void) | null = null;
  /** Lamps that are lit now, in metres around the point the picture was last drawn from. */ lit: P3[] = [];
  /** Crossings in view, and the closest. */ seen: { i: number; c: Crossing; px: number; p: P3 }[] = [];
  private built = new Map<number, Built>();
  private waiting = new Set<Zone>();
  private root: Object3D;
  private depot: Depot;
  private stamps: Stamps;
  private look = roadPaints();
  private rubber = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  private board = new MeshLambertMaterial({ map: null, alphaTest: 0.5 });
  private led = new MeshBasicMaterial({});
  private glass = new MeshBasicMaterial({ color: '#ff4a30' });
  private night = 0;
  private asked = false;
  private m = new Matrix4();
  private a = new Matrix4();
  private b = new Matrix4();
  constructor(root: Object3D, depot: Depot = cars()) {
    this.root = root;
    this.depot = depot;
    this.stamps = new Stamps(root);
  }
  /** The list is small and only needed close up. */
  private load() {
    if (this.asked) return;
    this.asked = true;
    getJson<{ list: Crossing[] }>('crossings.json')
      .then((f) => {
        this.list = f.list;
        this.board.map = this.board.emissiveMap = this.led.map = sheet();
        for (const z of this.waiting) this.lay(z);
        this.waiting.clear();
        this.onload?.();
      })
      .catch((e) => {
        this.asked = false;
        console.warn(e);
      });
  }
  /** Boards are made to shine back at night. */
  light(night: number) {
    this.night = night;
    this.board.emissive.setScalar(0.34 * night);
    for (const b of this.built.values())
      for (const x of b.names.made_)
        if (x instanceof Mesh) (x.material as MeshLambertMaterial).emissive.setScalar(0.34 * night);
  }

  /** Builds the crossings on the tracks of a station that has just been drawn. */
  lay(z: Zone) {
    this.load();
    if (!this.list.length) {
      this.waiting.add(z);
      return;
    }
    const on = new Map<number, number>();
    for (const e of Object.values(z.f.edges)) for (const [i] of e.x ?? []) on.set(i, (on.get(i) ?? 0) + 1);
    for (const [i, n] of on) {
      const c = this.list[i];
      if (!c || this.built.has(i) || n < c.t.length) continue;
      this.built.set(i, this.make(c, i, z));
    }
  }
  drop() {
    for (const b of this.built.values()) {
      this.root.remove(b.g);
      b.g.traverse((m) => {
        if (m instanceof Mesh) m.geometry.dispose();
      });
      for (const x of b.names.made_)
        if (!(x instanceof Mesh)) x.dispose();
        else (x.material as Material).dispose();
    }
    this.built.clear();
    this.waiting.clear();
  }
  private make(c: Crossing, i: number, z: Zone): Built {
    const o = new Origin(c.p[0], c.p[1]),
      g = new Group(),
      plan = layout(c),
      road = roadOf(c, plan),
      H = heightOf(c),
      a = (c.a * Math.PI) / 180,
      ca = Math.cos(a),
      sa = Math.sin(a),
      add = (q: BufferGeometry, m: Material, order: number) => {
        const x = new Mesh(q, m);
        x.frustumCulled = false;
        x.renderOrder = order;
        g.add(x);
      };
    add(road.asphalt, this.look.asphalt, -6);
    if (road.paint) add(road.paint, this.look.paint, -5);
    const strips = new Builder();
    panels(c, i, z, o, strips);
    const p = strips.mesh(this.rubber);
    if (p) {
      p.frustumCulled = false;
      g.add(p);
    }
    const at = plan.items.map((q) => {
      const t = a + q.turn,
        cs = Math.cos(t),
        sn = Math.sin(t),
        y = Math.max(-c.w / 2, Math.min(c.w / 2, q.y)),
        up = q.k === 'stake' ? H(q.x, y) : Math.max(0, H(q.x, y) - 0.1);
      return {
        q,
        m: new Matrix4().set(cs, -sn, 0, q.x * ca - q.y * sa, sn, cs, 0, q.x * sa + q.y * ca, 0, 0, 1, up, 0, 0, 0, 1),
      };
    });
    // boards that never move are one mesh per crossing
    const signs = new Boards(),
      names: Matrix4[] = [],
      limits: Matrix4[] = [];
    for (const { q, m } of at) {
      if (q.k === 'mast') signs.add(FACES.notice, m);
      else if (q.k === 'stop') {
        signs.add(FACES.look, m);
        if (c.e) signs.add(FACES.volts, m);
      } else if (q.k === 'warn') signs.add(FACES.warn, m);
      else if (q.k === 'camera') signs.add(FACES.near, m);
      else if (q.k === 'name') names.push(m);
      else if (q.k === 'gate') limits.push(m);
    }
    if (!signs.empty) add(signs.geometry(), this.board, 0);
    g.visible = false;
    this.root.add(g);
    return { c, i, o, g, plan, at, names: { m: names, limits, made: false, made_: [] } };
  }
  /** Name and height boards have a picture of their own, made when somebody comes close enough to read them. */
  private name(b: Built) {
    b.names.made = true;
    const put = (list: readonly Put[], at: Matrix4[], t: Texture, up = 0) => {
      const s = new Boards();
      for (const m of at) s.add(list, this.m.copy(m).multiply(this.a.makeTranslation(0, 0, up)));
      const mat = new MeshLambertMaterial({ map: t, emissiveMap: t, alphaTest: 0.5 });
      mat.emissive.setScalar(0.34 * this.night);
      const x = new Mesh(s.geometry(), mat);
      x.frustumCulled = false;
      b.g.add(x);
      b.names.made_.push(x, t);
    };
    if (b.names.m.length && b.c.n) put(FACES.name, b.names.m, nameBoard(b.c.n, b.c.km ?? null, b.c.no ?? ''));
    if (b.names.limits.length && b.c.h) put(FACES.limit, b.names.limits, limitBoard(b.c.h), b.c.h + 0.45);
  }
  private part(key: string, lod: Lod, draw: (k: Kit) => void, m: Matrix4, flip = false) {
    this.stamps.put(
      `${key}${flip ? '-' : ''}/${lod}`,
      () => {
        const k = new Kit(lod);
        draw(k);
        const r = k.raw();
        return wrap(flip ? mirror(r) : r);
      },
      this.depot.paint,
      m,
    );
  }

  /**
   * One picture. `view` tells how many pixels a metre is at a place and whether it can be seen; `shut` what each crossing is doing;
   * `beat` is which of the two lamps is lit (2 = both, for people who asked for less motion).
   */
  draw(
    origin: Origin,
    view: (p: P3, half: number) => { px: number; seen: boolean },
    shut: Map<number, Shut>,
    on: boolean,
    thrift: number,
    beat: 0 | 1 | 2,
  ) {
    this.lit = [];
    this.seen = [];
    this.moving = false;
    this.stamps.begin();
    for (const b of this.built.values()) {
      const p: P3 = [b.o.x, b.o.y, b.c.z],
        { px, seen } = on ? view(p, 24) : { px: 0, seen: false },
        show = seen && px > 0.9;
      b.g.visible = show;
      if (!show) continue;
      this.seen.push({ i: b.i, c: b.c, px, p });
      const u = b.o.u / origin.u,
        dx = (b.o.x - origin.x) / origin.u,
        dy = -(b.o.y - origin.y) / origin.u;
      b.g.position.set(dx, dy, 0);
      b.g.scale.set(u, u, 1);
      if (!b.c.g || px < 1.6) continue;
      if (px > 26 && !b.names.made) this.name(b);
      const size = px / thrift,
        lod: Lod = size > 34 ? 0 : size > 11 ? 1 : 2,
        base = this.b.makeScale(u, u, 1).setPosition(dx, dy, 0),
        s = shut.get(b.i),
        ease = (d: number) => d * d * (3 - 2 * d);
      for (const { q, m } of b.at) {
        const w = this.m.multiplyMatrices(base, m),
          make = TALL[q.k];
        if (make) this.part(q.k, lod, make, w);
        else if (q.k === 'stop') {
          const n = b.c.t.length > 1 ? 2 : 1;
          this.part(`stop${n}`, lod, (k) => stopSign(k, n), w);
        } else if (q.k === 'gate') {
          const wide = Math.round((b.c.w + 0.8) * 2) / 2,
            high = b.c.h!;
          this.part(`gate${wide}/${high}`, lod, (k) => gate(k, wide, high), w);
        } else if (q.k === 'machine') {
          const swing = s ? (q.entry ? s.entry : s.exit) : 0;
          if (swing > 0 && swing < 1) this.moving = true;
          const flip = q.hand === -1;
          this.part('machine', lod, machine, w, flip);
          const up = UPRIGHT * (1 - ease(swing)),
            cs = Math.cos(up),
            sn = Math.sin(up) * q.hand!;
          const t = this.a.set(1, 0, 0, 0, 0, cs, -sn, 0, 0, sn, cs, PIVOT, 0, 0, 0, 1).premultiply(w);
          this.part(`arm${q.len}`, lod, (k) => arm(k, q.len!), t, flip);
          if (q.entry && q.len! >= 3.5 && px > 4)
            this.stamps.put(
              'cloth',
              () => new Boards().add(FACES.cloth).geometry(),
              this.board,
              w.copy(t).multiply(this.a.makeTranslation(0, q.hand! * q.len! * 0.56, 0)),
            );
          continue;
        }
        if (q.k !== 'mast' || !s?.lamp) continue;
        // lamps in turn, and the panel with the way the train goes as seen by the driver who waits here
        const e = w.elements;
        for (const side of [1, -1] as const) {
          if (beat !== 2 && (beat === 1) !== (side === 1)) continue;
          this.stamps.put(side === 1 ? 'lampL' : 'lampR', () => lens(side), this.glass, w);
          this.lit.push([e[12] + e[4] * LAMP.y * side, e[13] + e[5] * LAMP.y * side, e[14] + LAMP.z]);
        }
        const right = q.s === 1 ? s.up : s.down,
          left = q.s === 1 ? s.down : s.up,
          way = right && left ? 'both' : right ? 'right' : 'left';
        if (px > 5) this.stamps.put(way, () => new Boards().add(FACES[way]).geometry(), this.led, w);
      }
    }
    this.stamps.end();
  }
  /** An arm in view goes up or down. */
  moving = false;
  get count() {
    return this.built.size;
  }
  /** The crossing at a point of the screen, for somebody who points at it. */
  pick(x: number, y: number, screen: (p: P3) => { x: number; y: number } | null): Crossing | null {
    let best: Crossing | null = null,
      d = 1;
    for (const s of this.seen) {
      const q = screen([s.p[0], s.p[1], s.p[2] + 1.5]);
      if (!q || !s.c.g) continue;
      const r = Math.max(14, (s.c.w / 2 + 3.5) * s.px),
        k = Math.hypot(q.x - x, q.y - y) / r;
      if (k < d) {
        d = k;
        best = s.c;
      }
    }
    return best;
  }
}
/** The red glass of one lamp, on both sides of the mast. */
const lens = (side: 1 | -1): BufferGeometry => {
  const c = new CircleGeometry(LAMP.r * 0.98, 20),
    n = c.getAttribute('position').count,
    pos: number[] = [],
    idx: number[] = [];
  for (const f of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++)
      pos.push(
        f * 0.142,
        LAMP.y * side + c.getAttribute('position').getX(i) * f,
        LAMP.z + c.getAttribute('position').getY(i),
      );
    for (const i of c.index!.array) idx.push(base + i);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  c.dispose();
  return g;
};
