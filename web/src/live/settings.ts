// The panel for live data: the visitor's own key and how often to ask.
import { h } from '../core/dom.ts';
import { saveKey, savedKey, usageText, type LiveOptions } from './live.ts';
import { download } from '../ui/correct.ts';
import { welcome } from '../ui/welcome.ts';
import type { LiveControl } from './control.ts';

/** The two fields and buttons that hold a visitor's own key; shared by the settings panel and the welcome screen. */
export function keyForm(control: LiveControl, done: () => void): HTMLElement {
  const { app } = control,
    key = savedKey(),
    id = h('input', {
      type: 'text',
      value: key?.id ?? '',
      autocomplete: 'off',
      spellcheck: false,
      name: 'tdx-id',
      placeholder: '例如 abc123-1a2b3c4d-…',
    }),
    secret = h('input', { type: 'password', value: key?.secret ?? '', autocomplete: 'off', name: 'tdx-secret' });
  return h(
    'form.key',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        const k = { id: id.value.trim(), secret: secret.value.trim() };
        if (!k.id || !k.secret) return app.toast('請填入 Client ID 和 Client Secret');
        saveKey(k);
        control.use('tdx');
        app.toast('已開啟即時資料，幾秒內會出現誤點');
        done();
      },
    },
    h('label', {}, 'Client ID', id),
    h('label', {}, 'Client Secret', secret),
    h(
      'div.actions',
      {},
      h('button.primary', { type: 'submit' }, '開啟即時資料'),
      key
        ? h(
            'button.second',
            {
              type: 'button',
              onclick: () => {
                saveKey(null);
                id.value = secret.value = '';
                control.use('none');
                app.toast('已清除這個瀏覽器的金鑰');
                done();
              },
            },
            '清除金鑰',
          )
        : null,
    ),
  );
}
export function livePanel(control: LiveControl) {
  const { app } = control,
    o = control.options(),
    save = (x: Partial<LiveOptions>) => {
      localStorage.setItem('tra-live', JSON.stringify({ ...control.options(), ...x }));
      control.again();
    };
  const usage = h('p.note');
  const tick = () => {
    const s = app.liveState,
      t = `${control.status().text}${s ? `。${usageText(s)}` : ''}${control.noticeError ? `。營運公告：${control.noticeError}` : ''}`;
    if (usage.textContent !== t) usage.textContent = t;
  };
  tick();
  app.open(
    '即時資料',
    h(
      'div.live',
      {},
      usage,
      control.serverHasKey
        ? h('p', {}, '本機伺服器已設定金鑰，會自動提供即時誤點與營運公告。')
        : h(
            'div',
            {},
            h(
              'p',
              {},
              '填入自己的 TDX 金鑰就能看到即時誤點、營運通阻公告與停駛班次。金鑰只存在這個瀏覽器，只會送往 TDX。在共用電腦上請記得清除。',
            ),
            keyForm(control, () => livePanel(control)),
            h(
              'p.note',
              {},
              h('button.link', { type: 'button', onclick: () => welcome(app, control, 'key') }, '怎麼申請金鑰？'),
            ),
          ),
      h(
        'label',
        {},
        '誤點查詢間隔',
        h(
          'select',
          { onchange: (e: Event) => save({ seconds: +(e.target as HTMLSelectElement).value }) },
          ...[
            [60, '60 秒'],
            [120, '2 分鐘'],
            [300, '5 分鐘'],
          ].map(([v, t]) => h('option', { value: String(v), selected: o.seconds === v }, String(t))),
        ),
      ),
      h(
        'label.switch',
        {},
        h('input', {
          type: 'checkbox',
          checked: o.platforms,
          onchange: (e: Event) => save({ platforms: (e.target as HTMLInputElement).checked }),
        }),
        '同時查詢月台看板（用量約加倍；目前 TDX 多半沒有月台資料）',
      ),
      h(
        'p.note',
        {},
        '為了讓免費額度撐過整個月：只在頁面看得到、時間軸停在「現在」時查詢；深夜沒有列車時暫停；十分鐘沒有操作會放慢；同一個瀏覽器開多個分頁只查一次；本月用量超前時自動拉長間隔。營運公告每 5 分鐘查一次。免費額度每月 3 點，以 60 秒查一次估算，大約夠看 50 小時（不含閒置與深夜放慢省下的部分）。',
      ),
      control.serverHasKey
        ? h(
            'button.second',
            {
              type: 'button',
              onclick: () => {
                const seen = control.habits();
                if (seen) download('platform-history.json', seen);
                else app.toast('還沒有累積到月台紀錄');
              },
            },
            '匯出慣用月台',
          )
        : null,
    ),
    { id: 'live', tick },
  );
}
