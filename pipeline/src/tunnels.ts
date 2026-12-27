// The space around tracks below the ground: where a tunnel has its walls, where the next track shares it, where a platform begins.
// TRA's city tunnels are cut and cover: one wide box around all tracks and platforms, with an open ramp in front of each mouth.
import * as G from './track-graph.ts';
import { relief } from './terrain.ts';
type V = G.V;

/** Middle of the track to the wall; tracks nearer to each other than JOIN stand in one space; from COLUMNS apart there are pillars between them. */
const WALL = 2.7,
  JOIN = 13.5,
  COLUMNS = 7,
  EDGE = 3.2,
  STEP = 3;
/** What limits the space on one side: 0 the next track (halfway), 1 a wall, 2 a platform, 3 as 0 with pillars that this track draws. `up`: how much higher the line halfway lies, where the next track is higher or lower. */
export type Limit = [s: number, d: number, kind: 0 | 1 | 2 | 3, up?: number];
export interface Space {
  /** box = cut and cover, arch = through a hill, cover = something short built over the tracks, cut = open ramp. */ k:
    'box' | 'arch' | 'cover' | 'cut';
  l: Limit[];
  r: Limit[];
  /** Metres along the tunnel at places along the track (see `chainage`). */ c?: [s: number, c: number][];
  /** 1 = mouth at the start, 2 = at the end. */ m?: number;
  /** A short tunnel through a hill, not under a road or a building. */ u?: 1;
}
export interface Deck {
  z: number;
  ring: V[];
}

const inside = (e: G.Edge, s: number) => e.st === 't' || G.heightAt(e, s) < -0.4;
/** What is beside a track at `s`, to its left (1) or right (-1). */
export function side(e: G.Edge, s: number, way: 1 | -1, decks: Deck[]): { d: number; k: 0 | 1 | 2 | 3; up: number } {
  s = Math.max(Math.min(0.4, e.len / 2), Math.min(Math.max(e.len - 0.4, e.len / 2), s)); // not on the joint itself, where every track ends
  const { p, d } = G.pointAt(e, s),
    n: V = [-d[1] * way, d[0] * way],
    z = G.heightAt(e, s);
  let track = Infinity,
    id = -1,
    deck = Infinity,
    up = 0;
  for (const h of G.crossSection(p, d, JOIN + 1)) {
    const y = h.y * way,
      o = G.edges[h.e];
    if (
      h.e !== e.id &&
      y > 0.06 &&
      y < track &&
      (inside(o, h.s) ? Math.abs(G.heightAt(o, h.s) - z) < 3 : y < WALL + 2.5 && Math.abs(G.heightAt(o, h.s) - z) < 4.5)
    ) {
      track = y;
      id = h.e;
      up = inside(o, h.s) ? (G.heightAt(o, h.s) - z) / 2 : 0;
    }
  } // a close one still outside, before its own mouth, shares the space too
  for (const k of decks) {
    if (Math.abs(k.z - z) > 2 || G.dist(k.ring[0], p) > 600) continue;
    for (let i = 1; i < k.ring.length; i++) {
      const a = k.ring[i - 1],
        b = k.ring[i],
        da = (a[0] - p[0]) * d[0] + (a[1] - p[1]) * d[1],
        db = (b[0] - p[0]) * d[0] + (b[1] - p[1]) * d[1];
      if (da <= 0 === db <= 0) continue;
      const q = G.lerp(a, b, da / (da - db)),
        y = (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
      if (y > 0 && y < deck) deck = y;
    }
  }
  if (deck < EDGE && deck < track) return { d: deck, k: 2, up: 0 };
  if (track < JOIN) return { d: track / 2, k: track > COLUMNS && e.id < id ? 3 : 0, up };
  return { d: WALL, k: 1, up: 0 };
}
function limits(e: G.Edge, from: number, to: number, way: 1 | -1, decks: Deck[]): Limit[] {
  const n = Math.max(1, Math.ceil((to - from) / STEP)),
    out: Required<Limit>[] = [];
  let a = from,
    was = side(e, a, way, decks);
  out.push([a, was.d, was.k, was.up]);
  for (let i = 1; i <= n; i++) {
    const b = from + ((to - from) * i) / n,
      now = side(e, b, way, decks);
    if (now.k !== was.k || Math.abs(now.d - was.d) > 1.2) {
      // the exact place where it changes
      let x = a,
        y = b,
        p = was,
        q = now;
      for (let j = 0; j < 5; j++) {
        const m = (x + y) / 2,
          c = side(e, m, way, decks);
        if (c.k === was.k && Math.abs(c.d - p.d) <= 1.2) {
          x = m;
          p = c;
        } else {
          y = m;
          q = c;
        }
      }
      out.push([(x + y) / 2, p.d, p.k, p.up], [(x + y) / 2, q.d, q.k, q.up]);
    }
    out.push([b, now.d, now.k, now.up]);
    a = b;
    was = now;
  }
  const keep: Required<Limit>[] = []; // only the corners
  out.forEach((q, i) => {
    const p = keep.at(-1),
      r = out[i + 1];
    if (p && r && p[2] === q[2] && q[2] === r[2] && r[0] > q[0] && q[0] > p[0]) {
      let ok = true;
      for (let j = out.indexOf(p) + 1; j <= i; j++)
        if (
          Math.abs(p[1] + ((r[1] - p[1]) * (out[j][0] - p[0])) / (r[0] - p[0]) - out[j][1]) > 0.07 ||
          Math.abs(p[3] + ((r[3] - p[3]) * (out[j][0] - p[0])) / (r[0] - p[0]) - out[j][3]) > 0.02
        )
          ok = false;
      if (ok) return;
    }
    keep.push(q);
  });
  for (const end of [false, true]) {
    // a stump of wall in a space that is open further on: nothing stands there
    if (end) keep.reverse();
    const [p, q, r] = keep,
      shared = r && (r[2] === 0 || r[2] === 3),
      far = p && q ? Math.abs(q[0] - p[0]) : 0;
    if (shared && p[2] === 1 && q[2] === 1) {
      if (r[1] < 0.15 && far < 4)
        keep.splice(0, 2, [p[0], 0, r[2], 0]); // two tracks that part here: the other lies beside this one from the start
      else if (r[1] < 5 && far < 3) keep.splice(0, 2, [p[0], r[1], r[2], r[3]]);
    } // the next track begins a step later
    if (end) keep.reverse();
  }
  for (let i = 1; i < keep.length - 2; i++) {
    const [o, p, q, r] = keep.slice(i - 1, i + 3);
    if (p[2] !== 1 || q[2] !== 1 || q[0] - p[0] > 6) continue;
    const from = [r, o].find((x) => x[2] === 0 || x[2] === 3);
    if (from)
      for (const x of [p, q]) {
        x[1] = from[1];
        x[2] = from[2];
        x[3] = from[3];
      }
  } // between the end of a platform and the track behind it
  return keep.map(([s, d, k, up]): Limit => {
    const u = Math.round(up * 100) / 100,
      q: Limit = [Math.round(s * 10) / 10, Math.round(d * 100) / 100, k];
    if (Math.abs(u) > 0.015) q.push(u);
    return q;
  });
}

let along: Map<number, [number, number][]> | null = null;
/** One count of metres for every tunnel, which all tracks in it share: lamps, joints, pillars and hangers stand by it, so that they are abreast on both sides and
 * run on without a jump where one track ends and the next begins. One track is followed through the whole tunnel; the others take their metres from the nearest place on it. */
export function chainage(e: G.Edge): [number, number][] {
  if (along) return along.get(e.id)!;
  const done = (along = new Map()),
    CELL = 75,
    BESIDE = 70,
    left = new Set(G.edges.filter((x) => x.st === 't' || G.isRamp(x)).map((x) => x.id)),
    at = new Map<number, { c: number; way: V }>(); // by node: its metre, and the way the metres go up there
  for (const seed of [...left]
    .map((i) => G.edges[i])
    .sort((a, b) => Number(b.cls === 'm') - Number(a.cls === 'm') || b.len - a.len || a.id - b.id)) {
    if (!left.has(seed.id)) continue;
    const run = [seed.id * 2];
    left.delete(seed.id);
    const on = (s: number) => {
      const c = G.next[s].filter((t) => left.has(t >> 1));
      return c.find((t) => G.edges[t >> 1].cls === 'm') ?? c[0];
    };
    for (let t = on(run[0]); t !== undefined; t = on(t)) {
      run.push(t);
      left.delete(t >> 1);
    }
    for (let t = on(G.rev(run[0])); t !== undefined; t = on(t)) {
      run.unshift(G.rev(t));
      left.delete(t >> 1);
    }
    const heading = (s: number, end: boolean): V => {
      const x = G.edges[s >> 1],
        d = G.pointAt(x, end === !(s & 1) ? x.len : 0).d;
      return s & 1 ? [-d[0], -d[1]] : d;
    };
    {
      const a = at.get(G.startNode(run[0])),
        b = at.get(G.endNode(run.at(-1)!)),
        h = a ? heading(run[0], false) : heading(run.at(-1)!, true),
        k = a ?? b;
      if (k && k.way[0] * h[0] + k.way[1] * h[1] < 0)
        run.reverse().forEach((s, i) => {
          run[i] = G.rev(s);
        });
    } // the way of the tunnel it leaves
    const first = at.get(G.startNode(run[0]))?.c,
      last = at.get(G.endNode(run.at(-1)!))?.c,
      total = run.reduce((n, s) => n + G.edges[s >> 1].len, 0);
    let c = first ?? (last === undefined ? 0 : last - total); // goes on from a tunnel it leaves
    const pts: V[] = [],
      cs: number[] = [];
    for (const s of run) {
      const x = G.edges[s >> 1],
        back = !!(s & 1);
      done.set(
        x.id,
        back
          ? [
              [0, c + x.len],
              [x.len, c],
            ]
          : [
              [0, c],
              [x.len, c + x.len],
            ],
      );
      x.pts.forEach((_, i) => {
        const k = back ? x.pts.length - 1 - i : i;
        pts.push(x.pts[k]);
        cs.push(c + (back ? x.len - x.cum[k] : x.cum[k]));
      });
      at.set(G.startNode(s), { c, way: heading(s, false) });
      c += x.len;
      at.set(G.endNode(s), { c, way: heading(s, true) });
    }
    const cells = new Map<string, number[]>();
    for (let i = 1; i < pts.length; i++) {
      const n = Math.ceil(G.dist(pts[i - 1], pts[i]) / 30) || 1;
      for (let j = 0; j <= n; j++) {
        const q = G.lerp(pts[i - 1], pts[i], j / n),
          k = `${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)}`,
          l = cells.get(k) ?? cells.set(k, []).get(k)!;
        if (l.at(-1) !== i) l.push(i);
      }
    }
    const beside = (p: V): number | null => {
      // the place on the run nearest to `p`; past its ends it goes straight on
      const X = Math.floor(p[0] / CELL),
        Y = Math.floor(p[1] / CELL);
      let best = BESIDE,
        c_: number | null = null;
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (const k of cells.get(`${X + i},${Y + j}`) ?? []) {
            const a = pts[k - 1],
              b = pts[k],
              l = G.dist(a, b);
            if (l < 1e-6) continue;
            const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l),
              u = Math.max(k === 1 ? -60 / l : 0, Math.min(k === pts.length - 1 ? 1 + 60 / l : 1, t)),
              d = Math.hypot(p[0] - a[0] - (b[0] - a[0]) * u, p[1] - a[1] - (b[1] - a[1]) * u);
            if (d < best) {
              best = d;
              c_ = cs[k - 1] + u * l;
            }
          }
      return c_;
    };
    for (const id of [...left]) {
      const x = G.edges[id],
        n = Math.max(2, Math.ceil(x.len / 6)),
        q: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const s = (x.len * i) / n,
          v = beside(G.pointAt(x, s).p);
        if (v === null) break;
        q.push([s, v]);
      }
      if (q.length <= n) continue;
      const drift = q.map(([s, v]) => v - (q[n][1] - q[0][1]) * (s / x.len));
      q.forEach((o, i) => {
        const w = Math.min(5, i, n - i);
        o[1] += drift.slice(i - w, i + w + 1).reduce((a, b) => a + b, 0) / (2 * w + 1) - drift[i];
      }); // the corners of the drawn line would make it jump
      left.delete(id);
      const keep = [q[0]],
        cut = (a: number, b: number) => {
          let far = 0.12,
            m = -1;
          for (let i = a + 1; i < b; i++) {
            const d = Math.abs(q[a][1] + ((q[b][1] - q[a][1]) * (q[i][0] - q[a][0])) / (q[b][0] - q[a][0]) - q[i][1]);
            if (d > far) {
              far = d;
              m = i;
            }
          }
          if (m < 0) keep.push(q[b]);
          else {
            cut(a, m);
            cut(m, b);
          }
        };
      cut(0, n);
      done.set(id, keep);
      for (const [node, v, e_] of [
        [x.a, q[0][1], 0],
        [x.b, q[n][1], x.len],
      ])
        if (!at.has(node)) {
          const d = G.pointAt(x, e_).d,
            k = q[n][1] > q[0][1] ? 1 : -1;
          at.set(node, { c: v, way: [d[0] * k, d[1] * k] });
        }
    }
  }
  return done.get(e.id)!;
}
const metres = (e: G.Edge): [number, number][] =>
  chainage(e).map(([s, c]) => [Math.round(s * 10) / 10, Math.round(c * 10) / 10]);
/** The space along one edge, or null in the open. */
export function space(e: G.Edge, decks: Deck[]): Space | null {
  if (e.len < 0.5) return null;
  if (e.st === 't') {
    const m = [e.a, e.b].reduce(
      (t, n, i) => t + (G.starts.get(n)!.some((x) => G.edges[x >> 1].st !== 't') ? i + 1 : 0),
      0,
    );
    const k = G.isBox(e) ? 'box' : G.structureLength(e) < 400 ? 'cover' : 'arch',
      hill =
        k === 'cover' &&
        Math.max(
          ...e.pts.map((q) => {
            const [lon, lat] = G.unproj(q);
            return relief(lon, lat) ?? 0;
          }),
        ) > 20;
    return {
      k,
      ...(hill ? { u: 1 as const } : {}),
      l: limits(e, 0, e.len, 1, decks),
      r: limits(e, 0, e.len, -1, decks),
      c: metres(e),
      ...(m ? { m } : {}),
    };
  }
  const on: number[] = [];
  if (G.isRamp(e))
    for (let s = 0, n = Math.ceil(e.len / 5), i = 0; i <= n; i++, s = (e.len * i) / n)
      if (G.heightAt(e, s) < -0.4) on.push(s);
  return on.length < 2
    ? null
    : { k: 'cut', l: limits(e, on[0], on.at(-1)!, 1, decks), r: limits(e, on[0], on.at(-1)!, -1, decks), c: metres(e) };
}
const close = (q: V, z: number) =>
  [
    [1, 0],
    [0.7071, 0.7071],
    [0, 1],
    [-0.7071, 0.7071],
  ].some((u) =>
    G.crossSection(q, u as V, 3.9).some(
      (h) =>
        Math.abs(h.y) < 3.7 &&
        Math.abs(G.heightAt(G.edges[h.e], h.s) - z) < 4 &&
        G.dist(G.pointAt(G.edges[h.e], h.s).p, q) < 2.75,
    ),
  );
/** Where an underground platform needs a wall of its own: along every part of its edge with no track's space behind it. */
export function backs(deck: Deck, decks: Deck[]): V[][] {
  const { ring, z } = deck,
    out: V[][] = [];
  let area = 0,
    open = true;
  for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  const clear = (q: V) =>
    G.crossSection(q, [1, 0], 14)
      .concat(G.crossSection(q, [0, 1], 14))
      .some((h) => {
        const e = G.edges[h.e];
        if (!inside(e, h.s) || Math.abs(G.heightAt(e, h.s) - z) > 2) return false;
        const a = G.pointAt(e, h.s),
          along = (q[0] - a.p[0]) * a.d[0] + (q[1] - a.p[1]) * a.d[1],
          s = h.s + along;
        if (s < -0.5 || s > e.len + 0.5) return false;
        const b = G.pointAt(e, Math.max(0, Math.min(e.len, s))),
          y = (q[0] - b.p[0]) * -b.d[1] + (q[1] - b.p[1]) * b.d[0];
        return Math.abs(y) <= Math.max(2.6, side(e, Math.max(0, Math.min(e.len, s)), y >= 0 ? 1 : -1, decks).d);
      });
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1],
      b = ring[i],
      l = G.dist(a, b),
      n = Math.max(1, Math.round(l / 1.2));
    if (l < 0.01) continue;
    const nx = ((b[1] - a[1]) / l) * Math.sign(area),
      ny = (-(b[0] - a[0]) / l) * Math.sign(area);
    for (let j = 0; j < n; j++) {
      const p = G.lerp(a, b, j / n),
        q = G.lerp(a, b, (j + 1) / n),
        m = G.lerp(p, q, 0.5),
        free = [p, m, q].some((x) => close(x, z)) || clear([m[0] + nx * 0.9, m[1] + ny * 0.9]);
      if (!free) {
        if (open) out.push([p]);
        out.at(-1)!.push(q);
      }
      open = free;
    }
  }
  return out
    .filter((l) => l.length > 2 || G.dist(l[0], l.at(-1)!) > 1.5)
    .map((l) =>
      l.filter((q, i) => {
        if (!i || i === l.length - 1) return true;
        const a = l[i - 1],
          b = l[i + 1],
          d = G.dist(a, b) || 1;
        return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / d > 0.004;
      }),
    );
}
