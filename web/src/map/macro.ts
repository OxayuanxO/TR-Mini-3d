// The national view: train icons, train numbers and station names drawn on one canvas, with shared overlap avoidance.
import { ZOOM } from '../../../shared/config.ts';
import { scene } from '../core/theme.ts';
import type { Map as MapLibre } from 'maplibre-gl';
import type { Net } from '../../../shared/model/engine.ts';
import { kindInfo, type Active, type Kind, type Run } from '../core/data.ts';
/** Minutes from which a train counts as very late. */
export const VERY = 30;
import { place } from './place.ts';
import type { StopMark } from './course.ts';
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

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
class Grid {
  private cells = new Map<number, Box[]>();
  private *keys(b: Box) {
    for (let x = Math.floor(b.x0 / 48); x <= Math.floor(b.x1 / 48); x++)
      for (let y = Math.floor(b.y0 / 48); y <= Math.floor(b.y1 / 48); y++) yield x * 4096 + y;
  }
  clear() {
    this.cells.clear();
  }
  free(b: Box) {
    for (const k of this.keys(b))
      for (const o of this.cells.get(k) ?? [])
        if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return false;
    return true;
  }
  add(b: Box) {
    for (const k of this.keys(b)) {
      const c = this.cells.get(k);
      if (c) c.push(b);
      else this.cells.set(k, [b]);
    }
  }
}

export const GOLD = '#f2bd3b',
  INK = '#2b1d00',
  STAR = 'M12 1.8 15.1 8.6 22.5 9.4 17 14.4 18.6 21.7 12 18 5.4 21.7 7 14.4 1.5 9.4 8.9 8.6Z';
/** Names most people can place on the map, in the order they claim room. */
const LANDMARKS = [
  '臺北',
  '高雄',
  '臺中',
  '花蓮',
  '臺東',
  '臺南',
  '嘉義',
  '彰化',
  '新竹',
  '宜蘭',
  '基隆',
  '屏東',
  '枋寮',
  '玉里',
  '蘇澳新',
  '竹南',
  '斗六',
  '通霄',
];
export interface Drawn {
  a: Active;
  x: number;
  y: number;
}
export class MacroView {
  private ctx: CanvasRenderingContext2D;
  private grid = new Grid();
  private sprites = new Map<string, HTMLCanvasElement>();
  private widths = new Map<string, number>();
  private slot = new Map<string, number>();
  private order: { c: string; n: string; p: [number, number]; rank: number }[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private landmark = new Set<string>();
  drawn: Drawn[] = [];
  /** Tourist, chartered and extra trains get a mark of their own. */
  mark: (r: Active['run']) => Mark | null = () => null;
  /** From a cab only the close-up labels are drawn. */
  cabin = false;
  /** Stops of the selected train, each with when it is expected, and the colour of its line. */
  course: { marks: Map<string, StopMark>; passes: Set<string>; color: string } | null = null;
  stationsDrawn: { c: string; x: number; y: number }[] = [];
  private names: (Box & { c: string })[] = [];
  /** Where train numbers are written: a tap on the number means the train. */
  private plates: (Box & { a: Active })[] = [];
  /** Minutes late to write beside a train's number, 0 for none (see late.ts), and whether the others step back for those. */
  late: (r: Run) => number = () => 0;
  focus = false;
  /** What lies over the map: no stop's name goes under it. */ shade: Box[] = [];
  constructor(
    private canvas: HTMLCanvasElement,
    private map: MapLibre,
    private net: Net,
    busy: Map<string, number>,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.order = net.data.stations
      .filter((s) => !s.signal)
      .map((s) => ({ c: s.c, n: s.n, p: s.p, rank: busy.get(s.c) ?? 0 }))
      .sort((a, b) => b.rank - a.rank);
    const rank = new Map(LANDMARKS.map((n, i) => [n, i])),
      picked = this.order.filter((q) => rank.has(q.n)).sort((p, q) => rank.get(p.n)! - rank.get(q.n)!);
    for (const q of picked) this.landmark.add(q.c);
    this.order = [...picked, ...this.order.filter((s) => !this.landmark.has(s.c))];
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
  }
  private sprite(k: Kind, size: number, on: boolean) {
    const key = `${k}${size}${on}${scene.paper}`,
      hit = this.sprites.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas'),
      n = Math.ceil((size + 6) * this.dpr),
      g = c.getContext('2d')!,
      s = (size * this.dpr) / 24;
    c.width = c.height = n;
    g.translate(n / 2 - 12 * s, n / 2 - 12 * s);
    g.scale(s, s);
    const p = new Path2D(SHAPES[k]);
    g.lineJoin = 'round';
    g.strokeStyle = on ? scene.ink : scene.spriteEdge;
    g.lineWidth = on ? 5 : 3;
    g.stroke(p);
    g.fillStyle = scene.kinds[k];
    g.fill(p);
    this.sprites.set(key, c);
    return c;
  }
  private text(s: string, font: string) {
    const k = font + s;
    let w = this.widths.get(k);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(s).width;
      this.widths.set(k, w);
    }
    return w;
  }

  /** `alpha` fades icons out as the 3D models take over. */
  draw(
    trains: Active[],
    selected: string | null,
    hidden: Set<Kind>,
    alpha: number,
    solid?: Set<string>,
    ghosts: Active[] = [],
  ) {
    const { ctx, map, grid } = this,
      z = map.getZoom(),
      size = Math.round(Math.max(11, Math.min(26, 11 + (z - 7) * 2.6)));
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    grid.clear();
    this.drawn = [];
    this.stationsDrawn = [];
    this.names = [];
    this.plates = [];
    if (this.cabin) return;
    const turn = (map.getBearing() * Math.PI) / 180,
      pitch = Math.cos((map.getPitch() * Math.PI) / 180),
      gap = Math.max(0, Math.min(size * 0.42, (z - 7) * 1.6));
    // when the map is tilted, whatever lies far beyond the foreground would pile up along the horizon
    const mid = map.getCenter(),
      flat = Math.cos((mid.lat * Math.PI) / 180),
      reach = map.getPitch() < 35 ? Infinity : (Math.hypot(this.w, this.h) * 360 * 5) / (512 * 2 ** z),
      far = (p: [number, number]) => Math.hypot(p[0] - mid.lng, (p[1] - mid.lat) / flat) > reach;
    const items: { late: number; a: Active; x: number; y: number; ang: number; rank: number }[] = [];
    if (alpha > 0.02)
      for (const a of trains) {
        if ((hidden.has(a.run.kind) && a.run.key !== selected) || solid?.has(a.run.key)) continue;
        const g = place(this.net, a.run.train, a.where);
        if (far(g.p)) continue;
        const s = map.project(g.p);
        if (s.x < -40 || s.y < -40 || s.x > this.w + 40 || s.y > this.h + 40) continue;
        const east = g.q[0] * 0.916,
          north = g.q[1],
          dx = east * Math.cos(turn) - north * Math.sin(turn),
          dy = -(east * Math.sin(turn) + north * Math.cos(turn)) * pitch,
          l = Math.hypot(dx, dy) || 1;
        // Trains keep to the left, so opposite directions sit on either side of the line.
        items.push({
          late: this.late(a.run),
          a,
          x: s.x + (dy / l) * gap,
          y: s.y - (dx / l) * gap,
          ang: Math.atan2(dx, -dy),
          rank:
            a.run.key === selected
              ? 99
              : kindInfo.get(a.run.kind)!.rank +
                ({ tour: 60, charter: 50, extra: 0.5 }[this.mark(a.run)?.kind as 'tour'] ?? 0),
        });
      }
    items.sort((p, q) => q.rank - p.rank || (p.a.run.key < q.a.run.key ? -1 : 1));
    // Station dots first (underneath), then icons, then all text.
    const dots: typeof this.order = [];
    for (const st of this.order) {
      if (far(st.p)) continue;
      const s = map.project(st.p);
      if (s.x < 0 || s.y < 0 || s.x > this.w || s.y > this.h) continue;
      this.stationsDrawn.push({ c: st.c, x: s.x, y: s.y });
      dots.push(st);
    }
    const r = Math.max(1.3, Math.min(5, (z - 5.5) * 0.75));
    // With a train's way on show, the stations it stops at stand out: those it only passes are specks on the line, and what is not on its way steps back.
    const { course } = this,
      alone = !!course && z < ZOOM.load;
    ctx.fillStyle = scene.dot;
    ctx.strokeStyle = scene.dotRing;
    ctx.lineWidth = Math.min(1.8, r * 0.5);
    for (const s of this.stationsDrawn) {
      if (course?.marks.has(s.c)) continue;
      const on = course?.passes.has(s.c);
      ctx.globalAlpha = alpha * (alone && !on ? 0.3 : 1);
      ctx.beginPath();
      ctx.arc(s.x, s.y, on ? Math.max(0.9, r * 0.42) : r, 0, 7);
      ctx.fill();
      if (!on) ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    const rings = new Map<string, number>();
    // The old timetable runs along as pale, unlabelled shapes.
    ctx.globalAlpha = 0.38;
    for (const a of ghosts) {
      if (hidden.has(a.run.kind)) continue;
      const s = map.project(place(this.net, a.run.train, a.where).p),
        c = this.sprite(a.run.kind, size, false),
        n = c.width / this.dpr;
      if (s.x < -20 || s.y < -20 || s.x > this.w + 20 || s.y > this.h + 20) continue;
      ctx.drawImage(c, s.x - n / 2, s.y - n / 2, n, n);
      if (z >= 8.5) {
        ctx.font = '500 11px "Barlow Semi Condensed", "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = scene.ink;
        ctx.fillText(`舊 ${a.run.train.no}`, s.x, s.y - size * 0.9);
      }
    }
    ctx.globalAlpha = alpha;
    const icon = (it: (typeof items)[number]) => {
      const c = this.sprite(it.a.run.kind, size, it.a.run.key === selected),
        n = c.width / this.dpr;
      ctx.globalAlpha =
        (it.a.solid ?? 1) *
        alpha *
        (it.rank === 99 ? 1 : (it.a.dim ? 0.45 : 1) * (this.focus && !it.late ? 0.3 : 1) * (alone ? 0.3 : 1)); // with a route on show the other trains step back; held back from a closed line: where it is, nobody has said
      const m = this.mark(it.a.run),
        theme = m && m.kind !== 'extra';
      if (theme) {
        ctx.beginPath();
        ctx.arc(it.x, it.y, size * 0.72, 0, 7);
        ctx.fillStyle = 'rgba(242,189,59,.30)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = GOLD;
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.ang);
      ctx.drawImage(c, -n / 2, -n / 2, n, n);
      ctx.restore();
      if (m)
        this.badge(it.x + size * 0.5, it.y - size * 0.5, Math.max(theme ? 13 : 10, size * (theme ? 0.66 : 0.5)), m);
    };
    const others = [...items].reverse();
    if (alone) for (const it of others) if (it.rank !== 99) icon(it);
    ctx.globalAlpha = alpha;
    if (course) {
      const at = new Map(this.stationsDrawn.map((s) => [s.c, s])),
        stops = [...course.marks].flatMap(([c, m]) => {
          const s = at.get(c);
          return s ? [{ m, ...s }] : [];
        }),
        full = Math.max(4.6, Math.min(8.5, 4.6 + (z - 7) * 0.75)),
        away = (i: number, j: number) =>
          stops[j] ? Math.hypot(stops[i].x - stops[j].x, stops[i].y - stops[j].y) : Infinity;
      // where stops lie close together the rings shrink before they would melt into one bar
      stops.forEach((s, i) =>
        rings.set(
          s.c,
          (s.m.end || s.m.next ? 1.15 : 1) *
            Math.max(s.m.end || s.m.next ? 4.6 : 2.5, Math.min(full, Math.min(away(i, i - 1), away(i, i + 1)) * 0.52)),
        ),
      );
      for (const s of stops.sort((a, b) => +(a.m.end || a.m.next) - +(b.m.end || b.m.next))) {
        const R = rings.get(s.c)!,
          color = s.m.off ? scene.off : course.color,
          disc = (q: number, fill: string) => {
            ctx.beginPath();
            ctx.arc(s.x, s.y, q, 0, 7);
            ctx.fillStyle = fill;
            ctx.fill();
          };
        disc(R + 1.4, scene.halo);
        disc(R, color);
        if (!s.m.next) disc(R * 0.56, scene.dot);
        if (s.m.end) disc(R * 0.3, color);
      }
    }
    for (const it of others) if (!alone || it.rank === 99) icon(it);
    for (const it of items) {
      const b = size * 0.36;
      if (!alone || it.rank === 99) grid.add({ x0: it.x - b, y0: it.y - b, x1: it.x + b, y1: it.y + b });
      this.drawn.push({ a: it.a, x: it.x, y: it.y });
    }
    // the gold mark alone tells a special train apart; which one it is, is said once it is picked. A dashed frame means the set is an estimate
    const told = new Set<string>(),
      tf = z < 9 ? 12 : 13.5,
      tfont = `600 ${tf}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`;
    for (const it of items) {
      if (it.a.run.key !== selected) continue;
      const m = this.mark(it.a.run);
      if (!m || m.kind === 'extra') continue;
      const text = `${it.a.run.train.no} ${m.name}`,
        w = this.text(text, tfont) / 2 + 5,
        o = size * 0.8 + tf * 0.75;
      for (const [x, y] of [
        [it.x, it.y + o],
        [it.x + size * 0.85 + w, it.y],
        [it.x - size * 0.85 - w, it.y],
        [it.x, it.y - o - 3],
        [it.x + size + w, it.y + o],
        [it.x - size - w, it.y + o],
      ])
        if (
          this.label(text, x, y, { font: tfont, size: tf, color: INK, plate: GOLD, ring: INK, dash: !m.sure, a: it.a })
        ) {
          told.add(it.a.run.key);
          break;
        }
    }
    // Landmark stations get their names first so the map is readable at a glance; the rest fill leftover room after the trains.
    const sf = z < 9 ? 12 : z < 13 ? 12.5 : 14,
      sfont = `500 ${sf}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
      landmarks = z < 8 ? 18 : z < 10 ? 18 : 24,
      max = z < 7.5 ? 26 : z < 9 ? 60 : 400;
    const named = new Set<string>();
    const name = (st: (typeof dots)[number], far: boolean) => {
      const text = st.n,
        s = map.project(st.p),
        w = this.text(text, sfont),
        steps = far ? [r + 5, r + 20, r + 36, r + 52] : [r + 4];
      for (const d of steps)
        for (const [x, y] of [
          [s.x + d + w / 2, s.y],
          [s.x - d - w / 2, s.y],
          [s.x, s.y - d - sf / 2],
          [s.x, s.y + d + sf / 2],
        ]) {
          const b = { x0: x - w / 2 - 2, y0: y - sf * 0.6, x1: x + w / 2 + 2, y1: y + sf * 0.6 };
          if (!grid.free(b)) continue;
          grid.add(b);
          named.add(st.c);
          this.names.push({ c: st.c, ...b });
          if (d > r + 12 && Math.abs(y - s.y) < 1) {
            ctx.strokeStyle = scene.off;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(s.x + Math.sign(x - s.x) * r, s.y);
            ctx.lineTo(x - Math.sign(x - s.x) * (w / 2 + 1), s.y);
            ctx.stroke();
          }
          ctx.font = sfont;
          ctx.strokeStyle = scene.halo;
          ctx.lineWidth = 3.5;
          ctx.strokeText(text, x, y);
          ctx.fillStyle = far ? scene.ink : scene.label;
          ctx.fillText(text, x, y);
          return;
        }
    };
    /** A stop of the selected train: its name and time on a plate; the next one framed. */
    const stopName = (st: (typeof dots)[number]) => {
      const m = course!.marks.get(st.c)!,
        s = map.project(st.p),
        R = rings.get(st.c) ?? r,
        nf = `600 ${sf + 0.5}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
        tf = `600 ${sf + 1}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
        nw = this.text(st.n, nf),
        tw = m.text ? this.text(m.text, tf) + 5 : 0,
        w = (nw + tw) / 2 + 4,
        hh = sf * 0.74 + 0.5,
        color = m.off ? scene.off : course!.color;
      for (const d of z < 11 ? [R + 4, R + 18, R + 34, R + 52, R + 70] : [R + 4, R + 16])
        for (const [x, y] of [
          [s.x + d + w, s.y],
          [s.x - d - w, s.y],
          ...[0, w - 7, 7 - w].flatMap((o) => [
            [s.x + o, s.y - d - hh],
            [s.x + o, s.y + d + hh],
          ]),
        ]) {
          // beside it, or above and below with the leader at the middle or an end of the plate
          const b = { x0: x - w, y0: y - hh, x1: x + w, y1: y + hh };
          if (b.x0 < 2 || b.x1 > this.w - 2 || !grid.free(b)) continue;
          const v = Math.abs(y - s.y) > 1 ? Math.sign(y - s.y) : 0,
            k = v ? 0 : Math.sign(x - s.x),
            far = d > R + 12,
            x0 = s.x + k * R,
            y0 = s.y + v * R,
            x1 = v ? s.x : x - k * w,
            y1 = v ? y - v * hh : s.y,
            lead = {
              x0: Math.min(x0, x1) - 1,
              y0: Math.min(y0, y1) - 1,
              x1: Math.max(x0, x1) + 1,
              y1: Math.max(y0, y1) + 1,
            };
          if (far) {
            if (!grid.free(lead)) continue;
            grid.add(lead);
          } // a leader across another name would point at both
          grid.add(b);
          named.add(st.c);
          this.names.push({ c: st.c, ...b });
          if (far) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
          ctx.fillStyle = scene.plate;
          ctx.fillRect(b.x0, b.y0, w * 2, hh * 2);
          if (m.next) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(b.x0, b.y0, w * 2, hh * 2);
          }
          ctx.font = nf;
          ctx.fillStyle = m.off ? scene.off : scene.ink;
          ctx.fillText(st.n, b.x0 + 4 + nw / 2, y + 0.5);
          if (tw) {
            ctx.font = tf;
            ctx.fillStyle = color;
            ctx.fillText(m.text, b.x1 - 4 - (tw - 5) / 2, y + 0.5);
          }
          return;
        }
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;
    ctx.globalAlpha = alpha;
    // the selected train's last stop first, then its other stops: while it is selected they matter more than the landmarks
    if (course) {
      const end = dots.find((st) => course.marks.get(st.c)?.end),
        next = dots.find((st) => course.marks.get(st.c)?.next);
      for (const s of this.stationsDrawn) {
        const R = rings.get(s.c);
        if (R) grid.add({ x0: s.x - R * 0.85, y0: s.y - R * 0.85, x1: s.x + R * 0.85, y1: s.y + R * 0.85 });
      }
      for (const b of this.shade) grid.add(b);
      if (end) {
        const s = map.project(end.p),
          m = course.marks.get(end.c)!,
          text = `終點 ${end.n}${m.text ? ` ${m.text}` : ''}`,
          font = `600 ${sf + 1}px "Barlow Semi Condensed","Noto Sans TC","PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif`,
          w = this.text(text, font) / 2 + 12;
        for (const [x, y] of [
          [s.x + w, s.y],
          [s.x - w, s.y],
          [s.x, s.y + 20],
          [s.x, s.y - 20],
        ])
          if (
            x - w > 0 &&
            x + w < this.w &&
            this.label(text, x, y, { font, size: sf + 1, color: scene.onKind, plate: course.color })
          ) {
            named.add(end.c);
            break;
          }
      }
      if (next && next !== end) stopName(next);
      let n = 0;
      for (const st of dots)
        if (n < 60 && !named.has(st.c) && course.marks.has(st.c)) {
          stopName(st);
          n++;
        }
    }
    if (!alone)
      for (const st of dots.slice(0, landmarks))
        if (!named.has(st.c) && !course?.marks.has(st.c)) if (this.landmark.has(st.c) || z >= 9) name(st, z < 11);
    ctx.globalAlpha = alpha;
    // Train numbers: below the icon if free, otherwise beside or above it; unreadable overlaps are left out until you zoom in.
    const fs = z < 9 ? 11 : z < 12 ? 12 : 14,
      font = `600 ${fs}px "Barlow Semi Condensed", sans-serif`,
      hh = fs * 0.86;
    const seen = new Set<string>(),
      urgent = (it: (typeof items)[number]) => (it.rank === 99 ? 2 : it.late >= VERY ? 1 : 0);
    for (const it of [...items].sort((p, q) => urgent(q) - urgent(p))) {
      const min = it.late;
      if (told.has(it.a.run.key) || ((alone || (this.focus && !min)) && it.rank !== 99)) continue;
      const no = it.a.run.train.no,
        key = it.a.run.key,
        tag = min ? `+${min}` : '',
        tw = tag ? this.text(tag, font) + 6 : 0,
        nw = this.text(no, font),
        vh = tag ? hh + 5 : hh,
        prev = this.slot.get(key) ?? 0;
      for (const full of tag && it.rank !== 99 ? [true, false] : [true]) {
        // no room for both: the minutes alone, or else a dot
        const w = ((full ? nw + (tw && 3) : 0) + tw) / 2 + 1.5,
          o = size * 0.5 + hh * 0.5 + 1,
          sx = size * 0.5 + w + 1;
        const spots: [number, number][] = [
          [0, o],
          [sx, o * 0.6],
          [-sx, o * 0.6],
          [sx, 0],
          [-sx, 0],
          [0, -o],
          [sx, -o * 0.6],
          [-sx, -o * 0.6],
        ];
        let best = -1;
        for (let i = 0; i < spots.length && best < 0; i++) {
          const k = i === 0 ? prev : i <= prev ? i - 1 : i,
            [dx, dy] = spots[k];
          if (grid.free({ x0: it.x + dx - w, y0: it.y + dy - vh / 2, x1: it.x + dx + w, y1: it.y + dy + vh / 2 }))
            best = k;
        }
        if (best < 0) {
          if (it.rank !== 99) {
            if (tag && !full) this.pip(it.x - size * 0.4, it.y - size * 0.4, alpha);
            continue;
          }
          best = 0;
        }
        seen.add(key);
        this.slot.set(key, best);
        const x = it.x + spots[best][0],
          y = it.y + spots[best][1],
          nx = x - w + 1.5 + nw / 2,
          plate = { x0: x - w, y0: y - vh / 2, x1: x + w, y1: y + vh / 2 };
        grid.add(plate);
        this.plates.push({ ...plate, a: it.a });
        ctx.globalAlpha = (it.a.solid ?? 1) * alpha * (it.rank === 99 ? 1 : (it.a.dim ? 0.55 : 1) * 1);
        ctx.font = font;
        if (full) {
          ctx.strokeStyle = scene.numHalo;
          ctx.lineWidth = 3;
          ctx.strokeText(no, nx, y);
          ctx.fillStyle = scene.kinds[it.a.run.kind];
          ctx.fillText(no, nx, y);
        }
        if (tag) this.tag(tag, x + w - 1.5 - tw, y, tw, hh + 3, font, min);
        break;
      }
    }
    for (const k of this.slot.keys()) if (!seen.has(k)) this.slot.delete(k);
    ctx.globalAlpha = 1;
    if (!alone)
      for (const st of dots) {
        if (named.size >= max) break;
        if (!named.has(st.c)) name(st, false);
      }
  }
  /** "+minutes", outlined, or filled for a train that is very late. */
  private tag(text: string, x0: number, y: number, w: number, hh: number, font: string, min: number) {
    const { ctx } = this,
      very = min >= VERY;
    ctx.fillStyle = very ? scene.now : scene.plate;
    ctx.fillRect(x0, y - hh / 2, w, hh);
    if (!very) {
      ctx.strokeStyle = scene.now;
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, y - hh / 2 + 0.5, w - 1, hh - 1);
    }
    ctx.font = font;
    ctx.fillStyle = very ? scene.onKind : scene.now;
    ctx.fillText(text, x0 + w / 2, y + 0.5);
  }
  /** A late train whose number and minutes find no room. */
  private pip(x: number, y: number, alpha: number) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, 7);
    ctx.fillStyle = scene.now;
    ctx.strokeStyle = scene.numHalo;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fill();
  }
  /** A gold star for tourist and chartered trains, a plus for extra ones. */
  badge(x: number, y: number, d: number, m: Mark) {
    const { ctx } = this;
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
  /** A label on the shared canvas, kept clear of everything drawn so far. Returns false when there is no room. */
  label(
    text: string,
    x: number,
    y: number,
    o: {
      font: string;
      size: number;
      color: string;
      plate?: string;
      ring?: string;
      force?: boolean;
      dash?: boolean;
      /** The train it names. */ a?: Active;
      /** Minutes late, put after it. */ late?: number;
    },
  ): boolean {
    const { ctx } = this,
      more = o.late ? `+${o.late}` : '',
      mw = more ? this.text(more, o.font) + 8 : 0,
      w = this.text(text, o.font) / 2 + (o.plate ? 5 : 2) + (mw ? mw / 2 + 1 : 0),
      hh = o.size * (o.plate ? 0.72 : 0.55),
      b = { x0: x - w, y0: y - hh, x1: x + w, y1: y + hh };
    if (x < -60 || y < -20 || x > this.w + 60 || y > this.h + 20 || (!o.force && !this.grid.free(b))) return false;
    this.grid.add(b);
    if (o.a) this.plates.push({ ...b, a: o.a });
    ctx.font = o.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (mw) {
      this.tag(more, b.x1 - mw, y, mw, hh * 2, o.font, o.late!);
      ctx.font = o.font;
      x -= mw / 2 + 1;
    }
    const pw = w * 2 - (mw ? mw + 2 : 0);
    if (o.plate) {
      ctx.fillStyle = o.plate;
      ctx.fillRect(b.x0, b.y0, pw, hh * 2);
      if (o.ring) {
        ctx.strokeStyle = o.ring;
        ctx.lineWidth = 1.2;
        if (o.dash) ctx.setLineDash([3, 2]);
        ctx.strokeRect(b.x0, b.y0, pw, hh * 2);
        ctx.setLineDash([]);
      }
    } else {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = scene.numHalo;
      ctx.lineWidth = 3.5;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = o.color;
    ctx.fillText(text, x, y + (o.plate ? 0.5 : 0));
    return true;
  }
  /** The train whose number is written here. */
  plate(x: number, y: number, finger = false): Active | undefined {
    const r = finger ? 6 : 1;
    return this.plates.findLast((b) => x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r)?.a;
  }
  /** The station whose name is written here. */
  nameAt(x: number, y: number, room = 0): string | undefined {
    return this.names.find((b) => x > b.x0 - room && x < b.x1 + room && y > b.y0 - room && y < b.y1 + room)?.c;
  }
  /** What is under the pointer. Fingers get a wider catch; `stations` looks for stations only. */
  hit(
    x: number,
    y: number,
    finger = false,
    stations = false,
  ): {
    train?: Active;
    station?: string;
    /** By its name, not by a dot nearby. */ named?: boolean;
    /** How far off that dot is. */ away?: number;
  } {
    let best = finger ? 26 : 18,
      train: Active | undefined;
    if (!stations)
      for (const d of this.drawn) {
        const v = Math.hypot(d.x - x, d.y - y);
        if (v < best) {
          best = v;
          train = d.a;
        }
      }
    if (train) return { train };
    // a station's name counts as the station; where dots crowd together the well-known one wins
    const name = this.nameAt(x, y, finger ? 8 : 3);
    if (name) return { station: name, named: true };
    let near = stations ? 40 : finger ? 24 : 16,
      station: string | undefined;
    const crowd = this.map.getZoom() < 10 ? 14 : 0;
    for (const d of this.stationsDrawn) {
      const v = Math.hypot(d.x - x, d.y - y) + (this.landmark.has(d.c) ? 0 : crowd);
      if (v < near) {
        near = v;
        station = d.c;
      }
    }
    return { station, away: near };
  }
}
