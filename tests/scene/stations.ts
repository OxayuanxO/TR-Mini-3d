// What stands around the railway: name boards and the rest of the platforms, turnouts, trees.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { faces, hasStaff } from '../../web/src/scene/platform.ts';
import { mx, my, unit, Zone, type P3 } from '../../web/src/scene/zone.ts';
import { says, Ways, type Say } from '../../web/src/scene/station/boards.ts';
import { back, COLUMN, on, plans, type Scene, inside } from '../../web/src/scene/station/layout.ts';
import { below, downHole, floorOf, PILLAR } from '../../web/src/scene/station/low.ts';
import { RUN } from '../../web/src/scene/station/wells.ts';
import { above, hit, LIFT } from '../../web/src/scene/station/stand.ts';
import { Mids } from '../../web/src/scene/track/mid.ts';
import { points } from '../../web/src/scene/track/rails.ts';
import { GAUGE } from '../../web/src/scene/track/turnout.ts';
import { patch, plant } from '../../web/src/scene/trees.ts';
import { net } from '../../pipeline/src/plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  load = (f: string) => JSON.parse(readFileSync(`${root}data/${f}`, 'utf8')),
  code = (n: string) => net.data.stations.find((s) => s.n === n)!.c,
  name = (c: string | null) => (c ? net.stations.get(c)!.n : '－');
const names = load('station-names.json').stations as Record<string, { ja: string; ko: string; at?: string[] }>,
  use = load('boards.json').stations as Record<string, Record<string, [0 | 1, string | null, string | null][]>>,
  scene = load('scene.json') as Record<string, Scene>,
  ways = new Ways(net.data as never);

// every station has its Japanese and Korean name and its district
for (const s of net.data.stations) {
  const n = names[s.c];
  assert(n?.ja && n.ko, `${s.n} has no Japanese or Korean name`);
  assert(n.at?.length === 2, `${s.n} has no district`);
}
// south is away from Keelung by the west, and on round the island; the boards are green that way and blue the other
for (const [a, b] of [
  ['臺北', '萬華'],
  ['臺南', '保安'],
  ['新左營', '左營'],
  ['八堵', '七堵'],
  ['花蓮', '吉安'],
  ['宜蘭', '二結'],
  ['枋寮', '加祿'],
]) {
  assert.equal(ways.south(code(a), code(b)), true, `${a} to ${b} is south`);
  assert.equal(ways.south(code(b), code(a)), false, `${b} to ${a} is north`);
}
assert.equal(ways.bound(code('臺南'), code('保安'), code('仁德')), true);
assert.equal(ways.bound(code('仁德'), code('保安'), code('臺南')), false);
assert(
  ways.main.has(code('保安')) &&
    ways.main.has(code('花蓮')) &&
    ways.main.has(code('大武')) &&
    !ways.main.has(code('望古')) &&
    !ways.main.has(code('源泉')),
);

const files = readdirSync(`${root}data/rail/stations`),
  local = (z: Zone) => {
    const u = unit(z.f.base[1]),
      x = mx(z.f.base[0]),
      y = my(z.f.base[1]);
    return (p: P3): P3 => [(p[0] - x) / u, -(p[1] - y) / u, p[2]];
  };
let boards = 0,
  sides = 0,
  columns = 0,
  turns = 0,
  spots = 0,
  widest = 0;
let hall = 0,
  full = 0,
  shown = 0,
  ways_ = 0;
const shut: string[] = [],
  dark: string[] = [],
  deeper: string[] = [];
const rub = new Set<string>(),
  odd: string[] = [],
  tight: string[] = [];
for (const f of files) {
  const z = new Zone(load(`rail/stations/${f}`)),
    at = local(z),
    edges = faces(z, at),
    rings = z.f.platforms.map((p) => p.p.map(([a, b]) => at([mx(a), my(b), 0]))),
    s = scene[z.code],
    place = ([a, b]: number[]): [number, number] => {
      const p = at([mx(a), my(b), 0]);
      return [p[0], p[1]];
    };
  // each edge has a board, or two when trains use it both ways; the stations it names are the ones next along the line
  for (const e of edges) {
    const u = use[z.code]?.[e.track],
      say: Say[] = u?.length
        ? u.map(([dir, prev, next]) => ({ dir, prev, next, south: ways.bound(prev, z.code, next) }))
        : says(z.f, e.track, ways);
    assert(say.length <= 2, `${name(z.code)} track ${e.track} has ${say.length} boards`);
    if (say.length) sides++;
    else odd.push(`${name(z.code)} ${e.track}`);
    for (const q of say) {
      assert(q.prev || q.next, 'a board without neighbours');
      assert(q.prev !== q.next, `${name(z.code)}: the same station on both sides`);
      for (const [a, b] of [
        [q.prev, z.code],
        [z.code, q.next],
      ])
        if (a && b) {
          const km = ways.km(a, b);
          assert(km !== null && km > 0 && km < 40, `${name(a)} and ${name(b)} are not next to each other`);
        }
    }
    if (say.length === 2) assert(say[0].dir !== say[1].dir, `${name(z.code)}: two boards for one direction`);
  }
  const sees = (track: number) => {
      const u = use[z.code]?.[track];
      return u?.length ? u.length : says(z.f, track, ways).length;
    },
    stands = above(z.f, s ?? null, place);
  for (const p of plans(
    z.f,
    edges,
    rings,
    hasStaff(z.code),
    s ? { roofs: s.roofs.map((r) => r.map(place)), shelter: s.shelter, lifts: s.lifts.map(place) } : null,
    stands,
    (a, b) => (ways.main.has(z.code) ? Math.max(1, sees(a.track), b ? sees(b.track) : 0) : 1),
    place,
  )) {
    // nothing stands inside anything else: not in a pillar of an underground hall, a stair, a lift, a leg of a footbridge or a mast, and not in each other
    const there = p.low ? below(p.low) : stands,
      all = `${name(z.code)} 月台${z.f.platforms[p.plat].ref ?? p.plat}`;
    if (p.kind === 'low') hall += there.length;
    p.floor.forEach((q, i) => {
      if (there.some((b) => hit(q.box, b))) tight.push(`${all} ${q.what} ${q.s.toFixed(0)}`);
      for (const o of p.floor.slice(0, i))
        if (hit(q.box, o.box)) tight.push(`${all} ${q.what} ${q.s.toFixed(0)} in ${o.what}`);
    });
    // what hangs overhead is over the platform, clear of what reaches the ceiling and of each other, and high enough to walk under; there is a way out of every platform below the ground or on a viaduct
    const solid = p.low
      ? [...p.low.pillars.map((q) => ({ ...q, ...PILLAR })), ...p.low.flights.map(floorOf)]
      : p.floor.filter((q) => q.what === 'column').map((q) => q.box);
    p.hang.forEach((q, i) => {
      assert(q.up >= 2.5 && q.s > 0 && q.s < p.len, `${all}: ${q.what} hangs ${q.up} m up`);
      if (solid.some((b) => hit(q.box, b)) || p.hang.slice(0, i).some((o) => hit(q.box, o.box)))
        tight.push(`${all} ${q.what} overhead ${q.s.toFixed(0)}`);
      if (q.what === 'pids') {
        shown++;
        const w = on(p, q.s).w;
        assert(q.y > 1 && q.y < w - 0.7, `${all}: a display over the track`);
      }
    });
    for (const x of p.low
      ? [
          ...p.low.flights.map((q) => ({ c: q.c, u: q.u, w: q.w, r: q.run })),
          ...p.low.lifts.map((q) => ({ c: q.c, u: q.u, w: LIFT * 2, r: LIFT * 2 })),
        ]
      : p.wells.map((q) => ({ c: q.x.c, u: q.x.u, w: q.x.w, r: RUN })))
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        if (
          !inside(
            rings[p.plat],
            x.c[0] + (x.u[0] * a * x.r - x.u[1] * b * x.w) / 2,
            x.c[1] + (x.u[1] * a * x.r + x.u[0] * b * x.w) / 2,
          )
        )
          tight.push(`${all}: a stair or lift reaches over the edge`);
    // the stairs further down, to the metro under 高雄: one on each platform, the hole in the floor well inside its edges, the lift beside it goes down as well
    for (const x of p.low?.downs ?? []) {
      deeper.push(all);
      assert(x.run > 8 && x.w > 2.5, `${all}: stairs down ${x.run} by ${x.w} m`);
      for (const q of downHole(x))
        if (!inside(rings[p.plat], q[0], q[1]))
          tight.push(`${all}: the hole for the stairs down reaches over the edge`);
      assert(
        p.low!.lifts.some((l) => l.down),
        `${all}: no lift to the metro`,
      );
    }
    const out = p.low ? p.low.flights.length + p.low.gates.length : p.wells.length;
    ways_ += out;
    if (p.kind !== 'ground' && !out) shut.push(all);
    if ((p.low || hasStaff(z.code)) && !p.hang.some((q) => q.what === 'pids')) dark.push(all);
    if (p.boards.length < Math.max(1, Math.min(5, Math.round(p.len / 75)))) full++;
    boards += p.boards.length;
    columns += p.columns.length;
    assert(p.boards.length > 0);
    const usual = p.rows.map((r) => r.w).sort((a, b) => a - b)[p.rows.length >> 1];
    for (const r of p.rows)
      assert(
        r.w > 0.5 && r.w <= Math.max(24, usual * 3) && r.p.every(Number.isFinite),
        `${name(z.code)}: a platform ${r.w} m wide`,
      );
    for (const x of [...p.boards, ...p.columns, ...p.benches, ...p.lamps])
      assert(x >= 0 && x <= p.len, `${name(z.code)}: something stands off the platform`);
    for (const x of p.boards) {
      const r = on(p, x),
        y = back(p, r);
      if (r.w > 2.6) assert(y >= 1.2 && r.w - y > 0.25, `${name(z.code)}: a board ${y.toFixed(1)} m from the edge`);
    }
    for (let i = 1; i < p.columns.length; i++) assert(p.columns[i] - p.columns[i - 1] > COLUMN * 0.6);
  }
  // turnouts: no broken numbers, a rail under every wheel, and room for the flanges behind it: 14 to 32 mm inside the running edge nothing may stand, on any way through, with the tongues lying as they do for it
  const m = new Mids(z, { local: at } as never);
  for (const t of z.turnouts) {
    const g = points(z, m, t),
      from = m.leg(t, 0, -t.reach).n,
      H = GAUGE / 2,
      where = `${name(z.code)}, turnout ${t.i}`;
    turns++;
    for (const r of [...g.rails, ...g.tongues.map((x) => x.rail)])
      for (const q of r.spots) {
        spots++;
        assert([...q.p, ...q.d, q.w].every(Number.isFinite) && q.w > 0, `${where}: broken numbers`);
      }
    t.legs.forEach((_, k) => {
      const n = Math.ceil((t.reach + g.end) / 0.1),
        way = Array.from({ length: n + 1 }, (_x, i) => m.leg(t, k, -t.reach + ((t.reach + g.end) * i) / n).p),
        carried = [new Uint8Array(n + 1), new Uint8Array(n + 1)];
      if (n < 3) return;
      const lines = [
        ...g.rails,
        ...g.tongues.map((x) => ({
          run: true,
          spots: x.rail.spots.map((q, i) => {
            const a = x.aside[i][k <= x.pair ? 0 : 1] * (q.d[0] * from[0] + q.d[1] * from[1] < 0 ? -1 : 1);
            return { ...q, p: [q.p[0] + q.d[0] * a, q.p[1] + q.d[1] * a, q.p[2]] as P3 };
          }),
        })),
      ];
      for (const { run, spots: line } of lines) {
        let near = 1;
        const nearest = (p: number[], all: boolean) => {
          let best = Infinity;
          for (let i = all ? 1 : Math.max(1, near - 6), to = all ? n : Math.min(n, near + 6), b = i; i <= to; i++) {
            const a = way[i - 1],
              c = way[i],
              x = c[0] - a[0],
              y = c[1] - a[1],
              u = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))),
              d = Math.hypot(p[0] - a[0] - x * u, p[1] - a[1] - y * u);
            if (d < best) {
              best = d;
              b = i;
              near = b;
            }
          }
          return best;
        };
        for (let i = 1; i < line.length; i++) {
          const A = line[i - 1],
            B = line[i],
            parts = Math.max(1, Math.ceil(Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]) / 0.1));
          for (let o = i === 1 ? 0 : 1; o <= parts; o++) {
            const mix = (a: number, b: number) => a + ((b - a) * o) / parts,
              p = [mix(A.p[0], B.p[0]), mix(A.p[1], B.p[1])];
            if (nearest(p, i === 1 && o === 0) > 0.8) continue;
            const a = way[near - 1],
              c = way[near],
              l = Math.hypot(c[0] - a[0], c[1] - a[1]),
              nx = -(c[1] - a[1]) / l,
              ny = (c[0] - a[0]) / l,
              u = ((p[0] - a[0]) * ny - (p[1] - a[1]) * nx) / l;
            if ((near === 1 && u < 0) || (near === n && u > 1)) continue;
            const y = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny,
              out = y + (mix(A.d[0], B.d[0]) * nx + mix(A.d[1], B.d[1]) * ny) * mix(A.w, B.w),
              lo = Math.min(y, out),
              hi = Math.max(y, out);
            for (const e of [1, -1]) {
              const x = e * (H - 0.023);
              if (hi >= x - 0.009 && lo <= x + 0.009) rub.add(`${where}, ${(near / 10 - t.reach).toFixed(1)} m`);
              if (run && Math.abs(y - e * H) < 0.015) carried[e > 0 ? 0 : 1][near] = 1;
            }
          }
        }
      }
      for (const c of carried) {
        let gap = 0;
        for (let i = 2; i < n - 1; i++) {
          gap = c[i] ? 0 : gap + 1;
          widest = Math.max(widest, gap / 10);
        }
      }
    });
  }
}
assert.deepEqual(deeper.sort(), ['高雄 月台1', '高雄 月台2'], 'stairs down to the metro');
assert(shown > 500 && dark.length <= 6, `${shown} displays; none at ${dark}`);
assert(shut.length <= 6, `no way out of ${shut}`);
assert(sides > 600 && boards > 1200);
assert(odd.length <= 4, `edges without a board: ${odd}`);
assert.deepEqual(tight, [], `things on platforms inside each other`);
console.log(
  `${shown} displays, ${ways_} stairs below the ground and on viaducts; no way out drawn: ${shut.join('、') || '-'}; no display: ${dark.join('、') || '-'}`,
);
assert(hall > 500, `${hall} pillars underground`);
assert(turns > 2500);
assert.equal(rub.size, 0, `rails in the way of the wheels: ${[...rub].slice(0, 5).join('; ')}`);
assert(widest < 2.6, `a turnout has no rail for ${widest} m`);

// what comes from the map stands at its station
for (const [c, s] of Object.entries(scene)) {
  if (!net.stations.has(c)) continue;
  const [lon, lat] = net.stations.get(c)!.p,
    far = ([a, b]: number[]) => Math.hypot((a - lon) * 101900, (b - lat) * 110800);
  for (const p of [
    ...s.roofs.flat(),
    ...s.bridges.flatMap((b) => b.p),
    ...s.stairs.flatMap((b) => b.p),
    ...s.lifts,
    ...s.benches,
    ...s.trees,
  ])
    assert(far(p) < 1500, `${name(c)}: something from the map ${far(p).toFixed(0)} m away`);
}

// trees: always the same ones, only in the wood, clear of tracks and houses
{
  const M = 1 / (40075016.686 * Math.cos((23.7 * Math.PI) / 180)),
    i = 5000,
    x = i * 120 * M,
    box = (a: number, b: number, c: number, d: number) =>
      patch([
        [
          [x + a * M, x + b * M],
          [x + c * M, x + b * M],
          [x + c * M, x + d * M],
          [x + a * M, x + d * M],
        ],
      ]),
    wood = box(0, 0, 90, 120),
    house = box(20, 20, 40, 40),
    rail = { a: [x, x + 60 * M] as [number, number], b: [x + 120 * M, x + 60 * M] as [number, number], w: 13 * M };
  const t = plant(i, i, [wood], [rail], [house]);
  assert.deepEqual(t, plant(i, i, [wood], [rail], [house]));
  assert(t.length / 4 > 50 && t.length / 4 < 110, `${t.length / 4} trees`);
  assert.equal(plant(i, i, [], [rail], []).length, 0);
  for (let k = 0; k < t.length; k += 4) {
    const a = (t[k] - x) / M,
      b = (t[k + 1] - x) / M;
    assert(
      a > 0 && a < 90 && b > 0 && b < 120 && Math.abs(b - 60) >= 13 && !(a > 20 && a < 40 && b > 20 && b < 40),
      `a tree at ${a.toFixed(0)}, ${b.toFixed(0)}`,
    );
  }
}
console.log(
  `scene ok: ${sides} platform edges with boards (without: ${odd.join('、') || 'none'}), ${boards} places for boards, ${columns} columns, ${turns} turnouts with ${spots} points of rail, none in the way of a flange, longest gap at a frog ${widest.toFixed(1)} m; ${hall} pillars in underground halls, nothing on a platform inside anything else; platforms with fewer boards than usual for want of room: ${full}`,
);
