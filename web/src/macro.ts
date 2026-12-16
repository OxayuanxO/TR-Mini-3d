// The national view: train icons, train numbers and station names drawn on one canvas, with shared overlap avoidance.
import { pal } from './theme.ts';
import type { Map as MapLibre } from 'maplibre-gl';
import type { Net } from '../../shared/engine.ts';
import { kindInfo, type Active, type Kind } from './data.ts';
import { place } from './place.ts';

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
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  for (const [a, v] of [['viewBox', '0 0 24 24'], ['width', size], ['height', size], ['aria-hidden', 'true']] as const) svg.setAttribute(a, String(v));
  path.setAttribute('d', SHAPES[k]); path.style.fill = `var(--k-${k})`; // follows the theme
  svg.append(path);
  return svg;
};

interface Box { x0: number; y0: number; x1: number; y1: number }
class Grid {
  private cells = new Map<number, Box[]>();
  private *keys(b: Box) { for (let x = Math.floor(b.x0 / 48); x <= Math.floor(b.x1 / 48); x++) for (let y = Math.floor(b.y0 / 48); y <= Math.floor(b.y1 / 48); y++) yield x * 4096 + y; }
  clear() { this.cells.clear(); }
  free(b: Box) { for (const k of this.keys(b)) for (const o of this.cells.get(k) ?? []) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return false; return true; }
  add(b: Box) { for (const k of this.keys(b)) { const c = this.cells.get(k); if (c) c.push(b); else this.cells.set(k, [b]); } }
}

/** Names most people can place on the map, in the order they claim room. */
const LANDMARKS = ['臺北', '高雄', '臺中', '花蓮', '臺東', '臺南', '嘉義', '彰化', '新竹', '宜蘭', '基隆', '屏東', '枋寮', '玉里', '蘇澳新', '竹南', '斗六', '通霄'];
export interface Drawn { a: Active; x: number; y: number }
export class MacroView {
  private ctx: CanvasRenderingContext2D;
  private grid = new Grid();
  private sprites = new Map<string, HTMLCanvasElement>();
  private widths = new Map<string, number>();
  private slot = new Map<string, number>();
  private order: { c: string; n: string; p: [number, number]; rank: number }[] = [];
  private w = 0; private h = 0; private dpr = 1;
  private landmark = new Set<string>();
  drawn: Drawn[] = [];
  stationsDrawn: { c: string; x: number; y: number }[] = [];
  constructor(private canvas: HTMLCanvasElement, private map: MapLibre, private net: Net, busy: Map<string, number>) {
    this.ctx = canvas.getContext('2d')!;
    this.order = net.data.stations.filter((s) => !s.signal).map((s) => ({ c: s.c, n: s.n, p: s.p, rank: busy.get(s.c) ?? 0 })).sort((a, b) => b.rank - a.rank);
    const rank = new Map(LANDMARKS.map((n, i) => [n, i])), picked = this.order.filter((q) => rank.has(q.n)).sort((p, q) => rank.get(p.n)! - rank.get(q.n)!);
    for (const q of picked) this.landmark.add(q.c);
    this.order = [...picked, ...this.order.filter((s) => !this.landmark.has(s.c))];
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2); this.w = innerWidth; this.h = innerHeight;
    this.canvas.width = this.w * this.dpr; this.canvas.height = this.h * this.dpr;
  }
  private sprite(k: Kind, size: number, on: boolean) {
    const key = `${k}${size}${on}${pal.paper}`, hit = this.sprites.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas'), n = Math.ceil((size + 6) * this.dpr), g = c.getContext('2d')!, s = (size * this.dpr) / 24;
    c.width = c.height = n; g.translate(n / 2 - 12 * s, n / 2 - 12 * s); g.scale(s, s);
    const p = new Path2D(SHAPES[k]);
    g.lineJoin = 'round'; g.strokeStyle = on ? pal.ink : pal.spriteEdge; g.lineWidth = on ? 5 : 3; g.stroke(p); g.fillStyle = kindInfo.get(k)!.color; g.fill(p);
    this.sprites.set(key, c);
    return c;
  }
  private text(s: string, font: string) { const k = font + s; let w = this.widths.get(k); if (w === undefined) { this.ctx.font = font; w = this.ctx.measureText(s).width; this.widths.set(k, w); } return w; }

  /** `alpha` fades icons out as the 3D models take over. */
  draw(trains: Active[], selected: string | null, hidden: Set<Kind>, alpha: number, solid?: Set<string>, ghosts: Active[] = []) {
    const { ctx, map, grid } = this, z = map.getZoom(), size = Math.round(Math.max(11, Math.min(26, 11 + (z - 7) * 2.6)));
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.clearRect(0, 0, this.w, this.h);
    grid.clear(); this.drawn = []; this.stationsDrawn = [];
    const turn = map.getBearing() * Math.PI / 180, pitch = Math.cos(map.getPitch() * Math.PI / 180), gap = Math.max(0, Math.min(size * 0.42, (z - 7) * 1.6));
    const items: { a: Active; x: number; y: number; ang: number; rank: number }[] = [];
    if (alpha > 0.02) for (const a of trains) {
      if ((hidden.has(a.run.kind) && a.run.key !== selected) || solid?.has(a.run.key)) continue;
      const g = place(this.net, a.run.train, a.where), s = map.project(g.p);
      if (s.x < -40 || s.y < -40 || s.x > this.w + 40 || s.y > this.h + 40) continue;
      const east = g.q[0] * 0.916, north = g.q[1], dx = east * Math.cos(turn) - north * Math.sin(turn), dy = -(east * Math.sin(turn) + north * Math.cos(turn)) * pitch, l = Math.hypot(dx, dy) || 1;
      // Trains keep to the left, so opposite directions sit on either side of the line.
      items.push({ a, x: s.x + (dy / l) * gap, y: s.y - (dx / l) * gap, ang: Math.atan2(dx, -dy), rank: a.run.key === selected ? 99 : kindInfo.get(a.run.kind)!.rank });
    }
    items.sort((p, q) => q.rank - p.rank || (p.a.run.key < q.a.run.key ? -1 : 1));
    // Station dots first (underneath), then icons, then all text.
    const dots: typeof this.order = [];
    for (const st of this.order) { const s = map.project(st.p); if (s.x < 0 || s.y < 0 || s.x > this.w || s.y > this.h) continue; this.stationsDrawn.push({ c: st.c, x: s.x, y: s.y }); dots.push(st); }
    const r = Math.max(1.3, Math.min(5, (z - 5.5) * 0.75));
    ctx.globalAlpha = Math.max(alpha, 0.0); ctx.fillStyle = pal.dot; ctx.strokeStyle = pal.dotRing; ctx.lineWidth = Math.min(1.8, r * 0.5);
    for (const s of this.stationsDrawn) { ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill(); ctx.stroke(); }
    // The old timetable runs along as pale, unlabelled shapes.
    ctx.globalAlpha = 0.38;
    for (const a of ghosts) { if (hidden.has(a.run.kind)) continue; const s = map.project(place(this.net, a.run.train, a.where).p), c = this.sprite(a.run.kind, size, false), n = c.width / this.dpr; if (s.x < -20 || s.y < -20 || s.x > this.w + 20 || s.y > this.h + 20) continue; ctx.drawImage(c, s.x - n / 2, s.y - n / 2, n, n); if (z >= 8.5) { ctx.font = '500 11px "Barlow Semi Condensed", "Noto Sans TC", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#14242c'; ctx.fillText(`舊 ${a.run.train.no}`, s.x, s.y - size * 0.9); } }
    ctx.globalAlpha = alpha;
    for (const it of [...items].reverse()) {
      const c = this.sprite(it.a.run.kind, size, it.a.run.key === selected), n = c.width / this.dpr;
      ctx.globalAlpha = it.a.dim && it.rank !== 99 ? alpha * 0.45 : alpha; // held back from a closed line: where it is, nobody has said
      ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.ang); ctx.drawImage(c, -n / 2, -n / 2, n, n); ctx.restore();
    }
    for (const it of items) { const b = size * 0.36; grid.add({ x0: it.x - b, y0: it.y - b, x1: it.x + b, y1: it.y + b }); this.drawn.push({ a: it.a, x: it.x, y: it.y }); }
    // Landmark stations get their names first so the map is readable at a glance; the rest fill leftover room after the trains.
    const sf = z < 9 ? 12 : z < 13 ? 12.5 : 14, sfont = `500 ${sf}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`, landmarks = z < 8 ? 18 : z < 10 ? 18 : 24, max = z < 7.5 ? 26 : z < 9 ? 60 : 400;
    const named = new Set<string>();
    const name = (st: typeof dots[number], far: boolean) => {
      const s = map.project(st.p), w = this.text(st.n, sfont), steps = far ? [r + 5, r + 20, r + 36, r + 52] : [r + 4];
      for (const d of steps) for (const [x, y] of [[s.x + d + w / 2, s.y], [s.x - d - w / 2, s.y], [s.x, s.y - d - sf / 2], [s.x, s.y + d + sf / 2]]) {
        const b = { x0: x - w / 2 - 2, y0: y - sf * 0.6, x1: x + w / 2 + 2, y1: y + sf * 0.6 };
        if (!grid.free(b)) continue;
        grid.add(b); named.add(st.c);
        if (d > r + 12 && Math.abs(y - s.y) < 1) { ctx.strokeStyle = pal.off; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s.x + Math.sign(x - s.x) * r, s.y); ctx.lineTo(x - Math.sign(x - s.x) * (w / 2 + 1), s.y); ctx.stroke(); }
        ctx.font = sfont; ctx.strokeStyle = pal.halo; ctx.lineWidth = 3.5; ctx.strokeText(st.n, x, y); ctx.fillStyle = far ? pal.ink : pal.label; ctx.fillText(st.n, x, y);
        return;
      }
    };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.globalAlpha = 1;
    ctx.globalAlpha = alpha;
    for (const st of dots.slice(0, landmarks)) if (this.landmark.has(st.c) || z >= 9) name(st, z < 11);
    ctx.globalAlpha = alpha;
    // Train numbers: below the icon if free, otherwise beside or above it; unreadable overlaps are left out until you zoom in.
    const fs = z < 9 ? 11 : z < 12 ? 12 : 14, font = `600 ${fs}px "Barlow Semi Condensed", sans-serif`, hh = fs * 0.86;
    const seen = new Set<string>();
    for (const it of items) {
      const no = it.a.run.train.no, w = this.text(no, font) / 2 + 1.5, o = size * 0.5 + hh * 0.5 + 1, sx = size * 0.5 + w + 1, key = it.a.run.key, prev = this.slot.get(key) ?? 0;
      const spots: [number, number][] = [[0, o], [sx, o * 0.6], [-sx, o * 0.6], [sx, 0], [-sx, 0], [0, -o], [sx, -o * 0.6], [-sx, -o * 0.6]];
      let best = -1;
      for (let i = 0; i < spots.length && best < 0; i++) { const k = (i === 0 ? prev : i <= prev ? i - 1 : i), [dx, dy] = spots[k]; if (grid.free({ x0: it.x + dx - w, y0: it.y + dy - hh / 2, x1: it.x + dx + w, y1: it.y + dy + hh / 2 })) best = k; }
      if (best < 0) { if (it.rank !== 99) continue; best = 0; }
      seen.add(key); this.slot.set(key, best);
      const x = it.x + spots[best][0], y = it.y + spots[best][1];
      grid.add({ x0: x - w, y0: y - hh / 2, x1: x + w, y1: y + hh / 2 });
      ctx.globalAlpha = it.a.dim && it.rank !== 99 ? alpha * 0.55 : alpha;
      ctx.font = font; ctx.strokeStyle = pal.numHalo; ctx.lineWidth = 3; ctx.strokeText(no, x, y);
      ctx.fillStyle = kindInfo.get(it.a.run.kind)!.color; ctx.fillText(no, x, y);
    }
    for (const k of this.slot.keys()) if (!seen.has(k)) this.slot.delete(k);
    ctx.globalAlpha = 1;
    for (const st of dots) { if (named.size >= max) break; if (!named.has(st.c)) name(st, false); }
  }
  /** A label on the shared canvas, kept clear of everything drawn so far. Returns false when there is no room. */
  label(text: string, x: number, y: number, o: { font: string; size: number; color: string; plate?: string; ring?: string; force?: boolean; dash?: boolean }): boolean {
    const { ctx } = this, w = this.text(text, o.font) / 2 + (o.plate ? 5 : 2), hh = o.size * (o.plate ? 0.72 : 0.55), b = { x0: x - w, y0: y - hh, x1: x + w, y1: y + hh };
    if (x < -60 || y < -20 || x > this.w + 60 || y > this.h + 20 || (!o.force && !this.grid.free(b))) return false;
    this.grid.add(b);
    ctx.font = o.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (o.plate) { ctx.fillStyle = o.plate; ctx.fillRect(b.x0, b.y0, w * 2, hh * 2); if (o.ring) { ctx.strokeStyle = o.ring; ctx.lineWidth = 1.2; if (o.dash) ctx.setLineDash([3, 2]); ctx.strokeRect(b.x0, b.y0, w * 2, hh * 2); ctx.setLineDash([]); } } else { ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 3.5; ctx.strokeText(text, x, y); }
    ctx.fillStyle = o.color; ctx.fillText(text, x, y + (o.plate ? 0.5 : 0));
    return true;
  }
  hit(x: number, y: number): { train?: Active; station?: string } {
    let best = 18, train: Active | undefined;
    for (const d of this.drawn) { const v = Math.hypot(d.x - x, d.y - y); if (v < best) { best = v; train = d.a; } }
    if (train) return { train };
    let near = 16, station: string | undefined;
    for (const d of this.stationsDrawn) { const v = Math.hypot(d.x - x, d.y - y); if (v < near) { near = v; station = d.c; } }
    return { station };
  }
}
