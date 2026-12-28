// How long a train that stands among others goes on standing: read off how fast trains get away there at the moment. (T25)
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { going, stints, type Stint } from '../../shared/model/outlook.ts';
import { Log, type Ran, type Report } from '../../shared/ran.ts';
import { net } from './lib/boards.ts';

const at = (min: number, station: string, delay: number): Report => ({ t: min * 60, station, status: 2, delay });
{
  // stood from minute 10 to 20 with a growing delay, then was reported further on; a stop by the timetable is none
  const l = [at(8, 'A', 2), at(9, 'B', 2), at(10, 'B', 2)];
  for (let m = 11; m <= 20; m++) l.push(at(m, 'B', m - 8));
  assert.deepEqual(stints(l), [{ station: 'B', from: 13 * 60, to: 20 * 60, gone: false }], 'still there');
  assert.deepEqual(stints([...l, at(24, 'C', 12)]), [{ station: 'B', from: 13 * 60, to: 20 * 60, gone: true }]);
  assert.deepEqual(stints([at(1, 'A', 3), at(2, 'A', 3), at(3, 'A', 3), at(9, 'A', 3)]), []);
  assert.deepEqual(stints([l[0], l[1], l[2], l.at(-1)!]), stints(l), 'nothing taken down in between: the delay tells');
  assert.equal(stints([...l, at(40, 'B', 13)])[0].to, 20 * 60, 'a silence in which it did not grow later ends it');
}
{
  const near = new Set(['A', 'B']),
    now = 10 * 3600,
    stand = (from: number, to: number, gone: boolean, station = 'A'): Stint => ({
      station,
      from: now - from * 60,
      to: now - to * 60,
      gone,
    }),
    none = going([], near, now) / 60,
    quick = going(
      Array.from({ length: 8 }, (_, n) => stand(20 + n, 16 + n, true)),
      near,
      now,
    ),
    shut = going(
      Array.from({ length: 4 }, () => stand(50, 0, false)),
      near,
      now,
    );
  assert.ok(none > 4 && none < 8, `nothing known yet: ${none}`);
  assert.ok(quick < none * 60, 'they get away: soon');
  assert.ok(shut > 40 * 60 && shut <= 3600, 'nobody gets away: long, but not for ever');
  assert.equal(
    going([stand(50, 0, false, 'Z'), stand(200, 150, true)], near, now) / 60,
    none,
    'elsewhere, or long ago',
  );
}
const wide = (c: string) => {
  const s = new Set([c]);
  for (let n = 0, edge = [c]; n < 4; n++)
    for (const x of (edge = edge.flatMap((e) => net.neighbours(e)).filter((e) => !s.has(e)))) s.add(x);
  return s;
};
for (const day of ['20261225', '20261226']) {
  // on two real days, one of them with a derailment: nearer the truth than by the time it has stood already
  const log = new Log();
  log.hours(
    (JSON.parse(gunzipSync(readFileSync(new URL(`../data/ran-${day}.json.gz`, import.meta.url))).toString()) as Ran)
      .hours,
  );
  const all = [...log.by.values()].flatMap(stints);
  let n = 0,
    off = 0,
    before = 0;
  for (const x of all) {
    if (!x.gone) continue;
    const near = wide(x.station);
    for (let t = x.from; t < x.to; t += 240) {
      const known = all.filter((o) => o.from <= t).map((o) => (o.to > t ? { ...o, to: t, gone: false } : o));
      if (known.filter((o) => o !== x && near.has(o.station) && o.to >= t - 180 && o.from < t - 60).length < 3)
        continue;
      const rest = x.to - t;
      n++;
      off += Math.abs(going(known, near, t) - rest);
      before += Math.abs(1.3 * (t - x.from + 180) - rest);
    }
  }
  console.log(
    `${day}：${n} 個時刻，還要停多久平均差 ${(off / n / 60).toFixed(1)} 分，照已停多久推算是 ${(before / n / 60).toFixed(1)} 分`,
  );
  assert.ok(n > 20 && off < before * 0.8, `${n} ${off / before}`);
}
