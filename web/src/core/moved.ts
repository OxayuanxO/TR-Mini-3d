// With v2 the site moved from GitHub Pages to an address of its own. A browser keeps settings by address, so the page left behind there (tools/moved)
// hands them over once, in the part of the address after #. Only looks and corrections come along, never a key; what has been set here already stays.
// Has to run before everything else that reads settings: the first import of main.ts.
import { OLD_SITE } from '../../../shared/config.ts';
import { SETTINGS } from '../../../shared/moved.ts';

const at = new URLSearchParams(location.hash.slice(1)),
  bag = at.get('from');
if (bag !== null) {
  at.delete('from');
  const rest = at.toString().replaceAll('%2C', ',').replaceAll('%3A', ':');
  history.replaceState(history.state, '', rest ? `#${rest}` : location.pathname + location.search);
  // a link from anywhere else could carry made-up corrections
  if (document.referrer && new URL(document.referrer).origin === OLD_SITE)
    try {
      const had = JSON.parse(bag) as Record<string, unknown>;
      for (const [k, fits] of Object.entries(SETTINGS)) {
        const v = had[k];
        if (typeof v === 'string' && v.length < 20_000 && localStorage.getItem(k) === null && fits(v))
          localStorage.setItem(k, v);
      }
    } catch {
      /* cut off on the way, or no storage: the site starts as new */
    }
}
