// From this site's timetable to what a passenger display needs to know.
import type { Active, Run } from '../../core/data.ts';
import { serviceOf, type Phase, type Trip } from './words.ts';

/** The stops of a train as passengers are told them: no passing times, nothing that is cancelled. */
export function tripOf(
  run: Run,
  cut: number,
  name: (c: string) => { zh: string; en: string },
): { trip: Trip; at: number[] } {
  const { train: t } = run,
    at = t.calls.map((_, i) => i).filter((i) => !t.calls[i].pass && !(cut >= 0 && i >= cut)),
    note = run.note ?? '',
    free = /暫停自由座/.test(note) ? null : /第?\s*(\d+)(?:\s*[-~～至]\s*(\d+))?\s*節(?:車廂)?為自由座/.exec(note),
    lounge = /第\s*(\d+)\s*節為騰雲座艙/.exec(note);
  return {
    at,
    trip: {
      no: t.no,
      cls: t.cls,
      service: serviceOf(t.cls, run.kind),
      line: t.line,
      all: !t.calls.some((c) => c.pass && !c.hold),
      stops: at.map((i) => ({ code: t.calls[i].c, ...name(t.calls[i].c), arr: t.calls[i].arr, door: null })),
      free: free ? [+free[1], +(free[2] ?? free[1])] : null,
      business: lounge ? +lounge[1] : 0,
    },
  };
}
/** What the train is about: standing, just off, under way, or nearly there. Real displays change at about these moments; no source gives them exactly. */
export function phaseOf(a: Active, at: number[]): Phase {
  const { calls } = a.run.train,
    w = a.where,
    here = w.kind === 'stop' ? at.indexOf(w.at) : -1,
    last = at.length - 1;
  if (here >= 0) return { kind: here === last ? 'terminal' : here ? 'stop' : 'origin', i: here };
  const from = w.kind === 'run' ? w.from : w.at,
    i = at.findIndex((k) => k > from);
  if (i < 1) return { kind: i < 0 ? 'terminal' : 'origin', i: i < 0 ? last : 0 };
  const off = calls[at[i - 1]].dep,
    due = calls[at[i]].arr,
    k = Math.min(1, ((due - off) * 0.6) / 85);
  return { kind: a.t - off < 25 * k ? 'depart' : due - a.t < 60 * k ? 'approach' : 'run', i };
}
