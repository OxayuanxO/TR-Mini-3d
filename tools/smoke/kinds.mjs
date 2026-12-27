import { ANSWER, day } from './shared.mjs';
import { told, WORLD } from './world.mjs';

/**
 * Troubles of every kind, on every line, told in different ways and ending in different ways: the site must do for each what it does for the one it was built on.
 * The trains are held before the place by a small simulation, let through one behind the other when it is over, and pass their delay on to the next train with the
 * same cars. The board and the notices of the page come from that, so what it should say is known.
 * `how`: shut = nothing gets through, single = one track, slow = everything takes longer. `ends`: said = the notice says it is over, said-gone = and is then
 * taken down, gone = taken down without a word, news = only TRA's news tells of it.
 */
export const KINDS = [
  {
    id: '東部幹線 死傷事故，公告直接撤下',
    a: '瑞穗',
    b: '玉里',
    how: 'shut',
    from: 550,
    min: 100,
    by: 'lines',
    ends: 'gone',
    why: '平交道死傷事故',
  },
  {
    id: '宜蘭線 落石，說恢復後撤下',
    a: '貢寮',
    b: '頭城',
    how: 'shut',
    from: 500,
    min: 90,
    by: 'lines',
    ends: 'said-gone',
    why: '落石',
  },
  {
    id: '縱貫線 電車線斷落，只有 TDX',
    a: '桃園',
    b: '中壢',
    how: 'shut',
    from: 1010,
    min: 70,
    by: 'alerts',
    ends: 'said',
    why: '電車線斷落',
  },
  {
    id: '海線 號誌故障慢行',
    a: '通霄',
    b: '大甲',
    how: 'slow',
    from: 600,
    min: 120,
    by: 'lines',
    ends: 'gone',
    why: '號誌故障',
  },
  {
    id: '屏東線 單線行車，只有最新消息',
    a: '九曲堂',
    b: '屏東',
    how: 'single',
    from: 440,
    min: 110,
    by: 'news',
    ends: 'news',
    why: '列車與汽車碰撞',
  },
  {
    id: '南迴線 土石流',
    a: '大武',
    b: '太麻里',
    how: 'shut',
    from: 700,
    min: 240,
    by: 'lines',
    ends: 'said',
    why: '土石流入侵路線',
  },
  {
    id: '只寫一站的車輛故障',
    a: '彰化',
    b: '彰化',
    how: 'shut',
    from: 470,
    min: 60,
    by: 'lines',
    ends: 'gone',
    why: '站內車輛故障',
  },
  {
    id: '臺北地下段 跨過半夜',
    a: '松山',
    b: '汐止',
    how: 'shut',
    from: 1330,
    min: 95,
    by: 'lines',
    ends: 'said-gone',
    why: '電力故障',
  },
  { id: '內灣線 倒木', a: '竹東', b: '內灣', how: 'shut', from: 560, min: 150, by: 'lines', ends: 'said', why: '倒木' },
  {
    id: '縱貫線 平交道事故，公告直接撤下',
    a: '樹林',
    b: '鶯歌',
    how: 'shut',
    from: 1040,
    min: 75,
    by: 'lines',
    ends: 'gone',
    why: '平交道死傷事故',
  },
  {
    id: '山線 單線行車，說恢復後撤下',
    a: '豐原',
    b: '后里',
    how: 'single',
    from: 960,
    min: 110,
    by: 'lines',
    ends: 'said-gone',
    why: '車輛故障',
  },
  {
    id: '兩處同時出事',
    a: '猴硐',
    b: '雙溪',
    how: 'shut',
    from: 620,
    min: 80,
    by: 'lines',
    ends: 'gone',
    why: '落石',
    also: { a: '新營', b: '善化', how: 'single', from: 630, min: 65, by: 'lines', ends: 'said', why: '車輛故障' },
  },
  {
    id: '地震後慢行巡查',
    a: '花蓮',
    b: '宜蘭',
    how: 'slow',
    from: 780,
    min: 120,
    by: 'news',
    ends: 'news',
    why: '地震',
  },
];

/** Goes through each of them from before anyone has spoken until the last train is on time again, and hands over what the page made of every step. */
export async function walk(p, each, only = KINDS) {
  const midnight = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T00:00:00+08:00`);
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.protocol.startsWith('http')) { const N = Date.now.bind(Date), D = Date, perf = performance.now.bind(performance); let at = Number(localStorage.getItem('at') ?? ${midnight + 9 * 3600e3}), t0 = N(), ahead = 0;
    const now = () => at + N() - t0; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    const raf = requestAnimationFrame.bind(window); performance.now = () => perf() + ahead; window.requestAnimationFrame = (f) => raf(() => f(performance.now()));
    window.__to = (ms) => { ahead += ms - now(); at = ms; t0 = N(); };
    window.__say = {}; window.__rows = [];
    ${ANSWER} ${WORLD}
    const real = fetch; window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(now()).toUTCString() } }); if (!s.includes('/api/')) return real(u, o);
      if (s.includes('/api/train/')) return new Response(JSON.stringify({ v: 1, state: 'none', page: null }));
      return answer(window.__rows, window.__say); };
    try { localStorage.removeItem('tra-last'); } catch {} }`,
  });
  await p.open(''); // the clock of a page is set before it starts: only a page of the site can keep it for the next one
  for (const k of only) {
    await p.ev((at) => localStorage.setItem('at', String(at)), midnight + (k.from - 5) * 60_000);
    await p.open('');
    await p.until(() => window.__app.control.active(), 8000);
    const [codes, line] = await p.ev(
      (k) => {
        window.__k = window.__world(k);
        const { net } = window.__app.data,
          code = (n) => [...net.stations].find(([, s]) => s.n === n)[0],
          c = [code(k.a), code(k.b)];
        return [c, net.data.lines.find((l) => c.every((x) => l.stops.some(([s]) => s === x))).name.replace(/ .*/, '')];
      },
      { ...k, date: day },
    );
    Object.assign(k, { codes, line });
    if (k.also) k.also.line = '西部幹線';
    /** Goes on to this minute, asking on the way as the page does. */
    let was = k.from - 5;
    const to = async (min) => {
      const steps = [];
      for (let m = was + 3; m < min; m += 3) if (min < k.from + 25) steps.push(m); // before anyone has spoken it is only from board to board that a train is seen to stand still
      for (const m of [...steps, min]) {
        await p.ev(
          async (ms, sec, say) => {
            window.__to(ms);
            const { rows, hit } = window.__k.board(sec);
            window.__rows = rows.map(([no, st, s, d, seen]) => [no, st, s, d, ms - (sec - seen) * 1000 - 5000]);
            window.__hit = [...hit];
            window.__say = say;
            const a = window.__app,
              fresh = () => a.control.notices?.got > ms - 6000 && (!rows.length || a.liveState?.at > ms - 6000); // no trains, no board
            for (let i = 0; i < 400 && !fresh(); i++) {
              if (i % 20 === 0) a.control.again();
              a.clock.tick(performance.now());
              a.control.frame(performance.now());
              await new Promise((r) => setTimeout(r, 10));
            }
            if (!fresh()) throw new Error('the page does not take the answer');
          },
          midnight + m * 60_000,
          m * 60,
          told(k, m, midnight),
        );
      }
      was = min;
      await p.until(() => (window.__app.clock.live, true), 500);
      return p.ev(async () => {
        await new Promise((r) => setTimeout(r, 700));
        const a = window.__app,
          c = a.control,
          hit = new Set(window.__hit),
          of = c.current().map((e) => c.wake.of(e).map((x) => x.run.train.no)),
          got = new Set(of.flat()),
          w = window.__k,
          wait = a.data
            .day(a.clock.date)
            .filter((r) => c.later(r))
            .map((r) => [r.train.no, c.later(r).late / 60, (w.cars.get(r.train.no) ?? 0) / 60]);
        return {
          bar:
            document.querySelector('.notices')?.hidden === false ? document.querySelector('.notices').textContent : '',
          events: c.current().map(
            (e) =>
              `${e.title.slice(0, 24)}/${e.impact}${e.gone ? '/撤下' : ''} ${c.incidents
                .where(e)
                .map((w) => `${a.name(w[0])}-${a.name(w.at(-1))}`)
                .join('+')}`,
          ),
          hit: hit.size,
          got: got.size,
          missed: [...hit].filter((n) => !got.has(n)),
          wrong: [...got].filter((n) => !hit.has(n)),
          jams: c.jams().map((j) => `${a.name(j.where[0])}-${a.name(j.where.at(-1))} ${j.runs.length}`),
          stalls: c.stalls().map((j) => `${j.where.map((x) => a.name(x)).join('、')} ${j.runs.length}`),
          into: c.suspects().map((s) => c.told.into(s).length),
          wait,
          impact: c.current().map((e) => e.impact),
          // whether the trains of one place are laid to another
          mixed: w.second
            ? of.filter(
                (l) => l.some((no) => hit.has(no) && w.second(no)) && l.some((no) => hit.has(no) && !w.second(no)),
              ).length
            : 0,
          // late trains with an hour or more to go, those that make up time on the way, those whose card says so, and the ones that do though they still have to get through
          ...(() => {
            const far = a.data
                .active(a.clock.date, a.clock.sec, a.delayOf)
                .map((x) => x.run)
                .filter((r) => (c.reportedMinutes(r) ?? 0) >= 10 && r.train.end - c.secOf(r) > 3600),
              wins = far.filter((r) => c.lateAt(r, r.train.calls.length - 1) / 60 < c.reportedMinutes(r)),
              // one that has to wait for others on its way loses there what it wins back elsewhere
              waits = far.filter((r) => !wins.includes(r) && c.fleet.course(r)?.waits.length);
            return {
              far: far.length,
              wins: wins.length,
              waits: waits.length,
              card: far.filter((r) => c.winsBack(r)).length,
              bound: wins.filter((r) => c.incidents.meet(r)).map((r) => r.train.no),
            };
          })(),
          held: a.data.active(a.clock.date, a.clock.sec, a.delayOf).filter(({ run }) => c.held(run)).length,
        };
      });
    };
    const end = k.from + k.min;
    const seen = {
      before: await to(k.from + 22),
      during: await to(Math.min(k.from + 50, end - 5)),
      after: await to(end + 20),
      later: await to(end + 60),
      calm: await to(end + 420),
    };
    await each(k, seen, p);
  }
}

const IMPACT = { shut: 'blocked', single: 'single', slow: 'slow' };
/** What holds for every one of them. A train that has just left the board may still be counted: one is let pass. */
const judge = (ok) => (k, s) => {
  const n = k.also ? 2 : 1,
    say = (x) =>
      `該算 ${x.hit}，算到 ${x.got}${x.missed.length ? `，漏 ${x.missed.slice(0, 6)}` : ''}${x.wrong.length ? `，多 ${x.wrong.slice(0, 6)}` : ''}${x.mixed ? `，混在一起 ${x.mixed}` : ''}${x.jams.length ? `，另列 ${x.jams}` : ''}`,
    right = (x) => !x.missed.length && x.wrong.length <= 1 && !x.mixed;
  ok(
    `${k.id}：公告前`,
    !s.before.events.length &&
      (s.before.hit < 3 || (/停滯|大誤點/.test(s.before.bar) && s.before.into.some((x) => x > 0))),
    s.before.bar.slice(0, 40) || `只有 ${s.before.hit} 班車受影響，不列`,
  );
  ok(
    `${k.id}：事故當下`,
    s.during.events.length === n && s.during.impact.includes(IMPACT[k.how]) && right(s.during),
    `${s.during.events.join('；')}，${say(s.during)}`,
  );
  for (const [w, x] of [
    ['恢復後 20 分', s.after],
    ['恢復後 1 小時', s.later],
  ])
    ok(
      `${k.id}：${w}`,
      right(x) &&
        !x.jams.length &&
        (x.hit < 4 ||
          (x.impact.includes('restored') && /仍有誤點/.test(x.bar)) ||
          // taken down without a word: it takes some trains to come through until it is known
          (k.ends === 'gone' && x === s.after && /公告撤下/.test(x.bar))) &&
        !(k.ends === 'gone' && !k.also && /已恢復/.test(x.bar.split('共')[0])),
      `${x.bar.slice(0, 40)}，${say(x)}`,
    );
  ok(
    `${k.id}：還沒通過的車不追，恢復後開始追`,
    !s.during.bound.length && (s.later.far < 4 || s.later.wins + s.later.waits >= s.later.far * 0.75),
    `恢復後 20 分 ${s.after.wins}/${s.after.far} 班在追，1 小時 ${s.later.wins}/${s.later.far} 班，另有 ${s.later.waits} 班途中要等別班車，其中 ${s.later.card} 班一小時內追回 2 分以上${s.during.bound.length ? `；還沒通過就追：${s.during.bound}` : ''}`,
  );
  ok(
    `${k.id}：都準點後收起來`,
    s.calm.hit > 0 || !s.calm.events.length,
    s.calm.hit ? `還有 ${s.calm.hit} 班` : s.calm.events.join(),
  );
};
/** A third each, so that they can run side by side. */
export const [kinds1, kinds2, kinds3] = [0, 1, 2].map(
  (i) => (p, ok) =>
    walk(
      p,
      judge(ok),
      KINDS.filter((_, n) => n % 3 === i),
    ),
);
