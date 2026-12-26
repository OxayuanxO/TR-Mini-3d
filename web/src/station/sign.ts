// The faces of name boards and platform numbers, painted on canvases. Proportions were measured on photographs of the boards at 臺南 (new design)
// and at 永康, 羅東 and 基隆 (the older one, still on every branch line).
import { CanvasTexture, SRGBColorSpace } from 'three';
import { once } from '../builder.ts';
import { crest } from '../crest.ts';
import latin from '@fontsource/noto-sans/files/noto-sans-latin-500-normal.woff2?url';
import han from '../assets/tra-sign.woff2?url';

export interface Name {
  zh: string;
  en: string;
  ja: string;
  ko: string;
  at?: [string, string];
}
export interface Face {
  me: Name;
  prev: Name | null;
  next: Name | null;
  south: boolean;
  /** The trains on this side run to the right. */ right: boolean;
  /** Older design, with kilometres to the station before and the one after. */ old: boolean;
  km: [number | null, number | null];
}
export const GREEN = '#12823c',
  BLUE = '#1f5fae',
  OLD = '#3fb23c';
const NOTO = '"TRA Sign Latin", "TRA Sign", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
  ARIAL = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", "TRA Sign", "Noto Sans TC", sans-serif',
  HAN = '"TRA Sign", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
let fonts: Promise<unknown> | null = null;
/** Loads the two small font files the boards need. */
export const ready = () =>
  (fonts ??= Promise.all(
    [
      ['TRA Sign Latin', latin],
      ['TRA Sign', han],
    ].map(([n, u]) => {
      const f = new FontFace(n, `url(${u})`, { weight: '500' });
      document.fonts.add(f);
      return f.load();
    }),
  ).catch(() => null));
type G = CanvasRenderingContext2D;
/** Text with its middle on `y`, squeezed when it is wider than `max`; gives its width. */
function text(
  g: G,
  t: string,
  x: number,
  y: number,
  size: number,
  o: {
    font?: string;
    align?: 'left' | 'center' | 'right';
    gap?: number;
    max?: number;
    color?: string;
    stretch?: number;
  } = {},
): number {
  g.font = `500 ${size}px ${o.font ?? NOTO}`;
  g.fillStyle = o.color ?? '#17191a';
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const gap = (o.gap ?? 0) * size,
    c = [...t],
    k0 = o.stretch ?? 1,
    w0 = gap ? c.reduce((s, q) => s + g.measureText(q).width, 0) + gap * (c.length - 1) : g.measureText(t).width,
    k = Math.min(k0, o.max ? o.max / w0 : k0),
    w = w0 * k;
  g.save();
  g.translate(o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, y + size * 0.36);
  g.scale(k, 1);
  if (gap) {
    let u = 0;
    for (const q of c) {
      g.fillText(q, u, 0);
      u += g.measureText(q).width + gap;
    }
  } else g.fillText(t, 0, 0);
  g.restore();
  return w;
}
const W = 1024,
  H = 632;
function modern(g: G, f: Face) {
  g.fillStyle = '#fafbfa';
  g.fillRect(0, 0, W, H);
  const { me } = f,
    color = f.south ? GREEN : BLUE,
    n = [...me.zh].length;
  text(g, me.zh, W / 2, H * 0.2, H * 0.285, { font: HAN, align: 'center', gap: n === 2 ? 0.16 : 0.08, max: W * 0.86 });
  {
    const size = H * 0.128,
      parts: [string, number][] = [
        [me.en.toUpperCase(), 0.045],
        [me.ja, 0.05],
        [me.ko, 0.05],
      ],
      wide = ([t, gap]: [string, number]) => {
        g.font = `500 ${size}px ${NOTO}`;
        return [...t].reduce((s, q) => s + g.measureText(q).width, 0) + gap * size * ([...t].length - 1);
      },
      all = parts.map(wide),
      space = size * 0.85,
      total = all.reduce((a, b) => a + b, 0) + space * 2,
      k = Math.min(1, (W * 0.94) / total);
    let x = W / 2 - (total * k) / 2;
    parts.forEach(([t, gap], i) => {
      text(g, t, x, H * 0.525, size, { gap, stretch: k });
      x += (all[i] + space) * k;
    });
  }
  {
    const y = H * 0.725,
      h = H * 0.082,
      tip = W * 0.03,
      [a, b] = f.right ? [0, W * 0.975] : [W, W * 0.025],
      s = f.right ? -1 : 1;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(a, y - h / 2);
    g.lineTo(b + s * tip, y - h / 2);
    g.lineTo(b, y);
    g.lineTo(b + s * tip, y + h / 2);
    g.lineTo(a, y + h / 2);
    g.closePath();
    g.fill();
    g.fillStyle = '#fafbfa';
    g.beginPath();
    g.arc(W / 2, y, h * 0.24, 0, 7);
    g.fill();
  }
  const [l, r] = f.right ? [f.prev, f.next] : [f.next, f.prev],
    pair = (q: Name | null, side: 'left' | 'right') => {
      if (!q) return;
      const zh = H * 0.128,
        en = H * 0.083,
        room = W * 0.45,
        w1 = (g.font = `500 ${zh}px ${HAN}`) && g.measureText(q.zh).width,
        w2 = (g.font = `500 ${en}px ${NOTO}`) && g.measureText(q.en).width,
        gap = en * 0.42,
        k = Math.min(1, room / (w1 + gap + w2)),
        x = side === 'left' ? W * 0.035 : W * 0.965 - (w1 + gap + w2) * k;
      text(g, q.zh, x, H * 0.892, zh, { font: HAN, stretch: k });
      text(g, q.en, x + (w1 + gap) * k, H * 0.915, en, { stretch: k });
    };
  pair(l, 'left');
  pair(r, 'right');
}
function older(g: G, f: Face) {
  g.fillStyle = '#fbfcfb';
  g.fillRect(0, 0, W, H);
  const { me } = f,
    n = [...me.zh].length,
    ink = '#1a1c22';
  g.fillStyle = '#1c2682';
  crest(g, W * 0.085, H * 0.145, W * 0.093);
  text(g, me.zh, W * 0.5, H * 0.2, H * 0.3, {
    font: HAN,
    align: 'center',
    gap: n === 2 ? 0.1 : 0.02,
    max: W * 0.46,
    color: ink,
  });
  text(g, me.en, W * 0.5, H * 0.455, H * 0.13, { font: ARIAL, align: 'center', max: W * 0.5, color: ink });
  if (me.at) {
    const x = W * 0.86,
      w = W * 0.17,
      y = H * 0.33,
      h = H * 0.21;
    g.strokeStyle = '#2f3f8c';
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(x - w / 2, y - h / 2, w, h, 9);
    g.stroke();
    me.at.forEach((t, i) =>
      text(g, t, x, y + (i ? 1 : -1) * h * 0.23, H * 0.078, { font: HAN, align: 'center', max: w * 0.86, color: ink }),
    );
  }
  g.fillStyle = OLD;
  g.fillRect(0, H * 0.565, W, H * 0.165);
  const [l, r] = f.right ? [0, 1] : [1, 0],
    who = [f.prev, f.next];
  for (const [i, side] of [
    [l, -1],
    [r, 1],
  ] as const) {
    const q = who[i],
      km = f.km[i],
      x = side < 0 ? W * 0.055 : W * 0.945,
      y = H * 0.6475;
    if (!q) continue;
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(x + side * W * 0.022, y);
    g.lineTo(x - side * W * 0.012, y - H * 0.05);
    g.lineTo(x - side * W * 0.012, y + H * 0.05);
    g.closePath();
    g.fill();
    if (km !== null)
      text(g, `${km.toFixed(1)}公里(km)`, x - side * W * 0.03, y, H * 0.108, {
        font: ARIAL,
        align: side < 0 ? 'left' : 'right',
        stretch: 0.78,
        color: ink,
      });
    const zh = H * 0.12,
      en = H * 0.112,
      w1 = (g.font = `500 ${zh}px ${HAN}`) && g.measureText(q.zh).width,
      w2 = (g.font = `500 ${en}px ${ARIAL}`) && g.measureText(q.en).width,
      gap = en * 0.25,
      k = Math.min(0.95, (W * 0.45) / (w1 + gap + w2)),
      x0 = side < 0 ? W * 0.05 : W * 0.95 - (w1 + gap + w2) * k;
    text(g, q.zh, x0, H * 0.862, zh, { font: HAN, stretch: k, color: ink });
    text(g, q.en, x0 + (w1 + gap) * k, H * 0.865, en, { font: ARIAL, stretch: k, color: ink });
  }
}
/** On the small screen of a phone a board never gets as large as it is painted for a desk. */
const FINE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 0.625 : 1;
const paint = (w: number, h: number, draw: (g: G) => void, k = 1) => {
  const c = document.createElement('canvas');
  c.width = w * k;
  c.height = h * k;
  const g = c.getContext('2d')!,
    t = new CanvasTexture(c);
  g.scale(k, k);
  draw(g);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  void ready().then(() => {
    draw(g);
    t.needsUpdate = true;
    once(t);
  });
  return t;
};
export const board = (f: Face) => paint(W, H, (g) => (f.old ? older : modern)(g, f), FINE);
/** A platform number with the way the trains go, as on the pillars of the new design; without `south` just the number, on white. */
export const number = (ref: string, me: Name, say: { south: boolean; ring: string } | null) =>
  paint(256, 416, (g) => {
    if (!say) {
      g.fillStyle = '#fafbfa';
      g.fillRect(0, 0, 256, 416);
      text(g, me.zh, 128, 56, 50, { font: HAN, align: 'center', max: 220 });
      text(g, me.en, 128, 104, 26, { font: ARIAL, align: 'center', max: 220 });
      g.fillStyle = OLD;
      g.fillRect(0, 138, 256, 14);
      text(g, ref, 128, 270, 190, { font: ARIAL, align: 'center', max: 214 });
      return;
    }
    g.fillStyle = '#3a3b3f';
    g.fillRect(0, 0, 256, 416);
    text(g, ref, 128, 118, 170, { align: 'center', max: 210, color: '#fff' });
    g.fillStyle = say.south ? '#27a055' : '#3f86dd';
    g.fillRect(34, 208, 188, 22);
    const t = say.south ? '南下' : '北上',
      w = text(g, t, say.ring ? 98 : 128, 276, 50, { font: HAN, align: 'center', color: '#fff' });
    if (say.ring) text(g, `(${say.ring})`, 98 + w / 2 + 6, 282, 26, { font: HAN, color: '#fff' });
    text(g, say.south ? 'Southbound' : 'Northbound', 128, 326, 27, { align: 'center', max: 214, color: '#e8e9ea' });
    if (say.ring)
      text(g, say.south ? 'Counterclockwise' : 'Clockwise', 128, 358, 21, {
        align: 'center',
        max: 214,
        color: '#d4d6d8',
      });
  });
/** The fronts of the posts of a rope door (rope.ts), side by side: two doors with a handle and warning signs, and orange plates that name the sections. */
export const posts = (labels: string[][], o: { across: number; w: number; h: number; W: number; H: number }) =>
  paint(o.W, o.H, (g) => {
    g.fillStyle = '#dcdfdd';
    g.fillRect(0, 0, o.W, o.H);
    const m = o.w / 0.56; // points to a metre
    labels.forEach((l, i) => {
      const x = (i % o.across) * o.w,
        y = Math.floor(i / o.across) * o.h,
        k = o.h / 2.57,
        at = (h: number) => y + o.h - h * k;
      g.fillStyle = '#b3b8b6';
      g.fillRect(x + o.w / 2 - 0.75, y, 1.5, o.h);
      for (const e of [x, x + o.w - 1.5]) g.fillRect(e, y, 1.5, o.h);
      const w = 0.23 * m,
        h = 0.085 * k;
      l.forEach((t, j) => {
        const c = x + o.w / 2 + (l.length === 1 ? 0 : (j - 0.5) * o.w * 0.5);
        g.fillStyle = '#e4632f';
        g.fillRect(c - w / 2, at(2.49), w, h);
        text(g, t, c, at(2.49) + h / 2, h * 0.78, { font: ARIAL, align: 'center', max: w * 0.88, color: '#fff' });
      });
      g.fillStyle = '#7e8586';
      g.fillRect(x + o.w * 0.4, at(1.45), 0.045 * m, 0.16 * k);
      g.fillStyle = '#f4f5f4';
      g.fillRect(x + o.w * 0.4 + 1.5, at(1.45) + 2, 0.045 * m - 3, 0.11 * k);
      g.fillStyle = '#2c3032';
      for (const [a, b] of [
        [0.44, 1.62],
        [0.58, 1.62],
        [0.44, 0.62],
        [0.58, 0.62],
      ]) {
        g.beginPath();
        g.arc(x + o.w * a, at(b), 1.6, 0, 7);
        g.fill();
      }
      for (const a of [0.27, 0.73])
        for (let j = 0; j < 4; j++) {
          const c = x + o.w * a,
            d = at(1.2 - j * 0.13),
            r = 0.042 * m;
          g.strokeStyle = '#c23a34';
          g.lineWidth = 1.8;
          g.beginPath();
          g.arc(c, d, r, 0, 7);
          g.moveTo(c - r * 0.7, d - r * 0.7);
          g.lineTo(c + r * 0.7, d + r * 0.7);
          g.stroke();
          g.fillStyle = '#3a4042';
          g.fillRect(c - 1.5, d - r * 0.55, 3, r * 1.1);
          g.fillStyle = '#9aa0a0';
          g.fillRect(c - 8, d + r + 2, 16, 1.5);
        }
    });
  });

/** Signs that are the same everywhere, on one sheet: where each lies on it, from the left and the top, in points. */
export const SHEET_ = {
  w: 1024,
  h: 1024,
  exit: [0, 0, 640, 128],
  lift: [640, 0, 384, 128],
  run: [640, 128, 256, 128],
  hose: [896, 128, 128, 192],
  safe: [0, 320, 256, 360],
  fare: [256, 320, 256, 360],
  help: [512, 320, 256, 360],
  gate: [0, 700, 512, 324],
  metro: [512, 700, 512, 104],
  metrolift: [512, 804, 312, 104],
  metrowall: [844, 804, 180, 220],
  stop4: [768, 320, 128, 128],
  stop8: [896, 320, 128, 128],
  stop10: [768, 448, 128, 128],
  stop12: [896, 448, 128, 128],
} as const;
export type Sheet = Exclude<keyof typeof SHEET_, 'w' | 'h'>;
/** The corners of a sign on the sheet for `Builder.quad`, from its lower left one. */
export const cutOut = (k: Sheet) => {
  const [x, y, w, h] = SHEET_[k],
    a = x / SHEET_.w,
    b = (x + w) / SHEET_.w,
    c = 1 - (y + h) / SHEET_.h,
    d = 1 - y / SHEET_.h;
  return [a, c, b, c, b, d, a, d];
};
/** Someone on a stair, as on the signs: `m` mirrors it. */
function climber(g: G, x: number, y: number, s: number, color: string) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = g.strokeStyle = color;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-50, 44);
  for (const [a, b] of [
    [-26, 44],
    [-26, 24],
    [-2, 24],
    [-2, 4],
    [22, 4],
    [22, -16],
    [46, -16],
  ])
    g.lineTo(a, b);
  g.lineWidth = 9;
  g.stroke();
  g.beginPath();
  g.arc(-8, -45, 9.5, 0, 7);
  g.fill();
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(-11, -28);
  g.lineTo(-15, -4);
  g.lineTo(-2, -1);
  g.moveTo(-15, -4);
  g.lineTo(-24, 13);
  g.stroke();
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(-10, -24);
  g.lineTo(6, -16);
  g.lineTo(14, -22);
  g.stroke();
  g.restore();
}
function arrow(g: G, x: number, y: number, s: number, turn: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(s, s);
  g.strokeStyle = color;
  g.lineWidth = 11;
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  g.beginPath();
  g.moveTo(0, 38);
  g.lineTo(0, -30);
  g.moveTo(-28, -4);
  g.lineTo(0, -34);
  g.lineTo(28, -4);
  g.stroke();
  g.restore();
}
export const sheet = () =>
  paint(
    SHEET_.w,
    SHEET_.h,
    (g) => {
      const ink = '#1b1c1e',
        area = (k: Sheet, hex: string) => {
          const [x, y, w, h] = SHEET_[k];
          g.fillStyle = hex;
          g.fillRect(x, y, w, h);
          return { x, y, w, h };
        };
      {
        const { x, y, h } = area('exit', '#f5c21b');
        arrow(g, x + 70, y + h / 2, 1.05, 0, ink);
        climber(g, x + 172, y + h / 2 + 2, 0.98, ink);
        text(g, '出口', x + 248, y + h / 2, 92, { font: HAN, color: ink });
        text(g, 'Exit', x + 462, y + h / 2, 76, { font: ARIAL, color: ink });
      }
      {
        const { x, y, h } = area('lift', '#f5c21b');
        g.strokeStyle = g.fillStyle = ink;
        g.lineWidth = 6;
        g.strokeRect(x + 22, y + 22, 84, 84);
        for (const [a, r] of [
          [44, 0],
          [84, 0],
        ] as const) {
          g.beginPath();
          g.arc(x + a, y + 58 + r, 7, 0, 7);
          g.fill();
          g.beginPath();
          g.roundRect(x + a - 8, y + 68, 16, 30, 6);
          g.fill();
        }
        g.beginPath();
        g.moveTo(x + 36, y + 46);
        g.lineTo(x + 46, y + 32);
        g.lineTo(x + 56, y + 46);
        g.moveTo(x + 72, y + 32);
        g.lineTo(x + 82, y + 46);
        g.lineTo(x + 92, y + 32);
        g.fill();
        text(g, '電梯', x + 126, y + 46, 62, { font: HAN, color: ink });
        text(g, 'Elevator', x + 127, y + 98, 38, { font: ARIAL, color: ink });
      }
      {
        const { x, y, w, h } = area('run', '#0f8f56');
        g.fillStyle = '#f3fbf6';
        g.fillRect(x + 160, y + 18, 72, 92);
        g.fillStyle = '#0f8f56';
        g.fillRect(x + 172, y + 30, 48, 80);
        g.strokeStyle = g.fillStyle = '#f3fbf6';
        g.lineCap = 'round';
        g.beginPath();
        g.arc(x + 128, y + 28, 10, 0, 7);
        g.fill();
        g.lineWidth = 13;
        g.beginPath();
        g.moveTo(x + 118, y + 46);
        g.lineTo(x + 104, y + 74);
        g.stroke();
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(x + 104, y + 74);
        g.lineTo(x + 128, y + 84);
        g.lineTo(x + 122, y + 108);
        g.moveTo(x + 104, y + 74);
        g.lineTo(x + 90, y + 96);
        g.lineTo(x + 66, y + 98);
        g.moveTo(x + 118, y + 48);
        g.lineTo(x + 140, y + 62);
        g.lineTo(x + 154, y + 54);
        g.moveTo(x + 114, y + 48);
        g.lineTo(x + 92, y + 52);
        g.lineTo(x + 84, y + 68);
        g.stroke();
        void w;
        void h;
      }
      {
        const { x, y, w, h } = area('hose', '#c8242b');
        g.strokeStyle = '#8f171d';
        g.lineWidth = 3;
        g.strokeRect(x + 5, y + 5, w - 10, h - 10);
        text(g, '消防栓', x + w / 2, y + 52, 36, { font: HAN, align: 'center', color: '#fff' });
        text(g, 'FIRE HYDRANT', x + w / 2, y + 88, 14, { font: ARIAL, align: 'center', color: '#fff' });
        g.fillStyle = '#f2f3f2';
        g.beginPath();
        g.arc(x + w / 2, y + 134, 20, 0, 7);
        g.fill();
        g.fillStyle = '#c8242b';
        g.beginPath();
        g.arc(x + w / 2, y + 134, 11, 0, 7);
        g.fill();
      }
      const card = (
        k: Sheet,
        hex: string,
        head: string,
        en: string,
        lines: string[],
        draw: (x: number, y: number) => void,
      ) => {
        const { x, y, w, h } = area(k, '#f7f8f6');
        g.fillStyle = hex;
        g.fillRect(x, y, w, 74);
        text(g, head, x + w / 2, y + 30, 34, { font: HAN, align: 'center', max: w - 24, color: '#fff' });
        text(g, en, x + w / 2, y + 60, 16, { font: ARIAL, align: 'center', max: w - 24, color: '#fff' });
        draw(x + w / 2, y + 158);
        lines.forEach((t, i) =>
          text(g, t, x + w / 2, y + 262 + i * 34, 23, { font: HAN, align: 'center', max: w - 26, color: '#26292b' }),
        );
        g.strokeStyle = '#8b9294';
        g.lineWidth = 5;
        g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
      };
      card(
        'safe',
        '#d99a11',
        '候車請站黃線後',
        'Stand behind the yellow line',
        ['列車進站時', '請勿靠近月台邊緣'],
        (x, y) => {
          g.fillStyle = '#f0c02a';
          g.fillRect(x - 12, y - 66, 12, 130);
          g.fillStyle = '#6d7577';
          g.fillRect(x - 100, y - 66, 74, 130);
          g.fillStyle = '#26292b';
          g.beginPath();
          g.arc(x + 48, y - 42, 14, 0, 7);
          g.fill();
          g.beginPath();
          g.roundRect(x + 32, y - 24, 32, 84, 12);
          g.fill();
        },
      );
      card(
        'fare',
        '#1f5fae',
        '請先下後上',
        'Let passengers off first',
        ['上車後請往車廂內移動', '不要停在車門附近'],
        (x, y) => {
          g.fillStyle = '#c9d0d2';
          g.fillRect(x - 96, y - 64, 192, 128);
          g.fillStyle = '#eef1f1';
          g.fillRect(x - 34, y - 52, 68, 116);
          arrow(g, x, y + 14, 0.95, Math.PI, '#1f5fae');
          for (const k of [-1, 1]) arrow(g, x + k * 66, y + 18, 0.62, 0, '#7d8688');
        },
      );
      card(
        'help',
        '#b3242b',
        '發現異物掉落軌道',
        'Something fell on the tracks?',
        ['請勿自行撿拾', '請通知站務人員'],
        (x, y) => {
          g.strokeStyle = '#7d8688';
          g.lineWidth = 9;
          for (const k of [-34, 34]) {
            g.beginPath();
            g.moveTo(x + k, y - 60);
            g.lineTo(x + k * 1.9, y + 62);
            g.stroke();
          }
          g.lineWidth = 7;
          for (const k of [-40, -8, 26, 58]) {
            g.beginPath();
            g.moveTo(x - 52 - k * 0.24, y + k);
            g.lineTo(x + 52 + k * 0.24, y + k);
            g.stroke();
          }
          g.strokeStyle = '#c8242b';
          g.lineWidth = 12;
          g.beginPath();
          g.arc(x, y, 58, 0, 7);
          g.moveTo(x - 41, y - 41);
          g.lineTo(x + 41, y + 41);
          g.stroke();
        },
      );
      {
        const { x, y, w, h } = area('gate', '#eef1ef');
        const q = g.createLinearGradient(0, y, 0, y + h);
        q.addColorStop(0, '#f7f9f8');
        q.addColorStop(1, '#c4cac8');
        g.fillStyle = q;
        g.fillRect(x, y, w, h);
        g.fillStyle = '#d8dddb';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + w * 0.22, y + h * 0.16);
        g.lineTo(x + w * 0.22, y + h * 0.78);
        g.lineTo(x, y + h);
        g.moveTo(x + w, y);
        g.lineTo(x + w * 0.78, y + h * 0.16);
        g.lineTo(x + w * 0.78, y + h * 0.78);
        g.lineTo(x + w, y + h);
        g.fill();
        for (let i = 0; i < 12; i++) {
          const t = i / 12,
            a = w * 0.22 * (1 - t),
            v = y + h * (1 - t * 0.62);
          g.fillStyle = i % 2 ? '#a9b0ae' : '#cfd5d2';
          g.fillRect(x + a, v - h * 0.052, w - 2 * a, h * 0.052);
        }
        g.fillStyle = '#fff';
        for (const k of [0.36, 0.56]) g.fillRect(x + w * k, y + h * 0.05, w * 0.08, h * 0.04);
      }
      const train = (x: number, y: number, s: number, hex: string, hole: string) => {
        g.save();
        g.translate(x, y);
        g.scale(s, s);
        g.fillStyle = hex;
        g.beginPath();
        g.roundRect(-26, -34, 52, 56, 10);
        g.fill();
        g.fillStyle = hole;
        g.beginPath();
        g.roundRect(-19, -25, 38, 24, 4);
        g.fill();
        for (const k of [-14, 14]) {
          g.beginPath();
          g.arc(k, 11, 5, 0, 7);
          g.fill();
        }
        g.strokeStyle = hex;
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(-14, 24);
        g.lineTo(-24, 36);
        g.moveTo(14, 24);
        g.lineTo(24, 36);
        g.stroke();
        g.restore();
      };
      {
        const { x, y, h } = area('metro', '#26282b');
        arrow(g, x + 52, y + h / 2, 0.92, Math.PI, '#fff');
        train(x + 134, y + h / 2, 1, '#fff', '#26282b');
        text(g, '高雄捷運', x + 186, y + 36, 58, { font: HAN, color: '#fff', max: 306 });
        text(g, 'Kaohsiung MRT', x + 187, y + 82, 32, { font: ARIAL, color: '#fff', max: 306 });
      }
      {
        const { x, y, w, h } = area('metrolift', '#eef1f2');
        g.strokeStyle = g.fillStyle = ink;
        g.lineWidth = 5;
        g.strokeRect(x + 16, y + 18, 68, 68);
        for (const a of [34, 66]) {
          g.beginPath();
          g.arc(x + a, y + 44, 6, 0, 7);
          g.fill();
          g.beginPath();
          g.roundRect(x + a - 7, y + 52, 14, 26, 5);
          g.fill();
        }
        arrow(g, x + 50, y + 34, 0.2, Math.PI, ink);
        text(g, '往高雄捷運', x + 98, y + 40, 38, { font: HAN, color: ink, max: w - 112 });
        text(g, 'To Kaohsiung MRT', x + 99, y + 78, 23, { font: ARIAL, color: ink, max: w - 112 });
        void h;
      }
      {
        const { x, y, w } = area('metrowall', '#e9d978');
        train(x + w / 2, y + 74, 1.35, '#2c7a3c', '#e9d978');
        text(g, '高雄捷運', x + w / 2, y + 156, 40, { font: HAN, align: 'center', max: w - 16, color: '#23503a' });
        text(g, 'Kaohsiung MRT', x + w / 2, y + 194, 21, {
          font: ARIAL,
          align: 'center',
          max: w - 16,
          color: '#23503a',
        });
      }
      for (const n of [4, 8, 10, 12]) {
        const { x, y } = area(`stop${n}` as Sheet, '#f7f8f6');
        g.fillStyle = '#1f5fae';
        g.fillRect(x, y, 128, 34);
        text(g, '停車位置', x + 64, y + 17, 23, { font: HAN, align: 'center', color: '#fff' });
        text(g, String(n), x + 64, y + 82, 74, { font: ARIAL, align: 'center', color: '#1b1c1e' });
      }
    },
    FINE,
  );
/** The name of the station down a pillar. */
export const upright = (me: Name, ink: string) =>
  paint(160, 640, (g) => {
    g.fillStyle = '#f8f9f7';
    g.fillRect(0, 0, 160, 640);
    g.fillStyle = ink;
    g.fillRect(0, 0, 160, 16);
    g.fillRect(0, 624, 160, 16);
    const n = [...me.zh],
      size = Math.min(124, 440 / n.length),
      gap = Math.min(size * 1.25, 460 / n.length),
      top = 262 - ((n.length - 1) * gap) / 2;
    n.forEach((c, i) => text(g, c, 80, top + i * gap, size, { font: HAN, align: 'center', color: ink }));
    text(g, me.en, 80, 556, 32, { font: ARIAL, align: 'center', max: 142, color: ink });
  });
