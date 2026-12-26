// What a report says of the delay `h` minutes later, next to what the board then showed: v1 keeps the delay, the new model lets a train make up time where it can.
import { known, lateAt } from '../../../shared/model/delay.ts';
import { Trouble } from '../../../shared/model/trouble.ts';
import { net, type Day } from './boards.ts';
import { gain } from './play.ts';

export interface Told {
  v1: number;
  v2: number;
  real: number;
  calm: boolean;
}
const quiet = new Map<Day, Map<string, boolean>>();
function calm(d: Day): Map<string, boolean> {
  let m = quiet.get(d);
  if (m) return m;
  m = new Map();
  const seen = new Trouble(net);
  for (const x of [...d.reports].flatMap(([no, l]) => l.map((r) => ({ no, ...r }))).sort((a, b) => a.t - b.t)) {
    seen.add(x.no, x.station, x.delay, x.t);
    m.set(`${x.no}|${x.t}`, seen.calm(x.station, x.t, x.no));
  }
  quiet.set(d, m);
  return m;
}
export function foretell(d: Day, h: number): Told[] {
  const out: Told[] = [],
    ok = calm(d);
  for (const [no, l] of d.reports) {
    const tr = d.trains.get(no)!;
    for (const x of l) {
      const y = l.find((q) => q.t >= x.t + h * 60 && q.t < x.t + h * 60 + 240);
      if (!y) continue;
      const a = known(tr, x),
        b = known(tr, y),
        free = ok.get(`${no}|${x.t}`)!;
      out.push({ v1: a.late / 60, v2: lateAt(a, gain(tr), b.t, free) / 60, real: b.late / 60, calm: free });
    }
  }
  return out;
}
