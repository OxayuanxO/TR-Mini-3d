// How the page is divided: a phone held upright has a sheet and a bar below, everything else a rail and a column on the left. The same conditions stand in ui/css.
export const PHONE = '(max-width: 560px), (max-width: 760px) and (min-height: 501px)';
const upright = matchMedia(PHONE);
export const isPhone = () => upright.matches;
export const onPhone = (f: (phone: boolean) => void) => upright.addEventListener('change', () => f(upright.matches));
const wide = (q: string) => document.querySelector<HTMLElement>(q)?.offsetWidth ?? 0;
/** What the rail, and the column beside it when a page is open, take from the left of the map. */
export const side = (open: boolean) =>
  isPhone() ? 0 : (document.querySelector('.nav') ? wide('.nav') : 76) + (open ? wide('.panel') : 0);
/** What lies below the map on a phone: the bar with the four entrances. */
export const barHeight = () => document.querySelector<HTMLElement>(isPhone() ? '.nav' : '.timebar')?.offsetHeight ?? 0;
