// What carries a track above the ground: banks with grass slopes or a wall, short spans between two plate girders, concrete girder bridges on
// piers, city viaducts. Shapes follow photographs of TRA's bridges; where the piers of a bridge really stand is not in the map data, so they are spaced evenly.
import type { Builder } from '../builder.ts';

import type { Zone } from '../zone.ts';
import { off, on, type Mid, type Mids, type P3 } from './mid.ts';
import { bend } from './turnout.ts';

const C = {
  deck: '#b3b2aa',
  wall: '#c9cac3',
  cap: '#d6d6cf',
  under: '#a9aba5',
  pier: '#c0c1ba',
  steel: '#76897f',
  flange: '#8a9c92',
  soil: '#a19a8a',
  grass: '#97a883',
  foot: '#b9b9b1',
  rail: '#c6c8c2',
};
/** From the middle of the track to the edge of a deck or a bank, and the slope of a bank. */
const EDGE = 2.35,
  SHOULDER = 3.3,
  SLOPE = 1.5,
  KIND = { s: { deep: 0.9, span: 0 }, r: { deep: 1.9, span: 22 }, v: { deep: 2.1, span: 30 } };
/** What lies beside a deck: `o` nothing, an edge; `j` the next track at this height, halfway to it; `p` a platform; `w` no room for a slope, a wall; `r` the bridge or the bank of another track beside it, a plain face. */
type State = 'o' | 'j' | 'p' | 'w' | 'r';
interface Side {
  /** Where the deck ends on this side. */ half: number;
  is: State;
  /** How far down the next deck lies. */ drop: number;
  next: number;
}
interface Cut {
  q: Mid;
  z: number;
  l: Side;
  r: Side;
}
const inside = (ring: number[][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i],
      [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};
/** Two decks that meet lap over each other a little, or a slit of light shows between tracks that lie at an angle. */
const floor = (s: Side) => (s.is === 'j' || s.is === 'r' ? s.half + 0.06 : s.half);
const SIDES = [1, -1] as const,
  of = (x: Cut, k: 1 | -1) => (k > 0 ? x.l : x.r);

export class Decks {
  private ends = new Map<string, number[]>();
  private z: Zone;
  private m: Mids;
  private plats: { ring: number[][]; z: number }[];
  constructor(z: Zone, m: Mids, plats: { ring: number[][]; z: number }[]) {
    this.z = z;
    this.m = m;
    this.plats = plats;
    for (const [id, e] of Object.entries(z.f.edges))
      for (const q of [e.p[0], e.p[e.p.length - 1]]) {
        const k = `${q[0]},${q[1]}`;
        (this.ends.get(k) ?? this.ends.set(k, []).get(k)!).push(+id);
      }
  }
  /** On which side of a track another one lies. Where two of them part they run in one line: then what they do a little further on tells, so that both agree. */
  private hand(q: Mid, id: number, x: { id: number; y: number }): 1 | -1 {
    if (Math.abs(x.y) > 0.03) return x.y > 0 ? 1 : -1;
    const mid = this.m.of(id),
      len = mid[mid.length - 1].s;
    for (const d of [1.5, -1.5, 4, -4, 9, -9, 20, -20]) {
      const s = q.s + d;
      if (s < 0 || s > len) continue;
      const o = this.m.beside(on(mid, s), 4, id).find((v) => v.id === x.id);
      if (o && Math.abs(o.y) > 0.03) return o.y > 0 ? 1 : -1;
    }
    return x.id > id === (q.n[0] > 0 || (q.n[0] === 0 && q.n[1] > 0)) ? 1 : -1;
  }
  /** How far the outermost track of a switch ahead has already moved out on a side. */
  private lean(id: number, s: number, k: 1 | -1) {
    let w = 0;
    const len = this.z.edges.get(id)!.len;
    for (const end of [0, 1]) {
      const t = this.z.stem(id * 2 + end),
        x = end ? len - s : s;
      if (t && x < t.reach) for (const leg of t.legs) w = Math.max(w, (end ? 1 : -1) * k * bend(leg.turn, t.reach, x));
    }
    return w;
  }
  private cut(id: number, s: number): Cut {
    const { z, m } = this,
      q = on(m.of(id), s),
      h = q.p[2],
      e = z.f.edges[id],
      high = e.t === 'b',
      near = m
        .beside(q, 15, id)
        .filter((x) => z.f.edges[x.id].t !== 't')
        .map((x) => ({ ...x, k: this.hand(q, id, x), d: Math.abs(x.y) })),
      max =
        high && e.g !== 'v'
          ? 5.4
          : high &&
              this.plats.some(
                (p) => Math.abs(p.z - h) < 1.5 && p.ring.some((a) => Math.hypot(a[0] - q.p[0], a[1] - q.p[1]) < 90),
              )
            ? 15
            : 8,
      edge = high ? (e.g === 's' ? 2 : EDGE) : EDGE + 0.2;
    const side = (k: 1 | -1): Side => {
      if (
        this.plats.some(
          (p) =>
            Math.abs(p.z - h) < 1.5 &&
            [1.9, 2.4, 3].some((d) => {
              const a = off(q, d * k);
              return inside(p.ring, a[0], a[1]);
            }),
        )
      )
        return { half: 1.62, is: 'p', drop: 0, next: -1 };
      const next = near.find((x) => x.k === k && Math.abs(x.z - h) < 0.7);
      if (next && next.d < max) {
        const same = (z.f.edges[next.id].t === 'b') === high;
        return { half: next.d / 2, is: same ? 'j' : high ? 'j' : 'r', drop: h - next.z, next: next.id };
      }
      const tier = near.find((x) => x.k === k && Math.abs(x.z - h) < 4 && x.d < 2 * edge + 0.4),
        lean = this.lean(id, s, k);
      if (tier) return { half: Math.min(edge + lean, tier.d / 2), is: 'r', drop: 0, next: tier.id };
      if (high) return { half: edge + lean, is: 'o', drop: 0, next: -1 };
      const reach = SHOULDER + SLOPE * h + 1.7,
        tight =
          near.some((x) => x.k === k && x.d < reach && x.z < h - 0.3) ||
          this.plats.some(
            (p) =>
              p.z < h - 1 &&
              [reach, reach / 2 + 1].some((d) => {
                const a = off(q, d * k);
                return inside(p.ring, a[0], a[1]);
              }),
          );
      return tight
        ? { half: edge + lean, is: 'w', drop: 0, next: -1 }
        : { half: SHOULDER + lean, is: 'o', drop: 0, next: -1 };
    };
    return { q, z: h, l: side(1), r: side(-1) };
  }
  /** Cross-sections along a track. Where a side changes at once, there are two at the same place: what lies before it and what lies after. The ends are
   *  looked at a metre in: two tracks side by side do not end at exactly the same place. */
  private cuts(id: number): Cut[] {
    const l = this.z.edges.get(id)!,
      E = Math.min(1, l.len / 4),
      n = Math.max(1, Math.ceil(l.len / 6)),
      at = [...new Set([...Array.from({ length: n + 1 }, (_, i) => (l.len * i) / n), ...l.cum])]
        .sort((a, b) => a - b)
        .filter((s, i, a) => !i || s - a[i - 1] > 0.3 || i === a.length - 1)
        .map((s) => Math.min(l.len - E, Math.max(E, s))),
      raw = [this.cut(id, at[0])];
    const jump = (a: Cut, b: Cut) => SIDES.some((k) => of(a, k).is !== of(b, k).is),
      turns = (a: Cut, b: Cut) => SIDES.some((k) => Math.abs(of(a, k).half - of(b, k).half) > 0.25);
    const add = (a: Cut, b: Cut) => {
      const d = b.q.s - a.q.s;
      if ((jump(a, b) || turns(a, b)) && d > (jump(a, b) ? 0.25 : 0.5)) {
        const c = this.cut(id, (a.q.s + b.q.s) / 2);
        add(a, c);
        add(c, b);
        return;
      }
      for (const k of SIDES)
        if (of(a, k).is !== of(b, k).is || Math.abs(of(a, k).half - of(b, k).half) > 0.25) {
          raw.push({ q: b.q, z: b.z, l: { ...a.l }, r: { ...a.r } });
          break;
        }
      raw.push(b);
    };
    for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > 1e-3) add(raw[raw.length - 1], this.cut(id, at[i]));
    // leave out what lies on a straight line between its neighbours
    const out = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      const a = out[out.length - 1],
        b = raw[i],
        c = raw[i + 1],
        t = (b.q.s - a.q.s) / (c.q.s - a.q.s || 1),
        flat = (u: number, v: number, w: number) => Math.abs(u + (w - u) * t - v) < 0.02;
      if (
        c.q.s - a.q.s > 12.5 ||
        jump(a, b) ||
        jump(b, c) ||
        b.q.s - a.q.s < 1e-6 ||
        c.q.s - b.q.s < 1e-6 ||
        !flat(a.q.p[0], b.q.p[0], c.q.p[0]) ||
        !flat(a.q.p[1], b.q.p[1], c.q.p[1]) ||
        !flat(a.z, b.z, c.z) ||
        !SIDES.every(
          (k) => flat(of(a, k).half, of(b, k).half, of(c, k).half) && flat(of(a, k).drop, of(b, k).drop, of(c, k).drop),
        )
      )
        out.push(b);
    }
    out.push(raw[raw.length - 1]);
    const [a, b] = [out[0], out[out.length - 1]],
      m = this.m.of(id);
    a.q = { ...on(m, 0), s: 0 };
    a.z = a.q.p[2];
    b.q = { ...on(m, l.len), s: l.len };
    b.z = b.q.p[2];
    return out;
  }
  /** Is there a track on the ground here that a pier would stand on? */
  private blocked(p: P3, n: [number, number], h: number, id: number) {
    for (const d of [n, [-n[1], n[0]] as [number, number]])
      if (this.m.beside({ s: 0, p, n: d }, 3.4, id).some((x) => x.z < h - 2.5)) return true;
    return this.plats.some((x) => x.z < h - 2 && inside(x.ring, p[0], p[1]));
  }
  /** Everything under one track. `put` gives what to build into at a place. */
  lay(id: number, put: (p: number[]) => Builder) {
    const e = this.z.f.edges[id],
      l = this.z.edges.get(id)!;
    if (e.t === 't' || l.len < 0.2) return;
    let top = 0;
    for (let i = 2; i < l.p.length; i += 3) top = Math.max(top, l.p[i]);
    if (e.t === 'g' && top < 0.12) return;
    if (e.w) return;
    const cuts = this.cuts(id),
      high = e.t === 'b',
      g = e.g ?? 'r';
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1],
        c = cuts[i],
        b = put(c.q.p),
        step = c.q.s - a.q.s < 1e-6;
      if (high) step ? this.close(b, a, c, g) : this.span(b, a, c, g, id);
      else if (step) this.shut(b, a, c);
      else this.bank(b, a, c);
    }
    for (const [cut, first] of [
      [cuts[0], true],
      [cuts[cuts.length - 1], false],
    ] as const)
      this.end(put(cut.q.p), id, cut, first);
    if (high && g !== 's') this.piers(id, g, l.len, put);
  }
  private bank(b: Builder, a: Cut, c: Cut) {
    if (Math.max(a.z, c.z) < 0.1) return;
    const T = -0.04,
      q = (x: Cut, y: number, h: number) => {
        const p = off(x.q, y);
        return [p[0], p[1], Math.max(0, h)];
      };
    b.quad(
      q(a, -floor(a.r), a.z + T),
      q(c, -floor(c.r), c.z + T),
      q(c, floor(c.l), c.z + T),
      q(a, floor(a.l), a.z + T),
      C.soil,
    );
    for (const k of SIDES) {
      const A = of(a, k),
        B = of(c, k),
        ya = A.half * k,
        yb = B.half * k,
        face = (o0: number, h0: number, o1: number, h1: number, hex: string) =>
          b.quad(
            q(a, ya + o0 * k, a.z + h0),
            q(c, yb + o0 * k, c.z + h0),
            q(c, yb + o1 * k, c.z + h1),
            q(a, ya + o1 * k, a.z + h1),
            hex,
          );
      if (A.is === 'j' || A.is === 'p') {
        if (Math.max(A.drop, B.drop) > 0.03)
          b.quad(
            q(a, ya, a.z + T),
            q(c, yb, c.z + T),
            q(c, yb, c.z + T - Math.max(0, B.drop)),
            q(a, ya, a.z + T - Math.max(0, A.drop)),
            C.soil,
          );
        if (A.is === 'j') continue;
      }
      if (A.is === 'o') {
        b.quad(
          q(a, ya, a.z + T),
          q(c, yb, c.z + T),
          q(c, yb + SLOPE * c.z * k, 0),
          q(a, ya + SLOPE * a.z * k, 0),
          C.grass,
        );
        continue;
      }
      b.quad(q(a, ya, a.z + T), q(c, yb, c.z + T), q(c, yb, 0), q(a, ya, 0), C.wall);
      if (A.is === 'w') {
        face(-0.02, 0.18, 0.22, 0.18, C.cap);
        face(0.22, 0.18, 0.22, -0.3, C.cap);
        face(-0.02, -0.1, -0.02, 0.18, C.wall);
      }
    }
  }
  /** Where the side of a bank changes at once: the end of the wider part. */
  private shut(b: Builder, a: Cut, c: Cut) {
    if (a.z < 0.1) return;
    const q = (y: number, h: number) => {
      const p = off(a.q, y);
      return [p[0], p[1], Math.max(0, h)];
    };
    for (const k of SIDES) {
      const [m, w] = [of(a, k), of(c, k)].sort((x, y) => x.half - y.half);
      if (w.half - m.half < 0.03 && w.is !== 'o' && m.is !== 'o') continue;
      const foot = (s: Side) => (s.is === 'o' ? s.half + SLOPE * a.z : s.half);
      b.quad(
        q(m.half * k, a.z - 0.04),
        q(w.half * k, a.z - 0.04),
        q(Math.max(foot(w), foot(m)) * k, 0),
        q(Math.min(m.half, foot(m)) * k, 0),
        w.is === 'o' || m.is === 'o' ? C.grass : C.wall,
      );
    }
  }
  /** How high what stands along the edge of a deck is, and how thick. */
  private static upright(g: 's' | 'r' | 'v'): [number, number] {
    return g === 'v' ? [1.12, 0.2] : g === 'r' ? [0.16, 0.3] : [0.95, 0.02];
  }
  /** Where the side of a deck changes at once: the end of its wider part, with a parapet across between two decks that part, and the ends of the parapets. */
  private close(b: Builder, a: Cut, c: Cut, g: 's' | 'r' | 'v') {
    const D = KIND[g].deep,
      [up, wide] = Decks.upright(g),
      q = (y: number, h: number) => {
        const p = off(a.q, y);
        return [p[0], p[1], Math.max(0.01, a.z + h)];
      },
      plate = (y0: number, y1: number, h0: number, h1: number, hex: string) =>
        b.quad(q(y0, h0), q(y1, h0), q(y1, h1), q(y0, h1), hex);
    for (const k of SIDES) {
      const A = of(a, k),
        B = of(c, k),
        lo = Math.min(A.half, B.half),
        hi = Math.max(A.half, B.half),
        open = A.is === 'o' ? A : B.is === 'o' ? B : null;
      if (hi - lo > 0.03) plate(lo * k, hi * k, g === 's' ? -D : -0.38, 0.01, C.wall);
      if (A.is === B.is || !open || g === 's') continue;
      plate(open.half * k, (open.half + wide) * k, -0.38, up, C.wall);
      if (g === 'r') plate((open.half + 0.1) * k, (open.half + 0.2) * k, 0.55, 1.08, C.rail);
      if (hi > open.half + 0.1) {
        const y0 = open.half * k,
          y1 = hi * k;
        plate(y0, y1, 0.01, g === 'r' ? 1.0 : up, g === 'r' ? C.rail : C.wall);
      }
    }
  }
  private span(b: Builder, a: Cut, c: Cut, g: 's' | 'r' | 'v', id: number) {
    const D = KIND[g].deep,
      q = (x: Cut, y: number, h: number) => {
        const p = off(x.q, y);
        return [p[0], p[1], Math.max(0.01, x.z + h)];
      },
      strip = (
        ya: number,
        ha: number,
        yb: number,
        hb: number,
        y2: number,
        h2: number,
        y3: number,
        h3: number,
        hex: string,
      ) => {
        if (Math.max(a.z + ha, c.z + hb, c.z + h2, a.z + h3) < 0.02) return;
        b.quad(q(a, ya, ha), q(c, yb, hb), q(c, y2, h2), q(a, y3, h3), hex);
      };
    strip(-floor(a.r), 0.01, -floor(c.r), 0.01, floor(c.l), 0.01, floor(a.l), 0.01, C.deck);
    for (const k of SIDES) {
      const A = of(a, k),
        B = of(c, k),
        ya = A.half * k,
        yb = B.half * k,
        face = (o0: number, h0: number, o1: number, h1: number, hex: string) =>
          strip(ya + o0 * k, h0, yb + o0 * k, h0, yb + o1 * k, h1, ya + o1 * k, h1, hex),
        w = 0.95 * k,
        n = (d: number) => Math.max(1, Math.round((c.q.s - a.q.s) / d)),
        room = Math.min(A.half, B.half) >= (A.is === 'j' ? 2.1 : 1.95);
      if (Math.max(A.drop, B.drop) > 0.03)
        strip(ya, 0.01, yb, 0.01, yb, -Math.max(0, B.drop), ya, -Math.max(0, A.drop), C.deck);
      if (g === 's') {
        // plate girders beside the track, with stiffeners: between two tracks one, and none where they part
        if (A.is === 'p') continue;
        if (!room) {
          if (A.is !== 'j') face(0, 0.01, 0, -D, C.steel);
          continue;
        }
        if (A.is === 'j' && this.z.f.edges[A.next].g === 's' && A.next < id) continue;
        face(0, -D, 0, 0.95, C.steel);
        face(0.02, 0.95, 0.02, -D, C.steel);
        face(-0.17, 0.95, 0.19, 0.95, C.flange);
        face(-0.17, 0.9, -0.17, 0.95, C.flange);
        face(0.19, 0.95, 0.19, 0.9, C.flange);
        const N = n(1.5);
        for (let i = 0; i <= N; i++) {
          const m = this.mix(a, c, i / N),
            y = (A.half + (B.half - A.half) * (i / N)) * k;
          for (const s of [-1, 1])
            b.quad(q(m, y, 0), q(m, y + s * 0.15, 0), q(m, y + s * 0.15, 0.92), q(m, y, 0.92), C.flange);
        }
        continue;
      }
      const slab = -0.38,
        web = -0.72; // the edge of the slab, then in under it to the girder
      strip(ya, slab, yb, slab, w * 1.12, web, w * 1.12, web, C.under);
      strip(w * 1.12, web, w * 1.12, web, w, -D, w, -D, C.wall);
      strip(w, -D, w, -D, 0, -D, 0, -D, C.under);
      if (g === 'r')
        for (let i = 0, N = n(4); i < N; i++) {
          const m = this.mix(a, c, (i + 0.5) / N);
          for (const s of [0.09, -0.09]) {
            const p = off(m.q, 0),
              t = [m.q.n[1] * s, -m.q.n[0] * s],
              v = (y: number, h: number) => [
                p[0] + m.q.n[0] * y + t[0],
                p[1] + m.q.n[1] * y + t[1],
                Math.max(0.01, m.z + h),
              ];
            b.quad(
              v(w * 1.02, -D + 0.1),
              v(w * 1.2, -D + 0.1),
              v(w * 1.34, web + 0.12),
              v(w * 1.1, web + 0.12),
              C.pier,
            );
          }
        }
      if (A.is === 'j') continue;
      if (A.is !== 'o' && !(A.is === 'r' && room)) {
        face(0, 0.01, 0, slab, C.wall);
        continue;
      }
      if (g === 'v') {
        face(0, 0.01, 0, 1.12, C.wall);
        face(0, 1.12, 0.2, 1.12, C.cap);
        face(0.2, 1.12, 0.2, slab, C.wall);
        face(0.2, slab, 0, slab, C.under);
      } else {
        // a walkway with a railing of concrete posts and two rails
        face(0, 0.01, 0, 0.16, C.wall);
        face(0, 0.16, 0.3, 0.16, C.cap);
        face(0.3, 0.16, 0.3, slab, C.wall);
        face(0.3, slab, 0, slab, C.under);
        for (const h of [0.55, 0.98]) {
          face(0.1, h, 0.1, h + 0.1, C.rail);
          face(0.1, h + 0.1, 0.2, h + 0.1, C.cap);
          face(0.2, h + 0.1, 0.2, h, C.rail);
        }
        for (let i = 0, N = n(2); i < N; i++) {
          const m = this.mix(a, c, (i + 0.5) / N),
            y = (A.half + (B.half - A.half) * ((i + 0.5) / N) + 0.15) * k,
            p = off(m.q, y),
            u = [m.q.n[1] * 0.08, -m.q.n[0] * 0.08],
            v = [m.q.n[0] * 0.08, m.q.n[1] * 0.08],
            z0 = m.z + 0.16,
            z1 = m.z + 1.12;
          for (const [d, f] of [
            [u, v],
            [v, u],
          ])
            for (const s of [1, -1])
              b.quad(
                [p[0] - d[0] + f[0] * s, p[1] - d[1] + f[1] * s, z0],
                [p[0] + d[0] + f[0] * s, p[1] + d[1] + f[1] * s, z0],
                [p[0] + d[0] + f[0] * s, p[1] + d[1] + f[1] * s, z1],
                [p[0] - d[0] + f[0] * s, p[1] - d[1] + f[1] * s, z1],
                C.rail,
              );
        }
      }
    }
  }
  private mix(a: Cut, c: Cut, t: number): Cut {
    const n: [number, number] = [a.q.n[0] + (c.q.n[0] - a.q.n[0]) * t, a.q.n[1] + (c.q.n[1] - a.q.n[1]) * t],
      z = a.z + (c.z - a.z) * t;
    return {
      ...a,
      z,
      q: {
        s: a.q.s + (c.q.s - a.q.s) * t,
        p: [a.q.p[0] + (c.q.p[0] - a.q.p[0]) * t, a.q.p[1] + (c.q.p[1] - a.q.p[1]) * t, z],
        n,
      },
    };
  }
  /** Where the ground begins or ends: the abutment of a bridge, the end of a bank. */
  private end(b: Builder, id: number, x: Cut, first: boolean) {
    if ((this.z.f.edges[id].stop ?? 0) & (first ? 1 : 2)) this.stop(b, x, first ? 1 : -1, this.z.f.edges[id].g ?? 'r');
    const e = this.z.f.edges[id],
      p = first ? e.p[0] : e.p[e.p.length - 1],
      other = (this.ends.get(`${p[0]},${p[1]}`) ?? []).filter((i) => i !== id).map((i) => this.z.f.edges[i].t);
    if (e.t !== 'b' || x.z < 0.4 || !other.includes('g')) return;
    const D = KIND[e.g ?? 'r'].deep,
      s = first ? 1 : -1,
      q = (y: number, u: number, h: number) => {
        const o = off(x.q, y);
        return [o[0] + x.q.n[1] * u * s, o[1] - x.q.n[0] * u * s, Math.max(0, h)];
      },
      L = (x.l.is === 'o' ? Math.max(x.l.half, SHOULDER) : x.l.half) + 0.1,
      R = -(x.r.is === 'o' ? Math.max(x.r.half, SHOULDER) : x.r.half) - 0.1,
      wing = (k: Side) => (k.is === 'o' ? SLOPE * x.z : 0);
    for (const u of [0.9, -0.1])
      b.quad(q(R, u, 0), q(L, u, 0), q(L, u, x.z - (u > 0 ? D : 0.02)), q(R, u, x.z - (u > 0 ? D : 0.02)), C.wall);
    b.quad(q(R, 0.9, x.z - D), q(L, 0.9, x.z - D), q(L, -0.1, x.z - D), q(R, -0.1, x.z - D), C.cap);
    for (const [y, k] of [
      [L, wing(x.l)],
      [R, -wing(x.r)],
    ]) {
      b.quad(q(y, -0.1, 0), q(y, 0.9, 0), q(y, 0.9, x.z - D), q(y, -0.1, x.z), C.wall);
      if (k)
        for (const u of [0.25, -0.1]) b.quad(q(y, u, 0), q(y + k, u, 0), q(y + k * 0.02, u, x.z), q(y, u, x.z), C.foot);
    }
  }
  /** Where the rails end on a bridge: the end of the deck, with a parapet across. */
  private stop(b: Builder, x: Cut, s: number, g: 's' | 'r' | 'v') {
    const D = KIND[g].deep,
      side = (k: Side) => k.half + (k.is === 'o' ? 0.2 : 0),
      L = side(x.l),
      R = -side(x.r),
      q = (y: number, u: number, h: number) => {
        const o = off(x.q, y);
        return [o[0] - x.q.n[1] * u * s, o[1] + x.q.n[0] * u * s, Math.max(0.01, x.z + h)];
      },
      up = 1.12;
    for (const [u, lo] of [
      [0, 0],
      [0.2, -0.38],
    ])
      b.quad(q(R, u, lo), q(L, u, lo), q(L, u, up), q(R, u, up), C.wall);
    b.quad(q(R, 0, up), q(L, 0, up), q(L, 0.2, up), q(R, 0.2, up), C.cap);
    b.quad(q(R, 0, -0.38), q(L, 0, -0.38), q(L, 0.2, -0.38), q(R, 0.2, -0.38), C.under);
    for (const y of [L, R]) b.quad(q(y, 0, -0.38), q(y, 0.2, -0.38), q(y, 0.2, up), q(y, 0, up), C.wall);
    b.quad(q(-0.95, 0, -D), q(0.95, 0, -D), q(1.06, 0, -0.38), q(-1.06, 0, -0.38), C.wall);
  }
  /** Columns under platforms above the street. */
  stands(put: (p: number[]) => Builder) {
    for (const { ring, z: h } of this.plats) {
      if (h < 3) continue;
      const c = ring.reduce((t, p) => [t[0] + p[0] / ring.length, t[1] + p[1] / ring.length], [0, 0]);
      let xx = 0,
        xy = 0,
        yy = 0;
      for (const p of ring) {
        const x = p[0] - c[0],
          y = p[1] - c[1];
        xx += x * x;
        xy += x * y;
        yy += y * y;
      }
      const g = Math.atan2(2 * xy, xx - yy) / 2,
        u = [Math.cos(g), Math.sin(g)],
        n: [number, number] = [-u[1], u[0]],
        al = ring.map((p) => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]),
        a0 = Math.min(...al),
        a1 = Math.max(...al),
        N = Math.max(1, Math.round((a1 - a0) / 14));
      for (let i = 0; i < N; i++) {
        const x = a0 + ((a1 - a0) * (i + 0.5)) / N,
          cross: number[] = [];
        for (let k = 0; k < ring.length; k++) {
          const p = ring[k],
            r = ring[(k + 1) % ring.length],
            pa = (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1],
            ra = (r[0] - c[0]) * u[0] + (r[1] - c[1]) * u[1];
          if (pa <= x === ra <= x) continue;
          const t = (x - pa) / (ra - pa);
          cross.push((p[0] + (r[0] - p[0]) * t - c[0]) * n[0] + (p[1] + (r[1] - p[1]) * t - c[1]) * n[1]);
        }
        if (cross.length < 2) continue;
        const y0 = Math.min(...cross),
          y1 = Math.max(...cross),
          W = y1 - y0 - 0.6;
        if (W < 1) continue;
        const at = (y: number): P3 => [c[0] + u[0] * x + n[0] * y, c[1] + u[1] * x + n[1] * y, h],
          mid = (y0 + y1) / 2,
          base = at(mid);
        if ([mid, y0 + 0.8, y1 - 0.8].some((y) => this.blocked(at(y), n, h, -1))) continue;
        this.pier(put(base), { s: 0, p: [base[0], base[1], 0], n }, W, h - 1.6, 'r');
      }
    }
  }
  private piers(id: number, g: 'r' | 'v', len: number, put: (p: number[]) => Builder) {
    const { m, z } = this,
      { span, deep: D } = KIND[g],
      n = Math.max(1, Math.round(len / span));
    if (len < 6) return;
    const join = g === 'v' ? 8 : 4.4;
    for (let i = 0; i < n; i++)
      for (const nudge of [0, 4, -4, 8, -8]) {
        const s = (len * (i + 0.5)) / n + nudge;
        if (s < 0.5 || s > len - 0.5) continue;
        const q = on(m.of(id), s),
          h = q.p[2],
          room = h - D;
        if (room < 0.35) break;
        // one pier for all the decks side by side, put there by the track with the lowest number
        const all = [
          { id, y: 0 },
          ...m.beside(q, 24, id).filter((x) => Math.abs(x.z - h) < 0.7 && z.f.edges[x.id].t === 'b'),
        ].sort((a, b) => a.y - b.y);
        let a = all.findIndex((x) => x.id === id),
          c = a;
        while (a > 0 && all[a].y - all[a - 1].y < join) a--;
        while (c < all.length - 1 && all[c + 1].y - all[c].y < join) c++;
        if (all.slice(a, c + 1).some((x) => x.id < id)) break;
        const y0 = all[a].y,
          y1 = all[c].y,
          mid = (y0 + y1) / 2,
          base = off(q, mid),
          W = y1 - y0 + 2.5;
        if (this.blocked([base[0], base[1], h], q.n, h, id)) continue;
        if (g === 'r' && s < 7 && this.touches(id, true)) break;
        if (g === 'r' && s > len - 7 && this.touches(id, false)) break;
        this.pier(put(base), { ...q, p: [base[0], base[1], 0] }, W, room, g);
        break;
      }
  }
  private touches(id: number, first: boolean) {
    const e = this.z.f.edges[id],
      p = first ? e.p[0] : e.p[e.p.length - 1];
    return (this.ends.get(`${p[0]},${p[1]}`) ?? []).some((i) => this.z.f.edges[i].t === 'g');
  }
  private pier(b: Builder, q: Mid, W: number, room: number, g: 'r' | 'v') {
    const u = [q.n[1], -q.n[0]],
      put = (x: number, y: number, h: number) => {
        const o = off(q, y);
        return [o[0] + u[0] * x, o[1] + u[1] * x, Math.max(0, h)];
      },
      head = Math.min(room, g === 'v' ? 1.5 : 1.15),
      wide = Math.min(W / 2, g === 'v' ? (W > 10 ? W * 0.3 : 1.35) : W > 4 ? W * 0.36 : 0.95),
      thick = g === 'v' ? 0.95 : 0.8,
      foot = room - head;
    const shaft = (y: number, w: number) => {
      const k = Math.min(w, thick) * 0.42,
        ring = [
          [thick, w - k],
          [thick - k, w],
          [-thick + k, w],
          [-thick, w - k],
          [-thick, -w + k],
          [-thick + k, -w],
          [thick - k, -w],
          [thick, -w + k],
        ];
      ring.forEach(([x, v], i) => {
        const [x1, v1] = ring[(i + 1) % 8];
        b.quad(put(x, y + v, 0), put(x1, y + v1, 0), put(x1, y + v1, foot), put(x, y + v, foot), C.pier);
      });
    };
    if (foot > 0.1) {
      if (W > 14) for (const k of [-1, 1]) shaft((k * W) / 4, wide * 0.55);
      else shaft(0, wide);
    }
    const t = thick + 0.12,
      lip = head * 0.42,
      w1 = W / 2,
      w0 = W > 14 ? w1 : wide + 0.05,
      top = room,
      low = room - lip; // the head: a beam that narrows to the shaft
    for (const x of [t, -t]) {
      b.quad(put(x, -w1, low), put(x, w1, low), put(x, w1, top), put(x, -w1, top), C.pier);
      b.quad(put(x, -w0, foot), put(x, w0, foot), put(x, w1, low), put(x, -w1, low), C.pier);
    }
    for (const k of [1, -1]) {
      b.quad(put(-t, w1 * k, low), put(t, w1 * k, low), put(t, w1 * k, top), put(-t, w1 * k, top), C.wall);
      b.quad(put(-t, w0 * k, foot), put(t, w0 * k, foot), put(t, w1 * k, low), put(-t, w1 * k, low), C.under);
    }
    b.quad(put(-t, -w1, top), put(t, -w1, top), put(t, w1, top), put(-t, w1, top), C.cap);
    if (w0 === w1) b.quad(put(-t, -w1, foot), put(t, -w1, foot), put(t, w1, foot), put(-t, w1, foot), C.under);
  }
}
