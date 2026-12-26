// The track of one station's surroundings: flat bands from further off, and close by real rails, sleepers, ballast and turnouts whose tongues move.
// The close-up parts are worked out square by square when the view comes near (put on the screen by show.ts), and thrown away again. Nothing here needs a page: it runs in a worker.
import { Matrix4 } from 'three';
import { Builder, type Raw } from '../builder.ts';
import { lift, roll } from '../../../../shared/cant.ts';
import type { Origin } from '../zone.ts';
import { bar } from '../overhead.ts';
import type { Zone } from '../zone.ts';
import { clear, guards, type Other } from './cross.ts';
import { laid, Mids, off, on, part, type Mid, type P3 } from './mid.ts';
import {
  beam,
  forge,
  pack,
  plain,
  points,
  STEEL,
  streak,
  unpack,
  type Packed,
  type Points,
  type Rail,
  type Timber,
} from './rails.ts';
import { GAUGE, type Turnout } from './turnout.ts';

export const STEP = 0.6,
  SIDE = 100;
const REACH = 1.05;
/** Rails seen from further off. */
const FAR = '#6a6b6a';
/** Top and sides of long sleepers. */
const TIE = { wood: [STEEL.timber, '#4f3f33'], pc: ['#d0ccc2', '#aca79d'], deep: ['#c0bbb0', '#9b968c'] } as const,
  tie = (wood: boolean, deep: boolean) => (deep ? 'deep' : wood ? 'wood' : 'pc');
/** A sleeper that lies under more than one track. */
const long = (b: Builder, p: P3, n: [number, number], len: number, kind: keyof typeof TIE, c?: number) => {
  const [top, side] = TIE[kind];
  beam(b, { p, n, len, c }, 0.23, 0.02, 0.146, top, side);
};
/** Tongues, tie bars and the target of a turnout. */
export interface Moving {
  /** Place of the turnout in the station file. */ t: number;
  /** Place of each leg there, from left to right. */ order: number[];
  /** First vertex; where each one lies for the first leg, and how much further for the last. */ from: number;
  base: Float32Array;
  go: Float32Array;
  /** Which pair of tongues each corner belongs to, where there are more than one. */ pair: Uint8Array | null;
  tops: Uint32Array;
  /** The target turns about an upright axis. */ spin: { from: number; n: number; x: number; y: number }[];
}
/** One square of track in detail, as plain numbers. */
export interface Near {
  parts: { k: 'rail' | 'stone'; deep: boolean; keep: boolean; raw: Raw }[];
  /** Sleepers of one kind, sixteen numbers each. */ ties: {
    wood: boolean;
    keep: boolean;
    at: Float32Array;
    ball: Raw['ball'];
  }[];
  moving: Moving[];
  tongues: { deep: boolean; keep: boolean; raw: Raw } | null;
}
interface Square {
  x: number;
  y: number;
  runs: [id: number, from: number, to: number][];
  points: Points[];
  /** The same put away. */ away: Packed[];
}

export class Track {
  mids: Mids;
  points: Points[] = [];
  private squares = new Map<string, Square>();
  private z: Zone;
  /** `later`: the caller runs `fill` itself, a piece at a time. */
  constructor(z: Zone, o: Origin, mine: (id: number) => boolean, later = false) {
    this.z = z;
    this.mids = new Mids(z, o);
    if (!later) for (const _ of this.fill(mine));
  }
  *fill(mine: (id: number) => boolean): Generator<undefined, void> {
    const { z, mids: m } = this;
    for (const t of z.turnouts) {
      const p = points(z, m, t);
      if (mine(t.stem >> 1)) this.points.push(p);
      yield;
    } // all of them are made, for how much of each track they cover
    const square = (p: P3) => {
      const i = Math.floor(p[0] / SIDE),
        j = Math.floor(p[1] / SIDE),
        k = `${i},${j}`;
      return (
        this.squares.get(k) ??
        this.squares.set(k, { x: (i + 0.5) * SIDE, y: (j + 0.5) * SIDE, runs: [], points: [], away: [] }).get(k)!
      );
    };
    for (const [id, l] of z.edges) {
      if (!mine(id) || l.len < 0.1) continue;
      const q = m.of(id),
        [from, to] = this.free(id);
      if (to - from < 0.05) continue;
      let was: Square | null = null,
        a = from;
      const n = Math.ceil((to - from) / 9);
      for (let i = 0; i < n; i++) {
        const s0 = from + ((to - from) * i) / n,
          s1 = from + ((to - from) * (i + 1)) / n,
          now = square(on(q, (s0 + s1) / 2).p);
        if (now !== was) {
          if (was) was.runs.push([id, a, s0]);
          was = now;
          a = s0;
        }
        if (i === n - 1) now.runs.push([id, a, s1]);
      }
    }
    for (const p of this.points) {
      square(m.leg(p.t, 0, 0).p).points.push(p);
    }
  }
  /** The part of a track that no turnout covers. */
  free(id: number): [number, number] {
    const c = this.mids.cuts.get(id) ?? [0, 0],
      l = this.z.edges.get(id)!.len;
    return [c[0], l - c[1]];
  }
  /** Tracks that come so close to the places of `row` that their rails may cross: the part of each that is near. `own` are left out. */
  others(row: Mid[], own: number[], range = 4.4): Other[] {
    const seen = new Map<number, [number, number]>();
    for (const q of row)
      for (const x of this.mids.beside(q, range)) {
        if (own.includes(x.id) || Math.abs(x.z - q.p[2]) > 0.4) continue;
        const was = seen.get(x.id);
        if (was) {
          was[0] = Math.min(was[0], x.s);
          was[1] = Math.max(was[1], x.s);
        } else seen.set(x.id, [x.s, x.s]);
      }
    const out: Other[] = [],
      ways = new Set<Turnout>();
    for (const [id, [a, b]] of seen) {
      const len = this.z.edges.get(id)!.len,
        [f0, f1] = [this.z.stem(id * 2), this.z.stem(id * 2 + 1)],
        lo = Math.max(f0?.reach ?? 0, a - 7),
        hi = Math.min(len - (f1?.reach ?? 0), b + 7),
        line = hi - lo > 0.1 ? part(this.mids.of(id), lo, hi) : [];
      if (line.length > 1) out.push({ id, line });
      if (f0 && a - 7 < f0.reach) ways.add(f0);
      if (f1 && b + 7 > len - f1.reach) ways.add(f1); // over the tongues of a switch the ways through it lie beside the middle of the track
    }
    for (const t of ways)
      if (!own.includes(t.stem >> 1) || !t.legs.every((l) => own.includes(l.state >> 1)))
        t.legs.forEach((l, k) => {
          const n = Math.ceil((t.reach + 0.5) / 0.75);
          out.push({
            id: t.stem >> 1,
            line: Array.from({ length: n + 1 }, (_, i) => {
              const s = -t.reach + ((t.reach + Math.min(0.5, 0.4 * this.z.edges.get(l.state >> 1)!.len)) * i) / n;
              return { ...this.mids.leg(t, k, s), s };
            }),
          });
        });
    return out;
  }
  /** Rails with room for the flanges of tracks that cross them, and the wing and check rails this takes. */
  woven(rails: Rail[], others: Other[], own: () => Mid[][]): Rail[] {
    if (!others.length) return rails;
    const out: Rail[] = [],
      lines = own();
    for (const r of rails) {
      const c = clear(r, others);
      out.push(...c.rails);
      if (r.run)
        for (const e of c.ends)
          for (const l of lines) {
            const g = guards(e, l, others);
            if (g.length) {
              out.push(...g);
              break;
            }
          }
    }
    return out;
  }
  /** The rails of a stretch of plain track. */
  run(id: number, from: number, to: number, row: Mid[]): Rail[] {
    const m = part(this.mids.of(id), from, to);
    return this.woven(plain(m), this.others(row, [id]), () => [
      part(this.mids.of(id), Math.max(0, from - 4), Math.min(this.z.edges.get(id)!.len, to + 4)),
    ]);
  }
  /** The rails of a turnout that lie still. */
  still(p: Points): Rail[] {
    const { mids, z } = this,
      own = [p.t.stem, ...p.t.legs.map((l) => l.state)].map((s) => s >> 1),
      n = Math.ceil((p.end + p.t.reach) / 3),
      rows = p.t.legs.flatMap((_, k) =>
        Array.from({ length: n + 1 }, (_x, i) => mids.leg(p.t, k, -p.t.reach + ((p.end + p.t.reach) * i) / n)),
      );
    return this.woven(p.rails, this.others(rows, own), () =>
      p.t.legs.map((l, k) => {
        const a = -p.t.reach,
          b = Math.min(p.end + 3, z.edges.get(l.state >> 1)!.len),
          c = Math.ceil((b - a) / 1);
        return Array.from({ length: c + 1 }, (_, i) => {
          const s = a + ((b - a) * i) / c;
          return { ...mids.leg(p.t, k, s), s };
        });
      }),
    );
  }
  /** The turnout that covers a place on a track. */
  private covers(id: number, s: number): Turnout | undefined {
    const c = this.mids.cuts.get(id);
    if (!c) return undefined;
    return s < c[0]
      ? this.z.meets(id * 2)
      : s > this.z.edges.get(id)!.len - c[1]
        ? this.z.meets(id * 2 + 1)
        : undefined;
  }
  /** A sleeper that would lie in that of a track beside it is one with it: how far it reaches to the left and right, or null where the other one lies. `half` is its own reach. */
  private tie(q: Mid, half: number, own: number[], t?: Turnout): [number, number] | null {
    let l = half,
      r = -half;
    const all = this.mids.beside(q, half + 5).filter((x) => !own.includes(x.id) && Math.abs(x.z - q.p[2]) < 0.3),
      join: typeof all = [];
    for (let grew = true; grew;) {
      grew = false;
      for (const x of all)
        if (!join.includes(x) && x.y - REACH < l - 0.02 && x.y + REACH > r + 0.02) {
          join.push(x);
          l = Math.max(l, x.y + REACH);
          r = Math.min(r, x.y - REACH);
          grew = true;
        }
    }
    for (const x of join) {
      const c = this.covers(x.id, x.s);
      if (t ? c && c !== t && c.stem < t.stem : c || x.id < own[0]) return null;
    }
    return [l, r];
  }
  /** Tracks that go on from this one at its ends: not others that lie beside it. */
  private goesOn(id: number): number[] {
    const l = this.z.edges.get(id)!;
    return [id * 2, id * 2 + 1].flatMap((s) => {
      const way = (q: number) => {
          const m = this.mids.of(q >> 1),
            n = m.length,
            [a, b] = q & 1 ? [m[n - 1], m[Math.max(0, n - 3)]] : [m[0], m[Math.min(n - 1, 2)]];
          return Math.atan2(b.p[1] - a.p[1], b.p[0] - a.p[0]);
        },
        w = l.len > 0 ? way(s) : 0;
      const x = this.z
        .beyond(s)
        .map((q) => ({
          id: q >> 1,
          d: Math.abs(Math.PI - Math.abs(Math.atan2(Math.sin(way(q) - w), Math.cos(way(q) - w)))),
        }))
        .sort((a, b) => a.d - b.d)[0];
      return x ? [x.id] : [];
    });
  }
  /** Rails as flat bands, for a view from further off. */
  far(id: number, from: number, to: number, b: Builder) {
    const f = this.free(id),
      m = part(this.mids.of(id), Math.max(from, f[0]), Math.min(to, f[1]));
    for (const r of plain(m)) streak(b, r, FAR);
  }
  /** Gravel between tracks side by side, for a view from further off: plain, without sleepers. */
  farGround(id: number, b: Builder, hex: string) {
    const l = this.z.edges.get(id)!,
      cells = Math.max(1, Math.ceil(l.len / 5)),
      { row, side } = this.mids.bed(
        id,
        Array.from({ length: cells + 1 }, (_, i) => (l.len * i) / cells),
      ),
      n = row.length - 1,
      u = [0.02, 0, 0.02, 1, 0.12, 1, 0.12, 0];
    for (let i = 1; i <= n; i++)
      for (const k of [0, 1] as const) {
        const a = side[i - 1][k],
          c = side[i][k],
          s = k ? -1 : 1;
        if (a > 1.5 || c > 1.5)
          b.quad(
            off(row[i - 1], 1.5 * s, 0.05),
            off(row[i], 1.5 * s, 0.05),
            off(row[i], Math.max(1.5, c) * s, 0.05),
            off(row[i - 1], Math.max(1.5, a) * s, 0.05),
            hex,
            u,
          );
      }
  }
  farPoints(b: (p: Points) => Builder | null) {
    for (const p of this.points) {
      const to = b(p);
      if (to) for (const r of [...p.rails, ...p.tongues.map((t) => t.rail)]) streak(to, r, FAR);
    }
  }
  /** The station is drawn: from here on its turnouts are only needed where someone comes close. */
  putAway() {
    for (const q of this.squares.values()) {
      q.away = q.points.map(pack);
      q.points = [];
    }
    this.points = [];
    this.mids.rest();
  }
  /** Where its squares are, with the turnouts in each. */
  get grid() {
    return [...this.squares.values()].map((q) => ({
      x: q.x,
      y: q.y,
      t: (q.away.length ? q.away : q.points).map((p) => p.t.i),
    }));
  }
  /** One of them, in detail. */
  make(n: number): Near {
    const q = [...this.squares.values()][n];
    const { z, mids } = this,
      sets = new Map<string, { deep: boolean; keep: boolean; steel: Builder; bed: Builder; pc: Mid[]; wood: Mid[] }>(),
      out: Near = { parts: [], ties: [], moving: [], tongues: null };
    const set = (id: number) => {
      const e = z.f.edges[id],
        deep = e.t === 't',
        keep = !deep && !!z.roof.get(id)?.some((x) => x[2] === 3),
        k = `${deep}${keep}`;
      return (
        sets.get(k) ?? sets.set(k, { deep, keep, steel: new Builder(), bed: new Builder(), pc: [], wood: [] }).get(k)!
      );
    };
    // gravel up to the sleepers, falling away at the sides, or on to the next track; `sides` gives how far, below 0 where it falls away
    const lie = (q: Mid, y: number, h: number) => (Math.abs(y) <= 1.52 ? laid(q, y, h) : off(q, y, h)),
      ballast = (b: Builder, m: Mid[], h: number, high: boolean, sides?: [number, number][], up = 0) => {
        for (let i = 1; i < m.length; i++) {
          const joins = ([0, 1] as const).map((k) => (sides?.[i - 1][k] ?? -1) >= 0 || (sides?.[i][k] ?? -1) >= 0),
            row = (j: number): [number, number][] => {
              const [l, r] = sides?.[j] ?? [-2.1, -2.1],
                edge = (v: number, joined: boolean): [number, number] =>
                  v < 0 ? [-v, up + (joined ? 0.055 : high ? -0.12 : 0.02)] : [v, v > 1.6 ? up + 0.055 : h];
              const [ly, lh] = edge(l, joins[0]),
                [ry, rh] = edge(r, joins[1]);
              return [
                [ly, lh],
                [Math.min(1.52, ly), h],
                [-Math.min(1.52, ry), h],
                [-ry, rh],
              ];
            },
            A = row(i - 1),
            B = row(i);
          for (let k = 1; k < 4; k++) {
            if (Math.abs(A[k][0] - A[k - 1][0]) < 0.01 && Math.abs(B[k][0] - B[k - 1][0]) < 0.01) continue;
            const u = (c: number[], j: number) => [c[0] / 1.7, m[j].s / 1.7];
            b.quad(
              lie(m[i - 1], ...A[k]),
              lie(m[i], ...B[k]),
              lie(m[i], ...B[k - 1]),
              lie(m[i - 1], ...A[k - 1]),
              '#ffffff',
              [...u(A[k], i - 1), ...u(B[k], i), ...u(B[k - 1], i), ...u(A[k - 1], i - 1)],
            );
          }
        }
      };
    for (const [id, from, to] of q.runs) {
      const s = set(id),
        e = z.f.edges[id],
        m = part(mids.of(id), from, to),
        yard = 'yp'.includes(e.c),
        slab = e.w?.k === 'box',
        bits = Math.max(1, Math.ceil((to - from) / 4)),
        rows = m.length ? Array.from({ length: bits + 1 }, (_, i) => on(m, from + ((to - from) * i) / bits)) : [];
      if (rows.length) for (const r of this.run(id, from, to, rows)) forge(s.steel, r, yard);
      if (!slab) {
        const full = m.length
            ? Array.from({ length: Math.max(2, Math.ceil((to - from) / 4) + 1) }, (_, i) => i).map(
                (i, _, a) => from + ((to - from) * i) / (a.length - 1),
              )
            : [],
          at = [...new Set([...full, ...m.map((x) => x.s)])].sort((a, b) => a - b),
          { row, side } = e.t === 't' ? { row: at.map((x) => on(m, x)), side: undefined } : mids.bed(id, at);
        ballast(s.bed, row, 0.108, e.t === 'b' || row.some((x) => x.p[2] > 0.25), side);
      }
      const list = yard ? s.wood : s.pc,
        alone = [id, ...this.goesOn(id)],
        crowd = rows.map((q) => mids.beside(q, 4.6, id).some((o) => !alone.includes(o.id))); // looked at closely only where another track is near
      if (m.length)
        for (let x = Math.ceil(from / STEP) * STEP; x < to; x += STEP) {
          const q = on(m, x),
            i = Math.min(bits - 1, Math.floor(((x - from) / (to - from)) * bits)),
            r: [number, number] | null = crowd[i] || crowd[i + 1] ? this.tie(q, REACH, alone) : [REACH, -REACH];
          if (!r) continue;
          if (r[0] - r[1] < 2 * REACH + 0.02) list.push(q);
          else long(s.steel, laid(q, (r[0] + r[1]) / 2), q.n, r[0] - r[1], tie(yard, s.deep), q.c);
        }
    }
    const move = new Builder();
    const all = q.away.length ? q.away.map(unpack) : q.points;
    for (const p of all) {
      const s = set(p.t.stem >> 1),
        b = s.steel,
        slab = z.f.edges[p.t.stem >> 1].w?.k === 'box',
        own = [p.t.stem, ...p.t.legs.map((l) => l.state)].map((q) => q >> 1),
        yard = own.every((id) => 'yp'.includes(z.f.edges[id].c));
      for (const r of this.still(p)) forge(b, r, yard);
      for (const t of p.timbers) {
        const r = this.tie({ s: 0, p: t.p, n: t.n }, t.len / 2, own, p.t);
        if (r) {
          const y = (r[0] + r[1]) / 2;
          long(b, [t.p[0] + t.n[0] * y, t.p[1] + t.n[1] * y, t.p[2]], t.n, r[0] - r[1], tie(yard, s.deep));
        }
      }
      for (const t of p.plates) beam(b, t, 0.18, 0.146, 0.158, '#8f887e', '#7b756c');
      if (!slab)
        p.t.legs.forEach((leg, k) => {
          const row = Array.from({ length: Math.ceil((p.end + p.t.reach) / 2) + 1 }, (_, i) => {
              const v = Math.min(p.end, -p.t.reach + i * 2);
              return { ...mids.leg(p.t, k, v), s: v };
            }),
            e = z.f.edges[p.t.stem >> 1];
          ballast(
            s.bed,
            row,
            0.104 + k * 0.003,
            e.t === 'b' || row.some((x) => x.p[2] > 0.25),
            e.t === 't' ? undefined : row.map((x) => mids.gravel(x, (x.s < 0 ? p.t.stem : leg.state) >> 1)),
            k * 0.003,
          );
        });
      if (p.stand) this.stand(b, p);
      out.moving.push(this.move(move, p));
    }
    for (const s of sets.values()) {
      for (const [list, wood] of [
        [s.pc, false],
        [s.wood, true],
      ] as const) {
        if (!list.length) continue;
        if (s.deep) {
          for (const m of list)
            beam(s.steel, { p: m.p, n: m.n, len: 2.1, c: m.c }, 0.22, 0.02 - Math.abs(m.c ?? 0), 0.147, ...TIE.deep);
          continue;
        } // a tunnel is painted by its own lamps, which know no repeated shapes
        const at = new Float32Array(list.length * 16),
          M = new Matrix4(),
          mid = list[list.length >> 1].p;
        let far = 0;
        list.forEach((m, k) => {
          const [x, y] = m.n,
            a = roll(m.c ?? 0),
            c = Math.cos(a),
            s = Math.sin(a);
          M.set(
            y,
            x * c,
            -x * s,
            m.p[0],
            -x,
            y * c,
            -y * s,
            m.p[1],
            0,
            s,
            c,
            m.p[2] + lift(m.c ?? 0),
            0,
            0,
            0,
            1,
          ).toArray(at, k * 16);
          far = Math.max(far, Math.hypot(m.p[0] - mid[0], m.p[1] - mid[1], m.p[2] - mid[2]));
        });
        out.ties.push({ wood, keep: s.keep, at, ball: [...mid, far + 1.5] });
      }
      for (const [k, b] of [
        ['rail', s.steel],
        ['stone', s.bed],
      ] as const) {
        const raw = b.raw();
        if (raw) out.parts.push({ k, deep: s.deep, keep: s.keep, raw });
      }
    }
    if (out.moving.length) {
      const s = set(all[0].t.stem >> 1),
        raw = move.raw();
      if (raw) out.tongues = { deep: s.deep, keep: s.keep, raw };
    }
    return out;
  }
  /** Tongues, tie bars and the target, with where each corner goes when the switch is thrown. */
  private move(b: Builder, p: Points): Moving {
    const from = b.n,
      go: number[] = [],
      pair: number[] = [],
      tops: number[] = [],
      first = p.tongues[0]?.aside[0] ?? [0, 0];
    for (const t of p.tongues) {
      const at = b.n;
      forge(b, t.rail);
      for (let v = at; v < b.n; v++) pair[v - from] = t.pair;
      const faces = 9,
        n = t.rail.spots.length - 1; // forge() makes nine faces of four corners for every step
      for (let i = 0; i < n; i++)
        for (let f = 0; f < faces; f++)
          for (let c = 0; c < 4; c++) {
            const v = at + (i * faces + f) * 4 + c,
              j = c === 1 || c === 2 ? i + 1 : i,
              q = t.rail.spots[j],
              [a, z] = t.aside[j],
              side = Math.sign(t.aside[0][1] - t.aside[0][0]) || 1,
              k = this.left(p, q);
            b.pos[v * 3] += k[0] * a;
            b.pos[v * 3 + 1] += k[1] * a;
            go.push(k[0] * (z - a), k[1] * (z - a), 0);
            if (f === 1 && side) tops.push(v);
          }
    }
    for (const c of p.bars) {
      const at = b.n;
      bar(b, c.a, c.b, 0.022, '#4a4744');
      const d = first[1] - first[0];
      for (let v = at; v < b.n; v++) go.push(c.n[0] * d, c.n[1] * d, 0);
    }
    const spin: Moving['spin'] = [];
    if (p.stand?.hand) {
      const { n, side } = p.stand,
        h = 0.93,
        c = off({ s: 0, p: p.stand.p, n }, side * (GAUGE / 2 + 1), 0.147),
        at = b.n,
        u = [n[1], -n[0]],
        put = (a: number, x: number, up: number) => (e: 'disc' | 'arrow') => {
          const w =
            e === 'disc' ? [n[0] * a + u[0] * x, n[1] * a + u[1] * x] : [u[0] * a + n[0] * x, u[1] * a + n[1] * x];
          return [c[0] + w[0], c[1] + w[1], c[2] + up];
        };
      for (const s of [1, -1]) {
        // blue disc with a white bar for the normal way, orange arrow feather with a black chevron for the other
        const quad = (e: 'disc' | 'arrow', q: [number, number][], hex: string, lift: number) => {
          const v = q.map(([a, up]) => put(a, s * (0.006 + lift), up)(e));
          if (s > 0) b.quad(v[0], v[1], v[2], v[3], hex);
          else b.quad(v[3], v[2], v[1], v[0], hex);
        };
        for (let i = 0; i < 12; i += 2) {
          const q = (j: number): [number, number] => [
            0.21 * Math.cos((j * Math.PI) / 6),
            h + 0.21 * Math.sin((j * Math.PI) / 6),
          ];
          quad('disc', [q(i), q(i + 1), q(i + 2), [0, h]], '#1d5fae', 0);
        }
        quad(
          'disc',
          [
            [-0.18, h - 0.022],
            [0.18, h - 0.022],
            [0.18, h + 0.022],
            [-0.18, h + 0.022],
          ],
          '#f4f6f5',
          0.002,
        );
        for (const k of [1, -1]) {
          quad(
            'arrow',
            [
              [0, h - 0.24],
              [0.15 * k, h - 0.13],
              [0.15 * k, h + 0.24],
              [0, h + 0.13],
            ],
            '#ec7a1f',
            0,
          );
          quad(
            'arrow',
            [
              [0, h - 0.07],
              [0.15 * k, h + 0.04],
              [0.15 * k, h + 0.12],
              [0, h + 0.01],
            ],
            '#1c1d1e',
            0.002,
          );
        }
      }
      const count = b.n - at;
      for (let i = 0; i < count; i++) go.push(0, 0, 0);
      spin.push({ from: at - from, n: count, x: c[0], y: c[1] });
    }
    return {
      t: p.t.i,
      order: p.t.order,
      from,
      base: b.pos.slice(from * 3, b.n * 3),
      go: new Float32Array(go),
      pair: p.t.legs.length > 2 ? Uint8Array.from({ length: go.length / 3 }, (_, i) => pair[i] ?? 0) : null,
      tops: Uint32Array.from(tops),
      spin,
    };
  }
  /** Left of the track at a place on one of its rails. */
  private left(p: Points, q: { d: [number, number] }): [number, number] {
    const n = p.timbers[0]?.n ?? [0, 1],
      k = q.d[0] * n[0] + q.d[1] * n[1] < 0 ? -1 : 1;
    return [q.d[0] * k, q.d[1] * k];
  }
  /** The machine that moves the tongues: a motor on the main tracks, a lever with a weight, a lamp and a target in the yards. */
  private stand(b: Builder, p: Points) {
    const { p: at, n, side, hand } = p.stand!,
      q: Mid = { s: 0, p: at, n },
      u = [n[1], -n[0]],
      put = (x: number, y: number, h: number): P3 => {
        const o = off(q, side * y, h);
        return [o[0] + u[0] * x, o[1] + u[1] * x, o[2]];
      },
      H = GAUGE / 2,
      box = (x0: number, x1: number, y0: number, y1: number, h0: number, h1: number, top: string, hex: string) => {
        const t: Timber = { p: put((x0 + x1) / 2, (y0 + y1) / 2, 0), n, len: y1 - y0 };
        beam(b, t, x1 - x0, h0, h1, top, hex);
      };
    bar(b, put(0, H - 0.05, 0.2), put(0, H + (hand ? 0.95 : 0.6), 0.2), 0.024, '#4a4744');
    if (!hand) {
      box(-0.18, 0.86, H + 0.52, H + 0.96, 0.147, 0.4, STEEL.lid, STEEL.machine);
      box(-0.22, 0.9, H + 0.49, H + 0.99, 0.4, 0.44, '#b8bfc2', '#7d8588');
      box(0.86, 1.02, H + 0.6, H + 0.88, 0.16, 0.34, '#5d6466', '#4d5355');
      return;
    }
    const y = H + 1;
    for (const [a, c] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      bar(b, put(a * 0.24, y + c * 0.2, 0.147), put(a * 0.05, y + c * 0.05, 0.72), 0.035, STEEL.black);
    bar(b, put(0, y, 0.5), put(0, y, 1.42), 0.02, STEEL.black, 5);
    bar(b, put(0, y, 1.4), put(0, y, 1.6), 0.085, STEEL.black, 8);
    bar(b, put(0, y, 1.6), put(0, y, 1.68), 0.1, STEEL.black, 8, 0.03);
    for (const [a, c] of [
      [1, 0],
      [-1, 0],
    ])
      bar(b, put(a * 0.08, y + c * 0.08, 1.5), put(a * 0.125, y + c * 0.125, 1.5), 0.05, '#e6a52a', 8); // lamp
    bar(b, put(0.06, y, 0.62), put(0.72, y + 0.05, 0.5), 0.018, STEEL.black);
    bar(b, put(0.5, y + 0.035, 0.54), put(0.66, y + 0.045, 0.51), 0.085, '#d9dcda', 8); // lever and weight
  }
}
