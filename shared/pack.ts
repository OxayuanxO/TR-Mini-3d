// Points of the tracks in the station files: degrees × 10^8 and centimetres of height, the first in full and every other as the step from the one before. A place that two
// tracks share comes out as the very same numbers from both.
type P3 = [number, number, number];
const FINE = 1e8;
export const pack = (p: P3[]): number[] => {
  const was = [0, 0, 0];
  return p.flatMap(([lon, lat, z]) =>
    [lon * FINE, lat * FINE, z * 100].map((v, k) => {
      const n = Math.round(v),
        d = n - was[k];
      was[k] = n;
      return d;
    }),
  );
};
const open = (l: number[]): P3[] => {
  const out: P3[] = [];
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < l.length; i += 3) {
    x += l[i];
    y += l[i + 1];
    z += l[i + 2];
    out.push([x / FINE, y / FINE, z / 100]);
  }
  return out;
};
/** Writes the points of every track of a station file out in full, once. */
export function unpack<T extends { edges: Record<string, { p: unknown }> }>(f: T): T {
  for (const e of Object.values(f.edges))
    if (Array.isArray(e.p) && typeof e.p[0] === 'number') e.p = open(e.p as number[]);
  return f;
}
