// Independent checks on data/rail: routes must be continuous, never turn sharply, and start/end where the station file says.
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../../data/rail/', import.meta.url).pathname;
const net = JSON.parse(readFileSync(`${dir}network.json`, 'utf8')), name = new Map<string, string>(net.stations.map((s: any) => [s.c, s.n]));
type P = [number, number, number];
const m = (a: P, b: P) => [(b[0] - a[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (b[1] - a[1]) * 110800];
let routes = 0, gaps = 0, sharp = 0, steep = 0, wrongWay = 0; const worst: string[] = [], noPlat: string[] = [], throughBad: string[] = [];
for (const f of readdirSync(`${dir}stations`)) {
  const z = JSON.parse(readFileSync(`${dir}stations/${f}`, 'utf8')), nm = name.get(z.code)!;
  const pts = (r: any): P[] => r[1].flatMap((s: number) => { const p = z.edges[s >> 1].p as P[]; return s & 1 ? [...p].reverse() : p; });
  for (const way of ['in', 'out']) for (const [nb, tab] of Object.entries<any>(z[way])) {
    const reach = z.tracks.filter((t: any) => t.plats.length && tab[t.id]);
    if (!reach.length && z.tracks.some((t: any) => t.plats.length)) noPlat.push(`${nm}${way}${name.get(nb)}`);
    for (const [k, r] of Object.entries<any>(tab)) {
      routes++;
      const t = z.tracks.find((x: any) => x.id === +k), end = way === 'in' ? r[1].at(-1) : r[1][0];
      if (end >> 1 !== t.e || (end & 1) !== r[0]) wrongWay++;
      const p = pts(r);
      // Heading change measured over ~10 m so that map jitter between close points is not mistaken for a reversal.
      let run: P[] = [p[0]]; for (const q of p) if (Math.hypot(...m(run.at(-1)!, q)) > 10) run.push(q);
      for (let i = 1; i < p.length; i++) { const d = Math.hypot(...m(p[i - 1], p[i])); if (d > 0.5 && Math.abs(p[i][2] - p[i - 1][2]) / d > 0.06) steep++; }
      let bad = 0;
      for (let i = 2; i < run.length; i++) { const a = m(run[i - 2], run[i - 1]), b = m(run[i - 1], run[i]), c = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b)); bad = Math.max(bad, Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI); }
      if (bad > 40) { sharp++; worst.push(`${nm} ${way} ${name.get(nb)} 股${k} ${bad.toFixed(0)}°`); }
      const ends = r[1].map((s: number) => { const q = z.edges[s >> 1].p; return s & 1 ? [q.at(-1), q[0]] : [q[0], q.at(-1)]; });
      for (let i = 1; i < ends.length; i++) if (Math.hypot(...m(ends[i - 1][1], ends[i][0])) > 0.5) gaps++;
    }
  }
  // Every pair of neighbours needs a platform track usable straight through.
  const nbs = Object.keys(z.in);
  if (nbs.length === 2 && z.tracks.some((t: any) => t.plats.length)) for (const [a, b] of [nbs, [...nbs].reverse()]) if (!z.tracks.some((t: any) => t.plats.length && z.in[a][t.id] && z.out[b]?.[t.id] && z.in[a][t.id][0] === z.out[b][t.id][0])) throughBad.push(`${nm} ${name.get(a)}→${name.get(b)}`);
}
console.log({ routes, gaps, sharp, steep, wrongWay });
console.log('sharp:', worst.slice(0, 12).join('；') || 'none'); console.log('no platform:', noPlat.join('、') || 'none'); console.log('no through platform track:', throughBad.join('、') || 'none');
if (gaps || sharp || wrongWay || noPlat.length || throughBad.length) process.exitCode = 1;
