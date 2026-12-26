// With a mouse: a few words about the train under the pointer, without opening anything.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Active } from '../core/data.ts';
import { iconSvg } from '../map/shapes.ts';
import { briefOf } from '../core/doing.ts';
import type { Crossing } from '../../../shared/crossing.ts';
import { platformOf } from '../../../shared/model/yard.ts';
import type { Edge } from '../scene/station/panel.ts';
import { postOf, stateLine, titleOf } from '../scene/crossing/panel.ts';

export class HoverTip {
  el = h('div.tip.map-tip', { hidden: true });
  private app: App;
  private under: (x: number, y: number, finger: boolean) => { train?: Active };
  private x = 0;
  private y = 0;
  private on = '';
  private said = '';
  private mouse = false;
  constructor(app: App, under: HoverTip['under']) {
    this.app = app;
    this.under = under; // a tap also sends mouse events: only a real mouse gets the tip
    for (const t of ['pointermove', 'pointerdown'] as const)
      app.map.getContainer().addEventListener(
        t,
        (e) => {
          this.mouse = e.pointerType === 'mouse';
        },
        { capture: true, passive: true },
      );
  }
  move(x: number, y: number, a: Active | undefined, dragging: boolean) {
    this.x = x;
    this.y = y;
    if (!a || dragging || !this.mouse) return this.hide();
    this.over = null;
    this.on = a.run.key;
    this.show(a);
  }
  /** A few words about the level crossing under the pointer. */
  gate(x: number, y: number, c: Crossing) {
    if (!this.mouse) return;
    this.x = x;
    this.y = y;
    this.on = '';
    this.over = c;
    const state = stateLine(this.app, c),
      key = `gate${c.p.join()}${state}`;
    if (key !== this.said) {
      this.said = key;
      this.el.replaceChildren(
        h('p', {}, h('b', {}, titleOf(c)), c.no ? `　編號 ${c.no}` : ''),
        h('p', {}, postOf(c)),
        h('p', {}, state),
      );
    }
    this.put();
  }
  /** Which platform lies under the pointer, and what leaves it next. */
  platform(x: number, y: number, e: Edge) {
    if (!this.mouse || !this.app.due) return;
    this.x = x;
    this.y = y;
    this.on = '';
    this.over = null;
    const b = this.app.due.at(e.code, e.track),
      r = b.rows[0],
      ref = this.app.data.yards[e.code]?.t[e.track],
      key = `plat${e.code}${e.track}${r?.no}${r?.time}`;
    if (key !== this.said) {
      this.said = key;
      this.el.replaceChildren(
        h('p', {}, h('b', {}, `${this.app.name(e.code)}站${platformOf(ref) ? `${b.ref} 月台` : '月台'}`)),
        h('p', {}, r ? `下一班 ${r.time}，${r.no} 次${r.end ? '，本站終點' : `往${r.to}`}` : '接下來沒有列車'),
        h('p', {}, '點一下看月台顯示器'),
      );
    }
    this.put();
  }
  private over: Crossing | null = null;
  hide() {
    this.on = '';
    this.over = null;
    this.said = '';
    this.el.hidden = true;
  }
  /** Trains move on under a pointer that rests. */
  tick() {
    if (this.over) return this.gate(this.x, this.y, this.over);
    if (!this.on) return;
    const a = this.under(this.x, this.y, false).train;
    if (a) {
      this.on = a.run.key;
      this.show(a);
    } else this.hide();
  }
  private show(a: Active) {
    const { run } = a,
      text = briefOf(this.app, run),
      key = run.key + text;
    if (key !== this.said) {
      this.said = key;
      this.el.replaceChildren(
        h('p', {}, iconSvg(run.kind, 14), h('b.no', {}, run.train.no), `往${this.app.name(run.train.calls.at(-1)!.c)}`),
        h('p', {}, text),
      );
    }
    this.put();
  }
  private put() {
    this.el.hidden = false;
    const w = this.el.offsetWidth,
      t = this.el.offsetHeight;
    this.el.style.left = `${Math.max(6, this.x + 16 + w > innerWidth - 6 ? this.x - 16 - w : this.x + 16)}px`;
    this.el.style.top = `${this.y + 18 + t > this.app.map.getContainer().clientHeight ? this.y - 12 - t : this.y + 18}px`;
  }
}
