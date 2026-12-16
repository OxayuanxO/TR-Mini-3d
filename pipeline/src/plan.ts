// Settles passing times for each archived day and keeps the results in data/plans.json, so only new timetables need work.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { loadPatterns, type DayVersion } from './archive.ts';
import { Net, makeTrain, type Train } from '../../shared/engine.ts';
import { settle, type Plan } from '../../shared/dispatch.ts';
import { applyOverride, type Override, type Yard } from '../../shared/yard.ts';
const root = new URL('../../', import.meta.url).pathname, file = `${root}data/plans.json`, read = (f: string) => readFileSync(root + f, 'utf8');
const overridesRaw = () => { const d = `${root}data/overrides`; return (existsSync(d) ? readdirSync(d) : []).sort().map((f) => readFileSync(`${d}/${f}`, 'utf8')); };
const basis = createHash('sha1').update(read('data/rail/network.json') + read('data/rail/yard.json') + JSON.stringify(overridesRaw()) + read('shared/dispatch.ts') + read('shared/yard.ts') + read('shared/engine.ts')).digest('hex').slice(0, 12);
const stored = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { basis: string; plans: Record<string, Plan> }) : null;
const plans: Record<string, Plan> = stored?.basis === basis ? stored.plans : {};
export const net = new Net(JSON.parse(read('data/rail/network.json')));
const dir = `${root}data/overrides`;
/** Hand corrections shipped with the project, by station code. */
export const overrides: Record<string, Override> = Object.fromEntries((existsSync(dir) ? readdirSync(dir) : []).filter((f) => f.endsWith('.json')).map((f) => { const o = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Override; return [o.code, o]; }));
const base = JSON.parse(read('data/rail/yard.json')) as Record<string, Yard>;
export const yards: Record<string, Yard> = Object.fromEntries(Object.entries(base).map(([c, y]) => [c, applyOverride(y, overrides[c])]));
const patterns = loadPatterns(), made = new Map<number, Train | null>(), used = new Set<string>();
export const trainOf = (id: number) => { if (!made.has(id)) made.set(id, makeTrain(net, id, patterns[id])); return made.get(id)!; };
/** Trains that can be placed on the map, in timetable order: plans refer to positions in this list. */
export const trainsOf = (v: DayVersion) => v.trains.map(trainOf).filter((t): t is Train => !!t);
export let solved = 0, unsettled = 0;
export function planOf(v: DayVersion): Plan {
  const key = createHash('sha1').update(v.trains.join()).digest('hex').slice(0, 12);
  used.add(key);
  if (!plans[key]) { const r = settle(net, yards, trainsOf(v)); solved++; plans[key] = r.plan; unsettled += r.left.length; }
  return plans[key];
}
export const savePlans = () => writeFileSync(file, JSON.stringify({ basis, plans: Object.fromEntries([...used].sort().map((k) => [k, plans[k]])) }));
