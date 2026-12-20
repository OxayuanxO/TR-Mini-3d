// Lettering on the cars (numbers, train names): drawn once into a shared sheet. The top left corner is solid white, which everything else uses.
const W = 1024, H = 512;
type Sheet = HTMLCanvasElement | OffscreenCanvas;
let sheet: Sheet | null = null, g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null, x = 12, y = 12;
const known = new Map<string, { uv: [number, number, number, number]; ratio: number }>();
/** Goes up whenever something was added. */
export let version = 0;
export function letterSheet(): Sheet | null {
  if (sheet) return sheet;
  if (typeof document !== 'undefined') { sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H; } else if (typeof OffscreenCanvas !== 'undefined') sheet = new OffscreenCanvas(W, H); else return null;
  g = sheet.getContext('2d') as CanvasRenderingContext2D | null; if (!g) return (sheet = null);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); version++;
  return sheet;
}
export function glyphs(s: string) {
  if (!letterSheet()) return null;
  const hit = known.get(s); if (hit) return hit;
  const size = 40, cjk = /[\u3400-\u9fff]/.test(s);
  g!.font = cjk ? `700 ${size}px "Noto Serif TC", "Noto Serif CJK TC", "Songti TC", "PMingLiU", serif` : `600 ${size}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
  const w = Math.ceil(g!.measureText(s).width) + 6, h = Math.round(size * 1.12);
  if (x + w > W - 4) { x = 12; y += h + 4; } if (y + h > H - 4) return null;
  g!.fillStyle = '#fff'; g!.textBaseline = 'alphabetic'; g!.fillText(s, x + 3, y + size * 0.92);
  const out = { uv: [x / W, (y + h) / H, (x + w) / W, y / H] as [number, number, number, number], ratio: w / h };
  x += w + 6; version++; known.set(s, out);
  return out;
}
