// A walk through the site for someone who opens it for the first time. It points at the real screen and changes nothing one could not have
// tapped oneself: what is pointed at stays usable, and doing it moves on just as the button does.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { msOf } from '../core/clock.ts';
import { isPhone } from '../core/frame.ts';
import { steps } from './steps.ts';

let running: (() => void) | null = null;
export function guide(app: App, more = false) {
  running?.();
  const { clock } = app,
    touch = matchMedia('(pointer: coarse)').matches,
    borrowed = app.active().length < 25;
  let k = 0,
    ended = false,
    raf = 0,
    held = 0;
  if (borrowed) {
    const day = [clock.date, ...app.data.dates].find((d) => app.data.has(d))!;
    clock.set(msOf(day, 8 * 3600));
    if (!clock.playing) clock.toggle();
  }
  const both = steps(app, borrowed, touch),
    stops = both[more ? 1 : 0];
  const spot = h('div.guide-spot', { 'aria-hidden': 'true' }),
    title = h('h2', { id: 'guide-title' }),
    text = h('p', {}),
    count = h('span.no', {}),
    line = h('div.guide-line', { 'aria-hidden': 'true' }, ...stops.map(() => h('i', {})));
  const back = h('button.second', { type: 'button', onclick: () => step(-1) }, '上一步'),
    next = h('button.primary', { type: 'button', onclick: () => step(1) }),
    quit = h('button.link', { type: 'button', onclick: () => end() }, '結束引導'),
    on = h(
      'button.second',
      {
        type: 'button',
        hidden: true,
        onclick: () => {
          end();
          guide(app, true);
        },
      },
      `再看${'零一二三四五六七八九'[both[1].length]}個`,
    );
  const card = h(
    'section.guide',
    {
      role: 'dialog',
      'aria-labelledby': 'guide-title',
      'aria-live': 'polite',
      onkeydown: (e: KeyboardEvent) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) {
          e.preventDefault();
          e.stopPropagation();
          step(d);
        }
      },
    },
    h('div.guide-way', {}, line, count),
    title,
    text,
    h('div.guide-keys', {}, quit, back, on, next),
  );
  const step = (d: number) => {
    if (d > 0) stops[k].go?.();
    if (k + d >= stops.length) return end();
    go(Math.max(0, k + d));
  };
  const go = (n: number) => {
    k = n;
    held = 0;
    const s = stops[k];
    s.enter?.();
    title.textContent = s.title;
    count.textContent = `${k + 1}/${stops.length}`;
    back.hidden = !k;
    next.textContent = k === stops.length - 1 ? '開始使用' : '下一步';
    quit.hidden = k === stops.length - 1;
    on.hidden = more || k < stops.length - 1;
    [...line.children].forEach((e, i) => {
      e.className = i < k ? 'past' : i === k ? 'here' : '';
    });
    next.focus({ preventScroll: true });
  };
  /** Beside what it speaks of if there is room, else at the edge that hides least of it. */
  const lay = () => {
    const s = stops[k],
      b = s.at(),
      say = s.text(),
      w = card.offsetWidth,
      t = card.offsetHeight,
      W = innerWidth,
      H = innerHeight,
      m = 12,
      head = (document.querySelector('.search')?.getBoundingClientRect().bottom ?? 60) + 8;
    if (text.textContent !== say) text.textContent = say;
    const seen =
      b && b.right > 0 && b.left < W && b.bottom > 0 && b.top < H
        ? {
            left: Math.max(3, b.left - 5),
            top: Math.max(3, b.top - 5),
            right: Math.min(W - 3, b.right + 5),
            bottom: Math.min(H - 3, b.bottom + 5),
          }
        : null;
    spot.hidden = !seen;
    if (seen) {
      spot.style.transform = `translate(${seen.left}px, ${seen.top}px)`;
      spot.style.width = `${seen.right - seen.left}px`;
      spot.style.height = `${seen.bottom - seen.top}px`;
    }
    spot.classList.toggle('round', !!s.round?.());
    spot.classList.toggle('clear', !!s.clear);
    const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(Math.max(a, z), v)),
      sheet = document.querySelector('.panel:not([hidden])')?.getBoundingClientRect(),
      foot =
        Math.min(
          H - 96,
          document.querySelector('.cab:not([hidden])')?.getBoundingClientRect().top ?? H,
          isPhone() && sheet ? sheet.top : H,
        ) - m;
    let x = clamp((W - w) / 2, m, W - w - m),
      y = foot - t;
    if (seen) {
      const cx = clamp((seen.left + seen.right - w) / 2, m, W - w - m),
        cy = clamp(seen.top, m, H - t - m),
        all: [number, number][] = [
          [seen.right + m, cy],
          [cx, seen.bottom + m],
          [cx, seen.top - m - t],
          [seen.left - m - w, cy],
        ],
        fit = all.find(([a, c]) => a >= m && c >= m && a + w <= W - m && c + t <= H - m);
      [x, y] = fit ?? [x, seen.top > H / 2 ? clamp(seen.top - t - m, m, H) : head];
    } else if (y < head) y = head;
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const frame = (at: number) => {
    if (ended) return;
    lay();
    if (stops[k].done?.()) {
      if (!held) held = at;
      else if (at - held > 450) {
        go(k + 1);
        lay();
      }
    } else held = 0;
    raf = requestAnimationFrame(frame);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      end();
    }
  };
  const end = () => {
    if (ended) return;
    ended = true;
    running = null;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', key, true);
    card.remove();
    spot.remove();
    document.body.classList.remove('guided');
    if (app.riding()) app.leave();
    if (borrowed) clock.now();
  };
  running = end;
  addEventListener('keydown', key, true);
  document.body.classList.add('guided');
  document.body.append(spot, card);
  go(0);
  lay();
  raf = requestAnimationFrame(frame);
}
