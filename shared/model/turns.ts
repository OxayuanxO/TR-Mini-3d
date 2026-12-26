// Which train a set of cars runs next after it has come to the end of its way. The depots' published duties say so for most trains; for the rest it is worked out
// from what those duties show: sets go back soon, mostly the way they came, and no two trains leave with the same cars. Of the turns the duties give away, the
// estimate finds about seven in ten when it is not told.
import type { Net, Train } from './engine.ts';

export interface Turns {
  /** Position of the next train of each train's cars, -1 = none known. */ next: Int32Array;
  /** 1 = by the duties. */ sure: Uint8Array;
}
const MIN = 8,
  LONG = 40,
  NONE = 3; // minutes; fitted to 443 turns a day of the duties in force since December 2026
/** Trains that can follow each other with the same cars. */
const family = (net: Net) => {
  const branch = net.data.lines
    .filter((l) => !/幹線|南迴|成追|蘇澳/.test(l.name))
    .map((l) => [/平溪|深澳/.test(l.name) ? '瑞芳' : l.name, new Set(l.stops.slice(1).map(([c]) => c))] as const);
  return (t: Train) =>
    /^113/.test(t.cls)
      ? `local${branch.find(([, on]) => t.calls.some((c) => !c.pass && on.has(c.c)))?.[0] ?? ''}`
      : /^110[GHKM]/.test(t.cls)
        ? 'emu3000'
        : /^110[17]$/.test(t.cls)
          ? t.cls
          : /^110/.test(t.cls)
            ? 'push-pull'
            : t.cls;
};

export function turns(net: Net, trains: Train[], duties?: Map<string, string>): Turns {
  const next = new Int32Array(trains.length).fill(-1),
    sure = new Uint8Array(trains.length),
    taken = new Set<number>(),
    by = new Map(trains.map((t, i) => [t.no, i])),
    gap = (a: Train, d: Train) => (d.calls[0].dep - a.calls.at(-1)!.arr) / 60;
  for (const [a, b] of duties ?? []) {
    const i = by.get(a),
      j = by.get(b);
    if (
      i === undefined ||
      j === undefined ||
      taken.has(j) ||
      trains[i].calls.at(-1)!.c !== trains[j].calls[0].c ||
      gap(trains[i], trains[j]) < 3
    )
      continue;
    next[i] = j;
    sure[i] = 1;
    taken.add(j);
  }
  const kin = family(net),
    at = new Map<string, { a: number[]; d: number[] }>(),
    put = (k: string, w: 'a' | 'd', i: number) => (at.get(k) ?? at.set(k, { a: [], d: [] }).get(k)!)[w].push(i);
  trains.forEach((t, i) => {
    const f = kin(t);
    if (next[i] < 0) put(`${t.calls.at(-1)!.c}/${f}`, 'a', i);
    if (!taken.has(i)) put(`${t.calls[0].c}/${f}`, 'd', i);
  });
  const on = trains.map((t) => new Set(t.calls.map((c) => c.c)));
  const cost = (i: number, j: number) => {
    const a = trains[i],
      d = trains[j],
      g = gap(a, d);
    if (g < MIN) return 99;
    let n = 0;
    for (const c of on[i]) if (on[j].has(c)) n++;
    return (
      Math.max(0, 12 - g) * 0.12 +
      Math.max(0, g - 12) / LONG -
      (d.calls.at(-1)!.c === a.calls[0].c ? 0.2 : 0) -
      (n / Math.min(on[i].size, on[j].size) > 0.5 ? 1 : 0) -
      (a.no[0] === d.no[0] && a.no.length === d.no.length ? 0.3 : 0)
    );
  };
  for (const { a, d } of at.values())
    if (a.length && d.length)
      pair(a.map((i) => [...d.map((j) => cost(i, j)), ...a.map(() => NONE)])).forEach((j, i) => {
        if (j < d.length) next[a[i]] = d[j];
      });
  return { next, sure };
}
/** The cheapest way to give every row a column of its own (Hungarian method). */
function pair(c: number[][]): number[] {
  const n = c.length,
    m = c[0].length,
    u = new Array<number>(n + 1).fill(0),
    v = new Array<number>(m + 1).fill(0),
    p = new Array<number>(m + 1).fill(0),
    way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const low = new Array<number>(m + 1).fill(Infinity),
      used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let d = Infinity,
        j1 = 0;
      for (let j = 1; j <= m; j++)
        if (!used[j]) {
          const x = c[i0 - 1][j - 1] - u[i0] - v[j];
          if (x < low[j]) {
            low[j] = x;
            way[j] = j0;
          }
          if (low[j] < d) {
            d = low[j];
            j1 = j;
          }
        }
      for (let j = 0; j <= m; j++)
        if (used[j]) {
          u[p[j]] += d;
          v[j] -= d;
        } else low[j] -= d;
      j0 = j1;
    } while (p[j0]);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const out = new Array<number>(n).fill(m);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}
interface Listed {
  periods: { from: string; duties: { runs: string }[] }[];
}
/** "This number, then that one" from the duty tables in force on a day. */
export const listed = (tables: (Listed | null | undefined)[], date: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const t of tables)
    for (const d of t?.periods.findLast((p) => p.from <= date)?.duties ?? [])
      for (const day of d.runs.split('=')) {
        const l = day.split('-').filter((x) => x !== '0');
        l.slice(1).forEach((b, i) => out.set(l[i], b));
      }
  return out;
};
