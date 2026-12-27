// From where to where: two fields in one row, filled by typing, by a tap on the map, by one's own place, from the stations used last, or along a line.
import { h } from '../../core/dom.ts';
import type { App } from '../../core/app.ts';
import { isPhone } from '../../core/frame.ts';
import { farText, nearest } from '../../core/nearest.ts';
import { composing, hitRows, sameHits, seek } from '../../core/seek.ts';
import { icon } from '../icons.ts';
import { linePicker } from '../lines.ts';
import { ask, past } from './ask.ts';

type End = 'a' | 'b';
const NAME = { a: '起站', b: '到站' };
/** `rest`: what steps aside while a station is being chosen. `done`: both are there. */
export function ends(app: App, known: (c?: string) => boolean, rest: HTMLElement[], done: () => void) {
  const picker = h('div.picker', { hidden: true });
  let filling: End | null = null;
  const field = (k: End) => {
    const i = h('input', {
      type: 'text',
      placeholder: NAME[k],
      'aria-label': NAME[k],
      title: '站名、注音或點地圖',
      autocomplete: 'off',
      enterkeyhint: 'search',
      role: 'combobox',
      'aria-expanded': 'false',
    });
    i.addEventListener('focus', () => {
      i.select();
      start(k);
    });
    i.addEventListener('input', (e) => options(false, composing(e)));
    i.addEventListener('keydown', (e) => {
      if (composing(e)) return; // the input method is choosing characters
      const list = [...picker.querySelectorAll<HTMLButtonElement>('.match')],
        on = list.findIndex((b) => b.classList.contains('on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = Math.max(0, Math.min(list.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1)));
        list.forEach((b, j) => b.classList.toggle('on', j === n));
        list[n]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        (list[on] ?? list[0])?.click();
      } else if (e.key === 'Escape' && filling) {
        e.stopPropagation();
        stop();
        i.blur();
      }
    });
    return i;
  };
  const box = { a: field('a'), b: field('b') },
    row = { a: h('label.od-row', {}, box.a), b: h('label.od-row', {}, box.b) };
  const mark = () => {
    for (const k of ['a', 'b'] as const) {
      box[k].setAttribute('aria-expanded', String(filling === k));
      row[k].classList.toggle('on', filling === k);
    }
  };
  const show = () => {
    for (const k of ['a', 'b'] as const) box[k].value = ask[k] ? app.name(ask[k]) : '';
    mark();
  };
  const start = (k: End) => {
    filling = k;
    app.pick = take;
    app.route(null);
    mark();
    picker.hidden = false;
    for (const e of rest) e.hidden = true;
    options(true);
  };
  const stop = () => {
    filling = null;
    app.pick = null;
    picker.hidden = true;
    for (const e of rest) e.hidden = false;
    show();
  };
  const take = (c: string) => {
    if (!filling) return;
    const k = filling,
      other = k === 'a' ? 'b' : 'a',
      next = box[other];
    if (ask[other] === c) ask[other] = ask[k];
    ask[k] = c;
    show();
    if (!ask[other]) {
      if (document.activeElement === next || (isPhone() && document.activeElement !== box[k])) {
        start(other);
        if (isPhone()) app.toast(`再點${NAME[other]}`);
      } else next.focus();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    stop();
    app.sheet(2);
    done();
  };
  const swap = h(
    'button.swap',
    {
      type: 'button',
      'aria-label': '對調起站與到站',
      title: '對調',
      onclick: () => {
        [ask.a, ask.b] = [ask.b, ask.a];
        show();
        if (filling && !(ask.a && ask.b)) return;
        if (filling) stop();
        done();
      },
    },
    icon('swap'),
  );
  const chip = (c: string) =>
    h(
      'button.chip',
      { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => take(c) },
      app.name(c),
    );
  const near = async () => {
    const [s] = await nearest(app);
    if (!s) return;
    app.toast(`最近的是${s.n}站，約 ${farText(s.km)}`);
    take(s.c);
  };
  /** What to offer for the field being filled: matches for what is typed, otherwise recent stations, the nearest one and the lines. `half`: characters are still being composed. */
  const options = (fresh = false, half = false) => {
    if (!filling) return;
    const k = filling,
      other = ask[k === 'a' ? 'b' : 'a'],
      raw = box[k].value;
    if (raw.trim() && !(fresh && ask[k])) {
      const hits = seek(app, raw, 9),
        sig = hits.length ? sameHits(hits) : raw;
      if (picker.dataset.hits === sig || (!hits.length && half && picker.dataset.hits)) return;
      picker.dataset.hits = sig;
      picker.replaceChildren(
        hits.length
          ? h('div.matches', {}, ...hitRows(app, hits, take))
          : h(
              'p.empty',
              {},
              `找不到「${raw.trim()}」。可以輸入站名的一部分或注音（ㄊㄅ 就是臺北），或從下面的路線挑。`,
            ),
        hits.length ? '' : linePicker(app, take, other),
      );
      return;
    }
    delete picker.dataset.hits;
    const recent = [...new Set(past().flat())].filter((c) => known(c) && c !== other).slice(0, 8);
    picker.replaceChildren(
      h(
        'div.row',
        {},
        isPhone()
          ? h(
              'button.second',
              {
                type: 'button',
                onclick: () => {
                  (document.activeElement as HTMLElement | null)?.blur();
                  app.sheet(0);
                  app.toast(`點地圖上的車站，當作${NAME[k]}`);
                },
              },
              '在地圖上點選',
            )
          : '',
        h(
          'button.second',
          { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: near },
          '離我最近的車站',
        ),
      ),
      isPhone() ? '' : h('p.note', {}, `也可以直接點地圖上的車站，當作${NAME[k]}。`),
      recent.length ? h('h3', {}, '最近用過') : '',
      recent.length ? h('div.chips', {}, ...recent.map(chip)) : '',
      linePicker(app, take, other),
    );
  };
  return {
    el: h('div.od', {}, row.a, swap, row.b),
    picker,
    show,
    get busy() {
      return !!filling;
    },
    focus: (k: End) => box[k].focus(),
  };
}
