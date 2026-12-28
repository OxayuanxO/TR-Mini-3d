import { sleep } from '../browser.mjs';
import { day, find, noon, rows, title } from './shared.mjs';

export async function places(p, ok) {
  {
    // the displays on the platforms name the trains that use their track next, below the ground too
    await p.open(`${noon}&v=121.51745,25.04795,19.60,60,55`);
    const up = await p.until(
      () => [...(window.__app?.micro?.signsOn.values() ?? [])].filter((f) => f.screen && f.code === '1000').length >= 4,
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
    const name = await p.ev((c) => window.__app.name(c), code),
      open = () =>
        p.until(
          (n) =>
            document.querySelector('.panel:not([hidden]) h2')?.textContent.startsWith(`${n}站第`) &&
            !!document.querySelector('.pids canvas')?.getAttribute('aria-label'),
          6000,
          name,
        );
    // GitHub's machines draw a picture or two a second: where to tap is asked until it stays put, and a tap that was lost is made once more
    let shown = false,
      spot = null;
    for (let n = 0; n < 2 && !shown; n++) {
      for (let k = 0; k < 12; k++) {
        await sleep(700);
        const q = await p.ev((c) => window.__app.platformSpot(c), code),
          same = q && spot && Math.hypot(q.x - spot.x, q.y - spot.y) < 2;
        spot = q;
        if (same) break;
      }
      if (!spot) break;
      await p.touch(spot.x, spot.y);
      shown = await open();
    }
    ok(
      `點${name}月台看顯示器`,
      shown,
      await p.ev(
        () =>
          document.querySelector('.pids canvas')?.getAttribute('aria-label') ??
          document.querySelector('.panel:not([hidden]) h2')?.textContent ??
          '沒有開面板',
      ),
    );
    if (!shown) continue;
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
    const look = () => {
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
    };
    // the map is on its way there: the names follow it
    let got = await p.ev(look);
    for (let i = 0; i < 40 && !(got.names > 3 && got.other === 0 && got.next && got.end); i++) {
      await sleep(150);
      got = await p.ev(look);
    }
    await p.shot('stops');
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
    await p.press('坐進車內', '.panel');
    await p.until(() => window.__app.riding(), 5000);
    await p.press('駕駛艙', '.cab');
    ok(
      `駕駛艙 ${no}`,
      await p.until(() => window.__app.riding() && document.querySelector('.cab') && window.__app.micro.cabin, 20_000),
    );
    await sleep(2200);
    await p.shot(`cab-${kind}`);
    await p.press('乘客窗', '.cab');
    await sleep(2600);
    ok(
      `乘客窗 ${no}`,
      await p.ev(() => document.body.className.includes('cab') && document.querySelectorAll('.cab canvas').length > 0),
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
}
