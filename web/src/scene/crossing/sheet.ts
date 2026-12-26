// Everything written or drawn at a crossing: one sheet for the boards that are the same everywhere, one small picture for each name board.
// Wording and layout follow the boards that stand at crossings today and the traffic sign regulation; all drawn here, no photographs used.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type Texture } from 'three';

const SANS = '"Noto Sans TC", "Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif',
  KAI = '"BiauKai", "DFKai-SB", "標楷體", "AR PL UKai TW", "Noto Serif TC", "Noto Serif CJK TC", serif';
const RED = '#c4222b',
  WHITE = '#f1f2ee',
  INK = '#16191a',
  YELLOW = '#f0bf17';
type G = CanvasRenderingContext2D;
type Box = [x: number, y: number, w: number, h: number];
export const SHEET = 1024;
/** Places on the sheet, in pixels. */
export const AT = {
  look: [4, 4, 392, 152],
  warn: [4, 164, 196, 400],
  notice: [208, 164, 200, 400],
  cloth: [416, 4, 604, 96],
  tri: [416, 108, 330, 296],
  under: [752, 108, 170, 340],
  limit: [416, 412, 220, 220],
  bolt: [644, 412, 100, 100],
  right: [4, 572, 152, 256],
  left: [160, 572, 152, 256],
  both: [316, 572, 152, 256],
  near: [480, 640, 160, 320],
} satisfies Record<string, Box>;
export type Face = keyof typeof AT;

const line = (
  g: G,
  t: string,
  x: number,
  y: number,
  size: number,
  wide: number,
  colour: string,
  font = SANS,
  weight = 700,
) => {
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = colour;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = g.measureText(t).width,
    k = Math.min(1, wide / w);
  g.save();
  g.translate(x, y);
  g.scale(k, 1);
  g.fillText(t, 0, 0);
  g.restore();
};
/** Upright writing, top to bottom. */
const column = (
  g: G,
  t: string,
  x: number,
  y0: number,
  y1: number,
  size: number,
  colour: string,
  font = SANS,
  weight = 700,
) => {
  const c = [...t],
    d = (y1 - y0) / c.length;
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = colour;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  c.forEach((s, i) => g.fillText(s, x, y0 + d * (i + 0.5)));
};
const board = (g: G, [x, y, w, h]: Box, rim: string, field: string, t: number) => {
  g.fillStyle = rim;
  g.fillRect(x, y, w, h);
  g.fillStyle = field;
  g.fillRect(x + t, y + t, w - 2 * t, h - 2 * t);
};
const bolt = (g: G, x: number, y: number, r: number) => {
  g.fillStyle = WHITE;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.strokeStyle = '#8a8f8e';
  g.lineWidth = r * 0.05;
  g.stroke();
  g.fillStyle = RED;
  const p = [
    [0.12, -0.62],
    [-0.42, 0.1],
    [-0.06, 0.06],
    [-0.3, 0.66],
    [0.42, -0.14],
    [0.04, -0.1],
    [0.34, -0.62],
  ];
  g.beginPath();
  p.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r)));
  g.fill();
};
const led = (g: G, [x, y, w, h]: Box, way: 'right' | 'left' | 'both') => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const q = c.getContext('2d')!;
  q.fillStyle = '#000';
  q.fillRect(0, 0, w, h);
  q.strokeStyle = q.fillStyle = '#ff4a3a';
  q.lineWidth = 8;
  const arrow = (yy: number, d: 1 | -1) => {
    q.beginPath();
    q.moveTo(w / 2 - d * 56, yy);
    q.lineTo(w / 2 + d * 50, yy);
    q.moveTo(w / 2 + d * 26, yy - 16);
    q.lineTo(w / 2 + d * 54, yy);
    q.lineTo(w / 2 + d * 26, yy + 16);
    q.stroke();
  };
  if (way === 'both') {
    arrow(20, 1);
    arrow(56, -1);
  } else arrow(34, way === 'right' ? 1 : -1);
  q.shadowColor = '#ff3020';
  q.shadowBlur = 0;
  column(q, '注意火車', w / 2, 76, h - 4, 47, '#ff4a3a', SANS, 700);
  // dots of light: darken everything between them
  q.fillStyle = 'rgba(0,0,0,0.62)';
  for (let i = 0; i < w; i += 4) q.fillRect(i + 2.7, 0, 1.3, h);
  for (let j = 0; j < h; j += 4) q.fillRect(0, j + 2.7, w, 1.3);
  g.drawImage(c, x, y);
};
function draw(g: G) {
  g.clearRect(0, 0, SHEET, SHEET);
  {
    const b = AT.look;
    board(g, b, INK, WHITE, 5);
    line(g, '停看聽', b[0] + b[2] / 2, b[1] + b[3] / 2 + 4, 122, b[2] - 40, RED, SANS, 700);
  }
  {
    const b = AT.warn;
    board(g, b, INK, WHITE, 6);
    column(g, '鐵路平交道', b[0] + b[2] * 0.72, b[1] + 18, b[1] + b[3] - 14, 70, INK, SANS, 500);
    column(g, '小心高壓電', b[0] + b[2] * 0.28, b[1] + 18, b[1] + b[3] - 14, 70, INK, SANS, 500);
  }
  {
    const [x, y, w, h] = AT.notice;
    g.fillStyle = YELLOW;
    g.fillRect(x, y, w, h);
    g.fillStyle = '#d2453c';
    g.fillRect(x, y + h - 78, w, 78);
    line(g, '鐵路緊急通報電話', x + w / 2, y + h - 58, 19, w - 20, WHITE);
    line(g, '0800-800333', x + w / 2, y + h - 26, 36, w - 16, WHITE);
    ['車輛行經平交道應保持', '淨空，遇拋錨或障礙時', '請速按'].forEach((t, i) =>
      column(g, t, x + w - 24 - i * 36, y + 10, y + 10 + (h - 98) * (t.length / 10), 27, INK, SANS, 600),
    );
    column(g, '平交道緊急按鈕', x + 46, y + 30, y + h - 96, 44, INK, SANS, 800);
  }
  {
    const b = AT.cloth;
    g.fillStyle = '#c3252f';
    g.fillRect(...b);
    line(
      g,
      '闖越平交道 最高罰鍰90,000元 並吊銷駕照',
      b[0] + b[2] / 2,
      b[1] + b[3] / 2 + 3,
      40,
      b[2] - 24,
      WHITE,
      SANS,
      700,
    );
  }
  {
    const [x, y, w, h] = AT.tri;
    const tri = (d: number) => {
      const cx = x + w / 2,
        top = y + d * 2,
        foot = y + h - d,
        half = w / 2 - d * 1.732;
      g.beginPath();
      g.moveTo(cx, top);
      g.lineTo(cx + half, foot);
      g.lineTo(cx - half, foot);
      g.closePath();
    };
    g.fillStyle = RED;
    tri(1);
    g.fill();
    g.fillStyle = WHITE;
    tri(26);
    g.fill();
    // track seen from the side, drawn as the sign has it: sleepers with points, two rails
    g.fillStyle = INK;
    const cx = x + w / 2,
      cy = y + h * 0.66;
    for (let i = 0; i < 5; i++) {
      const a = cx - 62 + i * 27;
      g.beginPath();
      g.moveTo(a, cy - 30);
      g.lineTo(a + 8, cy - 40);
      g.lineTo(a + 16, cy - 30);
      g.lineTo(a + 16, cy + 36);
      g.lineTo(a, cy + 36);
      g.fill();
    }
    g.fillRect(cx - 74, cy - 18, 148, 11);
    g.fillRect(cx - 74, cy + 12, 148, 11);
  }
  {
    const b = AT.under;
    board(g, b, INK, WHITE, 4);
    column(g, '有柵門鐵', b[0] + b[2] * 0.72, b[1] + 12, b[1] + b[3] - 12, 62, INK, SANS, 600);
    column(g, '路平交道', b[0] + b[2] * 0.28, b[1] + 12, b[1] + b[3] - 12, 62, INK, SANS, 600);
  }
  {
    const [x, y, w] = AT.limit,
      r = w / 2;
    g.fillStyle = RED;
    g.beginPath();
    g.arc(x + r, y + r, r, 0, 7);
    g.fill();
    g.fillStyle = WHITE;
    g.beginPath();
    g.arc(x + r, y + r, r * 0.8, 0, 7);
    g.fill();
    g.fillStyle = INK;
    for (const s of [1, -1]) {
      g.beginPath();
      g.moveTo(x + r - 18, y + r - s * r * 0.74);
      g.lineTo(x + r + 18, y + r - s * r * 0.74);
      g.lineTo(x + r, y + r - s * r * 0.5);
      g.fill();
    }
  }
  bolt(g, AT.bolt[0] + 50, AT.bolt[1] + 50, 48);
  led(g, AT.right, 'right');
  led(g, AT.left, 'left');
  led(g, AT.both, 'both');
  {
    const b = AT.near;
    board(g, b, INK, YELLOW, 4);
    column(g, '前有平交道監', b[0] + b[2] * 0.73, b[1] + 10, b[1] + b[3] - 10, 46, INK, KAI, 700);
    column(g, '視器錄影舉發', b[0] + b[2] * 0.27, b[1] + 10, b[1] + b[3] - 10, 46, INK, KAI, 700);
  }
}
const texture = (c: HTMLCanvasElement): Texture => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
};
let one: Texture | null = null;
export function sheet(): Texture {
  if (one) return one;
  const c = document.createElement('canvas');
  c.width = c.height = SHEET;
  const g = c.getContext('2d')!;
  draw(g);
  const t = (one = texture(c));
  void document.fonts?.ready.then(() => {
    draw(g);
    t.needsUpdate = true;
  });
  return t;
}
/** 0..1 coordinates of a face on the sheet: left, bottom, right, top (inset half a pixel). */
export const uvOf = (f: Face): [number, number, number, number] => {
  const [x, y, w, h] = AT[f];
  return [(x + 0.5) / SHEET, 1 - (y + h - 0.5) / SHEET, (x + w - 0.5) / SHEET, 1 - (y + 0.5) / SHEET];
};
/** The white board with the name, the kilometre post, the emergency number and the serial number. What the official list does not give is left out. */
export function nameBoard(name: string, km: number | null, no: string): Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 492;
  const g = c.getContext('2d')!,
    b: Box = [0, 0, 256, 492];
  board(g, b, RED, WHITE, 8);
  const col = (t: string, x: number, size: number) => {
    let y = 26;
    const parts: string[] = [];
    for (const s of t.split(/(\d+)/))
      if (/\d/.test(s)) parts.push(s);
      else parts.push(...s);
    const rows = parts.reduce((n, s) => n + (/\d/.test(s) ? 0.92 : 1), 0),
      d = Math.min(size * 1.1, 446 / rows);
    for (const s of parts) {
      const h = /\d/.test(s) ? d * 0.92 : d;
      if (s === '：') {
        g.fillStyle = INK;
        g.fillRect(x - 3, y + h * 0.28, 6, 6);
        g.fillRect(x - 3, y + h * 0.62, 6, 6);
      } else if ('（）()'.includes(s)) {
        g.save();
        g.translate(x, y + h / 2);
        g.rotate(Math.PI / 2);
        line(g, s, 0, 0, size, 60, INK, SANS, 600);
        g.restore();
      } else line(g, s, x, y + h / 2, /\d/.test(s) ? size * 0.92 : size, 58, INK, SANS, 600);
      y += h;
    }
  };
  col(`平交道名稱：${name}${[...name].length < 7 ? '平交道' : ''}`, 212, 38);
  if (km !== null) col(`里程：K${String(Math.floor(km / 1000))}+${String(km % 1000).padStart(3, '0')}`, 150, 38);
  col('緊急電話：', 92, 32);
  g.save();
  g.translate(92, 340);
  g.rotate(Math.PI / 2);
  line(g, '0800-800333', 0, 0, 36, 270, INK, SANS, 600);
  g.restore();
  if (no) col(`編號：${no}`, 38, 32);
  return texture(c);
}
/** Number on a height sign. */
export function limitBoard(metres: number): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 220;
  const g = c.getContext('2d')!;
  g.drawImage(sheet().image as HTMLCanvasElement, ...AT.limit, 0, 0, 220, 220);
  line(g, `${metres}`, 92, 114, 74, 110, INK);
  line(g, '公尺', 160, 122, 26, 50, INK);
  return texture(c);
}
