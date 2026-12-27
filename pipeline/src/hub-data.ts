// The little the service behind /api has to know of the railway: where the stations are, and when no train is under way.
import type { DayVersion } from './archive.ts';
import { net, trainOf } from './plan.ts';
import type { Places } from '../../worker/mode.ts';

const LEAST = 10; // minutes: shorter gaps are not worth a pause
export function hubData(days: { date: string; versions: DayVersion[] }[]): Places {
  const at = Object.fromEntries(
      net.data.stations.map((s) => [s.c, [+s.p[0].toFixed(4), +s.p[1].toFixed(4)] as [number, number]]),
    ),
    runs = new Map(
      days.map((d) => [
        d.date,
        d.versions.at(-1)!.trains.flatMap((id) => {
          const t = trainOf(id);
          return t ? [[t.start / 60, t.end / 60] as const] : [];
        }),
      ]),
    ),
    quiet: Places['quiet'] = {};
  for (const [date, own] of runs) {
    const before = new Date(Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`) - 864e5)
        .toISOString()
        .slice(0, 10)
        .replaceAll('-', ''),
      busy = new Uint8Array(1440);
    for (const [a, b] of [...own, ...(runs.get(before) ?? []).map(([a, b]) => [a - 1440, b - 1440])])
      busy.fill(1, Math.max(0, Math.floor(a)), Math.max(0, Math.min(1440, Math.ceil(b))));
    const gaps: [number, number][] = [];
    for (let m = 0; m < 1440; m++)
      if (!busy[m]) {
        if (gaps.at(-1)?.[1] === m) gaps.at(-1)![1]++;
        else gaps.push([m, m + 1]);
      }
    const long = gaps.filter(([a, b]) => b - a >= LEAST);
    if (long.length) quiet[date] = long;
  }
  return { at, quiet };
}
