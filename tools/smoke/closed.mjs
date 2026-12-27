import { sleep } from '../browser.mjs';
import { ANSWER, day } from './shared.mjs';

/**
 * A line is closed for twenty minutes, opens again, and then every answer stops coming; the clock runs sixty times as fast.
 * No train may enter the closed stretch, leave it with a leap, run backwards, or go back to its timetable without news.
 */
export async function closed(p, ok) {
  const at = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00+08:00`);
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.protocol.startsWith('http')) { const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((x) => (window.__still ? window.requestAnimationFrame(f) : f(x + ahead)));
    const N = Date.now.bind(Date), D = Date, t0 = N(); let ahead = Number(localStorage.getItem('ahead') ?? 0);
    const now = () => ${at} + ahead + N() - t0; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    window.__now = () => performance.now() + ahead; window.__run = (ms) => { ahead += ms; localStorage.setItem('ahead', String(ahead)); };
    const real = fetch, stage = () => localStorage.getItem('stage') ?? 'calm';
    // how late each train really is: those that stand before the closed line lose a minute every minute
    const late = JSON.parse(localStorage.getItem('late') ?? '{}'); let last = now();
    const shut = ['4150', '4160', '4170'];
    const spots = (more) => { const a = window.__app, out = new Map(); for (const x of a.data.active(a.clock.date, a.clock.sec, (r) => (late[r.train.no] ?? 0) + more)) out.set(x.run.train.no, x); return out; };
    const step = () => { const dt = (now() - last) / 1000; last = now(); if (stage() === 'shut') for (const [no, x] of spots(0)) { const c = x.run.train.calls, i = x.where.kind === 'run' ? x.where.from : x.where.at, k = c.findIndex((y, j) => j >= i && shut.includes(y.c) && shut.includes(c[j + 1]?.c)); if (k >= 0 && c[k].m - c[i].m < 12000) late[no] = (late[no] ?? 0) + dt; } localStorage.setItem('late', JSON.stringify(late)); };
    window.__late = late;
    ${ANSWER}
    window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(now()).toUTCString() } }); if (!s.includes('/api/')) return real(u, o);
      if (stage() === 'down') return new Response('<html>error 1027</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      step();
      return answer([...spots(0)].map(([no, x]) => [no, x.run.train.calls[x.where.kind === 'run' ? x.where.from : x.where.at].c, x.where.kind === 'run' ? 2 : 1, Math.floor((late[no] ?? 0) / 60)]), { lines: stage() !== 'shut' ? [] : [{ line: '西部幹線', place: '隆田-善化', text: '受隆田=善化間電車線斷落影響，臺鐵自12:00起隆田站至善化站間路線不通，南下/北上列車有延誤情形，敬請見諒！', expect: '評估中', level: '列車延誤', at: ${Math.round(at / 1000)} }] }); };
    try { if (!localStorage.getItem('stage')) localStorage.removeItem('tra-last'); } catch {} }`,
  });
  /** Lets `min` minutes go by a second at a time, asking every minute, and watches every train on the way. */
  const run = (min) =>
    p.ev(async (min) => {
      const a = window.__app,
        shut = ['4150', '4160', '4170'],
        was = (window.__was ??= new Map()),
        out = { into: [], back: [], leap: [], moved: 0, inside: 0 };
      window.__still = true; // no pictures in between, so that nothing moves unseen
      for (let s = 0; s < min * 60; s++) {
        window.__run(1000);
        if (s % 60 === 0) a.control.again();
        await new Promise((r) => setTimeout(r, 0));
        a.clock.tick(window.__now());
        a.control.frame(window.__now());
        let inside = 0;
        for (const x of a.data.active(a.clock.date, a.clock.sec, a.delayOf)) {
          const c = x.run.train.calls,
            w = x.where,
            i = w.kind === 'run' ? w.from : w.at,
            m = w.kind === 'run' ? c[i].m + w.frac * (c[i + 1].m - c[i].m) : c[i].m,
            within = w.kind === 'run' && shut.includes(c[i].c) && shut.includes(c[i + 1].c),
            old = was.get(x.run.key),
            solid = x.solid ?? 1;
          if (within) inside++;
          if (old && old.t > Date.now() - 4000) {
            if (within && !old.within) out.into.push(x.run.train.no);
            if (m < old.m - 1 && solid > 0.1)
              out.back.push(
                `${x.run.train.no} ${new Date(Date.now() + 288e5).toISOString().slice(11, 19)} ${Math.round(old.m)}>${Math.round(m)} ${solid.toFixed(2)}`,
              );
            if (m > old.m + (45 * (Date.now() - old.t)) / 1000 + 5 && solid > 0.1)
              out.leap.push(
                `${x.run.train.no} ${new Date(Date.now() + 288e5).toISOString().slice(11, 19)} ${Math.round(old.m)}>${Math.round(m)} ${solid.toFixed(2)}`,
              );
            if (m > old.m + 1) out.moved++;
          }
          was.set(x.run.key, { m, within, t: Date.now() });
        }
        out.inside = inside;
      }
      window.__still = false;
      return {
        ...out,
        text: document.querySelector('.freshness').title,
        late: Object.fromEntries(
          a.data.active(a.clock.date, a.clock.sec, a.delayOf).map((x) => [x.run.train.no, Math.round(x.delay / 60)]),
        ),
      };
    }, min);
  const say = (l) => [...new Set(l)].slice(0, 6).join('、');
  await p.open('');
  await p.until(() => window.__app?.control.active() && !!window.__app.control.notices, 15_000);
  await run(2);
  await p.ev(() => localStorage.setItem('stage', 'shut'));
  const first = await run(5);
  await p.ev(() => window.__was.clear());
  const shut = await run(15);
  ok('不通的區間沒有車開進去', shut.into.length === 0, say(shut.into));
  const back = Object.values(shut.late).filter((d) => d >= 8).length;
  ok('列車在前面等', back >= 2, `${back} 班，區間內 ${shut.inside} 班`);
  ok('不通時沒有倒退', !first.back.length && !shut.back.length, say([...first.back, ...shut.back]));
  ok('不通時沒有瞬移', !shut.leap.length, say(shut.leap));
  await p.ev(() => window.__app.map.jumpTo({ center: window.__app.data.net.stations.get('4160').p, zoom: 11 }));
  await sleep(600);
  await p.shot('closed');
  await p.ev(() => localStorage.setItem('stage', 'open'));
  const open = await run(15);
  ok('恢復後列車開進去', open.into.length > 0, say(open.into));
  ok('恢復時沒有倒退', !open.back.length, say(open.back));
  ok('恢復時沒有瞬移', !open.leap.length, say(open.leap));
  await p.ev(() => localStorage.setItem('stage', 'down'));
  const down = await run(12),
    slow = Object.entries(down.late).filter(([, d]) => d >= 10);
  ok('斷線有標示', /沿用/.test(down.text), down.text);
  ok('斷線後晚點的車還是晚點', slow.length >= 2 && !down.back.length && !down.leap.length, `${slow.length} 班`);
  const far = await run(25);
  ok('斷線久了改成離線推測', /離線推測/.test(far.text) && !far.back.length && !far.leap.length, far.text);
  await p.open('');
  await p.until(() => !!window.__app?.liveState, 10_000);
  const again = await run(1),
    kept = Object.entries(far.late).filter(([no, d]) => d >= 10 && no in again.late);
  // TRA's last word of each, how late it is foreseen to be at that station, and how late when it comes to the next
  const word = await p.ev(() => {
    const a = window.__app,
      c = a.control,
      runs = new Map(a.active().map((x) => [x.run.train.no, x.run]));
    return Object.fromEntries(
      Object.entries(a.liveState.trains)
        .filter(([no]) => runs.has(no))
        .map(([no, x]) => {
          const r = runs.get(no),
            { calls } = r.train,
            min = (i) => (i < 0 ? NaN : Math.round(c.lateAt(r, i) / 60)),
            t = a.clock.sec - c.delayOf(r);
          return [
            no,
            {
              said: x.delay,
              there: min(calls.findIndex((y) => y.c === x.station)),
              next: min(calls.findIndex((y) => y.arr > t)),
            },
          ];
        }),
    );
  });
  // one that had come to follow a slower train in the meantime starts again from TRA's last word; what it wins back since then is what is foreseen, such as a planned wait that falls away
  ok(
    '斷線時重新整理，晚點的車還是晚點',
    kept.length >= 2 &&
      kept.filter(([no]) => again.late[no] >= 10).length >= 2 &&
      kept.every(([no]) => Math.abs(word[no].there - word[no].said) <= 2 && again.late[no] >= word[no].next - 3),
    kept
      .map(([no, d]) => `${no} ${d}→${again.late[no]}，看板 ${word[no].said}，推算下一站 ${word[no].next}`)
      .join('、'),
  );
}
