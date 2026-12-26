// What happens at a platform while a train comes, stands and leaves: warning lights, doors and the departure light.
// Which stations have warning lights is TRA's own open data; the moments below are estimates (see data/platform-signs.json).
import type { Call, Where } from '../../../shared/model/engine.ts';
import signs from '../../../data/platform-signs.json' with { type: 'json' };
import { at, mx, my, unit, type Half, type Zone } from './zone.ts';

type P3 = [number, number, number];
const LIGHTS = new Set(signs.lights.stations),
  ONLY: Record<string, string[]> = signs.lights.only,
  STAFFED = new Set(signs.staffed.stations);
export const hasStaff = (code: string) => STAFFED.has(code);
export const hasLights = (code: string, ref: string | null) =>
  LIGHTS.has(code) && (!ONLY[code] || ONLY[code].includes((ref ?? '').replace(/\D+$/, '')));

/** One edge of a platform along one track. Points are in metres from the station's base point, up from sea level as drawn. */
export interface Face {
  track: number;
  plat: number;
  /** Direction of the track (as in the routes) that `side` and the order of the points follow. */ dir: number;
  /** 1 = the platform is on the left going in `dir`, -1 = on the right. */ side: 1 | -1;
  /** Half a metre in from the edge, every few metres, rear to front. */ spots: P3[];
  /** Where the departure light stands at the rear and the front end, and which way the track runs there. */ ends: [
    P3,
    P3,
  ];
  way: [[number, number], [number, number]];
  /** How far the platform reaches from the stopping point, in metres: behind and ahead. */ reach: [number, number];
  warned: boolean;
}
export const SPACING = 5;
/** Finds the platform edges along every track of a station. `local` turns mercator into metres around the station. */
export function faces(z: Zone, local: (p: P3) => P3): Face[] {
  const rings = z.f.platforms.map((p) => p.p.map(([lon, lat]) => local([mx(lon), my(lat), p.z]))),
    out: Face[] = [];
  for (const t of z.f.tracks) {
    if (!t.plats.length) continue;
    let line: ((s: number, o: P3) => P3) | null = null,
      dir = 0;
    for (const way of ['in', 'out'] as const)
      for (const nb of Object.keys(z.f[way])) {
        if (line) break;
        const h: Half | null = z.half(way, nb, t.id);
        if (!h) continue;
        dir = z.f[way][nb][t.id][0];
        line =
          way === 'in'
            ? (s, o) => (s <= 0 ? at(h, h.len + s, o) : at(h.ext, s, o))
            : (s, o) => (s >= 0 ? at(h, s, o) : at(h.ext, h.ext.len + s, o));
      }
    if (!line) continue;
    for (const [pi] of t.plats) {
      const ring = rings[pi],
        top = z.f.platforms[pi].z + 1.15,
        got: Record<1 | -1, { s: number; p: P3; n: [number, number]; d: number }[]> = { 1: [], [-1]: [] };
      for (let s = -300; s <= 300; s += SPACING) {
        const a = local(line(s - 1, [0, 0, 0])),
          b = local(line(s + 1, [0, 0, 0])),
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          u: [number, number] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
          x = (a[0] + b[0]) / 2,
          y = (a[1] + b[1]) / 2;
        for (const k of [1, -1] as const) {
          const nx = -u[1] * k,
            ny = u[0] * k;
          let d = Infinity;
          for (let i = 0; i < ring.length; i++) {
            const p = ring[i],
              q = ring[(i + 1) % ring.length],
              ex = q[0] - p[0],
              ey = q[1] - p[1],
              c = nx * ey - ny * ex;
            if (Math.abs(c) < 1e-9) continue;
            const w = ((p[0] - x) * ny - (p[1] - y) * nx) / c,
              f = ((p[0] - x) * ey - (p[1] - y) * ex) / c;
            if (w >= 0 && w <= 1 && f > 0.3 && f < d) d = f;
          }
          if (d < 10) got[k].push({ s, p: [x + nx * (d + 0.5), y + ny * (d + 0.5), top], n: u, d });
        }
      }
      const near = { 1: got[1].filter((e) => e.d < 5), [-1]: got[-1].filter((e) => e.d < 5) },
        pick = Math.max(near[1].length, near[-1].length) > 1 ? near : got; // a few are mapped too far from their track
      const side = pick[1].length >= pick[-1].length ? 1 : -1,
        row = pick[side];
      if (row.length < 2) continue;
      const pole = (e: (typeof row)[0], k: number): P3 => [
          e.p[0] - e.n[1] * side * 0.45 + e.n[0] * k,
          e.p[1] + e.n[0] * side * 0.45 + e.n[1] * k,
          e.p[2],
        ],
        first = row[0],
        last = row.at(-1)!;
      out.push({
        track: t.id,
        plat: pi,
        dir,
        side,
        spots: row.map((e) => e.p),
        ends: [pole(first, 1.2), pole(last, -1.2)],
        way: [first.n, last.n],
        reach: [-first.s, last.s],
        warned: hasLights(z.code, z.f.platforms[pi].ref),
      });
    }
  }
  // with platforms on both sides, the numbered and longer one comes first: that is where the doors open
  const worth = (f: Face) => (z.f.platforms[f.plat].ref && !z.f.platforms[f.plat].scrap ? 1000 : 0) + f.spots.length;
  return out.sort((a, b) => a.track - b.track || worth(b) - worth(a));
}

const found = new WeakMap<Zone, Face[]>();
/** The platform edges of a station, worked out once. */
export function facesOf(z: Zone): Face[] {
  let f = found.get(z);
  if (f) return f;
  const u = unit(z.f.base[1]),
    x = mx(z.f.base[0]),
    y = my(z.f.base[1]);
  f = faces(z, (p) => [(p[0] - x) / u, -(p[1] - y) / u, p[2]]);
  found.set(z, f);
  return f;
}
/** Where the middle of a train `len` metres long stands, in metres past the stop point in the way it is going. Where it fits beside the platform
 * from the stop point, there; where it does not, in the middle of the platform (`reach`: behind and ahead); and never nearer than 4 m to a
 * buffer stop ahead (`wall`, as it comes in) or behind (`back`, as it leaves after turning round). */
export function stand(len: number, reach: [number, number] | null, wall = Infinity, back = Infinity): number {
  const h = len / 2,
    o = reach && h > Math.min(reach[0], reach[1]) + 1 ? (reach[1] - reach[0]) / 2 : 0;
  return Math.max(Math.min(o, wall - 4 - h), h - (back - 4));
}
/** How far the platform along track `k` reaches from the stop point, behind and ahead, for a train coming in from (`in`) or going out to (`out`) the neighbour `nb`. */
export function reachAt(z: Zone, k: number, way: 'in' | 'out', nb: string): [number, number] | null {
  const r = z.f[way][nb]?.[k],
    f = r && facesOf(z).find((x) => x.track === k);
  return f ? (f.dir === r[0] ? f.reach : [f.reach[1], f.reach[0]]) : null;
}
/** `stand` for a train on track `k` of a station, coming in from (`in`) or going out to (`out`) the neighbour `nb`. */
export function standAt(z: Zone, k: number, way: 'in' | 'out', nb: string, len: number): number {
  if (!z.f[way][nb]?.[k]) return 0;
  const reach = reachAt(z, k, way, nb),
    wall = wallAt(z, k, way, nb);
  return way === 'in' ? stand(len, reach, wall) : stand(len, reach, Infinity, wall);
}
/** How far past the stop point a train on track `k` can go where no route leads on: ahead as it comes in, behind as it leaves. */
export function wallAt(z: Zone, k: number, way: 'in' | 'out', nb: string): number {
  const r = z.f[way][nb]?.[k],
    h = r && z.half(way, nb, k);
  if (!h?.wall) return Infinity;
  const d = z.f.tracks.find((t) => t.id === k)?.b?.[(way === 'in') === !r[0] ? 1 : 0];
  return d !== undefined && d >= 0 ? d : h.ext.len;
}

/** Seconds the doors take to open or close. */
export const DOOR_TIME = 2.8;
/**
 * A train standing at call `c` at timetable second `t`: should its doors be open, and is everything shut and ready to go?
 * Doors open a moment after it stops; they close, the departure light comes on, and then it leaves.
 */
export function standing(
  c: Call,
  t: number,
  first: boolean,
  last: boolean,
  held = false,
): { open: boolean; go: boolean } {
  if (c.pass || c.hold) return { open: false, go: false };
  if (held) return { open: true, go: false };
  const { open, shut } = doorTimes(c, first);
  return { open: (first || t >= open) && (last || t < shut), go: !last && t >= shut + DOOR_TIME + 0.8 };
}
/** When the doors of a train start to open and to close at a call, in timetable seconds. */
function doorTimes(c: Call, first: boolean): { open: number; shut: number } {
  const dwell = first ? 60 : Math.max(0, c.dep - c.arr);
  return { open: c.arr + Math.min(4, dwell * 0.12), shut: c.dep - Math.max(7, Math.min(13, dwell * 0.35)) };
}
/** Seconds a platform door made of ropes takes to go up or down. */
export const ROPE_TIME = 3.6;
/**
 * How far such a door is up for a train standing at call `c`: 0 shut, 1 open. It goes up once the doors of the train are open, and is down again before they close.
 * It stays shut for a train that runs through.
 */
export function ropesUp(c: Call, t: number, first: boolean, last: boolean, held = false): number {
  if (c.pass || c.hold) return 0;
  if (held) return 1;
  const { open, shut } = doorTimes(c, first),
    part = (from: number) => Math.max(0, Math.min(1, (t - from) / ROPE_TIME)),
    v = Math.min(first ? 1 : part(open + DOOR_TIME), last ? 1 : 1 - part(shut - ROPE_TIME - 0.5));
  return v * v * (3 - 2 * v); // starts and stops gently
}
/** Seconds before a train reaches a platform that its edge lights start: staff say a train follows within about a minute. */
export const WARN = 45;
/**
 * Do the red lights along the platform of call `j` flash for a train that is at `w`? They do while it comes in, until it stands, and
 * while it runs through, until its tail has left the platform (`clear` metres past the stopping point). They do not for a train that leaves.
 */
export function warns(calls: Call[], w: Where, t: number, j: number, clear: number): boolean {
  const i = w.kind === 'run' ? w.from : w.at,
    c = calls[j];
  if (!c || j < i) return false;
  if (j > i) return c.arr - t < WARN;
  if (w.kind === 'stop') return i > 0 && t < c.arr + 2;
  return c.pass && !c.hold && w.frac * (calls[i + 1].m - c.m) < clear;
}
