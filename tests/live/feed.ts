// What the page does when its service answers, does not, or answers nonsense (T6 of docs/v2/model.md). The clock is this file's own.
import { strict as assert } from 'node:assert';
import { setup } from '../worker/lib/fake.ts';
import type { Answer } from '../../shared/live.ts';

const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});
let now = Date.parse('2026-12-26T12:00:00+08:00'),
  hits = 0,
  have = 0,
  reply: () => Response | Promise<Response>;
Date.now = () => now;
Math.random = () => 0.5;
globalThis.fetch = (async (u: string | URL | Request) => {
  have = Number(/^\/api\/live\?have=(\d+)$/.exec(String(u))![1]);
  hits++;
  return reply();
}) as typeof fetch;
const { Feed } = await import('../../web/src/live/feed.ts');
const { errors } = await import('../../web/src/live/errors.ts');
const w = setup('2026-12-26T12:00:00'),
  answer = async (change: (a: Answer) => unknown = (a) => a) => {
    w.now = now;
    const a = await w.ask(have);
    await w.settle();
    return change(JSON.parse(JSON.stringify(a)) as Answer);
  },
  json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
const boards: number[] = [],
  notices: number[] = [],
  feed = new Feed({
    board: (s) => void boards.push(s.at),
    notices: (n) => void notices.push(n.list.length),
    change: () => undefined,
  }),
  look = { idle: false, quiet: false, urgent: false };
/** Lets time go by, looking once every ten seconds. */
const pass = async (minutes: number, l = look) => {
  const end = now + minutes * 60_000,
    from = hits;
  while (now < end) {
    feed.tick(l, { seconds: 60, platforms: false });
    for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
    now += 10_000;
  }
  return hits - from;
};
reply = async () => json(await answer());
const calm = await pass(60);
assert.ok(calm >= 20 && calm <= 45, `asks ${calm} times an hour on an ordinary day`);
assert.equal(feed.site.fails, 0);
assert.ok(boards.length > 5 && notices.length > 5);
assert.ok((await pass(60, { ...look, idle: true })) <= 13, 'nobody touches it: every five minutes');

const page = (body: string, status = 200, type = 'text/html') =>
  new Response(body, { status, headers: { 'content-type': type } });
const bad: [string, () => Response | Promise<Response>][] = [
  ['429', () => page('Too many requests', 429)],
  ['500', () => json({ error: 'x' }, 500)],
  ['1027', () => page('<html>error code: 1027</html>', 429)],
  ['HTML 200', () => page('<!doctype html><title>x</title>')],
  ['broken JSON', () => page('{"v":1,"now":17', 200, 'application/json')],
  ['empty', () => page('')],
  ['null', () => json(null)],
  ['another version', async () => json(await answer((a) => ({ ...a, v: 2 })))],
  ['renamed fields', async () => json(await answer(({ trains, ...a }) => ({ ...a, cars: trains })))],
  ['lists that are none', async () => json(await answer((a) => ({ ...a, lines: { at: 1, ok: true, list: null } })))],
  ['no answer', () => Promise.reject(new DOMException('x', 'TimeoutError'))],
  ['no network', () => Promise.reject(new TypeError('fetch failed'))],
];
for (const [name, r] of bad) {
  mem.clear();
  reply = r;
  const n = boards.length,
    tries = await pass(60);
  assert.equal(boards.length, n, `${name}: nothing passed on`);
  assert.ok(feed.site.fails >= 5, name);
  assert.ok(tries >= 6 && tries <= 12, `${name}: waits longer and longer, ${tries} in an hour`);
  assert.ok(errors().length >= 1 && errors().length <= 20 && errors()[0].what.length > 5, name);
  assert.equal(feed.hope, false);
  reply = async () => json(await answer());
  await pass(12);
  assert.equal(feed.site.fails, 0, `${name}: back by itself`);
  assert.ok(boards.length > n);
}
// a board this page has already is not sent again
await pass(20);
assert.equal(have, Math.round(boards.at(-1)! / 1000));
// the list of errors keeps the last twenty and counts repeats
{
  const { note } = await import('../../web/src/live/errors.ts');
  mem.clear();
  for (let i = 0; i < 30; i++) note(`e${i}`);
  note('e29');
  assert.equal(errors().length, 20);
  assert.equal(errors().at(-1)!.n, 2);
}
console.log('asking and not being answered: ok');
