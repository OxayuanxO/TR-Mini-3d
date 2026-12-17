// The close-up view: tracks, switches, platforms and full-length trains as a three.js layer inside the map.
import { onTheme, pal } from './theme.ts';
import { AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Camera, PerspectiveCamera, RepeatWrapping, Scene, ShapeUtils, SRGBColorSpace, Vector2, WebGLRenderer, type Material } from 'three';
import type { CustomLayerInterface, Map as MapLibre } from 'maplibre-gl';
import type { Call } from '../../shared/engine.ts';
import type { Active, Data, Kind, Run } from './data.ts';
import { kindInfo } from './data.ts';
import { at, mx, my, unit, Zones, type Half, type Leg, type Line, type Zone } from './zone.ts';
import { carGeometry, partAt, type ModelName } from './models.ts';

type P3 = [number, number, number];
export interface Formation { model: ModelName; cars: number; len: number }
interface Formations { byKind: Record<Kind, Formation>; byClass: Record<string, Formation>; branch: Formation & { lines: string[] } }
export const MICRO_ZOOM = 14;
/** Depth squeeze: keeps everything below the ground inside the depth range (MapLibre's near/far ratio needs less than 0.987). */
const DEPTH = 0.97;
/** 0 when only icons are shown, 1 when the 3D trains have taken over. */
export const microMix = (z: number) => Math.max(0, Math.min(1, (z - MICRO_ZOOM) / 0.7));
export interface Shown { a: Active; head: P3; mid: P3; tail: P3; code: string | null; track: number }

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
  private map!: MapLibre; private renderer!: WebGLRenderer; private scene = new Scene(); private camera: Camera = new PerspectiveCamera();
  private drawn = new Map<string, Drawn>(); private owned = new Set<number>();
  private cars = new Map<string, InstancedMesh>();
  private matrix = new Matrix4(); private origin = new Origin(121, 23.7);
  private solid!: Record<'bed' | 'rail' | 'plat', Material>; private ghost!: Record<'bed' | 'rail' | 'plat', Material>; private tongueMat!: Material;
  private route: Mesh | null = null; private routeKey = '';
  private forms!: Formations; private branch = new Set<string>();
  private data: Data;
  constructor(data: Data, forms: Formations) {
    this.data = data; this.forms = forms;
    for (const l of data.net.data.lines) if (forms.branch.lines.includes(l.name)) for (const [c] of l.stops.slice(1)) this.branch.add(c);
    this.zones.onload = () => this.map?.triggerRepaint();
  }
  formation(run: Run): Formation {
    const f = this.forms.byClass[run.train.cls] ?? this.forms.byKind[run.kind];
    return run.kind === 'local' && run.train.calls.some((c) => !c.pass && this.branch.has(c.c)) ? this.forms.branch : f;
  }
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    const sun = new DirectionalLight('#ffffff', 2.1), sky = new AmbientLight('#ffffff', 1.75); sun.position.set(-0.5, -0.8, 1.3);
    this.scene.add(sky, sun);
    // a little dimmer at night so the yard does not glare against the dark map
    const light = () => { sun.intensity = 2.1 * pal.light; sky.intensity = 1.75 * pal.light; map.triggerRepaint(); }; light(); onTheme(light);
    const tex = ballast(), make = (o: number) => { const x = o < 1 ? { transparent: true, opacity: o, depthWrite: false } : {}; return { bed: new MeshLambertMaterial({ map: tex, vertexColors: true, side: DoubleSide, ...x }), rail: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }), plat: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, ...x }) }; };
    this.solid = make(1); this.ghost = make(0.22); this.tongueMat = new MeshBasicMaterial({ color: '#ffffff' });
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
  private carMesh(f: Formation, part: 'head' | 'mid' | 'loco', kind: Kind, old = false): InstancedMesh {
    const key = `${f.model}/${part}/${f.len}/${kind}${old ? '/old' : ''}`, hit = this.cars.get(key);
    if (hit) return hit;
    const m = new InstancedMesh(carGeometry(f.model, part, f.len, kindInfo.get(kind)!.paint), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, transparent: old, opacity: old ? 0.36 : 1, depthWrite: !old }), part === 'mid' ? 420 : 90);
    m.frustumCulled = false; m.count = 0; this.cars.set(key, m); this.scene.add(m);
    return m;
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

  /** Called once per frame before drawing. `speed` is the clock speed, used to let switches jump when time runs fast. */
  update(trains: Active[], tracksOf: (r: Run) => Int8Array, selected: string | null, hidden: Set<Kind>, dt: number, ghosts: Active[] = []) {
    const zoom = this.map?.getZoom() ?? 0;
    this.shown = []; this.ghosts = [];
    const live = zoom >= MICRO_ZOOM - 0.2;
    this.scene.visible = live;
    if (!live) return;
    this.ensure();
    const c = this.map.getCenter(); this.origin = new Origin(c.lng, c.lat);
    const { origin } = this, counts = new Map<InstancedMesh, number>(), wants = new Map<string, { d: number; leg: number }>(), m = new Matrix4(), p: P3 = [0, 0, 0], q: P3 = [0, 0, 0], b = this.map.getBounds(), pad = 0.004;
    for (const [order, a] of [...trains, ...ghosts].entries()) {
      const old = order >= trains.length;
      if (hidden.has(a.run.kind) && a.run.key !== selected) continue;
      const i = a.where.kind === 'run' ? a.where.from : a.where.at, calls = a.run.train.calls, near = (x: Call | undefined) => !!x && this.zones.get(x.c) !== undefined;
      if (!near(calls[i]) || !(near(calls[i + 1]) || near(calls[i - 1]))) continue;
      const k = tracksOf(a.run), path = this.sampler(a.run, a, k);
      if (!path) continue;
      const f = this.formation(a.run), total = f.cars * f.len, mid = path.at(path.s, [0, 0, 0]), lon = mid[0] * 360 - 180, lat = (Math.atan(Math.exp((0.5 - mid[1]) * 2 * Math.PI)) * 360) / Math.PI - 90;
      if (lon < b.getWest() - pad || lon > b.getEast() + pad || lat < b.getSouth() - pad || lat > b.getNorth() + pad) continue;
      for (let n = 0; n < f.cars; n++) {
        const s = path.s + total / 2 - (n + 0.5) * f.len, A = origin.local(path.at(s + f.len * 0.35, p)), B = origin.local(path.at(s - f.len * 0.35, q)), { part, flip } = partAt(f.model, n, f.cars);
        const dx = (A[0] - B[0]) * (flip ? -1 : 1), dy = (A[1] - B[1]) * (flip ? -1 : 1), dz = (A[2] - B[2]) * (flip ? -1 : 1), l = Math.hypot(dx, dy) || 1, L = Math.hypot(l, dz) || 1, cx = dx / l, sy = dy / l, up = dz / L, fl = l / L;
        m.set(cx * fl, -sy, -cx * up, (A[0] + B[0]) / 2, sy * fl, cx, -sy * up, (A[1] + B[1]) / 2, up, 0, fl, (A[2] + B[2]) / 2 + 0.3, 0, 0, 0, 1);
        const mesh = this.carMesh(f, part, a.run.kind, old), at = counts.get(mesh) ?? 0;
        if (at < mesh.instanceMatrix.count) { mesh.setMatrixAt(at, m); counts.set(mesh, at + 1); }
      }
      if (old) { this.ghosts.push({ a, mid }); continue; } // ghosts set no switches
      this.shown.push({ a, head: path.at(path.s + total / 2, [0, 0, 0]), mid, tail: path.at(path.s - total / 2, [0, 0, 0]), code: a.where.kind === 'stop' ? calls[i].c : null, track: a.where.kind === 'stop' ? k[i] : -1 });
      // Switches: set before the train arrives, held until its tail has cleared. The nearest train decides.
      const v = a.where.kind === 'run' ? a.where.speed : 0, ahead = total / 2 + Math.max(180, v * 45), take = (h: Half, start: number) => { for (const x of h.sw) { const d = start + x.at - path.s; if (d > ahead || d < -total / 2 - 12) continue; const key = `${h.zone.code}/${x.i}`, far = Math.abs(d), old = wants.get(key); if (!old || far < old.d) wants.set(key, { d: far, leg: x.leg }); } };
      const starting = a.where.kind === 'stop' && a.t < calls[i].dep - 40;
      for (const { l, off } of path.legs) { if (starting && off >= 0 && i < calls.length - 1 && path.s === 0) continue; take(l.a, off); take(l.b, off + l.a.len); }
      if (starting && i > 0) { const l = this.span(a.run, i - 1, k).leg; if (l) { take(l.a, -l.len); take(l.b, -l.len + l.a.len); } }
    }
    for (const mesh of this.cars.values()) { mesh.count = counts.get(mesh) ?? 0; mesh.instanceMatrix.needsUpdate = true; }
    const col = new Color();
    for (const d of this.drawn.values()) {
      d.group.position.set((d.o.x - origin.x) / origin.u, -(d.o.y - origin.y) / origin.u, 0); d.group.scale.setScalar(d.o.u / origin.u);
      d.under.position.copy(d.group.position); d.under.scale.copy(d.group.scale);
      for (const [g, set] of [[d.group, this.glass ? this.ghost : this.solid], [d.under, this.glass ? this.solid : this.ghost]] as const) for (const o of g.children) if (o instanceof Mesh && o.userData.k) o.material = set[o.userData.k as 'bed'];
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
    this.drawRoute(trains, tracksOf, selected);
  }
  /** The road set for the selected train: where it will go through the switches ahead. */
  private drawRoute(trains: Active[], tracksOf: (r: Run) => Int8Array, selected: string | null) {
    const a = trains.find((x) => x.run.key === selected), path = a && this.sampler(a.run, a, tracksOf(a.run)), key = path ? `${selected}/${Math.round(path.s / 15)}/${path.legs[0].l.len}` : '';
    if (this.route) this.route.position.set(...((o: Origin): P3 => [(o.x - this.origin.x) / this.origin.u, -(o.y - this.origin.y) / this.origin.u, 0])(this.route.userData.o as Origin));
    if (key === this.routeKey) return;
    this.routeKey = key;
    if (this.route) { this.scene.remove(this.route); this.route.geometry.dispose(); this.route = null; }
    if (!a || !path) return;
    const pts: P3[] = []; for (let s = 0; s <= 1500; s += 12) pts.push(path.at(path.s + s, [0, 0, 0]));
    const o = new Origin(this.map.getCenter().lng, this.map.getCenter().lat), l: Line = { p: new Float64Array(pts.flat()), cum: new Float64Array(pts.map((_, i) => i * 12)), len: (pts.length - 1) * 12 }, b = new Builder();
    b.ribbon(l, o, 0.34, 0.42, kindInfo.get(a.run.kind)!.paint);
    this.route = b.mesh(new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, side: DoubleSide })); this.route!.frustumCulled = false; this.route!.userData.o = o;
    this.scene.add(this.route!);
  }
  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) {
    const { origin: o } = this;
    this.matrix.fromArray(args.defaultProjectionData.mainMatrix as number[]).multiply(new Matrix4().set(o.u, 0, 0, o.x, 0, -o.u, 0, o.y, 0, 0, o.u, 0, 0, 0, 0, 1));
    // MapLibre ends its depth range 1% past the farthest ground it shows. Tunnels and underground stations lie 10 to 18 m down,
    // which close in (about zoom 16 and up, looking straight down) is past that plane, so the GPU dropped their track and trains.
    // Squeeze depth a little so it reaches below the ground; x, y and w stay as they were.
    const e = this.matrix.elements; for (const c of [2, 6, 10, 14]) e[c] = e[c] * DEPTH + e[c + 1] * (DEPTH - 1);
    if (!this.scene.visible) return;
    this.camera.projectionMatrix.copy(this.matrix);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
  /** Screen position of a point given in mercator x/y and metres, or null when it is behind the camera. */
  screen(p: P3): { x: number; y: number } | null {
    const e = this.matrix.elements, [x, y, z] = this.origin.local(p), w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (w <= 0) return null;
    const c = this.map.getCanvas();
    return { x: ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w + 1) / 2 * c.clientWidth, y: (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) / 2 * c.clientHeight };
  }
  drawnZones() { return this.drawn.values(); }
  stats() { const i = this.renderer?.info.render; return { calls: i?.calls, triangles: i?.triangles, zones: this.drawn.size, trains: this.shown.length }; }
}
