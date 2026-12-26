// The page left at the old address: it sends visitors on to what they were looking at, with their settings, never with a key, and clears the old offline copy.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../browser.mjs';

const OLD = 'https://oxayuanxo.github.io/TR-Mini-3d/';
export async function moved({ ev, until, send, shot, base }, ok) {
  const dir = mkdtempSync(join(tmpdir(), 'tra-moved-'));
  spawnSync(process.execPath, [new URL('../moved/make.ts', import.meta.url).pathname, base, dir]);
  writeFileSync(join(dir, 'blank.html'), '<link rel="icon" href="data:,">');
  const old = await serve(dir, '/TR-Mini-3d/');
  try {
    // a visitor of the old site: settings, a key, an offline copy
    await send('Page.navigate', { url: `${old.url}blank.html` });
    await until((u) => location.href.startsWith(u), 5000, old.url);
    await ev(async () => {
      for (const [k, v] of [
        ['tra-theme', 'dark'],
        ['tra-houses', 'off'],
        ['tra-stock', '{"133":"emu3000"}'],
        ['tra-tdx-key', '{"id":"someone","secret":"hidden"}'],
      ])
        localStorage.setItem(k, v);
      await caches.open('tra-files');
      await caches.open('of-another-site');
    });
    await send('Page.navigate', { url: `${old.url}#station=4400&v=120.3,22.64,14,0,0` });
    ok('舊網址轉到新網站', await until((u) => location.href.startsWith(u) && !!window.__app?.map, 30_000, base));
    ok(
      '看的車站跟著過來',
      await until(() => location.hash.includes('station=4400') && !location.hash.includes('from='), 8000),
      await ev(() => location.hash),
    );
    ok('不是從舊網址來的設定不採用', await ev(() => localStorage.getItem('tra-houses') === null));
    // the same address again, as if from the real old site: only there the settings are believed
    const from = encodeURIComponent(
      JSON.stringify({
        'tra-theme': 'dark',
        'tra-houses': 'off',
        'tra-late': '<b>',
        'tra-stock': '{"133":"emu3000"}',
        'tra-tdx-key': '{"id":"x"}',
      }),
    );
    await ev(() => localStorage.setItem('tra-theme', 'light'));
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', {
      url: `${base}#station=4400&from=${from}`,
      referrer: OLD,
      referrerPolicy: 'unsafeUrl',
    });
    await until(() => !!window.__app?.map, 30_000);
    const now = await ev(() => ({ ...localStorage }));
    ok('從舊網址帶來的設定生效', now['tra-houses'] === 'off' && now['tra-stock'] === '{"133":"emu3000"}');
    ok('這裡已經設定過的不覆蓋', now['tra-theme'] === 'light');
    ok('金鑰與不合規則的內容不收', !('tra-tdx-key' in now) && !('tra-late' in now));
    // opened from its icon on the home screen it explains itself instead
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "Object.defineProperty(navigator, 'standalone', { value: true })",
    });
    await send('Page.navigate', { url: old.url });
    const stays = await until(() => document.getElementById('app')?.hidden === false, 5000);
    ok('從主畫面圖示打開時說明要重新安裝', stays);
    ok('舊的離線檔已清除，別的網站的不動', await ev(async () => (await caches.keys()).join() === 'of-another-site'));
    ok(
      '帶走的內容沒有金鑰',
      await ev(() => {
        const to = decodeURIComponent(document.querySelector('a.go').href);
        return to.includes('tra-stock') && !/tdx|someone|hidden/.test(to);
      }),
    );
    await shot('moved');
  } finally {
    old.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
