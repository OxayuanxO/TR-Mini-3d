// Finds the track each line of a published platform table speaks of. The order of the platforms across the station, the numbers the map knows and the way the
// trains of the timetable go through leave one fitting answer nearly everywhere; where they do not, the table is left alone.
import { Net, makeTrain, type Network, type Pattern } from '../../shared/model/engine.ts';
import { candidates, type Use, type Yard } from '../../shared/model/yard.ts';
/** Platform, where its trains go, and what else is said: w = trains wait there, p = they run through too, e = they end, s = they start, l = locals only, x = expresses only. */
export type Table = [string, string[], string][];
export type Tables = Record<string, { page: string; tables: Table[] }>;
export interface Fit {
  /** Exact platform names of each track. */ names: Map<number, string[]>;
  use: Use[];
  /** Share of the trains the table explains. */ share: number;
  /** The map numbers the platforms the other way. */ against: boolean;
}
interface Group {
  from: string | null;
  to: string | null;
  on: Set<string>;
  local: boolean;
  w: number;
  opts: { k: number; c: number }[];
}

/** Every track a train can call at on its way from one neighbour to another, over either line where a section has two. */
const ways = (y: Yard, from: string | null, to: string | null) => {
  const best = new Map<number, number>();
  for (const a of from ? [from, `${from}~`] : [null])
    for (const b of to ? [to, `${to}~`] : [null])
      if ((!a || y.in[a]) && (!b || y.out[b]))
        for (const o of candidates(y, a, b, true)) best.set(o.k, Math.min(best.get(o.k) ?? Infinity, o.c));
  return [...best].map(([k, c]) => ({ k, c }));
};
const PLACED = 0.04; // worth of every platform of the table that finds a track
const num = (l: string) => +l.replace(/\D/g, ''),
  place = (l: string) => num(l) * 10 + (l.endsWith('B') ? 1 : 0);
export function fitUse(
  raw: Network,
  yards: Record<string, Yard>,
  patterns: Pattern[],
  tables: Tables,
): Map<string, Fit> {
  const net = new Net(raw),
    groups = new Map<string, Map<string, Group>>(),
    next = new Map<string, [string, number][]>(),
    out = new Map<string, Fit>();
  for (const s of raw.sections)
    for (const [a, b] of [
      [s.a, s.b],
      [s.b, s.a],
    ])
      (next.get(a) ?? next.set(a, []).get(a)!).push([b, s.m]);
  patterns.forEach((p, id) => {
    const t = makeTrain(net, id, p);
    if (t)
      t.calls.forEach((c, i) => {
        if (c.pass || !tables[c.c]) return;
        const from = i ? t.calls[i - 1].c : null,
          to = t.calls[i + 1]?.c ?? null,
          last = to ? t.calls.at(-1)!.c : '',
          local = t.cls.startsWith('113'),
          key = `${from}|${to}|${last}|${local}`,
          m = groups.get(c.c) ?? groups.set(c.c, new Map()).get(c.c)!;
        let g = m.get(key);
        if (!g)
          m.set(
            key,
            (g = {
              from,
              to,
              on: new Set(t.calls.slice(i + 1).map((x) => x.c)),
              local,
              w: 0,
              opts: ways(yards[c.c], from, to),
            }),
          );
        g.w++;
      });
  });
  /** The neighbour a train leaves for to reach each other station by the shortest way. */
  const hops = (c: string) => {
    const best = new Map<string, [number, string]>([[c, [0, '']]]),
      open = new Set([c]);
    while (open.size) {
      const x = [...open].reduce((p, q) => (best.get(q)![0] < best.get(p)![0] ? q : p));
      open.delete(x);
      const [d, h] = best.get(x)!;
      for (const [y, m] of next.get(x) ?? [])
        if (d + m < (best.get(y)?.[0] ?? Infinity)) {
          best.set(y, [d + m, h || y]);
          open.add(y);
        }
    }
    return best;
  };
  for (const [c, { tables: list }] of Object.entries(tables)) {
    const y = yards[c],
      gs = [...(groups.get(c)?.values() ?? [])],
      hop = hops(c),
      tracks =
        y?.t
          .map((t, k) => ({ k, refs: t.slice(1).flatMap((r) => r.split(/[、,／/]/)) }))
          .filter((t) => t.refs.length) ?? [];
    if (!gs.length || !tracks.length) continue;
    let best: Fit | null = null;
    for (const table of list) {
      const rows = table
          .map(([p, to, f]) => {
            const h = to.length ? (hop.get(to[0])?.[1] ?? '') : '';
            return { p, h, to: to.filter((x) => hop.get(x)?.[1] === h), f };
          })
          .filter((r) => r.h || r.f.includes('e')),
        names = [...new Set(rows.map((r) => r.p))].sort((a, b) => place(a) - place(b));
      if (!names.length || names.length > 10) continue;
      const wants = gs.map(
          (g) =>
            new Set(
              rows
                .filter((r) => (g.to === null ? r.f.includes('e') : r.h === g.to && r.to.some((x) => g.on.has(x))))
                .map((r) => r.p),
            ),
        ),
        total = gs.reduce((n, g, i) => n + (wants[i].size ? g.w : 0), 0);
      if (total < gs.reduce((n, g) => n + g.w, 0) * 0.4) continue;
      const solve = (free: boolean) => {
        const suits = (l: string, t: (typeof tracks)[number]) =>
          free ||
          t.refs.some((r) => !/^\d/.test(r) || (num(r) === num(l) && (/^\d+$/.test(r) || /^\d+$/.test(l) || r === l)));
        let top = { s: -1, m: new Map<string, number>() };
        const score = (m: Map<string, number>) => {
          let s = 0;
          gs.forEach((g, i) => {
            if (!wants[i].size) return;
            const ok = g.opts.filter((o) => [...wants[i]].some((l) => m.get(l) === o.k));
            if (ok.length)
              s += g.w * (Math.min(...ok.map((o) => o.c)) <= Math.min(...g.opts.map((o) => o.c)) + 700 ? 1 : 0.6);
          });
          return s / total;
        };
        for (const row of [tracks, [...tracks].reverse()]) {
          const m = new Map<string, number>(),
            go = (l: number, t: number) => {
              if (l === names.length) {
                const s = score(m) + m.size * PLACED;
                if (s > top.s) top = { s, m: new Map(m) };
                return;
              }
              for (let i = t; i < row.length; i++)
                if (suits(names[l], row[i])) {
                  m.set(names[l], row[i].k);
                  go(l + 1, i + (row[i].refs.length > 1 ? 0 : 1));
                  m.delete(names[l]);
                }
              go(l + 1, t);
            };
          go(0, 0);
        }
        return { ...top, s: top.s - top.m.size * PLACED };
      };
      let r = solve(false),
        against = false;
      if (r.s < 0.7 && names.length === tracks.length) {
        const f = solve(true);
        if (f.s >= 0.97 && f.m.size === names.length) {
          r = f;
          against = true;
        }
      } // the map and the table disagree about which platform is number 1
      if (
        r.s < (r.m.size === names.length ? 0.75 : 0.9) ||
        (best && (Number(best.against) - Number(against) || r.s - best.share) <= 0)
      )
        continue;
      const on = new Map<number, string[]>();
      for (const [l, k] of r.m) on.set(k, [...(on.get(k) ?? []), l]);
      const use = new Map<string, Use>();
      for (const x of rows) {
        const k = r.m.get(x.p);
        if (k === undefined || (x.f.includes('p') && !x.to.length)) continue;
        const key = `${k}|${x.h}|${x.f}`,
          u = use.get(key);
        if (u) u[2] = [...new Set([...u[2], ...x.to])];
        else use.set(key, [k, x.h, x.to, x.f]);
      }
      best = { names: on, use: [...use.values()], share: r.s, against };
    }
    if (best) out.set(c, best);
  }
  return out;
}
