// Where things stand on a platform. Roofs, stairs and footbridges come from OpenStreetMap where they are mapped (data/scene.json); the rest is laid
// out from the shape of the platform and is an estimate: how much of it is roofed, where the name boards, benches and lamps are.
import kinds from '../../../../data/platform-boards.json' with { type: 'json' };
import type { Builder } from '../builder.ts';
import type { Face } from '../platform.ts';
import type { StationFile } from '../zone.ts';
import { below, downBoxes, floorOf, low, PILLAR, type Low } from './low.ts';
import { hit, LIFT, type Box } from './stand.ts';
import { RUN, wellBoxes, wells, type Well } from './wells.ts';

export type P3 = [number, number, number];
type V = [number, number];
/** A place on a platform: a point of its edge, the way along it, the way in from the edge, and how wide it is there. */
export interface Row {
  s: number;
  p: P3;
  u: V;
  inn: V;
  w: number;
}
export interface Plan {
  plat: number;
  /** The edge everything is measured from, and the one across, if trains stop there too. */ a: Face;
  b: Face | null;
  rows: Row[];
  len: number;
  roof: [number, number][];
  /** True where the map data shows a roof. */ mapped: boolean;
  /** Name boards; at each place there are `abreast` of them side by side. */ boards: number[];
  abreast: number;
  columns: number[];
  benches: number[];
  bins: number[];
  vending: number[];
  lamps: number[];
  /** Hoses and extinguishers beside pillars. */ fire: number[];
  /** All of it as pieces of floor. */ floor: {
    what: 'column' | 'board' | 'bench' | 'bins' | 'vending' | 'lamp' | 'fire' | 'poster' | 'lift';
    s: number;
    box: Box;
  }[];
  /** What hangs above people's heads. */ hang: Hung[];
  kind: 'ground' | 'high' | 'low';
  /** Posters on frames beside columns. */ posters: number[];
  /** Stairs that go down from a platform on a viaduct or to an underpass, and its lift, with how far along the platform they are. */ wells: {
    s: number;
    x: Well;
  }[];
  lift: { s: number; c: V; u: V } | null;
  /** Stairs, lifts and pillars of an underground platform. */ low: Low | null;
  /** How far along the platform each of those is. */ marks: {
    flights: number[];
    downs: number[];
    lifts: number[];
    pillars: number[];
    gates: number[];
  };
}
/** A sign or display under the ceiling, across the platform: `y` metres in from the edge to its middle, `up` to its lower side. `edge` says for which side of the platform. */
export interface Hung {
  what: 'pids' | 'exit' | 'clock';
  s: number;
  y: number;
  up: number;
  edge: 0 | 1;
  box: Box;
  /** The stair it belongs to. */ i?: number;
}
export interface Scene {
  roofs: V[][];
  bridges: { p: V[]; w: number; roof: 0 | 1 }[];
  stairs: { p: V[]; w: number; roof: 0 | 1 }[];
  lifts: V[];
  benches: V[];
  trees: V[];
  shelter: number[];
}
export const inside = (ring: number[][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i],
      [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
const across = (ring: number[][], x: number, y: number, n: V) => {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length],
      ex = q[0] - p[0],
      ey = q[1] - p[1],
      c = n[0] * ey - n[1] * ex;
    if (Math.abs(c) < 1e-9) continue;
    const w = ((p[0] - x) * n[1] - (p[1] - y) * n[0]) / c,
      f = ((p[0] - x) * ey - (p[1] - y) * ex) / c;
    if (w >= 0 && w <= 1 && f > 0.05 && f < d) d = f;
  }
  return d;
};

/** Which stations already have the new liquid crystal displays. */
const LCD = new Set(Object.keys(kinds.lcd));
export const boardOf = (code: string): 'lcd' | 'led' => (LCD.has(code) ? 'lcd' : 'led');
/** Width, height and depth of each display with its case, in metres: the lamps of the older one are 7.62 mm apart, the newer one is a screen cut to a strip. */
export const PIDS = { led: { w: 2.24, h: 0.76, d: 0.16 }, lcd: { w: 1.62, h: 0.48, d: 0.13 } };
export const EXIT = { w: 2.1, h: 0.42, d: 0.12 },
  CLOCK = { w: 1.1, h: 0.42, d: 0.14 };
export const COLUMN = 9;
/** Boards side by side stand this far apart. */
export const ABREAST = 2.15;
/** Half of what each thing takes, along the platform and across it. */
const SIZE = {
    column: [0.24, 0.24],
    bench: [0.82, 0.62],
    bins: [0.71, 0.23],
    vending: [1.04, 0.38],
    lamp: [0.12, 0.12],
    fire: [0.13, 0.33],
    poster: [0.055, 0.42],
    lift: [LIFT + 1.1, LIFT + 0.1],
  } as const,
  board = (n: number): readonly [number, number] => [((n - 1) / 2) * ABREAST + 0.98, 0.09];
/** The place `s` metres along a platform. */
export function on(plan: { rows: Row[] }, s: number): Row {
  const r = plan.rows;
  let i = 1;
  while (i < r.length - 1 && r[i].s < s) i++;
  const a = r[i - 1],
    b = r[i],
    t = (s - a.s) / (b.s - a.s || 1),
    h = Math.max(0, Math.min(1, t)),
    m = (p: V, q: V): V => {
      const x = p[0] + (q[0] - p[0]) * h,
        y = p[1] + (q[1] - p[1]) * h,
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
  return {
    s,
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2]],
    u: m(a.u, b.u),
    inn: m(a.inn, b.inn),
    w: a.w + (b.w - a.w) * h,
  };
}
/** The point `y` metres in from the edge and `x` further along. */
export const spot = (r: Row, y: number, x = 0, up = 0): P3 => [
  r.p[0] + r.inn[0] * y + r.u[0] * x,
  r.p[1] + r.inn[1] * y + r.u[1] * x,
  r.p[2] + up,
];

/** Which part of the width a roof covers, and how high its underside is: a gull wing over an island, a single slope over a side platform, an arch on a viaduct. */
export const roofOver = (p: { kind: string; b: Face | null }, r: Row) => {
  const high = p.kind === 'high',
    y0 = 0.3,
    y1 = p.b ? r.w - 0.3 : Math.max(2.2, Math.min(r.w - 0.05, 5.2)),
    mid = p.b ? r.w / 2 : back(p, r),
    rise = high ? 0.95 : 0.55,
    base = high ? 4.3 : 3.45;
  return {
    y0,
    y1,
    mid,
    h: (v: number) =>
      high
        ? base + rise * (1 - ((v - (y0 + y1) / 2) / ((y1 - y0) / 2)) ** 2)
        : p.b
          ? base + rise * Math.abs((v - mid) / ((y1 - y0) / 2))
          : base + rise * (1 - (v - y0) / (y1 - y0)),
  };
};

/** The edge of a platform every few metres, as wide as `width` says there. */
export function rowsOf(a: Face, width: (q: P3, inn: V) => number = () => 0): Row[] {
  let s = 0;
  return a.spots.map((q, i) => {
    const e = a.spots[Math.max(0, i - 1)],
      g = a.spots[Math.min(a.spots.length - 1, i + 1)],
      l = Math.hypot(g[0] - e[0], g[1] - e[1]) || 1,
      u: V = [(g[0] - e[0]) / l, (g[1] - e[1]) / l],
      inn: V = [-u[1] * a.side, u[0] * a.side];
    if (i) s += Math.hypot(q[0] - a.spots[i - 1][0], q[1] - a.spots[i - 1][1]);
    return { s, p: [q[0] - inn[0] * 0.5, q[1] - inn[1] * 0.5, q[2]], u, inn, w: width(q, inn) };
  });
}
/** `stands` is what already stands there (stand.ts), `signs` how many boards an edge pair needs side by side. */
export function plans(
  f: StationFile,
  faces: Face[],
  rings: number[][][],
  staffed: boolean,
  scene: { roofs: number[][][]; shelter: number[]; lifts?: V[] } | null,
  stands: Box[],
  signs: (a: Face, b: Face | null) => number,
  at: (p: V) => V,
): Plan[] {
  const out: Plan[] = [];
  f.platforms.forEach((p, plat) => {
    const own = faces.filter((x) => x.plat === plat).sort((x, y) => y.spots.length - x.spots.length),
      a = own[0];
    if (!a || a.spots.length < 4) return;
    const ring = rings[plat],
      rows = rowsOf(a, (q, inn) => Math.min(0.5 + across(ring, q[0], q[1], inn), 24));
    // at a slanting end the line across can run along the platform: such a width is not believed
    const seen = rows.map((r) => r.w);
    rows.forEach((r, i) => {
      const near = seen.slice(Math.max(0, i - 4), i + 5).sort((x, y) => x - y),
        usual = near[near.length >> 1];
      if (r.w > usual * 1.35 + 0.8) r.w = usual;
    });
    const len = rows[rows.length - 1].s,
      middle = rows[rows.length >> 1],
      b =
        own.slice(1).find((x) => {
          const q = x.spots[x.spots.length >> 1],
            y = (q[0] - middle.p[0]) * middle.inn[0] + (q[1] - middle.p[1]) * middle.inn[1];
          return x.track !== a.track && y > middle.w * 0.5;
        }) ?? null,
      kind = p.z < -2 ? 'low' : p.z > 2 ? 'high' : 'ground',
      plan = { plat, a, b, rows, len, kind } as Plan;
    // roofed where the map data shows a roof over the platform; else a part in the middle that depends on the size of the station
    const roof: [number, number][] = [];
    let mapped = false;
    if (kind !== 'low') {
      if (scene?.roofs.length) {
        let from = -1;
        for (let x = 2; x <= len + 3; x += 3) {
          const r = on(plan, Math.min(x, len)),
            c = spot(r, Math.min(r.w / 2, 3)),
            hit = x <= len - 1 && scene.roofs.some((q) => inside(q, c[0], c[1]));
          if (hit && from < 0) from = x;
          if (!hit && from >= 0) {
            if (x - from > 8) roof.push([from, x - 3]);
            from = -1;
          }
        }
      }
      mapped = roof.length > 0;
      if (!mapped) {
        const part = scene?.shelter.includes(plat) ? 0.6 : kind === 'high' ? 0.75 : staffed ? 0.5 : 0,
          l = part ? Math.max(Math.min(24, len * 0.8), len * part) : Math.min(12, len * 0.4);
        roof.push([(len - l) / 2, (len + l) / 2]);
      }
    }
    const deep = kind === 'low' ? low(f, plat, ring, at) : null,
      /** Where one waits under cover. */ cover: V[] = deep ? [[2, len - 2]] : roof,
      down = kind === 'low' ? [] : wells(f, plat, ring, faces, at),
      floor: Plan['floor'] = [],
      there = deep ? below(deep) : [...stands, ...down.flatMap(wellBoxes)],
      mid = (r: Row) => back(plan, r),
      row = (s: number) => on(plan, s),
      bench = (r: Row) => (b ? r.w / 2 : mid(r) + 0.2);
    const alongOf = (c: readonly number[]) => {
      let best = 0,
        d = Infinity;
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1],
          x = Math.max(0, Math.min(rows[i].s - a.s, (c[0] - a.p[0]) * a.u[0] + (c[1] - a.p[1]) * a.u[1])),
          e = Math.hypot(c[0] - a.p[0] - a.u[0] * x, c[1] - a.p[1] - a.u[1] * x);
        if (e < d) {
          d = e;
          best = a.s + x;
        }
      }
      return best;
    };
    const along = alongOf;
    // the floor something takes at `x`, if it can stand there with `gap` to spare
    const fits = (x: number, gap: number, [hx, hy]: readonly [number, number], y: (r: Row) => number): Box | null => {
      if (x < hx + 0.45 || x > len - hx - 0.45) return null;
      const r = row(x),
        c = spot(r, y(r)),
        box: Box = { c: [c[0], c[1]], u: r.u, x: hx, y: hy };
      return there.some((q) => hit(box, q, gap)) || floor.some((q) => hit(box, q.box, gap)) ? null : box;
    };
    const put = (what: Plan['floor'][number]['what'], x: number, box: Box) => {
      floor.push({ what, s: x, box });
      return x;
    };
    // a lift up to a platform on a viaduct: where the map has one, else near its middle
    let lift: Plan['lift'] = null;
    if (kind === 'high' && down.length) {
      const y = (r: Row) => (b ? r.w / 2 : r.w - LIFT - 0.45),
        own_ = (scene?.lifts ?? []).filter((q) => inside(ring, q[0], q[1])).map(alongOf),
        want = own_[0] ?? len * 0.46;
      for (let d = 0; d < 40 && !lift; d++)
        for (const x of [want + d, want - d]) {
          const r = row(x),
            box = r.w >= 5.2 ? fits(x, 0.3, SIZE.lift, y) : null;
          if (box) {
            put('lift', x, box);
            lift = { s: x, c: box.c, u: box.u };
            break;
          }
        }
    }
    // columns of the roof stand in an even row; where a stair or a lift comes up, that carries the roof
    const columns = roof
      .flatMap(([x, y]) => {
        const n = Math.max(1, Math.round((y - x) / COLUMN)),
          d = (y - x) / n;
        return Array.from({ length: n }, (_, i) => x + d * (i + 0.5));
      })
      .filter((x) => {
        const box = fits(x, 0, SIZE.column, mid);
        if (box) put('column', x, box);
        return !!box;
      });
    // boards: one place about every 75 m, moved along to where nothing else stands
    const n = Math.max(1, Math.min(5, Math.round(len / 75))),
      abreast = signs(a, b),
      size = board(abreast),
      boards: number[] = [];
    for (let i = 0; i < n; i++) {
      const want = (len * (i + 0.5)) / n;
      let got: [number, Box] | null = null;
      for (const gap of [0.5, 0.2, 0.02]) {
        for (let d = 0; d <= len / n / 2 && !got; d += 0.25)
          for (const x of d ? [want + d, want - d] : [want]) {
            const box = fits(x, gap, size, mid);
            if (box) {
              got = [x, box];
              break;
            }
          }
        if (got) break;
      }
      if (got) boards.push(put('board', ...got));
    }
    if (!boards.length) {
      const x = len / 2,
        r = row(x),
        c = spot(r, mid(r));
      boards.push(put('board', x, { c: [c[0], c[1]], u: r.u, x: Math.min(size[0], len / 2), y: size[1] }));
    } // a platform so short or so full still says where one is
    const benches: number[] = [],
      bins: number[] = [],
      vending: number[] = [],
      lamps: number[] = [],
      fire: number[] = [];
    if (deep)
      deep.pillars.forEach((q, i) => {
        if (i % 4 !== 1) return;
        const x = along(q.c) + PILLAR.x + 0.15,
          r = row(x),
          y = (q.c[0] - r.p[0]) * r.inn[0] + (q.c[1] - r.p[1]) * r.inn[1],
          box = fits(x, 0, SIZE.fire, () => y);
        if (box) fire.push(put('fire', x, box));
      });
    const posters: number[] = [];
    if (!deep && staffed)
      columns.forEach((q, i) => {
        const r = row(q);
        if (i % 4 === 1) {
          const x = q - 0.3,
            box = fits(x, 0, SIZE.poster, mid);
          if (box && r.w > 2.6) posters.push(put('poster', x, box));
        }
        if (i % 4 === 3) {
          const x = q + 0.38,
            box = fits(x, 0, SIZE.fire, mid);
          if (box && r.w > 2.6) fire.push(put('fire', x, box));
        }
      });
    for (const [x, y] of cover)
      for (let q = x + 2.6; q < y - 1.5; q += deep ? COLUMN : COLUMN * 2) {
        const box = fits(q, 0.4, SIZE.bench, bench);
        if (box) benches.push(put('bench', q, box));
      }
    benches.forEach((q, i) => {
      if (i % 3 === 1) {
        const box = fits(q + 2.6, 0.2, SIZE.bins, bench);
        if (box) bins.push(put('bins', q + 2.6, box));
      }
      if (staffed && i === 1) {
        const box = fits(q - 3.43, 0.2, SIZE.vending, bench);
        if (box) vending.push(put('vending', q - 3.43, box));
      }
    });
    if (kind !== 'low')
      for (let x = 8; x < len - 3; x += 22)
        if (!roof.some(([p0, p1]) => x > p0 - 3 && x < p1 + 3))
          for (const d of [0, 1.5, -1.5, 3, -3]) {
            const box = fits(x + d, 0.3, SIZE.lamp, mid);
            if (box) {
              lamps.push(put('lamp', x + d, box));
              break;
            }
          }
    // what hangs above: exit signs in front of the stairs, displays for each side, a clock
    const hang: Hung[] = [],
      solid = deep
        ? [
            ...deep.pillars.map((q) => ({ ...q, ...PILLAR })),
            ...deep.flights.map(floorOf),
            ...deep.downs.flatMap(downBoxes),
            ...deep.lifts.map((l) => ({ c: l.c, u: l.u, x: LIFT, y: LIFT })),
          ]
        : [...stands, ...floor.filter((q) => q.what === 'column' || q.what === 'lift').map((q) => q.box)];
    const over = (
      what: Hung['what'],
      s: number,
      y: number,
      up: number,
      edge: 0 | 1,
      size: { w: number; d: number },
      gap: number,
      i?: number,
    ): boolean => {
      const r = row(s),
        c = spot(r, y),
        box: Box = { c: [c[0], c[1]], u: r.u, x: size.d / 2, y: size.w / 2 };
      if (
        s < 1 ||
        s > len - 1 ||
        (i === undefined && (y - size.w / 2 < 0.45 || y + size.w / 2 > r.w - (b ? 0.45 : 0.1))) ||
        solid.some((q) => hit(box, q, gap)) ||
        hang.some((q) => hit(box, q.box, 1.2))
      )
        return false;
      hang.push({ what, s, y, up, edge, box, i });
      return true;
    };
    deep?.flights.forEach((x, i) => {
      const c: V = [x.c[0] - x.u[0] * (x.run / 2 + 1.1), x.c[1] - x.u[1] * (x.run / 2 + 1.1)],
        s = along(c),
        r = row(s);
      over('exit', s, (c[0] - r.p[0]) * r.inn[0] + (c[1] - r.p[1]) * r.inn[1], 2.72, 0, EXIT, 0, i);
    });
    down.forEach((x, i) => {
      const c: V = [x.c[0] - x.u[0] * (RUN / 2 + 0.3), x.c[1] - x.u[1] * (RUN / 2 + 0.3)],
        s = along(c),
        r = row(s);
      if (roof.some(([p0, p1]) => s > p0 + 1 && s < p1 - 1))
        over('exit', s, (c[0] - r.p[0]) * r.inn[0] + (c[1] - r.p[1]) * r.inn[1], 3.0, 0, EXIT, 0.1, i);
    });
    if (deep || staffed) {
      const size = PIDS[boardOf(f.code)],
        up = deep ? 3.46 - size.h : kind === 'high' ? 3.0 : 3.3 - size.h,
        all = cover.reduce((n, [x, y]) => n + y - x, 0),
        places = Math.max(1, Math.min(3, Math.round(all / (deep ? 120 : 100)))),
        half = size.w / 2 + 0.5;
      for (let i = 0; i < places; i++) {
        let want = (all * (i + 0.5)) / places;
        const part =
          cover.find(([x, y]) => {
            if (want <= y - x) return true;
            want -= y - x;
            return false;
          }) ?? cover[0];
        if (!part) break;
        const [x0, x1] = part,
          mid_ = x0 + want;
        for (const edge of b ? ([0, 1] as const) : ([0] as const))
          for (let d = 0; d < Math.min(28, all / places / 2); d += 0.5) {
            // side by side, each over its own half; one behind the other where that is too narrow
            let done = false;
            for (const s of d ? [mid_ + d, mid_ - d] : [mid_]) {
              if (s < x0 + 1 || s > x1 - 1) continue;
              const w = row(s).w,
                y = b
                  ? w / 2 >= half * 2 - 0.4
                    ? Math.max(half, w / 4)
                    : w / 2
                  : Math.max(half, Math.min(w / 2, w - half + 0.35));
              if ((done = over('pids', s, edge ? w - y : y, up, edge, size, 0.15))) break;
            }
            if (done) break;
          }
      }
      if (deep?.look.clock)
        for (const k of [0.36, 0.64])
          for (let d = 0; d < 20; d += 0.5) {
            const s = len * k + d,
              w = row(s).w;
            if (over('clock', s, w / 2, 2.85, 0, CLOCK, 0.6)) break;
          }
    }
    out.push({
      ...plan,
      roof,
      mapped,
      columns,
      boards,
      abreast,
      benches,
      bins,
      vending,
      lamps,
      fire,
      posters,
      wells: down.map((x) => ({ s: along(x.c), x })),
      lift,
      floor,
      hang,
      low: deep,
      marks: {
        flights: deep?.flights.map((q) => along(q.c)) ?? [],
        downs: deep?.downs.map((q) => along([q.c[0] - (q.u[0] * q.run) / 2, q.c[1] - (q.u[1] * q.run) / 2])) ?? [],
        lifts: deep?.lifts.map((q) => along(q.c)) ?? [],
        pillars: deep?.pillars.map((q) => along(q.c)) ?? [],
        gates: deep?.gates.map((q) => along(q.c)) ?? [],
      },
    });
  });
  return out;
}
/** How far in from the edge the things in the middle stand: halfway across an island, near the back of a side platform. */
export const back = (pl: { b: Face | null }, r: Row) =>
  pl.b ? r.w / 2 : Math.max(Math.min(1.35, r.w - 0.3), Math.min(r.w - 0.5, 3.4));
/** An upright box: `y` in from the edge, `x` along, half sizes across and along, from one height to another. */
export function box(
  b: Builder,
  r: Row,
  y: number,
  x: number,
  dy: number,
  dx: number,
  h0: number,
  h1: number,
  hex: string,
) {
  const q = (a: number, c: number, h: number) => spot(r, y + a * dy, x + c * dx, h);
  b.quad(q(-1, -1, h1), q(1, -1, h1), q(1, 1, h1), q(-1, 1, h1), hex);
  b.quad(q(-1, -1, h0), q(1, -1, h0), q(1, 1, h0), q(-1, 1, h0), hex);
  b.quad(q(-1, -1, h0), q(-1, 1, h0), q(-1, 1, h1), q(-1, -1, h1), hex);
  b.quad(q(1, 1, h0), q(1, -1, h0), q(1, -1, h1), q(1, 1, h1), hex);
  b.quad(q(1, -1, h0), q(-1, -1, h0), q(-1, -1, h1), q(1, -1, h1), hex);
  b.quad(q(-1, 1, h0), q(1, 1, h0), q(1, 1, h1), q(-1, 1, h1), hex);
}
