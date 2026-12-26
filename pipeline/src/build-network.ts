// Builds data/rail: the national network (macro view) and one file per station with tracks, platforms and every legal route (micro view).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as G from './track-graph.ts';
import type { V, Source, Hit, Path } from './track-graph.ts';
import { fitPlatform, type Seed } from './fit-platform.ts';
import { backs, space, type Deck } from './tunnels.ts';
import { overhead, type Support } from './overhead.ts';
import { cants } from './cant.ts';
import { cantAt, lean } from '../../shared/cant.ts';
import { crossings } from './crossings.ts';
import { pack } from '../../shared/pack.ts';

const root = new URL('../../', import.meta.url).pathname,
  out = `${root}data/rail/`;
const stationsRaw = G.readRaw('stations.json') as {
  stationCode: string;
  stationName: string;
  stationEName: string;
  gps: string;
}[];
const mileage = G.readRaw('mileage.json') as { lineName: string; fkSta: string; staMil: string }[];
const audit = new Map(
  (
    JSON.parse(readFileSync(`${root}data/station-audit.json`, 'utf8')).stations as {
      code: string;
      level: string;
      issues: string[];
    }[]
  ).map((r) => [r.code, r]),
);
const SIGNAL = new Set(['5170']); // 枋野: passing loop on the single-track South-link Line, no passengers
const stations = stationsRaw
  .filter(
    (s) => s.stationCode !== '1001' && (audit.get(s.stationCode)?.level !== '未停靠' || SIGNAL.has(s.stationCode)),
  )
  .map((s) => {
    const [lat, lon] = s.gps.split(' ').map(Number);
    return { code: s.stationCode, name: s.stationName, en: s.stationEName, lon, lat, p: G.proj(lon, lat) };
  });
const byCode = new Map(stations.map((s) => [s.code, s]));

// --- adjacency from the official mileage tables
const LINES = [
  '西部幹線',
  '西部幹線 (海線)',
  '東部幹線',
  '南迴線',
  '成追線',
  '內灣線',
  '六家線',
  '集集線',
  '沙崙線',
  '平溪線',
  '深澳線',
  '蘇澳新-蘇澳',
];
const lines = LINES.map((name) => ({
  name,
  stops: mileage
    .filter((m) => m.lineName === name && byCode.has(m.fkSta))
    .map((m) => [m.fkSta, +m.staMil] as [string, number])
    .sort((a, b) => a[1] - b[1]),
}));
const pairs = new Map<string, { a: string; b: string; line: string; km: number }>();
for (const l of lines)
  for (let i = 1; i < l.stops.length; i++) {
    const [a, x] = l.stops[i - 1],
      [b, y] = l.stops[i];
    if (!pairs.has(`${a}-${b}`) && !pairs.has(`${b}-${a}`))
      pairs.set(`${a}-${b}`, { a, b, line: l.name, km: +(y - x).toFixed(2) });
  }

// --- station tracks and platforms
interface Track {
  id: number;
  e: number;
  x: number;
  cls: string;
  plats: { i: number; side: string }[];
  y: number;
}
interface Platform {
  ref: string | null;
  src: 'osm' | 'photo' | 'synthetic';
  /** More than one where the same platform is drawn in pieces. */ rings: V[][];
  z: number;
  c: V;
  len: number;
  /** Direction along which it was measured, and the tracks found beside it. */ u: V;
  seeds: Seed[];
}
interface Station {
  code: string;
  tracks: Track[];
  platforms: Platform[];
  axis: V;
  base: V;
  warn: string[];
}
const axisOf = (pts: V[]): { u: V; c: V; len: number } => {
  let best: [number, V, V] = [0, pts[0], pts[1]];
  for (const a of pts)
    for (const b of pts) {
      const d = G.dist(a, b);
      if (d > best[0]) best = [d, a, b];
    }
  const [len, a, b] = best;
  return { u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], c: G.lerp(a, b, 0.5), len };
};
const COMPASS = ['東', '東北', '北', '西北', '西', '西南', '南', '東南'];
const compass = (d: V) => COMPASS[(Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 4)) + 8) % 8];
const segDist = (p: V, a: V, b: V) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy,
    t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

/** Platform ends read off the official aerial photographs (data/platform-measured.json), platforms the map data lacks, and stations where the photographs show none. */
interface Measured {
  stations: Record<
    string,
    { /** Middle of the platform as the map data draws it. */ at: V; ends: [V, V]; m: number; note?: string }[]
  >;
  missing: Record<string, { ring: V[]; m: number }[]>;
  unseen: Record<string, string>;
}
const measured: Measured = JSON.parse(readFileSync(`${root}data/platform-measured.json`, 'utf8'));
for (const [code, l] of Object.entries(measured.missing))
  l.forEach((x, i) =>
    G.platforms.push({
      id: `photo-${code}-${i}`,
      tags: { operator: '臺鐵', source: 'photo' },
      pts: x.ring.map(([lon, lat]) => G.proj(lon, lat)),
    }),
  );
const owner = new Map<number, string>(); // platform index → station
G.platforms.forEach((p, i) => {
  const { c } = axisOf(p.pts);
  let best = '',
    d = 420;
  for (const s of stations) {
    const v = G.dist(c, s.p);
    if (v < d) {
      d = v;
      best = s.code;
    }
  }
  if (best) owner.set(i, best);
});

/** Tracks on both sides of a platform that is drawn as one line between them, when that line is too far from either to be its edge. */
function halfway(pts: V[], u: V, n: V, c: V): [Hit, Hit] | null {
  let o = c;
  for (let i = 1; i < pts.length; i++) {
    const al = (p: V) => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1],
      a = al(pts[i - 1]),
      b = al(pts[i]);
    if (a <= 0 !== b <= 0) o = G.lerp(pts[i - 1], pts[i], a / (a - b));
  }
  const hits = G.crossSection(o, u, 12),
    up = hits.find((h) => h.y > 0),
    down = hits.filter((h) => h.y < 0).at(-1);
  return up && down && up.y > 3 && -down.y > 3 && up.y - down.y < 14 && up.y - down.y > 6 ? [up, down] : null;
}

/** Gaps between a platform's outline and the tracks of one kind, at five places along it. */
const gapsTo = (pts: V[], cross: (o: V, u: V) => number[]) => {
  const { u, c, len } = axisOf(pts),
    n: V = [-u[1], u[0]];
  return [-0.4, -0.2, 0, 0.2, 0.4].map((k) => {
    const o: V = [c[0] + u[0] * k * len, c[1] + u[1] * k * len],
      ys = across([pts], o, u, n);
    if (!ys.length) return Infinity;
    const lo = Math.min(...ys),
      hi = Math.max(...ys);
    return Math.min(Infinity, ...cross(o, u).map((y) => Math.max(lo - y, y - hi)));
  });
};
/** Where outlines cross the line through `o`, measured along `n`. */
const across = (rings: V[][], o: V, u: V, n: V) =>
  rings.flatMap((l) =>
    l.slice(1).flatMap((q, i) => {
      const p = l[i],
        da = (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1],
        db = (q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1];
      if (da <= 0 === db <= 0) return [];
      const w = G.lerp(p, q, da / (da - db));
      return [(w[0] - o[0]) * n[0] + (w[1] - o[1]) * n[1]];
    }),
  );
/** A platform of the high-speed line or another railway: its own rails run closer beside it than TRA's do. */
const foreign = (pts: V[]) => {
  const theirs = gapsTo(pts, (o, u) => across(G.otherRail, o, u, [-u[1], u[0]]).filter((y) => Math.abs(y) < 30)),
    ours = gapsTo(pts, (o, u) => G.crossSection(o, u, 30).map((h) => h.y));
  return theirs.filter((d, i) => d < 4 && d < ours[i] - 0.5).length >= 3;
};
/** The same platform drawn twice or in pieces: outlines that lie over each other, at one height, without different numbers. */
const same = (a: Platform, pts: V[], ref: string | null, z: number) => {
  if ((a.ref && ref && a.ref !== ref) || Math.abs(a.z - z) > 3) return false;
  const b = axisOf(pts),
    [x, y] = a.len < b.len ? [{ u: a.u, c: a.c, len: a.len, r: a.rings }, [pts]] : [{ ...b, r: [pts] }, a.rings];
  let on = 0;
  for (let k = -0.45; k < 0.46; k += 0.1) {
    const o: V = [x.c[0] + x.u[0] * k * x.len, x.c[1] + x.u[1] * k * x.len],
      n: V = [-x.u[1], x.u[0]],
      p = across(x.r, o, x.u, n),
      q = across(y, o, x.u, n);
    if (
      p.length &&
      q.length &&
      Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q)) > 0.8
    )
      on++;
  }
  return on >= 3;
};
const others: string[] = [];

function buildStation(s: (typeof stations)[number]): Station {
  const tracks: Track[] = [],
    platforms: Platform[] = [],
    warn: string[] = [];
  const add = (h: Hit, i: number, side: string) => {
    const e = G.edges[h.e],
      same = tracks.find((t) => t.e === h.e);
    if (same) {
      if (!same.plats.some((p) => p.i === i)) same.plats.push({ i, side });
      const best = same.plats.map((p) => platforms[p.i]).sort((a, b) => b.len - a.len)[0];
      if (best === platforms[i]) same.x = h.s;
      return;
    }
    tracks.push({ id: 0, e: h.e, x: h.s, cls: e.cls, plats: [{ i, side }], y: 0 });
  };
  const own = [...owner]
    .filter(([, c]) => c === s.code)
    .map(([i]) => G.platforms[i])
    .map((p) => ({ p, scrap: axisOf(p.pts).len < 40 }))
    .sort((a, b) => Number(a.scrap) - Number(b.scrap))
    .map((x) => x.p); // scraps last, so that they join the platform they belong to
  for (const p of own) {
    const { u, c, len } = axisOf(p.pts),
      n: V = [-u[1], u[0]];
    if (len < 15) continue;
    if (!/[臺台]灣?鐵路?/.test(p.tags.operator ?? '') && foreign(p.pts)) {
      others.push(`${s.name} ${Math.round(len)} m`);
      continue;
    }
    const found: { h: Hit; side: string }[] = [],
      seeds: Seed[] = [];
    for (const tol of [4.5, 8]) {
      if (found.length) break;
      for (const off of [0, 0.2, -0.2, 0.35, -0.35]) {
        if (found.length >= 2) break;
        const o: V = [c[0] + u[0] * off * len, c[1] + u[1] * off * len],
          ys: number[] = [];
        for (let i = 0; i < p.pts.length - 1; i++) {
          // closed rings repeat their first point; open lines (platform edges) must stay open
          const a = p.pts[i],
            b = p.pts[i + 1],
            da = (a[0] - o[0]) * u[0] + (a[1] - o[1]) * u[1],
            db = (b[0] - o[0]) * u[0] + (b[1] - o[1]) * u[1];
          if (da <= 0 === db <= 0) continue;
          const q = G.lerp(a, b, da / (da - db));
          ys.push((q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1]);
        }
        if (!ys.length) ys.push(0);
        const lo = Math.min(...ys),
          hi = Math.max(...ys),
          hits = G.crossSection(o, u, 40),
          mid = (lo + hi) / 2;
        const left = hits.filter((h) => h.y > mid && h.y < hi + tol)[0],
          right = hits.filter((h) => h.y < mid && h.y > lo - tol).at(-1);
        for (const [h, side] of [
          [left, compass(n)],
          [right, compass([-n[0], -n[1]])],
        ] as [Hit | undefined, string][])
          if (h && !found.some((f) => f.side === side)) {
            const e = G.edges[h.e],
              at = e.len > 60 ? Math.max(Math.min(h.s - (h.along ? 1 : -1) * off * len, e.len - 5), 5) : h.s; // back to the platform centre
            found.push({ h: { ...h, s: at }, side });
            seeds.push({ p: [o[0] + n[0] * h.y, o[1] + n[1] * h.y], to: h === left ? n : [-n[0], -n[1]] });
          }
      }
    }
    if (!found.length) continue;
    let pts = p.pts;
    const open = G.dist(pts[0], pts.at(-1)!) > 1,
      mid = open ? halfway(p.pts, u, n, c) : null;
    if (mid) {
      // the line runs down the middle of an island: the platform reaches both tracks
      found.length = 0;
      found.push({ h: mid[0], side: compass(n) }, { h: mid[1], side: compass([-n[0], -n[1]]) });
      const up = mid[0].y - 1.7,
        down = mid[1].y + 1.7;
      pts = [
        ...pts.map((q): V => [q[0] + n[0] * up, q[1] + n[1] * up]),
        ...[...pts].reverse().map((q): V => [q[0] + n[0] * down, q[1] + n[1] * down]),
      ];
      pts.push(pts[0]);
      seeds.length = 0;
      for (const h of mid) seeds.push({ p: G.pointAt(G.edges[h.e], h.s).p, to: h.y > 0 ? n : [-n[0], -n[1]] });
    } else if (open) {
      // drawn as a line: give it a 3 m width on the side away from the track
      const t = G.pointAt(G.edges[found[0].h.e], found[0].h.s).p,
        away = Math.sign((c[0] - t[0]) * n[0] + (c[1] - t[1]) * n[1]) || 1;
      pts = [...pts, ...[...pts].reverse().map((q): V => [q[0] + n[0] * 3 * away, q[1] + n[1] * 3 * away]), pts[0]];
    }
    const ref = G.platformNo(p.tags),
      z = G.heightAt(G.edges[found[0].h.e], found[0].h.s),
      twin = platforms.findIndex((q) => same(q, pts, ref, z));
    if (twin >= 0) {
      const q = platforms[twin],
        rings = [...q.rings, pts];
      Object.assign(q, { ref: q.ref ?? ref, rings, seeds: [...q.seeds, ...seeds], ...axisOf(rings.flat()) });
      for (const f of found) add(f.h, twin, f.side);
      continue;
    }
    const i =
      platforms.push({ ref, src: p.tags.source === 'photo' ? 'photo' : 'osm', rings: [pts], z, c, len, u, seeds }) - 1;
    for (const f of found) add(f.h, i, f.side);
  }
  // Nearest running line gives the station axis (and stands in when OSM has no platform); of two as near as each other always the same one, because tracks are numbered across it.
  const base: V = platforms.length
    ? [
        platforms.reduce((t, p) => t + p.c[0], 0) / platforms.length,
        platforms.reduce((t, p) => t + p.c[1], 0) / platforms.length,
      ]
    : s.p;
  let near: { d: number; e: number; i: number } | null = null;
  for (const e of G.edges)
    if (e.cls === 'm')
      for (let i = 1; i < e.pts.length; i++) {
        const d = segDist(base, e.pts[i - 1], e.pts[i]);
        if (!near || d < near.d - (near.e === e.id ? 0 : 0.4)) near = { d, e: e.id, i };
      }
  const ne = G.edges[near!.e],
    a = ne.pts[near!.i - 1],
    b = ne.pts[near!.i],
    l = G.dist(a, b),
    axis: V = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
    n: V = [-axis[1], axis[0]];
  if (near!.d > 250) warn.push(`離軌道 ${near!.d.toFixed(0)} m`);
  const cross = G.crossSection(base, axis, 60).filter((h) => 'ms'.includes(G.edges[h.e].cls));
  if (!platforms.length && !SIGNAL.has(s.code)) {
    const main = cross
      .filter((h) => G.edges[h.e].cls === 'm')
      .filter((h, _, all) => Math.abs(h.y - all.reduce((m, q) => (Math.abs(q.y) < Math.abs(m.y) ? q : m)).y) < 25);
    const make = (lo: number, hi: number): number => {
      const L = 75,
        P = (x: number, y: number): V => [base[0] + axis[0] * x + n[0] * y, base[1] + axis[1] * x + n[1] * y],
        pts = [P(-L, lo), P(L, lo), P(L, hi), P(-L, hi), P(-L, lo)];
      return (
        platforms.push({
          ref: null,
          src: 'synthetic',
          rings: [pts],
          z: G.heightAt(G.edges[main[0].e], main[0].s),
          c: P(0, (lo + hi) / 2),
          len: 2 * L,
          u: axis,
          seeds: [],
        }) - 1
      );
    };
    const lo = main[0],
      hi = main.at(-1)!,
      beside = (i: number, ...l: Hit[]): Seed[] => {
        const { c } = platforms[i],
          m = (c[0] - base[0]) * n[0] + (c[1] - base[1]) * n[1];
        return l.map((h) => ({ p: G.pointAt(G.edges[h.e], h.s).p, to: h.y > m ? n : [-n[0], -n[1]] }));
      };
    if (main.length >= 2 && main[1].y - main[0].y > 6.5) {
      const i = make(main[0].y + 1.7, main[1].y - 1.7);
      platforms[i].seeds = beside(i, main[0], main[1]);
      add(main[0], i, compass([-n[0], -n[1]]));
      add(main[1], i, compass(n));
    } else if (main.length) {
      const i = make(lo.y - 5.2, lo.y - 1.7);
      platforms[i].seeds = beside(i, lo);
      add(lo, i, compass(n));
      if (hi !== lo) {
        const j = make(hi.y + 1.7, hi.y + 5.2);
        platforms[j].seeds = beside(j, hi);
        add(hi, j, compass([-n[0], -n[1]]));
      }
    }
  }
  // Tracks between or beside the platforms that trains can pass through.
  const lat = (p: V) => (p[0] - base[0]) * n[0] + (p[1] - base[1]) * n[1],
    known = tracks.map((t) => lat(G.pointAt(G.edges[t.e], t.x).p)),
    lo = Math.min(0, ...known) - 14,
    hi = Math.max(0, ...known) + 14;
  for (const h of cross)
    if (h.y > lo && h.y < hi && !tracks.some((t) => t.e === h.e) && !known.some((y) => Math.abs(y - h.y) < 2))
      tracks.push({ id: 0, e: h.e, x: h.s, cls: G.edges[h.e].cls, plats: [], y: 0 });
  for (const t of tracks) t.y = lat(G.pointAt(G.edges[t.e], t.x).p);
  tracks
    .sort((p, q) => p.y - q.y)
    .forEach((t, i) => {
      t.id = i;
    });
  if (!tracks.length) warn.push('沒有股道');
  return { code: s.code, tracks, platforms, axis, base, warn };
}
const built = new Map(stations.map((s) => [s.code, buildStation(s)]));

// --- lengths of platforms: as measured on aerial photographs where those show them, else as the map data draws them
interface Step {
  s: number;
  p: V;
  d: V;
  e: number;
  x: number;
  st: string;
}
/** Points every `step` metres along a track from `x` on edge `e`, `way` 1 = with the edge, on through plain joins (and through switches, by the branch that comes nearest to one of the points `toward`); what stopped it, and where. */
function trace(
  e0: number,
  x0: number,
  way: 1 | -1,
  max: number,
  step = 2,
  toward?: V[],
): { pts: Step[]; end: 'far' | 'switch' | 'end'; at: number } {
  const pts: Step[] = [];
  let q = e0 * 2 + (way > 0 ? 0 : 1),
    x = x0,
    s = 0,
    next = 0;
  for (let n = 0; n < 200; n++) {
    const e = G.edges[q >> 1],
      fw = !(q & 1),
      room = fw ? e.len - x : x;
    for (; next <= s + room && next <= max; next += step) {
      const at = fw ? x + next - s : x - (next - s),
        o = G.pointAt(e, at);
      pts.push({ s: next, p: o.p, d: fw ? o.d : [-o.d[0], -o.d[1]], e: e.id, x: at, st: e.st });
    }
    if (s + room >= max) return { pts, end: 'far', at: max };
    s += room;
    let on = (G.starts.get(G.endNode(q)) ?? []).filter((r) => r !== G.rev(q));
    if (toward && on.length > 1) {
      const near = (r: number) =>
        Math.min(
          ...toward.map((v) =>
            Math.min(...G.edges[r >> 1].pts.slice(1).map((b, i) => segDist(v, G.edges[r >> 1].pts[i], b))),
          ),
        );
      on = [...G.next[q]].sort((a, b) => near(a) - near(b)).slice(0, 1);
    }
    if (on.length !== 1) return { pts, end: on.length ? 'switch' : 'end', at: s };
    q = on[0];
    x = q & 1 ? G.edges[q >> 1].len : 0;
  }
  return { pts, end: 'far', at: s };
}
/** Does the line across the track at `q` meet the outline within `near` metres of the track? */
const besides = (q: Step, rings: V[][], near: number) =>
  across(rings, q.p, q.d, [-q.d[1], q.d[0]]).some((y) => Math.abs(y) <= near);
/** How far the platforms `mine` reach along a track from its stop point, each way, and which one is at each end; pieces up to 30 m apart count as one. */
const reachOf = (st: Station, t: Track, mine: number[], near: number, toward?: V[]) =>
  ([1, -1] as const).map((way) => {
    const tr = trace(t.e, t.x, way, 500, 2, toward);
    let last = -1,
      plat = -1;
    for (const q of tr.pts) {
      const i = mine.find((j) => besides(q, st.platforms[j].rings, near));
      if (i !== undefined) {
        last = q.s;
        plat = i;
      } else if (q.s - Math.max(last, 0) > 30) break;
    }
    return { way, tr, last, plat };
  });
/** Across the platform `p` at the track point `q`: where its outline lies, in metres to the left of the track. */
const width = (q: Step, p: Platform) => across(p.rings, q.p, q.d, [-q.d[1], q.d[0]]).filter((y) => Math.abs(y) < 16);
/** The outline of `p` just inside its end at `last` metres along the track, as metres to the left of the track. */
const endOf = (tr: ReturnType<typeof trace>, last: number, p: Platform) => {
  for (let back = 3; back <= 15; back += 3) {
    const q = tr.pts.find((x) => x.s >= last - back),
      ys = q ? width(q, p) : [];
    if (ys.length)
      return { lo: Math.min(...ys), hi: Math.max(...ys), k: (ys.reduce((a, b) => a + b, 0) > 0 ? 1 : -1) as 1 | -1 };
  }
  return null;
};
/** Carries the platform on along the track from `last` by `by` metres, as wide as it is at its end. */
function carryOn(p: Platform, tr: ReturnType<typeof trace>, last: number, by: number, g: { lo: number; hi: number }) {
  const on = tr.pts.filter((q) => q.s >= last - 4 && q.s <= last + by + 1),
    side = (y: number) => on.map((q): V => [q.p[0] - q.d[1] * y, q.p[1] + q.d[0] * y]);
  if (on.length < 2) return false;
  const left = side(g.hi),
    right = side(g.lo).reverse();
  p.rings.push([...left, ...right, left[0]]);
  return true;
}
/** The part of an outline behind the line across the track at `q`. */
const cutAt = (l: V[], q: Step) => {
  const al = (p: V) => (p[0] - q.p[0]) * q.d[0] + (p[1] - q.p[1]) * q.d[1],
    out: V[] = [];
  for (let i = 1; i < l.length; i++) {
    const a = al(l[i - 1]),
      b = al(l[i]);
    if (a <= 0) out.push(l[i - 1]);
    if (a <= 0 !== b <= 0) out.push(G.lerp(l[i - 1], l[i], a / (a - b)));
  }
  return out.length > 2 ? [...out, out[0]] : [];
};
/** Metres by which the measurements changed a platform; platforms the photographs show. */
const fixed = new Map<Platform, number>();
{
  const off: string[] = [],
    shy: string[] = [];
  for (const [code, l] of Object.entries(measured.stations))
    for (const x of l) {
      const st = built.get(code)!,
        name = byCode.get(code)!.name,
        ends = x.ends.map(([lon, lat]) => G.proj(lon, lat)),
        at0 = G.proj(...x.at);
      const gap = (p: Platform) =>
          Math.abs((at0[0] - p.c[0]) * -p.u[1] + (at0[1] - p.c[1]) * p.u[0]) +
          Math.abs((at0[0] - p.c[0]) * p.u[0] + (at0[1] - p.c[1]) * p.u[1]) / 5,
        i = st.platforms
          .map((p, k) => ({ k, d: gap(p) }))
          .filter((q) => !fixed.has(st.platforms[q.k]))
          .sort((a, b) => a.d - b.d)[0];
      if (!i || i.d > 25) {
        off.push(`${name} ${x.m} m`);
        continue;
      }
      const p = st.platforms[i.k],
        was = p.len,
        sides = st.tracks.filter((t) => t.plats.some((q) => q.i === i.k)),
        done = [false, false];
      for (const t of sides) {
        // both faces: where a switch stops one track, the other may go on
        const reach = reachOf(st, t, [i.k], 12, ends);
        if (reach.some((r) => r.last < 0)) continue;
        const at = ends.map((q) =>
            reach.map(({ tr }) =>
              tr.pts.reduce(
                (m, o) => {
                  const d = G.dist(o.p, q);
                  return d < m.d ? { d, s: o.s } : m;
                },
                { d: Infinity, s: 0 },
              ),
            ),
          ),
          flip = at[0][0].d + at[1][1].d > at[0][1].d + at[1][0].d;
        reach.forEach(({ tr, last }, w) => {
          const e = flip ? 1 - w : w,
            want = at[e][w];
          if (done[w] || want.d > 14) return;
          if (want.s > last + 2) {
            const g = endOf(tr, last, p);
            if (g && carryOn(p, tr, last, want.s - last, g)) done[w] = true;
          } else {
            if (want.s < last - 2) {
              const q = tr.pts.find((o) => o.s >= want.s)!;
              p.rings = p.rings.map((r) => cutAt(r, q)).filter((r) => r.length > 3);
            }
            done[w] = true;
          }
        });
      }
      Object.assign(p, axisOf(p.rings.flat()));
      fixed.set(p, p.len - was);
      if (Math.abs(p.len - x.m) > 6) shy.push(`${name}${p.ref ?? ''} ${Math.round(p.len)}/${x.m}`);
    }
  for (const st of built.values()) for (const p of st.platforms) if (p.src === 'photo') fixed.set(p, p.len);
  console.log(
    `platforms measured on aerial photographs: ${fixed.size}; not found: ${off.join('、') || 'none'}; drawn other than measured: ${shy.join('、') || 'none'}`,
  );
}
// Where the photographs show no platform (under ground, under a building), one drawn shorter than the trains that stand at it
// (data/platform-need.json, worked out from the timetables by platform-need.ts) is carried on along its tracks as far as the next
// switch, level crossing, tunnel mouth or platform allows. An estimate, marked as one.
/** Room left over beyond the longest train, and the most a platform grows at one end, in metres. */
const MARGIN = 8,
  GROW_MAX = 160;
/** Metres to the next track on the platform side below which a platform would be under 2 m wide. */
const ROOMY = 2 * 1.65 + 2;
const needFile = `${root}data/platform-need.json`,
  need: Record<string, Record<string, number>> = existsSync(needFile) ? JSON.parse(readFileSync(needFile, 'utf8')) : {};
const crossingsAt = [...G.nodeTag]
  .filter(([, t]) => t === 'level_crossing' || t === 'crossing')
  .map(([n]) => G.nodePos(n))
  .filter((p): p is V => !!p);
const grown = new Map<Platform, number>(),
  notGrown: string[] = [];
/** The nearest other rail on side `k` of the track at `q`, metres off it. */
const railBeside = (q: Step, k: 1 | -1) =>
  Math.min(
    Infinity,
    ...G.crossSection(q.p, q.d, 25)
      .filter((h) => h.e !== q.e && h.y * k > 1)
      .map((h) => h.y * k),
  );
for (const st of built.values())
  for (const t of st.tracks) {
    const L = need[st.code]?.[t.id];
    if (
      !L ||
      !t.plats.length ||
      t.plats.some((x) => fixed.has(st.platforms[x.i])) ||
      !(measured.unseen[st.code] || G.edges[t.e].st === 't')
    )
      continue;
    const ends = reachOf(
      st,
      t,
      t.plats.map((x) => x.i),
      12,
    );
    if (ends.some((x) => x.last < 0)) continue;
    const drawn = ends[0].last + ends[1].last,
      short = L + MARGIN - drawn;
    if (L <= drawn + 2) continue; // the longest train fits as it is
    const tube = G.edges[t.e].st === 't',
      grow = ends.map(({ tr, last, plat }) => {
        // how wide the platform is just inside its end, and how far it can go on
        const g = endOf(tr, last, st.platforms[plat]);
        if (!g) return null;
        let stop = tr.end === 'switch' ? tr.at - 8 : tr.end === 'end' ? tr.at - 4 : tr.at;
        for (const q of tr.pts) {
          if (q.s <= last + 2 || q.s >= stop) continue;
          if ((q.st === 't') !== tube)
            stop = q.s - 1; // a tunnel mouth
          else if (crossingsAt.some((c) => G.dist(c, q.p) < 6)) stop = q.s - 4;
          else if (st.platforms.some((p) => besides(q, p.rings, 4)))
            stop = q.s - 3; // the next platform
          else if (railBeside(q, g.k) < ROOMY) stop = q.s - 4; // another track comes so close that there is no room for a platform
        }
        return { ...g, room: Math.max(0, Math.min(GROW_MAX, stop - last)) };
      });
    const room = grow.map((g) => g?.room ?? 0),
      add = room.map((r) => Math.min(r, short / 2));
    for (const i of [0, 1]) add[i] += Math.min(room[i] - add[i], short - add[0] - add[1]);
    if (short - add[0] - add[1] > 5)
      notGrown.push(`${byCode.get(st.code)!.name}股${t.id} 差 ${Math.round(short - add[0] - add[1])} m`);
    ends.forEach(({ tr, last, plat }, i) => {
      const g = grow[i];
      if (!g || add[i] < 1) return;
      const p = st.platforms[plat];
      if (carryOn(p, tr, last, add[i], g)) grown.set(p, (grown.get(p) ?? 0) + add[i]);
    });
  }
for (const p of grown.keys()) Object.assign(p, axisOf(p.rings.flat()));
console.log(
  `platforms lengthened for the trains that stop at them: ${grown.size}, ${Math.round([...grown.values()].reduce((a, b) => a + b, 0))} m in all; still short: ${notGrown.join('、') || 'none'}`,
);

// --- platforms are level, so the tracks along them are too: at the height nearest the ground that they have anywhere along the platform
{
  const crossings = [...G.nodeTag]
      .filter(([, t]) => t === 'level_crossing' || t === 'crossing')
      .map(([n]) => G.nodePos(n))
      .filter(Boolean),
    stops = [...built.values()].flatMap((st) => st.tracks.filter((t) => t.plats.length)),
    halt = new Map(stops.map((t) => [t.e, t.x]));
  console.log(
    'tunnel mouths, length of the ramp:',
    G.dig(
      stops.map((t) => t.e),
      (e, s) => {
        const p = G.pointAt(e, s).p;
        return (halt.has(e.id) && Math.abs(halt.get(e.id)! - s) < 170) || crossings.some((c) => G.dist(c, p) < 4);
      },
    ).join('；'),
  );
  const flats: G.Flat[] = [];
  for (const st of built.values()) G.align(st.tracks.filter((t) => t.plats.length).map((t) => t.e));
  G.settle([]);
  for (const st of built.values()) {
    const beside = st.platforms.map((p, i) => {
      const { u, c, len } = p,
        al = (q: V) => (q[0] - c[0]) * u[0] + (q[1] - c[1]) * u[1],
        off = (q: V) => Math.min(...p.rings.flatMap((l) => l.slice(1).map((b, k) => segDist(q, l[k], b))));
      const out: { e: number; s0: number; s1: number }[] = [];
      for (const t of st.tracks)
        if (t.plats.some((x) => x.i === i)) {
          const wide = Math.max(4, off(G.pointAt(G.edges[t.e], t.x).p) + 1.5),
            from = new Map<number, number>([
              [G.edges[t.e].a, t.x],
              [G.edges[t.e].b, G.edges[t.e].len - t.x],
            ]),
            seen = new Set([t.e]),
            q = [...from.keys()];
          for (let k = 0; k < q.length; k++)
            for (const s of G.starts.get(q[k])!) {
              const e = G.edges[s >> 1],
                d = from.get(q[k])!,
                to = G.endNode(s);
              if (d > len) continue;
              seen.add(e.id);
              if (d + e.len < (from.get(to) ?? Infinity)) {
                from.set(to, d + e.len);
                q.push(to);
              }
            }
          for (const id of seen) {
            const e = G.edges[id],
              on: number[] = [];
            for (let k = 0, n = Math.ceil(e.len / 5); k <= n; k++) {
              const s = (e.len * k) / n,
                at = G.pointAt(e, s).p;
              if (Math.abs(al(at)) <= len / 2 && off(at) <= (id === t.e ? wide + 2.5 : wide)) on.push(s);
            }
            if (on.length) out.push({ e: id, s0: on[0], s1: on.at(-1)! });
          }
        }
      return out;
    });
    const low = beside.map((l) =>
      Math.min(
        Infinity,
        ...l.flatMap((f) =>
          [0, 0.25, 0.5, 0.75, 1].map((k) => Math.abs(G.heightAt(G.edges[f.e], f.s0 + (f.s1 - f.s0) * k))),
        ),
      ),
    );
    // platforms that share a track, or are nearly level with each other, or are all off the ground, belong to one floor
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < low.length; i++)
        for (let j = 0; j < low.length; j++)
          if (
            low[j] < low[i] &&
            (low[i] - low[j] <= 3 ||
              low[j] > 0 ||
              st.tracks.some((t) => t.plats.some((x) => x.i === i) && t.plats.some((x) => x.i === j)))
          ) {
            low[i] = low[j];
            again = true;
          }
    }
    beside.forEach((l, i) => {
      for (const f of l) flats.push({ ...f, h: low[i] });
    });
  }
  // banks stay on the ground at level crossings and where there are platforms, yards and tracks that end; tracks side by side rise together
  const down: G.Flat[] = [],
    floor = [...built.values()].flatMap((st) =>
      st.platforms
        .filter((p, i) => {
          const t = st.tracks.find((x) => x.plats.some((y) => y.i === i));
          return !t || G.edges[t.e].st === 'g';
        })
        .map((p) => ({ c: p.c, u: p.u, len: p.len })),
    );
  for (const e of G.edges)
    if (e.st !== 't' && !G.isRamp(e))
      for (let k = 0, n = Math.max(1, Math.ceil(e.len / 6)); k <= n; k++) {
        const s = (e.len * k) / n,
          q = G.pointAt(e, s).p;
        if (
          crossings.some((c) => G.dist(c, q) < 9) ||
          (e.st === 'g' &&
            floor.some((p) => {
              const x = q[0] - p.c[0],
                y = q[1] - p.c[1];
              return Math.abs(x * p.u[0] + y * p.u[1]) < p.len / 2 + 6 && Math.abs(y * p.u[0] - x * p.u[1]) < 30;
            }))
        )
          down.push({ e: e.id, s0: s, s1: s, h: 0 });
      }
  // sidings that end beside a bank stand on it, and go down with it from there
  const minor = (e: G.Edge) => e.cls === 's' || e.cls === 'y',
    raised = new Map<number, number>();
  G.settle([...flats, ...down]);
  for (const [n, on] of G.starts) {
    const e = G.edges[on[0] >> 1];
    if (on.length > 1 || e.st !== 'g' || !minor(e)) continue;
    const { p, d } = G.pointAt(e, on[0] & 1 ? e.len : 0),
      h = Math.max(
        0,
        ...G.crossSection(p, d, 4.7)
          .filter((o) => o.e !== e.id && G.edges[o.e].st === 'g')
          .map((o) => G.heightAt(G.edges[o.e], o.s)),
      );
    if (h > 0.2) raised.set(n, h);
  }
  G.settle([...flats, ...down], raised);
  console.log(`${raised.size} sidings end beside a bank`);
  let again = 0;
  for (let round = 0; round < 12; round++) {
    const more: G.Flat[] = [];
    for (const e of G.edges)
      if (e.st !== 't')
        for (let k = 0, n = Math.max(1, Math.ceil(e.len / 8)); k <= n; k++) {
          const s = (e.len * k) / n,
            h = G.heightAt(e, s);
          if (h < 0.05) continue;
          const { p, d } = G.pointAt(e, s);
          for (const o of G.crossSection(p, d, 5.6)) {
            const f = G.edges[o.e];
            if (o.e === e.id || f.st === 't' || f.cls === 'y' || (f.cls === 'p' && !(minor(e) && e.st === 'g')))
              continue;
            const g = G.heightAt(f, o.s);
            if (h - g > 0.04 && (h - g < 1.6 || e.st === f.st)) more.push({ e: e.id, s0: s, s1: s, h: g });
          }
        }
    if (!more.length) break;
    again += more.length;
    down.push(...more);
    G.settle([...flats, ...down], raised);
  }
  console.log(
    `banks: ${Math.round(G.edges.filter((e) => e.st === 'g').reduce((t, e) => t + (Math.max(G.heightAt(e, 0), G.heightAt(e, e.len), G.heightAt(e, e.len / 2)) > 0.3 ? e.len : 0), 0) / 100) / 10} km of track, ${again} places lowered to the track beside them`,
  );
  for (const st of built.values())
    st.platforms.forEach((p, i) => {
      const t = st.tracks.find((x) => x.plats.some((y) => y.i === i));
      if (t) p.z = G.heightAt(G.edges[t.e], t.x);
    });
}

// --- edges to the normal distance from the rails
{
  const far: string[] = [],
    lost: string[] = [];
  let n = 0;
  for (const st of built.values())
    for (const p of st.platforms) {
      const fit = fitPlatform(p.rings, p.c, p.u, p.len, p.z, p.seeds),
        nm = `${byCode.get(st.code)!.name}${p.ref ?? ''}`;
      if (!fit) {
        lost.push(`${nm} 放不下`);
        continue;
      }
      n++;
      p.rings = [fit.pts];
      if (fit.moved > 3) far.push(`${nm} ${fit.moved.toFixed(1)}`);
      if (fit.lost > 12) lost.push(`${nm} 短 ${Math.round(fit.lost)}/${Math.round(p.len)}`);
    }
  console.log(`platforms of other railways left out: ${others.join('、') || 'none'}`);
  console.log(
    `platforms laid against their tracks: ${n}; moved over 3 m: ${far.join('、') || 'none'}; shortened: ${lost.join('、') || 'none'}`,
  );
}

// --- best running path between neighbours, and the hand-over point ("port") in its longest switch-free stretch
const stopStates = (t: Track, extra = 0): Source[] => [
  { state: t.e * 2, x: t.x, extra },
  { state: t.e * 2 + 1, x: t.x, extra },
];
const penalty = (t: Track) => (t.plats.length ? 0 : 150) + (t.cls === 'm' ? 0 : 120);
const junction = new Set(G.junctions);
interface Port {
  state: number;
  x: number;
}
const ports = new Map<string, Port>(),
  direct = new Map<string, Path>(),
  problems: string[] = [];
const bestPath = (s: string, t: string, km: number) => {
  const S = built.get(s)!,
    T = built.get(t)!,
    limit = (km * 1000 + 3000) * (G.avoid.size ? 20 : 3.5);
  return G.search(
    S.tracks.flatMap((k) => stopStates(k, penalty(k))),
    T.tracks.flatMap((k) => stopStates(k, penalty(k))),
    limit,
  )
    .filter((p) => p !== null)
    .sort((p, q) => p.cost - q.cost)[0];
};
/** Middle of the longest switch-free stretch, away from both stations. */
function portOn(found: Path, usable: (e: number) => boolean = () => true): Port | null {
  const cuts: { at: number; ok: boolean }[] = [{ at: 0, ok: false }];
  let run = -G.progress(found.states[0], found.from);
  found.states.forEach((q, i) => {
    run += G.edges[q >> 1].len;
    const end = i === found.states.length - 1;
    if (end || junction.has(G.endNode(q)) || !usable(q >> 1))
      cuts.push({ at: end ? found.len : run, ok: usable(q >> 1) });
  });
  let best = { score: -1, at: -1 };
  for (let i = 1; i < cuts.length; i++) {
    if (!cuts[i].ok) continue;
    const lo = Math.max(cuts[i - 1].at, found.len * 0.15),
      hi = Math.min(cuts[i].at, found.len * 0.85),
      mid = Math.min(hi, Math.max(lo, found.len / 2));
    const score = Math.min(hi - lo, 600) - Math.abs(mid - found.len / 2) * 0.2;
    if (hi > lo && score > best.score)
      best = { score, at: Math.max(lo + Math.min(20, (hi - lo) / 2), Math.min(hi - Math.min(20, (hi - lo) / 2), mid)) };
  }
  if (best.at < 0) return null;
  let left = best.at + G.progress(found.states[0], found.from);
  for (const q of found.states) {
    const e = G.edges[q >> 1];
    if (left <= e.len) return { state: q, x: q & 1 ? e.len - left : left };
    left -= e.len;
  }
  return null;
}
for (const { a, b, km } of pairs.values())
  for (const [s, t] of [
    [a, b],
    [b, a],
  ]) {
    const found = bestPath(s, t, km);
    if (!found) {
      problems.push(`${byCode.get(s)!.name}→${byCode.get(t)!.name} 找不到進路`);
      continue;
    }
    direct.set(`${s}>${t}`, found);
    const ratio = found.len / (km * 1000);
    if (km > 1 && (ratio > 1.15 || ratio < 0.87))
      problems.push(
        `${byCode.get(s)!.name}→${byCode.get(t)!.name} 圖資 ${(found.len / 1000).toFixed(2)} km，官方 ${km} km`,
      );
    ports.set(`${s}>${t}`, portOn(found) ?? { state: found.states[0], x: found.from });
  }
// --- third and fourth lines: where a section has them, a second hand-over point ("~") lets trains overtake on the way
const laneCount = (p: Path) => {
  let n = 0;
  p.states.forEach((q, i) => {
    const e = G.edges[q >> 1],
      lo = i === 0 ? G.progress(q, p.from) : 0,
      hi = i === p.states.length - 1 ? G.progress(q, p.to) : e.len,
      l = Math.max(0, hi - lo),
      x = (lo + hi) / 2,
      mid = G.pointAt(e, q & 1 ? e.len - x : x);
    n +=
      l *
      (1 +
        G.crossSection(mid.p, mid.d, 32).filter((h) => h.e !== e.id && G.edges[h.e].cls === 'm' && Math.abs(h.y) > 2.5)
          .length);
  });
  return n / p.len;
};
const alt = new Map<string, number>();
/** Here the straightest way south is the single track of the 六家 branch, which trains use both ways; the main line south is the track in the middle. */
const BRANCH = new Set(['1190>1210']);
for (const { a, b, km } of pairs.values()) {
  const p = direct.get(`${a}>${b}`),
    q = direct.get(`${b}>${a}`);
  if (!p || !q || laneCount(p) < 2.75) continue;
  for (const s of [...p.states, ...q.states]) G.avoid.add(s >> 1);
  const main = new Set(G.avoid);
  for (const [s, t] of [
    [a, b],
    [b, a],
  ]) {
    const found = bestPath(s, t, km),
      port =
        found && found.len < direct.get(`${s}>${t}`)!.len * 1.1
          ? portOn(found, (e) => !main.has(e) && G.edges[e].cls === 'm')
          : null;
    if (port) {
      ports.set(`${s}>${t}~`, port);
      alt.set(`${s}>${t}`, port.state >> 1);
    }
    if (port && BRANCH.has(`${s}>${t}`)) {
      const own = ports.get(`${s}>${t}`)!;
      ports.set(`${s}>${t}`, port);
      direct.set(`${s}>${t}`, found!);
      ports.set(`${s}>${t}~`, own);
      ports.set(`${t}>${s}~`, { state: own.state ^ 1, x: own.x });
      alt.set(`${s}>${t}`, own.state >> 1);
      alt.set(`${t}>${s}`, own.state >> 1);
      break;
    }
  }
  G.avoid.clear();
}
console.log(
  'extra lines:',
  [...alt.keys()]
    .map((k) =>
      k
        .split('>')
        .map((c) => byCode.get(c)!.name)
        .join('→'),
    )
    .join('、'),
);

// --- routes inside each station zone
const neighbours = new Map<string, string[]>();
for (const { a, b } of pairs.values()) {
  (neighbours.get(a) ?? neighbours.set(a, []).get(a)!).push(b);
  (neighbours.get(b) ?? neighbours.set(b, []).get(b)!).push(a);
}
type Route = { d: number; s: number[]; from: number; to: number; cost: number; len: number };
const zones = new Map<
  string,
  { in: Record<string, Record<number, Route>>; out: Record<string, Record<number, Route>> }
>();
for (const st of built.values()) {
  const z = { in: {} as Record<string, Record<number, Route>>, out: {} as Record<string, Record<number, Route>> };
  for (const near of neighbours.get(st.code) ?? [])
    for (const nb of [near, `${near}~`])
      for (const way of ['in', 'out'] as const) {
        const port = ports.get((way === 'in' ? `${near}>${st.code}` : `${st.code}>${near}`) + nb.slice(near.length));
        if (!port) continue;
        const targets = st.tracks.flatMap((t) => stopStates(t)),
          res = G.search([port], targets, 60000, way === 'out'),
          table: Record<number, Route> = {};
        st.tracks.forEach((t, i) => {
          const r = [res[2 * i], res[2 * i + 1]].filter((p) => p !== null).sort((p, q) => p.cost - q.cost)[0];
          if (r && (nb === near || r.len < 12000))
            table[t.id] = {
              d: (way === 'in' ? r.states.at(-1)! : r.states[0]) & 1,
              s: r.states,
              from: r.from,
              to: r.to,
              cost: Math.round(r.cost),
              len: r.len,
            };
        });
        z[way][nb] = table;
      }
  // A platform-less "track" that is only another piece of a platform track's route adds nothing.
  st.tracks = st.tracks.filter(
    (t) =>
      t.plats.length ||
      ![...Object.values(z.in), ...Object.values(z.out)].some((tab) =>
        Object.entries(tab).some(
          ([k, r]) =>
            +k !== t.id && st.tracks.find((q) => q.id === +k)?.plats.length && r.s.some((q) => q >> 1 === t.e),
        ),
      ),
  );
  const ids = new Set(st.tracks.map((t) => t.id));
  for (const tab of [...Object.values(z.in), ...Object.values(z.out)])
    for (const k of Object.keys(tab)) if (!ids.has(+k)) delete tab[+k];
  zones.set(st.code, z);
}

// --- the main line is the way through a station that does not turn off at any switch; how often a route does. The two legs of a switch run side by side at first, so the way each heads is taken over 60 m
const heading = (s: number) => {
  const e = G.edges[s >> 1],
    n = Math.min(60, e.len),
    p = G.pointAt(e, s & 1 ? e.len : 0).p,
    q = G.pointAt(e, s & 1 ? e.len - n : n).p;
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
};
const bendAt = (s: number, t: number) => {
  const a = heading(t) - heading(G.rev(s)) - Math.PI;
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
};
const turnsOff = (s: number, t: number) => {
  const l = G.next[s];
  return l.length > 1 && bendAt(s, t) > Math.min(...l.map((x) => bendAt(s, x))) + 0.02;
};
const diverging = (r: Route) =>
  r.s.reduce(
    (n, s, i) => (i ? n + Number(turnsOff(r.s[i - 1], s)) + Number(turnsOff(G.rev(s), G.rev(r.s[i - 1]))) : 0),
    0,
  );
const CROSSOVER = 260; // metres: longer ways round between two tracks in use are sidings
const DIVERGE = 400; // what one such switch counts for when tracks are handed out

// --- write
const r6 = (v: number) => Math.round(v * 1e6) / 1e6,
  r1 = (v: number) => Math.round(v * 10) / 10;
const ll = (p: V) => {
    const [lon, lat] = G.unproj(p);
    return [r6(lon), r6(lat)];
  },
  ll7 = (p: V) => G.unproj(p).map((v) => Math.round(v * 1e7) / 1e7); // a platform edge needs more than the 10 cm of six decimals
function simplify(pts: V[], tol: number): V[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let m = 0,
      k = -1;
    for (let q = i + 1; q < j; q++) {
      const d = segDist(pts[q], pts[i], pts[j]);
      if (d > m) {
        m = d;
        k = q;
      }
    }
    if (m > tol) {
      keep[k] = 1;
      stack.push([i, k], [k, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
export const pathPoints = (p: { states: number[]; from: number; to: number }): V[] => {
  const pts: V[] = [];
  p.states.forEach((s, i) => {
    const e = G.edges[s >> 1],
      a = i === 0 ? p.from : s & 1 ? e.len : 0,
      b = i === p.states.length - 1 ? p.to : s & 1 ? 0 : e.len,
      lo = Math.min(a, b),
      hi = Math.max(a, b);
    const mid = e.pts.filter((_, j) => e.cum[j] > lo && e.cum[j] < hi);
    pts.push(G.pointAt(e, a).p, ...(s & 1 ? mid.reverse() : mid), G.pointAt(e, b).p);
  });
  return pts;
};
const decks: Deck[] = [...built.values()].flatMap((st) =>
  st.platforms.filter((p) => p.z < -1).map((p) => ({ z: p.z, ring: p.rings[0] })),
);
// the tracks that go into every station's file: all that its trains use, and everything near it
const usedBy = new Map(
  stations.map((s) => {
    const base = built.get(s.code)!.base,
      z = zones.get(s.code)!,
      used = new Set<number>();
    for (const tab of [...Object.values(z.in), ...Object.values(z.out)])
      for (const r of Object.values(tab)) r.s.forEach((q) => used.add(q >> 1));
    for (const e of G.edges) if (!used.has(e.id) && e.pts.some((p) => G.dist(p, base) < 900)) used.add(e.id);
    return [s.code, used] as const;
  }),
);
// crossovers out on the line, far from any station: short tracks between two tracks in use. No train is routed over them, but they are there. The hand-over
// point between two stations may lie right beside one, so the other end may be a track of the next station; what meets at both its switches goes along
{
  const drawn = new Set([...usedBy.values()].flatMap((u) => [...u])),
    all = new Set(drawn),
    touching = new Map<number, number[]>();
  for (const e of drawn)
    for (const q of [e * 2, e * 2 + 1]) {
      const n = G.startNode(q);
      (touching.get(n) ?? touching.set(n, []).get(n)!).push(e);
    }
  for (const used of usedBy.values()) {
    const more = new Set<number>(),
      go = (q: number, chain: number[], left: number) => {
        for (const t of G.next[q]) {
          const e = t >> 1;
          if (drawn.has(e)) {
            if (chain.length) {
              const a = G.startNode(chain[0]),
                b = G.startNode(t);
              for (const x of [...chain.map((c) => c >> 1), ...(touching.get(a) ?? []), ...(touching.get(b) ?? [])])
                more.add(x);
            }
            continue;
          }
          if (chain.length < 4 && !chain.some((c) => c >> 1 === e) && G.edges[e].len <= left)
            go(t, [...chain, t], left - G.edges[e].len);
        }
      };
    for (const e of [...used]) for (const q of [e * 2, e * 2 + 1]) go(q, [], CROSSOVER);
    for (const e of more) {
      used.add(e);
      all.add(e);
    }
  }
  console.log(`站間渡線：${all.size - drawn.size} 段軌道補進車站檔`);
}
const shown = new Set([...usedBy.values()].flatMap((u) => [...u])),
  level = crossings(
    shown,
    [...built.values()].flatMap((st) => st.platforms.filter((p) => p.z > -1).map((p) => p.rings[0])),
  );
const line = overhead(
  [...built.values()].flatMap((st) => st.platforms.filter((p) => p.z > -1).map((p) => ({ z: p.z, ring: p.rings[0] }))),
  shown,
  level.road,
);
// tracks lie level beside platforms and over level crossings
const flat = new Map<number, [number, number][]>(),
  lies = (e: number, a: number, b: number) => (flat.get(e) ?? flat.set(e, []).get(e)!).push([a, b]);
for (const [e, x] of level.on) for (const [, s] of x) lies(e, s - 6, s + 6);
for (const st of built.values())
  for (const t of st.tracks)
    for (const { i } of t.plats) {
      const half = st.platforms[i].len / 2 + 25,
        go = (q: number, from: number, left: number, deep: number) => {
          const e = G.edges[q >> 1],
            to = Math.min(e.len, from + left);
          lies(e.id, q & 1 ? e.len - to : from, q & 1 ? e.len - from : to);
          if (to === e.len && deep < 6) for (const n of G.next[q]) go(n, 0, left - (to - from), deep + 1);
        },
        x = t.x;
      go(t.e * 2, x, half, 0);
      go(t.e * 2 + 1, G.edges[t.e].len - x, half, 0);
    }
const cant = cants(flat);
console.log(
  `outer rails raised in curves: ${cant.size} tracks, ${(
    [...cant].reduce((t, [, c]) => {
      let m = 0;
      for (let i = 2; i < c.length; i += 2)
        if (Math.max(Math.abs(c[i + 1]), Math.abs(c[i - 1])) >= 8) m += (c[i] - c[i - 2]) / 10;
      return t + m;
    }, 0) / 1000
  ).toFixed(0)} km, most ${Math.max(...[...cant.values()].flatMap((c) => c.filter((_, i) => i & 1).map(Math.abs)))} mm`,
);
const edgeDone = new Map<number, unknown>(),
  edgeOut = (e: G.Edge) => edgeDone.get(e.id) ?? edgeDone.set(e.id, edgeMade(e)).get(e.id);
const edgeMade = (e: G.Edge) => {
  const s = new Set(e.cum);
  if (e.st === 't' || G.isRamp(e)) {
    for (let x = 60; x < e.len; x += 60) s.add(x);
    for (const x of G.bends(e)) s.add(x);
  } // extra points so slopes are visible on long straight spans
  else {
    // above the ground: a point wherever the slope changes
    const n = Math.max(1, Math.ceil(e.len / 5)),
      h = Array.from({ length: n + 1 }, (_, i) => G.heightAt(e, (e.len * i) / n)),
      keep = (a: number, b: number) => {
        let far = 0.03,
          at = -1;
        for (let i = a + 1; i < b; i++) {
          const d = Math.abs(h[i] - h[a] - ((h[b] - h[a]) * (i - a)) / (b - a));
          if (d > far) {
            far = d;
            at = i;
          }
        }
        if (at < 0) return;
        s.add((e.len * at) / n);
        keep(a, at);
        keep(at, b);
      };
    if (Math.max(...h) > 0.02) keep(0, n);
  }
  const w = space(e, decks);
  const ends = line.ends.get(e.id),
    held = line.hooks.get(e.id) ?? []; // the overhead line: where masts hold it and how far off the middle (both in 0.1 m), and its height at both ends (cm)
  const loose = line.held.get(e.id); // ends of the wire that nothing would hold
  const last = e.st === 'b' ? (G.starts.get(e.a)!.length === 1 ? 1 : 0) + (G.starts.get(e.b)!.length === 1 ? 2 : 0) : 0;
  return {
    c: e.cls,
    t: e.st,
    ...(e.st === 'b' ? { g: G.bridgeKind(e) } : {}),
    ...(last ? { stop: last } : {}),
    ...(ends
      ? {
          k: held.flatMap(([x, o]) => [Math.round(x * 10), o]),
          n: ends.map((h) => Math.round(h * 100)),
          ...(loose ? { h: loose.map(Number) } : {}),
        }
      : {}),
    ...(w ? { w } : {}),
    ...(e.inf ? { inf: 1 } : {}),
    ...(cant.has(e.id) ? { i: cant.get(e.id) } : {}),
    ...(level.on.has(e.id) ? { x: level.on.get(e.id) } : {}),
    p: pack(
      [...e.cum, ...[...s].filter((x) => !e.cum.some((c) => Math.abs(c - x) < 1))]
        .sort((a, b) => a - b)
        .filter(
          (x, i, all) => !i || x === e.len || (x - all[i - 1] > 0.005 && (e.cum.includes(x) || x - all[i - 1] > 1)),
        )
        .map((x) => [...G.unproj(G.pointAt(e, x).p), G.heightAt(e, x)]),
    ),
  };
};

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}stations`, { recursive: true });
// every support goes into the file of the station nearest to it, which is always loaded when it is in view
const overOf = new Map<string, unknown[]>();
for (const q of line.supports) {
  const [lon, lat] = G.unproj(q.p),
    home = stations.reduce<{ d: number; s: (typeof stations)[number] | null }>(
      (b, s) => {
        const [x, y] = G.unproj(built.get(s.code)!.base),
          d = Math.hypot((x - lon) * 0.916, y - lat);
        return d < b.d ? { d, s } : b;
      },
      { d: Infinity, s: null },
    ).s!;
  const n: V = [-q.u[1], q.u[0]],
    [x1, y1] = G.unproj([q.p[0] + n[0] * 20, q.p[1] + n[1] * 20]),
    turn = (Math.atan2(y1 - lat, (x1 - lon) * Math.cos((lat * Math.PI) / 180)) * 180) / Math.PI,
    [bx, by] = ll(built.get(home.code)!.base),
    cm = (v: number) => Math.round(v * 100),
    dm = (v: number) => Math.round(v * 10);
  const to = (l: Support['legs'][number]) =>
    l.to
      ? [
          dm((l.to[0] - q.p[0]) * q.u[0] + (l.to[1] - q.p[1]) * q.u[1]),
          dm((l.to[0] - q.p[0]) * n[0] + (l.to[1] - q.p[1]) * n[1]),
          dm(l.up ?? 0),
        ]
      : [0, 0, 0];
  (overOf.get(home.code) ?? overOf.set(home.code, []).get(home.code)!).push([
    Math.round((lon - bx) * 1e7),
    Math.round((lat - by) * 1e7),
    Math.round(turn * 100),
    dm(q.z),
    Number(q.bridge),
    q.legs.flatMap((l) => [cm(l.y), dm(l.foot), l.kind + (l.beam ? 4 : 0) + (l.tight ? 8 : 0), ...to(l)]),
    q.beams.flat(),
    q.posts.map(cm),
    q.arms.flatMap((a) => [
      cm(a.y + (a.on[2] ? 1 : -1) * lean(cantAt(cant.get(a.on[0]), a.on[1]))),
      cm(a.dz),
      a.from,
      a.off,
    ]),
  ]);
}
// Every switch that a track of the file touches is there in full, with the tracks of other files that meet at it (`more`: their shape only), and those at the other
// ends of these: so all files work out the same turnout, and whichever is loaded first draws its part of it.
const meets = new Map<number, number[]>();
for (const id of shown)
  for (const q of [id * 2, id * 2 + 1]) {
    const n = G.startNode(q);
    (meets.get(n) ?? meets.set(n, []).get(n)!).push(q);
  } // states leaving each node
const partings = new Map<number, { p: number[]; z: number; stem: number; legs: number[]; osm: boolean }>();
for (const n of G.junctions) {
  const ends = meets.get(n);
  if (!ends || ends.length < 3 || G.nodeTag.get(n) === 'railway_crossing') continue;
  const stem = ends.find((q) => {
    const to = G.next[G.rev(q)];
    return to.length >= 2 && ends.every((o) => o === q || to.includes(o));
  });
  if (stem !== undefined)
    partings.set(n, {
      p: ll7(G.nodePos(n)),
      z: r1(G.heightAt(G.edges[stem >> 1], stem & 1 ? G.edges[stem >> 1].len : 0)),
      stem,
      legs: ends.filter((q) => q !== stem),
      osm: G.nodeTag.get(n) === 'switch',
    });
}
function switches(used: Set<number>) {
  const nodes = (ids: Iterable<number>) => new Set([...ids].flatMap((id) => [G.edges[id].a, G.edges[id].b])),
    all = new Set(used),
    mine = nodes(used);
  for (const n of mine) if (partings.has(n)) for (const q of meets.get(n)!) all.add(q >> 1);
  const touched = nodes(all);
  for (const n of touched) if (partings.has(n)) for (const q of meets.get(n)!) all.add(q >> 1);
  return {
    sw: [...touched].flatMap((n) => partings.get(n) ?? []).sort((a, b) => a.stem - b.stem),
    more: [...all].filter((id) => !used.has(id)),
  };
}
{
  const lost = [...meets].filter(([n, q]) => q.length > 2 && !partings.has(n));
  console.log(
    `switches: ${partings.size}; tracks that only cross: ${lost.length}（${lost.map(([n, q]) => `${ll7(G.nodePos(n)).reverse().join(',')} ${G.nodeTag.get(n) ?? '-'} ${q.length}`).join('、')}）`,
  );
}
const levelOf = (code: string) => audit.get(code)?.level ?? '示意';
let bytes = 0;
const yard: Record<string, unknown> = {}; // just enough of every station to assign tracks for a whole day without loading the station files
for (const s of stations) {
  const st = built.get(s.code)!,
    z = zones.get(s.code)!,
    used = usedBy.get(s.code)!;
  const { sw, more } = switches(used);
  const route = (r: Route) => [r.d, r.s, r1(r.from), r1(r.to), r.cost, Math.round(r.len)];
  const tabs = (w: 'in' | 'out') =>
    Object.fromEntries(
      Object.entries(z[w]).map(([nb, tab]) => [
        nb,
        Object.fromEntries(Object.entries(tab).map(([k, r]) => [k, route(r)])),
      ]),
    );
  const file = JSON.stringify({
    code: s.code,
    level: levelOf(s.code),
    issues: audit.get(s.code)?.issues ?? [],
    axis: st.axis.map((v) => +v.toFixed(5)),
    base: ll(st.base),
    tracks: st.tracks.map((t) => {
      const b = ([-1, 1] as const).map((w) => {
        const r = trace(t.e, t.x, w, 600, 50);
        return r.end === 'far' ? -1 : r1(r.at);
      });
      return {
        id: t.id,
        e: t.e,
        x: r1(t.x),
        c: t.cls,
        y: r1(t.y),
        z: r1(G.heightAt(G.edges[t.e], t.x)),
        plats: t.plats.map((p) => [p.i, p.side]),
        ...(t.plats.length && b.some((x) => x >= 0) ? { b } : {}),
      };
    }),
    platforms: st.platforms.map((p) => ({
      ref: p.ref,
      src: p.src,
      z: r1(p.z),
      len: Math.round(p.len),
      ...(grown.has(p) ? { add: Math.round(grown.get(p)!) } : {}),
      ...(fixed.has(p) ? { fix: Math.round(fixed.get(p)!) } : {}),
      p: p.rings[0].map(ll7),
      ...(p.z < -5 ? { b: backs({ z: p.z, ring: p.rings[0] }, decks).map((l) => l.map(ll7)) } : {}),
    })),
    in: tabs('in'),
    out: tabs('out'),
    switches: sw,
    edges: Object.fromEntries([...used].map((id) => [id, edgeOut(G.edges[id])])),
    more: Object.fromEntries(
      more.map((id) => {
        const { w: _, ...e } = edgeOut(G.edges[id]) as { w?: unknown };
        return [id, e];
      }),
    ),
    over: overOf.get(s.code) ?? [],
  });
  const price = (r: Route) => r.cost + DIVERGE * diverging(r);
  const slim = (w: 'in' | 'out') =>
    Object.fromEntries(
      Object.entries(z[w]).map(([nb, tab]) => [
        nb,
        Object.fromEntries(
          Object.entries(tab).map(([k, r]) => [
            k,
            [r.d, Math.round(price(r) - Math.min(...Object.values(tab).map(price)))],
          ]),
        ),
      ]),
    );
  // two "tracks" that are pieces of the same rail cannot hold two trains: a route to one runs over the other
  const clash = st.tracks.flatMap((t) =>
    st.tracks
      .filter(
        (o) =>
          o.id > t.id &&
          [...Object.values(z.in), ...Object.values(z.out)].some(
            (tab) =>
              (tab[t.id] && tab[t.id].s.some((q) => q >> 1 === o.e)) ||
              (tab[o.id] && tab[o.id].s.some((q) => q >> 1 === t.e)),
          ) &&
          G.dist(G.pointAt(G.edges[t.e], t.x).p, G.pointAt(G.edges[o.e], o.x).p) < 260,
      )
      .map((o) => [t.id, o.id]),
  );
  yard[s.code] = {
    t: st.tracks.map((t) => [
      t.cls,
      ...t.plats.map((p) => st.platforms[p.i].ref ?? (st.platforms[p.i].src === 'synthetic' ? '*' : '?')),
    ]),
    in: slim('in'),
    out: slim('out'),
    ...(clash.length ? { x: clash } : {}),
    p: st.tracks.map((t) => ll(G.pointAt(G.edges[t.e], t.x).p)),
  };
  bytes += file.length;
  writeFileSync(`${out}stations/${s.code}.json`, file);
}
const sections = [...pairs.values()]
  .filter(({ a, b }) => direct.has(`${a}>${b}`))
  .map(({ a, b, line, km }) => {
    const p = direct.get(`${a}>${b}`)!,
      back = direct.get(`${b}>${a}`),
      shared = new Set(back?.states.map((q) => q >> 1) ?? []),
      one: [number, number][] = [];
    let at = 0;
    p.states.forEach((q, i) => {
      const e = G.edges[q >> 1],
        lo = i === 0 ? G.progress(q, p.from) : 0,
        hi = i === p.states.length - 1 ? G.progress(q, p.to) : e.len,
        l = Math.max(0, hi - lo);
      if (shared.has(e.id) && e.twin < 0.6) {
        if (one.length && at - one.at(-1)![1] < 30) one.at(-1)![1] = at + l;
        else one.push([at, at + l]);
      }
      at += l;
    });
    // alt: 1 = a→b has a second line, 2 = b→a has one, 4 = it is the same middle track for both
    const x = alt.get(`${a}>${b}`),
      y = alt.get(`${b}>${a}`),
      alts = (x !== undefined ? 1 : 0) + (y !== undefined ? 2 : 0) + (x !== undefined && x === y ? 4 : 0);
    // `one` = stretches that trains of both directions must share; everything else is double or more.
    const solo = one
      .filter(([x, y]) => y - x > 250)
      .map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]);
    return {
      a,
      b,
      line,
      km,
      m: Math.round(p.len),
      single: solo.reduce((t, [x, y]) => t + y - x, 0) > p.len * 0.25,
      one: solo,
      ...(alts ? { alt: alts } : {}),
      p: simplify(pathPoints(p), 4).map(ll),
    };
  });
const network = {
  source: '© OpenStreetMap contributors (ODbL 1.0)；臺鐵開放資料',
  stations: stations.map((s) => ({
    c: s.code,
    n: s.name,
    en: s.en,
    p: ll(built.get(s.code)!.base),
    level: levelOf(s.code),
    ...(SIGNAL.has(s.code) ? { signal: true } : {}),
  })),
  lines,
  sections,
};
writeFileSync(`${out}network.json`, JSON.stringify(network));
writeFileSync(`${out}yard.json`, JSON.stringify(yard));
const roads = JSON.stringify({
  source:
    '平交道名稱、編號、種類：臺鐵公司開放資料；位置與路寬：量測自國土測繪中心正射影像；道路走向 © OpenStreetMap contributors (ODbL 1.0)',
  list: level.list,
}).replace(/\{"n":/g, '\n{"n":');
writeFileSync(`${out}crossings.json`, roads);
console.log(
  `level crossings ${level.list.length} (with barriers ${level.list.filter((c) => c.g).length}), over ${level.list.reduce((t, c) => t + c.t.length, 0)} tracks, ${(roads.length / 1e3).toFixed(0)} kB; width estimated: ${level.list.filter((c) => c.est).length}; things without room: ${level.list.reduce((t, c) => t + (c.x?.length ?? 0), 0)}; left out: ${level.notes.join('、') || 'none'}`,
);
console.log(
  'yard',
  (JSON.stringify(yard).length / 1e3).toFixed(0),
  'kB; shared rails:',
  Object.entries(yard)
    .filter(([, y]) => (y as { x?: unknown }).x)
    .map(([c, y]) => byCode.get(c)!.name + JSON.stringify((y as { x: unknown }).x))
    .join(' '),
);

// --- report
const total = [...zones].flatMap(([c, z]) =>
  (['in', 'out'] as const).flatMap((w) =>
    Object.entries(z[w]).map(([nb, tab]) => ({
      c,
      nb,
      w,
      n: Object.keys(tab).length,
      of: built.get(c)!.tracks.length,
      plat: built.get(c)!.tracks.filter((t) => t.plats.length && tab[t.id]).length,
    })),
  ),
);
console.log(
  `stations ${stations.length}, sections ${sections.length}/${pairs.size} (single ${sections.filter((s) => s.single).length}), tracks ${[...built.values()].reduce((t, s) => t + s.tracks.length, 0)}, station files ${(bytes / 1e6).toFixed(1)} MB, network ${(JSON.stringify(network).length / 1e3).toFixed(0)} kB`,
);
console.log('problems:', problems.join('；') || 'none');
console.log(
  'warnings:',
  [...built.values()]
    .filter((s) => s.warn.length)
    .map((s) => `${byCode.get(s.code)!.name} ${s.warn}`)
    .join('；') || 'none',
);
console.log(
  'directions with no platform track reachable:',
  total
    .filter((t) => !t.plat && !SIGNAL.has(t.c))
    .map((t) => `${byCode.get(t.c)!.name}${t.w}${byCode.get(t.nb)!.name}`)
    .join('、') || 'none',
);
console.log(
  'single sections:',
  [...new Set(sections.filter((s) => s.single).map((s) => s.line))]
    .map(
      (l) =>
        `${l} ${sections
          .filter((s) => s.single && s.line === l)
          .map((s) => byCode.get(s.a)!.name + '-' + byCode.get(s.b)!.name)
          .join(',')}`,
    )
    .join(' | '),
);
await import('./grade.ts');
