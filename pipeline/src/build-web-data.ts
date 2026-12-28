// Packs the archive and rail data into web/public/data. Nothing here reads keys or .env.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadDays, loadPatterns, type DayVersion } from './archive.ts';
import { net, overrides, planOf, savePlans, settleAll, solve, solved, stock, trainOf, unsettled } from './plan.ts';
import { tracksText } from '../../shared/model/yard.ts';
import { pack } from '../../shared/ttpack.ts';
import { habits } from './holds.ts';
import { hubData } from './hub-data.ts';
import { floors } from '../../shared/model/slack.ts';
import type { CardRates } from '../../shared/fare.ts';
const root = new URL('../../', import.meta.url).pathname,
  out = `${root}web/public/data/`,
  PAST_DAYS = 30,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8'));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const patterns = loadPatterns(),
  days = loadDays(),
  status = JSON.parse(readFileSync(`${root}data/archive/status.json`, 'utf8'));
const oldest = new Date(Date.parse(status.lastFetch) - PAST_DAYS * 864e5)
  .toISOString()
  .slice(0, 10)
  .replaceAll('-', '');
const recent = days.filter((d) => d.date >= oldest),
  used = new Set(recent.flatMap((d) => d.versions.flatMap((v) => v.trains)));
await settleAll(recent);
const rails = (v: DayVersion, date: string) => {
  const { got } = solve(v, date);
  let i = 0;
  return v.trains.map((id) => (trainOf(id) ? tracksText(got[i++].k) : ''));
};
writeFileSync(
  `${out}timetable.json`,
  JSON.stringify(
    pack({
      status,
      patterns: Object.fromEntries([...used].sort((a, b) => a - b).map((i) => [i, patterns[i]])),
      days: Object.fromEntries(
        recent.map((d) => [d.date, d.versions.map((v) => ({ ...v, plan: planOf(v), tracks: rails(v, d.date) }))]),
      ),
    }),
  ),
);
savePlans();
cpSync(`${root}data/rail`, out, { recursive: true });
if (net.data.stations.some((s) => s.bare)) writeFileSync(`${out}network.json`, JSON.stringify(net.data)); // with the stations opened since
cpSync(`${root}data/train-types.json`, `${out}train-types.json`);
writeFileSync(`${out}overrides.json`, JSON.stringify(overrides));
if (!existsSync(`${root}data/platform-history.json`))
  writeFileSync(`${out}platform-history.json`, JSON.stringify({ updated: '', items: {} }));
for (const f of ['fares', 'platform-history.json'])
  if (existsSync(`${root}data/${f}`)) cpSync(`${root}data/${f}`, `${out}${f}`, { recursive: true });
{
  // the rates per kilometre come from the fare table of the week, not from what was once typed in
  const rules = read('data/ticket-rules.json') as { rates: CardRates },
    now = read('data/fare-rates.json') as { local: number[] | null; express: number[] | null; checked: string };
  writeFileSync(
    `${out}ticket-rules.json`,
    JSON.stringify({
      ...rules,
      fares: now.checked,
      rates:
        now.local && now.express
          ? { ...rules.rates, local: now.local, express: now.express }
          : { ...rules.rates, unknown: true },
    }),
  );
}
{
  // how the trains of past days really ran, and what that cost this month
  const dir = `${root}data/ran/`,
    known = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d{8}\.json$/.test(f) && f.slice(0, 8) >= oldest) : [],
    spent = existsSync(`${dir}spent.json`) ? (read('data/ran/spent.json') as { month: string; points: number }) : null;
  mkdirSync(`${out}ran`);
  for (const f of known) cpSync(dir + f, `${out}ran/${f}`);
  writeFileSync(`${out}ran/index.json`, JSON.stringify({ days: known.map((f) => f.slice(0, 8)).sort() }));
  writeFileSync(`${out}hub.json`, JSON.stringify({ ...hubData(recent), ...(spent && { spent }) }));
}
writeFileSync(`${out}formations.json`, JSON.stringify(stock()));
{
  // how fast each kind of train can go between two stops, and how short it can stand: what a late one can win back
  const types = read('data/train-types.json').types as Record<string, { icon: string }>;
  writeFileSync(
    `${out}floors.json`,
    JSON.stringify(
      floors(
        [...used].flatMap((id) => trainOf(id) ?? []),
        (t) => types[t.cls]?.icon ?? 'other',
      ),
    ),
  );
}
{
  // where dispatchers hold trains sooner, or later, than elsewhere, by the days that really ran
  const file = 'data/holds.json';
  writeFileSync(`${out}habits.json`, JSON.stringify(existsSync(root + file) ? habits(read(file)) : {}));
}
console.log(
  `web data: ${recent.length} days, ${used.size} schedules, ${solved} timetables newly settled (${unsettled} conflicts left), timetable ${(readFileSync(`${out}timetable.json`).length / 1e3).toFixed(0)} kB`,
);
