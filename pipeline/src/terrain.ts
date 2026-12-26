// Heights of the ground from the open elevation tiles that hills.ts fetched.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const raw = new URL('../../raw/hills/', import.meta.url).pathname,
  tiles = new Map<string, Float64Array | null>(),
  Z = 10,
  N = 2 ** Z * 256;
export const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c,
    x = Math.abs(p - a),
    y = Math.abs(p - b),
    z = Math.abs(p - c);
  return x <= y && x <= z ? a : y <= z ? b : c;
};
/** Heights in a terrarium PNG (8 bits, RGB or RGBA). */
export function heights(png: Buffer): Float64Array {
  const w = png.readUInt32BE(16),
    h = png.readUInt32BE(20),
    n = png[25] === 6 ? 4 : 3;
  if (png[24] !== 8 || (png[25] !== 2 && png[25] !== 6) || png[28]) throw new Error('not a plain RGB PNG');
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const len = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + len));
    at += len + 12;
  }
  const d = inflateSync(Buffer.concat(parts)),
    px = new Uint8Array(w * h * n),
    row = w * n,
    e = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const f = d[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x,
        a = x >= n ? px[i - n] : 0,
        b = y ? px[i - row] : 0,
        c = x >= n && y ? px[i - row - n] : 0;
      px[i] =
        d[y * (row + 1) + 1 + x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? paeth(a, b, c) : 0);
    }
  }
  for (let i = 0; i < e.length; i++) e[i] = px[i * n] * 256 + px[i * n + 1] + px[i * n + 2] / 256 - 32768;
  return e;
}
const tile = (x: number, y: number) => {
  const f = `${raw}${Z}-${x}-${y}.png`;
  if (!tiles.has(f)) tiles.set(f, existsSync(f) ? heights(readFileSync(f)) : null);
  return tiles.get(f)!;
};
/** How much the ground rises and falls within some 200 m of a place, in metres; null where there is no tile. The tiles have a height every 140 m: enough to tell a hill from a plain, not to draw one. */
export function relief(lon: number, lat: number): number | null {
  const a = (lat * Math.PI) / 180,
    X = Math.floor(((lon + 180) / 360) * N),
    Y = Math.floor(((1 - Math.log(Math.tan(a) + 1 / Math.cos(a)) / Math.PI) / 2) * N);
  let lo = Infinity,
    hi = -Infinity;
  for (let x = X - 1; x <= X + 1; x++)
    for (let y = Y - 1; y <= Y + 1; y++) {
      const t = tile(x >> 8, y >> 8);
      if (!t) return null;
      const h = Math.max(0, t[(y & 255) * 256 + (x & 255)]);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return hi - lo;
}
