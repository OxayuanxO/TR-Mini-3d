// One station's rail data in a form the 3D view can walk along: edges, half routes (station to hand-over point) and whole legs.
import { getJson } from '../core/http.ts';
import type { Call } from '../../../shared/model/engine.ts';
import { cantAt } from '../../../shared/cant.ts';
import { unpack } from '../../../shared/pack.ts';
import { bend, turnouts, type Turnout } from './track/turnout.ts';

export type P3 = [number, number, number];
/** How far the space beside an underground track reaches at `s` metres: up to 0 the next track (halfway), 1 a wall, 2 a platform, 3 the next track with columns between. `up`: how much higher the line halfway to the next track is. */
export type Limit = [s: number, d: number, kind: number, up?: number];
/** Underside of a cut-and-cover box above the rails, in metres. */
export const ROOF = 6.2;
/** What is over a track: 1 a mountain tunnel, 2 a cut-and-cover box, 3 nothing, but walls beside it (ramp), 4 something short built over it. */
export type Roof = [from: number, to: number, kind: number][];
type RouteRow = [number, number[], number, number, number, number]; // direction, states, from, to, cost, length
/** A support of the overhead line: place from the station (1e-7 degrees), bearing of its left side (0.01 degrees), height (0.1 m), 1 on a bridge; masts by sixes (off the line cm, foot dm, kind + 4 under a beam + 8 with weights, way to the next one along, left and up in dm), beams by twos (masts; -1 = a free end), drop posts (cm), arms by fours (track cm, its height cm, mast or -1 - post, wire off the middle dm). */
export type Row = [
  dlon: number,
  dlat: number,
  turn: number,
  z: number,
  bridge: number,
  legs: number[],
  beams: number[],
  posts: number[],
  arms: number[],
];
export interface StationFile {
  code: string;
  level: string;
  issues: string[];
  axis: [number, number];
  base: [number, number];
  tracks: {
    id: number;
    e: number;
    x: number;
    c: string;
    y: number;
    z: number;
    plats: [number, string][];
    /** Metres from the stop point to where the plain track ends at a switch or a buffer stop, against and along the edge; -1 = far. */ b?: [
      number,
      number,
    ];
  }[];
  platforms: {
    ref: string | null;
    /** Number deduced, not mapped. */ est?: true;
    /** Short leftover piece beside a platform that already has a label. */ scrap?: true;
    /** Metres added to what the map data draws, so that the trains that stop here fit: an estimate. */ add?: number;
    /** Metres by which measuring it on aerial photographs changed its length. */ fix?: number;
    src: 'osm' | 'photo' | 'synthetic';
    z: number;
    len: number;
    p: [number, number][];
    /** Walls behind an underground platform. */ b?: [number, number][][];
  }[];
  in: Record<string, Record<string, RouteRow>>;
  out: Record<string, Record<string, RouteRow>>;
  switches: { p: [number, number]; z: number; stem: number; legs: number[]; osm: boolean }[];
  edges: Record<
    string,
    {
      c: string;
      t: 'g' | 'b' | 't';
      /** What a bridge looks like: a short span between two girders, a girder bridge on piers, a city viaduct. */ g?:
        's' | 'r' | 'v';
      /** The rails end on the bridge: 1 at the start, 2 at the end. */ stop?: number;
      inf?: 1;
      w?: {
        k: 'box' | 'arch' | 'cover' | 'cut';
        l: Limit[];
        r: Limit[];
        /** Metres along the whole tunnel at places along this track; tracks side by side share them. */ c?: [
          s: number,
          c: number,
        ][];
        /** 1 = a mouth at the start, 2 = at the end. */ m?: number;
        /** A short tunnel through a hill, not under a road or a building. */ u?: 1;
      };
      /** Overhead line: where masts hold it and how far off the middle, in turn, 0.1 m; and the height of the messenger wire at both ends, cm. */ k?: number[];
      n?: [number, number];
      /** 0 where the wire ends at that end of the track with nothing to hold it, so that the page stops it at the last support. */ h?: [
        number,
        number,
      ];
      /** In curves: places along the track, 0.1 m, and how much higher its left rail is there, mm: an estimate. */ i?: number[];
      /** Level crossings: which, and where along the track. */ x?: [number, number][];
      p: P3[];
    }
  >;
  over?: Row[];
  /** Tracks of other files that meet this one's at a switch: their shape only, so that every file works out the same turnouts. */ more?: StationFile['edges'];
}
/** Mercator coordinates in 0..1, as used by the map's custom layers. */
export const mx = (lon: number) => (lon + 180) / 360;
export const my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
/** Mercator units per metre at a latitude. */
export const unit = (lat: number) => 1 / (40075016.686 * Math.cos((lat * Math.PI) / 180));

export interface Line {
  p: Float64Array;
  cum: Float64Array;
  len: number;
} // x, y (mercator), z (m)
/** Half of a leg, always in travel order: out = stop point → hand-over point, in = hand-over point → stop point. */
export interface Half extends Line {
  sw: { at: number; i: number; leg: number }[];
  /** Level crossings on the way. */ cx: { at: number; i: number }[];
  roof: Roof;
  /** Places on the way and by how much the left rail is higher there, metres. */ cant: [number, number][];
  zone: Zone;
  ext: Line;
  /** The track goes no further past the stop point than `ext`: a buffer stop, or rails no train is routed over. */ wall: boolean;
}
export interface Leg {
  a: Half;
  b: Half;
  len: number;
}

/** The projection the rail data was measured in: positions along an edge must mean the same point in every station file. */
const flat = (lon: number, lat: number): [number, number] => [
  (lon - 121) * Math.cos((lat * Math.PI) / 180) * 111320,
  (lat - 23.7) * 110800,
];
const line = (pts: P3[], u: number, exact?: [number, number][]): Line => {
  if (exact) {
    const cum = new Float64Array(pts.length);
    exact.forEach((q, i) => {
      if (i) cum[i] = cum[i - 1] + Math.hypot(q[0] - exact[i - 1][0], q[1] - exact[i - 1][1]);
    });
    return { p: new Float64Array(pts.flat()), cum, len: cum[cum.length - 1] ?? 0 };
  }
  const keep = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) / u > 0.02),
    p = new Float64Array(keep.length * 3),
    cum = new Float64Array(keep.length);
  keep.forEach((q, i) => {
    p.set(q, i * 3);
    if (i) cum[i] = cum[i - 1] + Math.hypot(q[0] - keep[i - 1][0], q[1] - keep[i - 1][1]) / u;
  });
  return { p, cum, len: cum[cum.length - 1] ?? 0 };
};
/** Point at `s` metres; runs on in a straight line beyond both ends. */
export function at(l: Line, s: number, out: P3): P3 {
  const n = l.cum.length;
  if (n < 2) {
    out[0] = l.p[0];
    out[1] = l.p[1];
    out[2] = l.p[2];
    return out;
  }
  let lo = 1,
    hi = n - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (l.cum[m] < s) lo = m + 1;
    else hi = m;
  }
  const i = lo * 3,
    t = (s - l.cum[lo - 1]) / (l.cum[lo] - l.cum[lo - 1] || 1),
    h = Math.max(0, Math.min(1, t));
  out[0] = l.p[i - 3] + (l.p[i] - l.p[i - 3]) * t;
  out[1] = l.p[i - 2] + (l.p[i + 1] - l.p[i - 2]) * t;
  out[2] = l.p[i - 1] + (l.p[i + 2] - l.p[i - 1]) * h;
  return out;
}

/** What is over the track at `s` metres along a half route (see Roof), 0 for the open sky. */
export const roofAt = (h: Half, s: number): number => {
  const x = Math.max(0.05, Math.min(h.len - 0.05, s));
  return h.roof.find((q) => x >= q[0] - 0.06 && x <= q[1] + 0.06)?.[2] ?? 0;
};

/** How much higher the left rail is `s` metres along a half route. */
export const leanAt = (h: Half, s: number): number => {
  const c = h.cant,
    z = c.length - 1;
  if (z < 0) return 0;
  if (s <= c[0][0]) return c[0][1];
  if (s >= c[z][0]) return c[z][1];
  let lo = 1,
    hi = z;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (c[m][0] < s) lo = m + 1;
    else hi = m;
  }
  const [a, u] = c[lo - 1],
    [b, v] = c[lo];
  return u + (v - u) * ((s - a) / (b - a || 1));
};

export class Zone {
  code: string;
  f: StationFile;
  u: number;
  edges = new Map<number, Line>();
  /** For each track below the ground, what is over it from where to where. */ roof = new Map<number, Roof>();
  /** Tracks that belong to other files: known here, drawn there. */ guests = new Set<number>();
  /** The switches with the curves of their tracks, and where each of them lies: by the track that leaves it. */ turnouts: Turnout[] =
    [];
  private leaves = new Map<number, { t: Turnout; leg: number }>();
  private halves = new Map<string, Half | null>();
  private turn = new Map<string, [number, number]>();
  constructor(f: StationFile) {
    unpack(f);
    if (f.more) {
      unpack({ edges: f.more });
      for (const [id, e] of Object.entries(f.more)) {
        this.guests.add(+id);
        f.edges[id] = Object.assign(e, { guest: 1 });
      }
      delete f.more;
    } else for (const [id, e] of Object.entries(f.edges)) if ((e as { guest?: 1 }).guest) this.guests.add(+id);
    this.f = f;
    this.code = f.code;
    this.u = unit(f.base[1]);
    for (const [id, e] of Object.entries(f.edges))
      this.edges.set(
        +id,
        line(
          e.p.map(([lon, lat, z]): P3 => [mx(lon), my(lat), z]),
          this.u,
          e.p.map(([lon, lat]) => flat(lon, lat)),
        ),
      );
    for (const [id, e] of Object.entries(f.edges))
      if (e.w) {
        const l = this.edges.get(+id)!,
          a = Math.max(0, Math.min(e.w.l[0][0], l.len)),
          b = Math.min(l.len, e.w.l.at(-1)![0] + 0.1),
          out: Roof = [];
        if (e.w.k !== 'box') {
          out.push([a, b, e.w.k === 'arch' ? 1 : e.w.k === 'cut' ? 3 : 4]);
          this.roof.set(+id, out);
          continue;
        }
        const low = (i: number) => l.p[i * 3 + 2] + ROOF + 0.35;
        let s = 0,
          k = low(0) < 0 ? 2 : 3; // a box ends where its roof would come out of the street
        for (let i = 1; i < l.cum.length; i++) {
          const n = low(i) < 0 ? 2 : 3;
          if (n === k) continue;
          const x = l.cum[i - 1] + ((l.cum[i] - l.cum[i - 1]) * low(i - 1)) / (low(i - 1) - low(i));
          out.push([s, x, k]);
          s = x;
          k = n;
        }
        out.push([s, l.len, k]);
        this.roof.set(
          +id,
          out.filter((x) => x[1] - x[0] > 0.05),
        );
      }
    const heading = (state: number): number | null => {
      const l = this.edges.get(state >> 1);
      if (!l || l.len < 0.5) return null;
      const d = Math.min(9, l.len),
        a = at(l, state & 1 ? l.len : 0, [0, 0, 0]),
        b = at(l, state & 1 ? l.len - d : d, [0, 0, 0]);
      return Math.atan2(a[1] - b[1], b[0] - a[0]);
    };
    this.turnouts = turnouts(
      f.switches,
      heading,
      (state) => this.edges.get(state >> 1)?.len ?? 0,
      (a, b, s) => {
        const [p, q] = [a, b].map((x) => {
          const l = this.edges.get(x >> 1)!;
          return at(l, x & 1 ? l.len - s : s, [0, 0, 0]);
        });
        return Math.hypot(p[0] - q[0], p[1] - q[1]) / this.u;
      },
    );
    for (const t of this.turnouts) {
      this.stems.set(t.stem, t);
      t.legs.forEach((l, leg) => this.leaves.set(l.state, { t, leg }));
    }
    f.switches.forEach((s, i) =>
      s.legs.forEach((leg, k) => {
        this.turn.set(`${s.stem ^ 1}>${leg}`, [i, k]);
        this.turn.set(`${leg ^ 1}>${s.stem}`, [i, k]);
      }),
    );
  }
  /** The curve a track runs in where it leaves a switch: how far it turns, and over how many metres. */
  curve(state: number): { turn: number; reach: number } | null {
    const x = this.leaves.get(state);
    return x ? { turn: x.t.legs[x.leg].turn, reach: x.t.reach } : null;
  }
  private nodes: Map<string, number[]> | null = null;
  /** The other tracks at the place a track leaves from, each as the state that leaves it. */
  beyond(state: number): number[] {
    const key = (s: number) => {
      const p = this.f.edges[s >> 1].p,
        q = s & 1 ? p[p.length - 1] : p[0];
      return `${q[0]},${q[1]}`;
    };
    if (!this.nodes) {
      this.nodes = new Map();
      for (const id of this.edges.keys())
        for (const s of [id * 2, id * 2 + 1]) {
          const k = key(s);
          (this.nodes.get(k) ?? this.nodes.set(k, []).get(k)!).push(s);
        }
    }
    return this.nodes.get(key(state))!.filter((s) => s >> 1 !== state >> 1);
  }
  /** How far the middle of the outermost track lies to the left of the drawn line `s` metres along a track, and which way it leans there: a wall on that side (1 left, -1 right) keeps along it through a switch. */
  sway(id: number, s: number, sd: 1 | -1): [off: number, lean: number] {
    const len = this.edges.get(id)!.len;
    let off = 0,
      lean = 0;
    for (const end of [0, 1] as const) {
      // seen along the track, a turn at its far end begins before it
      const x = end ? len - s : s,
        k = end ? -1 : 1,
        leaf = this.curve(id * 2 + end),
        stem = this.stem(id * 2 + end),
        leg = stem && (sd === (end ? 1 : -1) ? stem.legs[0] : stem.legs.at(-1)!);
      if (leaf && x < leaf.reach) {
        off += k * bend(leaf.turn, leaf.reach, x);
        lean -= (leaf.turn * (leaf.reach - x)) / (2 * leaf.reach);
      }
      if (stem && leg && x < stem.reach) {
        off -= k * bend(leg.turn, stem.reach, x);
        lean += (leg.turn * (stem.reach - x)) / (2 * stem.reach);
      }
    }
    return [off, lean];
  }
  private stems = new Map<number, Turnout>();
  /** The switch whose tracks part from the end of this one. */
  stem(state: number): Turnout | undefined {
    return this.stems.get(state);
  }
  /** The switch a track leaves from, by any of its ends. */
  meets(state: number): Turnout | undefined {
    return this.stems.get(state) ?? this.leaves.get(state)?.t;
  }
  private walk(
    states: number[],
    from: number,
    to: number,
  ): { pts: P3[]; sw: Half['sw']; cx: Half['cx']; roof: Roof; cant: Half['cant'] } {
    const pts: P3[] = [],
      sw: Half['sw'] = [],
      cx: Half['cx'] = [],
      roof: Roof = [],
      cant: Half['cant'] = [],
      ran: number[] = [];
    let run = 0;
    const turns: { at: number; turn: number; reach: number }[] = [];
    states.forEach((s, i) => {
      const e = this.edges.get(s >> 1)!,
        a = i === 0 ? from : s & 1 ? e.len : 0,
        b = i === states.length - 1 ? to : s & 1 ? 0 : e.len,
        lo = Math.min(a, b),
        hi = Math.max(a, b),
        mid: P3[] = [];
      for (let k = 0; k < e.cum.length; k++)
        if (e.cum[k] > lo + 0.01 && e.cum[k] < hi - 0.01) mid.push([e.p[k * 3], e.p[k * 3 + 1], e.p[k * 3 + 2]]);
      pts.push(at(e, a, [0, 0, 0]), ...(s & 1 ? mid.reverse() : mid), at(e, b, [0, 0, 0]));
      {
        const cum = [...e.cum].filter((c) => c > lo + 0.01 && c < hi - 0.01);
        ran.push(
          run,
          ...(s & 1 ? cum.reverse().map((c) => run + hi - c) : cum.map((c) => run + c - lo)),
          run + hi - lo,
        );
      }
      for (const [x, y, k] of this.roof.get(s >> 1) ?? []) {
        const p = Math.max(x, lo),
          q = Math.min(y, hi);
        if (q - p > 0.01) roof.push(s & 1 ? [run + hi - q, run + hi - p, k] : [run + p - lo, run + q - lo, k]);
      }
      {
        const c = this.f.edges[s >> 1].i,
          own: Half['cant'] = [];
        if (c) {
          own.push([lo, cantAt(c, lo)]);
          for (let k = 0; k < c.length; k += 2)
            if (c[k] / 10 > lo && c[k] / 10 < hi) own.push([c[k] / 10, c[k + 1] / 1000]);
          own.push([hi, cantAt(c, hi)]);
          cant.push(
            ...(s & 1
              ? own.reverse().map(([x, v]): [number, number] => [run + hi - x, -v])
              : own.map(([x, v]): [number, number] => [run + x - lo, v])),
          );
        }
      }
      for (const [k, x] of this.f.edges[s >> 1].x ?? [])
        if (x >= lo && x <= hi) cx.push({ at: run + (s & 1 ? hi - x : x - lo), i: k });
      run += hi - lo;
      const t = i < states.length - 1 && this.turn.get(`${s}>${states[i + 1]}`);
      if (t) sw.push({ at: run, i: t[0], leg: t[1] });
      if (t) {
        const away = this.curve(states[i + 1]),
          back = this.curve(s ^ 1);
        if (away && Math.abs(away.turn) > 1e-4) turns.push({ at: run, ...away });
        else if (back && Math.abs(back.turn) > 1e-4) turns.push({ at: run, turn: -back.turn, reach: back.reach });
      }
    });
    for (const c of turns) this.round(pts, ran, c.at, c.turn, c.reach);
    // Places along an edge are in the metres of the rail data, places along a route in those of the map, up to 0.5 % apart: over the
    // kilometres to the next station that leaves the last stretch, half way between two stations, without its roof.
    const map = [0];
    for (let k = 1; k < pts.length; k++)
      map.push(map[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) / this.u);
    const to_ = (s: number) => {
      let k = 1;
      while (k < ran.length - 1 && ran[k] < s) k++;
      const d = ran[k] - ran[k - 1];
      return ran.length < 2
        ? s
        : map[k - 1] + (d > 1e-6 ? Math.min(1, Math.max(0, (s - ran[k - 1]) / d)) : 0) * (map[k] - map[k - 1]);
    };
    return {
      pts,
      sw: sw.map((x) => ({ ...x, at: to_(x.at) })),
      cx: cx.map((x) => ({ ...x, at: to_(x.at) })),
      roof: roof.map(([a, b, k]) => [to_(a), to_(b), k]),
      cant: cant.map(([a, v]) => [to_(a), v]),
    };
  }
  /** Puts the points of a route around a switch on the curve its rails run in. Seen the other way a left turn is a right turn, so it does not matter which way the route goes. */
  private round(pts: P3[], ran: number[], at_: number, turn: number, reach: number) {
    for (let d = -reach; d <= reach + 0.01; d += reach / 6) {
      // enough points to bend
      const r = at_ + d;
      let k = 1;
      while (k < ran.length - 1 && ran[k] < r) k++;
      if (
        r <= ran[0] + 0.05 ||
        r >= ran[ran.length - 1] - 0.05 ||
        Math.abs(ran[k] - r) < 0.05 ||
        Math.abs(ran[k - 1] - r) < 0.05
      )
        continue;
      const t = (r - ran[k - 1]) / (ran[k] - ran[k - 1]),
        a = pts[k - 1],
        b = pts[k];
      ran.splice(k, 0, r);
      pts.splice(k, 0, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    const from = Math.max(
        0,
        ran.findIndex((r) => r > at_ - reach),
      ),
      to = ran.findLastIndex((r) => r < at_ + reach),
      move: [number, number][] = [];
    for (let k = from; k <= to; k++) {
      let i = k,
        j = k;
      while (i > 0 && ran[k] - ran[i] < 1) i--;
      while (j < ran.length - 1 && ran[j] - ran[k] < 1) j++;
      const dx = pts[j][0] - pts[i][0],
        dy = pts[j][1] - pts[i][1],
        l = Math.hypot(dx, dy) || 1,
        off = bend(turn, reach, ran[k] - at_) * this.u;
      move.push([(dy / l) * off, (-dx / l) * off]);
    }
    move.forEach(([x, y], i) => {
      const p = pts[from + i];
      pts[from + i] = [p[0] + x, p[1] + y, p[2]];
    });
  }
  /** `turned`: over the track of the other direction, which is that direction's route run backwards, over the crossovers its trains would use. */
  half(way: 'in' | 'out', nb: string, track: number, turned = false): Half | null {
    const key = `${way}${nb}/${track}${turned ? '!' : ''}`,
      hit = this.halves.get(key);
    if (hit !== undefined) return hit;
    const own = this.f[turned ? (way === 'in' ? 'out' : 'in') : way][nb]?.[track],
      r =
        own && turned
          ? ([own[0] ^ 1, own[1].map((s) => s ^ 1).reverse(), own[3], own[2], ...own.slice(4)] as unknown as typeof own)
          : own;
    if (!r) {
      this.halves.set(key, null);
      return null;
    }
    const { pts, sw, cx, roof, cant } = this.walk(r[1], r[2], r[3]);
    // What lies past the stop point, for the half of the train that stands beyond it.
    const other = Object.values(this.f[way === 'in' ? 'out' : 'in'])
      .map((t) => t[track])
      .filter((q) => q && q[0] === r[0])
      .sort((p, q) => p[4] - q[4])[0];
    const stop = this.f.tracks.find((t) => t.id === track)!,
      e = this.edges.get(stop.e)!,
      forward = !(r[0] & 1);
    const beyond = other
      ? this.walk(other[1], other[2], other[3]).pts
      : this.walk(
          [stop.e * 2 + r[0]],
          way === 'in' ? stop.x : forward ? 0 : e.len,
          way === 'in' ? (forward ? e.len : 0) : stop.x,
        ).pts;
    const h: Half = { ...line(pts, this.u), sw, cx, roof, cant, zone: this, ext: line(beyond, this.u), wall: !other };
    this.halves.set(key, h);
    return h;
  }
}

/** Loads station files on demand and remembers them. */
export class Zones {
  all = new Map<string, Zone>();
  /** Goes up whenever a station comes or goes. */ version = 0;
  private pending = new Set<string>();
  /** Not to be had for now: when to ask again. */ private later = new Map<string, number>();
  onload: ((z: Zone) => void) | null = null;
  get(c: string) {
    return this.all.get(c);
  }
  private asked = new Map<string, number>();
  /** Forgets station files nobody has asked for lately; they are still in the browser's store. */
  tidy(most: number) {
    if (this.all.size <= most) return;
    const now = performance.now();
    for (const c of [...this.all.keys()]
      .sort((a, b) => (this.asked.get(a) ?? 0) - (this.asked.get(b) ?? 0))
      .slice(0, this.all.size - most))
      if (now - (this.asked.get(c) ?? 0) > 60_000) {
        this.all.delete(c);
        this.legs.clear();
        this.version++;
      }
  }
  want(codes: Iterable<string>) {
    for (const c of codes) {
      this.asked.set(c, performance.now());
      if (
        this.all.has(c) ||
        this.pending.has(c) ||
        this.pending.size >= 8 ||
        (this.later.get(c) ?? 0) > performance.now()
      )
        continue;
      this.pending.add(c);
      getJson<StationFile>(`stations/${c}.json`)
        .then((f) => {
          const z = new Zone(f);
          this.all.set(c, z);
          this.version++;
          this.onload?.(z);
        })
        .catch((e) => {
          console.warn(e);
          this.later.set(c, performance.now() + 15_000);
        })
        .finally(() => this.pending.delete(c)); // without a connection every picture would ask again
    }
  }
  private legs = new Map<string, Leg | null>();
  /** Pairs of neighbouring stations ("from>to") whose track is out of use: trains run on the other one (單線雙向行車). */ turned: Set<string> =
    new Set();
  /** Trains that do not, by their calls: the one that broke down. */ keeps: ((c: Call[]) => boolean) | null = null;
  private kept = new WeakMap<Call[], { i: number; t: boolean }>();
  private wrong(c: Call[], i: number) {
    return this.turned.size > 0 && this.turned.has(`${c[i].c}>${c[i + 1].c}`) && !this.keeps?.(c);
  }
  /** A train that stands where the others go round it. */
  stuck(c: Call[], i: number) {
    return this.turned.size > 0 && this.turned.has(`${c[i].c}>${c[i + 1].c}`) && !!this.keeps?.(c);
  }
  /** A train between two stations stays on the track it set out on, whatever is announced meanwhile. */
  setOut(c: Call[], i: number) {
    if (this.kept.get(c)?.i !== i) this.kept.set(c, { i, t: this.wrong(c, i) });
  }
  /** Whether a train runs on the other direction's track from call `i` to the next. */
  turns(c: Call[], i: number): boolean {
    const k = this.kept.get(c);
    return k?.i === i ? k.t : this.wrong(c, i);
  }
  leg(a: string, b: string, ka: number, kb: number, alt: boolean, turned = false): Leg | null {
    const A = this.all.get(a),
      B = this.all.get(b);
    if (!A || !B || ka < 0 || kb < 0) return null;
    const key = `${a}${ka}>${b}${kb}${alt ? '~' : ''}${turned ? '!' : ''}`,
      hit = this.legs.get(key);
    if (hit !== undefined) return hit;
    const p = A.half('out', b + (alt ? '~' : ''), ka, turned),
      q = B.half('in', a + (alt ? '~' : ''), kb, turned),
      leg =
        p && q
          ? { a: p, b: q, len: p.len + q.len }
          : turned
            ? this.leg(a, b, ka, kb, alt) /* no way across to that platform */
            : null;
    this.legs.set(key, leg);
    return leg;
  }
}
/** Metres east/north/up around a point, so that GPU numbers stay small. */
export class Origin {
  x: number;
  y: number;
  u: number;
  constructor(lon: number, lat: number) {
    this.x = mx(lon);
    this.y = my(lat);
    this.u = unit(lat);
  }
  local(p: P3): P3 {
    return [(p[0] - this.x) / this.u, -(p[1] - this.y) / this.u, p[2]];
  }
}
