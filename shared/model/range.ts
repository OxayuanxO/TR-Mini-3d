// How sure a time further on is. Measured on the board reports of seven days: how far off the delay was that much later, for seven trains in ten or more (tests/model/move.ts checks that).
/** Minutes ahead from which a row counts, minutes too early, minutes too late. */
type Row = [ahead: number, before: number, after: number];
const CALM: Row[] = [
    [20, 2, 5],
    [30, 2, 7],
  ],
  TROUBLE: Row[] = [
    [5, 2, 6],
    [10, 2, 10],
    [15, 3, Infinity],
  ],
  /** On time so far, but trains are losing time around it. */ TOUCHED: Row[] = [[30, 1, 4]];
/** Minutes late from which a train counts as late here. */
const LATE = 3;
/** How many minutes before and after its likely time a train may come, `late` minutes late then and `now` at present; null when that is close enough to give one time. */
export function range(
  late: number,
  ahead: number,
  calm: boolean,
  now = late,
): { before: number; after: number } | null {
  const behind = Math.max(late, now) >= LATE;
  if (!behind && calm) return null;
  const row = (!behind ? TOUCHED : calm ? CALM : TROUBLE).findLast((r) => ahead >= r[0]);
  return row ? { before: row[1], after: row[2] } : null;
}
