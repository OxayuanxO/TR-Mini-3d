// Hill shading for the views from afar, packed small enough to come with the site: the open elevation tiles weigh 120 kB each, and twenty of them were
// three quarters of all that a first visit had to load. Each tile has at most 256 heights, a few metres apart, written as
// PNG with a palette of the same terrarium colours, so the map reads them like the originals. The sea floor counts as sea. Run once: node pipeline/src/hills.ts
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { HILLS } from '../../shared/hills.ts';

const root = new URL('../../', import.meta.url).pathname, raw = `${root}raw/hills/`, out = `${root}web/public/hills/`; mkdirSync(raw, { recursive: true });
const paeth = (a: number, b: number, c: number) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
/** Heights in a terrarium PNG (8 bits, RGB or RGBA). */
function heights(png: Buffer): Float64Array {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), n = png[25] === 6 ? 4 : 3; if (png[24] !== 8 || (png[25] !== 2 && png[25] !== 6) || png[28]) throw new Error('not a plain RGB PNG');
  const parts: Buffer[] = []; for (let at = 8; at < png.length;) { const len = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + len)); at += len + 12; }
  const d = inflateSync(Buffer.concat(parts)), px = new Uint8Array(w * h * n), row = w * n, e = new Float64Array(w * h);
  for (let y = 0; y < h; y++) { const f = d[y * (row + 1)]; for (let x = 0; x < row; x++) { const i = y * row + x, a = x >= n ? px[i - n] : 0, b = y ? px[i - row] : 0, c = x >= n && y ? px[i - row - n] : 0; px[i] = d[y * (row + 1) + 1 + x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? paeth(a, b, c) : 0); } }
  for (let i = 0; i < e.length; i++) e[i] = px[i * n] * 256 + px[i * n + 1] + px[i * n + 2] / 256 - 32768; return e;
}
const chunk = (kind: string, body: Buffer) => { const b = Buffer.alloc(body.length + 12); b.writeUInt32BE(body.length, 0); b.write(kind, 4, 'latin1'); body.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, body.length + 8)), body.length + 8); return b; };
function packed(e: Float64Array, least: number): Buffer {
  let top = 0; for (const h of e) top = Math.max(top, h); const step = Math.max(least, Math.ceil(top / 255)), w = Math.sqrt(e.length), idx = Uint8Array.from(e, (h) => (h <= 0 ? 0 : Math.max(1, Math.round(h / step)))); // the lowest land stays above the sea
  const line = Buffer.alloc((w + 1) * w), tries = [0, 1, 2, 4].map((f) => { for (let y = 0; y < w; y++) { line[y * (w + 1)] = f; for (let x = 0; x < w; x++) { const i = y * w + x, a = x ? idx[i - 1] : 0, b = y ? idx[i - w] : 0, c = x && y ? idx[i - w - 1] : 0; line[y * (w + 1) + 1 + x] = idx[i] - (f === 1 ? a : f === 2 ? b : f === 4 ? paeth(a, b, c) : 0); } } return deflateSync(line, { level: 9, memLevel: 9 }); }).sort((a, b) => a.length - b.length);
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(w, 4); head.set([8, 3, 0, 0, 0], 8); const last = Math.max(...idx), pal = Buffer.from(Array.from({ length: last + 1 }, (_, i) => [(i * step + 32768) >> 8, (i * step) & 255, 0]).flat());
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('PLTE', pal), chunk('IDAT', tries[0]), chunk('IEND', Buffer.alloc(0))]);
}
const list = Object.entries(HILLS).flatMap(([z, [x0, y0, x1, y1]]) => Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, (_, i) => [+z, x0 + (i % (x1 - x0 + 1)), y0 + Math.floor(i / (x1 - x0 + 1))])), size = new Map<number, [number, number, number]>(); rmSync(out, { recursive: true, force: true });
const left = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { for (let t = left.shift(); t; t = left.shift()) {
  const [z, x, y] = t, name = `${raw}${z}-${x}-${y}.png`; if (!existsSync(name)) { const r = await fetch(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${z}/${x}/${y}.png`, { headers: { 'user-agent': 'railway-data-build/1.0' }, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${r.status} for ${z}/${x}/${y}`); writeFileSync(name, Buffer.from(await r.arrayBuffer())); }
  const from = readFileSync(name), to = packed(heights(from), z < 9 ? 8 : z < 10 ? 6 : 4); mkdirSync(`${out}${z}/${x}`, { recursive: true }); writeFileSync(`${out}${z}/${x}/${y}.png`, to); const s = size.get(z) ?? [0, 0, 0]; size.set(z, [s[0] + 1, s[1] + from.length, s[2] + to.length]);
} })); for (const [z, [n, a, b]] of [...size].sort((p, q) => p[0] - q[0])) console.log(`z${z}: ${n} tiles, ${Math.round(a / 1000)} kB -> ${Math.round(b / 1000)} kB`);
