// Station names by sound: ㄊㄞˊㄅㄟˇ, ㄊㄅ, 臺ㄅ or a homophone the input method guessed first (龍田 for 隆田) all find their station,
// already while the characters are still being composed.

/** One syllable a line: the characters in station names read that way, then after | common ones an input method offers instead. */
const TABLE = `ㄅㄚ 八|巴疤芭捌吧
ㄅㄚˊ 拔|跋
ㄅㄞˇ 百|擺柏佰
ㄅㄞˊ 白
ㄅㄢˇ 板|版闆
ㄅㄠˇ 保|寶飽堡
ㄅㄟˇ 北
ㄅㄧˋ 壁|必畢避碧閉幣
ㄅㄧㄢ 邊|編鞭
ㄆㄧㄥˊ 平屏坪|瓶評憑萍蘋
ㄆㄨˇ 埔|普譜浦
ㄇㄚˊ 麻
ㄇㄟˇ 美|每鎂
ㄇㄧㄠˊ 苗|描瞄
ㄇㄧㄣˊ 民
ㄇㄨˇ 牡|母畝姆
ㄈㄣ 分|紛芬氛
ㄈㄤ 枋芳|方坊
ㄈㄥ 豐|風峰封瘋蜂楓鋒
ㄈㄥˋ 鳳|奉縫
ㄈㄨˊ 福浮|服扶符伏
ㄈㄨˋ 富復|父付負副婦附傅
ㄉㄚˋ 大
ㄉㄜˊ 德|得
ㄉㄡˇ 斗|抖陡
ㄉㄧㄠ 貂|雕刁叼凋
ㄉㄧㄥˇ 頂|鼎
ㄉㄨˇ 堵|賭睹肚
ㄉㄨˋ 肚|度渡杜
ㄉㄨㄢ 端
ㄉㄨㄥ 東冬
ㄉㄨㄥˋ 硐|動洞凍棟
ㄉㄢ 丹|單擔
ㄊㄚˇ 塔
ㄊㄞˊ 臺|台抬檯颱
ㄊㄞˋ 太泰|態
ㄊㄠˊ 桃|逃陶淘萄
ㄊㄡˊ 頭|投
ㄊㄢˊ 潭談壇|彈痰譚
ㄊㄤˊ 堂|糖唐塘
ㄊㄧㄢˊ 田|甜填
ㄊㄧㄥˊ 亭|停庭
ㄊㄨㄣˊ 屯|豚臀
ㄊㄨㄥ 通
ㄊㄨㄥˊ 桐銅硐|同童瞳
ㄋㄟˋ 內
ㄋㄢˊ 南楠|男難
ㄋㄨㄢˇ 暖
ㄌㄜˋ 樂|勒
ㄌㄞˊ 來
ㄌㄧˇ 里裡|理李禮
ㄌㄧˋ 栗壢|力利立麗例歷
ㄌㄧㄠˊ 寮|聊療遼
ㄌㄧㄡˊ 榴|留流劉
ㄌㄧㄡˇ 柳
ㄌㄧㄡˋ 六
ㄌㄧㄢˊ 蓮|連聯憐簾
ㄌㄧㄣˊ 林麟|鄰臨淋
ㄌㄧㄥˇ 嶺|領
ㄌㄢˊ 蘭|藍籃欄
ㄌㄨˋ 路鹿祿|錄陸露
ㄌㄨㄛˊ 羅鑼|螺蘿邏
ㄌㄨㄛˋ 洛|落
ㄌㄨㄣˊ 崙|輪倫淪
ㄌㄨㄥˊ 隆龍瀧|聾籠嚨
ㄍㄜ 歌|哥割鴿
ㄍㄠ 高|糕膏
ㄍㄤˇ 港
ㄍㄤ 岡|剛鋼缸綱
ㄍㄨˇ 古鼓|骨股谷
ㄍㄨㄟ 龜歸|規閨瑰
ㄍㄨㄟˋ 貴|桂櫃跪
ㄍㄨㄢ 關|官觀冠
ㄍㄨㄢˇ 館|管
ㄍㄨㄤ 光
ㄍㄨㄥ 工功|公攻宮供恭
ㄍㄨㄥˋ 貢|共
ㄎㄜ 科|棵顆柯
ㄎㄢˇ 崁|砍侃
ㄎㄢˋ 崁|看
ㄎㄤ 康|糠慷
ㄎㄥ 坑
ㄎㄨㄞˋ 塊|快筷
ㄏㄜˊ 和合|河何荷盒
ㄏㄞˇ 海
ㄏㄡˊ 猴|喉
ㄏㄡˋ 後后|厚候
ㄏㄢˋ 漢|汗旱焊
ㄏㄥˊ 橫|恆衡
ㄏㄨˊ 湖|胡壺糊蝴
ㄏㄨㄚ 花
ㄏㄨㄚˊ 華|滑划
ㄏㄨㄚˋ 化|畫話
ㄐㄧ 基|機雞積激
ㄐㄧˊ 集吉|急及級極即
ㄐㄧㄚ 家佳加嘉
ㄐㄧㄚˇ 甲|假
ㄐㄧㄝˊ 結|節潔傑截
ㄐㄧㄠ 礁|交教焦膠郊
ㄐㄧㄠˇ 腳|角餃
ㄐㄧㄡˇ 九|酒久
ㄐㄧㄣ 金|今斤津
ㄐㄧㄥ 精菁|經京驚睛
ㄐㄧㄥˇ 景井|警頸
ㄐㄧㄥˋ 靖|敬靜鏡淨競
ㄑㄧ 七|漆妻期欺
ㄑㄧˊ 崎|其奇騎棋旗齊
ㄑㄧㄠˊ 橋|喬瞧
ㄑㄧㄢ 千|牽鉛簽
ㄑㄧㄥ 清|青輕傾
ㄑㄧㄥˋ 慶
ㄑㄩ 曲|區屈驅
ㄑㄩㄢˊ 泉權|全拳
ㄒㄧ 溪西|希吸
ㄒㄧˋ 汐|細系戲
ㄒㄧㄠ 霄|消銷宵簫
ㄒㄧㄣ 新|心辛欣薪
ㄒㄧㄤ 香|鄉相箱
ㄒㄧㄥ 興|星猩腥
ㄒㄧㄥˋ 姓|性幸杏
ㄒㄩㄝˊ 學
ㄒㄩㄥˊ 雄|熊
ㄓ 知|之支隻汁枝
ㄓˇ 止|只紙指址
ㄓˋ 志|智治製至
ㄓㄣˋ 鎮|陣震振
ㄓㄤ 彰|張章
ㄓㄥˋ 正|政證鄭
ㄓㄡ 洲州|周週粥
ㄓㄨˊ 竹|築逐燭
ㄓㄨㄛˊ 濁|酌
ㄓㄨㄟ 追|椎錐
ㄓㄨㄤ 庄莊|裝樁妝
ㄓㄨㄥ 中|鐘忠終鍾
ㄔˊ 池|持遲
ㄔㄜ 車
ㄔㄠˊ 潮|朝巢
ㄔㄤˊ 長|常場腸嚐
ㄔㄥˊ 城成埕|程承乘誠
ㄔㄨㄥˊ 崇|蟲
ㄕ 獅|師詩失施濕
ㄕˊ 十石|時食實拾
ㄕˋ 市勢士|是事世式室試
ㄕㄜˋ 社|設射攝涉
ㄕㄚ 沙|砂殺紗
ㄕㄡˋ 壽|受售授瘦
ㄕㄢ 山|珊衫
ㄕㄢˋ 善|扇擅
ㄕㄤˋ 上|尚
ㄕㄨˋ 樹術|數述束
ㄕㄨㄟˇ 水
ㄕㄨㄤ 雙|霜
ㄖˋ 日
ㄖㄣˊ 仁|人
ㄖㄨㄟˋ 瑞|銳
ㄖㄨㄥˊ 榮|容溶融絨
ㄗˇ 子梓|紫籽仔
ㄗㄠˋ 造|皂灶躁
ㄗㄢˋ 讚|贊暫
ㄗㄨˊ 族|足
ㄗㄨㄛˇ 左
ㄘㄨㄛˋ 厝|錯措挫
ㄘㄨㄣ 村
ㄙˋ 四|似寺
ㄙㄢ 三
ㄙㄨ 蘇|酥
ㄙㄨㄟˋ 穗|歲碎
ㄙㄨㄥ 松|鬆
ㄠˋ 澳|奧傲
ㄢ 安
ㄦˋ 二
ㄧˊ 宜|移疑姨遺
ㄧˋ 義|意易藝億議
ㄧㄝˇ 野|也
ㄧㄤˊ 楊|羊洋陽
ㄧㄥ 鶯|英應鷹嬰
ㄧㄥˊ 營|迎贏螢
ㄨ 烏|屋巫污
ㄨˇ 五武|舞午
ㄨㄞˋ 外
ㄨㄟˊ 惟|圍維唯
ㄨㄢ 灣|彎
ㄨㄢˋ 萬
ㄨㄣˊ 文|聞紋
ㄨㄤˋ 望|旺忘
ㄩˋ 玉|育浴預遇
ㄩㄢˊ 源原員園|元圓緣
ㄩㄢˋ 苑|院願怨
ㄩㄥˇ 永|勇泳湧
ㄇㄟˊ 梅|沒媒煤
ㄇㄧㄥˊ 鳴|明名銘
ㄎㄡˇ 口
ㄅㄣˇ 本`;

const LETTER = /[ㄅ-ㄩ]/,
  TONE = /[ˊˇˋ˙]/;
/** Every reading of a character, the usual one for station names first. */
const readings = new Map<string, string[]>();
const add = (c: string, z: string) => {
  const l = readings.get(c);
  if (!l) readings.set(c, [z]);
  else if (!l.includes(z)) l.push(z);
};
const rows = TABLE.split('\n').map((l) => {
  const [z, chars] = l.split(' ');
  return [z, ...chars.split('|')] as [string, string, string?];
});
/** 硐 and 崁 are read two ways; the one TRA romanises comes first. */
for (const [c, z] of [
  ['硐', 'ㄊㄨㄥˊ'],
  ['崁', 'ㄎㄢˇ'],
] as const)
  add(c, z);
for (const [z, own] of rows) for (const c of own) add(c, z);
for (const [z, , like] of rows) for (const c of like ?? '') add(c, z);
export const readingsOf = (c: string): string[] => readings.get(c) ?? [];
/** The usual reading of a name, a syllable per character; null when a character is not in the table. */
export function zhuyin(name: string): string[] | null {
  const l = [...name].map((c) => readings.get(c)?.[0]);
  return l.every((x) => x) ? (l as string[]) : null;
}

/** `from` and `to`: which characters of the name were matched; `whole`: nothing is left over; `loose`: only by a homophone. */
export interface Heard {
  from: number;
  to: number;
  whole: boolean;
  loose: boolean;
}
/** Whether what is typed so far may become this name. Each syllable may be given in full, by its first letters, or as a character. */
export function heard(typed: string, name: string): Heard | null {
  const q = [...typed.replace(/[\s'ˉ]/g, '')],
    n = [...name.replace(/台/g, '臺')];
  if (!q.length) return null;
  const tail = ['ㄓㄢˋ', 'ㄔㄜ', 'ㄏㄨㄛˇ']; // 站, 車站 and 火車站 may follow a whole name
  const step = (i: number, k: number, from: number, loose: boolean, cut: boolean): Heard | null => {
    if (i === q.length) return { from, to: Math.min(k, n.length), whole: from === 0 && k >= n.length && !cut, loose };
    const c = q[i];
    if (k >= n.length) return from || cut ? null : ending(i) ? { from, to: n.length, whole: true, loose } : null;
    if (!LETTER.test(c)) {
      if (c === n[k] || (c === '台' && n[k] === '臺')) return step(i + 1, k + 1, from, loose, cut);
      return readingsOf(c).some((z) => readingsOf(n[k]).includes(z)) ? step(i + 1, k + 1, from, true, cut) : null;
    }
    let best: Heard | null = null;
    for (const z of readingsOf(n[k])) {
      const letters = z.replace(TONE, ''),
        tone = z.slice(letters.length);
      let m = 0;
      while (m < letters.length && q[i + m] === letters[m]) m++;
      for (let u = m; u > 0; u--) {
        // the longest first, then shorter, as in ㄊㄅ
        const full = u === letters.length,
          told = full && TONE.test(q[i + u] ?? '');
        if (told && q[i + u] !== tone) continue;
        if (!full && TONE.test(q[i + u] ?? '')) continue;
        const r = step(i + u + (told ? 1 : 0), k + 1, from, loose, cut || !full);
        if (r && (!best || Number(r.whole) > Number(best.whole))) best = r;
        if (r?.whole) return r;
      }
    }
    return best;
  };
  const ending = (i: number) => {
    const rest = q.slice(i).join('');
    return [
      tail[0],
      tail[1] + tail[0],
      tail[2] + tail[1] + tail[0],
      '站',
      '車站',
      '火車站',
      `車${tail[0]}`,
      `火車${tail[0]}`,
    ].some((t) => t.startsWith(rest));
  };
  for (let k = 0; k < n.length; k++) {
    const r = step(0, k, k, false, false);
    if (r) return r;
  }
  return null;
}
export const hasZhuyin = (s: string) => /[ㄅ-ㄩ]/.test(s);

/** The standard keyboard (大千): what comes out when someone types Zhuyin without having switched the input method on. */
const KEYS: Record<string, string> = Object.fromEntries(
  [...'1qaz2wsxedcrfv5tgbyhnujm8ik,9ol.0p;/-']
    .map((k, i) => [k, 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ'[i]])
    .concat([
      ['3', 'ˇ'],
      ['4', 'ˋ'],
      ['6', 'ˊ'],
      ['7', '˙'],
      [' ', ''],
    ]),
);
/** Zhuyin for keys pressed in English mode, or null when it cannot be meant that way. A train number is never read like this. */
export function fromKeys(s: string): string | null {
  const t = s.toLowerCase();
  if (t.trim().length < 2 || /^[\d\s]+$/.test(t) || ![...t].every((k) => k in KEYS)) return null;
  const z = [...t].map((k) => KEYS[k]).join('');
  return /^(?:[ㄅ-ㄙ]?[ㄧㄨㄩ]?[ㄚ-ㄦ]?[ˊˇˋ˙]?)+$/.test(z) && LETTER.test(z[0]) ? z : null;
}
