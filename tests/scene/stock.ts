// The 3D cars and the rules that hand them out: every car builds at every level of detail and stays inside sensible bounds,
// every set and rule refers to things that exist, and a whole day's trains each get a set.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isEngine, numbers, rawBogie, rawCar, ROLE, STOCK, type Lod } from '../../web/src/scene/cars/stock.ts';
import { Rolling } from '../../web/src/core/rolling.ts';
import { loadDays, loadPatterns } from '../../pipeline/src/archive.ts';

const root = new URL('../../', import.meta.url).pathname,
  read = (p: string) => JSON.parse(readFileSync(root + p, 'utf8'));
const tris: Record<string, number[]> = {};
for (const [id, car] of Object.entries(STOCK)) {
  tris[id] = ([0, 1, 2] as Lod[]).map((lod) => {
    const r = rawCar(id, lod),
      n = r.position.length / 3,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    assert(n > 0, `${id}/${lod} is empty`);
    for (let i = 0; i < r.position.length; i++) {
      const v = r.position[i];
      assert(Number.isFinite(v), `${id}/${lod} has a broken point`);
      lo[i % 3] = Math.min(lo[i % 3], v);
      hi[i % 3] = Math.max(hi[i % 3], v);
    }
    let top = 0;
    for (const k of r.index) top = Math.max(top, k);
    assert(top < n, `${id}/${lod} points past its end`);
    assert(
      hi[0] <= car.len / 2 + 0.75 && lo[0] >= -car.len / 2 - 0.75,
      `${id}/${lod} is longer than its length: ${lo[0].toFixed(2)} to ${hi[0].toFixed(2)} for ${car.len}`,
    );
    assert(hi[1] <= 1.65 && lo[1] >= -1.65, `${id}/${lod} is too wide: ${lo[1].toFixed(2)} to ${hi[1].toFixed(2)}`);
    assert(hi[2] <= 5.6 && lo[2] >= -0.12, `${id}/${lod} reaches from ${lo[2].toFixed(2)} to ${hi[2].toFixed(2)}`);
    assert.equal(r.normal.length, n * 4);
    assert.equal(r.color.length, n * 4);
    assert.equal(r.fx.length, n * 4);
    assert.equal(r.uv.length, n * 2);
    return r.index.length / 3;
  });
  assert(
    tris[id][0] > tris[id][1] && tris[id][1] > tris[id][2],
    `${id} does not get simpler with distance: ${tris[id]}`,
  );
  assert(car.at[0] > car.at[1], `${id} has its bogies the wrong way round`);
  if (car.bogie) assert(rawBogie(car.bogie).index.length > 0);
}
const json = read('data/formations.json'),
  types = read('data/train-types.json').types,
  net = read('data/rail/network.json');
for (const [id, s] of Object.entries<{ cars: string[] }>(json.sets))
  for (const c of s.cars) assert(STOCK[c.replace('!', '')], `${id} uses ${c}, which does not exist`);
const lines = new Set(net.lines.map((l: { name: string }) => l.name));
for (const r of json.rules) {
  for (const [k] of r.duty || r.like ? [] : (r.among ?? [[r.set]]))
    assert(json.sets[k], `a rule names the set ${k}, which does not exist`);
  for (const l of r.lines ?? []) assert(lines.has(l), `a rule names the line ${l}, which does not exist`);
  assert(r.why, 'a rule without a reason');
}
const unused = (json.rules as { cls?: string[] }[]).flatMap((r) => r.cls ?? []).filter((c) => !types[c]);
const stations = new Map(net.stations.map((s: { c: string }) => [s.c, s])),
  rolling = new Rolling({ net: { data: net, stations } } as never, json);
const run = (no: string, cls: string, calls: string[], date = '20261221', note?: string) =>
    ({ date, note, train: { id: Math.random(), no, cls, calls: calls.map((c) => ({ c, pass: false })) } }) as never,
  at = (n: string) => net.stations.find((s: { n: string }) => s.n === n).c;
assert.equal(rolling.of(run('410', '110G', [at('樹林'), at('花蓮')])).id, 'emu3000');
assert.equal(rolling.of(run('402', '1107', [at('樹林'), at('臺東')])).src, 'official');
assert.equal(rolling.of(run('1805', '1131', [at('新竹'), at('竹中'), at('六家')])).id, 'emu600-4');
for (const [date, id] of [
  ['20261221', 'dr1000-2'],
  ['20261220', 'dr1000-4'],
  ['20261226', 'dr1000-4'],
])
  assert.equal(rolling.of(run('1801', '1131', [at('竹中'), at('內灣')], date)).id, id);
assert.equal(rolling.of(run('4738', '1131', [at('瑞芳'), at('菁桐')])).id, 'dr1000');
const some = run('2204', '1131', [at('嘉義'), at('北湖')]);
assert.equal(rolling.guess(some).src, 'estimate');
assert.equal(rolling.guess(some).id, rolling.guess(some).id);
// EMU3000 colours: the duty table names real trains and sets, and one set keeps its colour from one day to the next
const dated = (no: string, date: string, cls = '110G') =>
    ({
      date,
      train: {
        id: `${no}${cls}`,
        no,
        cls,
        calls: [
          { c: at('樹林'), pass: false },
          { c: at('花蓮'), pass: false },
        ],
      },
    }) as never,
  hue = (no: string, date: string, cls = '110G') => rolling.of(dated(no, date, cls)).id;
for (const id of Object.values<string>(json.tones.sets)) assert(json.sets[id]?.tone, `no set ${id}`);
for (const p of json.tones.periods)
  for (const d of p.duties) {
    assert.match(d.runs, /^\d+([-=]\d+)*$/);
    for (const t of Object.keys(d.tones)) assert(json.tones.sets[t]);
  }
assert.equal(hue('407', '20261220'), 'emu3000');
assert.equal(hue('145', '20261220', '110K'), 'emu3000-mix');
assert.equal(rolling.of(dated('121', '20270101', '110M')).src, 'official');
assert.equal(hue('133', '20261220'), 'emu3000-green');
assert.equal(hue('161', '20261220'), 'emu3000-blue');
assert.equal(hue('117', '20261231'), 'emu3000-green');
assert.equal(hue('117', '20270101', '110K'), 'emu3000-mix'); // the special sets take over 117 in the new year
for (const d of [20, 21, 22, 23]) {
  assert.equal(hue('306', `202612${d}`), hue('431', `202612${d}`));
  assert.equal(hue('306', `202612${d}`), hue('422', `202612${d + 1}`));
  assert.equal(hue('408', `202612${d + 1}`), hue('207', `202612${d}`));
}
assert(rolling.of(dated('5999', '20261220')).tone?.includes('沒有這班車'));
assert.equal(rolling.of(dated('5999', '20261220')).src, 'official');
// formations: how many coaches, which of them have a pantograph, and at which end of the car it stands (seen on photos of whole trains)
for (const id of Object.keys(ROLE)) assert(STOCK[id], `${id} has a role but does not exist`);
const peak: Record<string, number> = {},
  reach = (id: string) =>
    (peak[id] ??= (() => {
      const r = rawCar(id, 1);
      let x = 0,
        n = 0;
      for (let i = 0; i < r.position.length; i += 3)
        if (r.position[i + 2] > 4.45) {
          x += r.position[i];
          n++;
        }
      return n ? x / n : NaN;
    })());
const order = (id: string) => {
    const cars = json.sets[id].cars as string[],
      no = numbers(cars, json.sets[id].nums);
    return cars.map((c, i) => ({ id: c.replace('!', ''), flip: c[0] === '!', no: no[i] }));
  },
  coaches = (id: string) => order(id).filter((c) => c.no).length;
/** Cars with a pantograph, as "car>neighbour it stands next to". */
const wires = (id: string) =>
  order(id)
    .filter((c) => c.no && reach(c.id) === reach(c.id))
    .map((c) => `${c.no}>${+c.no + (reach(c.id) > 0 !== c.flip ? -1 : 1)}`)
    .join(' ');
for (const [id, n, w] of [
  ['emu3000', 12, '3>2 7>6 10>11'],
  ['emu3000-mix', 12, '3>2 7>6 10>11'],
  ['taroko', 8, '3>2 6>7'],
  ['puyuma', 8, '3>2 6>7'],
  ['emu700', 8, '2>1 7>8'],
  ['emu800', 8, '3>4 6>5'],
  ['emu800b', 8, '3>4 6>5'],
  ['emu900', 10, '3>4 6>5 8>7'],
  ['pp', 12, ''],
  ['pp-family', 12, ''],
  ['pp-bike', 12, ''],
  ['pp-e1000', 12, ''],
  ['pp-13', 13, ''],
  ['pp-1a', 13, ''],
  ['dr3100', 9, ''],
  ['chukuang', 8, ''],
  ['chukuang-mail', 8, ''],
  ['future', 6, ''],
  ['future-kitchen', 7, ''],
  ['formosa', 6, ''],
  ['blue', 4, ''],
  ['blue-5', 5, ''],
] as const) {
  assert.equal(coaches(id), n, `${id} has ${coaches(id)} coaches`);
  assert.equal(wires(id), w, `pantographs of ${id}: ${wires(id)}`);
}
for (const [id, n] of [
  ['emu500', 8],
  ['emu500-4', 4],
  ['emu600-4', 4],
] as const) {
  assert.equal(coaches(id), n);
  const o = order(id);
  for (let i = 0; i < n; i += 4)
    assert(
      o[i].id.endsWith('-front') && !o[i].flip && o[i + 3].id.endsWith('-front') && o[i + 3].flip,
      `${id}: every four cars have a cab at both ends`,
    );
}
for (const id of ['pp', 'pp-family', 'pp-bike', 'pp-13', 'pp-1a', 'pp-e1000']) {
  const o = order(id),
    by = (no: string) => o.find((c) => c.no === no)?.id;
  assert(
    isEngine(o[0].id) && isEngine(o.at(-1)!.id) && o.slice(1, -1).every((c) => c.no),
    `${id} needs a locomotive at both ends`,
  );
  assert.deepEqual(['1', '3', '7', '8'].map(by), ['pp-crew', 'pp-access', 'pp-crew', 'pp-access'], id);
  assert.equal(by('12'), { 'pp-family': 'pp-family', 'pp-bike': 'pp-bike' }[id] ?? 'pp-seat');
  assert.equal(o.filter((c) => /family|bike/.test(c.id)).length, /family|bike/.test(id) ? 1 : 0);
}
assert.equal(order('pp-13').at(-2)!.no, '13');
assert.equal(order('pp-1a')[1].no, '1A');
for (const r of json.rules)
  for (const [k] of r.among ?? [[r.set]])
    assert(!['pp-13', 'pp-1a', 'future-kitchen'].includes(k), `${k} is only for choosing by hand`);
for (const [id, s] of Object.entries<{ cars: string[]; hauled?: boolean }>(json.sets))
  if (s.hauled) assert(isEngine(s.cars[0]) && !s.cars.slice(1).some(isEngine), `${id} is hauled`);
// depot duties
for (const p of json.duties.periods) {
  const seen = new Map<string, string>();
  for (const d of p.duties) {
    assert.match(d.runs, /^\d+([-=]\d+)*$/);
    for (const [k, n] of d.among) assert(json.sets[k] && n > 0);
    for (const no of new Set<string>(d.runs.split(/[-=]/))) {
      const m = JSON.stringify(d.among);
      assert(no === '0' || (seen.get(no) ?? m) === m, `${no} is on duties with different trains`);
      seen.set(no, m);
    }
  }
}
// every train of every archived day: the family car only where TRA's note announces it, the special EMU3000 sets only without 騰雲座艙, and nearly all local trains on a duty
const patterns = loadPatterns(),
  days = loadDays(),
  tally = { family: 0, local: 0, stray: new Set<string>() },
  odd = new Set<string>();
// days that are over never change, so there a mismatch is a mistake of ours; on later ones it may be TRA using new words, which must not stop the daily update
const expect = (ok: boolean, date: string, what: string) => {
  if (ok) return;
  if (date <= '20261220') assert.fail(`${what} on ${date}`);
  odd.add(what);
};
for (const day of days) {
  const v = day.versions.at(-1)!;
  for (const i of v.trains) {
    const p = patterns[i] as unknown as [string, string, string, number, number, string, (string | number)[]],
      note = v.notes[i],
      calls = p[6].filter((_, j) => j % 3 === 0).map((c) => ({ c: String(c).replace(/\D/g, ''), pass: false })),
      c = rolling.guess({ date: day.date, note, train: { id: i, no: p[1], cls: p[2], calls } } as never),
      told = !!note?.includes('親子車廂');
    expect(
      (c.id === 'pp-family') === told && (!told || c.src === 'official'),
      day.date,
      `${p[1]}: family car ${told ? 'announced' : 'not announced'}, drawn as ${c.id}`,
    );
    if (told) tally.family++;
    assert.equal(c.id === 'pp-bike', p[2] === '110A');
    if (/^110[GHKM]$/.test(p[2]))
      expect(
        (c.id === 'emu3000-mix') === !note?.includes('騰雲座艙'),
        day.date,
        `${p[1]}: ${c.id} although the note ${note?.includes('騰雲座艙') ? 'has' : 'lacks'} 騰雲座艙`,
      );
    if (['1131', '1132'].includes(p[2])) {
      tally.local++;
      if (c.why.includes('沒有這班車')) tally.stray.add(p[1]);
    }
  }
}
if (tally.stray.size > 80)
  odd.add(`${tally.stray.size} local trains are on no duty: time for a new period in data/formations.json`);
if (odd.size) console.log(`stock: look at ${[...odd].slice(0, 12).join('; ')}`);
const all = Object.values(tris);
console.log(
  `stock: ${Object.keys(STOCK).length} cars build at 3 levels (${Math.min(...all.map((t) => t[0]))}–${Math.max(...all.map((t) => t[0]))} triangles close up, ${Math.max(...all.map((t) => t[2]))} at most far away), ${Object.keys(json.sets).length} sets, ${json.rules.length} rules; ${tally.family} family cars on ${days.length} days as announced; ${tally.stray.size} local trains outside the duties${unused.length ? `; classes not in the current table: ${unused.join(' ')}` : ''}`,
);
