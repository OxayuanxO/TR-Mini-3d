import { sleep } from '../browser.mjs';
import { day, find, keyFormFits, noon, running, tool } from './shared.mjs';

export async function phone(p, ok) {
  await p.open(noon);
  ok('列車在跑', (await p.ev(running)) > 60);
  await p.shot('phone');
  const wide = () => p.ev(() => document.documentElement.scrollWidth <= innerWidth);
  ok('沒有橫向捲動', await wide());
  const dot = await p.ev(() => {
    const m = window.__macro.drawn.find(
      (d) => d.y > 160 && d.y < innerHeight - 260 && d.x > 30 && d.x < innerWidth - 60,
    );
    return m && { x: m.x, y: m.y };
  });
  await p.touch(dot.x, dot.y);
  ok('點圖示開面板', await p.until(() => !document.querySelector('.panel').hidden, 3000));
  await sleep(500);
  await p.shot('phone-train');
  await p.press('關閉', '.panel');
  for (const [entry, q] of [
    ['乘車查詢', '.trip'],
    ['車站', '.stations'],
    ['鐵道迷', '.hub'],
  ]) {
    await p.press(entry, '.nav');
    ok(entry, await p.until((q) => !!document.querySelector(`.panel:not([hidden]) ${q}`), 4000, q));
    await sleep(350);
    ok(`${entry} 不超出畫面`, await wide());
    await p.shot(`phone-${entry}`);
  }
  for (const b of ['今日特殊車', '拍車助手', '待避與交會', '改點比較', '運行圖']) {
    await tool(p, b);
    ok(
      b,
      await p.until(
        (b) =>
          b === '運行圖'
            ? document.querySelector('.dock:not([hidden])')
            : document.querySelector('.panel:not([hidden]) h2')?.textContent.startsWith(b),
        4000,
        b,
      ),
    );
    await sleep(400);
    ok(`${b} 不超出畫面`, await wide());
    await p.shot(`phone-${b}`);
    if (b === '運行圖') await p.press('關閉運行圖', '.dock');
    else await p.press('關閉', '.panel');
  }
  await tool(p, '資料狀態');
  await p.until(() => !!document.querySelector('.live form'), 4000);
  ok('金鑰表單沒有跑版', await p.ev(keyFormFits));
  await p.press('關閉', '.panel');
  await p.press('調整時間', '.timebar');
  ok('時間列可以展開', await p.ev(() => document.querySelector('.rail').clientHeight > 20));
  await p.press('收合', '.timebar');
  await p.ev(() => window.__app.selectStation('1000'));
  await sleep(300);
  await p.ev(() => document.querySelector('.board tbody tr').click());
  const at = () => document.querySelector('.panel:not([hidden]) h2')?.textContent ?? '';
  await p.until(() => !!document.querySelector('.panel .train .now'), 3000);
  await sleep(400);
  await p.shot('phone-back');
  await p.key('Escape');
  await sleep(300);
  const one = await p.ev(at);
  await p.key('Escape');
  await sleep(300);
  ok('返回手勢：列車回到車站，再關閉', one.startsWith('臺北站') && (await p.ev(at)) === '', one);
  const no = await p.ev(find, day, 'emu3000');
  await p.ev(
    (d, n) => {
      const a = window.__app;
      a.selectRun(
        a.data.day(d).find((r) => r.train.no === n),
        { fly: true },
      );
    },
    day,
    no,
  );
  await p.until(
    () =>
      [...document.querySelectorAll('.panel button')].some(
        (b) => b.textContent.trim() === '近看列車' || b.title === '近看列車',
      ),
    5000,
  );
  await p.press('近看列車', '.panel');
  ok(
    '近看列車',
    await p.until(
      () => window.__app.micro?.shown.length > 0 && window.__app.map.getZoom() > 16 && !window.__app.micro.busy,
      40_000,
    ),
  );
  await sleep(2500);
  await p.shot('phone-3d');
  await p.press('坐進車內', '.panel');
  ok('駕駛艙', await p.until(() => window.__app.riding(), 15_000));
  await sleep(2500);
  await p.shot('phone-cab');
  {
    const n = await p.ev(async () => {
      const m = window.__app.map,
        f = m._render;
      let n = 0;
      m._render = function (...x) {
        n++;
        return f.apply(this, x);
      };
      await new Promise((r) => setTimeout(r, 2000));
      m._render = f;
      return [n / 2, m.getPixelRatio()];
    });
    ok(
      '手機搭車每秒最多 30 張',
      n[0] >= 1 && n[0] < 36 && n[1] <= 1.5,
      n.join('，'),
    ); /* a busy computer draws fewer, and coarser */
  }
  await p.press('乘客窗', '.cab');
  await sleep(3000);
  await p.shot('phone-window');
  await p.press('離開車內', '.cab');
  ok('離開車內', await p.until(() => !window.__app.riding(), 3000));
  // with nothing moving in view the phone hardly draws; it wakes at once under a finger
  await p.ev(() => {
    const a = window.__app;
    a.close();
    a.clock.set(a.clock.ms - (a.clock.sec - 3 * 3600) * 1000);
    a.map.jumpTo({ center: [120.9717, 24.8014], zoom: 17.6, pitch: 55 });
  });
  await p.until(() => window.__app.micro && !window.__app.micro.busy, 15_000);
  await sleep(5000);
  ok(
    '沒有車時少畫',
    (await p.ev(async () => {
      const m = window.__app.map,
        f = m._render;
      let n = 0;
      m._render = function (...x) {
        n++;
        return f.apply(this, x);
      };
      await new Promise((r) => setTimeout(r, 2000));
      m._render = f;
      return n / 2;
    })) < 12,
  );
  await p.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 370, deviceScaleFactor: 2, mobile: true });
  await sleep(900);
  ok('橫放', await wide());
  await p.shot('phone-side');
}
