// Where TRA's station boards end a run early, or let it begin later than usual. The boards mark a train as cancelled station by station, and take a mark down again
// some time after the train was due; nothing says in words that the rest of the run is off.
export interface Stop {
  c: string;
  arr: number;
  pass?: unknown;
}
/** The live board's last word on the train: the station, 0 entering, 1 standing, 2 left, and the minutes since. */
export interface Last {
  station: string;
  status: number;
  quiet: number;
}
export const QUIET = 10;
/** Seconds ahead for which the boards are known to mark every cancelled stop: 2138 on 2026-12-20 had marks two hours and forty minutes ahead. A stop nearer than this without a mark is served. */
export const SHOWN = 9000;
const marksOf = (calls: Stop[], marks: string[]) =>
    calls.flatMap((c, i) => (!c.pass && marks.includes(c.c) ? [i] : [])),
  stopAfter = (calls: Stop[], i: number) => calls.findIndex((c, k) => k > i && !c.pass);
/**
 * Index of the first call the train makes when only the beginning of its run is off, 0 when it starts where it always does. 1288 on
 * 2026-12-25: 苗栗, 豐富 and 造橋 marked, 竹南 not, and TRA's own page said "苗栗-竹南間停駛"; it ran from 竹南. What tells it from a
 * train that is off altogether is its last stop, which has a mark then.
 */
export function startFrom(calls: Stop[], marks: string[], last: Last | null, sec: number | null): number {
  const at = marksOf(calls, marks),
    next = at.length ? stopAfter(calls, at.at(-1)!) : -1,
    first = stopAfter(calls, -1);
  if (next < 0) return 0;
  if (last) return at[0] === first && calls.findIndex((c) => c.c === last.station) >= next ? next : 0;
  if (sec === null) return at[0] === first ? next : 0;
  if (
    calls.some((c, i) => !c.pass && i < at.at(-1)! && !at.includes(i) && c.arr >= sec) ||
    calls[next].arr - sec > SHOWN
  )
    return 0; // a stop ahead before the marks is served; or it is too early to tell
  return calls.at(-1)!.arr >= sec || at.length > 1 ? next : 0; // when all is over one leftover mark says nothing
}
/**
 * Index of the first call the train no longer makes: 0 if it does not run at all, -1 if nothing says it stops short.
 * `last` is null when the live board does not have the train; `sec` is the time now in seconds of the run's day, null without a live board.
 */
export function cutFrom(calls: Stop[], marks: string[], last: Last | null, sec: number | null): number {
  const at = marksOf(calls, marks);
  if (!at.length) return -1;
  if (!last) {
    // never seen: off altogether if it is cancelled where it starts or where it would be next
    const next = sec === null ? -1 : calls.findIndex((c) => !c.pass && c.arr >= sec),
      on = stopAfter(calls, at.at(-1)!);
    if (sec !== null && on > 0 && calls[on].arr >= sec && calls[on].arr - sec <= SHOWN) return -1; // it calls again after the marks: stops left out, not the end of the run
    return at.includes(next) ? 0 : at[0];
  }
  // seen: it ran at least that far, so only marks ahead of it count
  const pos = calls.findIndex((c) => c.c === last.station),
    k = at.find((i) => i >= (pos < 0 ? 0 : pos + (last.status === 2 ? 1 : 0)));
  // one marked station with the train still reporting may be a skipped stop; cancelled at its last stop, or gone quiet, it ends there
  return k !== undefined && (at.at(-1) === calls.length - 1 || last.quiet >= QUIET) ? k : -1;
}
/** The last stop the train still makes before call `k`. */
export const lastStop = (calls: Stop[], k: number) => {
  for (let i = k - 1; i > 0; i--) if (!calls[i].pass) return i;
  return 0;
};
/**
 * Stops before the cut that may be off as well. A mark is taken down once the train was due there by the timetable, however late it is:
 * 1237 on 2026-12-25, eleven minutes late, had lost its mark at 竹南 before it got near. From the end of the run backwards, those are the stops
 * whose time has passed while the train was not seen there yet. `since`: when its marks were first seen here; a stop that had none by then is served.
 */
export function doubtful(
  calls: Stop[],
  cut: number,
  last: Last | null,
  sec: number | null,
  since: number | null,
): number[] {
  const out: number[] = [],
    pos = last ? calls.findIndex((c) => c.c === last.station) : -1;
  if (cut <= 0 || sec === null) return out;
  for (let i = cut - 1; i > pos; i--) {
    const c = calls[i];
    if (c.pass) continue;
    if (c.arr >= sec || (since !== null && c.arr >= since)) break;
    out.unshift(i);
  }
  return out;
}
