// Extracts conventional-rail tracks, switches, platforms and stations from a Geofabrik extract.
import { writeFileSync } from 'node:fs';
import { readOsm, type OsmRelation, type OsmWay, type Tags } from './pbf-osm.ts';

const file = new URL('../../raw/taiwan.osm.pbf', import.meta.url).pathname;
const outFile = new URL('../../raw/rail-osm.json', import.meta.url).pathname;

const isPlatform = (t: Tags) =>
  t.railway === 'platform' || (t.public_transport === 'platform' && (t.train === 'yes' || t.railway !== undefined));
const isTrack = (t: Tags) =>
  t.railway === 'rail' ||
  (t.railway === 'construction' && t.construction === 'rail') ||
  t.railway === 'disused' ||
  t.railway === 'platform_edge';

const ways: OsmWay[] = [],
  platformWays: OsmWay[] = [],
  rels: OsmRelation[] = [];
const all = new Map<number, OsmWay>();
const relMembers = new Set<number>();
console.time('ways');
readOsm(file, {
  way: (w) => {
    if (isTrack(w.tags)) ways.push(w);
    else if (isPlatform(w.tags)) platformWays.push(w);
  },
  relation: (r) => {
    const t = r.tags;
    if (
      isPlatform(t) ||
      t.public_transport === 'stop_area' ||
      (t.type === 'route' && (t.route === 'railway' || t.route === 'tracks'))
    )
      rels.push(r);
    if (isPlatform(t)) for (const m of r.members) if (m.type === 'way') relMembers.add(m.ref);
  },
});
if (relMembers.size)
  readOsm(file, {
    way: (w) => {
      if (relMembers.has(w.id)) all.set(w.id, w);
    },
  });
console.timeEnd('ways');

const need = new Set<number>();
for (const w of [...ways, ...platformWays, ...all.values()]) for (const r of w.refs) need.add(r);
const nodes: Record<number, [number, number]> = {};
const tagged: { id: number; lon: number; lat: number; tags: Tags }[] = [];
console.time('nodes');
readOsm(file, {
  node: (n) => {
    if (need.has(n.id)) nodes[n.id] = [+n.lon.toFixed(7), +n.lat.toFixed(7)];
    if (n.tags && (n.tags.railway || (n.tags.public_transport === 'stop_position' && n.tags.train === 'yes')))
      tagged.push({ id: n.id, lon: n.lon, lat: n.lat, tags: n.tags });
  },
});
console.timeEnd('nodes');
writeFileSync(
  outFile,
  JSON.stringify({
    source: 'OpenStreetMap contributors, ODbL 1.0; Geofabrik taiwan-latest 2026-12-12',
    tracks: ways,
    platforms: platformWays,
    platformRelations: rels,
    relationWays: [...all.values()],
    nodes,
    tagged,
  }),
);

const count = (xs: { tags: Tags }[], k: string) => {
  const c: Record<string, number> = {};
  for (const x of xs) {
    const v = x.tags[k] ?? '∅';
    c[v] = (c[v] ?? 0) + 1;
  }
  return Object.entries(c)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([a, b]) => `${a}:${b}`)
    .join(' ');
};
console.log(
  'tracks',
  ways.length,
  '| platforms',
  platformWays.length,
  '| relations',
  rels.length,
  '| tagged nodes',
  tagged.length,
);
for (const k of [
  'railway',
  'gauge',
  'service',
  'usage',
  'operator',
  'name',
  'railway:track_ref',
  'ref',
  'tunnel',
  'layer',
  'electrified',
])
  console.log(' track', k, '→', count(ways, k));
for (const k of ['railway', 'ref', 'local_ref', 'layer', 'level', 'operator'])
  console.log(' platform', k, '→', count([...platformWays, ...rels.filter((r) => isPlatform(r.tags))], k));
console.log(' nodes', count(tagged, 'railway'));

// roads and paths over the level crossings, with a few points either side
const over = new Set(
    tagged.filter((n) => n.tags.railway === 'level_crossing' || n.tags.railway === 'crossing').map((n) => n.id),
  ),
  roads: OsmWay[] = [],
  bends = new Set<number>();
readOsm(file, {
  way: (w) => {
    if (!w.tags.highway || !w.refs.some((r) => over.has(r))) return;
    roads.push(w);
    w.refs.forEach((r, k) => {
      if (over.has(r))
        for (let j = Math.max(0, k - 6); j <= Math.min(w.refs.length - 1, k + 6); j++) bends.add(w.refs[j]);
    });
  },
});
const spots: Record<number, [number, number]> = {};
readOsm(file, {
  node: (n) => {
    if (bends.has(n.id)) spots[n.id] = [+n.lon.toFixed(7), +n.lat.toFixed(7)];
  },
});
writeFileSync(
  new URL('../../raw/crossing-roads.json', import.meta.url).pathname,
  JSON.stringify({ ways: roads, nodes: spots }),
);
console.log('roads over crossings', roads.length);
