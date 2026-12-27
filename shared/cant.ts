// Outer rails lie higher in curves; the station files say by how much, see pipeline/src/cant.ts.
/** Between the middles of the rail heads, metres; from the base of the rails to the contact wire. */
const WIDE = 1.13,
  WIRE = 5.3;
/** Metres by which the left rail lies higher than the right one `s` metres along a track; `list` holds places, 0.1 m, and heights, mm. */
export function cantAt(list: number[] | undefined, s: number): number {
  if (!list?.length) return 0;
  const x = s * 10;
  if (x <= list[0]) return list[1] / 1000;
  let i = 2;
  while (i < list.length - 2 && list[i] < x) i += 2;
  const a = list[i - 2],
    b = list[i],
    t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return (list[i - 1] + (list[i + 1] - list[i - 1]) * t) / 1000;
}
/** How far to the left the wire hangs over a track that lies like this, so that it stays over the middle of the leaning cars. */
export const lean = (cant: number, up = WIRE) => (-cant / WIDE) * up;
/** How far the middle of the track is raised: enough for the inner ends of the sleepers to stay at their height, so that they do not sink into the ground. */
export const lift = (cant: number) => Math.abs(cant) * 0.93;
/** Height of a place `y` metres left of the middle. */
export const tip = (cant: number, y: number) => lift(cant) + (cant / WIDE) * y;
/** How far the cars lean, radians, to the right where the left rail is higher. */
export const roll = (cant: number) => Math.asin(cant / WIDE);
