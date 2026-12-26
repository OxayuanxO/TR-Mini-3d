// The working diagram (運行圖): time runs to the right, distance runs down. It shares the clock and the selection with the map.
import { pal } from '../core/theme.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { kindInfo, type Active, type Run } from '../core/data.ts';
import { msOf, shift, shortDate } from '../core/clock.ts';
import { hms } from '../../../shared/model/engine.ts';

interface Stop {
  c: string;
  km: number;
  n: string;
  w: number;
}
export interface Axis {
  id: string;
  name: string;
  stops: Stop[];
  at: Map<string, number>;
}
/** A run of calls along the axis: [seconds, km] points, two per call, with the call's index. */
interface Piece {
  run: Run;
  add: number;
  p: Float64Array;
  i: Int16Array;
  t0: number;
  t1: number;
  k0: number;
  k1: number;
}
/** A second timetable drawn on top, for comparing. */
export interface Overlay {
  label: string;
  runs: Run[];
  /** Trains that differ; the rest fade. */ changed: Set<string>;
}

const GUT = 62,
  HEAD = 24,
  NUM = '"Barlow Semi Condensed","Arial Narrow","Noto Sans TC",sans-serif',
  TEXT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const DASH: Partial<Record<string, number[]>> = { chukuang: [9, 3], other: [3, 3] };

export function axesOf(app: App): Axis[] {
  const line = (n: string) => app.data.net.data.lines.find((l) => l.name === n)!.stops,
    weight = new Map<string, number>();
  for (const r of app.data.day(app.data.dates[0]))
    for (const c of r.train.calls) if (!c.pass) weight.set(c.c, (weight.get(c.c) ?? 0) + (r.kind === 'local' ? 1 : 4));
  const part = (n: string, a: string, b: string) => {
    const l = line(n),
      i = l.findIndex(([c]) => c === a),
      j = l.findIndex(([c]) => c === b),
      s = l.slice(Math.min(i, j), Math.max(i, j) + 1);
    return i <= j ? s : s.map(([c, k]): [string, number] => [c, -k]).reverse();
  };
  const make = (id: string, name: string, ...parts: [string, number][][]): Axis => {
    const stops: Stop[] = [];
    for (const p of parts) {
      const from = stops.length ? stops.at(-1)!.km - p[0][1] : -p[0][1];
      for (const [c, k] of stops.length ? p.slice(1) : p)
        stops.push({ c, km: k + from, n: app.name(c), w: weight.get(c) ?? 0 });
    }
    return { id, name, stops, at: new Map(stops.map((s, i) => [s.c, i])) };
  };
  const W = '西部幹線',
    E_ = '東部幹線',
    S = '南迴線';
  return [
    make('west', '西部幹線（山線）', part(W, '0900', '5000'), part(S, '5000', '5120')),
    make(
      'coast',
      '西部幹線（海線）',
      part(W, '0900', '1250'),
      line('西部幹線 (海線)'),
      part(W, '3360', '5000'),
      part(S, '5000', '5120'),
    ),
    make('east', '東部幹線', part(W, '1040', '0920'), line(E_)),
    make('south', '南迴線', part(W, '4340', '5000'), line(S)),
    make('neiwan', '內灣線', part(W, '1210', '1190'), line('內灣線')),
    make('liujia', '六家線', part(W, '1210', '1190'), part('內灣線', '1190', '1193'), line('六家線')),
    make('jiji', '集集線', part(W, '3360', '3430'), line('集集線')),
    make('shalun', '沙崙線', part(W, '4220', '4270'), line('沙崙線')),
    make('pingxi', '平溪線、深澳線', part('深澳線', '7362', '7360'), part(E_, '7360', '7330'), line('平溪線')),
    make('suao', '蘇澳支線', part(E_, '7190', '7130'), line('蘇澳新-蘇澳')),
    make(
      'cross',
      '成追線',
      part('西部幹線 (海線)', '2230', '2260'),
      [...line('成追線')].reverse().map(([c, k]): [string, number] => [c, 2.2 - k]),
      part(W, '3350', '3300').slice(0),
    ),
  ];
}

export class Diagram {
  el: HTMLElement;
  axes: Axis[];
  axis: Axis;
  open = false;
  highlight = new Set<string>();
  overlay: Overlay | null = null;
  private app: App;
  private base = h('canvas.lines', { tabIndex: 0, role: 'img', 'aria-label': '運行圖，橫軸是時刻，縱軸是里程' });
  private top = h('canvas.now-layer', { 'aria-hidden': 'true' });
  private tip = h('p.tip', { hidden: true });
  private select: HTMLSelectElement;
  private followBtn: HTMLButtonElement;
  private big: HTMLButtonElement;
  private note = h('span.diagram-note');
  private v = { t0: 0, t1: 10800, k0: 0, k1: 100 };
  private following = true;
  private w = 0;
  private hh = 0;
  private dpr = 1;
  private date = '';
  private pieces: Piece[] = [];
  private ghosts: Piece[] = [];
  private drawn = '';
  private dirty = true;
  onchange: () => void = () => undefined;
  constructor(app: App) {
    this.app = app;
    this.axes = axesOf(app);
    this.axis = this.axes[0];
    this.select = h(
      'select',
      { 'aria-label': '路線', onchange: () => this.setAxis(this.select.value) },
      ...this.axes.map((a) => h('option', { value: a.id }, a.name)),
    );
    this.followBtn = h(
      'button.second',
      {
        type: 'button',
        onclick: () => {
          this.following = true;
          this.dirty = true;
        },
      },
      '跟著時間',
    );
    this.big = h(
      'button.second',
      {
        type: 'button',
        'aria-pressed': 'false',
        onclick: () => {
          const on = document.body.classList.toggle('dock-big');
          this.big.setAttribute('aria-pressed', String(on));
          this.big.textContent = on ? '縮小' : '放大';
        },
      },
      '放大',
    );
    const zoom = (label: string, t: number, k: number, text: string) =>
      h(
        'button.zoom',
        {
          type: 'button',
          title: label,
          'aria-label': label,
          onclick: () =>
            this.zoom(t, k, GUT + (this.w - GUT) * (this.following ? 0.35 : 0.5), HEAD + (this.hh - HEAD) / 2),
        },
        text,
      );
    this.el = h(
      'section.dock',
      { hidden: true, 'aria-label': '運行圖' },
      h(
        'div.dock-bar',
        {},
        this.select,
        h(
          'div.zooms',
          { role: 'group', 'aria-label': '縮放' },
          h('span', {}, '時間'),
          zoom('時間縮小', 1.5, 1, '−'),
          zoom('時間放大', 1 / 1.5, 1, '+'),
          h('span', {}, '里程'),
          zoom('里程縮小', 1, 1.5, '−'),
          zoom('里程放大', 1, 1 / 1.5, '+'),
        ),
        h(
          'button.second',
          {
            type: 'button',
            onclick: () => {
              this.fit();
            },
          },
          '全線',
        ),
        this.followBtn,
        this.note,
        this.big,
        h('button.close', { type: 'button', 'aria-label': '關閉運行圖', onclick: () => this.toggle(false) }, '×'),
      ),
      h('div.paper', {}, this.base, this.top, this.tip),
    );
    this.pointer();
    new ResizeObserver(() => {
      this.dirty = true;
    }).observe(this.base);
  }
  toggle(on = !this.open) {
    if (on === this.open) return;
    this.open = on;
    this.el.hidden = !on;
    document.body.classList.toggle('has-dock', on);
    this.dirty = true;
    this.following = true;
    if (on) {
      this.near();
      const { app } = this,
        a = app.data.active(app.clock.date, app.clock.sec, app.delayOf).find((x) => x.run.key === app.selected); // the picked train's line, where the train is
      if (a) {
        this.axisFor(a.run);
        this.show(a.run.train.calls[a.where.kind === 'run' ? a.where.from : a.where.at].c);
      }
    }
    this.onchange();
  }
  setAxis(id: string, keep = false) {
    const a = this.axes.find((x) => x.id === id);
    if (!a || (keep && a === this.axis)) return;
    this.axis = a;
    this.select.value = id;
    this.date = '';
    this.fit();
    this.onchange();
  }
  /** Opens on the part of the line the map is showing, at a scale where train numbers are readable. With the whole island in view its middle means nothing, so the line stays. */
  private near() {
    const c = this.app.map.getCenter(),
      d = (a: Axis) => Math.min(...a.stops.map((s) => dist(s))),
      dist = (s: Stop) => {
        const p = this.app.data.net.stations.get(s.c)!.p;
        return Math.hypot((p[0] - c.lng) * 0.91, p[1] - c.lat);
      };
    if (d(this.axis) > 0.25 && this.app.map.getZoom() > 8.5) {
      const a = [...this.axes].sort((x, y) => d(x) - d(y))[0];
      this.axis = a;
      this.select.value = a.id;
      this.date = '';
    }
    const l = this.len(),
      span = Math.min(l * 1.05, Math.max(20, (innerHeight * 0.46 - 70) * 0.28)),
      s = [...this.axis.stops].sort((x, y) => dist(x) - dist(y))[0];
    this.v.k0 = s.km - span / 2;
    this.v.k1 = s.km + span / 2;
    this.clamp();
    this.dirty = true;
  }
  /** Moves to the line that shows the most of these journeys, unless the present one already shows a fair share. */
  busiest(ways: string[][]) {
    const n = (a: Axis) => {
        const on = new Set(a.stops.map((s) => s.c));
        return ways.filter((w) => w.filter((c) => on.has(c)).length > 1).length;
      },
      a = [...this.axes].sort((x, y) => n(y) - n(x))[0];
    if (a && n(this.axis) < n(a) / 3) this.setAxis(a.id);
  }
  private len() {
    return this.axis.stops.at(-1)!.km;
  }
  fit() {
    const l = this.len(),
      pad = l * 0.025;
    this.v.k0 = -pad;
    this.v.k1 = l + pad;
    this.dirty = true;
  }
  setOverlay(o: Overlay | null) {
    this.overlay = o;
    this.date = '';
    this.dirty = true;
  }
  /** Brings a station and moment into view, switching line when the current one does not pass there. */
  show(c: string, seconds?: number) {
    if (!this.axis.at.has(c)) {
      const a = this.axes.find((x) => x.at.has(c));
      if (a) this.setAxis(a.id);
    }
    const km = this.axis.stops[this.axis.at.get(c)!]?.km,
      half = (this.v.k1 - this.v.k0) / 2;
    if (km !== undefined && (km < this.v.k0 || km > this.v.k1)) {
      this.v.k0 = km - half;
      this.v.k1 = km + half;
    }
    if (seconds !== undefined) this.following = true;
    this.dirty = true;
  }
  /** Picks the line that covers most of a train's way. */
  axisFor(r: Run) {
    const share = (a: Axis) => r.train.calls.reduce((n, c) => n + Number(a.at.has(c.c)), 0);
    if (share(this.axis) >= 2) return;
    const best = [...this.axes].sort((a, b) => share(b) - share(a))[0];
    if (share(best) >= 2) this.setAxis(best.id);
  }
  private x(t: number) {
    return GUT + ((t - this.v.t0) / (this.v.t1 - this.v.t0)) * (this.w - GUT);
  }
  private y(k: number) {
    return HEAD + ((k - this.v.k0) / (this.v.k1 - this.v.k0)) * (this.hh - HEAD);
  }
  private tAt(x: number) {
    return this.v.t0 + ((x - GUT) / (this.w - GUT)) * (this.v.t1 - this.v.t0);
  }
  private kAt(y: number) {
    return this.v.k0 + ((y - HEAD) / (this.hh - HEAD)) * (this.v.k1 - this.v.k0);
  }
  private zoom(ft: number, fk: number, px: number, py: number) {
    const { v } = this,
      t = this.tAt(px),
      k = this.kAt(py),
      l = this.len();
    const st = Math.max(900, Math.min(90000, (v.t1 - v.t0) * ft)) / (v.t1 - v.t0),
      sk = Math.max(Math.min(4, l), Math.min(l * 1.05, (v.k1 - v.k0) * fk)) / (v.k1 - v.k0);
    v.t0 = t - (t - v.t0) * st;
    v.t1 = t + (v.t1 - t) * st;
    v.k0 = k - (k - v.k0) * sk;
    v.k1 = k + (v.k1 - k) * sk;
    this.clamp();
    this.dirty = true;
  }
  private clamp() {
    const { v } = this,
      l = this.len(),
      pad = l * 0.025,
      sk = v.k1 - v.k0,
      st = v.t1 - v.t0;
    v.k0 = sk >= l + pad * 2 ? (l - sk) / 2 : Math.max(-pad, Math.min(l + pad - sk, v.k0));
    v.k1 = v.k0 + sk;
    v.t0 = Math.max(-5400, Math.min(91800 - st, v.t0));
    v.t1 = v.t0 + st;
  }
  private cut(runs: Run[], add: number): Piece[] {
    const out: Piece[] = [],
      { at, stops } = this.axis;
    for (const run of runs) {
      const { calls } = run.train;
      for (let a = 0; a < calls.length - 1;) {
        let b = a;
        const s = at.get(calls[a].c);
        if (s !== undefined)
          while (b < calls.length - 1) {
            const x = at.get(calls[b].c)!,
              y = at.get(calls[b + 1].c);
            if (y === undefined || Math.abs(x - y) !== 1) break;
            b++;
          }
        if (b > a) {
          const n = b - a + 1,
            p = new Float64Array(n * 4),
            idx = new Int16Array(n);
          let k0 = Infinity,
            k1 = -Infinity;
          for (let j = 0; j < n; j++) {
            const c = calls[a + j],
              km = stops[at.get(c.c)!].km,
              arr = a + j === 0 ? c.dep : c.arr,
              dep = a + j === calls.length - 1 ? c.arr : c.dep;
            p.set([arr + add, km, dep + add, km], j * 4);
            idx[j] = a + j;
            if (km < k0) k0 = km;
            if (km > k1) k1 = km;
          }
          out.push({ run, add, p, i: idx, t0: p[0], t1: p[n * 4 - 2], k0, k1 });
        }
        a = Math.max(b, a + 1);
      }
    }
    return out;
  }
  private load(date: string) {
    this.date = date;
    this.pieces = [];
    this.ghosts = [];
    for (const [d, add] of [
      [shift(date, -1), -86400],
      [date, 0],
      [shift(date, 1), 86400],
    ] as const)
      this.pieces.push(...this.cut(this.app.data.day(d), add).filter((p) => p.t1 > -5400 && p.t0 < 91800));
    if (this.overlay) this.ghosts = this.cut(this.overlay.runs, 0);
    const rank = (p: Piece) => kindInfo.get(p.run.kind)!.rank;
    this.pieces.sort((a, b) => rank(a) - rank(b));
    this.dirty = true;
  }
  /** Called every animation frame while open. */
  frame(trains: Active[]) {
    const { app, v } = this,
      sec = app.clock.sec;
    const w = this.base.clientWidth,
      hh = this.base.clientHeight,
      dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !hh) return;
    if (w !== this.w || hh !== this.hh || dpr !== this.dpr) {
      this.w = w;
      this.hh = hh;
      this.dpr = dpr;
      for (const c of [this.base, this.top]) {
        c.width = w * dpr;
        c.height = hh * dpr;
      }
      this.dirty = true;
    }
    if (app.clock.date !== this.date) this.load(app.clock.date);
    if (this.following) {
      const span = v.t1 - v.t0,
        px = span / (w - GUT) / dpr,
        t0 = Math.round((sec - span * 0.35) / px) * px;
      if (Math.abs(t0 - v.t0) > px / 2) {
        v.t0 = t0;
        v.t1 = t0 + span;
        this.dirty = true;
      }
    }
    const key = `${app.selected}|${[...app.hidden].join()}|${[...this.highlight].join()}|${app.control.noticesOn() ? app.control.notices!.got : ''}|${pal.paper}`;
    if (this.dirty || key !== this.drawn) {
      this.dirty = false;
      this.drawn = key;
      this.paint();
    }
    this.followBtn.hidden = this.following;
    const ov = this.overlay ? `${shortDate(this.date)} 與 ${this.overlay.label} 疊圖` : shortDate(this.date);
    if (this.note.textContent !== ov) this.note.textContent = ov;
    this.paintNow(trains, sec);
  }
  private alpha(r: Run): number {
    const s = this.app.selected;
    if (this.overlay && r.date === this.date && !this.highlight.size && !s)
      return this.overlay.changed.has(r.train.no) ? 1 : 0.22;
    return (!s && !this.highlight.size) || r.key === s || this.highlight.has(r.key) ? 1 : 0.28;
  }
  private paint() {
    const g = this.base.getContext('2d')!,
      { w, hh, v, dpr, app } = this,
      perMin = ((w - GUT) / (v.t1 - v.t0)) * 60,
      perKm = (hh - HEAD) / (v.k1 - v.k0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = pal.sheet;
    g.fillRect(0, 0, w, hh);
    // time rules: hour, half hour, ten minutes and, when there is room, two minutes – as on printed diagram paper
    const step = perMin * 2 >= 7 ? 2 : perMin * 10 >= 9 ? 10 : perMin * 30 >= 9 ? 30 : 60;
    for (let m = Math.ceil(v.t0 / 60 / step) * step; m <= v.t1 / 60; m += step) {
      const x = Math.round(this.x(m * 60)) + 0.5;
      if (x < GUT) continue;
      g.strokeStyle = pal.rules[m % 60 === 0 ? 0 : m % 30 === 0 ? 1 : m % 10 === 0 ? 2 : 3];
      g.beginPath();
      g.moveTo(x, HEAD);
      g.lineTo(x, hh);
      g.stroke();
    }
    const { stops } = this.axis,
      shown: [Stop, number][] = [];
    for (const s of [...stops].sort((a, b) => b.w - a.w)) {
      const y = this.y(s.km);
      if (y > HEAD + 4 && y < hh - 3 && shown.every(([, q]) => Math.abs(q - y) >= 15)) shown.push([s, y]);
    }
    const named = new Set(shown.map(([s]) => s.c));
    for (const s of stops) {
      const y = Math.round(this.y(s.km)) + 0.5;
      if (y < HEAD || y > hh) continue;
      g.strokeStyle = pal.stops[named.has(s.c) ? 0 : 1];
      g.beginPath();
      g.moveTo(GUT, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.save();
    g.beginPath();
    g.rect(GUT, HEAD, w - GUT, hh - HEAD);
    g.clip();
    // a stretch a current notice closes or disrupts: shaded from when it began, open-ended to the right
    for (const st of app.control.incidents.stretches()) {
      const kms = st.stations.flatMap((c) => {
        const i = this.axis.at.get(c);
        return i === undefined ? [] : [this.axis.stops[i].km];
      });
      if (kms.length < 2 || this.date !== app.clock.date) continue;
      const y0 = this.y(Math.min(...kms)),
        y1 = this.y(Math.max(...kms)),
        x0 = Math.max(GUT, this.x((st.since - msOf(this.date, 0)) / 1000));
      g.globalAlpha = st.blocked ? 0.16 : 0.1;
      g.fillStyle = st.blocked ? pal.now : pal.est;
      g.fillRect(x0, Math.min(y0, y1), w - x0, Math.max(3, Math.abs(y1 - y0)));
      g.globalAlpha = 0.9;
      g.fillRect(x0, Math.min(y0, y1), 2, Math.max(3, Math.abs(y1 - y0)));
      g.globalAlpha = 1;
    }
    const visible = (p: Piece) => p.t1 >= v.t0 && p.t0 <= v.t1 && p.k1 >= v.k0 && p.k0 <= v.k1,
      trace = (p: Piece, a = 0, b = p.p.length / 2) => {
        g.beginPath();
        for (let j = a * 2; j < b * 2; j += 2) {
          const x = this.x(p.p[j]),
            y = this.y(p.p[j + 1]);
          if (j > a * 2) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
      };
    g.lineJoin = 'round';
    for (const p of this.ghosts)
      if (visible(p) && !app.hidden.has(p.run.kind)) {
        const ch = this.overlay!.changed.has(p.run.train.no);
        if (!ch) continue;
        g.globalAlpha = 0.9;
        g.strokeStyle = pal.ghost;
        g.lineWidth = 1.4;
        g.setLineDash([5, 4]);
        trace(p);
        g.stroke();
      }
    const list = this.pieces.filter((p) => visible(p) && !app.hidden.has(p.run.kind)),
      on = (p: Piece) => p.run.key === app.selected || this.highlight.has(p.run.key),
      gap = perKm * 4;
    list.sort((a, b) => Number(on(a)) - Number(on(b)));
    const dots = perMin >= 3 && gap >= 8;
    for (const p of list) {
      const k = kindInfo.get(p.run.kind)!,
        strong = on(p),
        off = app.control.cancelled(p.run),
        cut = off ? 0 : app.control.cutAt(p.run),
        n = cut > 0 ? p.i.findIndex((i) => i >= cut) : -1,
        from = off ? 0 : app.control.fromAt(p.run),
        h0 = from > 0 ? p.i.findIndex((i) => i >= from) : 0,
        h = h0 < 0 ? p.i.length : h0; // h: where it begins, when the start of the run is cancelled; n: where in this piece the cancelled part starts
      g.globalAlpha = this.alpha(p.run) * (off ? 0.75 : 1);
      g.setLineDash(off ? [2, 5] : (DASH[p.run.kind] ?? []));
      if (strong) {
        g.strokeStyle = pal.sheet;
        g.lineWidth = 7;
        trace(p);
        g.stroke();
      }
      // a train a notice stops keeps its timetabled line, drawn as a thin grey dotted trace
      g.strokeStyle = off ? pal.off : k.color;
      g.lineWidth = strong ? 3.2 : off ? 1.2 : k.rank >= 5 ? 1.9 : 1.3;
      trace(p, h * 2, n < 0 ? undefined : n * 2);
      g.stroke();
      if (h) {
        g.setLineDash([2, 5]);
        g.strokeStyle = pal.off;
        g.lineWidth = strong ? 2 : 1.2;
        trace(p, 0, Math.min(p.p.length / 2, h * 2 + 1));
        g.stroke();
      }
      if (n >= 0) {
        g.setLineDash([2, 5]);
        g.strokeStyle = pal.off;
        g.lineWidth = strong ? 2 : 1.2;
        trace(p, Math.max(0, n * 2 - 1));
        g.stroke();
      }
      g.setLineDash([]);
      if (dots)
        for (let j = 0; j < p.i.length; j++) {
          // official times get a solid dot, estimated operational stops an open one
          const c = p.run.train.calls[p.i[j]];
          if (c.pass && !c.hold) continue;
          const y = this.y(p.p[j * 4 + 1]);
          if (y < HEAD || y > hh) continue;
          for (const t of p.p[j * 4] === p.p[j * 4 + 2] ? [p.p[j * 4]] : [p.p[j * 4], p.p[j * 4 + 2]]) {
            const x = this.x(t);
            if (x < GUT - 4 || x > w + 4) continue;
            g.beginPath();
            g.arc(x, y, strong ? 3.6 : 2.3, 0, 7);
            if (c.hold) {
              g.fillStyle = pal.sheet;
              g.fill();
              g.lineWidth = 1.3;
              g.strokeStyle = '#a06c00';
              g.stroke();
            } else {
              g.fillStyle = (n >= 0 && j >= n) || j < h ? pal.off : k.color;
              g.fill();
            }
          }
        }
    }
    g.globalAlpha = 1;
    g.setLineDash([]);
    const taken: [number, number, number][] = [];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const p of [...list].reverse()) {
      const strong = on(p),
        size = strong ? 15 : 12.5,
        len = p.run.train.no.length * size * 0.48 + 8;
      if (!strong && this.alpha(p.run) < 1) continue;
      g.font = `600 ${size}px ${NUM}`;
      let placed = 0,
        last = -Infinity;
      // walk along the line and put the number on stretches long enough for it, again every 700 px or so
      for (let j = 2, run = 0; j < p.p.length - 2 && placed < 4; j += 4) {
        const x0 = this.x(p.p[j]),
          y0 = this.y(p.p[j + 1]);
        let e = j + 2,
          x1 = this.x(p.p[e]),
          y1 = this.y(p.p[e + 1]);
        while (e + 4 < p.p.length && Math.hypot(x1 - x0, y1 - y0) < len + 12 && p.p[e + 2] - p.p[e] < 90) {
          e += 4;
          x1 = this.x(p.p[e]);
          y1 = this.y(p.p[e + 1]);
        }
        run += Math.hypot(this.x(p.p[j + 2]) - x0, this.y(p.p[j + 3]) - y0);
        const mx = (x0 + x1) / 2,
          my = (y0 + y1) / 2,
          dist = Math.hypot(x1 - x0, y1 - y0);
        if (dist < len + 4 || run - last < 700 || mx < GUT + 20 || mx > w - 16 || my < HEAD + 10 || my > hh - 8)
          continue;
        let a = Math.atan2(y1 - y0, x1 - x0);
        if (a > Math.PI / 2) a -= Math.PI;
        if (a < -Math.PI / 2) a += Math.PI;
        const n = p.run.train.no.length > 3 ? 3 : 2,
          pts = Array.from({ length: n }, (_, i): [number, number, number] => {
            const o = (i / (n - 1) - 0.5) * (len - 12);
            return [mx + Math.cos(a) * o + Math.sin(a) * 8, my + Math.sin(a) * o - Math.cos(a) * 8, size * 0.62];
          });
        if (!strong && pts.some(([x, y, r]) => taken.some(([X, Y, R]) => Math.hypot(x - X, y - Y) < r + R))) continue;
        taken.push(...pts);
        placed++;
        last = run;
        g.save();
        g.translate(mx, my);
        g.rotate(a);
        g.lineWidth = 3.5;
        g.strokeStyle = pal.sheet;
        g.strokeText(p.run.train.no, 0, -8);
        g.fillStyle = pal.ink;
        g.fillText(p.run.train.no, 0, -8);
        g.restore();
      }
    }
    g.restore();
    g.fillStyle = pal.sheet;
    g.fillRect(0, 0, GUT, hh);
    g.fillRect(0, 0, w, HEAD);
    g.fillStyle = pal.ink;
    g.fillRect(GUT, HEAD - 1, w - GUT, 1);
    g.fillRect(GUT - 1, HEAD - 1, 1, hh);
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const [s, y] of shown) {
      g.font = `500 ${s.n.length > 3 ? 11 : 12.5}px ${TEXT}`;
      g.fillStyle = pal.ink2;
      g.fillText(s.n, GUT - 7, y);
    }
    g.textAlign = 'center';
    g.fillStyle = pal.muted;
    g.font = `600 14px ${NUM}`;
    const every = perMin * 10 >= 44 ? 10 : perMin * 30 >= 44 ? 30 : perMin * 60 >= 24 ? 60 : 180;
    for (let m = Math.ceil(v.t0 / 60 / every) * every; m <= v.t1 / 60; m += every) {
      const x = this.x(m * 60);
      if (x < GUT + 10 || x > w - 10) continue;
      const z = ((m % 1440) + 1440) % 1440;
      g.fillText(every === 60 || every === 180 ? String(z / 60) : hms(z * 60), x, HEAD / 2);
    }
  }
  private paintNow(trains: Active[], sec: number) {
    const g = this.top.getContext('2d')!,
      { w, hh, dpr } = this,
      x = this.x(sec),
      { at, stops } = this.axis;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    if (x < GUT || x > w) return;
    g.fillStyle = pal.now;
    g.fillRect(x - 1, HEAD - 6, 2, hh);
    g.beginPath();
    g.moveTo(x - 6, 2);
    g.lineTo(x + 6, 2);
    g.lineTo(x + 6, HEAD - 10);
    g.lineTo(x, HEAD - 2);
    g.lineTo(x - 6, HEAD - 10);
    g.fill();
    for (const a of trains) {
      if (this.app.hidden.has(a.run.kind)) continue;
      const { calls } = a.run.train,
        i = a.where.kind === 'stop' ? a.where.at : a.where.from,
        p = at.get(calls[i].c);
      if (p === undefined) continue;
      let km = stops[p].km;
      if (a.where.kind === 'run') {
        const q = at.get(calls[i + 1].c);
        if (q === undefined || Math.abs(q - p) !== 1) continue;
        km += (stops[q].km - km) * a.where.frac;
      }
      const y = this.y(km),
        big = a.run.key === this.app.selected;
      if (y < HEAD || y > hh) continue;
      g.globalAlpha = this.alpha(a.run);
      g.beginPath();
      g.arc(x, y, big ? 6.5 : 4.5, 0, 7);
      g.fillStyle = kindInfo.get(a.run.kind)!.color;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = pal.sheet;
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  private hit(px: number, py: number, reach: number): { p: Piece; i: number; t: number } | null {
    let best: { p: Piece; i: number; t: number } | null = null,
      bd = reach;
    const t = this.tAt(px),
      slack = (reach / (this.w - GUT)) * (this.v.t1 - this.v.t0);
    for (const p of this.pieces) {
      if (p.t0 - slack > t || p.t1 + slack < t || this.app.hidden.has(p.run.kind)) continue;
      for (let j = 0; j < p.p.length - 2; j += 2) {
        if (p.p[j + 2] < t - slack || p.p[j] > t + slack) continue;
        const ax = this.x(p.p[j]),
          ay = this.y(p.p[j + 1]),
          dx = this.x(p.p[j + 2]) - ax,
          dy = this.y(p.p[j + 3]) - ay,
          l = dx * dx + dy * dy,
          f = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0,
          d = Math.hypot(px - ax - dx * f, py - ay - dy * f);
        if (d < bd) {
          bd = d;
          best = { p, i: p.i[Math.floor(j / 4)], t };
        }
      }
    }
    return best;
  }
  private pointer() {
    const c = this.base,
      down = new Map<number, { x: number; y: number }>();
    let moved = 0,
      scrub = false;
    const at = (e: PointerEvent | WheelEvent) => {
      const b = c.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const seek = (x: number) =>
      this.app.clock.set(msOf(this.date, Math.max(0, Math.min(86399, this.tAt(Math.max(GUT, x))))));
    c.addEventListener('pointerdown', (e) => {
      const p = at(e);
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      if (!down.size) moved = 0;
      down.set(e.pointerId, p);
      scrub = p.y < HEAD && down.size === 1;
      if (scrub) {
        this.following = false;
        seek(p.x);
      }
    });
    c.addEventListener('pointermove', (e) => {
      const p = at(e),
        was = down.get(e.pointerId);
      if (!was) return this.hover(p.x, p.y);
      if (scrub) {
        seek(p.x);
        return;
      }
      const { v } = this;
      if (down.size === 1) {
        moved += Math.hypot(p.x - was.x, p.y - was.y);
        if (moved > 5) {
          const dt = ((was.x - p.x) / (this.w - GUT)) * (v.t1 - v.t0),
            dk = ((was.y - p.y) / (this.hh - HEAD)) * (v.k1 - v.k0);
          if (Math.abs(p.x - was.x) > 0) this.following = false;
          v.t0 += dt;
          v.t1 += dt;
          v.k0 += dk;
          v.k1 += dk;
          this.clamp();
          this.dirty = true;
          this.tip.hidden = true;
        }
      } else if (down.size === 2) {
        // two fingers: spread sideways for time, up and down for distance
        moved = 99;
        const o = [...down].find(([id]) => id !== e.pointerId)![1],
          f = (a: number, b: number) => (Math.abs(a) < 24 || Math.abs(b) < 24 ? 1 : Math.abs(a) / Math.abs(b));
        this.zoom(f(was.x - o.x, p.x - o.x), f(was.y - o.y, p.y - o.y), (p.x + o.x) / 2, (p.y + o.y) / 2);
      }
      down.set(e.pointerId, p);
    });
    const up = (e: PointerEvent) => {
      const p = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (p && !down.size && !scrub && moved <= 5 && e.type === 'pointerup')
        this.click(p.x, p.y, e.pointerType === 'mouse' ? 8 : 16);
      if (!down.size) scrub = false;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => {
      this.tip.hidden = true;
    });
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = at(e),
          f = Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.006);
        if (e.shiftKey) {
          const s = ((e.deltaY || e.deltaX) / this.w) * (this.v.t1 - this.v.t0);
          this.v.t0 += s;
          this.v.t1 += s;
          this.following = false;
          this.clamp();
          this.dirty = true;
        } else {
          if (Math.abs(p.x - this.x(this.app.clock.sec)) > 30) this.following = false;
          this.zoom(f, f, p.x, p.y);
        }
      },
      { passive: false },
    );
    c.addEventListener('keydown', (e) => {
      const { v } = this,
        s = (v.t1 - v.t0) * 0.1,
        k = (v.k1 - v.k0) * 0.1,
        m: Record<string, () => void> = {
          ArrowLeft: () => {
            v.t0 -= s;
            v.t1 -= s;
            this.following = false;
          },
          ArrowRight: () => {
            v.t0 += s;
            v.t1 += s;
            this.following = false;
          },
          ArrowUp: () => {
            v.k0 -= k;
            v.k1 -= k;
          },
          ArrowDown: () => {
            v.k0 += k;
            v.k1 += k;
          },
          '+': () => this.zoom(0.8, 0.8, this.w / 2, this.hh / 2),
          '-': () => this.zoom(1.25, 1.25, this.w / 2, this.hh / 2),
        };
      if (m[e.key]) {
        e.preventDefault();
        m[e.key]();
        this.clamp();
        this.dirty = true;
      }
    });
  }
  private hover(x: number, y: number) {
    const c = this.base;
    if (y < HEAD || x < GUT) {
      c.style.cursor = y < HEAD ? 'col-resize' : '';
      this.tip.hidden = true;
      return;
    }
    const hit = this.hit(x, y, 9);
    c.style.cursor = hit ? 'pointer' : 'grab';
    if (!hit) {
      this.tip.hidden = true;
      return;
    }
    const { run } = hit.p,
      call = run.train.calls[hit.i],
      next = run.train.calls[hit.i + 1],
      k = kindInfo.get(run.kind)!;
    const part = (q: typeof call, lead: string) =>
      `${lead}${this.app.name(q.c)} ${hms(q.arr, q.pass)}${q.pass ? ' 通過（推估）' : ''}`;
    this.tip.replaceChildren(
      h('i', { style: `background:var(--k-${run.kind})` }),
      h('b.no', {}, run.train.no),
      h('span', {}, `${this.app.data.typeName(run.train.cls)}，往${this.app.name(run.train.calls.at(-1)!.c)}`),
      h('span.tip-calls', {}, part(call, ''), next ? h('br') : null, next ? part(next, '') : null),
    );
    this.tip.hidden = false;
    const tw = this.tip.offsetWidth,
      th = this.tip.offsetHeight;
    this.tip.style.left = `${Math.max(4, Math.min(this.w - tw - 4, x + 14))}px`;
    this.tip.style.top = `${y + th + 20 > this.hh ? y - th - 12 : y + 14}px`;
  }
  private click(x: number, y: number, reach: number) {
    const { app } = this,
      hit = x > GUT && y > HEAD ? this.hit(x, y, reach) : null;
    this.highlight.clear();
    this.tip.hidden = true;
    if (!hit) {
      if (app.selected) {
        app.follow = false;
        app.selectRun(null);
      }
      this.dirty = true;
      return;
    }
    const { run, add } = hit.p,
      now = app.clock.sec - add,
      small = innerWidth <= 760,
      again = app.selected === run.key;
    if (now < run.train.start || now > run.train.end)
      app.clock.set(
        msOf(
          this.date,
          Math.max(run.train.calls[0].dep + add - 10, Math.min(run.train.calls.at(-1)!.arr + add - 5, hit.t)),
        ),
      ); // not running now: go to the moment that was clicked
    app.selectRun(run, { fly: true, panel: !small || again });
    if (small && !again) app.toast(`跟著 ${run.train.no} 次，再點一下看停靠時刻`);
  }
}
