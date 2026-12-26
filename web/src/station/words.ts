// Everything the platform displays can say. Wording as in TR-PIDS-Simulator by the same author, which took it from photographs; what the photographs do not
// show there is marked as a guess in its RESEARCH.md. build-pids-fonts.ts reads this file to know which characters the lamps need.
/** One train on a display. */
export interface Row {
  no: string;
  time: string;
  /** Where it goes; the station itself where it ends. */ to: string;
  toEn: string;
  end: boolean;
  kind: Sort;
  /** As the timetable has it. */ stops: string[];
  stopsEn: string[];
  via: '' | '山線' | '海線';
  cars: number;
  /** What is known of it now; `none` without live data. */ state: 'none' | 'ok' | 'late' | 'cancel' | 'unsure';
  late: number;
  /** It comes in, or stands here. */ near: boolean;
}
export interface Board {
  /** Number of the platform, as 2A. */ ref: string;
  rows: Row[];
  /** What the railway announces now. */ alerts: string[];
  /** Time on the map. */ clock: string;
}
export type Sort = 'emu3000' | 'puyuma' | 'taroko' | 'tzechiang' | 'chukuang' | 'fast' | 'local' | 'plain';
/** Name in Chinese and English, colour of the block behind it, and the full name for the running text. */
export const SORTS: Record<Sort, { zh: string; en: string[]; block: '' | 'purple' | 'orange'; full: string }> = {
  emu3000: { zh: '自強3000', en: ['T.C.EXP', '3000'], block: 'purple', full: '自強3000' },
  puyuma: { zh: '普悠瑪', en: ['Puyuma'], block: 'purple', full: '普悠瑪號' },
  taroko: { zh: '太魯閣', en: ['Taroko'], block: 'purple', full: '太魯閣號' },
  tzechiang: { zh: '自強號', en: ['T.C.EXP'], block: 'orange', full: '自強號' },
  chukuang: { zh: '莒光號', en: ['C.K.EXP'], block: 'orange', full: '莒光號' },
  fast: { zh: '區間快', en: ['Fast Local', 'Train'], block: '', full: '區間快車' },
  local: { zh: '區間', en: ['Local', 'Train'], block: '', full: '區間車' },
  plain: { zh: '普快', en: ['Ordinary', 'Train'], block: '', full: '普快車' },
};
export const SAY = {
  heads: [
    ['車次', 'Train No.'],
    ['開往', 'Destination'],
    ['時間', 'Dep. Time'],
    ['備註', 'Remarks'],
  ],
  plat: ['月台', 'Plat.'],
  now: ['現在時刻', 'Clock'],
  ok: '準 點',
  cancel: '停 駛',
  unsure: '未 定',
  late: (n: number) => `晚${n}${n < 100 ? '分' : ''}`,
};
const RULES: [string, string][] = [
  ['候車時請勿跨越黃線。', 'Please stand behind the yellow line.'],
  [
    '請先下後上，上車後請往車廂內移動，不要停留在車門附近。',
    'Please let passengers alight first, then move inside the car.',
  ],
  [
    '車站及列車內全面禁止吸菸，包含電子煙。',
    'Smoking, including e-cigarettes, is prohibited in all stations and on trains.',
  ],
  ['搭乘電扶梯請緊握扶手、站穩踏階。', 'Please hold the handrail on escalators.'],
  ['請隨身看管行李，發現無人看管的物品，請立即通知站務人員。', 'Please keep your belongings with you at all times.'],
];
/** The running text: what is announced, then each train on the display, then one rule in turn. `led`: the older display writes 台 for 臺. */
export function running(b: Board, led: boolean, turn: number): { t: string; alert: boolean }[] {
  const out = b.alerts.map((t) => ({ t: `【營運通阻】${t}`, alert: true })),
    say = (t: string) => out.push({ t: led ? t.replaceAll('臺', '台') : t, alert: false });
  for (const [i, r] of b.rows.entries()) {
    if (r.state === 'cancel') {
      say(`${r.no} 車次停駛 No. ${r.no} is canceled.`);
      continue;
    }
    if (r.state === 'unsure') {
      say(`${r.no} 車次開車時間未定 The departure time of No. ${r.no} is uncertain.`);
      continue;
    }
    if (r.end)
      say(
        `第 ${r.no} 次　預定於 ${r.time} 到站　本站為終點站 Train No. ${r.no} arrives at ${r.time}. This is the terminal station.`,
      );
    else {
      say(`第 ${r.no} 次　預定於 ${r.time} 發車　本次列車${r.via ? `經由：${r.via}　` : ''}終點站：${r.to}`);
      if (led)
        say(
          `Train No. ${r.no} to ${r.toEn}${r.via ? ` via the ${r.via === '山線' ? 'Mountain' : 'Coast'} Line` : ''} departs at ${r.time}.`,
        );
    }
    if (r.state === 'late')
      say(`${r.no} 車次晚 ${r.late} 分 No. ${r.no} will ${r.end ? 'arrive' : 'depart'} ${r.late} min late.`);
    else if (r.state === 'ok') say(`${r.no} 車次準點 No. ${r.no} will ${r.end ? 'arrive' : 'depart'} on time.`);
    if (!i && !r.end && r.stops.length) {
      say(
        led
          ? `第 ${r.no} 次　沿途停靠站：${r.stops.join('、')}`
          : `${r.time} 開往${r.to}　${r.no}次${SORTS[r.kind].full}　沿途停靠站：${r.stops.join('、')}`,
      );
      say(`Train No. ${r.no} stops: ${r.stopsEn.join(', ')}`);
    }
  }
  const [zh, en] = RULES[turn % RULES.length];
  say(zh);
  say(en);
  return out;
}
