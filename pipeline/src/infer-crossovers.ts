// Finds stations where the official timetable has two trains side by side but the mapped tracks offer only one way through,
// and adds the shortest crossovers that would make it possible. Results are marked as inferred everywhere they appear.
import './uncalibrated.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import * as G from './track-graph.ts';
import { loadDays } from './archive.ts';
import { net, trainsOf, yards } from './plan.ts';
import { candidates } from '../../shared/model/yard.ts';
import type { V } from './track-graph.ts';

const nm = (c: string) => net.stations.get(c)!.n,
  root = new URL('../../', import.meta.url).pathname;
// --- evidence: official stops during which another train must get past in the same direction, or two official stops that overlap
interface Need {
  c: string;
  a: string;
  b: string;
  n: number;
  why: string;
  /** The train has to wait at a platform beside the main lines. */ aside: boolean;
  stuck: boolean;
}
const needs = new Map<string, Need>();
const cheapest = (c: string, a: string, b: string) =>
  candidates(yards[c], a, b, false).reduce<{ k: number; c: number } | null>((p, q) => (!p || q.c < p.c ? q : p), null)
    ?.k ?? -1;
/** A platform track other than the main lines of both directions, where a train can be overtaken without either being in the way. */
const canWait = (c: string, a: string, b: string) => {
  const own = cheapest(c, a, b),
    other = cheapest(c, b, a);
  return candidates(yards[c], a, b, true).some((o) => o.k !== own && o.k !== other && yards[c].t[o.k].length > 1);
};
const roomy = (c: string, a: string, b: string) => {
  const own = cheapest(c, a, b),
    other = cheapest(c, b, a);
  return own >= 0 && other >= 0 && own !== other && yards[c].t.some((t, k) => k !== own && k !== other && t.length > 1);
};
const lists = new Map(loadDays().map((d) => [d.versions.at(-1)!.trains.join(), d.versions.at(-1)!]));
for (const v of lists.values()) {
  const at = new Map<
    string,
    { no: string; a: string; b: string; x: number; y: number; pass: boolean; ox: number; oy: number }[]
  >();
  for (const t of trainsOf(v))
    for (let i = 1; i < t.calls.length - 1; i++) {
      const c = t.calls[i];
      let p = i - 1,
        n = i + 1;
      while (t.calls[p].pass) p--;
      while (t.calls[n].pass) n++;
      (at.get(c.c) ?? at.set(c.c, []).get(c.c)!).push({
        no: t.no,
        a: t.calls[i - 1].c,
        b: t.calls[i + 1].c,
        x: c.arr,
        y: c.dep,
        pass: c.pass,
        ox: t.calls[p].dep,
        oy: t.calls[n].arr,
      });
    }
  for (const [c, l] of at)
    for (const s of l)
      if (!s.pass && s.y - s.x >= 150)
        for (const f of l)
          if (f !== s && f.b === s.b && f.a === s.a && f.x > s.x && f.y < s.y) {
            const stuck = candidates(yards[c], s.a, s.b, true).length <= 1,
              aside = roomy(c, s.a, s.b) && !canWait(c, s.a, s.b);
            if (!stuck && !aside) continue;
            const key = `${c}|${s.a}|${s.b}`,
              g = needs.get(key) ?? {
                c,
                a: s.a,
                b: s.b,
                n: 0,
                aside,
                stuck,
                why: `${s.no} 停 ${Math.round((s.y - s.x) / 60)} 分，${f.no} 同向超越`,
              };
            g.n++;
            needs.set(key, g);
          }
}
console.log(
  'needs:',
  [...needs.values()]
    .sort((a, b) => b.n - a.n)
    .map((x) => `${nm(x.a)}→${nm(x.c)}→${nm(x.b)} ${x.n}`)
    .join('；') || 'none',
);

// --- geometry
const pred: number[][] = G.edges.flatMap(() => [[], []] as number[][]);
G.next.forEach((to, s) => {
  for (const t of to) pred[t].push(s);
});
const reach = (from: number, table: number[][], limit: number) => {
  const d = new Map([[from, 0]]),
    q = [from];
  for (let i = 0; i < q.length; i++)
    for (const t of table[q[i]]) {
      const was = d.get(q[i])!,
        v = was + G.edges[t >> 1].len;
      if (was < limit && v < (d.get(t) ?? Infinity)) {
        d.set(t, v);
        q.push(t);
      }
    }
  return d;
};
const posOn = (s: number, x: number) => {
  const e = G.edges[s >> 1],
    r = G.pointAt(e, s & 1 ? e.len - x : x);
  return { p: r.p, d: (s & 1 ? [-r.d[0], -r.d[1]] : r.d) as V };
};
const ll = (p: V): V => G.unproj(p).map((v) => Math.round(v * 1e7) / 1e7) as V;
interface Tab {
  [k: string]: [number, number[], number, number, number, number];
}
const found: G.Inferred[] = [];
const queue = [...needs.values()];
for (const need of queue) {
  const z = JSON.parse(readFileSync(`${root}data/rail/stations/${need.c}.json`, 'utf8')) as {
    tracks: { id: number; e: number; x: number; c: string; plats: unknown[] }[];
    in: Record<string, Tab>;
    out: Record<string, Tab>;
  };
  const own = cheapest(need.c, need.a, need.b),
    main = need.aside ? { k: own } : candidates(yards[need.c], need.a, need.b, true)[0];
  if (!main) {
    console.log(`  ${nm(need.c)} 沒有直通股道`);
    continue;
  }
  const inn = z.in[need.a][main.k],
    outr = z.out[need.b][main.k],
    dir = inn[0],
    M = z.tracks.find((t) => t.id === main.k)!,
    u = G.pointAt(G.edges[M.e], M.x).d,
    way: V = dir ? [-u[0], -u[1]] : u;
  // lines of the through route with distance to the stop point
  const walk = (r: Tab[string], into: boolean) => {
    const out: { s: number; x: number; far: number }[] = [];
    let d = 0;
    const st = into ? [...r[1]].reverse() : r[1];
    st.forEach((s, i) => {
      const e = G.edges[s >> 1],
        lo = into ? 0 : i === 0 ? G.progress(s, r[2]) : 0,
        hi = into ? (i === 0 ? G.progress(s, r[3]) : e.len) : e.len;
      for (let k = 0; k <= hi - lo; k += 8) out.push({ s, x: into ? hi - k : lo + k, far: d + k });
      d += hi - lo;
    });
    return out.filter((q) => q.far > 130 && q.far < 1700);
  };
  const other = cheapest(need.c, need.b, need.a),
    opposite = new Set(
      Object.values(yards[need.c].in[need.b] ?? {}).length === 1
        ? Object.keys(yards[need.c].in[need.b]).map(Number)
        : [],
    );
  let best: { score: number; add: G.Inferred[]; track: number } | null = null;
  for (const T of z.tracks) {
    if (T.id === main.k || (!'ms'.includes(T.c) && !T.plats.length)) continue;
    if (need.aside && (T.id === other || !T.plats.length)) continue;
    const d = G.pointAt(G.edges[T.e], T.x).d,
      st = T.e * 2 + (d[0] * way[0] + d[1] * way[1] >= 0 ? 0 : 1),
      has = { in: z.in[need.a][T.id]?.[0] === (st & 1), out: z.out[need.b][T.id]?.[0] === (st & 1) };
    const add: G.Inferred[] = [];
    let score = (T.plats.length ? 0 : 400) + (opposite.has(T.id) ? 800 : 0) + Math.abs(T.id - main.k) * 20,
      ok = true;
    for (const side of ['in', 'out'] as const)
      if (!has[side]) {
        const set = reach(st, side === 'in' ? pred : G.next, 2200);
        let hit: { far: number; from: V; to: V } | null = null;
        for (const q of walk(side === 'in' ? inn : outr, side === 'in')) {
          const { p, d: h } = posOn(q.s, q.x),
            near = G.crossSection(p, h, 12).filter(
              (c) => c.e !== q.s >> 1 && Math.abs(c.y) > 2.8 && set.has(c.e * 2 + (c.along ? 0 : 1)),
            );
          for (const c of near) {
            // running direction: main → siding line on the way in, siding line → main on the way out
            const L = Math.max(34, Math.abs(c.y) * 9),
              o: V = [p[0] + h[0] * (side === 'in' ? L : -L), p[1] + h[1] * (side === 'in' ? L : -L)],
              far = G.crossSection(o, h, 14).filter(
                (k) =>
                  Math.sign(k.y) === Math.sign(c.y) &&
                  Math.abs(k.y - c.y) < 2.5 &&
                  set.has(k.e * 2 + (k.along ? 0 : 1)),
              )[0];
            if (!far || q.far - (side === 'in' ? L : L) < 110) continue;
            const other = G.pointAt(G.edges[far.e], far.s).p,
              e = G.edges[q.s >> 1],
              clear = (id: number, s: number) => s > 4 && s < G.edges[id].len - 4;
            if (!clear(e.id, q.s & 1 ? e.len - q.x : q.x) || !clear(far.e, far.s)) continue;
            hit =
              side === 'in' ? { far: q.far, from: ll(p), to: ll(other) } : { far: q.far, from: ll(other), to: ll(p) };
            break;
          }
          if (hit) break;
        }
        if (!hit) {
          if (process.env.WHY === need.c) console.log('   股', T.id, side, '沒有可用位置');
          ok = false;
          break;
        }
        score += 60 + hit.far * 0.1;
        add.push({ station: need.c, from: hit.from, to: hit.to, why: `${nm(need.a)}→${nm(need.b)}：${need.why}` });
      }
    if (ok && add.length && (!best || score < best.score)) best = { score, add, track: T.id };
  }
  console.log(
    `  ${nm(need.a)}→${nm(need.c)}→${nm(need.b)}:`,
    best ? `股${best.track} 加 ${best.add.length} 處` : '找不到可行的渡線',
  );
  if (best) found.push(...best.add);
  else if (need.aside && need.stuck) queue.push({ ...need, aside: false }); // the siding is not mapped far enough: the other main line has to do
}
// --- termini where arriving and departing trains use different tracks: without a crossover outside the platforms no train could ever leave
const ends = new Map<string, number>();
for (const t of trainsOf([...lists.values()][0])) {
  const c = t.calls.at(-1)!.c;
  ends.set(c, (ends.get(c) ?? 0) + 1);
}
for (const [c, y] of Object.entries(yards)) {
  const nb = Object.keys(y.in);
  if (nb.length !== 1 || Object.keys(y.out).length !== 1 || (ends.get(c) ?? 0) < 5) continue;
  const z = JSON.parse(readFileSync(`${root}data/rail/stations/${c}.json`, 'utf8')) as {
      in: Record<string, Tab>;
      out: Record<string, Tab>;
    },
    I = z.in[nb[0]],
    O = z.out[nb[0]];
  if (Object.keys(I).some((k) => O[k])) continue;
  const main = (t: Tab) => Object.entries(t).sort((p, q) => p[1][4] - q[1][4])[0],
    [ki, inn] = main(I),
    [ko, outr] = main(O),
    outEdges = new Set(outr[1].map((s) => s >> 1)),
    st = [...inn[1]].reverse();
  let d = 0,
    hit: G.Inferred | null = null;
  for (const [i, s] of st.entries()) {
    const e = G.edges[s >> 1],
      hi = i === 0 ? G.progress(s, inn[3]) : e.len;
    for (let k = 0; k <= hi && !hit; k += 8) {
      const far = d + k;
      if (far < 190) continue;
      const { p, d: h } = posOn(s, hi - k),
        side = G.crossSection(p, h, 14).find((x) => outEdges.has(x.e));
      if (!side) continue;
      const L = Math.max(34, Math.abs(side.y) * 9),
        to = G.crossSection([p[0] - h[0] * L, p[1] - h[1] * L], h, 16).find(
          (x) => outEdges.has(x.e) && Math.sign(x.y) === Math.sign(side.y),
        );
      if (!to) continue;
      hit = {
        station: c,
        from: ll(p),
        to: ll(G.pointAt(G.edges[to.e], to.s).p),
        why: `到站都進股道${+ki + 1}一側，出發都從股道${+ko + 1}一側，沒有渡線就無法折返`,
      };
    }
    d += hi;
    if (hit) break;
  }
  console.log(`  ${nm(c)} 折返：`, hit ? '加 1 處' : '找不到可行的渡線');
  if (hit) found.push(hit);
}
const seen = new Set(G.inferred.map((x) => x.from.join())),
  fresh = found.filter((x) => !seen.has(x.from.join()));
if (process.argv.includes('--dry')) {
  console.log(fresh);
  process.exit();
}
writeFileSync(`${root}data/inferred-crossovers.json`, `${JSON.stringify([...G.inferred, ...fresh], null, 1)}\n`);
console.log(`inferred crossovers: ${G.inferred.length} kept, ${fresh.length} new`);
if (fresh.length) spawnSync(process.execPath, [`${root}pipeline/src/build-network.ts`], { stdio: 'inherit' });
