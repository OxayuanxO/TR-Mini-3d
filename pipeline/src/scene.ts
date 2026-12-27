// What stands around the platforms according to OpenStreetMap: roofs, footbridges over the tracks with their stairs and lifts, benches and trees.
// Reads raw/taiwan.osm.pbf and the finished rail data; writes data/scene.json. Everything not found there is laid out by the page and marked as an estimate.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readOsm, type Tags } from './pbf-osm.ts';

type P = [number, number];
const dir = new URL('../../data/rail/stations/', import.meta.url).pathname,
  pbf = new URL('../../raw/taiwan.osm.pbf', import.meta.url).pathname;
interface Place {
  code: string;
  plats: { p: P[]; z: number }[];
  box: number[];
}
const places: Place[] = readdirSync(dir)
  .map((f) => {
    const z = JSON.parse(readFileSync(dir + f, 'utf8'));
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of z.platforms)
      for (const [x, y] of p.p) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    return {
      code: z.code,
      plats: z.platforms.map((p: Place['plats'][0]) => ({ p: p.p, z: p.z })),
      box: [b[0] - 0.0009, b[1] - 0.0008, b[2] + 0.0009, b[3] + 0.0008],
    };
  })
  .filter((x) => x.plats.length);
const grid = new Map<string, Place[]>();
for (const s of places)
  for (let i = Math.floor(s.box[0] * 50); i <= Math.floor(s.box[2] * 50); i++)
    for (let j = Math.floor(s.box[1] * 50); j <= Math.floor(s.box[3] * 50); j++)
      (grid.get(`${i},${j}`) ?? grid.set(`${i},${j}`, []).get(`${i},${j}`)!).push(s);
const at = (x: number, y: number) =>
  (grid.get(`${Math.floor(x * 50)},${Math.floor(y * 50)}`) ?? []).filter(
    ({ box: b }) => x > b[0] && x < b[2] && y > b[1] && y < b[3],
  );
const inside = (ring: P[], [x, y]: P) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i],
      [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
/** Metres from a point to a line or the edge of a shape; 0 inside it. */
const gap = (q: P, ring: P[]) => {
  if (inside(ring, q)) return 0;
  let d = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]],
      ux = (b[0] - a[0]) * 101500,
      uy = (b[1] - a[1]) * 110800,
      vx = (q[0] - a[0]) * 101500,
      vy = (q[1] - a[1]) * 110800,
      t = Math.max(0, Math.min(1, (vx * ux + vy * uy) / (ux * ux + uy * uy || 1)));
    d = Math.min(d, Math.hypot(vx - ux * t, vy - uy * t));
  }
  return d;
};

const nodes = new Map<number, P>(),
  out: Record<
    string,
    {
      roofs: P[][];
      bridges: { p: P[]; w: number; roof: 0 | 1 }[];
      stairs: { p: P[]; w: number; roof: 0 | 1 }[];
      lifts: P[];
      benches: P[];
      trees: P[];
      /** Platforms said to have a shelter. */ shelter: number[];
    }
  > = {};
const of = (code: string) =>
    (out[code] ??= { roofs: [], bridges: [], stairs: [], lifts: [], benches: [], trees: [], shelter: [] }),
  r7 = ([x, y]: P): P => [+x.toFixed(6), +y.toFixed(6)];
readOsm(pbf, {
  node: (n) => {
    const near = at(n.lon, n.lat);
    if (!near.length) return;
    const p: P = [n.lon, n.lat];
    nodes.set(n.id, p);
    const t = n.tags;
    if (!t) return;
    for (const s of near) {
      const d = Math.min(...s.plats.map((x) => gap(p, x.p)));
      if (t.highway === 'elevator' && d < 25) of(s.code).lifts.push(r7(p));
      if (t.amenity === 'bench' && d < 0.5) of(s.code).benches.push(r7(p));
      if (t.natural === 'tree' && d < 60) of(s.code).trees.push(r7(p));
    }
  },
});
const foot = new Set(['footway', 'path', 'pedestrian', 'corridor', 'steps', 'cycleway']),
  walks: { t: Tags; refs: number[] }[] = [];
readOsm(pbf, {
  way: (w) => {
    const t = w.tags,
      first = w.refs.find((r) => nodes.has(r));
    if (first === undefined) return;
    const pts = w.refs.map((r) => nodes.get(r)).filter((p) => p !== undefined);
    if (t.building === 'roof' || t.building === 'train_station' || t.man_made === 'canopy') {
      if (pts.length < 4 || pts.length < w.refs.length) return;
      for (const s of at(...pts[0])) {
        const c: P = [pts.reduce((v, p) => v + p[0], 0) / pts.length, pts.reduce((v, p) => v + p[1], 0) / pts.length];
        if (s.plats.some((x) => x.p.some((q) => inside(pts, q)) || inside(x.p, c) || pts.some((q) => inside(x.p, q))))
          of(s.code).roofs.push(pts.map(r7));
      }
    }
    if ((t.railway === 'platform' || t.public_transport === 'platform') && (t.shelter === 'yes' || t.covered === 'yes'))
      for (const s of at(...pts[0]))
        s.plats.forEach((x, i) => {
          if (pts.filter((q) => gap(q, x.p) < 4).length > pts.length / 2 && !of(s.code).shelter.includes(i))
            of(s.code).shelter.push(i);
        });
    if (foot.has(t.highway ?? '')) walks.push({ t, refs: w.refs });
  },
});
const high = (t: Tags) =>
    t.highway !== 'steps' &&
    t.bridge !== undefined &&
    t.bridge !== 'no' &&
    !(+(t.layer ?? 1) < 1) &&
    t.location !== 'underground',
  up = new Set(walks.filter((w) => high(w.t)).flatMap((w) => w.refs)),
  W = (t: Tags) => Math.min(6, Math.max(1.8, +(t.width ?? 3) || 3)),
  roof = (t: Tags): 0 | 1 =>
    t.covered === 'yes' || t.bridge === 'covered' || t.highway === 'corridor' || t.indoor === 'yes' ? 1 : 0;
for (const w of walks) {
  const pts = w.refs.map((r) => nodes.get(r)).filter((p) => p !== undefined);
  if (pts.length < 2) continue;
  for (const s of at(...pts[0])) {
    const low = s.plats.filter((p) => Math.abs(p.z) < 2);
    if (!low.length) continue;
    const d = Math.min(...low.flatMap((p) => pts.map((q) => gap(q, p.p))));
    if (d > 12) continue;
    if (high(w.t)) of(s.code).bridges.push({ p: pts.map(r7), w: W(w.t), roof: roof(w.t) });
    else if (w.t.highway === 'steps') {
      const a = up.has(w.refs[0]),
        b = up.has(w.refs.at(-1)!);
      if (a !== b) of(s.code).stairs.push({ p: (a ? [...pts].reverse() : pts).map(r7), w: W(w.t), roof: roof(w.t) });
    } // from the foot to the top
  }
}
// Stairs down from a platform: on the ground, steps that end on a way below the ground at one side and on the platform at the other; on a viaduct, steps that
// lie under the platform and join no footbridge (drawn upwards unless the map says otherwise).
const below = (t: Tags) =>
    t.highway !== 'steps' &&
    ((t.tunnel !== undefined && t.tunnel !== 'no') ||
      +(t.layer ?? 0) < 0 ||
      /^-/.test(t.level ?? '') ||
      t.location === 'underground'),
  deep = new Set(walks.filter((w) => below(w.t)).flatMap((w) => w.refs)),
  over = new Set(walks.filter((w) => high(w.t)).flatMap((w) => w.refs)),
  downs: Record<string, { plat: number; top: P; foot: P; w: number }[]> = {};
for (const w of walks) {
  if (w.t.highway !== 'steps') continue;
  const pts = w.refs.map((r) => nodes.get(r)),
    a = deep.has(w.refs[0]),
    b = deep.has(w.refs.at(-1)!);
  if (pts.length < 2 || pts.some((p) => !p)) continue;
  const up = a === b ? !/^(down|-)/.test(w.t.incline ?? '') : a,
    top = (up ? pts.at(-1) : pts[0])!,
    foot = (up ? pts[0] : pts.at(-1))!;
  if (a === b) {
    if (w.refs.some((r) => over.has(r))) continue;
    for (const s of at(...top)) {
      const plat = s.plats.findIndex((p) => p.z > 2 && gap(top, p.p) < 0.5 && gap(foot, p.p) < 8);
      if (plat >= 0) (downs[s.code] ??= []).push({ plat, top: r7(top), foot: r7(foot), w: +(w.t.width ?? 0) || 0 });
    }
    continue;
  }
  for (const s of at(...top)) {
    const plat = s.plats.findIndex((p) => Math.abs(p.z) < 2 && gap(top, p.p) < 0.5);
    if (plat >= 0) (downs[s.code] ??= []).push({ plat, top: r7(top), foot: r7(foot), w: +(w.t.width ?? 0) || 0 });
  }
}
writeFileSync(
  new URL('../../data/downs.json', import.meta.url),
  `{\n "note": "月台往下走的樓梯：地面月台通到地下道，高架月台通到地面層。上端、下端與寬度（公尺，0 為圖資沒寫），取自 OpenStreetMap（ODbL），高架樓梯的上下方向圖資沒寫時照繪製慣例推估，由 npm run scene 產生。plat 是車站檔案裡第幾座月台。",\n "stations": {\n${Object.entries(
    downs,
  )
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([c, l]) => `  "${c}": ${JSON.stringify(l)}`)
    .join(',\n')}\n }\n}\n`,
);
const all = Object.values(out),
  sum = (k: 'roofs' | 'bridges' | 'stairs' | 'lifts' | 'benches' | 'trees' | 'shelter') =>
    `${k} ${all.reduce((n, x) => n + x[k].length, 0)} at ${all.filter((x) => x[k].length).length}`;
writeFileSync(
  new URL('../../data/scene.json', import.meta.url),
  JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)))),
);
console.log(
  (['roofs', 'bridges', 'stairs', 'lifts', 'benches', 'trees', 'shelter'] as const).map(sum).join('；'),
  `；downs ${Object.values(downs).flat().length} at ${Object.keys(downs).length}`,
);
