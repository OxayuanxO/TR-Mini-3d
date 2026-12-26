/** Which elevation tiles come with the site (pipeline/src/hills.ts): zoom level to x and y of the first tile, x and y of the last. The rest is loaded from the open tile set. */
export const HILLS: Record<number, [number, number, number, number]> = {
  5: [25, 12, 27, 14],
  6: [51, 26, 54, 28],
  7: [105, 53, 108, 57],
  8: [211, 107, 216, 113],
  9: [425, 218, 430, 224],
  10: [851, 437, 860, 449],
};
export const HILLS_FROM = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/';
/** Where to fetch an elevation tile: a path within the site, or null for one that does not come with it. */
export function hillsAt(url: string): string | null {
  const m = url.startsWith(HILLS_FROM) && /^(\d+)\/(\d+)\/(\d+)\.png$/.exec(url.slice(HILLS_FROM.length));
  if (!m) return null;
  const [z, x, y] = m.slice(1).map(Number),
    b = HILLS[z];
  return b && x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3] ? `hills/${z}/${x}/${y}.png` : null;
}
/** Paths of all of them, for those who want to take the site along. */
export const hillFiles = () =>
  Object.entries(HILLS).flatMap(([z, [x0, y0, x1, y1]]) => {
    const out: string[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(`hills/${z}/${x}/${y}.png`);
    return out;
  });
