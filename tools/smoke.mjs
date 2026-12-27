// Uses the built site as a visitor would, on a desktop and on a phone: every page, search, the 3D view, the views from inside a train, all vehicle models, sharing, working offline, trouble on the line, and how much room the interface takes.
// npm run build, then: npm run smoke [-- desktop|places|models|guides|phone|offline|trouble|kinds1|kinds2|kinds3|closed|extras|measure|parity|levels|moved|past ...]    OUT=folder keeps pictures. LIVE=address tests a published site instead.
import { availableParallelism } from 'node:os';
import { browse, serve } from './browser.mjs';
import { site } from './smoke/shared.mjs';
import { desktop } from './smoke/desktop.mjs';
import { places } from './smoke/places.mjs';
import { guides, models } from './smoke/models.mjs';
import { phone } from './smoke/phone.mjs';
import { extras, offline } from './smoke/offline.mjs';
import { trouble } from './smoke/trouble.mjs';
import { kinds1, kinds2, kinds3 } from './smoke/kinds.mjs';
import { closed } from './smoke/closed.mjs';
import { measure } from './smoke/measure.mjs';
import { parity } from './smoke/parity.mjs';
import { levels } from './smoke/levels.mjs';
import { moved } from './smoke/moved.mjs';
import { past } from './smoke/past.mjs';

const groups = {
  desktop,
  places,
  models,
  guides,
  phone,
  offline,
  trouble,
  kinds1,
  kinds2,
  kinds3,
  closed,
  extras,
  measure,
  parity,
  levels,
  moved,
  past,
};
const wanted = process.argv.slice(2),
  host = process.env.LIVE ? { url: process.env.LIVE, close() {} } : await serve(site, process.env.BASE_PATH ?? '/'),
  t0 = Date.now(),
  // a few browsers at a time: with more, each gets too little of the machine and drops pictures
  todo = Object.entries(groups).filter(([g]) => !wanted.length || wanted.includes(g)),
  jobs = +(process.env.JOBS ?? Math.max(1, Math.min(4, Math.floor(availableParallelism() / 3))));
let failed = 0;
const one = async ([g, run]) => {
  const lines = [],
    ok = (name, good, note = '') => {
      if (!good) failed++;
      lines.push(
        `  ${good ? 'ok  ' : 'FAIL'} ${name}${note !== '' && note !== null && note !== undefined ? `（${note}）` : ''}`,
      );
    };
  let p = null;
  try {
    p = await browse(host.url, { phone: g === 'phone' || g === 'measure', out: process.env.OUT ?? '' });
    await run(p, ok);
  } catch (e) {
    ok(`中斷：${String(e.message).slice(0, 300)}`, false);
    await p?.shot(`stopped-${g}`);
  }
  const errors = [...new Set(p?.errors ?? [])];
  if (errors.length) {
    failed += errors.length;
    lines.push(...errors.slice(0, 8).map((x) => `  FAIL ${x}`));
  }
  await p?.close();
  console.log(`${g}（${Math.round((Date.now() - t0) / 1000)} 秒）\n${lines.join('\n')}`);
};
await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (let next = todo.shift(); next; next = todo.shift()) await one(next);
  }),
);
host.close();
console.log(failed ? `${failed} 項沒過` : '全部通過');
process.exit(failed ? 1 : 0);
