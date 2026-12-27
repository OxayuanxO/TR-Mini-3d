// What the walk through the site speaks of, step by step.
import type { App } from '../core/app.ts';
import type { Active, Run } from '../core/data.ts';
import { place } from '../map/place.ts';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Stop {
  title: string;
  text: () => string;
  /** What the light falls on. */ at: () => Box | null;
  round?: () => boolean;
  /** The picture itself is what to look at: nothing is darkened. */ clear?: boolean;
  enter?: () => void;
  /** The reader has done it without the button. */ done?: () => boolean;
  /** What the button does before moving on. */ go?: () => void;
}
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

/** The first part shows how to get about; the second, for whoever still wants to go on, stations and tracks. `borrowed`: hardly a train is running, so another hour is shown. */
export function steps(app: App, borrowed: boolean, touch: boolean): [Stop[], Stop[]] {
  const { map } = app;
  let train: Run | null = null;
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
  const now = () => app.active().find((a) => a.run.key === train?.key),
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
        at: of('.sieve-key'),
        enter: far,
        text: () =>
          `${borrowed ? '現在幾乎沒有車，先借早上八點的班次來看，看完會回到現在。' : ''}位置照臺鐵時刻表推算，再用臺鐵回報的誤點修正。顏色代表車種，按這個圖示看對照，也能把不想看的車種藏起來。`,
      },
      {
        title: '點這班車',
        round: () => true,
        enter: () => {
          far();
          train ??= sample(app, app.active());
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
          if (own && own !== train?.key) train = app.active().find((a) => a.run.key === own)?.run ?? train;
          show();
        },
        text: () =>
          '最上面是下一站、時間、誤點和月台，下面分成停靠站、車輛與編組、運轉。標「官方」的直接來自臺鐵，標「推估」的是本站推算的。',
      },
      {
        title: '近看這班車',
        at: of('.train .actions button'),
        enter: () => {
          show();
          document.querySelector('.train .actions')?.scrollIntoView({ block: 'nearest' });
        },
        text: () => '按一次跟著這班車走，再按一次飛到車旁邊。放大後會換成 3D，列車、軌道、月台、平交道都照實際位置擺。',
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
        at: () => (app.riding() ? null : button('坐進車內')()),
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
        text: () =>
          '拖動時間軸看早上的尖峰或昨晚的末班車，也能改日期、加快播放。空間不夠時按「調整時間」就會展開，按「回到現在」回到此刻。',
      },
      {
        title: '找車、找站、查怎麼搭',
        at: of('.search'),
        enter: () => {
          app.close();
        },
        text: () =>
          '輸入車次、站名或「臺北到花蓮」，還沒選字的注音也找得到。乘車查詢和車站各有一個入口；特殊車、拍車助手、車輛圖鑑和運行圖都在「鐵道迷」。',
      },
      {
        title: '這裡看資料新不新',
        at: of('.freshness'),
        enter: () => {
          app.close();
        },
        text: () =>
          '這行寫著誤點是幾點幾分的，實心圓點表示正在接收。晚十分鐘以上的車，車次旁會標「+分鐘」，右邊的時鐘列出全部。按這裡可以看每個來源的更新時間。',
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
          '點地圖上的站名會開這個看板。這排可以只看南下或北上，旁邊的「篩選」能只留對號列車或區間車。選好的方向換到別站也會留著。',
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
        at: of('.nav button:last-child'),
        enter: far,
        text: () =>
          `在「鐵道迷」最下面的「資料來源與標示說明」，可以把本站${touch ? '加到主畫面' : '裝到桌面'}，也能先下載全部車站，離線時照樣查班次、看列車。這份引導也在那裡。`,
      },
    ];
  return [first, second];
}
