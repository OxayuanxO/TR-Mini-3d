// Uses the built site as a visitor would, on a desktop and on a phone: every panel, search, the 3D view, the views from inside a train, all vehicle models, sharing and working offline.
// npm run build, then: npm run smoke [-- desktop|places|models|guides|phone|offline|trouble|closed|extras ...]    OUT=folder keeps pictures. LIVE=address tests a published site instead.
import { existsSync, readFileSync } from 'node:fs';
import { browse, serve, sleep } from './browser.mjs';
const root = new URL('../', import.meta.url).pathname,
  site = process.env.SITE ?? `${root}web/dist/`;
if (!existsSync(`${site}index.html`)) {
  console.error('web/dist is missing: npm run build first');
  process.exit(1);
}
const dates = Object.keys(JSON.parse(readFileSync(`${site}data/timetable.json`, 'utf8')).days).sort(),
  week = (d) => new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T12:00:00Z`).getUTCDay(),
  day = dates.slice(-20).find((d) => week(d) > 1 && week(d) < 5) ?? dates.at(-1),
  noon = `#d=${day}&t=12:00:00`;
const title = () => document.querySelector('.panel:not([hidden]) h2')?.textContent ?? '',
  rows = (q) => document.querySelectorAll(q).length;
/** A train of this kind that is well under way at noon. */
const find = (day, kind) => {
  const a = window.__app;
  return a.data
    .day(day)
    .find((r) => (!kind || r.kind === kind) && r.train.start < 42000 && r.train.end > 46000 && r.train.calls.length > 8)
    ?.train.no;
};

/** Puts an answer of the service together inside the page: rows of [train, station, status, minutes late], and what TRA says. */
const ANSWER = `const clockOf = (ms) => new Date(ms + 288e5).toISOString().slice(11, 19);
      const answer = (rows, more = {}, at = Date.now() - 5e3) => { const s = (ms) => Math.round(ms / 1000), src = (list = []) => ({ at: s(Date.now()), ok: true, list });
        return new Response(JSON.stringify({ v: 1, now: s(Date.now()), next: 30, state: 'live', mode: 'calm', at: s(at), got: s(Date.now()), every: 120, trains: rows.map(([no, station, status, late, seen]) => [no, station, status, late, clockOf(seen ?? at)]), cancels: {}, lines: src(more.lines), news: src(more.news), alerts: src(more.alerts), hints: more.hints ?? [], highSpeed: null, pages: more.pages ?? {} }), { headers: { 'content-type': 'application/json' } }); };`;
const groups = {
  async desktop(p, ok) {
    await p.open(noon);
    ok(
      '列車在跑',
      (await p.ev(
        () => window.__app.data.active(window.__app.clock.date, window.__app.clock.sec, window.__app.delayOf).length,
      )) > 60,
    );
    ok('圖例有車種', (await p.ev(rows, '.legend button')) >= 7);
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
    await p.shot('train');
    await p.ev(() => {
      document.querySelector('.train .switch input, .panel .switch input').click();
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
    /* the new list, not the one it takes the place of */ await p.ev(() =>
      document.querySelector('.trip-main')?.click(),
    );
    ok('行程明細', await p.until(() => document.querySelectorAll('.trip-more:not([hidden]) .ride').length > 0, 4000));
    await p.shot('trip');
    await p.ev(() =>
      window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '臺中').c, {
        fly: false,
      }),
    );
    ok('車站面板', (await p.ev(rows, '.board tbody tr')) > 20);
    await p.ev(() => document.querySelector('.board tbody tr').click());
    ok('從車站點到列車', await p.until(() => /次/.test(document.querySelector('.panel h2')?.textContent ?? ''), 4000));
    ok(
      '返回車站',
      (await p.press('‹ 臺中站', '.panel')) &&
        (await p.until(() => document.querySelector('.panel h2')?.textContent === '臺中站', 3000)),
    );
    await p.ev(() =>
      window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '烏日').c),
    );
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
        /^往菁桐,往八/.test(
          await p.ev(() => [...document.querySelectorAll('.ways b')].map((e) => e.textContent).join()),
        ),
        await p.ev(() => [...document.querySelectorAll('.ways b')].map((e) => e.textContent).join()),
      );
      await open('烏日');
    }
    await p.press('運行圖');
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
    await p.press('運行圖');
    for (const [b, t, q] of [
      ['今日特殊車', '今日特殊車', '.panel .body button'],
      ['拍車助手', '拍車助手', '.panel .spot input'],
      ['待避與交會', '待避與交會', '.yield-panel button'],
      ['改點比較', '改點比較', '.compare input'],
    ]) {
      await p.press(b, '.tools');
      ok(
        b,
        (await p.until((t) => document.querySelector('.panel h2')?.textContent.startsWith(t), 4000, t)) &&
          (await p.until((q) => document.querySelectorAll(q).length > 0, 4000, q)),
      );
      await sleep(300);
      await p.shot(b);
    }
    await p.press('拍車助手', '.tools');
    await p.type('.spot input', '龜山');
    await p.ev(() => document.querySelector('.spot .matches button')?.click());
    ok(
      '拍車助手有結果',
      await p.until(() => document.querySelectorAll('.spot .pass').length > 2, 5000),
      await p.ev(rows, '.spot .pass'),
    );
    await p.press('資料來源與標示說明');
    ok(
      '資料說明',
      (await p.until(() => document.querySelector('.panel h2')?.textContent === '資料說明', 3000)) &&
        (await p.ev(
          () =>
            /OpenStreetMap/.test(document.querySelector('.about').textContent) &&
            /ODbL/.test(document.querySelector('.about').textContent),
        )),
    );
    await p.press('資料狀態');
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
    await p.key('Escape');
    ok('Esc 關閉面板', await p.until(() => document.querySelector('.panel').hidden, 2000));
    await p.press('300 倍速');
    const t0 = await p.ev(() => window.__app.clock.ms);
    await sleep(700);
    ok('加速播放', (await p.ev(() => window.__app.clock.ms)) - t0 > 60_000);
    await p.ev(() => document.querySelector('.play').click());
    const t1 = await p.ev(() => window.__app.clock.ms);
    await sleep(300);
    ok('暫停', (await p.ev(() => window.__app.clock.ms)) === t1);
    await p.press('後一天', '.timebar');
    ok('換一天', (await p.ev(() => window.__app.clock.date)) !== day);
    await p.press('現在', '.timebar');
    ok('回到現在', await p.ev(() => window.__app.clock.live && Math.abs(window.__app.clock.ms - Date.now()) < 2000));
    await p.press('外觀');
    await p.press('深色', '.look-menu');
    ok('深色', await p.until(() => document.documentElement.dataset.theme === 'dark', 2000));
    await sleep(500);
    await p.shot('dark');
    await p.press('省電', '.look-menu');
    ok(
      '省電',
      await p.until(
        () =>
          localStorage.getItem('tra-power') === 'save' &&
          /省電/.test(document.querySelectorAll('.look-menu .note')[1].textContent),
        2000,
      ),
    );
    await p.press('自動', '.look-menu');
    ok('自動', await p.until(() => localStorage.getItem('tra-power') === null, 2000));
    await p.press('淺色', '.look-menu');
    ok('淺色', await p.until(() => document.documentElement.dataset.theme !== 'dark', 2000));
  },
  async places(p, ok) {
    {
      // the displays on the platforms name the trains that use their track next, below the ground too
      await p.open(`${noon}&v=121.51745,25.04795,19.60,60,55`);
      const up = await p.until(
        () =>
          [...(window.__app?.micro?.signsOn.values() ?? [])].filter((f) => f.screen && f.code === '1000').length >= 4,
        15000,
      );
      ok('臺北月台有顯示器', up);
      const wrong = await p.ev(() => {
        const a = window.__app,
          m = a.micro,
          bad = [];
        let n = 0;
        for (const f of m.signsOn.values()) {
          if (!f.screen || !f.code) continue;
          const b = m.feed(f.code, f.track),
            now = a.clock.sec,
            next = [];
          for (const r of a.data.day(a.clock.date)) {
            const k = a.data.tracks(r).k;
            r.train.calls.forEach((c, i, all) => {
              const t = i === all.length - 1 ? c.arr + 30 : c.dep + 4;
              if (c.c === f.code && !c.pass && !c.hold && k[i] === f.track && t >= now && t < now + 5 * 3600)
                next.push([t, r.train.no]);
            });
          }
          next.sort((x, y) => x[0] - y[0]);
          const want = next
              .slice(0, 2)
              .map((x) => x[1])
              .join(),
            got = b.rows.map((r) => r.no).join();
          n++;
          if (want !== got) bad.push(`${f.code}/${f.track} ${got} ≠ ${want}`);
          if (b.rows.some((r) => r.state !== 'none')) bad.push('誤點狀態沒有即時資料');
        }
        return n < 4 ? '顯示器太少' : bad.join('; ');
      });
      ok('顯示器的班次與時刻表一致', wrong === '', wrong);
      await p.shot('platform');
    }
    await p.open(`${noon}&v=120.68650,24.13720,17.20,150,45`);
    ok('3D 載入', await p.until(() => window.__app.micro?.shown.length > 0 && !window.__app.micro.busy, 40_000));
    await sleep(1500);
    await p.shot('taichung');
    const at = await p.ev(() => {
      const m = window.__app.micro;
      for (const s of m.shown) {
        const q = m.screen([s.mid[0], s.mid[1], s.mid[2] + 2]);
        if (q && q.x > 380 && q.x < innerWidth - 80 && q.y > 130 && q.y < innerHeight - 220)
          return { ...q, no: s.a.run.train.no };
      }
      return null;
    });
    if (at) {
      await p.touch(at.x, at.y);
      ok(
        '點 3D 列車',
        await p.until((n) => document.querySelector('.panel:not([hidden]) h2')?.textContent.includes(n), 3000, at.no),
        at.no,
      );
    } else ok('點 3D 列車', false, '畫面裡沒有列車');
    for (const [name, lon, lat] of [
      ['臺北', 121.5168, 25.0478],
      ['高雄', 120.3021, 22.6397],
      ['彰化', 120.5386, 24.0817],
      ['花蓮', 121.6012, 23.9927],
    ]) {
      await p.ev((x, y) => window.__app.map.jumpTo({ center: [x, y], zoom: 18, pitch: 55 }), lon, lat);
      await sleep(300);
      ok(
        `${name} 近看`,
        await p.until(() => {
          const m = window.__app.micro;
          return (
            m.drawn.has(m.nearest) && !m.busy && [...m.drawn.values()].some((d) => d.track.ready > 0)
          ); /* tracks between two stations belong to the one that came first */
        }, 20_000),
        await p.ev(() => {
          const m = window.__app.micro;
          return `${window.__app.name(m.nearest)}${m.busy ? `，還在忙：base ${m.base}，part ${m.part}，queue ${m.queue.length}` : ''}`;
        }),
      );
      await sleep(800);
      await p.shot(`near-${name}`);
    }
    await p.ev(() => {
      const m = window.__app.micro,
        near = m.gates.list
          .map((c) => ({ c, d: Math.hypot(c.p[0] - 120.5386, c.p[1] - 24.0817) }))
          .sort((a, b) => a.d - b.d)[0].c;
      window.__app.selectCrossing(near);
      window.__app.map.jumpTo({ center: near.p, zoom: 18.6, pitch: 50 });
    });
    ok(
      '平交道面板',
      await p.until(() => /平交道|踏切|下一班|放下/.test(document.querySelector('.panel')?.textContent ?? ''), 6000),
      await p.ev(title),
    );
    await sleep(2500);
    await p.shot('crossing');
    // a tap on a platform shows its display, of either kind, with the trains of that side; the text runs, and the other side can be chosen
    for (const [code, lon, lat] of [
      ['4400', 120.30266, 22.6394],
      ['4220', 120.21336, 22.99736],
    ]) {
      await p.press('關閉', '.panel');
      await p.ev((x, y) => window.__app.map.jumpTo({ center: [x, y], zoom: 18.6, pitch: 50, bearing: 5 }), lon, lat);
      await p.until(
        (c) => {
          const m = window.__app.micro;
          return m.drawn.has(c) && !m.busy;
        },
        20_000,
        code,
      );
      await sleep(700);
      const q = await p.ev((c) => window.__app.platformSpot(c), code);
      if (!q) {
        ok(`點月台 ${code}`, false, '找不到可以點的地方');
        continue;
      }
      await p.touch(q.x, q.y);
      const name = await p.ev((c) => window.__app.name(c), code);
      ok(
        `點${name}月台看顯示器`,
        await p.until(
          (n) =>
            document.querySelector('.panel:not([hidden]) h2')?.textContent.startsWith(`${n}站第`) &&
            !!document.querySelector('.pids canvas')?.getAttribute('aria-label'),
          6000,
          name,
        ),
        await p.ev(
          () =>
            document.querySelector('.pids canvas')?.getAttribute('aria-label') ??
            document.querySelector('.panel:not([hidden]) h2')?.textContent ??
            '沒有開面板',
        ),
      );
      ok(
        `${name}跑馬燈會動`,
        await p.ev(async () => {
          const c = document.querySelector('.pids canvas'),
            g = c.getContext('2d'),
            take = () =>
              g
                .getImageData((c.width * 0.3) | 0, (c.height * 0.8) | 0, (c.width * 0.4) | 0, (c.height * 0.12) | 0)
                .data.join(),
            a = take();
          await new Promise((r) => setTimeout(r, 700));
          return a !== take();
        }),
      );
      await p.shot(`platform-${name}`);
      const same = await p.ev(() => {
        const a = window.__app,
          r = [...document.querySelectorAll('.platform .board tbody tr .no')].slice(0, 2).map((x) => x.textContent),
          s = document.querySelector('.pids canvas').getAttribute('aria-label');
        return r.every((n) => s.includes(` ${n} 次`));
      });
      ok(`${name}顯示器與下面的班次一致`, same);
      const was = await p.ev(() => document.querySelector('.platform .tabs [aria-pressed=true]').textContent);
      await p.ev(() => document.querySelector('.platform .tabs [aria-pressed=false]').click());
      await sleep(300);
      ok(
        `${name}換另一側`,
        (await p.ev(() => document.querySelector('.platform .tabs [aria-pressed=true]').textContent)) !== was,
      );
    }
    {
      // the way of an express: every name on the map is a stop it still makes, the next one and the last among them
      const no = await p.ev(find, day, 'emu3000');
      await p.ev(
        (d, n) => {
          const a = window.__app;
          a.map.jumpTo({ pitch: 0 });
          a.selectRun(
            a.data.day(d).find((r) => r.train.no === n),
            { fly: false },
          );
          a.showCourse();
        },
        day,
        no,
      );
      await sleep(1500);
      await p.shot('stops');
      const got = await p.ev(() => {
        const m = window.__macro,
          k = m.course?.marks,
          by = (f) => [...(k ?? [])].find(([, v]) => v[f])?.[0],
          names = m.names.map((n) => n.c);
        return {
          stops: k?.size ?? 0,
          passes: m.course?.passes.size ?? 0,
          names: names.length,
          other: names.filter((c) => !k?.has(c)).length,
          next: by('next') === by('end') || names.includes(by('next')),
          end: !!by('end'),
        };
      });
      ok(
        `停靠站突出 ${no}`,
        got.stops > 1 && got.passes > 5 && got.names > 1 && !got.other && got.next && got.end,
        JSON.stringify(got),
      );
    }
    await p.press('關閉', '.panel');
    for (const kind of ['emu3000', 'local', 'tilting']) {
      const no = await p.ev(find, day, kind);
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
      await sleep(400);
      await p.press('車內視角', '.panel');
      await p.until(() => window.__app.riding(), 5000);
      await p.press('駕駛艙', '.cab');
      ok(
        `駕駛艙 ${no}`,
        await p.until(
          () => window.__app.riding() && document.querySelector('.cab') && window.__app.micro.cabin,
          20_000,
        ),
      );
      await sleep(2200);
      await p.shot(`cab-${kind}`);
      await p.press('乘客窗', '.cab');
      await sleep(2600);
      ok(
        `乘客窗 ${no}`,
        await p.ev(
          () => document.body.className.includes('cab') && document.querySelectorAll('.cab canvas').length > 0,
        ),
        await p.ev(rows, '.cab canvas'),
      );
      await p.shot(`window-${kind}`);
      await p.press('離開車內', '.cab');
      ok(`離開 ${no}`, await p.until(() => !window.__app.riding(), 3000));
    }
    await p.ev(() => {
      window.__app.clock.set(window.__app.clock.ms + 8 * 3600e3);
    });
    await p.ev(() => window.__app.map.jumpTo({ center: [120.6868, 24.137], zoom: 17.6, pitch: 60 }));
    await sleep(3000);
    await p.shot('night');
    ok('夜間', await p.ev(() => document.documentElement.dataset.scene === 'dark'));
  },
  async models(p, ok) {
    await p.open(noon);
    await p.press('車輛圖鑑');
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
  },
  async guides(p, ok) {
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
            !(await p.until(
              () => !document.querySelector('.guide-spot')?.hidden,
              t.startsWith('轉一轉') ? 100 : 9000,
            )) &&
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
  },
  async phone(p, ok) {
    await p.open(noon);
    ok(
      '列車在跑',
      (await p.ev(
        () => window.__app.data.active(window.__app.clock.date, window.__app.clock.sec, window.__app.delayOf).length,
      )) > 60,
    );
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
    for (const b of ['乘車查詢', '今日特殊車', '拍車助手']) {
      await p.press(b, '.tools');
      ok(
        b,
        await p.until((b) => document.querySelector('.panel:not([hidden]) h2')?.textContent.startsWith(b), 4000, b),
      );
      await sleep(350);
      ok(`${b} 不超出畫面`, await wide());
      await p.shot(`phone-${b}`);
      await p.press('關閉', '.panel');
    }
    for (const b of ['待避與交會', '改點比較', '運行圖']) {
      await p.press('更多', '.tools');
      await p.press(b, '.tools');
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
      await p.shot(`phone-${b}`);
      if (b === '運行圖') {
        await p.ev(() => window.__diagram.toggle(false));
      } else await p.press('關閉', '.panel');
    }
    await p.ev(() => window.__app.selectStation('1000'));
    await sleep(300);
    await p.ev(() => document.querySelector('.board tbody tr').click());
    const at = () => document.querySelector('.panel:not([hidden]) h2')?.textContent ?? '';
    await p.until(() => /次/.test(document.querySelector('.panel h2').textContent), 3000);
    await sleep(400);
    await p.shot('phone-back');
    await p.key('Escape');
    await sleep(300);
    const one = await p.ev(at);
    await p.key('Escape');
    await sleep(300);
    ok('返回手勢：列車回到車站，再關閉', one === '臺北站' && (await p.ev(at)) === '', one);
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
    await sleep(500);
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
    await p.press('車內視角', '.panel');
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
        n[0] > 3 && n[0] < 36 && n[1] <= 1.5,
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
  },
  async offline(p, ok) {
    await p.open(noon);
    ok('離線功能就緒', await p.until(() => !!navigator.serviceWorker?.controller, 40_000));
    await sleep(1500);
    const link = `${noon}&station=1000`;
    await p.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await p.open(link);
    ok('沒有網路也能開', (await p.ev(() => window.__app.data.dates.length)) > 20);
    ok(
      '分享的車站',
      await p.until(() => /臺北/.test(document.querySelector('.panel:not([hidden]) h2')?.textContent ?? ''), 5000),
    );
    await sleep(800);
    await p.shot('offline');
    await p.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    const no = await p.ev(find, day, 'tilting');
    for (const [name, hash, f, a] of [
      ['列車', `&train=${no}`, (n) => document.querySelector('.panel:not([hidden]) h2')?.textContent.includes(n), no],
      ['乘車查詢', '&trip=1000-4400', () => document.querySelectorAll('.trips li').length > 1],
      ['運行圖', '&g=west', () => !!document.querySelector('.dock:not([hidden])')],
      ['車內', `&train=${no}&cab=1`, () => window.__app.riding()],
      [
        '特殊車',
        '&open=special',
        () => /特殊車/.test(document.querySelector('.panel:not([hidden]) h2')?.textContent ?? ''),
      ],
    ]) {
      await p.open(noon + hash);
      ok(`連結開啟${name}`, await p.until(f, 20_000, a));
    }
    const v = await p.ev(
      async () =>
        (await (await fetch('./version.json', { cache: 'no-store' })).json()).build ===
        document.querySelector('meta[name=build]').content,
    );
    ok('版本一致', v);
    ok(
      '安裝資訊',
      await p.ev(async () => {
        const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(),
          all = [...m.icons, ...m.screenshots];
        return (await Promise.all(all.map(async (x) => (await fetch(x.src)).ok))).every(Boolean);
      }),
    );
  },
  /** Trouble on the line, with made-up answers in the place of TDX: nobody has said anything, then TRA's news has it, then an ordinary day. */
  async trouble(p, ok) {
    const at = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00+08:00`);
    await p.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `{ const N = Date.now.bind(Date), D = Date, add = ${at} - N(); globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
      const real = fetch, stage = () => localStorage.getItem('stage');
      ${ANSWER}
      const board = () => { const a = window.__app, l = a.data.net.data.lines.map((x) => x.stops.map(([c]) => c)).find((x) => x.includes('4120') && x.includes('4150')), i = l.indexOf('4120'), near = new Set(l.slice(Math.max(0, i - 5), i + 10)), spot = (late) => new Map(a.data.active(a.clock.date, a.clock.sec, () => late).map((x) => [x.run.train.no, x.run.train.calls[x.where.kind === 'run' ? x.where.from : x.where.at].c])), now = spot(0), then = spot(2700);
        return [...new Set([...now.keys(), ...then.keys()])].map((no) => { const late = stage() !== 'calm' && near.has(then.get(no)); return [no, late ? then.get(no) : now.get(no), 2, late ? 45 : 0, Date.now() - 60e3]; }).filter((x) => x[1]); };
      const NEWS = { id: 'n1', title: '今日 999次自強號柳營站內西線行車事故說明', text: '今日11：20  999次(3000型自強號)於柳營站內西線(K322+700處)第9車轉向架出軌，目前以東線單線雙向行車，本次事故無旅客受傷。', url: 'https://www.trc.com.tw/', at: Math.round(Date.now() / 1000) - 1800 };
      const LINE = { line: '西部幹線', place: '新營-林鳳營', text: '受999次出軌事故影響，臺鐵自11：20起，新營站至林鳳營站間南下/北上列車以東正線單線行車，敬請見諒！', expect: '評估中', level: '列車延誤', at: Math.round(Date.now() / 1000) - 2400 };
      window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (o?.method === 'HEAD') return new Response(null, { headers: { date: new D(Date.now()).toUTCString() } }); if (!s.includes('/api/')) return real(u, o);
        if (s.includes('/api/train/')) return new Response(JSON.stringify({ v: 1, state: 'none', page: null }));
        const st = stage(); return answer(board(), { news: st === 'news' || st === 'both' ? [NEWS] : [], lines: st === 'both' ? [LINE] : [], hints: st === 'both' ? [{ from: 'warning', kind: '強風特報', text: '新竹沿海有強風', at: Math.round(Date.now() / 1000) - 600 }] : [] }); };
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
      line = () =>
        ['.maplibregl-ctrl-group:not(.maplibregl-ctrl-attrib)', '.locate', '.late-key', '.glass:not([hidden])']
          .filter((q) => document.querySelector(q))
          .map((q) => Math.round(document.querySelector(q).getBoundingClientRect().right))
          .join();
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
    ok('右邊的按鈕對齊', new Set((await p.ev(line)).split(',')).size === 1, await p.ev(line));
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
    await p.ev(() => document.querySelector('.notices .notice-title').click());
    ok(
      '說明還沒恢復',
      await p.until(
        () => /還沒說是否恢復/.test(document.querySelector('.panel:not([hidden])')?.textContent ?? ''),
        3000,
      ),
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
    await p.ev(() => document.querySelector('.notices .notice-title').click());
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
    ok('平常日', await stage('calm'));
    await sleep(1200);
    ok('平常日沒有公告列', (await p.ev(bar)) === '', await p.ev(bar));
    ok(
      '平常日誤點是 0',
      (await p.ev(key)) === '0' && (await p.ev(() => document.querySelector('.late-key b').hidden)),
      await p.ev(key),
    );
  },
  /**
   * A line is closed for twenty minutes, opens again, and then every answer stops coming; the clock runs sixty times as fast.
   * No train may enter the closed stretch, leave it with a leap, run backwards, or go back to its timetable without news.
   */
  async closed(p, ok) {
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
          text: a.control.status().text,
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
    const word = await p.ev(() =>
      Object.fromEntries(Object.entries(window.__app.liveState.trains).map(([no, x]) => [no, x.delay])),
    );
    // one that had come to follow a slower train in the meantime starts again from TRA's last word
    ok(
      '斷線時重新整理，晚點的車還是晚點',
      kept.length >= 2 && kept.every(([no, d]) => again.late[no] >= Math.min(d, word[no]) - 3),
      kept.map(([no, d]) => `${no} ${d}→${again.late[no]}，看板 ${word[no]}`).join('、'),
    );
  },
  async extras(p, ok) {
    // everything for offline use, then a station whose tracks were never opened, without a network
    await p.open(noon);
    await p.until(() => !!navigator.serviceWorker?.controller, 40_000);
    await p.press('資料來源與標示說明');
    await p.until(() => /離線使用/.test(document.querySelector('.about')?.textContent ?? ''), 5000);
    await sleep(400);
    ok('下載全部車站的按鈕', await p.press('下載全部車站', '.about'));
    ok(
      '下載完成',
      await p.until(() => /都存好了/.test(document.querySelector('.about .app-section')?.textContent ?? ''), 60_000),
      await p.ev(() => document.querySelector('.about .app-section')?.lastElementChild?.textContent.slice(-40)),
    );
    const no = async (on) =>
      p.send('Network.emulateNetworkConditions', {
        offline: on,
        latency: 0,
        downloadThroughput: on ? 0 : -1,
        uploadThroughput: on ? 0 : -1,
      });
    await no(true);
    await p.open(`${noon}&v=121.60120,23.99270,17.50,0,50`);
    ok(
      '離線看沒去過的車站',
      await p.until(() => {
        const m = window.__app.micro,
          d = m?.drawn.get(m.nearest);
        return d && !m.busy;
      }, 15_000),
      await p.ev(() => {
        const m = window.__app.micro;
        return m && `${m.nearest} ${m.drawn.size} ${m.drawn.get(m.nearest)?.track.ready}`;
      }),
    );
    await sleep(600);
    await p.shot('offline-3d');
    await no(false);
    // the way from here
    await p.send('Browser.grantPermissions', { permissions: ['geolocation'] });
    await p.send('Emulation.setGeolocationOverride', { latitude: 24.1375, longitude: 120.6862, accuracy: 18 });
    await p.open(noon);
    await p.press('顯示我的位置');
    ok(
      '我的位置',
      await p.until(() => {
        const c = window.__app.map.getCenter();
        return !document.querySelector('.me').hidden && Math.hypot(c.lng - 120.6862, c.lat - 24.1375) < 0.02;
      }, 9000),
      await p.ev(() => document.querySelector('.toast')?.textContent),
    );
    await sleep(500);
    await p.shot('here');
    // correcting a station by hand stays on this device and can be taken back
    await p.ev(() =>
      window.__app.selectStation([...window.__app.data.net.stations.values()].find((s) => s.n === '臺中').c),
    );
    await sleep(500);
    await p.press('校正股道', '.panel');
    ok(
      '校正股道',
      await p.until(
        () =>
          /校正臺中站股道/.test(document.querySelector('.panel h2')?.textContent ?? '') &&
          document.querySelectorAll('.correct input').length > 2,
        6000,
      ),
    );
    await p.press('套用', '.correct');
    ok('套用後回到車站', await p.until(() => document.querySelector('.panel h2')?.textContent === '臺中站', 3000));
    await p.press('校正股道', '.panel');
    await sleep(500);
    await p.press('還原', '.correct');
    ok('還原', await p.until(() => document.querySelector('.panel h2')?.textContent === '臺中站', 3000));
    await p.key('Escape');
    // long after the last update: the coming days borrow the same weekday
    const last = Date.parse(
        `${dates.at(-1).slice(0, 4)}-${dates.at(-1).slice(4, 6)}-${dates.at(-1).slice(6)}T12:00:00+08:00`,
      ),
      add = last + 40 * 864e5 - Date.now();
    const id = (
      await p.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `{ const N = Date.now.bind(Date), D = Date, add = ${add}; globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N() + add); } static now() { return N() + add; } };
        const real = fetch; window.fetch = async (u, o) => (o?.method === 'HEAD' ? new Response(null, { headers: { date: new D(N() + add).toUTCString() } }) : real(u, o)); }`,
      })
    ).result.identifier;
    await p.open('');
    ok(
      '時刻表過期後仍有列車',
      (await p.ev(() => {
        const a = window.__app;
        return a.data.day(a.clock.date).length;
      })) > 500,
      await p.ev(() => window.__app.clock.date),
    );
    ok(
      '過期有說明',
      await p.ev(() => /過期|借|沿用|太久|舊/.test(document.body.innerText)),
      await p.ev(() => document.querySelector('.mode')?.innerText.replace(/\s+/g, ' ')),
    );
    await sleep(500);
    await p.shot('expired');
    await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id });
  },
};
const wanted = process.argv.slice(2),
  host = process.env.LIVE ? { url: process.env.LIVE, close() {} } : await serve(site, process.env.BASE_PATH ?? '/'),
  t0 = Date.now();
let failed = 0;
await Promise.all(
  Object.entries(groups)
    .filter(([g]) => !wanted.length || wanted.includes(g))
    .map(async ([g, run]) => {
      const lines = [],
        ok = (name, good, note = '') => {
          if (!good) failed++;
          lines.push(
            `  ${good ? 'ok  ' : 'FAIL'} ${name}${note !== '' && note !== null && note !== undefined ? `（${note}）` : ''}`,
          );
        };
      let p = null;
      try {
        p = await browse(host.url, { phone: g === 'phone', out: process.env.OUT ?? '' });
        await run(p, ok);
      } catch (e) {
        ok(`中斷：${String(e.message).slice(0, 300)}`, false);
        await p?.shot(`stopped-${g}`);
      }
      const errors = [...new Set(p?.errors ?? [])];
      if (errors.length) {
        failed += errors.length;
        lines.push(...errors.slice(0, 8).map((x) => `  FAIL ${x}`));
      }
      await p?.close();
      console.log(`${g}（${Math.round((Date.now() - t0) / 1000)} 秒）\n${lines.join('\n')}`);
    }),
);
host.close();
console.log(failed ? `${failed} 項沒過` : '全部通過');
process.exit(failed ? 1 : 0);
