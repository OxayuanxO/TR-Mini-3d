// Finds out which official level crossing is which one on the map, and takes down the road over it. Writes data/crossings.json.
// Run by hand after new map data or a new official list: node pipeline/src/match-crossings.ts
import './uncalibrated.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as G from './track-graph.ts';
type V = G.V;
const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8'));
interface Section {
  a: string;
  b: string;
  p: V[];
  q: V[];
  cum: number[];
}
interface Row {
  no: string;
  name: string;
  line: string;
  km: number;
  between: [string, string];
  county: string;
  note?: string;
  type?: string;
  pos?: V;
}
interface Other {
  name: string;
  line: string;
  county: string;
  type: string;
  pos: V;
}
interface Road {
  id: number;
  tags: G.Tags;
  refs: number[];
}
const net = read('data/rail/network.json') as { stations: { c: string; n: string; p: V }[]; sections: Section[] },
  official = read('data/crossings-official.json') as { monitored: Row[]; other: Other[] };
const roads = read('raw/crossing-roads.json') as { ways: Road[]; nodes: Record<string, V> },
  osm = read('raw/rail-osm.json') as { tagged: { id: number; tags: G.Tags }[] };
const byNode = new Map<number, Road[]>();
for (const w of roads.ways) for (const r of w.refs) (byNode.get(r) ?? byNode.set(r, []).get(r)!).push(w);
const tags = new Map(osm.tagged.map((n) => [n.id, n.tags]));

// --- places on the map: nodes that belong to one crossing are put together
const secs = net.sections.map((s) => {
  const q = s.p.map(([a, b]) => G.proj(a, b)),
    cum = [0];
  for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + G.dist(q[i - 1], q[i]));
  return { ...s, q, cum };
});
const locate = (p: V) => {
  const best = { d: 1e9, i: -1, s: 0 };
  secs.forEach((s, i) => {
    for (let k = 1; k < s.q.length; k++) {
      const a = s.q[k - 1],
        b = s.q[k];
      if (
        Math.min(a[0], b[0]) - 60 > p[0] ||
        Math.max(a[0], b[0]) + 60 < p[0] ||
        Math.min(a[1], b[1]) - 60 > p[1] ||
        Math.max(a[1], b[1]) + 60 < p[1]
      )
        continue;
      const l = s.cum[k] - s.cum[k - 1] || 1,
        t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l)),
        d = G.dist(p, G.lerp(a, b, t));
      if (d < best.d) Object.assign(best, { d, i, s: s.cum[k - 1] + l * t });
    }
  });
  return best;
};
interface Place {
  ids: number[];
  ps: V[];
  c: V;
  sec: number;
  s: number;
  name: string;
  ways: Road[];
  level: boolean;
}
const on = new Set(G.edges.flatMap((e) => e.pts.map((p) => p.join()))),
  RANK = [
    'trunk',
    'primary',
    'secondary',
    'tertiary',
    'unclassified',
    'residential',
    'living_street',
    'service',
    'track',
    'cycleway',
    'pedestrian',
    'footway',
    'path',
    'steps',
  ],
  rank = (w: Road) => {
    const i = RANK.indexOf(w.tags.highway.replace('_link', ''));
    return i < 0 ? 99 : i;
  };
const called = (id: number) => tags.get(id)?.name ?? (byNode.get(id) ?? []).map((w) => w.tags.name).find(Boolean) ?? '';
let places: Place[] = [];
for (const [id, t] of G.nodeTag) {
  const p = G.nodePos(id);
  if ((t !== 'level_crossing' && t !== 'crossing') || !p || !on.has(p.join()) || locate(p).d > 45) continue;
  const ways = byNode.get(id) ?? [];
  const hit = places.filter((g) =>
    g.ps.some((q, i) => {
      const d = G.dist(q, p);
      return (
        d < 6 ||
        (d < 16 && (byNode.get(g.ids[i]) ?? []).some((w) => ways.includes(w))) ||
        (d < 34 && !!called(id) && called(g.ids[i]) === called(id))
      );
    }),
  );
  const g: Place = hit[0] ?? { ids: [], ps: [], c: p, sec: -1, s: 0, name: '', ways: [], level: false };
  if (!hit.length) places.push(g);
  g.ids.push(id);
  g.ps.push(p);
  for (const h of hit.slice(1)) {
    g.ids.push(...h.ids);
    g.ps.push(...h.ps);
  }
  if (hit.length > 1) places = places.filter((x) => !hit.slice(1).includes(x));
}
for (const g of places) {
  g.c = [g.ps.reduce((t, p) => t + p[0], 0) / g.ps.length, g.ps.reduce((t, p) => t + p[1], 0) / g.ps.length];
  const l = locate(g.c);
  g.sec = l.i;
  g.s = l.s;
  g.ways = [...new Set(g.ids.flatMap((i) => byNode.get(i) ?? []))].sort((a, b) => rank(a) - rank(b));
  g.name = g.ids.map((i) => tags.get(i)?.name).find(Boolean) ?? g.ways.map((w) => w.tags.name).find(Boolean) ?? '';
  g.level = g.ids.some((i) => tags.get(i)?.railway === 'level_crossing');
}

// --- the official list
const same = (t: string) =>
    t
      .replace(/台/g, '臺')
      .replace(/平交道|\s/g, '')
      .replace(/（/g, '(')
      .replace(/）/g, ')')
      .replace(/[一二三四五六七八九]段.*$/, ''),
  core = (t: string) =>
    same(t)
      .replace(/\(.*?\)/g, '')
      .replace(/(路|街|巷|里|村)$/, '');
const spelt: Record<string, string> = { 內彎: '內灣', 車程: '車埕', 侯硐: '猴硐', 中州: '中洲' },
  codeOf = (t: string) => {
    const n = (spelt[t] ?? t).replace(/台/g, '臺').replace(/站$/, '');
    return net.stations.find((s) => s.n.replace(/台/g, '臺') === n);
  };
const next = new Map<string, { to: string; i: number }[]>();
secs.forEach((s, i) => {
  (next.get(s.a) ?? next.set(s.a, []).get(s.a)!).push({ to: s.b, i });
  (next.get(s.b) ?? next.set(s.b, []).get(s.b)!).push({ to: s.a, i });
});
const way = (a: string, b: string): { i: number; rev: boolean }[] | null => {
  const from = new Map<string, { p: string; i: number } | null>([[a, null]]),
    q = [a];
  while (q.length) {
    const x = q.shift()!;
    if (x === b) break;
    for (const n of next.get(x) ?? [])
      if (!from.has(n.to)) {
        from.set(n.to, { p: x, i: n.i });
        q.push(n.to);
      }
  }
  if (!from.has(b)) return null;
  const out: { i: number; rev: boolean }[] = [];
  for (let x = b; x !== a;) {
    const f = from.get(x)!;
    out.unshift({ i: f.i, rev: secs[f.i].a === x });
    x = f.p;
  }
  return out;
};
interface Match {
  r: Row;
  a?: string;
  b?: string;
  g: Place | null;
  how: string;
  off?: number;
}
const list: Match[] = official.monitored.map((r) => ({
    r,
    a: codeOf(r.between[0])?.c,
    b: codeOf(r.between[1])?.c,
    g: null,
    how: '',
  })),
  taken = new Map<Place, Match>();
const claim = (m: Match, g: Place, how: string, off?: number) => {
  if (taken.has(g)) return;
  m.g = g;
  m.how = how;
  if (off !== undefined) m.off = Math.round(off);
  taken.set(g, m);
};
for (const m of list) {
  const A = net.stations.find((s) => s.c === m.a),
    B = net.stations.find((s) => s.c === m.b);
  if (!A || !B) continue;
  const pa = G.proj(...A.p),
    pb = G.proj(...B.p),
    L = G.dist(pa, pb);
  const near = places.filter((g) => G.dist(g.c, pa) + G.dist(g.c, pb) < L * 1.15 + 900); // between the two stations
  if (m.r.pos) {
    const p = G.proj(...m.r.pos),
      g = near.map((x) => ({ x, d: G.dist(x.c, p) })).sort((x, y) => x.d - y.d)[0];
    if (g && g.d < 60) {
      claim(m, g.x, 'position', g.d);
      if (m.g) continue;
    }
  }
  const n = near.filter((g) => same(g.name) === same(m.r.name) && !taken.has(g));
  if (n.length === 1) claim(m, n[0], 'name');
}
for (const m of list)
  if (!m.g && m.a) {
    const A = G.proj(...net.stations.find((s) => s.c === m.a)!.p),
      n = places.filter((g) => !taken.has(g) && same(g.name) === same(m.r.name) && G.dist(g.c, A) < 12000);
    if (n.length === 1) claim(m, n[0], 'name');
  } // some stand in the list under the wrong pair of stations
const along = (g: Place, w: { i: number; rev: boolean }[]) => {
  let c = 0;
  for (const x of w) {
    const l = secs[x.i].cum.at(-1)!;
    if (x.i === g.sec) return c + (x.rev ? l - g.s : g.s);
    c += l;
  }
  return NaN;
};
for (let pass = 0; pass < 4; pass++)
  for (const m of list) {
    // the rest by the kilometre post, counted from the nearest one already found on the same line
    if (m.g || !m.a || !m.b) continue;
    const known = list
      .filter((o) => o.g && o.r.line === m.r.line && Math.abs(o.r.km - m.r.km) < 14000)
      .sort((p, q) => Math.abs(p.r.km - m.r.km) - Math.abs(q.r.km - m.r.km))[0];
    if (!known) continue;
    const w = known.r.km < m.r.km ? way(known.a!, m.b) : way(m.a, known.b!);
    if (!w || w.length > 12) continue;
    const s0 = along(known.g!, w),
      dk = m.r.km - known.r.km;
    let best: Place | null = null,
      bd = 160,
      off = 0;
    for (const g of places) {
      if (taken.has(g)) continue;
      const s = along(g, w);
      if (Number.isNaN(s)) continue;
      const miss = Math.abs(s - s0 - dk),
        d = miss - (core(g.name) && core(g.name) === core(m.r.name) ? 120 : 0) + (g.ways.length ? 0 : 60);
      if (d < bd) {
        bd = d;
        best = g;
        off = miss;
      }
    }
    if (best) claim(m, best, 'post', off);
  }

// --- write: official ones, and roads the map shows crossing the track without an entry in the list
const was = existsSync(root + 'data/crossings.json')
    ? (read('data/crossings.json') as { crossings: { osm: number[]; width?: unknown }[] }).crossings
    : [],
  kept = new Map(was.flatMap((c) => (c.width ? c.osm.map((i) => [i, c.width] as const) : [])));
const r7 = (v: number) => Math.round(v * 1e7) / 1e7;
const out = places
  .filter((g) => taken.has(g) || (g.level && g.ways.length && rank(g.ways[0]) < 99))
  .map((g) => {
    const m = taken.get(g),
      near = m
        ? null
        : official.other.map((o) => ({ o, d: G.dist(G.proj(...o.pos), g.c) })).sort((a, b) => a.d - b.d)[0],
      o = near && near.d < 60 ? near.o : null;
    // each road over the track: its points either side of the crossing
    const lines = g.ways.map((w) => {
      const at = w.refs.map((r, i) => (g.ids.includes(r) ? i : -1)).filter((i) => i >= 0),
        i0 = Math.max(0, at[0] - 6),
        i1 = Math.min(w.refs.length - 1, at.at(-1)! + 6),
        t = w.tags;
      return {
        id: w.id,
        kind: t.highway,
        ...(t.name ? { name: t.name } : {}),
        ...(t.lanes ? { lanes: +t.lanes } : {}),
        ...(t.oneway === 'yes' ? { oneway: true } : {}),
        ...(t.width && +t.width ? { width: +t.width } : {}),
        ...(t.maxheight && parseFloat(t.maxheight) ? { height: parseFloat(t.maxheight) } : {}),
        at: at.map((i) => i - i0),
        p: w.refs.slice(i0, i1 + 1).map((r) => roads.nodes[r]),
      };
    });
    const width = g.ids.map((i) => kept.get(i)).find(Boolean),
      raw = m?.r.name ?? o?.name ?? g.name;
    const gear = ['yes', 'full', 'half', 'double_half'].includes(
      g.ids.map((i) => tags.get(i)?.['crossing:barrier']).find(Boolean) ?? '',
    ); // not in the list, but the map knows of barriers
    return {
      osm: g.ids,
      p: G.unproj(g.c).map(r7) as V,
      name: raw.replace(/平交道$/, ''),
      ...(m ? { no: m.r.no, km: m.r.km } : {}),
      ...((m?.r.line ?? o?.line) ? { line: m?.r.line ?? o!.line } : {}),
      ...((m?.r.type ?? o?.type) ? { type: m?.r.type ?? o!.type } : {}),
      ...(m?.r.note ? { note: m.r.note } : {}),
      from: m ? (m.how === 'post' ? 'post' : 'list') : o ? 'list' : 'map',
      ...(m?.off !== undefined ? { off: m.off } : {}),
      ...(!m && !o && gear ? { gear: true } : {}),
      roads: lines,
      ...(width ? { width } : {}),
    };
  });
writeFileSync(
  root + 'data/crossings.json',
  JSON.stringify({
    source:
      '臺鐵公司平交道遠端監控系統設置地點、平交道公開資料（data/crossings-official.json）；道路 © OpenStreetMap contributors (ODbL 1.0)',
    crossings: out,
  }).replace(/\{"osm"/g, '\n{"osm"'),
);
const n = (k: string) => list.filter((m) => m.how === k).length;
console.log(
  `map: ${places.length} places; official: ${list.length}, found by position ${n('position')}, by name ${n('name')}, by kilometre post ${n('post')}`,
);
console.log(
  'official, not on the map:',
  list
    .filter((m) => !m.g)
    .map((m) => `${m.r.no} ${m.r.name}(${m.r.between.join('-')})`)
    .join('、'),
);
console.log(
  'written',
  out.length,
  '| only on the map',
  out
    .filter((x) => x.from === 'map')
    .map((x) => x.name || x.p.map((v) => v.toFixed(4)).join())
    .join('、'),
);
const post = list.filter((m) => m.how === 'post').map((m) => m.off!);
console.log('kilometre post misses, m:', post.sort((a, b) => a - b).join(' '));
const count: Record<string, number> = {};
for (const x of out) count[x.type ?? '不詳'] = (count[x.type ?? '不詳'] ?? 0) + 1;
console.log(
  count,
  'heights',
  out
    .filter((x) => x.roads.some((r) => r.height))
    .map((x) => x.name + x.roads.map((r) => r.height ?? '').join('/'))
    .join('、'),
);
