// One event told by several sources (rules 1 to 4 of docs/v2/sources.md, T16) and what TRA's page takes off a run (T17), on the words of 2026-12-26.
import { strict as assert } from 'node:assert';
import { newsItems, parseAlerts, readLines, readNews, type Alert } from '../../shared/notice.ts';
import { beganOf, datedOff } from '../../shared/words.ts';
import { partsOf } from '../../shared/model/partial.ts';
import { byWeight, merge } from '../../web/src/live/merge.ts';
import { lineList, newsList, newsText, trainPage } from '../../worker/pages.ts';
import { at, network, saved } from '../worker/lib/fake.ts';

const code = (n: string) => network.stations.find((s) => s.n === n)!.c;
/** The places as Incidents.where finds them, here by hand. */
const where = (a: Alert): string[][] => {
  const t = `${a.place ?? ''}${a.title}${a.sections.map((s) => s.an + s.bn).join()}`;
  if (/柳營|新營/.test(t)) return [['新營', '柳營', '林鳳營'].map(code)];
  if (/中壢/.test(t)) return [['中壢', '內壢'].map(code)];
  return [];
};
const now = at('2026-12-26T19:34:00'),
  lines = readLines(lineList(saved.lines), now),
  tdx = parseAlerts(JSON.parse(saved.alert128), now).list,
  text = newsText(saved.news132),
  items = newsList(saved.newsList).map((x) => {
    const own = newsItems(JSON.parse(saved.tdxNews)).find((y) => y.title === x.title);
    return x.title.includes('132') ? { ...x, ...text } : { ...x, text: own?.text ?? '', at: own?.at ?? x.at };
  }),
  news = readNews(items, now),
  ids = new Map<string, string>();
{
  const all = merge([...tdx, ...news, ...lines], where, ids).sort(byWeight(now));
  assert.equal(all.length, 2, all.map((a) => a.title).join('／'));
  const derail = all.find((a) => a.title.includes('132'))!,
    broke = all.find((a) => a !== derail)!;
  assert.deepEqual(derail.said.map((s) => s.from).sort(), ['lines', 'news']);
  assert.deepEqual(broke.said.map((s) => s.from).sort(), ['news', 'tdx']);
  assert.equal(derail.title, '132次出軌事故：新營-林鳳營', "the notice's own words first");
  assert.ok(!derail.news && !broke.news);
  assert.equal(broke.sections.length, 1);
  assert.equal(derail.closed, 'west');
  assert.ok(
    derail.said.every((s) => s.text.length > 20 && s.at > 0),
    'each with its words and time',
  );
  // the notice goes, the news stays: the event keeps its name and is marked, not over
  const gone = merge([...tdx, ...news, ...lines.map((x) => ({ ...x, gone: now }))], where, ids).find(
    (a) => a.id === derail.id,
  )!;
  assert.equal(gone.gone, now);
  assert.equal(gone.impact, 'single');
  // the news says it is over, later than the notice: the newer one is shown, the other below
  const over = merge(
    [
      ...lines,
      ...readNews(
        [
          {
            ...items[0],
            title: '今（26）日 132次自強號柳營站內行車事故，已於20時59分恢復雙線行車',
            updated: now / 1000,
          },
        ],
        now + 1000,
      ),
    ],
    where,
    ids,
  );
  assert.equal(over.length, 1);
  assert.equal(over[0].impact, 'restored');
  assert.equal(over[0].id, derail.id);
  assert.equal(over[0].said.length, 2);
  // two trains at one place are two events, and so is the same place much later
  const twice = [lines[0], { ...lines[0], id: 'x', cause: [{ no: '3202', what: '故障' }] }];
  assert.equal(merge(twice, where, new Map()).length, 2);
  const late = { ...lines[0], id: 'y', cause: [], since: lines[0].since! + 9 * 3600e3, published: now };
  assert.equal(merge([lines[0], late], where, new Map()).length, 2);
  assert.deepEqual(merge([], where, new Map()), []);
}
{
  // announced the evening before (news of 22:50): each train with its day and both ends, or it is not taken as cancelled
  const ref = at('2026-12-26T22:50:00'),
    say = (s: string) => datedOff(s, ref).map((x) => `${x.date.slice(6)} ${x.no} ${x.from.slice(-2)}${x.to}`);
  assert.deepEqual(
    say(
      '(三)配合事故搶修作業，明(27)日新營=潮州間3117次(新營05時02分開)、屏東=嘉義間3122次(屏東05時00分開)及高雄=嘉義間3118次(高雄05時03分開)停駛。',
    ),
    ['27 3117 新營潮州', '27 3122 屏東嘉義', '27 3118 高雄嘉義'],
  );
  assert.deepEqual(say('12月28日高雄=嘉義間3118、3120次停駛'), ['28 3118 高雄嘉義', '28 3120 高雄嘉義']);
  // the next morning (news of 07:40): a further item of the list leaves the day out, and names the train first
  assert.deepEqual(
    say(
      '(二) 配合事故搶修作業，今(27)日新營=潮州間3117次(新營05時02分開)、嘉義=沙崙間3709次(嘉義06時32分開)及嘉義=潮州間3127次(嘉義05時35分開)全區間停駛。\n(三) 3118次高雄=嘉義間(高雄05時03分開)及3168次潮州=嘉義間(潮州08時55分開)停駛。\n(四) 新營=隆田間公路接駁措施亦配合延長辦理至今日09時00分止。',
    ),
    ['27 3117 新營潮州', '27 3709 嘉義沙崙', '27 3127 嘉義潮州', '27 3118 高雄嘉義', '27 3168 潮州嘉義'],
  );
  assert.deepEqual(say('明(27)日3117、3119次新營=潮州間停駛'), ['27 3117 新營潮州', '27 3119 新營潮州']);
  // without a day in the item before, or after one that is no list of trains, it stays unread
  assert.deepEqual(say('(二) 今(27)日搶修。\n(三) 3118次高雄=嘉義間停駛。'), []);
  assert.deepEqual(say('3118次高雄=嘉義間停駛'), []);
  for (const s of [
    '明(27)日預計新營=潮州間3117次停駛',
    '今(26)日及明(27)日高雄=嘉義間3118次停駛',
    '明(27)日高雄=嘉義間3118次改由新營開出，其餘停駛',
    '明(27)日部分區間車停駛',
    '新營=林鳳營間以東線辦理單線雙向行車，受事故影響截短及停駛列車計18列次。',
  ])
    assert.deepEqual(say(s), [], s);
}
{
  // T17: the pages as TRA had them that evening
  const page = (no: string) => trainPage(saved[`train${no}`], '20261226', now / 1000)!,
    calls = (...n: string[]) => n.map((x) => (x.startsWith('(') ? { n: x.slice(1), pass: 1 } : { n: x }));
  const c132 = calls(
      '潮州',
      '屏東',
      '高雄',
      '新左營',
      '臺南',
      '(善化',
      '(新營',
      '嘉義',
      '(斗南',
      '彰化',
      '臺中',
      '新竹',
      '臺北',
      '七堵',
    ),
    p132 = partsOf(c132, page('132'))!;
  assert.deepEqual(p132, { off: [7], from: 0, cut: -1, gaps: [[4, 9]], instead: [{ from: 9, to: 13, by: 'PP' }] });
  const c1248 = calls('苗栗', '新竹', '中壢', '埔心', '鶯歌', '山佳', '南樹林', '樹林', '板橋', '臺北', '七堵', '基隆'),
    p1248 = partsOf(c1248, page('1248'))!;
  assert.deepEqual([p1248.from, p1248.cut, p1248.gaps], [0, 5, []]);
  const c3023 = calls('新左營', '高雄', '屏東', '潮州', '崁頂', '南州', '林邊', '佳冬', '枋寮'),
    p3023 = partsOf(c3023, page('3023'))!;
  assert.deepEqual([p3023.from, p3023.cut, p3023.gaps], [0, 4, []]);
  const c3782 = [...new Set(page('3782').off)].map((n) => ({ n }));
  assert.deepEqual([c3782.length > 15, partsOf(c3782, page('3782'))!.cut], [true, 0], 'does not run at all');
  assert.equal(partsOf(calls('通霄', '後龍'), page('146')), null, 'late, and tickets are not taken: nothing is off');
  // the beginning only, and a note about stations this run does not know
  assert.deepEqual(
    partsOf(calls('苗栗', '豐富', '造橋', '竹南', '新竹'), {
      off: ['苗栗', '豐富', '造橋'],
      note: '本列車苗栗-竹南間停駛',
    }),
    { off: [0, 1, 2], from: 3, cut: -1, gaps: [], instead: [] },
  );
  assert.equal(partsOf(calls('苗栗', '竹南'), { off: [], note: '本列車花蓮-臺東間停駛' }), null);
  assert.deepEqual(partsOf(calls('苗栗', '造橋', '竹南'), { off: [], note: '本列車苗栗-竹南間停駛' })!.cut, 0);
}
{
  // when it happened, and every time the line was hoped to be back: the news of 2026-12-26 and 27
  const say = (id: string, title: string, at: string) => ({
      id,
      title,
      text: '一. 發生時間：115年12月26日15時09分\n二. 發生地點：縱貫線(新營=林鳳營間)(約K322+700處)',
      url: '',
      at: Date.parse(at) / 1000,
    }),
    list = readNews(
      [
        say(
          'a',
          '昨(12/26)日132次新自強號柳營站行車事故，經臺鐵公司連夜全力搶修，預估07時00分完成搶修作業，恢復雙線通車',
          '2026-12-27T06:00:00+08:00',
        ),
        say(
          'b',
          '昨(12/26)日132次新自強號柳營站行車事故，臺鐵公司07時14分已先恢復單線雙向通車，並持續全力搶修中，預估09時00分恢復雙線通車',
          '2026-12-27T07:40:00+08:00',
        ),
      ],
      Date.parse('2026-12-27T08:00:00+08:00'),
    ),
    [e] = merge(list, () => [['4110', '4120', '4130']], new Map());
  assert.equal(e.began, Date.parse('2026-12-26T15:09:00+08:00'));
  assert.deepEqual(
    e.said.map((s) => s.expect && new Date(s.expect + 288e5).toISOString().slice(5, 16)),
    ['12-27T09:00', '12-27T07:00'],
  );
  assert.equal(beganOf('發生時間：115年13月26日15時09分'), null);
  assert.equal(beganOf('今日15時09分發生'), null, 'no day given');
}
console.log('one event, many sources: ok');
