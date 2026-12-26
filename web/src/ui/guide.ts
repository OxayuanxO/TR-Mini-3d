// A walk through the site for someone who opens it for the first time. It points at the real screen and changes nothing one could not have
// tapped oneself: what is pointed at stays usable, and doing it moves on just as the button does.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { msOf } from '../core/clock.ts';
import { place } from '../map/place.ts';
import type { Active, Run } from '../core/data.ts';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Stop {
  title: string;
  text: () => string;
  /** What the light falls on. */ at: () => Box | null;
  round?: () => boolean;
  /** The picture itself is what to look at: nothing is darkened. */ clear?: boolean;
  enter?: () => void;
  /** The reader has done it without the button. */ done?: () => boolean;
  /** What the button does before moving on. */ go?: () => void;
}
let running: (() => void) | null = null;
/** 臺北 for its platforms below the ground, and a level crossing by 彰化 that closes often. */
const CITY = '1000',
  ROAD: [number, number] = [120.5445406, 24.0877199];

/** A long-distance train well on its way, in open country if there is one, so that the picture is worth looking at. */
export function sample(app: App, list: Active[]): Run | null {
  const rank = { emu3000: 6, tilting: 5, tzechiang: 4, chukuang: 3, fastlocal: 1, local: 0, other: -9 } as const;
  let best: Run | null = null,
    top = -Infinity;
  for (const a of list) {
    const { train } = a.run,
      left = train.end - a.t,
      since = a.t - train.start;
    if (left < 900 || since < 300 || a.dim || app.hidden.has(a.run.kind)) continue;
    const [x, y] = place(app.data.net, train, a.where).p,
      open = x < 120.95 && y > 23.08 && y < 24.25 ? 8 : 0,
      s = rank[a.run.kind] + open + Math.min(3, left / 1800);
    if (s > top) {
      top = s;
      best = a.run;
    }
  }
  return best;
}

/** The first part shows how to get about; `more`, for whoever still wants to go on, shows stations and tracks. */
export function guide(app: App, trains: () => Active[], more = false) {
  running?.();
  const { map, clock } = app,
    touch = matchMedia('(pointer: coarse)').matches;
  let borrowed = false,
    train: Run | null = null,
    k = 0,
    ended = false,
    raf = 0,
    held = 0;
  const of = (q: string) => () => {
    const e = document.querySelector(q),
      r = e?.getBoundingClientRect();
    return r && r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  };
  const button = (text: string) => () => {
    const e = [...document.querySelectorAll<HTMLElement>('.train .actions button')].find((b) => b.textContent === text),
      r = e?.getBoundingClientRect();
    return r && r.width ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  };
  const now = () => trains().find((a) => a.run.key === train?.key),
    open = () => !!train && app.showing() === `train:${train.key}`,
    anyTrain = () => app.showing().startsWith('train:');
  const far = () => {
    if (app.riding()) app.leave();
    app.close();
    app.selected = null;
    app.follow = false;
    app.overview();
  };
  const show = () => {
    if (train && !open()) app.selectRun(train);
    app.sheet(1);
  };
  const gate = () => app.showing().startsWith('crossing:'),
    crossing = () =>
      app.micro?.gates.list
        .map((c) => ({ c, d: Math.hypot(c.p[0] - ROAD[0], c.p[1] - ROAD[1]) }))
        .sort((a, b) => a.d - b.d)[0]?.c;
  /** A place on a platform of 臺北 to tap: kept while the map stands still, or the light would jump with every train. */
  let mark: { x: number; y: number } | null = null,
    from = '';
  const board = () => app.showing().startsWith('platform:'),
    plat = () => {
      const c = map.getCenter(),
        v = `${c.lng}${c.lat}${map.getZoom()}`;
      if (map.isMoving() || app.micro?.busy) return null;
      if (!mark || v !== from) {
        from = v;
        mark = app.platformSpot(CITY);
      }
      return mark;
    };
  const first: Stop[] = [
      {
        title: '每個圖示都是一班正在跑的車',
        at: of('.legend'),
        enter: far,
        text: () =>
          `${borrowed ? '現在幾乎沒有車，先借早上八點的班次來看，看完會回到現在。' : ''}位置照臺鐵時刻表推算，顏色代表車種。按一下車種可以藏起來，再按一次叫回來。`,
      },
      {
        title: '點這班車',
        round: () => true,
        enter: () => {
          far();
          train ??= sample(app, trains());
          const a = now();
          if (a) app.fly({ center: place(app.data.net, a.run.train, a.where).p, zoom: 10.2, pitch: 0, bearing: 0 });
        },
        at: () => {
          const a = now();
          if (!a) return null;
          const p = map.project(place(app.data.net, a.run.train, a.where).p);
          return { left: p.x - 25, top: p.y - 25, right: p.x + 25, bottom: p.y + 25 };
        },
        text: () =>
          train
            ? `${train.train.no} 次${app.data.typeName(train.train.cls).replace(/\(.*/, '')}，開往${app.name(train.train.calls.at(-1)!.c)}。圖示、車次，或放大後的列車都可以點。`
            : '圖示、車次，或放大後的列車都可以點。',
        done: anyTrain,
        go: show,
      },
      {
        title: '下一站、幾分到、停哪個月台',
        at: of('.panel'),
        enter: () => {
          const own = app.selected;
          if (own && own !== train?.key) train = trains().find((a) => a.run.key === own)?.run ?? train;
          show();
        },
        text: () =>
          '最上面是下一站和時間，往下拉有全部停靠站。標「官方」的直接來自臺鐵，標「推估」的是本站推算的，例如停靠月台與車型。',
      },
      {
        title: '近看這班車',
        at: button('近看列車'),
        enter: () => {
          show();
          document.querySelector('.train .actions')?.scrollIntoView({ block: 'nearest' });
        },
        text: () => '放大後會換成 3D：列車、軌道、月台、平交道都照實際位置擺。按這裡直接飛過去。',
        done: () => map.getZoom() > 17 && !map.isMoving(),
        go: () => {
          if (train && map.getZoom() < 17) app.selectRun(train, { near: true, panel: false });
        },
      },
      {
        title: '轉一轉、拉近拉遠',
        at: () => null,
        enter: () => app.sheet(0),
        text: () =>
          (touch
            ? '兩指張開是放大，兩指旋轉可以繞著車看，兩指一起往上推會放低視角。'
            : '滾輪縮放，按住右鍵拖曳可以繞著車看、放低視角。') + '一拖動地圖就不再跟著車，想跟上去再按「跟隨列車」。',
      },
      {
        title: '坐進車內',
        at: () => (app.riding() ? null : button('車內視角')()),
        enter: () => {
          if (!app.riding()) {
            show();
            document.querySelector('.train .actions')?.scrollIntoView({ block: 'nearest' });
          }
        },
        text: () =>
          app.riding()
            ? '拖曳畫面可以轉頭。下面能換駕駛艙或乘客窗，坐在窗邊時還可以換看另一側。按「離開車內」回到地圖。'
            : '從駕駛艙往前看，或坐在乘客窗邊看風景，車裡的顯示器會報下一站。現在就可以按進去試試。',
      },
      {
        title: '時間可以拉到任何一刻',
        at: of('.timebar'),
        enter: far,
        text: () => '拖動時間軸看早上的尖峰或昨晚的末班車，也能改日期、加快播放。按「現在」就回到此刻。',
      },
      {
        title: '找車、找站、查怎麼搭',
        at: of('.top'),
        enter: () => {
          app.close();
        },
        text: () =>
          '輸入車次、站名或「臺北到花蓮」，還沒選字的注音也找得到。旁邊是乘車查詢、今日特殊車和拍車助手，車輛圖鑑裡有每種車的 3D 模型。',
      },
      {
        title: '想看實際誤點',
        at: of('.mode-live'),
        enter: () => {
          app.close();
        },
        text: () =>
          app.live.kind === 'none'
            ? '現在照時刻表跑。按這裡填入自己的免費 TDX 金鑰，列車就會照臺鐵回報的誤點移動，也會收到停駛與事故公告。'
            : '即時資料已經開啟，列車照臺鐵回報的誤點移動，晚十分鐘以上的會在車次旁標「+分鐘」。右上角的時鐘列出全部誤點的車。按這裡可以看用量或關閉。',
      },
    ],
    second: Stop[] = [
      {
        title: '只看你要搭的方向',
        at: of('.panel .ways'),
        enter: () => {
          app.selectStation(CITY, { fly: false });
          app.sheet(1);
        },
        text: () =>
          '點地圖上的站名會開這個看板。這排可以只看南下或北上，下面能只留對號列車或區間車。選好的方向換到別站也會留著。',
      },
      {
        title: '地下車站也看得到',
        clear: true,
        at: of('.glass'),
        enter: () => {
          app.close();
          app.fly({ center: app.data.net.stations.get(CITY)!.p, zoom: 17.3, pitch: 58, bearing: 30 });
        },
        text: () =>
          '臺北站在地下。放大後地面會自動變透明，月台、樓梯、站名牌和會報下一班車的顯示器都在裡面。按這個圖標可以把地面蓋回去。',
      },
      {
        title: '月台顯示器寫了什麼',
        clear: true,
        round: () => !board(),
        enter: () => {
          app.close();
          app.fly({ center: app.data.net.stations.get(CITY)!.p, zoom: 18.7, pitch: 50, bearing: 5 });
        },
        at: () => {
          if (board()) return of('.panel')();
          const p = plat();
          return p && { left: p.x - 30, top: p.y - 30, right: p.x + 30, bottom: p.y + 30 };
        },
        text: () =>
          board()
            ? '這就是那個月台現在的顯示器，跑馬燈也會動。上面換到月台的另一側，下面是接下來停靠的車，點一班就能去看那班車。'
            : '點一下月台，或月台旁邊的軌道，就能看那裡的列車資訊顯示器現在寫什麼。',
      },
      {
        title: '平交道什麼時候放下',
        clear: true,
        round: () => !gate(),
        enter: () => {
          app.close();
          app.fly({ center: ROAD, zoom: 18.3, pitch: 52, bearing: 0 });
        },
        at: () => {
          if (gate()) return of('.panel')();
          const c = crossing();
          if (!c || map.isMoving()) return null;
          const p = map.project(c.p);
          return { left: p.x - 34, top: p.y - 34, right: p.x + 34, bottom: p.y + 34 };
        },
        text: () =>
          gate()
            ? '這裡是它的名稱、離放下還有多久，以及接下來要過的車。點車次可以跳去看那班車。'
            : '柵欄會照列車的位置放下。點一下平交道，看它還有多久放下、是哪班車要過。',
      },
      {
        title: '你在哪裡',
        at: of('.locate'),
        enter: () => app.close(),
        text: () => '按這裡標出你的位置，看看附近的車站和正要過來的車。位置只留在這個分頁，不會存起來，也不會送出去。',
      },
      {
        title: '裝成 App，沒網路也能用',
        at: of('.mode-data'),
        enter: far,
        text: () =>
          `按這裡可以把本站${touch ? '加到主畫面' : '裝到桌面'}，也能先下載全部車站，離線時照樣查班次、看列車。深色外觀和這份引導也在裡面。`,
      },
    ],
    stops = more ? second : first;
  const spot = h('div.guide-spot', { 'aria-hidden': 'true' }),
    title = h('h2', { id: 'guide-title' }),
    text = h('p', {}),
    count = h('span.no', {}),
    line = h('div.guide-line', { 'aria-hidden': 'true' }, ...stops.map(() => h('i', {})));
  const back = h('button.second', { type: 'button', onclick: () => step(-1) }, '上一步'),
    next = h('button.primary', { type: 'button', onclick: () => step(1) }),
    quit = h('button.link', { type: 'button', onclick: () => end() }, '結束引導'),
    on = h(
      'button.second',
      {
        type: 'button',
        hidden: true,
        onclick: () => {
          end();
          guide(app, trains, true);
        },
      },
      `再看${'零一二三四五六七八九'[second.length]}個`,
    );
  const card = h(
    'section.guide',
    {
      role: 'dialog',
      'aria-labelledby': 'guide-title',
      'aria-live': 'polite',
      onkeydown: (e: KeyboardEvent) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) {
          e.preventDefault();
          e.stopPropagation();
          step(d);
        }
      },
    },
    h('div.guide-way', {}, line, count),
    title,
    text,
    h('div.guide-keys', {}, quit, back, on, next),
  );
  const step = (d: number) => {
    if (d > 0) stops[k].go?.();
    if (k + d >= stops.length) return end();
    go(Math.max(0, k + d));
  };
  const go = (n: number) => {
    k = n;
    held = 0;
    const s = stops[k];
    s.enter?.();
    title.textContent = s.title;
    count.textContent = `${k + 1}/${stops.length}`;
    back.hidden = !k;
    next.textContent = k === stops.length - 1 ? '開始使用' : '下一步';
    quit.hidden = k === stops.length - 1;
    on.hidden = more || k < stops.length - 1;
    [...line.children].forEach((e, i) => {
      e.className = i < k ? 'past' : i === k ? 'here' : '';
    });
    next.focus({ preventScroll: true });
  };
  /** Beside what it speaks of if there is room, else at the edge that hides least of it. */
  const lay = () => {
    const s = stops[k],
      b = s.at(),
      say = s.text(),
      w = card.offsetWidth,
      t = card.offsetHeight,
      W = innerWidth,
      H = innerHeight,
      m = 12,
      head = (document.querySelector('.top')?.getBoundingClientRect().bottom ?? 60) + 8;
    if (text.textContent !== say) text.textContent = say;
    const seen =
      b && b.right > 0 && b.left < W && b.bottom > 0 && b.top < H
        ? {
            left: Math.max(3, b.left - 5),
            top: Math.max(3, b.top - 5),
            right: Math.min(W - 3, b.right + 5),
            bottom: Math.min(H - 3, b.bottom + 5),
          }
        : null;
    spot.hidden = !seen;
    if (seen) {
      spot.style.transform = `translate(${seen.left}px, ${seen.top}px)`;
      spot.style.width = `${seen.right - seen.left}px`;
      spot.style.height = `${seen.bottom - seen.top}px`;
    }
    spot.classList.toggle('round', !!s.round?.());
    spot.classList.toggle('clear', !!s.clear);
    const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(Math.max(a, z), v)),
      sheet = document.querySelector('.panel:not([hidden])')?.getBoundingClientRect(),
      foot =
        Math.min(
          H - 96,
          document.querySelector('.cab:not([hidden])')?.getBoundingClientRect().top ?? H,
          W <= 760 && sheet ? sheet.top : H,
        ) - m;
    let x = clamp((W - w) / 2, m, W - w - m),
      y = foot - t;
    if (seen) {
      const cx = clamp((seen.left + seen.right - w) / 2, m, W - w - m),
        cy = clamp(seen.top, m, H - t - m),
        all: [number, number][] = [
          [seen.right + m, cy],
          [cx, seen.bottom + m],
          [cx, seen.top - m - t],
          [seen.left - m - w, cy],
        ],
        fit = all.find(([a, c]) => a >= m && c >= m && a + w <= W - m && c + t <= H - m);
      [x, y] = fit ?? [x, seen.top > H / 2 ? clamp(seen.top - t - m, m, H) : head];
    } else if (y < head) y = head;
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const frame = (at: number) => {
    if (ended) return;
    lay();
    if (stops[k].done?.()) {
      if (!held) held = at;
      else if (at - held > 450) {
        go(k + 1);
        lay();
      }
    } else held = 0;
    raf = requestAnimationFrame(frame);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      end();
    }
  };
  const end = () => {
    if (ended) return;
    ended = true;
    running = null;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', key, true);
    card.remove();
    spot.remove();
    document.body.classList.remove('guided');
    if (app.riding()) app.leave();
    if (borrowed) clock.now();
  };
  running = end;
  addEventListener('keydown', key, true);
  document.body.classList.add('guided');
  if (trains().length < 25) {
    const day = [clock.date, ...app.data.dates].find((d) => app.data.has(d))!;
    borrowed = true;
    clock.set(msOf(day, 8 * 3600));
    if (!clock.playing) clock.toggle();
  }
  document.body.append(spot, card);
  go(0);
  lay();
  raf = requestAnimationFrame(frame);
}
