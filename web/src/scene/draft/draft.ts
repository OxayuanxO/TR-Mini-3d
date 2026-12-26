// The tracks of a station, worked out as plain numbers: ground, rails, platforms, tunnels, bridges and the overhead line. Nothing here needs a page or a
// graphics card, so all of it runs in a worker (worker.ts) and the map never waits for it. micro.ts puts the shapes on the screen.
import { Builder, Void } from '../builder.ts';
import { support, wires, Wires } from '../overhead.ts';
import { facesOf, hasStaff, type Face } from '../platform.ts';
import { downHole, low as halls } from '../station/low.ts';
import { holeOf, wells } from '../station/wells.ts';
import { Decks } from '../track/deck.ts';
import { frame, outside } from '../track/hill.ts';
import { on as place, part } from '../track/mid.ts';
import { Track } from '../track/near.ts';
import { hall, lay, type Shell } from '../tunnel.ts';
import { mx, my, Origin, type Line, type P3, type Zone } from '../zone.ts';
import { NONE, SQUARE, type Base, type Box, type Result, type Shape, type Task } from './shape.ts';

/** Gravel seen from further off, the same on every track. */
const BED = '#b9b1a6',
  VOID = new Void(),
  widen = (a: Box, b: Box): Box => [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
/** Does anything leave this platform edge towards its rear (0) or front (1) end? */
const leaves = (z: Zone, f: Face, end: 0 | 1) =>
  Object.values(z.f.out).some((t) => t[f.track] && (t[f.track][0] === f.dir) === (end === 1));

export class Draft {
  private z: Zone;
  private o: Origin;
  private own: number[];
  private patch: boolean;
  private track: Track;
  private filled = false;
  constructor(z: Zone, own: number[], patch: boolean) {
    this.z = z;
    this.own = own;
    this.patch = patch;
    this.o = new Origin(z.f.base[0], z.f.base[1]);
    this.track = new Track(z, this.o, () => false, true);
  }
  /** A piece at a time, so that something more urgent can come in between. */
  *go(t: Task): Generator<undefined, Result> {
    if (t.do === 'line') return { do: 'line', shapes: yield* this.line() };
    if (t.do === 'inner') return { do: 'inner', shapes: yield* this.inner() };
    if (!this.filled) {
      const own = new Set(this.own);
      yield* this.track.fill((id) => own.has(id));
      this.filled = true;
    }
    if (t.do === 'near') return { do: 'near', near: this.track.make(t.i!) };
    const out = yield* this.base();
    this.track.putAway();
    return out;
  }
  private *base(): Generator<undefined, Base> {
    const { z, o, track, patch } = this,
      mine = new Set(this.own),
      out: Shape[] = [],
      add = (b: Builder, k: Shape['k'], deep: boolean, mark?: Shape['mark']) => {
        const raw = b.raw();
        if (raw) out.push({ k, deep, raw, mark });
      };
    const shell: Shell = {
        walls: new Builder(),
        lid: VOID,
        lamps: new Builder(),
        hall: new Builder(),
        ceil: VOID,
        ramp: new Builder(),
        gate: new Builder(),
        street: new Builder(),
        hill: VOID,
      },
      low = { bed: new Builder(), rail: new Builder() };
    const edges = patch ? [] : facesOf(z),
      rings = z.f.platforms.map((p) => ({ ring: p.p.map(([lon, lat]) => o.local([mx(lon), my(lat), p.z])), z: p.z })),
      decks = new Decks(z, track.mids, rings),
      ground = new Map<string, Builder>(),
      at = ([lon, lat]: [number, number]): [number, number] => {
        const q = o.local([mx(lon), my(lat), 0]);
        return [q[0], q[1]];
      };
    const under = (p: number[]) => {
      const k = `${Math.floor(p[0] / SQUARE)},${Math.floor(p[1] / SQUARE)}`;
      return ground.get(k) ?? ground.set(k, new Builder()).get(k)!;
    };
    const slope = { nose: new Builder(), back: new Builder() };
    for (const deep of [false, true]) {
      const bed = new Builder(),
        rail = new Builder(),
        plat = new Builder();
      for (const id of this.own) {
        const e = z.f.edges[id],
          l = z.edges.get(id)!;
        if ((e.t === 't') !== deep) continue;
        lay(z, id, l, o, shell, (i, s, d, k) => frame(z, track.mids, place(track.mids.of(i), s), i, d, k));
        const ramp = z.roof.get(id)?.find((x) => x[2] === 3),
          pieces: [number, number, Builder, Builder][] = ramp
            ? [
                [0, ramp[0], bed, rail],
                [ramp[0], ramp[1], low.bed, low.rail],
                [ramp[1], l.len, bed, rail],
              ]
            : [[0, l.len, bed, rail]],
          slab = e.w?.k === 'box';
        for (const [from, to, on, steel] of pieces)
          if (to - from > 0.05) {
            on.band(
              part(track.mids.of(id), from, to),
              slab ? 1.3 : 1.55,
              0.06 + (e.c === 'm' ? 0.03 : 0),
              slab ? '#a3a59f' : BED,
            );
            track.far(id, from, to, steel);
          }
        decks.lay(id, under);
        if (e.t !== 't') track.farGround(id, bed, BED);
        else outside(z, id, track.mids, slope.nose, slope.back);
        yield;
      }
      track.farPoints((p) =>
        z.f.edges[p.t.stem >> 1].t === 't'
          ? deep
            ? rail
            : null
          : deep
            ? null
            : z.roof.get(p.t.stem >> 1)?.some((x) => x[2] === 3)
              ? low.rail
              : rail,
      );
      if (!patch)
        for (const [i, p] of z.f.platforms.entries()) {
          if (p.z < -1 !== deep) continue;
          const { ring } = rings[i],
            made = p.src === 'synthetic',
            down = p.z > 2 ? 1.6 : 0;
          plat.slab(
            ring,
            p.z - down,
            1.15 + down,
            made ? '#e6dabb' : '#cfcec7',
            made ? '#b9a98a' : '#a3a29a',
            p.z < -2 ? halls(z.f, i, ring, at).downs.map(downHole) : wells(z.f, i, ring, edges, at).map(holeOf),
          );
          const edge: Line = {
            p: new Float64Array(p.p.flatMap(([lon, lat]) => [mx(lon), my(lat), p.z])),
            cum: new Float64Array(p.p.length),
            len: 0,
          };
          for (let i = 1; i < p.p.length; i++)
            edge.cum[i] = edge.cum[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
          edge.len = edge.cum[edge.cum.length - 1];
          plat.ribbon(edge, o, 0.17, 1.165, made ? '#efe5c9' : '#e6e5df');
          if (p.b) hall(z, i, o, shell);
          yield;
        }
      for (const [k, b] of [
        ['bed', bed],
        ['rail', rail],
        ['plat', plat],
      ] as const) {
        add(b, k, deep);
        yield;
      }
    }
    add(shell.walls, 'wall', true);
    add(shell.hall, 'hall', true);
    add(shell.lamps, 'tube', true);
    add(shell.ramp, 'wall', false, { keep: true });
    add(shell.gate, 'wall', false);
    add(slope.nose, 'rail', false);
    add(slope.back, 'rail', false, { outside: true });
    add(low.bed, 'bed', false, { keep: true });
    add(low.rail, 'rail', false, { keep: true });
    add(shell.street, 'street', false, { street: true });
    yield;
    for (const deep of [false, true]) {
      // the yellow band for the blind, a step in from the edge
      const b = new Builder();
      for (const f of edges)
        if (z.f.platforms[f.plat].z < -1 === deep)
          for (let i = 1; i < f.spots.length; i++) {
            const [p, q] = [f.spots[i - 1], f.spots[i]],
              d = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (d > 7.5 || d < 0.1) continue;
            const n = [(-(q[1] - p[1]) / d) * f.side, ((q[0] - p[0]) / d) * f.side],
              at_ = (a: number[], y: number) => [a[0] + n[0] * y, a[1] + n[1] * y, a[2] + 0.018];
            b.quad(at_(p, 0.42), at_(q, 0.42), at_(q, 0.75), at_(p, 0.75), '#e8b02c');
          }
      add(b, 'plat', deep);
    }
    // Lamps on the platforms, unlit: red glass in the floor, and a post with the departure light at the end trains leave from.
    const disc = (p: P3, r: number): number[][] =>
      Array.from({ length: 6 }, (_, i) => [
        p[0] + r * Math.cos((i * Math.PI) / 3),
        p[1] + r * Math.sin((i * Math.PI) / 3),
      ]);
    for (const deep of [false, true]) {
      const b = new Builder();
      for (const f of edges) {
        if (z.f.platforms[f.plat].z < -1 !== deep) continue;
        if (f.warned)
          for (const p of f.spots) {
            b.slab(disc(p, 0.12), p[2], 0.035, '#9aa2a3', '#7b8485');
            b.slab(disc(p, 0.085), p[2] + 0.03, 0.012, '#7d1f1c', '#7d1f1c');
          }
        if (hasStaff(z.code))
          for (const e of [0, 1] as const)
            if (leaves(z, f, e)) {
              const p = f.ends[e],
                [ux, uy] = f.way[e],
                k = e ? -1 : 1,
                q = (a: number, c: number): number[] => [p[0] + ux * a - uy * c, p[1] + uy * a + ux * c],
                box = (r: number) => [q(-r, -r), q(r, -r), q(r, r), q(-r, r)];
              b.slab(box(0.045), p[2], 2.05, '#7d878a', '#8d979a');
              b.slab(box(0.17), p[2] + 2.0, 0.4, '#23292b', '#23292b');
              const lens = (i: number): number[] => [
                ...q(k * 0.18, 0.12 * Math.cos((i * Math.PI) / 4)),
                p[2] + 2.2 + 0.12 * Math.sin((i * Math.PI) / 4),
              ];
              for (const [c, g] of [
                [0, 3],
                [3, 4],
                [4, 7],
              ])
                b.quad(
                  lens(c),
                  lens(c === 0 ? 1 : c === 3 ? 0 : 5),
                  lens(c === 0 ? 2 : c === 3 ? 7 : 6),
                  lens(g),
                  '#1d4b34',
                );
            }
      }
      add(b, 'rail', deep, { post: true });
    }
    if (!patch) decks.stands(under);
    for (const b of ground.values()) add(b, 'rail', false, { cull: true });
    yield;
    let span = NONE;
    for (const id of mine) for (const m of track.mids.of(id)) span = widen(span, [m.p[0], m.p[1], m.p[0], m.p[1]]);
    return {
      do: 'base',
      shapes: out,
      reach: out.reduce((r, s) => (s.deep ? widen(r, s.raw!.box) : r), NONE),
      span,
      grid: track.grid,
    };
  }
  /** The overhead line with its masts: heavy, and shown only from close by, so it is made when someone comes near. */
  private *line(): Generator<undefined, Shape[]> {
    const { z, o } = this,
      squares = new Map<string, { at: [number, number]; b: Builder; w: Wires }>(),
      out: Shape[] = [];
    const square = (p: number[]) => {
      const i = Math.floor(p[0] / SQUARE),
        j = Math.floor(p[1] / SQUARE),
        k = `${i},${j}`;
      return (
        squares.get(k) ??
        squares.set(k, { at: [(i + 0.5) * SQUARE, (j + 0.5) * SQUARE], b: new Builder(), w: new Wires() }).get(k)!
      );
    };
    for (const id of this.own)
      if (z.f.edges[id].t !== 't') {
        wires(z, id, z.edges.get(id)!, o, square);
        yield;
      }
    if (!this.patch)
      for (const r of z.f.over ?? []) {
        support(z, r, o, square);
        yield;
      }
    for (const { at, b, w } of squares.values()) {
      const raw = b.raw(),
        wire = w.raw();
      if (raw) out.push({ k: 'rail', deep: false, raw, at });
      if (wire) out.push({ k: 'wire', deep: false, wire, at });
      yield;
    }
    return out;
  }
  /** What only someone in a train sees of a tunnel: its roof, the ceilings over the platforms, the wire, and the hill around it. */
  private *inner(): Generator<undefined, Shape[]> {
    const {
        z,
        o,
        track: { mids },
      } = this,
      shell: Shell = {
        walls: VOID,
        lid: new Builder(),
        lamps: VOID,
        hall: VOID,
        ceil: new Builder(),
        ramp: VOID,
        gate: VOID,
        street: VOID,
        hill: new Builder(),
      },
      pipe = { w: new Wires() },
      out: Shape[] = [];
    for (const id of this.own) {
      const l = z.edges.get(id)!;
      if (!z.f.edges[id].w) continue;
      lay(z, id, l, o, shell, (i, s, r, k) => frame(z, mids, place(mids.of(i), s), i, r, k));
      if (z.f.edges[id].t === 't') wires(z, id, l, o, () => pipe);
      yield;
    }
    if (!this.patch)
      for (const [i, p] of z.f.platforms.entries())
        if (p.b) {
          hall(z, i, o, shell);
          yield;
        }
    for (const [b, k, deep] of [
      [shell.lid, 'lid', true],
      [shell.ceil, 'hall', true],
      [shell.hill, 'street', false],
    ] as const) {
      const raw = b.raw();
      if (raw) out.push({ k, deep, raw, mark: deep ? { inside: true } : { hill: true } });
    }
    const wire = pipe.w.raw();
    if (wire) out.push({ k: 'wire', deep: true, wire, mark: { inside: true } });
    return out;
  }
}
