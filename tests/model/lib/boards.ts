// The recorded reports of TRA's board with the timetable of those days, for trying the model on what really happened.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { applyPlan, type Plan } from '../../../shared/model/dispatch.ts';
import { makeTrain, Net, type Pattern, type Train } from '../../../shared/model/engine.ts';
import type { Report } from '../../../shared/model/delay.ts';
import { floors } from '../../../shared/model/slack.ts';

const root = new URL('../../../', import.meta.url).pathname,
  types = JSON.parse(readFileSync(`${root}data/train-types.json`, 'utf8')).types as Record<string, { icon: string }>;
type Row = [number, string, string, number, number];
const file = JSON.parse(gunzipSync(readFileSync(`${root}tests/data/boards.json.gz`)).toString()) as {
  patterns: Pattern[];
  days: Record<string, { trains: number[]; plan?: Plan; reports: Row[] }>;
};
export const net = new Net(JSON.parse(readFileSync(`${root}data/rail/network.json`, 'utf8')));
export const kind = (t: Train) => types[t.cls]?.icon ?? 'other';
const all = file.patterns.map((p, i) => makeTrain(net, i, p));
export const floor = floors(
  all.filter((t) => !!t),
  kind,
);
export interface Day {
  date: string;
  trains: Map<string, Train>;
  reports: Map<string, Report[]>;
}
export const days: Day[] = Object.entries(file.days).map(([date, d]) => {
  const ids = d.trains.filter((i) => all[i]),
    trains = new Map(
      applyPlan(
        ids.map((i) => all[i]!),
        d.plan,
      ).map((t) => [t.no, t]),
    ),
    reports = new Map<string, Report[]>();
  for (const [t, no, station, status, delay] of d.reports)
    (reports.get(no) ?? reports.set(no, []).get(no)!).push({ t, station, status, delay });
  return { date, trains, reports };
});
/** What TRA had announced while the boards were recorded: between these stations trains took turns on one track. */
export const told: Record<string, { between: string[]; from: string; to: string }> = {
  '20261226': { between: ['4120', '4130', '4140'], from: '15:08', to: '31:14' },
};
/** Stretches of time recorded about once a minute. */
export const windows: [string, string, string][] = [
  ['20261220', '08:35', '09:01'],
  ['20261220', '09:33', '10:14'],
  ['20261224', '13:57', '14:18'],
  ['20261225', '20:31', '21:22'],
  ['20261226', '18:47', '19:33'],
  ['20261227', '10:48', '12:04'],
];
export const secOf = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 3600 + m * 60;
};
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
export const pct = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
