// First visit: what the site is, and whether to add a TDX key, with what that brings and how to get one.
import { h } from './dom.ts';
import type { App } from './app.ts';
import type { LiveControl } from './livepanel.ts';

const SEEN = 'tra-welcome';
/** Shown once per browser; `guide` opens straight at the how-to. */
export function welcome(app: App, control: LiveControl, open: 'intro' | 'guide' = 'intro') {
  document.querySelector('dialog.welcome')?.remove();
  const close = () => { localStorage.setItem(SEEN, '1'); dialog.close(); dialog.remove(); };
  const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const has = app.live.kind !== 'none';
  const guide = h('details.guide', { open: open === 'guide' }, h('summary', {}, '怎麼申請 TDX 金鑰'),
    h('ol', {},
      h('li', {}, '到 ', link('https://tdx.transportdata.tw/register', 'TDX 運輸資料流通服務'), ' 註冊會員，收信完成 Email 驗證。'),
      h('li', {}, '等帳號審核通過後登入。基礎會員免費，不用綁信用卡。'),
      h('li', {}, '在「會員中心」找到 API 金鑰，複製 Client Id 與 Client Secret。'),
      h('li', {}, '回到這裡貼上，按「開啟即時資料」。')),
    h('p.note', {}, '基礎會員每月有 3 點免費額度。本站只在你看著「現在」時查詢，深夜和閒置時放慢，額度用完前會自動停止，不會產生費用。'));
  const dialog = h('dialog.welcome', { 'aria-labelledby': 'welcome-title', onclose: () => localStorage.setItem(SEEN, '1') },
    h('h2', { id: 'welcome-title' }, '台鐵 Mini 3D'),
    h('p.lead', {}, '全台臺鐵列車依官方時刻表在地圖上跑。放大到車站，可以看到各型列車的 3D 模型、股道和月台。點一班車，馬上看到下一站、幾分到、正在等誰，也可以看它的整條路線或坐進車內，從駕駛艙或乘客窗看出去。上方還有今日特殊車、拍車助手、運行圖等工具。本站不是臺鐵官方網站。'),
    has ? h('p.on', {}, control.serverHasKey ? '本機伺服器已設定金鑰，即時誤點與營運公告會自動開啟。' : '這個瀏覽器已經存了 TDX 金鑰，即時資料已開啟。') : h('div', {},
      h('h3', {}, '要不要開啟即時資料？'),
      h('p', {}, '不填金鑰也能用全部功能，只是列車照時刻表跑，不含誤點。填入自己的免費 TDX 金鑰後，多了：'),
      h('ul.gains', {},
        h('li', {}, h('b', {}, '即時誤點'), '：地圖和 3D 裡的列車照實際晚點移動。'),
        h('li', {}, h('b', {}, '車站看板'), '：每班車的預計時間、晚幾分、已離站。'),
        h('li', {}, h('b', {}, '營運公告'), '：臺鐵的事故與停駛通知，停駛的班次會從地圖上拿掉。')),
      h('p.note', {}, '金鑰只存在這個瀏覽器，直接送往 TDX，不經過本站。'),
      guide,
      h('details.have', { open: open === 'guide' }, h('summary', {}, '我已經有金鑰'), control.keyForm(close))),
    h('div.actions', {}, h('button.primary', { type: 'button', onclick: close }, has ? '開始使用' : '先看時刻表')));
  document.body.append(dialog);
  dialog.showModal();
  if (open === 'guide') guide.scrollIntoView({ block: 'nearest' });
}
export const firstVisit = () => !localStorage.getItem(SEEN);
