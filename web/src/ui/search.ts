// The search box: a train's number, a station in characters, 注音 or English, or "臺北到花蓮". Empty, it offers what is pinned.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { iconSvg } from '../map/shapes.ts';
import { shortDate } from '../core/clock.ts';
import { hms } from '../../../shared/model/engine.ts';
import { composing, english, sameHits, seek, type Hit } from '../core/seek.ts';
import { anyPin, pinRows } from './pins.ts';
import { tripPanel } from './trip.ts';

export function searchBox(app: App): HTMLElement {
  const box = h('div.results', { role: 'listbox', hidden: true }),
    input = h('input', {
      type: 'search',
      placeholder: '車次、站名或臺北到花蓮',
      title: '按 / 可以直接跳到這裡',
      'aria-label': '搜尋車次、站名或起訖站',
      autocomplete: 'off',
      enterkeyhint: 'search',
    });
  let shown = '';
  const hide = () => {
    box.hidden = true;
    shown = '';
  };
  const item = (f: () => void, ...kids: (Node | string)[]) =>
    h(
      'button',
      {
        type: 'button',
        role: 'option',
        onmousedown: (e: Event) => e.preventDefault(),
        onclick: () => {
          input.blur();
          f();
          hide();
        },
      },
      ...kids,
    );
  /** Rows already on show are left alone, so that a tap is not lost when an input method finishes under it. */
  const put = (sig: string, make: () => Node[]) => {
    if (sig === shown && !box.hidden) return;
    shown = sig;
    box.replaceChildren(...make());
    box.hidden = false;
  };
  const tail = (x: Hit) => h('span', {}, x.say || english(x.s));
  /** "臺北到花蓮", "台北 花蓮" or ㄊㄅ到ㄏㄌ goes straight to 乘車查詢; while the second name is being typed it offers what it may become. */
  const pairs = (q: string) => {
    const m = /^(\D+?)(?:\s*(?:到|往|至|-|→|>)\s*|\s+)(\D*)$/.exec(q),
      x = m && seek(app, m[1], 1)[0];
    if (!m || !x || x.rank > 2) return false;
    const ends = m[2] ? seek(app, m[2], 6).filter((y) => y.s.c !== x.s.c) : [];
    if (m[2] && !ends.length) return false;
    if (!ends.length) {
      put(`>${x.s.c}`, () => [h('p.empty', {}, `從${x.s.n}出發，接著輸入到站。`)]);
      return true;
    }
    put(`${x.s.c}>${sameHits(ends)}`, () =>
      ends.map((y) =>
        item(
          () => {
            tripPanel(app, { a: x.s.c, b: y.s.c });
            input.value = '';
          },
          h('b', {}, `${x.s.n}到${y.s.n}`),
          h('span', {}, y.say || '乘車查詢'),
        ),
      ),
    );
    return true;
  };
  const fill = (e?: Event) => {
    const q = input.value.trim();
    if (!q) {
      if (!anyPin()) return hide();
      return put('pins', () => [
        h('h3', {}, '釘選'),
        ...pinRows(app).map((r) => {
          r.setAttribute('role', 'option');
          r.addEventListener('mousedown', (e) => e.preventDefault());
          r.addEventListener('click', () => {
            input.blur();
            hide();
          });
          return r;
        }),
      ]);
    }
    if (/^\d+$/.test(q)) {
      const runs = app.data
        .day(app.clock.date)
        .filter((r) => r.train.no.startsWith(q))
        .map((r) => app.data.pick(app.clock.date, app.clock.sec, r.train.no, app.delayOf) ?? r)
        .sort((a, b) => a.train.no.length - b.train.no.length || +a.train.no - +b.train.no)
        .slice(0, 8);
      if (runs.length)
        return put(runs.map((r) => r.key).join(), () =>
          runs.map((r) =>
            item(
              () => app.selectRun(r, { fly: true }),
              iconSvg(r.kind, 16),
              h('b.no', {}, r.train.no),
              h(
                'span',
                {},
                `${app.name(r.train.calls[0].c)} ${hms(r.train.calls[0].dep)} 往${app.name(r.train.calls.at(-1)!.c)}`,
              ),
            ),
          ),
        );
    } else {
      const hits = seek(app, q);
      if (hits.length)
        return put(sameHits(hits), () =>
          hits.map((x) => item(() => app.selectStation(x.s.c, { fly: true }), h('b', {}, x.s.n), tail(x))),
        );
      if (pairs(input.value.trimStart())) return;
    }
    if (e && composing(e) && !box.hidden) return; // half a syllable; what was offered before still stands
    put(`?${q}`, () => [
      h(
        'p.empty',
        {},
        `${shortDate(app.clock.date)} 找不到「${q}」。可以輸入車次數字、站名或注音的一部分，或「臺北到花蓮」。`,
      ),
    ]);
  };
  input.addEventListener('input', fill);
  input.addEventListener('focus', () => fill());
  input.addEventListener('keydown', (e) => {
    if (composing(e)) return;
    const list = [...box.querySelectorAll<HTMLButtonElement>('button')],
      on = list.findIndex((b) => b.classList.contains('on'));
    if (e.key === 'Enter') {
      (list[on] ?? list[0])?.click();
    } else if (e.key === 'Escape') hide();
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) {
      e.preventDefault();
      const n = Math.max(0, Math.min(list.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1)));
      list.forEach((b, j) => b.classList.toggle('on', j === n));
      list[n].scrollIntoView({ block: 'nearest' });
    }
  });
  addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest?.('.search')) hide();
  });
  return h('div.search', { role: 'search' }, input, box);
}
