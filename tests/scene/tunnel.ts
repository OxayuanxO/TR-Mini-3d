// Nothing the page builds below the ground may stand in the way of a train: every wall, pillar, beam and platform of every tunnel is made as the page
// makes it, and lines are drawn through it where a train's body passes. Crossovers that are drawn must hang together at both ends.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Builder } from '../../web/src/scene/builder.ts';
import { hall, lay, type Shell } from '../../web/src/scene/tunnel.ts';
import { at, mx, my, unit, Zone, type P3 } from '../../web/src/scene/zone.ts';
import { net } from '../../pipeline/src/plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  dir = `${root}data/rail/stations/`,
  CELL = 12,
  STEP = 2;
/** Where a train's body is: metres to each side of the middle, and above the rails' base. */
const BODY: [number, number][] = [
  [-1.35, 1.6],
  [0, 0.6],
  [0, 2.2],
  [0, 3.7],
  [1.35, 1.6],
];
let faces = 0,
  metres = 0,
  halls = 0;
const done = new Set<number>(),
  blocked = new Map<string, number>(),
  where: string[] = [],
  joined = new Map<string, number>();
for (const f of readdirSync(dir)) {
  const z = new Zone(JSON.parse(readFileSync(dir + f, 'utf8'))),
    name = net.stations.get(z.code)!.n,
    u = unit(z.f.base[1]),
    x0 = mx(z.f.base[0]),
    y0 = my(z.f.base[1]),
    local = (p: P3): P3 => [(p[0] - x0) / u, -(p[1] - y0) / u, p[2]],
    o = { local } as never,
    under = [...z.edges].filter(([id]) => z.f.edges[id].w);
  const open = [...z.edges].filter(
    ([id, l]) => z.f.edges[id].t === 't' && !z.f.edges[id].w && !z.guests.has(id) && l.len >= 0.5,
  );
  assert.ok(
    !open.length,
    `${name}: ${open.length} tracks below the ground without walls or a roof (${open
      .slice(0, 3)
      .map(([id]) => id)
      .join(', ')})`,
  );
  if (!under.length) continue;
  const sh: Shell = {
    walls: new Builder(),
    lid: new Builder(),
    lamps: new Builder(),
    hall: new Builder(),
    ceil: new Builder(),
    ramp: new Builder(),
    gate: new Builder(),
    street: new Builder(),
    hill: new Builder(),
  };
  for (const [id, l] of under) lay(z, id, l, o, sh);
  z.f.platforms.forEach((p, i) => {
    if (p.b) {
      hall(z, i, o, sh);
      halls++;
    }
  });
  // triangles by the squares of the ground they lie over
  const grid = new Map<string, number[][]>(),
    key = (x: number, y: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  for (const [part, b] of [
    ['牆', sh.walls],
    ['頂', sh.lid],
    ['燈', sh.lamps],
    ['月台', sh.hall],
    ['天花板', sh.ceil],
    ['引道', sh.ramp],
    ['洞口', sh.gate],
  ] as const)
    for (let i = 0; i < b.m; i += 3) {
      const t = b.corners(i);
      if (!t.every(Number.isFinite)) assert.fail(`${name}: broken numbers in a tunnel (${part})`);
      faces++;
      const xs = [t[0], t[3], t[6]],
        ys = [t[1], t[4], t[7]],
        X0 = Math.floor(Math.min(...xs) / CELL),
        X1 = Math.floor(Math.max(...xs) / CELL),
        Y0 = Math.floor(Math.min(...ys) / CELL),
        Y1 = Math.floor(Math.max(...ys) / CELL);
      if ((X1 - X0) * (Y1 - Y0) > 400) continue;
      for (let x = X0; x <= X1; x++)
        for (let y = Y0; y <= Y1; y++) {
          const k = `${x},${y}`;
          (grid.get(k) ?? grid.set(k, []).get(k)!).push(t);
        }
    }
  const pierces = (a: number[], b: number[], t: number[]) => {
    // Möller and Trumbore
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      e = [t[3] - t[0], t[4] - t[1], t[5] - t[2]],
      g = [t[6] - t[0], t[7] - t[1], t[8] - t[2]],
      h = [d[1] * g[2] - d[2] * g[1], d[2] * g[0] - d[0] * g[2], d[0] * g[1] - d[1] * g[0]],
      det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
    if (Math.abs(det) < 1e-9) return false;
    const s = [a[0] - t[0], a[1] - t[1], a[2] - t[2]],
      v = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    if (v < 0 || v > 1) return false;
    const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]],
      w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (w < 0 || v + w > 1) return false;
    const r = (g[0] * q[0] + g[1] * q[1] + g[2] * q[2]) / det;
    return r >= 0 && r <= 1;
  };
  for (const [id, l] of under) {
    if (l.len < 1 || z.f.edges[id].c === 'p') continue;
    if (!done.has(id)) {
      done.add(id);
      metres += l.len;
    }
    const n = Math.max(1, Math.ceil(l.len / STEP)),
      p = Array.from({ length: n + 1 }, (_, i) => local(at(l, (l.len * i) / n, [0, 0, 0])));
    const side = p.map((_, i) => {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(n, i + 1)],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
    });
    for (let i = 1; i <= n; i++) {
      const near = new Set([key(p[i - 1][0], p[i - 1][1]), key(p[i][0], p[i][1])]),
        v = (j: number, [y, h]: [number, number]) => [p[j][0] + side[j][0] * y, p[j][1] + side[j][1] * y, p[j][2] + h];
      for (const k of near)
        for (const t of grid.get(k) ?? [])
          if (BODY.some((q) => pierces(v(i - 1, q), v(i, q), t))) {
            const s = `${name} 軌道 ${id}`;
            if (!blocked.has(s) && where.length < 12)
              where.push(`${s}（${((l.len * i) / n).toFixed(0)}/${l.len.toFixed(0)} m）`);
            blocked.set(s, (blocked.get(s) ?? 0) + 1);
          }
    }
  }
  // crossovers put in by hand from published diagrams: a whole turnout at both ends
  for (const [id, e] of Object.entries(z.f.edges))
    if (e.inf && e.c === 'c' && e.t === 't') {
      const ends = z.f.switches.filter(
        (s) => s.legs.length >= 2 && [s.stem, ...s.legs].some((q) => q >> 1 === +id),
      ).length;
      joined.set(id, Math.max(joined.get(id) ?? 0, ends));
    }
}
assert.equal(
  blocked.size,
  0,
  `something stands in the way of trains below the ground on ${blocked.size} tracks: ${where.join('; ')}`,
);
assert(joined.size >= 13, `only ${joined.size} crossovers below the ground from the diagrams`);
assert(
  [...joined.values()].every((n) => n === 2),
  `a crossover without a turnout at one end: ${[...joined].filter(([, n]) => n !== 2)}`,
);
console.log(
  `tunnel ok: ${faces} faces of tunnels and ${halls} underground platforms, nothing in the way of a train along ${(metres / 1000).toFixed(0)} km of track; ${joined.size} crossovers from diagrams with a turnout at both ends`,
);
