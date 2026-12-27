import { sleep } from '../browser.mjs';
import { dates, day, find, noon, tool } from './shared.mjs';

export async function offline(p, ok) {
  await p.open(noon);
  ok('離線功能就緒', await p.until(() => !!navigator.serviceWorker?.controller, 40_000));
  await sleep(1500);
  const link = `${noon}&station=1000`;
  await p.send('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await p.open(link);
  ok('沒有網路也能開', (await p.ev(() => window.__app.data.dates.length)) > 20);
  ok(
    '分享的車站',
    await p.until(() => /臺北/.test(document.querySelector('.panel:not([hidden]) h2')?.textContent ?? ''), 5000),
  );
  await sleep(800);
  await p.shot('offline');
  await p.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  const no = await p.ev(find, day, 'tilting');
  for (const [name, hash, f, a] of [
    ['列車', `&train=${no}`, (n) => document.querySelector('.panel:not([hidden]) h2')?.textContent.includes(n), no],
    ['乘車查詢', '&trip=1000-4400', () => document.querySelectorAll('.trips li').length > 1],
    ['運行圖', '&g=west', () => !!document.querySelector('.dock:not([hidden])')],
    ['車內', `&train=${no}&cab=1`, () => window.__app.riding()],
    [
      '特殊車',
      '&open=special',
      () => /特殊車/.test(document.querySelector('.panel:not([hidden]) h2')?.textContent ?? ''),
    ],
  ]) {
    await p.open(noon + hash);
    ok(`連結開啟${name}`, await p.until(f, 20_000, a));
  }
  const v = await p.ev(
    async () =>
      (await (await fetch('./version.json', { cache: 'no-store' })).json()).build ===
      document.querySelector('meta[name=build]').content,
  );
  ok('版本一致', v);
  ok(
    '安裝資訊',
    await p.ev(async () => {
      const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(),
        all = [...m.icons, ...m.screenshots];
      return (await Promise.all(all.map(async (x) => (await fetch(x.src)).ok))).every(Boolean);
    }),
  );
}
export async function extras(p, ok) {
  {
    // the 3D view cannot be fetched: said once, in plain words, and tried again later
    await p.open(noon);
    await p.send('Network.setBlockedURLs', { urls: ['*/assets/micro-*'] });
    await p.ev(() => {
      window.__said = [];
      const seen = new MutationObserver(() => window.__said.push(document.querySelector('.toast').textContent));
      seen.observe(document.querySelector('.toast'), { childList: true, characterData: true, subtree: true });
      window.__app.map.jumpTo({ center: [121.5171, 25.0478], zoom: 16.5 });
    });
    await p.until(() => window.__said.length > 0, 8000);
    await sleep(2500);
    const said = await p.ev(() => window.__said);
    ok('3D 載不到時用白話說一次', said.length === 1 && !/[a-z]{4}/.test(said[0]), said.join('｜'));
    await p.send('Network.setBlockedURLs', { urls: [] });
    ok('之後自己再試，3D 恢復', await p.until(() => !!window.__app.micro, 25_000));
    p.errors.length = 0; // the blocked file is meant to be missing
  }
  // everything for offline use, then a station whose tracks were never opened, without a network
  await p.open(noon);
  await p.until(() => !!navigator.serviceWorker?.controller, 40_000);
  await tool(p, '資料來源與標示說明');
  await p.until(() => /離線使用/.test(document.querySelector('.about')?.textContent ?? ''), 5000);
  await p.until(
    () => [...document.querySelectorAll('.about button')].some((b) => b.textContent === '下載全部車站'),
    15_000,
  );
  ok('下載全部車站的按鈕', await p.press('下載全部車站', '.about'));
  ok(
    '下載完成',
    await p.until(() => /都存好了/.test(document.querySelector('.about .app-section')?.textContent ?? ''), 60_000),
    await p.ev(() => document.querySelector('.about .app-section')?.lastElementChild?.textContent.slice(-40)),
  );
  const no = async (on) =>
    p.send('Network.emulateNetworkConditions', {
      offline: on,
      latency: 0,
      downloadThroughput: on ? 0 : -1,
      uploadThroughput: on ? 0 : -1,
    });
  await no(true);
  await p.open(`${noon}&v=121.60120,23.99270,17.50,0,50`);
  ok(
    '離線看沒去過的車站',
    await p.until(() => {
      const m = window.__app.micro,
        d = m?.drawn.get(m.nearest);
      return d && !m.busy;
    }, 15_000),
    await p.ev(() => {
      const m = window.__app.micro;
      return m && `${m.nearest} ${m.drawn.size} ${m.drawn.get(m.nearest)?.track.ready}`;
    }),
  );
  await sleep(600);
  await p.shot('offline-3d');
  await no(false);
  // the way from here
  await p.send('Browser.grantPermissions', { permissions: ['geolocation'] });
  await p.send('Emulation.setGeolocationOverride', { latitude: 24.1375, longitude: 120.6862, accuracy: 18 });
  await p.open(noon);
  await p.press('顯示我的位置');
  ok(
    '我的位置',
    await p.until(() => {
      const c = window.__app.map.getCenter();
      return !document.querySelector('.me').hidden && Math.hypot(c.lng - 120.6862, c.lat - 24.1375) < 0.02;
    }, 9000),
    await p.ev(() => document.querySelector('.toast')?.textContent),
  );
  await sleep(500);
  await p.shot('here');
  // correcting a station by hand stays on this device and can be taken back
  await p.ev(() =>
    window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '臺中').c),
  );
  await sleep(500);
  await p.press('校正股道', '.panel');
  ok(
    '校正股道',
    await p.until(
      () =>
        /校正臺中站股道/.test(document.querySelector('.panel h2')?.textContent ?? '') &&
        document.querySelectorAll('.correct input').length > 2,
      6000,
    ),
  );
  await p.press('套用', '.correct');
  ok(
    '套用後回到車站',
    await p.until(() => document.querySelector('.panel h2')?.textContent.startsWith('臺中站'), 3000),
  );
  await p.press('校正股道', '.panel');
  await sleep(500);
  await p.press('還原', '.correct');
  ok('還原', await p.until(() => document.querySelector('.panel h2')?.textContent.startsWith('臺中站'), 3000));
  await p.key('Escape');
  // long after the last update: the coming days borrow the same weekday
  const last = Date.parse(
      `${dates.at(-1).slice(0, 4)}-${dates.at(-1).slice(4, 6)}-${dates.at(-1).slice(6)}T12:00:00+08:00`,
    ),
    add = last + 40 * 864e5 - Date.now();
  const id = (
    await p.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `{ const N = Date.now.bind(Date), D = Date, add = ${add}; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
      const real = fetch; window.fetch = async (u, o) => (o?.method === 'HEAD' ? new Response(null, { headers: { date: new D(N() + add).toUTCString() } }) : real(u, o)); }`,
    })
  ).result.identifier;
  await p.open('');
  ok(
    '時刻表過期後仍有列車',
    (await p.ev(() => {
      const a = window.__app;
      return a.data.day(a.clock.date).length;
    })) > 500,
    await p.ev(() => window.__app.clock.date),
  );
  ok(
    '過期有說明',
    await p.ev(() => /過期|借|沿用|太久|舊/.test(document.body.innerText)),
    await p.ev(() => document.querySelector('.freshness')?.title),
  );
  await sleep(500);
  await p.shot('expired');
  await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id });
}
