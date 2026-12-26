// Small things several pages share.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import type { Call } from '../../../shared/model/engine.ts';
import { icon, type Icon } from './icons.ts';
import { markOf, markTag } from './special.ts';

export const toggle = (label: string, on: boolean, f: (v: boolean) => void) =>
  h(
    'label.switch',
    {},
    h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }),
    label,
  );
/** 觀光, 專開 or 加班, where the train is one. */
export const special = (app: App, run: Run) => {
  const m = markOf(app, run);
  return m && markTag(m);
};
/** What other modules say of one stop of a train. `platform` comes first and is all a short list shows. */
export const callExtras: ((app: App, run: Run, call: Call, index: number) => Node | null)[] = [];
export const stationExtras: ((app: App, code: string) => Node | null)[] = [];
/** The mark of the platform alone. */
export const platformTag = (app: App, run: Run, i: number) => callExtras[0]?.(app, run, run.train.calls[i], i) ?? null;

/** A button that is only a sign, for the head of a page. */
export const headKey = (cls: 'button.close' | 'button.pin', name: Icon, label: string, f: () => void) => {
  const b = h(cls, { type: 'button', title: label, 'aria-label': label, onclick: f }, icon(name));
  b.classList.add('head-key');
  return b;
};
/** A row that leads somewhere: a sign, a name with a few words under it, and something at the end. */
export const goRow = (
  sign: Node,
  name: string | (Node | string)[],
  text: string,
  f: () => void,
  aside: Node | string = '',
) =>
  h(
    'button.go',
    { type: 'button', onclick: f },
    sign,
    h('span', {}, h('b', {}, ...(Array.isArray(name) ? name : [name])), text ? h('small', {}, text) : ''),
    aside ? h('span.aside', {}, aside) : '',
  );
/** A button with a small window beside it. It shuts at a tap elsewhere and with Esc. */
export function popup(
  key: HTMLButtonElement,
  box: HTMLElement,
  fill: () => void,
  cls: 'div.hold' | 'div.hold.look' = 'div.hold',
) {
  const show = (on: boolean) => {
    if (on) fill();
    box.hidden = !on;
    key.setAttribute('aria-expanded', String(on));
  };
  box.hidden = true;
  key.setAttribute('aria-expanded', 'false');
  key.addEventListener('click', () => show(!!box.hidden));
  const el = h(cls, {}, key, box);
  addEventListener('pointerdown', (e) => {
    if (!box.hidden && !el.contains(e.target as Node)) show(false);
  });
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || box.hidden) return;
      show(false);
      key.focus();
      e.stopImmediatePropagation();
    },
    true,
  );
  return { el, show };
}
/** The columns of a list of trains at a station. Their names are for screen readers: what stands there needs no explaining. */
export const boardHead = () => [
  h('colgroup', {}, h('col.col-t'), h('col'), h('col.col-x')),
  h('thead.sr', {}, h('tr', {}, ...['時刻', '開往', '月台'].map((t) => h('th', { scope: 'col' }, t)))),
];
