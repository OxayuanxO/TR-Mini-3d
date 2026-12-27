// What happens by itself when nobody looks after the site: a new station, a new class of train, a number handed to another train, new fares, and a timetable that has run out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Net, locate, makeTrain, type Network, type Pattern, type Train } from '../../shared/model/engine.ts';
import { settle } from '../../shared/model/dispatch.ts';
import { fitRates } from '../../shared/fare.ts';
import { grow, type NewStation } from '../../shared/grow.ts';
import { pack, unpack } from '../../shared/ttpack.ts';
import { assign } from '../../shared/model/yard.ts';
import { flatten, flatTracks } from '../../web/src/scene/flat.ts';
import { wayOf } from '../../web/src/scene/way.ts';
import { Zone, Zones, type P3 } from '../../web/src/scene/zone.ts';
import { Data, type Run } from '../../web/src/core/data.ts';
import { Rolling } from '../../web/src/core/rolling.ts';
import { loadDays, loadPatterns } from '../../pipeline/src/archive.ts';
import { planOf, yards } from '../../pipeline/src/plan.ts';

const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8')),
  raw = read('data/rail/network.json') as Network,
  days = loadDays(),
  patterns = loadPatterns();
// 1. packing the timetable loses nothing
{
  const some = days.slice(-20),
    used = new Set(some.flatMap((d) => d.versions.flatMap((v) => v.trains))),
    order = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1];
  const t = {
    status: { x: 1 },
    patterns: Object.fromEntries([...used].map((i) => [i, ['', ...patterns[i].slice(1)] as unknown as Pattern])),
    days: Object.fromEntries(
      some.map((d) => [
        d.date,
        d.versions.map((v) => {
          const p =
            d === some.at(-1)
              ? planOf(v)
              : {
                  k: [
                    [3, 1, 100, 160],
                    [3, 4, 500, 500],
                    [90, 2, 7, 9],
                  ] as [number, number, number, number][],
                  l: [
                    [4, 7],
                    [2, 1],
                  ] as [number, number][],
                };
          return { ...v, plan: { k: [...p.k].sort(order), l: p.l } };
        }),
      ]),
    ),
  };
  assert(isDeepStrictEqual(unpack(JSON.parse(JSON.stringify(pack(t)))), t), 'the packed timetable differs');
}
// 2. a station opens between 鶯歌 and 桃園: trains stop at it, lose nothing, and in 3D stand on the old tracks at the right spot
const Y = '1070',
  T = '1080',
  N = '1075',
  A = raw.stations.find((s) => s.c === '1070')!;
assert.equal(A.n, '鶯歌');
const line =
    raw.sections.find((s) => (s.a === Y && s.b === N) || (s.a === N && s.b === Y)) ??
    raw.sections.find((s) => (s.a === Y && s.b === T) || (s.a === T && s.b === Y))!,
  other = line.a === Y ? line.b : line.a,
  mid = line.p[line.p.length >> 1],
  km = (c: string) => raw.lines.find((l) => l.name === line.line)!.stops.find(([x]) => x === c)![1];
const fresh: NewStation = {
    c: '9999',
    n: '測試',
    en: 'Test',
    p: [mid[0] + 0.0006, mid[1]],
    lines: [[line.line, (km(Y) + km(other)) / 2]],
  },
  grown = grow(raw, [fresh]),
  net = new Net(grown),
  old = new Net(raw);
assert.equal(grown.stations.length, raw.stations.length + 1);
assert.equal(grown.sections.length, raw.sections.length + 1);
assert.equal(
  raw.stations.some((s) => s.c === '9999'),
  false,
);
assert(isDeepStrictEqual(grow(raw, []), raw));
{
  const [p, q] = [net.section.get(`${Y}>9999`)!, net.section.get(`9999>${other}`)!];
  assert(p && q && !net.section.get(`${Y}>${other}`));
  assert.equal(p.s.m + q.s.m, line.m);
  assert(Math.abs(p.s.km + q.s.km - line.km) < 0.11);
  const l = grown.lines.find((x) => x.name === line.line)!.stops,
    i = l.findIndex(([c]) => c === '9999');
  assert(
    i > 0 &&
      [Y, other].includes(l[i - 1][0]) &&
      [Y, other].includes(l[i + 1][0]) &&
      (l[i][1] - l[i - 1][1]) * (l[i + 1][1] - l[i][1]) > 0,
    'the kilometres are out of order',
  );
}
assert.equal(
  grow(raw, [{ ...fresh, p: [122.5, 24.2], lines: [] }]).stations.length,
  raw.stations.length,
  'a station far from every line was put on one',
);
const v = days.find((d) => d.date === '20261221')!.versions.at(-1)!,
  through = v.trains.filter((id) => {
    const w = makeTrain(old, id, patterns[id])?.calls.map((c) => c.c) ?? [];
    return w.some((c, i) => (c === Y && w[i + 1] === other) || (c === other && w[i + 1] === Y));
  });
assert(through.length > 100);
/** The same train with a one-minute stop at the new station, if it stops on both sides of it. */
const stopThere = (p: Pattern): Pattern => {
  const s = [...p[6]];
  for (let i = 0; i + 3 < s.length; i += 3)
    if ((s[i] === Y && s[i + 3] === other) || (s[i] === other && s[i + 3] === Y)) {
      const at = Math.round((+s[i + 2] + +s[i + 4]) / 2);
      s.splice(i + 3, 0, '9999', at, at + 2);
      break;
    }
  return [p[0], p[1], p[2], p[3], p[4], p[5], s];
};
const news = v.trains.map((id) => makeTrain(net, id, stopThere(patterns[id]))),
  lost = v.trains.filter((id, i) => !!makeTrain(old, id, patterns[id]) && !news[i]);
assert.deepEqual(lost, []);
const trains = news.filter((t): t is Train => !!t),
  calling = trains.filter((t) => t.calls.some((c) => c.c === '9999' && !c.pass));
assert(calling.length > 60, `${calling.length} trains call there`);
{
  const without = makeTrain(old, 1, stopThere(patterns[calling[0].id])) as Train | null;
  assert(
    without && without.calls.length === calling[0].calls.length - 1,
    'a stop nobody can place takes the train off the map',
  );
}
const settled = settle(net, yards, trains.slice(0, 260));
assert(settled.trains.length === 260);
const got = assign(yards, trains),
  before = v.trains.map((id) => makeTrain(old, id, patterns[id])).filter((t): t is Train => !!t),
  was = assign(yards, before);
let none = 0,
  had = 0;
trains.forEach((t, i) =>
  t.calls.forEach((c, j) => {
    if (c.c !== '9999' && !c.pass && got[i].k[j] < 0) none++;
  }),
);
before.forEach((t, i) =>
  t.calls.forEach((c, j) => {
    if (!c.pass && was[i].k[j] < 0) had++;
  }),
);
assert(none <= had, `${none} stops without a track, ${had} before`);
{
  const zones = new Zones(),
    bare = (c: string) => c === '9999';
  for (const c of new Set(calling.slice(0, 40).flatMap((t) => t.calls.map((x) => x.c))))
    if (!bare(c)) zones.all.set(c, new Zone(read(`data/rail/stations/${c}.json`)));
  let seen = 0,
    stood = 0;
  for (const t of calling.slice(0, 40)) {
    const k = got[trains.indexOf(t)].k,
      n = t.calls.findIndex((c) => c.c === '9999'),
      run = { key: `x/${t.no}`, date: 'x', train: t, kind: 'local' } as Run;
    let last: P3 | null = null;
    for (let s = t.calls[n - 1].dep - 30; s <= t.calls[n + 1].arr + 30; s += 2) {
      const where = locate(t, s)!,
        f = flatten({ run, where, t: s, delay: 0 }, bare)!;
      assert(f && !f.run.train.calls.some((c) => bare(c.c)));
      const way = wayOf(zones, f.run.train.calls, f.where, flatTracks(t, k, bare), 80);
      assert(way, `${t.no} has no track at ${s}`);
      const p: P3 = way.at(way.s, [0, 0, 0]),
        u = 36.6e6;
      if (last) {
        const d: number = Math.hypot(p[0] - last[0], p[1] - last[1]) * u;
        assert(d < 130, `${t.no} jumps ${d.toFixed(0)} m`);
        if (where.kind === 'stop' && where.at === n && d < 0.01) stood++;
      }
      last = p;
      seen++;
    }
  }
  assert(seen > 2000 && stood > 300, `${seen} places looked at, standing at ${stood}`);
}
// 3. a class of train nobody has heard of; a number that now belongs to another train
{
  const types = read('data/train-types.json').types,
    forms = { ...read('data/formations.json'), went: read('data/duty-trains.json').went },
    data = Object.assign(Object.create(Data.prototype), { types, kin: new Map() }) as Data;
  assert.equal(data.known('110Z'), '1100');
  assert.equal(data.kind('110Z'), 'tzechiang');
  assert.equal(data.kind('113Z'), 'local');
  assert.match(data.typeName('113Z'), /區間/);
  assert.equal(data.kind('9Z9'), 'other');
  assert.equal(data.known('1101'), '1101');
  const rolling = new Rolling(
      { net: { data: raw, stations: old.stations }, known: (c: string) => data.known(c) } as never,
      forms,
    ),
    run = (t: Train, cls = t.cls) =>
      ({ key: '', date: '20261221', train: { ...t, id: Math.random(), cls }, kind: 'local' }) as Run,
    one = rolling.guess(
      run(before.find((t) => t.cls === '1100' || t.cls === '1108' || t.cls === '1102') ?? before[0], '110Z'),
    );
  assert.equal(one.src, 'estimate');
  assert.match(one.why, /新增/);
  assert.match(one.id, /^pp/);
  const duty: Train = before.find(
    (t) => t.cls === '1131' && forms.went[t.no] && /擔任/.test(rolling.guess(run(t)).why),
  )!;
  assert(duty);
  const moved = {
    ...duty,
    calls: [{ ...duty.calls[0], c: '5050' }, ...duty.calls.slice(1, -1), { ...duty.calls.at(-1)!, c: '4080' }],
  };
  assert.doesNotMatch(rolling.guess(run(moved)).why, /由.*機務段的車擔任/);
}
// 4. the rates behind a fare table, found again after a rise of a tenth
{
  const steps = [50, 100, 200, 300],
    rates = [2.4, 2.11, 1.99, 1.68, 1.56],
    rows = Array.from({ length: 4000 }, (_, i): [number, number] => {
      const k = 10 + ((i * 37) % 7900) / 10;
      return [
        k,
        Math.round(
          rates.reduce((s, r, j) => s + r * Math.max(0, Math.min(k, steps[j] ?? 1e9) - (steps[j - 1] ?? 0)), 0),
        ) + (i % 5 ? 0 : 7),
      ];
    });
  assert.deepEqual(fitRates(rows, steps), rates);
  assert.equal(
    fitRates(
      rows.map(([k]) => [k, 30 + Math.round(Math.sqrt(k) * 40)]),
      steps,
    ),
    null,
  );
}
{
  const now = read('data/fare-rates.json'),
    typed = read('data/ticket-rules.json').rates;
  if (now.checked < '2027-01-01')
    assert.deepEqual(
      [now.local, now.express],
      [typed.local, typed.express],
      'the rates found differ from those checked by hand',
    );
}
// 5. the timetable has run out: the last week goes on, weekday by weekday
{
  const d = Object.assign(Object.create(Data.prototype), {
    versions: Object.fromEntries(days.slice(-10).map((x) => [x.date, x.versions])),
    lent: new Map(),
  }) as {
    versions: Record<string, unknown>;
    lent: Map<string, string>;
    dates: string[];
    has(d: string): boolean;
    lend(t: string): void;
  };
  d.dates = Object.keys(d.versions).sort();
  const last = d.dates.at(-1)!,
    wd = (x: string) => new Date(`${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}T00:00:00Z`).getUTCDay();
  d.lend(last);
  assert.equal(d.lent.size, 0);
  d.lend('20270601');
  assert(d.has('20270601') && d.has('20270531') && d.has('20270607'));
  for (const [to, from] of d.lent) {
    assert.equal(wd(to), wd(from));
    assert(from <= last && from > '20270201');
  }
  assert.deepEqual(d.dates, [...d.dates].sort());
}
console.log(
  `goes on by itself: a new station with ${calling.length} trains a day, an unknown class, a reused number, new fares and a timetable that has run out`,
);
