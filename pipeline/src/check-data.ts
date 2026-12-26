// The gate before publishing: is what was just built good enough to replace the site that is up now? Only what a visitor would notice at once
// is asked, and only of the data, which change by themselves every day. Whatever fails here keeps the old site, which goes on working.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Net, locate, makeTrain, type Network, type Pattern } from '../../shared/model/engine.ts';
import { applyPlan } from '../../shared/model/dispatch.ts';
import { assign, type Yard } from '../../shared/model/yard.ts';
import { unpack } from '../../shared/ttpack.ts';

const root = new URL('../../', import.meta.url).pathname,
  dir = process.argv[2] ?? `${root}web/public/data/`,
  read = (f: string) => JSON.parse(readFileSync(`${dir}${f}`, 'utf8'));
const net = new Net(read('network.json') as Network),
  yards = read('yard.json') as Record<string, Yard>,
  tt = unpack<{ lastFetch: string; published: string }>(read('timetable.json')),
  types = read('train-types.json').types as Record<string, unknown>;
const day = (n: number) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
      .format(new Date(Date.parse(tt.status.lastFetch) + n * 864e5))
      .replaceAll('-', ''),
  dates = Object.keys(tt.days).sort(),
  warn = (s: string) => console.log(`::warning::${s}`);
for (let n = 0; n < 7; n++) assert(tt.days[day(n)]?.length, `no timetable for ${day(n)}`);
assert(dates.length >= 14, `only ${dates.length} days`);
const sizes: number[] = [],
  lost = new Map<string, number>(),
  strange = new Set<string>(),
  made = new Map<number, ReturnType<typeof makeTrain>>(),
  train = (id: number) => {
    if (!made.has(id)) made.set(id, makeTrain(net, id, tt.patterns[id] as Pattern));
    return made.get(id)!;
  };
for (const d of dates) {
  const v = tt.days[d].at(-1)!,
    all = v.trains.map(train),
    ok = all.filter((t) => t !== null);
  sizes.push(all.length);
  assert(
    ok.length >= all.length * 0.97,
    `${d}: ${all.length - ok.length} of ${all.length} trains have no way on the map`,
  );
  assert(new Set(ok.map((t) => t.no)).size >= ok.length * 0.99, `${d}: train numbers repeat`);
  v.trains.forEach((id, i) => {
    const p = tt.patterns[id];
    if (!all[i]) lost.set(p[1], id);
    if (!types[p[2]]) strange.add(p[2]);
  });
}
const mid = [...sizes].sort((a, b) => a - b)[sizes.length >> 1];
assert(mid > 600 && mid < 2000, `${mid} trains on a usual day`);
dates.forEach((d, i) => {
  if (sizes[i] < mid * 0.7 || sizes[i] > mid * 1.4) warn(`${d} has ${sizes[i]} trains, a usual day ${mid}`);
});
// one whole day the way the page plays it: every train has a place at every moment, and tracks are found for nearly all stops
const d0 = day(0),
  v0 = tt.days[d0].at(-1)!,
  runs = applyPlan(
    v0.trains.map(train).filter((t) => t !== null),
    v0.plan,
  ),
  got = assign(yards, runs);
let peak = 0,
  stops = 0,
  bare = 0;
for (let t = 0; t < 86400; t += 300) {
  let n = 0;
  for (const r of runs) {
    const w = locate(r, t);
    if (w) {
      n++;
      assert(w.kind === 'stop' ? r.calls[w.at] : Number.isFinite(w.frac), `${r.no} has no place at ${t}`);
    } else assert(t < r.start - 60 || t > r.end + 60, `${r.no} vanishes at ${t}`);
  }
  peak = Math.max(peak, n);
}
runs.forEach((r, i) =>
  r.calls.forEach((c, j) => {
    if (c.pass || net.stations.get(c.c)?.bare) return;
    stops++;
    if (got[i].k[j] < 0) bare++;
  }),
);
assert(peak > 60, `at most ${peak} trains at a time`);
assert(bare < stops * 0.02, `${bare} of ${stops} stops without a track`);
for (const f of ['formations.json', 'ticket-rules.json', 'crossings.json', 'overrides.json', 'platform-history.json'])
  assert(read(f), f);
for (const s of net.data.stations)
  if (!s.bare) assert(existsSync(`${dir}stations/${s.c}.json`), `no track file for ${s.c} ${s.n}`);
if (lost.size) warn(`${lost.size} trains have no way on the map: ${[...lost.keys()].slice(0, 12).join(', ')}`);
if (strange.size)
  warn(`train classes the table does not know: ${[...strange].join(', ')} (drawn like the others of their family)`);
const fresh = net.data.stations.filter((s) => s.bare);
if (fresh.length) warn(`stations without mapped tracks: ${fresh.map((s) => `${s.c} ${s.n}`).join(', ')}`);
const late = (Date.now() - Date.parse(tt.status.lastFetch)) / 864e5;
if (late > 3) warn(`the timetable was fetched ${late.toFixed(0)} days ago`);
console.log(
  `data fit to publish: ${dates.length} days ${dates[0]} to ${dates.at(-1)}, ${mid} trains on a usual day, ${peak} at once, ${stops - bare} of ${stops} stops on ${d0} with a track`,
);
