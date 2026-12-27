// Where the masts of the overhead line stand. OpenStreetMap says which tracks have a line but hardly ever where its masts are, so they are laid out here
// the way TRA builds them: a mast with its own arm beside one or two tracks, a lattice beam on two legs over three or more, and nothing in the way of a train or a platform edge.
import * as G from './track-graph.ts';
import { side, type Deck } from './tunnels.ts';
type V = G.V;

/** Metres: usual distance between masts, and from the middle of a track to a mast; what an arm can reach; least distance of a mast from any track; longest beam. */
const SPAN = 50,
  OFF = 2.95,
  REACH = 3.75,
  CLEAR = 2.6,
  BEAM = 62,
  WIDE = 48;
/** The wire runs from side to side of the track, 20 cm off its middle at the masts, so that it wears pantographs evenly. */
const STAGGER = 2;
/** Two tracks with no platform between them need to stand this far apart, m, for a mast between them. */
const MID = 7.2;
/** On a curve the wire is pulled to its outside at every support instead, by this much (0.1 m), and supports stand close enough that it cuts no more than SAG_MAX m into the inside half way between them. */
const PULL = 2,
  SAG_MAX = 0.45,
  CURVED = (8 * 0.1) / (SPAN * SPAN);
/** Longest span the page draws a wire across: more than that between two supports, and nothing holds it. */
export const SPAN_MAX = 75;
/** Bend of a track at `s`, 1/m: more than 0 turning left. */
const curve = (e: G.Edge, s: number) => {
  const s0 = Math.max(0, s - 20),
    s1 = Math.min(e.len, s + 20),
    a = G.pointAt(e, s0).d,
    b = G.pointAt(e, s1).d;
  return Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0]))) / (s1 - s0 || 1);
};
/** Above the rails' base: the messenger wire at a mast, inside a tunnel of rock and in a city tunnel. Its sag is that of a 50 m span with 45 cm. */
const HIGH = 6.5,
  LOW = 5.9,
  BOX = 5.62,
  SAG = 0.00072;
export interface Leg {
  y: number;
  /** Foot above the rails' base. */ foot: number;
  /** 0 concrete, 1 white steel tube, 2 a bracket on a wall. */ kind: 0 | 1 | 2;
  /** Carries a beam. */ beam: boolean;
  /** Weights that keep the wires tight hang here. */ tight: boolean;
  /** Where the earth wire on top of it leads: to the same side of the next support, which stands this much higher. */ to?: V;
  up?: number;
}
export interface Arm {
  y: number;
  /** Track it holds the wire of, where along it, and whether the support faces the way the track is drawn. */ on: [
    edge: number,
    s: number,
    along: boolean,
  ];
  dz: number;
  /** Hangs from leg n, or from drop post -1 - n. */ from: number;
  off: number;
}
export interface Support {
  p: V;
  u: V;
  z: number;
  bridge: boolean;
  legs: Leg[];
  beams: [number, number][];
  posts: number[];
  arms: Arm[];
}

// --- everything a mast has to keep clear of
interface Seg {
  a: V;
  b: V;
  za: number;
  zb: number;
}
const CELL = 60,
  cells = new Map<string, Seg[]>(),
  put = (s: Seg) => {
    const n = Math.ceil(G.dist(s.a, s.b) / 40) || 1,
      seen = new Set<string>();
    for (let i = 0; i <= n; i++) {
      const q = G.lerp(s.a, s.b, i / n),
        k = `${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)}`;
      if (!seen.has(k)) {
        seen.add(k);
        (cells.get(k) ?? cells.set(k, []).get(k)!).push(s);
      }
    }
  };
/** Where the roof of a city tunnel would stand out of the street, its first metres are an open ramp all the same (the page draws them so, see zone.ts): the line hangs there from the walls. */
const ROOF = 6.55,
  open = (e: G.Edge, s: number) => G.isBox(e) && G.heightAt(e, s) + ROOF >= 0;
const under = (e: G.Edge, s?: number) => e.st === 't' && !(s !== undefined && open(e, s));
/** Room around a point from the nearest track that passes between its foot and its top. */
const room = (q: V, z: number): number => {
  let d = 9;
  const cx = Math.floor(q[0] / CELL),
    cy = Math.floor(q[1] / CELL);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const s of cells.get(`${cx + i},${cy + j}`) ?? []) {
        const ex = s.b[0] - s.a[0],
          ey = s.b[1] - s.a[1],
          t = Math.max(0, Math.min(1, ((q[0] - s.a[0]) * ex + (q[1] - s.a[1]) * ey) / (ex * ex + ey * ey || 1))),
          h = s.za + (s.zb - s.za) * t;
        if (h < z - 4.3 || h > z + 8.5) continue;
        d = Math.min(d, Math.hypot(q[0] - s.a[0] - ex * t, q[1] - s.a[1] - ey * t));
      }
  return d;
};

/** `shown` are the tracks that will be drawn: nothing is hung over the others. */
export function overhead(
  decks: Deck[],
  shown: Set<number>,
  road: (p: V) => boolean,
): {
  supports: Support[];
  hooks: Map<number, [number, number][]>;
  ends: Map<number, [number, number]>;
  held: Map<number, [boolean, boolean]>;
} {
  for (const e of G.edges)
    if (!under(e) || G.isBox(e))
      for (let i = 1; i < e.pts.length; i++) {
        const s0 = e.cum[i - 1],
          l = e.cum[i] - s0,
          n = Math.ceil(l / 20) || 1,
          q = (k: number) => G.lerp(e.pts[i - 1], e.pts[i], k / n),
          h = (k: number) => G.heightAt(e, s0 + (l * k) / n);
        for (let k = 0; k < n; k++)
          if (!under(e, s0 + (l * k) / n) || !under(e, s0 + (l * (k + 1)) / n))
            put({ a: q(k), b: q(k + 1), za: h(k), zb: h(k + 1) });
      } // in short pieces: a bridge rises between two points of the map
  for (const l of G.otherRail) for (let i = 1; i < l.length; i++) put({ a: l[i - 1], b: l[i], za: 0, zb: 0 });
  const crossings = [...G.nodeTag]
      .filter(([, t]) => t === 'level_crossing' || t === 'crossing')
      .map(([n]) => G.nodePos(n))
      .filter(Boolean),
    crossing = new Map<string, V[]>();
  for (const c of crossings) {
    const k = `${Math.floor(c[0] / 100)},${Math.floor(c[1] / 100)}`;
    (crossing.get(k) ?? crossing.set(k, []).get(k)!).push(c);
  }
  const onRoad = (p: V) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const c of crossing.get(`${Math.floor(p[0] / 100) + i},${Math.floor(p[1] / 100) + j}`) ?? [])
          if (G.dist(c, p) < 3.5) return true;
    return road(p);
  }; // paths between platforms, and the roads
  const hooks = new Map<number, [number, number][]>(),
    supports: Support[] = [];
  const held = (e: number, s: number, d: number) => (hooks.get(e) ?? []).some((h) => Math.abs(h[0] - s) < d);

  /** How long the bridge an edge is part of runs on, m (no further than `cap`): a culvert or a short bridge over a stream gets the masts of the line around it, a viaduct its own. */
  const runs = new Map<number, number>(),
    run = (e: G.Edge, cap = 80): number => {
      if (e.st !== 'b') return 0;
      const was = runs.get(e.id);
      if (was !== undefined) return was;
      let l = e.len;
      const seen = new Set([e.id]);
      for (const st of [e.id * 2, e.id * 2 + 1]) {
        let q = st,
          go = 0;
        for (let i = 0; i < 12 && l + go < cap; i++) {
          const t = G.next[q].find((x) => G.edges[x >> 1].st === 'b' && !seen.has(x >> 1));
          if (t === undefined) break;
          seen.add(t >> 1);
          go += G.edges[t >> 1].len;
          q = t;
        }
        l += go;
      }
      runs.set(e.id, l);
      return l;
    };
  const viaduct = (e: G.Edge) => e.st === 'b' && run(e) >= 60;
  /** The support at `s` on an edge, with an arm for every track beside it that still needs one. */
  const design = (
    e: G.Edge,
    s: number,
    dir: 1 | -1,
    off: number,
    lean: 1 | -1,
  ): { s: Support; take: [number, number, number][]; miss: number; lame: boolean } | null => {
    const { p, d } = G.pointAt(e, s),
      u: V = [d[0] * dir, d[1] * dir],
      n: V = [-u[1], u[0]],
      z = G.heightAt(e, s),
      on = (y: number): V => [p[0] + n[0] * y, p[1] + n[1] * y];
    if (onRoad(p)) return null;
    const all = G.crossSection(p, u, WIDE).filter(
        (h) => !under(G.edges[h.e], h.s) && Math.abs(G.heightAt(G.edges[h.e], h.s) - z) < 1.3,
      ),
      me = all.findIndex((h) => h.e === e.id && Math.abs(h.y) < 0.3);
    if (me < 0) return null;
    const floors = decks
      .filter((k) => Math.abs(k.z - z) < 1.6 && G.dist(k.ring[0], p) < 700)
      .flatMap((k) => {
        const ys: number[] = [];
        for (let i = 1; i < k.ring.length; i++) {
          const a = k.ring[i - 1],
            b = k.ring[i],
            da = (a[0] - p[0]) * u[0] + (a[1] - p[1]) * u[1],
            db = (b[0] - p[0]) * u[0] + (b[1] - p[1]) * u[1];
          if (da <= 0 === db <= 0) continue;
          const q = G.lerp(a, b, da / (da - db));
          ys.push((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]);
        }
        ys.sort((a, b) => a - b);
        const out: [number, number][] = [];
        for (let i = 1; i < ys.length; i += 2) out.push([ys[i - 1], ys[i]]);
        return out;
      });
    // the tracks that stand together: up to the width of an island platform apart
    let lo = me,
      hi = me;
    while (lo > 0 && all[lo].y - all[lo - 1].y < 16) lo--;
    while (hi < all.length - 1 && all[hi + 1].y - all[hi].y < 16) hi++;
    const near = all.slice(lo, hi + 1),
      wants = near.filter((h) => {
        const o = G.edges[h.e],
          q = G.pointAt(o, h.s).d;
        return (
          o.wire &&
          shown.has(o.id) &&
          (o.cls !== 'c' || o.id === e.id) &&
          Math.abs(q[0] * u[0] + q[1] * u[1]) > 0.96 &&
          h.s > 1 &&
          h.s < o.len - 1
        );
      });
    const need = wants.filter(
      (h, i) =>
        (h.e === e.id && Math.abs(h.y) < 0.3) ||
        (!held(h.e, h.s, 22) && !wants.some((o, j) => j !== i && Math.abs(o.y - h.y) < 1.2 && (j < i || o.e === e.id))),
    );
    if (!need.length) return null;
    const ramp = (G.isRamp(e) || G.isBox(e)) && z < -0.4,
      steel = viaduct(e) || G.isRamp(e) || G.isBox(e);
    // places for a mast: beside the outer tracks, between tracks that stand far enough apart, in the middle of a platform
    const slots: { y: number; foot: number; kind: Leg['kind'] }[] = [],
      slot = (y: number, foot = viaduct(e) ? -0.9 : 0, kind: Leg['kind'] = steel ? 1 : 0) => {
        if (room(on(y), z) < CLEAR + 0.05) return;
        /* the drawn track may lie some centimetres off its exact curve */ if (road(on(y))) blocked = true;
        else slots.push({ y, foot, kind });
      };
    let blocked = false,
      lame = false; // lame: a beam on one leg only because the other would stand in a road
    const outer = (h: G.Hit, way: 1 | -1) => {
      if (ramp) {
        const w = side(G.edges[h.e], h.s, (h.along ? way : -way) as 1 | -1, []);
        if (w.k === 1) {
          const foot = 0.95 - z;
          slot(h.y + way * (foot > 5.4 ? w.d : w.d + 0.17), foot > 5.4 ? 0 : foot, foot > 5.4 ? 2 : 1);
        }
        return;
      }
      const f = floors
          .filter((q) => (way === 1 ? q[1] > h.y && q[0] < h.y + 9 : q[0] < h.y && q[1] > h.y - 9))
          .map((q) => (way === 1 ? q : ([-q[1], -q[0]] as [number, number])))
          .sort((a, b) => a[0] - b[0])[0],
        y = h.y * way;
      if (!f) {
        for (const k of [OFF, OFF + 0.6, OFF + 1.4]) {
          const was = slots.length;
          slot((y + k) * way);
          if (slots.length > was) return;
        }
        return;
      }
      const wide = f[1] - f[0];
      for (const q of wide < 6.5
        ? [f[1] + 0.5, f[1] - 0.6, (f[0] + f[1]) / 2]
        : [Math.min(f[0] + 4, (f[0] + f[1]) / 2), f[1] + 0.5]) {
        const was = slots.length;
        slot(q * way);
        if (slots.length > was) return;
      }
    };
    outer(near[0], -1);
    const L0 = slots.at(-1),
      inner = slots.length;
    for (let i = 1; i < near.length; i++) {
      const a = near[i - 1].y,
        b = near[i].y,
        g = b - a,
        f = floors.find((q) => q[0] > a - 0.5 && q[1] < b + 0.5 && q[1] - q[0] > 2);
      if (g < CLEAR * 2 || ramp) continue;
      if (f) slot((f[0] + f[1]) / 2);
      else if (g < MID) continue;
      else if (g < 8.6) slot((a + b) / 2);
      else {
        slot(a + OFF);
        slot(b - OFF);
      } // between two tracks only where a mast really fits, so that a double line keeps its masts outside all along
    }
    const between = slots.slice(inner);
    outer(near.at(-1)!, 1);
    const R0 = slots.length > inner + between.length ? slots.at(-1) : undefined;
    // Three tracks or more side by side: one portal over all of them, its legs outside the outer tracks (and on a platform or between tracks only where the portal would be too wide), every track hanging from it. Supports along a station then look alike.
    let portal = false;
    const wired = near.filter((h) => {
      const o = G.edges[h.e],
        q = G.pointAt(o, h.s).d;
      return o.wire && shown.has(o.id) && o.cls !== 'c' && Math.abs(q[0] * u[0] + q[1] * u[1]) > 0.96;
    }).length; // a crossover or a dead siding between two tracks does not make them three
    if (wired >= 3 && L0 && R0 && !ramp) {
      const legsAt = [L0];
      let cur = L0;
      while (R0.y - cur.y > BEAM) {
        const q = between
          .filter((x) => x.kind !== 2 && x.y > cur.y + 4 && x.y - cur.y <= BEAM)
          .sort((a, b) => b.y - a.y)[0];
        if (!q) break;
        legsAt.push(q);
        cur = q;
      }
      if (R0.y - cur.y <= BEAM) {
        legsAt.push(R0);
        slots.splice(0, slots.length, ...legsAt);
        portal = true;
      }
    }
    slots.sort((a, b) => a.y - b.y);
    if (!slots.length) return null;
    const legs: Leg[] = [],
      leg = (i: number) => {
        const q = slots[i];
        let k = legs.findIndex((l) => l.y === q.y);
        if (k < 0) k = legs.push({ ...q, beam: false, tight: false }) - 1;
        return k;
      };
    const arms: Arm[] = [],
      posts: number[] = [],
      beams: [number, number][] = [],
      take: [number, number, number][] = [],
      loose: G.Hit[] = [];
    const give = (h: G.Hit, from: number) => {
      const k = curve(G.edges[h.e], h.s) * (h.along ? 1 : -1),
        o = Math.abs(k) > CURVED ? (k > 0 ? -PULL : PULL) : h === need[0] || need.indexOf(h) % 2 === 0 ? off : -off;
      arms.push({ y: h.y, on: [h.e, h.s, h.along], dz: G.heightAt(G.edges[h.e], h.s) - z, from, off: o });
      take.push([h.e, h.s, h.along ? o : -o]);
    };
    for (const h of need) {
      const left = slots.findLastIndex((q) => q.y < h.y),
        right = slots.findIndex((q) => q.y > h.y),
        open = (i: number) =>
          i >= 0 && Math.abs(slots[i].y - h.y) <= REACH && !near.some((o) => (o.y - h.y) * (o.y - slots[i].y) < 0),
        L = open(left),
        K = open(right);
      if ((!L && !K) || portal) {
        loose.push(h);
        continue;
      }
      const i =
        L && K
          ? near.length === 1
            ? lean === 1
              ? right
              : left
            : Math.abs(slots[left].y - h.y) < Math.abs(slots[right].y - h.y) - 0.2
              ? left
              : Math.abs(slots[right].y - h.y) < Math.abs(slots[left].y - h.y) - 0.2
                ? right
                : h.y > 0
                  ? right
                  : left
          : L
            ? left
            : right;
      give(h, leg(i));
    }
    let miss = 0;
    for (let i = 0; i < loose.length;) {
      // these hang from a beam
      let left = slots.findLastIndex((q) => q.y < loose[i].y && q.kind !== 2),
        j = i;
      const right = slots.findIndex((q) => q.y > loose[i].y && q.kind !== 2);
      while (j + 1 < loose.length && right >= 0 && loose[j + 1].y < slots[right].y) j++;
      const run = loose.slice(i, j + 1);
      i = j + 1;
      if (left < 0 && right < 0) {
        miss += run.length;
        continue;
      }
      const a = left < 0 ? null : slots[left].y,
        b = right < 0 ? null : slots[right].y;
      if (a === null || b === null ? Math.max(...run.map((h) => Math.abs(h.y - (a ?? b)!))) > 8 : b - a > BEAM) {
        miss += run.length;
        continue;
      }
      if (a !== null && b !== null) {
        const L = leg(left),
          K = leg(right);
        legs[L].beam = legs[K].beam = true;
        beams.push([L, K]);
      } else {
        const K = leg(left < 0 ? right : left),
          end = left < 0 ? Math.min(...run.map((h) => h.y)) - 2.2 : Math.max(...run.map((h) => h.y)) + 2.2;
        legs[K].beam = true;
        beams.push([K, -1]);
        posts.push(end);
        lame ||= blocked;
      } // one leg only, where there is no room for the other
      for (let k = 0; k < run.length; k++) {
        const h = run[k],
          o = run[k + 1];
        if (o && o.y - h.y < 6 && o.y - h.y > 3) {
          const q = -1 - (posts.push((h.y + o.y) / 2) - 1);
          give(h, q);
          give(o, q);
          k++;
          continue;
        }
        const edge = (s: 1 | -1) =>
            near.filter((x) => (x.y - h.y) * s > 0.5).reduce((t, x) => Math.min(t, (x.y - h.y) * s), 9),
          s = edge(1) >= edge(-1) ? 1 : -1;
        give(h, -1 - (posts.push(h.y + s * Math.min(2.1, Math.max(1.5, edge(s) / 2))) - 1));
      }
    }
    if (!arms.length) return null;
    return { s: { p, u, z, bridge: viaduct(e), legs, beams, posts, arms }, take, miss, lame };
  };

  // --- walk along the lines, main tracks first, and set a support every span
  const done = new Set<number>(),
    bend = (e: G.Edge, s: number) => {
      const a = G.pointAt(e, Math.max(0, s - 20)).d,
        b = G.pointAt(e, Math.min(e.len, s + 20)).d,
        l = Math.min(e.len, s + 20) - Math.max(0, s - 20);
      return Math.abs(Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0])))) / (l || 1);
    };
  const straight = (state: number, ok: (e: G.Edge) => boolean): number | undefined =>
    G.next[state].find((t) => {
      const e = G.edges[t >> 1];
      return !done.has(e.id) && ok(e);
    });
  for (const rank of ['m', 's', 'y', 'p', 'c'] as const)
    for (const seed of G.edges
      .filter((e) => e.cls === rank && e.wire && shown.has(e.id) && (rank !== 'c' || e.len > 60))
      .sort((a, b) => b.len - a.len)) {
      // a long crossover gets supports of its own; a short one hangs from the wires of the tracks it joins
      if (done.has(seed.id)) continue;
      const ok = (e: G.Edge) => e.cls === rank && e.wire && shown.has(e.id),
        chain = [seed.id * 2];
      done.add(seed.id);
      for (let t = straight(chain.at(-1)!, ok); t !== undefined; t = straight(chain.at(-1)!, ok)) {
        chain.push(t);
        done.add(t >> 1);
      }
      for (let t = straight(G.rev(chain[0]), ok); t !== undefined; t = straight(G.rev(chain[0]), ok)) {
        chain.unshift(G.rev(t));
        done.add(t >> 1);
      }
      let since = rank === 'm' || rank === 'c' ? SPAN / 2 : 12,
        sign: 1 | -1 = 1,
        count = 0,
        last: Support | null = null; // metres still to go to the next support
      for (const state of chain) {
        const e = G.edges[state >> 1],
          dir: 1 | -1 = state & 1 ? -1 : 1,
          at = (x: number) => (state & 1 ? e.len - x : x);
        const shut = G.isBox(e) ? (s: number) => !open(e, s) : null;
        if (
          under(e) &&
          !(
            shut &&
            Array.from({ length: Math.ceil(e.len / 4) + 1 }, (_, i) => Math.min(e.len, i * 4)).some((x) => !shut(x))
          )
        ) {
          since = Math.min(since, 14);
          last = null;
          continue;
        }
        let x = since;
        for (; x < e.len;) {
          const own = (hooks.get(e.id) ?? [])
            .map((h) => at(h[0]))
            .filter((q) => q > x - 30)
            .sort((a, b) => a - b)[0]; // already held by a support made for the next track
          if (own !== undefined && own < x + 26) {
            x = Math.max(own + SPAN, x + 8);
            last = null;
            continue;
          }
          let best: ReturnType<typeof design> = null,
            where = x;
          const worth = (r: NonNullable<typeof best>) => r.take.length - r.miss - (r.lame ? 0.5 : 0);
          for (const q of [0, -4, 4, -8, 8, -13, 12, -18, 17, -23, 21, -28]) {
            if (Math.abs(q) > 18 && best && !best.lame) break;
            const s = x + q;
            if (s < 2 || s > e.len - 2 || held(e.id, at(s), 14) || shut?.(at(s))) continue;
            const r = design(e, at(s), dir, sign * STAGGER, 1);
            if (r && (!best || worth(r) > worth(best))) {
              best = r;
              where = s;
              if (!r.miss && !r.lame) break;
            }
          }
          const r = bend(e, at(where)),
            step = Math.max(24, Math.min(SPAN, Math.sqrt((8 * SAG_MAX) / (r || 1e-6))));
          if (best) {
            for (const [id, s, o] of best.take) (hooks.get(id) ?? hooks.set(id, []).get(id)!).push([s, o]);
            const S = best.s;
            if (rank === 'm' && count++ % 24 === 12)
              for (const a of S.arms)
                if (a.from >= 0 && S.legs[a.from].kind !== 2 && S.legs[a.from].foot <= 0) S.legs[a.from].tight = true;
            if (last && G.dist(last.p, S.p) < 78)
              for (const way of [1, -1]) {
                const pick = (q: Support) => q.legs.filter((l) => l.kind !== 2).sort((a, b) => (b.y - a.y) * way)[0],
                  a = pick(last),
                  b = pick(S);
                if (a && b && !a.to && a.y * way > 0 && b.y * way > 0 && Math.abs(a.y - b.y) < 4) {
                  a.to = [S.p[0] - S.u[1] * b.y, S.p[1] + S.u[0] * b.y];
                  a.up = S.z - last.z;
                }
              }
            supports.push(S);
            last = S;
            sign = -sign as 1 | -1;
            x = where + step;
          } else {
            x += 22;
            last = null;
          }
        }
        since = Math.max(3, x - e.len);
      }
      // where the wired line ends, in a siding with a buffer stop or where the next track has no wire, its wire is anchored to a last support a few metres before the end: without it the end of the wire would hang in the air, or be left out over as much as a span
      for (const st of [chain.at(-1)!, G.rev(chain[0])]) {
        const e = G.edges[st >> 1];
        if (under(e) || G.next[st].some((t) => G.edges[t >> 1].wire)) continue;
        const at = (x: number) => (st & 1 ? e.len - x : x),
          far = Math.max(-Infinity, ...(hooks.get(e.id) ?? []).map((h) => at(h[0])));
        if (e.len - far <= 14) continue;
        for (const q of [6, 9, 12, 4]) {
          const s = e.len - q;
          if (s < 2 || s - far < 8) continue;
          const r = design(e, at(s), st & 1 ? -1 : 1, sign * STAGGER, 1);
          if (!r) continue;
          for (const [id, x, o] of r.take) (hooks.get(id) ?? hooks.set(id, []).get(id)!).push([x, o]);
          supports.push(r.s);
          break;
        }
      }
    }
  for (const l of hooks.values()) l.sort((a, b) => a[0] - b[0]);

  // --- how high the messenger wire is where two edges meet: on the curve between the supports on either side
  const ends = new Map<number, [number, number]>(),
    reachOf = (state: number, left: number): number => {
      const e = G.edges[state >> 1],
        h = hooks.get(e.id);
      if (h?.length) return state & 1 ? e.len - h.at(-1)![0] : h[0][0];
      if (e.len > left) return left;
      return Math.min(
        left,
        e.len +
          Math.min(Infinity, ...G.next[state].filter((t) => G.edges[t >> 1].wire).map((t) => reachOf(t, left - e.len))),
      );
    };
  const node = new Map<number, number>(),
    height = (n: number): number => {
      const was = node.get(n);
      if (was !== undefined) return was;
      const l = G.starts.get(n)!.filter((s) => G.edges[s >> 1].wire),
        tube = l.map((s) => G.edges[s >> 1]).filter((e) => under(e));
      const d = l.map((s) => reachOf(s, 70)).sort((a, b) => a - b),
        h = tube.some((e) => G.isBox(e))
          ? BOX
          : tube.length
            ? LOW
            : l.length < 2
              ? HIGH
              : Math.max(5.75, HIGH - SAG * d[0] * d[1]);
      node.set(n, h);
      return h;
    };
  for (const e of G.edges) if (e.wire) ends.set(e.id, [height(e.a), height(e.b)]);

  // --- which ends of a track's wire reach a support on the track that carries it on, no more than SPAN_MAX away: the page leaves out the rest, which nothing would hold up
  const into = (t: number) => {
    const f = G.edges[t >> 1];
    return under(f, t & 1 ? f.len : 0) ? 0 : reachOf(t, SPAN_MAX + 1);
  }; // a tunnel holds the wire at its mouth
  const onward = (e: G.Edge, end: 0 | 1) => {
    const go = G.next[e.id * 2 + (end ? 0 : 1)].filter((t) => G.edges[t >> 1].wire);
    return go.length ? Math.min(...go.map(into)) : Infinity;
  };
  const sure = new Map<number, [boolean, boolean]>();
  for (const e of G.edges) {
    const h = hooks.get(e.id) ?? [];
    if (!e.wire || (under(e) && !h.length)) continue;
    const a = onward(e, 0),
      b = onward(e, 1),
      x: [boolean, boolean] = h.length
        ? [h[0][0] + a <= SPAN_MAX, e.len - h.at(-1)![0] + b <= SPAN_MAX]
        : ((ok) => [ok, ok] as [boolean, boolean])(
            a + e.len + b <= SPAN_MAX || (e.cls === 'c' && a < Infinity && b < Infinity),
          ); // a crossover hangs from the wires of the two tracks it joins
    if (!x[0] || !x[1]) sure.set(e.id, x);
  }
  return { supports, hooks, ends, held: sure };
}
