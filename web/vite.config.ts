import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
// GitHub Pages serves the site under /<repository>/; everywhere else it lives at the root.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1],
  base = process.env.BASE_PATH ?? (process.env.GITHUB_ACTIONS && repo ? `/${repo}/` : '/');
// The built page may only talk to itself, the map tiles and TDX, so a visitor's key cannot be sent anywhere else.
const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com https://tdx.transportdata.tw",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');
const pub = new URL('./public/', import.meta.url),
  hash = (...x: (string | Buffer)[]) => {
    const h = createHash('sha256');
    for (const y of x) h.update(y);
    return h.digest('hex').slice(0, 10);
  };
/** Hash of every data file, and one for each folder of them. */
const dataMarks = (): Record<string, string> => {
  const dir = new URL('data/', pub);
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((f) => [
        f.name,
        f.isDirectory()
          ? hash(
              ...readdirSync(new URL(`${f.name}/`, dir))
                .sort()
                .flatMap((x) => [x, readFileSync(new URL(`${f.name}/${x}`, dir))]),
            )
          : hash(readFileSync(new URL(f.name, dir))),
      ]),
  );
};
/** What the page reads before it can show anything, in the order it matters. */
const FIRST = ['timetable.json', 'network.json', 'yard.json', 'formations.json', 'train-types.json', 'overrides.json'],
  SOON = ['ticket-rules.json', 'platform-history.json', 'crossings.json'];
/** Page policy, early requests, and the service worker with the list of files it keeps (see src/sw.ts). */
const app = (marks: Record<string, string>): Plugin => ({
  name: 'app',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
      injectTo: 'head-prepend' as const,
    },
    {
      tag: 'link',
      attrs: { rel: 'preconnect', href: 'https://tiles.openfreemap.org', crossorigin: '' },
      injectTo: 'head' as const,
    },
    ...FIRST.filter((f) => marks[f]).map((f) => ({
      tag: 'link',
      attrs: { rel: 'preload', as: 'fetch', crossorigin: '', href: `${base}data/${f}?v=${marks[f]}` },
      injectTo: 'head' as const,
    })),
  ],
  generateBundle(_, bundle) {
    const all = Object.values(bundle),
      core = new Set<string>(),
      page = bundle['index.html'],
      take = (name: string) => {
        const f = bundle[name];
        if (!f || core.has(name)) return;
        core.add(name);
        if (f.type === 'chunk') {
          f.imports.forEach(take);
          const m = (f as { viteMetadata?: { importedCss: Set<string>; importedAssets: Set<string> } }).viteMetadata;
          m?.importedCss.forEach(take);
          m?.importedAssets.forEach(take);
        }
      };
    for (const f of all)
      if ((f.type === 'chunk' && f.isEntry) || /maplibre-gl-worker|barlow.*\.woff2$|\.css$/.test(f.fileName))
        take(f.fileName);
    const old = /\.woff$|\.html$|\.map$/,
      data = (l: string[]) => l.filter((f) => marks[f]).map((f) => `data/${f}?v=${marks[f]}`),
      first = [...core].filter((f) => !old.test(f)),
      later = all.map((f) => f.fileName).filter((f) => !core.has(f) && !old.test(f));
    const plain = ['theme-early.js', 'manifest.webmanifest', 'icons/icon-192.png'].filter((f) =>
        existsSync(new URL(f, pub)),
      ),
      html = page?.type === 'asset' ? String(page.source) : '',
      worker = readFileSync(new URL('./src/core/sw.ts', import.meta.url), 'utf8');
    const build = hash(
      html,
      worker,
      ...all.map((f) => f.fileName).sort(),
      JSON.stringify(marks),
      ...plain.map((f) => readFileSync(new URL(f, pub))),
    );
    if (page?.type === 'asset')
      page.source = html.replace(
        '<meta charset="utf-8">',
        `<meta charset="utf-8">\n<meta name="build" content="${build}">`,
      );
    const fill = {
      BUILD: build,
      CORE: [...first, ...data([...FIRST, ...SOON])],
      LATER: later,
      PLAIN: plain,
      MARKS: marks,
    };
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: `const ${Object.entries(fill)
        .map(([k, v]) => `${k} = ${JSON.stringify(v)}`)
        .join(', ')};\n${stripTypeScriptTypes(worker)
        .replace(/^export \{\};$/m, '')
        .replace(/^\s*\n/gm, '')}`,
    });
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) });
  },
});
export default defineConfig(({ command }) => {
  const marks = command === 'build' ? dataMarks() : {};
  return {
    define: { __DATA__: JSON.stringify(marks) },
    base,
    worker: { format: 'es' },
    // the map and the 3D engine in files of their own: they change far less often than the site, so a returning visitor already has them
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1500,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'map', test: /node_modules\/(maplibre-gl|@maplibre|@mapbox)\// },
              { name: 'three', test: /node_modules\/three\// },
            ],
          },
        },
      },
    },
    server: { proxy: { '/api': 'http://localhost:8787' } },
    plugins: [app(marks)],
  };
});
