// The faces of name boards and platform numbers, painted on canvases. Proportions were measured on photographs of the boards at 臺南 (new design)
// and at 永康, 羅東 and 基隆 (the older one, still on every branch line).
import { CanvasTexture, SRGBColorSpace } from 'three';
import latin from '@fontsource/noto-sans/files/noto-sans-latin-500-normal.woff2?url';
import han from '../assets/tra-sign.woff2?url';

export interface Name { zh: string; en: string; ja: string; ko: string; at?: [string, string] }
export interface Face { me: Name; prev: Name | null; next: Name | null; south: boolean; /** The trains on this side run to the right. */ right: boolean; /** Older design, with kilometres to the station before and the one after. */ old: boolean; km: [number | null, number | null] }
export const GREEN = '#12823c', BLUE = '#1f5fae', OLD = '#3fb23c';
const NOTO = '"TRA Sign Latin", "TRA Sign", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif', ARIAL = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", "TRA Sign", "Noto Sans TC", sans-serif', HAN = '"TRA Sign", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
let fonts: Promise<unknown> | null = null;
/** Loads the two small font files the boards need. */
export const ready = () => (fonts ??= Promise.all([['TRA Sign Latin', latin], ['TRA Sign', han]].map(([n, u]) => { const f = new FontFace(n, `url(${u})`, { weight: '500' }); document.fonts.add(f); return f.load(); })).catch(() => null));
type G = CanvasRenderingContext2D;
/** Text with its middle on `y`, squeezed when it is wider than `max`; gives its width. */
function text(g: G, t: string, x: number, y: number, size: number, o: { font?: string; align?: 'left' | 'center' | 'right'; gap?: number; max?: number; color?: string; stretch?: number } = {}): number {
  g.font = `500 ${size}px ${o.font ?? NOTO}`; g.fillStyle = o.color ?? '#17191a'; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; const gap = (o.gap ?? 0) * size, c = [...t], k0 = o.stretch ?? 1, w0 = gap ? c.reduce((s, q) => s + g.measureText(q).width, 0) + gap * (c.length - 1) : g.measureText(t).width, k = Math.min(k0, o.max ? o.max / w0 : k0), w = w0 * k;
  g.save(); g.translate(o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x, y + size * 0.36); g.scale(k, 1); if (gap) { let u = 0; for (const q of c) { g.fillText(q, u, 0); u += g.measureText(q).width + gap; } } else g.fillText(t, 0, 0); g.restore(); return w;
}
const W = 1024, H = 632;
function modern(g: G, f: Face) {
  g.fillStyle = '#fafbfa'; g.fillRect(0, 0, W, H); const { me } = f, color = f.south ? GREEN : BLUE, n = [...me.zh].length;
  text(g, me.zh, W / 2, H * 0.2, H * 0.285, { font: HAN, align: 'center', gap: n === 2 ? 0.16 : 0.08, max: W * 0.86 });
  { const size = H * 0.128, parts: [string, number][] = [[me.en.toUpperCase(), 0.045], [me.ja, 0.05], [me.ko, 0.05]], wide = ([t, gap]: [string, number]) => { g.font = `500 ${size}px ${NOTO}`; return [...t].reduce((s, q) => s + g.measureText(q).width, 0) + gap * size * ([...t].length - 1); }, all = parts.map(wide), space = size * 0.85, total = all.reduce((a, b) => a + b, 0) + space * 2, k = Math.min(1, (W * 0.94) / total); let x = W / 2 - (total * k) / 2; parts.forEach(([t, gap], i) => { text(g, t, x, H * 0.525, size, { gap, stretch: k }); x += (all[i] + space) * k; }); }
  { const y = H * 0.725, h = H * 0.082, tip = W * 0.03, [a, b] = f.right ? [0, W * 0.975] : [W, W * 0.025], s = f.right ? -1 : 1; g.fillStyle = color; g.beginPath(); g.moveTo(a, y - h / 2); g.lineTo(b + s * tip, y - h / 2); g.lineTo(b, y); g.lineTo(b + s * tip, y + h / 2); g.lineTo(a, y + h / 2); g.closePath(); g.fill(); g.fillStyle = '#fafbfa'; g.beginPath(); g.arc(W / 2, y, h * 0.24, 0, 7); g.fill(); }
  const [l, r] = f.right ? [f.prev, f.next] : [f.next, f.prev], pair = (q: Name | null, side: 'left' | 'right') => { if (!q) return; const zh = H * 0.128, en = H * 0.083, room = W * 0.45, w1 = (g.font = `500 ${zh}px ${HAN}`) && g.measureText(q.zh).width, w2 = (g.font = `500 ${en}px ${NOTO}`) && g.measureText(q.en).width, gap = en * 0.42, k = Math.min(1, room / (w1 + gap + w2)), x = side === 'left' ? W * 0.035 : W * 0.965 - (w1 + gap + w2) * k; text(g, q.zh, x, H * 0.892, zh, { font: HAN, stretch: k }); text(g, q.en, x + (w1 + gap) * k, H * 0.915, en, { stretch: k }); };
  pair(l, 'left'); pair(r, 'right');
}
/** The company's round badge, small: a ring cut by a rail seen from its end. */
function badge(g: G, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = '#1b2f7d'; g.lineWidth = r * 0.17; g.beginPath(); g.arc(0, 0, r * 0.9, -Math.PI * 0.8, -Math.PI * 0.03); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.9, Math.PI * 0.07, Math.PI * 0.93); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.56, -Math.PI * 0.86, -Math.PI * 0.14); g.stroke();
  g.fillRect(-r * 0.98, -r * 0.2, r * 1.96, r * 0.17); g.fillRect(-r * 0.09, -r * 0.2, r * 0.18, r * 0.68); g.fillRect(-r * 0.52, r * 0.34, r * 1.04, r * 0.18); g.restore();
}
function older(g: G, f: Face) {
  g.fillStyle = '#fbfcfb'; g.fillRect(0, 0, W, H); const { me } = f, n = [...me.zh].length, ink = '#1a1c22'; badge(g, W * 0.145, H * 0.15, H * 0.095);
  text(g, me.zh, W * 0.5, H * 0.2, H * 0.3, { font: HAN, align: 'center', gap: n === 2 ? 0.1 : 0.02, max: W * 0.46, color: ink }); text(g, me.en, W * 0.5, H * 0.455, H * 0.13, { font: ARIAL, align: 'center', max: W * 0.5, color: ink });
  if (me.at) { const x = W * 0.86, w = W * 0.17, y = H * 0.33, h = H * 0.21; g.strokeStyle = '#2f3f8c'; g.lineWidth = 4; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 9); g.stroke(); me.at.forEach((t, i) => text(g, t, x, y + (i ? 1 : -1) * h * 0.23, H * 0.078, { font: HAN, align: 'center', max: w * 0.86, color: ink })); }
  g.fillStyle = OLD; g.fillRect(0, H * 0.565, W, H * 0.165); const [l, r] = f.right ? [0, 1] : [1, 0], who = [f.prev, f.next];
  for (const [i, side] of [[l, -1], [r, 1]] as const) {
    const q = who[i], km = f.km[i], x = side < 0 ? W * 0.055 : W * 0.945, y = H * 0.6475; if (!q) continue; g.fillStyle = ink; g.beginPath(); g.moveTo(x + side * W * 0.022, y); g.lineTo(x - side * W * 0.012, y - H * 0.05); g.lineTo(x - side * W * 0.012, y + H * 0.05); g.closePath(); g.fill();
    if (km !== null) text(g, `${km.toFixed(1)}公里(km)`, x - side * W * 0.03, y, H * 0.108, { font: ARIAL, align: side < 0 ? 'left' : 'right', stretch: 0.78, color: ink });
    const zh = H * 0.12, en = H * 0.112, w1 = (g.font = `500 ${zh}px ${HAN}`) && g.measureText(q.zh).width, w2 = (g.font = `500 ${en}px ${ARIAL}`) && g.measureText(q.en).width, gap = en * 0.25, k = Math.min(0.95, (W * 0.45) / (w1 + gap + w2)), x0 = side < 0 ? W * 0.05 : W * 0.95 - (w1 + gap + w2) * k; text(g, q.zh, x0, H * 0.862, zh, { font: HAN, stretch: k, color: ink }); text(g, q.en, x0 + (w1 + gap) * k, H * 0.865, en, { font: ARIAL, stretch: k, color: ink });
  }
}
const paint = (w: number, h: number, draw: (g: G) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, t = new CanvasTexture(c); draw(g); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; void ready().then(() => { draw(g); t.needsUpdate = true; }); return t; };
export const board = (f: Face) => paint(W, H, (g) => (f.old ? older : modern)(g, f));
/** A platform number with the way the trains go, as on the pillars of the new design; without `south` just the number, on white. */
export const number = (ref: string, me: Name, say: { south: boolean; ring: string } | null) => paint(256, 416, (g) => {
  if (!say) { g.fillStyle = '#fafbfa'; g.fillRect(0, 0, 256, 416); text(g, me.zh, 128, 56, 50, { font: HAN, align: 'center', max: 220 }); text(g, me.en, 128, 104, 26, { font: ARIAL, align: 'center', max: 220 }); g.fillStyle = OLD; g.fillRect(0, 138, 256, 14); text(g, ref, 128, 270, 190, { font: ARIAL, align: 'center', max: 214 }); return; }
  g.fillStyle = '#3a3b3f'; g.fillRect(0, 0, 256, 416); text(g, ref, 128, 118, 170, { align: 'center', max: 210, color: '#fff' }); g.fillStyle = say.south ? '#27a055' : '#3f86dd'; g.fillRect(34, 208, 188, 22); const t = say.south ? '南下' : '北上', w = text(g, t, say.ring ? 98 : 128, 276, 50, { font: HAN, align: 'center', color: '#fff' }); if (say.ring) text(g, `(${say.ring})`, 98 + w / 2 + 6, 282, 26, { font: HAN, color: '#fff' });
  text(g, say.south ? 'Southbound' : 'Northbound', 128, 326, 27, { align: 'center', max: 214, color: '#e8e9ea' }); if (say.ring) text(g, say.south ? 'Counterclockwise' : 'Clockwise', 128, 358, 21, { align: 'center', max: 214, color: '#d4d6d8' });
});
/** The fronts of the posts of a rope door (rope.ts), side by side: two doors with a handle and warning signs, and orange plates that name the sections. */
export const posts = (labels: string[][], o: { across: number; w: number; h: number; W: number; H: number }) => paint(o.W, o.H, (g) => {
  g.fillStyle = '#dcdfdd'; g.fillRect(0, 0, o.W, o.H); const m = o.w / 0.56; // points to a metre
  labels.forEach((l, i) => {
    const x = (i % o.across) * o.w, y = Math.floor(i / o.across) * o.h, k = o.h / 2.57, at = (h: number) => y + o.h - h * k; g.fillStyle = '#b3b8b6'; g.fillRect(x + o.w / 2 - 0.75, y, 1.5, o.h); for (const e of [x, x + o.w - 1.5]) g.fillRect(e, y, 1.5, o.h);
    const w = 0.23 * m, h = 0.085 * k; l.forEach((t, j) => { const c = x + o.w / 2 + (l.length === 1 ? 0 : (j - 0.5) * o.w * 0.5); g.fillStyle = '#e4632f'; g.fillRect(c - w / 2, at(2.49), w, h); text(g, t, c, at(2.49) + h / 2, h * 0.78, { font: ARIAL, align: 'center', max: w * 0.88, color: '#fff' }); });
    g.fillStyle = '#7e8586'; g.fillRect(x + o.w * 0.4, at(1.45), 0.045 * m, 0.16 * k); g.fillStyle = '#f4f5f4'; g.fillRect(x + o.w * 0.4 + 1.5, at(1.45) + 2, 0.045 * m - 3, 0.11 * k); g.fillStyle = '#2c3032'; for (const [a, b] of [[0.44, 1.62], [0.58, 1.62], [0.44, 0.62], [0.58, 0.62]]) { g.beginPath(); g.arc(x + o.w * a, at(b), 1.6, 0, 7); g.fill(); }
    for (const a of [0.27, 0.73]) for (let j = 0; j < 4; j++) { const c = x + o.w * a, d = at(1.2 - j * 0.13), r = 0.042 * m; g.strokeStyle = '#c23a34'; g.lineWidth = 1.8; g.beginPath(); g.arc(c, d, r, 0, 7); g.moveTo(c - r * 0.7, d - r * 0.7); g.lineTo(c + r * 0.7, d + r * 0.7); g.stroke(); g.fillStyle = '#3a4042'; g.fillRect(c - 1.5, d - r * 0.55, 3, r * 1.1); g.fillStyle = '#9aa0a0'; g.fillRect(c - 8, d + r + 2, 16, 1.5); }
  });
});
