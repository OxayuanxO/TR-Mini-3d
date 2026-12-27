// The gate before publishing: is what was just built good enough to replace the site that is up now? Only what a visitor would notice at once
// is asked, and only of the data, which change by themselves every day. Whatever fails here keeps the old site, which goes on working.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Net, locate, makeTrain, type Network, type Pattern } from '../../shared/model/engine.ts';
import { applyPlan } from '../../shared/model/dispatch.ts';
import { assign, type Yard } from '../../shared/model/yard.ts';
import { unpack } from '../../shared/ttpack.ts';
import { FARES, SHAPES, STATION } from './shapes.ts';

const root = new URL('../../', import.meta.url).pathname,
  dir = process.argv[2] ?? `${root}web/public/data/`,
  read = (f: string) => JSON.parse(readFileSync(`${dir}${f}`, 'utf8')),
  warn = (s: string) => console.log(`::warning::${s}`);
const fits = (f: string, test: (x: unknown) => string) => {
  const wrong = test(read(f));
  assert(!wrong, `${f}: the data${wrong}`);
};
for (const [f, test] of Object.entries(SHAPES)) fits(f, test);
for (const [folder, test, least] of [
  ['stations', STATION, 200],
  ['fares', FARES, 200],
] as const) {
  const all = readdirSync(`${dir}${folder}`);
  assert(all.length >= least, `${all.length} files in ${folder}`);
  for (const f of all) fits(`${folder}/${f}`, test);
}
interface Status {
  lastFetch: string;
  published: string;
  usual?: number;
  stations?: number;
}
const net = new Net(read('network.json') as Network),
  yards = read('yard.json') as Record<string, Yard>,
  tt = unpack<Status>(read('timetable.json')),
  types = read('train-types.json').types as Record<string, unknown>;
const day = (n: number) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
      .format(new Date(Date.parse(tt.status.lastFetch) + n * 864e5))
      .replaceAll('-', ''),
  dates = Object.keys(tt.days).sort();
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
// every train from its first to its last station: always somewhere, never backwards, never faster than any train (T12 of docs/v2/model.md).
// One odd time in TRA's file must not stop the site from being renewed, so a few are only told.
const odd: string[] = [];
for (const t of made.values()) {
  if (!t) continue;
  let last = 0;
  for (let s = t.start; s <= t.end; s += 10) {
    const w = locate(t, s),
      m = !w
        ? NaN
        : w.kind === 'stop'
          ? t.calls[w.at].m
          : t.calls[w.from].m + w.frac * (t.calls[w.from + 1].m - t.calls[w.from].m);
    if (!(m >= last - 1 && (s === t.start || m - last < 600))) {
      odd.push(t.no);
      break;
    }
    last = m;
  }
}
assert(
  odd.length < made.size * 0.01,
  `${odd.length} of ${made.size} trains move impossibly: ${odd.slice(0, 12).join(', ')}`,
);
if (odd.length) warn(`trains that move impossibly: ${odd.join(', ')}`);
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
// Beside the last timetable that was good: a fifth more or less overnight is a mistake far more often than a new timetable. If it stays so for three days, it is the timetable.
const before = (): Status | null => {
    const at = process.argv.indexOf('--before');
    try {
      return JSON.parse(
        at > 0
          ? readFileSync(process.argv[at + 1], 'utf8')
          : execFileSync('git', ['show', 'HEAD:data/archive/status.json'], { cwd: root, encoding: 'utf8' }),
      );
    } catch {
      return null; // no earlier one to compare with
    }
  },
  was = before();
for (const [what, now, then] of [
  ['trains on a usual day', tt.status.usual, was?.usual],
  ['stations served', tt.status.stations, was?.stations],
] as const) {
  if (!now || !then || Math.abs(now / then - 1) <= 0.2) continue;
  const text = `${now} ${what}, ${then} in the timetable before`,
    held = (Date.parse(tt.status.lastFetch) - Date.parse(was!.lastFetch)) / 864e5;
  if (held < 3) assert.fail(`${text}: kept back until it has been so for three days`);
  warn(`${text}: so for ${held.toFixed(0)} days, taken as the new timetable`);
}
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
