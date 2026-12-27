// /api of the site. Everything else is a file and never gets here (see run_worker_first in wrangler.jsonc).
import { dayNow } from '../shared/tdx.ts';
import { VERSION } from '../shared/live.ts';

export { LiveHub } from './hub.ts';

const reply = (body: string, status = 200) =>
    new Response(body, {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    }),
  no = (status: number, error: string) => reply(JSON.stringify({ v: VERSION, error }), status);

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return no(404, 'not found');
    if (request.method !== 'GET') return no(405, 'GET only');
    // pages of other sites must not spend this one's share of requests and points
    if (['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site') ?? ''))
      return no(403, 'own pages only');
    const hub = () => env.LIVE.getByName('tw', { locationHint: 'apac' });
    try {
      if (pathname === '/api/live') {
        const have = Number(searchParams.get('have') ?? 0);
        return reply(await hub().live(Number.isSafeInteger(have) && have > 0 ? have : 0));
      }
      if (pathname === '/api/health') return reply(await hub().health());
      const train = /^\/api\/train\/(\d{1,4}[A-Z]?)$/.exec(pathname);
      if (train) {
        const day = (ago: number) => dayNow(Date.now() - ago * 864e5).replaceAll('-', ''),
          date = searchParams.get('date') ?? day(0);
        return date === day(0) || date === day(1) ? reply(await hub().train(train[1], date)) : no(400, 'date');
      }
      const past = /^\/api\/day\/(\d{8})$/.exec(pathname);
      if (past) {
        const from = Number(searchParams.get('from') ?? 0);
        return reply(await hub().day(past[1], Number.isInteger(from) && from > 0 && from < 24 ? from : 0));
      }
      return pathname.startsWith('/api/train/') ? no(400, 'train number') : no(404, 'not found');
    } catch (e) {
      console.error(
        JSON.stringify({ event: 'error', path: pathname, what: String((e as Error)?.message ?? e).slice(0, 200) }),
      );
      return no(503, 'not available');
    }
  },
} satisfies ExportedHandler<Env>;
