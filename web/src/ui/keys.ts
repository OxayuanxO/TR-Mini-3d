// The column of signs on the right: closer and further, north up, my place, late trains, kinds of train, through the ground, and how the page looks.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { KINDS, type Kind } from '../core/data.ts';
import { iconSvg } from '../map/shapes.ts';
import { icon } from './icons.ts';
import { star } from './special.ts';
import { popup } from './parts.ts';

const key = (
  cls: 'button.key.step-key' | 'button.key.step-key.north' | 'button.key.glass',
  name: Parameters<typeof icon>[0],
  label: string,
  f: () => void,
) => h(cls, { type: 'button', title: label, 'aria-label': label, onclick: f }, icon(name));

/** Closer, further, and back to north seen from above; the last only while the map is turned or tilted. */
export function stepKeys(app: App) {
  const { map } = app,
    hand = { originalEvent: new Event('click') },
    north = key('button.key.step-key.north', 'compass', '轉回正北、從正上方看', () =>
      map.easeTo({ bearing: 0, pitch: 0, duration: 500 }, hand),
    ),
    needle = north.firstElementChild as SVGElement;
  const turn = () => {
    north.hidden = Math.abs(map.getBearing()) < 1 && map.getPitch() < 1;
    needle.style.transform = `rotate(${-map.getBearing()}deg)`;
  };
  map.on('move', turn);
  turn();
  return [
    key('button.key.step-key', 'plus', '放大', () => map.zoomIn({}, hand)),
    key('button.key.step-key', 'minus', '縮小', () => map.zoomOut({}, hand)),
    north,
  ];
}
/** Which kinds of train the map shows, with how many are on the way. It is the legend of the map too. */
export function sieve(app: App, onspecial: () => void) {
  const counts = new Map<string, HTMLElement>(),
    count = (id: string) => {
      const n = h('b.no', {}, '0');
      counts.set(id, n);
      return n;
    };
  let last = new Map<string, number>();
  const write = () => {
    for (const [k, n] of counts) {
      const v = String(last.get(k) ?? 0);
      if (n.textContent !== v) n.textContent = v;
    }
  };
  const b = h('button.key.sieve-key', { type: 'button' }, icon('sieve')),
    say = () => {
      const n = app.hidden.size,
        text = n ? `車種：隱藏了 ${n} 種` : '車種：顏色與篩選';
      b.title = text;
      b.setAttribute('aria-label', text);
      b.classList.toggle('some', n > 0);
    };
  const row = (id: Kind, name: string) => {
    const r: HTMLButtonElement = h(
      'button',
      {
        type: 'button',
        'aria-pressed': 'true',
        title: `顯示或隱藏${name}`,
        onclick: () => {
          if (app.hidden.has(id)) app.hidden.delete(id);
          else app.hidden.add(id);
          r.setAttribute('aria-pressed', String(!app.hidden.has(id)));
          say();
        },
      },
      iconSvg(id, 20),
      h('span', {}, name),
      count(id),
    );
    return r;
  };
  const box = h(
      'div.pop.sieve',
      { role: 'group', 'aria-label': '車種篩選' },
      ...KINDS.map((k) => row(k.id, k.name)),
      h(
        'button.sieve-special',
        {
          type: 'button',
          title: '看今天的特殊車',
          onclick: () => {
            pop.show(false);
            onspecial();
          },
        },
        star(20),
        h('span', {}, '特殊車'),
        count('special'),
      ),
    ),
    pop = popup(b, box, write);
  say();
  return {
    el: pop.el,
    update(c: Map<string, number>) {
      last = c;
      if (!box.hidden) write();
    },
  };
}
export const glassKey = (f: () => void) => {
  const b = key('button.key.glass', 'glass', '地面透視：看地下的月台與隧道', f);
  b.setAttribute('aria-pressed', 'false');
  b.hidden = true;
  return b;
};
