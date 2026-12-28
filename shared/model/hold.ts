// Held, or let go first? A slower train is ready to leave a station with a second track and a faster one is behind it. What dispatchers then do was
// read off TRA's records of 17 days, 28,000 such moments, by logistic regression (npm run learn -- fit); how, and how often it is right: docs/v2/model.md.
// Sixteen more days, and twelve more circumstances, made it right in 0.1 of 100 cases more: it is as good as it gets.
/** Where the timetable has the one pass the other: here, at the next station with a second track, or at neither. */
export type Meant = 'here' | 'next' | 'none';
/** By way ("4120>4130", from here to the next station with a second track): how much sooner than elsewhere trains are held here, below 0 later. */
export type Habits = Record<string, number>;
/** What speaks for holding it: a constant, then for every minute that would lie between the two at that next station, and for every minute it would stand here. */
export const RULE: Record<Meant, [number, number, number]> = {
    here: [3.943, -0.32, -0.577],
    next: [1.547, -0.876, -0.575],
    none: [1.558, -0.738, -0.388],
  },
  /** Another one is still in its place at that next station when it would come there. */ BUSY = 1.997;
/** Standing longer than so many minutes speaks no more against it. */
const LONG = 12,
  /** In doubt it is held. */ DOUBT = 0.1;
/** Above 0 more often held than not. `between` and `stand` in seconds. */
export const forHolding = (meant: Meant, between: number, stand: number, busy: boolean): number => {
  const [a, b, c] = RULE[meant];
  return a + (b * between) / 60 + c * Math.min(LONG, stand / 60) + (busy ? BUSY : 0);
};
export const held = (meant: Meant, between: number, stand: number, busy: boolean, habit: number): boolean =>
  forHolding(meant, between, stand, busy) + habit > -DOUBT;
