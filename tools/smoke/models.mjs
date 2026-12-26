import { sleep } from '../browser.mjs';
import { noon, rows, tool } from './shared.mjs';

export async function models(p, ok) {
  await p.open(noon);
  await tool(p, '車輛圖鑑');
  ok('車輛圖鑑', await p.until(() => document.querySelectorAll('.gallery .set').length > 10, 20_000));
  const n = await p.ev(rows, '.gallery .set');
  let good = 0;
  const bad = [];
  for (let i = 0; i < n; i++) {
    await p.ev((i) => document.querySelectorAll('.gallery .set')[i].click(), i);
    const fine = await p.until(
      (i) => {
        const b = document.querySelectorAll('.gallery .set')[i],
          c = document.querySelector('.gallery canvas.stage'),
          g = document.createElement('canvas');
        g.width = 96;
        g.height = 48;
        const x = g.getContext('2d');
        return (
          b.getAttribute('aria-pressed') === 'true' &&
          new Promise((r) =>
            requestAnimationFrame(() => {
              x.drawImage(c, 0, 0, 96, 48);
              const d = x.getImageData(0, 0, 96, 48).data,
                s = new Set();
              for (let k = 0; k < d.length; k += 4)
                s.add(((d[k] >> 3) << 10) | ((d[k + 1] >> 3) << 5) | (d[k + 2] >> 3));
              r(s.size > 24);
            }),
          )
        );
      },
      9000,
      i,
    );
    if (fine) good++;
    else bad.push(await p.ev((i) => document.querySelectorAll('.gallery .set')[i].textContent, i));
    if (process.env.OUT) {
      await sleep(200);
      await p.shot(`set-${String(i).padStart(2, '0')}`);
    }
  }
  ok(`${n} 組車輛模型都畫得出來`, good === n, bad.join('、'));
  await p.press('夜間', '.gallery');
  await sleep(300);
  await p.press('關閉', '.gallery');
  ok('關閉圖鑑', await p.until(() => !document.querySelector('.gallery'), 2000));
}
export async function guides(p, ok) {
  for (const [part, name, least] of [
    [1, '新手引導', 9],
    [2, '車站與平交道的引導', 6],
  ]) {
    await p.open(`#guide=${part}`);
    ok(name, await p.until(() => !!document.querySelector('.guide h2'), 15_000));
    const seen = [],
      unlit = [];
    for (let i = 0; i < 14 && (await p.ev(() => !!document.querySelector('.guide'))); i++) {
      const t = await p.ev(() => document.querySelector('.guide h2').textContent);
      if (!seen.includes(t)) {
        seen.push(t);
        if (
          !(await p.until(() => !document.querySelector('.guide-spot')?.hidden, t.startsWith('轉一轉') ? 100 : 9000)) &&
          !t.startsWith('轉一轉')
        )
          unlit.push(t);
      }
      await sleep(700);
      await p.shot(`guide-${part}-${seen.length}`);
      await p.ev(() => [...document.querySelectorAll('.guide button')].at(-1)?.click());
      await sleep(500);
    }
    ok(`${name}走完`, seen.length === least && !(await p.ev(() => !!document.querySelector('.guide'))), seen.length);
    ok(`${name}每一步都指得到東西`, !unlit.length, unlit.join('、'));
  }
}
