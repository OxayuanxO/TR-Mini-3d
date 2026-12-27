// A late train makes the next one late that runs with the same cars. On 2026-12-27, the morning after a train came off the rails at 柳營, 3713 came into 沙崙 half an hour
// after 3716 should have left with its cars: 3716 left 40 minutes late, 36 were expected.
/** Minutes it takes at least to send a set back, where the timetable gives it that long. */
export const TURN = 6;
/** Fewer minutes than this are not worth telling; with more than this TRA is likely to send other cars: 3208 came 88 minutes late on 2026-12-26, and 3287 left in time. */
const LEAST = 3,
  MOST = 60;
/** Seconds late a train leaves at `dep` whose cars are due in at `end` (both seconds of one day) and come `late` seconds behind that. 0: in time, or nobody can say. */
export function leaves(end: number, late: number, dep: number): number {
  const gap = dep - end;
  if (gap < 0) return 0;
  const by = late - gap + Math.min(TURN * 60, gap);
  return by >= LEAST * 60 && by <= MOST * 60 ? Math.round(by / 60) * 60 : 0;
}
