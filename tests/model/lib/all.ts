// All trains drawn together, for the tests: a fleet as the page has it, and what must never be seen on the map.
import { readFileSync } from 'node:fs';
import type { Train } from '../../../shared/model/engine.ts';
import { Fleet } from '../../../shared/model/fleet.ts';
import { Traffic } from '../../../shared/model/traffic.ts';
import { floor, kind, net } from './boards.ts';

const yards = JSON.parse(readFileSync(new URL('../../../data/rail/yard.json', import.meta.url), 'utf8')) as Record<
    string,
    { t: unknown[] }
  >,
  loop = (c: string) => (yards[c]?.t.length ?? 0) > 1,
  ways = new Traffic(net, loop);
export interface Run {
  key: string;
  train: Train;
}
export const runsOf = (trains: Iterable<Train>): Run[] => [...trains].map((train) => ({ key: train.no, train })),
  fleetOf = (
    runs: Run[],
    more: Partial<ConstructorParameters<typeof Fleet<Run>>[0]> = {},
    track?: ConstructorParameters<typeof Traffic>[2],
  ) => {
    const f = new Fleet<Run>({ floor: (r) => floor[kind(r.train)], ...more }, new Traffic(net, loop, track));
    f.expect(runs.map((run) => ({ run, add: 0 })));
    return f;
  };
export interface At {
  r: Run;
  m: number;
}
/** Pairs on the same stretch of single track in opposite directions, and pairs within 250 m of each other on the same line away from stations. */
export function clash(at: At[], meets: Set<string>, through: Set<string>) {
  const on = new Map<number, { no: string; dir: number }[]>(),
    line = new Map<string, { no: string; m: number; t: Train; i: number }[]>();
  for (const { r, m } of at) {
    for (const p of ways.way(r.train))
      if (m > p.m0 + 200 && m < p.m1 - 200) {
        const l = on.get(p.block) ?? on.set(p.block, []).get(p.block)!;
        for (const o of l) if (o.dir !== p.dir) meets.add([o.no, r.key].sort().join('/'));
        l.push({ no: r.key, dir: p.dir });
      }
    const { calls } = r.train,
      i = calls.findLastIndex((c) => c.m <= m);
    if (i >= calls.length - 1 || m - calls[i].m < 400 || calls[i + 1].m - m < 400) continue;
    const key = `${calls[i].c}>${calls[i + 1].c}${calls[i + 1].alt ? '~' : ''}`,
      l = line.get(key) ?? line.set(key, []).get(key)!;
    for (const o of l)
      if (Math.abs(o.m - (m - calls[i].m)) < 250) {
        const a = o.t.calls[o.i],
          b = o.t.calls[o.i + 1];
        // where the timetable itself has one pass the other out on the line there are more tracks
        if ((a.dep - calls[i].dep) * (b.arr - calls[i + 1].arr) >= 0) through.add([o.no, r.key].sort().join('/'));
      }
    l.push({ no: r.key, m: m - calls[i].m, t: r.train, i });
  }
}
