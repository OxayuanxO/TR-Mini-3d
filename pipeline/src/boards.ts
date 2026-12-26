// Which way trains use every platform track, for the station name boards: counted over a week of timetables with the tracks this map gives them.
// An estimate, as those tracks are. Writes data/boards.json: station -> track -> [direction of the track (0 with it, 1 against), station before, station after], the usual way first.
import { writeFileSync } from 'node:fs';
import { loadDays } from './archive.ts';
import { settleAll, solve, yards } from './plan.ts';

type Row = [dir: 0 | 1, prev: string | null, next: string | null];
const days = loadDays().slice(-7),
  use = new Map<string, Map<string, { row: Row; n: number }>>();
await settleAll(days);
for (const d of days) {
  const { trains, got } = solve(d.versions.at(-1)!, d.date);
  trains.forEach((t, ti) =>
    t.calls.forEach((c, i) => {
      const k = got[ti].k[i],
        p = t.calls[i - 1],
        q = t.calls[i + 1];
      if (c.pass || k < 0 || yards[c.c].t[k].length < 2) return;
      const a = p && yards[c.c].in[p.c + (c.alt ? '~' : '')]?.[k],
        b = q && yards[c.c].out[q.c + (q.alt ? '~' : '')]?.[k],
        add = (row: Row) => {
          const u = use.get(`${c.c}/${k}`) ?? use.set(`${c.c}/${k}`, new Map()).get(`${c.c}/${k}`)!,
            id = row.join();
          (u.get(id) ?? u.set(id, { row, n: 0 }).get(id)!).n++;
        };
      if (a && b && a[0] === b[0]) add([a[0] as 0 | 1, p.c, q.c]);
      else {
        if (a) add([a[0] as 0 | 1, p.c, null]);
        if (b) add([b[0] as 0 | 1, null, q.c]);
      }
    }),
  );
}
const out: Record<string, Record<string, Row[]>> = {};
let two = 0,
  one = 0;
for (const [key, u] of [...use].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const [code, k] = key.split('/'),
    all = [...u.values()],
    ways = ([0, 1] as const)
      .map((dir) => {
        const mine = all.filter((x) => x.row[0] === dir),
          through = mine.filter((x) => x.row[1] && x.row[2]).sort((a, b) => b.n - a.n),
          n = mine.reduce((s, x) => s + x.n, 0);
        if (!n) return null;
        const starts = mine.filter((x) => x.row[2]).sort((a, b) => b.n - a.n)[0],
          sum = through.reduce((s, x) => s + x.n, 0); // trains that end here leave the way they came: only where nothing runs through do they decide
        return { n: sum || (starts?.n ?? 0) * 0.5, row: through[0]?.row ?? starts?.row ?? null };
      })
      .filter((x) => x !== null && x.row !== null && x.n > 0)
      .sort((a, b) => b!.n - a!.n) as { n: number; row: Row }[];
  if (!ways.length) continue;
  const total = ways.reduce((s, x) => s + x.n, 0),
    kept = ways.filter((x) => x.n / total >= 0.15);
  (out[code] ??= {})[k] = kept.map((x) => x.row);
  if (kept.length > 1) two++;
  else one++;
}
writeFileSync(
  new URL('../../data/boards.json', import.meta.url),
  JSON.stringify({
    note: 'Ways trains use the platform tracks, counted over the timetables of these days with the tracks this map assigns: an estimate.',
    days: days.map((d) => d.date),
    stations: out,
  }),
);
console.log(
  `boards for ${Object.keys(out).length} stations over ${days.length} days: ${one} tracks used one way, ${two} both ways`,
);
