// The shape of the tracks between their switches. The map draws a track as straight pieces with a corner at every point; a railway is laid in straights and
// arcs with transition curves between them, along which the curvature grows evenly. So every track is replaced by the line nearest to the measured points whose
// curvature changes as little as possible: least squares over the third derivative, which is zero on a straight and next to nothing on an arc. Tracks
// are taken from switch to switch along the way that goes straight on, so that the running line passes a switch without a corner; what turns off begins where that line now is.
import type { Edge, V } from './track-graph.ts';

const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Metres between the places where the line is worked out; the length below which bends are taken for errors of the map (about 2π times this); corners of the finished line, degrees, metres off the curve, metres apart. */
const STEP = 6,
  SMOOTH = 7,
  TURN = (0.75 * Math.PI) / 180,
  OFF = 0.008,
  CLOSE = 2;
/** How far the finished line may leave the points it is made from, metres: where the rails were measured, and where they were drawn by hand from older maps or lie out of sight. */
const TRUE = 0.08,
  DRAWN = 0.3;

/** Sharpest curve, metres: electrified running lines, the branch lines in the hills (137 m on the photographs near 望古) and sidings, and yards and works. Where the points ask for a sharper one under trees or in hills, they were drawn wrong, and the line may leave them further. */
const SHARP = { m: 125, s: 105, c: 105, y: 85, p: 85 },
  WIRED = 220,
  LOOSE = 3;
/** A switch may move this far at most for the sake of a gentler curve, metres; and what turns off is held to its angle over this length, because the rails of the switch depend on both. */
const JOINT = 0.35,
  LEAD = 14;

interface End {
  e: Edge;
  /** At the edge's end rather than its beginning. */ far: boolean;
}
interface Strand {
  /** Edges in order; `back` = run from the end to the beginning. */ run: { e: Edge; back: boolean }[];
}

const corner = (a: V, b: V, c: V) =>
  Math.atan2(
    (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
    (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
  );

/** Joins at every node the two tracks that go on into each other most directly, and returns the tracks as strands. */
function strands(edges: Edge[]): Strand[] {
  const at = new Map<number, End[]>(),
    mate = new Map<string, End>(),
    key = (x: End) => `${x.e.id}${x.far ? 'b' : 'a'}`;
  for (const e of edges)
    for (const far of [false, true]) {
      const n = far ? e.b : e.a;
      (at.get(n) ?? at.set(n, []).get(n)!).push({ e, far });
    }
  const out = ({ e, far }: End): V => {
    const p = e.pts,
      o = far ? p[p.length - 1] : p[0];
    let i = far ? p.length - 2 : 1;
    const step = far ? -1 : 1;
    while (p[i + step] && dist(p[i], o) < 10) i += step;
    const l = dist(p[i], o) || 1;
    return [(p[i][0] - o[0]) / l, (p[i][1] - o[1]) / l];
  };
  const rank = { m: 0, s: 1, c: 3, y: 2, p: 2 } as Record<string, number>;
  for (const ends of at.values()) {
    const d = ends.map(out),
      pairs: { i: number; j: number; cost: number }[] = [];
    for (let i = 0; i < ends.length; i++)
      for (let j = 0; j < i; j++) {
        if (ends[i].e === ends[j].e) continue;
        const turn = Math.acos(Math.max(-1, Math.min(1, -(d[i][0] * d[j][0] + d[i][1] * d[j][1]))));
        if (turn < 0.6) pairs.push({ i, j, cost: turn + 0.03 * (rank[ends[i].e.cls] + rank[ends[j].e.cls]) });
      }
    const used = new Set<number>();
    for (const { i, j } of pairs.sort((a, b) => a.cost - b.cost)) {
      if (used.has(i) || used.has(j)) continue;
      used.add(i).add(j);
      mate.set(key(ends[i]), ends[j]);
      mate.set(key(ends[j]), ends[i]);
    }
  }
  const done = new Set<number>(),
    list: Strand[] = [];
  for (const first of edges) {
    if (done.has(first.id)) continue;
    let e = first,
      back = false;
    const seen = new Set<number>([first.id]);
    for (;;) {
      const m = mate.get(key({ e, far: back }));
      if (!m || seen.has(m.e.id)) break;
      seen.add(m.e.id);
      e = m.e;
      back = !m.far;
    } // to the beginning; a ring stops where it started
    const run: Strand['run'] = [];
    for (;;) {
      run.push({ e, back });
      done.add(e.id);
      const m = mate.get(key({ e, far: !back }));
      if (!m || done.has(m.e.id)) break;
      e = m.e;
      back = m.far;
    }
    list.push({ run });
  }
  const weight = (s: Strand) =>
    s.run.reduce((t, { e }) => t + e.len * (e.cls === 'm' ? 1 : e.cls === 's' ? 0.05 : 0.01), 0);
  list.sort((a, b) => weight(b) - weight(a) || a.run[0].e.id - b.run[0].e.id);
  // a track that ends at a switch comes after the one that runs through it, so that it can follow it
  const inner = new Map<number, Strand>(),
    order: Strand[] = [],
    asked = new Set<Strand>();
  for (const x of list)
    x.run.slice(1).forEach(({ e, back }) => {
      const n = back ? e.b : e.a;
      if (!inner.has(n)) inner.set(n, x);
    });
  const lay = (x: Strand) => {
    if (asked.has(x)) return;
    asked.add(x);
    const a = x.run[0],
      b = x.run[x.run.length - 1];
    for (const n of [a.back ? a.e.b : a.e.a, b.back ? b.e.a : b.e.b]) {
      const y = inner.get(n);
      if (y) lay(y);
    }
    order.push(x);
  };
  list.forEach(lay);
  return order;
}

/** Solves (diag(w) + D'KD) x = w t for both coordinates, D the third divided differences over the places `s`; the matrix has three places each side of the diagonal. */
function solve(s: number[], w: number[], t: V[]): V[] {
  const n = s.length,
    B = Array.from({ length: 4 }, () => new Float64Array(n)),
    K = SMOOTH ** 6;
  for (let i = 0; i < n; i++) B[0][i] = w[i];
  for (let i = 0; i + 3 < n; i++) {
    const c = [0, 1, 2, 3].map((k) => {
        let q = 6;
        for (let j = 0; j < 4; j++) if (j !== k) q /= s[i + k] - s[i + j];
        return q;
      }),
      h = (K * (s[i + 3] - s[i])) / 3;
    for (let a = 0; a < 4; a++) for (let b = 0; b <= a; b++) B[a - b][i + a] += h * c[a] * c[b]; // B[k][i]: row i, column i - k
  }
  const x = t.map((p, i) => p[0] * w[i]),
    y = t.map((p, i) => p[1] * w[i]);
  for (let i = 0; i < n; i++) {
    // Cholesky with a square root, in place
    for (let k = Math.min(3, i); k >= 0; k--) {
      let v = B[k][i];
      for (let q = k + 1; q <= Math.min(3, i); q++) v -= B[q][i] * B[q - k][i - k];
      B[k][i] = k ? v / B[0][i - k] : Math.sqrt(v);
    }
    for (let k = 1; k <= Math.min(3, i); k++) {
      x[i] -= B[k][i] * x[i - k];
      y[i] -= B[k][i] * y[i - k];
    }
    x[i] /= B[0][i];
    y[i] /= B[0][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = 1; k <= 3 && i + k < n; k++) {
      x[i] -= B[k][i + k] * x[i + k];
      y[i] -= B[k][i + k] * y[i + k];
    }
    x[i] /= B[0][i];
    y[i] /= B[0][i];
  }
  return t.map((_, i): V => [x[i], y[i]]);
}

/** A curve through the drawn points, for the places between them: each corner is shared out between the pieces it joins as an arc would, but a long straight piece next to a short one keeps its direction. */
function through(p: V[]): (i: number, t: number) => V {
  const n = p.length,
    l = p.slice(1).map((q, i) => dist(p[i], q)),
    dir = p.slice(1).map((q, i) => Math.atan2(q[1] - p[i][1], q[0] - p[i][0])),
    lead = new Float64Array(n - 1),
    tail = new Float64Array(n - 1); // how far the line at either end of a piece turns from it
  for (let i = 1; i < n - 1; i++) {
    const turn = corner(p[i - 1], p[i], p[i + 1]),
      a = l[i - 1],
      b = l[i],
      cap = (x: number, o: number) => (x > 2.5 * o ? Math.min(1, 1 / x) : Infinity);
    let u = (turn * a) / (a + b),
      v = turn - u;
    if (Math.abs(u) > cap(a, b)) {
      u = Math.sign(u) * cap(a, b);
      v = turn - u;
    } else if (Math.abs(v) > cap(b, a)) {
      v = Math.sign(v) * cap(b, a);
      u = turn - v;
    }
    if (Math.abs(turn) > 0.35) u = v = 0;
    tail[i - 1] = u;
    lead[i] = -v;
  }
  return (i, t) => {
    const a = p[i],
      b = p[i + 1],
      L = l[i],
      y = L * (lead[i] * t * (1 - t) ** 2 - tail[i] * t * t * (1 - t)),
      c = Math.cos(dir[i]),
      s = Math.sin(dir[i]);
    return [a[0] + (b[0] - a[0]) * t - s * y, a[1] + (b[1] - a[1]) * t + c * y];
  };
}

export interface Eased {
  corners: number;
  moved: number[];
  most: number;
  where: V;
}
/** Lays every track in smooth curves. Edges get new points and lengths, `pos` the new places of the switches. `trusted` tells whether the rails of an edge were measured. */
export function ease(edges: Edge[], pos: Map<number, V>, trusted: (e: Edge) => boolean): Eased {
  /** Which way a track sets off from its end, over the first metres. */
  const leaves = (e: Edge, far: boolean) => {
    const l = far ? [...e.pts].reverse() : e.pts;
    let left = 9,
      i = 1,
      p = l[0];
    for (; i < l.length; i++) {
      const d = dist(l[i - 1], l[i]);
      if (d >= left || i === l.length - 1) {
        const t = Math.min(1, left / (d || 1));
        p = [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t];
        break;
      }
      left -= d;
    }
    return Math.atan2(p[1] - l[0][1], p[0] - l[0][0]);
  };
  const turnOf = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a)),
    drawn = new Map<string, number>(),
    laid = new Map<number, { was: number; now: number }[]>();
  for (const e of edges) for (const far of [false, true]) drawn.set(`${e.id}${far}`, leaves(e, far));
  /** How far the track beside which this one leaves a switch has been turned there: what turns off turns with it, so that the switch keeps its angle. */
  const swung = (e: Edge, far: boolean) => {
    const own = drawn.get(`${e.id}${far}`)!,
      by = (laid.get(far ? e.b : e.a) ?? [])
        .map((x) => ({ x, d: Math.abs(turnOf(own, x.was)) }))
        .filter((x) => x.d < 0.6)
        .sort((a, b) => a.d - b.d)[0];
    return by ? turnOf(by.x.was, by.x.now) : 0;
  };
  const ends = new Map<number, number>();
  for (const e of edges) for (const n of [e.a, e.b]) ends.set(n, (ends.get(n) ?? 0) + 1);
  const set = new Map<number, V>(),
    moved: number[] = [];
  let corners = 0,
    most = 0,
    where: V = [0, 0];
  for (const { run } of strands(edges)) {
    // drawn points along the strand, and how far the switches it touches have been moved already
    const parts = run.map(({ e, back }) => ({
      e,
      back,
      pts: back ? [...e.pts].reverse() : e.pts,
      a: back ? e.b : e.a,
      b: back ? e.a : e.b,
    }));
    const s: number[] = [],
      target: V[] = [],
      w: number[] = [],
      tol: number[] = [],
      room: number[] = [],
      least: number[] = [],
      node: number[] = [0];
    let at = 0;
    for (const { e, back, pts, a, b } of parts) {
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
      const len = Math.max(0.2, cum[cum.length - 1]),
        n = Math.max(1, Math.round(len / STEP)),
        known = trusted(e),
        round = through(pts),
        free = known ? TRUE : DRAWN,
        // Measured lines were fitted to the rails as straight pieces up to 24 m long, so the rails run along the pieces, inside the corners. Points drawn by hand lie on the rails, and the pieces between them cut the curve.
        f = known
          ? (i: number, t: number): V => [
              pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
            ]
          : round,
        bow = pts.map((p, i) =>
          known && i && i < pts.length - 1
            ? (Math.abs(corner(pts[i - 1], p, pts[i + 1])) * Math.min(24, dist(pts[i - 1], p), dist(p, pts[i + 1]))) / 8
            : 0,
        );
      const A = set.get(a),
        B = set.get(b),
        da: V = A ? [A[0] - pts[0][0], A[1] - pts[0][1]] : [0, 0],
        db: V = B ? [B[0] - pts[pts.length - 1][0], B[1] - pts[pts.length - 1][1]] : [0, 0],
        fade = Math.min(len, 45),
        first = A && e === run[0].e,
        last = B && e === run[run.length - 1].e,
        sa = first ? swung(e, back) : 0,
        sb = last ? swung(e, !back) : 0,
        ha = drawn.get(`${e.id}${back}`)!,
        hb = drawn.get(`${e.id}${!back}`)!;
      let k = 1;
      for (let i = s.length ? 1 : 0; i <= n; i++) {
        const x = (len * i) / n;
        while (k < cum.length - 1 && cum[k] < x) k++;
        const piece = cum[k] - cum[k - 1] || 1,
          p = f(k - 1, Math.max(0, Math.min(1, (x - cum[k - 1]) / piece))),
          near = Math.min(x - cum[k - 1], cum[k] - x),
          u = Math.max(0, 1 - x / fade),
          v = Math.max(0, 1 - (len - x) / fade),
          end = i === 0 || i === n,
          held = end && set.get(i ? b : a);
        s.push(at + x);
        least.push(e.cls === 'm' && e.wire ? WIRED : SHARP[e.cls]);
        const ya = sa * x * u * u,
          yb = sb * (len - x) * v * v;
        target.push(
          held
            ? [...held]
            : [
                p[0] + da[0] * u + db[0] * v - Math.sin(ha) * ya - Math.sin(hb) * yb,
                p[1] + da[1] * u + db[1] * v + Math.cos(ha) * ya + Math.cos(hb) * yb,
              ],
        );
        const lead = (first && x < LEAD) || (last && len - x < LEAD);
        room.push(held ? 1e-3 : lead ? TRUE : end && ends.get(i ? b : a)! > 2 ? JOINT : LOOSE);
        w.push(held ? 1e7 : lead ? 25 : near < STEP * 0.7 || piece < 30 ? 1 : 0.3);
        tol.push(held ? 1e-3 : lead ? TRUE : free + (known ? Math.max(bow[k - 1], bow[k]) : Math.min(0.5, near / 100)));
      }
      at += len;
      node.push(s.length - 1);
    }
    let x = target;
    if (s.length > 3)
      for (let turn = 0; turn < 16; turn++) {
        x = solve(s, w, target);
        let again = false;
        const ease_ = new Set<number>();
        for (let i = 1; i < x.length - 1; i++) {
          const l = Math.min(s[i] - s[i - 1], s[i + 1] - s[i]);
          if (l > 2 && Math.abs(corner(x[i - 1], x[i], x[i + 1])) / ((s[i + 1] - s[i - 1]) / 2) > 1 / least[i])
            for (let k = Math.max(0, i - 4); k <= Math.min(x.length - 1, i + 4); k++) ease_.add(k);
        }
        if (turn < 12)
          for (const i of ease_)
            if (tol[i] < room[i]) {
              tol[i] = Math.min(room[i], tol[i] * 1.5);
              w[i] = Math.max(0.002, w[i] * 0.4);
              again = true;
            }
        for (let i = 0; i < x.length; i++) {
          const d = dist(x[i], target[i]) / tol[i];
          if (d > 1 && w[i] < 1e6 && !(turn < 12 && ease_.has(i) && tol[i] < room[i])) {
            w[i] *= Math.min(12, 1.5 * d * d);
            again = true;
          }
        }
        if (!again) break;
      }
    x.forEach((p, i) => {
      const d = dist(p, target[i]);
      moved.push(d);
      if (d > most) {
        most = d;
        where = p;
      }
    });
    // between the places worked out: a cubic with the direction the line has there
    const slope = x.map((_, i): V => {
      const a = Math.max(0, i - 1),
        b = Math.min(x.length - 1, i + 1);
      if (b - a < 2) {
        const l = s[b] - s[a] || 1;
        return [(x[b][0] - x[a][0]) / l, (x[b][1] - x[a][1]) / l];
      }
      const h = s[i] - s[a],
        g = s[b] - s[i],
        q = (k: 0 | 1) => ((x[i][k] - x[a][k]) / h) * (g / (h + g)) + ((x[b][k] - x[i][k]) / g) * (h / (h + g));
      return [q(0), q(1)];
    });
    const on = (i: number, t: number): V => {
      const h = s[i + 1] - s[i],
        t2 = t * t,
        t3 = t2 * t,
        q = (k: 0 | 1) =>
          (2 * t3 - 3 * t2 + 1) * x[i][k] +
          (t3 - 2 * t2 + t) * h * slope[i][k] +
          (3 * t2 - 2 * t3) * x[i + 1][k] +
          (t3 - t2) * h * slope[i + 1][k];
      return [q(0), q(1)];
    };
    parts.forEach(({ e, back, a, b }, j) => {
      const fine: V[] = [];
      for (let i = node[j]; i < node[j + 1]; i++) {
        const m = Math.max(1, Math.ceil((s[i + 1] - s[i]) / 1.5));
        for (let k = 0; k < m; k++) fine.push(on(i, k / m));
      }
      fine.push(x[node[j + 1]]);
      const pts = thin(fine);
      corners += pts.length - 2;
      set.set(a, pts[0]);
      set.set(b, pts[pts.length - 1]);
      e.pts = back ? pts.reverse() : pts;
      e.cum = [0];
      for (let i = 1; i < e.pts.length; i++) e.cum.push(e.cum[i - 1] + dist(e.pts[i - 1], e.pts[i]));
      e.len = e.cum[e.cum.length - 1];
    });
    for (const { e } of parts)
      for (const far of [false, true]) {
        const n = far ? e.b : e.a;
        (laid.get(n) ?? laid.set(n, []).get(n)!).push({ was: drawn.get(`${e.id}${far}`)!, now: leaves(e, far) });
      }
  }
  for (const [n, p] of set) pos.set(n, p); // a switch belongs to the strand that was laid first; the others were held to it
  for (const e of edges) {
    e.pts[0] = pos.get(e.a)!;
    e.pts[e.pts.length - 1] = pos.get(e.b)!;
  }
  return { corners, moved, most, where };
}
/** As few points as keep the line within a few millimetres and its corners below what the eye sees. */
function thin(p: V[]): V[] {
  const out = [p[0]];
  let from = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[from],
      b = p[i + 1],
      l = dist(a, b) || 1;
    let off = 0;
    for (let k = from + 1; k <= i; k++)
      off = Math.max(off, Math.abs((b[0] - a[0]) * (p[k][1] - a[1]) - (b[1] - a[1]) * (p[k][0] - a[0])) / l);
    if (
      (off > OFF ||
        Math.abs(corner(p[from], p[from + 1], p[i]) + corner(p[from + 1], p[i], p[i + 1])) > TURN ||
        l > 400) &&
      dist(a, p[i]) > CLOSE
    ) {
      out.push(p[i]);
      from = i;
    }
  }
  return [...out, p[p.length - 1]];
}
