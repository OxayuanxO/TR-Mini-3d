// The one place where pages open: a column on a wide screen, a sheet on a phone. It remembers what a train or a station was opened from.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import type { Crossing } from '../../../shared/crossing.ts';
import type { Edge } from '../scene/station/panel.ts';
import { titleOf } from '../scene/crossing/panel.ts';
import { comparePanel } from './compare.ts';
import { headKey } from './parts.ts';
import { makeSheet } from './sheet.ts';
import { specialPanel } from './special.ts';
import { spotPanel } from './spot.ts';
import { pin } from './spots.ts';
import { stationsPanel } from './stations.ts';
import { tripPanel } from './trip.ts';

interface Step {
  id: string;
  text: string;
  go: () => void;
}
export class Pages {
  readonly el = h('aside.panel', { hidden: true });
  readonly sheet = makeSheet(this.el);
  id = '';
  /** What the page now open speaks of, so that the next one can lead back to it. */
  run: Run | null = null;
  crossing: Crossing | null = null;
  edge: Edge | null = null;
  private trail: Step[] = [];
  private tick?: () => void;
  private onclose?: () => void;
  private app: App;
  constructor(app: App) {
    this.app = app;
  }
  get shown() {
    return !this.el.hidden;
  }
  private from(id: string): Step | null {
    const { app, run, crossing: c, edge: e } = this,
      [kind, code] = id.split(':'),
      to = (text: string, go: () => void) => ({ id, text, go });
    if (kind === 'crossing' && c) return to(titleOf(c), () => app.selectCrossing(c));
    if (kind === 'platform' && e) return to(`${app.name(e.code)}站月台`, () => app.selectPlatform(e));
    if (kind === 'station') return to(`${app.name(code)}站`, () => app.selectStation(code));
    if (kind === 'train' && run) return to(`${run.train.no} 次`, () => app.selectRun(run));
    if (kind === 'trip') return to('查詢結果', () => tripPanel(app));
    if (kind === 'stations') return to('車站', () => stationsPanel(app));
    if (kind === 'spot') return to('拍車助手', () => spotPanel(app));
    if (kind === 'special') return to('特殊車', () => specialPanel(app, app.diagram));
    if (kind === 'compare') return to('改點比較', () => comparePanel(app, app.diagram));
    return null;
  }
  open: App['open'] = (title, body, opts = {}) => {
    const { app } = this,
      id = opts.id ?? '',
      same = this.id !== '' && this.id === id,
      inner = /^(train|station):/.test(id);
    // a train or station opened from a search keeps a way back to it, and its route on the map
    const from = !inner || same || !this.id ? null : this.from(this.id),
      { trail } = this;
    this.trail = !inner ? [] : trail.at(-1)?.id === id ? trail.slice(0, -1) : from ? [...trail.slice(-9), from] : trail;
    const back = this.trail.at(-1);
    app.pick = app.spot = null;
    if (!inner && id !== 'spot') pin(app, null);
    if (!inner && id !== 'trip') app.route(null);
    if (!same) {
      const f = this.onclose;
      this.onclose = undefined;
      if (f && !id.startsWith('train:')) f();
    }
    this.id = id;
    this.tick = opts.tick;
    this.onclose = opts.onclose;
    this.el.replaceChildren(
      h(
        'header',
        {},
        back ? h('button.back', { type: 'button', onclick: back.go }, `‹ ${back.text}`) : '',
        h('h2', {}, title),
        ...(opts.keys ?? []),
        headKey('button.close', 'close', '關閉', () => app.close()),
      ),
      h('div.body', {}, body),
    );
    this.sheet.fresh(!same);
    this.el.hidden = false;
    document.body.classList.add('has-panel');
  };
  close() {
    const f = this.onclose,
      { app } = this;
    this.onclose = this.tick = undefined;
    this.id = '';
    this.trail = [];
    app.pick = app.spot = null;
    pin(app, null);
    app.route(null);
    this.el.hidden = true;
    document.body.classList.remove('has-panel');
    f?.();
  }
  /** One page back, or shut where there is none. */
  back() {
    const b = this.trail.at(-1);
    if (b) b.go();
    else this.app.close();
  }
  update() {
    this.tick?.();
  }
}
