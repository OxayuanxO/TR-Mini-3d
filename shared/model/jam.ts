// Many trains very late in one place: trouble on the line, whether or not anyone has said so. On 2026-12-26 a train came off the rails at 柳營 at 15:08;
// the operations notices never mentioned it, while thirteen trains within sight of it ran up to 92 minutes late.
export interface Late {
  delay: number;
  /** A line, and how far along it in stations. */ line: number;
  k: number;
}
/** Late from here on counts, minutes. */
export const LATE = 15;
const TRAINS = 4,
  WORST = 30,
  NEAR = 3; // no such group on the ordinary days of the board's log (163 boards of 2026-12-16 to 24), and at both incidents of the 25th and 26th from the first board on
/** Groups of late trains, each within three stations of the next. One that was there before (`had`) stays until it is down to two trains or none is 20 minutes late, so that it does not come and go. */
export function jams<T extends Late>(all: T[], had: (x: T) => boolean = () => false): T[][] {
  const groups: T[][] = [];
  for (const x of all.filter((x) => x.delay >= LATE).sort((a, b) => a.line - b.line || a.k - b.k)) {
    const g = groups.at(-1),
      y = g?.at(-1);
    if (g && y && y.line === x.line && x.k - y.k <= NEAR) g.push(x);
    else groups.push([x]);
  }
  return groups.filter((g) => {
    const was = g.some(had),
      worst = Math.max(...g.map((x) => x.delay));
    return g.length >= (was ? 3 : TRAINS) && worst >= (was ? 20 : WORST);
  });
}
