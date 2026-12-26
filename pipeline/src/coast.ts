// The outline of Taiwan and its larger islands from OpenStreetMap, thinned to a few kilobytes: shown until the map tiles arrive, and when there is no network at all.
import { writeFileSync } from 'node:fs';
import { readOsm, type OsmWay } from './pbf-osm.ts';
const root = new URL('../../', import.meta.url).pathname,
  file = `${root}raw/taiwan.osm.pbf`,
  ways: OsmWay[] = [];
readOsm(file, {
  way: (w) => {
    if (w.tags.natural === 'coastline') ways.push(w);
  },
});
const need = new Set(ways.flatMap((w) => [...w.refs])),
  at = new Map<number, [number, number]>();
readOsm(file, {
  node: (n) => {
    if (need.has(n.id)) at.set(n.id, [n.lon, n.lat]);
  },
});
// coastline ways run with the land on their left and join end to end into rings
const next = new Map(ways.map((w) => [w.refs[0], w])),
  rings: [number, number][][] = [];
for (const w of ways) {
  if (!next.has(w.refs[0])) continue;
  const ids: number[] = [];
  let v: OsmWay | undefined = w;
  while (v) {
    next.delete(v.refs[0]);
    ids.push(...[...v.refs].slice(ids.length ? 1 : 0));
    v = next.get(ids.at(-1)!);
  }
  const p = ids.flatMap((i) => {
    const x = at.get(i);
    return x ? [x] : [];
  });
  if (ids[0] === ids.at(-1) && p.length > 3) rings.push(p);
}
const area = (p: [number, number][]) =>
  Math.abs(
    p.reduce((n, a, i) => {
      const b = p[(i + 1) % p.length];
      return n + a[0] * b[1] - b[0] * a[1];
    }, 0) / 2,
  );
/** Douglas-Peucker, in degrees. */
const thin = (p: [number, number][], tol: number): [number, number][] => {
  const keep = new Uint8Array(p.length),
    stack = [[0, p.length - 1]];
  keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!,
      [x, y] = p[a],
      dx = p[b][0] - x,
      dy = p[b][1] - y,
      l = Math.hypot(dx, dy);
    let far = 0,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = l < 1e-9 ? Math.hypot(p[i][0] - x, p[i][1] - y) : Math.abs((p[i][0] - x) * dy - (p[i][1] - y) * dx) / l;
      if (d > far) {
        far = d;
        k = i;
      }
    }
    if (far > tol) {
      keep[k] = 1;
      stack.push([a, k], [k, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
};
const land = rings
  .filter((p) => area(p) > 0.0008)
  .sort((a, b) => area(b) - area(a))
  .map((p) => {
    const half = p.length >> 1,
      q = [...thin(p.slice(0, half + 1), 0.004), ...thin(p.slice(half), 0.004).slice(1)];
    return q.map(([x, y]): [number, number] => [+x.toFixed(3), +y.toFixed(3)]);
  });
if (!land.length || area(land[0]) < 2.8)
  throw new Error(`Taiwan is not one ring: ${land.length} rings, the largest ${land[0] && area(land[0])}`);
writeFileSync(`${root}data/coast.json`, `${JSON.stringify(land)}\n`);
console.log(
  `coast: ${land.length} islands, ${land.reduce((n, p) => n + p.length, 0)} points, ${JSON.stringify(land).length} bytes`,
);
