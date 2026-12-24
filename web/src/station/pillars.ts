// The pillars of an underground platform: a row down its middle, where it is wide enough. Both the hall that draws them and the layout that keeps
// name boards and benches out of them ask here, so the two always agree. Where they really stand is not published: the spacing is an estimate.
type V = [number, number];
/** Half the size of a pillar, along the platform and across it, with its skirting. */
export const PILLAR = { x: 0.57, y: 0.47 };
/** Middle of each pillar. `ring` is the platform's outline without its first point again at the end, `axis` the way the station runs. */
export function pillars(ring: number[][], [ux, uy]: V): V[] {
  const at = ring.map((q) => q[0] * ux + q[1] * uy), lo = Math.min(...at), hi = Math.max(...at), n = ring.length, out: V[] = [];
  for (let s = lo + 12; s < hi - 8; s += 10) {
    const ys: number[] = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((at[i] <= s) === (at[j] <= s)) continue; const t = (s - at[i]) / (at[j] - at[i]), x = ring[i][0] + (ring[j][0] - ring[i][0]) * t, y = ring[i][1] + (ring[j][1] - ring[i][1]) * t; ys.push(-x * uy + y * ux); }
    if (ys.length < 2) continue; const y0 = Math.min(...ys), y1 = Math.max(...ys), y = (y0 + y1) / 2; if (y1 - y0 >= 5.2) out.push([s * ux - y * uy, s * uy + y * ux]);
  }
  return out;
}
