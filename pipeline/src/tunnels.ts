// The space around tracks below the ground: where a tunnel has its walls, where the next track shares it, where a platform begins.
// TRA's city tunnels are cut and cover: one wide box around all tracks and platforms, with an open ramp in front of each mouth.
import * as G from './track-graph.ts';
type V = G.V;

/** Middle of the track to the wall; tracks nearer to each other than JOIN stand in one space; from COLUMNS apart there are pillars between them. */
const WALL = 2.7, JOIN = 13.5, COLUMNS = 7, EDGE = 3.2, STEP = 3;
/** What limits the space on one side: 0 the next track (halfway), 1 a wall, 2 a platform, 3 as 0 with pillars that this track draws. */
export type Limit = [s: number, d: number, kind: 0 | 1 | 2 | 3];
export interface Space { /** box = cut and cover, arch = through a hill, cover = something short built over the tracks, cut = open ramp. */ k: 'box' | 'arch' | 'cover' | 'cut'; l: Limit[]; r: Limit[]; /** 1 = mouth at the start, 2 = at the end. */ m?: number }
export interface Deck { z: number; ring: V[] }

const inside = (e: G.Edge, s: number) => e.st === 't' || G.heightAt(e, s) < -0.4;
/** What is beside a track at `s`, to its left (1) or right (-1). */
export function side(e: G.Edge, s: number, way: 1 | -1, decks: Deck[]): { d: number; k: 0 | 1 | 2 | 3 } {
  s = Math.max(Math.min(0.4, e.len / 2), Math.min(Math.max(e.len - 0.4, e.len / 2), s)); // not on the joint itself, where every track ends
  const { p, d } = G.pointAt(e, s), n: V = [-d[1] * way, d[0] * way], z = G.heightAt(e, s); let track = Infinity, id = -1, deck = Infinity;
  for (const h of G.crossSection(p, d, JOIN + 1)) { const y = h.y * way, o = G.edges[h.e]; if (h.e !== e.id && y > 0.06 && y < track && (inside(o, h.s) ? Math.abs(G.heightAt(o, h.s) - z) < 3 : y < WALL + 2.5 && Math.abs(G.heightAt(o, h.s) - z) < 4.5)) { track = y; id = h.e; } } // a close one still outside, before its own mouth, shares the space too
  for (const k of decks) {
    if (Math.abs(k.z - z) > 2 || G.dist(k.ring[0], p) > 600) continue;
    for (let i = 1; i < k.ring.length; i++) { const a = k.ring[i - 1], b = k.ring[i], da = (a[0] - p[0]) * d[0] + (a[1] - p[1]) * d[1], db = (b[0] - p[0]) * d[0] + (b[1] - p[1]) * d[1]; if ((da <= 0) === (db <= 0)) continue; const q = G.lerp(a, b, da / (da - db)), y = (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1]; if (y > 0 && y < deck) deck = y; }
  }
  if (deck < EDGE && deck < track) return { d: deck, k: 2 };
  if (track < JOIN) return { d: track / 2, k: track > COLUMNS && e.id < id ? 3 : 0 };
  return { d: WALL, k: 1 };
}
function limits(e: G.Edge, from: number, to: number, way: 1 | -1, decks: Deck[]): Limit[] {
  const n = Math.max(1, Math.ceil((to - from) / STEP)), out: Limit[] = []; let a = from, was = side(e, a, way, decks); out.push([a, was.d, was.k]);
  for (let i = 1; i <= n; i++) {
    const b = from + ((to - from) * i) / n, now = side(e, b, way, decks);
    if (now.k !== was.k || Math.abs(now.d - was.d) > 1.2) { // the exact place where it changes
      let x = a, y = b, p = was, q = now; for (let j = 0; j < 5; j++) { const m = (x + y) / 2, c = side(e, m, way, decks); if (c.k === was.k && Math.abs(c.d - p.d) <= 1.2) { x = m; p = c; } else { y = m; q = c; } }
      out.push([(x + y) / 2, p.d, p.k], [(x + y) / 2, q.d, q.k]);
    }
    out.push([b, now.d, now.k]); a = b; was = now;
  }
  const keep: Limit[] = []; // only the corners
  out.forEach((q, i) => { const p = keep.at(-1), r = out[i + 1]; if (p && r && p[2] === q[2] && q[2] === r[2] && r[0] > q[0] && q[0] > p[0]) { let ok = true; for (let j = out.indexOf(p) + 1; j <= i; j++) if (Math.abs(p[1] + ((r[1] - p[1]) * (out[j][0] - p[0])) / (r[0] - p[0]) - out[j][1]) > 0.07) ok = false; if (ok) return; } keep.push(q); });
  return keep.map(([s, d, k]) => [Math.round(s * 10) / 10, Math.round(d * 100) / 100, k]);
}
/** The space along one edge, or null in the open. */
export function space(e: G.Edge, decks: Deck[]): Space | null {
  if (e.len < 0.5) return null;
  if (e.st === 't') {
    const m = [e.a, e.b].reduce((t, n, i) => t + (G.starts.get(n)!.some((x) => G.edges[x >> 1].st !== 't') ? i + 1 : 0), 0);
    return { k: G.isBox(e) ? 'box' : G.structureLength(e) < 400 ? 'cover' : 'arch', l: limits(e, 0, e.len, 1, decks), r: limits(e, 0, e.len, -1, decks), ...(m ? { m } : {}) };
  }
  const on: number[] = []; if (G.isRamp(e)) for (let s = 0, n = Math.ceil(e.len / 5), i = 0; i <= n; i++, s = (e.len * i) / n) if (G.heightAt(e, s) < -0.4) on.push(s);
  return on.length < 2 ? null : { k: 'cut', l: limits(e, on[0], on.at(-1)!, 1, decks), r: limits(e, on[0], on.at(-1)!, -1, decks) };
}
const close = (q: V, z: number) => [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071]].some((u) => G.crossSection(q, u as V, 3.9).some((h) => Math.abs(h.y) < 3.7 && Math.abs(G.heightAt(G.edges[h.e], h.s) - z) < 4 && G.dist(G.pointAt(G.edges[h.e], h.s).p, q) < 2.75));
/** Where an underground platform needs a wall of its own: along every part of its edge with no track's space behind it. */
export function backs(deck: Deck, decks: Deck[]): V[][] {
  const { ring, z } = deck, out: V[][] = []; let area = 0, open = true; for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  const clear = (q: V) => G.crossSection(q, [1, 0], 14).concat(G.crossSection(q, [0, 1], 14)).some((h) => { const e = G.edges[h.e]; if (!inside(e, h.s) || Math.abs(G.heightAt(e, h.s) - z) > 2) return false; const a = G.pointAt(e, h.s), along = (q[0] - a.p[0]) * a.d[0] + (q[1] - a.p[1]) * a.d[1], s = h.s + along; if (s < -0.5 || s > e.len + 0.5) return false; const b = G.pointAt(e, Math.max(0, Math.min(e.len, s))), y = (q[0] - b.p[0]) * -b.d[1] + (q[1] - b.p[1]) * b.d[0]; return Math.abs(y) <= Math.max(2.6, side(e, Math.max(0, Math.min(e.len, s)), y >= 0 ? 1 : -1, decks).d); });
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i], l = G.dist(a, b), n = Math.max(1, Math.round(l / 1.2)); if (l < 0.01) continue; const nx = ((b[1] - a[1]) / l) * Math.sign(area), ny = (-(b[0] - a[0]) / l) * Math.sign(area);
    for (let j = 0; j < n; j++) { const p = G.lerp(a, b, j / n), q = G.lerp(a, b, (j + 1) / n), m = G.lerp(p, q, 0.5), free = [p, m, q].some((x) => close(x, z)) || clear([m[0] + nx * 0.9, m[1] + ny * 0.9]); if (!free) { if (open) out.push([p]); out.at(-1)!.push(q); } open = free; }
  }
  return out.filter((l) => l.length > 2 || G.dist(l[0], l.at(-1)!) > 1.5).map((l) => l.filter((q, i) => { if (!i || i === l.length - 1) return true; const a = l[i - 1], b = l[i + 1], d = G.dist(a, b) || 1; return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / d > 0.004; }));
}
