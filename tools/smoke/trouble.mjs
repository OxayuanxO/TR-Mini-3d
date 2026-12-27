import { sleep } from '../browser.mjs';
import { ANSWER, day, find, title } from './shared.mjs';

/** Trouble on the line, with made-up answers in the place of TDX: nobody has said anything, then TRA's news has it, then an ordinary day. */
export async function trouble(p, ok) {
  const at = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00+08:00`);
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `{ const N = Date.now.bind(Date), D = Date, add = ${at} - N(); globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
    const real = fetch, stage = () => localStorage.getItem('stage');
    ${ANSWER}
    const board = () => { const a = window.__app, l = a.data.net.data.lines.map((x) => x.stops.map(([c]) => c)).find((x) => x.includes('4120') && x.includes('4150')), i = l.indexOf('4120'), near = new Set(l.slice(Math.max(0, i - 5), i + 10)), spot = (late) => new Map(a.data.active(a.clock.date, a.clock.sec, () => late).map((x) => [x.run.train.no, x.run.train.calls[x.where.kind === 'run' ? x.where.from : x.where.at].c])), now = spot(0), then = spot(2700);
      return [...new Set([...now.keys(), ...then.keys()])].map((no) => { const late = stage() !== 'calm' && near.has(then.get(no)); return [no, late ? then.get(no) : now.get(no), 2, late ? 45 : 0, Date.now() - 60e3]; }).filter((x) => x[1]); };
    const NEWS = { id: 'n1', title: '今日 999次自強號柳營站內西線行車事故說明', text: '今日11：20  999次(3000型自強號)於柳營站內西線(K322+700處)第9車轉向架出軌，目前以東線單線雙向行車，本次事故無旅客受傷。', url: 'https://www.trc.com.tw/', at: Math.round(Date.now() / 1000) - 1800 };
    const OVER = { ...NEWS, id: 'n2', title: '今日 999次自強號柳營站內西線行車事故，經臺鐵公司全力搶修，於11時40分恢復雙線通車', text: '一. 發生時間：' + (new D(Date.now() + 288e5).getUTCFullYear() - 1911) + '年' + (new D(Date.now() + 288e5).getUTCMonth() + 1) + '月' + new D(Date.now() + 288e5).getUTCDate() + '日09時20分\\n二. 發生地點：縱貫線(新營=林鳳營間)\\n三. 11時40分恢復雙線通車。', at: Math.round(Date.now() / 1000) - 1200 };
    const LINE = { line: '西部幹線', place: '新營-林鳳營', text: '受999次出軌事故影響，臺鐵自11：20起，新營站至林鳳營站間南下/北上列車以東正線單線行車，敬請見諒！', expect: '評估中', level: '列車延誤', at: Math.round(Date.now() / 1000) - 2400 };
    window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(Date.now()).toUTCString() } }); if (!s.includes('/api/')) return real(u, o);
      if (s.includes('/api/train/')) return new Response(JSON.stringify({ v: 1, state: 'none', page: null }));
      const st = stage(); return answer(board(), { news: st === 'over' ? [OVER, NEWS] : st === 'news' || st === 'both' ? [NEWS] : [], lines: st === 'both' ? [LINE] : [], hints: st === 'both' ? [{ from: 'warning', kind: '強風特報', text: '新竹沿海有強風', at: Math.round(Date.now() / 1000) - 600 }] : [] }); };
    try { localStorage.removeItem('tra-last'); } catch {} }`,
  });
  const stage = async (name) => {
      await p.ev((n) => localStorage.setItem('stage', n), name);
      await p.open('');
      return p.until(() => window.__app.control.active() && !!window.__app.control.notices, 15_000);
    },
    bar = () =>
      document.querySelector('.notices')?.hidden === false ? document.querySelector('.notices').textContent : '',
    key = () => {
      const b = document.querySelector('.late-key');
      return b.hidden ? '沒有按鈕' : b.textContent;
    },
    line = () => {
      const all = [...document.querySelectorAll('.keys .key')].filter((b) => b.getClientRects().length);
      return [
        ...new Set(all.map((b) => [b.getBoundingClientRect().right, b.offsetWidth].map(Math.round).join('/'))),
      ].join();
    };
  await p.open('');
  ok('沒有公告時', await stage('quiet'));
  ok(
    '多班車大幅誤點會說',
    await p.until(() => /大幅誤點/.test(document.querySelector('.notices')?.textContent ?? ''), 6000),
    await p.ev(bar),
  );
  ok(
    '誤點按鈕有數字',
    await p.until(() => /^[4-9]$|^\d\d$/.test(document.querySelector('.late-key').textContent), 3000),
    await p.ev(key),
  );
  ok('右邊的按鈕對齊', !(await p.ev(line)).includes(','), await p.ev(line));
  await p.ev(() => document.querySelector('.notices button').click());
  ok(
    '還沒有公告時，列出接下來會開進去的車',
    await p.until(
      () => /一個半小時內會開到這裡的車/.test(document.querySelector('.panel:not([hidden])')?.textContent ?? ''),
      3000,
    ),
  );
  await sleep(400);
  await p.shot('trouble-before');
  const ahead = await p.ev(() => {
    const { control: c } = window.__app;
    for (const s of c.suspects()) {
      const x = c.told.into(s)[0];
      if (x) return (window.__app.selectRun(x.run), x.run.train.no);
    }
    return '';
  });
  ok(
    '那些車的卡片會提醒',
    !!ahead &&
      (await p.until(
        () => /前方有狀況.*臺鐵還沒發公告/.test(document.querySelector('.panel')?.textContent ?? ''),
        3000,
      )),
    ahead,
  );
  await p.shot('trouble-ahead');
  await p.ev(() => window.__app.close());
  await p.ev(() => document.querySelector('.late-key').click());
  ok(
    '誤點列車清單',
    await p.until(
      () =>
        document.querySelector('.panel:not([hidden]) h2')?.textContent === '誤點列車' &&
        document.querySelectorAll('.late-list button').length >= 4,
      3000,
    ),
  );
  await p.ev(() => window.__app.map.jumpTo({ center: window.__app.data.net.stations.get('4120').p, zoom: 9.6 }));
  await sleep(900);
  await p.shot('trouble-late');
  await p.ev(() => document.querySelector('.late-key').click());
  ok('再按一次關閉', await p.until(() => document.querySelector('.panel').hidden, 2000));
  ok('臺鐵最新消息', await stage('news'));
  ok(
    '消息寫在最上面',
    await p.until(() => /單線行車.*柳營/.test(document.querySelector('.notices')?.textContent ?? ''), 6000),
    await p.ev(bar),
  );
  ok('同一處不再另外說', !/大幅誤點/.test(await p.ev(bar)));
  ok(
    '改走另一條正線',
    (await p.ev(() => {
      const t = [...window.__app.control.incidents.turned()],
        n = (x) =>
          x
            .split('>')
            .map((c) => window.__app.name(c))
            .join('往');
      return t.map(n).sort().join('、');
    })) === ['林鳳營往柳營', '柳營往新營'].sort().join('、'),
    await p.ev(() => [...window.__app.control.incidents.turned()].join()),
  );
  await p.ev(() => document.querySelector('.notices button').click());
  ok(
    '說明還沒恢復',
    await p.until(() => /還沒說是否恢復/.test(document.querySelector('.panel:not([hidden])')?.textContent ?? ''), 3000),
  );
  await sleep(500);
  await p.shot('trouble-news');
  ok('官網與消息說的是同一件事', await stage('both'));
  ok(
    '同一件事只列一則',
    await p.until(
      () => window.__app.control.current().length === 1 && window.__app.control.current()[0].said.length === 2,
      6000,
    ),
    await p.ev(() =>
      window.__app.control
        .current()
        .map((a) => a.title)
        .join('；'),
    ),
  );
  await p.until(() => /單線行車/.test(document.querySelector('.notices')?.textContent ?? ''), 6000);
  await p.ev(() => document.querySelector('.notices button').click());
  ok(
    '兩個來源的原文都看得到',
    await p.until(() => {
      const t = document.querySelector('.panel:not([hidden])')?.textContent ?? '';
      return (
        /臺鐵路線運行狀態/.test(t) &&
        /臺鐵最新消息/.test(t) &&
        /轉向架出軌/.test(t) &&
        /東正線單線行車/.test(t) &&
        /強風特報/.test(t)
      );
    }, 3000),
  );
  await sleep(500);
  await p.shot('trouble-both');
  ok('恢復通車之後', await stage('over'));
  ok(
    '說還有幾班車晚點',
    await p.until(() => /還有 \d+ 班車晚點.*已恢復/.test(document.querySelector('.notices')?.textContent ?? ''), 6000),
    await p.ev(bar),
  );
  ok('同一件事造成的不再另外說', !/大幅誤點/.test(await p.ev(bar)), await p.ev(bar));
  await p.ev(() => document.querySelector('.notices button').click());
  ok(
    '寫出何時發生、何時恢復、哪些車還在晚',
    await p.until(
      () => /09:20 發生.*11:40 恢復.*恢復後還有 \d+ 班車晚點/.test(document.querySelector('.panel')?.textContent ?? ''),
      3000,
    ),
  );
  await sleep(400);
  await p.shot('trouble-over');
  const next = await p.ev(() => {
    const a = window.__app,
      c = a.control,
      r = a.data.day(a.clock.date).find((x) => c.later(x) && x.train.start > a.clock.sec);
    if (!r) return null;
    a.selectRun(r);
    const l = c.later(r);
    return { no: r.train.no, late: l.late, by: c.reportedMinutes(l.by), road: c.delayOf(r), told: c.lateAt(r, 0) };
  });
  ok(
    '車還沒回來的下一班會晚開',
    !!next && next.late >= 180 && next.by === 45 && next.road === next.late && next.told === 0,
    JSON.stringify(next),
  );
  ok(
    '卡片說明在等哪一班的車',
    await p.until(
      () => /可能晚開.*還在 \d+ 次上.*請照原定時間到站/.test(document.querySelector('.panel')?.textContent ?? ''),
      3000,
    ),
  );
  await p.shot('trouble-next');
  ok('平常日', await stage('calm'));
  await sleep(1200);
  ok(
    '平常日沒有車被說成會晚開',
    await p.ev(() => !window.__app.data.day(window.__app.clock.date).some((r) => window.__app.control.later(r))),
  );
  ok('平常日沒有公告列', (await p.ev(bar)) === '', await p.ev(bar));
  ok(
    '平常日誤點是 0',
    (await p.ev(key)) === '0' && (await p.ev(() => document.querySelector('.late-key b').hidden)),
    await p.ev(key),
  );
}
