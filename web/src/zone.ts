// One station's rail data in a form the 3D view can walk along: edges, half routes (station to hand-over point) and whole legs.
import { getJson } from './http.ts';

type P3 = [number, number, number];
/** How far the space beside an underground track reaches at `s` metres: up to 0 the next track (halfway), 1 a wall, 2 a platform, 3 the next track with columns between. */
export type Limit = [s: number, d: number, kind: number];
/** Underside of a cut-and-cover box above the rails, in metres. */
export const ROOF = 6.2;
/** What is over a track: 1 a mountain tunnel, 2 a cut-and-cover box, 3 nothing, but walls beside it (ramp), 4 something short built over it. */
export type Roof = [from: number, to: number, kind: number][];
type RouteRow = [number, number[], number, number, number, number]; // direction, states, from, to, cost, length
/** A support of the overhead line: place from the station (1e-7 degrees), bearing of its left side (0.01 degrees), height (0.1 m), 1 on a bridge; masts by sixes (off the line cm, foot dm, kind + 4 under a beam + 8 with weights, way to the next one along, left and up in dm), beams by twos (masts; -1 = a free end), drop posts (cm), arms by fours (track cm, its height cm, mast or -1 - post, wire off the middle dm). */
export type Row = [dlon: number, dlat: number, turn: number, z: number, bridge: number, legs: number[], beams: number[], posts: number[], arms: number[]];
export interface StationFile {
  code: string; level: string; issues: string[]; axis: [number, number]; base: [number, number];
  tracks: { id: number; e: number; x: number; c: string; y: number; z: number; plats: [number, string][]; /** Metres from the stop point to where the plain track ends at a switch or a buffer stop, against and along the edge; -1 = far. */ b?: [number, number] }[];
  platforms: { ref: string | null; /** Number deduced, not mapped. */ est?: true; /** Short leftover piece beside a platform that already has a label. */ scrap?: true; /** Metres added to what the map data draws, so that the trains that stop here fit: an estimate. */ add?: number; /** Metres by which measuring it on aerial photographs changed its length. */ fix?: number; src: 'osm' | 'photo' | 'synthetic'; z: number; len: number; p: [number, number][]; /** Walls behind an underground platform. */ b?: [number, number][][] }[];
  in: Record<string, Record<string, RouteRow>>; out: Record<string, Record<string, RouteRow>>;
  switches: { p: [number, number]; z: number; stem: number; legs: number[]; osm: boolean }[];
  edges: Record<string, { c: string; t: 'g' | 'b' | 't'; inf?: 1; w?: { k: 'box' | 'arch' | 'cover' | 'cut'; l: Limit[]; r: Limit[]; /** 1 = a mouth at the start, 2 = at the end. */ m?: number }; /** Overhead line: where masts hold it and how far off the middle, in turn, 0.1 m; and the height of the messenger wire at both ends, cm. */ k?: number[]; n?: [number, number]; /** 0 where the wire ends at that end of the track with nothing to hold it, so that the page stops it at the last support. */ h?: [number, number]; /** Level crossings: which, and where along the track. */ x?: [number, number][]; p: P3[] }>;
  over?: Row[];
}
/** Mercator coordinates in 0..1, as used by the map's custom layers. */
export const mx = (lon: number) => (lon + 180) / 360;
export const my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
/** Mercator units per metre at a latitude. */
export const unit = (lat: number) => 1 / (40075016.686 * Math.cos((lat * Math.PI) / 180));

export interface Line { p: Float64Array; cum: Float64Array; len: number } // x, y (mercator), z (m)
/** Half of a leg, always in travel order: out = stop point → hand-over point, in = hand-over point → stop point. */
export interface Half extends Line { sw: { at: number; i: number; leg: number }[]; /** Level crossings on the way. */ cx: { at: number; i: number }[]; roof: Roof; zone: Zone; ext: Line; /** The track goes no further past the stop point than `ext`: a buffer stop, or rails no train is routed over. */ wall: boolean }
export interface Leg { a: Half; b: Half; len: number }

/** The projection the rail data was measured in: positions along an edge must mean the same point in every station file. */
const flat = (lon: number, lat: number): [number, number] => [(lon - 121) * Math.cos((lat * Math.PI) / 180) * 111320, (lat - 23.7) * 110800];
const line = (pts: P3[], u: number, exact?: [number, number][]): Line => {
  if (exact) { const cum = new Float64Array(pts.length); exact.forEach((q, i) => { if (i) cum[i] = cum[i - 1] + Math.hypot(q[0] - exact[i - 1][0], q[1] - exact[i - 1][1]); }); return { p: new Float64Array(pts.flat()), cum, len: cum[cum.length - 1] ?? 0 }; }
  const keep = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) / u > 0.02), p = new Float64Array(keep.length * 3), cum = new Float64Array(keep.length);
  keep.forEach((q, i) => { p.set(q, i * 3); if (i) cum[i] = cum[i - 1] + Math.hypot(q[0] - keep[i - 1][0], q[1] - keep[i - 1][1]) / u; });
  return { p, cum, len: cum[cum.length - 1] ?? 0 };
};
/** Point at `s` metres; runs on in a straight line beyond both ends. */
export function at(l: Line, s: number, out: P3): P3 {
  const n = l.cum.length;
  if (n < 2) { out[0] = l.p[0]; out[1] = l.p[1]; out[2] = l.p[2]; return out; }
  let lo = 1, hi = n - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (l.cum[m] < s) lo = m + 1; else hi = m; }
  const i = lo * 3, t = (s - l.cum[lo - 1]) / (l.cum[lo] - l.cum[lo - 1] || 1), h = Math.max(0, Math.min(1, t));
  out[0] = l.p[i - 3] + (l.p[i] - l.p[i - 3]) * t; out[1] = l.p[i - 2] + (l.p[i + 1] - l.p[i - 2]) * t; out[2] = l.p[i - 1] + (l.p[i + 2] - l.p[i - 1]) * h;
  return out;
}

/** What is over the track at `s` metres along a half route (see Roof), 0 for the open sky. */
export const roofAt = (h: Half, s: number): number => { const x = Math.max(0.05, Math.min(h.len - 0.05, s)); return h.roof.find((q) => x >= q[0] - 0.06 && x <= q[1] + 0.06)?.[2] ?? 0; };

export class Zone {
  code: string;
  f: StationFile;
  u: number;
  edges = new Map<number, Line>(); /** For each track below the ground, what is over it from where to where. */ roof = new Map<number, Roof>();
  private halves = new Map<string, Half | null>();
  private turn = new Map<string, [number, number]>();
  constructor(f: StationFile) {
    this.f = f; this.code = f.code; this.u = unit(f.base[1]);
    for (const [id, e] of Object.entries(f.edges)) this.edges.set(+id, line(e.p.map(([lon, lat, z]): P3 => [mx(lon), my(lat), z]), this.u, e.p.map(([lon, lat]) => flat(lon, lat))));
    for (const [id, e] of Object.entries(f.edges)) if (e.w) {
      const l = this.edges.get(+id)!, a = Math.max(0, Math.min(e.w.l[0][0], l.len)), b = Math.min(l.len, e.w.l.at(-1)![0] + 0.1), out: Roof = []; if (e.w.k !== 'box') { out.push([a, b, e.w.k === 'arch' ? 1 : e.w.k === 'cut' ? 3 : 4]); this.roof.set(+id, out); continue; }
      const low = (i: number) => l.p[i * 3 + 2] + ROOF + 0.35; let s = 0, k = low(0) < 0 ? 2 : 3; // a box ends where its roof would come out of the street
      for (let i = 1; i < l.cum.length; i++) { const n = low(i) < 0 ? 2 : 3; if (n === k) continue; const x = l.cum[i - 1] + ((l.cum[i] - l.cum[i - 1]) * low(i - 1)) / (low(i - 1) - low(i)); out.push([s, x, k]); s = x; k = n; }
      out.push([s, l.len, k]); this.roof.set(+id, out.filter((x) => x[1] - x[0] > 0.05));
    }
    f.switches.forEach((s, i) => s.legs.forEach((leg, k) => { this.turn.set(`${s.stem ^ 1}>${leg}`, [i, k]); this.turn.set(`${leg ^ 1}>${s.stem}`, [i, k]); }));
  }
  private walk(states: number[], from: number, to: number): { pts: P3[]; sw: Half['sw']; cx: Half['cx']; roof: Roof } {
    const pts: P3[] = [], sw: Half['sw'] = [], cx: Half['cx'] = [], roof: Roof = [], ran: number[] = [];
    let run = 0;
    states.forEach((s, i) => {
      const e = this.edges.get(s >> 1)!, a = i === 0 ? from : s & 1 ? e.len : 0, b = i === states.length - 1 ? to : s & 1 ? 0 : e.len, lo = Math.min(a, b), hi = Math.max(a, b), mid: P3[] = [];
      for (let k = 0; k < e.cum.length; k++) if (e.cum[k] > lo + 0.01 && e.cum[k] < hi - 0.01) mid.push([e.p[k * 3], e.p[k * 3 + 1], e.p[k * 3 + 2]]);
      pts.push(at(e, a, [0, 0, 0]), ...(s & 1 ? mid.reverse() : mid), at(e, b, [0, 0, 0]));
      { const cum = [...e.cum].filter((c) => c > lo + 0.01 && c < hi - 0.01); ran.push(run, ...(s & 1 ? cum.reverse().map((c) => run + hi - c) : cum.map((c) => run + c - lo)), run + hi - lo); }
      for (const [x, y, k] of this.roof.get(s >> 1) ?? []) { const p = Math.max(x, lo), q = Math.min(y, hi); if (q - p > 0.01) roof.push(s & 1 ? [run + hi - q, run + hi - p, k] : [run + p - lo, run + q - lo, k]); }
      for (const [k, x] of this.f.edges[s >> 1].x ?? []) if (x >= lo && x <= hi) cx.push({ at: run + (s & 1 ? hi - x : x - lo), i: k });
      run += hi - lo;
      const t = i < states.length - 1 && this.turn.get(`${s}>${states[i + 1]}`);
      if (t) sw.push({ at: run, i: t[0], leg: t[1] });
    });
    // Places along an edge are in the metres of the rail data, places along a route in those of the map, up to 0.5 % apart: over the
    // kilometres to the next station that leaves the last stretch, half way between two stations, without its roof.
    const map = [0]; for (let k = 1; k < pts.length; k++) map.push(map[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) / this.u);
    const to_ = (s: number) => { let k = 1; while (k < ran.length - 1 && ran[k] < s) k++; const d = ran[k] - ran[k - 1]; return ran.length < 2 ? s : map[k - 1] + (d > 1e-6 ? Math.min(1, Math.max(0, (s - ran[k - 1]) / d)) : 0) * (map[k] - map[k - 1]); };
    return { pts, sw: sw.map((x) => ({ ...x, at: to_(x.at) })), cx: cx.map((x) => ({ ...x, at: to_(x.at) })), roof: roof.map(([a, b, k]) => [to_(a), to_(b), k]) };
  }
  half(way: 'in' | 'out', nb: string, track: number): Half | null {
    const key = `${way}${nb}/${track}`, hit = this.halves.get(key);
    if (hit !== undefined) return hit;
    const r = this.f[way][nb]?.[track];
    if (!r) { this.halves.set(key, null); return null; }
    const { pts, sw, cx, roof } = this.walk(r[1], r[2], r[3]);
    // What lies past the stop point, for the half of the train that stands beyond it.
    const other = Object.values(this.f[way === 'in' ? 'out' : 'in']).map((t) => t[track]).filter((q) => q && q[0] === r[0]).sort((p, q) => p[4] - q[4])[0];
    const stop = this.f.tracks.find((t) => t.id === track)!, e = this.edges.get(stop.e)!, forward = !(r[0] & 1);
    const beyond = other ? this.walk(other[1], other[2], other[3]).pts : this.walk([stop.e * 2 + r[0]], way === 'in' ? stop.x : forward ? 0 : e.len, way === 'in' ? (forward ? e.len : 0) : stop.x).pts;
    const h: Half = { ...line(pts, this.u), sw, cx, roof, zone: this, ext: line(beyond, this.u), wall: !other };
    this.halves.set(key, h);
    return h;
  }
}

/** Loads station files on demand and remembers them. */
export class Zones {
  all = new Map<string, Zone>();
  private pending = new Set<string>();
  onload: ((z: Zone) => void) | null = null;
  get(c: string) { return this.all.get(c); }
  want(codes: Iterable<string>) {
    for (const c of codes) {
      if (this.all.has(c) || this.pending.has(c) || this.pending.size >= 8) continue;
      this.pending.add(c);
      getJson<StationFile>(`stations/${c}.json`).then((f) => { const z = new Zone(f); this.all.set(c, z); this.onload?.(z); }).catch((e) => console.warn(e)).finally(() => this.pending.delete(c));
    }
  }
  private legs = new Map<string, Leg | null>();
  leg(a: string, b: string, ka: number, kb: number, alt: boolean): Leg | null {
    const A = this.all.get(a), B = this.all.get(b);
    if (!A || !B || ka < 0 || kb < 0) return null;
    const key = `${a}${ka}>${b}${kb}${alt ? '~' : ''}`, hit = this.legs.get(key);
    if (hit !== undefined) return hit;
    const p = A.half('out', b + (alt ? '~' : ''), ka), q = B.half('in', a + (alt ? '~' : ''), kb), leg = p && q ? { a: p, b: q, len: p.len + q.len } : null;
    this.legs.set(key, leg);
    return leg;
  }
}
