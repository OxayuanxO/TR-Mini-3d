// Trees near the eye: those OpenStreetMap has one by one at stations, and a wood wherever the base map shows one. Where in a wood each tree stands is
// made up (a fixed scatter, so it never changes), but none stands on tracks, platforms, roads, houses or water.
import {
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  type Scene as Stage,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Map as MapLibre } from 'maplibre-gl';
import scenes from '../../../data/scene.json' with { type: 'json' };
import { mx, my, type Zone } from './zone.ts';

type V = [number, number];
/** One metre in mercator units, taken the same everywhere so that the grid of the scatter never shifts. */
const M = 1 / (40075016.686 * Math.cos((23.7 * Math.PI) / 180)),
  CELL = 120 * M,
  STEP = 9.6 * M,
  MOST = 5200,
  NEAR = 420,
  RAIL = 13;
export interface Patch {
  box: [number, number, number, number];
  rings: V[][];
}
export interface Way {
  a: V;
  b: V;
  w: number;
}
const hash = (i: number, j: number, k: number) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const patch = (rings: V[][]): Patch => {
  const box: Patch['box'] = [9, 9, -9, -9];
  for (const [x, y] of rings[0]) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return { box, rings };
};
const inside = (p: Patch, x: number, y: number) => {
  if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) return false;
  let on = false;
  for (const r of p.rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0])
        on = !on;
  return on;
};
const meets = (b: Patch['box'], x: number, y: number, s: number, pad = 0) =>
  b[0] < x + s + pad && b[2] > x - pad && b[1] < y + s + pad && b[3] > y - pad;
const near = (w: Way, x: number, y: number) => {
  const dx = w.b[0] - w.a[0],
    dy = w.b[1] - w.a[1],
    t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (y - w.a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - w.a[0] - dx * t, y - w.a[1] - dy * t) < w.w;
};
/** The trees of one square of the grid: x, y, size and a random number for each. */
export function plant(i: number, j: number, woods: Patch[], ways: Way[], solid: Patch[]): number[] {
  const x0 = i * CELL,
    y0 = j * CELL,
    out: number[] = [],
    W = woods.filter((p) => meets(p.box, x0, y0, CELL));
  if (!W.length) return out;
  const L = ways.filter((w) =>
      meets(
        [Math.min(w.a[0], w.b[0]), Math.min(w.a[1], w.b[1]), Math.max(w.a[0], w.b[0]), Math.max(w.a[1], w.b[1])],
        x0,
        y0,
        CELL,
        w.w,
      ),
    ),
    S = solid.filter((p) => meets(p.box, x0, y0, CELL));
  const n = Math.round(CELL / STEP);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      const u = i * n + a,
        v = j * n + b,
        x = x0 + (a + 0.5 + (hash(u, v, 1) - 0.5) * 0.8) * STEP,
        y = y0 + (b + 0.5 + (hash(u, v, 2) - 0.5) * 0.8) * STEP;
      if (W.some((p) => inside(p, x, y)) && !L.some((w) => near(w, x, y)) && !S.some((p) => inside(p, x, y)))
        out.push(x, y, 0.72 + hash(u, v, 3) * 0.6, hash(u, v, 4));
    }
  return out;
}
/** A broad-leaved tree eight metres high: some seventy triangles, or `fine` some four hundred for the few that stand close by. */
function tree(fine: boolean) {
  const pos: number[] = [],
    nor: number[] = [],
    col: number[] = [],
    bark = new Color('#7d6d5b'),
    side = fine ? 7 : 5;
  const add = (
    g: BufferGeometry,
    paint: (x: number, y: number, z: number, n: number[]) => [number, number, number, number],
  ) => {
    const f = g.index ? g.toNonIndexed() : g,
      p = f.getAttribute('position'),
      n = f.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const at = [p.getX(i), p.getY(i), p.getZ(i)],
        no = [n.getX(i), n.getY(i), n.getZ(i)],
        c = paint(at[0], at[1], at[2], no);
      pos.push(...at);
      nor.push(...no);
      col.push(c[0] * c[3], c[1] * c[3], c[2] * c[3]);
    }
    g.dispose();
    f.dispose();
  };
  add(new CylinderGeometry(0.12, 0.24, 3.6, side, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.8), () => [
    bark.r,
    bark.g,
    bark.b,
    1,
  ]);
  const lobes = fine
    ? [
        [0.1, 0, 4.5, 2.3],
        [-1.2, 0.7, 4.9, 1.5],
        [1.1, -0.9, 5.2, 1.5],
        [0.2, 0.6, 6.5, 1.6],
        [0.5, 1.3, 4.6, 1.3],
      ]
    : [
        [0.1, 0, 4.6, 2.5],
        [-0.9, 0.6, 5.7, 1.7],
        [0.8, -0.5, 6.3, 1.6],
      ];
  // leaves are lit as one round crown, not lobe by lobe, and are darker below
  lobes.forEach(([x, y, z, r], k) =>
    add(
      new IcosahedronGeometry(r, fine ? 1 : 0)
        .rotateZ(k * 1.3)
        .rotateX(k * 0.7)
        .scale(1, 1, 0.88)
        .translate(x, y, z),
      (px, py, pz, n) => {
        const own = [px - x, py - y, pz - z],
          all = [px, py, pz - 4.6],
          u = Math.hypot(...own) || 1,
          w = Math.hypot(...all) || 1;
        let l = 0;
        for (let i = 0; i < 3; i++) {
          n[i] = (own[i] / u) * 0.62 + (all[i] / w) * 0.38;
          l += n[i] ** 2;
        }
        for (let i = 0; i < 3; i++) n[i] /= Math.sqrt(l);
        const s =
          0.72 +
          0.34 * Math.min(1, Math.max(0, (pz - 2.4) / 4.6)) +
          (hash(Math.round(px * 40), Math.round(py * 40), Math.round(pz * 40)) - 0.5) * 0.09;
        return [1, 1, 1, s];
      },
    ),
  );
  const g = new BufferGeometry();
  for (const [k, v] of [
    ['position', pos],
    ['normal', nor],
    ['color', col],
  ] as const)
    g.setAttribute(k, new BufferAttribute(new Float32Array(v), 3));
  return g;
}
const GREENS = ['#86a87c', '#95b482', '#7a9d76', '#a3bd8c', '#8dad8a'].map((c) => new Color(c));
export class Trees {
  private map: MapLibre;
  /** Simple trees far off, finer ones around the eye. */ private mesh: InstancedMesh;
  private close: InstancedMesh;
  private wide = { value: 100 };
  private grown = { value: 1 };
  private plain = tree(false);
  private fine = tree(true);
  private eye = { value: [0, 0] };
  private cells = new Map<string, { n: number; t: number[] }>();
  private stamp = 1;
  private seen = 0;
  private round = 0;
  private asked = 0;
  private shown = '';
  private home: V = [0, 0];
  private unit = 1;
  private woods: Patch[] = [];
  private roads: Way[] = [];
  private solid: Patch[] = [];
  private rails: Way[] = [];
  private decks: Patch[] = [];
  private lone: number[] = [];
  private known = '';
  private readonly heard: (e: { sourceId?: string; tile?: unknown }) => void;
  constructor(stage: Stage, map: MapLibre) {
    this.map = map;
    const m = new MeshLambertMaterial({ vertexColors: true });
    // trees shrink away towards the edge of the circle they are drawn in, so that none pops up
    m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
      s.uniforms.wide = this.wide;
      s.uniforms.eyeAt = this.eye;
      s.uniforms.grown = this.grown;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float wide; uniform float grown; uniform vec2 eyeAt;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed *= clamp((wide - distance(instanceMatrix[3].xy, eyeAt)) / (wide * 0.22), 0.0, 1.0) * vec3(0.4 + 0.6 * grown, 0.4 + 0.6 * grown, grown);',
        );
    };
    m.customProgramCacheKey = () => 'tree';
    this.mesh = new InstancedMesh(this.plain, m, MOST);
    this.close = new InstancedMesh(this.fine, m, NEAR);
    for (const x of [this.mesh, this.close]) {
      x.count = 0;
      x.frustumCulled = false;
      x.visible = false;
      stage.add(x);
    }
    this.heard = (e) => {
      if (e.sourceId === 'omt' && e.tile) this.stamp++;
    };
    map.on('sourcedata', this.heard as never);
  }
  /** What the base map shows around here now: woods, roads, houses, water. */
  private look() {
    const { map } = this,
      get = (layer: string, filter?: unknown) =>
        map.querySourceFeatures('omt', { sourceLayer: layer, ...(filter ? { filter: filter as never } : {}) }),
      at = (p: number[]): V => [mx(p[0]), my(p[1])];
    const areas = (l: string, f?: unknown) =>
      get(l, f).flatMap(({ geometry: g }) =>
        (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).map(
          (r: number[][][]) => patch(r.map((q) => q.map(at))),
        ),
      );
    this.woods = areas('landcover', ['==', ['get', 'class'], 'wood']);
    this.solid = this.woods.length ? [...areas('building'), ...areas('water')] : [];
    this.roads = [];
    if (this.woods.length)
      for (const { geometry: g, properties: q } of get('transportation', ['!=', ['get', 'class'], 'rail'])) {
        if (q.brunnel === 'tunnel') continue;
        const w = (/motorway|trunk/.test(q.class) ? 12 : /primary|secondary/.test(q.class) ? 9 : 6) * M;
        for (const l of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [])
          for (let i = 1; i < l.length; i++) this.roads.push({ a: at(l[i - 1]), b: at(l[i]), w });
      }
  }
  /** Tracks, platforms and single trees of the stations that are drawn. */
  private railway(zones: Iterable<Zone>) {
    this.rails = [];
    this.decks = [];
    this.lone = [];
    const done = new Set<number>();
    for (const z of zones) {
      for (const [id, l] of z.edges) {
        if (done.has(id)) continue;
        done.add(id);
        for (let i = 3; i < l.p.length; i += 3)
          if (l.p[i + 2] > -7) this.rails.push({ a: [l.p[i - 3], l.p[i - 2]], b: [l.p[i], l.p[i + 1]], w: RAIL * M });
      }
      for (const p of z.f.platforms) if (p.z > -3) this.decks.push(patch([p.p.map(([a, b]) => [mx(a), my(b)] as V)]));
      for (const [lon, lat] of (scenes as unknown as Record<string, { trees?: V[] }>)[z.code]?.trees ?? [])
        this.lone.push(
          mx(lon),
          my(lat),
          0.55 + hash(Math.round(lon * 1e6), Math.round(lat * 1e6), 5) * 0.35,
          hash(Math.round(lon * 1e6), Math.round(lat * 1e6), 6),
        );
    }
    this.round++;
  }
  /** `eye` in mercator units, `reach` in metres (0 or less hides the trees), `grown` 0 to 1 how high they stand. True while there is more to plant. */
  update(
    eye: V,
    reach: number,
    zones: Map<string, { zone: Zone }>,
    origin: { x: number; y: number; u: number },
    thrift: number,
    grown = 1,
    now = performance.now(),
  ): boolean {
    this.grown.value = grown;
    const { mesh, close } = this;
    mesh.visible = close.visible = reach > 0;
    if (reach <= 0) return false;
    const known = [...zones.keys()].join();
    if (known !== this.known) {
      this.known = known;
      this.railway([...zones.values()].map((d) => d.zone));
    }
    if (this.stamp !== this.seen && now - this.asked > 500 && this.map.areTilesLoaded()) {
      this.asked = now;
      this.seen = this.stamp;
      this.look();
      this.round++;
    }
    const R = reach * M,
      i0 = Math.floor((eye[0] - R) / CELL),
      i1 = Math.floor((eye[0] + R) / CELL),
      j0 = Math.floor((eye[1] - R) / CELL),
      j1 = Math.floor((eye[1] + R) / CELL),
      start = performance.now();
    let left = false,
      ways: Way[] | null = null,
      hard: Patch[] | null = null;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = `${i},${j}`,
          was = this.cells.get(k);
        if (
          was?.n === this.round ||
          Math.hypot(
            Math.max(0, Math.abs((i + 0.5) * CELL - eye[0]) - CELL / 2),
            Math.max(0, Math.abs((j + 0.5) * CELL - eye[1]) - CELL / 2),
          ) > R
        )
          continue;
        if (performance.now() - start > 4) {
          left = true;
          continue;
        }
        const t = plant(
          i,
          j,
          this.woods,
          (ways ??= [...this.rails, ...this.roads]),
          (hard ??= [...this.decks, ...this.solid]),
        );
        this.cells.set(k, { n: this.round, t: t.length || !was ? t : was.t }); // a tile that has gone since takes no trees with it
      }
    const half = CELL / 2,
      key = `${Math.floor(eye[0] / half)},${Math.floor(eye[1] / half)},${i0},${j0},${i1},${j1},${this.round},${left ? this.cells.size : ''},${thrift.toFixed(1)}`;
    if (key !== this.shown) {
      this.shown = key;
      this.home = [i0 * CELL, j0 * CELL];
      this.unit = origin.u;
      if (this.cells.size > 900)
        for (const k of this.cells.keys()) {
          const [i, j] = k.split(',').map(Number);
          if (Math.abs((i + 0.5) * CELL - eye[0]) > 2 * R + CELL || Math.abs((j + 0.5) * CELL - eye[1]) > 2 * R + CELL)
            this.cells.delete(k);
        }
      const all: number[][] = [this.lone];
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const c = this.cells.get(`${i},${j}`);
          if (c?.t.length) all.push(c.t);
        }
      const total = all.reduce((n, t) => n + t.length / 4, 0),
        share = Math.min(1, MOST / thrift / Math.max(1, total)),
        m = new Matrix4(),
        c = new Color();
      let n = 0,
        near = 0;
      for (const t of all)
        for (let i = 0; i < t.length; i += 4) {
          const q = t[i + 3];
          if (q > share && t !== this.lone) continue;
          const s = t[i + 2] * (1 + (1 - share) * 0.25),
            a = q * 40,
            cs = Math.cos(a) * s,
            sn = Math.sin(a) * s;
          m.set(
            cs,
            -sn,
            0,
            (t[i] - this.home[0]) / this.unit,
            sn,
            cs,
            0,
            -(t[i + 1] - this.home[1]) / this.unit,
            0,
            0,
            s * (0.85 + ((q * 7) % 1) * 0.35),
            0,
            0,
            0,
            0,
            1,
          );
          c.copy(GREENS[Math.floor(q * 97) % GREENS.length]);
          if (
            near < NEAR / thrift &&
            Math.abs(t[i] - eye[0]) < 1.1 * half &&
            Math.abs(t[i + 1] - eye[1]) < 1.1 * half
          ) {
            close.setMatrixAt(near, m);
            close.setColorAt(near++, c);
          } else if (n < MOST) {
            mesh.setMatrixAt(n, m);
            mesh.setColorAt(n++, c);
          }
        }
      mesh.count = n;
      close.count = near;
      for (const x of [mesh, close]) {
        x.instanceMatrix.needsUpdate = true;
        if (x.instanceColor) x.instanceColor.needsUpdate = true;
      }
    }
    for (const x of [mesh, close]) {
      x.position.set((this.home[0] - origin.x) / origin.u, -(this.home[1] - origin.y) / origin.u, 0);
      x.scale.setScalar(this.unit / origin.u);
      x.scale.z = 1;
      x.visible = x.count > 0;
    }
    this.eye.value = [(eye[0] - this.home[0]) / this.unit, -(eye[1] - this.home[1]) / this.unit];
    this.wide.value = reach;
    return left || this.stamp !== this.seen;
  }
  dispose() {
    this.map.off('sourcedata', this.heard as never);
    this.plain.dispose();
    this.fine.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
    this.mesh.dispose();
    this.close.dispose();
  }
}
