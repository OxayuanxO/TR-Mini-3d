// The national view: train icons, train numbers and station names drawn on one canvas, with shared overlap avoidance.
import { ZOOM } from '../../../shared/config.ts';
import { scene } from '../core/theme.ts';
import type { Map as MapLibre } from 'maplibre-gl';
import type { Net } from '../../../shared/model/engine.ts';
import type { Active, Kind, Run } from '../core/data.ts';
import type { StopMark } from './course.ts';
import { Grid, type Box } from './grid.ts';
import { SHAPES } from './shapes.ts';
import { drawDots, drawName, drawStops, drawWay } from './stations.ts';
import { drawGhosts, drawIcon, drawNumbers, gather, specialNames, tag, type Item } from './trains.ts';
import type { Mark } from '../ui/special.ts';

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
/** A station that is not a mere signal box. */
export interface Spot {
  c: string;
  n: string;
  p: [number, number];
  rank: number;
}
/** What the parts of one picture share. */
export interface Shot {
  m: MacroView;
  ctx: CanvasRenderingContext2D;
  grid: Grid;
  map: MapLibre;
  z: number;
  /** Of a train's sign, and the radius of a station's dot, in pixels. */
  size: number;
  r: number;
  /** Fades the signs out as the 3D models take over. */
  alpha: number;
  selected: string | null;
  course: MacroView['course'];
  /** The way of one train is on show: what does not belong to it steps back. */
  alone: boolean;
  items: Item[];
  dots: Spot[];
  /** Radius of the ring at each stop of the way. */
  rings: Map<string, number>;
  /** Stations whose name is written already. */
  named: Set<string>;
}
export class MacroView {
  ctx: CanvasRenderingContext2D;
  grid = new Grid();
  private sprites = new Map<string, HTMLCanvasElement>();
  private widths = new Map<string, number>();
  slot = new Map<string, number>();
  private order: Spot[] = [];
  w = 0;
  h = 0;
  dpr = 1;
  private landmark = new Set<string>();
  drawn: Drawn[] = [];
  /** Tourist, chartered and extra trains get a mark of their own. */
  mark: (r: Active['run']) => Mark | null = () => null;
  /** From a cab only the close-up labels are drawn. */
  cabin = false;
  /** Stops of the selected train, each with when it is expected, and the colour of its line. */
  course: { marks: Map<string, StopMark>; passes: Set<string>; color: string } | null = null;
  stationsDrawn: { c: string; x: number; y: number }[] = [];
  names: (Box & { c: string })[] = [];
  /** Where train numbers are written: a tap on the number means the train. */
  plates: (Box & { a: Active })[] = [];
  /** Minutes late to write beside a train's number, 0 for none (see late.ts), and whether the others step back for those. */
  late: (r: Run) => number = () => 0;
  focus = false;
  /** What lies over the map: no stop's name goes under it. */ shade: Box[] = [];
  constructor(
    private canvas: HTMLCanvasElement,
    readonly map: MapLibre,
    readonly net: Net,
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
  sprite(k: Kind, size: number, on: boolean) {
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
  text(s: string, font: string) {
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
    const gap = Math.max(0, Math.min(size * 0.42, (z - 7) * 1.6));
    // when the map is tilted, whatever lies far beyond the foreground would pile up along the horizon
    const mid = map.getCenter(),
      flat = Math.cos((mid.lat * Math.PI) / 180),
      reach = map.getPitch() < 35 ? Infinity : (Math.hypot(this.w, this.h) * 360 * 5) / (512 * 2 ** z),
      far = (p: [number, number]) => Math.hypot(p[0] - mid.lng, (p[1] - mid.lat) / flat) > reach;
    const items = alpha > 0.02 ? gather(this, trains, selected, hidden, far, gap, solid) : [],
      dots: Spot[] = [];
    for (const st of this.order) {
      if (far(st.p)) continue;
      const s = map.project(st.p);
      if (s.x < 0 || s.y < 0 || s.x > this.w || s.y > this.h) continue;
      this.stationsDrawn.push({ c: st.c, x: s.x, y: s.y });
      dots.push(st);
    }
    const { course } = this,
      alone = !!course && z < ZOOM.load,
      shot: Shot = {
        m: this,
        ctx,
        grid,
        map,
        z,
        size,
        r: Math.max(1.3, Math.min(5, (z - 5.5) * 0.75)),
        alpha,
        selected,
        course,
        alone,
        items,
        dots,
        rings: new Map(),
        named: new Set(),
      };
    // station dots first (underneath), then signs, then all text
    drawDots(shot);
    drawGhosts(shot, ghosts, hidden);
    ctx.globalAlpha = alpha;
    const others = [...items].reverse();
    if (alone) for (const it of others) if (it.rank !== 99) drawIcon(shot, it);
    ctx.globalAlpha = alpha;
    if (course) drawStops(shot, course);
    for (const it of others) if (!alone || it.rank === 99) drawIcon(shot, it);
    for (const it of items) {
      const b = size * 0.36;
      if (!alone || it.rank === 99) grid.add({ x0: it.x - b, y0: it.y - b, x1: it.x + b, y1: it.y + b });
      this.drawn.push({ a: it.a, x: it.x, y: it.y });
    }
    const told = specialNames(shot);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    if (course) drawWay(shot, course);
    // landmark stations get their names first so the map is readable at a glance; the rest fill leftover room after the trains
    const { named } = shot;
    if (!alone)
      for (const st of dots.slice(0, z < 10 ? 18 : 24))
        if (!named.has(st.c) && !course?.marks.has(st.c))
          if (this.landmark.has(st.c) || z >= 9) drawName(shot, st, z < 11);
    ctx.globalAlpha = alpha;
    drawNumbers(shot, told);
    ctx.globalAlpha = 1;
    if (alone) return;
    const max = z < 7.5 ? 26 : z < 9 ? 60 : 400;
    for (const st of dots) {
      if (named.size >= max) break;
      if (!named.has(st.c)) drawName(shot, st, false);
    }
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
      tag(this, more, b.x1 - mw, y, mw, hh * 2, o.font, o.late!);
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
