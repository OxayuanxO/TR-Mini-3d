// A made-up world for the tests of the page: where every train would be, and what TRA would say, if something had happened somewhere.
/** Runs inside the page: where every train is at `now` (minutes of the day `date`), and how late, if this had happened. */
export const WORLD = `
  window.__one = (k, shun = new Set()) => {
    const a = window.__app, { net, day: dayOf } = a.data, runs = a.data.day(k.date), code = (n) => [...net.stations].find(([, s]) => s.n === n)[0], A = code(k.a), B = code(k.b);
    const line = net.data.lines.map((l) => l.stops.map(([c]) => c)).find((l) => l.includes(A) && l.includes(B)), i = line.indexOf(A), j = line.indexOf(B);
    // one station by itself: the trouble is between it and the next ones
    const zone = new Set(A === B ? line.slice(Math.max(0, i - 1), i + 2) : line.slice(Math.min(i, j), Math.max(i, j) + 1));
    const t0 = k.from * 60, t1 = (k.from + k.min) * 60, late = new Map(), cars = new Map(), hit = new Set(), at = new Map();
    const lead = (end, d, dep) => { const gap = dep - end, by = d - gap + Math.min(360, gap); return gap >= 0 && by >= 180 && by <= 3600 ? Math.round(by / 60) * 60 : 0; };
    const all = [...runs].sort((x, y) => x.train.start - y.train.start);
    for (let turn = 0; turn < 3; turn++) {
      const free = { 1: 0, '-1': 0 };
      for (const r of all) { const m = a.data.mate(r, -1); cars.set(r.train.no, m?.sure ? lead(m.run.train.end, total(m.run), r.train.start) : 0); }
      const queue = all.flatMap((r) => { const c = r.train.calls, own = cars.get(r.train.no), z = c.map((x) => zone.has(x.c)); let p = c.findIndex((x, n) => z[n] && z[n + 1] && x.dep + own >= t0); return p < 0 ? [] : [{ r, p, due: c[p].dep + own, way: Math.sign(line.indexOf(c[p + 1].c) - line.indexOf(c[p].c)) }]; }).sort((x, y) => x.due - y.due);
      at.clear(); late.clear();
      for (const { r, p, due, way } of queue) {
        let go = due;
        if (k.how === 'slow') { if (due < t1) go = due + 18 * 60; }
        else { if (due < t1) go = k.how === 'shut' ? t1 : due; const gap = due < t1 && k.how === 'single' ? 13 * 60 : 4 * 60, w = k.how === 'single' && due < t1 ? 1 : way; go = Math.max(go, free[w]); free[w] = go + gap; }
        if (go > due) { late.set(r.train.no, go - due); at.set(r.train.no, p); }
      }
    }
    function total(r) { return (cars.get(r.train.no) ?? 0) + (late.get(r.train.no) ?? 0); }
    // some trains are late for reasons of their own, far from it
    const own = (r) => (Number(r.train.no) % 13 === 0 && !r.train.calls.some((c) => zone.has(c.c) || shun.has(c.c)) && !cars.get(r.train.no) ? 12 * 60 : 0);
    return { zone, late, cars, t0, t1, board(now) {
      const rows = [], hit = new Set();
      for (const r of all) {
        const c = r.train.calls, no = r.train.no, first = (cars.get(no) ?? 0) + own(r), p = at.get(no) ?? 1e9, more = late.get(no) ?? 0;
        if (now < c[0].dep + first || (now >= c.at(-1).arr + first + (p < 1e9 ? more : 0))) continue;
        const held = p < 1e9 && now >= c[p].dep + first && now < c[p].dep + first + more;
        if (held) { const d = Math.floor((now - c[p].dep) / 60); rows.push([no, c[p].c, 1, d, now]); if (d >= 10) hit.add(no); continue; }
        let n = 0; for (let q = 0; q < c.length; q++) if (c[q].dep + first + (q >= p ? more : 0) <= now) n = q;
        const x = c[n + 1]; if (x && x.arr + first + (n + 1 >= p ? more : 0) <= now) { const d = Math.floor((first + (n + 1 > p ? more : 0)) / 60); rows.push([no, x.c, 1, d, now]); if (d >= 10 && !own(r)) hit.add(no); continue; } // stands there as planned
        const d = Math.floor((first + (n >= p ? more : 0)) / 60);
        rows.push([no, c[n].c, 2, d, c[n].dep + d * 60]); if (d >= 10 && !own(r)) hit.add(no);
      }
      return { rows, hit };
    } };
  };
  // two at once, far apart: each train goes by the one that holds it up
  window.__world = (k) => {
    if (!k.also) return window.__one(k);
    const y = window.__one({ ...k.also, date: k.date }), x = window.__one(k, y.zone), touched = (w, no) => (w.late.get(no) ?? 0) + (w.cars.get(no) ?? 0) > 0, second = (no) => !touched(x, no) && touched(y, no);
    return { ...x, second, cars: { get: (no) => (second(no) ? y : x).cars.get(no) }, board(now) {
      const p = x.board(now), q = y.board(now);
      return { rows: [...p.rows.filter(([no]) => !second(no)), ...q.rows.filter(([no]) => second(no))], hit: new Set([...[...p.hit].filter((no) => !second(no)), ...[...q.hit].filter((no) => second(no))]) };
    } };
  };`;

const pad = (n) => String(n).padStart(2, '0'),
  hm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
/** What TRA says at this minute, in its own manner of speaking. */
export function told(k, now, midnight) {
  if (k.also) {
    const { also, ...first } = k,
      a = told(first, now, midnight),
      b = told(also, now, midnight);
    return { lines: [...(a.lines ?? []), ...(b.lines ?? [])] };
  }
  const over = k.from + k.min,
    s = (m) => midnight / 1000 + m * 60,
    place = k.a === k.b ? `${k.a}站` : `${k.a}站至${k.b}站間`,
    pair = k.a === k.b ? k.a : `${k.a}=${k.b}間`,
    state = { shut: '路線不通', single: '以東正線單線雙向行車', slow: '列車限速慢行' }[k.how],
    [y, m, d] = new Date(midnight + 288e5).toISOString().slice(0, 10).split('-').map(Number);
  if (now < k.from + 25) return {}; // nobody has said anything yet
  const done = now >= over + 4,
    down = k.ends.endsWith('gone') && now >= over + (k.ends === 'gone' ? 4 : 30),
    first = `受${pair}${k.why}影響，臺鐵自${hm(k.from)}起，${place}南下/北上${state === '列車限速慢行' ? '' : '列車'}${state}，列車有延誤情形，敬請見諒！`,
    after = `受${pair}${k.why}影響，臺鐵自${hm(over)}起，${pair}已恢復正常行車，部分列車仍有延誤。`,
    finished = done && k.ends !== 'gone';
  if (k.by === 'news') {
    const head = {
      id: 'n1',
      url: 'https://www.trc.com.tw/',
      at: s(k.from + 25),
      title: `今日${pair}${k.why}事故說明`,
      text: `今日${hm(k.from)}於${pair}發生${k.why}，目前${state}，本公司已派員處理。`,
    };
    return {
      news: done
        ? [
            {
              ...head,
              id: 'n2',
              at: s(over + 4),
              title: `今日${pair}${k.why}，經搶修於${hm(over)}恢復正常行車`,
              text: `一. 發生時間：${y - 1911}年${m}月${d}日${hm(k.from)}\n二. 發生地點：${pair}\n三. ${hm(over)}恢復正常行車。`,
            },
            head,
          ]
        : [head],
    };
  }
  if (k.by === 'alerts') {
    const iso = (t) => new Date(s(t) * 1000 + 288e5).toISOString().slice(0, 19) + '+08:00';
    return {
      alerts: [
        {
          AlertID: 'x',
          Title: k.why,
          Description: finished ? after : first,
          Status: 2,
          Level: 3,
          Effect: '254',
          Direction: 2,
          StartTime: iso(k.from + 25),
          EndTime: iso(1439),
          PublishTime: iso(k.from + 25),
          UpdateTime: iso(finished ? over + 4 : k.from + 25),
          Scope: {
            Stations: [],
            Lines: [],
            Trains: [],
            LineSections: [
              {
                LineID: 'WL',
                StartingStationID: k.codes[0],
                StartingStationName: k.a,
                EndingStationID: k.codes[1],
                EndingStationName: k.b,
                Description: '',
              },
            ],
          },
        },
      ],
    };
  }
  return {
    lines: [
      {
        line: k.line,
        place: k.a === k.b ? k.a : `${k.a}-${k.b}`,
        text: finished ? after : first,
        expect: '評估中',
        level: finished ? '恢復正常' : '列車延誤',
        at: s(finished ? over + 4 : k.from + 25),
        ...(finished ? { first: s(k.from + 25) } : {}),
        ...(down ? { gone: s(over + (k.ends === 'gone' ? 4 : 30)) } : {}),
      },
    ],
  };
}
