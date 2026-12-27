// The desk inside Cloudflare: one object for the whole site, with a small table so that nothing is forgotten when it goes to sleep.
import { DurableObject } from 'cloudflare:workers';
import type { Places } from './mode.ts';
import { Desk } from './desk.ts';
import type { Secrets, Shelf } from './keys.ts';

/** For tests only: UPSTREAM sends every question to a program on this computer instead of the real sources, and ASIDE moves the clock by so many ms. */
const local = (host: string | undefined) => (host && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(host) ? host : '');

export class LiveHub extends DurableObject<Env> {
  private desk: Desk;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { sql } = ctx.storage,
      memory = new Map<string, unknown>(),
      { UPSTREAM, ASIDE } = env as Env & { UPSTREAM?: string; ASIDE?: string },
      test = local(UPSTREAM),
      aside = test ? Number(ASIDE) || 0 : 0;
    sql.exec('CREATE TABLE IF NOT EXISTS kept (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    const shelf: Shelf = {
      get<T>(k: string) {
        if (!memory.has(k)) {
          const [row] = sql.exec<{ v: string }>('SELECT v FROM kept WHERE k = ?', k).toArray();
          memory.set(k, row ? JSON.parse(row.v) : undefined);
        }
        return memory.get(k) as T | undefined;
      },
      put(k, v) {
        sql.exec(
          'INSERT INTO kept (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v',
          k,
          JSON.stringify(v),
        );
        memory.set(k, v);
      },
      raw: (begin) =>
        sql
          .exec<{ k: string; v: string }>('SELECT k, v FROM kept WHERE k >= ? AND k < ? ORDER BY k', begin, `${begin}~`)
          .toArray()
          .map(({ k, v }) => [k, v]),
      drop(k) {
        sql.exec('DELETE FROM kept WHERE k = ?', k);
        memory.delete(k);
      },
    };
    this.desk = new Desk(
      {
        now: () => Date.now() + aside,
        fetch: (url, init) => fetch(test ? `${test}/${url.replace(/^https?:\/\//, '')}` : url, init),
        log: (event) => console.log(JSON.stringify(event)),
      },
      shelf,
      env as Env & Secrets,
      async () => {
        try {
          const r = await env.ASSETS.fetch('https://site/data/hub.json');
          return r.ok ? ((await r.json()) as Places) : null;
        } catch {
          return null; // the rules that need no places still work
        }
      },
    );
  }
  /** Answers as text: it goes out as it is. */
  async live(have: number): Promise<string> {
    return JSON.stringify(await this.desk.live(have, (p) => this.ctx.waitUntil(p)));
  }
  async train(no: string, date: string): Promise<string> {
    return JSON.stringify(await this.desk.train(no, date));
  }
  /** Text again, put together from what is stored: nothing of it is read here. */
  day(date: string, from: number): string {
    return this.desk.day(date, from);
  }
  health(): string {
    return JSON.stringify(this.desk.report());
  }
}
