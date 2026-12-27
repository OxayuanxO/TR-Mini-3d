// Platforms and cars as they are guessed, against what is published: the platform tables of the stations and the depots' duties.
import assert from 'node:assert/strict';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, solve, stock, trainsOf, yards } from '../../pipeline/src/plan.ts';
import { listed, turns } from '../../shared/model/turns.ts';
import type { Train } from '../../shared/model/engine.ts';
import type { Run } from '../../web/src/core/data.ts';
import { Rolling } from '../../web/src/core/rolling.ts';
const days = loadDays(),
  pick = ['20261223', '20261226'].flatMap((d) => days.find((x) => x.date === d) ?? []),
  name = (c: string) => net.stations.get(c)!.n,
  out: string[] = [];
assert(pick.length, 'the days the tables were compared with are gone');
for (const d of pick) {
  const { trains, got, turns: T } = solve(d.versions.at(-1)!, d.date);
  let n = 0,
    ok = 0,
    turn = 0,
    stay = 0,
    south = 0,
    at2A = 0;
  trains.forEach((t, ti) => {
    const ahead = new Set<string>(),
      local = t.cls.startsWith('113');
    for (let i = t.calls.length - 1; i >= 0; ahead.add(t.calls[i].c), i--) {
      const c = t.calls[i],
        y = yards[c.c],
        k = got[ti].k[i];
      if (c.pass || !y?.u) continue;
      const to = t.calls[i + 1]?.c;
      if (c.c === '1210' && to === '1220' && t.calls[i - 1]?.c === '1190') {
        south++;
        if (y.t[k].includes('2A') || y.t[k].includes('2B')) at2A++;
      }
      const rows = y.u.filter(
        ([, h, l, f]) =>
          (to ? h === to && l.some((x) => ahead.has(x)) : f.includes('e')) && !f.includes(local ? 'x' : 'l'),
      );
      if (!rows.length) continue;
      n++;
      if (rows.some(([x]) => x === k)) ok++;
    }
  });
  trains.forEach((t, i) => {
    const j = T.next[i];
    if (j < 0 || trains[j].calls[0].dep - t.calls.at(-1)!.arr > 2700) return;
    turn++;
    if (got[i].k.at(-1) === got[j].k[0]) stay++;
  });
  assert(ok > n * 0.97, `${d.date}: only ${ok} of ${n} stops agree with the platform tables`);
  assert(stay > turn * 0.75, `${d.date}: only ${stay} of ${turn} trains that turn round stay on their track`);
  assert(at2A > south * 0.95, `southbound at 新竹: ${at2A} of ${south} at platform 2`);
  out.push(
    `${((ok / n) * 100).toFixed(1)} % of ${n} stops as the tables say, ${stay} of ${turn} trains that go back within 45 minutes do so from the track they came in on`,
  );
}
{
  const bad = Object.entries(yards).flatMap(([c, y]) =>
    (y.u ?? []).some(([k, h]) => !y.t[k] || y.t[k].length < 2 || (h && !net.stations.has(h))) ? [name(c)] : [],
  );
  assert.deepEqual(bad, [], 'a table speaks of a track that has no platform');
  assert(Object.values(yards).filter((y) => y.u).length > 105);
}
// Cars: one number in ten is taken out of the duties, as if TRA had renumbered it, and guessed again.
{
  const json = stock(),
    d = pick[0],
    trains = trainsOf(d.versions.at(-1)!),
    runs = trains.map((train): Run => ({ key: `${d.date}/${train.no}`, date: d.date, train, kind: 'local' })),
    at = new Map(runs.map((r, i) => [r.key, i])),
    one = (k: string) => k.replace(/b$/, ''),
    truth = new Map<string, Map<string, number>>();
  const duties = json.duties.periods.at(-1)!.duties as { runs: string; among: [string, number][] }[];
  for (const x of duties) {
    const s = x.among.reduce((n, [, w]) => n + w, 0),
      m = new Map<string, number>();
    for (const [k, w] of x.among) m.set(one(k), (m.get(one(k)) ?? 0) + w / s);
    for (const no of x.runs.split(/[-=]/)) if (no !== '0') truth.set(no, m);
  }
  let n = 0,
    right = 0;
  const all = [...truth.keys()],
    byNo = new Map<string, Run>(runs.map((r) => [r.train.no, r]));
  for (let f = 0; f < 10; f++) {
    const gone = new Set(all.filter((_, i) => i % 10 === f)),
      left = duties.map((x) => ({ ...x, runs: x.runs.replace(/\d+/g, (no) => (gone.has(no) ? '0' : no)) })),
      table = { periods: [{ from: '20260101', duties: left }] },
      T = turns(net, trains, listed([json.tones, table], d.date)),
      prev = new Int32Array(trains.length).fill(-1);
    T.next.forEach((j, i) => {
      if (j >= 0) prev[j] = i;
    });
    const rolling = new Rolling(
      {
        net,
        known: (c: string) => c,
        mate: (r: Run, way: number) => {
          const i = at.get(r.key)!,
            j = way > 0 ? T.next[i] : prev[i];
          return j < 0 ? null : { run: runs[j], sure: true };
        },
      } as never,
      { ...json, duties: table },
    );
    for (const no of gone) {
      const r = byNo.get(no);
      if (!r) continue;
      const c = rolling.guess(r);
      assert.equal(c.src, 'estimate');
      n++;
      right += truth.get(no)!.get(one(c.id)) ?? 0;
    }
  }
  assert(right > n * 0.62, `cars guessed right for ${((right / n) * 100).toFixed(0)} % only`);
  out.push(`cars of trains missing from the duties guessed right ${((right / n) * 100).toFixed(0)} times in a hundred`);
}
{
  const mk = (no: string, a: string, dep: number, b: string, arr: number, cls = '1131') =>
    ({
      no,
      cls,
      calls: [
        { c: a, arr: dep, dep, pass: false },
        { c: b, arr, dep: arr, pass: false },
      ],
    }) as unknown as Train; // two arrive, two leave: each goes back once, the listed pair stays together
  const l = [
    mk('1', '1000', 0, '0900', 3000),
    mk('2', '1000', 1200, '0900', 4200),
    mk('3', '0900', 4000, '1000', 7000),
    mk('4', '0900', 5200, '1000', 8200),
  ];
  assert.deepEqual([...turns(net, l).next], [2, 3, -1, -1]);
  const forced = turns(net, l, new Map([['1', '4']]));
  assert.deepEqual([...forced.next], [3, -1, -1, -1]);
  assert.equal(forced.sure[0], 1);
}
console.log(out.join('; '));
