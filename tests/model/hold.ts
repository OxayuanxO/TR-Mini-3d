// Held or let go first: the rule against what dispatchers did on two days of trouble, and the habits learned from one of them on the other. (T24)
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { close, count, habit, habits, moments, none, type Moment } from '../../pipeline/src/holds.ts';
import { forHolding, held, RULE, type Habits } from '../../shared/model/hold.ts';
import { Log, type Ran } from '../../shared/ran.ts';
import { days, net } from './lib/boards.ts';
import { yards } from './lib/drive.ts';

// the longer it would stand, and the more would lie between the two further on, the less it is held; sooner if the next place is taken
for (const m of Object.keys(RULE) as (keyof typeof RULE)[]) {
  assert.ok(forHolding(m, 60, 120, false) > forHolding(m, 180, 120, false));
  assert.ok(forHolding(m, 60, 120, false) > forHolding(m, 60, 400, false));
  assert.ok(forHolding(m, 60, 120, true) > forHolding(m, 60, 120, false));
}
assert.ok(held('here', 60, 180, false, 0), 'where the timetable has it wait a train waits for one that is near');
assert.ok(!held('next', 180, 300, false, 0), 'and goes on where it would be passed in good time at the next place');
assert.ok(!held('none', 300, 900, false, 0));

const of = (date: string): Moment[] => {
  const file = new URL(`../data/ran-${date}.json.gz`, import.meta.url),
    log = new Log();
  log.hours((JSON.parse(gunzipSync(readFileSync(file)).toString()) as Ran).hours);
  return moments(net, yards, [...days.find((d) => d.date === date)!.trains.values()], log.by);
};
const right = (l: Moment[], h: Habits) =>
    l.filter((m) => held(m.meant, m.between, m.stand, m.busy, h[m.way] ?? 0) === m.held).length / l.length,
  told = new Map(['20261225', '20261226'].map((d) => [d, of(d)]));
for (const [day, other] of [
  ['20261225', '20261226'],
  ['20261226', '20261225'],
]) {
  const l = told.get(day)!,
    near = l.filter(close),
    h = none();
  assert.ok(l.length > 3000 && near.length > 800, `${l.length} ${near.length}`);
  assert.ok(count(h, other, told.get(other)!));
  assert.ok(!count(h, other, told.get(other)!), 'a day counts once');
  const plain = right(near, {}),
    learned = right(near, habits(h));
  console.log(
    `${day}：${near.length} 次難以決定的，規則猜中 ${(plain * 100).toFixed(1)}%，加上另一天學到的習慣 ${(learned * 100).toFixed(1)}%`,
  );
  assert.ok(plain > 0.88, 'the rule');
  assert.ok(learned >= plain - 0.003, 'one other day does no harm');
}
// as often as the rule expects: no habit; always, and never: one, but not beyond all measure
assert.ok(Math.abs(habit({ 0: [40, 20] })) < 0.05);
assert.ok(habit({ 0: [40, 40] }) > 1 && habit({ 0: [4000, 4000] }) <= 2.5);
assert.ok(habit({ 0: [40, 0] }) < -1);
{
  // counts fade: a year without a train and the way is forgotten
  const h = none();
  count(h, '20260101', told.get('20261226')!);
  for (let n = 0; n < 365; n++) count(h, `x${String(n).padStart(3, '0')}`, []);
  assert.equal(Object.keys(habits(h)).length, 0);
  assert.ok(h.days.length <= 60);
}
