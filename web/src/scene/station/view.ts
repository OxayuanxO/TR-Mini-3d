// A platform display drawn flat on a page: the same pictures as over the platform, put together without the graphics card.
import type { Material, MeshBasicMaterial, ShaderMaterial, Texture } from 'three';
import { lcd, led, type Screen } from './pids.ts';
import type { Board } from './words.ts';

type G = CanvasRenderingContext2D;
interface Dots {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}
const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
};
const ACROSS = 224,
  OFF = [60, 56, 58];
/** Lamps as a small picture, one point for each; dark ones in the grey of an unlit lamp. */
function points(d: Dots) {
  const { c, g } = canvas(d.width, d.height),
    p = g.createImageData(d.width, d.height),
    n = p.data;
  for (let i = 0; i < n.length; i += 4) {
    const on = d.data[i + 3] > 0;
    for (let k = 0; k < 3; k++) n[i + k] = on ? d.data[i + k] : OFF[k];
    n[i + 3] = 255;
  }
  g.putImageData(p, 0, 0);
  return c;
}
/** The black plate in front of the lamps, with a round hole for each. */
function plate(k: number, high: number) {
  const { c, g } = canvas(ACROSS * k, high * k);
  g.fillStyle = '#2b292a';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  for (let y = 0; y < high; y++)
    for (let x = 0; x < ACROSS; x++) {
      g.moveTo((x + 0.98) * k, (y + 0.5) * k);
      g.arc((x + 0.5) * k, (y + 0.5) * k, 0.48 * k, 0, 7);
    }
  g.fill();
  return c;
}

export interface View {
  el: HTMLCanvasElement;
  /** New trains, a new time; a few times a second. */ tell(b: Board, ms: number): void;
  /** Moves the running text on. */ roll(ms: number): void;
  dispose(): void;
}
export function view(kind: 'led' | 'lcd', still: boolean): View {
  const k = devicePixelRatio > 1.4 ? 4 : 3,
    s: Screen = kind === 'led' ? led(false, 0.62) : lcd(false),
    [W, H] = kind === 'led' ? [(ACROSS * k * 1920) / 1467, (ACROSS * k * 645) / 1467] : [1200, 337.5],
    { c, g } = canvas(Math.round(W), Math.round(H)),
    seen = new Map<Material, { of: unknown; v: number; c: HTMLCanvasElement }>(),
    mask = kind === 'led' ? plate(k, 16) : null;
  /** A picture of lamps is made again only when it has changed. */
  const lamps = (m: Material, t: Texture) => {
    const hit = seen.get(m),
      d = t.image as unknown as Dots;
    if (hit && hit.of === t && hit.v === t.version) return hit.c;
    const p = points(d);
    seen.set(m, { of: t, v: t.version, c: p });
    return p;
  };
  const paint = (all: boolean) => {
    for (const {
      at: [x0, y0, x1, y1],
      m,
      half,
    } of s.parts) {
      const x = Math.round(x0 * W),
        y = Math.round((1 - y1) * H),
        w = Math.round((x1 - x0) * W),
        h = Math.round((y1 - y0) * H),
        u = (m as ShaderMaterial).uniforms,
        runs = u ? half === undefined : s.parts.indexOf(s.parts.find((p) => p.m === m)!) === 1 && kind === 'lcd';
      if (!all && !runs) continue;
      if (u) {
        const p = lamps(m, u.map.value as Texture),
          from = u.at.value as number,
          n = Math.min(ACROSS, p.width - from),
          r = w / ACROSS;
        g.imageSmoothingEnabled = false;
        const strip = (sx: number, sw: number, dx: number) =>
          g.drawImage(p, sx, half ? 16 : 0, sw, 16, x + dx * r, y, sw * r, h);
        strip(from, n, 0);
        if (n < ACROSS) strip(0, ACROSS - n, n);
        g.imageSmoothingEnabled = true;
        g.drawImage(mask!, x, y, w, h);
      } else {
        const t = (m as MeshBasicMaterial).map!,
          i = t.image as HTMLCanvasElement;
        if (!runs) g.drawImage(i, x, y, w, h);
        else {
          const sw = i.width * t.repeat.x,
            from = t.offset.x * i.width,
            n = Math.min(sw, i.width - from);
          g.drawImage(i, from, 0, n, i.height, x, y, (n / sw) * w, h);
          if (n < sw) g.drawImage(i, 0, 0, sw - n, i.height, x + (n / sw) * w, y, ((sw - n) / sw) * w, h);
        }
      }
    }
  };
  return {
    el: c,
    tell(board, ms) {
      s.tick({ board, ms, still });
      s.roll?.(ms);
      paint(true);
    },
    roll(ms) {
      s.roll?.(ms);
      paint(false);
    },
    dispose() {
      s.dispose();
      seen.clear();
      c.width = c.height = 0;
    },
  };
}
