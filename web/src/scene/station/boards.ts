// What the station name boards say: this station, the one before and the one after, and which way the trains on that track run.
// Main lines follow TRA's 《車站導引標示手冊》 as first put up at the underground 臺南 station in 2026: green for 南下, blue for 北上. Branch lines keep the
// older board with kilometres. Which way a track is used comes from the tracks trains can take through the station, so it is worked out, not official.
import type { StationFile } from '../zone.ts';

export interface Lines {
  lines: { name: string; stops: [string, number][] }[];
}
/** A board seen along one track. `dir` is the way the trains run (0 = with the direction of the track in the routes, 1 = against). */
export interface Say {
  dir: 0 | 1;
  prev: string | null;
  next: string | null;
  south: boolean;
}
const MAIN = new Set(['西部幹線', '西部幹線 (海線)', '東部幹線', '南迴線', '蘇澳新-蘇澳']);
/** Lines are listed the way trains leave Keelung and go round the island by the west: that way counts as south on every line. */
export class Ways {
  private step = new Map<string, { south: boolean; km: number; ring: boolean }>();
  /** Stations on the main lines. */ main = new Set<string>();
  constructor(n: Lines) {
    for (const l of n.lines)
      l.stops.forEach(([c, km], i) => {
        if (MAIN.has(l.name)) this.main.add(c);
        if (!i) return;
        const [p, k0] = l.stops[i - 1],
          d = Math.round((km - k0) * 10) / 10,
          ring = l.name.startsWith('西部') || l.name === '南迴線';
        this.step.set(`${p}>${c}`, { south: true, km: d, ring });
        this.step.set(`${c}>${p}`, { south: false, km: d, ring });
      });
  }
  south(a: string, b: string) {
    return this.step.get(`${a}>${b}`)?.south ?? null;
  }
  km(a: string, b: string) {
    return this.step.get(`${a}>${b}`)?.km ?? null;
  }
  /** Is a train that goes from `a` by way of `c` to `b` southbound? Where the two halves differ (八堵, 臺東) the western line decides, as 順行 and 逆行 do. */
  bound(a: string | null, c: string, b: string | null): boolean {
    const p = a ? this.step.get(`${a}>${c}`) : undefined,
      q = b ? this.step.get(`${c}>${b}`) : undefined;
    if (!p || !q || p.south === q.south) return (q ?? p)?.south ?? true;
    return p.ring ? p.south : q.south;
  }
}
/** The ways trains use a track, the usual one first; two when it is used in both. */
export function says(f: StationFile, track: number, w: Ways): Say[] {
  const best = ([0, 1] as const).map((dir) => {
    const pick = (rows: StationFile['in']) =>
        Object.entries(rows)
          .filter(([nb, r]) => r[track]?.[0] === dir && w.south(f.code, nb.replace('~', '')) !== null)
          .map(([nb, r]) => ({ nb: nb.replace('~', ''), cost: r[track][4] - r[track][5] }))
          .sort((a, b) => a.cost - b.cost),
      from = pick(f.in),
      to = pick(f.out);
    let got: { p: string | null; q: string | null; cost: number } | null = null;
    for (const p of from)
      for (const q of to)
        if (p.nb !== q.nb && (!got || p.cost + q.cost < got.cost)) got = { p: p.nb, q: q.nb, cost: p.cost + q.cost };
    if (!got && (from.length || to.length))
      got = to.length ? { p: null, q: to[0].nb, cost: to[0].cost } : { p: from[0].nb, q: null, cost: from[0].cost };
    return (
      got && { say: { dir, prev: got.p, next: got.q, south: w.bound(got.p, f.code, got.q) } as Say, cost: got.cost }
    );
  });
  const [a, b] = best;
  if (!a || !b) return [a, b].filter((x) => x !== null).map((x) => x.say);
  if (Math.abs(a.cost - b.cost) < BOTH) return [a.say, b.say];
  return [a.cost < b.cost ? a.say : b.say];
}
/** How much dearer the wrong way of a double-track line is than the right one in the routes: less than this and the track serves both. */
const BOTH = 60;
