import { sleep } from '../browser.mjs';
import { day, find, keyFormFits, noon, rows, running, tool } from './shared.mjs';

export async function desktop(p, ok) {
  await p.open(noon);
  ok('列車在跑', (await p.ev(running)) > 60);
  ok('四個入口', (await p.ev(rows, '.nav button')) === 4);
  await p.press('車種：顏色與篩選');
  ok(
    '車種篩選有車種與班次',
    (await p.ev(rows, '.sieve button')) >= 7 &&
      (await p.ev(() => [...document.querySelectorAll('.sieve .no')].some((b) => +b.textContent > 20))),
  );
  await p.press('顯示或隱藏區間車', '.sieve');
  ok(
    '隱藏一種車',
    await p.ev(() => window.__app.hidden.size === 1 && /隱藏了 1 種/.test(document.querySelector('.sieve-key').title)),
  );
  await p.press('顯示或隱藏區間車', '.sieve');
  await p.key('Escape');
  ok('Esc 收起篩選', await p.ev(() => document.querySelector('.pop.sieve').hidden));
  const no = await p.ev(find, day, 'emu3000');
  await p.type('.search input', no);
  ok('搜尋車次', (await p.ev(() => document.querySelector('.results button')?.textContent))?.includes(no), no);
  await p.key('Enter');
  ok(
    '列車面板',
    await p.until((n) => document.querySelector('.panel:not([hidden]) h2')?.textContent.includes(n), 4000, no),
  );
  ok('停靠表', (await p.ev(rows, '.panel .calls li')) > 8);
  ok('月台有標示來源', (await p.ev(rows, '.panel .basis')) > 0);
  ok(
    '列車頁第一眼有下一站、時間與月台',
    await p.ev(
      () =>
        /下一站|停靠中|終點/.test(document.querySelector('.now').textContent) &&
        /\d\d:\d\d/.test(document.querySelector('.now-time').textContent) &&
        /月台|股道/.test(document.querySelector('.now-plat').textContent),
    ),
  );
  for (const [i, name, q] of [
    [1, '車輛與編組', '.stock-art'],
    [2, '運轉', '.facts'],
    [0, '停靠站', '.calls li'],
  ]) {
    await p.ev((i) => document.querySelectorAll('.parts button')[i].click(), i);
    ok(`列車頁的${name}`, await p.until((q) => document.querySelectorAll(q).length > 0, 3000, q));
  }
  await p.ev(() => document.querySelector('.panel button.pin')?.click());
  ok('釘選列車', await p.ev(() => (localStorage.getItem('tra-pins') ?? '').length > 4));
  await p.shot('train');
  await p.ev(() => {
    document.querySelector('.calls-head input, .train .switch input').click();
    document.querySelector('.calls li.pass')?.scrollIntoView({ block: 'center' });
  });
  await sleep(200);
  ok('顯示通過站', (await p.ev(rows, '.calls li.pass')) > 3);
  await p.shot('train-pass');
  await p.type('.search input', 'ㄊㄅ');
  ok('注音搜尋', (await p.ev(() => document.querySelector('.results button')?.textContent))?.includes('臺北'));
  await p.type('.search input', '台北到花蓮');
  await p.ev(() => document.querySelector('.results button')?.click());
  ok(
    '起訖站搜尋',
    await p.until(() => document.querySelectorAll('.trips li').length > 2, 8000),
    await p.ev(rows, '.trips li'),
  );
  ok(
    '票價',
    await p.until(() => /\d+\s*元|\$\d+/.test(document.querySelector('.trips .price')?.textContent ?? ''), 5000),
    await p.ev(() => document.querySelector('.trips .price')?.textContent),
  );
  ok(
    '乘車結果不用捲動就看得到',
    await p.ev(() => {
      const r = document.querySelector('.trips li').getBoundingClientRect();
      return r.top > 0 && r.bottom < innerHeight;
    }),
  );
  await p.ev(() => document.querySelector('.terms').click());
  ok('條件收成一行，點開才看到', await p.ev(() => !document.querySelector('.setup').hidden));
  for (const m of ['指定出發時刻', '指定抵達時刻', '當天的首班車', '當天的末班車', '現在出發']) {
    await p.press(m, '.trip');
    await sleep(250);
    ok(`乘車查詢 ${m}`, await p.until(() => document.querySelectorAll('.trips li').length > 0, 5000));
  }
  await p.press('電子票證', '.trip');
  ok('電子票證', await p.until(() => document.querySelectorAll('.trips li').length > 0, 6000));
  const listed = await p.ev(() => {
    const l = document.querySelector('.trips li');
    l.dataset.old = '1';
    return true;
  });
  await p.press('對調起站與到站', '.trip');
  ok(
    '對調',
    listed &&
      (await p.until(() => {
        const l = document.querySelector('.trips li');
        return l && !l.dataset.old;
      }, 6000)),
  );
  /* the new list, not the one it takes the place of */ await p.ev(() => document.querySelector('.trip-main')?.click());
  ok('行程明細', await p.until(() => document.querySelectorAll('.trip-more:not([hidden]) .ride').length > 0, 4000));
  await p.shot('trip');
  await p.ev(() =>
    window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '臺中').c, {
      fly: false,
    }),
  );
  ok('車站面板', (await p.ev(rows, '.board tbody tr')) >= 10);
  await p.ev(() => document.querySelector('.station .more').click());
  ok('再看後面的班次', (await p.ev(rows, '.board tbody tr')) > 20);
  await p.ev(() => document.querySelector('.board tbody tr').click());
  ok('從車站點到列車', await p.until(() => !!document.querySelector('.panel .train .now'), 4000));
  ok(
    '返回車站',
    (await p.press('‹ 臺中站', '.panel')) &&
      (await p.until(() => document.querySelector('.panel h2')?.textContent.startsWith('臺中站'), 3000)),
  );
  await p.ev(() =>
    window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '烏日').c),
  );
  await p.press('篩選', '.station');
  await p.ev(() => document.querySelector('.station .switch input').click());
  ok('顯示通過列車', (await p.ev(rows, '.board tr.pass')) > 3);
  ok(
    '通過列車與停靠列車的欄位對齊',
    await p.ev(
      () =>
        new Set(
          [...document.querySelectorAll('.board tbody tr')].map((r) =>
            Math.round(r.children[1].getBoundingClientRect().left),
          ),
        ).size === 1,
    ),
  );
  await sleep(300);
  await p.shot('board');
  {
    // the way and the kind of train, and both kept at the next station
    const tones = () =>
        [...new Set([...document.querySelectorAll('.station .board tbody tr')].map((r) => r.dataset.tone))].join(),
      way = (t) =>
        [...document.querySelectorAll('.station .ways button')]
          .find((b) => b.querySelector('b')?.textContent === t)
          ?.click(),
      open = (n) =>
        p.ev(
          (n) =>
            window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === n).c, {
              fly: false,
            }),
          n,
        );
    await p.ev(() => document.querySelector('.station .switch input').click());
    await open('臺中');
    ok('車站列表有兩個方向', (await p.ev(tones)).split(',').sort().join() === 'north,south', await p.ev(tones));
    await p.ev(way, '北上');
    ok('只看北上', (await p.ev(tones)) === 'north', await p.ev(tones));
    await open('花蓮');
    ok(
      '換到東部仍只看北上',
      (await p.ev(tones)) === 'north' &&
        (await p.ev(() => document.querySelector('.ways [aria-pressed=true] small')?.textContent)) === '逆行',
      await p.ev(tones),
    );
    await p.ev(() => {
      const s = document.querySelector('.station select');
      s.value = 'seat';
      s.dispatchEvent(new Event('change'));
    });
    ok(
      '只看對號列車',
      await p.ev(() => {
        const k = [...document.querySelectorAll('.station .what > span')].map((e) => e.textContent);
        return k.length > 3 && !k.some((x) => /區間/.test(x));
      }),
    );
    await open('十分');
    ok(
      '沒有符合的車時可以看全部',
      (await p.ev(() => !!document.querySelector('.station .empty'))) &&
        (await p.press('看全部列車', '.station')) &&
        (await p.ev(rows, '.board tbody tr')) > 3,
    );
    ok(
      '支線以終點分方向',
      /^往菁桐,往八/.test(await p.ev(() => [...document.querySelectorAll('.ways b')].map((e) => e.textContent).join())),
      await p.ev(() => [...document.querySelectorAll('.ways b')].map((e) => e.textContent).join()),
    );
    await open('烏日');
  }
  await tool(p, '運行圖');
  ok(
    '運行圖',
    await p.until(() => {
      const c = document.querySelector('.dock:not([hidden]) canvas');
      return c && c.width > 300;
    }, 5000),
  );
  await sleep(500);
  await p.shot('diagram');
  ok(
    '運行圖有線',
    await p.ev(() => {
      const c = document.querySelector('.dock canvas'),
        d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
        s = new Set();
      for (let i = 0; i < d.length; i += 404) s.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      return s.size > 12;
    }),
  );
  await p.press('關閉運行圖', '.dock');
  for (const [b, t, q] of [
    ['今日特殊車', '今日特殊車', '.panel .body button'],
    ['拍車助手', '拍車助手', '.panel .spot input'],
    ['待避與交會', '待避與交會', '.yield-panel button'],
    ['改點比較', '改點比較', '.compare input'],
  ]) {
    await tool(p, b);
    ok(
      b,
      (await p.until((t) => document.querySelector('.panel h2')?.textContent.startsWith(t), 4000, t)) &&
        (await p.until((q) => document.querySelectorAll(q).length > 0, 4000, q)),
    );
    await sleep(300);
    await p.shot(b);
  }
  await tool(p, '拍車助手');
  await p.type('.spot input', '龜山');
  await p.ev(() => document.querySelector('.spot .matches button')?.click());
  ok(
    '拍車助手有結果',
    await p.until(() => document.querySelectorAll('.spot .pass').length > 2, 5000),
    await p.ev(rows, '.spot .pass'),
  );
  await tool(p, '資料來源與標示說明');
  ok(
    '資料說明',
    (await p.until(() => !!document.querySelector('.about'), 3000)) &&
      (await p.ev(
        () =>
          /OpenStreetMap/.test(document.querySelector('.about').textContent) &&
          /ODbL/.test(document.querySelector('.about').textContent),
      )),
  );
  await p.ev(() => document.querySelector('.freshness').click());
  ok(
    '資料狀態',
    await p.until(
      () =>
        document.querySelector('.panel h2')?.textContent === '資料狀態' &&
        document.querySelectorAll('.live .sources > div').length >= 5 &&
        document.querySelectorAll('.live input').length >= 2,
      3000,
    ),
  );
  ok('金鑰表單沒有跑版', await p.ev(keyFormFits));
  await p.key('Escape');
  ok('Esc 關閉面板', await p.until(() => document.querySelector('.panel').hidden, 2000));
  // the row grows once the page beside it is gone
  await p.until(() => !!document.querySelector('.timebar [title="300 倍速"]')?.getClientRects().length, 4000);
  ok('按得到 300 倍速', await p.press('300 倍速', '.timebar'));
  const t0 = await p.ev(() => window.__app.clock.ms);
  ok('加速播放', await p.until((t) => window.__app.clock.ms - t > 60_000, 3000, t0)); // 0.2 s at 300 times, more on a busy machine
  await p.ev(() => document.querySelector('.play').click());
  const t1 = await p.ev(() => window.__app.clock.ms);
  await sleep(300);
  ok('暫停', (await p.ev(() => window.__app.clock.ms)) === t1);
  await p.press('後一天', '.timebar');
  ok('換一天', (await p.ev(() => window.__app.clock.date)) !== day);
  await p.press('回到現在', '.timebar');
  ok('回到現在', await p.ev(() => window.__app.clock.live && Math.abs(window.__app.clock.ms - Date.now()) < 2000));
  await p.press('外觀');
  await p.press('深色', '.look');
  ok('深色', await p.until(() => document.documentElement.dataset.theme === 'dark', 2000));
  // the map's own style is white: the credits must stay readable
  const contrast = await p.ev(() => {
    const light = (c) => {
        const [r, g, b] = c
          .match(/[\d.]+/g)
          .map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      },
      box = getComputedStyle(document.querySelector('.maplibregl-ctrl-attrib')),
      [a, b] = [light(box.color), light(box.backgroundColor)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  ok('深色時資料來源看得清楚', contrast >= 4.5, contrast.toFixed(1));
  await sleep(500);
  await p.shot('dark');
  await p.press('省電', '.look');
  ok(
    '省電',
    await p.until(
      () =>
        localStorage.getItem('tra-power') === 'save' &&
        /省電/.test(document.querySelectorAll('.look .note')[1].textContent),
      2000,
    ),
  );
  await p.press('自動', '.look');
  ok('自動', await p.until(() => localStorage.getItem('tra-power') === null, 2000));
  await p.press('淺色', '.look');
  ok('淺色', await p.until(() => document.documentElement.dataset.theme !== 'dark', 2000));
}
