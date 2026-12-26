// First visit: what the site is and whether one would like to be shown around. Also the page that says how to get a TDX key of one's own.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { keyForm, signUp } from '../live/settings.ts';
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
  const how = h(
    'div',
    {},
    h(
      'ol',
      {},
      h('li', {}, '到 ', link(signUp, 'TDX 運輸資料流通服務'), ' 註冊會員，收信完成 Email 驗證。'),
      h('li', {}, '等帳號審核通過後登入。基礎會員免費，不用綁信用卡。'),
      h('li', {}, '在「會員中心」找到 API 金鑰，複製 Client Id 與 Client Secret。'),
      h('li', {}, '回到這裡貼上，按「使用這把金鑰」。'),
    ),
    h(
      'p.note',
      {},
      '基礎會員每月有 3 點免費額度。本站只在你看著「現在」時查詢，深夜和閒置時放慢，額度用完前會自動停止，不會產生費用。',
    ),
  );
  const dialog = h(
    'dialog.welcome',
    { 'aria-labelledby': 'welcome-title', onclose: () => localStorage.setItem(SEEN, '1') },
    ...(only
      ? [
          h('h2', { id: 'welcome-title' }, '申請自己的 TDX 金鑰'),
          h('p', {}, '不填也看得到誤點與公告。有自己的金鑰，誤點可以每 60 秒更新一次。'),
          how,
          keyForm(control, close),
          h('p.note', {}, '金鑰只存在這個瀏覽器，直接送往 TDX，不經過本站。'),
          h('div.actions', {}, h('button.primary', { type: 'button', onclick: close }, '關閉')),
        ]
      : [
          h('h2', { id: 'welcome-title' }, '台鐵 Mini 3D'),
          h(
            'p.lead',
            {},
            '全台的臺鐵列車在地圖上跑，會照臺鐵回報的誤點移動。點一班車看它幾分到、停哪個月台；放大變成 3D，還能坐進車內看窗外。',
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
          h('p.note', {}, '本站不是臺鐵官方網站，搭車前請以臺鐵公告為準。'),
        ]),
  );
  document.body.append(dialog);
  dialog.showModal();
}
export const firstVisit = () => !localStorage.getItem(SEEN);
