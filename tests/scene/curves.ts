// Curves: tracks bend without corners, no tighter than a railway is laid, and the outer rail is raised where it should be and nowhere else.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cantAt, lean, lift, roll, tip } from '../../shared/cant.ts';
import { pack, unpack } from '../../shared/pack.ts';
import { Zone, at, leanAt, type P3, type StationFile } from '../../web/src/scene/zone.ts';
import { net } from '../../pipeline/src/plan.ts';

const dir = new URL('../../data/rail/stations/', import.meta.url).pathname,
  deg = 180 / Math.PI,
  name = (c: string) => net.stations.get(c)?.n ?? c;
const flat = ([lon, lat]: readonly number[]): [number, number] => [
    (lon - 121) * Math.cos((lat * Math.PI) / 180) * 111320,
    (lat - 23.7) * 110800,
  ],
  turn = (a: number[], b: number[], c: number[]) =>
    Math.atan2(
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
      (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
    );
{
  // points survive being written and read, and a place shared by two tracks stays one place
  const p: P3[] = [
      [121.51234567, 25.04712345, 0],
      [121.51239999, 25.0472, 0.35],
      [121.6, 25.1, -12.5],
    ],
    q = unpack({ edges: { a: { p: pack(p) as unknown }, b: { p: pack([...p].reverse()) as unknown } } }),
    a = q.edges.a.p as P3[],
    b = q.edges.b.p as P3[];
  assert.deepEqual(a, p);
  assert.deepEqual(a[2], b[0]);
  assert.deepEqual(a[0], b[2]);
}
{
  // the wheels stand on the rails: the car leans about the same line as the rails are raised
  for (const c of [-0.105, -0.03, 0, 0.05, 0.105])
    for (const y of [-0.565, 0.565]) assert(Math.abs(tip(c, y) - (lift(c) + Math.sin(roll(c)) * y)) < 1e-9);
  assert(lean(0.09) < 0 && lean(-0.09) > 0 && Math.abs(lean(0.09)) < 0.45);
  assert.equal(cantAt([0, 0, 100, 50, 200, 50, 300, 0], 5), 0.025);
  assert.equal(cantAt(undefined, 5), 0);
}
const corners: string[] = [],
  tight: string[] = [],
  bad: string[] = [],
  seen = new Set<string>();
let points = 0,
  most = 0,
  raised = 0,
  km = 0,
  high = 0,
  jumps = 0,
  ways = 0;
for (const f of readdirSync(dir)) {
  const z = new Zone(JSON.parse(readFileSync(dir + f, 'utf8')) as StationFile);
  const level = new Map<number, [number, number][]>(),
    add = (e: number, a: number, b: number) => (level.get(e) ?? level.set(e, []).get(e)!).push([a, b]);
  for (const t of z.f.tracks)
    for (const [i] of t.plats) {
      const h = z.f.platforms[i].len / 2 - 2;
      add(t.e, t.x - h, t.x + h);
    }
  for (const [id, e] of Object.entries(z.f.edges)) for (const [, x] of e.x ?? []) add(+id, x - 3, x + 3);
  for (const [id, e] of Object.entries(z.f.edges)) {
    const l = z.edges.get(+id)!;
    if (e.i)
      for (const [a, b] of level.get(+id) ?? [])
        for (let s = Math.max(0, a); s <= Math.min(l.len, b); s += 5)
          if (Math.abs(cantAt(e.i, s)) > 0.006) {
            bad.push(
              `${name(z.code)} ${id}: ${Math.round(cantAt(e.i, s) * 1000)} mm beside a platform or on a crossing`,
            );
            break;
          }
    if (seen.has(id)) continue;
    seen.add(id);
    const p = e.p.map(flat),
      run = 'msc'.includes(e.c);
    km += l.len / 1000;
    points += p.length;
    for (let i = 1; i < p.length - 1; i++) {
      const k = Math.abs(turn(p[i - 1], p[i], p[i + 1])) * deg;
      most = Math.max(most, run ? k : 0);
      if (k > (run ? 4 : 8)) corners.push(`${name(z.code)} ${id} ${e.c} ${k.toFixed(1)}°`);
    }
    if (run && l.len > 30) {
      const on = (s: number) =>
        flat(
          ((q) => [q[0] * 360 - 180, (Math.atan(Math.exp((0.5 - q[1]) * 2 * Math.PI)) * 360) / Math.PI - 90])(
            at(l, s, [0, 0, 0]),
          ),
        );
      for (let s = 10; s <= l.len - 10; s += 5) {
        const k = Math.abs(turn(on(s - 10), on(s), on(s + 10)));
        if (10 / k < 75) {
          tight.push(`${name(z.code)} ${id} ${e.c} ${Math.round(10 / k)} m`);
          break;
        }
      }
    }
    if (!e.i) continue;
    raised++;
    if (e.c !== 'm' || e.i.length % 2 || Math.abs(e.i[1]) > 1 || Math.abs(e.i.at(-1)!) > 1)
      bad.push(`${name(z.code)} ${id}: not level at its ends`);
    for (let i = 0; i < e.i.length; i += 2) {
      high = Math.max(high, Math.abs(e.i[i + 1]));
      if (i && (e.i[i] <= e.i[i - 2] || Math.abs(e.i[i + 1] - e.i[i - 1]) > 1 + (e.i[i] - e.i[i - 2]) * 0.2))
        bad.push(`${name(z.code)} ${id}: rises too fast`); // 1 in 500 at most, and rounding
      const s = e.i[i] / 10;
      if (Math.abs(e.i[i + 1]) > 40 && s > 40 && s < l.len - 40) {
        const a = flat(e.p[0]),
          q = [s - 30, s, s + 30].map((x) => {
            const v = at(l, x, [0, 0, 0]);
            return [v[0], -v[1]];
          }),
          k = turn(q[0], q[1], q[2]);
        void a;
        if (Math.sign(k) === Math.sign(e.i[i + 1]))
          bad.push(`${name(z.code)} ${id}: the inner rail is higher at ${s} m`);
      }
    }
  }
  // along the ways trains take, from track to track and through switches
  for (const [nb, tab] of Object.entries(z.f.out))
    for (const k of Object.keys(tab)) {
      const h = z.half('out', nb, +k);
      if (!h) continue;
      ways++;
      let was = leanAt(h, 0);
      for (let s = 5; s < h.len; s += 5) {
        const c = leanAt(h, s);
        if (Math.abs(c - was) > 0.0125 + 1e-6) {
          jumps++;
          if (jumps < 6)
            bad.push(
              `${name(z.code)}→${nb} ${k}: jumps ${Math.round(was * 1000)}→${Math.round(c * 1000)} mm at ${s} m`,
            );
        }
        was = c;
      }
    }
}
console.log(
  `curves: ${seen.size} tracks, ${km.toFixed(0)} km, ${points} points; sharpest corner on running lines and sidings ${most.toFixed(1)}°, over the limit: ${corners.length} ${corners.slice(0, 8).join('；')}; bends under 75 m: ${tight.length} ${tight.slice(0, 8).join('；')}; outer rail raised on ${raised} tracks, ${high} mm at most, wrong: ${bad.length} ${bad.slice(0, 8).join('；')}; ways ${ways}, jumps ${jumps}`,
);
assert.equal(corners.length, 0);
assert(tight.length <= 6, 'tracks bend too sharply');
assert.equal(bad.length, 0);
assert.equal(jumps, 0);
assert(raised > 1000 && high <= 105 && points < 260000);
