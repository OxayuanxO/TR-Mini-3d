// Independent checks on data/rail: routes must be continuous, never turn sharply, and start/end where the station file says.
import { readFileSync, readdirSync } from 'node:fs';
import { cantAt, lean } from '../../shared/cant.ts';
import { unpack } from '../../shared/pack.ts';
const dir = new URL('../../data/rail/', import.meta.url).pathname;
const net = JSON.parse(readFileSync(`${dir}network.json`, 'utf8')),
  name = new Map<string, string>(net.stations.map((s: any) => [s.c, s.n]));
type P = [number, number, number];
const m = (a: P, b: P) => [(b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110800];
let routes = 0,
  gaps = 0,
  sharp = 0,
  steep = 0,
  wrongWay = 0;
const worst: string[] = [],
  noPlat: string[] = [],
  throughBad: string[] = [],
  uneven: string[] = [],
  over: string[] = [],
  apart: string[] = [];
let sides = 0;
/** Distance from a point to an outline, negative inside it. */
const toRing = ([x, y]: number[], r: number[][]) => {
  let d = Infinity,
    inside = false;
  for (let i = 0; i < r.length; i++) {
    const p = r[i],
      q = r[(i + 1) % r.length],
      ex = q[0] - p[0],
      ey = q[1] - p[1],
      t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (y - p[1]) * ey) / (ex * ex + ey * ey || 1)));
    d = Math.min(d, Math.hypot(p[0] + ex * t - x, p[1] + ey * t - y));
    if (p[1] > y !== q[1] > y && x < p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) inside = !inside;
  }
  return inside ? -d : d;
};
for (const f of readdirSync(`${dir}stations`)) {
  const z = unpack(JSON.parse(readFileSync(`${dir}stations/${f}`, 'utf8'))),
    nm = name.get(z.code)!;
  const pts = (r: any): P[] =>
    r[1].flatMap((s: number) => {
      const p = z.edges[s >> 1].p as P[];
      return s & 1 ? [...p].reverse() : p;
    });
  for (const way of ['in', 'out'])
    for (const [nb, tab] of Object.entries<any>(z[way])) {
      const reach = z.tracks.filter((t: any) => t.plats.length && tab[t.id]);
      if (!reach.length && z.tracks.some((t: any) => t.plats.length)) noPlat.push(`${nm}${way}${name.get(nb)}`);
      for (const [k, r] of Object.entries<any>(tab)) {
        routes++;
        const t = z.tracks.find((x: any) => x.id === +k),
          end = way === 'in' ? r[1].at(-1) : r[1][0];
        if (end >> 1 !== t.e || (end & 1) !== r[0]) wrongWay++;
        const p = pts(r);
        // Heading change measured over ~10 m so that map jitter between close points is not mistaken for a reversal.
        let run: P[] = [p[0]];
        for (const q of p) if (Math.hypot(...m(run.at(-1)!, q)) > 10) run.push(q);
        for (let i = 1; i < p.length; i++) {
          const d = Math.hypot(...m(p[i - 1], p[i]));
          if (d > 0.5 && Math.abs(p[i][2] - p[i - 1][2]) / d > 0.06) steep++;
        }
        let bad = 0;
        for (let i = 2; i < run.length; i++) {
          const a = m(run[i - 2], run[i - 1]),
            b = m(run[i - 1], run[i]),
            c = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
          bad = Math.max(bad, (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI);
        }
        if (bad > 40) {
          sharp++;
          worst.push(`${nm} ${way} ${name.get(nb)} 股${k} ${bad.toFixed(0)}°`);
        }
        const ends = r[1].map((s: number) => {
          const q = z.edges[s >> 1].p;
          return s & 1 ? [q.at(-1), q[0]] : [q[0], q.at(-1)];
        });
        for (let i = 1; i < ends.length; i++) if (Math.hypot(...m(ends[i - 1][1], ends[i][0])) > 0.5) gaps++;
      }
    }
  // Heights: rails that meet do so at one height, and a platform is level with the tracks beside it from end to end.
  const ends = new Map<string, number[]>();
  for (const e of Object.values<any>(z.edges))
    for (const q of [e.p[0], e.p.at(-1)] as P[])
      (ends.get(`${q[0]},${q[1]}`) ?? ends.set(`${q[0]},${q[1]}`, []).get(`${q[0]},${q[1]}`)!).push(q[2]);
  for (const [k, h] of ends)
    if (Math.max(...h) - Math.min(...h) > 0.15)
      uneven.push(`${nm} 接點 ${k} 高差 ${(Math.max(...h) - Math.min(...h)).toFixed(1)}`);
  for (const t of z.tracks)
    for (const [i] of t.plats) {
      const pl = z.platforms[i],
        ring = pl.p.map((q: P) => m(z.base, q)),
        along = (q: number[]) => q[0] * z.axis[0] + q[1] * z.axis[1],
        lo = Math.min(...ring.map(along)),
        hi = Math.max(...ring.map(along)),
        p = z.edges[t.e].p as P[];
      let off = Math.abs(t.z - pl.z);
      for (let j = 1; j < p.length; j++)
        for (let u = 0; u <= 1; u += 0.1) {
          const q = p[j - 1].map((v, n) => v + (p[j][n] - v) * u) as P,
            x = along(m(z.base, q));
          if (x > lo && x < hi) off = Math.max(off, Math.abs(q[2] - pl.z));
        }
      // ... and its edge keeps the normal distance from the middle of the track: not over the rails, and no gap to jump
      const gap: number[] = [];
      for (let j = 1; j < p.length; j++) {
        const a = m(z.base, p[j - 1]),
          b = m(z.base, p[j]),
          n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
        for (let k = 0; k <= n; k++) {
          const q = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n],
            x = along(q);
          if (x > lo + (hi - lo) * 0.1 && x < hi - (hi - lo) * 0.1) gap.push(toRing(q, ring));
        }
      }
      gap.sort((a, b) => a - b);
      if (gap.length) {
        sides++;
        const mid = gap[gap.length >> 1],
          worst = gap[0];
        if (worst < 1.4) over.push(`${nm} 月台${pl.ref ?? i} 股${t.id} ${worst.toFixed(1)}`);
        if (mid > 2) apart.push(`${nm} 月台${pl.ref ?? i} 股${t.id} ${mid.toFixed(1)}`);
      }
      if (off > 0.3) uneven.push(`${nm} 月台${pl.ref ?? i} 與股${t.id} 高差 ${off.toFixed(1)}`);
    }
  // Every pair of neighbours needs a platform track usable straight through.
  const nbs = Object.keys(z.in);
  if (nbs.length === 2 && z.tracks.some((t: any) => t.plats.length))
    for (const [a, b] of [nbs, [...nbs].reverse()])
      if (
        !z.tracks.some(
          (t: any) => t.plats.length && z.in[a][t.id] && z.out[b]?.[t.id] && z.in[a][t.id][0] === z.out[b][t.id][0],
        )
      )
        throughBad.push(`${nm} ${name.get(a)}→${name.get(b)}`);
}
console.log({ routes, gaps, sharp, steep, wrongWay });
console.log('sharp:', worst.slice(0, 12).join('；') || 'none');
console.log('no platform:', noPlat.join('、') || 'none');
console.log('no through platform track:', throughBad.join('、') || 'none');
console.log('uneven:', uneven.slice(0, 12).join('；') || 'none', uneven.length);
console.log(
  `platform edges: ${sides}; over the rails: ${over.join('；') || 'none'}; too far away: ${apart.join('；') || 'none'}`,
);
if (
  over.length ||
  apart.length > sides * 0.01 ||
  uneven.length ||
  gaps ||
  sharp ||
  wrongWay ||
  noPlat.length ||
  throughBad.length
)
  process.exitCode = 1;

// Walls below the ground: never closer to the middle of any track than a train needs, so that nothing sticks through a wall.
{
  const flat = (q: number[]): number[] => [
      (q[0] - 121) * Math.cos((q[1] * Math.PI) / 180) * 111320,
      (q[1] - 23.7) * 110800,
    ],
    edges = new Map<string, any>(),
    cells = new Map<string, { id: string; a: number[]; b: number[]; az: number; bz: number; c: number }[]>(),
    CELL = 20,
    NEED = 2.4;
  const walls: { at: string; p: number[]; z: number }[] = [];
  for (const f of readdirSync(`${dir}stations`)) {
    const z = unpack(JSON.parse(readFileSync(`${dir}stations/${f}`, 'utf8')));
    for (const [id, e] of Object.entries<any>(z.edges))
      if (!edges.has(id)) edges.set(id, { ...e, at: name.get(z.code) });
    z.platforms.forEach((p: any) =>
      p.b?.forEach((l: number[][]) =>
        l.forEach((q, i) => {
          if (i) {
            const a = flat(l[i - 1]),
              b = flat(q),
              n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
            for (let k = 0; k <= n; k++)
              walls.push({
                at: `${name.get(z.code)} 月台後牆`,
                p: [a[0] + ((b[0] - a[0]) * k) / (n || 1), a[1] + ((b[1] - a[1]) * k) / (n || 1)],
                z: p.z,
              });
          }
        }),
      ),
    );
  }
  for (const [id, e] of edges)
    for (let i = 1, run = 0; i < e.p.length; i++) {
      const a = flat(e.p[i - 1]),
        b = flat(e.p[i]),
        seg = { id, a, b, az: e.p[i - 1][2], bz: e.p[i][2], c: e.i ? Math.abs(lean(cantAt(e.i, run))) : 0 };
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const seen = new Set<string>(),
        n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      for (let k = 0; k <= n; k++) {
        const key = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / CELL)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / CELL)}`;
        if (!seen.has(key)) {
          seen.add(key);
          (cells.get(key) ?? cells.set(key, []).get(key)!).push(seg);
        }
      }
    }
  let spaces = 0;
  for (const [id, e] of edges)
    if (e.w) {
      spaces++;
      const p = e.p.map(flat),
        cum = [0];
      for (let i = 1; i < p.length; i++)
        cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      for (const way of [1, -1]) {
        const l = way === 1 ? e.w.l : e.w.r;
        for (let i = 1; i < l.length; i++) {
          const [s0, d0, k0] = l[i - 1],
            [s1, d1, k1] = l[i];
          if (k0 !== 1 || k1 !== 1) continue;
          const n = Math.max(1, Math.ceil((s1 - s0) / 3));
          for (let k = 0; k <= n; k++) {
            const s = Math.min(cum.at(-1)!, s0 + ((s1 - s0) * k) / n),
              d = d0 + ((d1 - d0) * k) / n;
            let j = 1;
            while (j < cum.length - 1 && cum[j] < s) j++;
            const t = (s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1),
              ux = (p[j][0] - p[j - 1][0]) / (cum[j] - cum[j - 1] || 1),
              uy = (p[j][1] - p[j - 1][1]) / (cum[j] - cum[j - 1] || 1);
            walls.push({
              at: `${e.at} 線${id} ${s.toFixed(0)}m`,
              p: [
                p[j - 1][0] + (p[j][0] - p[j - 1][0]) * t - uy * d * way,
                p[j - 1][1] + (p[j][1] - p[j - 1][1]) * t + ux * d * way,
              ],
              z: e.p[j - 1][2] + (e.p[j][2] - e.p[j - 1][2]) * t,
            });
          }
        }
      }
    }
  /** Nearest track to a point that passes between `lo` and `hi` metres from height z. */
  const nearest = (p: number[], z: number, lo: number, hi: number, ok: (id: string) => boolean) => {
    let best = 99,
      line = '',
      aside = 0;
    const cx = Math.floor(p[0] / CELL),
      cy = Math.floor(p[1] / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of cells.get(`${cx + i},${cy + j}`) ?? []) {
          const ex = q.b[0] - q.a[0],
            ey = q.b[1] - q.a[1],
            t = Math.max(0, Math.min(1, ((p[0] - q.a[0]) * ex + (p[1] - q.a[1]) * ey) / (ex * ex + ey * ey || 1))),
            d = Math.hypot(q.a[0] + ex * t - p[0], q.a[1] + ey * t - p[1]),
            h = q.az + (q.bz - q.az) * t - z;
          if (d < best && h > lo && h < hi && ok(q.id)) {
            best = d;
            line = q.id;
            aside = q.c;
          }
        }
    return { d: best, line, aside };
  };
  {
    // The overhead line: no mast where a train passes, every arm over a track that has a wire, and hardly any main track without a hold for long.
    let masts = 0,
      arms = 0,
      long = 0,
      main = 0;
    const block: string[] = [],
      stray: string[] = [],
      bare: string[] = [];
    for (const f of readdirSync(`${dir}stations`)) {
      const z = unpack(JSON.parse(readFileSync(`${dir}stations/${f}`, 'utf8'))),
        n = name.get(z.code);
      for (const [dx, dy, turn, dm, , legs, , posts, hold] of z.over as number[][] & any[]) {
        const at = [z.base[0] + dx / 1e7, z.base[1] + dy / 1e7],
          g = (turn * Math.PI) / 18000,
          up = dm / 10,
          put = (y: number) =>
            flat([
              at[0] + (y * Math.cos(g)) / (111320 * Math.cos((at[1] * Math.PI) / 180)),
              at[1] + (y * Math.sin(g)) / 110800,
            ]);
        for (let i = 0; i < legs.length; i += 6) {
          masts++;
          const q = nearest(put(legs[i] / 100), up, -4, 8.2, (id) => edges.get(id).t !== 't');
          if (q.d < 2.45) block.push(`${n} 線${q.line} ${q.d.toFixed(2)}`);
        }
        for (let i = 0; i < hold.length; i += 4) {
          arms++;
          const q = nearest(put(hold[i] / 100), up, -2, 2, (id) => !!edges.get(id).n);
          if (Math.abs(q.d - q.aside) > 0.25) stray.push(`${n} ${q.d.toFixed(2)}`);
          if (hold[i + 2] >= 0 ? !legs.length || hold[i + 2] * 6 >= legs.length : -1 - hold[i + 2] >= posts.length)
            stray.push(`${n} 懸臂沒有依靠`);
        }
      }
    }
    for (const [, e] of edges)
      if (e.n && e.c === 'm' && e.t !== 't') {
        const p = e.p.map(flat);
        let l = 0;
        for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        main += l;
        const h = [0, ...e.k.filter((_: number, i: number) => i % 2 === 0).map((v: number) => v / 10), l];
        for (let i = 1; i < h.length; i++)
          if (h[i] - h[i - 1] > 80) {
            long += h[i] - h[i - 1];
            bare.push(`${e.at} ${Math.round(h[i] - h[i - 1])} m`);
          }
      }
    console.log(
      `overhead line: ${masts} masts, ${arms} arms over ${Math.round(main / 1000)} km of main track; masts too close to a track: ${block.length}${block.length ? ` ${block.slice(0, 12).join('；')}` : ''}; arms off their track: ${stray.length}${stray.length ? ` ${stray.slice(0, 12).join('；')}` : ''}; spans over 80 m: ${bare.join('、') || 'none'}`,
    );
    if (block.length || stray.length > arms * 0.001 || long > main * 0.005 || masts < 10000) process.exitCode = 1;
  }
  const hits = new Map<string, number>();
  for (const w of walls) {
    const cx = Math.floor(w.p[0] / CELL),
      cy = Math.floor(w.p[1] / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of cells.get(`${cx + i},${cy + j}`) ?? []) {
          const ex = q.b[0] - q.a[0],
            ey = q.b[1] - q.a[1],
            t = Math.max(0, Math.min(1, ((w.p[0] - q.a[0]) * ex + (w.p[1] - q.a[1]) * ey) / (ex * ex + ey * ey || 1))),
            d = Math.hypot(q.a[0] + ex * t - w.p[0], q.a[1] + ey * t - w.p[1]),
            z = q.az + (q.bz - q.az) * t;
          if (d < NEED && Math.abs(z - w.z) < 4.5) {
            const key = `${w.at} 近線${q.id}`;
            hits.set(key, Math.min(hits.get(key) ?? 9, d));
          }
        }
  }
  const bad = [...hits].sort((a, b) => a[1] - b[1]);
  console.log(
    `spaces below the ground: ${spaces}, wall points ${walls.length}; too close to a track: ${bad.length}${
      bad.length
        ? ` ${bad
            .slice(0, 25)
            .map(([k, d]) => `${k} ${d.toFixed(2)}`)
            .join('；')}`
        : ''
    }`,
  );
  if (bad.length) process.exitCode = 1;
}
