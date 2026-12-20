// Where TRA's station boards end a run early. The boards mark a train as cancelled station by station, and take a mark down again
// some time after the train was due; nothing says in words that the rest of the run is off.
export interface Stop { c: string; arr: number; pass?: unknown }
/** The live board's last word on the train: the station, 0 entering, 1 standing, 2 left, and the minutes since. */
export interface Last { station: string; status: number; quiet: number }
export const QUIET = 10;
/**
 * Index of the first call the train no longer makes: 0 if it does not run at all, -1 if nothing says it stops short.
 * `last` is null when the live board does not have the train; `sec` is the time now in seconds of the run's day, null without a live board.
 */
export function cutFrom(calls: Stop[], marks: string[], last: Last | null, sec: number | null): number {
  const at = calls.flatMap((c, i) => (!c.pass && marks.includes(c.c) ? [i] : []));
  if (!at.length) return -1;
  if (!last) { // never seen: off altogether if it is cancelled where it starts or where it would be next
    const next = sec === null ? -1 : calls.findIndex((c) => !c.pass && c.arr >= sec);
    return at.includes(next) ? 0 : at[0];
  }
  // seen: it ran at least that far, so only marks ahead of it count
  const pos = calls.findIndex((c) => c.c === last.station), k = at.find((i) => i >= (pos < 0 ? 0 : pos + (last.status === 2 ? 1 : 0)));
  // one marked station with the train still reporting may be a skipped stop; cancelled at its last stop, or gone quiet, it ends there
  return k !== undefined && (at.at(-1) === calls.length - 1 || last.quiet >= QUIET) ? k : -1;
}
/** The last stop the train still makes before call `k`. */
export const lastStop = (calls: Stop[], k: number) => { for (let i = k - 1; i > 0; i--) if (!calls[i].pass) return i; return 0; };
