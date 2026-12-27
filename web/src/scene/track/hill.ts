// What tunnels look like from outside: the nose of a grassy hill behind the mouth of a tunnel, and a plain concrete box where a road or a building crosses the
// tracks. The map is flat, so a hill is only drawn around the mouth and falls off further in; how high it really is there is not in the data.
import type { Builder } from '../builder.ts';
import { limit } from '../tunnel.ts';
import type { Zone } from '../zone.ts';
import { off, on, type Mid, type Mids } from './mid.ts';

const CROWN = 6.7,
  TOP = 6.2,
  FRAME = 1.3,
  OVER = 1.4,
  C = { stone: '#adb0aa', cope: '#d3d5cf', roof: '#b6b8b1' },
  GRASS = ['#97aa82', '#99ac84', '#95a880'];
/** Metres in from the mouth, height and width of the hill there as parts of what they are at the mouth. */
const SHAPE: [x: number, h: number, w: number][] = [
    [0, 1, 0],
    [2.5, 1.12, 0.45],
    [6, 1.22, 0.8],
    [8, 1.24, 0.9],
    [14, 1.22, 1],
    [22, 1.1, 1],
    [31, 0.86, 0.95],
    [40, 0.55, 0.8],
    [48, 0.24, 0.6],
    [54, 0, 0.45],
  ],
  NOSE = 3,
  RING = 6;
interface Half {
  d: number;
  k: number;
}
interface Spot {
  q: Mid;
  l: Half;
  r: Half;
  in: number;
}

/** `nose`: what may be seen from a cab too, the hill close to the mouth, which nothing of the tunnel reaches through; `back`: the rest of it, only from outside. */
export function outside(z: Zone, id: number, m: Mids, nose: Builder, back: Builder) {
  const w = z.f.edges[id].w;
  if (!w || (w.k !== 'arch' && w.k !== 'cover')) return;
  const len = z.edges.get(id)!.len,
    hill = w.k === 'arch' || !!w.u,
    top = (w.k === 'arch' ? CROWN : TOP) + OVER;
  // it is dark in there: a wall some metres in, for whoever looks at the mouth from outside
  for (const end of [0, 1] as const)
    if ((w.m ?? 0) & (end + 1) && walk(z, m, id, end).at(-1)! > 16) {
      const s = sample(z, m, id, end, 5.5);
      if (s)
        for (const k of [1, -1]) {
          const y = (k > 0 ? s.l : s.r).d + 0.1,
            h = s.q.p[2],
            p = (v: number, up: number) => {
              const o = off(s.q, v * k);
              return [o[0], o[1], up];
            };
          back.quad(p(-0.05, h - 0.35), p(y, h - 0.35), p(y, h + top - 0.6), p(-0.05, h + top - 0.6), '#25292a');
        }
    }
  if (!hill) {
    shed(z, id, m, len, nose, top);
    return;
  }
  for (const end of [0, 1] as const)
    if ((w.m ?? 0) & (end + 1)) {
      const way = walk(z, m, id, end),
        total = way.at(-1)!,
        short = total < 108,
        rows = SHAPE.map(([x, h, b]) => ({ x: short ? Math.min(x, total / 2) : x, h, b })).filter(
          (r, i, a) => !i || r.x > a[i - 1].x + 0.05,
        ),
        base = Math.max(0, m.of(id)[end ? m.of(id).length - 1 : 0].p[2]) + top;
      const at = rows.map((r) => sample(z, m, id, end, r.x));
      if (at.some((x) => !x)) continue;
      for (const k of [1, -1] as const) {
        const lines = at.map((s, i) => {
          const own = k > 0 ? s!.l : s!.r,
            q = s!.q,
            H = base * rows[i].h,
            alone = own.k !== 1 && !beside(z, m, q, id, own.d, k) && own.d > 1.9,
            thick = own.k === 1 ? frame(z, m, q, id, own.d, k) : -1,
            wall = thick >= 0,
            edge = own.d + (wall ? thick : alone ? 0 : 0.3);
          let room = alone ? 0.05 : 60;
          if (wall)
            for (const o of m.beside(q, 34, id)) {
              const y = o.y * k;
              if (y > own.d) room = Math.max(0.05, Math.min(room, y - 3.4 - edge));
            }
          const W = wall || alone ? Math.min(room, base * 1.45 * rows[i].b) : 0,
            p = (y: number, h: number) => {
              const o = off(q, y * k);
              return [o[0], o[1], h];
            };
          return [
            p(-0.05, H),
            p(edge, H),
            ...Array.from({ length: RING }, (_, j) => {
              const t = (j + 1) / RING;
              return p(edge + W * t, wall || alone ? H * Math.cos((t * Math.PI) / 2) ** 1.15 : H);
            }),
          ];
        });
        for (let i = 1; i < lines.length; i++)
          for (let j = 1; j < lines[i].length; j++) {
            const a = lines[i - 1],
              b = lines[i];
            const quad = [a[j - 1], b[j - 1], b[j], a[j]],
              into = i <= NOSE ? nose : back;
            if (
              quad.every((v) => v[2] < 0.01) ||
              Math.hypot(b[j][0] - b[j - 1][0], b[j][1] - b[j - 1][1]) +
                Math.hypot(a[j][0] - a[j - 1][0], a[j][1] - a[j - 1][1]) +
                Math.abs(b[j][2] - b[j - 1][2]) <
                1e-6
            )
              continue;
            into.quad(quad[0], quad[1], quad[2], quad[3], GRASS[(i * 2 + j + (k > 0 ? 0 : 1)) % 3]);
          }
        if (rows.length && at[0]) {
          const own = k > 0 ? at[0].l : at[0].r,
            thick = own.k === 1 ? frame(z, m, at[0].q, id, own.d, k) : -1,
            y1 = own.d + (thick >= 0 ? Math.min(FRAME + 0.15, thick + 0.15) : 0),
            q = at[0].q,
            t = [q.n[1] * (end ? 1 : -1), -q.n[0] * (end ? 1 : -1)],
            p = (y: number, x: number, h: number) => {
              const o = off(q, y * k);
              return [o[0] + t[0] * x, o[1] + t[1] * x, h];
            }; // coping on the headwall
          nose.quad(
            p(0, 0.35, base - 0.1),
            p(y1, 0.35, base - 0.1),
            p(y1, 0.35, base + 0.28),
            p(0, 0.35, base + 0.28),
            C.cope,
          );
          nose.quad(
            p(0, 0.35, base + 0.28),
            p(y1, 0.35, base + 0.28),
            p(y1, -0.25, base + 0.28),
            p(0, -0.25, base + 0.28),
            C.cope,
          );
          nose.quad(
            p(0, 0.35, base - 0.1),
            p(y1, 0.35, base - 0.1),
            p(y1, 0, base - 0.1),
            p(0, 0, base - 0.1),
            C.stone,
          );
          if (own.k === 1)
            nose.quad(
              p(y1, 0.35, base - 0.1),
              p(y1, -0.25, base - 0.1),
              p(y1, -0.25, base + 0.28),
              p(y1, 0.35, base + 0.28),
              C.cope,
            );
        }
      }
    }
}
/** How thick the wall of a tunnel may be on one side at `q`: thinner where a track passes outside, and -1 where one is so near that there is no room for a wall. */
export function frame(z: Zone, m: Mids, q: Mid, id: number, d: number, k: 1 | -1): number {
  let t = FRAME;
  for (const o of m.beside(q, d + FRAME + 3, id))
    if (o.y * k > 0 && z.f.edges[o.id].t !== 't') t = Math.min(t, o.y * k - 2.1 - d);
  return t < 0 ? -1 : t;
}
/** Is the next track on this side in the tunnel too? One of two tunnels side by side may begin further on. */
const beside = (z: Zone, m: Mids, q: Mid, id: number, d: number, k: 1 | -1) =>
  m.beside(q, d * 2 + 1, id).some((o) => o.y * k > 0 && z.f.edges[o.id].t === 't');
/** The box around tracks that something was built over. */
function shed(z: Zone, id: number, m: Mids, len: number, b: Builder, top: number) {
  const w = z.f.edges[id].w!,
    mid = m.of(id),
    n = Math.max(1, Math.ceil(len / 12)),
    ends = [
      ...new Set([
        ...Array.from({ length: n + 1 }, (_, i) => (len * i) / n),
        ...w.l.map((x) => x[0]),
        ...w.r.map((x) => x[0]),
      ]),
    ]
      .filter((s) => s >= 0 && s <= len)
      .sort((x, y) => x - y)
      .filter((s, i, a) => !i || s - a[i - 1] > 0.05);
  for (let i = 1; i < ends.length; i++)
    for (const k of [1, -1] as const) {
      const lim = k > 0 ? w.l : w.r,
        A = limit(lim, ends[i - 1], true),
        B = limit(lim, ends[i], false),
        qa = on(mid, ends[i - 1]),
        qb = on(mid, ends[i]),
        half = on(mid, (ends[i - 1] + ends[i]) / 2),
        alone = A.k !== 1 && !beside(z, m, half, id, (A.d + B.d) / 2, k) && Math.min(A.d, B.d) > 1.9,
        thick =
          A.k === 1 && B.k === 1
            ? Math.min(...[qa, half, qb].map((q) => frame(z, m, q, id, Math.max(A.d, B.d), k)))
            : -1,
        wall = thick >= 0 || alone,
        h = (q: Mid) => Math.max(0, q.p[2]) + top,
        p = (q: Mid, y: number, up: number) => {
          const o = off(q, y * k);
          return [o[0], o[1], up];
        },
        ya = A.d + (alone ? 0 : wall ? thick : 0.05),
        yb = B.d + (alone ? 0 : wall ? thick : 0.05);
      b.quad(p(qa, 0, h(qa)), p(qb, 0, h(qb)), p(qb, yb, h(qb)), p(qa, ya, h(qa)), C.roof);
      if (!wall) continue;
      b.quad(p(qa, ya, 0), p(qb, yb, 0), p(qb, yb, h(qb)), p(qa, ya, h(qa)), C.stone);
      b.quad(p(qa, ya, h(qa)), p(qb, yb, h(qb)), p(qb, yb, h(qb) + 0.5), p(qa, ya, h(qa) + 0.5), C.stone);
      b.quad(
        p(qa, ya, h(qa) + 0.5),
        p(qb, yb, h(qb) + 0.5),
        p(qb, yb - 0.3, h(qb) + 0.5),
        p(qa, ya - 0.3, h(qa) + 0.5),
        C.cope,
      );
      b.quad(
        p(qa, ya - 0.3, h(qa)),
        p(qb, yb - 0.3, h(qb)),
        p(qb, yb - 0.3, h(qb) + 0.5),
        p(qa, ya - 0.3, h(qa) + 0.5),
        C.stone,
      );
    }
}
/** The tracks of a tunnel one after another from one of its mouths, with the metres to their far ends. */
function walk(z: Zone, m: Mids, id: number, end: 0 | 1): number[] {
  const out: number[] = [];
  let state = id * 2 + end,
    run = 0; // the state that leaves the track at the mouth
  for (let i = 0; i < 12 && run < 120; i++) {
    const next = z.edges.get(state >> 1)!.len;
    run += next;
    out.push(run);
    const far = state ^ 1;
    if ((z.f.edges[far >> 1].w?.m ?? 0) & (far & 1 ? 2 : 1)) return out;
    const on_ = z.beyond(far).filter((s) => z.f.edges[s >> 1].t === 't');
    if (!on_.length) break;
    state = on_[0];
  }
  return [...out, 1e4];
}
/** The place `x` metres in from a mouth, as seen on the way in: `l` and `r` belong to the direction of the first track. */
function sample(z: Zone, m: Mids, id: number, end: 0 | 1, x: number): Spot | null {
  let state = id * 2 + end,
    left = x,
    turned = false;
  for (let i = 0; i < 12; i++) {
    const e = z.f.edges[state >> 1],
      len = z.edges.get(state >> 1)!.len,
      w = e.w;
    if (!w) return null;
    if (left <= len || i === 11) {
      const s = state & 1 ? Math.max(0, len - left) : Math.min(len, left),
        q = on(m.of(state >> 1), s),
        l = limit(w.l, s, s < len / 2),
        r = limit(w.r, s, s < len / 2);
      return turned ? { q: { ...q, n: [-q.n[0], -q.n[1]] }, l: r, r: l, in: x } : { q, l, r, in: x };
    }
    left -= len;
    const on_ = z.beyond(state ^ 1).filter((s) => z.f.edges[s >> 1].t === 't');
    if (!on_.length) return null;
    const next = on_[0];
    if ((next & 1) !== (state & 1)) turned = !turned;
    state = next;
  }
  return null;
}
