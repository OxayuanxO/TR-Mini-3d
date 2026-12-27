// Which trains have fallen further behind lately, and where. The service keeps this from one board to the next and sends it along, so that a page that
// has just been opened knows as much about it as one that has been watching; with a key of one's own the page keeps it itself.

/** Minutes a train loses to count, and seconds it is remembered, which is also how long a train is compared with itself. */
export const LOST = 3,
  LASTS = 1200;
/** `t` in seconds, any clock as long as it is the same one. */
export type Slip = [no: string, station: string, t: number];
export interface Saved {
  last: Record<string, [t: number, delay: number]>;
  lost: Slip[];
}
export class Slips {
  lost: Slip[];
  private last: Map<string, [t: number, delay: number]>;
  constructor(saved?: Saved) {
    this.lost = saved?.lost ?? [];
    this.last = new Map(Object.entries(saved?.last ?? {}));
  }
  /** A report of a train, in the order they come. */
  add(no: string, station: string, delay: number, t: number) {
    const was = this.last.get(no);
    if (was && t < was[0]) return;
    const old = !was || t - was[0] > LASTS,
      more = !old && delay - was[1] >= LOST;
    if (more) this.lost.push([no, station, t]);
    if (old || more || delay < was[1]) this.last.set(no, [t, delay]);
  }
  /** What still counts at `t`, to be kept as text. Forgets the rest. */
  save(t: number): Saved {
    this.lost = this.lost.filter((x) => t - x[2] <= LASTS);
    for (const [no, x] of this.last) if (t - x[0] > LASTS) this.last.delete(no);
    return { last: Object.fromEntries(this.last), lost: this.lost };
  }
}
