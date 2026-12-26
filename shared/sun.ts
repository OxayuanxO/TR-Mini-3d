// Where the sun stands over a place. Low-precision formulas of the Astronomical Almanac: good to about a hundredth of a degree this century.
const R = Math.PI / 180,
  DAY = 864e5;
/** Height above the horizon and compass bearing, in degrees. */
export function sun(ms: number, lat: number, lon: number): { alt: number; az: number } {
  const d = ms / DAY + 2440587.5 - 2451545,
    g = (357.529 + 0.98560028 * d) * R,
    q = 280.459 + 0.98564736 * d,
    L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R,
    e = (23.439 - 3.6e-7 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)),
    dec = Math.asin(Math.sin(e) * Math.sin(L)),
    H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra,
    p = lat * R;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)),
    az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(H));
  return { alt: alt / R, az: (((az / R) % 360) + 360) % 360 };
}
/** Sunrise and sunset on the Taiwan day that begins at `midnight`, as seconds of that day. */
export function riseSet(midnight: number, lat: number, lon: number): { rise: number; set: number } {
  const up = (s: number) => sun(midnight + s * 1000, lat, lon).alt > -0.833,
    find = (lo: number, hi: number, want: boolean) => {
      while (hi - lo > 5) {
        const m = (lo + hi) / 2;
        if (up(m) === want) hi = m;
        else lo = m;
      }
      return (lo + hi) / 2;
    };
  return { rise: find(0, 43200, true), set: find(43200, 86400, false) };
}
const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 in daylight, 1 when the sky is dark (about half an hour after sunset). */
export const nightness = (alt: number) => 1 - ease(-7, 3, alt);
/** How much the low sun colours the sky: 1 at the horizon, 0 high up and deep down. */
export const glow = (alt: number) => ease(-8, -1, alt) * (1 - ease(1, 11, alt));
export type Facing = 'front' | 'back' | 'side' | 'low';
/** How a train running on bearing `heading` is lit: the sun on its nose, behind it, or from the side; 'low' when there is no sun. */
export function lit(
  at: { alt: number; az: number },
  heading: number,
): { facing: Facing; /** Which side of the track the sun is on, seen along the heading. */ side: 'left' | 'right' } {
  const d = ((at.az - heading + 540) % 360) - 180; // sun relative to where the train goes: 0 = it runs into the sun
  return {
    facing: at.alt < -0.833 ? 'low' : Math.abs(d) < 60 ? 'front' : Math.abs(d) > 120 ? 'back' : 'side',
    side: d < 0 ? 'left' : 'right',
  };
}
