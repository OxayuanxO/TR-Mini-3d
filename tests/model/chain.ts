// A late train makes the next one late that runs with its cars: how late, and that the trains are drawn so.
import assert from 'node:assert/strict';
import { Fleet } from '../../shared/model/fleet.ts';
import { leaves } from '../../shared/model/chain.ts';
import { days, floor, kind } from './lib/boards.ts';

const m = (h: number, min: number) => (h * 60 + min) * 60;
// 2026-12-27: what the board said of these trains afterwards was 40, 6 and 23 minutes
assert.equal(leaves(m(9, 3), 51 * 60, m(9, 24)), 36 * 60, '3713 to 3716 at 沙崙');
assert.equal(leaves(m(8, 40), 24 * 60, m(9, 5)), 5 * 60, '2138 to 3187 at 三義');
assert.equal(leaves(m(10, 15), 40 * 60, m(10, 32)), 29 * 60, '3716 to 3725 at 善化');
assert.equal(leaves(m(10, 0), 20 * 60, m(10, 40)), 0, 'time enough to turn');
assert.equal(leaves(m(10, 0), 0, m(10, 3)), 0, 'a short turn of the timetable is no delay');
assert.equal(leaves(m(10, 0), 7 * 60, m(10, 4)), 7 * 60, 'nor does it get longer');
assert.equal(leaves(m(18, 0), 88 * 60, m(18, 19)), 0, 'so late that other cars go: 3208 and 3287 on 2026-12-26');
assert.equal(leaves(m(10, 0), 60 * 60, m(9, 50)), 0, 'not the train before it');

// the fleet: held back until its cars are there, and by the board from its first word on
const train = [...days[2].trains.values()].find((t) => t.start > 36000 && t.start < 50000 && t.calls.length > 10)!,
  run = { key: 'a', train };
let guess = 1800;
const fleet = new Fleet({ floor: () => floor[kind(train)], guess: () => guess }, null);
fleet.frame(1000);
assert(fleet.at(run, train.start + 1200).t < train.start, 'not there yet: its cars are still under way');
fleet.clear();
fleet.frame(20000);
const t = fleet.at(run, train.start + 2400).t;
assert(Math.abs(t - train.start - 600) < 90, `ten minutes under way, not forty (${t - train.start})`);
assert.equal(fleet.lateAt(run, train.start), 1800);
fleet.report(run, { t: train.start + 2400, station: train.calls[0].c, status: 2, delay: 35 });
assert(fleet.lateAt(run, train.start) > 1900, 'what the board says counts, not the guess');
guess = 0;
fleet.forget();
assert.equal(fleet.lateAt(run, train.start), 0);
console.log('late cars, late next train: ok');
