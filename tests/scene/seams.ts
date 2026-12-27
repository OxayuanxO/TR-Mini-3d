// Seen from one track, the other side of a tunnel must look like this side, and nothing may flicker: what two tracks draw where they meet must be lit alike
// (one count of metres for both), walls must go on from track to track without a step, and no two faces that look different may lie on each other.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Builder } from '../../web/src/scene/builder.ts';
import { hall, lay, limit, section, type Shell } from '../../web/src/scene/tunnel.ts';
import { mx, my, unit, Zone, type P3 } from '../../web/src/scene/zone.ts';
import { net } from '../../pipeline/src/plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  dir = `${root}data/rail/stations/`,
  CELL = 3;
/** Metres of the tunnel by which what repeats (every 12 m) may be out of line across it, and by which the light may differ on faces that lie on each other; a step in a wall in metres; the area in m² of such faces over the whole network. */
const ABREAST = 1.5,
  LIGHT = 0.6,
  STEP = 0.06,
  AREA = 60;
const seen = new Set<string>(),
  steps: string[] = [],
  out: string[] = [],
  ways = new Map<string, number>();
let joints = 0,
  pairs = 0,
  area = 0,
  faces = 0;
for (const f of readdirSync(dir)) {
  const z = new Zone(JSON.parse(readFileSync(dir + f, 'utf8'))),
    name = net.stations.get(z.code)!.n,
    u = unit(z.f.base[1]),
    x0 = mx(z.f.base[0]),
    y0 = my(z.f.base[1]),
    local = (p: P3): P3 => [(p[0] - x0) / u, -(p[1] - y0) / u, p[2]],
    o = { local } as never,
    under = [...z.edges].filter(([id, l]) => z.f.edges[id].w && l.len >= 0.5);
  if (!under.length) continue;
  const at = new Map(under.map(([id, l]) => [id, { w: z.f.edges[id].w!, l, s: section(z, id, l, o) }]));

  // walls from one track to the next
  const ends = [...at].flatMap(([id, { w, l, s }]) =>
    (
      [
        [0, 1],
        [l.len, -1],
      ] as const
    ).flatMap(([x, way]) =>
      ([1, -1] as const).flatMap((sd) => {
        const q = limit(sd === 1 ? w.l : w.r, x, x === 0);
        if (q.k !== 1) return [];
        const m = s.frame(x),
          g = s.beside(m, sd);
        return [
          {
            id,
            k: w.k,
            p: m.p,
            way: [m.n[1] * way, -m.n[0] * way],
            sd: sd * way,
            wall: [g.p[0] + g.n[0] * sd * q.d, g.p[1] + g.n[1] * sd * q.d],
          },
        ];
      }),
    ),
  );
  ends.forEach((a, i) =>
    ends.slice(i + 1).forEach((b) => {
      if (
        a.id === b.id ||
        a.sd === b.sd ||
        a.k !== b.k ||
        Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > 0.05 ||
        a.way[0] * b.way[0] + a.way[1] * b.way[1] > -0.8
      )
        return;
      const key = [a.id, b.id, a.sd].sort().join();
      if (seen.has(key)) return;
      seen.add(key);
      joints++;
      const d = Math.hypot(a.wall[0] - b.wall[0], a.wall[1] - b.wall[1]);
      if (d > STEP) steps.push(`${name} ${a.id}/${b.id} ${d.toFixed(2)} m`);
    }),
  );

  // lamps, joints and pillars abreast on tracks that share a space
  const spots = [...at].flatMap(([id, { w, l, s }]) =>
      Array.from({ length: Math.max(1, Math.floor(l.len / 4)) }, (_, i) => {
        const x = Math.min(l.len, i * 4 + 2),
          m = s.frame(x);
        return { id, w, x, p: m.p, n: m.n, c: m.c + s.zero };
      }),
    ),
    near = new Map<string, typeof spots>();
  for (const q of spots) {
    const k = `${Math.floor(q.p[0] / 16)},${Math.floor(q.p[1] / 16)}`;
    (near.get(k) ?? near.set(k, []).get(k)!).push(q);
  }
  for (const a of spots) {
    const k = `p${a.id},${a.x.toFixed(1)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const sd of [1, -1]) {
      const q = limit(sd === 1 ? a.w.l : a.w.r, a.x, true);
      if (q.k !== 0 && q.k !== 3) continue;
      let best: (typeof spots)[number] | null = null,
        by = 1e9,
        ahead = 0;
      const X = Math.floor(a.p[0] / 16),
        Y = Math.floor(a.p[1] / 16);
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (const b of near.get(`${X + i},${Y + j}`) ?? []) {
            const dx = b.p[0] - a.p[0],
              dy = b.p[1] - a.p[1],
              y = (dx * a.n[0] + dy * a.n[1]) * sd,
              along = dx * a.n[1] - dy * a.n[0];
            if (b.id !== a.id && Math.abs(along) < 2.05 && y > 0.3 && Math.abs(y - q.d * 2) < 0.6 && y < by) {
              best = b;
              by = y;
              ahead = along;
            }
          }
      if (!best) continue;
      pairs++;
      const far = Math.min(Math.abs(best.c - a.c - ahead), Math.abs(best.c - a.c + ahead));
      if (far > ABREAST) {
        ways.set(name, (ways.get(name) ?? 0) + 4);
        if (out.length < 8) out.push(`${name} ${a.id}/${best.id} ${far.toFixed(1)} m`);
      }
    }
  }

  // faces on each other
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
  for (const [id, l] of under)
    if (!seen.has(`e${id}`)) {
      seen.add(`e${id}`);
      lay(z, id, l, o, sh);
    }
  z.f.platforms.forEach((p, i) => {
    if (p.b) hall(z, i, o, sh);
  });
  interface Face {
    p: number[];
    n: number[];
    c: number[];
    hue: number[];
    a: number;
  }
  const T: Face[] = [],
    grid = new Map<string, Face[]>();
  for (const b of [sh.walls, sh.lid, sh.hall, sh.ceil, sh.ramp, sh.gate])
    for (let i = 0; i < b.m; i += 3) {
      const v = [0, 1, 2].map((j) => b.idx[i + j]),
        p = b.corners(i),
        a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]],
        c = [p[6] - p[0], p[7] - p[1], p[8] - p[2]],
        n = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]],
        A = Math.hypot(...n);
      faces++;
      if (A < 0.05) continue;
      const t: Face = {
          p,
          n: n.map((x) => x / A),
          c: v.map((j) => b.uv[j * 2 + 1]),
          hue: [0, 1, 2].map((j) => b.col[v[0] * 4 + j] / 65535),
          a: A / 2,
        },
        X0 = Math.floor(Math.min(p[0], p[3], p[6]) / CELL),
        X1 = Math.floor(Math.max(p[0], p[3], p[6]) / CELL),
        Y0 = Math.floor(Math.min(p[1], p[4], p[7]) / CELL),
        Y1 = Math.floor(Math.max(p[1], p[4], p[7]) / CELL);
      T.push(t);
      if ((X1 - X0) * (Y1 - Y0) > 900) continue;
      for (let x = X0; x <= X1; x++)
        for (let y = Y0; y <= Y1; y++) {
          const k = `${x},${y}`;
          (grid.get(k) ?? grid.set(k, []).get(k)!).push(t);
        }
    }
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    from = (t: Face, i: number, p: number[]) => [p[0] - t.p[i], p[1] - t.p[i + 1], p[2] - t.p[i + 2]];
  /** How far `p` lies along the two sides of a face from its first corner, or null outside it. */
  const inside = (t: Face, p: number[]): [number, number] | null => {
    const a = from(t, 0, t.p.slice(3, 6)),
      b = from(t, 0, t.p.slice(6, 9)),
      w = from(t, 0, p),
      aa = dot(a, a),
      ab = dot(a, b),
      bb = dot(b, b),
      d = aa * bb - ab * ab,
      v = (bb * dot(w, a) - ab * dot(w, b)) / d,
      q = (aa * dot(w, b) - ab * dot(w, a)) / d;
    return v > 1e-4 && q > 1e-4 && v + q < 1 - 1e-4 ? [v, q] : null;
  };
  const SPOTS = [
    [1 / 3, 1 / 3],
    [0.06, 0.06],
    [0.88, 0.06],
    [0.06, 0.88],
    [0.47, 0.47],
    [0.06, 0.47],
    [0.47, 0.06],
  ];
  for (const t of T)
    for (const [a, b] of SPOTS) {
      const p = [0, 1, 2].map((k) => t.p[k] * (1 - a - b) + t.p[3 + k] * a + t.p[6 + k] * b),
        lit = t.c[0] * (1 - a - b) + t.c[1] * a + t.c[2] * b;
      for (const q of grid.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? []) {
        if (q === t || dot(q.n, t.n) < 0.995 || Math.abs(dot(from(q, 0, p), q.n)) > 0.004) continue;
        const i = inside(q, p);
        if (!i) continue;
        const far = Math.abs(q.c[0] + (q.c[1] - q.c[0]) * i[0] + (q.c[2] - q.c[0]) * i[1] - lit) % 12,
          hue = q.hue.some((h, k) => Math.abs(h - t.hue[k]) > 0.02);
        if (hue || Math.min(far, 12 - far) > LIGHT) {
          area += t.a / SPOTS.length;
          break;
        }
      }
    }
}
assert.equal(
  steps.length,
  0,
  `steps in the walls of tunnels at ${steps.length} of ${joints} joints: ${steps.slice(0, 8).join('; ')}`,
);
const metres = [...ways.values()].reduce((a, b) => a + b, 0);
assert(
  metres < pairs * 4 * 0.003,
  `the two sides of a tunnel are out of line along ${metres} of ${pairs * 4} m: ${out.join('; ')}`,
);
assert(area < AREA, `${area.toFixed(0)} m² of faces that look different lie on each other and would flicker`);
console.log(
  `seams ok: walls go on without a step at ${joints} joints; lamps and joints abreast on ${((pairs * 4 - metres) / 1000).toFixed(1)} of ${((pairs * 4) / 1000).toFixed(1)} km of shared tunnel; ${area.toFixed(0)} m² of ${faces} faces could flicker`,
);
