import { sleep } from '../browser.mjs';
import { day, find, noon, rows, running, title, tool } from './shared.mjs';

/** What docs/v2/features.md lists and no other group tries: keys, addresses of the old site, cars changed by hand, pinned things, the nearest station, copying a trip. */
export async function parity(p, ok) {
  const has = (q) => document.querySelectorAll(q).length > 0,
    at = async (hash) => {
      await p.open(noon + hash);
      await sleep(400);
    };
  await at('');
  const no = await p.ev(find, day, 'emu3000');
  // F7 keys
  await p.key('/');
  ok('F7 斜線鍵搜尋', await p.ev(() => document.activeElement === document.querySelector('.search input')));
  await p.key('Escape');
  await p.ev(() => document.activeElement.blur());
  await p.key(' ');
  ok('F7 空白鍵暫停', await p.ev(() => !window.__app.clock.playing));
  await p.key(' ');
  // E1 search in every way
  for (const [say, want] of [
    ['Hualien', '花蓮'],
    ['ㄏㄌ', '花蓮'],
    ['高雄', '高雄'],
  ]) {
    await p.type('.search input', say);
    ok(`E1 搜尋 ${say}`, (await p.ev(() => document.querySelector('.results')?.textContent ?? '')).includes(want));
  }
  await p.key('Escape');
  // C1 the pointer over a train, C4 the whole way
  const dot = await p.ev(() => {
    const m = window.__macro.drawn.find(
      (d) => d.x > 500 && d.x < innerWidth - 120 && d.y > 80 && d.y < innerHeight - 120,
    );
    return m && { x: m.x, y: m.y };
  });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dot.x, y: dot.y });
  ok(
    'C1 滑鼠停留有提示',
    await p.until(
      () =>
        [...document.querySelectorAll('.map-tip, .hover')].some(
          (e) => e.getClientRects().length && /\d/.test(e.textContent),
        ),
      3000,
    ),
  );
  await at(`&train=${no}`);
  ok('C4 選取後自動顯示停靠站', await p.until(() => (window.__macro.course?.marks?.size ?? 0) > 2, 4000));
  // C7 another set by hand, and back; C8; C9
  await p.ev(() => document.querySelectorAll('.parts button')[1].click());
  ok(
    'C7 換車型',
    await p.ev(() => {
      const s = document.querySelector('.change-stock select');
      s.value =
        [...s.options]
          .map((o) => o.value)
          .find(
            (v) =>
              v && v !== '' && !s.options[0].textContent.includes(s.querySelector(`option[value="${v}"]`).textContent),
          ) ?? s.options[3].value;
      s.dispatchEvent(new Event('change'));
      return /手動/.test(document.querySelector('.stock').textContent);
    }),
  );
  await p.ev(() => {
    const s = document.querySelector('.change-stock select');
    s.value = '';
    s.dispatchEvent(new Event('change'));
  });
  ok('C7 換回規則', await p.ev(() => !/手動/.test(document.querySelector('.stock b').parentElement.textContent)));
  ok('C8 有行駛日與備註', await p.ev(() => /行駛/.test(document.querySelector('.part').textContent)));
  await p.ev(() => document.querySelectorAll('.parts button')[2].click());
  ok('C9 列出待避與交會', await p.ev(() => /待避、越行與交會/.test(document.querySelector('.part').textContent)));
  await p.press('看運行圖', '.part');
  ok('C9 連到運行圖', await p.until((q) => document.querySelectorAll(q).length > 0, 3000, '.dock:not([hidden])'));
  // E8 the diagram: zoom, the whole line, larger
  for (const b of ['時間放大', '里程放大', '全線', '放大', '縮小']) ok(`E8 ${b}`, await p.press(b, '.dock'));
  // moved away from now, it offers the way back
  await p.ev(() => {
    window.__diagram.base.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  });
  await p.until(
    () =>
      !window.__diagram.following &&
      [...document.querySelectorAll('.dock button')].some(
        (b) => b.textContent === '跟著時間' && b.getClientRects().length,
      ),
    6000,
  );
  ok('E8 跟著時間', (await p.press('跟著時間', '.dock')) && (await p.until(() => window.__diagram.following, 2000)));
  await p.press('關閉運行圖', '.dock');
  await p.ev(() => document.querySelectorAll('.parts button')[0].click());
  // C5 follow, closer, stop
  await p.ev(() => window.__app.close());
  await at(`&train=${no}`);
  const words = [];
  for (let i = 0; i < 3; i++) {
    words.push(await p.ev(() => document.querySelector('.train .actions button').textContent));
    await p.ev(() => document.querySelector('.train .actions button').click());
    if (i === 1) await p.until(() => window.__app.map.getZoom() >= 17, 15_000);
    await sleep(400);
  }
  ok('C5 跟隨、近看、停止', /跟隨|近看/.test(words[0]) && words.includes('近看列車'), words.join('、'));
  // pinned and nearest
  await at(`&train=${no}`);
  await p.ev(() => localStorage.removeItem('tra-pins'));
  await at(`&train=${no}`);
  await p.ev(() => document.querySelector('.panel .pin').click());
  await at('&station=4220');
  await p.ev(() => document.querySelector('.panel .pin').click());
  await p.press('車站', '.nav');
  ok(
    '釘選的列車與車站列在車站頁',
    await p.until(
      (n) => {
        const t = document.querySelector('.stations')?.textContent ?? '';
        return /釘選/.test(t) && t.includes(n) && /臺南/.test(t);
      },
      3000,
      no,
    ),
    await p.ev(() => document.querySelector('.stations')?.textContent.slice(0, 80)),
  );
  await p.send('Browser.grantPermissions', { permissions: ['geolocation'] });
  await p.send('Emulation.setGeolocationOverride', { latitude: 25.0478, longitude: 121.517, accuracy: 20 });
  await p.press('用我的位置找最近的車站', '.stations');
  ok(
    '最近的車站',
    await p.until(() => /最近的車站臺北/.test(document.querySelector('.stations').textContent), 8000),
    await p.ev(() => document.querySelector('.stations').textContent.slice(0, 90)),
  );
  ok(
    '從路線挑車站',
    await p.ev(() => {
      const s = document.querySelector('.stations select'),
        names = () => [...document.querySelectorAll('.stations .chips button')].map((b) => b.textContent).join(),
        was = names();
      s.value = s.options[s.options.length - 1].value;
      s.dispatchEvent(new Event('change'));
      return names() !== was && names().includes(',') && names(); // the shortest line has two stations
    }),
  );
  // E4 the trip: copied, on the map, asked again
  await at('&trip=1000-7000');
  await p.until(() => document.querySelectorAll('.trips li').length > 1, 8000);
  await p.ev(() => document.querySelector('.trip-main').click());
  await p.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await p.press('複製行程', '.trips');
  ok('E4 複製行程', await p.until(() => /複製/.test(document.querySelector('.toast')?.textContent ?? ''), 3000));
  await p.press('關閉', '.panel');
  await p.press('乘車查詢', '.nav');
  await p.ev(() => {
    const i = document.querySelector('.od input');
    i.value = '';
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // E10 the old timetable on the map, E6 a place and a time, both from an address
  const two = await p.ev(() => window.__app.data.dates.slice(3, 5).join('-'));
  await at(`&diff=${two}`);
  ok(
    'E10 網址開啟改點比較',
    await p.until(
      () =>
        /改點比較/.test(document.querySelector('.panel h2')?.textContent ?? '') &&
        /相比/.test(document.querySelector('.compare')?.textContent ?? ''),
      5000,
    ),
  );
  await tool(p, '拍車助手');
  await p.type('.spot input', '龜山');
  await p.ev(() => document.querySelector('.spot .matches button')?.click());
  await p.until(() => document.querySelectorAll('.spot .pass').length > 2, 5000);
  ok(
    'E6 有方向與光線',
    await p.ev(() => /順光|逆光|側光|日出|日落|沒有太陽|陽光/.test(document.querySelector('.spot').textContent)),
  );
  await sleep(1700);
  const spot = await p.ev(() => location.hash);
  ok('F8 網址記住拍車點', /spot=/.test(spot), spot.slice(0, 80));
  await p.send('Page.navigate', { url: 'about:blank' });
  await p.open(spot);
  ok('F8 網址開啟拍車點', await p.until(() => document.querySelectorAll('.spot .pass').length > 2, 6000));
  // F3 the rest of the filter: the chosen kind really goes
  await at('');
  const all = await p.ev(running);
  await p.press('車種：顏色與篩選');
  await p.press('顯示或隱藏區間車', '.sieve');
  await sleep(400);
  ok('F3 隱藏的車種不畫', await p.ev((all) => window.__macro.drawn.length < all, all), all);
  await p.press('顯示或隱藏區間車', '.sieve');
  await p.key('Escape');
  // G8, H4, H5
  await p.ev(() => document.querySelector('.freshness').click());
  ok(
    'G8 自備金鑰在進階區，平常收著',
    await p.ev(() => {
      const d = document.querySelector('.live details');
      return !!d && !d.open && /TDX/.test(d.textContent) && d.querySelectorAll('input').length >= 2;
    }),
  );
  ok('H4 說明時刻表的版本', await p.ev(() => /時刻表/.test(document.querySelector('.live').textContent)));
  await tool(p, '資料來源與標示說明');
  ok(
    'H5 非官方聲明與授權',
    await p.ev(() => {
      const t = document.querySelector('.about').textContent;
      return /非臺鐵官方/.test(t) && /ODbL/.test(t) && /政府資料開放授權/.test(t) && /TDX/.test(t);
    }),
  );
  ok(
    'H5 地圖角落有出處',
    await p.ev(
      () =>
        /OpenStreetMap/.test(document.querySelector('.maplibregl-ctrl-attrib').textContent) &&
        /非臺鐵官方/.test(document.querySelector('.maplibregl-ctrl-attrib').textContent),
    ),
  );
  ok(
    'D4 股道圖資與校正',
    await (async () => {
      await at('&station=3300');
      return p.ev(
        () =>
          /股道圖資/.test(document.querySelector('.station').textContent) &&
          [...document.querySelectorAll('.station button')].some((b) => b.textContent === '校正股道'),
      );
    })(),
    await p.ev(title),
  );
  ok(
    '沒有剩下空的面板',
    !(await p.ev(rows, '.panel:not([hidden]) .body:empty')) && !(await p.ev(has, '.panel.nothing')),
  );
}
