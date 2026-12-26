// How long the trains are that stop at each platform track, over every archived timetable, so that the network build can lengthen
// platforms that OpenStreetMap draws shorter than the trains that use them. Writes data/platform-need.json:
// station code → track → metres of the longest set seen standing there. Run it after a network build, then build again.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadDays } from './archive.ts';
import { net, savePlans, settleAll, solve, stock } from './plan.ts';
import { Rolling } from '../../web/src/core/rolling.ts';
import { STOCK } from '../../web/src/scene/cars/stock.ts';

const root = new URL('../../', import.meta.url).pathname,
  read = (p: string) => JSON.parse(readFileSync(root + p, 'utf8'));
const json = stock(),
  raw = read('data/rail/network.json');
const rolling = new Rolling(
  { net: { data: raw, stations: new Map(raw.stations.map((s: { c: string }) => [s.c, s])) } } as never,
  json,
);
const lengths: Record<string, number> = Object.fromEntries(
  Object.entries<{ cars: string[] }>(json.sets).map(([id, s]) => [
    id,
    s.cars.reduce((n, c) => n + STOCK[c.replace('!', '')].len, 0),
  ]),
);
const need: Record<string, Record<number, number>> = {};
let days = 0,
  stops = 0;
const all = loadDays();
await settleAll(all);
for (const day of all) {
  const v = day.versions.at(-1);
  if (!v) continue;
  days++;
  const { trains, got } = solve(v, day.date);
  trains.forEach((t, ti) => {
    const L = lengths[rolling.of({ date: day.date, train: t } as never).id] ?? 0;
    t.calls.forEach((c, i) => {
      const k = got[ti].k[i];
      if (c.pass || k < 0) return;
      stops++;
      const at = (need[c.c] ??= {});
      at[k] = Math.max(at[k] ?? 0, Math.round(L));
    });
  });
}
writeFileSync(
  `${root}data/platform-need.json`,
  JSON.stringify(
    Object.fromEntries(
      Object.keys(need)
        .sort()
        .map((c) => [c, need[c]]),
    ),
  ) + '\n',
);
console.log(
  `platform need: ${days} days, ${stops} stops, ${Object.keys(need).length} stations; ${net.stations.size} in the network`,
);
savePlans(); // the solved passing times serve the data build as well
