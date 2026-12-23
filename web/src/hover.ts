// With a mouse: a few words about the train under the pointer, without opening anything.
import { h } from './dom.ts';
import type { App } from './app.ts';
import type { Active } from './data.ts';
import { iconSvg } from './macro.ts';
import { briefOf } from './doing.ts';
import type { Crossing } from '../../shared/crossing.ts';

export class HoverTip {
  el = h('div.tip.map-tip', { hidden: true });
  private app: App; private under: (x: number, y: number, finger: boolean) => { train?: Active }; private x = 0; private y = 0; private on = ''; private said = ''; private mouse = false;
  constructor(app: App, under: HoverTip['under']) {
    this.app = app; this.under = under; // a tap also sends mouse events: only a real mouse gets the tip
    for (const t of ['pointermove', 'pointerdown'] as const) app.map.getContainer().addEventListener(t, (e) => { this.mouse = e.pointerType === 'mouse'; }, { capture: true, passive: true });
  }
  move(x: number, y: number, a: Active | undefined, dragging: boolean) {
    this.x = x; this.y = y; if (!a || dragging || !this.mouse) return this.hide();
    this.on = a.run.key; this.show(a);
  }
  /** A few words about a level crossing: under the pointer, or for a moment after a tap. */
  gate(x: number, y: number, c: Crossing, tap = false) {
    if (!tap && !this.mouse) return; this.x = x; this.y = y; this.on = ''; const m = this.app.micro, by = m?.passing(c) ?? [], post = c.km !== undefined ? `${c.line ?? ''} K${Math.floor(c.km / 1000)}+${String(c.km % 1000).padStart(3, '0')}` : c.line ?? '', key = `gate${c.p.join()}${by.join()}`;
    if (key !== this.said) { this.said = key; this.el.replaceChildren(h('p', {}, h('b', {}, c.n ? `${c.n}平交道` : '平交道'), c.no ? `　編號 ${c.no}` : ''), h('p', {}, [post, c.type?.replace(/平交道$/, '') ?? '不在臺鐵清單', `路寬約 ${c.w.toFixed(c.w < 10 ? 1 : 0)} 公尺`].filter(Boolean).join('，')), h('p', {}, by.length ? `${by.join('、')} 次通過，遮斷桿放下` : '目前開放通行')); }
    this.put(); clearTimeout(this.wait); if (tap) this.wait = setTimeout(() => this.hide(), 6000) as unknown as number;
  }
  private wait = 0;
  hide() { clearTimeout(this.wait); this.on = ''; this.said = ''; this.el.hidden = true; }
  /** Trains move on under a pointer that rests. */
  tick() { if (!this.on) return; const a = this.under(this.x, this.y, false).train; if (a) { this.on = a.run.key; this.show(a); } else this.hide(); }
  private show(a: Active) {
    const { run } = a, text = briefOf(this.app, run), key = run.key + text;
    if (key !== this.said) { this.said = key; this.el.replaceChildren(h('p', {}, iconSvg(run.kind, 14), h('b.no', {}, run.train.no), `往${this.app.name(run.train.calls.at(-1)!.c)}`), h('p', {}, text)); }
    this.put();
  }
  private put() {
    this.el.hidden = false; const w = this.el.offsetWidth, t = this.el.offsetHeight;
    this.el.style.left = `${Math.max(6, this.x + 16 + w > innerWidth - 6 ? this.x - 16 - w : this.x + 16)}px`; this.el.style.top = `${this.y + 18 + t > this.app.map.getContainer().clientHeight ? this.y - 12 - t : this.y + 18}px`;
  }
}
