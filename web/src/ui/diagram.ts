// The working diagram (運行圖): time runs to the right, distance runs down. It shares the clock and the selection with the map.
import { pal } from '../core/theme.ts';
import { axesOf, type Axis, type Stop } from './diagram/axes.ts';
import { paint, paintNow } from './diagram/paint.ts';
import { touch } from './diagram/touch.ts';
import { cut, GUT, HEAD, View, type Piece } from './diagram/view.ts';
import { h } from '../core/dom.ts';
import { isPhone } from '../core/frame.ts';
import { headKey } from './parts.ts';
import type { App } from '../core/app.ts';
import { kindInfo, type Active, type Run } from '../core/data.ts';
import { dateOf, msOf, shift, shortDate } from '../core/clock.ts';
import { nowMs } from '../core/now.ts';
import { hms } from '../../../shared/model/engine.ts';

/** A second timetable drawn on top, for comparing. */
export interface Overlay {
  label: string;
  runs: Run[];
  /** Trains that differ; the rest fade. */ changed: Set<string>;
}

export class Diagram {
  el: HTMLElement;
  axes: Axis[];
  open = false;
  highlight = new Set<string>();
  overlay: Overlay | null = null;
  view = new View();
  private line!: Axis;
  app: App;
  base = h('canvas.lines', { tabIndex: 0, role: 'img', 'aria-label': '運行圖，橫軸是時刻，縱軸是里程' });
  top = h('canvas.now-layer', { 'aria-hidden': 'true' });
  tip = h('p.tip', { hidden: true });
  private select: HTMLSelectElement;
  private followBtn: HTMLButtonElement;
  private big: HTMLButtonElement;
  private note = h('span.diagram-note');
  following = true;
  dpr = 1;
  date = '';
  pieces: Piece[] = [];
  ghosts: Piece[] = [];
  private drawn = '';
  /** Whether the lines are those of the trains as they ran, and by which state of the record. */ ran = false;
  private ranBy = '';
  dirty = true;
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
      'button.second.big-key',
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
      h('button.zoom', { type: 'button', title: label, 'aria-label': label, onclick: () => this.zoom(t, k) }, text);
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
        headKey('button.close', 'close', '關閉運行圖', () => this.toggle(false)),
      ),
      h('div.paper', {}, this.base, this.top, this.tip),
    );
    touch(this);
    new ResizeObserver(() => {
      this.dirty = true;
    }).observe(this.base);
  }
  get axis() {
    return this.line;
  }
  set axis(a: Axis) {
    this.line = a;
    this.view.long = a.stops.at(-1)!.km;
  }
  /** Closer or further, around the present moment while the diagram follows it. */
  private zoom(t: number, k: number) {
    const { view: v } = this;
    v.zoom(t, k, GUT + (v.w - GUT) * (this.following ? 0.35 : 0.5), HEAD + (v.hh - HEAD) / 2);
    this.dirty = true;
  }
  toggle(on = !this.open) {
    if (on === this.open) return;
    this.open = on;
    this.el.hidden = !on;
    document.body.classList.toggle('has-dock', on);
    // little map is left on a phone on its side: the origins of the map fold into their sign, as they do when the map is moved
    if (on && innerHeight <= 500)
      document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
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
  }
  setAxis(id: string, keep = false) {
    const a = this.axes.find((x) => x.id === id);
    if (!a || (keep && a === this.axis)) return;
    this.axis = a;
    this.select.value = id;
    this.date = '';
    this.fit();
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
    const l = this.view.long,
      span = Math.min(l * 1.05, Math.max(20, (innerHeight * 0.46 - 70) * 0.28)),
      s = [...this.axis.stops].sort((x, y) => dist(x) - dist(y))[0];
    this.view.k0 = s.km - span / 2;
    this.view.k1 = s.km + span / 2;
    this.view.clamp();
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
  fit() {
    const l = this.view.long,
      pad = l * 0.025;
    this.view.k0 = -pad;
    this.view.k1 = l + pad;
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
      half = (this.view.k1 - this.view.k0) / 2;
    if (km !== undefined && (km < this.view.k0 || km > this.view.k1)) {
      this.view.k0 = km - half;
      this.view.k1 = km + half;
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
  private load(date: string, by: string) {
    const { data } = this.app;
    this.date = date;
    this.ranBy = by;
    this.ran = !!by;
    this.pieces = [];
    this.ghosts = [];
    for (const [d, add] of [
      [shift(date, -1), -86400],
      [date, 0],
      [shift(date, 1), 86400],
    ] as const)
      this.pieces.push(
        ...cut(this.axis, data.day(d), add, by ? data.asRun(d) : null).filter((p) => p.t1 > -5400 && p.t0 < 91800),
      );
    if (this.overlay) this.ghosts = cut(this.axis, this.overlay.runs, 0);
    const rank = (p: Piece) => kindInfo.get(p.run.kind)!.rank;
    this.pieces.sort((a, b) => rank(a) - rank(b));
    this.dirty = true;
  }
  /** Called every animation frame while open. */
  frame(trains: Active[]) {
    const { app, view: v } = this,
      sec = app.clock.sec;
    const w = this.base.clientWidth,
      hh = this.base.clientHeight,
      dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !hh) return;
    if (w !== v.w || hh !== v.hh || dpr !== this.dpr) {
      v.w = w;
      v.hh = hh;
      this.dpr = dpr;
      for (const c of [this.base, this.top]) {
        c.width = w * dpr;
        c.height = hh * dpr;
      }
      this.dirty = true;
    }
    // two timetables laid over each other are compared as they were made; otherwise the lines are as the trains ran, as far as that is known
    const { date } = app.clock,
      by = this.overlay ? '' : (app.data.went?.(date)?.key ?? '');
    if (date !== this.date || by !== this.ranBy) this.load(date, by);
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
      paint(this);
    }
    this.followBtn.hidden = this.following;
    const ov = `${shortDate(this.date)}${this.overlay ? ` 與 ${this.overlay.label} 疊圖` : !this.ran ? '，依時刻表' : date === dateOf(nowMs()) ? '，已過的照回報，之後推估' : app.control.past.whole(date) ? '，依當天實際紀錄' : '，有紀錄的時段照實際'}`;
    if (this.note.textContent !== ov) this.note.textContent = ov;
    paintNow(this, trains, sec);
  }
}
