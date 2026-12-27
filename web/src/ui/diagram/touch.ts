// Mouse, fingers and keys on the working diagram: move, zoom, set the clock along the hours, ask about a line, pick a train.
import { h } from '../../core/dom.ts';
import { isPhone } from '../../core/frame.ts';
import { msOf } from '../../core/clock.ts';
import { kindInfo } from '../../core/data.ts';
import { hms } from '../../../../shared/model/engine.ts';
import type { Diagram } from '../diagram.ts';
import { GUT, HEAD, type Piece } from './view.ts';

interface Hit {
  p: Piece;
  i: number;
  t: number;
}
/** The line nearest to this point, within `reach` pixels. */
function lineAt(d: Diagram, px: number, py: number, reach: number): Hit | null {
  let best: Hit | null = null,
    bd = reach;
  const t = d.view.tAt(px),
    slack = (reach / (d.view.w - GUT)) * (d.view.t1 - d.view.t0);
  for (const p of d.pieces) {
    if (p.t0 - slack > t || p.t1 + slack < t || d.app.hidden.has(p.run.kind)) continue;
    for (let j = 0; j < p.p.length - 2; j += 2) {
      if (p.p[j + 2] < t - slack || p.p[j] > t + slack) continue;
      const ax = d.view.x(p.p[j]),
        ay = d.view.y(p.p[j + 1]),
        dx = d.view.x(p.p[j + 2]) - ax,
        dy = d.view.y(p.p[j + 3]) - ay,
        l = dx * dx + dy * dy,
        f = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0,
        far = Math.hypot(px - ax - dx * f, py - ay - dy * f);
      if (far < bd) {
        bd = far;
        best = { p, i: p.i[Math.floor(j / 4)], t };
      }
    }
  }
  return best;
}
function hover(d: Diagram, x: number, y: number) {
  const c = d.base;
  if (y < HEAD || x < GUT) {
    c.style.cursor = y < HEAD ? 'col-resize' : '';
    d.tip.hidden = true;
    return;
  }
  const hit = lineAt(d, x, y, 9);
  c.style.cursor = hit ? 'pointer' : 'grab';
  if (!hit) {
    d.tip.hidden = true;
    return;
  }
  const { run } = hit.p,
    call = run.train.calls[hit.i],
    next = run.train.calls[hit.i + 1],
    k = kindInfo.get(run.kind)!;
  const { p } = hit;
  const part = (q: typeof call, lead: string) => {
    const i = run.train.calls.indexOf(q),
      j = p.i.indexOf(i),
      plan = i ? q.arr : q.dep,
      at = j < 0 ? plan : p.p[j * 4] - p.add,
      late = Math.abs(at - plan) >= 60;
    return `${lead}${d.app.name(q.c)} ${hms(late ? at : q.arr, q.pass)}${q.pass ? ' 通過（推估）' : ''}${late ? `，原訂 ${hms(plan, q.pass)}` : ''}`;
  };
  d.tip.replaceChildren(
    h('i', { style: `background:var(--k-${run.kind})` }),
    h('b.no', {}, run.train.no),
    h('span', {}, `${d.app.data.typeName(run.train.cls)}，往${d.app.name(run.train.calls.at(-1)!.c)}`),
    h('span.tip-calls', {}, part(call, ''), next ? h('br') : null, next ? part(next, '') : null),
  );
  d.tip.hidden = false;
  const tw = d.tip.offsetWidth,
    th = d.tip.offsetHeight;
  d.tip.style.left = `${Math.max(4, Math.min(d.view.w - tw - 4, x + 14))}px`;
  d.tip.style.top = `${y + th + 20 > d.view.hh ? y - th - 12 : y + 14}px`;
}
function click(d: Diagram, x: number, y: number, reach: number) {
  const { app } = d,
    hit = x > GUT && y > HEAD ? lineAt(d, x, y, reach) : null;
  d.highlight.clear();
  d.tip.hidden = true;
  if (!hit) {
    if (app.selected) {
      app.follow = false;
      app.selectRun(null);
    }
    d.dirty = true;
    return;
  }
  const { run, t0, t1 } = hit.p,
    small = isPhone(),
    again = app.selected === run.key;
  if (!app.active().some((x) => x.run.key === run.key))
    app.clock.set(msOf(d.date, Math.max(t0 - 10, Math.min(t1 - 5, hit.t)))); // not running now: go to the moment that was clicked
  app.selectRun(run, { fly: true, panel: !small || again });
  if (small && !again) app.toast(`跟著 ${run.train.no} 次，再點一下看停靠時刻`);
}
export function touch(d: Diagram) {
  const zoom = (t: number, k: number, x: number, y: number) => {
    d.view.zoom(t, k, x, y);
    d.dirty = true;
  };
  const c = d.base,
    down = new Map<number, { x: number; y: number }>();
  let moved = 0,
    scrub = false;
  const at = (e: PointerEvent | WheelEvent) => {
    const b = c.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const seek = (x: number) => d.app.clock.set(msOf(d.date, Math.max(0, Math.min(86399, d.view.tAt(Math.max(GUT, x))))));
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
      d.following = false;
      seek(p.x);
    }
  });
  c.addEventListener('pointermove', (e) => {
    const p = at(e),
      was = down.get(e.pointerId);
    if (!was) return hover(d, p.x, p.y);
    if (scrub) {
      seek(p.x);
      return;
    }
    const v = d.view;
    if (down.size === 1) {
      moved += Math.hypot(p.x - was.x, p.y - was.y);
      if (moved > 5) {
        const dt = ((was.x - p.x) / (d.view.w - GUT)) * (v.t1 - v.t0),
          dk = ((was.y - p.y) / (d.view.hh - HEAD)) * (v.k1 - v.k0);
        if (Math.abs(p.x - was.x) > 0) d.following = false;
        v.t0 += dt;
        v.t1 += dt;
        v.k0 += dk;
        v.k1 += dk;
        d.view.clamp();
        d.dirty = true;
        d.tip.hidden = true;
      }
    } else if (down.size === 2) {
      // two fingers: spread sideways for time, up and down for distance
      moved = 99;
      const o = [...down].find(([id]) => id !== e.pointerId)![1],
        f = (a: number, b: number) => (Math.abs(a) < 24 || Math.abs(b) < 24 ? 1 : Math.abs(a) / Math.abs(b));
      zoom(f(was.x - o.x, p.x - o.x), f(was.y - o.y, p.y - o.y), (p.x + o.x) / 2, (p.y + o.y) / 2);
    }
    down.set(e.pointerId, p);
  });
  const up = (e: PointerEvent) => {
    const p = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (p && !down.size && !scrub && moved <= 5 && e.type === 'pointerup')
      click(d, p.x, p.y, e.pointerType === 'mouse' ? 8 : 16);
    if (!down.size) scrub = false;
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', up);
  c.addEventListener('pointerleave', () => {
    d.tip.hidden = true;
  });
  c.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = at(e),
        f = Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.006);
      if (e.shiftKey) {
        const s = ((e.deltaY || e.deltaX) / d.view.w) * (d.view.t1 - d.view.t0);
        d.view.t0 += s;
        d.view.t1 += s;
        d.following = false;
        d.view.clamp();
        d.dirty = true;
      } else {
        if (Math.abs(p.x - d.view.x(d.app.clock.sec)) > 30) d.following = false;
        zoom(f, f, p.x, p.y);
      }
    },
    { passive: false },
  );
  c.addEventListener('keydown', (e) => {
    const v = d.view,
      s = (v.t1 - v.t0) * 0.1,
      k = (v.k1 - v.k0) * 0.1,
      m: Record<string, () => void> = {
        ArrowLeft: () => {
          v.t0 -= s;
          v.t1 -= s;
          d.following = false;
        },
        ArrowRight: () => {
          v.t0 += s;
          v.t1 += s;
          d.following = false;
        },
        ArrowUp: () => {
          v.k0 -= k;
          v.k1 -= k;
        },
        ArrowDown: () => {
          v.k0 += k;
          v.k1 += k;
        },
        '+': () => zoom(0.8, 0.8, d.view.w / 2, d.view.hh / 2),
        '-': () => zoom(1.25, 1.25, d.view.w / 2, d.view.hh / 2),
      };
    if (m[e.key]) {
      e.preventDefault();
      m[e.key]();
      d.view.clamp();
      d.dirty = true;
    }
  });
}
