// The gate before publishing (check-data.ts) has to let good data through and stop bad ones: the data of this checkout, spoiled in one way at a time.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname,
  data = `${root}web/public/data/`,
  tmp = mkdtempSync(join(tmpdir(), 'tra-gate-'));
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Case {
  name: string;
  /** Files changed: the new content, null for a missing file, or text as it is. */
  spoil?: (get: (f: string) => Json) => Record<string, Json>;
  /** The timetable before, as in data/archive/status.json. */
  before?: Json;
  /** What the gate says when it stops; undefined when it must let it through. */
  says?: RegExp;
}
const status = JSON.parse(readFileSync(`${data}timetable.json`, 'utf8')).status,
  ago = (days: number) => new Date(Date.parse(status.lastFetch) - days * 864e5).toISOString(),
  timetable = (change: (t: Json) => void) => (get: (f: string) => Json) => {
    const t = get('timetable.json');
    change(t);
    return { 'timetable.json': t };
  };
const usual = timetable((t) => {
  t.status.usual = 1000;
  t.status.stations = 240;
});
const cases: Case[] = [
  { name: 'good data' },
  { name: 'a file is missing', spoil: () => ({ 'floors.json': null }), says: /floors\.json/ },
  { name: 'a file is cut off', spoil: () => ({ 'yard.json': '{"1000":{"t":[' }), says: /JSON/ },
  { name: 'an error page in place of data', spoil: () => ({ 'crossings.json': '<html>503</html>' }), says: /JSON/ },
  {
    name: 'a station out at sea',
    spoil: (get) => {
      const n = get('network.json');
      n.stations[7].p = [0, 0];
      return { 'network.json': n };
    },
    says: /not in Taiwan/,
  },
  {
    name: 'no days ahead',
    spoil: timetable((t) => {
      for (const d of Object.keys(t.days).sort().slice(-55)) delete t.days[d];
    }),
    says: /no timetable for/,
  },
  {
    name: 'days without trains',
    spoil: timetable((t) => {
      t.lists = t.lists.map(() => '');
    }),
    says: /trains/,
  },
  {
    name: 'stations nobody knows',
    spoil: timetable((t) => {
      t.ways = t.ways.map((w: string) => w.replace(/^..../, '9999'));
    }),
    says: /no way on the map|trains|TypeError/, // the plan of the day no longer fits its trains: anything but going on
  },
  {
    name: 'times that make trains fly',
    spoil: timetable((t) => {
      // the steps of the times: every run between two stations takes half a minute
      for (const x of t.trains) x[7] = x[7].replace(/\d+/g, '1');
    }),
    says: /move impossibly/,
  },
  { name: 'about as many trains as before', spoil: usual, before: { lastFetch: ago(1), usual: 930, stations: 240 } },
  {
    name: 'half the trains overnight',
    spoil: usual,
    before: { lastFetch: ago(1), usual: 2000, stations: 240 },
    says: /1000 trains on a usual day, 2000 in the timetable before/,
  },
  {
    name: 'a third of the stations gone',
    spoil: usual,
    before: { lastFetch: ago(1), usual: 1000, stations: 360 },
    says: /240 stations served/,
  },
  {
    name: 'the same for three days: the new timetable',
    spoil: usual,
    before: { lastFetch: ago(3.1), usual: 2000, stations: 240 },
  },
  { name: 'an older archive without these numbers', spoil: usual, before: { lastFetch: ago(1) } },
];
const run = (c: Case, i: number) =>
  new Promise<void>((done, fail) => {
    const dir = join(tmp, String(i), '/');
    // the files are only looked at, so links do for those that stay
    cpSync(data, dir, {
      recursive: true,
      filter: (f) => !/\/(stations|fares)$/.test(f) && !/\/(stations|fares)\//.test(f),
    });
    for (const f of ['stations', 'fares']) symlinkSync(`${data}${f}`, `${dir}${f}`);
    for (const [f, x] of Object.entries(c.spoil?.((g) => JSON.parse(readFileSync(`${data}${g}`, 'utf8'))) ?? {}))
      if (x === null) unlinkSync(`${dir}${f}`);
      else writeFileSync(`${dir}${f}`, typeof x === 'string' ? x : JSON.stringify(x));
    const before = join(tmp, `before-${i}.json`);
    writeFileSync(before, JSON.stringify(c.before ?? status));
    const k = spawn(process.execPath, ['pipeline/src/check-data.ts', dir, '--before', before], { cwd: root });
    let said = '';
    for (const s of [k.stdout, k.stderr]) s.on('data', (d) => (said += d));
    k.on('close', (code) => {
      try {
        if (c.says) {
          assert.notEqual(code, 0, `${c.name}: let through`);
          assert.match(said, c.says, c.name);
        } else assert.equal(code, 0, `${c.name}: stopped\n${said.slice(0, 600)}`);
        done();
      } catch (e) {
        fail(e);
      }
    });
  });
assert(readdirSync(data).length > 5, 'npm run data first');
try {
  await Promise.all(cases.map(run));
  console.log(
    `gate: ${cases.filter((c) => c.says).length} kinds of bad data stopped, ${cases.filter((c) => !c.says).length} good ones let through`,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
