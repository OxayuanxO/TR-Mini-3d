// What carries a track above the ground: banks with grass slopes or a wall, short spans between two plate girders, concrete girder bridges on
// piers, city viaducts. Shapes follow photographs of TRA's bridges; where the piers of a bridge really stand is not in the map data, so they are spaced evenly.
import type { Builder } from '../builder.ts';

import type { Zone } from '../zone.ts';
import { off, on, type Mid, type Mids, type P3 } from './mid.ts';

const C = { deck: '#b3b2aa', wall: '#c9cac3', cap: '#d6d6cf', under: '#a9aba5', pier: '#c0c1ba', steel: '#76897f', flange: '#8a9c92', soil: '#a19a8a', grass: '#97a883', foot: '#b9b9b1', rail: '#c6c8c2' };
/** From the middle of the track to the edge of a deck or a bank, and the slope of a bank. */
const EDGE = 2.35, SHOULDER = 3.3, SLOPE = 1.5, KIND = { s: { deep: 0.9, span: 0 }, r: { deep: 1.9, span: 22 }, v: { deep: 2.1, span: 30 } };
interface Side { /** Where the deck ends on this side. */ half: number; /** Nothing beside it at the same height. */ open: boolean; plat: boolean; /** No room for a slope. */ tight: boolean }
interface Cut { q: Mid; z: number; l: Side; r: Side }
const inside = (ring: number[][], x: number, y: number) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; } return hit; };

export class Decks {
  private ends = new Map<string, number[]>(); private z: Zone; private m: Mids; private plats: { ring: number[][]; z: number }[];
  constructor(z: Zone, m: Mids, plats: { ring: number[][]; z: number }[]) { this.z = z; this.m = m; this.plats = plats; for (const [id, e] of Object.entries(z.f.edges)) for (const q of [e.p[0], e.p[e.p.length - 1]]) { const k = `${q[0]},${q[1]}`; (this.ends.get(k) ?? this.ends.set(k, []).get(k)!).push(+id); } }
  private cut(id: number, s: number): Cut {
    const { z, m } = this, q = on(m.of(id), s), h = q.p[2], e = z.f.edges[id], near = m.beside(q, 14, id), max = e.t === 'b' && e.g !== 'v' ? 5.4 : 8;
    const side = (k: 1 | -1): Side => {
      const next = near.find((x) => x.y * k > 0.02 && Math.abs(x.z - h) < 0.7 && (z.f.edges[x.id].t === 'b') === (e.t === 'b')), y = next ? next.y * k : 99, plat = this.plats.some((p) => Math.abs(p.z - h) < 1.5 && [1.9, 2.4, 3].some((d) => { const a = off(q, d * k); return inside(p.ring, a[0], a[1]); }));
      if (y < max) return { half: y / 2, open: false, plat: false, tight: false }; if (plat) return { half: 1.62, open: true, plat: true, tight: true };
      const reach = SHOULDER + SLOPE * h + 1.7, tight = near.some((x) => x.y * k > 0.5 && x.y * k < reach && x.z < h - 0.3 && z.f.edges[x.id].t !== 't') || this.plats.some((p) => p.z < h - 1 && [reach, reach / 2 + 1].some((d) => { const a = off(q, d * k); return inside(p.ring, a[0], a[1]); }));
      return { half: e.t === 'b' ? (e.g === 's' ? 2 : EDGE) : tight ? EDGE + 0.2 : SHOULDER, open: true, plat: false, tight };
    };
    return { q, z: h, l: side(1), r: side(-1) };
  }
  /** Is there a track on the ground here that a pier would stand on? */
  private blocked(p: P3, n: [number, number], h: number, id: number) { for (const d of [n, [-n[1], n[0]] as [number, number]]) if (this.m.beside({ s: 0, p, n: d }, 3.4, id).some((x) => x.z < h - 2.5)) return true; return this.plats.some((x) => x.z < h - 2 && inside(x.ring, p[0], p[1])); }
  /** Everything under one track. `put` gives what to build into at a place. */
  lay(id: number, put: (p: number[]) => Builder) {
    const e = this.z.f.edges[id], l = this.z.edges.get(id)!; if (e.t === 't' || l.len < 0.2) return; let top = 0; for (let i = 2; i < l.p.length; i += 3) top = Math.max(top, l.p[i]); if (e.t === 'g' && top < 0.12) return; if (e.w) return;
    const n = Math.max(1, Math.ceil(l.len / 12)), at = [...new Set([...Array.from({ length: n + 1 }, (_, i) => (l.len * i) / n), ...l.cum])].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 0.5 || i === a.length - 1), cuts = at.map((s) => this.cut(id, s));
    for (let i = 1; i < cuts.length; i++) { const a = cuts[i - 1], c = cuts[i], b = put(c.q.p); if (e.t === 'b') this.span(b, a, c, e.g ?? 'r', id); else this.bank(b, a, c); }
    for (const [cut, first] of [[cuts[0], true], [cuts[cuts.length - 1], false]] as const) this.end(put(cut.q.p), id, cut, first);
    if (e.t === 'b' && e.g !== 's') this.piers(id, e.g ?? 'r', l.len, put);
  }
  private bank(b: Builder, a: Cut, c: Cut) {
    if (Math.max(a.z, c.z) < 0.1) return; const T = -0.04, q = (x: Cut, y: number, h: number) => { const p = off(x.q, y); return [p[0], p[1], Math.max(0, h)]; }, set = (x: Cut, k: 1 | -1) => (k > 0 ? x.l : x.r);
    b.quad(q(a, -a.r.half, a.z + T), q(c, -c.r.half, c.z + T), q(c, c.l.half, c.z + T), q(a, a.l.half, a.z + T), C.soil);
    for (const k of [1, -1] as const) {
      const A = set(a, k), B = set(c, k); if (!A.open && !B.open) continue; const wall = A.tight || B.tight, y = (x: Cut, s: Side) => (wall && s.open ? Math.min(s.half, EDGE + 0.2) : s.half), ya = y(a, A) * k, yb = y(c, B) * k, ga = wall ? 0 : SLOPE * a.z * k, gb = wall ? 0 : SLOPE * c.z * k;
      b.quad(q(a, ya, a.z + T), q(c, yb, c.z + T), q(c, yb + gb, 0), q(a, ya + ga, 0), wall ? C.wall : C.grass);
      if (wall) for (const [y0, h0, y1, h1, hex] of [[-0.02, 0.18, 0.22, 0.18, C.cap], [0.22, 0.18, 0.22, -0.3, C.cap], [-0.02, -0.1, -0.02, 0.18, C.wall]] as const) b.quad(q(a, ya + y0 * k, a.z + h0), q(c, yb + y0 * k, c.z + h0), q(c, yb + y1 * k, c.z + h1), q(a, ya + y1 * k, a.z + h1), hex);
    }
  }
  private span(b: Builder, a: Cut, c: Cut, g: 's' | 'r' | 'v', id: number) {
    const D = KIND[g].deep, q = (x: Cut, y: number, h: number) => { const p = off(x.q, y); return [p[0], p[1], Math.max(0.01, x.z + h)]; }, strip = (ya: number, ha: number, yb: number, hb: number, y2: number, h2: number, y3: number, h3: number, hex: string) => { if (Math.max(a.z + ha, c.z + hb, c.z + h2, a.z + h3) < 0.02) return; b.quad(q(a, ya, ha), q(c, yb, hb), q(c, y2, h2), q(a, y3, h3), hex); };
    strip(-a.r.half, 0.01, -c.r.half, 0.01, c.l.half, 0.01, a.l.half, 0.01, C.deck);
    for (const k of [1, -1] as const) {
      const A = k > 0 ? a.l : a.r, B = k > 0 ? c.l : c.r, ya = A.half * k, yb = B.half * k, face = (o0: number, h0: number, o1: number, h1: number, hex: string) => strip(ya + o0 * k, h0, yb + o0 * k, h0, yb + o1 * k, h1, ya + o1 * k, h1, hex), w = 0.95 * k;
      if (g === 's') { // plate girders beside the track, with stiffeners
        if (A.plat || B.plat) continue; if (!A.open && this.m.beside(a.q, 6, id).some((x) => x.y * k > 0 && x.id < id)) continue;
        face(0, -D, 0, 0.95, C.steel); face(0.02, 0.95, 0.02, -D, C.steel); face(-0.17, 0.95, 0.19, 0.95, C.flange); face(-0.17, 0.9, -0.17, 0.95, C.flange); face(0.19, 0.95, 0.19, 0.9, C.flange); const n = Math.max(1, Math.round((c.q.s - a.q.s) / 1.5));
        for (let i = 0; i <= n; i++) { const m = this.mix(a, c, i / n), y = (A.half + (B.half - A.half) * (i / n)) * k; for (const s of [-1, 1]) b.quad(q(m, y, 0), q(m, y + s * 0.15, 0), q(m, y + s * 0.15, 0.92), q(m, y, 0.92), C.flange); } continue;
      }
      const slab = -0.38, web = -0.72; // the edge of the slab, then in under it to the girder
      strip(ya, slab, yb, slab, w * 1.12, web, w * 1.12, web, C.under); strip(w * 1.12, web, w * 1.12, web, w, -D, w, -D, C.wall); strip(w, -D, w, -D, 0, -D, 0, -D, C.under);
      if (g === 'r') { const n = Math.max(1, Math.round((c.q.s - a.q.s) / 4)); for (let i = 0; i < n; i++) { const m = this.mix(a, c, (i + 0.5) / n); for (const s of [0.09, -0.09]) { const p = off(m.q, 0), t = [m.q.n[1] * s, -m.q.n[0] * s], v = (y: number, h: number) => [p[0] + m.q.n[0] * y + t[0], p[1] + m.q.n[1] * y + t[1], Math.max(0.01, m.z + h)]; b.quad(v(w * 1.02, -D + 0.1), v(w * 1.2, -D + 0.1), v(w * 1.34, web + 0.12), v(w * 1.1, web + 0.12), C.pier); } } }
      if (A.plat || B.plat || (!A.open && !B.open)) { if (A.open || B.open) face(0, 0.01, 0, slab, C.wall); continue; }
      if (g === 'v') { face(0, 0.01, 0, 1.12, C.wall); face(0, 1.12, 0.2, 1.12, C.cap); face(0.2, 1.12, 0.2, slab, C.wall); face(0.2, slab, 0, slab, C.under); }
      else { // a walkway with a railing of concrete posts and two rails
        face(0, 0.01, 0, 0.16, C.wall); face(0, 0.16, 0.3, 0.16, C.cap); face(0.3, 0.16, 0.3, slab, C.wall); face(0.3, slab, 0, slab, C.under); for (const h of [0.55, 0.98]) { face(0.1, h, 0.1, h + 0.1, C.rail); face(0.1, h + 0.1, 0.2, h + 0.1, C.cap); face(0.2, h + 0.1, 0.2, h, C.rail); }
        const n = Math.max(1, Math.round((c.q.s - a.q.s) / 2)); for (let i = 0; i < n; i++) { const m = this.mix(a, c, (i + 0.5) / n), y = (A.half + (B.half - A.half) * ((i + 0.5) / n) + 0.15) * k, p = off(m.q, y), u = [m.q.n[1] * 0.08, -m.q.n[0] * 0.08], v = [m.q.n[0] * 0.08, m.q.n[1] * 0.08], z0 = m.z + 0.16, z1 = m.z + 1.12; for (const [d, f] of [[u, v], [v, u]]) for (const s of [1, -1]) b.quad([p[0] - d[0] + f[0] * s, p[1] - d[1] + f[1] * s, z0], [p[0] + d[0] + f[0] * s, p[1] + d[1] + f[1] * s, z0], [p[0] + d[0] + f[0] * s, p[1] + d[1] + f[1] * s, z1], [p[0] - d[0] + f[0] * s, p[1] - d[1] + f[1] * s, z1], C.rail); }
      }
    }
  }
  private mix(a: Cut, c: Cut, t: number): Cut { const n: [number, number] = [a.q.n[0] + (c.q.n[0] - a.q.n[0]) * t, a.q.n[1] + (c.q.n[1] - a.q.n[1]) * t], z = a.z + (c.z - a.z) * t; return { ...a, z, q: { s: a.q.s + (c.q.s - a.q.s) * t, p: [a.q.p[0] + (c.q.p[0] - a.q.p[0]) * t, a.q.p[1] + (c.q.p[1] - a.q.p[1]) * t, z], n } }; }
  /** Where the ground begins or ends: the abutment of a bridge, the end of a bank. */
  private end(b: Builder, id: number, x: Cut, first: boolean) {
    const e = this.z.f.edges[id], p = first ? e.p[0] : e.p[e.p.length - 1], other = (this.ends.get(`${p[0]},${p[1]}`) ?? []).filter((i) => i !== id).map((i) => this.z.f.edges[i].t); if (e.t !== 'b' || x.z < 0.4 || !other.includes('g')) return;
    const D = KIND[e.g ?? 'r'].deep, s = first ? 1 : -1, q = (y: number, u: number, h: number) => { const o = off(x.q, y); return [o[0] + x.q.n[1] * u * s, o[1] - x.q.n[0] * u * s, Math.max(0, h)]; }, L = (x.l.open ? Math.max(x.l.half, SHOULDER) : x.l.half) + 0.1, R = -(x.r.open ? Math.max(x.r.half, SHOULDER) : x.r.half) - 0.1, wing = (k: Side) => (k.open && !k.tight ? SLOPE * x.z : 0);
    for (const u of [0.9, -0.1]) b.quad(q(R, u, 0), q(L, u, 0), q(L, u, x.z - (u > 0 ? D : 0.02)), q(R, u, x.z - (u > 0 ? D : 0.02)), C.wall); b.quad(q(R, 0.9, x.z - D), q(L, 0.9, x.z - D), q(L, -0.1, x.z - D), q(R, -0.1, x.z - D), C.cap);
    for (const [y, k] of [[L, wing(x.l)], [R, -wing(x.r)]]) { b.quad(q(y, -0.1, 0), q(y, 0.9, 0), q(y, 0.9, x.z - D), q(y, -0.1, x.z), C.wall); if (k) for (const u of [0.25, -0.1]) b.quad(q(y, u, 0), q(y + k, u, 0), q(y + k * 0.02, u, x.z), q(y, u, x.z), C.foot); }
  }
  private piers(id: number, g: 'r' | 'v', len: number, put: (p: number[]) => Builder) {
    const { m, z } = this, { span, deep: D } = KIND[g], n = Math.max(1, Math.round(len / span)); if (len < 6) return; const join = g === 'v' ? 8 : 4.4;
    for (let i = 0; i < n; i++) for (const nudge of [0, 4, -4, 8, -8]) {
      const s = (len * (i + 0.5)) / n + nudge; if (s < 0.5 || s > len - 0.5) continue; const q = on(m.of(id), s), h = q.p[2], room = h - D; if (room < 0.35) break;
      // one pier for all the decks side by side, put there by the track with the lowest number
      const all = [{ id, y: 0 }, ...m.beside(q, 24, id).filter((x) => Math.abs(x.z - h) < 0.7 && z.f.edges[x.id].t === 'b')].sort((a, b) => a.y - b.y); let a = all.findIndex((x) => x.id === id), c = a; while (a > 0 && all[a].y - all[a - 1].y < join) a--; while (c < all.length - 1 && all[c + 1].y - all[c].y < join) c++;
      if (all.slice(a, c + 1).some((x) => x.id < id)) break; const y0 = all[a].y, y1 = all[c].y, mid = (y0 + y1) / 2, base = off(q, mid), W = y1 - y0 + 2.5; if (this.blocked([base[0], base[1], h], q.n, h, id)) continue; if (g === 'r' && s < 7 && this.touches(id, true)) break; if (g === 'r' && s > len - 7 && this.touches(id, false)) break;
      this.pier(put(base), { ...q, p: [base[0], base[1], 0] }, W, room, g); break;
    }
  }
  private touches(id: number, first: boolean) { const e = this.z.f.edges[id], p = first ? e.p[0] : e.p[e.p.length - 1]; return (this.ends.get(`${p[0]},${p[1]}`) ?? []).some((i) => this.z.f.edges[i].t === 'g'); }
  private pier(b: Builder, q: Mid, W: number, room: number, g: 'r' | 'v') {
    const u = [q.n[1], -q.n[0]], put = (x: number, y: number, h: number) => { const o = off(q, y); return [o[0] + u[0] * x, o[1] + u[1] * x, Math.max(0, h)]; }, head = Math.min(room, g === 'v' ? 1.5 : 1.15), wide = Math.min(W / 2, g === 'v' ? (W > 10 ? W * 0.3 : 1.35) : W > 4 ? W * 0.36 : 0.95), thick = g === 'v' ? 0.95 : 0.8, foot = room - head;
    const shaft = (y: number, w: number) => { const k = Math.min(w, thick) * 0.42, ring = [[thick, w - k], [thick - k, w], [-thick + k, w], [-thick, w - k], [-thick, -w + k], [-thick + k, -w], [thick - k, -w], [thick, -w + k]]; ring.forEach(([x, v], i) => { const [x1, v1] = ring[(i + 1) % 8]; b.quad(put(x, y + v, 0), put(x1, y + v1, 0), put(x1, y + v1, foot), put(x, y + v, foot), C.pier); }); };
    if (foot > 0.1) { if (W > 14) for (const k of [-1, 1]) shaft((k * W) / 4, wide * 0.55); else shaft(0, wide); }
    const t = thick + 0.12, lip = head * 0.42, w1 = W / 2, w0 = W > 14 ? w1 : wide + 0.05, top = room, low = room - lip; // the head: a beam that narrows to the shaft
    for (const x of [t, -t]) { b.quad(put(x, -w1, low), put(x, w1, low), put(x, w1, top), put(x, -w1, top), C.pier); b.quad(put(x, -w0, foot), put(x, w0, foot), put(x, w1, low), put(x, -w1, low), C.pier); }
    for (const k of [1, -1]) { b.quad(put(-t, w1 * k, low), put(t, w1 * k, low), put(t, w1 * k, top), put(-t, w1 * k, top), C.wall); b.quad(put(-t, w0 * k, foot), put(t, w0 * k, foot), put(t, w1 * k, low), put(-t, w1 * k, low), C.under); } b.quad(put(-t, -w1, top), put(t, -w1, top), put(t, w1, top), put(-t, w1, top), C.cap); if (w0 === w1) b.quad(put(-t, -w1, foot), put(t, -w1, foot), put(t, w1, foot), put(-t, w1, foot), C.under);

  }
}
