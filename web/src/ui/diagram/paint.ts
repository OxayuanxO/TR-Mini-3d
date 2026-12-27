// Draws the working diagram: the ruled paper, the closed stretches, the lines of the trains with their numbers, and, on a layer of its own, the present moment.
import { pal } from '../../core/theme.ts';
import { msOf } from '../../core/clock.ts';
import { kindInfo, type Active, type Run } from '../../core/data.ts';
import { hms } from '../../../../shared/model/engine.ts';
import type { Diagram } from '../diagram.ts';
import type { Stop } from './axes.ts';
import { cut as lines, GUT, HEAD, type Piece, type View } from './view.ts';

const NUM = '"Barlow Semi Condensed","Arial Narrow","Noto Sans TC",sans-serif',
  TEXT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif',
  DASH: Partial<Record<string, number[]>> = { chukuang: [9, 3], other: [3, 3] };
/** A line that goes so many km at more than so many km a second is left out. */
const LEAP = { km: 2, speed: 200 / 3600 };
/** What every part of the picture needs. */
interface Paper {
  d: Diagram;
  g: CanvasRenderingContext2D;
  v: View;
  w: number;
  hh: number;
  /** Pixels per minute and per kilometre. */
  perMin: number;
  perKm: number;
}
const alpha = (d: Diagram, r: Run): number => {
  const s = d.app.selected;
  if (d.overlay && r.date === d.date && !d.highlight.size && !s) return d.overlay.changed.has(r.train.no) ? 1 : 0.22;
  return (!s && !d.highlight.size) || r.key === s || d.highlight.has(r.key) ? 1 : 0.28;
};
function hours({ g, v, hh, perMin }: Paper) {
  // time rules: hour, half hour, ten minutes and, when there is room, two minutes – as on printed diagram paper
  const step = perMin * 2 >= 7 ? 2 : perMin * 10 >= 9 ? 10 : perMin * 30 >= 9 ? 30 : 60;
  for (let m = Math.ceil(v.t0 / 60 / step) * step; m <= v.t1 / 60; m += step) {
    const x = Math.round(v.x(m * 60)) + 0.5;
    if (x < GUT) continue;
    g.strokeStyle = pal.rules[m % 60 === 0 ? 0 : m % 30 === 0 ? 1 : m % 10 === 0 ? 2 : 3];
    g.beginPath();
    g.moveTo(x, HEAD);
    g.lineTo(x, hh);
    g.stroke();
  }
}
/** The lines of the stations; the ones with room for a name are returned with their height. */
function stations({ d, g, v, w, hh }: Paper) {
  const { stops } = d.axis,
    shown: [Stop, number][] = [];
  for (const s of [...stops].sort((a, b) => b.w - a.w)) {
    const y = v.y(s.km);
    if (y > HEAD + 4 && y < hh - 3 && shown.every(([, q]) => Math.abs(q - y) >= 15)) shown.push([s, y]);
  }
  const named = new Set(shown.map(([s]) => s.c));
  for (const s of stops) {
    const y = Math.round(v.y(s.km)) + 0.5;
    if (y < HEAD || y > hh) continue;
    g.strokeStyle = pal.stops[named.has(s.c) ? 0 : 1];
    g.beginPath();
    g.moveTo(GUT, y);
    g.lineTo(w, y);
    g.stroke();
  }

  return shown;
}
function closed({ d, g, v, w }: Paper) {
  const { app } = d;
  // a stretch a current notice closes or disrupts: shaded from when it began, open-ended to the right
  for (const st of app.control.incidents.stretches()) {
    const kms = st.stations.flatMap((c) => {
      const i = d.axis.at.get(c);
      return i === undefined ? [] : [d.axis.stops[i].km];
    });
    if (kms.length < 2 || d.date !== app.clock.date) continue;
    const y0 = v.y(Math.min(...kms)),
      y1 = v.y(Math.max(...kms)),
      x0 = Math.max(GUT, v.x((st.since - msOf(d.date, 0)) / 1000));
    g.globalAlpha = st.blocked ? 0.16 : 0.1;
    g.fillStyle = st.blocked ? pal.now : pal.est;
    g.fillRect(x0, Math.min(y0, y1), w - x0, Math.max(3, Math.abs(y1 - y0)));
    g.globalAlpha = 0.9;
    g.fillRect(x0, Math.min(y0, y1), 2, Math.max(3, Math.abs(y1 - y0)));
    g.globalAlpha = 1;
  }
}
/** The lines of the trains, the chosen ones on top. */
function trains({ d, g, v, w, hh, perMin, perKm }: Paper) {
  const { app } = d;
  const visible = (p: Piece) => p.t1 >= v.t0 && p.t0 <= v.t1 && p.k1 >= v.k0 && p.k0 <= v.k1,
    trace = (p: Piece, a = 0, b = p.p.length / 2) => {
      g.beginPath();
      for (let j = a * 2; j < b * 2; j += 2) {
        const x = v.x(p.p[j]),
          y = v.y(p.p[j + 1]);
        // no train is that fast: what TRA told of the two places does not fit together
        const leap =
          j > a * 2 &&
          Math.abs(p.p[j + 1] - p.p[j - 1]) > LEAP.km &&
          Math.abs(p.p[j + 1] - p.p[j - 1]) > (p.p[j] - p.p[j - 2]) * LEAP.speed;
        if (j > a * 2 && !leap) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    };
  g.lineJoin = 'round';
  const planned = (p: Piece) => {
    g.globalAlpha = 0.9;
    g.strokeStyle = pal.ghost;
    g.lineWidth = 1.4;
    g.setLineDash([5, 4]);
    trace(p);
    g.stroke();
  };
  for (const p of d.ghosts)
    if (visible(p) && !app.hidden.has(p.run.kind)) {
      const ch = d.overlay!.changed.has(p.run.train.no);
      if (ch) planned(p);
    }
  const list = d.pieces.filter((p) => visible(p) && !app.hidden.has(p.run.kind)),
    on = (p: Piece) => p.run.key === app.selected || d.highlight.has(p.run.key),
    gap = perKm * 4;
  list.sort((a, b) => Number(on(a)) - Number(on(b)));
  const dots = perMin >= 3 && gap >= 8;
  // behind the chosen ones, where the timetable has them
  if (d.ran) for (const p of list) if (on(p)) for (const q of lines(d.axis, [p.run], p.add)) if (visible(q)) planned(q);
  for (const p of list) {
    const k = kindInfo.get(p.run.kind)!,
      strong = on(p),
      off = app.control.cancelled(p.run),
      cut = off ? 0 : app.control.cutAt(p.run),
      n = p.i.findIndex((i) => (cut > 0 && i >= cut) || (!app.clock.live && app.control.past.breaks(p.run, i))), // cancelled from there, or no record of it any more
      from = off ? 0 : app.control.fromAt(p.run),
      h0 = from > 0 ? p.i.findIndex((i) => i >= from) : 0,
      h = h0 < 0 ? p.i.length : h0; // h: where it begins, when the start of the run is cancelled; n: where in d piece the cancelled part starts
    g.globalAlpha = alpha(d, p.run) * (off ? 0.75 : 1);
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
        const y = v.y(p.p[j * 4 + 1]);
        if (y < HEAD || y > hh) continue;
        for (const t of p.p[j * 4] === p.p[j * 4 + 2] ? [p.p[j * 4]] : [p.p[j * 4], p.p[j * 4 + 2]]) {
          const x = v.x(t);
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
  return { list, on };
}
function numbers({ d, g, v, w, hh }: Paper, list: Piece[], on: (p: Piece) => boolean) {
  const taken: [number, number, number][] = [];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const p of [...list].reverse()) {
    const strong = on(p),
      size = strong ? 15 : 12.5,
      len = p.run.train.no.length * size * 0.48 + 8;
    if (!strong && alpha(d, p.run) < 1) continue;
    g.font = `600 ${size}px ${NUM}`;
    let placed = 0,
      last = -Infinity;
    // walk along the line and put the number on stretches long enough for it, again every 700 px or so
    for (let j = 2, run = 0; j < p.p.length - 2 && placed < 4; j += 4) {
      const x0 = v.x(p.p[j]),
        y0 = v.y(p.p[j + 1]);
      let e = j + 2,
        x1 = v.x(p.p[e]),
        y1 = v.y(p.p[e + 1]);
      while (e + 4 < p.p.length && Math.hypot(x1 - x0, y1 - y0) < len + 12 && p.p[e + 2] - p.p[e] < 90) {
        e += 4;
        x1 = v.x(p.p[e]);
        y1 = v.y(p.p[e + 1]);
      }
      run += Math.hypot(v.x(p.p[j + 2]) - x0, v.y(p.p[j + 3]) - y0);
      const mx = (x0 + x1) / 2,
        my = (y0 + y1) / 2,
        dist = Math.hypot(x1 - x0, y1 - y0);
      if (dist < len + 4 || run - last < 700 || mx < GUT + 20 || mx > w - 16 || my < HEAD + 10 || my > hh - 8) continue;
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
}
/** Names on the left and hours on top, over everything that reaches there. */
function edges({ g, v, w, hh, perMin }: Paper, shown: [Stop, number][]) {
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
    const x = v.x(m * 60);
    if (x < GUT + 10 || x > w - 10) continue;
    const z = ((m % 1440) + 1440) % 1440;
    g.fillText(every === 60 || every === 180 ? String(z / 60) : hms(z * 60), x, HEAD / 2);
  }
}
export function paint(d: Diagram) {
  const g = d.base.getContext('2d')!,
    { view: v, dpr } = d,
    { w, hh } = v,
    paper: Paper = { d, g, v, w, hh, perMin: ((w - GUT) / (v.t1 - v.t0)) * 60, perKm: (hh - HEAD) / (v.k1 - v.k0) };
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = pal.sheet;
  g.fillRect(0, 0, w, hh);
  hours(paper);
  const shown = stations(paper);
  g.save();
  g.beginPath();
  g.rect(GUT, HEAD, w - GUT, hh - HEAD);
  g.clip();

  closed(paper);
  const { list, on } = trains(paper);
  numbers(paper, list, on);
  g.restore();
  edges(paper, shown);
}
/** The present moment, and every train that runs now, where it is. */
export function paintNow(d: Diagram, running: Active[], sec: number) {
  const g = d.top.getContext('2d')!,
    { view: v, dpr } = d,
    { w, hh } = v,
    x = v.x(sec),
    { at, stops } = d.axis;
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
  for (const a of running) {
    if (d.app.hidden.has(a.run.kind)) continue;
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
    const y = v.y(km),
      big = a.run.key === d.app.selected;
    if (y < HEAD || y > hh) continue;
    g.globalAlpha = alpha(d, a.run);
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
