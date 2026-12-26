// The shape of a turnout. The rail data lets the two tracks part at one point, where their middles would cross if both ran straight. Real turnouts begin
// well before that point: the track that turns off leaves the other in a curve, and the inner rails cross at the frog about as far behind it. Trains and
// the model of the rails both follow the curves worked out here, so that wheels run on the rails.

/** Between the running edges of the rails, metres. */
export const GAUGE = 1.067;
export interface Leg {
  /** Track that leaves the switch: its edge × 2, + 1 when it leaves from the edge's end. */ state: number;
  /** How far it turns from the direction of the stem, radians, left positive. */ turn: number;
}
export interface Turnout {
  /** Place in the station file. */ i: number;
  key: string;
  /** Track the legs part from, as a state that leaves the switch. */ stem: number;
  /** From left to right, looking from the stem. */ legs: Leg[];
  /** Place of each leg in the station file, in the same order. */ order: number[];
  /** Metres before and after the point where the curve begins and ends. */ reach: number;
}
/** How far to the left of the drawn line the middle of the track really lies, `s` metres past the point (before it: negative). */
export const bend = (turn: number, reach: number, s: number) =>
  Math.abs(s) >= reach ? 0 : (turn / (4 * reach)) * (reach - Math.abs(s)) ** 2;

/** `heading` gives the direction of a track leaving a switch, `len` its length, `apart` how far two of them are from each other so many metres on. */
export function turnouts(
  list: { p: number[]; stem: number; legs: number[] }[],
  heading: (state: number) => number | null,
  len: (state: number) => number,
  apart: (a: number, b: number, s: number) => number,
): Turnout[] {
  const all = list.flatMap((s, i) => {
    const back = heading(s.stem);
    if (back === null || s.legs.length < 2) return [];
    const legs = s.legs
      .map((state, k) => {
        const h = heading(state);
        return h === null
          ? null
          : { state, k, turn: Math.atan2(Math.sin(h - back - Math.PI), Math.cos(h - back - Math.PI)) };
      })
      .filter((x) => x !== null)
      .sort((a, b) => b.turn - a.turn);
    if (legs.length < 2) return [];
    const angle = Math.max(0.03, legs[0].turn - legs.at(-1)!.turn);
    const reach = Math.min(12, (0.8 * GAUGE) / angle, 0.45 * len(s.stem), ...legs.map((l) => 0.45 * len(l.state)));
    return [
      {
        i,
        key: `${s.stem}`,
        stem: s.stem,
        legs: legs.map(({ state, turn }) => ({ state, turn })),
        order: legs.map((l) => l.k),
        reach,
      },
    ];
  });
  // where one switch follows right behind another, its tongues begin only behind the frog of the first: they are shorter then, but not less than half
  const leaves = new Map<number, Turnout>();
  for (const t of all) for (const l of t.legs) leaves.set(l.state, t);
  return all.map((t) => {
    const a = leaves.get(t.stem ^ 1);
    if (!a) return t;
    const L = len(t.stem),
      me = t.stem ^ 1;
    let frog = 0;
    for (const o of a.legs) {
      if (o.state === me) continue;
      const most = Math.min(L, len(o.state));
      let s = 1;
      while (s < most && apart(me, o.state, s) < GAUGE) s += 0.25;
      frog = Math.max(frog, s);
    }
    const room = L - frog - 0.7;
    return room >= t.reach ? t : { ...t, reach: Math.max(Math.min(3, t.reach), t.reach / 2, room) };
  });
}
