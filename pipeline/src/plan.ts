// Settles passing times for each archived day and keeps the results in data/plans.json, so only new timetables need work.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { loadPatterns, newStations, type DayVersion } from './archive.ts';
import { grow } from '../../shared/grow.ts';
import { Net, makeTrain, type Train } from '../../shared/model/engine.ts';
import { applyPlan, settle, type Plan } from '../../shared/model/dispatch.ts';
import { applyOverride, assign, type Assigned, type Override, type Yard } from '../../shared/model/yard.ts';
import { listed, turns, type Turns } from '../../shared/model/turns.ts';
const root = new URL('../../', import.meta.url).pathname,
  file = `${root}data/plans.json`,
  read = (f: string) => readFileSync(root + f, 'utf8');
const overridesRaw = () => {
  const d = `${root}data/overrides`;
  return (existsSync(d) ? readdirSync(d) : []).sort().map((f) => readFileSync(`${d}/${f}`, 'utf8'));
};
const basis = createHash('sha1')
  .update(
    read('data/rail/network.json') +
      read('data/rail/yard.json') +
      JSON.stringify(overridesRaw()) +
      (newStations().length ? JSON.stringify(newStations()) : '') +
      read('shared/model/dispatch.ts') +
      read('shared/model/yard.ts') +
      read('shared/model/engine.ts'),
  )
  .digest('hex')
  .slice(0, 12);
const stored = existsSync(file)
  ? (JSON.parse(readFileSync(file, 'utf8')) as { basis: string; plans: Record<string, Plan> })
  : null;
const plans: Record<string, Plan> = stored?.basis === basis ? stored.plans : {};
export const net = new Net(grow(JSON.parse(read('data/rail/network.json')), newStations()));
const dir = `${root}data/overrides`;
/** Hand corrections shipped with the project, by station code. */
export const overrides: Record<string, Override> = Object.fromEntries(
  (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const o = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Override;
      return [o.code, o];
    }),
);
const base = JSON.parse(read('data/rail/yard.json')) as Record<string, Yard>;
export const yards: Record<string, Yard> = Object.fromEntries(
  Object.entries(base).map(([c, y]) => [c, applyOverride(y, overrides[c])]),
);
const patterns = loadPatterns(),
  made = new Map<number, Train | null>(),
  used = new Set<string>();
export const trainOf = (id: number) => {
  if (!made.has(id)) made.set(id, makeTrain(net, id, patterns[id]));
  return made.get(id)!;
};
/** Trains that can be placed on the map, in timetable order: plans refer to positions in this list. */
export const trainsOf = (v: DayVersion) => v.trains.map(trainOf).filter((t): t is Train => !!t);
export let solved = 0,
  unsettled = 0;
const keyOf = (v: DayVersion) => createHash('sha1').update(v.trains.join()).digest('hex').slice(0, 12);
export function planOf(v: DayVersion): Plan {
  const key = keyOf(v);
  used.add(key);
  if (!plans[key]) {
    solved++;
    try {
      const r = settle(net, yards, trainsOf(v));
      plans[key] = r.plan;
      unsettled += r.left.length;
    } catch (e) {
      console.warn(`::warning::passing times of ${v.seen} not settled: ${(e as Error).message}`);
      plans[key] = { k: [], l: [] };
    }
  } // without them trains only pass each other less exactly
  return plans[key];
}
/** Settles every timetable that has no plan yet, several at a time. */
export async function settleAll(days: { date: string; versions: DayVersion[] }[]) {
  const todo = new Map<string, [string, number]>();
  for (const d of days)
    d.versions.forEach((v, i) => {
      const key = keyOf(v);
      if (!plans[key] && !todo.has(key)) todo.set(key, [d.date, i]);
    });
  const list = [...todo.values()],
    n = Math.min(Math.max(1, availableParallelism() - 1), 6, Math.ceil(list.length / 3));
  if (n < 2) return;
  await Promise.all(
    Array.from(
      { length: n },
      (_, w) =>
        new Promise<void>((done, fail) => {
          const job = new Worker(new URL('./plan-worker.ts', import.meta.url), {
            workerData: list.filter((_, i) => i % n === w),
          });
          job.on('message', (m: { date: string; i: number; plan: Plan; left: number }) => {
            plans[keyOf(days.find((d) => d.date === m.date)!.versions[m.i])] = m.plan;
            solved++;
            unsettled += m.left;
          });
          job.on('error', fail);
          job.on('exit', (c) => (c ? fail(new Error(`settling stopped with ${c}`)) : done()));
        }),
    ),
  );
}
const duty = JSON.parse(read('data/formations.json')) as {
    tones: Parameters<typeof listed>[0][number];
    duties: Parameters<typeof listed>[0][number];
  },
  days = new Map<string, Solved>();
export interface Solved {
  trains: Train[];
  turns: Turns;
  got: Assigned[];
}
/** One day as the page plays it: passing times, which train goes on with whose cars, and the track of every call. */
export function solve(v: DayVersion, date: string): Solved {
  const links = listed([duty.tones, duty.duties], date),
    key = createHash('sha1')
      .update(v.trains.join() + JSON.stringify([...links]))
      .digest('hex');
  let d = days.get(key);
  if (!d) {
    const trains = applyPlan(trainsOf(v), planOf(v)),
      t = turns(net, trains, links);
    days.set(key, (d = { trains, turns: t, got: assign(yards, trains, undefined, t.next) }));
  }
  return d;
}
/** What the page is told about cars: the sets, the rules, the duties and what was learned from them. */
export const stock = () => {
  const { went, like } = JSON.parse(read('data/duty-trains.json'));
  return { ...JSON.parse(read('data/formations.json')), went, like };
};
export const savePlans = () =>
  writeFileSync(file, JSON.stringify({ basis, plans: Object.fromEntries([...used].sort().map((k) => [k, plans[k]])) }));
