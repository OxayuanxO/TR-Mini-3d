// Builds data/rail: the national network (macro view) and one file per station with tracks, platforms and every legal route (micro view).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as G from './track-graph.ts';
import type { V, Source, Hit, Path } from './track-graph.ts';

const root = new URL('../../', import.meta.url).pathname, out = `${root}data/rail/`;
const stationsRaw = G.readRaw('stations.json') as { stationCode: string; stationName: string; stationEName: string; gps: string }[];
const mileage = G.readRaw('mileage.json') as { lineName: string; fkSta: string; staMil: string }[];
const audit = new Map((JSON.parse(readFileSync(`${root}data/station-audit.json`, 'utf8')).stations as { code: string; level: string; issues: string[] }[]).map((r) => [r.code, r]));
const SIGNAL = new Set(['5170']); // 枋野: passing loop on the single-track South-link Line, no passengers
const stations = stationsRaw.filter((s) => s.stationCode !== '1001' && (audit.get(s.stationCode)?.level !== '未停靠' || SIGNAL.has(s.stationCode)))
  .map((s) => { const [lat, lon] = s.gps.split(' ').map(Number); return { code: s.stationCode, name: s.stationName, en: s.stationEName, lon, lat, p: G.proj(lon, lat) }; });
const byCode = new Map(stations.map((s) => [s.code, s]));

// --- adjacency from the official mileage tables
const LINES = ['西部幹線', '西部幹線 (海線)', '東部幹線', '南迴線', '成追線', '內灣線', '六家線', '集集線', '沙崙線', '平溪線', '深澳線', '蘇澳新-蘇澳'];
const lines = LINES.map((name) => ({ name, stops: mileage.filter((m) => m.lineName === name && byCode.has(m.fkSta)).map((m) => [m.fkSta, +m.staMil] as [string, number]).sort((a, b) => a[1] - b[1]) }));
const pairs = new Map<string, { a: string; b: string; line: string; km: number }>();
for (const l of lines) for (let i = 1; i < l.stops.length; i++) {
  const [a, x] = l.stops[i - 1], [b, y] = l.stops[i];
  if (!pairs.has(`${a}-${b}`) && !pairs.has(`${b}-${a}`)) pairs.set(`${a}-${b}`, { a, b, line: l.name, km: +(y - x).toFixed(2) });
}

// --- station tracks and platforms
interface Track { id: number; e: number; x: number; cls: string; plats: { i: number; side: string }[]; y: number }
interface Platform { ref: string | null; src: 'osm' | 'synthetic'; pts: V[]; z: number; c: V; len: number }
interface Station { code: string; tracks: Track[]; platforms: Platform[]; axis: V; base: V; warn: string[] }
const axisOf = (pts: V[]): { u: V; c: V; len: number } => {
  let best: [number, V, V] = [0, pts[0], pts[1]];
  for (const a of pts) for (const b of pts) { const d = G.dist(a, b); if (d > best[0]) best = [d, a, b]; }
  const [len, a, b] = best;
  return { u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], c: G.lerp(a, b, 0.5), len };
};
const COMPASS = ['東', '東北', '北', '西北', '西', '西南', '南', '東南'];
const compass = (d: V) => COMPASS[(Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 4)) + 8) % 8];
const segDist = (p: V, a: V, b: V) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };

const owner = new Map<number, string>(); // platform index → station
G.platforms.forEach((p, i) => {
  const { c } = axisOf(p.pts);
  let best = '', d = 420;
  for (const s of stations) { const v = G.dist(c, s.p); if (v < d) { d = v; best = s.code; } }
  if (best) owner.set(i, best);
});

function buildStation(s: typeof stations[number]): Station {
  const tracks: Track[] = [], platforms: Platform[] = [], warn: string[] = [];
  const add = (h: Hit, i: number, side: string) => {
    const e = G.edges[h.e], same = tracks.find((t) => t.e === h.e);
    if (same) { if (!same.plats.some((p) => p.i === i)) same.plats.push({ i, side }); const best = same.plats.map((p) => platforms[p.i]).sort((a, b) => b.len - a.len)[0]; if (best === platforms[i]) same.x = h.s; return; }
    tracks.push({ id: 0, e: h.e, x: h.s, cls: e.cls, plats: [{ i, side }], y: 0 });
  };
  const own = [...owner].filter(([, c]) => c === s.code).map(([i]) => G.platforms[i]);
  for (const p of own) {
    const { u, c, len } = axisOf(p.pts), n: V = [-u[1], u[0]];
    if (len < 15) continue;
    const found: { h: Hit; side: string }[] = [];
    for (const tol of [4.5, 8]) {
      if (found.length) break;
      for (const off of [0, 0.2, -0.2, 0.35, -0.35]) {
        if (found.length >= 2) break;
        const o: V = [c[0] + u[0] * off * len, c[1] + u[1] * off * len], ys: number[] = [];
        for (let i = 0; i < p.pts.length - 1; i++) { // closed rings repeat their first point; open lines (platform edges) must stay open
          const a = p.pts[i], b = p.pts[i + 1], da = (a[0] - o[0]) * u[0] + (a[1] - o[1]) * u[1], db = (b[0] - o[0]) * u[0] + (b[1] - o[1]) * u[1];
          if ((da <= 0) === (db <= 0)) continue;
          const q = G.lerp(a, b, da / (da - db));
          ys.push((q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1]);
        }
        if (!ys.length) ys.push(0);
        const lo = Math.min(...ys), hi = Math.max(...ys), hits = G.crossSection(o, u, 40), mid = (lo + hi) / 2;
        const left = hits.filter((h) => h.y > mid && h.y < hi + tol)[0], right = hits.filter((h) => h.y < mid && h.y > lo - tol).at(-1);
        for (const [h, side] of [[left, compass(n)], [right, compass([-n[0], -n[1]])]] as [Hit | undefined, string][]) if (h && !found.some((f) => f.side === side)) {
          const e = G.edges[h.e], at = e.len > 60 ? Math.max(Math.min(h.s - (h.along ? 1 : -1) * off * len, e.len - 5), 5) : h.s; // back to the platform centre
          found.push({ h: { ...h, s: at }, side });
        }
      }
    }
    if (!found.length) continue;
    let pts = p.pts;
    if (G.dist(pts[0], pts.at(-1)!) > 1) { // drawn as a line: give it a 3 m width on the side away from the track
      const t = G.pointAt(G.edges[found[0].h.e], found[0].h.s).p, away = Math.sign((c[0] - t[0]) * n[0] + (c[1] - t[1]) * n[1]) || 1;
      pts = [...pts, ...[...pts].reverse().map((q): V => [q[0] + n[0] * 3 * away, q[1] + n[1] * 3 * away]), pts[0]];
    }
    const i = platforms.push({ ref: G.platformNo(p.tags), src: 'osm', pts, z: 0, c, len }) - 1;
    for (const f of found) add(f.h, i, f.side);
    platforms[i].z = G.heightAt(G.edges[found[0].h.e], found[0].h.s);
  }
  // Nearest running line gives the station axis (and stands in when OSM has no platform).
  const base: V = platforms.length ? [platforms.reduce((t, p) => t + p.c[0], 0) / platforms.length, platforms.reduce((t, p) => t + p.c[1], 0) / platforms.length] : s.p;
  let near: { d: number; e: number; i: number } | null = null;
  for (const e of G.edges) if (e.cls === 'm') for (let i = 1; i < e.pts.length; i++) { const d = segDist(base, e.pts[i - 1], e.pts[i]); if (!near || d < near.d) near = { d, e: e.id, i }; }
  const ne = G.edges[near!.e], a = ne.pts[near!.i - 1], b = ne.pts[near!.i], l = G.dist(a, b), axis: V = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: V = [-axis[1], axis[0]];
  if (near!.d > 250) warn.push(`離軌道 ${near!.d.toFixed(0)} m`);
  const cross = G.crossSection(base, axis, 60).filter((h) => 'ms'.includes(G.edges[h.e].cls));
  if (!platforms.length && !SIGNAL.has(s.code)) {
    const main = cross.filter((h) => G.edges[h.e].cls === 'm').filter((h, _, all) => Math.abs(h.y - all.reduce((m, q) => (Math.abs(q.y) < Math.abs(m.y) ? q : m)).y) < 25);
    const make = (lo: number, hi: number): number => {
      const L = 75, P = (x: number, y: number): V => [base[0] + axis[0] * x + n[0] * y, base[1] + axis[1] * x + n[1] * y], pts = [P(-L, lo), P(L, lo), P(L, hi), P(-L, hi), P(-L, lo)];
      return platforms.push({ ref: null, src: 'synthetic', pts, z: G.heightAt(G.edges[main[0].e], main[0].s), c: P(0, (lo + hi) / 2), len: 2 * L }) - 1;
    };
    const lo = main[0], hi = main.at(-1)!;
    if (main.length >= 2 && main[1].y - main[0].y > 6.5) { const i = make(main[0].y + 1.7, main[1].y - 1.7); add(main[0], i, compass([-n[0], -n[1]])); add(main[1], i, compass(n)); }
    else if (main.length) { add(lo, make(lo.y - 5.2, lo.y - 1.7), compass(n)); if (hi !== lo) add(hi, make(hi.y + 1.7, hi.y + 5.2), compass([-n[0], -n[1]])); }
  }
  // Tracks between or beside the platforms that trains can pass through.
  const lat = (p: V) => (p[0] - base[0]) * n[0] + (p[1] - base[1]) * n[1], known = tracks.map((t) => lat(G.pointAt(G.edges[t.e], t.x).p)), lo = Math.min(0, ...known) - 14, hi = Math.max(0, ...known) + 14;
  for (const h of cross) if (h.y > lo && h.y < hi && !tracks.some((t) => t.e === h.e) && !known.some((y) => Math.abs(y - h.y) < 2)) tracks.push({ id: 0, e: h.e, x: h.s, cls: G.edges[h.e].cls, plats: [], y: 0 });
  for (const t of tracks) t.y = lat(G.pointAt(G.edges[t.e], t.x).p);
  tracks.sort((p, q) => p.y - q.y).forEach((t, i) => { t.id = i; });
  if (!tracks.length) warn.push('沒有股道');
  return { code: s.code, tracks, platforms, axis, base, warn };
}
const built = new Map(stations.map((s) => [s.code, buildStation(s)]));

// --- platforms are level, so the tracks along them are too: at the height nearest the ground that they have anywhere along the platform
{
  const flats: G.Flat[] = [];
  for (const st of built.values()) G.align(st.tracks.filter((t) => t.plats.length).map((t) => t.e));
  for (const st of built.values()) {
    const beside = st.platforms.map((p, i) => {
      const { u, c, len } = axisOf(p.pts), al = (q: V) => (q[0] - c[0]) * u[0] + (q[1] - c[1]) * u[1], off = (q: V) => Math.min(...p.pts.slice(1).map((b, k) => segDist(q, p.pts[k], b)));
      const out: { e: number; s0: number; s1: number }[] = [];
      for (const t of st.tracks) if (t.plats.some((x) => x.i === i)) {
        const wide = Math.max(4, off(G.pointAt(G.edges[t.e], t.x).p) + 1.5), from = new Map<number, number>([[G.edges[t.e].a, t.x], [G.edges[t.e].b, G.edges[t.e].len - t.x]]), seen = new Set([t.e]), q = [...from.keys()];
        for (let k = 0; k < q.length; k++) for (const s of G.starts.get(q[k])!) { const e = G.edges[s >> 1], d = from.get(q[k])!, to = G.endNode(s); if (d > len) continue; seen.add(e.id); if (d + e.len < (from.get(to) ?? Infinity)) { from.set(to, d + e.len); q.push(to); } }
        for (const id of seen) { const e = G.edges[id], on: number[] = []; for (let k = 0, n = Math.ceil(e.len / 5); k <= n; k++) { const s = (e.len * k) / n, at = G.pointAt(e, s).p; if (Math.abs(al(at)) <= len / 2 && off(at) <= wide) on.push(s); } if (on.length) out.push({ e: id, s0: on[0], s1: on.at(-1)! }); }
      }
      return out;
    });
    const low = beside.map((l) => Math.min(Infinity, ...l.flatMap((f) => [0, 0.25, 0.5, 0.75, 1].map((k) => Math.abs(G.heightAt(G.edges[f.e], f.s0 + (f.s1 - f.s0) * k))))));
    // platforms that share a track, or are nearly level with each other, or are all off the ground, belong to one floor
    for (let again = true; again;) { again = false; for (let i = 0; i < low.length; i++) for (let j = 0; j < low.length; j++) if (low[j] < low[i] && (low[i] - low[j] <= 3 || low[j] > 0 || st.tracks.some((t) => t.plats.some((x) => x.i === i) && t.plats.some((x) => x.i === j)))) { low[i] = low[j]; again = true; } }
    beside.forEach((l, i) => { for (const f of l) flats.push({ ...f, h: low[i] }); });
  }
  G.settle(flats);
  for (const st of built.values()) st.platforms.forEach((p, i) => { const t = st.tracks.find((x) => x.plats.some((y) => y.i === i)); if (t) p.z = G.heightAt(G.edges[t.e], t.x); });
}

// --- best running path between neighbours, and the hand-over point ("port") in its longest switch-free stretch
const stopStates = (t: Track, extra = 0): Source[] => [{ state: t.e * 2, x: t.x, extra }, { state: t.e * 2 + 1, x: t.x, extra }];
const penalty = (t: Track) => (t.plats.length ? 0 : 150) + (t.cls === 'm' ? 0 : 120);
const junction = new Set(G.junctions);
interface Port { state: number; x: number }
const ports = new Map<string, Port>(), direct = new Map<string, Path>(), problems: string[] = [];
const bestPath = (s: string, t: string, km: number) => {
  const S = built.get(s)!, T = built.get(t)!, limit = (km * 1000 + 3000) * (G.avoid.size ? 20 : 3.5);
  return G.search(S.tracks.flatMap((k) => stopStates(k, penalty(k))), T.tracks.flatMap((k) => stopStates(k, penalty(k))), limit).filter((p) => p !== null).sort((p, q) => p.cost - q.cost)[0];
};
/** Middle of the longest switch-free stretch, away from both stations. */
function portOn(found: Path, usable: (e: number) => boolean = () => true): Port | null {
  const cuts: { at: number; ok: boolean }[] = [{ at: 0, ok: false }];
  let run = -G.progress(found.states[0], found.from);
  found.states.forEach((q, i) => { run += G.edges[q >> 1].len; const end = i === found.states.length - 1; if (end || junction.has(G.endNode(q)) || !usable(q >> 1)) cuts.push({ at: end ? found.len : run, ok: usable(q >> 1) }); });
  let best = { score: -1, at: -1 };
  for (let i = 1; i < cuts.length; i++) {
    if (!cuts[i].ok) continue;
    const lo = Math.max(cuts[i - 1].at, found.len * 0.15), hi = Math.min(cuts[i].at, found.len * 0.85), mid = Math.min(hi, Math.max(lo, found.len / 2));
    const score = Math.min(hi - lo, 600) - Math.abs(mid - found.len / 2) * 0.2;
    if (hi > lo && score > best.score) best = { score, at: Math.max(lo + Math.min(20, (hi - lo) / 2), Math.min(hi - Math.min(20, (hi - lo) / 2), mid)) };
  }
  if (best.at < 0) return null;
  let left = best.at + G.progress(found.states[0], found.from);
  for (const q of found.states) { const e = G.edges[q >> 1]; if (left <= e.len) return { state: q, x: q & 1 ? e.len - left : left }; left -= e.len; }
  return null;
}
for (const { a, b, km } of pairs.values()) for (const [s, t] of [[a, b], [b, a]]) {
  const found = bestPath(s, t, km);
  if (!found) { problems.push(`${byCode.get(s)!.name}→${byCode.get(t)!.name} 找不到進路`); continue; }
  direct.set(`${s}>${t}`, found);
  const ratio = found.len / (km * 1000);
  if (km > 1 && (ratio > 1.15 || ratio < 0.87)) problems.push(`${byCode.get(s)!.name}→${byCode.get(t)!.name} 圖資 ${(found.len / 1000).toFixed(2)} km，官方 ${km} km`);
  ports.set(`${s}>${t}`, portOn(found) ?? { state: found.states[0], x: found.from });
}
// --- third and fourth lines: where a section has them, a second hand-over point ("~") lets trains overtake on the way
const laneCount = (p: Path) => { let n = 0; p.states.forEach((q, i) => { const e = G.edges[q >> 1], lo = i === 0 ? G.progress(q, p.from) : 0, hi = i === p.states.length - 1 ? G.progress(q, p.to) : e.len, l = Math.max(0, hi - lo), x = (lo + hi) / 2, mid = G.pointAt(e, q & 1 ? e.len - x : x); n += l * (1 + G.crossSection(mid.p, mid.d, 32).filter((h) => h.e !== e.id && G.edges[h.e].cls === 'm' && Math.abs(h.y) > 2.5).length); }); return n / p.len; };
const alt = new Map<string, number>();
for (const { a, b, km } of pairs.values()) {
  const p = direct.get(`${a}>${b}`), q = direct.get(`${b}>${a}`);
  if (!p || !q || laneCount(p) < 2.75) continue;
  for (const s of [...p.states, ...q.states]) G.avoid.add(s >> 1);
  const main = new Set(G.avoid);
  for (const [s, t] of [[a, b], [b, a]]) {
    const found = bestPath(s, t, km), port = found && found.len < direct.get(`${s}>${t}`)!.len * 1.1 ? portOn(found, (e) => !main.has(e) && G.edges[e].cls === 'm') : null;
    if (port) { ports.set(`${s}>${t}~`, port); alt.set(`${s}>${t}`, port.state >> 1); }
  }
  G.avoid.clear();
}
console.log('extra lines:', [...alt.keys()].map((k) => k.split('>').map((c) => byCode.get(c)!.name).join('→')).join('、'));

// --- routes inside each station zone
const neighbours = new Map<string, string[]>();
for (const { a, b } of pairs.values()) { (neighbours.get(a) ?? neighbours.set(a, []).get(a)!).push(b); (neighbours.get(b) ?? neighbours.set(b, []).get(b)!).push(a); }
type Route = { d: number; s: number[]; from: number; to: number; cost: number; len: number };
const zones = new Map<string, { in: Record<string, Record<number, Route>>; out: Record<string, Record<number, Route>> }>();
for (const st of built.values()) {
  const z = { in: {} as Record<string, Record<number, Route>>, out: {} as Record<string, Record<number, Route>> };
  for (const near of neighbours.get(st.code) ?? []) for (const nb of [near, `${near}~`]) for (const way of ['in', 'out'] as const) {
    const port = ports.get((way === 'in' ? `${near}>${st.code}` : `${st.code}>${near}`) + nb.slice(near.length));
    if (!port) continue;
    const targets = st.tracks.flatMap((t) => stopStates(t)), res = G.search([port], targets, 60000, way === 'out'), table: Record<number, Route> = {};
    st.tracks.forEach((t, i) => {
      const r = [res[2 * i], res[2 * i + 1]].filter((p) => p !== null).sort((p, q) => p.cost - q.cost)[0];
      if (r && (nb === near || r.len < 12000)) table[t.id] = { d: (way === 'in' ? r.states.at(-1)! : r.states[0]) & 1, s: r.states, from: r.from, to: r.to, cost: Math.round(r.cost), len: r.len };
    });
    z[way][nb] = table;
  }
  // A platform-less "track" that is only another piece of a platform track's route adds nothing.
  st.tracks = st.tracks.filter((t) => t.plats.length || ![...Object.values(z.in), ...Object.values(z.out)].some((tab) => Object.entries(tab).some(([k, r]) => +k !== t.id && st.tracks.find((q) => q.id === +k)?.plats.length && r.s.some((q) => q >> 1 === t.e))));
  const ids = new Set(st.tracks.map((t) => t.id));
  for (const tab of [...Object.values(z.in), ...Object.values(z.out)]) for (const k of Object.keys(tab)) if (!ids.has(+k)) delete tab[+k];
  zones.set(st.code, z);
}

// --- write
const r6 = (v: number) => Math.round(v * 1e6) / 1e6, r1 = (v: number) => Math.round(v * 10) / 10;
const ll = (p: V) => { const [lon, lat] = G.unproj(p); return [r6(lon), r6(lat)]; };
function simplify(pts: V[], tol: number): V[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) { const [i, j] = stack.pop()!; let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const d = segDist(pts[q], pts[i], pts[j]); if (d > m) { m = d; k = q; } } if (m > tol) { keep[k] = 1; stack.push([i, k], [k, j]); } }
  return pts.filter((_, i) => keep[i]);
}
export const pathPoints = (p: { states: number[]; from: number; to: number }): V[] => {
  const pts: V[] = [];
  p.states.forEach((s, i) => {
    const e = G.edges[s >> 1], a = i === 0 ? p.from : s & 1 ? e.len : 0, b = i === p.states.length - 1 ? p.to : s & 1 ? 0 : e.len, lo = Math.min(a, b), hi = Math.max(a, b);
    const mid = e.pts.filter((_, j) => e.cum[j] > lo && e.cum[j] < hi);
    pts.push(G.pointAt(e, a).p, ...(s & 1 ? mid.reverse() : mid), G.pointAt(e, b).p);
  });
  return pts;
};
const edgeOut = (e: G.Edge) => {
  const s = new Set(e.cum);
  if (e.st !== 'g') { for (let x = 60; x < e.len; x += 60) s.add(x); for (const x of G.bends(e)) s.add(x); } // extra points so slopes are visible on long straight spans
  return { c: e.cls, t: e.st, ...(e.inf ? { inf: 1 } : {}), p: [...s].sort((a, b) => a - b).map((x) => [...ll(G.pointAt(e, x).p), r1(G.heightAt(e, x))]) };
};

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}stations`, { recursive: true });
const levelOf = (code: string) => audit.get(code)?.level ?? '示意';
let bytes = 0;
const yard: Record<string, unknown> = {}; // just enough of every station to assign tracks for a whole day without loading the station files
for (const s of stations) {
  const st = built.get(s.code)!, z = zones.get(s.code)!, used = new Set<number>();
  for (const tab of [...Object.values(z.in), ...Object.values(z.out)]) for (const r of Object.values(tab)) r.s.forEach((q) => used.add(q >> 1));
  for (const e of G.edges) if (!used.has(e.id) && e.pts.some((p) => G.dist(p, st.base) < 900)) used.add(e.id);
  const sw = G.junctions.filter((n) => G.nodeTag.get(n) !== 'railway_crossing' && G.dist(G.nodePos(n), st.base) < 2500).flatMap((n) => {
    const ends = [...used].flatMap((id) => [id * 2, id * 2 + 1]).filter((q) => G.startNode(q) === n); // states leaving the node
    const stem = ends.find((q) => { const to = G.next[G.rev(q)]; return to.length >= 2 && ends.every((o) => o === q || to.includes(o)); });
    return stem === undefined ? [] : [{ p: ll(G.nodePos(n)), z: r1(G.heightAt(G.edges[stem >> 1], stem & 1 ? G.edges[stem >> 1].len : 0)), stem, legs: ends.filter((q) => q !== stem), osm: G.nodeTag.get(n) === 'switch' }];
  });
  const route = (r: Route) => [r.d, r.s, r1(r.from), r1(r.to), r.cost, Math.round(r.len)];
  const tabs = (w: 'in' | 'out') => Object.fromEntries(Object.entries(z[w]).map(([nb, tab]) => [nb, Object.fromEntries(Object.entries(tab).map(([k, r]) => [k, route(r)]))]));
  const file = JSON.stringify({
    code: s.code, level: levelOf(s.code), issues: audit.get(s.code)?.issues ?? [], axis: st.axis.map((v) => +v.toFixed(5)), base: ll(st.base),
    tracks: st.tracks.map((t) => ({ id: t.id, e: t.e, x: r1(t.x), c: t.cls, y: r1(t.y), z: r1(G.heightAt(G.edges[t.e], t.x)), plats: t.plats.map((p) => [p.i, p.side]) })),
    platforms: st.platforms.map((p) => ({ ref: p.ref, src: p.src, z: r1(p.z), len: Math.round(p.len), p: p.pts.map(ll) })),
    in: tabs('in'), out: tabs('out'), switches: sw, edges: Object.fromEntries([...used].map((id) => [id, edgeOut(G.edges[id])])),
  });
  const slim = (w: 'in' | 'out') => Object.fromEntries(Object.entries(z[w]).map(([nb, tab]) => [nb, Object.fromEntries(Object.entries(tab).map(([k, r]) => [k, [r.d, Math.round(r.cost - Math.min(...Object.values(tab).map((q) => q.cost)))]]))]));
  // two "tracks" that are pieces of the same rail cannot hold two trains: a route to one runs over the other
  const clash = st.tracks.flatMap((t) => st.tracks.filter((o) => o.id > t.id && [...Object.values(z.in), ...Object.values(z.out)].some((tab) => (tab[t.id] && tab[t.id].s.some((q) => q >> 1 === o.e)) || (tab[o.id] && tab[o.id].s.some((q) => q >> 1 === t.e))) && G.dist(G.pointAt(G.edges[t.e], t.x).p, G.pointAt(G.edges[o.e], o.x).p) < 260).map((o) => [t.id, o.id]));
  yard[s.code] = { t: st.tracks.map((t) => [t.cls, ...t.plats.map((p) => st.platforms[p.i].ref ?? (st.platforms[p.i].src === 'synthetic' ? '*' : '?'))]), in: slim('in'), out: slim('out'), ...(clash.length ? { x: clash } : {}), p: st.tracks.map((t) => ll(G.pointAt(G.edges[t.e], t.x).p)) };
  bytes += file.length;
  writeFileSync(`${out}stations/${s.code}.json`, file);
}
const sections = [...pairs.values()].filter(({ a, b }) => direct.has(`${a}>${b}`)).map(({ a, b, line, km }) => {
  const p = direct.get(`${a}>${b}`)!, back = direct.get(`${b}>${a}`), shared = new Set(back?.states.map((q) => q >> 1) ?? []), one: [number, number][] = [];
  let at = 0;
  p.states.forEach((q, i) => {
    const e = G.edges[q >> 1], lo = i === 0 ? G.progress(q, p.from) : 0, hi = i === p.states.length - 1 ? G.progress(q, p.to) : e.len, l = Math.max(0, hi - lo);
    if (shared.has(e.id) && e.twin < 0.6) { if (one.length && at - one.at(-1)![1] < 30) one.at(-1)![1] = at + l; else one.push([at, at + l]); }
    at += l;
  });
  // alt: 1 = a→b has a second line, 2 = b→a has one, 4 = it is the same middle track for both
  const x = alt.get(`${a}>${b}`), y = alt.get(`${b}>${a}`), alts = (x !== undefined ? 1 : 0) + (y !== undefined ? 2 : 0) + (x !== undefined && x === y ? 4 : 0);
  // `one` = stretches that trains of both directions must share; everything else is double or more.
  const solo = one.filter(([x, y]) => y - x > 250).map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]);
  return { a, b, line, km, m: Math.round(p.len), single: solo.reduce((t, [x, y]) => t + y - x, 0) > p.len * 0.25, one: solo, ...(alts ? { alt: alts } : {}), p: simplify(pathPoints(p), 4).map(ll) };
});
const network = { source: '© OpenStreetMap contributors (ODbL 1.0)；臺鐵開放資料', stations: stations.map((s) => ({ c: s.code, n: s.name, en: s.en, p: ll(built.get(s.code)!.base), level: levelOf(s.code), ...(SIGNAL.has(s.code) ? { signal: true } : {}) })), lines, sections };
writeFileSync(`${out}network.json`, JSON.stringify(network));
writeFileSync(`${out}yard.json`, JSON.stringify(yard));
console.log('yard', (JSON.stringify(yard).length / 1e3).toFixed(0), 'kB; shared rails:', Object.entries(yard).filter(([, y]) => (y as { x?: unknown }).x).map(([c, y]) => byCode.get(c)!.name + JSON.stringify((y as { x: unknown }).x)).join(' '));

// --- report
const total = [...zones].flatMap(([c, z]) => (['in', 'out'] as const).flatMap((w) => Object.entries(z[w]).map(([nb, tab]) => ({ c, nb, w, n: Object.keys(tab).length, of: built.get(c)!.tracks.length, plat: built.get(c)!.tracks.filter((t) => t.plats.length && tab[t.id]).length }))));
console.log(`stations ${stations.length}, sections ${sections.length}/${pairs.size} (single ${sections.filter((s) => s.single).length}), tracks ${[...built.values()].reduce((t, s) => t + s.tracks.length, 0)}, station files ${(bytes / 1e6).toFixed(1)} MB, network ${(JSON.stringify(network).length / 1e3).toFixed(0)} kB`);
console.log('problems:', problems.join('；') || 'none');
console.log('warnings:', [...built.values()].filter((s) => s.warn.length).map((s) => `${byCode.get(s.code)!.name} ${s.warn}`).join('；') || 'none');
console.log('directions with no platform track reachable:', total.filter((t) => !t.plat && !SIGNAL.has(t.c)).map((t) => `${byCode.get(t.c)!.name}${t.w}${byCode.get(t.nb)!.name}`).join('、') || 'none');
console.log('single sections:', [...new Set(sections.filter((s) => s.single).map((s) => s.line))].map((l) => `${l} ${sections.filter((s) => s.single && s.line === l).map((s) => byCode.get(s.a)!.name + '-' + byCode.get(s.b)!.name).join(',')}`).join(' | '));
await import('./grade.ts');
