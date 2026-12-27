// The model that places trains, tried on seven days of TRA's board and on made-up trouble, next to v1 on the same data and the same clock.
// The numbers are the ones promised in docs/v2/model.md; each line names its scenario there.
import { strict as assert } from 'node:assert';
import { spot, locate, type Train } from '../../shared/model/engine.ts';
import { known, timeOf } from '../../shared/model/delay.ts';
import { follow, put } from '../../shared/model/follow.ts';
import { range } from '../../shared/model/range.ts';
import { skewOf } from '../../web/src/core/now.ts';
import { late as lateV1 } from './lib/pace-v1.ts';
import { days, floor, kind, mean, net, pct } from './lib/boards.ts';
import { foretell } from './lib/foretell.ts';
import { gain, play } from './lib/play.ts';

const f2 = (x: number) => x.toFixed(2),
  day = (d: string) => days.find((x) => x.date === d)!,
  CALM = ['20261220', '20261224'],
  TROUBLE = ['20261225', '20261226'];

// T1, T2, T12: every recorded day at one question a minute, then at the pace the page really asks
console.log('位置誤差（公里）      v1 平均／p95      v2 平均／p95      移到別處 v1／v2');
for (const [name, dates, every] of [
  ...[...CALM, ...TROUBLE].map((d): [string, string[], number] => [`${d}，每分鐘`, [d], 60]),
  ['平常日，每 5 分', CALM, 300],
  ['事故日，每 2 分', TROUBLE, 120],
] as [string, string[], number][]) {
  const a = play('v1', every, Infinity, dates),
    b = play('v2', every, Infinity, dates);
  console.log(
    `${name}  ${f2(mean(a.place))}／${f2(pct(a.place, 0.95))}  ${f2(mean(b.place))}／${f2(pct(b.place, 0.95))}  ${a.moved.length}／${b.moved.length}  加減速最大 ${f2(pct(a.bump, 1))}／${f2(pct(b.bump, 1))} m/s²，最快 ${(b.top * 3.6).toFixed(0)} km/h`,
  );
  assert.ok(mean(b.place) <= mean(a.place) + 0.02, `${name}: no worse than v1`);
  assert.equal(b.back, 0, `${name}: never backwards`);
  assert.ok(pct(b.bump, 1) <= 1.1, `${name}: speeds up and brakes like a train`);
  assert.ok(b.top * 3.6 <= 140.01, `${name}: no faster than 140 km/h`);
}
// T5: the line goes dead after five minutes
{
  const a = play('v1', 60, 300),
    b = play('v2', 60, 300);
  console.log(
    `斷線後 平均 ${f2(mean(a.place))}→${f2(mean(b.place))} 公里，晚點的車 ${f2(mean(a.late))}→${f2(mean(b.late))}，之後還移到別處 ${a.blind}→${b.blind} 班`,
  );
  assert.ok(mean(b.place) <= mean(a.place) / 2, 'half the error of v1 without new reports');
  assert.ok(b.blind <= 10, 'late trains do not jump back to their timetable');
}
// T2: how late a train will be later on
{
  const worst = { x: -Infinity, at: '' };
  console.log(
    '誤點預測誤差（分）  10 分後  20 分後  30 分後  45 分後（v1→v2，知道附近的車有沒有在變晚；括號是錄影剛開始、還不知道的時候）',
  );
  for (const d of days) {
    const line = [d.date];
    for (const h of [10, 20, 30, 45]) {
      const all = foretell(d, h),
        told: string[] = [];
      for (const blind of [false, true]) {
        const p = all.filter((x) => x.blind === blind);
        if (p.length < 60) continue;
        const a = mean(p.map((x) => Math.abs(x.v1 - x.real))),
          b = mean(p.map((x) => Math.abs(x.v2 - x.real)));
        told.push(blind ? `（${f2(a)}→${f2(b)}）` : `${f2(a)}→${f2(b)}`);
        if (!blind && b - a > worst.x) Object.assign(worst, { x: b - a, at: `${d.date} +${h}` });
      }
      if (told.length) line.push(told.join(''));
    }
    console.log(line.join('  '));
  }
  assert.ok(worst.x <= 0.05, `a later delay is foretold no worse than in v1 (${worst.at}: ${f2(worst.x)})`);
  const p = CALM.flatMap((d) => foretell(day(d), 20)),
    a = mean(p.map((x) => Math.abs(x.v1 - x.real))),
    b = mean(p.map((x) => Math.abs(x.v2 - x.real)));
  assert.ok(b <= a * 0.95, `ordinary days, 20 minutes on: at least 5 % better (${f2(a)}→${f2(b)})`);
}
// T4: a train on time is suddenly reported late; T1: it still stops at every stop
const some = [...day('20261220').trains.values()].filter((_, i) => i % 23 === 0);
for (const min of [5, 15, 40]) {
  let moved = 0,
    stops = 0;
  for (const tr of some) {
    const before = moved;
    let d = put(tr, tr.start),
      from = -1;
    const mid = (tr.start + tr.end) / 2,
      seen = new Set<number>([0]);
    for (let t = tr.start; t <= tr.end + min * 60 + 1200; t += 0.5) {
      // a report every minute with the delay as it grows: a train cannot lose more than a minute a minute
      const lost = Math.min(min * 60, Math.floor(Math.max(0, t - mid) / 60) * 60),
        aim = t - lost,
        // the third time it is reported at the same place it is standing (Watch.stuckNow)
        still = t > mid + 120 && t < mid + min * 60,
        next = follow(tr, d, { t: aim, still }, 0.5);
      if (next) {
        assert.ok(next.m >= d.m, `${tr.no} runs backwards`);
        assert.ok(next.t >= d.t - 1e-6, `${tr.no} goes back in its timetable`);
      } else moved++;
      d = next ?? put(tr, aim);
      if (d.at >= 0) {
        from = d.at;
        seen.add(from);
      }
    }
    // it ran on for the two minutes until the board had said so: back to where it stands, and then it stays there
    assert.ok(moved - before <= 1, `${tr.no} is put elsewhere once at most`);
    assert.equal(d.at, tr.calls.length - 1, `${tr.no} gets to its last stop`);
    for (const [i, c] of tr.calls.entries())
      if (!c.pass || c.hold) {
        assert.ok(moved || seen.has(i), `${tr.no} stops at ${c.c}`);
        stops++;
      }
  }
  console.log(`突然晚 ${min} 分：${some.length} 班，停準 ${stops} 站，沒有倒退，${moved} 班移回它停著的地方一次`);
}
{
  // a delay that comes all at once: small ones are run in, big ones are put right with a fade
  const tr = some.find((t) => t.legs.length > 12)!,
    t = tr.start + 3000,
    d = put(tr, t);
  assert.ok(follow(tr, d, { t: t + 0.5 - 300 }, 0.5), '5 minutes: waits and eases off');
  assert.equal(follow(tr, d, { t: t + 0.5 - 900 }, 0.5), null, '15 minutes: put in its place');
  assert.equal(follow(tr, d, { t: t + 0.5 + 300 }, 0.5), null, '5 minutes behind: put in its place');
}
// T3: trains that run past midnight are found on both sides of it and do not jump
{
  const night = [...day('20261224').trains.values()].filter((t) => t.end > 86400);
  for (const tr of night) {
    let last = spot(tr, 86390).m;
    for (let t = 86390.5; t <= 86410; t += 0.5) {
      const { m } = spot(tr, t);
      assert.ok(m >= last && m - last < 20, `${tr.no} at midnight`);
      last = m;
    }
    assert.ok(tr.start > 86390 || locate(tr, 86400), `${tr.no} is on the line at midnight`);
  }
  assert.ok(night.length >= 15);
  console.log(`跨日 ${night.length} 班，最晚 ${(Math.max(...night.map((t) => t.end)) / 3600 - 24).toFixed(2)} 時到`);
}
// T8: the board goes back in time: the newer report stands (see also tests/live/notices.ts)
{
  const tr = some[0],
    x = known(tr, { t: tr.calls[4].dep + 300, station: tr.calls[4].c, status: 2, delay: 5 });
  assert.ok(Math.abs(x.late - 300) <= 90 && x.t >= tr.calls[4].dep - 1, 'left, so it is not before its departure');
  const y = known(tr, { t: tr.calls[4].arr + 240, station: tr.calls[4].c, status: 0, delay: 5 });
  assert.ok(y.t <= tr.calls[4].arr + 1, 'coming in, so it is not past its arrival');
  assert.ok(Math.abs(timeOf(x, gain(tr), x.seen, true) - x.t) < 1, 'where it was when it was seen');
}
// T10: a device clock that is wrong
for (const off of [-180_000, 180_000, 45_000]) {
  const real = Date.parse('2026-12-26T10:00:00Z') + 437,
    sent = real + off - 60,
    got = real + off + 60,
    add = skewOf(Math.floor(real / 1000) * 1000, sent, got);
  assert.ok(Math.abs(real + off + add - real) <= 1000, `a clock ${off / 1000} s off is put right`);
}
assert.equal(skewOf(1e12, 1e12 + 9_000, 1e12 + 9_100), 0, 'a few seconds do not matter');
assert.equal(skewOf(1e12, 1e12 - 90_000, 1e12 - 70_000), 0, 'an answer that took 20 seconds says nothing');
// how sure a time far ahead is
assert.equal(range(1, 60, true), null, 'on time: one time will do');
assert.deepEqual(range(10, 35, true), { before: 2, after: 7 });
assert.deepEqual(range(1, 35, true, 12), { before: 2, after: 7 }, 'late now, hardly by then: that is not sure');
assert.equal(range(10, 5, true), null, 'soon: one time will do');
assert.equal(range(40, 30, false)!.after, Infinity, 'in the middle of trouble nobody can say');
{
  // and those ranges hold what they promise
  const hit = new Map<string, boolean[]>();
  for (const d of days)
    for (const h of [10, 20, 30, 45])
      for (const x of foretell(d, h)) {
        const r = range(x.v2, h, x.calm, x.v1);
        if (!r) continue;
        const k =
          r.after === Infinity
            ? '某時刻以後'
            : x.calm
              ? '平常，晚點的車'
              : Math.max(x.v1, x.v2) < 3
                ? '附近有事，準點的車'
                : '事故中，晚點的車';
        (hit.get(k) ?? hit.set(k, []).get(k)!).push(x.real >= x.v2 - r.before - 0.5 && x.real <= x.v2 + r.after + 0.5);
      }
  for (const [k, l] of hit) {
    const part = l.filter(Boolean).length / l.length;
    console.log(`時刻寫成範圍（${k}）：${(part * 100).toFixed(0)}% 落在範圍內，${l.length} 筆`);
    assert.ok(part >= 0.7, k);
  }
}
// T12: every timetable, ten seconds at a time
{
  let n = 0,
    top = 0;
  const all = new Map<Train, true>();
  for (const d of days) for (const t of d.trains.values()) all.set(t, true);
  for (const tr of all.keys()) {
    let last = 0;
    for (let t = tr.start; t <= tr.end; t += 10) {
      const { m, v } = spot(tr, t);
      assert.ok(Number.isFinite(m) && Number.isFinite(v) && m >= last - 1e-6 && m <= tr.calls.at(-1)!.m + 1e-6, tr.no);
      last = m;
      top = Math.max(top, v);
      n++;
    }
  }
  console.log(`${all.size} 種班次、${n} 個位置：沒有離開軌道，時刻表本身最快 ${(top * 3.6).toFixed(0)} km/h`);
}
assert.equal(lateV1(600, 1000, 60), 0, 'the baseline is what v1 did: an old report counts for nothing');
assert.ok(Object.keys(floor).length > 3 && kind(some[0]) && net.stations.size > 200);
