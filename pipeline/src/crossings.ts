// Level crossings for the 3D view: where the road lies on the calibrated tracks, how wide it is, which tracks it crosses, and how it goes on either side.
// Which crossings there are comes from data/crossings.json (official lists matched with the map), place and width from data/crossings-measured.json
// (read off the official aerial photographs). What could not be seen there follows the map, and says so (`est`).
import { readFileSync } from 'node:fs';
import * as G from './track-graph.ts';
import { beyond, feet, layout, type Crossing } from '../../shared/crossing.ts';
type V = G.V;
interface Road {
  kind: string;
  name?: string;
  lanes?: number;
  oneway?: boolean;
  width?: number;
  height?: number;
  at: number[];
  p: V[];
}
interface Known {
  osm: number[];
  p: V;
  name: string;
  no?: string;
  km?: number;
  line?: string;
  type?: string;
  note?: string;
  from: string;
  gear?: true;
  roads: Road[];
}
interface Measured {
  roads: Record<string, [number, number, number, number]>;
  hidden: Record<string, string>;
  gone: Record<string, string>;
  same: Record<string, number>;
  gear: Record<string, string>;
  added: { no: string; road: V[]; width: number; kind: string }[];
}
const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8'));
const M = 111319.49,
  R = Math.PI / 180,
  cm = (v: number) => Math.round(v * 100) / 100,
  r7 = (v: number) => Math.round(v * 1e7) / 1e7;
const NARROW = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track']),
  TYPE: Record<string, 0 | 1 | 2 | 3> = { 第三種甲平交道: 1, 第一種平交道: 3, 半封閉式平交道: 2, 專用平交道: 1 };
/** Straight across the track and this far beyond the outer rails, m; then as the map draws the road. Shown to `FAR` at most. */
const STRAIGHT = 6,
  NEAR = 13,
  FAR = 27;

const inside = (p: V, r: V[]) => {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (
      r[i][1] > p[1] !== r[j][1] > p[1] &&
      p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]
    )
      odd = !odd;
  return odd;
};

export interface Over {
  list: Crossing[];
  /** For each track: crossing and place along the track. */ on: Map<number, [number, number][]>;
  /** Is a mast here in the way? */ road: (p: V) => boolean;
  notes: string[];
}
/** `decks` are the outlines of the platforms: nothing of a crossing stands on one. */
export function crossings(shown: Set<number>, decks: V[][]): Over {
  const known = (read('data/crossings.json') as { crossings: Known[] }).crossings,
    m = read('data/crossings-measured.json') as Measured,
    official = (
      read('data/crossings-official.json') as {
        monitored: { no: string; name: string; km: number; line: string; type?: string; note?: string }[];
      }
    ).monitored;
  const list: Crossing[] = [],
    on: Over['on'] = new Map(),
    notes: string[] = [],
    frames: { c: V; u: V; k: Crossing }[] = [];
  // usual width of each kind of road, from the ones that were measured
  const kinds = new Map<string, number[]>();
  for (const k of known) {
    const q = m.roads[k.osm[0]];
    if (q && k.roads[0])
      (kinds.get(k.roads[0].kind) ?? kinds.set(k.roads[0].kind, []).get(k.roads[0].kind)!).push(q[3]);
  }
  const usual = (r: Road) => r.width ?? (r.lanes ? r.lanes * 3.2 + 0.8 : 0),
    common = (kind: string) => {
      const l = [...(kinds.get(kind) ?? [5])].sort((a, b) => a - b);
      return l[l.length >> 1];
    };
  const grid = new Map<string, number[]>();
  for (const e of G.edges)
    if (e.st !== 't' && shown.has(e.id))
      for (let i = 1; i < e.pts.length; i++) {
        const n = Math.ceil(G.dist(e.pts[i - 1], e.pts[i]) / 40) || 1;
        for (let j = 0; j <= n; j++) {
          const q = G.lerp(e.pts[i - 1], e.pts[i], j / n),
            k = `${Math.floor(q[0] / 80)},${Math.floor(q[1] / 80)}`,
            l = grid.get(k) ?? grid.set(k, []).get(k)!;
          if (l.at(-1) !== e.id) l.push(e.id);
        }
      }

  const add = (
    k: Omit<Known, 'p' | 'from'>,
    c0: V,
    u: V,
    width: number,
    est: boolean,
    reach: [number, number],
    shape: V[] | null,
    label: string,
  ) => {
    // tracks under the road: each piece of track that the middle line of the road goes over
    const near = new Set<number>();
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const id of grid.get(`${Math.floor(c0[0] / 80) + i},${Math.floor(c0[1] / 80) + j}`) ?? []) near.add(id);
    const hits: { e: number; s: number; x: number; z: number }[] = [];
    for (const wide of [0, 5])
      if (!hits.length)
        for (const id of near) {
          const e = G.edges[id];
          for (let i = 1; i < e.pts.length; i++) {
            const a = e.pts[i - 1],
              b = e.pts[i],
              ya = (a[1] - c0[1]) * u[0] - (a[0] - c0[0]) * u[1],
              yb = (b[1] - c0[1]) * u[0] - (b[0] - c0[0]) * u[1];
            if (ya < 0 === yb < 0) continue;
            const t = ya / (ya - yb),
              q = G.lerp(a, b, t),
              x = (q[0] - c0[0]) * u[0] + (q[1] - c0[1]) * u[1],
              s = e.cum[i - 1] + (e.cum[i] - e.cum[i - 1]) * t,
              z = G.heightAt(e, s);
            if (x < reach[0] - wide || x > reach[1] + wide || Math.abs(z) > 1.2) continue;
            hits.push({ e: id, s, x, z });
          }
        }
    hits.sort((a, b) => a.x - b.x);
    if (!hits.length) {
      notes.push(`${label} 沒有軌道`);
      return;
    }
    const mid = (hits[0].x + hits.at(-1)!.x) / 2,
      c: V = [c0[0] + u[0] * mid, c0[1] + u[1] * mid],
      [lon, lat] = G.unproj(c),
      k0 = Math.cos(lat * R),
      flat = (p: V): V => {
        const [a, b] = G.unproj(p);
        return [(a - lon) * k0 * M, (b - lat) * M];
      };
    const far = flat([c[0] + u[0] * 20, c[1] + u[1] * 20]),
      L = Math.hypot(...far),
      v: V = [far[0] / L, far[1] / L],
      local = (p: V): V => {
        const q = flat(p);
        return [q[0] * v[0] + q[1] * v[1], q[1] * v[0] - q[0] * v[1]];
      };
    const t = hits.map((h): [number, number] => {
      const e = G.edges[h.e],
        a = local(G.pointAt(e, h.s - 4).p),
        b = local(G.pointAt(e, h.s + 4).p);
      let turn = Math.atan2(b[1] - a[1], b[0] - a[0]) / R;
      if (turn < 0) turn += 180;
      return [cm(local(G.pointAt(e, h.s).p)[0]), Math.round(turn * 10) / 10];
    });
    const i = list.length;
    for (const h of hits) (on.get(h.e) ?? on.set(h.e, []).get(h.e)!).push([i, Math.round(h.s * 10) / 10]);
    // the road: straight over the track, then in the shape the map gives it, moved to where the photographs show it
    const slant = (turn: number) => Math.min(24, width / 2 / Math.abs(Math.tan(turn * R))),
      lo = cm(Math.min(...t.map(([x, turn]) => x - slant(turn)))),
      hi = cm(Math.max(...t.map(([x, turn]) => x + slant(turn)))),
      line: V[] = [
        [lo - STRAIGHT, 0],
        [hi + STRAIGHT, 0],
      ],
      q = shape?.map(local) ?? [];
    for (const side of [1, -1] as const) {
      const x0 = side === 1 ? hi + STRAIGHT : -(lo - STRAIGHT),
        turned = q.map(([x, y]): V => [x * side, y * side]),
        out: V[] = [];
      if (turned.length > 1 && turned.at(-1)![0] < turned[0][0]) turned.reverse();
      let from = -1;
      for (let j = 1; j < turned.length; j++)
        if (turned[j - 1][0] <= x0 && turned[j][0] > x0) {
          from = j;
          break;
        }
      if (from > 0) {
        const a = turned[from - 1],
          b = turned[from],
          f = (x0 - a[0]) / (b[0] - a[0]),
          y0 = a[1] + (b[1] - a[1]) * f;
        let was: V = [x0, 0],
          run = 0;
        for (const p of turned.slice(from)) {
          let n: V = [p[0], p[1] - y0];
          const d = G.dist(was, n),
            left = FAR - STRAIGHT - run;
          if (d < 0.5) continue;
          if (n[0] - was[0] < d * 0.25) break;
          if (d > left) n = G.lerp(was, n, left / d);
          out.push(n);
          run += Math.min(d, left);
          was = n;
          if (run >= FAR - STRAIGHT - 0.01) break;
        }
      }
      {
        const a = out.at(-2) ?? [x0, 0],
          b = out.at(-1),
          len = out.reduce((s, p, j) => s + G.dist(p, j ? out[j - 1] : [x0, 0]), 0);
        if (len < NEAR - STRAIGHT) {
          const d: V = b ? [(b[0] - a[0]) / G.dist(a as V, b), (b[1] - a[1]) / G.dist(a as V, b)] : [1, 0],
            e = b ?? [x0, 0],
            go = NEAR - STRAIGHT - len;
          out.push([e[0] + d[0] * go, e[1] + d[1] * go]);
        }
      }
      let r: V[] = [[x0 - 0.01, 0], [x0, 0], ...out];
      for (let n = 0; n < 2; n++)
        r = [
          r[0],
          ...r
            .slice(1)
            .flatMap((p, j): V[] =>
              j === r.length - 2 ? [p] : j === 0 && n === 0 ? [p] : [G.lerp(r[j], p, 0.75), G.lerp(p, r[j + 2], 0.25)],
            )
            .filter((p, j, l) => !j || G.dist(p, l[j - 1]) > 0.02),
        ]; // corners rounded
      const bent = r
        .slice(1)
        .filter((p) => p[0] > x0 - 0.001)
        .map(([x, y]): V => [cm(x * side), cm(y * side)]);
      if (side === 1) line.push(...bent.slice(1));
      else line.unshift(...bent.slice(1).reverse());
    }
    const type = k.type,
      main = k.roads[0],
      ways = k.roads.filter((r) => r.oneway),
      limit = +(k.note?.match(/限高([\d.]+)/)?.[1] ?? 0) || Math.min(...k.roads.map((r) => r.height ?? 99)),
      g: 0 | 1 | 2 | 3 = type ? (TYPE[type] ?? 1) : k.no || k.gear || m.gear[k.osm[0]] ? 1 : 0;
    const one =
      main?.oneway && k.roads.filter((r) => !NARROW.has(r.kind)).length === 1
        ? (() => {
            const a = local(G.withTracks(G.proj(...main.p[0]))),
              b = local(G.withTracks(G.proj(...main.p.at(-1)!)));
            return b[0] > a[0] ? 1 : -1;
          })()
        : 0;
    list.push({
      n: k.name,
      ...(k.no ? { no: k.no } : {}),
      ...(k.km !== undefined ? { km: k.km } : {}),
      ...(k.line ? { line: k.line } : {}),
      ...(type ? { type } : {}),
      p: [r7(lon), r7(lat)],
      z: cm(hits.reduce((s, h) => s + h.z, 0) / hits.length),
      a: Math.round((Math.atan2(v[1], v[0]) / R) * 100) / 100,
      w: Math.round(width * 10) / 10,
      ...(est ? { est: 1 as const } : {}),
      g,
      t,
      r: line,
      ...(ways.length === 2 && width > 10 ? { two: 1 as const } : {}),
      ...(one ? { one: one as 1 | -1 } : {}),
      ...(limit < 90 ? { h: limit } : {}),
      ...(!main || NARROW.has(main.kind) || width < 3 ? { path: 1 as const } : {}),
      ...(hits.some((h) => G.edges[h.e].wire) ? { e: 1 as const } : {}),
    });
    {
      // what would stand too close to a track, or on a platform, is left out
      const it = list[i],
        out = (p: V): V => [c[0] + u[0] * p[0] - u[1] * p[1], c[1] + u[1] * p[0] + u[0] * p[1]],
        close = [...near]
          .flatMap((id) => {
            const e = G.edges[id];
            return e.pts.slice(1).map((b, j) => [e.pts[j], b] as const);
          })
          .filter(([a, b]) => Math.min(G.dist(a, c), G.dist(b, c)) < 90 || G.dist(G.lerp(a, b, 0.5), c) < 90);
      const room = (p: V) =>
          close.reduce((m, [a, b]) => {
            const l = G.dist(a, b) || 1,
              t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l));
            return Math.min(m, G.dist(p, G.lerp(a, b, t)));
          }, 99),
        on_ = (p: V) => decks.some((r) => G.dist(r[0], p) < 700 && inside(p, r));
      const bad = layout(it).items.flatMap((q, j) =>
        feet(q, it.w).some((f) => room(out(f)) < (q.k === 'stake' ? 1.6 : q.k === 'machine' ? 1.9 : 1.8) || on_(out(f)))
          ? [j]
          : [],
      );
      if (bad.length) it.x = bad;
    }
    frames.push({ c, u, k: list[i] });
  };
  for (const k of known) {
    const id = k.osm[0],
      label = `${k.no ?? ''}${k.name || k.p.join()}`;
    if (m.gone[id] || m.same[id]) continue;
    const nodes = k.osm.map((n) => G.nodePos(n)).filter(Boolean),
      main = k.roads[0],
      shape = main ? main.p.map((p) => G.proj(...p)) : null;
    const q = m.roads[id];
    let c: V, u: V, w: number;
    if (q) {
      c = G.proj(q[0], q[1]);
      u = [Math.cos(q[2] * R), Math.sin(q[2] * R)];
      w = q[3];
    } else {
      // not to be seen from the air: as the map has it, moved with the tracks
      c = nodes.length
        ? [nodes.reduce((s, p) => s + p[0], 0) / nodes.length, nodes.reduce((s, p) => s + p[1], 0) / nodes.length]
        : G.withTracks(G.proj(...k.p));
      if (!shape) {
        // the map has the crossing but no road: square across the track, as wide as a path
        const e = G.edges
            .filter((x) => shown.has(x.id))
            .flatMap((x) =>
              x.pts
                .slice(1)
                .map((b, i): [number, V, V] => [
                  G.dist(G.lerp(x.pts[i], b, 0.5), c) + G.dist(x.pts[i], c) * 0.01,
                  x.pts[i],
                  b,
                ]),
            )
            .sort((a, b) => a[0] - b[0])[0],
          l = G.dist(e[1], e[2]);
        add(
          k,
          c,
          [-(e[2][1] - e[1][1]) / l, (e[2][0] - e[1][0]) / l],
          common('footway'),
          true,
          [-3.6, 3.6],
          null,
          label,
        );
        continue;
      }
      const i = main.at[0],
        j = main.at.at(-1)!,
        a = shape[Math.max(0, i - 1)],
        b = shape[Math.min(shape.length - 1, j + 1)],
        l = G.dist(a, b);
      u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const two = k.roads.filter((r) => r.oneway);
      w =
        two.length === 2
          ? two.reduce((s, r) => s + (usual(r) || common(r.kind) / 2), 0)
          : usual(main) || common(main.kind);
    }
    const xs = nodes.map((p) => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]),
      reach: [number, number] = xs.length ? [Math.min(0, ...xs) - 3.6, Math.max(0, ...xs) + 3.6] : [-9, 9];
    add(k, c, u, w, !q, reach, shape, label);
  }
  for (const x of m.added) {
    // in the official list, on the photographs, but not on the map
    const o = official.find((r) => r.no === x.no)!,
      shape = x.road.map((p) => G.proj(...p));
    let best: { c: V; u: V } | null = null,
      bd = 9;
    for (let i = 1; i < shape.length; i++) {
      const a = shape[i - 1],
        b = shape[i],
        l = G.dist(a, b),
        u: V = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (const e of G.edges)
        if (e.st !== 't' && shown.has(e.id))
          for (let at = 0; at < e.len; at += 4) {
            const p = G.pointAt(e, at).p,
              s = Math.max(0, Math.min(l, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1])),
              q: V = [a[0] + u[0] * s, a[1] + u[1] * s],
              d = G.dist(p, q);
            if (d < bd) {
              bd = d;
              best = { c: q, u };
            }
          }
    }
    if (!best) {
      notes.push(`${x.no}${o.name} 沒有軌道`);
      continue;
    }
    add(
      {
        osm: [],
        name: o.name.replace(/平交道$/, ''),
        no: o.no,
        km: o.km,
        line: o.line,
        type: o.type,
        note: o.note,
        roads: [{ kind: x.kind, at: [], p: x.road }],
      },
      best.c,
      best.u,
      x.width,
      false,
      [-9, 9],
      shape,
      `${x.no}${o.name}`,
    );
  }
  for (const l of on.values()) l.sort((a, b) => a[1] - b[1]);
  const cell = new Map<string, typeof frames>();
  for (const f of frames) {
    const k = `${Math.floor(f.c[0] / 100)},${Math.floor(f.c[1] / 100)}`;
    (cell.get(k) ?? cell.set(k, []).get(k)!).push(f);
  }
  const road = (p: V) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const f of cell.get(`${Math.floor(p[0] / 100) + i},${Math.floor(p[1] / 100) + j}`) ?? []) {
          const x = (p[0] - f.c[0]) * f.u[0] + (p[1] - f.c[1]) * f.u[1],
            y = (p[1] - f.c[1]) * f.u[0] - (p[0] - f.c[0]) * f.u[1];
          if (Math.abs(y) < f.k.w / 2 + 2.2 && beyond(f.k, x, y) < 14) return true;
        }
    return false;
  };
  return { list, on, road, notes };
}
