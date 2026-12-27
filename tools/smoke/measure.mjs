import { sleep } from '../browser.mjs';
import { day, find, noon } from './shared.mjs';

const PHONE = { w: 390, h: 780, mobile: true, dpr: 2 },
  DESK = { w: 1280, h: 760, mobile: false, dpr: 1 };
/* the functions below run inside the page */
/** The share of the screen where a finger or the pointer does not reach the map. */
const covered = () => {
  let n = 0,
    all = 0;
  for (let x = 5; x < innerWidth; x += 10)
    for (let y = 5; y < innerHeight; y += 10) {
      all++;
      if (!document.elementFromPoint(x, y)?.closest('#map, .maplibregl-map')) n++;
    }
  return Math.round((n / all) * 100);
};
/** Everything that can be pressed and is smaller than a fingertip. Links inside a sentence follow the text; an input counts with its label. */
const small = () => {
  const at = (e) => (e.matches('input') && e.closest('label')) || e,
    out = new Set();
  for (const e of document.querySelectorAll('#ui button, #ui select, #ui input, #ui summary, #ui a[href]')) {
    const b = at(e).getBoundingClientRect(),
      s = getComputedStyle(at(e));
    if (!b.width || !at(e).checkVisibility() || s.visibility === 'hidden' || s.opacity === '0' || e.closest('.sr'))
      continue;
    if (e.matches('p a, p button.link, li a, td a, dd a, p .link, input[type=range]')) continue;
    if (Math.min(b.width, b.height) < 43.5)
      out.add(
        `${e.className || e.tagName}「${(e.textContent || e.title || '').trim().slice(0, 8)}」${Math.round(b.width)}×${Math.round(b.height)}`,
      );
  }
  return [...out];
};
/** Sizes of the letters in view, in px. */
const sizes = () => {
  const out = new Set(),
    walk = document.createTreeWalker(document.querySelector('#ui'), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement;
    if (walk.currentNode.data.trim() && e.checkVisibility() && !e.closest('svg, canvas'))
      out.add(parseFloat(getComputedStyle(e).fontSize));
  }
  return [...out].sort((a, b) => a - b);
};
/** Whether the first of these stands wholly in view, and how far down it begins, as a share of the page it is in. */
const seen = (q) => {
  const e = document.querySelector(q);
  if (!e) return null;
  const b = e.getBoundingClientRect(),
    box = document.querySelector('.panel').getBoundingClientRect(),
    nav = document.querySelector('.nav').getBoundingClientRect(),
    end = nav.width > nav.height ? Math.min(nav.top, innerHeight) : innerHeight;
  return {
    in: b.height > 0 && b.top >= 0 && b.bottom <= end + 1,
    down: Math.round(((b.top - box.top) / box.height) * 100),
  };
};
/** The seven aims of docs/v2/ui.md, on a phone and on a desktop. */
export async function measure(p, ok) {
  const no = { value: '' };
  for (const [name, d] of [
    ['手機', PHONE],
    ['電腦', DESK],
  ]) {
    const phone = d.mobile,
      all = new Set();
    await p.send('Emulation.setDeviceMetricsOverride', {
      width: d.w,
      height: d.h,
      deviceScaleFactor: d.dpr,
      mobile: phone,
    });
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 1 });
    const look = async (page) => {
      for (const s of await p.ev(sizes)) all.add(s);
      if (!phone) return;
      const l = await p.ev(small);
      ok(`${page}：可以按的都有 44`, !l.length, l.slice(0, 6).join('、'));
    };
    await p.open(noon);
    await sleep(900);
    const home = await p.ev(covered);
    ok(`${name}首頁蓋住的地圖不超過 25%`, home <= 25, `${home}%`);
    await look('首頁');
    no.value ||= await p.ev(find, day, 'emu3000');
    await p.open(`${noon}&train=${no.value}`);
    await sleep(900);
    const page = await p.ev(covered);
    ok(`${name}開著班次時蓋住的地圖不超過 60%`, page <= 60, `${page}%`);
    ok(`${name}班次頁第一眼看到月台`, (await p.ev(seen, '.now-plat'))?.in);
    await look('班次');
    await p.ev(() => document.querySelectorAll('.parts button')[1].click());
    await look('車輛與編組');
    await p.ev(() => document.querySelectorAll('.parts button')[2].click());
    await look('運轉');
    await p.ev(() => document.querySelectorAll('.parts button')[0].click());
    await p.open(`${noon}&station=1000`);
    await sleep(700);
    const first = await p.ev(seen, '.station .board tbody tr');
    ok(`${name}車站頁的第一班車在前 30%`, first?.in && first.down <= 30, `${first?.down}%`);
    await look('車站');
    await p.open(`${noon}&trip=1000-7000`);
    await p.until(() => document.querySelectorAll('.trips li').length > 1, 8000);
    await sleep(500);
    const trip = await p.ev(seen, '.trips li');
    ok(`${name}乘車查詢的第一個結果不用捲動`, trip?.in, `${trip?.down}%`);
    await look('乘車查詢');
    await p.ev(() => document.querySelector('.terms').click());
    await look('乘車條件');
    for (const [q, page] of [
      ['stations', '車站清單'],
      ['hub', '鐵道迷'],
      ['special', '今日特殊車'],
      ['spot', '拍車助手'],
    ]) {
      await p.open(`${noon}&open=${q}`);
      await sleep(500);
      await look(page);
    }
    ok(`${name}字級不超過 6 種`, all.size <= 6, [...all].sort((a, b) => a - b).join('、'));
  }
}
