// Comparison, special-day and trip logic, checked against the archive by independent means.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { loadDays, loadPatterns } from './archive.ts';
import { trainsOf } from './plan.ts';
import { changeDates, datesIn, diff, plain, special, weekdays, type Days } from '../../shared/compare.ts';
import { CHANGE, trips, type Timed } from '../../shared/trip.ts';
import { hms } from '../../shared/engine.ts';
const patterns = loadPatterns() as never, list = loadDays(), days = Object.fromEntries(list.map((d) => [d.date, d.versions])) as unknown as Days;
const shift = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6) + n)).toISOString().slice(0, 10).replaceAll('-', '');
const all = list.map((d) => d.date), verbose = process.argv.includes('-v');
for (const [a, b] of [[all[2], all[3]], [all[10], all[17]]]) { // every train of both days is explained exactly once
  const A = days[a].at(-1)!, B = days[b].at(-1)!, d = diff(patterns, A, B), n = (k: string) => d.filter((x) => x.kind === k).length;
  assert.equal(A.trains.length - n('removed') + n('added'), B.trains.length);
  assert.equal(A.trains.filter((i) => B.trains.includes(i)).length, A.trains.length - n('removed') - n('changed'));
  for (const c of d) if (c.kind === 'changed') assert.ok(c.shift || c.plus!.length || c.minus!.length || c.cls || c.ends || JSON.stringify(c.a!.stops) === JSON.stringify(c.b!.stops) || c.a!.stops.some((s, i) => s.arr !== c.b!.stops[i].arr || s.dep !== c.b!.stops[i].dep), c.no);
  assert.equal(diff(patterns, A, A).length, 0);
}
const ch = changeDates(days, shift); if (verbose) console.log('change dates', ch);
for (const d of all) { const s = special(patterns, days, shift, d); const no = new Set(days[d].at(-1)!.trains.map((i) => plain(patterns, i).no)); for (const x of s.cancelled) assert.ok(!no.has(x.no), `${d} ${x.no}`); for (const x of [...s.extra, ...s.changed, ...s.weekly]) assert.ok(no.has(x.no)); if (verbose) console.log(d, 'extra', s.extra.length, 'cancelled', s.cancelled.map((x) => `${x.no}${x.official ? '*' : ''}`).join(), 'changed', s.changed.slice(0, 3).map((x) => x.no + x.why.slice(0, 3)).join() + '/' + s.changed.length, 'weekly', s.weekly.length, s.starts ?? ''); }
assert.deepEqual([...weekdays('逢週一、五至日行駛')], [1, 5, 6, 0]); assert.deepEqual([...weekdays('逢週六、日及例假日停駛')], [6, 0]);
assert.deepEqual([...datesIn('民國115年12月4、6、11-13日，民國116年1月2日行駛')], ['20261204', '20261206', '20261211', '20261212', '20261213', '20270102']);
// trips: the earliest arrival must agree with a plain connection scan, which works quite differently
const day = list.find((d) => d.date === '20261214') ?? list[2], trains = trainsOf(day.versions.at(-1)!), timed: Timed[] = trains.map((t) => ({ t, add: 0 }));
const links = trains.flatMap((t, x) => { const s = t.calls.filter((c) => !c.pass); return s.slice(1).map((c, i) => ({ x, from: s[i].c, to: c.c, dep: s[i].dep, arr: c.arr, k: i })); }).sort((p, q) => p.dep - q.dep || p.k - q.k);
const scan = (a: string, b: string, from: number) => { const at = new Map<string, number>(), on = new Set<number>(); for (const l of links) { if (l.dep < from) continue; if (on.has(l.x) || l.from === a || (at.get(l.from) ?? Infinity) + CHANGE <= l.dep) { on.add(l.x); if (l.arr < (at.get(l.to) ?? Infinity)) at.set(l.to, l.arr); } } return at.get(b) ?? Infinity; };
const codes = [...new Set(links.map((l) => l.from))].sort(); let seed = 7, same = 0, longer = 0; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
for (let q = 0; q < 300; q++) {
  const a = codes[rnd(codes.length)], b = codes[rnd(codes.length)], from = 18000 + rnd(50000); if (a === b) continue;
  const got = trips(timed, a, b, from), best = scan(a, b, from), direct = trains.filter((t) => { const s = t.calls.filter((c) => !c.pass), i = s.findIndex((c) => c.c === a); return i >= 0 && s[i].dep >= from && s.some((c, k) => k > i && c.c === b); }).length;
  assert.ok(got.filter((g) => g.rides.length === 1).length === direct, `${a}-${b} direct`);
  if ((got[0]?.arr ?? Infinity) === best) same++; else { assert.ok((got[0]?.arr ?? Infinity) > best); longer++; if (verbose) console.log('needs more than three changes', a, b, hms(from), hms(best)); }
  for (const g of got) g.rides.forEach((r, i) => { const c = trains[r.x].calls; assert.ok(!c[r.i].pass && !c[r.j].pass && r.j > r.i && (i === 0 ? c[r.i].c === a && r.dep >= from : c[r.i].c === trains[g.rides[i - 1].x].calls[g.rides[i - 1].j].c && r.dep >= g.rides[i - 1].arr + CHANGE)); if (i === g.rides.length - 1) assert.equal(c[r.j].c, b); });
}
assert.ok(longer <= 9, `${longer} of 300 searches miss the earliest arrival`);
const t0 = performance.now(), sample = trips(timed, '3300', '7335', 28800); console.log(`trips: ${same} searches agree, ${longer} need more changes; 臺中→平溪 ${(performance.now() - t0).toFixed(0)} ms`, sample.slice(0, 2).map((g) => `${g.rides.map((r) => trains[r.x].no).join('+')} ${hms(g.dep)}–${hms(g.arr)}`));
const fare = JSON.parse(readFileSync(new URL('../../data/fares/1000.json', import.meta.url), 'utf8')); assert.deepEqual(fare['3300'].slice(5), [164.6, 500, 386, 322, 174]); assert.deepEqual(fare['7000'].slice(0, 5), [194.3, 583, 450, 376, 206]);
console.log(`tools: ok (${all.length} days, ${ch.length} change dates)`);
