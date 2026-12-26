// Two speeds and the monthly brake (T13 of docs/v2/model.md): the recorded days, a whole month for five ways of being looked at, and an old notice.
import { strict as assert } from 'node:assert';
import { HUB } from '../../shared/config.ts';
import type { Board } from '../../shared/tdx.ts';
import { COST, daysLeft, pace, seen, ahead, type Watched } from '../../worker/budget.ts';
import { crowded, mood, told, type Mood } from '../../worker/mode.ts';
import { days, secOf } from '../model/lib/boards.ts';
import { at, onTime, places, setup } from './lib/fake.ts';

{
  // the recorded days, every five minutes: what the board said then
  const share: Record<string, number[]> = {};
  for (const day of days) {
    const all = [...day.reports].flatMap(([no, reps]) => reps.map((r) => ({ no, ...r }))).sort((a, b) => a.t - b.t);
    if (!all.length) continue;
    const mid = at(`${day.date.slice(0, 4)}-${day.date.slice(4, 6)}-${day.date.slice(6)}T00:00:00`),
      trains: Board['trains'] = {};
    let k = 0,
      m: Mood | undefined,
      first = 0;
    const on: [number, boolean][] = [];
    for (let t = Math.ceil(all[0].t / 300) * 300; t <= all.at(-1)!.t; t += m?.mode === 'trouble' ? 120 : 300) {
      let news = 0;
      for (; k < all.length && all[k].t <= t; k++, news++)
        trains[all[k].no] = {
          station: all[k].station,
          status: all[k].status,
          delay: all[k].delay,
          seen: mid + all[k].t * 1000,
        };
      const b = { at: mid + t * 1000, trains, platforms: {} },
        heard = Object.values(trains).filter((x) => b.at - x.seen! < HUB.trouble.heard).length;
      if (heard < 40) continue; // nothing was recorded around then
      m = mood(m, crowded(b, places), news > 0, b.at);
      if (!first && m.mode === 'trouble') first = on.length;
      on.push([t, m.mode === 'trouble']);
    }
    if (on.length < 5) continue;
    const before = on.filter(([t]) => t < secOf('18:00')),
      part = (l: [number, boolean][]) => l.filter(([, x]) => x).length / Math.max(1, l.length);
    share[day.date] = [part(on), part(before), first];
  }
  console.log('share of the day in trouble, before 18:00, boards until it is noticed', share);
  assert.equal(share['20261220'][0], 0);
  assert.equal(share['20261224'][1], 0);
  assert.ok(share['20261225'][0] > 0.9 && share['20261225'][2] <= 2);
  assert.ok(share['20261226'][0] > 0.9 && share['20261226'][2] <= 2);
}
{
  // up at once, down after three clear boards and a quarter of an hour
  let m = mood(undefined, true, true, 0);
  assert.equal(m.mode, 'trouble');
  for (let i = 1; i <= 7; i++) m = mood(m, false, true, i * 120_000);
  assert.equal(m.mode, 'trouble');
  assert.equal(mood(m, false, true, 16 * 60_000).mode, 'calm');
  let slow = mood(undefined, true, true, 0);
  slow = mood(slow, false, true, 20 * 60_000);
  assert.equal(slow.mode, 'trouble');
}
{
  // a notice that has hung there since the morning does not keep up the speed; its words have to be of trouble
  const now = at('2026-12-26T18:00:00'),
    row = (hours: number, text: string, level = '') => [
      { line: '', place: '甲-乙', text, expect: '', level, at: now / 1000 - hours * 3600 },
    ],
    closed = '受事故影響，甲站至乙站間雙向不通';
  assert.equal(told(row(1, closed), [], [], now), true);
  assert.equal(told(row(5, closed), [], [], now), false);
  assert.equal(told(row(1, '甲站至乙站間已恢復雙線行車', '恢復正常 (Resume)'), [], [], now), false);
  assert.equal(told([], [{ id: '1', title: '臺鐵便當節', text: '', url: '', at: now / 1000 }], [], now), false);
}
{
  // whole months. Trouble on four evenings of five hours each; TDX's points must do for all of it
  const habits: [string, (m: number) => boolean][] = [
    ['2 小時', (m) => (m >= 450 && m < 510) || (m >= 1080 && m < 1140)],
    ['4 小時', (m) => (m >= 420 && m < 540) || (m >= 1020 && m < 1140)],
    ['6 小時', (m) => (m >= 420 && m < 600) || (m >= 1020 && m < 1200)],
    ['12 小時', (m) => m >= 480 && m < 1200],
    ['整天', (m) => m >= 285],
  ];
  const bad = new Set([5, 12, 18, 27]);
  for (const alone of [false, true])
    for (const [name, looks] of habits) {
      let used = 0,
        w: Watched | undefined,
        dark = 0,
        minutes = 0;
      const gaps = { calm: [] as number[], trouble: [] as number[] },
        slowest = { cancels: 0, alerts: 0 };
      for (let d = 1; d <= 31; d++) {
        const day = `2027-01-${String(d).padStart(2, '0')}`,
          last = { board: -1e9, cancels: -1e9, alerts: -1e9, high: -1e9, copy: -1e9 };
        let today = 0;
        for (let m = 0; m < 1440; m++) {
          if (!looks(m)) continue;
          minutes++;
          w = seen(w, day, (d * 1440 + m) * 60_000);
          const mode = bad.has(d) && m >= 1020 && m < 1320 ? 'trouble' : 'calm',
            p = pace(mode, { of: 3, used, today, days: daysLeft(day) }, ahead(w), alone),
            due = (k: keyof typeof last, ms: number | null, cost: number) => {
              if (ms === null || m - last[k] < ms / 60_000 - 0.01) return false;
              if (k === 'board' && m - last[k] < 120) gaps[mode].push(m - last[k]);
              last[k] = m;
              used += cost;
              if (mode === 'calm') today += cost;
              return true;
            };
          due('board', p.board, COST.board);
          due('cancels', p.cancels, COST.small);
          due('alerts', p.alerts, COST.small);
          if (alone) due('copy', p.copy, COST.small);
          if (mode === 'trouble' && p.board !== null) due('high', HUB.highSpeed, COST.small);
          if (p.board === null) dark++;
          else if (mode === 'calm' && p.slow) {
            slowest.cancels = Math.max(slowest.cancels, p.cancels! / 60_000);
            slowest.alerts = Math.max(slowest.alerts, p.alerts! / 60_000);
          }
        }
      }
      const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      console.log(
        `${alone ? '只剩 TDX' : '官網可讀'} ${name}: ${used.toFixed(2)} 點, 平常 ${mean(gaps.calm).toFixed(1)} 分, 事故 ${mean(gaps.trouble).toFixed(1)} 分, 沒有看板的時間 ${((100 * dark) / minutes).toFixed(1)}%`,
      );
      assert.ok(used <= 3 * HUB.brake.most + 0.01, `${name} ${used}`);
      assert.ok(mean(gaps.trouble) <= 5.01, 'trouble never slower than five minutes');
      if (!alone && name !== '整天') assert.ok(dark / minutes < 0.02, `${name}: dark for ${dark} min`);
      if (name === '2 小時') assert.ok(mean(gaps.calm) <= 5.6);
    }
  // with points to spare nothing is slowed
  const rich = pace('calm', { of: 200, used: 20, today: 1, days: 20 }, 900);
  assert.equal(rich.board, HUB.board.calm);
  assert.equal(rich.slow, false);
}
{
  // the desk itself through three days that are looked at all day, at the end of a month with little left
  const w = setup('2027-01-29T06:00:00');
  w.shelf.set('usage-main', JSON.stringify({ month: '2027-01', calls: 3600, bytes: 40e6 }));
  w.reply.board = (_, __, now) => [200, onTime(now)];
  const states = new Set<string>();
  for (let d = 0; d < 3; d++) {
    await w.watch(17 * 60, (a) => states.add(a.state));
    w.now += 7 * 3600e3;
  }
  const u = JSON.parse(w.shelf.get('usage-main')!) as { month: string; calls: number; bytes: number };
  if (u.month === '2027-01') assert.ok(u.calls / 1500 + u.bytes / 150e6 <= 2.86, `${u.calls / 1500 + u.bytes / 150e6}`);
  assert.ok(states.has('budget'));
  // the first of the next month: counted from nothing, and delays again
  w.now = at('2027-02-01T08:00:00');
  await w.watch(15, (a) => assert.ok(w.now / 1000 - a.got < 1900 && a.state !== 'off'));
  const next = JSON.parse(w.shelf.get('usage-main')!) as { month: string; calls: number };
  assert.ok(next.month === '2027-02' && next.calls < 12);
}
console.log('points: ok');
