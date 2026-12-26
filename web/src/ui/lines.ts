// Finding a station by its line, for whoever does not want to type.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';

let line = '';
/** `other`: a station already chosen; its line is offered first. */
export function linePicker(app: App, take: (c: string) => void, other = ''): HTMLElement {
  const all = app.data.net.data.lines,
    box = h('div'),
    fill = () => {
      const now =
          all.find((l) => l.name === line) ?? all.find((l) => other && l.stops.some(([c]) => c === other)) ?? all[0],
        sel = h(
          'select',
          {
            'aria-label': '路線',
            onchange: () => {
              line = sel.value;
              fill();
              box.querySelector('select')!.focus();
            },
          },
          ...all.map((l) => h('option', { value: l.name, selected: l === now }, l.name)),
        );
      box.replaceChildren(
        h('h3', {}, '從路線挑'),
        sel,
        h(
          'div.chips',
          {},
          ...now.stops
            .map(([c]) => c)
            .filter((c) => !app.data.net.stations.get(c)?.signal)
            .map((c) =>
              h(
                'button.chip',
                { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => take(c) },
                app.name(c),
              ),
            ),
        ),
      );
    };
  fill();
  return box;
}
