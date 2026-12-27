// Sums behind the blue dot: which way a phone points, how far a reading may be out, and how close to look.
const RAD = Math.PI / 180,
  ROUND = 40075016.686;
export type LngLat = [number, number];

/**
 * Compass bearing a phone points to, from the angles its sensors give (W3C DeviceOrientation, earth frame), or null when they do not say.
 * `turned` is how far the screen's content is rotated on the device. A phone lying flat points with the top of its screen, one held
 * upright with its back; the two are added, so that it does not jump on the way from one to the other.
 */
export function facing(alpha: number, beta: number, gamma: number, turned = 0): number | null {
  const [sa, ca, sb, cb, sg, cg, st, ct] = [alpha, beta, gamma, turned].flatMap((v) => [
    Math.sin(v * RAD),
    Math.cos(v * RAD),
  ]);
  const x = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg],
    y = [-sa * cb, ca * cb],
    z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg];
  const east = y[0] * ct + x[0] * st - z[0],
    north = y[1] * ct + x[1] * st - z[1];
  return Math.hypot(east, north) < 0.2 ? null : (Math.atan2(east, north) / RAD + 360) % 360;
}
/** The shorter way round from one bearing to another, -180 to 180. */
export const swing = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;
export function metres(p: LngLat, q: LngLat): number {
  const a =
    Math.sin(((q[1] - p[1]) * RAD) / 2) ** 2 +
    Math.cos(p[1] * RAD) * Math.cos(q[1] * RAD) * Math.sin(((q[0] - p[0]) * RAD) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** A circle on the ground, as a closed ring. */
export const ring = (p: LngLat, m: number, n = 72): LngLat[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((i % n) / n) * 2 * Math.PI,
      d = (m / ROUND) * 360;
    return [p[0] + (d * Math.sin(a)) / Math.cos(p[1] * RAD), p[1] + d * Math.cos(a)];
  });
/** The zoom at which `m` metres on the ground measure `px` pixels. */
export const zoomFor = (m: number, lat: number, px: number) =>
  Math.log2((ROUND * Math.cos(lat * RAD) * px) / (512 * m));
/** A distance or an error in words, no finer than it is known. */
export const away = (m: number) => {
  const step = m < 100 ? 5 : m < 995 ? 10 : 0;
  return step
    ? `${Math.max(5, Math.round(m / step) * step)} 公尺`
    : `${m < 99_500 ? (m / 1000).toFixed(1) : Math.round(m / 1000).toLocaleString('en')} 公里`;
};
