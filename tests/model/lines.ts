// The lines with single track (T9): a whole day on each, a third of the trains 3 to 30 minutes late. One process for each line, side by side.
import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { clash, fleetOf, runsOf, type At } from './lib/all.ts';
import { days } from './lib/boards.ts';

const lines: Record<string, string> = {
  集集線: '3432',
  平溪線: '7332',
  臺東線: '7000',
  南迴線: '5190',
  海線: '2130',
  內灣線: '1204',
};
const STEP = 2;

function run(name: string) {
  const list = [...days.find((d) => d.date === '20261224')!.trains.values()],
    runs = runsOf(list.filter((t) => t.calls.some((c) => c.c === lines[name]))),
    meets = new Set<string>(),
    through = new Set<string>();
  let waited = 0;
  assert.ok(runs.length >= 4, name);
  for (const min of [3, 7, 12, 20, 30]) {
    const fleet = fleetOf(runs),
      w = new Set<string>();
    // every third train is late
    runs.forEach((r, i) => {
      if (i % 3 === 0)
        fleet.report(r, { t: r.train.start + min * 60, station: r.train.calls[0].c, status: 1, delay: min });
    });
    for (let t = 6 * 3600; t < 23 * 3600; t += STEP) {
      fleet.frame(t * 1000);
      const at: At[] = [];
      for (const r of runs) {
        const late = fleet.fact(r)?.late ?? 0;
        if (t < r.train.start - 60 || (!fleet.drawn(r) && t - late > r.train.end + 60)) continue;
        const d = fleet.at(r, t);
        if (d.at === r.train.calls.length - 1) continue;
        at.push({ r, m: d.m });
        if (fleet.waits(r)) w.add(r.key);
      }
      const n = meets.size;
      if (t % 10 === 0) clash(at, meets, through);
      if (process.argv[3] && meets.size > n)
        console.log(
          new Date(t * 1000).toISOString().slice(11, 19),
          min,
          [...meets].at(-1),
          at
            .filter((x) => [...meets].at(-1)!.split('/').includes(x.r.key))
            .map(
              (x) =>
                `${x.r.key} ${x.r.train.calls.findLast((c) => c.m <= x.m)!.c} ${x.m | 0} late ${fleet.fact(x.r)?.late ?? 0}`,
            ),
        );
    }
    waited += w.size;
  }
  console.log(`${name} ${runs.length} 班，三分之一晚 3 到 30 分：站間交會 ${meets.size} 組，讓車 ${waited} 次`);
  assert.equal(meets.size, 0, [...meets].join());
}

if (process.argv[2]) run(process.argv[2]);
else {
  const out = await Promise.all(
    Object.keys(lines).map(
      (name) =>
        new Promise<boolean>((done) =>
          execFile(process.execPath, [import.meta.filename, name], (err, text, bad) => {
            process.stdout.write(text + (err ? bad : ''));
            done(!err);
          }),
        ),
    ),
  );
  assert.ok(out.every(Boolean), 'no two trains meet on single track');
}
