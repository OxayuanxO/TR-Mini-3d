// What carries the tracks above the ground, made as the page makes it for every station: no parapet, railing, girder or pier stands where a train passes, there is
// a deck or a bank under the whole width of every track, and a parapet along every open edge of a bridge, without gaps at turnouts or where one track file ends. Nor do the hills and roofs over tunnels touch a train.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Builder } from '../../web/src/scene/builder.ts';
import { Decks } from '../../web/src/scene/track/deck.ts';
import { frame, outside } from '../../web/src/scene/track/hill.ts';
import { Mids, off, on, type Mid } from '../../web/src/scene/track/mid.ts';
import { lay } from '../../web/src/scene/tunnel.ts';
import { unpack } from '../../shared/pack.ts';
import { mx, my, Origin, Zone, type StationFile } from '../../web/src/scene/zone.ts';
import { net } from '../../pipeline/src/plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  dir = `${root}data/rail/stations/`,
  CELL = 6,
  STEP = 2;
type Tri = number[];
type V = [number, number, number];
/** Metres to each side of the middle and above the rails' base that stay free; a parapet stands at 2.35, a platform is made elsewhere. */
const BODY: [number, number][] = [
  [-1.75, 0.5],
  [-1.75, 0.8],
  [1.75, 0.5],
  [1.75, 0.8],
  [-1.2, 0.6],
  [0, 0.6],
  [1.2, 0.6],
  [-1.45, 2],
  [0, 2],
  [1.45, 2],
  [0, 3.8],
];
const pierces = (a: V, b: V, t: Tri) => {
  // Möller and Trumbore: how far along a to b a triangle is met, or -1
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    e = [t[3] - t[0], t[4] - t[1], t[5] - t[2]],
    g = [t[6] - t[0], t[7] - t[1], t[8] - t[2]],
    h = [d[1] * g[2] - d[2] * g[1], d[2] * g[0] - d[0] * g[2], d[0] * g[1] - d[1] * g[0]],
    det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
  if (Math.abs(det) < 1e-9) return -1;
  const s = [a[0] - t[0], a[1] - t[1], a[2] - t[2]],
    v = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
  if (v < -1e-6 || v > 1 + 1e-6) return -1;
  const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]],
    w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
  if (w < -1e-6 || v + w > 1 + 1e-6) return -1;
  const r = (g[0] * q[0] + g[1] * q[1] + g[2] * q[2]) / det;
  return r >= 0 && r <= 1 ? r : -1;
};
/** Ends of tracks where nothing goes on in any file: there a parapet may stand across. */
const joined = new Map<string, number>();
for (const [, e] of all())
  for (const q of [e.p[0], e.p[e.p.length - 1]])
    joined.set(`${q[0]},${q[1]}`, (joined.get(`${q[0]},${q[1]}`) ?? 0) + 1);
const bad = {
    way: new Map<string, string>(),
    floor: new Map<string, string>(),
    edge: new Map<string, string>(),
    hill: new Map<string, string>(),
  },
  seen = new Set<number>();
let metres = 0,
  faces = 0,
  hills = 0,
  looks = 0;
for (const f of readdirSync(dir).filter((x) => !process.env.ONLY || x.startsWith(process.env.ONLY))) {
  const z = new Zone(JSON.parse(readFileSync(dir + f, 'utf8'))),
    name = net.stations.get(z.code)!.n,
    o = new Origin(z.f.base[0], z.f.base[1]),
    m = new Mids(z, o),
    rings = z.f.platforms.map((p) => ({ ring: p.p.map(([lon, lat]) => o.local([mx(lon), my(lat), p.z])), z: p.z })),
    decks = new Decks(z, m, rings),
    b = new Builder();
  const high = [...z.edges].filter(([id, l]) => {
    const e = z.f.edges[id];
    if (e.t === 't' || l.len < 0.2) return false;
    for (let i = 2; i < l.p.length; i += 3) if (l.p[i] > 0.12) return true;
    return e.t === 'b';
  });
  const covered = [...z.edges.keys()].filter((id) => z.f.edges[id].w?.k === 'arch' || z.f.edges[id].w?.k === 'cover');
  if (!high.length && !covered.length) continue;
  for (const [id] of high) decks.lay(id, () => b);
  decks.stands(() => b);
  const tunnels = new Builder(),
    inner = new Builder();
  for (const id of covered) {
    outside(z, id, m, tunnels, inner);
    const none = new Builder();
    lay(
      z,
      id,
      z.edges.get(id)!,
      o,
      {
        walls: none,
        lid: none,
        lamps: none,
        hall: none,
        ceil: none,
        ramp: none,
        gate: tunnels,
        street: none,
        hill: none,
      },
      (i, s, d, k) => frame(z, m, on(m.of(i), s), i, d, k),
    );
  }
  const grid = new Map<string, Tri[]>(),
    cell = (v: number) => Math.floor(v / CELL);
  faces += b.m / 3;
  for (let i = 0; i < b.m; i += 3) {
    const t = b.corners(i);
    if (!t.every(Number.isFinite)) assert.fail(`${name}: broken numbers in a bridge`);
    for (let x = cell(Math.min(t[0], t[3], t[6])); x <= cell(Math.max(t[0], t[3], t[6])); x++)
      for (let y = cell(Math.min(t[1], t[4], t[7])); y <= cell(Math.max(t[1], t[4], t[7])); y++) {
        const k = `${x},${y}`;
        (grid.get(k) ?? grid.set(k, []).get(k)!).push(t);
      }
  }
  const near = (a: V, c: V) => {
    const s = new Set<Tri>();
    for (let x = cell(Math.min(a[0], c[0])); x <= cell(Math.max(a[0], c[0])); x++)
      for (let y = cell(Math.min(a[1], c[1])); y <= cell(Math.max(a[1], c[1])); y++)
        for (const t of grid.get(`${x},${y}`) ?? []) s.add(t);
    return s;
  };
  const meets = (a: V, c: V) => {
      for (const t of near(a, c)) if (pierces(a, c, t) >= 0) return true;
      return false;
    },
    note = (what: keyof typeof bad, id: number, q: Mid) => {
      const k = `${name} ${id}`;
      if (!bad[what].has(k))
        bad[what].set(k, `${name} ${id} ${q.s.toFixed(0)}/${z.edges.get(id)!.len.toFixed(0)} m @${place(o, q)}`);
    };
  // the hill and the headwall at the mouth of a tunnel, and what is built over tracks: clear of the trains in it and of those beside it
  if (covered.length) {
    const g = new Map<string, Tri[]>();
    for (const [mesh, deep] of [
      [tunnels, true],
      [inner, false],
    ] as const) {
      hills += mesh.m / 3;
      for (let i = 0; i < mesh.m; i += 3) {
        const t = mesh.corners(i);
        if (!t.every(Number.isFinite)) assert.fail(`${name}: broken numbers in a hill`);
        t.push(deep ? 1 : 0);
        for (let x = cell(Math.min(t[0], t[3], t[6])); x <= cell(Math.max(t[0], t[3], t[6])); x++)
          for (let y = cell(Math.min(t[1], t[4], t[7])); y <= cell(Math.max(t[1], t[4], t[7])); y++) {
            const k = `${x},${y}`;
            (g.get(k) ?? g.set(k, []).get(k)!).push(t);
          }
      }
    }
    for (const [id, l] of z.edges) {
      const n = Math.max(1, Math.ceil(l.len / STEP)),
        rail = m.of(id),
        deep = z.f.edges[id].t === 't';
      for (let i = 1; i <= n; i++) {
        const a = on(rail, (l.len * (i - 1)) / n),
          c = on(rail, (l.len * i) / n),
          near_ = g.get(`${cell(c.p[0])},${cell(c.p[1])}`);
        if (near_)
          for (const [y, u] of [...BODY, [0, 5.4] as [number, number]])
            if (near_.some((t) => (!deep || t[9]) && pierces(off(a, y, u), off(c, y, u), t) >= 0)) {
              if (!deep && m.beside(c, 3, id).some((x) => z.f.edges[x.id].t === 't')) break;
              /* drawn as open, but between the tracks of a tunnel: it goes into the dark with them */ note(
                'hill',
                id,
                c,
              );
              break;
            }
      }
    }
  }
  for (const [id, l] of high) {
    if (seen.has(id) || z.guests.has(id)) continue;
    seen.add(id);
    metres += l.len;
    const e = z.f.edges[id],
      n = Math.max(1, Math.ceil(l.len / STEP)),
      rail = m.of(id),
      at = Array.from({ length: n + 1 }, (_, i) => on(rail, (l.len * i) / n));
    for (let i = 0; i <= n; i++) {
      const q = at[i],
        h = q.p[2];
      if (i && !(i === 1 && loose(e.p[0])) && !(i === n && loose(e.p[e.p.length - 1])))
        for (const [y, u] of BODY)
          if (meets(off(at[i - 1], y, u), off(q, y, u))) {
            note('way', id, q);
            break;
          }
      looks++;
      if (h > 0.4 && i && i < n)
        for (const y of [-1.55, -0.8, 0, 0.8, 1.55])
          if (!meets(off(q, y, 0.35), off(q, y, -0.75))) {
            note('floor', id, q);
            break;
          }
      if (e.t !== 'b' || e.g === 's' || !i || i === n) continue;
      const beside = m.beside(q, 16, id).filter((x) => Math.abs(x.z - h) < 0.7);
      for (const k of [1, -1]) {
        if (beside.some((x) => x.y * k > -0.3)) continue;
        if (rings.some((r) => Math.abs(r.z - h) < 1.5 && [1.9, 2.4, 3].some((d) => within(r.ring, off(q, d * k)))))
          continue;
        if (
          ![0, -0.6, 0.6].some((d) => {
            const v = on(rail, Math.min(l.len, Math.max(0, q.s + d)));
            return meets(off(v, 0, 0.6), off(v, 3.2 * k, 0.6));
          })
        )
          note('edge', id, q);
      }
    }
  }
}
function loose(q: ArrayLike<number>) {
  return joined.get(`${q[0]},${q[1]}`) === 1;
}
function all() {
  const m = new Map<string, StationFile['edges'][string]>();
  for (const f of readdirSync(dir))
    for (const [id, e] of Object.entries((unpack(JSON.parse(readFileSync(dir + f, 'utf8'))) as StationFile).edges))
      m.set(id, e);
  return m;
}
function within(ring: number[][], p: V) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i],
      [bx, by] = ring[j];
    if (ay > p[1] !== by > p[1] && p[0] < ((bx - ax) * (p[1] - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
function place(o: Origin, q: Mid) {
  const x = o.x + q.p[0] * o.u,
    y = o.y - q.p[1] * o.u;
  return `${(x * 360 - 180).toFixed(5)},${((Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90).toFixed(5)}`;
}
const list = (x: Map<string, string>) => [...x.values()].slice(0, +(process.env.SHOW ?? 10)).join('; ');
console.log(
  `decks: ${(metres / 1000).toFixed(0)} km of track above the ground, ${faces} faces, ${looks} places; in the way of trains: ${bad.way.size}, no deck under a track: ${bad.floor.size}, open edge without a parapet: ${bad.edge.size}; ${hills} faces of hills and roofs over tunnels, in the way of trains: ${bad.hill.size}`,
);
assert.equal(bad.way.size, 0, `something stands in the way of trains on ${bad.way.size} tracks: ${list(bad.way)}`);
assert.equal(bad.floor.size, 0, `no deck under ${bad.floor.size} tracks: ${list(bad.floor)}`);
assert.equal(bad.edge.size, 0, `no parapet along ${bad.edge.size} tracks: ${list(bad.edge)}`);
assert.equal(
  bad.hill.size,
  0,
  `the hill over a tunnel stands in the way on ${bad.hill.size} tracks: ${list(bad.hill)}`,
);
assert(hills > 5000, 'no hills over the tunnels');
