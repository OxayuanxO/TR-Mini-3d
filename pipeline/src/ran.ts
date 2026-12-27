// What TDX kept of a past day, minute by minute, made as short as the page needs it.
import { note, thin, type Hour, type Ran, type Report } from '../../shared/ran.ts';

export interface Told {
  no: string;
  station: string;
  delay: number;
  /** Seconds of the day. */ t: number;
}
/** The rows of TDX's file of delays (LiveTrainDelay as CSV), by the day they are of. */
export function readDelays(csv: string): Map<string, Told[]> {
  const out = new Map<string, Told[]>();
  for (const l of csv.split('\n')) {
    const m = /^"(\w+)","(\d{4})",.*,(\d+),(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)[^,]*,[^,]*$/.exec(l.trim());
    if (!m) continue;
    const day = m[4].replaceAll('-', '');
    (out.get(day) ?? out.set(day, []).get(day)!).push({
      no: m[1],
      station: m[2],
      delay: +m[3],
      t: +m[5] * 3600 + +m[6] * 60 + +m[7],
    });
  }
  return out;
}
export function toRan(day: string, rows: Told[]): Ran {
  const by = new Map<string, Report[]>(),
    hour: Hour = {};
  for (const { no, t, station, delay } of rows)
    (by.get(no) ?? by.set(no, []).get(no)!).push({ t, station, status: 2, delay });
  for (const [no, l] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
    for (const x of thin(l.sort((a, b) => a.t - b.t))) note(hour, no, x);
  return { v: 1, day, full: true, hours: { '00': hour }, off: {} };
}
