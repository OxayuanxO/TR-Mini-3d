// Platforms with what stands on them: name boards, roofs, columns, benches, bins, lamps, platform numbers, footbridges with stairs and lifts.
// Shapes follow photographs of TRA stations; what is taken from the map and what is estimated is said in layout.ts.
import { DoubleSide, Mesh, MeshBasicMaterial, type Group, type Material, type ShaderMaterial } from 'three';
import names from '../../../../data/station-names.json' with { type: 'json' };
import use from '../../../../data/boards.json' with { type: 'json' };
import scenes from '../../../../data/scene.json' with { type: 'json' };
import doors from '../../../../data/platform-doors.json' with { type: 'json' };
import { Builder, handOver } from '../builder.ts';
import type { Origin } from '../zone.ts';
import { bar } from '../overhead.ts';
import { hasStaff, type Face as Edge } from '../platform.ts';
import type { Mids } from '../track/mid.ts';
import { mx, my, type Zone } from '../zone.ts';
import { says, Ways, type Lines, type Say } from './boards.ts';
import { deep, hangUp, hung } from './deep.ts';
import {
  ABREAST,
  back,
  boardOf,
  box,
  CLOCK,
  EXIT,
  inside,
  on,
  PIDS,
  plans,
  roofOver,
  spot,
  type Hung,
  type P3,
  type Plan,
  type Row,
  type Scene,
} from './layout.ts';
import { lift } from './flight.ts';
import { well } from './wells.ts';
import { clock, lcd, led, type Screen } from './pids.ts';
import { CEILING } from './low.ts';
import { above, climbs, legs, LIFT, OVER, STAIR } from './stand.ts';
import { RopeDoor, SHEET, type Spec } from './rope.ts';
import { board, cutOut, number, posts, sheet, upright, type Name } from './sign.ts';

type V = [number, number];
const C = {
  frame: '#1d2022',
  post: '#24282a',
  steel: '#8f979a',
  white: '#e4e7e4',
  roof: '#c3ccca',
  under: '#eceeea',
  seat: '#3f7f8f',
  seat2: '#c9cfd0',
  bin: '#4d8a5b',
  bin2: '#4a6f9e',
  bin3: '#7c8487',
  lamp: '#fff7e2',
  wall: '#d3d6cf',
  floor: '#b7b8b1',
  step: '#c4c3bb',
  glass: '#a9c0c6',
  vend: '#c8352f',
  vend2: '#e9ebea',
  yellow: '#e2a51f',
};
/** Height of the floor of a footbridge above the rails' base: clear of the wires. */
export interface Info {
  /** The number of one side of a platform, as 2A, where it is known. */ ref?: (
    code: string,
    track: number,
  ) => string | null;
  lines: Lines;
  en: Map<string, { n: string; en: string }>;
}
const NAMES = names.stations as unknown as Record<string, { ja: string; ko: string; at?: [string, string] }>,
  USE = use.stations as unknown as Record<string, Record<string, [0 | 1, string | null, string | null][]>>,
  SCENE = scenes as unknown as Record<string, Scene>;
let ways: Ways | null = null;

/** What the boards along one platform edge say, the usual way first. */
export function sayings(z: Zone, face: Edge, info: Info): Say[] {
  ways ??= new Ways(info.lines);
  const u = USE[z.code]?.[face.track];
  return u?.length
    ? u.map(([dir, prev, next]) => ({ dir, prev, next, south: ways!.bound(prev, z.code, next) }))
    : says(z.f, face.track, ways);
}

/** How many boards stand side by side: two on a main line where trains use the track both ways. */
export function abreast(z: Zone, a: Edge, b: Edge | null, info: Info): number {
  ways ??= new Ways(info.lines);
  return ways.main.has(z.code) ? Math.max(1, sayings(z, a, info).length, b ? sayings(z, b, info).length : 0) : 1;
}

/** Painted faces in use, with how many pieces show each: thrown away with the last one, for each takes three megabytes. */
export type Faces = Map<
  string,
  {
    m: MeshBasicMaterial;
    n: number;
    /** A display: what it is made of, and the track whose trains it shows. */ screen?: Screen;
    code?: string;
    track?: number;
  }
>;
interface Piece {
  x: number;
  y: number;
  r: number;
  low: boolean;
  make: () => Mesh[];
  on: Mesh[] | null;
  faces: Set<string>;
}
/** Everything around the platforms of one station. */
export class Station {
  plans: Plan[];
  /** Platform doors made of ropes, with the track each stands along. */ gates: {
    track: number;
    door: RopeDoor;
    up?: number;
  }[] = [];
  private pieces: Piece[] = [];
  private z: Zone;
  private o: Origin;
  private info: Info;
  private faces: Faces;
  private using = new Set<string>();
  private m: Mids;
  private scene: { roofs: number[][][]; shelter: number[]; lifts: V[] } | null;
  constructor(z: Zone, o: Origin, edges: Edge[], m: Mids, info: Info, faces: Faces, ropes: ShaderMaterial) {
    this.z = z;
    this.o = o;
    this.info = info;
    this.faces = faces;
    this.m = m;
    const s = SCENE[z.code],
      at = ([lon, lat]: V) => {
        const p = o.local([mx(lon), my(lat), 0]);
        return [p[0], p[1]] as V;
      };
    this.scene = s ? { roofs: s.roofs.map((r) => r.map(at)), shelter: s.shelter, lifts: s.lifts.map(at) } : null;
    const rings = z.f.platforms.map((p) => p.p.map(at));
    this.plans = plans(
      z.f,
      edges,
      rings,
      hasStaff(z.code),
      this.scene,
      above(z.f, s ?? null, at),
      (a, b) => abreast(z, a, b, info),
      at,
    );
    for (const p of this.plans)
      for (let x = 0; x < p.len; x += 60) {
        const c = on(p, Math.min(p.len, x + 30)).p;
        this.pieces.push({
          x: c[0],
          y: c[1],
          r: 40,
          low: p.kind === 'low',
          faces: new Set(),
          make: () => this.furnish(p, x, x + 60 >= p.len ? p.len + 1 : x + 60),
          on: null,
        });
      }
    for (const spec of (doors.stations as unknown as Record<string, Spec[]>)[z.code] ?? []) {
      // the door is there as long as the platform is the one it was put up on
      const f = edges.find((e) => e.track === spec.track && z.f.platforms[e.plat].ref === spec.platform);
      if (!f) continue;
      const door = new RopeDoor(spec, f);
      this.gates.push({ track: f.track, door });
      this.pieces.push({
        x: door.mid[0],
        y: door.mid[1],
        r: door.half,
        low: z.f.platforms[f.plat].z < -2,
        faces: new Set(),
        make: () =>
          door.make(
            this.mat(`rope|${z.code}|${spec.track}`, () => new MeshBasicMaterial({ map: posts(door.labels(), SHEET) })),
            ropes,
          ),
        on: null,
      });
    }
  }
  /** Roofs, footbridges and lifts: seen from further off as well. `put` takes a finished piece, its paint, and whether it is below the ground. */
  coarse(put: (b: Builder, k: 'plat' | 'rail' | 'roof') => void) {
    const solid = new Builder(),
      roof = new Builder();
    for (const p of this.plans) for (const [a, b] of p.roof) this.canopy(p, a, b, solid, roof);
    const s = SCENE[this.z.code];
    if (s) this.over(s, solid, roof);
    put(solid, 'plat');
    put(roof, 'roof');
  }
  private canopy(p: Plan, a: number, b: number, solid: Builder, roof: Builder) {
    const n = Math.max(1, Math.round((b - a) / 6)),
      high = p.kind === 'high',
      cut = (s: number) => {
        const r = on(p, s),
          { y0, y1, mid, h } = roofOver(p, r),
          k = high ? 7 : p.b ? 3 : 2,
          y = (i: number) => (p.b && !high && i === 1 ? mid : y0 + ((y1 - y0) * i) / (k - 1));
        return Array.from({ length: k }, (_, i) => ({ p: spot(r, y(i), 0, h(y(i))) }));
      };
    let was = cut(a);
    for (let i = 1; i <= n; i++) {
      const now = cut(a + ((b - a) * i) / n),
        t = 0.13,
        up = (q: P3, h: number): P3 => [q[0], q[1], q[2] + h];
      for (let j = 1; j < now.length; j++) {
        const [A, B, D, E] = [was[j - 1].p, now[j - 1].p, now[j].p, was[j].p];
        roof.quad(up(A, t), up(B, t), up(D, t), up(E, t), C.roof);
        roof.quad(A, B, D, E, C.under);
      }
      for (const j of [0, now.length - 1])
        roof.quad(was[j].p, now[j].p, up(now[j].p, 0.24), up(was[j].p, 0.24), C.white);
      if (i === 1 || i === n) {
        const e = i === 1 ? was : now;
        for (let j = 1; j < e.length; j++)
          roof.quad(e[j - 1].p, e[j].p, up(e[j].p, 0.24), up(e[j - 1].p, 0.24), C.white);
      }
      was = now;
    }
    for (const s of p.columns) if (s >= a && s <= b) this.column(p, s, solid);
  }
  private column(p: Plan, s: number, b: Builder) {
    const r = on(p, s),
      high = p.kind === 'high',
      y = p.b ? r.w / 2 : back(p, r),
      foot = spot(r, y),
      top = high ? 4.9 : 3.35;
    box(b, r, y, 0, 0.14, 0.14, 0, top, C.white);
    box(b, r, y, 0, 0.24, 0.24, 0, 0.35, C.steel);
    const arm = (v: number, h: number) =>
      bar(b, [foot[0], foot[1], foot[2] + top - 0.75], spot(r, v, 0, h), 0.06, C.white);
    if (high) {
      arm(Math.max(0.7, y - 2.6), 4.45);
      arm(Math.min(r.w - 0.7, y + 2.6), 4.45);
    } else {
      arm(Math.max(0.5, y - 2.3), p.b ? 3.7 : 3.75);
      if (r.w - y > 1.6) arm(Math.min(r.w - 0.5, y + 2.3), p.b ? 3.7 : 3.4);
    }
  }
  /** Footbridges, their stairs and lifts, where OpenStreetMap has them. */
  private over(s: Scene, b: Builder, roof: Builder) {
    const at = ([lon, lat]: V) => {
        const p = this.o.local([mx(lon), my(lat), 0]);
        return [p[0], p[1]] as V;
      },
      rings = this.z.f.platforms.map((p) => ({ ring: p.p.map(at), z: p.z })),
      ground = ([x, y]: V) => (rings.some((q) => Math.abs(q.z) < 2 && inside(q.ring, x, y)) ? 1.15 : 0);
    const walk = (pts: V[], w: number, covered: boolean, h: (t: number) => number, stairs: boolean) => {
      const cum = [0];
      pts.forEach((q, i) => {
        if (i) cum.push(cum[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]));
      });
      const L = cum[cum.length - 1];
      if (L < 1) return;
      const n = pts.map((_, i) => {
          const a = pts[Math.max(0, i - 1)],
            c = pts[Math.min(pts.length - 1, i + 1)],
            l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
          return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l] as V;
        }),
        W = w / 2;
      for (let i = 1; i < pts.length; i++) {
        const d = cum[i] - cum[i - 1],
          k = stairs ? Math.max(1, Math.round((Math.abs(h(cum[i] / L) - h(cum[i - 1] / L)) || 0.17) / 0.17)) : 1,
          q = (t: number, y: number, z: number): P3 => {
            const N = [n[i - 1][0] + (n[i][0] - n[i - 1][0]) * t, n[i - 1][1] + (n[i][1] - n[i - 1][1]) * t];
            return [
              pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t + N[0] * y,
              pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t + N[1] * y,
              z,
            ];
          },
          z = (t: number) => h((cum[i - 1] + d * t) / L);
        if (stairs)
          for (let j = 0; j < k; j++) {
            const t0 = j / k,
              t1 = (j + 1) / k,
              z1 = z(t1),
              z0 = z(t0);
            b.quad(q(t0, -W, z1), q(t1, -W, z1), q(t1, W, z1), q(t0, W, z1), C.step);
            b.quad(q(t0, -W, z0), q(t0, W, z0), q(t0, W, z1), q(t0, -W, z1), '#a9a89f');
          }
        else b.quad(q(0, -W, z(0)), q(1, -W, z(1)), q(1, W, z(1)), q(0, W, z(0)), C.floor);
        b.quad(q(0, -W, z(0) - 0.4), q(1, -W, z(1) - 0.4), q(1, W, z(1) - 0.4), q(0, W, z(0) - 0.4), C.wall);
        for (const s of [1, -1]) {
          b.quad(
            q(0, W * s, z(0) - 0.45),
            q(1, W * s, z(1) - 0.45),
            q(1, W * s, z(1) + 1.1),
            q(0, W * s, z(0) + 1.1),
            C.wall,
          );
          const posts = Math.max(1, Math.round(d / 3));
          if (covered)
            for (let j = 0; j <= posts; j++)
              bar(b, q(j / posts, W * s, z(j / posts) + 1.1), q(j / posts, W * s, z(j / posts) + 2.55), 0.05, C.steel);
        }
        if (covered) {
          const O = W + 0.25;
          roof.quad(q(0, -O, z(0) + 2.55), q(1, -O, z(1) + 2.55), q(1, 0, z(1) + 2.85), q(0, 0, z(0) + 2.85), C.roof);
          roof.quad(q(0, 0, z(0) + 2.85), q(1, 0, z(1) + 2.85), q(1, O, z(1) + 2.55), q(0, O, z(0) + 2.55), C.roof);
        }
      }
      if (!stairs)
        for (const { p, pair } of legs(pts, w))
          if (this.free(p, 2.4))
            for (const e of pair)
              if (this.free(e, 2.1)) bar(b, [e[0], e[1], ground(p)], [e[0], e[1], OVER - 0.4], 0.22, C.wall, 6);
    };
    for (const x of s.bridges) walk(x.p.map(at), x.w, x.roof === 1 || !!s.roofs.length, () => OVER, false);
    for (const x of s.stairs) {
      const p = x.p.map(at),
        foot = ground(p[0]);
      if (!climbs(p, foot)) continue;
      walk(p, Math.min(x.w, STAIR), true, (t) => foot + (OVER - foot) * t, true);
    }
    const bridge = s.bridges.flatMap((x) => x.p.map(at));
    for (const e of s.lifts) {
      const p = at(e);
      if (!bridge.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14) || !this.free(p, 2.6)) continue;
      const z0 = ground(p),
        top = OVER + 3.2,
        r = LIFT,
        c = (x: number, y: number, h: number): P3 => [p[0] + x * r, p[1] + y * r, h];
      for (const [x0, y0, x1, y1] of [
        [-1, -1, 1, -1],
        [1, -1, 1, 1],
        [1, 1, -1, 1],
        [-1, 1, -1, -1],
      ]) {
        b.quad(c(x0, y0, z0), c(x1, y1, z0), c(x1, y1, top), c(x0, y0, top), C.glass);
        bar(b, c(x0, y0, z0), c(x0, y0, top), 0.09, C.steel);
      }
      b.quad(c(-1.1, -1.1, top), c(1.1, -1.1, top), c(1.1, 1.1, top), c(-1.1, 1.1, top), C.white);
    }
  }
  /** No track on the ground within `d` metres. */
  private free(p: V, d: number) {
    for (const n of [
      [1, 0],
      [0, 1],
    ] as V[])
      if (this.m.beside({ s: 0, p: [p[0], p[1], 0], n }, d * 1.42).some((x) => x.z > -3)) return false;
    return true;
  }

  private mat(key: string, make: () => MeshBasicMaterial) {
    const f = this.faces.get(key) ?? this.faces.set(key, { m: make(), n: 0 }).get(key)!;
    if (!this.using.has(key)) {
      this.using.add(key);
      f.n++;
    }
    return f.m;
  }
  /** A display for a track, shared by all boards that show the same. */
  private screen(key: string, track: number, make: () => Screen) {
    this.mat(key, () => new MeshBasicMaterial());
    const f = this.faces.get(key)!;
    if (!f.screen) {
      f.screen = make();
      f.code = this.z.code;
      f.track = track;
    }
    return f.screen;
  }
  private drop(q: Piece) {
    for (const m of q.on ?? []) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    for (const k of q.faces) {
      const f = this.faces.get(k);
      if (f && --f.n <= 0) {
        f.screen?.dispose();
        f.m.map?.dispose();
        f.m.dispose();
        this.faces.delete(k);
      }
    }
    q.faces.clear();
    q.on = null;
  }
  dispose() {
    for (const q of this.pieces) if (q.on) this.drop(q);
  }
  private name(c: string): Name {
    const n = this.info.en.get(c)!,
      x = NAMES[c];
    return { zh: n.n, en: n.en, ja: x.ja, ko: x.ko, at: x.at };
  }
  private furnish(p: Plan, from: number, to: number): Mesh[] {
    const b = new Builder(),
      out: Mesh[] = [],
      panels = new Map<Material, Builder>(),
      panel = (m: Material) => panels.get(m) ?? panels.set(m, new Builder()).get(m)!,
      here = (s: number) => s >= from && s < to,
      ref = this.z.f.platforms[p.plat].ref;
    const w = (ways ??= new Ways(this.info.lines)),
      main = w.main.has(this.z.code),
      A = sayings(this.z, p.a, this.info),
      B = p.b ? sayings(this.z, p.b, this.info) : A;
    for (const s of p.boards)
      if (here(s))
        for (let i = 0; i < p.abreast; i++) {
          const r = on(p, s);
          this.board(
            b,
            panel,
            { ...r, p: spot(r, 0, (i - (p.abreast - 1) / 2) * ABREAST) },
            p,
            A[Math.min(i, A.length - 1)],
            B[Math.min(i, B.length - 1)],
            main,
          );
        }
    p.columns.forEach((s, i) => {
      if (!here(s) || i % 2 || !ref) return;
      const r = on(p, s),
        y = p.b ? r.w / 2 : back(p, r);
      for (const k of [1, -1] as const) this.plate(panel, r, y, k, ref, A[0], main);
    });
    p.benches.forEach((s) => {
      if (!here(s)) return;
      const r = on(p, s);
      const y = p.b ? r.w / 2 : back(p, r) + 0.2,
        look = p.low?.look;
      if (look?.stool) this.stools(b, r, y);
      else this.bench(b, r, y, !!p.b, look?.seat);
    });
    for (const s of p.bins)
      if (here(s)) {
        const r = on(p, s);
        this.bins(b, r, p.b ? r.w / 2 : back(p, r) + 0.2, 0);
      }
    for (const s of p.vending)
      if (here(s)) {
        const r = on(p, s);
        this.vending(b, r, p.b ? r.w / 2 : back(p, r) + 0.2, 0.53);
      }
    for (const s of p.lamps) if (here(s)) this.lamp(b, on(p, s), p);
    for (const [e, x] of [
      [0, 0],
      [1, p.len],
    ] as const)
      if (here(x)) this.fence(b, on(p, x), e ? 1 : -1);
    for (const [a, z] of p.roof)
      for (let s = a + 3; s < z - 1; s += 6)
        if (here(s)) {
          const r = on(p, s),
            high = p.kind === 'high',
            h = high ? 4.55 : 3.5,
            y = p.b ? r.w / 2 : back(p, r);
          for (const d of p.b ? [-1.5, 1.5] : [-1.2])
            if (y + d > 0.5 && y + d < r.w - 0.4) {
              box(b, r, y + d, 0, 0.09, 0.62, h - 0.12, h, C.white);
              b.quad(
                spot(r, y + d - 0.07, -0.6, h - 0.125),
                spot(r, y + d + 0.07, -0.6, h - 0.125),
                spot(r, y + d + 0.07, 0.6, h - 0.125),
                spot(r, y + d - 0.07, 0.6, h - 0.125),
                C.lamp,
              );
            }
        }
    const clear = new Builder();
    if (p.low) {
      const kit = {
        b,
        clear,
        sheet: panel(this.mat('signs', () => new MeshBasicMaterial({ map: sheet() }))),
        name: panel(
          this.mat(
            `up|${this.z.code}`,
            () => new MeshBasicMaterial({ map: upright(this.name(this.z.code), p.low!.look.ink) }),
          ),
        ),
        plate: (e: 0 | 1) => {
          const f = e && p.b ? p.b : p.a,
            num = this.info.ref?.(this.z.code, f.track) ?? ref,
            say = (e ? B : A)[0];
          return num ? panel(this.numbered(num, say, main)) : null;
        },
      };
      deep(p, p.low, from, to, kit);
    }
    if (!p.low) {
      // what a staffed station has between its columns, and the ways down from a viaduct
      const z = p.rows[0].p[2],
        common = () => panel(this.mat('signs', () => new MeshBasicMaterial({ map: sheet() }))),
        up = (r: Row, y: number, x: number, k: number): [V, V] => {
          const q = spot(r, y, x);
          return [
            [q[0], q[1]],
            [r.u[0] * k, r.u[1] * k],
          ];
        };
      for (const s of p.posters)
        if (here(s)) {
          const r = on(p, s),
            y = back(p, r);
          box(b, r, y, 0, 0.4, 0.03, 0.96, 2.08, C.frame);
          (['safe', 'help'] as const).forEach((q, i) =>
            hangUp(
              common(),
              ...up(r, y, i ? 0.034 : -0.034, i ? 1 : -1),
              z,
              0.99,
              0.74,
              1.06,
              cutOut(p.posters.indexOf(s) % 2 && !i ? 'fare' : q),
            ),
          );
        }
      for (const s of p.fire)
        if (here(s)) {
          const r = on(p, s),
            y = back(p, r);
          box(b, r, y, 0, 0.3, 0.12, 0.1, 1.05, '#b8242b');
          hangUp(common(), ...up(r, y, 0.127, 1), z, 0.16, 0.56, 0.84, cutOut('hose'));
        }
      for (const q of p.wells) if (here(q.s)) well(b, clear, q.x, z);
      if (p.lift && here(p.lift.s)) {
        const { c, u } = p.lift,
          f: V = [c[0] + u[0] * (LIFT + 0.11), c[1] + u[1] * (LIFT + 0.11)];
        lift(b, clear, { c, u, mapped: false }, z, '#cfd5d6', true);
        hangUp(common(), f, u, z, 2.36, 1.2, 0.4, cutOut('lift'));
      }
    }
    for (const x of p.hang) if (here(x.s)) this.hung(b, panel, p, x);
    if (clear.m) {
      const m = this.mat(
        'glass',
        () =>
          new MeshBasicMaterial({
            color: '#b9d3da',
            transparent: true,
            opacity: 0.2,
            side: DoubleSide,
            depthWrite: false,
          }),
      );
      panels.set(m, clear);
    }
    const mesh = (x: Builder, m: Material | null) => {
      const g = x.geometry();
      if (!g) return;
      const o = new Mesh(g, m ?? undefined);
      if (!m) o.userData.k = 'plat';
      else {
        o.userData.face = true;
        if (m.transparent) o.renderOrder = 5;
      }
      out.push(o);
    };
    mesh(b, null);
    for (const [m, x] of panels) mesh(x, m);
    return out;
  }
  private board(
    b: Builder,
    panel: (m: Material) => Builder,
    r: Row,
    p: Plan,
    a: Say | undefined,
    c: Say | undefined,
    main: boolean,
  ) {
    if (!a && !c) return;
    const y = back(p, r),
      old = !main,
      W = old ? 0.86 : 0.81,
      H = old ? 1.06 : 1,
      low = old ? 1.15 : 1.12,
      T = 0.045,
      km = (say: Say): [number | null, number | null] => [
        say.prev ? ways!.km(say.prev, this.z.code) : null,
        say.next ? ways!.km(this.z.code, say.next) : null,
      ];
    const frame = old ? C.steel : C.frame,
      F = old ? 0.035 : 0.055;
    for (const s of [-1, 1]) {
      const x = s * (W + F + (old ? -0.12 : 0.055));
      if (old) {
        bar(b, spot(r, y, x, 0), spot(r, y, x, low), 0.045, C.steel, 6);
      } else box(b, r, y, x, 0.07, 0.055, 0, low + H + 0.12, C.post);
      box(b, r, y, s * (W + F / 2), T, F / 2, low - F, low + H + F, frame);
    }
    for (const h of [low - F, low + H]) box(b, r, y, 0, T, W, h, h + F, frame);
    for (const [k, say, edge] of [
      [-1, a, p.a],
      [1, c, p.b ?? p.a],
    ] as const) {
      // k = -1: the face towards the first edge, seen looking away from it
      if (!say) continue;
      const u: V = this.along(edge, r),
        run = say.dir === edge.dir ? 1 : -1,
        look: V = [r.inn[0] * -k, r.inn[1] * -k],
        right: V = [look[1], -look[0]],
        to = (u[0] * right[0] + u[1] * right[1]) * run > 0,
        key = `${this.z.code}|${say.prev}|${say.next}|${say.south}|${to}|${old}`;
      const m = this.mat(
          key,
          () =>
            new MeshBasicMaterial({
              map: board({
                me: this.name(this.z.code),
                prev: say.prev ? this.name(say.prev) : null,
                next: say.next ? this.name(say.next) : null,
                south: say.south,
                right: to,
                old,
                km: km(say),
              }),
            }),
        ),
        s = right[0] * r.u[0] + right[1] * r.u[1] > 0 ? 1 : -1,
        d = y + k * (T + 0.004);
      panel(m).quad(
        spot(r, d, -W * s, low),
        spot(r, d, W * s, low),
        spot(r, d, W * s, low + H),
        spot(r, d, -W * s, low + H),
        '#ffffff',
        [0, 0, 1, 0, 1, 1, 0, 1],
      );
    }
  }
  /** Which way the edge's own direction points here. */
  private along(e: Edge, r: Row): V {
    const a = e.spots[0],
      b = e.spots[e.spots.length - 1],
      s = (b[0] - a[0]) * r.u[0] + (b[1] - a[1]) * r.u[1] > 0 ? 1 : -1;
    return [r.u[0] * s, r.u[1] * s];
  }
  /** A display, an exit sign or a clock across the platform, with its case. */
  private hung(b: Builder, panel: (m: Material) => Builder, p: Plan, x: Hung) {
    const r = on(p, x.s),
      top = p.kind === 'low' ? CEILING : roofOver(p, r).h(Math.min(x.y, r.w - 0.4)),
      z = r.p[2],
      c = spot(r, x.y),
      at: V = [c[0], c[1]],
      face = (d: number, k: number): [V, V] => [
        [at[0] + r.u[0] * (d / 2 + 0.004) * k, at[1] + r.u[1] * (d / 2 + 0.004) * k],
        [r.u[0] * k, r.u[1] * k],
      ];
    if (x.what === 'exit') {
      const f = p.low ? p.low.flights[x.i!] : p.wells[x.i!].x,
        k = f.u[0] * r.u[0] + f.u[1] * r.u[1] > 0 ? -1 : 1,
        [q, n] = face(EXIT.d, k);
      hung(b, r, x.y, x.up, EXIT, top, C.steel);
      hangUp(
        panel(this.mat('signs', () => new MeshBasicMaterial({ map: sheet() }))),
        q,
        n,
        z,
        x.up + 0.01,
        EXIT.w - 0.02,
        EXIT.h - 0.02,
        cutOut('exit'),
      );
      return;
    }
    const pids = x.what === 'pids',
      kind = boardOf(this.z.code),
      size = pids ? PIDS[kind] : CLOCK,
      track = (x.edge && p.b ? p.b : p.a).track;
    hung(b, r, x.y, x.up, size, top, pids && kind === 'led' ? '#d9d2c5' : C.frame);
    for (const k of [1, -1]) {
      const [q, n] = face(size.d, k),
        out = -(-n[1] * r.inn[0] + n[0] * r.inn[1]) * (x.edge ? -1 : 1) > 0,
        m = pids ? 0.02 : 0.05,
        w = size.w - m * 2,
        h = size.h - m * 2,
        key = pids ? `${kind}|${this.z.code}|${track}|${out}` : 'clock',
        scr = this.screen(key, track, () => (pids ? (kind === 'lcd' ? lcd : led)(out) : clock())); // the platform number is on the side of its track
      scr.parts.forEach((part, i) => {
        const [a, c0, e, d] = part.at,
          f = this.within(q, n, ((a + e - 1) / 2) * w, 0.003 * Math.min(1, i)),
          v = part.half === undefined ? [0, 1] : part.half ? [0, 0.5] : [0.5, 1];
        hangUp(panel(part.m), f, n, z, x.up + m + c0 * h, (e - a) * w, (d - c0) * h, [
          0,
          v[0],
          1,
          v[0],
          1,
          v[1],
          0,
          v[1],
        ]);
      });
    }
  }
  private within([x, y]: V, n: V, right: number, out: number): V {
    return [x - n[1] * right + n[0] * out, y + n[0] * right + n[1] * out];
  }
  private numbered(ref: string, say: Say | undefined, main: boolean) {
    const ring = say && main ? this.ring(say) : '';
    return this.mat(
      `n|${this.z.code}|${ref}|${main && say ? say.south : ''}`,
      () =>
        new MeshBasicMaterial({
          map: number(ref, this.name(this.z.code), main && say ? { south: say.south, ring } : null),
        }),
    );
  }
  /** A platform number on a column, read walking along the platform. */
  private plate(
    panel: (m: Material) => Builder,
    r: Row,
    y: number,
    k: 1 | -1,
    ref: string,
    say: Say | undefined,
    main: boolean,
  ) {
    const m = this.numbered(ref, say, main),
      W = 0.21,
      x = 0.155 * k,
      s = k; // looking against `k`
    panel(m).quad(
      spot(r, y + W * s * this.hand(r), x, 1.55),
      spot(r, y - W * s * this.hand(r), x, 1.55),
      spot(r, y - W * s * this.hand(r), x, 2.23),
      spot(r, y + W * s * this.hand(r), x, 2.23),
      '#ffffff',
      [0, 0, 1, 0, 1, 1, 0, 1],
    );
  }
  /** 1 when `inn` lies to the left of `u`. */
  private hand(r: Row) {
    return r.u[0] * r.inn[1] - r.u[1] * r.inn[0] > 0 ? -1 : 1;
  }
  /** 順行 and 逆行 go with north and south only on the western line. */
  private ring(say: Say) {
    const l = this.info.lines.lines.filter((x) => x.name.startsWith('西部')),
      has = (c: string | null) => !c || l.some((x) => x.stops.some((q) => q[0] === c));
    return has(this.z.code) && has(say.prev) && has(say.next) ? (say.south ? '逆行' : '順行') : '';
  }
  /** Round steel seats on a rail, as at 板橋. */
  private stools(b: Builder, r: Row, y: number) {
    for (const x of [-0.75, -0.25, 0.25, 0.75]) {
      b.slab(
        Array.from({ length: 10 }, (_, i) => {
          const q = spot(r, y + 0.17 * Math.cos((i * Math.PI) / 5), x + 0.17 * Math.sin((i * Math.PI) / 5));
          return [q[0], q[1]];
        }),
        r.p[2] + 0.42,
        0.045,
        '#c3c9ca',
        '#8b9294',
      );
      bar(b, spot(r, y, x, 0), spot(r, y, x, 0.42), 0.035, C.steel, 6);
    }
    box(b, r, y, 0, 0.03, 0.8, 0.12, 0.16, C.steel);
  }
  private bench(b: Builder, r: Row, y: number, twice: boolean, seat = C.seat) {
    for (const k of twice ? [1, -1] : [-1]) {
      const o = twice ? 0.32 : 0;
      for (let i = -1; i <= 1; i++) {
        box(b, r, y + k * o, i * 0.52, 0.21, 0.23, 0.38, 0.43, seat);
        const q = (v: number, x: number, h: number) => spot(r, y + k * (o - v), i * 0.52 + x, h);
        b.quad(q(0.2, -0.23, 0.45), q(0.2, 0.23, 0.45), q(0.29, 0.23, 0.83), q(0.29, -0.23, 0.83), seat);
      }
      for (const x of [-0.62, 0.62]) {
        bar(b, spot(r, y + k * o, x, 0), spot(r, y + k * o, x, 0.38), 0.03, C.steel);
      }
      bar(b, spot(r, y + k * o, -0.8, 0.36), spot(r, y + k * o, 0.8, 0.36), 0.03, C.steel);
    }
  }
  private bins(b: Builder, r: Row, y: number, x: number) {
    [C.bin, C.bin2, C.bin3].forEach((c, i) => {
      box(b, r, y, x + (i - 1) * 0.48, 0.21, 0.21, 0, 0.82, c);
      box(b, r, y, x + (i - 1) * 0.48, 0.22, 0.22, 0.82, 0.9, '#33393b');
    });
  }
  private vending(b: Builder, r: Row, y: number, x: number) {
    for (const [i, c] of [C.vend, C.vend2].entries()) {
      box(b, r, y, x - i * 1.06, 0.36, 0.5, 0.05, 1.83, c);
      const f = (a: number, h: number) => spot(r, y - 0.365, x - i * 1.06 + a, h);
      b.quad(f(-0.42, 0.95), f(0.42, 0.95), f(0.42, 1.72), f(-0.42, 1.72), '#dfeef2');
      for (let j = 0; j < 3; j++)
        b.quad(
          spot(r, y - 0.37, x - i * 1.06 - 0.38, 1.02 + j * 0.24),
          spot(r, y - 0.37, x - i * 1.06 + 0.38, 1.02 + j * 0.24),
          spot(r, y - 0.37, x - i * 1.06 + 0.38, 1.17 + j * 0.24),
          spot(r, y - 0.37, x - i * 1.06 - 0.38, 1.17 + j * 0.24),
          ['#c9713a', '#4f8f63', '#4c78ad'][j],
        );
    }
  }
  private lamp(b: Builder, r: Row, p: Plan) {
    const y = back(p, r),
      top = spot(r, y, 0, 4.6);
    bar(b, spot(r, y), top, 0.055, C.steel, 6, 0.04);
    for (const k of p.b ? [1, -1] : [-1]) {
      const e = spot(r, y + k * 0.75, 0, 4.7);
      bar(b, top, e, 0.03, C.steel);
      box(b, r, y + k * 0.85, 0, 0.26, 0.09, 4.66, 4.73, '#6f777a');
      b.quad(
        spot(r, y + k * 0.85 - 0.24, -0.08, 4.655),
        spot(r, y + k * 0.85 + 0.24, -0.08, 4.655),
        spot(r, y + k * 0.85 + 0.24, 0.08, 4.655),
        spot(r, y + k * 0.85 - 0.24, 0.08, 4.655),
        C.lamp,
      );
    }
  }
  private fence(b: Builder, r: Row, k: 1 | -1) {
    if (r.w < 1.8) return;
    const n = Math.max(1, Math.round((r.w - 1.2) / 1.5));
    for (let i = 0; i <= n; i++) {
      const y = 0.6 + ((r.w - 1.2) * i) / n;
      bar(b, spot(r, y, k * -0.25), spot(r, y, k * -0.25, 1.1), 0.03, C.yellow);
    }
    for (const h of [0.55, 1.08]) bar(b, spot(r, 0.6, k * -0.25, h), spot(r, r.w - 0.6, k * -0.25, h), 0.025, C.yellow);
  }

  /** Keeps what stands within `range` metres of `eye` ready, a piece at a time. True while there is more to make. */
  keep(eye: number[], range: number, group: Group, under: Group): boolean {
    let made = 0,
      more = false;
    for (const q of this.pieces) {
      const d = Math.hypot(q.x - eye[0], q.y - eye[1]) - q.r;
      if (q.on && d > range + 60) this.drop(q);
      if (!q.on && d < range) {
        if (made >= 2) {
          more = true;
          continue;
        }
        made++;
        this.using = q.faces;
        q.on = q.make();
        for (const m of q.on) (q.low ? under : group).add(m);
        handOver(...q.on);
      }
    }
    return more;
  }
}
