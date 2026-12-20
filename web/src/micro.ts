// The close-up view: tracks, switches, platforms and full-length trains as a three.js layer inside the map.
import type { Light } from './sky.ts';
import { AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Camera, PerspectiveCamera, RepeatWrapping, Scene, ShapeUtils, SRGBColorSpace, Vector2, WebGLRenderer, type Material } from 'three';
import type { CustomLayerInterface, Map as MapLibre } from 'maplibre-gl';
import type { Call } from '../../shared/engine.ts';
import type { Active, Data, Kind, Run } from './data.ts';
import { kindInfo } from './data.ts';
import { at, mx, my, unit, Zones, type Half, type Leg, type Line, type Zone } from './zone.ts';
import { depot } from './cars/depot.ts';
import { Fleet } from './cars/fleet.ts';
import { Lamps } from './cars/lamps.ts';
import { Lineside } from './lineside.ts';
import { setNight } from './cars/material.ts';
import { STOCK, type Lod } from './cars/stock.ts';
import type { Rolling } from './rolling.ts';
import type { Course } from './course.ts';

type P3 = [number, number, number];
/** A train set as it stands on the track, front first. */
interface Consist { units: { id: string; flip: boolean; len: number }[]; len: number }
export const MICRO_ZOOM = 14;
/** Depth squeeze: keeps everything below the ground inside the depth range (MapLibre's near/far ratio needs less than 0.987). */
const DEPTH = 0.97;
/** 0 when only icons are shown, 1 when the 3D trains have taken over. */
export const microMix = (z: number) => Math.max(0, Math.min(1, (z - MICRO_ZOOM) / 0.7));
export interface Shown { a: Active; head: P3; mid: P3; tail: P3; code: string | null; track: number; len: number; /** Any point of the train, in metres from its rear. */ along: (d: number, o: P3) => P3 }

const BED = { m: '#b9bdb8', s: '#c6c9c2', c: '#b9bdb8', y: '#d2d4cd', p: '#d2d4cd' } as Record<string, string>;
class Builder {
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
  quad(a: number[], b: number[], c: number[], d: number[], hex: string) {
    const n = this.pos.length / 3, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...k) || 1;
    this.c.set(hex);
    for (const p of [a, b, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(k[0] / l, k[1] / l, k[2] / l); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(0, 0); }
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
  mesh(m: Material): Mesh | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.idx);
    return new Mesh(g, m);
  }
}
/** Metres east/north/up around a point, so that GPU numbers stay small. */
class Origin { x: number; y: number; u: number; constructor(lon: number, lat: number) { this.x = mx(lon); this.y = my(lat); this.u = unit(lat); } local(p: P3): P3 { return [(p[0] - this.x) / this.u, -(p[1] - this.y) / this.u, p[2]]; } }

const ballast = () => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { const v = 200 + Math.floor(r() * 55); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * 64, r() * 64, 2, 2); }
  g.fillStyle = '#8d9290'; for (let i = 0; i < 4; i++) g.fillRect(8, i * 16 + 4, 48, 6); // four sleepers per 2.6 m
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = SRGBColorSpace;
  return t;
};

/** A flat line whose half width in metres can change with the zoom, so that it stays visible from further out. */
const ribbonPaint = (opacity: number) => {
  const m = new MeshBasicMaterial({ transparent: true, opacity, side: DoubleSide }), wide = { value: 0.34 }; m.userData.wide = wide;
  m.onBeforeCompile = (s) => { s.uniforms.wide = wide; s.vertexShader = s.vertexShader.replace('#include <common>', 'attribute vec2 side; uniform float wide;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy += side * wide;'); };
  m.customProgramCacheKey = () => 'ribbon'; return m;
};

interface Tongue { pos: number; want: number; locked: boolean; angles: number[]; p: P3 }
interface Drawn { zone: Zone; o: Origin; group: Group; under: Group; tongues: Tongue[]; mesh: InstancedMesh | null; dirty: boolean }
interface Span { leg: Leg | null; rev: boolean }

export class Micro implements CustomLayerInterface {
  id = 'micro'; type = 'custom' as const; renderingMode = '3d' as const;
  zones = new Zones();
  shown: Shown[] = [];
  /** Ground fade: 0 = normal, 1 = see-through. */
  glass = false;
  highlight: { code: string; track: number } | null = null;
  /** Looking out of the cab of this train (its run key). */
  cabin: string | null = null;
  private map!: MapLibre; private renderer!: WebGLRenderer; private scene = new Scene(); private camera: Camera = new PerspectiveCamera();
  private drawn = new Map<string, Drawn>(); private owned = new Set<number>();
  private depot = depot(); private fleet = new Fleet(this.scene, this.depot); private consists = new Map<string, Consist>(); private bends = new Map<string, boolean>(); private odd = new Map<string, { i: number; odd: boolean }>(); private main: Matrix4 | null = null;
  /** Above 1, cars switch to simpler models sooner. Rises by itself when frames take too long. */
  thrift = 1; /** Something finished loading, so the picture has to be made again. */ stale = true; private floor = 1; private pace = 0; private last = 0; private held = 0; private drew = false;
  private matrix = new Matrix4(); private origin = new Origin(121, 23.7);
  private solid!: Record<'bed' | 'rail' | 'plat', Material>; private ghost!: Record<'bed' | 'rail' | 'plat', Material>; private tongueMat!: Material;
  private data: Data; private rolling: Rolling;
  constructor(data: Data, rolling: Rolling) {
    this.data = data; this.rolling = rolling; this.zones.onload = () => { this.stale = true; }; this.depot.onready(() => { this.stale = true; });
    if (matchMedia('(pointer: coarse)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4) this.thrift = this.floor = 1.6;
  }
  /** The set of a train in running order. `back` = the car with the highest number leads. A locomotive goes to the front either way; the coaches behind it keep their places. */
  private consist(id: string, back: boolean): Consist {
    const key = `${id}${back ? '/b' : ''}`, hit = this.consists.get(key); if (hit) return hit;
    const set = this.rolling.sets[id]; let units = set.cars.map((c, i) => { const flip = c[0] === '!', car = flip ? c.slice(1) : c; return { id: car, flip: flip !== (back && !(set.hauled && i === 0)), len: STOCK[car].len }; }); if (back) units = set.hauled ? [units[0], ...units.slice(1).reverse()] : units.reverse();
    const out = { units, len: units.reduce((n, u) => n + u.len, 0) }; this.consists.set(key, out); return out;
  }
  /** Has the train changed direction an odd number of times by call i? */
  private turned(run: Run, i: number, k: Int8Array): boolean {
    const was = this.odd.get(run.key); if (was?.i === i) return was.odd; const c = run.train.calls; let odd = false;
    for (let j = 1; j <= i && j < c.length - 1; j++) { const key = `${c[j - 1].c}>${c[j].c}>${c[j + 1].c}`; if (!this.bends.has(key) && this.zones.get(c[j].c)) this.bends.set(key, this.turns(run, j, k)); if (this.bends.get(key)) odd = !odd; }
    if (this.zones.get(c[i].c)) { if (this.odd.size > 400) this.odd.clear(); this.odd.set(run.key, { i, odd }); } return odd;
  }
  /** Pixels per metre at a point on the map, and whether a car there is in view. */
  private view(p: P3, half: number): { px: number; seen: boolean } {
    if (!this.main) return { px: 0, seen: true }; const e = this.main.elements, [x, y] = p, z = (p[2] + this.lift) * this.origin.u, w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) return { px: 0, seen: false };
    const px = (this.centreW / w) * this.scale, c = this.map.getCanvas(), mx_ = (half * px * 2) / c.clientWidth + 0.05, my_ = (half * px * 2) / c.clientHeight + 0.05;
    return { px, seen: Math.abs((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) < 1 + mx_ && Math.abs((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) < 1 + my_ };
  }
  private centreW = 1; private scale = 1;
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.scene.add(this.ambient, this.sun);
    const tex = ballast(), make = (o: number) => { const x = o < 1 ? { transparent: true, opacity: o, depthWrite: false } : {}; return { bed: new MeshLambertMaterial({ map: tex, vertexColors: true, side: DoubleSide, ...x }), rail: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }), plat: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }) }; };
    this.solid = make(1); this.ghost = make(0.22); this.tongueMat = new MeshBasicMaterial({ color: '#ffffff' });
  }
  private sun = new DirectionalLight('#ffffff', 2.1); private ambient = new AmbientLight('#ffffff', 1.75); private lamps = new Lamps(this.scene); private night = 0; private full = { sun: 2.1, sky: 1.75 };
  /** Lights the scene for a moment of the day: the sun where it stands, its colour when low, a blue half-dark at night with lamps and platforms lit. */
  light(l: Light) {
    const a = (l.az * Math.PI) / 180, h = Math.max(22, l.alt) * (Math.PI / 180), n = l.night; this.night = n;
    this.sun.position.set(Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)); this.sun.color.set('#ffffff').lerp(new Color('#ffb072'), l.low * 0.7).lerp(new Color('#a9c0e6'), n); this.full.sun = (2.1 - 1.5 * n) * l.dim;
    this.ambient.color.set('#ffffff').lerp(new Color('#ffdcc2'), l.low * 0.4).lerp(new Color('#b4c6e4'), n); this.full.sky = (1.75 - 1.0 * n) * l.dim;
    setNight(this.depot.look, n, l.low); for (const set of [this.solid, this.ghost]) if (set) (set.plat as MeshLambertMaterial).emissive.set('#ffc56e').multiplyScalar(0.2 * n); this.stale = true;
  }
  private build(z: Zone): Drawn {
    const o = new Origin(z.f.base[0], z.f.base[1]), group = new Group(), under = new Group();
    for (const deep of [false, true]) {
      const bed = new Builder(), rail = new Builder(), plat = new Builder();
      for (const [id, l] of z.edges) {
        const e = z.f.edges[id];
        if ((e.t === 't') !== deep || this.owned.has(id) || l.len < 0.1) continue;
        this.owned.add(id);
        bed.ribbon(l, o, 1.55, 0.06 + (e.c === 'm' ? 0.03 : 0), e.inf ? '#e8c987' : BED[e.c]);
        for (const s of [0.5335, -0.5335]) rail.ribbon(l, o, 0.075, 0.3, e.c === 'm' || e.c === 's' || e.c === 'c' ? '#4d5a60' : '#7f8a8d', s);
        if (e.t === 'b') for (let s = 0; s < l.len; s += 12) { // deck edges and piers under elevated track
          const p = o.local(at(l, s, [0, 0, 0])), q = o.local(at(l, Math.min(l.len, s + 12), [0, 0, 0])), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1, nx = (-dy / d) * 2.1, ny = (dx / d) * 2.1;
          for (const k of [1, -1]) plat.quad([p[0] + nx * k, p[1] + ny * k, p[2] - 1.3], [q[0] + nx * k, q[1] + ny * k, q[2] - 1.3], [q[0] + nx * k, q[1] + ny * k, q[2] + 0.25], [p[0] + nx * k, p[1] + ny * k, p[2] + 0.25], '#d5dad6');
          if (p[2] > 3 && s % 24 === 0) plat.slab([[p[0] - 0.8, p[1] - 0.8], [p[0] + 0.8, p[1] - 0.8], [p[0] + 0.8, p[1] + 0.8], [p[0] - 0.8, p[1] + 0.8]], 0, p[2] - 1.2, '#c3cac6', '#c3cac6');
        }
      }
      for (const p of z.f.platforms) {
        if (p.z < -1 !== deep) continue;
        const ring = p.p.map(([lon, lat]) => o.local([mx(lon), my(lat), p.z])), made = p.src === 'synthetic';
        plat.slab(ring, p.z - (p.z > 1 ? 0.6 : 0), 1.15 + (p.z > 1 ? 0.6 : 0), made ? '#ead9ae' : '#cdd5cf', made ? '#b9a473' : '#93a09e');
        const edge: Line = { p: new Float64Array(p.p.flatMap(([lon, lat]) => [mx(lon), my(lat), p.z])), cum: new Float64Array(p.p.length), len: 0 };
        for (let i = 1; i < p.p.length; i++) edge.cum[i] = edge.cum[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
        edge.len = edge.cum[edge.cum.length - 1];
        plat.ribbon(edge, o, 0.16, 1.18, made ? '#c89b3c' : '#f0b91f');
      }
      const parts: ['bed' | 'rail' | 'plat', Builder][] = [['bed', bed], ['rail', rail], ['plat', plat]];
      for (const [k, b] of parts) { const m = b.mesh(this.solid[k]); if (m) { m.frustumCulled = false; m.userData.k = k; (deep ? under : group).add(m); } }
    }
    // Switch tongues: a pointer that swings to the leg that is set.
    const tongues = z.f.switches.map((s): Tongue => {
      const p = o.local([mx(s.p[0]), my(s.p[1]), s.z]);
      const angles = s.legs.map((leg) => { const l = z.edges.get(leg >> 1), q = l ? o.local(at(l, leg & 1 ? Math.max(0, l.len - 14) : Math.min(l.len, 14), [0, 0, 0])) : p; return Math.atan2(q[1] - p[1], q[0] - p[0]); });
      return { pos: 0, want: 0, locked: false, angles, p };
    });
    let mesh: InstancedMesh | null = null;
    if (tongues.length) {
      const b = new Builder(); b.slab([[0, -0.42], [11, -0.16], [11, 0.16], [0, 0.42]], 0.4, 0.14, '#ffffff', '#ffffff');
      mesh = new InstancedMesh(b.mesh(this.tongueMat)!.geometry, this.tongueMat, tongues.length); mesh.frustumCulled = false; group.add(mesh);
    }
    const d: Drawn = { zone: z, o, group, under, tongues, mesh, dirty: true };
    this.scene.add(group, under);
    this.drawn.set(z.code, d);
    return d;
  }
  /** Which stations to have ready: those in view and everything next to them. */
  private ensure() {
    const b = this.map.getBounds(), pad = 0.012, seen: string[] = [], c = this.map.getCenter();
    for (const s of this.data.net.data.stations) if (s.p[0] > b.getWest() - pad && s.p[0] < b.getEast() + pad && s.p[1] > b.getSouth() - pad && s.p[1] < b.getNorth() + pad) seen.push(s.c);
    let near = '', d = Infinity;
    for (const s of this.data.net.data.stations) { const v = Math.hypot((s.p[0] - c.lng) * 0.916, s.p[1] - c.lat); if (v < d) { d = v; near = s.c; } }
    seen.sort((p, q) => Number(q === near) - Number(p === near));
    const list = new Set([near, ...seen.slice(0, 14)]);
    for (const s of [...list]) for (const n of this.data.net.neighbours(s)) list.add(n);
    this.zones.want(list);
    if (this.drawn.size > 70) { for (const x of this.drawn.values()) { this.scene.remove(x.group, x.under); for (const g of [x.group, x.under]) g.traverse((m) => { if (m instanceof Mesh) m.geometry.dispose(); }); } this.drawn.clear(); this.owned.clear(); }
    this.busy = false;
    for (const s of list) { const z = this.zones.get(s); if (z && !this.drawn.has(s)) { this.build(z); this.busy = true; break; } } // one per frame keeps scrolling smooth
    this.nearest = near; this.nearestKm = d * 111;
  }
  /** Trains of the old timetable drawn half transparent. */
  ghosts: { a: Active; mid: P3 }[] = [];
  nearest = ''; nearestKm = 99;
  /** Still bringing stations in: keep drawing. */
  busy = false;

  /** Leg i → i+1 of a train with its assigned tracks, if both station files are here. */
  private span(run: Run, i: number, k: Int8Array): Span {
    const c = run.train.calls;
    if (i < 0 || i >= c.length - 1) return { leg: null, rev: false };
    return { leg: this.zones.leg(c[i].c, c[i + 1].c, k[i], k[i + 1], !!c[i + 1].alt), rev: false };
  }
  /** Does the train change direction at call i? */
  private turns(run: Run, i: number, k: Int8Array): boolean {
    const c = run.train.calls, z = this.zones.get(c[i].c);
    if (!z || i === 0 || i === c.length - 1) return false;
    const a = z.f.in[c[i - 1].c + (c[i].alt ? '~' : '')]?.[k[i]], b = z.f.out[c[i + 1].c + (c[i + 1].alt ? '~' : '')]?.[k[i]];
    return !!a && !!b && a[0] !== b[0];
  }
  private sampler(run: Run, a: Active, k: Int8Array): { at: (s: number, o: P3) => P3; s: number; legs: { l: Leg; off: number }[] } | null {
    const c = run.train.calls, w = a.where, i = w.kind === 'run' ? w.from : Math.min(w.at, c.length - 2), end = w.kind === 'stop' && w.at === c.length - 1, now = this.span(run, i, k).leg;
    if (!now) return null;
    const prev = i > 0 && !this.turns(run, i, k) ? this.span(run, i - 1, k).leg : null, next = i + 2 < c.length && !this.turns(run, i + 1, k) ? this.span(run, i + 1, k).leg : null;
    const on = (l: Leg, s: number, o: P3): P3 => (s < 0 ? at(l.a.ext, l.a.ext.len + s, o) : s <= l.a.len ? at(l.a, s, o) : s <= l.len ? at(l.b, s - l.a.len, o) : at(l.b.ext, s - l.len, o));
    const s = end ? now.len : w.kind === 'run' ? w.frac * now.len : 0;
    const legs = [{ l: now, off: 0 }]; if (next) legs.push({ l: next, off: now.len }); if (prev) legs.push({ l: prev, off: -prev.len });
    return { s, legs, at: (x, o) => (x < 0 && prev ? on(prev, prev.len + x, o) : x > now.len && next ? on(next, x - now.len, o) : on(now, x, o)) };
  }

  /** Where the driver of a train looks from and to: mercator x/y and metres, or null while its tracks are not here yet. */
  ahead(a: Active, k: Int8Array, far: number): { eye: P3; aim: P3 } | null {
    const path = this.sampler(a.run, a, k); if (!path) return null; const i = a.where.kind === 'run' ? a.where.from : a.where.at, front = path.s + this.consist(this.rolling.of(a.run).id, (a.run.train.dir === 1) !== this.turned(a.run, i, k)).len / 2 - 1.4;
    return { eye: path.at(front, [0, 0, 0]), aim: path.at(front + far, [0, 0, 0]) };
  }
  /** How far the picture is raised so that a cab in a tunnel stays above the map's ground, which cannot be seen from below. */
  private lift = 0; private side: Lineside | null = null;
  private wired(run: Run, i: number) { const c = run.train.calls, s = this.data.net.section.get(`${c[Math.min(i, c.length - 2)].c}>${c[Math.min(i, c.length - 2) + 1].c}`)!.s; return !['平溪線', '深澳線', '集集線'].includes(s.line) && !(s.line === '內灣線' && !['北新竹-千甲', '千甲-新莊', '新莊-竹中'].includes(`${this.data.net.stations.get(s.a)!.n}-${this.data.net.stations.get(s.b)!.n}`)); }
  /** Called once per frame before drawing. `speed` is the clock speed, used to let switches jump when time runs fast. */
  update(trains: Active[], tracksOf: (r: Run) => Int8Array, selected: string | null, hidden: Set<Kind>, dt: number, ghosts: Active[] = []) {
    const zoom = this.map?.getZoom() ?? 0; this.stale = false;
    this.shown = []; this.ghosts = [];
    const live = zoom >= MICRO_ZOOM - 0.2;
    this.scene.visible = live;
    if (!live) return;
    this.ensure();
    const c = this.map.getCenter(); this.origin = new Origin(c.lng, c.lat);
    if (this.main) { const e = this.main.elements; this.centreW = e[3] * this.origin.x + e[7] * this.origin.y + e[15]; this.scale = (512 * 2 ** zoom) / (40075016.686 * Math.cos((c.lat * Math.PI) / 180)); }
    this.fleet.begin(); this.lamps.begin(); const back = this.hull, T0: P3 = [0, 0, 0], T1: P3 = [0, 0, 0];
    const { origin } = this, wants = new Map<string, { d: number; leg: number }>(), m = new Matrix4(), p: P3 = [0, 0, 0], q: P3 = [0, 0, 0], b = this.map.getBounds(), pad = 0.004;
    const own = this.cabin ? trains.find((x) => x.run.key === this.cabin) : undefined, sight = own ? this.ahead(own, tracksOf(own.run), 10) : null, cab = !!sight, depth = sight ? sight.eye[2] : 0; this.lift = Math.max(0, -depth);
    { const dim = cab ? Math.max(0, Math.min(1, (-depth - 0.4) / 2.6)) : 0; this.sun.intensity = this.full.sun * (1 - 0.95 * dim); this.ambient.intensity = this.full.sky + (Math.min(this.full.sky, 0.5) - this.full.sky) * dim; } // no daylight in a tunnel
    for (const [order, a] of [...trains, ...ghosts].entries()) {
      const old = order >= trains.length;
      if (hidden.has(a.run.kind) && a.run.key !== selected) continue;
      const i = a.where.kind === 'run' ? a.where.from : a.where.at, calls = a.run.train.calls, near = (x: Call | undefined) => !!x && this.zones.get(x.c) !== undefined;
      if (!near(calls[i]) || !(near(calls[i + 1]) || near(calls[i - 1]))) continue;
      const k = tracksOf(a.run), path = this.sampler(a.run, a, k);
      if (!path) continue;
      const set = this.consist(this.rolling.of(a.run).id, (a.run.train.dir === 1) !== this.turned(a.run, i, k)), total = set.len, mid = path.at(path.s, [0, 0, 0]), lon = mid[0] * 360 - 180, lat = (Math.atan(Math.exp((0.5 - mid[1]) * 2 * Math.PI)) * 360) / Math.PI - 90;
      if (lon < b.getWest() - pad || lon > b.getEast() + pad || lat < b.getSouth() - pad || lat > b.getNorth() + pad) continue;
      let front = path.s + total / 2; const mine = !old && a.run.key === this.cabin;
      if (!old) { // lamps
        path.at(front, T0); const nose = Math.max(this.night, T0[2] < -2.5 ? 1 : 0); if (nose > 0.03 && this.view(T0, 40).seen) this.lamps.front(this.pose(back, origin.local(T0), origin.local(path.at(front - 8, T1)), 8), nose, !mine);
        path.at(path.s - total / 2, T1); const end = Math.max(this.night, T1[2] < -2.5 ? 1 : 0); if (end > 0.03 && this.view(T1, 4).seen) this.lamps.tail(this.pose(back, origin.local(path.at(path.s - total / 2 + 8, T0)), origin.local(T1), 0), end);
      }
      if (mine) {
        const eye = origin.local(path.at(front - 1.4, T0)); this.side ??= new Lineside(this.scene); const now = path.legs[0].l.len, next = path.legs.find((x) => x.off > 0);
        this.side.draw({ s: front, at: (x) => origin.local(path.at(x, T1)), zeros: [...path.legs.filter((x) => x.off < 0).map((x) => x.off), 0, ...(next ? [now] : [])], stops: [0, now, ...(next ? [now + next.l.len] : [])], wired: this.wired(a.run, i) }, [eye[0], eye[1], eye[2] + 2.9], Math.max(0, Math.min(1, (-depth - 0.4) / 2.6)), this.night);
      }
      for (const [n, u] of set.units.entries()) {
        const s = front - u.len / 2, way = u.flip ? -1 : 1, [fa, ra] = STOCK[u.id].at; front -= u.len; path.at(s + way * fa, p); path.at(s + way * ra, q);
        const see = this.view([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], u.len / 2); if (!see.seen) continue;
        const size = (see.px * 20) / this.thrift, lod: Lod = old ? (size > 60 ? 1 : 2) : size > 110 ? 0 : size > 30 ? 1 : 2, A = origin.local(p), B = origin.local(q);
        this.pose(m, A, B, -ra);
        const deep = p[2] < -2.5 ? 1 : 0; if ((mine && n === 0) || (cab && depth < -2.5 && p[2] > depth + 6)) continue; // the driver sits in this one; from a tunnel nothing above can be seen
        const lead = n === 0, end = n === set.units.length - 1, f = lead && !u.flip ? 1 : end && u.flip ? 2 : 0, r = lead && u.flip ? 1 : end && !u.flip ? 2 : 0;
        if (this.fleet.car(u.id, lod, old, m, f, r, deep) !== 0 || !STOCK[u.id].bogie) continue;
        for (const x of [fa, ra]) { path.at(s + way * x + 0.8, T0); path.at(s + way * x - 0.8, T1); this.fleet.bogie(u.id, old, this.pose(back, origin.local(T0), origin.local(T1), 0.8)); }
      }
      if (old) { this.ghosts.push({ a, mid }); continue; } // ghosts set no switches
      const rear = path.s - total / 2; this.shown.push({ a, len: total, along: (d, o) => path.at(rear + d, o), head: path.at(path.s + total / 2, [0, 0, 0]), mid, tail: path.at(path.s - total / 2, [0, 0, 0]), code: a.where.kind === 'stop' ? calls[i].c : null, track: a.where.kind === 'stop' ? k[i] : -1 });
      // Switches: set before the train arrives, held until its tail has cleared. The nearest train decides.
      const v = a.where.kind === 'run' ? a.where.speed : 0, ahead = total / 2 + Math.max(180, v * 45), take = (h: Half, start: number) => { for (const x of h.sw) { const d = start + x.at - path.s; if (d > ahead || d < -total / 2 - 12) continue; const key = `${h.zone.code}/${x.i}`, far = Math.abs(d), old = wants.get(key); if (!old || far < old.d) wants.set(key, { d: far, leg: x.leg }); } };
      const starting = a.where.kind === 'stop' && a.t < calls[i].dep - 40;
      for (const { l, off } of path.legs) { if (starting && off >= 0 && i < calls.length - 1 && path.s === 0) continue; take(l.a, off); take(l.b, off + l.a.len); }
      if (starting && i > 0) { const l = this.span(a.run, i - 1, k).leg; if (l) { take(l.a, -l.len); take(l.b, -l.len + l.a.len); } }
    }
    this.fleet.end(); this.lamps.end(this.scale); if (!cab) this.side?.hide();
    const col = new Color();
    for (const d of this.drawn.values()) {
      d.group.position.set((d.o.x - origin.x) / origin.u, -(d.o.y - origin.y) / origin.u, 0); d.group.scale.setScalar(d.o.u / origin.u);
      d.under.position.copy(d.group.position); d.under.scale.copy(d.group.scale); d.group.visible = !cab || depth > -2.5; d.under.visible = !cab || depth < 1.5;
      for (const [g, set] of [[d.group, this.glass && !cab ? this.ghost : this.solid], [d.under, this.glass || cab ? this.solid : this.ghost]] as const) for (const o of g.children) if (o instanceof Mesh && o.userData.k) o.material = set[o.userData.k as 'bed'];
      if (!d.mesh) continue;
      d.mesh.visible = zoom > 16;
      if (!d.mesh.visible) continue;
      d.tongues.forEach((t, i) => {
        const w = wants.get(`${d.zone.code}/${i}`), was = t.pos, locked = !!w;
        if (w) t.want = w.leg;
        t.pos += Math.sign(t.want - t.pos) * Math.min(Math.abs(t.want - t.pos), dt / 4); // about four seconds to throw
        if (!d.dirty && was === t.pos && locked === t.locked) return;
        t.locked = locked;
        const lo = Math.floor(t.pos), hi = Math.min(t.angles.length - 1, lo + 1), da = Math.atan2(Math.sin(t.angles[hi] - t.angles[lo]), Math.cos(t.angles[hi] - t.angles[lo])), ang = t.angles[lo] + da * (t.pos - lo), cs = Math.cos(ang), sn = Math.sin(ang);
        m.set(cs, -sn, 0, t.p[0], sn, cs, 0, t.p[1], 0, 0, 1, t.p[2], 0, 0, 0, 1);
        d.mesh!.setMatrixAt(i, m); d.mesh!.setColorAt(i, col.set(Math.abs(t.want - t.pos) > 0.01 ? '#ffffff' : locked ? '#19a974' : '#8b989d'));
        d.mesh!.instanceMatrix.needsUpdate = true; if (d.mesh!.instanceColor) d.mesh!.instanceColor.needsUpdate = true;
      });
      d.dirty = false;
    }
    this.drawCourse(tracksOf);
  }
  private hull = new Matrix4();
  /** Places something whose front point is A and rear point is B; `rear` is how far its origin lies in front of B. */
  private pose(m: Matrix4, A: P3, B: P3, rear: number): Matrix4 {
    const dx = A[0] - B[0], dy = A[1] - B[1], dz = A[2] - B[2], l = Math.hypot(dx, dy) || 1, L = Math.hypot(l, dz) || 1, cx = dx / l, sy = dy / l, up = dz / L, fl = l / L;
    return m.set(cx * fl, -sy, -cx * up, B[0] + cx * fl * rear, sy * fl, cx, -sy * up, B[1] + sy * fl * rear, up, 0, fl, B[2] + up * rear + 0.3, 0, 0, 0, 1);
  }
  /** The way of the selected train on its own tracks, through every switch, as far as the rail data around here reaches. */
  course: Course | null = null;
  private ways = new Map<string, { mesh: Mesh; o: Origin; step: number; n: number }>(); private wayPaint = ribbonPaint(0.78); private wayGrey = ribbonPaint(0.5); private wayRun = '';
  private drawCourse(tracksOf: (r: Run) => Int8Array) {
    const c = this.course, seen = new Set<string>();
    if (c) {
      if (this.wayRun !== c.run.key) { this.wayRun = c.run.key; this.dropWays(); this.wayPaint.color.set(kindInfo.get(c.run.kind)!.paint); this.wayGrey.color.set('#7d9097'); }
      const { calls } = c.run.train, k = tracksOf(c.run), mpp = 1 / this.scale, wide = this.cabin ? 0.1 : Math.max(0.34, Math.min(7, 2.2 * mpp)); this.wayPaint.userData.wide.value = this.wayGrey.userData.wide.value = wide;
      for (let i = c.at; i < calls.length - 1; i++) {
        if (!this.zones.get(calls[i].c) || !this.zones.get(calls[i + 1].c)) continue;
        const l = this.zones.leg(calls[i].c, calls[i + 1].c, k[i], k[i + 1], !!calls[i + 1].alt); if (!l) continue;
        const key = `${i}/${k[i]}/${k[i + 1]}/${i >= c.last}`; let w = this.ways.get(key); seen.add(key);
        if (!w) {
          const n = Math.max(1, Math.ceil(l.len / 12)), step = l.len / n, p: P3 = [0, 0, 0], q: P3 = [0, 0, 0], at_ = (s: number, o: P3) => (s <= l.a.len ? at(l.a, s, o) : at(l.b, s - l.a.len, o)), first = at_(0, [0, 0, 0]), o = new Origin(first[0] * 360 - 180, (Math.atan(Math.exp((0.5 - first[1]) * 2 * Math.PI)) * 360) / Math.PI - 90), pos: number[] = [], side: number[] = [], idx: number[] = [];
          for (let j = 0; j <= n; j++) {
            at_(Math.max(0, j * step - 1), p); at_(Math.min(l.len, j * step + 1), q); const A = o.local(p), B = o.local(q), d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = -(B[1] - A[1]) / d, ny = (B[0] - A[0]) / d, m = o.local(at_(j * step, p));
            pos.push(m[0], m[1], m[2] + 0.42, m[0], m[1], m[2] + 0.42); side.push(nx, ny, -nx, -ny); if (j) { const b = j * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
          }
          const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('side', new BufferAttribute(new Float32Array(side), 2)); g.setIndex(idx);
          const mesh = new Mesh(g, i >= c.last ? this.wayGrey : this.wayPaint); mesh.frustumCulled = false; this.scene.add(mesh); w = { mesh, o, step, n }; this.ways.set(key, w);
        }
        const from = i === c.at ? Math.min(w.n, Math.floor((c.frac * l.len) / w.step)) : 0; w.mesh.geometry.setDrawRange(from * 6, Infinity);
        w.mesh.position.set((w.o.x - this.origin.x) / this.origin.u, -(w.o.y - this.origin.y) / this.origin.u, 0); w.mesh.scale.setScalar(w.o.u / this.origin.u); w.mesh.scale.z = 1;
      }
    }
    for (const [key, w] of this.ways) if (!seen.has(key)) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); this.ways.delete(key); }
    if (!c) this.wayRun = '';
  }
  private dropWays() { for (const w of this.ways.values()) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); } this.ways.clear(); }
  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) {
    const { origin: o } = this; (this.main ??= new Matrix4()).fromArray(args.defaultProjectionData.mainMatrix as number[]);
    this.matrix.fromArray(args.defaultProjectionData.mainMatrix as number[]).multiply(new Matrix4().set(o.u, 0, 0, o.x, 0, -o.u, 0, o.y, 0, 0, o.u, this.lift * o.u, 0, 0, 0, 1));
    // MapLibre ends its depth range 1% past the farthest ground it shows. Tunnels and underground stations lie 10 to 18 m down,
    // which close in (about zoom 16 and up, looking straight down) is past that plane, so the GPU dropped their track and trains.
    // Squeeze depth a little so it reaches below the ground; x, y and w stay as they were.
    const e = this.matrix.elements; for (const c of [2, 6, 10, 14]) e[c] = e[c] * DEPTH + e[c + 1] * (DEPTH - 1);
    if (!this.scene.visible) return;
    this.camera.projectionMatrix.copy(this.matrix); const v = this.eye.copy(this.matrix).invert().elements; this.depot.look.eye.value.set(v[8] / v[11], v[9] / v[11], v[10] / v[11]);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera); this.drew = true;
  }
  private eye = new Matrix4();
  /** Keeps an eye on the time between frames in which something was drawn, and trades detail for speed when they come too slowly. */
  watch(now: number) {
    const dt = now - this.last, drew = this.drew; this.last = now; this.drew = false; if (!drew || dt > 250) return; this.pace = this.pace ? this.pace * 0.95 + dt * 0.05 : 16;
    if (now - this.held < 1500) return; if (this.pace > 34 && this.thrift < 4) { this.thrift *= 1.25; this.held = now; if (this.thrift >= 3 && this.map.getPixelRatio() > 1.5) this.map.setPixelRatio(1.5); } else if (this.pace < 20 && this.thrift > this.floor) { this.thrift = Math.max(this.floor, this.thrift / 1.1); this.held = now; }
  }
  /** Screen position of a point given in mercator x/y and metres, or null when it is behind the camera. */
  screen(p: P3): { x: number; y: number } | null {
    const e = this.matrix.elements, [x, y, z] = this.origin.local(p), w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (w <= 0) return null;
    const c = this.map.getCanvas();
    return { x: ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w + 1) / 2 * c.clientWidth, y: (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) / 2 * c.clientHeight };
  }
  /**
   * The train whose cars are under a point of the screen; of several, the one in front. With `slack` (pixels) also the nearest one
   * that close by: further out a train is only a few pixels wide.
   */
  pick(x: number, y: number, slack = 0): Active | null {
    let on: Active | null = null, front = Infinity, near: Active | null = null, gap = slack; const p: P3 = [0, 0, 0];
    for (const s of this.shown) {
      if (s.a.run.key === this.cabin) continue; const n = Math.max(1, Math.round(s.len / 10)); let was: { x: number; y: number } | null = null;
      for (let i = 0; i <= n; i++) {
        s.along((i / n) * s.len, p); const { px } = this.view(p, 5), q = px ? this.screen([p[0], p[1], p[2] + 2.1]) : null, from = was; was = q; if (!q || !from) continue;
        const dx = q.x - from.x, dy = q.y - from.y, t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(from.x + dx * t - x, from.y + dy * t - y) - 2 * px;
        if (d <= 0 && -px < front) { front = -px; on = s.a; } else if (d < gap) { gap = d; near = s.a; }
      }
    }
    return on ?? near;
  }
  drawnZones() { return this.drawn.values(); }
  stats() { const i = this.renderer?.info.render; return { calls: i?.calls, triangles: i?.triangles, zones: this.drawn.size, trains: this.shown.length, cars: this.fleet.cars, thrift: this.thrift, pace: this.pace }; }
}
