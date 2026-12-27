import { sleep } from '../browser.mjs';
import { ANSWER, day, find, noon, title } from './shared.mjs';

/** What the map shows at each scale, what a station offers, settings that are remembered, and a train TRA cancels. */
export async function levels(p, ok) {
  const at = async (hash) => {
      await p.open(noon + hash);
      await sleep(500);
    },
    parts = () => performance.getEntriesByType('resource').filter((x) => /assets\/micro-/.test(x.name)).length;
  // A1, A2, A5 more names the closer one looks; the program of the 3D view only comes when it is needed
  const names = [];
  for (const z of [6.4, 8.2, 9.2, 11]) {
    await at(`&v=121.2,24.9,${z},0,0`);
    names.push(await p.ev(() => window.__macro.names.length));
  }
  ok('A1 全臺畫面的站名不超過 26 個', names[0] > 3 && names[0] <= 26, names.join('、'));
  ok('A4 9 級以上站名變多', names[2] > names[0], names.join('、'));
  ok('A5 13 級以下不下載 3D 程式', (await p.ev(parts)) === 0);
  await at('&v=121.5171,25.0478,16.9,20,50');
  ok('A6 靠近後換成 3D 列車', await p.until(() => window.__app.micro?.shown.length > 0, 12_000));
  ok('A6 才下載 3D 程式', (await p.ev(parts)) === 1);
  // B11, A6 the ground turns to glass by itself where the railway is below it, and by hand anywhere
  ok('B11 地下路段自動透視', await p.until(() => window.__app.micro.glass === true, 10_000));
  await at('&v=120.5386,24.0817,16.9,20,50');
  ok(
    'B11 有地面透視按鈕，地面路段平常不透視',
    await p.until(
      () =>
        !!document.querySelector('.key.glass')?.getClientRects().length &&
        window.__app.micro?.nearest === '3360' &&
        !window.__app.micro.busy &&
        !window.__app.micro.glass,
      20_000,
    ),
  );
  await p.ev(() => document.querySelector('.key.glass').click());
  await sleep(300);
  ok('B11 手動透視', await p.ev(() => window.__app.micro.glass === true));
  // A12 mountains when the map is tilted from afar, flat near the tracks
  await at('&v=121.3,24.2,10.5,0,65');
  ok('A12 傾斜拉遠有地形', await p.until(() => !!window.__app.map.getTerrain(), 6000));
  await at('&v=121.5171,25.0478,16.9,0,60');
  ok('A12 靠近後收平', await p.until(() => !window.__app.map.getTerrain(), 6000));
  // D3 what a station offers
  for (const [name, want] of [
    ['由此出發', '乘車查詢'],
    ['到這一站', '乘車查詢'],
    ['在此拍車', '拍車助手'],
  ]) {
    await at('&station=3300');
    await p.press(name, '.actions');
    ok(
      `D3 ${name}`,
      await p.until((t) => document.querySelector('.panel h2')?.textContent === t, 3000, want),
      await p.ev(title),
    );
  }
  await at('&station=3300');
  await p.press('3D 股道', '.actions');
  ok('D3 3D 股道', await p.until(() => window.__app.map.getZoom() > 16, 8000));
  // H6 the look is remembered
  await at('');
  await p.ev(() => document.querySelector('.keys .key[aria-label^="外觀"], .keys .key[title^="外觀"]').click());
  await p.press('深色', '.look');
  await at('');
  ok('H6 外觀設定記得住', await p.ev(() => document.documentElement.dataset.theme === 'dark'));
  // G5 TRA's boards take a train off: it is not on the map, and its page and the station say so
  const no = await p.ev(find, day, 'emu3000'),
    ms = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00+08:00`);
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `{ const N = Date.now.bind(Date), D = Date, add = ${ms} - N(); globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
    const real = fetch; ${ANSWER}
    window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(Date.now()).toUTCString() } }); if (!s.includes('/api/')) return real(u, o);
      if (s.includes('/api/train/')) return new Response(JSON.stringify({ v: 1, state: 'none', page: null }));
      const a = window.__app, r = a.data.find('${day}', '${no}'), rows = a.data.active(a.clock.date, a.clock.sec, () => 0).filter((x) => x.run.train.no !== '${no}').map((x) => [x.run.train.no, x.run.train.calls[x.where.kind === 'run' ? x.where.from : x.where.at].c, 2, 0]);
      const j = await answer(rows).json(); j.cancels = { '${no}': r.train.calls.filter((c) => !c.pass).map((c) => c.c) }; return new Response(JSON.stringify(j)); }; }`,
  });
  await p.open(`#train=${no}`);
  ok(
    'G5 停駛寫在班次頁',
    await p.until(() => /停駛/.test(document.querySelector('.panel')?.textContent ?? ''), 10_000),
    no,
  );
  await sleep(1500);
  ok('G5 停駛的車不畫在地圖上', await p.ev((n) => !window.__macro.drawn.some((d) => d.a.run.train.no === n), no));
}
