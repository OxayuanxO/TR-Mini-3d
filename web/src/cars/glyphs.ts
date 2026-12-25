// Lettering on the cars (numbers, train names): drawn once into a shared sheet. The top left corner is solid white, which everything else uses.
const W = 1024, H = 512;
type Sheet = HTMLCanvasElement | OffscreenCanvas;
let sheet: Sheet | null = null, g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null, x = 12, y = 12;
const known = new Map<string, { uv: [number, number, number, number]; ratio: number }>();
let tall = 0; // the highest letter in the current row
/** Goes up whenever something was added. */
export let version = 0;
export function letterSheet(): Sheet | null {
  if (sheet) return sheet;
  if (typeof document !== 'undefined') { sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H; } else if (typeof OffscreenCanvas !== 'undefined') sheet = new OffscreenCanvas(W, H); else return null;
  g = sheet.getContext('2d') as CanvasRenderingContext2D | null; if (!g) return (sheet = null);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); version++;
  return sheet;
}
/** The emblem of the railway, a rail seen from its end inside a wheel, drawn as one letter. */
export const CREST = '\ue001';
function emblem(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, d: number) {
  const at = (u: number) => u * d; c.save(); c.translate(x + d / 2, y + d / 2); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = at(0.085); for (const s of [0, Math.PI]) { c.beginPath(); c.arc(0, 0, at(0.44), s - Math.PI / 2 + 0.2, s + Math.PI / 2 - 0.2); c.stroke(); }
  c.fillRect(at(-0.15), at(-0.36), at(0.3), at(0.15)); c.fillRect(at(-0.055), at(-0.3), at(0.11), at(0.52)); c.fillRect(at(-0.25), at(0.2), at(0.5), at(0.1)); for (const z of [-0.11, 0.035]) c.fillRect(at(-0.44), at(z), at(0.88), at(0.075)); c.restore();
}
export function glyphs(s: string) {
  if (!letterSheet()) return null;
  const hit = known.get(s); if (hit) return hit;
  if (s === CREST) { const d = 72; if (x + d > W - 4) { x = 12; y += d + 4; } if (y + d > H - 4) return null; emblem(g!, x, y, d); const out = { uv: [x / W, (y + d) / H, (x + d) / W, y / H] as [number, number, number, number], ratio: 1 }; x += d + 6; tall = Math.max(tall, d); version++; known.set(s, out); return out; }
  const size = 40, cjk = /[\u3400-\u9fff]/.test(s);
  g!.font = cjk ? `700 ${size}px "Noto Serif TC", "Noto Serif CJK TC", "Songti TC", "PMingLiU", serif` : `600 ${size}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
  const w = Math.ceil(g!.measureText(s).width) + 6, h = Math.round(size * 1.12);
  if (x + w > W - 4) { x = 12; y += Math.max(h, tall) + 4; tall = 0; } if (y + h > H - 4) return null;
  g!.fillStyle = '#fff'; g!.textBaseline = 'alphabetic'; g!.fillText(s, x + 3, y + size * 0.92);
  const out = { uv: [x / W, (y + h) / H, (x + w) / W, y / H] as [number, number, number, number], ratio: w / h };
  x += w + 6; version++; known.set(s, out);
  return out;
}
