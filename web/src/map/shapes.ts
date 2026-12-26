// The signs of the kinds of train, and the gold mark of the special ones.
import type { Kind } from '../core/data.ts';
import type { Mark } from '../ui/special.ts';

/** Icon outline pointing up, inside a 24 × 24 box. Shape alone is enough to tell the types apart. */
export const SHAPES: Record<Kind, string> = {
  emu3000: 'M12 1C16 4 17.5 8 17.5 12V21Q17.5 23 15.5 23H8.5Q6.5 23 6.5 21V12C6.5 8 8 4 12 1Z',
  tilting: 'M12 1 20 22 12 17.5 4 22Z',
  tzechiang: 'M12 2 19 10V22H5V10Z',
  chukuang: 'M5 6Q5 4 7 4H9L12 1 15 4H17Q19 4 19 6V20Q19 22 17 22H7Q5 22 5 20Z',
  fastlocal: 'M12 1 20 9V14L12 6.5 4 14V9ZM12 10 20 18V22.5L12 15.5 4 22.5V18Z',
  local: 'M12 1.5 16.2 6.6A8 8 0 1 1 7.8 6.6Z',
  other: 'M12 2 20 12 12 22 4 12Z',
};
export const iconSvg = (k: Kind, size = 20) => {
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path');
  for (const [a, v] of [
    ['viewBox', '0 0 24 24'],
    ['width', size],
    ['height', size],
    ['aria-hidden', 'true'],
  ] as const)
    svg.setAttribute(a, String(v));
  path.setAttribute('d', SHAPES[k]);
  path.style.fill = `var(--k-${k})`; // follows the theme
  svg.append(path);
  return svg;
};

export const GOLD = '#f2bd3b',
  INK = '#2b1d00',
  STAR = 'M12 1.8 15.1 8.6 22.5 9.4 17 14.4 18.6 21.7 12 18 5.4 21.7 7 14.4 1.5 9.4 8.9 8.6Z';
/** A gold star for tourist and chartered trains, a plus for extra ones. */
export function badge(ctx: CanvasRenderingContext2D, x: number, y: number, d: number, m: Mark) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.fillStyle = GOLD;
  if (m.kind === 'extra') {
    ctx.beginPath();
    ctx.arc(0, 0, d / 2, 0, 7);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.lineWidth = Math.max(1.4, d * 0.16);
    ctx.beginPath();
    ctx.moveTo(-d * 0.26, 0);
    ctx.lineTo(d * 0.26, 0);
    ctx.moveTo(0, -d * 0.26);
    ctx.lineTo(0, d * 0.26);
    ctx.stroke();
  } else {
    const s = d / 24;
    ctx.scale(s, s);
    ctx.translate(-12, -12);
    const p = new Path2D(STAR);
    ctx.lineWidth = 2.6;
    ctx.stroke(p);
    ctx.fill(p);
  }
  ctx.restore();
}
