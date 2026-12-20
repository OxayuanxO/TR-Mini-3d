// The 3D cars and the rules that hand them out: every car builds at every level of detail and stays inside sensible bounds,
// every set and rule refers to things that exist, and a whole day's trains each get a set.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rawBogie, rawCar, STOCK, type Lod } from '../../web/src/cars/stock.ts';
import { Rolling } from '../../web/src/rolling.ts';

const root = new URL('../../', import.meta.url).pathname, read = (p: string) => JSON.parse(readFileSync(root + p, 'utf8'));
const tris: Record<string, number[]> = {};
for (const [id, car] of Object.entries(STOCK)) {
  tris[id] = ([0, 1, 2] as Lod[]).map((lod) => {
    const r = rawCar(id, lod), n = r.position.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; assert(n > 0, `${id}/${lod} is empty`);
    for (let i = 0; i < r.position.length; i++) { const v = r.position[i]; assert(Number.isFinite(v), `${id}/${lod} has a broken point`); lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }
    let top = 0; for (const k of r.index) top = Math.max(top, k); assert(top < n, `${id}/${lod} points past its end`);
    assert(hi[0] <= car.len / 2 + 0.75 && lo[0] >= -car.len / 2 - 0.75, `${id}/${lod} is longer than its length: ${lo[0].toFixed(2)} to ${hi[0].toFixed(2)} for ${car.len}`);
    assert(hi[1] <= 1.65 && lo[1] >= -1.65, `${id}/${lod} is too wide: ${lo[1].toFixed(2)} to ${hi[1].toFixed(2)}`); assert(hi[2] <= 5.6 && lo[2] >= -0.12, `${id}/${lod} reaches from ${lo[2].toFixed(2)} to ${hi[2].toFixed(2)}`);
    assert.equal(r.normal.length, n * 4); assert.equal(r.color.length, n * 4); assert.equal(r.fx.length, n * 4); assert.equal(r.uv.length, n * 2);
    return r.index.length / 3;
  });
  assert(tris[id][0] > tris[id][1] && tris[id][1] > tris[id][2], `${id} does not get simpler with distance: ${tris[id]}`); assert(car.at[0] > car.at[1], `${id} has its bogies the wrong way round`);
  if (car.bogie) assert(rawBogie(car.bogie).index.length > 0);
}
const json = read('data/formations.json'), types = read('web/public/data/train-types.json').types, net = read('web/public/data/network.json');
for (const [id, s] of Object.entries<{ cars: string[] }>(json.sets)) for (const c of s.cars) assert(STOCK[c.replace('!', '')], `${id} uses ${c}, which does not exist`);
const lines = new Set(net.lines.map((l: { name: string }) => l.name));
for (const r of json.rules) { for (const [k] of r.among ?? [[r.set]]) assert(json.sets[k], `a rule names the set ${k}, which does not exist`); for (const l of r.lines ?? []) assert(lines.has(l), `a rule names the line ${l}, which does not exist`); assert(r.why, 'a rule without a reason'); }
const unused = (json.rules as { cls?: string[] }[]).flatMap((r) => r.cls ?? []).filter((c) => !types[c]);
const stations = new Map(net.stations.map((s: { c: string }) => [s.c, s])), rolling = new Rolling({ net: { data: net, stations } } as never, json);
const run = (no: string, cls: string, calls: string[]) => ({ train: { id: Math.random(), no, cls, calls: calls.map((c) => ({ c, pass: false })) } }) as never, at = (n: string) => net.stations.find((s: { n: string }) => s.n === n).c;
assert.equal(rolling.of(run('410', '110G', [at('樹林'), at('花蓮')])).id, 'emu3000'); assert.equal(rolling.of(run('402', '1107', [at('樹林'), at('臺東')])).src, 'official');
assert.equal(rolling.of(run('1805', '1131', [at('新竹'), at('竹中'), at('六家')])).id, 'emu500-4'); assert.equal(rolling.of(run('1701', '1131', [at('竹中'), at('內灣')])).id, 'dr1000');
assert.equal(rolling.of(run('4738', '1131', [at('瑞芳'), at('菁桐')])).id, 'dr1000'); const some = run('2204', '1131', [at('嘉義'), at('北湖')]); assert.equal(rolling.guess(some).src, 'estimate'); assert.equal(rolling.guess(some).id, rolling.guess(some).id);
// EMU3000 colours: the duty table names real trains and sets, and one set keeps its colour from one day to the next
const dated = (no: string, date: string) => ({ date, train: { id: +no, no, cls: '110G', calls: [{ c: at('樹林'), pass: false }, { c: at('花蓮'), pass: false }] } }) as never, hue = (no: string, date: string) => rolling.of(dated(no, date)).id;
for (const id of Object.values<string>(json.tones.sets)) assert(json.sets[id]?.tone, `no set ${id}`);
for (const p of json.tones.periods) for (const d of p.duties) { assert.match(d.runs, /^\d+([-=]\d+)*$/); for (const t of Object.keys(d.tones)) assert(json.tones.sets[t]); }
assert.equal(hue('407', '20261220'), 'emu3000'); assert.equal(hue('145', '20261220'), 'emu3000-mix'); assert.equal(hue('133', '20261220'), 'emu3000-green'); assert.equal(hue('161', '20261220'), 'emu3000-blue');
assert.equal(hue('117', '20261231'), 'emu3000-green'); assert.equal(hue('117', '20270101'), 'emu3000-mix'); // the special sets take over 117 in the new year
for (const d of [20, 21, 22, 23]) { assert.equal(hue('306', `202612${d}`), hue('431', `202612${d}`)); assert.equal(hue('306', `202612${d}`), hue('422', `202612${d + 1}`)); assert.equal(hue('408', `202612${d + 1}`), hue('207', `202612${d}`)); }
assert(rolling.of(dated('5999', '20261220')).tone?.includes('沒有這班車')); assert.equal(rolling.of(dated('5999', '20261220')).src, 'official');
const all = Object.values(tris); console.log(`stock: ${Object.keys(STOCK).length} cars build at 3 levels (${Math.min(...all.map((t) => t[0]))}–${Math.max(...all.map((t) => t[0]))} triangles close up, ${Math.max(...all.map((t) => t[2]))} at most far away), ${Object.keys(json.sets).length} sets, ${json.rules.length} rules${unused.length ? `; classes not in the current table: ${unused.join(' ')}` : ''}`);
