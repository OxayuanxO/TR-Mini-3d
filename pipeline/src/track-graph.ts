// Directed track graph from OpenStreetMap: trains may only move between tracks without an acute reversal.
import { existsSync, readFileSync } from 'node:fs';
import { ease } from './curves.ts';

export type V = [number, number];
export type Tags = Record<string, string>;
interface Way {
  id: number;
  tags: Tags;
  refs: number[];
}
export interface Edge {
  id: number;
  a: number;
  b: number;
  pts: V[];
  cum: number[];
  len: number;
  cls: 'm' | 's' | 'c' | 'y' | 'p';
  st: 'g' | 'b' | 't';
  layer: number;
  /** Not in OSM: inferred from the timetable, or taken from a track diagram. */ inf: boolean;
  wrongF: number;
  wrongB: number;
  twin: number;
  /** Has an overhead line. */ wire: boolean;
}
export interface Hit {
  e: number;
  s: number;
  y: number;
  along: boolean;
}
export interface Path {
  states: number[];
  from: number;
  to: number;
  cost: number;
  len: number;
}

const raw = new URL('../../raw/', import.meta.url).pathname;
export const readRaw = (f: string) => JSON.parse(readFileSync(raw + f, 'utf8').replace(/^﻿/, ''));
const R = Math.PI / 180;
/** Sinusoidal projection in metres around 121°E: lengths and angles stay within 1 % across Taiwan. */
export const proj = (lon: number, lat: number): V => [(lon - 121) * Math.cos(lat * R) * 111320, (lat - 23.7) * 110800];
export const unproj = ([x, y]: V): V => {
  const lat = y / 110800 + 23.7;
  return [x / (Math.cos(lat * R) * 111320) + 121, lat];
};
export const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

const osm = readRaw('rail-osm.json') as {
  tracks: Way[];
  platforms: Way[];
  platformRelations: { id: number; tags: Tags; members: { type: string; ref: number; role: string }[] }[];
  relationWays: Way[];
  nodes: Record<string, V>;
  tagged: { id: number; tags: Tags }[];
};
const pos = new Map<number, V>(Object.entries(osm.nodes).map(([k, [lon, lat]]) => [+k, proj(lon, lat)]));
export const nodeTag = new Map(osm.tagged.map((n) => [n.id, n.tags.railway]));
export const nodePos = (n: number) => pos.get(n)!;

// TRA tracks: 1067 mm, or untagged gauge touching one.
const rail = osm.tracks.filter((w) => w.tags.railway === 'rail');
const tra = rail.filter(
  (w) => w.tags.gauge?.includes('1067') && !/糖/.test((w.tags.operator ?? '') + (w.tags.name ?? '')),
);
const touched = new Set(tra.flatMap((w) => w.refs));
let rest = rail.filter(
  (w) => !w.tags.gauge && !/高鐵|高速|捷運|糖/.test((w.tags.name ?? '') + (w.tags.operator ?? '')),
);
for (let grew = true; grew;) {
  const add = new Set(rest.filter((w) => w.refs.some((r) => touched.has(r))));
  grew = add.size > 0;
  for (const w of add) {
    tra.push(w);
    w.refs.forEach((r) => touched.add(r));
  }
  rest = rest.filter((w) => !add.has(w));
}
const traIds = new Set(tra.map((w) => w.id));
/** Other railways (HSR, metro, sugar), used only to reject their platforms. */
export const otherRail = osm.tracks
  .filter((w) => w.tags.railway === 'rail' && !traIds.has(w.id))
  .map((w) => w.refs.map((r) => pos.get(r)).filter((p): p is V => !!p));

// --- crossovers that OSM lacks but the timetable proves must exist (see infer-crossovers.ts), or that a published track diagram shows
export interface Inferred {
  station: string;
  from: V;
  to: V;
  why: string;
}
const inferredFile = new URL('../../data/inferred-crossovers.json', import.meta.url);
export const inferred: Inferred[] = existsSync(inferredFile)
  ? (JSON.parse(readFileSync(inferredFile, 'utf8')) as Inferred[])
  : [];
let nextId = -1;
const spliced: { id: number; w: Way }[] = [];
for (const x of inferred) {
  const on: Way[] = [],
    ends = [x.from, x.to].map(([lon, lat]) => {
      const p = proj(lon, lat);
      let best: { d: number; w: Way; i: number; q: V } | null = null;
      for (const w of tra)
        for (let i = 1; i < w.refs.length; i++) {
          const a = pos.get(w.refs[i - 1]),
            b = pos.get(w.refs[i]);
          if (
            !a ||
            !b ||
            Math.min(a[0], b[0]) > p[0] + 5 ||
            Math.max(a[0], b[0]) < p[0] - 5 ||
            Math.min(a[1], b[1]) > p[1] + 5 ||
            Math.max(a[1], b[1]) < p[1] - 5
          )
            continue;
          const l = dist(a, b) || 1,
            t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l))),
            q = lerp(a, b, t),
            d = dist(p, q);
          if (d < 1.5 && (!best || d < best.d)) best = { d, w, i, q };
        }
      if (!best) return null;
      const id = nextId--;
      pos.set(id, best.q);
      best.w.refs.splice(best.i, 0, id);
      spliced.push({ id, w: best.w });
      on.push(best.w);
      return id;
    });
  if (ends[0] !== null && ends[1] !== null)
    tra.push({
      id: nextId--,
      tags: {
        railway: 'rail',
        service: 'crossover',
        inferred: 'yes',
        ...(on.every((w) => w.tags.tunnel === 'yes') ? { tunnel: 'yes', layer: on[0].tags.layer ?? '-1' } : {}),
      },
      refs: [ends[0]!, ends[1]!],
    });
  else console.warn(`推估渡線無法接上軌道：${x.station}`);
}

// --- tracks put where the official aerial photographs show the rails (data/track-calibration.json: centimetres east and north for each map node,
// and points between two nodes where the map draws a straight line through a bend)
interface Calibration {
  nodes: Record<string, [number, number]>;
  between: Record<string, number[]>;
  /** Nodes that the map shares between tracks which run side by side: by way, those it does not pass. */ apart?: Record<
    string,
    number[]
  >;
}
const calibrationFile = new URL('../../data/track-calibration.json', import.meta.url);
/** Where the map draws a node that has been moved. */
export const drawn = new Map<number, V>();
export let calibrated = false;
const shifts = new Map<string, { p: V; v: V }[]>(),
  SHIFT_CELL = 60,
  noteShift = (p: V, q: V) => {
    const k = `${Math.floor(p[0] / SHIFT_CELL)},${Math.floor(p[1] / SHIFT_CELL)}`;
    (shifts.get(k) ?? shifts.set(k, []).get(k)!).push({ p, v: [q[0] - p[0], q[1] - p[1]] });
  };
/** A place drawn on the map, moved as far as the tracks around it have been: platforms are drawn beside the tracks and go with them. */
export function withTracks(p: V): V {
  const cx = Math.floor(p[0] / SHIFT_CELL),
    cy = Math.floor(p[1] / SHIFT_CELL);
  let w = 0,
    x = 0,
    y = 0,
    near = Infinity;
  for (let i = -1; i < 2; i++)
    for (let j = -1; j < 2; j++)
      for (const s of shifts.get(`${cx + i},${cy + j}`) ?? []) {
        const d = dist(p, s.p);
        if (d > 40) continue;
        near = Math.min(near, d);
        const k = 1 / (d * d + 9) ** 2;
        w += k;
        x += s.v[0] * k;
        y += s.v[1] * k;
      }
  const k = Math.max(0, Math.min(1, (24 - near) / 12)) / (w || 1); // what stands further away belongs to another railway
  return [p[0] + x * k, p[1] + y * k];
}
if (existsSync(calibrationFile) && !process.env.UNCALIBRATED) {
  const c = JSON.parse(readFileSync(calibrationFile, 'utf8')) as Calibration,
    moved = new Set(spliced.map((s) => s.id)),
    was = (n: number) => drawn.get(n) ?? pos.get(n)!;
  calibrated = true;
  for (const w of tra) {
    const not = c.apart?.[w.id];
    if (not) w.refs = w.refs.filter((r) => !not.includes(r));
  }
  for (const [k, [x, y]] of Object.entries(c.nodes)) {
    const p = pos.get(+k);
    if (!p) continue;
    drawn.set(+k, p);
    pos.set(+k, [p[0] + x / 100, p[1] + y / 100]);
  }
  for (const w of tra) {
    const refs: number[] = [],
      on = w.refs.filter((r) => pos.has(r));
    for (let i = 0; i < on.length; i++) {
      refs.push(on[i]);
      if (on[i] < 0 && moved.has(on[i])) continue; // up to the next node of the map, with the ends of inferred crossovers in between
      let j = i + 1;
      while (j < on.length && moved.has(on[j])) j++;
      if (j >= on.length) {
        for (let k = i + 1; k < on.length; k++) refs.push(on[k]);
        break;
      }
      const a = on[i],
        b = on[j],
        A = was(a),
        B = was(b),
        l = dist(A, B) || 1,
        f = c.between[`${a}_${b}`],
        g = f ? null : c.between[`${b}_${a}`],
        pts: { t: number; p: V; id: number }[] = [];
      const add = (q: number[], back: boolean) => {
        for (let k = 0; k < q.length; k += 3) {
          const t = back ? 1 - q[k] : q[k],
            p = lerp(A, B, t);
          pts.push({ t, p: [p[0] + q[k + 1] / 100, p[1] + q[k + 2] / 100], id: nextId-- });
        }
      };
      if (f) add(f, false);
      else if (g) add(g, true);
      pts.sort((x, y) => x.t - y.t);
      const line = [{ t: 0, p: pos.get(a)! }, ...pts, { t: 1, p: pos.get(b)! }];
      for (let k = i + 1; k < j; k++) {
        const t = dist(A, was(on[k])) / l;
        let q = 1;
        while (q < line.length - 1 && line[q].t < t) q++;
        const u = (t - line[q - 1].t) / (line[q].t - line[q - 1].t || 1);
        if (!drawn.has(on[k])) drawn.set(on[k], pos.get(on[k])!);
        pts.push({ t, p: lerp(line[q - 1].p, line[q].p, Math.max(0, Math.min(1, u))), id: on[k] });
      }
      for (const q of pts.sort((x, y) => x.t - y.t)) {
        pos.set(q.id, q.p);
        refs.push(q.id);
      }
      for (let k = 1; k < line.length; k++) {
        const u = line[k - 1],
          v = line[k],
          n = Math.max(1, Math.ceil((l * (v.t - u.t)) / 8));
        for (let o = 0; o < n; o++) {
          const t = u.t + ((v.t - u.t) * o) / n;
          noteShift(lerp(A, B, t), lerp(u.p, v.p, o / n));
        }
      }
      i = j - 1;
    }
    w.refs = refs;
  }
}

// --- tracks that the map ends right beside another one, without joining them: there is a switch, only the last metre is missing
{
  const near = 1.3,
    most = 30,
    steep = Math.cos(25 * R),
    times = new Map<number, number>(),
    grid = new Map<string, { w: Way; i: number }[]>(),
    C = 20,
    joined: string[] = [];
  for (const w of tra) {
    w.refs = w.refs.filter((r, i) => pos.has(r) && r !== w.refs[i - 1]);
    w.refs.forEach((r, i) => times.set(r, (times.get(r) ?? 0) + (i && i < w.refs.length - 1 ? 2 : 1)));
    for (let i = 1; i < w.refs.length; i++) {
      const a = pos.get(w.refs[i - 1])!,
        b = pos.get(w.refs[i])!,
        n = Math.ceil(dist(a, b) / 8) || 1,
        seen = new Set<string>();
      for (let k = 0; k <= n; k++) {
        const q = lerp(a, b, k / n),
          key = `${Math.floor(q[0] / C)},${Math.floor(q[1] / C)}`;
        if (!seen.has(key)) {
          seen.add(key);
          (grid.get(key) ?? grid.set(key, []).get(key)!).push({ w, i });
        }
      }
    }
  }
  const loose = tra
    .flatMap((w) =>
      w.refs.length < 2
        ? []
        : [
            { w, first: true, n: w.refs[0] },
            { w, first: false, n: w.refs.at(-1)! },
          ],
    )
    .filter((x) => times.get(x.n) === 1);
  for (const { w, first, n } of loose) {
    const p = pos.get(n)!;
    if (times.get(n) !== 1 || loose.filter((o) => dist(pos.get(o.n)!, p) < 6).length > 3) continue; // the tracks of a roundhouse end side by side around its turntable
    const line = (first ? [...w.refs].reverse() : w.refs).map((r) => pos.get(r)!);
    let k = line.length - 2;
    while (k > 0 && dist(line[k], p) < 5) k--;
    const l = dist(line[k], p) || 1,
      u: V = [(p[0] - line[k][0]) / l, (p[1] - line[k][1]) / l];
    let best: { d: number; w: Way; a: number; b: number } | null = null;
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const g of grid.get(`${Math.floor(p[0] / C) + i},${Math.floor(p[1] / C) + j}`) ?? []) {
          if (g.w === w) continue;
          const a = pos.get(g.w.refs[g.i - 1])!,
            b = pos.get(g.w.refs[g.i])!,
            m = dist(a, b) || 1,
            t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (m * m))),
            d = dist(p, lerp(a, b, t));
          if (d < near && Math.abs((b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1]) / m > steep && (!best || d < best.d))
            best = { d, w: g.w, a: g.w.refs[g.i - 1], b: g.w.refs[g.i] };
        }
    if (!best) continue;
    const o = best.w.refs,
      say = (what: string) =>
        joined.push(
          `${unproj(p)
            .map((v) => v.toFixed(5))
            .join(',')} ${what}`,
        );
    const end = [o[0], o.at(-1)!].find((r) => times.get(r) === 1 && dist(pos.get(r)!, p) < 2);
    if (end !== undefined) {
      const from = pos.get(end === o[0] ? o[1] : o.at(-2)!)!,
        m = dist(from, pos.get(end)!) || 1;
      if (((pos.get(end)![0] - from[0]) * u[0] + (pos.get(end)![1] - from[1]) * u[1]) / m > 0) continue;
      /* side by side, not end to end */ w.refs[first ? 0 : w.refs.length - 1] = end;
      times.set(end, 2);
      times.set(n, 0);
      say('two ends');
      continue;
    }
    // where the track, going straight on, meets the other one; behind its end if it has crossed it
    let hit: { t: number; at: number; p: V } | null = null;
    for (let i = 1; i < o.length; i++) {
      const a = pos.get(o[i - 1])!,
        b = pos.get(o[i])!,
        x = b[0] - a[0],
        y = b[1] - a[1],
        D = u[0] * y - u[1] * x;
      if (Math.abs(D) < 1e-6 || Math.min(dist(a, p), dist(b, p)) > most + dist(a, b)) continue;
      const t = ((a[0] - p[0]) * y - (a[1] - p[1]) * x) / D,
        v = ((a[0] - p[0]) * u[1] - (a[1] - p[1]) * u[0]) / D;
      if (v >= 0 && v <= 1 && Math.abs(t) <= most && (!hit || Math.abs(t) < Math.abs(hit.t)))
        hit = { t, at: i, p: lerp(a, b, v) };
    }
    if (!hit) {
      if (best.d > 0.7) continue;
      const i = o.findIndex(
          (r, j) => j > 0 && ((o[j - 1] === best!.a && r === best!.b) || (o[j - 1] === best!.b && r === best!.a)),
        ),
        a = pos.get(o[i - 1])!,
        b = pos.get(o[i])!,
        m = dist(a, b) || 1,
        t = Math.max(0.01, Math.min(0.99, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (m * m)));
      hit = { t: 0, at: i, p: lerp(a, b, t) };
    }
    const nearNode = [o[hit.at - 1], o[hit.at]].find((r) => dist(pos.get(r)!, hit!.p) < 0.5);
    while (hit.t < 0 && w.refs.length > 2 && dist(pos.get(first ? w.refs[1] : w.refs.at(-2)!)!, p) < -hit.t + 1)
      w.refs.splice(first ? 1 : -2, 1);
    if (nearNode !== undefined) w.refs[first ? 0 : w.refs.length - 1] = nearNode;
    else {
      pos.set(n, hit.p);
      o.splice(hit.at, 0, n);
    }
    times.set(n, 3);
    say(`${best.d.toFixed(2)} m, ${hit.t.toFixed(1)} m on`);
  }
  if (joined.length) console.log(`ends of tracks joined to the one beside them: ${joined.join('、')}`);
}

// --- contract ways into edges between junctions
interface Seg {
  /** Electrified: 1 yes, -1 no, 0 not said. */ el: 1 | 0 | -1;
  a: number;
  b: number;
  cls: Edge['cls'];
  st: Edge['st'];
  layer: number;
  inf: boolean;
  used: boolean;
}
const CLS: Record<string, Edge['cls']> = { siding: 's', crossover: 'c', yard: 'y', spur: 'p', alley: 'p' };
const at = new Map<number, Seg[]>();
for (const w of tra)
  for (let i = 1; i < w.refs.length; i++) {
    const [a, b] = [w.refs[i - 1], w.refs[i]],
      t = w.tags;
    if (!pos.has(a) || !pos.has(b) || a === b) continue;
    const st = t.tunnel === 'yes' ? 't' : t.bridge && t.bridge !== 'no' ? 'b' : 'g';
    const g: Seg = {
      el: t.electrified === 'contact_line' ? 1 : t.electrified ? -1 : 0,
      a,
      b,
      cls: t.service ? (CLS[t.service] ?? 'p') : /industrial|military/.test(t.usage ?? '') ? 'p' : 'm',
      st,
      layer: Math.abs(parseInt(t.layer ?? '1') || 1),
      inf: t.inferred === 'yes',
      used: false,
    };
    for (const n of [a, b]) (at.get(n) ?? at.set(n, []).get(n)!).push(g);
  }
const isBreak = (n: number) => {
  const g = at.get(n)!;
  return g.length !== 2 || g[0].cls !== g[1].cls || g[0].st !== g[1].st;
};
/** Some OSM ways double back on themselves (nodes in the wrong order): keep only points that move forward along the chord. */
function untangle(pts: V[]): V[] {
  const back = pts.some(
    (p, i) =>
      i > 1 &&
      (p[0] - pts[i - 1][0]) * (pts[i - 1][0] - pts[i - 2][0]) +
        (p[1] - pts[i - 1][1]) * (pts[i - 1][1] - pts[i - 2][1]) <
        0,
  );
  if (!back) return pts;
  const a = pts[0],
    b = pts.at(-1)!,
    l = dist(a, b) || 1,
    at = (p: V) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l;
  let far = 0;
  return pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const x = at(p);
    if (x <= far + 1 || x >= l - 1) return false;
    far = x;
    return true;
  });
}
/** A track that the map draws a second time between the same two switches, less than half a metre away. */
const twice = (a: number, b: number, pts: V[]): Edge | undefined => {
  const near = (p: V, l: V[]) =>
    Math.min(
      ...l.slice(1).map((q, i) => {
        const o = l[i],
          d = dist(o, q) || 1,
          t = Math.max(0, Math.min(1, ((p[0] - o[0]) * (q[0] - o[0]) + (p[1] - o[1]) * (q[1] - o[1])) / (d * d)));
        return dist(p, lerp(o, q, t));
      }),
    );
  const along = (l: V[], other: V[]) =>
    l.slice(1).every((q, i) => {
      const n = Math.ceil(dist(l[i], q) / 2) || 1;
      for (let k = 0; k <= n; k++) if (near(lerp(l[i], q, k / n), other) > 0.5) return false;
      return true;
    });
  return a === b
    ? undefined
    : edges.find(
        (e) => ((e.a === a && e.b === b) || (e.a === b && e.b === a)) && along(pts, e.pts) && along(e.pts, pts),
      );
};
export const edges: Edge[] = [];
const unsaid: number[] = [],
  double: string[] = [];
for (const n of at.keys())
  if (isBreak(n))
    for (const first of at.get(n)!) {
      if (first.used) continue;
      const ids = [n];
      let g = first,
        cur = n,
        yes = 0,
        no = 0;
      for (;;) {
        g.used = true;
        {
          const l = dist(pos.get(g.a)!, pos.get(g.b)!);
          if (g.el === 1) yes += l;
          else if (g.el === -1) no += l;
        }
        cur = g.a === cur ? g.b : g.a;
        ids.push(cur);
        if (isBreak(cur)) break;
        g = at.get(cur)!.find((x) => x !== g)!;
      }
      const pts = untangle(ids.map((i) => pos.get(i)!)),
        cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
      const same = twice(n, cur, pts);
      if (same) {
        if (same.cls === 'm') same.cls = first.cls;
        same.wire ||= yes > no;
        double.push(
          `${unproj(pts[0])
            .map((v) => v.toFixed(5))
            .join(',')} ${cum.at(-1)!.toFixed(0)} m`,
        );
        continue;
      }
      edges.push({
        id: edges.length,
        a: n,
        b: cur,
        pts,
        cum,
        len: cum.at(-1)!,
        cls: first.cls,
        st: first.st,
        layer: first.layer,
        inf: first.inf,
        wrongF: 0,
        wrongB: 0,
        twin: 0,
        wire: yes > no,
      });
      if (!yes && !no) unsaid.push(edges.length - 1);
    }
if (double.length) console.log(`tracks that the map draws twice: ${double.join('、')}`);
{
  // two tracks that leave a switch almost as one and then cross each other: the map parts them too early. Each goes straight to where it is clear of the other
  const ends = new Map<number, { e: Edge; back: boolean }[]>();
  for (const e of edges)
    for (const back of [false, true]) {
      const n = back ? e.b : e.a;
      (ends.get(n) ?? ends.set(n, []).get(n)!).push({ e, back });
    }
  const walk = ({ e, back }: { e: Edge; back: boolean }, s: number) => pointAt(e, back ? e.len - s : s).p,
    crossed: string[] = [];
  for (const [n, list] of ends)
    for (let i = 0; i < list.length; i++)
      for (let j = 0; j < i; j++) {
        const A = list[i],
          B = list[j],
          o = pos.get(n)!,
          most = Math.min(40, A.e.len, B.e.len);
        if (A.e === B.e || most < 4) continue;
        const a = walk(A, 4),
          b = walk(B, 4);
        if (dist(a, b) > 1.2) continue;
        let wrong = 0,
          side = 0;
        const seen: number[] = [];
        for (let s = 1; s <= most; s++) {
          const p = walk(A, s),
            q = walk(B, s),
            u = walk(A, Math.min(A.e.len, s + 0.5)),
            v = walk(A, s - 0.5),
            l = dist(u, v) || 1,
            y = ((u[0] - v[0]) * (q[1] - p[1]) - (u[1] - v[1]) * (q[0] - p[0])) / l;
          seen.push(y);
          if (Math.abs(y) > 0.5) {
            side = Math.sign(y);
            break;
          }
        }
        seen.forEach((y, k) => {
          if (side && y * side < -0.005) wrong = k + 1;
        });
        if (!wrong) continue;
        for (const { e, back } of [A, B]) {
          const keep = e.pts.filter(
            (_, k) => k === 0 || k === e.pts.length - 1 || (back ? e.len - e.cum[k] : e.cum[k]) > wrong + 1,
          );
          if (keep.length === e.pts.length) continue;
          e.pts = keep;
          e.cum = [0];
          for (let k = 1; k < keep.length; k++) e.cum.push(e.cum[k - 1] + dist(keep[k - 1], keep[k]));
          e.len = e.cum.at(-1)!;
        }
        crossed.push(
          `${unproj(o)
            .map((v) => v.toFixed(5))
            .join(',')} ${wrong} m`,
        );
      }
  if (crossed.length) console.log(`tracks that crossed just after their switch: ${crossed.join('、')}`);
}
if (!process.env.CORNERS) {
  // `CORNERS=1` keeps the straight pieces of the map, to compare
  const before = edges.reduce((t, e) => t + e.pts.length - 2, 0),
    t0 = performance.now(),
    r = ease(edges, pos, (e) => calibrated && e.st !== 't'),
    m = r.moved.sort((a, b) => a - b);
  console.log(
    `curves: ${before} corners of the map became ${r.corners} points on smooth lines, ${(m[Math.floor(m.length / 2)] * 100).toFixed(1)} cm from the measured ones in the middle, 99 % within ${(m[Math.floor(m.length * 0.99)] * 100).toFixed(0)} cm, most ${r.most.toFixed(2)} m at ${unproj(
      r.where,
    )
      .map((v) => v.toFixed(5))
      .join(',')} (${((performance.now() - t0) / 1000).toFixed(1)} s)`,
  );
}
{
  // where the map does not say, a track between two with an overhead line has one too
  const live = new Set<number>();
  for (const e of edges)
    if (e.wire) {
      live.add(e.a);
      live.add(e.b);
    }
  for (const i of unsaid) edges[i].wire = live.has(edges[i].a) && live.has(edges[i].b);
}

export function pointAt(e: Edge, s: number): { p: V; d: V } {
  let i = 1;
  while (i < e.cum.length - 1 && e.cum[i] < s) i++;
  const l = e.cum[i] - e.cum[i - 1] || 1,
    a = e.pts[i - 1],
    b = e.pts[i];
  return { p: lerp(a, b, Math.max(0, Math.min(1, (s - e.cum[i - 1]) / l))), d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}

// --- spatial index of track segments
const CELL = 150,
  grid = new Map<string, Set<number>>(); // value = edge * 65536 + segment
for (const e of edges)
  for (let i = 1; i < e.pts.length; i++) {
    const n = Math.ceil((e.cum[i] - e.cum[i - 1]) / 60) || 1;
    for (let j = 0; j <= n; j++) {
      const [x, y] = lerp(e.pts[i - 1], e.pts[i], j / n),
        k = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
      (grid.get(k) ?? grid.set(k, new Set()).get(k)!).add(e.id * 65536 + i);
    }
  }
/** Tracks crossing the line through `p` perpendicular to unit vector `u`; y > 0 is to the left of `u`. */
export function crossSection(p: V, u: V, range: number): Hit[] {
  const out: Hit[] = [],
    seen = new Set<number>(),
    n: V = [-u[1], u[0]],
    r = Math.ceil(range / CELL) + 1,
    cx = Math.floor(p[0] / CELL),
    cy = Math.floor(p[1] / CELL);
  for (let i = -r; i <= r; i++)
    for (let j = -r; j <= r; j++)
      for (const key of grid.get(`${cx + i},${cy + j}`) ?? []) {
        if (seen.has(key)) continue;
        seen.add(key);
        const e = edges[Math.floor(key / 65536)],
          k = key % 65536,
          a = e.pts[k - 1],
          b = e.pts[k];
        const da = (a[0] - p[0]) * u[0] + (a[1] - p[1]) * u[1],
          db = (b[0] - p[0]) * u[0] + (b[1] - p[1]) * u[1];
        if (da <= 0 === db <= 0) continue;
        const t = da / (da - db),
          q = lerp(a, b, t),
          y = (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
        if (Math.abs(y) <= range && Math.abs(db - da) > 0.7 * (e.cum[k] - e.cum[k - 1]))
          out.push({ e: e.id, s: e.cum[k - 1] + t * (e.cum[k] - e.cum[k - 1]), y, along: db > da });
      }
  return out.sort((a, b) => a.y - b.y);
}

// --- keep-left running: a running line with another running line on its left is the wrong one for that direction
for (const e of edges)
  if (e.cls === 'm') {
    const n = Math.max(1, Math.min(40, Math.round(e.len / 60)));
    let f = 0,
      b = 0,
      tw = 0; // the middle of three tracks is second choice both ways, so trains keep to the outer one
    for (let i = 0; i < n; i++) {
      const { p, d } = pointAt(e, (e.len * (i + 0.5)) / n),
        near = crossSection(p, d, 30).filter((h) => h.e !== e.id && edges[h.e].cls === 'm' && Math.abs(h.y) > 2.5);
      const left = near.some((h) => h.y > 0),
        right = near.some((h) => h.y < 0);
      f += left ? (right ? 0.4 : 1) : 0;
      b += right ? (left ? 0.4 : 1) : 0;
      if (left || right) tw++;
    }
    e.wrongF = f / n;
    e.wrongB = b / n;
    e.twin = tw / n;
  }

// --- states: edge * 2 + (0 forwards a→b, 1 backwards b→a)
export const rev = (s: number) => s ^ 1;
export const endNode = (s: number) => (s & 1 ? edges[s >> 1].a : edges[s >> 1].b);
export const startNode = (s: number) => endNode(rev(s));
const leaving = (s: number): V => {
  const e = edges[s >> 1],
    n = Math.min(12, e.len),
    p = pos.get(startNode(s))!,
    q = pointAt(e, s & 1 ? e.len - n : n).p,
    l = dist(p, q) || 1;
  return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
};
export const starts = new Map<number, number[]>();
for (const e of edges)
  for (const s of [e.id * 2, e.id * 2 + 1]) {
    const n = startNode(s);
    (starts.get(n) ?? starts.set(n, []).get(n)!).push(s);
  }
const MAX_TURN = Math.cos(35 * R);
export const next: number[][] = edges
  .flatMap((e) => [e.id * 2, e.id * 2 + 1])
  .map((s) => {
    const back = leaving(rev(s)),
      cand = (starts.get(endNode(s)) ?? [])
        .filter((t) => t !== rev(s))
        .map((t) => {
          const l = leaving(t);
          return { t, c: -(l[0] * back[0] + l[1] * back[1]) };
        })
        .filter((x) => x.c > MAX_TURN)
        .sort((x, y) => y.c - x.c);
    // On a plain crossing (no switch) a train can only go straight on.
    return (nodeTag.get(endNode(s)) === 'railway_crossing' ? cand.slice(0, 1) : cand).map((x) => x.t);
  });
export const junctions = [...starts].filter(([, s]) => s.length >= 3).map(([n]) => n);

const BASE = { m: 1, s: 1.25, c: 1.25, y: 3, p: 6 },
  FIXED = { m: 0, s: 20, c: 120, y: 150, p: 600 };
/** Edges to keep away from while looking for a second line. */
export const avoid = new Set<number>();
const unit = (s: number) => {
  const e = edges[s >> 1];
  return (avoid.has(e.id) ? 8 : 1) * BASE[e.cls] * (1 + 1.5 * (s & 1 ? e.wrongB : e.wrongF));
};
/** Distance already covered on the edge when at arc position `x` travelling in state `s`. */
export const progress = (s: number, x: number) => (s & 1 ? edges[s >> 1].len - x : x);

export interface Source {
  state: number;
  x: number;
  extra?: number;
}
/** Cheapest legal path from any source to each target position. With `backward`, sources are ends and paths are returned in travel order. */
export function search(
  sources: Source[],
  targets: Source[],
  limit: number,
  backward = false,
): ((Path & { source: number; target: number }) | null)[] {
  const dir = (s: number) => (backward ? rev(s) : s),
    cost = (s: number) => unit(dir(s)); // expand along rev(states), priced in travel direction
  const best = new Map<number, number>(),
    prev = new Map<number, number>(),
    origin = new Map<number, number>(),
    heap: [number, number][] = [];
  const push = (c: number, s: number) => {
    let i = heap.push([c, s]) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let m = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const want = new Map<number, number[]>();
  targets.forEach((t, i) => {
    const s = dir(t.state);
    (want.get(s) ?? want.set(s, []).get(s)!).push(i);
  });
  const out: ((Path & { source: number; target: number }) | null)[] = targets.map(() => null);
  const offer = (i: number, c: number, tail: number, s: number, src: number) => {
    const total = c + (targets[i].extra ?? 0);
    if (out[i] && out[i]!.cost <= total) return;
    const chain = [s];
    for (let q: number | undefined = tail; q !== undefined && q !== -1; q = prev.get(q)) chain.push(q);
    chain.reverse();
    const states = backward ? chain.map(rev).reverse() : chain,
      A = backward ? targets[i] : sources[src],
      B = backward ? sources[src] : targets[i];
    let len = 0;
    states.forEach((q, j) => {
      const e = edges[q >> 1];
      len += (j === states.length - 1 ? progress(q, B.x) : e.len) - (j === 0 ? progress(q, A.x) : 0);
    });
    out[i] = { states, from: A.x, to: B.x, cost: total, len, source: src, target: i };
  };
  sources.forEach((src, i) => {
    const s = dir(src.state),
      done = progress(s, src.x),
      c = src.extra ?? 0;
    for (const t of want.get(s) ?? []) {
      const d = progress(s, targets[t].x) - done;
      if (d >= 0) offer(t, c + d * cost(s), -1, s, i);
    }
    const total = c + (edges[s >> 1].len - done) * cost(s);
    if (total < (best.get(s) ?? Infinity)) {
      best.set(s, total);
      origin.set(s, i);
      prev.set(s, -1);
      push(total, s);
    }
  });
  while (heap.length) {
    const [c, s] = pop();
    if (c > (best.get(s) ?? Infinity) || c > limit) continue;
    for (const t of next[s]) {
      const enter = c + FIXED[edges[t >> 1].cls];
      for (const w of want.get(t) ?? []) offer(w, enter + progress(t, targets[w].x) * cost(t), s, t, origin.get(s)!);
      const total = enter + edges[t >> 1].len * cost(t);
      if (total < (best.get(t) ?? Infinity)) {
        best.set(t, total);
        prev.set(t, s);
        origin.set(t, origin.get(s)!);
        push(total, t);
      }
    }
  }
  return out;
}

// --- heights: bridges climb and tunnels descend at 3 % from where they meet the ground, then stay level. OSM's `layer` only tells what
// passes over what, and mappers give tracks of one station different numbers, so everything that hangs together shares one level.
// Bridges over rivers and roads are level from end to end and stand at that height already at their ends: banks lead up to them, no steeper than
// TRA's 25 in 1000, which stay on the ground at level crossings, platforms and tunnels. City viaducts leave a lower bank and climb the rest themselves.
interface Structure {
  st: 'b' | 't';
  edges: Edge[];
  level: number;
  /** Height of the bank at its ends. */ mouth: number;
  /** What it looks like: a short span between two girders, a girder bridge on piers, a city viaduct. */ k:
    's' | 'r' | 'v';
}
const structure = new Map<number, Structure>();
/** Shortest bridge that gets a bank: anything less is a culvert or an underpass, whose track stays at the height of the line around it. */
const BANKED = 60,
  BANK = 5,
  VIADUCT = 2000;
function shape(st: 'b' | 't', list: Edge[], city = false): void {
  const long = new Map<number, number>();
  for (const e of list) long.set(e.layer, (long.get(e.layer) ?? 0) + e.len * (e.cls === 'm' ? 1 : 0.01));
  const layer = [...long].sort((a, b) => b[1] - a[1])[0][0],
    tall = 7 * Math.min(2, layer),
    ends = list.flatMap((e) => [pos.get(e.a)!, pos.get(e.b)!]);
  let reach = 0;
  if (st === 'b') for (const p of ends) reach = Math.max(reach, dist(p, ends[0])); // near enough: a bridge hardly bends back on itself
  const x: Structure =
    st === 't'
      ? { st, edges: list, level: 6 + 4 * Math.min(3, layer), mouth: 0, k: 'v' }
      : city || reach > VIADUCT
        ? { st, edges: list, level: tall, mouth: 2.5, k: 'v' }
        : layer > 1
          ? { st, edges: list, level: tall, mouth: Math.min(tall, BANK), k: 'v' }
          : {
              st,
              edges: list,
              level: reach < BANKED ? 0 : Math.min(BANK, 2 + reach / 50),
              mouth: BANK,
              k: reach < BANKED ? 's' : 'r',
            };
  for (const e of list) structure.set(e.id, x);
}
for (const e0 of edges)
  if (e0.st !== 'g' && !structure.has(e0.id)) {
    const list = [e0],
      seen = new Set([e0.id]);
    for (const e of list)
      for (const n of [e.a, e.b])
        for (const s of starts.get(n)!) {
          const f = edges[s >> 1];
          if (f.st === e0.st && !seen.has(f.id)) {
            seen.add(f.id);
            list.push(f);
          }
        }
    shape(e0.st, list);
  }
/** Viaducts (or tunnels) that run side by side through one station are equally high. */
export function align(ids: number[]): void {
  for (const st of ['b', 't'] as const) {
    const all = [...new Set(ids.map((id) => structure.get(id)).filter((x) => x?.st === st))] as Structure[];
    if (all.length > 1 || (st === 'b' && all.length))
      shape(
        st,
        all.flatMap((x) => x.edges),
        true,
      );
  }
}
const GRADE = 0.03;
// --- cut-and-cover tunnels: the rails are already below the street at the mouth, at the bottom of an open ramp
const MOUTH = 7.2,
  RAMP = 330;
const boxes = new Set<Structure>(),
  boxed = new Set<number>(),
  ramps = new Map<number, { da: number; db: number; far: number; grade: number }>(),
  mouths = new Map<number, number>();
export const isBox = (e: Edge) => boxed.has(e.id);
export const isRamp = (e: Edge) => ramps.has(e.id);
export const bridgeKind = (e: Edge) => (e.st === 'b' ? structure.get(e.id)!.k : null);
export const structureLength = (e: Edge) =>
  structure.get(e.id)!.edges.reduce((t, x) => Math.max(t, x.len), 0) +
  structure
    .get(e.id)!
    .edges.filter((x) => x.cls === 'm')
    .reduce((t, x) => t + x.len, 0) /
    2;
/** `stops` are underground platform tracks: the tunnels they are in are city tunnels. `level` tells where a track has to be at street level. Returns a line of text for each mouth. */
export function dig(stops: number[], level: (e: Edge, s: number) => boolean): string[] {
  for (const id of stops) if (edges[id].st === 't' && structureLength(edges[id]) > 600) boxes.add(structure.get(id)!);
  for (const x of boxes) for (const e of x.edges) boxed.add(e.id);
  const ends = [...new Set([...boxes].flatMap((x) => x.edges.flatMap((e) => [e.a, e.b])))].filter((n) =>
      starts.get(n)!.some((x) => edges[x >> 1].st !== 't'),
    ),
    out: string[] = [];
  while (ends.length) {
    const group = [ends.pop()!];
    for (const g of group)
      for (let i = ends.length - 1; i >= 0; i--)
        if (dist(pos.get(g)!, pos.get(ends[i])!) < 150) group.push(...ends.splice(i, 1)); // all tracks of one mouth
    const from = new Map(group.map((n) => [n, 0])),
      q = [...group],
      seen = new Set<number>();
    let far = RAMP;
    for (let i = 0; i < q.length; i++)
      for (const x of starts.get(q[i])!) {
        const e = edges[x >> 1],
          d = from.get(q[i])!,
          to = endNode(x);
        if (e.st === 't' || d >= far) continue;
        if (e.st === 'b') {
          far = Math.min(far, d);
          continue;
        }
        seen.add(e.id);
        for (let s = 0; s <= e.len; s += 5)
          if (level(e, x & 1 ? e.len - s : s)) {
            far = Math.min(far, d + s);
            break;
          }
        if (d + e.len < (from.get(to) ?? Infinity)) {
          from.set(to, d + e.len);
          q.push(to);
        }
      }
    const deep = far < 30 ? 0 : Math.min(MOUTH, far * GRADE);
    out.push(`${Math.round(far)} m, ${deep.toFixed(1)} m deep`);
    if (!deep) continue;
    for (const n of group) mouths.set(n, deep);
    for (const id of seen)
      ramps.set(id, {
        da: from.get(edges[id].a) ?? Infinity,
        db: from.get(edges[id].b) ?? Infinity,
        far,
        grade: deep / far,
      });
  }
  return out;
}
/** A stretch of track, `s0` to `s1` on edge `e`, that keeps to `h` metres above or below the ground: the track along a platform, or over a level crossing. */
export interface Flat {
  e: number;
  s0: number;
  s1: number;
  h: number;
}
const UP = 0.025;
let flats = new Map<number, Flat[]>(),
  most = { t: new Map<number, number>(), up: new Map<number, number>() },
  bank = new Map<number, number>();
const steep = (e: Edge) => (e.st === 't' ? GRADE : UP),
  side = (e: Edge) => (e.st === 't' ? 't' : 'up');
/** The height a flat stretch allows at `s`. */
const under = (e: Edge, s: number) =>
  (flats.get(e.id) ?? []).reduce((h, f) => Math.min(h, f.h + Math.max(0, f.s0 - s, s - f.s1) * steep(e)), Infinity);
/** Works out how far from the ground every end of an edge can be, tunnels below it and the rest above: nothing where the two meet, the height of the bank where a bridge begins, `h` on a flat stretch, and
 *  a little more with every metre from there (`most`); and how high the banks of the bridges around still are there (`bank`). `raised`: ends of tracks that stand on the bank of another one. */
export function settle(list: Flat[], raised = new Map<number, number>()): void {
  flats = new Map();
  most = { t: new Map(), up: new Map() };
  bank = new Map();
  const q = { t: [] as number[], up: [] as number[] },
    put = (k: 't' | 'up', n: number, h: number) => {
      if (h < (most[k].get(n) ?? Infinity) - 0.001) {
        most[k].set(n, h);
        q[k].push(n);
      }
    },
    rise: number[] = [],
    lift = (n: number, h: number) => {
      if (h > (bank.get(n) ?? 0) + 0.001) {
        bank.set(n, h);
        rise.push(n);
      }
    };
  for (const f of list) (flats.get(f.e) ?? flats.set(f.e, []).get(f.e)!).push(f);
  for (const [n, s] of starts) {
    const on = s.map((x) => edges[x >> 1]),
      b = on.find((e) => e.st === 'b');
    if (on.every((e) => e.st === on[0].st)) continue;
    if (on.some((e) => e.st === 't')) {
      put('t', n, mouths.get(n) ?? 0);
      put('up', n, 0);
    } else {
      const x = structure.get(b!.id)!,
        h = on.some(isRamp) ? 0 : Math.min(x.mouth, x.level);
      put('up', n, h);
      lift(n, h);
    }
  }
  for (const [n, h] of raised) lift(n, h);
  for (const f of list) {
    const e = edges[f.e];
    put(side(e), e.a, f.h + f.s0 * steep(e));
    put(side(e), e.b, f.h + (e.len - f.s1) * steep(e));
  }
  for (const k of ['t', 'up'] as const)
    for (let i = 0; i < q[k].length; i++)
      for (const s of starts.get(q[k][i])!) {
        const e = edges[s >> 1];
        if (side(e) === k) put(k, endNode(s), most[k].get(q[k][i])! + e.len * steep(e));
      }
  for (let i = 0; i < rise.length; i++)
    for (const s of starts.get(rise[i])!) {
      const e = edges[s >> 1];
      if (e.st === 'g' && !isRamp(e)) lift(endNode(s), bank.get(rise[i])! - e.len * UP);
    }
}
settle([]);
/** Where the slope of an edge changes next to a platform. */
export const bends = (e: Edge): number[] => (flats.get(e.id) ?? []).flatMap((f) => [f.s0, f.s1]);
export function heightAt(e: Edge, s: number): number {
  const ramp = e.st === 'g' && ramps.get(e.id);
  if (ramp) return -ramp.grade * Math.max(0, ramp.far - Math.min(ramp.da + s, ramp.db + e.len - s));
  const k = steep(e),
    m = most[side(e)],
    h = Math.min((m.get(e.a) ?? Infinity) + s * k, (m.get(e.b) ?? Infinity) + (e.len - s) * k, under(e, s));
  if (e.st === 'g')
    return Math.max(0, Math.min(h, Math.max((bank.get(e.a) ?? 0) - s * UP, (bank.get(e.b) ?? 0) - (e.len - s) * UP)));
  return Math.min(structure.get(e.id)!.level, h) * (e.st === 'b' ? 1 : -1);
}

// --- platforms
const relWay = new Map(osm.relationWays.map((w) => [w.id, w]));
const ring = (refs: number[]) =>
  refs
    .map((r) => drawn.get(r) ?? pos.get(r))
    .filter((p): p is V => !!p)
    .map(withTracks);
export const platforms = [
  ...osm.platforms.map((w) => ({ id: `w${w.id}`, tags: w.tags, pts: ring(w.refs) })),
  ...osm.platformRelations
    .filter((r) => r.tags.railway === 'platform' || r.tags.public_transport === 'platform')
    .map((r) => ({
      id: `r${r.id}`,
      tags: r.tags,
      pts: ring(
        r.members.filter((m) => m.type === 'way' && m.role !== 'inner').flatMap((m) => relWay.get(m.ref)?.refs ?? []),
      ),
    })),
].filter(
  (p) =>
    p.pts.length > 1 &&
    p.tags.subway !== 'yes' &&
    p.tags.light_rail !== 'yes' &&
    p.tags.monorail !== 'yes' &&
    !/高速|高鐵|捷運/.test(`${p.tags.operator ?? ''}${p.tags.old_operator ?? ''}`),
);
const CJK = '零一二三四五六七八九';
/** Platform number from ref, or from names such as 第一月台 / 第2月臺. */
export const platformNo = (t: Tags): string | null => {
  const ref = t.ref ?? t.local_ref,
    text = ref && !/月[台臺]/.test(ref) ? null : (ref ?? t.name ?? '');
  if (text === null)
    return ref!
      .replace(/^NO\.?\s*/i, '')
      .split(/[;.,、\s]+/)
      .filter(Boolean)
      .join('、'); // mappers write both faces of an island as 1A;1B, 1A.1B or 1A, 1B
  const m = /第?([一二三四五六七八九]|\d+)月[台臺]/.exec(text) ?? /^(\d+)$/.exec(text);
  return m ? (CJK.includes(m[1]) ? String(CJK.indexOf(m[1])) : m[1]) : null;
};
