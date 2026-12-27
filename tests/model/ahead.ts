// Late trains among each other, on two days of trouble as TDX has them minute by minute: with the look-ahead (who waits for whom, and where) the trains
// drawn must be nearer to where they really were than by their delays alone. And going back in time shows them where they were reported. (T22, T23)
import { strict as assert } from 'node:assert';
import { lastCall, least, wasAt, wasLate, wayOf } from '../../shared/model/past.ts';
import { stands } from '../../shared/model/outlook.ts';
import { clash } from './lib/all.ts';
import { mean } from './lib/boards.ts';
import { drive, really, record } from './lib/drive.ts';
import { gain } from './lib/play.ts';

const sec = (h: number, m = 0) => h * 3600 + m * 60;
for (const [date, from, to] of [
  ['20261226', sec(19), sec(19, 40)],
  ['20261225', sec(18), sec(18, 40)],
] as const) {
  const told = record(date),
    got = [false, true].map((look) => {
      const all: number[] = [],
        late: number[] = [],
        meets = new Set<string>(),
        through = new Set<string>();
      drive(told, from, to, look, ({ t, at }) => {
        if (t % 10 === 0) clash(at, meets, through);
        if (t % 60 || t < from + 300) return;
        for (const x of at) {
          const w = told.ways.get(x.r.key)!;
          if (t < w.sec[0] || t > w.sec.at(-1)!) continue;
          const e = Math.abs(really(x.r, w, t) - x.m) / 1000,
            k = w.sec.findLastIndex((q) => q <= t);
          all.push(e);
          if (w.sec[k] - w.t[k] >= 600) late.push(e);
        }
      });
      return { all: mean(all), late: mean(late), meets: meets.size, through: through.size };
    }),
    [plain, look] = got;
  console.log(
    `${date} ${from / 3600} 時起 40 分：平均差 ${plain.all.toFixed(2)}→${look.all.toFixed(2)} 公里，晚 10 分以上的車 ${plain.late.toFixed(2)}→${look.late.toFixed(2)}`,
  );
  assert.equal(look.through, 0, 'none runs through another');
  assert.ok(look.meets <= plain.meets + 1, 'none meets another on a single track');
  assert.ok(look.all <= plain.all + 0.02, 'no worse than by the delays alone');
  if (date === '20261226')
    assert.ok(look.late <= plain.late * 0.75, 'a quarter better for late trains on the worst day');
}
{
  // going back: at the second of a report the train is where the report has it, and it never runs backwards
  const { runs, ways, day } = record('20261226');
  let n = 0,
    off = 0;
  for (const r of runs) {
    const w = ways.get(r.key)!,
      g = gain(r.train);
    let was = -Infinity;
    for (let t = w.sec[0] - 600; t < w.sec.at(-1)! + 1200; t += 30) {
      const at = wasAt(w, g, t);
      assert.ok(at >= was - 1e-6, `${r.key} goes back`);
      was = at;
    }
    w.sec.forEach((s, i) => assert.ok(Math.abs(wasAt(w, g, s) - w.t[i]) < 1e-6, `${r.key}: where it was reported`));
    for (const [i, c] of r.train.calls.entries()) {
      if (c.arr < w.t[0] || i > lastCall(r.train, w)) continue;
      const come = c.arr + wasLate(w, g, c.arr),
        go = c.dep + wasLate(w, g, c.dep, true);
      n++;
      if (go < come - 1) off++;
      assert.ok(
        Math.abs(wasAt(w, g, come + 0.01) - c.arr) < 60 || wasAt(w, g, come) >= c.arr - 1,
        `${r.key} at ${c.c}`,
      );
    }
  }
  assert.equal(off, 0, 'none leaves before it came');
  // nothing tells the board of a train that leaves on the wrong track: "still there", until it turns up further on. It left in time to be there.
  const r = runs.find((x) => x.train.calls.length > 20)!,
    c = r.train.calls,
    a = c.findIndex((x, i) => i > 4 && !x.pass),
    b = c.findIndex((x) => x.arr > c[a].dep + 1200),
    need = least(r.train, c[a].dep, c[b].arr),
    say = (t: number, i: number) => ({
      t,
      station: c[i].c,
      status: 2,
      delay: Math.max(0, Math.round((t - (i === a ? c[a].dep : c[b].arr)) / 60)),
    }),
    came = c[a].arr,
    there = came + 3600,
    w = wayOf(r.train, [...Array.from({ length: 60 }, (_, m) => say(came + m * 60, a)), say(there, b)])!,
    left = c[a].dep + wasLate(w, gain(r.train), c[a].dep, true);
  assert.ok(need > 900 && need < c[b].arr - c[a].dep, 'faster than the timetable, but not by much');
  assert.ok(Math.abs(left - (there - need)) < 60, 'left as late as it could have');
  assert.ok(Math.abs(c[b].arr + wasLate(w, gain(r.train), c[b].arr) - there) < 60, 'and came when it was reported');
  assert.ok(day.trains.size > 700);
  console.log(`往回看：${runs.length} 班、${n} 個到開時刻與臺鐵當天的回報一致`);
}
{
  // standing is two minutes and two more minutes late at the same station, not a train that leaves a little late
  const at = (t: number, station: string, delay: number) => ({ t, station, status: 2, delay });
  assert.equal(stands([at(0, '1000', 3), at(60, '1000', 4)], 80), false);
  assert.equal(stands([at(0, '1000', 3), at(60, '1000', 4), at(150, '1000', 5)], 160), true);
  assert.equal(stands([at(0, '1000', 3), at(60, '1000', 4), at(150, '1000', 5), at(500, '1010', 5)], 510), false);
}
