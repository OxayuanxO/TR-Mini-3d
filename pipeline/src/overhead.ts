// Where the masts of the overhead line stand. OpenStreetMap says which tracks have a line but hardly ever where its masts are, so they are laid out here
// the way TRA builds them: a mast with its own arm beside one or two tracks, a lattice beam on two legs over three or more, and nothing in the way of a train or a platform edge.
import * as G from './track-graph.ts';
import { side, type Deck } from './tunnels.ts';
type V = G.V;

/** Metres: usual distance between masts, and from the middle of a track to a mast; what an arm can reach; least distance of a mast from any track; longest beam. */
const SPAN = 50, OFF = 2.95, REACH = 3.75, CLEAR = 2.6, BEAM = 62, WIDE = 48;
/** The wire runs from side to side of the track, 20 cm off its middle at the masts, so that it wears pantographs evenly. */
const STAGGER = 2;
/** Above the rails' base: the messenger wire at a mast, inside a tunnel of rock and in a city tunnel. Its sag is that of a 50 m span with 45 cm. */
const HIGH = 6.5, LOW = 5.9, BOX = 5.62, SAG = 0.00072;
export interface Leg { y: number; /** Foot above the rails' base. */ foot: number; /** 0 concrete, 1 white steel tube, 2 a bracket on a wall. */ kind: 0 | 1 | 2; /** Carries a beam. */ beam: boolean; /** Weights that keep the wires tight hang here. */ tight: boolean; /** Where the earth wire on top of it leads: to the same side of the next support, which stands this much higher. */ to?: V; up?: number }
export interface Arm { y: number; dz: number; /** Hangs from leg n, or from drop post -1 - n. */ from: number; off: number }
export interface Support { p: V; u: V; z: number; bridge: boolean; legs: Leg[]; beams: [number, number][]; posts: number[]; arms: Arm[] }

// --- everything a mast has to keep clear of
interface Seg { a: V; b: V; za: number; zb: number }
const CELL = 60, cells = new Map<string, Seg[]>(), put = (s: Seg) => { const n = Math.ceil(G.dist(s.a, s.b) / 40) || 1, seen = new Set<string>(); for (let i = 0; i <= n; i++) { const q = G.lerp(s.a, s.b, i / n), k = `${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)}`; if (!seen.has(k)) { seen.add(k); (cells.get(k) ?? cells.set(k, []).get(k)!).push(s); } } };
/** Where the roof of a city tunnel would stand out of the street, its first metres are an open ramp all the same (the page draws them so, see zone.ts): the line hangs there from the walls. */
const ROOF = 6.55, open = (e: G.Edge, s: number) => G.isBox(e) && G.heightAt(e, s) + ROOF >= 0;
const under = (e: G.Edge, s?: number) => e.st === 't' && !(s !== undefined && open(e, s));
/** Room around a point from the nearest track that passes between its foot and its top. */
const room = (q: V, z: number): number => {
  let d = 9; const cx = Math.floor(q[0] / CELL), cy = Math.floor(q[1] / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of cells.get(`${cx + i},${cy + j}`) ?? []) { const ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], t = Math.max(0, Math.min(1, ((q[0] - s.a[0]) * ex + (q[1] - s.a[1]) * ey) / (ex * ex + ey * ey || 1))), h = s.za + (s.zb - s.za) * t; if (h < z - 4 || h > z + 8.5) continue; d = Math.min(d, Math.hypot(q[0] - s.a[0] - ex * t, q[1] - s.a[1] - ey * t)); }
  return d;
};

/** `shown` are the tracks that will be drawn: nothing is hung over the others. */
export function overhead(decks: Deck[], shown: Set<number>): { supports: Support[]; hooks: Map<number, [number, number][]>; ends: Map<number, [number, number]> } {
  for (const e of G.edges) if (!under(e) || G.isBox(e)) for (let i = 1; i < e.pts.length; i++) { const s0 = e.cum[i - 1], l = e.cum[i] - s0, n = Math.ceil(l / 20) || 1, q = (k: number) => G.lerp(e.pts[i - 1], e.pts[i], k / n), h = (k: number) => G.heightAt(e, s0 + (l * k) / n); for (let k = 0; k < n; k++) if (!under(e, s0 + (l * k) / n) || !under(e, s0 + (l * (k + 1)) / n)) put({ a: q(k), b: q(k + 1), za: h(k), zb: h(k + 1) }); } // in short pieces: a bridge rises between two points of the map
  for (const l of G.otherRail) for (let i = 1; i < l.length; i++) put({ a: l[i - 1], b: l[i], za: 0, zb: 0 });
  const crossings = [...G.nodeTag].filter(([, t]) => t === 'level_crossing' || t === 'crossing').map(([n]) => G.nodePos(n)).filter(Boolean), crossing = new Map<string, V[]>(); for (const c of crossings) { const k = `${Math.floor(c[0] / 100)},${Math.floor(c[1] / 100)}`; (crossing.get(k) ?? crossing.set(k, []).get(k)!).push(c); }
  const onRoad = (p: V) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of crossing.get(`${Math.floor(p[0] / 100) + i},${Math.floor(p[1] / 100) + j}`) ?? []) if (G.dist(c, p) < 7) return true; return false; };
  const hooks = new Map<number, [number, number][]>(), supports: Support[] = [];
  const held = (e: number, s: number, d: number) => (hooks.get(e) ?? []).some((h) => Math.abs(h[0] - s) < d);

  /** The support at `s` on an edge, with an arm for every track beside it that still needs one. */
  const design = (e: G.Edge, s: number, dir: 1 | -1, off: number, lean: 1 | -1): { s: Support; take: [number, number, number][]; miss: number } | null => {
    const { p, d } = G.pointAt(e, s), u: V = [d[0] * dir, d[1] * dir], n: V = [-u[1], u[0]], z = G.heightAt(e, s), on = (y: number): V => [p[0] + n[0] * y, p[1] + n[1] * y]; if (onRoad(p)) return null;
    const all = G.crossSection(p, u, WIDE).filter((h) => !under(G.edges[h.e], h.s) && Math.abs(G.heightAt(G.edges[h.e], h.s) - z) < 1.3), me = all.findIndex((h) => h.e === e.id && Math.abs(h.y) < 0.3); if (me < 0) return null;
    const floors = decks.filter((k) => Math.abs(k.z - z) < 1.6 && G.dist(k.ring[0], p) < 700).flatMap((k) => { const ys: number[] = []; for (let i = 1; i < k.ring.length; i++) { const a = k.ring[i - 1], b = k.ring[i], da = (a[0] - p[0]) * u[0] + (a[1] - p[1]) * u[1], db = (b[0] - p[0]) * u[0] + (b[1] - p[1]) * u[1]; if ((da <= 0) === (db <= 0)) continue; const q = G.lerp(a, b, da / (da - db)); ys.push((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]); } ys.sort((a, b) => a - b); const out: [number, number][] = []; for (let i = 1; i < ys.length; i += 2) out.push([ys[i - 1], ys[i]]); return out; });
    // the tracks that stand together: up to the width of an island platform apart
    let lo = me, hi = me; while (lo > 0 && all[lo].y - all[lo - 1].y < 16) lo--; while (hi < all.length - 1 && all[hi + 1].y - all[hi].y < 16) hi++;
    const near = all.slice(lo, hi + 1), wants = near.filter((h) => { const o = G.edges[h.e], q = G.pointAt(o, h.s).d; return o.wire && shown.has(o.id) && o.cls !== 'c' && Math.abs(q[0] * u[0] + q[1] * u[1]) > 0.96 && h.s > 1 && h.s < o.len - 1; });
    const need = wants.filter((h, i) => (h.e === e.id && Math.abs(h.y) < 0.3) || (!held(h.e, h.s, 22) && !wants.some((o, j) => j !== i && Math.abs(o.y - h.y) < 1.2 && (j < i || o.e === e.id)))); if (!need.length) return null;
    const ramp = (G.isRamp(e) || G.isBox(e)) && z < -0.4, steel = e.st === 'b' || G.isRamp(e) || G.isBox(e);
    // places for a mast: beside the outer tracks, between tracks that stand far enough apart, in the middle of a platform
    const slots: { y: number; foot: number; kind: Leg['kind'] }[] = [], slot = (y: number, foot = e.st === 'b' ? -0.9 : 0, kind: Leg['kind'] = steel ? 1 : 0) => { if (room(on(y), z) >= CLEAR) slots.push({ y, foot, kind }); };
    const outer = (h: G.Hit, way: 1 | -1) => {
      if (ramp) { const w = side(G.edges[h.e], h.s, (h.along ? way : -way) as 1 | -1, []); if (w.k === 1) { const foot = 0.95 - z; slot(h.y + way * (foot > 5.4 ? w.d : w.d + 0.17), foot > 5.4 ? 0 : foot, foot > 5.4 ? 2 : 1); } return; }
      const f = floors.filter((q) => (way === 1 ? q[1] > h.y && q[0] < h.y + 9 : q[0] < h.y && q[1] > h.y - 9)).map((q) => (way === 1 ? q : ([-q[1], -q[0]] as [number, number]))).sort((a, b) => a[0] - b[0])[0], y = h.y * way;
      if (!f) { for (const k of [OFF, OFF + 0.6, OFF + 1.4]) { const was = slots.length; slot((y + k) * way); if (slots.length > was) return; } return; }
      const wide = f[1] - f[0]; for (const q of wide < 6.5 ? [f[1] + 0.5, f[1] - 0.6, (f[0] + f[1]) / 2] : [Math.min(f[0] + 4, (f[0] + f[1]) / 2), f[1] + 0.5]) { const was = slots.length; slot(q * way); if (slots.length > was) return; }
    };
    outer(near[0], -1);
    for (let i = 1; i < near.length; i++) {
      const a = near[i - 1].y, b = near[i].y, g = b - a, f = floors.find((q) => q[0] > a - 0.5 && q[1] < b + 0.5 && q[1] - q[0] > 2); if (g < CLEAR * 2 || ramp) continue;
      if (f) slot((f[0] + f[1]) / 2); else if (g < 8.6) slot((a + b) / 2); else { slot(a + OFF); slot(b - OFF); }
    }
    outer(near.at(-1)!, 1); slots.sort((a, b) => a.y - b.y); if (!slots.length) return null;
    const legs: Leg[] = [], leg = (i: number) => { const q = slots[i]; let k = legs.findIndex((l) => l.y === q.y); if (k < 0) k = legs.push({ ...q, beam: false, tight: false }) - 1; return k; };
    const arms: Arm[] = [], posts: number[] = [], beams: [number, number][] = [], take: [number, number, number][] = [], loose: G.Hit[] = [];
    const give = (h: G.Hit, from: number) => { const o = h === need[0] || need.indexOf(h) % 2 === 0 ? off : -off; arms.push({ y: h.y, dz: G.heightAt(G.edges[h.e], h.s) - z, from, off: o }); take.push([h.e, h.s, h.along ? o : -o]); };
    for (const h of need) {
      const left = slots.findLastIndex((q) => q.y < h.y), right = slots.findIndex((q) => q.y > h.y), open = (i: number) => i >= 0 && Math.abs(slots[i].y - h.y) <= REACH && !near.some((o) => (o.y - h.y) * (o.y - slots[i].y) < 0), L = open(left), K = open(right);
      if (!L && !K) { loose.push(h); continue; }
      const i = L && K ? (near.length === 1 ? (lean === 1 ? right : left) : Math.abs(slots[left].y - h.y) < Math.abs(slots[right].y - h.y) - 0.2 ? left : Math.abs(slots[right].y - h.y) < Math.abs(slots[left].y - h.y) - 0.2 ? right : h.y > 0 ? right : left) : L ? left : right; give(h, leg(i));
    }
    let miss = 0;
    for (let i = 0; i < loose.length;) { // these hang from a beam
      let left = slots.findLastIndex((q) => q.y < loose[i].y && q.kind !== 2), j = i; const right = slots.findIndex((q) => q.y > loose[i].y && q.kind !== 2); while (j + 1 < loose.length && right >= 0 && loose[j + 1].y < slots[right].y) j++;
      const run = loose.slice(i, j + 1); i = j + 1; if (left < 0 && right < 0) { miss += run.length; continue; }
      const a = left < 0 ? null : slots[left].y, b = right < 0 ? null : slots[right].y; if (a === null || b === null ? Math.max(...run.map((h) => Math.abs(h.y - (a ?? b)!))) > 8 : b - a > BEAM) { miss += run.length; continue; }
      if (a !== null && b !== null) { const L = leg(left), K = leg(right); legs[L].beam = legs[K].beam = true; beams.push([L, K]); }
      else { const K = leg(left < 0 ? right : left), end = left < 0 ? Math.min(...run.map((h) => h.y)) - 2.2 : Math.max(...run.map((h) => h.y)) + 2.2; legs[K].beam = true; beams.push([K, -1]); posts.push(end); } // one leg only, where there is no room for the other
      for (let k = 0; k < run.length; k++) {
        const h = run[k], o = run[k + 1]; if (o && o.y - h.y < 6 && o.y - h.y > 3) { const q = -1 - (posts.push((h.y + o.y) / 2) - 1); give(h, q); give(o, q); k++; continue; }
        const edge = (s: 1 | -1) => near.filter((x) => (x.y - h.y) * s > 0.5).reduce((t, x) => Math.min(t, (x.y - h.y) * s), 9), s = edge(1) >= edge(-1) ? 1 : -1; give(h, -1 - (posts.push(h.y + s * Math.min(2.1, Math.max(1.5, edge(s) / 2))) - 1));
      }
    }
    if (!arms.length) return null;
    return { s: { p, u, z, bridge: e.st === 'b', legs, beams, posts, arms }, take, miss };
  };

  // --- walk along the lines, main tracks first, and set a support every span
  const done = new Set<number>(), bend = (e: G.Edge, s: number) => { const a = G.pointAt(e, Math.max(0, s - 20)).d, b = G.pointAt(e, Math.min(e.len, s + 20)).d, l = Math.min(e.len, s + 20) - Math.max(0, s - 20); return Math.abs(Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0])))) / (l || 1); };
  const straight = (state: number, ok: (e: G.Edge) => boolean): number | undefined => G.next[state].find((t) => { const e = G.edges[t >> 1]; return !done.has(e.id) && ok(e); });
  for (const rank of ['m', 's', 'y', 'p'] as const) for (const seed of G.edges.filter((e) => e.cls === rank && e.wire && shown.has(e.id)).sort((a, b) => b.len - a.len)) {
    if (done.has(seed.id)) continue; const ok = (e: G.Edge) => e.cls === rank && e.wire && shown.has(e.id), chain = [seed.id * 2]; done.add(seed.id);
    for (let t = straight(chain.at(-1)!, ok); t !== undefined; t = straight(chain.at(-1)!, ok)) { chain.push(t); done.add(t >> 1); }
    for (let t = straight(G.rev(chain[0]), ok); t !== undefined; t = straight(G.rev(chain[0]), ok)) { chain.unshift(G.rev(t)); done.add(t >> 1); }
    let since = rank === 'm' ? SPAN / 2 : 12, sign: 1 | -1 = 1, count = 0, last: Support | null = null; // metres still to go to the next support
    for (const state of chain) {
      const e = G.edges[state >> 1], dir: 1 | -1 = state & 1 ? -1 : 1, at = (x: number) => (state & 1 ? e.len - x : x); const shut = G.isBox(e) ? (s: number) => !open(e, s) : null; if (under(e) && !(shut && Array.from({ length: Math.ceil(e.len / 4) + 1 }, (_, i) => Math.min(e.len, i * 4)).some((x) => !shut(x)))) { since = Math.min(since, 14); last = null; continue; }
      let x = since;
      for (; x < e.len;) {
        const own = (hooks.get(e.id) ?? []).map((h) => at(h[0])).filter((q) => q > x - 30).sort((a, b) => a - b)[0]; // already held by a support made for the next track
        if (own !== undefined && own < x + 26) { x = Math.max(own + SPAN, x + 8); last = null; continue; }
        let best: ReturnType<typeof design> = null, where = x; for (const q of [0, -4, 4, -8, 8, -13, 12, -18, 17]) { const s = x + q; if (s < 2 || s > e.len - 2 || held(e.id, at(s), 14) || shut?.(at(s))) continue; const r = design(e, at(s), dir, sign * STAGGER, 1); if (r && (!best || r.take.length - r.miss > best.take.length - best.miss)) { best = r; where = s; if (!r.miss) break; } }
        const r = bend(e, at(where)), step = Math.max(28, Math.min(SPAN, Math.sqrt(8 * 0.55 / (r || 1e-6))));
        if (best) {
          for (const [id, s, o] of best.take) (hooks.get(id) ?? hooks.set(id, []).get(id)!).push([s, o]);
          const S = best.s; if (rank === 'm' && count++ % 24 === 12) for (const a of S.arms) if (a.from >= 0 && S.legs[a.from].kind !== 2 && S.legs[a.from].foot <= 0) S.legs[a.from].tight = true;
          if (last && G.dist(last.p, S.p) < 78) for (const way of [1, -1]) { const pick = (q: Support) => q.legs.filter((l) => l.kind !== 2).sort((a, b) => (b.y - a.y) * way)[0], a = pick(last), b = pick(S); if (a && b && !a.to && a.y * way > 0 && b.y * way > 0 && Math.abs(a.y - b.y) < 7) { a.to = [S.p[0] - S.u[1] * b.y, S.p[1] + S.u[0] * b.y]; a.up = S.z - last.z; } }
          supports.push(S); last = S; sign = -sign as 1 | -1; x = where + step;
        } else { x += 22; last = null; }
      }
      since = Math.max(3, x - e.len);
    }
  }
  for (const l of hooks.values()) l.sort((a, b) => a[0] - b[0]);

  // --- how high the messenger wire is where two edges meet: on the curve between the supports on either side
  const ends = new Map<number, [number, number]>(), reachOf = (state: number, left: number): number => { const e = G.edges[state >> 1], h = hooks.get(e.id); if (h?.length) return state & 1 ? e.len - h.at(-1)![0] : h[0][0]; if (e.len > left) return left; return Math.min(left, e.len + Math.min(Infinity, ...G.next[state].filter((t) => G.edges[t >> 1].wire).map((t) => reachOf(t, left - e.len)))); };
  const node = new Map<number, number>(), height = (n: number): number => {
    const was = node.get(n); if (was !== undefined) return was; const l = G.starts.get(n)!.filter((s) => G.edges[s >> 1].wire), tube = l.map((s) => G.edges[s >> 1]).filter((e) => under(e));
    const d = l.map((s) => reachOf(s, 70)).sort((a, b) => a - b), h = tube.some((e) => G.isBox(e)) ? BOX : tube.length ? LOW : l.length < 2 ? HIGH : Math.max(5.75, HIGH - SAG * d[0] * d[1]); node.set(n, h); return h;
  };
  for (const e of G.edges) if (e.wire) ends.set(e.id, [height(e.a), height(e.b)]);
  return { supports, hooks, ends };
}
