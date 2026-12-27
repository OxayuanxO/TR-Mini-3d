// Grades how complete OpenStreetMap's track layout is at every TRA station, checked against 60 days of real timetables.
// First pass only: grade.ts takes inferred crossovers and deduced platform numbers into account and writes docs/stations.md.
// 完整: platforms, numbers, switches present and every platform track usable without an acute reversal.
// 部分: usable layout with gaps listed in `issues`.  示意: no platforms, or fewer tracks than trains regularly need.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { loadDay, overtakes, peakOccupancy, buildAxes } from './timetable.ts';

type P = [number, number];
interface Seg {
  a: P;
  b: P;
  w: Way;
  na: number;
  nb: number;
}
interface Hit {
  y: number;
  g: Seg;
}
interface Way {
  id: number;
  tags: Record<string, string>;
  refs: number[];
}
const dir = new URL('../../raw/', import.meta.url).pathname;
const read = (f: string) => JSON.parse(readFileSync(dir + f, 'utf8').replace(/^﻿/, ''));
const osm = read('rail-osm.json') as {
  tracks: Way[];
  platforms: Way[];
  platformRelations: {
    id: number;
    tags: Record<string, string>;
    members: { type: string; ref: number; role: string }[];
  }[];
  relationWays: Way[];
  nodes: Record<string, P>;
  tagged: { id: number; lon: number; lat: number; tags: Record<string, string> }[];
};
const stations = read('stations.json') as { stationCode: string; stationName: string; gps: string }[];
const mileage = read('mileage.json') as { lineName: string; fkSta: string; staMil: string }[];

// --- demand from the timetable: a need counts only when it recurs, so a one-off oddity in the source is reported, not graded
const RECUR = 5,
  MAX_TURN = (30 * Math.PI) / 180,
  ENTRY_R = 1500;
const axes = buildAxes(mileage);
const peaks = new Map<string, number[]>(),
  ot = new Map<string, number[]>(),
  days = readdirSync(dir + 'timetable')
    .filter((f) => f.endsWith('.json'))
    .sort();
const push = (m: Map<string, number[]>, k: string, v: number) => {
  (m.get(k) ?? m.set(k, []).get(k)!).push(v);
};
for (const f of days) {
  const trains = loadDay(`${dir}timetable/${f}`),
    n = new Map<string, number>();
  for (const [k, v] of peakOccupancy(trains)) push(peaks, k, v);
  for (const o of overtakes(trains, axes)) n.set(o.station, (n.get(o.station) ?? 0) + 1);
  for (const [k, v] of n) push(ot, k, v);
}
const recurring = (v: number[] | undefined) => [...(v ?? [])].sort((a, b) => b - a)[RECUR - 1] ?? 0;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

// --- TRA tracks only: 1067 mm, or untagged gauge that touches a 1067 mm track
const rail = osm.tracks.filter((w) => w.tags.railway === 'rail');
const g1067 = rail.filter((w) => w.tags.gauge?.includes('1067'));
const tra = [...g1067],
  on1067 = new Set(g1067.flatMap((w) => w.refs));
let rest = rail.filter(
  (w) => !w.tags.gauge && !/高鐵|高速|捷運|糖/.test((w.tags.name ?? '') + (w.tags.operator ?? '')),
);
for (let grew = true; grew;) {
  const add = rest.filter((w) => w.refs.some((r) => on1067.has(r)));
  grew = add.length > 0;
  for (const w of add) {
    tra.push(w);
    w.refs.forEach((r) => on1067.add(r));
  }
  rest = rest.filter((w) => !add.includes(w));
}
const traIds = new Set(tra.map((w) => w.id));
const others = rail.filter((w) => !traIds.has(w.id));
const tagOf = new Map(osm.tagged.map((n) => [n.id, n.tags]));
const degree = new Map<number, number>();
for (const w of tra)
  w.refs.forEach((r, i) => degree.set(r, (degree.get(r) ?? 0) + (i > 0 ? 1 : 0) + (i < w.refs.length - 1 ? 1 : 0)));

const relWay = new Map(osm.relationWays.map((w) => [w.id, w]));
const platforms = [
  ...osm.platforms.map((w) => ({ tags: w.tags, rings: [w.refs] })),
  ...osm.platformRelations
    .filter((r) => r.tags.railway === 'platform' || r.tags.public_transport === 'platform')
    .map((r) => ({
      tags: r.tags,
      rings: r.members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => relWay.get(m.ref)?.refs ?? []),
    })),
]
  .map((p) => ({
    tags: p.tags,
    pts: p.rings
      .flat()
      .map((r) => osm.nodes[r])
      .filter(Boolean),
  }))
  .filter((p) => p.pts.length > 1);

const layer = (t: Record<string, string>) => Number(t.layer ?? (t.tunnel === 'yes' ? -1 : 0)) || 0;
const CJK = '零一二三四五六七八九';
/** Platform number from ref, or from names such as 第一月台 / 第2月臺. */
const platformNo = (t: Record<string, string>): string | null => {
  const ref = t.ref ?? t.local_ref,
    text = ref && !/月[台臺]/.test(ref) ? null : (ref ?? t.name ?? '');
  if (text === null) return ref!;
  const m = /第?([一二三四五六七八九]|\d+)月[台臺]/.exec(text);
  return m ? (CJK.includes(m[1]) ? String(CJK.indexOf(m[1])) : m[1]) : null;
};
const segDist = (p: P, a: P, b: P) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

// 1001 臺北-環島 is a ticketing code for the same physical station as 1000 臺北.
const sameSite = (a: string, b: string) => [a, b].sort().join() === '1000,1001';

const rows = stations.map((s) => {
  const [lat0, lon0] = s.gps.split(' ').map(Number);
  const k = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const m = (p: P): P => [(p[0] - lon0) * k, (p[1] - lat0) * 110950];
  // True when the whole segment lies outside the box; testing one end only would drop long straight tunnel segments.
  const apart = (p: P, q: P, d: number) =>
    [
      [p[0], q[0], lon0],
      [p[1], q[1], lat0],
    ].some(([x, y, c]) => Math.max(x, y) < c - d || Math.min(x, y) > c + d);
  const rivals = stations
    .filter((o) => o !== s && !sameSite(o.stationCode, s.stationCode) && peaks.has(o.stationCode))
    .map((o) => {
      const [la, lo] = o.gps.split(' ').map(Number);
      return m([lo, la]);
    })
    .filter((q) => Math.hypot(...q) < 1500);
  const segs: Seg[] = [],
    otherSegs: { a: P; b: P }[] = [];
  for (const w of others)
    for (let i = 1; i < w.refs.length; i++) {
      const pa = osm.nodes[w.refs[i - 1]],
        pb = osm.nodes[w.refs[i]];
      if (pa && pb && !apart(pa, pb, 0.01)) otherSegs.push({ a: m(pa), b: m(pb) });
    }
  const nearNodes = new Map<number, P>();
  for (const w of tra)
    for (let i = 1; i < w.refs.length; i++) {
      const pa = osm.nodes[w.refs[i - 1]],
        pb = osm.nodes[w.refs[i]];
      if (!pa || !pb || apart(pa, pb, 0.02)) continue;
      const a = m(pa),
        b = m(pb);
      if (segDist([0, 0], a, b) > 1800) continue;
      segs.push({ a, b, w, na: w.refs[i - 1], nb: w.refs[i] });
      nearNodes.set(w.refs[i - 1], a);
      nearNodes.set(w.refs[i], b);
    }
  // Platforms: within 400 m, right beside a TRA track, not metro/light rail, not on the opposite side of ground level, not nearer to another railway.
  const plats = platforms.flatMap((p) => {
    if (Math.abs(p.pts[0][1] - lat0) > 0.008 || Math.abs(p.pts[0][0] - lon0) > 0.008) return [];
    const pts = p.pts.map(m),
      c: P = [pts.reduce((t, q) => t + q[0], 0) / pts.length, pts.reduce((t, q) => t + q[1], 0) / pts.length];
    if (Math.hypot(...c) > 400) return [];
    // Stations can be under 400 m apart (海科館/八斗子): a platform belongs only to the nearest served one.
    if (rivals.some((q) => Math.hypot(c[0] - q[0], c[1] - q[1]) < Math.hypot(...c))) return [];
    if (p.tags.subway === 'yes' || p.tags.light_rail === 'yes' || p.tags.monorail === 'yes') return [];
    const gap = (g: { a: P; b: P }) => Math.min(...pts.map((q) => segDist(q, g.a, g.b)));
    const own = Math.min(Infinity, ...segs.filter((g) => layer(p.tags) * layer(g.w.tags) >= 0).map(gap));
    const owner = `${p.tags.operator ?? ''}${p.tags.old_operator ?? ''}`;
    if (/高速|高鐵|捷運/.test(owner)) return [];
    const isTra = /[臺台]灣?鐵/.test(owner);
    return own < 5 && (isTra || own <= Math.min(Infinity, ...otherSegs.map(gap)))
      ? [{ c, ref: platformNo(p.tags), pts }]
      : [];
  });
  const base: P = plats.length
    ? [plats.reduce((t, p) => t + p.c[0], 0) / plats.length, plats.reduce((t, p) => t + p.c[1], 0) / plats.length]
    : [0, 0];
  let best: { d: number; g: (typeof segs)[number] } | null = null;
  for (const g of segs) {
    const d = segDist(base, g.a, g.b);
    if (!best || d < best.d) best = { d, g };
  }
  let tracks = 0,
    hitsAtPlatform: Hit[] = [],
    offset: Hit | null = null,
    u: P = [1, 0];
  if (best) {
    const { a, b } = best.g,
      len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n: P = [-u[1], u[0]];
    for (const off of [-120, -80, -40, 0, 40, 80, 120]) {
      const o: P = [base[0] + u[0] * off, base[1] + u[1] * off],
        hits: Hit[] = [];
      for (const g of segs) {
        const da = (g.a[0] - o[0]) * u[0] + (g.a[1] - o[1]) * u[1],
          db = (g.b[0] - o[0]) * u[0] + (g.b[1] - o[1]) * u[1];
        if (da <= 0 === db <= 0) continue;
        const t = da / (da - db),
          y = (g.a[0] + (g.b[0] - g.a[0]) * t - o[0]) * n[0] + (g.a[1] + (g.b[1] - g.a[1]) * t - o[1]) * n[1];
        if (Math.abs(y) < 90) hits.push({ y, g });
      }
      hits.sort((p, q) => p.y - q.y);
      const distinct = hits.filter((h, i) => i === 0 || h.y - hits[i - 1].y > 2);
      tracks = Math.max(tracks, distinct.length);
      const edges = plats.flatMap((p) => {
        const q = p.pts.map((v) => [
          (v[0] - o[0]) * u[0] + (v[1] - o[1]) * u[1],
          (v[0] - o[0]) * n[0] + (v[1] - o[1]) * n[1],
        ]);
        return Math.min(...q.map((v) => v[0])) <= 0 && Math.max(...q.map((v) => v[0])) >= 0
          ? [[Math.min(...q.map((v) => v[1])), Math.max(...q.map((v) => v[1]))]]
          : [];
      });
      const here = distinct.filter(({ y }) => edges.some(([lo, hi]) => y > lo - 4.5 && y < hi + 4.5));
      if (here.length > hitsAtPlatform.length) hitsAtPlatform = here;
      // Platform drawn slightly off: accept the single nearest track within 8 m and report it.
      if (edges.length && !here.length) {
        const gapOf = (y: number) => Math.min(...edges.map(([lo, hi]) => Math.max(lo - y, y - hi))),
          q = [...distinct].sort((v, w) => gapOf(v.y) - gapOf(w.y))[0];
        if (q && gapOf(q.y) < 8) offset ??= q;
      }
    }
  }
  const shifted = !hitsAtPlatform.length && offset !== null;
  if (shifted) hitsAtPlatform = [offset!];
  // Directed search from every running line entering the area; a move is legal only if the train never turns sharply.
  const adj = new Map<number, { to: number; w: Way }[]>(),
    link = (p: number, q: number, w: Way) => {
      (adj.get(p) ?? adj.set(p, []).get(p)!).push({ to: q, w });
    };
  for (const g of segs) {
    link(g.na, g.nb, g.w);
    link(g.nb, g.na, g.w);
  }
  const rad = (id: number) => Math.hypot(...nearNodes.get(id)!),
    seen = new Set<string>(),
    queue: [number, number][] = [];
  for (const [from, es] of adj)
    for (const e of es)
      if (rad(from) >= ENTRY_R && rad(e.to) < ENTRY_R && !e.w.tags.service) {
        seen.add(`${from}>${e.to}`);
        queue.push([from, e.to]);
      }
  // A line that ends inside the area (e.g. 三坑, 1 km before 基隆) also feeds trains from that end.
  for (const [from, es] of adj)
    if (es.length === 1 && degree.get(from) === 1 && !es[0].w.tags.service && rad(from) > 400 && rad(from) < ENTRY_R) {
      seen.add(`${from}>${es[0].to}`);
      queue.push([from, es[0].to]);
    }
  for (let i = 0; i < queue.length; i++) {
    const [p, q] = queue[i],
      a = nearNodes.get(p)!,
      b = nearNodes.get(q)!,
      h = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const e of adj.get(q) ?? []) {
      const c = nearNodes.get(e.to)!,
        key = `${q}>${e.to}`;
      let turn = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - h);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn <= MAX_TURN && !seen.has(key)) {
        seen.add(key);
        queue.push([q, e.to]);
      }
    }
  }
  const access = hitsAtPlatform.map(({ y, g }) => {
    const along = (g.b[0] - g.a[0]) * u[0] + (g.b[1] - g.a[1]) * u[1] > 0,
      f = seen.has(`${g.na}>${g.nb}`),
      r = seen.has(`${g.nb}>${g.na}`);
    return { y: +y.toFixed(1), plus: along ? f : r, minus: along ? r : f, underground: g.w.tags.tunnel === 'yes' };
  });
  const terminal = !(access.some((t) => t.plus) && access.some((t) => t.minus));
  const blocked = access.filter((t) => !t.plus && !t.minus).length,
    oneEnded = terminal ? 0 : access.filter((t) => t.plus !== t.minus).length;

  let switches = 0,
    inferredSwitches = 0,
    dangling = 0,
    stubs = 0;
  const endWay = new Map<number, Way>();
  for (const g of segs) {
    endWay.set(g.na, g.w);
    endWay.set(g.nb, g.w);
  }
  for (const [id, p] of nearNodes) {
    if (Math.hypot(...p) > 1000) continue;
    const t = tagOf.get(id)?.railway,
      deg = degree.get(id) ?? 0;
    if (t === 'switch') switches++;
    else if (deg === 3) inferredSwitches++;
    // Open ends of yard and industrial tracks never carry passenger trains, so they are not counted.
    if (deg === 1 && t !== 'buffer_stop' && !/yard|spur/.test(endWay.get(id)?.tags.service ?? '')) {
      // A siding may simply end. It is a gap in the map only if the end is tagged as a switch or another loose end lies straight ahead.
      const g = segs.find((x) => x.na === id || x.nb === id)!,
        q = g.na === id ? g.b : g.a,
        hx = p[0] - q[0],
        hy = p[1] - q[1],
        l = Math.hypot(hx, hy) || 1;
      if (
        t === 'switch' ||
        [...nearNodes].some(([o, v]) => {
          const dx = v[0] - p[0],
            dy = v[1] - p[1],
            far = Math.hypot(dx, dy);
          return o !== id && (degree.get(o) ?? 0) === 1 && far > 0 && far < 60 && (dx * hx + dy * hy) / l / far > 0.96;
        })
      )
        dangling++;
      else stubs++;
    }
  }
  // Tracks leaving the station area: crossings of a 1.1 km circle, halved. 1 = single-track line.
  const ring = segs.filter((g) => !g.w.tags.service && Math.hypot(...g.a) < 1100 !== Math.hypot(...g.b) < 1100).length;
  const lineTracks = Math.max(1, Math.round(ring / 2));
  const served = peaks.has(s.stationCode),
    standing = recurring(peaks.get(s.stationCode)),
    over = recurring(ot.get(s.stationCode));
  // An overtake needs one more track than the line itself has in use: 2 on single track, 3 on double track.
  const need = (n: number, o: number) => Math.max(n, o ? Math.min(lineTracks, 2) + 1 : 0);
  const minTracks = need(standing, over),
    worst = need(Math.max(0, ...(peaks.get(s.stationCode) ?? [])), Math.max(0, ...(ot.get(s.stationCode) ?? [])));
  const numbered = plats.filter((p) => p.ref).length,
    branching = tracks > Math.max(2, lineTracks);
  const issues: string[] = [],
    notes: string[] = [];
  if (!plats.length) issues.push('無月台圖資');
  if (tracks < minTracks) issues.push(`股道 ${tracks} 少於每日所需 ${minTracks}`);
  else if (tracks < worst) notes.push(`偶發日所需股道 ${worst}（不計分）`);
  if (plats.length && !access.length) issues.push('月台旁找不到股道');
  if (shifted) issues.push('月台位置偏離股道');
  if (blocked) issues.push(`${blocked} 股無法不折返進出`);
  if (branching && !switches && !inferredSwitches) issues.push('無道岔');
  if (numbered < plats.length) issues.push(`月台缺編號 ${plats.length - numbered}/${plats.length}`);
  if (dangling) issues.push(`營運股道斷頭 ${dangling}`);
  if (oneEnded) notes.push(`單端進出 ${oneEnded} 股`);
  if (stubs) notes.push(`盡頭側線 ${stubs}`);
  if (inferredSwitches) notes.push(`推估道岔 ${inferredSwitches}`);
  const sketch = !plats.length || tracks < minTracks || !access.length || blocked === access.length;
  const level = !served ? '未停靠' : sketch ? '示意' : issues.length ? '部分' : '完整';
  return {
    code: s.stationCode,
    name: s.stationName,
    level,
    underground: access.length
      ? access.filter((t) => t.underground).length * 2 > access.length
      : best?.g.w.tags.tunnel === 'yes',
    terminal: access.length > 0 && terminal,
    lineTracks,
    tracks,
    platformTracks: access.length,
    platforms: plats.length,
    platformRefs: plats.map((p) => p.ref),
    switches,
    inferredSwitches,
    standingTrains: standing,
    overtakesPerDay: median(ot.get(s.stationCode) ?? []),
    overtakeDays: ot.get(s.stationCode)?.length ?? 0,
    issues,
    notes,
  };
});

mkdirSync(new URL('../../data/', import.meta.url), { recursive: true });
const meta = {
  generated: new Date().toISOString().slice(0, 10),
  sources: {
    osm: 'OpenStreetMap contributors (ODbL 1.0), Geofabrik taiwan-latest 2026-12-12',
    timetable: `臺鐵開放資料每日時刻表 ${days[0].slice(0, 8)}-${days.at(-1)!.slice(0, 8)}（${days.length} 天）`,
  },
};
writeFileSync(
  new URL('../../data/station-audit.json', import.meta.url),
  JSON.stringify({ ...meta, stations: rows }, null, 1),
);
const tally = (xs: string[]) =>
  Object.entries(xs.reduce<Record<string, number>>((c, x) => ({ ...c, [x]: (c[x] ?? 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${v}`)
    .join('、');
console.log('levels:', tally(rows.map((r) => r.level)));
console.log(
  'issues:',
  tally(
    rows.filter((r) => r.level !== '未停靠').flatMap((r) => r.issues.map((i) => i.replace(/[\d/ ]+/g, ' ').trim())),
  ),
);
for (const l of ['示意', '部分'])
  console.log(
    `${l}:`,
    rows
      .filter((r) => r.level === l)
      .map((r) => `${r.name}(${r.issues.join('、')})`)
      .join(' '),
  );
console.log(
  'underground:',
  rows
    .filter((r) => r.underground)
    .map((r) => r.name)
    .join(' '),
);
console.log(
  'top overtakes:',
  [...rows]
    .sort((a, b) => b.overtakesPerDay - a.overtakesPerDay)
    .slice(0, 15)
    .map((r) => `${r.name}${r.overtakesPerDay}${r.level}`)
    .join(' '),
);
