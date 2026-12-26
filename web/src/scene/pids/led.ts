// Dot-matrix pictures: fonts made of dots, a panel that remembers which dots are lit, and a painter that turns them into round lamps.
// Taken over, in a shorter form, from TR-PIDS-Onboard-Simulator by the same author (github.com/OxayuanxO/TR-PIDS-Onboard-Simulator).
export type RGB = readonly [number, number, number];
interface Glyph {
  w: number;
  off: number;
  nb: number;
  h: number;
  dy: number;
  bits: Uint8Array;
}
/** A font to write with: any character can be asked for. */
export interface Pen {
  h: number;
  glyph(ch: string): Glyph;
}
export interface Font {
  name: string;
  h: number;
  glyphs: Map<string, { w: number; off: number; nb: number }>;
  bits: Uint8Array;
}
export interface FontFile {
  name: string;
  h: number;
  w: number | number[];
  chars: string;
  data: string;
}

export function decode(doc: FontFile): Font {
  const glyphs: Font['glyphs'] = new Map();
  let off = 0;
  [...doc.chars].forEach((ch, i) => {
    const w = typeof doc.w === 'number' ? doc.w : doc.w[i],
      nb = (w + 7) >> 3;
    glyphs.set(ch, { w, off, nb });
    off += nb * doc.h;
  });
  return { name: doc.name, h: doc.h, glyphs, bits: Uint8Array.from(atob(doc.data), (c) => c.charCodeAt(0)) };
}
/** Characters none of the fonts has, made from the system's own font. There should be none: tests/scene/ride.ts looks. */
export const extra = new Map<string, Glyph>();
function rasterize(ch: string, h: number): Glyph {
  const key = `${h}${ch}`,
    hit = extra.get(key);
  if (hit) return hit;
  const nb = (h + 7) >> 3,
    bits = new Uint8Array(nb * h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.font = `${h - 1}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
    g.fillText(ch, 0, Math.round(h * 0.86));
    const px = g.getImageData(0, 0, h, h).data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++) if (px[(y * h + x) * 4 + 3] > 110) bits[y * nb + (x >> 3)] |= 128 >> (x & 7);
  }
  const g = { w: h, off: 0, nb, bits, h, dy: 0 };
  extra.set(key, g);
  return g;
}
/** Two fonts in one: Latin letters from the first, everything else from the second. */
export const mix = (en: Font | null, zh: Font | null = null): Pen => ({
  h: Math.max(en?.h ?? 0, zh?.h ?? 0),
  glyph(ch) {
    for (const f of [en, zh]) {
      const g = f?.glyphs.get(ch);
      if (g) return { ...g, bits: f!.bits, h: f!.h, dy: 0 };
    }
    return rasterize(ch, (zh ?? en)!.h);
  },
});
/** Every stroke a dot wider. */
export function bold(f: Font): Font {
  const bits = new Uint8Array(f.bits);
  for (const { w, off, nb } of f.glyphs.values())
    for (let r = 0; r < f.h; r++)
      for (let x = w - 1; x > 0; x--) {
        const at = off + r * nb;
        if ((f.bits[at + ((x - 1) >> 3)] >> (7 - ((x - 1) & 7))) & 1) bits[at + (x >> 3)] |= 128 >> (x & 7);
      }
  return { ...f, bits };
}
export const measure = (f: Pen, text: string) => {
  let w = 0;
  for (const ch of text) w += f.glyph(ch).w;
  return w;
};

/** The dots of one panel. */
export class Matrix {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  private c = [0, 0, 0, 0];
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.noClip();
  }
  clear() {
    this.data.fill(0);
    this.noClip();
  }
  clip(x0: number, y0: number, x1: number, y1: number) {
    this.c = [Math.max(0, x0), Math.max(0, y0), Math.min(this.w, x1), Math.min(this.h, y1)];
  }
  noClip() {
    this.c = [0, 0, this.w, this.h];
  }
  set(x: number, y: number, color: RGB | null) {
    const [x0, y0, x1, y1] = this.c;
    if (x < x0 || y < y0 || x >= x1 || y >= y1) return;
    const o = (y * this.w + x) * 4;
    if (!color) {
      this.data[o + 3] = 0;
      return;
    }
    this.data[o] = color[0];
    this.data[o + 1] = color[1];
    this.data[o + 2] = color[2];
    this.data[o + 3] = 255;
  }
  lit(x: number, y: number) {
    return this.data[(y * this.w + x) * 4 + 3] > 0;
  }
  rect(x: number, y: number, w: number, h: number, color: RGB | null) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, color);
  }
  text(f: Pen, text: string, x: number, y: number, color: RGB | null) {
    x = Math.round(x);
    for (const ch of text) {
      const g = f.glyph(ch);
      if (x + g.w > this.c[0] && x < this.c[2])
        for (let r = 0; r < g.h; r++)
          for (let i = 0; i < g.w; i++)
            if ((g.bits[g.off + r * g.nb + (i >> 3)] >> (7 - (i & 7))) & 1) this.set(x + i, y + g.dy + r, color);
      x += g.w;
      if (x >= this.c[2]) break;
    }
    return x;
  }
  center(f: Pen, text: string, x: number, w: number, y: number, color: RGB | null) {
    return this.text(f, text, x + Math.floor((w - measure(f, text)) / 2), y, color);
  }
  icon(rows: string[], x: number, y: number, color: RGB, flip = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[flip ? row.length - 1 - i : i] === '#') this.set(x + i, y + j, color);
    });
  }
}
export interface Look {
  panel: string;
  off: string;
  dot: number;
  glow?: number;
}
/** Paints a panel as lamps, `s` pixels each. The dots are stretched as a small picture and cut round with a pattern, which is much quicker than drawing circles. */
export class Painter {
  private m: Matrix;
  private look: Look;
  private s = 0;
  private out = document.createElement('canvas');
  private src = document.createElement('canvas');
  private tmp = document.createElement('canvas');
  private img: ImageData;
  private mask!: CanvasPattern;
  private dark!: CanvasPattern;
  constructor(m: Matrix, look: Look) {
    this.m = m;
    this.look = look;
    this.src.width = m.w;
    this.src.height = m.h;
    this.img = new ImageData(m.data, m.w, m.h);
  }
  resize(s: number) {
    if (s === this.s) return;
    this.s = s;
    for (const c of [this.out, this.tmp]) {
      c.width = this.m.w * s;
      c.height = this.m.h * s;
    }
    this.mask = this.dots('#000');
    this.dark = this.dots(this.look.off);
  }
  private dots(color: string) {
    const { s } = this,
      c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    if (s < 4) g.fillRect(0, 0, s - (s > 2 ? 1 : 0), s - (s > 2 ? 1 : 0));
    else {
      g.beginPath();
      g.arc(s / 2, s / 2, (s / 2) * this.look.dot, 0, Math.PI * 2);
      g.fill();
    }
    return this.out.getContext('2d')!.createPattern(c, 'repeat')!;
  }
  paint() {
    const { look, src } = this,
      { width: w, height: h } = this.out,
      g = this.out.getContext('2d')!,
      t = this.tmp.getContext('2d')!;
    src.getContext('2d')!.putImageData(this.img, 0, 0);
    t.globalCompositeOperation = 'copy';
    t.imageSmoothingEnabled = false;
    t.drawImage(src, 0, 0, w, h);
    t.globalCompositeOperation = 'destination-in';
    t.fillStyle = this.mask;
    t.fillRect(0, 0, w, h);
    g.fillStyle = look.panel;
    g.fillRect(0, 0, w, h);
    g.fillStyle = this.dark;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = look.glow ?? 0.3;
    g.imageSmoothingEnabled = true;
    g.drawImage(src, 0, 0, w, h);
    g.globalAlpha = 1;
    g.drawImage(this.tmp, 0, 0);
    return this.out;
  }
}
