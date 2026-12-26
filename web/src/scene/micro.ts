// The close-up view: tracks, switches, platforms and full-length trains as a three.js layer inside the map.
import { ZOOM } from '../../../shared/config.ts';
import type { Light } from '../map/sky.ts';
import { flatten, flatTracks } from './flat.ts';
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Camera,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  ShapeUtils,
  type Object3D,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import type { CustomLayerInterface, Map as MapLibre } from 'maplibre-gl';
import { lift, roll } from '../../../shared/cant.ts';
import { timeAt, type Call } from '../../../shared/model/engine.ts';
import { CLEAR, closed as shutFor, half, LEAD, LEAD_KEPT, type Crossing } from '../../../shared/crossing.ts';
import { Gates, type Shut } from './crossing/gates.ts';
import type { Active, Data, Kind, Run } from '../core/data.ts';
import { kindInfo } from '../core/data.ts';
import { Builder, handOver, wrap } from './builder.ts';
import { Drafts } from './draft/drafts.ts';
import { bytes, SQUARE, type Base, type Box, type Paint, type Shape } from './draft/shape.ts';
import { at, mx, my, Origin, unit, Zones, type Half, type Leg, type Line, type Zone } from './zone.ts';
import { depot } from './cars/depot.ts';
import { Fleet } from './cars/fleet.ts';
import { Lamps } from './cars/lamps.ts';
import { Lineside } from './lineside.ts';
import { strung, wirePaint } from './overhead.ts';
import { BEAM, EYE, GLOW, inTunnel } from './tunnel.ts';
import { setNight } from './cars/material.ts';
import { Signs } from './signs.ts';
import {
  DOOR_TIME,
  facesOf,
  hasStaff,
  ROPE_TIME,
  ropesUp,
  standAt,
  standing,
  WARN,
  warns,
  type Face,
} from './platform.ts';
import { isEngine, numbers, STOCK, type Lod } from './cars/stock.ts';
import type { Around, Inside } from './ride/inside.ts';
import { shapeOf } from './pids/which.ts';
import { legOf, turnsAt, wayOf, type Way } from './way.ts';
import { endsOf, headlights, type End } from './headlamp.ts';
import { Mids } from './track/mid.ts';
import { stones, Tracks } from './track/show.ts';
import { platformOf } from '../../../shared/model/yard.ts';
import type { Faces, Station } from './station/build.ts';
import type { Near } from './track/near.ts';
import type { Board } from './station/words.ts';
import { Trees } from './trees.ts';
import type { Rolling } from '../core/rolling.ts';
import type { Course } from '../map/course.ts';

type P3 = [number, number, number];
/** A train set as it stands on the track, front first. */
interface Car_ {
  id: string;
  flip: boolean;
  len: number;
  /** Number painted on it, empty for locomotives and vans. */ no: string;
}
interface Consist {
  units: Car_[];
  len: number;
}
export const MICRO_ZOOM = ZOOM.near;
const inRing = (r: number[][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0])
      hit = !hit;
  return hit;
};
/** Depth squeeze: keeps everything below the ground inside the depth range (MapLibre's near/far ratio needs less than 0.987). */
const DEPTH = 0.97;
/** 0 when only icons are shown, 1 when the 3D trains have taken over. */
export const microMix = (z: number) => Math.max(0, Math.min(1, (z - MICRO_ZOOM) / 0.7));
export interface Shown {
  a: Active;
  head: P3;
  mid: P3;
  tail: P3;
  code: string | null;
  track: number;
  len: number;
  /** How far its doors are open, 0 to 1. */ doors: number;
  /** Any point of the train, in metres from its rear. */ along: (d: number, o: P3) => P3;
}

/** Walls below the ground are seen from the track side only, so the near one never hides the trains. */
const INNER = FrontSide;
const ballast = () => {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 64);
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) {
    const v = 200 + Math.floor(r() * 55);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 64, r() * 64, 2, 2);
  }
  g.fillStyle = '#a49f98';
  for (let i = 0; i < 4; i++) g.fillRect(11, i * 16 + 5, 42, 5); // four sleepers per 2.6 m
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  return t;
};

/** A flat line whose half width in metres can change with the zoom, so that it stays visible from further out. */
const ribbonPaint = (opacity: number) => {
  const m = new MeshBasicMaterial({ transparent: true, opacity, side: DoubleSide }),
    wide = { value: 0.34 };
  m.userData.wide = wide;
  m.onBeforeCompile = (s) => {
    s.uniforms.wide = wide;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', 'attribute vec2 side; uniform float wide;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy += side * wide;');
  };
  m.customProgramCacheKey = () => 'ribbon';
  return m;
};

interface Tongue {
  key: string;
  pos: number;
  want: number;
  locked: boolean;
  angles: number[];
  p: P3;
  /** Drawn from this file: another file may know the same switch. */ mine: boolean;
}
interface Drawn {
  /** Code of the station; with a number behind it for a patch. */ key: string;
  /** By what name the worker knows it. */ id: number;
  /** Outline of everything below the ground, in metres. */ reach: Box;
  zone: Zone;
  o: Origin;
  group: Group;
  under: Group;
  tongues: Tongue[];
  mesh: InstancedMesh | null;
  dirty: boolean;
  /** Rails and turnouts, in detail when near. */ track: Tracks;
  mids: Mids;
  /** Tracks drawn with this station, not with one next to it. */ own: number[];
  /** Some of its tracks went away with a station next to it. */ holes: boolean;
  /** What stands on the platforms. */ station: Station | null;
  /** Platform edges, and the unlit lamps standing on them. */ faces: Face[];
  posts: Mesh[];
  /** The overhead line, in squares that are only drawn when near enough. Not there until someone comes close. */ line:
    { x: number; y: number; on: Object3D[] }[] | null;
  /** What of its tunnels only shows from a train. */ inner: Object3D[] | null;
  /** When each of the two was last wanted, ms; 0 for not now. */ want: { line: number; inner: number };
  /** Outline of its own tracks. */ span: Box;
  /** Bytes on the graphics card. */ heavy: { base: number; line: number; inner: number };
}
const MB = 1e6;
/** Metres from a place to an outline. */
const gap = ([x, y]: number[], [x0, y0, x1, y1]: Box) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
/** A train at crossing `i`, on its way from call `j`: when it starts the alarm and when it is clear, on its own clock; `up` = towards the left of the road. */
export interface Meet {
  i: number;
  j: number;
  on: number;
  off: number;
  up: boolean;
}

export class Micro implements CustomLayerInterface {
  id = 'micro';
  type = 'custom' as const;
  renderingMode = '3d' as const;
  zones = new Zones();
  shown: Shown[] = [];
  /** Something in view moved in the last picture: a train, a door, the arm of a crossing, the tongues of a turnout, or text that can be read. */
  lively = false;
  /** Ground fade: 0 = normal, 1 = see-through. */
  glass = false;
  highlight: { code: string; track: number } | null = null;
  /** Looking out of the cab of this train (its run key). */
  cabin: string | null = null;
  /** Riding in that train: 0 in the driver's cab, 1 at a window on the left, -1 on the right. */
  seat: 1 | -1 | 0 = 0;
  /** The car around the passenger, once it is built, and what it needs for the next picture. */
  private room: { key: string; in: Inside } | null = null;
  private rooms: typeof import('./ride/inside.ts') | null = null;
  private wanted = false;
  private riding: { turn: Matrix4; eye: P3; a: Around } | null = null;
  get inside() {
    return this.room?.in ?? null;
  }
  /** Drawn last of all, over the finished picture of the outside. */
  readonly top = {
    id: 'ride',
    type: 'custom' as const,
    renderingMode: '3d' as const,
    render: () => {
      const r = this.riding,
        i = this.inside;
      if (!r || !i || !this.scene.visible) return;
      this.renderer.resetState();
      i.draw(this.renderer, this.matrix, r.turn, r.eye, r.a);
    },
  };
  private map!: MapLibre;
  private renderer!: WebGLRenderer;
  private scene = new Scene();
  private camera: Camera = new PerspectiveCamera();
  private drawn = new Map<string, Drawn>();
  private owned = new Set<number>();
  private depot = depot();
  private fleet = new Fleet(this.scene, this.depot);
  private consists = new Map<string, Consist>();
  private bends = new Map<string, boolean>();
  private odd = new Map<string, { i: number; odd: boolean }>();
  private main: Matrix4 | null = null;
  /** Above 1, cars switch to simpler models sooner. Rises by itself when frames take too long. */
  thrift = 1;
  /** Something finished loading, so the picture has to be made again. */ stale = true;
  private floor = 1;
  /** ms between pictures, smoothed. */ pace = 0;
  private last = 0;
  private held = 0;
  private drew = false;
  private matrix = new Matrix4();
  private origin = new Origin(121, 23.7);
  private solid!: Record<Paint, Material>;
  private ghost!: Record<Paint, Material>;
  /** What lies below the ground while the ground is not see-through. */ private faint!: Record<Paint, Material>;
  /** For the inside of a tunnel, seen from the cab. */ private dark!: Record<Paint, Material>;
  private tongueMat!: Material;
  private data: Data;
  private rolling: Rolling;
  /** Stations opened since the tracks were mapped (shared/grow.ts): the tracks run on through them. */ private fresh: Set<string>;
  private bare = (c: string) => this.fresh.has(c);
  constructor(data: Data, rolling: Rolling) {
    this.data = data;
    this.rolling = rolling;
    this.fresh = new Set(data.net.data.stations.flatMap((s) => (s.bare ? [s.c] : [])));
    this.signs = new Signs(this.scene, this.depot.look.eye);
    this.gates = new Gates(this.scene);
    this.gates.onload = () => {
      this.stale = true;
    };
    this.zones.onload = () => {
      this.stale = true;
    };
    this.drafts.onready = () => {
      this.stale = true;
    };
    this.depot.onready(() => {
      this.stale = true;
    });
    if (matchMedia('(pointer: coarse)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4)
      this.thrift = this.floor = 1.6;
  }
  /** The set of a train in running order. `back` = the car with the highest number leads. A locomotive goes to the front either way; the coaches behind it keep their places. */
  private consist(id: string, back: boolean): Consist {
    const key = `${id}${back ? '/b' : ''}`,
      hit = this.consists.get(key);
    if (hit) return hit;
    const set = this.rolling.sets[id];
    const nums = numbers(set.cars, set.nums);
    let units: Car_[] = set.cars.map((c, i) => {
      const flip = c[0] === '!',
        car = flip ? c.slice(1) : c;
      return { id: car, flip: flip !== (back && !(set.hauled && i === 0)), len: STOCK[car].len, no: nums[i] };
    });
    if (back) units = set.hauled ? [units[0], ...units.slice(1).reverse()] : units.reverse();
    const out = { units, len: units.reduce((n, u) => n + u.len, 0) };
    this.consists.set(key, out);
    return out;
  }
  /** Has the train changed direction an odd number of times by call i? */
  private turned(run: Run, i: number, k: Int8Array): boolean {
    const was = this.odd.get(run.key);
    if (was?.i === i) return was.odd;
    const c = run.train.calls;
    let odd = false;
    for (let j = 1; j <= i && j < c.length - 1; j++) {
      const key = `${c[j - 1].c}>${c[j].c}>${c[j + 1].c}`;
      if (!this.bends.has(key) && this.zones.get(c[j].c)) this.bends.set(key, this.turns(run, j, k));
      if (this.bends.get(key)) odd = !odd;
    }
    if (this.zones.get(c[i].c)) {
      if (this.odd.size > 400) this.odd.clear();
      this.odd.set(run.key, { i, odd });
    }
    return odd;
  }
  /** Pixels per metre at a point on the map, and whether a car there is in view. */
  private view(p: P3, half: number): { px: number; seen: boolean } {
    if (!this.main) return { px: 0, seen: true };
    const e = this.main.elements,
      [x, y] = p,
      z = (p[2] + this.lift) * this.origin.u,
      w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (w <= 0) return { px: 0, seen: false };
    const px = (this.centreW / w) * this.scale,
      c = this.map.getCanvas(),
      mx_ = (half * px * 2) / c.clientWidth + 0.05,
      my_ = (half * px * 2) / c.clientHeight + 0.05;
    return {
      px,
      seen:
        Math.abs((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) < 1 + mx_ &&
        Math.abs((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) < 1 + my_,
    };
  }
  private centreW = 1;
  private scale = 1;
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.debug.checkShaderErrors = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV; // asking after every shader makes the page wait for the graphics card
    this.scene.add(this.ambient, this.sun);
    const tex = ballast(),
      heap = stones(),
      make = (o: number) => {
        const x = o < 1 ? { transparent: true, opacity: o, depthWrite: false } : {};
        return {
          roof: new MeshLambertMaterial({
            vertexColors: true,
            side: DoubleSide,
            transparent: true,
            opacity: 0.3 * o,
            depthWrite: false,
          }),
          stone: new MeshLambertMaterial({ map: heap, vertexColors: true, side: DoubleSide, ...x }),
          bed: new MeshLambertMaterial({ map: tex, vertexColors: true, side: DoubleSide, ...x }),
          rail: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }),
          plat: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }),
          wall: new MeshLambertMaterial({ vertexColors: true, side: INNER, ...x }),
          lid: new MeshLambertMaterial({ vertexColors: true, side: INNER, ...x }),
          hall: new MeshLambertMaterial({ vertexColors: true, side: INNER, ...x }),
          tube: new MeshBasicMaterial({ vertexColors: true, ...x }),
        };
      };
    this.solid = make(1);
    this.ghost = make(0.22);
    this.faint = make(0.5);
    this.dark = {
      roof: inTunnel(null),
      stone: inTunnel(heap),
      bed: inTunnel(tex),
      rail: inTunnel(null),
      plat: inTunnel(null, DoubleSide, false, true),
      hall: inTunnel(null, INNER, false, true),
      wall: inTunnel(null, INNER),
      lid: inTunnel(null, INNER),
      tube: inTunnel(null, DoubleSide, true),
    };
    this.tongueMat = new MeshBasicMaterial({ color: '#ffffff' });
  }
  private sun = new DirectionalLight('#ffffff', 2.1);
  private ambient = new AmbientLight('#ffffff', 1.75);
  private lamps = new Lamps(this.scene);
  private night = 0;
  private low = 0;
  private full = { sun: 2.1, sky: 1.75 };
  /** Lights the scene for a moment of the day: the sun where it stands, its colour when low, a blue half-dark at night with lamps and platforms lit. */
  light(l: Light) {
    const a = (l.az * Math.PI) / 180,
      h = Math.max(22, l.alt) * (Math.PI / 180),
      n = l.night;
    this.night = n;
    this.low = l.low;
    this.sun.position.set(Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h));
    this.sun.color
      .set('#ffffff')
      .lerp(new Color('#ffb072'), l.low * 0.7)
      .lerp(new Color('#a9c0e6'), n);
    this.full.sun = (2.1 - 1.5 * n) * l.dim;
    this.ambient.color
      .set('#ffffff')
      .lerp(new Color('#ffdcc2'), l.low * 0.4)
      .lerp(new Color('#b4c6e4'), n);
    this.full.sky = (1.75 - 1.0 * n) * l.dim;
    setNight(this.depot.look, n, l.low);
    this.gates.light(n);
    for (const set of [this.solid, this.ghost, this.faint])
      if (set) (set.plat as MeshLambertMaterial).emissive.set('#ffc56e').multiplyScalar(0.2 * n);
    this.stale = true;
  }
  private drafts = new Drafts();
  private count = 0;
  /** A station that is being worked out, and a part of one. */ private base = 0;
  private part = false;
  /** Shapes that wait for their turn on the graphics card. */ private queue: { size: number; put: () => void }[] = [];
  /** Asks for the tracks of a station. `patch`: only those that went away with another station (see `away`), next to what is drawn already. */
  private start(z: Zone, patch: boolean) {
    const own = [...z.edges]
        .filter(([id, l]) => !this.owned.has(id) && !z.guests.has(id) && l.len >= 0.1)
        .map(([id]) => id),
      id = (this.base = ++this.count);
    for (const e of own) this.owned.add(e);
    this.drafts.ask({ id, code: z.code, own, patch, do: 'base' }, z, (r) => {
      this.base = 0;
      if (r.do === 'base') this.lay(id, z, own, patch, r);
    });
  }
  /** The meshes of a shape. */
  private show(d: Drawn, x: Shape): Mesh {
    const m = x.wire
      ? strung(x.wire, this.wirePaint)
      : new Mesh(wrap(x.raw!), x.k === 'street' ? this.street : this.solid[x.k as Paint]);
    m.userData = x.k === 'street' || x.k === 'wire' ? { ...x.mark } : { k: x.k, ...x.mark };
    if (x.k === 'street') m.renderOrder = -40;
    m.frustumCulled = !!x.mark?.cull;
    handOver(m);
    (x.deep ? d.under : d.group).add(m);
    return m;
  }
  private lay(id: number, z: Zone, own: number[], patch: boolean, r: Base) {
    const o = new Origin(z.f.base[0], z.f.base[1]),
      group = new Group(),
      under = new Group(),
      mine = new Set(own),
      key = patch ? `${z.code}+${++this.patches}` : z.code;
    // Switch tongues: a pointer that swings to the leg that is set.
    const tongues = z.f.switches.map((s): Tongue => {
      // the pointer is for a view from further off; close by the real tongues move (track/near.ts)
      const p = o.local([mx(s.p[0]), my(s.p[1]), s.z]);
      const angles = s.legs.map((leg) => {
        const l = z.edges.get(leg >> 1),
          q = l ? o.local(at(l, leg & 1 ? Math.max(0, l.len - 14) : Math.min(l.len, 14), [0, 0, 0])) : p;
        return Math.atan2(q[1] - p[1], q[0] - p[0]);
      });
      return { key: `${s.stem}`, pos: 0, want: 0, locked: false, angles, p, mine: mine.has(s.stem >> 1) };
    });
    let mesh: InstancedMesh | null = null;
    if (tongues.length) {
      const b = new Builder();
      b.slab(
        [
          [0, -0.42],
          [11, -0.16],
          [11, 0.16],
          [0, 0.42],
        ],
        0.4,
        0.14,
        '#ffffff',
        '#ffffff',
      );
      mesh = new InstancedMesh(b.mesh(this.tongueMat)!.geometry, this.tongueMat, tongues.length);
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    const near = (i: number, done: (n: Near) => void) =>
      this.drafts.ask({ id, code: z.code, own, patch, do: 'near', i }, z, (r) => {
        if (r.do === 'near') done(r.near);
      });
    const d: Drawn = {
      key,
      id,
      reach: r.reach,
      span: r.span,
      zone: z,
      o,
      group,
      under,
      tongues,
      mesh,
      dirty: true,
      track: new Tracks(r.grid, near, group, under),
      mids: new Mids(z, o),
      station: null,
      faces: patch ? [] : facesOf(z),
      posts: [],
      line: null,
      inner: null,
      want: { line: 0, inner: 0 },
      own,
      holes: false,
      heavy: { base: bytes(r.shapes), line: 0, inner: 0 },
    };
    this.scene.add(group, under);
    if (!patch) this.gates.lay(z);
    this.drawn.set(key, d);
    for (const x of r.shapes)
      this.queue.push({
        size: bytes([x]),
        put: () => {
          if (this.drawn.get(key) !== d) return;
          const m = this.show(d, x);
          if (x.mark?.post) d.posts.push(m);
        },
      });
  }
  /** Asks for the overhead line of a station, or for what only shows of its tunnels from a train. */
  private more(d: Drawn, part: 'line' | 'inner') {
    this.part = true;
    this.drafts.ask(
      { id: d.id, code: d.zone.code, own: d.own, patch: d.key !== d.zone.code, do: part },
      d.zone,
      (r) => {
        this.part = false;
        if (r.do !== part || this.drawn.get(d.key) !== d) return;
        d.heavy[part] = bytes(r.shapes);
        if (part === 'inner') {
          const all: Object3D[] = (d.inner = []);
          for (const x of r.shapes)
            this.queue.push({
              size: bytes([x]),
              put: () => {
                if (d.inner === all) all.push(this.show(d, x));
              },
            });
          return;
        }
        const all: NonNullable<Drawn['line']> = (d.line = []);
        for (const x of r.shapes)
          this.queue.push({
            size: bytes([x]),
            put: () => {
              if (d.line !== all) return;
              const m = this.show(d, x);
              m.visible = false;
              const [X, Y] = x.at!,
                q = all.find((v) => v.x === X && v.y === Y);
              if (q) q.on.push(m);
              else all.push({ x: X, y: Y, on: [m] });
            },
          });
      },
    );
  }
  /** Puts waiting shapes on the screen, so many bytes at a time: a large station all at once would be felt. */
  private unload(most: number) {
    let n = 0;
    while (this.queue.length && n < most) {
      const q = this.queue.shift()!;
      q.put();
      n += q.size;
    }
    if (this.queue.length) this.stale = true;
  }
  /** Still bringing something in. */
  get busy() {
    return this.base > 0 || this.part || this.queue.length > 0;
  }
  /** Does it need the next picture for that, or only wait for the worker? */
  get pressing() {
    return this.queue.length > 0 || this.drafts.due;
  }
  /** Takes such a part away again. */
  private strip(d: Drawn, part: 'line' | 'inner') {
    const all = part === 'line' ? (d.line?.flatMap((q) => q.on) ?? []) : (d.inner ?? []);
    for (const m of all) {
      m.removeFromParent();
      (m as Mesh).geometry.dispose();
    }
    d[part] = null;
    d.heavy[part] = 0;
  }
  private kit: typeof import('./station/build.ts') | null = null;
  private asked = false;
  private signsOn: Faces = new Map();
  private lines: { lines: Data['net']['data']['lines']; en: Data['net']['stations'] } | null = null;
  /** What stands on the platforms comes in a file of its own, once the first station is in sight. */
  private furnish(d: Drawn): boolean {
    if (!this.kit) {
      if (!this.asked) {
        this.asked = true;
        void import('./station/build.ts').then(
          (k) => {
            this.kit = k;
            this.stale = true;
          },
          () => {
            this.asked = false;
          },
        );
      }
      return false;
    }
    const { net } = this.data;
    this.lines ??= { lines: net.data.lines, en: net.stations };
    d.station = new this.kit.Station(
      d.zone,
      d.o,
      d.faces,
      d.mids,
      {
        lines: this.lines,
        en: this.lines.en,
        ref: (c, t) => platformOf(this.data.yards[c]?.t[t])?.split('・')[0] ?? null,
      },
      this.signsOn,
      this.ropePaint,
    );
    d.station.coarse((b, k) => {
      const m = b.mesh(this.solid[k]);
      if (m) {
        m.frustumCulled = false;
        m.userData.k = k;
        if (k === 'roof') m.renderOrder = 4;
        d.group.add(m);
      }
    });
    return true;
  }
  /** What the displays on the platforms show, by station and track; set by the page. */ feed:
    ((code: string, track: number) => Board) | null = null;
  private told = 0;
  /** Two displays in each picture, in turns: all of them at once would be felt. */
  private displays(now: number) {
    if (!this.feed) return;
    const all = [...this.signsOn.values()].filter((f) => f.screen);
    for (let i = 0; i < Math.min(2, all.length); i++) {
      const f = all[this.told++ % all.length];
      f.screen!.tick({ board: this.feed(f.code!, f.track!), ms: now, still: this.calm.matches });
    }
    for (const f of all) f.screen!.roll?.(now);
    if (all.length && this.scale > 26) this.lively = true;
  } // close enough to see their text run
  private wirePaint = wirePaint();
  /** Ropes of platform doors: many side by side, so that further off each may only show as much as it covers. */ private ropePaint =
    this.thin();
  /** Which trains near here have their headlights on. */ private lit = new Map<string, boolean>();
  /** The level crossings. */ gates: Gates;
  private signs: Signs;
  private swing = new Map<string, number>();
  /** No flashing for people who asked for less motion. */ private calm = matchMedia(
    '(prefers-reduced-motion: reduce)',
  );
  private thin() {
    const m = wirePaint(),
      u = this.wirePaint.uniforms;
    Object.assign(m.uniforms, { px: u.px, ratio: u.ratio, res: u.res, tint: u.tint });
    m.uniforms.far.value.set(1e6, 2e6);
    return m;
  }
  /** Platform doors go up for a train that stands there with its doors open. */
  private raise(
    trains: Active[],
    tracksOf: (r: Run) => Int8Array,
    selected: string | null,
    hidden: Set<Kind>,
    dt: number,
  ) {
    for (const d of this.drawn.values())
      for (const g of d.station?.gates ?? []) {
        let want = 0;
        for (const a of trains) {
          if (a.where.kind !== 'stop' || (hidden.has(a.run.kind) && a.run.key !== selected)) continue;
          const c = a.run.train.calls,
            i = a.where.at;
          if (c[i].c === d.zone.code && tracksOf(a.run)[i] === g.track)
            want = Math.max(want, ropesUp(c[i], a.t, i === 0, i === c.length - 1, this.kept(a)));
        }
        const was = g.up ?? want,
          step = Math.max(dt / ROPE_TIME, 0) * 1.6;
        g.up = was + Math.sign(want - was) * Math.min(Math.abs(want - was), step);
        g.door.lift(g.up);
        if (g.up !== want) this.lively = true; // no jump when a train is taken away or held
      }
  }
  /** Is this train being kept where it is, rather than running to its timetable? */
  private kept(a: Active) {
    return (this.data.rate?.(a.run) ?? 1) < 0.2;
  }
  /** The platform a train stands at: which side of it, going the way it leaves (or came, at its last station). */
  /** The side a train opens its doors on at call i, going forwards: 1 left, -1 right, 0 when its platform is not known yet. */
  doorSide(a: Active, i: number, k: Int8Array): 1 | -1 | 0 {
    return this.berth(a, i, k)?.side ?? 0;
  }
  private berth(a: Active, i: number, k: Int8Array): { face: Face; side: 1 | -1; same: boolean } | null {
    const c = a.run.train.calls,
      d = this.drawn.get(c[i].c),
      face = d?.faces.find((f) => f.track === k[i]);
    if (!face) return null;
    const { f } = d!.zone,
      r =
        i < c.length - 1
          ? f.out[c[i + 1].c + (c[i + 1].alt ? '~' : '')]?.[k[i]]
          : f.in[c[i - 1]?.c + (c[i].alt ? '~' : '')]?.[k[i]];
    if (!r) return null;
    const same = r[0] === face.dir;
    return { face, side: (same ? face.side : -face.side) as 1 | -1, same };
  }
  /** Turns on the red edge lights for every train about to come in (until it stands) or run through (until its tail is past), not for leaving; and the departure light for one ready to leave. */
  private light_(
    trains: Active[],
    tracksOf: (r: Run) => Int8Array,
    selected: string | null,
    hidden: Set<Kind>,
    zoom: number,
    running: boolean,
    cab: boolean,
    depth: number,
  ) {
    const done = () => this.signs.end(this.centreW * this.scale, this.map.getPixelRatio(), cab);
    this.signs.begin();
    if (zoom < ZOOM.station) return done();
    const red = new Map<Face, Drawn>(),
      green = new Map<Face, { d: Drawn; end: 0 | 1 }>(),
      lit = !running || this.calm.matches || performance.now() % 1000 < 560;
    for (const a of trains) {
      if (hidden.has(a.run.kind) && a.run.key !== selected) continue;
      const { calls } = a.run.train,
        { where: w, t } = a,
        i = w.kind === 'run' ? w.from : w.at;
      let k: Int8Array | null = null;
      for (let j = i; j < calls.length && (j === i || calls[j].arr - t < WARN); j++) {
        const d = this.drawn.get(calls[j].c);
        if (!d?.faces.length) continue;
        k ??= tracksOf(a.run);
        const edges = d.faces.filter((f) => f.track === k![j]);
        if (!edges.length || this.kept(a)) continue;
        if (warns(calls, w, t, j, this.consist(this.rolling.of(a.run).id, false).len / 2 + Math.max(...edges[0].reach)))
          for (const f of edges) red.set(f, d);
        if (
          j === i &&
          i < calls.length - 1 &&
          hasStaff(d.zone.code) &&
          (w.kind === 'stop'
            ? standing(calls[i], t, i === 0, false).go
            : !calls[i].pass && !calls[i].hold && t - calls[i].dep < 6)
        )
          this.ready(green, a, i, k, d); // stays on while it pulls away
      }
    }
    const put = (d: Drawn, p: P3, up: number, colour: 'red' | 'green') => {
      const deep = p[2] < 0.2,
        u = d.o.u / this.origin.u;
      if (cab && depth < -2.5 !== deep) return;
      this.signs.add(
        (d.o.x - this.origin.x) / this.origin.u + p[0] * u,
        -(d.o.y - this.origin.y) / this.origin.u + p[1] * u,
        p[2] + up,
        colour,
        deep && !this.glass && !cab ? 0.35 : 1,
      );
    };
    if (lit) for (const [f, d] of red) if (f.warned) for (const p of f.spots) put(d, p, 0.06, 'red');
    if (!cab || depth > -2.5) for (const [x, y, z] of this.gates.lit) this.signs.add(x, y, z, 'red');
    for (const [f, { d, end }] of green) {
      const p = f.ends[end],
        [ux, uy] = f.way[end],
        k = end ? -0.2 : 0.2;
      put(d, [p[0] + ux * k, p[1] + uy * k, p[2]], 2.2, 'green');
    }
    done();
  }
  /** Unseen, but hides what lies below the street beside a ramp. */
  private street = new MeshBasicMaterial({ colorWrite: false, side: INNER });
  private ready(to: Map<Face, { d: Drawn; end: 0 | 1 }>, a: Active, i: number, k: Int8Array, d: Drawn) {
    const b = this.berth(a, i, k);
    if (b) to.set(b.face, { d, end: b.same ? 1 : 0 });
  }
  /** How far the doors of a train are open, moving at the pace of real doors, and on which side: above 0 left, below 0 right. */
  private doors(a: Active, i: number, k: Int8Array, dt: number): number {
    const c = a.run.train.calls,
      b = a.where.kind === 'stop' ? this.berth(a, i, k) : null,
      want = b && standing(c[i], a.t, i === 0, i === c.length - 1, this.kept(a)).open ? 1 : 0,
      was = this.swing.get(a.run.key) ?? want,
      now = a.where.kind === 'run' ? 0 : was + Math.sign(want - was) * Math.min(Math.abs(want - was), dt / DOOR_TIME);
    if (this.swing.size > 600) this.swing.clear();
    this.swing.set(a.run.key, now);
    return b ? now * b.side : 0;
  }
  /** Which stations to have ready: those in view and everything next to them. */
  private ensure() {
    const b = this.map.getBounds(),
      pad = 0.012,
      seen: string[] = [],
      c = this.map.getCenter();
    for (const s of this.data.net.data.stations)
      if (
        s.p[0] > b.getWest() - pad &&
        s.p[0] < b.getEast() + pad &&
        s.p[1] > b.getSouth() - pad &&
        s.p[1] < b.getNorth() + pad
      )
        seen.push(s.c);
    let near = '',
      d = Infinity;
    for (const s of this.data.net.data.stations) {
      const v = Math.hypot((s.p[0] - c.lng) * 0.916, s.p[1] - c.lat);
      if (v < d) {
        d = v;
        near = s.c;
      }
    }
    seen.sort((p, q) => Number(q === near) - Number(p === near));
    const list = new Set([near, ...seen.slice(0, 14)]);
    for (const s of [...list])
      for (const n of this.data.net.neighbours(s)) {
        list.add(n);
        if (this.bare(n)) for (const x of this.data.net.neighbours(n)) list.add(x);
      }
    for (const s of this.fresh) list.delete(s);
    this.zones.want(list);
    this.drafts.take(!this.drawn.has(near) ? 30 : this.cabin ? 3 : 6);
    if (!this.base && this.weight > this.most) this.tidy(list, c.lng, c.lat);
    // one station at a time, the nearest first; the worker takes half a second for one with many tracks on a slow phone
    if (!this.base)
      for (const s of list) {
        const z = this.zones.get(s),
          d = this.drawn.get(s);
        if (z && (!d || d.holes)) {
          if (d) d.holes = false;
          this.start(d?.zone ?? z, !!d);
          break;
        }
      }
    // and of what is only wanted near by, the nearest too
    if (!this.part) {
      let best: Drawn | null = null,
        part: 'line' | 'inner' = 'line',
        first = Infinity;
      for (const d of this.drawn.values())
        for (const k of ['inner', 'line'] as const)
          if (d.want[k] && !d[k]) {
            const m = gap(d.o.local([mx(c.lng), my(c.lat), 0]), d.span) + (k === 'line' ? 1 : 0);
            if (m < first) {
              first = m;
              best = d;
              part = k;
            }
          }
      if (best) this.more(best, part);
    }
    this.unload((this.cabin ? 1 : 3) * MB);
    this.nearest = near;
    this.nearestKm = d * 111;
  }
  /** Goes on with what is being made, for so many milliseconds. */
  private hand = matchMedia('(pointer: coarse)').matches;
  /** How much of the graphics card the stations may take, in bytes: a browser on a phone closes a page that takes too much. */
  private most = (this.hand ? 60 : 120) * MB;
  get weight() {
    let n = 0;
    for (const d of this.drawn.values()) n += d.heavy.base + d.heavy.line + d.heavy.inner;
    return n;
  }
  private aside = 0;
  private swept = 0;
  /** When the last picture was laid out. */ private placed = 0;
  /** Lets go of what has not been looked at for a while: parts that only show from close by, and most stations once the whole country is in view again. */
  private sweep(now: number) {
    const live = this.scene.visible;
    if (!live) {
      this.drafts.take(6);
      this.unload(Infinity);
    }
    if (this.base || now - this.swept < 1000) return;
    this.swept = now; // a station still being made would leave its tracks to nobody
    for (const d of this.drawn.values())
      for (const k of ['line', 'inner'] as const)
        if (d[k] && live && this.placed - d.want[k] > 12_000) this.strip(d, k); // by the last picture, not by the clock: while nothing moves none are made
    this.drafts.rest(now, 12_000);
    if (live) {
      this.aside = 0;
      return;
    }
    this.aside ||= now;
    if (now - this.aside > 75_000) this.zones.tidy(8);
    if (now - this.aside < 15_000 || !this.drawn.size) return;
    for (const d of this.drawn.values()) {
      d.want.line = d.want.inner = 0;
      for (const k of ['line', 'inner'] as const) if (d[k]) this.strip(d, k);
      d.track.keep([0, 0, 0], -1e9);
      d.station?.keep([0, 0, 0], -1e9, d.group, d.under);
    }
    const c = this.map.getCenter(),
      was = this.most;
    if (this.weight > was / 5) {
      this.most = was / 5;
      this.tidy(new Set(), c.lng, c.lat);
      this.most = was;
    }
    if (this.room && !this.cabin) {
      this.room.in.dispose();
      this.room = null;
    }
  }
  private patches = 0;
  private away(d: Drawn) {
    d.station?.dispose();
    this.scene.remove(d.group, d.under);
    for (const g of [d.group, d.under])
      g.traverse((m) => {
        if (m instanceof InstancedMesh) m.dispose();
        else if (m instanceof Mesh) m.geometry.dispose();
      });
    this.drawn.delete(d.key);
    this.drafts.drop(d.id);
    for (const id of d.own) this.owned.delete(id);
    for (const x of this.drawn.values())
      if (!x.holes && x.key === x.zone.code && d.own.some((id) => x.zone.edges.has(id) && !x.zone.guests.has(id)))
        x.holes = true; // filled in when that station is next wanted
  }
  /** Lets go of the stations farthest from the view. */
  private tidy(list: Set<string>, lon: number, lat: number) {
    const far = [...this.drawn.values()]
      .filter((d) => !list.has(d.zone.code))
      .map((d) => ({ d, km: Math.hypot((d.zone.f.base[0] - lon) * 0.916, d.zone.f.base[1] - lat) }))
      .sort((a, b) => b.km - a.km);
    let left = this.weight,
      n = 0;
    for (const { d } of far) {
      if (left < this.most * 0.7) break;
      left -= d.heavy.base + d.heavy.line + d.heavy.inner;
      this.away(d);
      n++;
    }
    if (!n) return;
    this.gates.drop();
    for (const d of this.drawn.values()) if (d.key === d.zone.code) this.gates.lay(d.zone);
    this.zones.tidy(this.drawn.size + (this.hand ? 8 : 24));
  }
  /** Trains of the old timetable drawn half transparent. */
  ghosts: { a: Active; mid: P3 }[] = [];
  nearest = '';
  nearestKm = 99;
  private spot = '';
  private sunk = false;
  /** Is the railway in the middle of the map below the ground? Asks the track nearest to it, or the nearest station while none is close. */
  get deep(): boolean {
    const c = this.map.getCenter(),
      key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${this.drawn.size}`;
    if (key === this.spot) return this.sunk;
    this.spot = key;
    const x = mx(c.lng),
      y = my(c.lat),
      u = unit(c.lat);
    let best = 700,
      z = 0;
    for (const s of [this.nearest, ...this.data.net.neighbours(this.nearest)])
      for (const [id, l] of this.drawn.get(s)?.zone.edges ?? [])
        for (let i = 3; i < l.p.length; i += 3) {
          const ax = (l.p[i - 3] - x) / u,
            ay = (l.p[i - 2] - y) / u,
            dx = (l.p[i] - l.p[i - 3]) / u,
            dy = (l.p[i + 1] - l.p[i - 2]) / u,
            t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))),
            d = Math.hypot(ax + dx * t, ay + dy * t);
          if (d < best) {
            best = d;
            z = this.drawn.get(s)!.zone.f.edges[id].w?.k === 'arch' ? 0 : l.p[i - 1] + (l.p[i + 2] - l.p[i - 1]) * t;
          }
        }
    return (this.sunk =
      best < 700
        ? z < -3
        : this.nearestKm < 1.5 && (this.zones.get(this.nearest)?.f.platforms ?? []).some((p) => p.z < -3));
  }
  /** Still bringing stations in: keep drawing. */

  /** Leg i → i+1 of a train with its assigned tracks, if both station files are here. */
  private leg(run: Run, i: number, k: Int8Array): Leg | null {
    return legOf(this.zones, run.train.calls, i, k);
  }
  private turns(run: Run, i: number, k: Int8Array): boolean {
    return turnsAt(this.zones, run.train.calls, i, k);
  }
  private sampler(run: Run, a: Active, k: Int8Array): Way | null {
    return wayOf(this.zones, run.train.calls, a.where, k, this.length(run));
  }
  /** Length of a train in metres. */
  private length(run: Run) {
    return this.consist(this.rolling.of(run).id, false).len;
  }

  private passes = new Map<string, { train: object; i: number; k: Int8Array; until: number; list: Meet[] }>();
  /** The crossings around a train: when it starts the alarm of each and when it is clear of it, on its own clock. */
  private crossed(a: Active, k: Int8Array) {
    const { run, where: w } = a,
      c = run.train.calls,
      i = w.kind === 'run' ? w.from : w.at,
      now = performance.now(),
      hit = this.passes.get(run.key);
    if (hit && hit.i === i && hit.train === run.train && hit.k === k && now < hit.until) return hit.list;
    const list = this.meets(run, a, Math.min(i, c.length - 2), k);
    if (this.passes.size > 500) this.passes.clear();
    this.passes.set(run.key, { train: run.train, i, k, until: now + 1500, list });
    return list;
  }
  /** The crossings on leg `i0` of a train and on the legs before and after it. */
  private meets(run: Run, a: Active, i0: number, k: Int8Array): Meet[] {
    const c = run.train.calls,
      path = this.sampler(run, a, k),
      list: Meet[] = [],
      L = this.consist(this.rolling.of(run).id, false).len;
    if (path?.legs.some(({ l }) => l.a.cx.length || l.b.cx.length)) {
      const parts = path.legs
        .map(({ l, off }) => {
          const j = off < 0 ? i0 - 1 : off > 0 ? i0 + 1 : i0,
            alt = c[j + 1].alt ? '~' : '';
          return {
            l,
            off,
            j,
            from: off + standAt(l.a.zone, k[j], 'out', c[j + 1].c + alt, L),
            to: off + l.len + standAt(l.b.zone, k[j + 1], 'in', c[j].c + alt, L),
            leg: run.train.legs.find((q) => q.from <= j && j < q.to)!,
          };
        })
        .sort((p, q) => p.off - q.off);
      /** When the middle of the train is at `s`. */
      const when = (s: number): number => {
        for (const [n, p] of parts.entries())
          if (s <= p.to) {
            if (s < p.from) return n ? c[p.j].arr : -Infinity;
            const m = c[p.j].m + ((s - p.from) / (p.to - p.from || 1)) * (c[p.j + 1].m - c[p.j].m);
            return timeAt(p.leg, m - p.leg.m0);
          }
        return Infinity;
      };
      const p: P3 = [0, 0, 0],
        q: P3 = [0, 0, 0];
      for (const { l, off, j } of parts)
        for (const [h, start] of [
          [l.a, off],
          [l.b, off + l.a.len],
        ] as const)
          for (const x of h.cx) {
            const g = this.gates.list[x.i];
            if (!g?.g) continue;
            const X = start + x.at,
              r = half(g) + L / 2,
              turn = (g.a * Math.PI) / 180;
            path.at(X - 3, p);
            path.at(X + 3, q);
            list.push({
              i: x.i,
              j,
              on: when(X - r) - (g.g === 3 ? LEAD_KEPT : LEAD),
              off: when(X + r),
              up: -Math.sin(turn) * (q[0] - p[0]) - Math.cos(turn) * (q[1] - p[1]) > 0,
            });
          }
    }
    return list;
  }
  private users = new Map<number, { zones: number; pairs: Set<string>; ready: boolean }>();
  /** Between which neighbouring stations the trains that use a crossing run, as "from>to". `ready` once the tracks at both ends are all here; asks for those that are not. */
  waysOver(i: number): { pairs: Set<string>; ready: boolean } {
    const hit = this.users.get(i);
    if (hit?.ready && hit.zones === this.zones.version) return hit;
    const pairs = new Set<string>(),
      want = new Set<string>();
    for (const z of this.zones.all.values()) {
      const on = new Set(
        Object.entries(z.f.edges)
          .filter(([, e]) => e.x?.some((x) => x[0] === i))
          .map(([id]) => +id),
      );
      if (!on.size) continue;
      for (const nb of this.data.net.neighbours(z.code)) want.add(nb);
      for (const way of ['in', 'out'] as const)
        for (const [nb, rows] of Object.entries(z.f[way]))
          if (Object.values(rows).some((r) => r[1].some((s) => on.has(s >> 1)))) {
            const o = nb.replace('~', '');
            want.add(o);
            pairs.add(way === 'out' ? `${z.code}>${o}` : `${o}>${z.code}`);
          }
    }
    this.zones.want(want);
    const out = {
      zones: this.zones.version,
      pairs,
      ready: pairs.size > 0 && [...want].every((q) => this.zones.get(q)),
    };
    this.users.set(i, out);
    return out;
  }
  private due = new Map<string, { train: object; k: Int8Array; zones: number; hit: Meet[] }>();
  /** When a train closes crossing `i` on its way from call `j` to the next, on its own clock, wherever it is now. */
  meetAt(run: Run, j: number, i: number, k: Int8Array): Meet[] {
    const key = `${run.key}|${j}`,
      was = this.due.get(key);
    let hit = was && was.train === run.train && was.k === k && was.zones === this.zones.version ? was.hit : null;
    if (!hit) {
      hit = this.meets(
        run,
        { run, where: { kind: 'run', from: j, frac: 0, speed: 0, braking: false }, t: 0, delay: 0 },
        j,
        k,
      ).filter((x) => x.j === j);
      if (this.due.size > 3000) this.due.clear();
      this.due.set(key, { train: run.train, k, zones: this.zones.version, hit });
    }
    return hit.filter((x) => x.i === i);
  }
  /** Numbers of the trains a crossing is closed for. */
  passing(c: Crossing): string[] {
    return this.shut.get(this.gates.list.indexOf(c))?.by ?? [];
  }
  private shut = new Map<number, Shut & { by: string[] }>();
  /** What every crossing around here is doing. */
  private closed(
    trains: Active[],
    tracksOf: (r: Run) => Int8Array,
    selected: string | null,
    hidden: Set<Kind>,
  ): Map<number, Shut> {
    const out = (this.shut = new Map<number, Shut & { by: string[] }>()),
      due = new Map<number, { on: number; off: number }[]>();
    if (!this.gates.count) return out;
    for (const a of trains) {
      if (hidden.has(a.run.kind) && a.run.key !== selected) continue;
      const c = a.run.train.calls,
        i = a.where.kind === 'run' ? a.where.from : a.where.at;
      if (!this.zones.get(c[i].c) || !(this.zones.get(c[i + 1]?.c) || this.zones.get(c[i - 1]?.c))) continue;
      for (const x of this.crossed(a, tracksOf(a.run))) {
        if (a.t < x.on || a.t > x.off + 20) continue;
        const o =
          out.get(x.i) ?? out.set(x.i, { lamp: false, entry: 0, exit: 0, up: false, down: false, by: [] }).get(x.i)!;
        (due.get(x.i) ?? due.set(x.i, []).get(x.i)!).push({ on: x.on - a.t, off: x.off - a.t });
        if (a.t < x.off + CLEAR) {
          o.by.push(a.run.train.no);
          if (x.up) o.up = true;
          else o.down = true;
        }
      }
    }
    for (const [i, list] of due) Object.assign(out.get(i)!, shutFor(list));
    for (const [i, o] of out) if (!o.lamp && !o.entry && !o.exit) out.delete(i);
    return out;
  }
  /** Where the driver of a train looks from and to: mercator x/y and metres, or null while its tracks are not here yet. */
  ahead(
    a_: Active,
    k_: Int8Array,
    far: number,
  ): {
    eye: P3;
    aim: P3;
    /** How dark it is around: 0 under the sky, 1 well inside a tunnel. */ under: number;
    /** Metres to the light ahead, when in a tunnel. */ out: number;
    /** How much higher the left rail is under the first car. */ cant: number;
  } | null {
    const a = flatten(a_, this.bare),
      k = flatTracks(a_.run.train, k_, this.bare),
      path = a && this.sampler(a.run, a, k);
    if (!a || !path) return null;
    const i = a.where.kind === 'run' ? a.where.from : a.where.at,
      front =
        path.s +
        this.consist(this.rolling.of(a.run).id, (a.run.train.dir === 1) !== this.turned(a.run, i, k)).len / 2 -
        1.4;
    const shut = (s: number) => path.roof(s) % 3 !== 0;
    let roofed = 0;
    for (let d = 0; d <= 32; d++) if (shut(front - d)) roofed++;
    const under = roofed / 33; // metre by metre, so that daylight fades instead of falling in steps
    // looked for at fixed places along the track: at places that move with the train, a narrow opening would be found in one picture and missed in the next
    let out = 0;
    if (shut(front)) {
      let s = Math.ceil(front / 3) * 3;
      while (s - front < 600 && shut(s)) s += 3;
      if (s - front < 600) while (s > front && !shut(s - 0.5)) s -= 0.5;
      out = Math.min(600, s - front);
    }
    return {
      eye: path.at(front, [0, 0, 0]),
      aim: path.at(front + far, [0, 0, 0]),
      under,
      out,
      cant: path.cant(front - 8),
    };
  }
  /** The car a passenger sits in: one near the middle, with ordinary seats if there is one. Never a locomotive or a van. */
  private coach(units: Car_[]): number {
    const all = units.map((_, i) => i),
      ok = all.filter((i) => !isEngine(units[i].id) && !units[i].id.startsWith('van-')),
      plain = ok.filter(
        (i) =>
          !/-(ms|family|crew|access|bike|front|ed2?|ted)$/.test(units[i].id) &&
          !(units[i].id.startsWith('emu3000') && /^[37]$/.test(units[i].no)),
      ),
      l = plain.length ? plain : ok.length ? ok : all;
    return l[(l.length - 1) >> 1];
  }
  /** Where a passenger of a train sits and how their car stands: `turn` takes directions in the car (forwards, left, up) to the ground, `at` is where their eyes are, `eye` the same place measured in the car, `track` the track under it. */
  seated(
    a_: Active,
    k_: Int8Array,
  ): {
    n: number;
    id: string;
    no: string;
    turn: Matrix4;
    eye: P3;
    at: P3;
    track: P3;
    under: number;
    out: number;
  } | null {
    const a = flatten(a_, this.bare),
      k = flatTracks(a_.run.train, k_, this.bare),
      path = a && this.seat ? this.sampler(a.run, a, k) : null;
    if (!a || !path) return null;
    const i = a.where.kind === 'run' ? a.where.from : a.where.at,
      set = this.consist(this.rolling.of(a.run).id, (a.run.train.dir === 1) !== this.turned(a.run, i, k)),
      n = this.coach(set.units),
      u = set.units[n];
    const key = `${u.id}${u.flip ? '!' : ''}`;
    if (this.room?.key !== key) {
      if (this.rooms) {
        this.room?.in.dispose();
        this.room = { key, in: new this.rooms.Inside(u.id, u.flip, shapeOf(u.id)) };
        this.stale = true;
      } else if (!this.wanted) {
        this.wanted = true;
        void import('./ride/inside.ts').then(
          (m) => {
            this.rooms = m;
            this.stale = true;
          },
          () => {
            setTimeout(() => {
              this.wanted = false;
            }, 5000);
          },
        );
      }
    }
    let s = path.s + set.len / 2 - u.len / 2;
    for (let j = 0; j < n; j++) s -= set.units[j].len;
    const [fa, ra] = STOCK[u.id].at,
      f = u.flip ? -ra : fa,
      r = u.flip ? -fa : ra,
      B = path.at(s + r, [0, 0, 0]),
      o = new Origin(B[0] * 360 - 180, (Math.atan(Math.exp((0.5 - B[1]) * 2 * Math.PI)) * 360) / Math.PI - 90),
      turn = this.pose(
        new Matrix4(),
        o.local(path.at(s + f, [0, 0, 0])),
        o.local(B),
        -r,
        (path.cant(s + f) + path.cant(s + r)) / 2,
      );
    const eye: P3 = this.room?.key === key ? this.room.in.room.eye(this.seat as 1 | -1) : [0, this.seat * 0.9, 2.3],
      E = new Vector3(...eye).applyMatrix4(turn),
      shut = (x: number) => path.roof(x) % 3 !== 0;
    let roofed = 0;
    for (let d = -16; d <= 16; d++) if (shut(s + d)) roofed++;
    let out = 0;
    if (shut(s)) {
      out = 600;
      for (const way of [1, -1]) {
        let x = Math.ceil(s / 3) * 3;
        while ((x - s) * way < 600 && shut(x)) x += 3 * way;
        out = Math.min(out, (x - s) * way);
      }
    }
    return {
      n,
      id: u.id,
      no: u.no,
      turn,
      eye,
      at: [o.x + E.x * o.u, o.y - E.y * o.u, E.z],
      track: path.at(s, [0, 0, 0]),
      under: roofed / 33,
      out: Math.max(0, out),
    };
  }
  /** How far the picture is raised so that a cab in a tunnel stays above the map's ground, which cannot be seen from below. */
  private lift = 0;
  private side: Lineside | null = null;
  /** Called once per frame before drawing. `speed` is the clock speed, used to let switches jump when time runs fast. */
  update(
    trains: Active[],
    tracksOf: (r: Run) => Int8Array,
    selected: string | null,
    hidden: Set<Kind>,
    dt: number,
    ghosts: Active[] = [],
  ) {
    const real = new Map<Active, Active>();
    if (this.fresh.size) {
      const plain = tracksOf,
        back = new Map<object, Run>(),
        over = (l: Active[]) =>
          l.flatMap((a) => {
            const f = flatten(a, this.bare);
            if (!f) return [];
            if (f !== a) {
              real.set(f, a);
              back.set(f.run, a.run);
            }
            return [f];
          });
      trains = over(trains);
      ghosts = over(ghosts);
      tracksOf = (r) => {
        const o = back.get(r);
        return o ? flatTracks(o.train, plain(o), this.bare) : plain(r);
      };
    }
    const zoom = this.map?.getZoom() ?? 0;
    this.stale = false;
    this.shown = [];
    this.ghosts = [];
    const live = zoom >= MICRO_ZOOM - 0.2;
    this.scene.visible = live;
    this.lively = false;
    if (!live) return;
    this.placed = performance.now();
    this.ensure();
    if (this.data.turned) {
      this.zones.turned = this.data.turned();
      this.zones.keeps = this.data.keeps;
    }
    const c = this.map.getCenter();
    this.origin = new Origin(c.lng, c.lat);
    if (this.main) {
      const e = this.main.elements;
      this.centreW = e[3] * this.origin.x + e[7] * this.origin.y + e[15];
      this.scale = (512 * 2 ** zoom) / (40075016.686 * Math.cos((c.lat * Math.PI) / 180));
    }
    this.fleet.begin();
    this.lamps.begin();
    if (this.lit.size > 600) this.lit.clear();
    const back = this.hull,
      T0: P3 = [0, 0, 0],
      T1: P3 = [0, 0, 0];
    const { origin } = this,
      local = (x: P3) => origin.local(x),
      others = new Map<Active, [End, End]>(),
      wants = new Map<string, { d: number; leg: number }>(),
      m = new Matrix4(),
      p: P3 = [0, 0, 0],
      q: P3 = [0, 0, 0],
      b = this.map.getBounds(),
      pad = 0.004;
    const own = this.cabin ? trains.find((x) => x.run.key === this.cabin) : undefined,
      sit = own ? this.seated(own, tracksOf(own.run)) : null,
      sight = sit
        ? { eye: sit.track, under: sit.under, out: sit.out }
        : own && !this.seat
          ? this.ahead(own, tracksOf(own.run), 10)
          : null,
      cab = !!sight,
      depth = sight ? sight.eye[2] : 0,
      inside = !!sight && sight.under > 0.5,
      gloom = sight ? sight.under * (sight.out && sight.out < 420 ? Math.max(0, (sight.out - 300) / 120) : 1) : 0;
    this.lift = Math.max(0, -depth);
    {
      const dim = sight ? sight.under * (0.25 + 0.75 * gloom) : 0;
      this.sun.intensity = this.full.sun * (1 - 0.95 * dim);
      this.ambient.intensity = this.full.sky + (Math.min(this.full.sky, 0.5) - this.full.sky) * dim;
    } // no daylight in a tunnel
    const ways = new Map<Active, Way | null>(),
      wayFor = (a: Active) => {
        let w = ways.get(a);
        if (w === undefined) ways.set(a, (w = this.sampler(a.run, a, tracksOf(a.run))));
        return w;
      };
    if (sit) {
      // the light in the car, and the sun as it stands to it
      const e = sit.turn.elements,
        d = this.sun.position,
        l = d.length() || 1,
        day = (1 - this.night) * (1 - sit.under),
        swing = this.swing.get(own!.run.key) ?? 0,
        b = own!.where.kind === 'stop' ? this.berth(own!, own!.where.at, tracksOf(own!.run)) : null,
        open = swing * (b?.side ?? 0);
      this.riding = {
        turn: sit.turn,
        eye: sit.eye,
        a: {
          sun: [0, 4, 8].map((i) => (e[i] * d.x + e[i + 1] * d.y + e[i + 2] * d.z) / l) as P3,
          shine: (day * this.full.sun) / 2.1,
          low: this.low,
          day,
          open: [Math.max(0, open), Math.max(0, -open)],
        },
      };
    } else this.riding = null;
    for (const a of trains) {
      const w = wayFor(a);
      if (w) others.set(a, endsOf(w, this.length(a.run), local));
    } // hidden kinds too: they are still there to be met
    for (const [order, a] of [...trains, ...ghosts].entries()) {
      const old = order >= trains.length;
      if (hidden.has(a.run.kind) && a.run.key !== selected) continue;
      const i = a.where.kind === 'run' ? a.where.from : a.where.at,
        calls = a.run.train.calls,
        near = (x: Call | undefined) => !!x && this.zones.get(x.c) !== undefined;
      if (!near(calls[i]) || !(near(calls[i + 1]) || near(calls[i - 1]))) continue;
      const k = tracksOf(a.run),
        path = wayFor(a);
      if (!path) continue;
      const set = this.consist(this.rolling.of(a.run).id, (a.run.train.dir === 1) !== this.turned(a.run, i, k)),
        total = set.len,
        mid = path.at(path.s, [0, 0, 0]),
        lon = mid[0] * 360 - 180,
        lat = (Math.atan(Math.exp((0.5 - mid[1]) * 2 * Math.PI)) * 360) / Math.PI - 90;
      if (lon < b.getWest() - pad || lon > b.getEast() + pad || lat < b.getSouth() - pad || lat > b.getNorth() + pad)
        continue;
      let front = path.s + total / 2;
      const mine = !old && a.run.key === this.cabin;
      const doors = old ? 0 : this.doors(a, i, k, dt);
      const lit =
        old ||
        headlights(
          this.lit.get(a.run.key) ?? true,
          calls,
          a.where,
          k,
          path,
          total,
          [...others].filter(([o]) => o !== a).map(([, e]) => e),
          local,
        );
      if (!old) this.lit.set(a.run.key, lit);
      if (mine) {
        BEAM.value = lit && !sit ? 1 : 0;
        GLOW.value = sit ? 0.62 : 0;
      }
      if (!old) {
        // lamps
        path.at(front, T0);
        const nose = Math.max(this.night, path.roof(front) % 3 ? 1 : 0);
        if (lit && nose > 0.03 && this.view(T0, 40).seen)
          this.lamps.front(
            this.pose(back, origin.local(T0), origin.local(path.at(front - 8, T1)), 8, path.cant(front - 4)),
            mine && sight ? nose * (1 - 0.6 * sight.under) : nose,
            !mine,
          );
        path.at(path.s - total / 2, T1);
        const end = Math.max(this.night, path.roof(path.s - total / 2) % 3 ? 1 : 0);
        if (end > 0.03 && this.view(T1, 4).seen)
          this.lamps.tail(
            this.pose(
              back,
              origin.local(path.at(path.s - total / 2 + 8, T0)),
              origin.local(T1),
              0,
              path.cant(path.s - total / 2 + 4),
            ),
            end,
          );
      }
      if (mine) {
        const eye = origin.local(sit ? sit.track : path.at(front - 1.4, T0));
        (this.side ??= new Lineside(this.scene)).draw([eye[0], eye[1], eye[2] + 2.9], gloom);
        EYE.value.set(eye[0], eye[1], eye[2] + 2.9);
      }
      const goes =
        (a.where.kind === 'run' && a.where.speed > 0.05 && !this.kept(a)) || (doors !== 0 && Math.abs(doors) < 1);
      if (goes && a.run.key === (this.cabin ?? selected)) this.lively = true; // what one rides in or follows moves the camera, seen or not
      for (const [n, u] of set.units.entries()) {
        const s = front - u.len / 2,
          way = u.flip ? -1 : 1,
          [fa, ra] = STOCK[u.id].at;
        front -= u.len;
        path.at(s + way * fa, p);
        path.at(s + way * ra, q);
        const see = this.view([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], u.len / 2);
        if (!see.seen) continue;
        if (goes) this.lively = true;
        const size = (see.px * 20) / this.thrift,
          lod: Lod = old ? (size > 60 ? 1 : 2) : size > 110 ? 0 : size > 30 ? 1 : 2,
          A = origin.local(p),
          B = origin.local(q);
        const ca = path.cant(s + way * fa),
          cb = path.cant(s + way * ra);
        this.pose(m, A, B, -ra, ((ca + cb) / 2) * way);
        const deep = p[2] < -2.5 && path.roof(s) % 3 ? 1 : 0;
        if (
          (mine && n === (sit?.n ?? 0)) ||
          (inside && depth < -2.5 && p[2] > depth + 6 && path.roof(s) === 0 && gloom > 0)
        )
          continue; // one sits in this one; from a tunnel nothing above can be seen
        const lead = n === 0,
          end = n === set.units.length - 1,
          head = lit ? 1 : STOCK[u.id].bar ? 3 : 0,
          f = lead && !u.flip ? head : end && u.flip ? 2 : 0,
          r = lead && u.flip ? head : end && !u.flip ? 2 : 0;
        if (this.fleet.car(u.id, lod, old, m, f, r, deep, doors * way) !== 0 || !STOCK[u.id].bogie) continue;
        for (const x of [fa, ra]) {
          path.at(s + way * x + 0.8, T0);
          path.at(s + way * x - 0.8, T1);
          this.fleet.bogie(
            u.id,
            old,
            this.pose(back, origin.local(T0), origin.local(T1), 0.8, x === fa ? ca * way : cb * way),
          );
        }
      }
      if (old) {
        this.ghosts.push({ a: real.get(a) ?? a, mid });
        continue;
      } // ghosts set no switches
      const rear = path.s - total / 2;
      this.shown.push({
        a: real.get(a) ?? a,
        len: total,
        doors,
        along: (d, o) => path.at(rear + d, o),
        head: path.at(path.s + total / 2, [0, 0, 0]),
        mid,
        tail: path.at(path.s - total / 2, [0, 0, 0]),
        code: a.where.kind === 'stop' ? calls[i].c : null,
        track: a.where.kind === 'stop' ? k[i] : -1,
      });
      // Switches: set before the train arrives, held until its tail has cleared. The nearest train decides.
      const v = a.where.kind === 'run' ? a.where.speed : 0,
        ahead = total / 2 + Math.max(180, v * 45),
        take = (h: Half, start: number) => {
          for (const x of h.sw) {
            const d = start + x.at - path.s;
            if (d > ahead || d < -total / 2 - 12) continue;
            const key = `${h.zone.f.switches[x.i].stem}`,
              far = Math.abs(d),
              old = wants.get(key);
            if (!old || far < old.d) wants.set(key, { d: far, leg: x.leg });
          }
        };
      const starting = a.where.kind === 'stop' && a.t < calls[i].dep - 40;
      for (const { l, off } of path.legs) {
        if (starting && off >= 0 && i < calls.length - 1) continue;
        take(l.a, off);
        take(l.b, off + l.a.len);
      }
      if (starting && i > 0) {
        const l = this.leg(a.run, i - 1, k);
        if (l) {
          take(l.a, -l.len);
          take(l.b, -l.len + l.a.len);
        }
      }
    }
    {
      const u = this.wirePaint.uniforms;
      u.px.value = this.centreW * this.scale;
      u.ratio.value = this.map.getPixelRatio();
      {
        const gl = this.renderer.getContext();
        u.res.value.set(gl.drawingBufferWidth, gl.drawingBufferHeight);
      }
      u.far.value.set(cab ? 0.9 : 1.5, cab ? 2.6 : 5);
      u.tint.value = 1 + 0.6 * this.night;
    }
    {
      const on = zoom > 15 && !this.glass && (gloom < 1 || depth > -2.5),
        beat = this.calm.matches ? 2 : dt > 0 ? ((Math.floor(performance.now() / 667) & 1) as 0 | 1) : 1;
      this.gates.draw(
        origin,
        (p, r) => this.view(p, r),
        on ? this.closed(trains, tracksOf, selected, hidden) : new Map(),
        on,
        this.thrift,
        beat,
      );
      if (this.gates.moving) this.lively = true;
    }
    this.raise(trains, tracksOf, selected, hidden, dt);
    this.light_(trains, tracksOf, selected, hidden, zoom, dt > 0, cab, depth);
    this.fleet.end();
    this.lamps.end(this.scale);
    if (!cab) this.side?.hide();
    const col = new Color();
    let built = false;
    for (const d of this.drawn.values()) {
      d.group.position.set((d.o.x - origin.x) / origin.u, -(d.o.y - origin.y) / origin.u, 0);
      d.group.scale.setScalar(d.o.u / origin.u);
      d.under.position.copy(d.group.position);
      d.under.scale.copy(d.group.scale);
      d.group.visible = gloom < 1 || depth > -2.5;
      {
        // only what can be in the picture
        const [x0, y0, x1, y1] = sight
            ? (([x, y]) => [x - 800, y - 800, x + 800, y + 800])(d.o.local(sight.eye))
            : (([p, q]) => [p[0], p[1], q[0], q[1]])([
                d.o.local([mx(b.getWest()), my(b.getSouth()), 0]),
                d.o.local([mx(b.getEast()), my(b.getNorth()), 0]),
              ]),
          [u0, v0, u1, v1] = d.reach;
        d.under.visible = u0 < x1 + 60 && u1 > x0 - 60 && v0 < y1 + 60 && v1 > y0 - 60;
      }
      {
        // the overhead line: what is near enough to be more than a speck
        const on = cab || (zoom > ZOOM.detail && !this.glass),
          eye = d.o.local(sight ? sight.eye : [mx(c.lng), my(c.lat), 0]),
          far = (cab ? 1250 : 650 + 900 * 2 ** (16 - zoom)) / Math.sqrt(this.thrift);
        const off = gap(eye, d.span),
          t = this.placed;
        if (on && off < far + SQUARE + (cab ? 900 : 0)) d.want.line = t;
        else if (d.line === null) d.want.line = 0;
        if (cab && d.under.children.length && gap(eye, d.reach) < 1700) d.want.inner = t;
        else if (d.inner === null) d.want.inner = 0;
        for (const q of d.line ?? []) {
          const see = on && Math.hypot(q.x - eye[0], q.y - eye[1]) < far + SQUARE * 0.7;
          for (const m of q.on) m.visible = see;
        }
      }
      const [lon, lat] = d.zone.f.base,
        here =
          zoom > 17 &&
          lon > b.getWest() - 0.005 &&
          lon < b.getEast() + 0.005 &&
          lat > b.getSouth() - 0.005 &&
          lat < b.getNorth() + 0.005;
      for (const m of d.posts) m.visible = here;
      const close = cab || zoom > ZOOM.close;
      {
        // rails in detail: around the cab, or what the window shows
        const eye = d.o.local(sight ? sight.eye : [mx(c.lng), my(c.lat), 0]),
          size = this.map.getCanvas(),
          reach = Math.max(70, Math.hypot(size.clientWidth, size.clientHeight) / 2 / this.scale);
        d.track.keep(eye, !close ? -1 : (cab ? 420 : Math.min(420, reach * 1.1)) / Math.sqrt(this.thrift));
        if (!d.station && !built && d.faces.length && !this.queue.length) built = this.furnish(d);
        if (
          d.station?.keep(
            eye,
            zoom < ZOOM.rails && !cab ? -1 : (cab ? 320 : Math.min(320, reach * 1.1)) / Math.sqrt(this.thrift),
            d.group,
            d.under,
          )
        )
          this.stale = true;
      }
      // paint comes after everything that can add a piece above: one without would be drawn plain white
      for (const [g, set] of [
        [d.group, this.glass && !cab ? this.ghost : this.solid],
        [d.under, cab ? this.dark : this.glass ? this.solid : this.faint],
      ] as const)
        for (const o of g.children)
          if (o instanceof Mesh) {
            const u = o.userData as {
              face?: boolean;
              k?: Paint;
              keep?: boolean;
              inside?: boolean;
              outside?: boolean;
              street?: boolean;
              hill?: boolean;
            };
            if (u.k) o.material = u.k === 'roof' && cab ? this.solid.plat : (u.keep ? this.solid : set)[u.k];
            if (u.face) o.visible = g === d.under ? cab || this.glass : !this.glass;
            if (u.inside) o.visible = cab;
            if (u.outside) o.visible = !cab;
            if (u.street) o.visible = cab || !this.glass;
            if (u.hill) o.visible = cab;
          }
      if (!d.mesh) continue;
      d.mesh.visible = zoom > 16 && !close;
      if (!d.mesh.visible && !close) continue;
      d.tongues.forEach((t, i) => {
        const w = wants.get(t.key),
          was = t.pos,
          locked = !!w;
        if (w) t.want = w.leg;
        t.pos += Math.sign(t.want - t.pos) * Math.min(Math.abs(t.want - t.pos), dt / 4); // about four seconds to throw
        if (was !== t.pos) this.lively = true;
        if (close) d.track.set(i, t.pos, locked, Math.abs(t.want - t.pos) > 0.01);
        if (!d.dirty && was === t.pos && locked === t.locked) return;
        t.locked = locked;
        const lo = Math.floor(t.pos),
          hi = Math.min(t.angles.length - 1, lo + 1),
          da = Math.atan2(Math.sin(t.angles[hi] - t.angles[lo]), Math.cos(t.angles[hi] - t.angles[lo])),
          ang = t.angles[lo] + da * (t.pos - lo),
          cs = Math.cos(ang),
          sn = Math.sin(ang);
        if (t.mine && (locked || Math.abs(t.want - t.pos) > 0.01))
          m.set(cs, -sn, 0, t.p[0], sn, cs, 0, t.p[1], 0, 0, 1, t.p[2], 0, 0, 0, 1);
        else m.makeScale(0, 0, 0); // only a switch that is set for a train is marked
        d.mesh!.setMatrixAt(i, m);
        d.mesh!.setColorAt(i, col.set(Math.abs(t.want - t.pos) > 0.01 ? '#ffffff' : '#19a974'));
        d.mesh!.instanceMatrix.needsUpdate = true;
        if (d.mesh!.instanceColor) d.mesh!.instanceColor.needsUpdate = true;
      });
      d.dirty = false;
    }
    {
      // woods and single trees around the eye
      const size = this.map.getCanvas(),
        reach = cab ? 420 : Math.min(620, (Math.hypot(size.clientWidth, size.clientHeight) / 2 / this.scale) * 1.25),
        show = !this.glass && (cab ? gloom < 1 : zoom > ZOOM.fine && !this.deep);
      if (
        (this.trees ??= new Trees(this.scene, this.map)).update(
          sight ? [sight.eye[0], sight.eye[1]] : [mx(c.lng), my(c.lat)],
          show ? reach / Math.sqrt(this.thrift) : -1,
          this.drawn,
          origin,
          this.thrift,
          cab ? 1 : Math.min(1, (zoom - ZOOM.fine) / 0.5),
        )
      )
        this.stale = true;
    }
    this.drawCourse(tracksOf);
  }
  private trees: Trees | null = null;
  private hull = new Matrix4();
  /** Places something whose front point is A and rear point is B; `rear` is how far its origin lies in front of B. */
  private pose(m: Matrix4, A: P3, B: P3, rear: number, cant = 0): Matrix4 {
    const dx = A[0] - B[0],
      dy = A[1] - B[1],
      dz = A[2] - B[2],
      l = Math.hypot(dx, dy) || 1,
      L = Math.hypot(l, dz) || 1,
      cx = dx / l,
      sy = dy / l,
      up = dz / L,
      fl = l / L;
    // in a curve it leans with the track: its left side goes up and its roof to the right
    const a = roll(cant),
      c = Math.cos(a),
      s = Math.sin(a),
      lx = -sy * c - cx * up * s,
      ly = cx * c - sy * up * s,
      lz = fl * s,
      ux = sy * s - cx * up * c,
      uy = -cx * s - sy * up * c,
      uz = fl * c;
    return m.set(
      cx * fl,
      lx,
      ux,
      B[0] + cx * fl * rear + ux * 0.3,
      sy * fl,
      ly,
      uy,
      B[1] + sy * fl * rear + uy * 0.3,
      up,
      lz,
      uz,
      B[2] + up * rear + uz * 0.3 + lift(cant),
      0,
      0,
      0,
      1,
    );
  }
  /** The way of the selected train on its own tracks, through every switch, as far as the rail data around here reaches. */
  course: Course | null = null;
  private ways = new Map<string, { mesh: Mesh; o: Origin; step: number; n: number }>();
  private wayPaint = ribbonPaint(0.78);
  private wayGrey = ribbonPaint(0.5);
  private wayRun = '';
  private drawCourse(tracksOf: (r: Run) => Int8Array) {
    const c = this.course,
      seen = new Set<string>();
    if (c) {
      if (this.wayRun !== c.run.key) {
        this.wayRun = c.run.key;
        this.dropWays();
        this.wayPaint.color.set(kindInfo.get(c.run.kind)!.paint);
        this.wayGrey.color.set('#7d9097');
      }
      const { calls } = c.run.train,
        k = tracksOf(c.run),
        mpp = 1 / this.scale,
        wide = this.cabin ? 0.1 : Math.max(0.34, Math.min(7, 2.2 * mpp));
      this.wayPaint.userData.wide.value = this.wayGrey.userData.wide.value = wide;
      for (let i = c.at; i < calls.length - 1; i++) {
        if (!this.zones.get(calls[i].c) || !this.zones.get(calls[i + 1].c)) continue;
        const l = this.leg(c.run, i, k);
        if (!l) continue;
        const key = `${i}/${k[i]}/${k[i + 1]}/${i >= c.last}/${this.zones.turns(calls, i)}`;
        let w = this.ways.get(key);
        seen.add(key);
        if (!w) {
          const n = Math.max(1, Math.ceil(l.len / 12)),
            step = l.len / n,
            p: P3 = [0, 0, 0],
            q: P3 = [0, 0, 0],
            at_ = (s: number, o: P3) => (s <= l.a.len ? at(l.a, s, o) : at(l.b, s - l.a.len, o)),
            first = at_(0, [0, 0, 0]),
            o = new Origin(
              first[0] * 360 - 180,
              (Math.atan(Math.exp((0.5 - first[1]) * 2 * Math.PI)) * 360) / Math.PI - 90,
            ),
            pos: number[] = [],
            side: number[] = [],
            idx: number[] = [];
          for (let j = 0; j <= n; j++) {
            at_(Math.max(0, j * step - 1), p);
            at_(Math.min(l.len, j * step + 1), q);
            const A = o.local(p),
              B = o.local(q),
              d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1,
              nx = -(B[1] - A[1]) / d,
              ny = (B[0] - A[0]) / d,
              m = o.local(at_(j * step, p));
            pos.push(m[0], m[1], m[2] + 0.42, m[0], m[1], m[2] + 0.42);
            side.push(nx, ny, -nx, -ny);
            if (j) {
              const b = j * 2;
              idx.push(b - 2, b - 1, b, b - 1, b + 1, b);
            }
          }
          const g = new BufferGeometry();
          g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
          g.setAttribute('side', new BufferAttribute(new Float32Array(side), 2));
          g.setIndex(idx);
          const mesh = new Mesh(g, i >= c.last ? this.wayGrey : this.wayPaint);
          mesh.frustumCulled = false;
          this.scene.add(mesh);
          w = { mesh, o, step, n };
          this.ways.set(key, w);
        }
        const from = i === c.at ? Math.min(w.n, Math.floor((c.frac * l.len) / w.step)) : 0;
        w.mesh.geometry.setDrawRange(from * 6, Infinity);
        w.mesh.position.set((w.o.x - this.origin.x) / this.origin.u, -(w.o.y - this.origin.y) / this.origin.u, 0);
        w.mesh.scale.setScalar(w.o.u / this.origin.u);
        w.mesh.scale.z = 1;
      }
    }
    for (const [key, w] of this.ways)
      if (!seen.has(key)) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        this.ways.delete(key);
      }
    if (!c) this.wayRun = '';
  }
  private dropWays() {
    for (const w of this.ways.values()) {
      this.scene.remove(w.mesh);
      w.mesh.geometry.dispose();
    }
    this.ways.clear();
  }
  render(
    _gl: WebGLRenderingContext | WebGL2RenderingContext,
    args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } },
  ) {
    if (this.scene.visible) this.displays(performance.now());
    const { origin: o } = this;
    (this.main ??= new Matrix4()).fromArray(args.defaultProjectionData.mainMatrix as number[]);
    this.matrix
      .fromArray(args.defaultProjectionData.mainMatrix as number[])
      .multiply(new Matrix4().set(o.u, 0, 0, o.x, 0, -o.u, 0, o.y, 0, 0, o.u, this.lift * o.u, 0, 0, 0, 1));
    // MapLibre ends its depth range 1% past the farthest ground it shows. Tunnels and underground stations lie 10 to 18 m down,
    // which close in (about zoom 16 and up, looking straight down) is past that plane, so the GPU dropped their track and trains.
    // Squeeze depth a little so it reaches below the ground; x, y and w stay as they were.
    const e = this.matrix.elements;
    for (const c of [2, 6, 10, 14]) e[c] = e[c] * DEPTH + e[c + 1] * (DEPTH - 1);
    if (!this.scene.visible) return;
    this.camera.projectionMatrix.copy(this.matrix);
    const v = this.eye.copy(this.matrix).invert().elements;
    this.depot.look.eye.value.set(v[8] / v[11], v[9] / v[11], v[10] / v[11]);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.drew = true;
  }
  private eye = new Matrix4();
  private blurred = 0;
  private sharp = Math.min(devicePixelRatio || 1, 2);
  /** How finely to draw from now on; a device that was too slow before keeps what it could manage. */
  finer(ratio: number) {
    this.sharp = ratio;
    const now = this.map.getPixelRatio(),
      to = this.blurred === 1 ? Math.min(now, ratio) : ratio;
    if (now !== to) this.map.setPixelRatio(to);
  }
  /** Keeps an eye on the time between frames in which something was drawn, and trades detail for speed when they come too slowly. */
  watch(
    now: number,
    /** The page has rested since the last call: that says nothing about how fast it is. */ rested = false,
  ) {
    this.sweep(now);
    if (rested) {
      this.last = now;
      this.drew = false;
      return;
    }
    const dt = now - this.last,
      drew = this.drew;
    this.last = now;
    this.drew = false;
    if (this.busy) this.held = now;
    if (!drew || dt > 250 || this.busy) return;
    this.pace = this.pace ? this.pace * 0.95 + dt * 0.05 : 16;
    if (now - this.held < 1500) return;
    if (this.pace > 34 && this.thrift < 4) {
      this.thrift *= 1.25;
      this.held = now;
      const fine = this.thrift > 3.6 ? 1 : this.thrift > 2.8 ? 1.25 : this.thrift > 2.2 ? 1.5 : 2;
      if (this.map.getPixelRatio() > fine) {
        this.map.setPixelRatio(fine);
        this.blurred++;
      }
    } else if (this.pace < 20 && this.thrift > this.floor) {
      this.thrift = Math.max(this.floor, this.thrift / 1.1);
      this.held = now;
    } else if (this.pace < 18 && this.blurred === 1 && now - this.held > 12_000) {
      this.blurred++;
      this.map.setPixelRatio(this.sharp);
    } // it was only a bad moment: sharp again, but tried once only
  }
  /** Screen position of a point given in mercator x/y and metres, or null when it is behind the camera. */
  screen(p: P3): { x: number; y: number } | null {
    const e = this.matrix.elements,
      [x, y, z] = this.origin.local(p),
      w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (w <= 0) return null;
    const c = this.map.getCanvas();
    return {
      x: (((e[0] * x + e[4] * y + e[8] * z + e[12]) / w + 1) / 2) * c.clientWidth,
      y: ((1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) / 2) * c.clientHeight,
    };
  }
  /**
   * The train whose cars are under a point of the screen; of several, the one in front. With `slack` (pixels) also the nearest one
   * that close by: further out a train is only a few pixels wide.
   */
  pick(x: number, y: number, slack = 0): Active | null {
    let on: Active | null = null,
      front = Infinity,
      near: Active | null = null,
      gap = slack;
    const p: P3 = [0, 0, 0];
    for (const s of this.shown) {
      if (s.a.run.key === this.cabin) continue;
      const n = Math.max(1, Math.round(s.len / 10));
      let was: { x: number; y: number } | null = null;
      for (let i = 0; i <= n; i++) {
        s.along((i / n) * s.len, p);
        const { px } = this.view(p, 5),
          q = px ? this.screen([p[0], p[1], p[2] + 2.1]) : null,
          from = was;
        was = q;
        if (!q || !from) continue;
        const dx = q.x - from.x,
          dy = q.y - from.y,
          t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1))),
          d = Math.hypot(from.x + dx * t - x, from.y + dy * t - y) - 2 * px;
        if (d <= 0 && -px < front) {
          front = -px;
          on = s.a;
        } else if (d < gap) {
          gap = d;
          near = s.a;
        }
      }
    }
    return on ?? near;
  }
  /** The side of a platform that a point of the screen means: the nearest one of the platform under it, or that of the track beside one. `slack`: pixels a finger may miss a track by. */
  edgeAt(x: number, y: number, slack = 0): { code: string; plat: number; track: number } | null {
    const c = this.map.getCanvas(),
      e = this.matrix.elements,
      X = (x / c.clientWidth) * 2 - 1,
      Y = 1 - (y / c.clientHeight) * 2,
      a0 = e[0] - X * e[3],
      a1 = e[4] - X * e[7],
      b0 = e[1] - Y * e[3],
      b1 = e[5] - Y * e[7],
      det = a0 * b1 - a1 * b0;
    let best: { code: string; plat: number; track: number } | null = null,
      top = -Infinity;
    for (const d of this.drawn.values()) {
      if (!d.faces.length) continue;
      const [lon, lat] = d.zone.f.base,
        bx = mx(lon),
        by = my(lat),
        u = unit(lat),
        k = this.origin.u / u;
      /** Where the line of sight meets a height, in metres from the station's base point. */
      const on = (z: number): [number, number] | null => {
        const w = e[11] * z + e[15],
          r = X * w - e[8] * z - e[12],
          t = Y * w - e[9] * z - e[13],
          px = (r * b1 - a1 * t) / det,
          py = (a0 * t - r * b0) / det;
        return e[3] * px + e[7] * py + w > 0
          ? [(this.origin.x - bx) / u + px * k, (by - this.origin.y) / u + py * k]
          : null;
      };
      d.zone.f.platforms.forEach((w, plat) => {
        if ((w.z < -2 && !this.glass) || w.z < top) return;
        const own = d.faces.filter((f) => f.plat === plat),
          floor = on(w.z + 1.15),
          bed = on(w.z + 0.3);
        if (!own.length || !floor || !bed || Math.hypot(...floor) > 700) return;
        const ring = w.p.map(([a, b]) => [(mx(a) - bx) / u, -(my(b) - by) / u]),
          hit = inRing(ring, floor[0], floor[1]),
          more = slack ? slack / (this.view([bx + bed[0] * u, by - bed[1] * u, w.z], 1).px || 1) : 0;
        let near = Infinity;
        for (const f of own)
          for (let i = 1; i < f.spots.length; i++) {
            const a = f.spots[i - 1],
              b = f.spots[i],
              l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
              ux = (b[0] - a[0]) / l,
              uy = (b[1] - a[1]) / l,
              m = hit ? floor : bed,
              s = (m[0] - a[0]) * ux + (m[1] - a[1]) * uy,
              out = ((m[0] - a[0]) * uy - (m[1] - a[1]) * ux) * f.side;
            if (s < -3 || s > l + 3) continue;
            const gap = hit ? Math.abs(out) : out > 0 && out < 3.9 + Math.min(1.5, more) ? out : Infinity;
            if (gap < near) {
              near = gap;
              best = { code: d.zone.code, plat, track: f.track };
              top = w.z;
            }
          }
      });
    }
    return best;
  }
  /** Where on the screen the platforms of a station can be tapped: of the places nearest to the middle of the picture the first that is `free`. */
  platformSpot(code: string, free: (x: number, y: number) => boolean): { x: number; y: number } | null {
    const d = [...this.drawn.values()].find((d) => d.zone.code === code && d.faces.length),
      c = this.map.getCanvas(),
      all: { x: number; y: number; d: number }[] = [];
    if (!d) return null;
    const [lon, lat] = d.zone.f.base,
      u = unit(lat);
    for (const f of d.faces)
      for (let i = 1; i < f.spots.length; i++) {
        const a = f.spots[i - 1],
          b = f.spots[i],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          q = this.screen([
            mx(lon) + (a[0] - ((b[1] - a[1]) / l) * f.side * 1.6) * u,
            my(lat) - (a[1] + ((b[0] - a[0]) / l) * f.side * 1.6) * u,
            a[2],
          ]);
        if (q) all.push({ ...q, d: Math.hypot(q.x - c.clientWidth / 2, q.y - c.clientHeight * 0.45) });
      }
    all.sort((a, b) => a.d - b.d);
    return all.slice(0, 24).find((q) => free(q.x, q.y) && this.edgeAt(q.x, q.y)?.code === code) ?? null;
  }
  drawnZones() {
    return this.drawn.values();
  }
  stats() {
    const i = this.renderer?.info.render;
    return {
      calls: i?.calls,
      triangles: i?.triangles,
      zones: this.drawn.size,
      trains: this.shown.length,
      cars: this.fleet.cars,
      thrift: this.thrift,
      pace: this.pace,
    };
  }
}
