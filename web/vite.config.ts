import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
// GitHub Pages serves the site under /<repository>/; everywhere else it lives at the root.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1];
// The built page may only talk to itself, the map tiles and TDX, so a visitor's key cannot be sent anywhere else.
const policy = ["default-src 'self'", "script-src 'self'", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self' https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com https://tdx.transportdata.tw", "object-src 'none'", "base-uri 'none'", "form-action 'self'"].join('; ');
/** Short mark of the data this build goes with. It is part of every data address, so a browser never mixes a new program with older files it still has. */
const dataMark = () => {
  const dir = new URL('./public/data/', import.meta.url), h = createHash('sha256'); if (!existsSync(dir)) return '';
  for (const f of (readdirSync(dir, { recursive: true }) as string[]).filter((x) => x.endsWith('.json')).sort()) h.update(f).update(readFileSync(new URL(f, dir)));
  return h.digest('hex').slice(0, 10);
};
export default defineConfig(({ command }) => ({
  define: { __DATA__: JSON.stringify(command === 'build' ? dataMark() : '') },
  base: process.env.BASE_PATH ?? (process.env.GITHUB_ACTIONS && repo ? `/${repo}/` : '/'),
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/api': 'http://localhost:8787' } },
  plugins: [{ name: 'content-policy', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' as const }] }],
}));
