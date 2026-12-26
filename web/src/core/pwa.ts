// The site as an app: installing it, opening it without a network, and staying up to date by itself, also in a tab left open for days.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { mark } from './http.ts';
import { hillFiles } from '../../../shared/hills.ts';

interface Prompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
const OWN = document.querySelector<HTMLMetaElement>('meta[name=build]')?.content ?? '',
  EVERY = 30 * 60_000,
  AWAY = 20 * 60_000,
  HOUR = 3600_000;
let ask: Prompt | null = null,
  worker: ServiceWorkerRegistration | null = null,
  newer = false,
  looked = Date.now(),
  left = 0,
  refresh: (() => void) | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ask = e as Prompt;
  refresh?.();
});
addEventListener('appinstalled', () => {
  ask = null;
  refresh?.();
});
export const installed = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const apple = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const offline = () => !navigator.onLine;

export function startPwa(app: App, local: boolean) {
  if (!OWN || local) return; // the edition on one's own computer always serves its newest files
  const bar = h(
    'aside.renew',
    { hidden: true, role: 'status' },
    h('span', {}, '網站有新版本'),
    h('button.primary', { type: 'button', onclick: () => location.reload() }, '更新'),
    h(
      'button.link',
      {
        type: 'button',
        onclick: () => {
          bar.hidden = true;
        },
      },
      '稍後',
    ),
  );
  document.querySelector('#ui')!.append(bar);
  const look = async () => {
    looked = Date.now();
    try {
      const x = (await (await fetch('./version.json', { cache: 'no-store' })).json()) as { build?: string };
      newer = !!x.build && x.build !== OWN;
    } catch {
      return;
    }
    if (newer) {
      void worker?.update().catch(() => undefined);
      return true;
    }
  };
  /** Someone coming back after a while gets the new version at once (the address holds the view); someone in the middle of something is asked. */
  const check = async (back: boolean) => {
    if (offline() || (!newer && Date.now() - looked < EVERY) || !(newer || (await look()))) return;
    if (back) location.reload();
    else bar.hidden = false;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) left = Date.now();
    else void check(left > 0 && Date.now() - left > AWAY);
  });
  setInterval(() => {
    if (!document.hidden && Date.now() - looked > HOUR) void check(false);
  }, 5 * 60_000);
  // a page left open across an update asks for parts the site no longer has: then the new version is fetched, and the address brings the view back
  addEventListener('vite:preloadError', () => {
    if (offline()) return;
    const last = Number(sessionStorage.getItem('tra-renewed') ?? 0);
    void look().then((x) => {
      if (!x) return;
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem('tra-renewed', String(Date.now()));
        setTimeout(() => location.reload(), 1600); /* by then the address holds the view */
      } else bar.hidden = false;
    });
  });
  if (!('serviceWorker' in navigator)) return;
  const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection,
    frugal = !!net?.saveData || /2g|3g/.test(net?.effectiveType ?? '');
  // after the first picture: the storing must not compete with it
  const go = () =>
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then(async (r) => {
        worker = r;
        refresh?.();
        await navigator.serviceWorker.ready;
        if (!frugal) setTimeout(() => navigator.serviceWorker.controller?.postMessage({ kind: 'later' }), 8000);
      })
      .catch(() => undefined);
  const soon = () => setTimeout(go, 1500);
  if (app.map.loaded()) soon();
  else {
    let once = false;
    const f = () => {
      if (!once) {
        once = true;
        soon();
      }
    };
    app.map.once('idle', f);
    setTimeout(f, 12_000);
  }
}

/** The part of the 資料說明 panel about installing and using the site offline. */
export function appSection(app: App): HTMLElement {
  const box = h('div.app-section'),
    size = h('span', {}, '下載後，沒有網路也能看每一站的 3D 與票價，約 6 MB。');
  let busy = false;
  const all = () => {
    const w = navigator.serviceWorker?.controller;
    if (!w || busy) return;
    busy = true;
    void navigator.storage?.persist?.();
    const codes = [...app.data.net.stations.values()].filter((s) => !s.signal && !s.bare).map((s) => s.c),
      urls = [
        ...codes.flatMap((c) => ['stations', 'fares'].map((d) => `data/${d}/${c}.json${mark(`${d}/${c}.json`)}`)),
        ...hillFiles(),
      ];
    const hear = (e: MessageEvent) => {
      const x = e.data as { kind?: string; done: number; of: number; failed: number };
      if (x?.kind !== 'progress') return;
      if (x.done < x.of) size.textContent = `下載中 ${Math.floor((x.done / x.of) * 100)}%`;
      else {
        navigator.serviceWorker.removeEventListener('message', hear);
        busy = false;
        size.textContent =
          x.failed > 20
            ? '有些檔案沒有下載成功，連上網路後再試一次。'
            : '全部車站都存好了。網站更新時，看過的車站會再換成新的。';
      }
    };
    navigator.serviceWorker.addEventListener('message', hear);
    size.textContent = '下載中';
    w.postMessage({ kind: 'all', urls });
  };
  const fill = () => {
    const can = 'serviceWorker' in navigator && !!worker;
    box.replaceChildren(
      h('h3', {}, installed() ? '離線使用' : '裝成 App、離線使用'),
      h(
        'p',
        {},
        installed()
          ? '已經裝成 App。'
          : apple()
            ? '在 Safari 按分享，選「加入主畫面」，就會像 App 一樣從桌面開啟，全螢幕顯示。'
            : ask
              ? '裝到桌面或主畫面，像 App 一樣開啟，全螢幕顯示。'
              : '用 Chrome 或 Edge 開啟時，選單裡有「安裝」或「加到主畫面」，裝好後會像 App 一樣全螢幕開啟。',
        '時刻表存在裝置裡，沒有網路時照樣能查班次、看列車，地圖只有看過的地方。即時誤點需要網路。',
      ),
      h(
        'div.row',
        {},
        ask && !installed()
          ? h(
              'button.primary',
              {
                type: 'button',
                onclick: () => {
                  const p = ask!;
                  ask = null;
                  void p
                    .prompt()
                    .then(() => p.userChoice)
                    .finally(() => fill());
                },
              },
              '安裝',
            )
          : '',
        can ? h('button.second', { type: 'button', onclick: all }, '下載全部車站') : '',
        can ? size : '',
      ),
    );
  };
  refresh = fill;
  fill();
  return box;
}
