// Keys and the back gesture for the whole page.
import type { Cab } from '../ui/cab.ts';
import type { Pages } from '../ui/pages.ts';
import type { App } from './app.ts';
import { backGesture } from './back.ts';

/** Esc closes the page; the back gesture of a phone goes back one step, and leaves the site only when nothing is open. `/` searches, the space bar stops the clock, the arrows turn one's head on a ride. */
export function keyboard(app: App, pages: Pages, cab: Cab, search: HTMLElement) {
  const { diagram, clock } = app;
  const stepBack = (step: boolean) => {
      if (cab.run) cab.leave();
      else if (pages.shown) {
        if (step) pages.back();
        else app.close();
      } else if (step) diagram.toggle(false);
    },
    backKey = backGesture(
      () => !!cab.run || pages.shown || diagram.open,
      () => stepBack(true),
      [document.body, pages.el, diagram.el],
    );
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (!backKey.on) stepBack(false);
    } else if (t.matches('input, select, textarea')) return;
    else if (cab.run && cab.turn(e.key)) e.preventDefault();
    else if (e.key === '/') {
      e.preventDefault();
      search.querySelector('input')!.focus();
    } else if (e.key === ' ' && !t.matches('button, summary, a')) {
      e.preventDefault();
      clock.toggle();
    }
  });
}
