// Wording and sentences follow TR-PIDS-Onboard-Simulator by the same author (github.com/OxayuanxO/TR-PIDS-Onboard-Simulator).
// What the displays say: names as they are written on board, where to change, and the sentences that run through. Sentences were read off videos of the real displays; what no video shows was filled in after them.
export interface Stop {
  code: string;
  zh: string;
  en: string;
  arr: number;
  /** The side the doors open on, when it is known. */ door: 'L' | 'R' | null;
}
export interface Trip {
  no: string;
  cls: string;
  /** Service in Chinese and English. */ service: [string, string];
  line: number;
  /** Stops everywhere. */ all: boolean;
  stops: Stop[];
  /** Cars without reserved seats, and the business car, by TRA's own note. */ free: [number, number] | null;
  business: number;
}
export type Phase = {
  kind: 'origin' | 'depart' | 'run' | 'approach' | 'stop' | 'terminal';
  /** The station it is about: this one while standing, the next one under way. */ i: number;
};
export interface Words {
  trip: Trip;
  phase: Phase;
  delay: number;
}

const EN: Record<string, string> = { 4420: 'N.S.T.M', 4440: 'Fengshan', 4271: 'C.J.C.U' };
export const nameOf = (s: Stop) => ({ zh: s.zh.replaceAll('臺', '台'), en: EN[s.code] ?? s.en.replace(/_.*/, '') });
const SERVICE: Record<string, [string, string]> = {
  emu3000: ['自強號', 'Tze-Chiang'],
  tzechiang: ['自強號', 'Tze-Chiang'],
  chukuang: ['莒光號', 'Chu-Kuang'],
  fastlocal: ['區間快車', 'Fast Local Train'],
  local: ['區間車', 'Local Train'],
  other: ['列車', 'Train'],
};
export const serviceOf = (cls: string, kind: string): [string, string] =>
  cls === '1101'
    ? ['太魯閣自強號', 'Taroko']
    : cls === '1107'
      ? ['普悠瑪自強號', 'Puyuma']
      : (SERVICE[kind] ?? SERVICE.other);

/** Where to change, compiled by hand: short name, and the full one for sentences, each in Chinese and English. */
type Change = [string, string, string?, string?];
const HSR: Change = ['高鐵', 'HSR', '高鐵', 'Taiwan High Speed Rail'],
  mrt = (zh: string, en: string): Change => ['捷運', 'MRT', zh, en],
  LRT: Change = ['輕軌', 'Light Rail', '高雄輕軌', 'Kaohsiung Light Rail'],
  TAIPEI = [HSR, mrt('捷運淡水信義線或板南線', 'MRT, Tamsui-Xinyi line or Bannan line')],
  KAOHSIUNG = mrt('高雄捷運紅線', 'Kaohsiung MRT, Red line'),
  TAICHUNG = mrt('台中捷運綠線', 'Taichung MRT, Green line');
const CHANGE: Record<string, Change[]> = {
  '0920': [['宜蘭線', 'Yilan Line']],
  '0980': [HSR, mrt('捷運板南線', 'Bannan line MRT')],
  '0990': [mrt('捷運松山新店線', 'Songshan-Xindian line MRT')],
  1000: TAIPEI,
  1001: TAIPEI,
  1020: [HSR, mrt('捷運板南線或環狀線', 'Bannan line MRT or Circular line')],
  1070: [mrt('捷運三鶯線', 'Sanying line MRT')],
  1193: [['六家線', 'Liujia Line']],
  1194: [HSR],
  1210: [
    ['內灣線', 'Neiwan Line'],
    ['六家線', 'Liujia Line', '六家線', 'Liujia Line to Taiwan High Speed Rail'],
  ],
  1250: [['海線', 'Coast Line']],
  3150: [HSR],
  3270: [TAICHUNG],
  3320: [TAICHUNG],
  3340: [HSR, TAICHUNG],
  3360: [['海線', 'Coast Line']],
  3430: [['集集線', 'Jiji Line']],
  4270: [['沙崙線', 'Shalun Line']],
  4272: [HSR],
  4310: [KAOHSIUNG],
  4320: [KAOHSIUNG],
  4340: [HSR, KAOHSIUNG],
  4370: [LRT],
  4380: [LRT],
  4400: [KAOHSIUNG],
  4420: [LRT],
  7130: [['往蘇澳', "For Su'ao"]],
  7330: [['平溪線', 'Pingxi Line']],
  7360: [
    ['平溪線', 'Pingxi Line'],
    ['深澳線', "Shen'ao Line"],
  ],
};
export const changes = (s: Stop) => CHANGE[s.code] ?? [];
export const changeZh = (s: Stop) => {
  const l = changes(s).map(([zh, , full]) => (full ?? zh).replace(/^往/, '')),
    { zh } = nameOf(s);
  return l.length ? `下一站${zh}，往${l.join('或')}的旅客，請在${zh}站換車。` : '';
};
export const changeEn = (s: Stop) => {
  const l = changes(s).map(([, en, , full]) => (full ?? en).replace(/^For /, '')),
    { en } = nameOf(s);
  return l.length ? `Next station ${en}. For ${l.join(' or ')}, please transfer at ${en} station.` : '';
};

export const hhmm = (sec: number) => {
  const m = ((Math.floor(sec / 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const LINES: Record<number, [string, string]> = {
  1: ['山線', 'Mountain Line'],
  2: ['海線', 'Coast Line'],
  3: ['成追線', 'Chengzhui Line'],
  4: ['山海線', 'Mountain and Coast Line'],
};
/** The line a train goes by: mountain or coast first, then round the east or the south. */
export function routeOf(t: Trip): [string, string] | null {
  if (t.line === 1 || t.line === 2) return LINES[t.line];
  const c = t.stops.map((s) => +s.code),
    south: [string, string] = ['南迴線', 'South Link Line'],
    north: [string, string] = ['北迴線', 'North Link Line'],
    N = (n: number) => n >= 7000 && n <= 7110,
    east = (n: number) => N(n) || (n >= 6000 && n <= 6250);
  if (c.some((n) => n >= 5130 && n <= 5240)) return south;
  for (let i = 1; i < c.length; i++) {
    const [a, b] = [c[i - 1], c[i]];
    if (N(a) && N(b)) return north;
    if (east(a) === east(b)) continue;
    const west = east(a) ? b : a;
    return west >= 3360 && west < 7000 ? south : north;
  }
  return LINES[t.line] ?? null;
}
const last = (t: Trip) => nameOf(t.stops.at(-1)!),
  at = (w: Words) => w.phase.i + (w.phase.kind === 'origin' || w.phase.kind === 'stop' ? 1 : 0),
  ahead = (w: Words) => w.trip.stops.slice(at(w)).map(nameOf),
  via = (t: Trip) => {
    const r = routeOf(t);
    return r ? `經由${r[0]}` : '';
  };
const list = (n: string[], comma = ', ') =>
  n.length < 2 ? n.join('') : `${n.slice(0, -1).join(comma)} and ${n.at(-1)}`;
/** EMU500 to EMU800. */
export function commuterText(w: Words) {
  const { trip: t, phase } = w,
    to = last(t),
    here = nameOf(t.stops[phase.i]);
  if (phase.kind === 'origin')
    return `各位旅客您好，本列車是${t.no}次${t.service[0]}開往${to.zh}，即將在本站${here.zh}站發車。  Train number ${t.no} bound for ${to.en} station is about to depart.`;
  const n = t.stops.slice(phase.i + 1).map(nameOf);
  return `各位旅客您好：歡迎您的光臨，本列車是${t.no}次，${via(t)}開往${to.zh}站的${t.service[0]}，${t.all ? '沿途各站皆有停靠' : `沿途停靠${n.map((x) => x.zh).join('、')}`}，祝您旅途愉快。  Welcome on board, train ${t.no}, bound for ${to.en} station, type ${t.service[1].replace(/ Train$/, '')}, we will stop ${t.all ? 'at every station' : `at ${n.map((x) => x.en).join(',')}`}. We wish you a pleasant journey.`;
}
export const endText = (t: Trip) =>
  `We are arriving at the terminal ${last(t).en} station. Please take all your personal belongings with you. Thank you.`;
/** EMU3000; the times are those of the timetable. */
export function expressText(w: Words, en: boolean) {
  const { trip: t } = w,
    rest = t.stops.slice(at(w)),
    r = routeOf(t),
    by = (f: 'zh' | 'en') => rest.map((s) => `${nameOf(s)[f]}(${hhmm(s.arr)})`).join('、');
  return en
    ? `Welcome on board, train number ${t.no} bound for ${last(t).en},${t.service[1]}${r ? ` along ${r[1]}` : ''}, we will stop at ${by('en')}.`
    : `各位旅客您好，本列車是${t.no}次開往${last(t).zh}的${t.service[0]}，${r ? `${via(t)}，` : ''}沿途停靠：${by('zh')}。`;
}
export const lateText = (min: number) => `目前延遲:${min}分鐘。Delay:${min} minutes.`;
export function pushPullText(w: Words, en: boolean) {
  const { trip: t } = w,
    n = ahead(w);
  return en
    ? `Welcome on board, train ${t.no}, bound for ${last(t).en} station, type ${t.service[1]}. We will stop at ${n.map((x) => x.en).join(',')} stations, have a pleasant journey.`
    : `各位旅客您好：歡迎您的光臨，本列車是${t.no}次，${via(t)}開往${last(t).zh}站的${t.service[0]}，沿途停靠${n.map((x) => x.zh).join('、')}，祝您旅途愉快`;
}
/** Chu-Kuang coaches name every stop of the journey, passed or not. */
export function coachText({ trip: t }: Words) {
  const r = routeOf(t),
    n = t.stops.slice(1).map((s) => (s.code === '7030' ? '新城(太魯閣)' : nameOf(s).zh));
  return `本列車為第${t.no}次,${t.service[0]},${r ? `${r[0]},` : ''}終點站:${n.at(-1)},沿途停靠:${n.join(',')}。  歡迎搭乘, 祝旅途愉快!`;
}
export const FIRE =
  '本車廂設置有滅火器,緊急時請依標示位置取用。This car is equipped with a fire extinguisher. 緊急時請拉下車門旁把手,以人力開啟車門逃生。In case of emergency, pull the handle beside the door to escape from the train.';
export function tarokoText(w: Words, en: boolean) {
  const { trip: t } = w,
    n = ahead(w);
  return en
    ? `Welcome on board. This ${t.service[1]} train, number ${t.no}, We will stop at ${list(n.map((x) => x.en))}.`
    : `歡迎您的光臨!本列車是${t.no} 次,沿途停靠： ${n.map((x) => x.zh).join('、')}站,祝您旅途愉快。`;
}
export function puyumaText(w: Words, en: boolean) {
  const { trip: t } = w,
    n = ahead(w),
    r = routeOf(t),
    zh = n.map((x) => x.zh);
  return en
    ? `Welcome on board. This train, number ${t.no} is bound for ${last(t).en}${r ? ` via ${r[1]}` : ''}. We will stop at ${list(
        n.map((x) => x.en),
        ',',
      )}.`
    : `歡迎您的光臨!本列車是${t.no}次,${t.service[0]},${via(t)}開往${last(t).zh},沿途停靠${zh.length < 2 ? zh.join('') : `${zh.slice(0, -1).join('、')}及${zh.at(-1)}`}站。`;
}
