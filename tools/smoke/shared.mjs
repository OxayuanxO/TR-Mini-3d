// What the browser tests share: the days in the build, a train to look at, and made-up answers of the service.
import { existsSync, readFileSync } from 'node:fs';
export const root = new URL('../../', import.meta.url).pathname,
  site = process.env.SITE ?? `${root}web/dist/`;
if (!existsSync(`${site}index.html`)) {
  console.error('web/dist is missing: npm run build first');
  process.exit(1);
}
export const dates = Object.keys(JSON.parse(readFileSync(`${site}data/timetable.json`, 'utf8')).days).sort();
const week = (d) => new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T12:00:00Z`).getUTCDay();
/** An ordinary weekday, and the address of the page at noon on it. */
export const day = dates.slice(-20).find((d) => week(d) > 1 && week(d) < 5) ?? dates.at(-1),
  noon = `#d=${day}&t=12:00:00`;
/* the functions below run inside the page */
export const title = () => document.querySelector('.panel:not([hidden]) h2')?.textContent ?? '',
  rows = (q) => document.querySelectorAll(q).length,
  running = () =>
    window.__app.data.active(window.__app.clock.date, window.__app.clock.sec, window.__app.delayOf).length;
/** A train of this kind that is well under way at noon. */
export const find = (day, kind) =>
  window.__app.data
    .day(day)
    .find((r) => (!kind || r.kind === kind) && r.train.start < 42000 && r.train.end > 46000 && r.train.calls.length > 8)
    ?.train.no;
/** Opens one of the tools of 鐵道迷 the way a visitor does. */
export const tool = async (p, name) => {
  await p.press('鐵道迷', '.nav');
  await p.until(() => !!document.querySelector('.hub'), 3000);
  return p.press(name, '.hub');
};

/** Runs in the page: the form for one's own TDX key takes the full width, and nothing after it lies over it. */
export const keyFormFits = () => {
  const f = document.querySelector('.live form'),
    d = f?.closest('details');
  if (!d) return false;
  d.open = true;
  const r = f.getBoundingClientRect(),
    inside = [...f.querySelectorAll('input, button')].map((e) => e.getBoundingClientRect()),
    end = Math.max(...inside.map((x) => x.bottom));
  return (
    r.width > d.clientWidth * 0.95 &&
    inside.slice(0, 2).every((x) => x.width > r.width * 0.95) &&
    end <= r.bottom + 1 &&
    f.nextElementSibling.getBoundingClientRect().top >= end
  );
};

/** Puts an answer of the service together inside the page: rows of [train, station, status, minutes late], and what TRA says. */
export const ANSWER = `const clockOf = (ms) => new Date(ms + 288e5).toISOString().slice(11, 19);
      const answer = (rows, more = {}, at = Date.now() - 5e3) => { const s = (ms) => Math.round(ms / 1000), src = (list = []) => ({ at: s(Date.now()), ok: true, list });
        return new Response(JSON.stringify({ v: 1, now: s(Date.now()), next: 30, state: 'live', mode: 'calm', at: s(at), got: s(Date.now()), every: 120, trains: rows.map(([no, station, status, late, seen]) => [no, station, status, late, clockOf(seen ?? at)]), cancels: {}, lines: src(more.lines), news: src(more.news), alerts: src(more.alerts), hints: more.hints ?? [], highSpeed: null, pages: more.pages ?? {} }), { headers: { 'content-type': 'application/json' } }); };`;
