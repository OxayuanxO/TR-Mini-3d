// The service worker: lets the site open without a network, and be installed as an app. vite.config.ts fills in the capitals and writes it out as sw.js.
// The page itself is always asked for from the network first, so nobody is kept on an old version; everything else carries a hash in its
// address, so what is stored under an address never goes out of date. TDX and the local service (/api) are never touched.
declare const BUILD: string,
  /** Needed to open. */ CORE: string[],
  /** Needed close up. */ LATER: string[],
  /** Without a hash in their address: fetched again with every version. */ PLAIN: string[],
  /** Hash of each group of data files. */ MARKS: Record<string, string>;
interface Wait extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface Ask extends Wait {
  request: Request;
  respondWith(p: Promise<Response>): void;
}
interface Word extends Wait {
  data: { kind?: string; urls?: string[] } | null;
  source: { postMessage(x: unknown): void } | null;
}
const me = self as unknown as {
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(t: 'install' | 'activate', f: (e: Wait) => void): void;
  addEventListener(t: 'fetch', f: (e: Ask) => void): void;
  addEventListener(t: 'message', f: (e: Word) => void): void;
};
const FILES = 'tra-files',
  TILES = 'tra-tiles',
  BASE = new URL('./', location.href).href,
  url = (path: string) => new URL(path, BASE).href,
  shell = (build: string) => url(`__shell/${build}`),
  LOG = url('__shell/log');
const MAPS = ['tiles.openfreemap.org', 'elevation-tiles-prod.s3.amazonaws.com'],
  MOST = 700,
  /** ms the page may take before the stored one is shown. */ PATIENCE = 2500;
interface Built {
  id: string;
  files: string[];
  marks: Record<string, string>;
}

const good = async (r: Request | string, how?: RequestInit) => {
  const got = await fetch(r, how);
  if (!got.ok) throw new Error(`${got.status} ${got.url}`);
  return got;
};
/** Runs at most `n` at once: a phone still has the page itself to fetch. */
async function each<T>(list: T[], n: number, f: (x: T) => Promise<unknown>) {
  const left = [...list];
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (let x = left.shift(); x !== undefined; x = left.shift()) await f(x);
    }),
  );
}
const hold = async (c: Cache, u: string) => {
  if (!(await c.match(u))) await c.put(u, await good(u));
};

me.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(FILES),
        html = await (await good(BASE, { cache: 'no-cache' })).text();
      // while a new version is being published, page and worker may come from different ones: then the next visit tries again
      if (!html.includes(`content="${BUILD}"`)) throw new Error('page and worker belong to different versions');
      await each(CORE.map(url), 4, (u) => hold(c, u));
      await each(PLAIN.map(url), 3, async (u) => c.put(u, await good(u, { cache: 'no-cache' })));
      await c.put(shell(BUILD), new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
      await me.skipWaiting();
    })(),
  ),
);

me.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      // this version and the one before stay: a page that is still open may yet ask for a part of the older one
      const c = await caches.open(FILES),
        was = ((await (await c.match(LOG))?.json()) ?? []) as Built[],
        builds = [{ id: BUILD, files: [...CORE, ...LATER], marks: MARKS }, ...was.filter((b) => b.id !== BUILD)].slice(
          0,
          2,
        );
      await c.put(LOG, new Response(JSON.stringify(builds)));
      const keep = new Set([LOG, ...PLAIN.map(url), ...builds.flatMap((b) => [shell(b.id), ...b.files.map(url)])]),
        marks = new Set(builds.flatMap((b) => Object.entries(b.marks).map(([g, v]) => `${g}?${v}`)));
      for (const r of await c.keys()) {
        const u = new URL(r.url),
          group = /\/data\/([^/]+)\//.exec(u.pathname)?.[1];
        if (
          !keep.has(r.url) &&
          !u.pathname.includes('/hills/') &&
          !(group && marks.has(`${group}?${u.searchParams.get('v')}`))
        )
          await c.delete(r);
      }
      await me.clients.claim();
    })(),
  ),
);

/** The page: from the network unless that is down or slow, else the stored one, whose parts are all stored too. */
async function page(r: Request): Promise<Response> {
  const c = await caches.open(FILES),
    net = good(r),
    first = await Promise.race([
      net.catch(() => null),
      new Promise<null>((ok) => setTimeout(() => ok(null), PATIENCE)),
    ]);
  if (first) return first;
  return (await c.match(shell(BUILD))) ?? net;
}
async function stored(r: Request, e: Ask): Promise<Response> {
  const c = await caches.open(FILES),
    hit = await c.match(r.url);
  if (hit) return hit;
  const got = await fetch(r);
  if (got.ok && got.status === 200) {
    const copy = got.clone();
    e.waitUntil(c.put(r.url, copy).catch(() => undefined));
  }
  return got;
}
let since = 0;
/** Map tiles seen before; the oldest go first. The list of the current tiles is asked for anew each time. */
async function tile(r: Request, e: Ask, list: boolean): Promise<Response> {
  const c = await caches.open(TILES);
  if (!list) {
    const hit = await c.match(r.url);
    if (hit) return hit;
  }
  try {
    const got = await fetch(r);
    if (got.status === 200) {
      const copy = got.clone();
      e.waitUntil(
        c
          .put(r.url, copy)
          .then(async () => {
            if (++since % 60) return;
            const all = await c.keys();
            for (const x of all.slice(0, Math.max(0, all.length - MOST))) await c.delete(x);
          })
          .catch(() => undefined),
      );
    }
    return got;
  } catch (x) {
    const hit = list && (await c.match(r.url));
    if (hit) return hit;
    throw x;
  }
}
me.addEventListener('fetch', (e) => {
  const r = e.request,
    u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.href.startsWith(BASE)) {
    const path = u.pathname.slice(new URL(BASE).pathname.length);
    if (r.mode === 'navigate') {
      if (path === '' || path === 'index.html') e.respondWith(page(r));
      return;
    }
    if (/^(assets|data|icons|hills)\//.test(path) || PLAIN.includes(path)) e.respondWith(stored(r, e));
  } else if (MAPS.includes(u.hostname)) e.respondWith(tile(r, e, !/\.(pbf|png|webp)$/.test(u.pathname)));
});

me.addEventListener('message', (e) => {
  const { kind, urls } = e.data ?? {};
  if (kind !== 'later' && kind !== 'all') return;
  e.waitUntil(
    (async () => {
      const c = await caches.open(FILES),
        list = [...LATER, ...(kind === 'all' ? (urls ?? []) : [])].map(url);
      let done = 0,
        failed = 0;
      await each(list, kind === 'all' ? 6 : 2, async (u) => {
        try {
          await hold(c, u);
        } catch {
          failed++;
        }
        done++;
        if (kind === 'all' && (done % 8 === 0 || done === list.length))
          e.source?.postMessage({ kind: 'progress', done, failed, of: list.length });
      });
    })(),
  );
});
export {};
