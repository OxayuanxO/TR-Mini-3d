// What the train page says a train is doing, checked over whole days against the timetable itself, with and without delays.
import { strict as assert } from 'node:assert';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, trainsOf } from '../../pipeline/src/plan.ts';
import { events, type Event } from '../../shared/model/events.ts';
import { hms, locate } from '../../shared/model/engine.ts';
import { briefOf, doingOf, dueOf, inText, kmText, waitsOf, type Seen } from '../../web/src/core/doing.ts';
import type { Run } from '../../web/src/core/data.ts';

const days = loadDays(),
  day = days.findLast((d) => d.date <= '20261220') ?? days.at(-1)!,
  trains = trainsOf(day.versions.at(-1)!),
  runs = trains.map((train): Run => ({ key: `${day.date}/${train.no}`, date: day.date, train, kind: 'local' })),
  list = events(net, trains),
  of = new Map<string, Event[]>();
for (const e of list)
  for (const i of [e.wait, e.go]) (of.get(trains[i].no) ?? of.set(trains[i].no, []).get(trains[i].no)!).push(e);
/** The app as far as these functions look at it. Delays in minutes by train number; cuts as the first cancelled call. */
const late = new Map<string, number>(),
  cut = new Map<string, number>(),
  begin = new Map<string, number>(),
  off = new Set<string>(),
  lost = new Set<string>(),
  clock = { date: day.date, sec: 0 },
  min = (r: Run) => late.get(r.train.no) ?? 0;
const app: Seen = {
  clock,
  name: (c: string) => net.stations.get(c)!.n,
  delayOf: (r: Run) => min(r) * 60,
  data: { events: () => ({ runs, list, of }) },
  control: {
    fromAt: (r: Run) => begin.get(r.train.no) ?? 0,
    cutAt: (r: Run) => cut.get(r.train.no) ?? -1,
    cancelled: (r: Run) => off.has(r.train.no),
    ended: () => false,
    held: () => false,
    unsure: () => 0,
    stuckNow: () => false,
    speedOf: () => undefined,
    lateAt: (r: Run) => min(r) * 60,
    rangeAt: () => null,
    lateMinutes: min,
    reported: (r: Run) => late.has(r.train.no),
    openAt: (r: Run) => (lost.has(r.train.no) ? '沒有更新' : ''),
  },
};

// every train, every seven minutes of the day: the next stop is the first one the timetable still has ahead, its time is the timetable's
let looks = 0,
  standing = 0,
  waiting = 0;
for (let sec = 18000; sec < 86400; sec += 420) {
  clock.sec = sec;
  for (const r of runs) {
    if (sec < r.train.start - 600 || sec > r.train.end + 600) continue;
    const d = doingOf(app, r),
      { calls } = r.train,
      w = locate(r.train, sec);
    looks++;
    if (!w) {
      assert.equal(d.phase, sec < r.train.start ? 'before' : 'done');
      continue;
    }
    assert.ok(d.phase === 'run' || d.phase === 'stop');
    const want = calls.findIndex((c, i) => !c.pass && i > (w.kind === 'run' ? w.from : w.at));
    assert.equal(d.nexts[0] ?? -1, want, `${r.train.no} ${hms(sec)}`);
    if (want >= 0) {
      const t = dueOf(app, r, d, want, 'arr');
      assert.deepEqual([t.plan, t.est, t.open], [hms(calls[want].arr), null, false]);
      assert.ok(t.left >= -60 && d.m <= calls[want].m + 1);
    }
    if (d.phase === 'stop') {
      standing++;
      assert.equal(d.kmh, 0);
      const own = waitsOf(app, r, d);
      for (const x of own) {
        waiting++;
        assert.ok(x.text[1].startsWith(x.other.train.no) && x.e.c === calls[d.at].c);
      }
    }
    const text = briefOf(app, r, d);
    assert.ok(text && !/undefined|NaN|null/.test(text), `${r.train.no} ${text}`);
  }
}
assert.ok(looks > 5000 && standing > 500 && waiting > 20, `${looks} ${standing} ${waiting}`);

// one real overtake: what the waiting train says before, during and after it, and when the other one runs late
const e = list.find(
    (x) =>
      x.kind === 'overtake' &&
      x.sure &&
      locate(trains[x.wait], trains[x.wait].calls[x.wi].arr - 40)?.kind === 'run' &&
      x.secs >= 300 &&
      trains[x.go].calls[x.gi].dep - trains[x.go].calls[x.gi].arr >= 30 &&
      trains[x.wait].calls[x.wi].dep - trains[x.go].calls[x.gi].dep > 60,
  )!,
  P = runs[e.wait],
  Q = runs[e.go],
  p = P.train.calls[e.wi],
  q = Q.train.calls[e.gi];
const says = (sec: number) => {
  clock.sec = sec;
  const d = doingOf(app, P);
  return waitsOf(app, P, d)
    .filter((x) => x.e === e)
    .map((x) => x.text.join(''))
    .join();
};
assert.match(says(p.arr - 40), new RegExp(`接著在${app.name(e.c)}待避 ${Q.train.no} 次，約停`));
assert.equal(says((p.arr + Math.max(p.arr, q.arr)) / 2), `正在待避 ${Q.train.no} 次，預計 ${hms(q.arr)} 到`);
assert.equal(says(q.dep + 30), `${Q.train.no} 次已經先走`);
late.set(Q.train.no, 60);
assert.match(says(p.dep - 20), /原訂在這裡讓 \d+ 次先走，但它晚 60 分/);
off.add(Q.train.no);
assert.equal(says(p.dep - 20), '');
off.clear();
late.clear();

// a late train: times ahead move by its delay, those behind it stay as printed; a lost one promises nothing; a shortened one ends early
const r = runs.find((x) => x.train.calls.filter((c) => !c.pass).length > 12)!,
  { calls } = r.train,
  stops = calls.flatMap((c, i) => (c.pass ? [] : [i])),
  [s3, s4, s8] = [stops[3], stops[4], stops[8]];
late.set(r.train.no, 7);
clock.sec = calls[s3].arr + 7 * 60 + Math.min(10, (calls[s3].dep - calls[s3].arr) / 2);
let d = doingOf(app, r);
assert.equal(d.at, s3);
assert.equal(dueOf(app, r, d, s3, 'arr').est, null);
assert.deepEqual(
  [dueOf(app, r, d, s4, 'arr').plan, dueOf(app, r, d, s4, 'arr').est],
  [hms(calls[s4].arr), hms(calls[s4].arr + 420)],
);
assert.match(briefOf(app, r, d), /晚 7 分/);
cut.set(r.train.no, s8);
d = doingOf(app, r);
assert.ok(d.nexts.every((i) => i < s8));
assert.equal(dueOf(app, r, d, s8, 'arr').est, null);
cut.clear();
lost.add(r.train.no);
assert.ok(dueOf(app, r, d, s4, 'arr').open);
lost.clear();
// a run that begins further along: not on its way before it gets there, and what lies before is not promised
begin.set(r.train.no, s8);
late.clear();
clock.sec = calls[s4].dep;
d = doingOf(app, r);
assert.equal(d.phase, 'before');
assert.equal(d.nexts[0], s8);
assert.equal(dueOf(app, r, d, s4, 'arr').est, null);
assert.match(briefOf(app, r, d), new RegExp(`^${net.stations.get(calls[s8].c)!.n} `));
clock.sec = calls[s8].dep + 20;
d = doingOf(app, r);
assert.equal(d.phase, 'run');
assert.ok(d.nexts.every((i) => i > s8));
begin.clear();
clock.sec = calls[s3].arr;
clock.date = '19990101';
assert.equal(doingOf(app, r).phase, 'other');
off.add(r.train.no);
assert.equal(doingOf(app, r).phase, 'off');
assert.deepEqual(
  [inText(10, '即將到站'), inText(40, ''), inText(300, ''), inText(7500, '')],
  ['即將到站', '1 分鐘內', '約 5 分後', '約 2 小時 5 分後'],
);
assert.deepEqual([kmText(430), kmText(1234), kmText(18700)], ['450 公尺', '1.2 公里', '19 公里']);
console.log(
  `doing: ok (${looks} looks at ${runs.length} trains of ${day.date}, ${standing} standing, ${waiting} of them for another train)`,
);
