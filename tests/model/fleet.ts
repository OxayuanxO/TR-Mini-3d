// All trains drawn together, as the page does it: nobody meets another between stations on single track, nobody runs through the one ahead,
// a line that was closed opens without a rush, and a page without new reports keeps its trains where they are.
import { strict as assert } from 'node:assert';
import { performance } from 'node:perf_hooks';
import type { Fleet } from '../../shared/model/fleet.ts';
import { clash, fleetOf, runsOf, type At, type Run } from './lib/all.ts';
import { days, pct, secOf, windows } from './lib/boards.ts';

// The recorded hours, every train of the day (T9 on real reports; time for one picture)
for (const [date, a, b] of windows) {
  const day = days.find((d) => d.date === date)!,
    runs = runsOf(day.trains.values()),
    fleet = fleetOf(runs),
    next = new Map<string, number>(),
    last = new Map<string, number>(),
    meets = new Set<string>(),
    through = new Set<string>(),
    waits = new Set<string>(),
    ms: number[] = [];
  let shown = 0,
    faded = 0;
  for (let t = secOf(a); t <= secOf(b); t += 0.5) {
    if (t % 60 === 0)
      for (const r of runs) {
        const l = day.reports.get(r.key);
        if (!l) continue;
        let k = next.get(r.key) ?? 0;
        while (k < l.length && l[k].t <= t - 20) k++;
        next.set(r.key, k);
        if (k && l[k - 1].t > t - 900) fleet.report(r, l[k - 1]);
      }
    const at: At[] = [],
      s = performance.now();
    fleet.frame(t * 1000);
    for (const r of runs) {
      // the same trains as the page asks for (LiveControl.delayOf) and shows (Data.active)
      if (!fleet.drawn(r) && (t < r.train.start - 1800 || t - (fleet.fact(r)?.late ?? 0) > r.train.end + 120)) continue;
      const d = fleet.at(r, t);
      if (d.t < r.train.start - 60 || d.t > r.train.end + 60) {
        // reported late just after it was drawn leaving: gone until it does, and not all at once
        if (d.t < r.train.start && (last.get(r.key) ?? 0) > 1)
          assert.ok(fleet.solid(r) < 0.1, `${date} ${r.key} vanishes`);
        last.delete(r.key);
        continue;
      }
      at.push({ r, m: d.m });
    }
    ms.push(performance.now() - s);
    shown = Math.max(shown, at.length);
    for (const { r, m } of at) {
      const was = last.get(r.key);
      if (was !== undefined && (m < was - 0.01 || m - was > 21)) {
        assert.ok(fleet.solid(r) < 0.1, `${date} ${r.key} jumps from ${was | 0} to ${m | 0} m without fading out`);
        faded++;
      }
      last.set(r.key, m);
      if (fleet.waits(r)) waits.add(r.key);
    }
    // the page has just been opened: two trains reported close together need a moment to draw apart
    if (t % 5 === 0) clash(at, meets, t < secOf(a) + 60 ? new Set() : through);
  }
  console.log(
    `${date} ${a}–${b}：最多 ${shown} 班，單線站間交會 ${meets.size} 組，站間互相穿過 ${through.size} 組，等會車 ${waits.size} 班，淡出淡入 ${faded} 次，每格 ${pct(ms, 0.5).toFixed(2)} ms`,
  );
  assert.equal(meets.size, 0, [...meets].join());
  assert.equal(through.size, 0, [...through].join());
  // the quicker pictures: with every check running at once the others say how busy the computer is
  assert.ok(pct(ms, 0.1) < 1, 'one picture within a millisecond');
}

// T7: a train held before a closed line leaves when it opens: late, but not in a rush and not somewhere else at once
{
  const day = days.find((d) => d.date === '20261224')!,
    train = [...day.trains.values()].find((t) => t.legs.length > 10 && t.start > 30000)!,
    r = { key: train.no, train },
    stop = train.calls.findIndex((c, i) => i > 8 && !c.pass),
    shut = train.calls[stop].dep,
    open = shut + 2400;
  let now = 0;
  const fleet = fleetOf([r], { hold: (_, sec, late) => (now < open ? Math.max(0, sec - late - shut) : 0) });
  let last = -1,
    top = 0;
  for (now = train.start; now < open + 1800; now += 0.5) {
    fleet.frame(now * 1000);
    const d = fleet.at(r, now);
    if (last >= 0) {
      assert.ok(d.m >= last && d.m - last < 20, 'goes on from where it stood');
      if (now > open) top = Math.max(top, (d.m - last) * 2);
    }
    if (now > shut + 60 && now < open) assert.equal(d.at, stop, 'waits at the station before');
    last = d.m;
  }
  assert.ok(top > 5 && last > train.calls[stop].m + 2000, 'it leaves');
  assert.ok(Math.abs(fleet.lateAt(r, train.calls[stop].dep + 1) - 2400) < 90, 'as late as it waited');
  console.log('復駛：從等候的車站開出，沒有瞬移，晚 40 分照實保留');
}

// T5, T11: no more reports: every train goes on as late as it was; a new page that knows the last board puts them in the same places
{
  const day = days.find((d) => d.date === '20261226')!,
    runs = runsOf(day.trains.values()),
    t0 = secOf('19:00'),
    // in the middle of trouble nobody makes up time
    a = fleetOf(runs, { free: () => false }),
    b = fleetOf(runs, { free: () => false }),
    feed = (f: Fleet<Run>) => {
      for (const r of runs) {
        const x = (day.reports.get(r.key) ?? []).findLast((x) => x.t <= t0);
        if (x && x.t > t0 - 900) f.report(r, x);
      }
    },
    late = () => runs.filter((r) => (a.fact(r)?.late ?? 0) >= 600);
  feed(a);
  for (let t = t0; t <= t0 + 1800; t += 1) {
    a.frame(t * 1000);
    for (const r of late()) a.at(r, t);
  }
  feed(b);
  b.frame((t0 + 1800) * 1000);
  const off = late()
    .filter((r) => r.train.end > t0 + 1800)
    .map((r) => Math.abs(a.at(r, t0 + 1800).m - b.at(r, t0 + 1800).m) / 1000);
  assert.ok(
    late().every((r) => a.lateAt(r, r.train.end) >= 540 || r.train.end < t0),
    'still late at the end of the run',
  );
  console.log(`斷線 30 分後重新整理：${off.length} 班晚點的車，前後位置中位數差 ${pct(off, 0.5).toFixed(2)} 公里`);
  assert.ok(pct(off, 0.5) < 0.5);
}

// Nobody reports anything on an ordinary day: the trains do not hold each other up beyond what the timetable's own meets can explain
{
  const runs = runsOf(days.find((d) => d.date === '20261224')!.trains.values()),
    fleet = fleetOf(runs),
    held = new Set<string>();
  for (let t = secOf('16:30'); t <= secOf('18:30'); t += 1) {
    fleet.frame(t * 1000);
    for (const r of runs) {
      if (!fleet.drawn(r) && (t < r.train.start - 1800 || t > r.train.end + 120)) continue;
      if (t - fleet.at(r, t).t > 120 && t < r.train.end) held.add(r.key);
    }
  }
  console.log(`沒有任何回報的兩小時：${held.size} 班因單線會車晚 2 分以上（${[...held].join('、')}）`);
  assert.ok(held.size <= 6);
}
