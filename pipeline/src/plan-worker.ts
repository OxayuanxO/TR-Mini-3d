// Settles some of the timetables on a core of its own (see settleAll in plan.ts).
import { parentPort, workerData } from 'node:worker_threads';
import { loadDays } from './archive.ts';
import { planOf, unsettled } from './plan.ts';
const days = loadDays();
let was = 0;
for (const [date, i] of workerData as [string, number][]) {
  const plan = planOf(days.find((d) => d.date === date)!.versions[i]);
  parentPort!.postMessage({ date, i, plan, left: unsettled - was });
  was = unsettled;
}
