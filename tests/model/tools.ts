// Comparison, special-day and trip logic, checked against the archive by independent means.
import { cardFare } from '../../shared/fare.ts';
import { fromKeys, heard, zhuyin } from '../../shared/zhuyin.ts';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { loadDays, loadPatterns } from '../../pipeline/src/archive.ts';
import { trainsOf } from '../../pipeline/src/plan.ts';
import { changeDates, datesIn, diff, plain, special, weekdays, type Days } from '../../shared/compare.ts';
import { CHANGE, trips, type Timed } from '../../shared/trip.ts';
import { hms, locate } from '../../shared/model/engine.ts';
import { passes } from '../../shared/spotting.ts';
import { lit, riseSet, sun } from '../../shared/sun.ts';
import { FAR, JUMP, step, type Step } from '../../shared/model/pace.ts';
import { Clock } from '../../web/src/core/clock.ts';
import { away, facing, metres, ring, swing, zoomFor } from '../../shared/here.ts';
const patterns = loadPatterns() as never,
  list = loadDays(),
  days = Object.fromEntries(list.map((d) => [d.date, d.versions])) as unknown as Days;
const shift = (d: string, n: number) =>
  new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6) + n))
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', '');
const all = list.map((d) => d.date),
  verbose = process.argv.includes('-v');
for (const [a, b] of [
  [all[2], all[3]],
  [all[10], all[17]],
]) {
  // every train of both days is explained exactly once
  const A = days[a].at(-1)!,
    B = days[b].at(-1)!,
    d = diff(patterns, A, B),
    n = (k: string) => d.filter((x) => x.kind === k).length;
  assert.equal(A.trains.length - n('removed') + n('added'), B.trains.length);
  assert.equal(A.trains.filter((i) => B.trains.includes(i)).length, A.trains.length - n('removed') - n('changed'));
  for (const c of d)
    if (c.kind === 'changed')
      assert.ok(
        c.shift ||
          c.plus!.length ||
          c.minus!.length ||
          c.cls ||
          c.ends ||
          JSON.stringify(c.a!.stops) === JSON.stringify(c.b!.stops) ||
          c.a!.stops.some((s, i) => s.arr !== c.b!.stops[i].arr || s.dep !== c.b!.stops[i].dep),
        c.no,
      );
  assert.equal(diff(patterns, A, A).length, 0);
}
const ch = changeDates(days, shift);
if (verbose) console.log('change dates', ch);
for (const d of all) {
  const s = special(patterns, days, shift, d);
  const no = new Set(days[d].at(-1)!.trains.map((i) => plain(patterns, i).no));
  for (const x of s.cancelled) assert.ok(!no.has(x.no), `${d} ${x.no}`);
  for (const x of [...s.extra, ...s.changed, ...s.weekly]) assert.ok(no.has(x.no));
  if (verbose)
    console.log(
      d,
      'extra',
      s.extra.length,
      'cancelled',
      s.cancelled.map((x) => `${x.no}${x.official ? '*' : ''}`).join(),
      'changed',
      s.changed
        .slice(0, 3)
        .map((x) => x.no + x.why.slice(0, 3))
        .join() +
        '/' +
        s.changed.length,
      'weekly',
      s.weekly.length,
      s.starts ?? '',
    );
}
assert.deepEqual([...weekdays('逢週一、五至日行駛')], [1, 5, 6, 0]);
assert.deepEqual([...weekdays('逢週六、日及例假日停駛')], [6, 0]);
assert.deepEqual(
  [...datesIn('民國115年12月4、6、11-13日，民國116年1月2日行駛')],
  ['20261204', '20261206', '20261211', '20261212', '20261213', '20270102'],
);
// trips: the earliest arrival must agree with a plain connection scan, which works quite differently
const day = list.find((d) => d.date === '20261214') ?? list[2],
  trains = trainsOf(day.versions.at(-1)!),
  timed: Timed[] = trains.map((t) => ({ t, add: 0 }));
const links = trains
  .flatMap((t, x) => {
    const s = t.calls.filter((c) => !c.pass);
    return s.slice(1).map((c, i) => ({ x, from: s[i].c, to: c.c, dep: s[i].dep, arr: c.arr, k: i }));
  })
  .sort((p, q) => p.dep - q.dep || p.k - q.k);
const scan = (a: string, b: string, from: number) => {
  const at = new Map<string, number>(),
    on = new Set<number>();
  for (const l of links) {
    if (l.dep < from) continue;
    if (on.has(l.x) || l.from === a || (at.get(l.from) ?? Infinity) + CHANGE <= l.dep) {
      on.add(l.x);
      if (l.arr < (at.get(l.to) ?? Infinity)) at.set(l.to, l.arr);
    }
  }
  return at.get(b) ?? Infinity;
};
const codes = [...new Set(links.map((l) => l.from))].sort();
let seed = 7,
  same = 0,
  longer = 0;
const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
for (let q = 0; q < 300; q++) {
  const a = codes[rnd(codes.length)],
    b = codes[rnd(codes.length)],
    from = 18000 + rnd(50000);
  if (a === b) continue;
  const got = trips(timed, a, b, from),
    best = scan(a, b, from),
    direct = trains.filter((t) => {
      const s = t.calls.filter((c) => !c.pass),
        i = s.findIndex((c) => c.c === a);
      return i >= 0 && s[i].dep >= from && s.some((c, k) => k > i && c.c === b);
    }).length;
  assert.ok(got.filter((g) => g.rides.length === 1).length === direct, `${a}-${b} direct`);
  if ((got[0]?.arr ?? Infinity) === best) same++;
  else {
    assert.ok((got[0]?.arr ?? Infinity) > best);
    longer++;
    if (verbose) console.log('needs more than three changes', a, b, hms(from), hms(best));
  }
  for (const g of got)
    g.rides.forEach((r, i) => {
      const c = trains[r.x].calls;
      assert.ok(
        !c[r.i].pass &&
          !c[r.j].pass &&
          r.j > r.i &&
          (i === 0
            ? c[r.i].c === a && r.dep >= from
            : c[r.i].c === trains[g.rides[i - 1].x].calls[g.rides[i - 1].j].c && r.dep >= g.rides[i - 1].arr + CHANGE),
      );
      if (i === g.rides.length - 1) assert.equal(c[r.j].c, b);
    });
}
assert.ok(longer <= 9, `${longer} of 300 searches miss the earliest arrival`);
const t0 = performance.now(),
  sample = trips(timed, '3300', '7335', 28800);
console.log(
  `trips: ${same} searches agree, ${longer} need more changes; 臺中→平溪 ${(performance.now() - t0).toFixed(0)} ms`,
  sample.slice(0, 2).map((g) => `${g.rides.map((r) => trains[r.x].no).join('+')} ${hms(g.dep)}–${hms(g.arr)}`),
);
// spotting: at the time given for a point, the train is at that point, and every train over the section is listed once
{
  let points = 0,
    stops = 0;
  for (const [a, b] of [
    ['7320', '7310'],
    ['7310', '7290'],
    ['3360', '3350'],
    ['4220', '4210'],
  ])
    for (const f of [0, 0.2, 0.5, 0.9]) {
      const l = passes(trains, { a, b, f }),
        over = trains.filter((t) =>
          t.calls.some((c, i) => {
            const n = t.calls[i + 1];
            return n && ((c.c === a && n.c === b) || (c.c === b && n.c === a));
          }),
        );
      assert.equal(new Set(l.map((p) => p.x)).size, over.length, `${a}-${b}`);
      assert.ok(l.every((p, i) => !i || l[i - 1].t <= p.t));
      if (f > 0)
        for (const p of l) {
          const w = locate(trains[p.x], p.t)!;
          assert.ok(
            w.kind === 'run' &&
              w.from === p.i &&
              Math.abs(w.frac - (trains[p.x].calls[p.i].c === a ? f : 1 - f)) < 0.02,
            `${trains[p.x].no} ${f}`,
          );
          assert.ok(p.v > 0 && p.v < 42);
          points++;
        }
    }
  for (const c of codes.slice(0, 60))
    for (const p of passes(trains, { a: c })) {
      const x = trains[p.x].calls[p.i];
      assert.ok(x.c === c && p.t <= p.out && (p.how === 'pass') === !!x.pass);
      stops++;
    }
  assert.ok(points > 300 && stops > 3000);
  console.log(`spotting: ${points} points on the line and ${stops} at stations agree with the trains`);
}
// sun: Taipei, against published times (to a minute)
{
  const at = (d: string) => riseSet(Date.parse(`${d}T00:00:00+08:00`), 25.047, 121.517),
    near = (s: number, t: string) => {
      const [x, y] = t.split(':').map(Number);
      assert.ok(Math.abs(s - x * 3600 - y * 60) < 90, `${hms(s)} ${t}`);
    };
  const w = at('2026-12-20'),
    j = at('2026-06-21');
  near(w.rise, '06:35');
  near(w.set, '17:08');
  near(j.rise, '05:04');
  near(j.set, '18:47');
  const noon = sun(Date.parse('2026-12-20T11:52:00+08:00'), 25.047, 121.517);
  assert.ok(Math.abs(noon.alt - 41.5) < 0.5 && Math.abs(noon.az - 180) < 2);
  assert.equal(lit(noon, 180).facing, 'front');
  assert.equal(lit(noon, 0).facing, 'back');
  assert.equal(lit(noon, 90).facing, 'side');
  assert.equal(lit(noon, 90).side, 'right');
  assert.equal(lit(sun(Date.parse('2026-12-20T22:00:00+08:00'), 25.047, 121.517), 180).facing, 'low');
}
// Trains on the live map: the reported delay wobbles by up to two minutes every minute, and the drawn train must neither stop dead between
// stations, nor race, nor run backwards, and must come to agree with the reports once they settle.
{
  const day = trainsOf(list.at(-1)!.versions.at(-1)!).filter((t) => t.end - t.start > 5400),
    at = (t: (typeof day)[number], x: number) => {
      const w = locate(t, x)!,
        c = t.calls;
      return w.kind === 'run' ? c[w.from].m + (c[w.from + 1].m - c[w.from].m) * w.frac : c[w.at].m;
    };
  let seed = 7,
    n = 0,
    top = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const t of day.filter((_, i) => i % 9 === 0))
    for (const gap of [0.5, 1]) {
      let delay = 0,
        s: Step = { t: t.start + 600, rate: 1 },
        still = 0;
      const t0 = t.start + 600;
      for (let x = gap; x < 2400; x += gap) {
        if (x % 60 < gap && x < 1500) delay = Math.max(0, delay + Math.round((rnd() - 0.5) * 4) * 60);
        const aim = t0 + x - delay;
        if (aim - s.t > FAR - 5 || s.t - aim > JUMP - 5) {
          s = { t: aim, rate: 1 };
          continue;
        }
        const next = step(t, s, aim, gap, false, false)!;
        assert.ok(next.t >= s.t - 1e-9, `${t.no} runs backwards`);
        const v = ((at(t, next.t) - at(t, s.t)) / gap) * 3.6,
          w = locate(t, s.t)!,
          plan = w.kind === 'run' ? w.speed * 3.6 : 0;
        top = Math.max(top, v);
        assert.ok(v < Math.max(146, plan + 4), `${t.no} races at ${v}`);
        still = plan > 25 && v < 5 ? still + gap : 0;
        assert.ok(still < 3, `${t.no} stands between stations`);
        s = next;
        n++;
      }
      assert.ok(
        Math.abs(t0 + 2400 - delay - s.t) < 45,
        `${t.no} does not come back to the reports: ${t0 + 2400 - delay - s.t}`,
      );
    }
  const t = day[0],
    mid = t.legs.find((l) => l.t1 - l.t0 > 300)!,
    go = mid.t0 + 120;
  assert.equal(step(t, { t: go, rate: 1 }, go + FAR + 5, 1, false, false), null);
  let s: Step = { t: go, rate: 1 };
  for (let i = 0; i < 40; i++) s = step(t, s, go - 30, 1, true, false)!;
  const stood = s.t;
  s = step(t, s, go - 30, 1, true, false)!;
  assert.equal(s.t, stood);
  assert.ok(stood - go < 16); // told to stop: does so as a train would
  console.log(`pace: ${n} steps, at most ${Math.round(top)} km/h`);
}
{
  // live time advances with the pictures, however unevenly the wall clock is read, and still keeps to it
  const real = Date.now,
    t0 = 1_798_000_000_000,
    c = new Clock();
  let at = 0,
    late = 0;
  Date.now = () => Math.floor(t0 + at + late);
  (c as unknown as { last: number }).last = 0;
  c.now();
  let worst = 0;
  for (let i = 1; i < 6000; i++) {
    const dt = i % 7 === 0 ? 33.4 : 16.7,
      was = c.ms;
    at += dt;
    late = (i * 7919) % 12;
    c.tick(at);
    worst = Math.max(worst, Math.abs(c.ms - was - dt));
  }
  assert.ok(worst < 0.5, `a picture is off by ${worst} ms`);
  assert.ok(Math.abs(c.ms - t0 - at) < 14);
  at += 60_000;
  c.tick(at);
  assert.ok(Math.abs(c.ms - t0 - at) < 14);
  Date.now = real; // back from a hidden tab: straight to the present
}
// the blue dot: where a phone points, against the same rotation done step by step
{
  const R = Math.PI / 180,
    turnZ = (v: number[], a: number) => [
      v[0] * Math.cos(a) - v[1] * Math.sin(a),
      v[0] * Math.sin(a) + v[1] * Math.cos(a),
      v[2],
    ],
    turnX = (v: number[], a: number) => [
      v[0],
      v[1] * Math.cos(a) - v[2] * Math.sin(a),
      v[1] * Math.sin(a) + v[2] * Math.cos(a),
    ],
    turnY = (v: number[], a: number) => [
      v[0] * Math.cos(a) + v[2] * Math.sin(a),
      v[1],
      v[2] * Math.cos(a) - v[0] * Math.sin(a),
    ];
  let n = 0;
  for (let i = 0; i < 4000; i++) {
    const a = (i * 47) % 360,
      b = ((i * 31) % 360) - 180,
      g = ((i * 17) % 180) - 90,
      s = (i % 4) * 90,
      up = [Math.sin(s * R), Math.cos(s * R), -1],
      v = turnZ(turnX(turnY(up, g * R), b * R), a * R),
      to = facing(a, b, g, s);
    if (Math.hypot(v[0], v[1]) < 0.2) {
      assert.equal(to, null);
      continue;
    }
    n++;
    assert.ok(Math.abs(swing(to!, Math.atan2(v[0], v[1]) / R)) < 1e-6);
  }
  assert.ok(n > 3500);
  const near = (x: number | null, y: number) =>
    assert.ok(x !== null && Math.abs(swing(x, y)) < 1e-9, `${x} is not ${y}`);
  near(facing(0, 0, 0), 0);
  near(facing(270, 0, 0), 90);
  near(facing(270, 45, 0), 90);
  near(facing(270, 90, 0), 90);
  /* the same way flat, tilted and upright */ near(facing(90, 0, 0, 90), 0); // on its side
  assert.equal(swing(350, 10), 20);
  assert.equal(swing(10, 350), -20);
  const home: [number, number] = [121.5171, 25.0478],
    round = ring(home, 250);
  assert.deepEqual(round[0], round.at(-1));
  for (const p of round) assert.ok(Math.abs(metres(home, p) - 250) < 1);
  assert.ok(Math.abs(metres(home, [120.302, 22.6394]) - 294_700) < 1500); // 臺北 to 高雄 as the crow flies
  const z = zoomFor(250, home[1], 140),
    px = ((512 * 2 ** z) / 360) * (round[18][0] - home[0]);
  assert.ok(Math.abs(px - 140) < 1);
  assert.deepEqual([3, 12, 97, 344, 998, 1240, 211_400].map(away), [
    '5 公尺',
    '10 公尺',
    '95 公尺',
    '340 公尺',
    '1.0 公里',
    '1.2 公里',
    '211 公里',
  ]);
}
// e-tickets: TRA's own calculator (票價試算, 2026-12-24) for eleven pairs, by 自強 all the way
{
  const { rates, no } = JSON.parse(readFileSync(new URL('../../data/ticket-rules.json', import.meta.url), 'utf8')),
    all = (km: number, express: boolean) => cardFare(rates, 0, km, [{ km, express }]).price;
  const seen: [string, string, number, number][] = [
    ['1000', '1080', 29.1, 63],
    ['1000', '1100', 39, 85],
    ['4080', '4220', 61.4, 143],
    ['1000', '1210', 78.1, 193],
    ['3360', '4080', 80.9, 201],
    ['1000', '7190', 95.9, 246],
    ['7000', '6000', 150.9, 401],
    ['1000', '3300', 164.6, 440],
    ['1000', '7000', 194.3, 523],
    ['3300', '4400', 206.8, 555],
    ['1000', '4400', 371.4, 933],
  ];
  for (const [a, b, km, price] of seen) {
    const row = JSON.parse(readFileSync(new URL(`../../data/fares/${a}.json`, import.meta.url), 'utf8'))[b],
      at = row[3] && row[8] ? (row[0] <= row[5] ? 0 : 5) : row[3] ? 0 : 5;
    assert.equal(row[at], km);
    assert.equal(cardFare(rates, row[at + 3], km, [{ km, express: true }]).price, price, `${a}-${b}`);
    assert.equal(cardFare(rates, row[at + 3], km, [{ km, express: false }]).price, row[at + 3]);
    if (km > 50) {
      const half = cardFare(rates, row[at + 3], km, [
        { km: km / 2, express: true },
        { km: km / 2, express: false },
      ]);
      assert.ok(half.about && half.price >= row[at + 3] - 1 && half.price <= price);
      assert.equal(
        cardFare(rates, row[at + 3], km, [
          { km: km / 2, express: true },
          { km: km / 2, express: true },
        ]).price,
        price,
      );
    }
  }
  assert.equal(
    cardFare(rates, 176, 74, [
      { km: 18, express: true },
      { km: 56, express: false },
    ]).price,
    176,
  ); // a branch line: never less than the local fare of the table
  assert.ok(all(50.1, true) - 109 < 1);
  assert.deepEqual(Object.keys(no.typeCodes).sort(), ['1', '11', '2']); // no jump at 50 km; 太魯閣, 普悠瑪 and 自強 3000 only
  const types = Object.values(
      JSON.parse(readFileSync(new URL('../../data/train-types.json', import.meta.url), 'utf8')).types as Record<
        string,
        { code: string; name: string }
      >,
    ),
    barred = (t: { code: string; name: string }) =>
      t.code in no.typeCodes || Object.keys(no.typeNames).some((n) => t.name.includes(n));
  for (const t of types) assert.equal(barred(t), /太魯閣|普悠瑪|3000\)|專開列車|郵輪式/.test(t.name), t.name);
}
// stations by sound
{
  const names: string[] = JSON.parse(readFileSync(new URL('../../data/rail/network.json', import.meta.url), 'utf8'))
      .stations.filter((s: { signal?: true }) => !s.signal)
      .map((s: { n: string }) => s.n),
    find = (q: string) =>
      names.filter((n) => {
        const x = heard(q, n);
        return x && !x.loose;
      }),
    whole = (q: string) =>
      names.filter((n) => {
        const x = heard(q, n);
        return x?.whole && !x.loose;
      });
  for (const n of names) {
    const z = zhuyin(n)!;
    assert.ok(z, `no reading for ${n}`);
    const bare = z.map((x) => x.replace(/[ˊˇˋ˙]/g, ''));
    for (const q of [
      n,
      z.join(''),
      z.join(' '),
      bare.join(''),
      z[0] + [...n].slice(1).join(''),
      n + '站',
      z.join('') + 'ㄓㄢˋ',
    ])
      assert.ok(heard(q, n)?.whole, `${q} is ${n}`);
    const first = z.map((x) => x[0]).join('');
    assert.ok(find(first).includes(n), `${first} finds ${n}`);
    const text = z.join('');
    for (let k = 1; k < text.length; k++)
      assert.ok(heard(text.slice(0, k), n)?.from === 0, `${text.slice(0, k)} may become ${n}`); // never lost while it is typed
  }
  assert.deepEqual(whole('ㄊㄞˊㄅㄟˇ'), ['臺北']);
  assert.deepEqual(find('ㄏㄌㄧㄢ'), ['花蓮']);
  assert.ok(
    find('ㄊㄅ').includes('臺北') &&
      find('臺ㄅ').join() === '臺北' &&
      find('台ㄓㄨ').sort().join() === ['臺中', '臺中港'].sort().join(),
  );
  assert.deepEqual(find('ㄓㄨㄥㄌㄧˋ'), ['中壢']);
  assert.deepEqual(find('ㄓㄨㄥㄌㄧˇ'), ['中里']);
  assert.equal(heard('龍田', '隆田')?.loose, true);
  assert.equal(heard('ㄊㄞˋㄅ', '臺北'), null);
  assert.equal(heard('ㄅㄆㄇ', '臺北'), null);
  assert.equal(heard('', '臺北'), null);
  assert.ok(heard('ㄉㄨㄥˋ', '猴硐') && heard('ㄊㄨㄥˊ', '猴硐'));
  assert.equal(fromKeys('w961o3'), 'ㄊㄞˊㄅㄟˇ');
  assert.equal(fromKeys('278'), null);
  assert.equal(fromKeys('臺北'), null);
  assert.deepEqual(whole(fromKeys('w961o3')!), ['臺北']);
  const t = performance.now();
  for (const n of names) heard('ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒ'.repeat(20), n);
  assert.ok(performance.now() - t < 200); // nonsense costs nothing
}
const fare = JSON.parse(readFileSync(new URL('../../data/fares/1000.json', import.meta.url), 'utf8'));
assert.deepEqual(fare['3300'].slice(5), [164.6, 500, 386, 322, 174]);
assert.deepEqual(fare['7000'].slice(0, 5), [194.3, 583, 450, 376, 206]);
console.log(`tools: ok (${all.length} days, ${ch.length} change dates)`);
