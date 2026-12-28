// The record of past days bought from TDX: read into the short form the page takes, and never at the expense of the live data. No point is spent here.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { affordable, covered, newest, price } from '../../pipeline/src/fetch-ran.ts';
import { readDelays, toRan } from '../../pipeline/src/ran.ts';
import { HISTORY, HUB } from '../../shared/config.ts';
import { Log, type Ran } from '../../shared/ran.ts';

const HEAD = 'TrainNo,StationID,StationName_Zh_tw,StationName_En,DelayTime,SrcUpdateTime,UpdateTime\n',
  row = (no: string, at: string, station: string, late: number) =>
    `"${no}","${station}","站","Station",${late},2026-12-24T${at}+08:00,2026-12-24T${at}+08:00\n`;
{
  const got = readDelays(
    HEAD + row('133', '14:00:12', '1000', 0) + row('133', '14:01:20', '1000', 1) + row('133', '14:20:00', '1080', 3),
  );
  assert.deepEqual([...got.keys()], ['20261224']);
  const ran = toRan('20261224', got.get('20261224')!),
    log = new Log();
  assert.ok(ran.full);
  log.hours(ran.hours);
  const l = log.by.get('133')!;
  assert.deepEqual(
    l.map((x) => [x.station, x.delay]),
    [
      ['1000', 0],
      ['1000', 1],
      ['1080', 3],
    ],
  );
  assert.ok(Math.abs(l[0].t - (14 * 3600 + 12)) <= 2);
}
{
  // points: nothing early in the month or when the live data have used their share; never more than its part of the month
  assert.equal(affordable(8, 0, 0, '2026-12-01'), 0);
  // the day before is not there yet in the small hours
  assert.equal(newest(Date.parse('2026-12-28T04:20:00+08:00')), 2);
  assert.equal(newest(Date.parse('2026-12-28T13:10:00+08:00')), 1);
  assert.ok(affordable(8, 0.06, 0.4, '2026-12-27') >= HISTORY.together);
  assert.equal(affordable(8, HUB.points * 0.9, 0, '2026-12-27'), 0);
  assert.equal(affordable(1, 0, 0, '2026-12-27'), 0, 'one day waits for others');
  // a month in which half of the points go to the live data
  let spent = 0,
    bought = 0,
    missing = 0;
  for (let d = 1; d <= 30; d++) {
    missing = Math.min(HISTORY.back, missing + 1);
    const live = (HUB.points * 0.5 * d) / 30,
      n = affordable(missing, live, spent, `2026-11-${String(d).padStart(2, '0')}`);
    if (n) spent += price(n);
    bought += n;
    missing -= n;
    assert.ok(live + spent <= HUB.points * HUB.brake.most, `${d}: the live data are not left without`);
  }
  assert.ok(spent <= HUB.points * HISTORY.most && bought >= 5, `${bought} days for ${spent.toFixed(2)} points`);
  console.log(`一半點數給即時資料的月份：另外取得 ${bought} 天的實際運行，花 ${spent.toFixed(2)} 點`);
}
{
  // what is in the repository can be read, and covers its day
  const dir = new URL('../../data/ran/', import.meta.url),
    files = readdirSync(dir).filter((f) => /^\d{8}\.json$/.test(f));
  for (const f of files) {
    const ran = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Ran,
      log = new Log();
    assert.equal(ran.day, f.slice(0, 8));
    log.hours(ran.hours);
    assert.ok(log.by.size > 700, `${f}: ${log.by.size} trains`);
  }
  assert.equal(covered({ hours: {} }), 0);
  console.log(`倉庫裡有 ${files.length} 天的實際運行`);
}
