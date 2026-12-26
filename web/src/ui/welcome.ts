// First visit: what the site is, whether one would like to be shown around, and (folded away) how to add live data with a TDX key of one's own.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { keyForm } from '../live/settings.ts';
import type { LiveControl } from '../live/control.ts';

const SEEN = 'tra-welcome';
/** Shown once per browser; `key` opens straight at how to get a key. */
export function welcome(app: App, control: LiveControl, open: 'intro' | 'key' = 'intro') {
  document.querySelector('dialog.welcome')?.remove();
  const close = () => {
    localStorage.setItem(SEEN, '1');
    dialog.close();
    dialog.remove();
  };
  const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text),
    only = open === 'key';
  const has = app.live.kind !== 'none';
  const how = h(
    'details.guide-key',
    { open: only },
    h('summary', {}, '怎麼申請 TDX 金鑰'),
    h(
      'ol',
      {},
      h(
        'li',
        {},
        '到 ',
        link('https://tdx.transportdata.tw/register', 'TDX 運輸資料流通服務'),
        ' 註冊會員，收信完成 Email 驗證。',
      ),
      h('li', {}, '等帳號審核通過後登入。基礎會員免費，不用綁信用卡。'),
      h('li', {}, '在「會員中心」找到 API 金鑰，複製 Client Id 與 Client Secret。'),
      h('li', {}, '回到這裡貼上，按「開啟即時資料」。'),
    ),
    h(
      'p.note',
      {},
      '基礎會員每月有 3 點免費額度。本站只在你看著「現在」時查詢，深夜和閒置時放慢，額度用完前會自動停止，不會產生費用。',
    ),
  );
  const live = has
    ? h(
        'p.on',
        {},
        control.serverHasKey
          ? '本機伺服器已設定金鑰，即時誤點與營運公告會自動開啟。'
          : '這個瀏覽器已經存了 TDX 金鑰，即時資料已開啟。',
      )
    : h(
        'div',
        {},
        h(
          'p',
          {},
          '不填金鑰也能用全部功能，只是列車照時刻表跑。填入自己的免費 TDX 金鑰後，列車照實際晚點移動，車站看板有預計時間，也會收到臺鐵的事故與停駛公告。',
        ),
        h('p.note', {}, '金鑰只存在這個瀏覽器，直接送往 TDX，不經過本站。'),
        how,
        h('details.have', { open: only }, h('summary', {}, '我已經有金鑰'), keyForm(control, close)),
      );
  const dialog = h(
    'dialog.welcome',
    { 'aria-labelledby': 'welcome-title', onclose: () => localStorage.setItem(SEEN, '1') },
    ...(only
      ? [
          h('h2', { id: 'welcome-title' }, '即時誤點與公告'),
          live,
          h('div.actions', {}, h('button.primary', { type: 'button', onclick: close }, '關閉')),
        ]
      : [
          h('h2', { id: 'welcome-title' }, '台鐵 Mini 3D'),
          h(
            'p.lead',
            {},
            '全台的臺鐵列車照時刻表在地圖上跑。點一班車看它幾分到、停哪個月台；放大變成 3D，還能坐進車內看窗外。',
          ),
          h(
            'div.ask',
            {},
            h('h3', {}, '第一次來，要帶你看一遍嗎？'),
            h(
              'p',
              {},
              '九個地方，大約一分鐘，隨時可以結束。看完還想知道車站和平交道怎麼看，可以接著看六個。之後按右下角的「時刻表資料」也找得到。',
            ),
            h(
              'div.ask-keys',
              {},
              h(
                'button.primary',
                {
                  type: 'button',
                  autofocus: true,
                  onclick: () => {
                    close();
                    app.tour();
                  },
                },
                '帶我看一遍',
              ),
              h('button.second', { type: 'button', onclick: close }, '我自己逛'),
            ),
          ),
          h('details.more', {}, h('summary', {}, has ? '即時資料' : '想看實際誤點（選用）'), live),
          h('p.note', {}, '本站不是臺鐵官方網站，搭車前請以臺鐵公告為準。'),
        ]),
  );
  document.body.append(dialog);
  dialog.showModal();
}
export const firstVisit = () => !localStorage.getItem(SEEN);
