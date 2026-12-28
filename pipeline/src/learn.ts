// Learns where trains are held from the days that really ran: data/holds.json. Every day counts once, by what is in data/ran or by what the
// site's own service took down. Costs no points; when anything fails the habits learned so far stay.
//   npm run learn          the days not counted yet
//   npm run learn -- fit   what the numbers of the rule in shared/model/hold.ts should be, by all days in data/ran
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { HISTORY } from '../../shared/config.ts';
import { dayNow } from '../../shared/tdx.ts';
import { Log, type Ran } from '../../shared/ran.ts';
import { loadDays } from './archive.ts';
import { covered } from './fetch-ran.ts';
import { count, fit, habits, moments, none, type Holds, type Moment } from './holds.ts';
import { net, solve, yards } from './plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  file = `${root}data/holds.json`,
  dir = `${root}data/ran/`,
  days = loadDays();
/** Every moment of a day; `as`: the day whose timetable it ran by, if its own is not kept. */
export function momentsOf(ran: Ran, as = ran.day): Moment[] {
  const d = days.find((x) => x.date === as);
  if (!d) return [];
  const log = new Log();
  log.hours(ran.hours);
  return moments(net, yards, solve(d.versions.at(-1)!, as).trains, log.by);
}
export const read = (day: string) => JSON.parse(readFileSync(`${dir}${day}.json`, 'utf8')) as Ran;
export const kept = () =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /^\d{8}\.json$/.test(f))
        .map((f) => f.slice(0, 8))
        .sort()
    : [];
if (import.meta.main) {
  if (process.argv[2] === 'fit') console.log(fit(kept().flatMap((d) => momentsOf(read(d)))));
  else {
    const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Holds) : none(),
      h = old.rule === none().rule ? old : none(),
      had = new Set(kept());
    for (const d of had) if (!h.days.includes(d)) count(h, d, momentsOf(read(d)));
    if (process.env.SITE)
      for (let n = 1; n <= HISTORY.back; n++) {
        const d = dayNow(Date.now() - n * 864e5).replaceAll('-', '');
        if (had.has(d) || h.days.includes(d)) continue;
        try {
          const r = await fetch(`${process.env.SITE}/api/day/${d}`, {
              headers: { 'user-agent': 'tw-rail-map/2.0' },
              signal: AbortSignal.timeout(20_000),
            }),
            ran = r.ok ? ((await r.json()) as Ran) : null;
          if (ran && covered(ran) >= HISTORY.enough) count(h, d, momentsOf({ ...ran, day: d }));
        } catch (e) {
          console.log(`${d} 問不到：${String((e as Error).message).slice(0, 80)}`);
        }
      }
    writeFileSync(file, `${JSON.stringify(h)}\n`);
    console.log(`學過 ${h.days.length} 天，${Object.keys(habits(h)).length} 處有自己的習慣`);
  }
}
