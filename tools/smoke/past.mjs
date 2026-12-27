import { sleep } from '../browser.mjs';
import { ANSWER, day, dates } from './shared.mjs';
import { note, noteBoard } from '../../shared/ran.ts';

/** Another time than now: a day as it was reported, a day nobody took down, and what is still to come today. Every train of the made-up day is seven minutes late, one breaks off, one did not run. */
export async function past(p, ok) {
  const midnight = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T00:00:00+08:00`),
    LATE = 7;
  await p.open('');
  const runs = await p.ev(
      (d) =>
        window.__app.data
          .day(d)
          .map((r) => [
            r.train.no,
            r.train.end,
            r.train.calls.filter((c) => !c.pass).map((c) => [c.c, Math.round(c.arr), Math.round(c.dep)]),
          ]),
      day,
    ),
    under = runs.filter(([, end, l]) => l[0][2] < 41000 && end > 47000 && l.length > 12),
    [[lost], [off], [usual]] = under,
    hour = {};
  for (let t = 5 * 3600; t < 14 * 3600; t += 300)
    noteBoard(hour, { at: midnight + t * 1000, trains: {}, platforms: {} }, midnight);
  for (const [no, , l] of runs)
    if (no !== off)
      for (const [station, arr, dep] of l.filter((x) => x[1] < (no === lost ? 41400 : 13 * 3600)))
        for (const t of [arr, dep + 50]) note(hour, no, { t: t + LATE * 60, station, status: 2, delay: LATE });
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `{ const N = Date.now.bind(Date), D = Date, add = ${midnight + 14 * 3600e3} - N(); globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
    const real = fetch, RAN = ${JSON.stringify(JSON.stringify({ v: 1, day, hours: { '05': hour }, off: { [off]: ['1000'] } }))};
    ${ANSWER}
    window.__days = [];
    window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(Date.now()).toUTCString() } });
      if (s.includes('ran/index.json')) return new Response('{"days":[]}');
      const d = /api\\/day\\/(\\d{8})/.exec(s)?.[1];
      if (d) { window.__days.push(d); return new Response(d === '${day}' ? RAN : JSON.stringify({ v: 1, day: d, hours: {}, off: {} })); }
      if (!s.includes('/api/')) return real(u, o);
      if (s.includes('/api/train/')) return new Response(JSON.stringify({ v: 1, state: 'none', page: null }));
      const a = window.__app, now = Date.now(); return answer(a.data.active('${day}', 50400, () => 0).map((x) => [x.run.train.no, x.run.train.calls.findLast((c) => c.dep <= 50400 && !c.pass)?.c, 2, 12, now - 60e3]).filter((x) => x[1])); };
    try { localStorage.removeItem('tra-last'); } catch {} }`,
  });
  const words = () => document.querySelector('.freshness').textContent,
    said = (text) => p.until((t) => document.querySelector('.freshness').textContent.includes(t), 12_000, text),
    state = () => {
      const a = window.__app,
        l = a.active(),
        late = l.map((x) => a.control.lateMinutes(x.run)).sort((x, y) => x - y);
      return {
        n: l.length,
        mid: late[Math.floor(late.length / 2)],
        told: l.filter((x) => a.control.reported(x.run)).length,
      };
    },
    panel = () => document.querySelector('.panel:not([hidden])')?.innerText.replace(/\s+/g, ' ') ?? '';
  const at = (d, t, more = '') => p.open(`#d=${d}&t=${t}${more}`);

  await at(day, '11:20:00', `&train=${usual}`);
  ok('往回看用當天的紀錄', await said('當天實際紀錄'), await p.ev(words));
  await sleep(800);
  const then = await p.ev(state);
  ok('列車在當時的位置', then.mid === LATE && then.told > then.n * 0.7, JSON.stringify(then));
  ok('卡片寫當時晚多少', (await p.ev(panel)).includes(`晚 ${LATE} 分`), (await p.ev(panel)).slice(0, 120));
  ok(
    '已經過的站是當時的到開時刻',
    await p.until(() => document.querySelectorAll('.calls ins[title="依臺鐵當時的回報"]').length > 3, 3000),
  );
  ok('沒有行駛的車不畫', await p.ev((no) => !window.__app.active().some((x) => x.run.train.no === no), off));
  await p.shot('past-train');

  await at(day, '11:20:00', '&g=west');
  const lines = () => {
    const d = window.__diagram,
      p = d.pieces.filter(
        (x) => x.run.date === d.date && x.t0 > 32400 && x.t1 < 40000 && !window.__app.control.cancelled(x.run),
      ),
      late = p
        .map((x) => Math.round((x.t0 - x.run.train.calls[x.i[0]][x.i[0] ? 'arr' : 'dep']) / 60))
        .sort((a, b) => a - b);
    return {
      ran: d.ran,
      n: p.length,
      mid: late[Math.floor(late.length / 2)],
      note: document.querySelector('.diagram-note').textContent,
    };
  };
  await said('當天實際紀錄');
  await p.until(() => window.__diagram?.ran, 5000);
  await sleep(400);
  const drawn = await p.ev(lines);
  ok('運行圖照當天的紀錄畫', drawn.ran && drawn.n > 10 && drawn.mid === LATE, JSON.stringify(drawn));
  await p.shot('past-diagram');

  await at(day, '12:10:00', `&train=${lost}`);
  await said('當天實際紀錄');
  ok(
    '紀錄中斷的車會說',
    await p.until(
      () => /之後沒有這班車的回報/.test(document.querySelector('.panel:not([hidden])')?.textContent ?? ''),
      5000,
    ),
    (await p.ev(panel)).slice(0, 120),
  );
  ok('中斷以後不畫', await p.ev((no) => !window.__app.active().some((x) => x.run.train.no === no), lost));

  const none = dates[dates.indexOf(day) - 1];
  await at(none, '11:20:00');
  ok('沒有紀錄的日子說明依時刻表', await said('沒有這段時間的紀錄，依時刻表'), await p.ev(words));
  ok('沒有紀錄就不寫誤點', (await p.ev(state)).mid === 0);

  await at(day, '14:40:00');
  ok('今天還沒到的時間往後推估', await said('依目前誤點往後推估'), await p.ev(words));
  await sleep(500);
  const later = await p.ev(state);
  ok('往後推估帶著目前的誤點', later.mid >= 5 && later.mid <= 13, JSON.stringify(later));
  await p.press('回到現在');
  ok('回到現在', await said('即時誤點'), await p.ev(words));
  await p.shot('past-now');
}
