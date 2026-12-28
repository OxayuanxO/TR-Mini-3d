// 資料狀態: when each source was last read, how often it is asked, what went wrong lately, and (for those who want it) a key of one's own.
import { h } from '../core/dom.ts';
import { URLS } from '../../../shared/config.ts';
import { savedKey, usageText } from './live.ts';
import { errors } from './errors.ts';
import { welcome } from '../ui/welcome.ts';
import type { LiveControl } from './control.ts';
import { ownOptions, setOwnOptions, liveText, type OwnOptions } from './state.ts';

const clock = (ms: number) => new Date(ms + 288e5).toISOString().slice(11, 16),
  day = (ms: number) => {
    const d = new Date(ms + 288e5).toISOString();
    return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`;
  };
/** The two fields and buttons that hold a visitor's own key; shared with the page that says how to get one. */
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
    'form.own-key',
    {
      onsubmit: (e: Event) => {
        e.preventDefault();
        const k = { id: id.value.trim(), secret: secret.value.trim() };
        if (!k.id || !k.secret) return app.toast('請填入 Client ID 和 Client Secret');
        control.useKey(k);
        app.toast('已改用你的金鑰查詢誤點');
        done();
      },
    },
    h('label', {}, 'Client ID', id),
    h('label', {}, 'Client Secret', secret),
    h(
      'div.actions',
      {},
      h('button.primary', { type: 'submit' }, '使用這把金鑰'),
      key
        ? h(
            'button.second',
            {
              type: 'button',
              onclick: () => {
                control.useKey(null);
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
/** One line for each source: what it gives, when it was last read. */
function sources(control: LiveControl): [name: string, text: string, bad: boolean][] {
  const { app, feed, notices: n } = control,
    s = app.liveState,
    minutes = (ms: number) => `約每 ${Math.max(1, Math.round(ms / 60_000))} 分鐘一次`,
    read = (k: 'lines' | 'news' | 'tdx'): [string, boolean] => {
      const x = n?.read[k];
      return !x?.at
        ? ['還沒有讀到', false]
        : x.ok
          ? [`${clock(x.at)} 讀取`, false]
          : [`${clock(x.at)} 之後讀不到，先用那時的內容`, true];
    };
  return [
    [
      '列車誤點',
      s
        ? `${clock(s.at)} 的看板，${feed.own.key ? minutes(ownOptions().seconds * 1000) : feed.site.mode === 'night' ? '深夜沒有列車時不查' : minutes(s.every)}`
        : feed.site.state === 'off'
          ? '目前沒有，列車依時刻表推測'
          : '還沒有讀到',
      feed.site.state === 'off' || feed.site.state === 'held',
    ],
    ['路線運行狀態（臺鐵網站）', ...read('lines')],
    ['最新消息（臺鐵網站）', ...read('news')],
    ['營運通阻（TDX）', ...read('tdx')],
    ['時刻表', `${app.data.status.published.slice(0, 10)} 版，每天自動更新`, false],
  ];
}
export function livePanel(control: LiveControl) {
  const { app, feed } = control,
    o = ownOptions(),
    save = (x: Partial<OwnOptions>) => {
      setOwnOptions(x);
      control.again();
    };
  const now = h('p.state'),
    list = h('dl.sources'),
    why = h('p.note'),
    log = h('div'),
    usage = h('p.note');
  let sig = '';
  const tick = () => {
    const st = liveText(control),
      all = sources(control),
      wrong = errors(),
      slow =
        feed.site.state === 'budget'
          ? '這個月的查詢額度所剩不多，誤點更新得比平常慢。公告不受影響。'
          : feed.site.fails
            ? `${feed.site.why}，稍後會自動再試。`
            : feed.site.mode === 'trouble'
              ? '現在有事故或多班車誤點，更新得比平常快。'
              : '',
      mine = feed.own.why || (app.liveState?.usage ? usageText(app.liveState.usage) : ''),
      s = JSON.stringify([st, all, slow, mine, wrong.length, wrong.at(-1)]);
    if (s === sig) return;
    sig = s;
    now.textContent = st.text;
    now.classList.toggle('stale', st.warn);
    list.replaceChildren(
      ...all.map(([name, text, bad]) => h('div', {}, h('dt', {}, name), h(bad ? 'dd.stale' : 'dd', {}, text))),
    );
    why.textContent = slow;
    why.hidden = !slow;
    usage.textContent = mine;
    usage.hidden = !mine;
    const lines = wrong.map((e) => `${day(e.at)}　${e.what}${e.n > 1 ? `（連續 ${e.n} 次）` : ''}`).reverse();
    log.replaceChildren(
      ...(lines.length
        ? [
            h(
              'details',
              {},
              h('summary', {}, `最近的連線問題 ${lines.length} 筆`),
              h('ul.errors', {}, ...lines.map((x) => h('li', {}, x))),
              h(
                'button.second',
                {
                  type: 'button',
                  onclick: () =>
                    void navigator.clipboard.writeText(lines.join('\n')).then(
                      () => app.toast('已複製，可以貼給維護的人'),
                      () => app.toast('這個瀏覽器不讓網頁複製，請自己選取文字'),
                    ),
                },
                '複製',
              ),
            ),
          ]
        : []),
    );
  };
  tick();
  app.open(
    '資料狀態',
    h(
      'div.live',
      {},
      now,
      list,
      why,
      log,
      h(
        'p.note',
        {},
        '誤點與公告由本站向臺鐵網站與交通部 TDX 查詢，所有訪客共用一份，不用申請金鑰。沒有誤點資料時，列車照時刻表推測並標示。',
      ),
      h(
        'details',
        { open: control.ownKey || !!feed.own.why },
        h('summary', {}, '進階：用自己的 TDX 金鑰'),
        h(
          'p',
          {},
          '想讓誤點更新得更快，可以填自己的免費 TDX 金鑰。金鑰只存在這個瀏覽器，只會送往 TDX，不經過本站。在共用電腦上請記得清除。',
        ),
        keyForm(control, () => livePanel(control)),
        h(
          'p.note',
          {},
          h('button.link', { type: 'button', onclick: () => welcome(app, control, 'key') }, '怎麼申請金鑰？'),
        ),
        usage,
        ...(control.ownKey
          ? [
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
                '免費額度每月 3 點，60 秒查一次大約夠看 50 小時。十分鐘沒有操作會放慢，用量超前時會自動拉長間隔，額度用完前會停止。',
              ),
            ]
          : []),
      ),
    ),
    { id: 'live', tick },
  );
}
/** For the welcome screen. */
export const signUp = URLS.tdxSignUp;
