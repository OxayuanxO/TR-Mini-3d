// The rules for live data, without any network: usage budget, sign-in, expired tokens, platform habits, notices, pacing, shared tabs.
import { createServer } from 'node:http';
import { strict as assert } from 'node:assert';
import { cutFrom, doubtful, lastStop, startFrom } from '../../shared/model/cancel.ts';
import { jams } from '../../shared/model/jam.ts';
import { parseAlerts, parseCancels, parseNews } from '../../shared/notice.ts';
import { causeOf, closedTrack, impactOf, readNotice, sinceOf } from '../../shared/words.ts';
import { keepNewer, monthNow, pace, points, Tdx, usual, type Board, type Store } from '../../shared/tdx.ts';
let token = 0,
  reject = false,
  hits = 0,
  lastUrl = '';
const srv = createServer((q, r) => {
  const j = (c: number, o: unknown) => {
    r.writeHead(c, { 'content-type': 'application/json' });
    r.end(JSON.stringify(o));
  };
  let b = '';
  q.on('data', (d) => (b += d)).on('end', () => {
    if (q.url!.endsWith('/token')) {
      const ok = new URLSearchParams(b).get('client_secret') === 'good';
      if (ok) token++;
      return j(ok ? 200 : 401, { access_token: `t${token}`, expires_in: 86400 });
    }
    hits++;
    lastUrl = q.url!;
    if (q.url!.includes('Alert'))
      return j(200, {
        UpdateTime: '2026-12-16T10:00:00+08:00',
        UpdateInterval: 120,
        Alerts: [
          { AlertID: 'a1', Title: '颱風停駛', Description: '第 105 次停駛。', Status: 2, Level: 1, Scope: null },
        ],
      });
    if (q.url!.includes('TRA/News')) return j(200, { Newses: [] });
    if (reject) {
      reject = false;
      return j(401, {});
    }
    j(
      200,
      q.url!.includes('TrainLiveBoard')
        ? {
            SrcUpdateTime: '2026-12-12T15:00:00+08:00',
            UpdateTime: '2026-12-12T15:00:30+08:00',
            UpdateInterval: 60,
            TrainLiveBoards: [
              { TrainNo: '1', StationID: '1000', TrainStationStatus: 1, DelayTime: 3 },
              {
                TrainNo: '149',
                StationID: '4150',
                TrainStationStatus: 2,
                DelayTime: 0,
                UpdateTime: '2026-12-16T23:02:20+08:00',
              },
            ],
          }
        : {
            StationLiveBoards: [
              { TrainNo: '1', StationID: '1000', Platform: ' 4 ' },
              { TrainNo: '2', StationID: '1000', Platform: '' },
            ],
          },
    );
  });
});
await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
const host = `http://127.0.0.1:${(srv.address() as { port: number }).port}`,
  store = (): Store => {
    let v = {};
    return {
      get: () => v,
      set: (x) => {
        v = x;
      },
    };
  };
const s = store(),
  t = new Tdx('a', 'good', s, 3, host),
  b = await t.board(true);
assert.deepEqual(b.trains['1'], { delay: 3, station: '1000', status: 1 });
assert.equal(b.trains['149'].seen, Date.parse('2026-12-16T23:02:20+08:00'), 'when TRA last updated a train');
assert.deepEqual(b.platforms, { '1000|1': '4' });
assert.equal(t.usage().calls, 2);
await t.board(false);
assert.equal(token, 1, 'token is reused');
reject = true;
await t.board(false);
assert.equal(token, 2, 'expired token is renewed once');
await assert.rejects(new Tdx('a', 'bad', store(), 3, host).board(false), /不接受這組金鑰/);
const full = store();
full.set({ usage: { month: monthNow(), calls: 4500, bytes: 0 } });
const before = hits;
await assert.rejects(new Tdx('a', 'good', full, 3, host).board(false), /額度/);
assert.equal(hits, before, 'no call once the budget is used');
const old = store();
old.set({ usage: { month: '2026-01', calls: 4500, bytes: 0 } });
await new Tdx('a', 'good', old, 3, host).board(false);
assert.equal(old.get().usage!.calls, 1, 'a new month starts from zero');
assert.equal(points({ month: '', calls: 1500, bytes: 150e6 }), 2);
assert.equal(usual({ updated: '', items: { k: { 3: 5, 4: 1 } } }, 'k'), '3');
assert.equal(usual({ updated: '', items: { k: { 3: 2, 4: 2 } } }, 'k'), null);
assert.match(
  lastUrl,
  /TrainLiveBoard\?%24select=TrainNo%2CStationID%2CTrainStationStatus%2CDelayTime/,
  'only the fields used are asked for',
);
assert.equal(b.next, Date.parse('2026-12-12T15:01:30+08:00'), 'next update comes from TDX');
const feed = await t.alerts();
assert.deepEqual(
  feed.list.map((a) => a.cancelled),
  [['105']],
);
assert.equal(feed.next, Date.parse('2026-12-16T10:02:00+08:00'));

// Notices: a quiet day can look several ways, and only plain words stop a train.
const now = Date.parse('2026-12-16T12:00:00+08:00'),
  A = (x: object) => parseAlerts({ Alerts: [{ AlertID: 'x', Status: 2, ...x }] }, now).list;
for (const quiet of [
  null,
  {},
  { Alerts: null },
  { Alerts: [] },
  { Alerts: [{ Title: '營運正常', Description: '目前全線營運正常', Status: 1 }] },
  { Alerts: [{ Status: 1, Title: '', Description: '' }] },
])
  assert.equal(parseAlerts(quiet, now).list.length, 0, JSON.stringify(quiet));
const off = A({
  Title: '颱風停駛',
  Description: '因颱風影響，今日第 105、107 次及 2131 次停駛。其餘列車照常行駛。',
})[0];
assert.deepEqual(off.cancelled, ['105', '107', '2131']);
assert.deepEqual(off.partial, []);
const part = A({
  Title: '花東線部分停駛',
  Description: '區間車 1234 次花蓮-臺東間停駛，改以公路接駁。4123 次延誤約 10 分。',
})[0];
assert.deepEqual(part.partial, ['1234']);
assert.deepEqual(part.cancelled, []);
assert.deepEqual(part.trains.sort(), ['1234', '4123']);
assert.deepEqual(
  A({ Title: '恢復行駛', Description: '第 105 次恢復正常行駛。' })[0].cancelled,
  [],
  'resumed is not cancelled',
);
assert.deepEqual(
  readNotice('10:30 起暫停售票，延誤 10 分，共 12 車次受影響', []).trains,
  [],
  'times, minutes and counts are not train numbers',
);
assert.deepEqual(
  A({ Title: '停駛', Description: '下列車次停駛。', Scope: { Trains: [{ TrainNo: '0408' }, { TrainNo: '172' }] } })[0]
    .cancelled,
  ['408', '172'],
  'listed trains',
);
assert.deepEqual(
  A({ Title: '受影響', Description: '下列車次可能延誤。', Scope: { Trains: [{ TrainNo: '172' }] } })[0].cancelled,
  [],
  'listed but not stopped',
);
// What TDX really sends for "no time": a year-1 placeholder (seen 2026-12-16).
const none = '0001-01-01T00:00:00+08:06',
  open = A({ Title: '停駛', Description: '第 105 次停駛', StartTime: none, EndTime: none, PublishTime: none })[0];
assert.deepEqual([open.start, open.end, open.published], [null, null, null], 'placeholder times are not times');
const empty = parseAlerts({ UpdateTime: none, UpdateInterval: 120, SrcUpdateTime: none, Alerts: [] }, now);
assert.deepEqual([empty.at, empty.list.length, empty.next], [now, 0, undefined], 'a quiet day as TDX sends it');
assert.equal(
  A({ Title: '已結束', Description: '第 105 次停駛', EndTime: '2026-12-16T08:00:00+08:00' }).length,
  0,
  'ended notices are dropped',
);
const order = parseAlerts(
  {
    Alerts: [
      {
        AlertID: 'later',
        Title: '明日施工',
        Description: '施工',
        Status: 2,
        Level: 1,
        StartTime: '2026-12-17T08:00:00+08:00',
      },
      { AlertID: 'light', Title: '輕微延誤', Description: '延誤', Status: 2, Level: 3 },
      { AlertID: 'stop', Title: '全線停駛', Description: '全線暫停營運', Status: 0, Level: 1 },
      {
        AlertID: 'mid',
        Title: '中度',
        Description: '延誤',
        Status: 2,
        Level: 2,
        Scope: {
          Stations: [{ StationID: '1000' }],
          LineSections: [
            {
              StartingStationID: '1000',
              EndingStationID: '1020',
              StartingStationName: { Zh_tw: '臺北' },
              EndingStationName: '板橋',
            },
          ],
        },
      },
    ],
  },
  now,
).list;
assert.deepEqual(
  order.map((a) => a.id),
  ['stop', 'mid', 'light', 'later'],
  'worst first, upcoming last',
);
assert.deepEqual(order[1].sections, [{ a: '1000', b: '1020', an: '臺北', bn: '板橋', note: '' }]);
assert.deepEqual(order[1].stations, ['1000']);

// Sudden disruptions, read from the words and not from TDX's Level. The first case is the shape of a real notice (2026-12-16).
const realFatal = {
  AlertID: 'f',
  Title: '死傷事故',
  Description:
    '隆田 <--> 善化 : 受隆田=善化間死傷事故影響，臺鐵自23:03起隆田站至善化站間路線不通，南下/北上列車有延誤情形，敬請見諒！\n',
  Status: 2,
  Level: 3,
  Effect: '254',
  Direction: 2,
  StartTime: '2026-12-16T23:30:11+08:00',
  EndTime: '2026-12-17T23:59:59+08:00',
  PublishTime: '2026-12-16T23:30:11+08:00',
  Scope: {
    NetworkList: { NetworkID: '', NetworkName: '' },
    Stations: [{ StationID: '4150', StationName: '隆田' }],
    Lines: [{ LineName: '西部幹線' }],
    Trains: [],
    LineSections: [
      {
        LineID: 'WL',
        StartingStationID: '4150',
        StartingStationName: '隆田',
        EndingStationID: '4170',
        EndingStationName: '善化',
        Description: '隆田,拔林,善化',
      },
    ],
  },
};
const fatal = parseAlerts({ Alerts: [realFatal] }, Date.parse('2026-12-16T23:55:00+08:00')).list[0];
assert.equal(fatal.impact, 'blocked', 'a closed line is the worst case whatever the Level says');
assert.equal(fatal.effect, '', 'number codes are not shown');
assert.ok(!fatal.text.includes('<-->'), 'the repeated header is dropped');
assert.equal(fatal.openEnd, true);
assert.equal(fatal.since, Date.parse('2026-12-16T23:03:00+08:00'), 'the time in the words, not the notice time');
assert.deepEqual(fatal.sections, [{ a: '4150', b: '4170', an: '隆田', bn: '善化', note: '隆田,拔林,善化' }]);
for (const [t, want] of [
  ['號誌故障，新竹=竹南間單線雙向行車', 'single'],
  ['落石，瑞芳=侯硐間路線中斷', 'blocked'],
  ['預計02:00恢復通車，目前仍不通', 'blocked'],
  ['已恢復雙線通車', 'restored'],
  ['電車線故障，列車延誤約20分', 'slow'],
  ['颱風影響，全線停駛', 'blocked'],
] as const)
  assert.equal(impactOf(t), want, t);
// other kinds of sudden trouble, written the way TRA writes them
const one = (Description: string, extra: Record<string, unknown> = {}) =>
  parseAlerts(
    {
      Alerts: [
        {
          AlertID: 'x',
          Title: '營運通阻',
          Description,
          Status: 2,
          PublishTime: '2026-10-29T19:30:00+08:00',
          StartTime: '2026-10-29T19:30:00+08:00',
          ...extra,
        },
      ],
    },
    Date.parse('2026-10-29T20:00:00+08:00'),
  ).list[0];
const wire = one(
  '受善化=新市間電車線斷落影響，臺鐵自19:10起善化=新市間雙向不通，以公路汽車接駁，預計明(30)日首班車前恢復通車。',
);
assert.equal(wire.impact, 'blocked');
assert.equal(wire.bridge, true, 'bus bridge');
assert.equal(wire.since, Date.parse('2026-10-29T19:10:00+08:00'));
const east = one('東正線預計21:30搶通，屆時單線雙向行車。');
assert.equal(east.impact, 'single');
assert.equal(east.expect, Date.parse('2026-10-29T21:30:00+08:00'));
assert.equal(
  one('號誌故障，預計01:00恢復通車，目前路線不通').expect,
  Date.parse('2026-10-30T01:00:00+08:00'),
  'past midnight is the next day',
);
assert.equal(one('預計晚間9時30分恢復通車').expect, Date.parse('2026-10-29T21:30:00+08:00'));
const back = one('隆田=善化間已恢復雙線正常行車。', { Status: 1, Title: '恢復正常' });
assert.equal(back?.impact, 'restored', 'restored stays visible for a while');
assert.equal(
  parseAlerts(
    {
      Alerts: [
        { Title: '恢復正常', Description: '已恢復雙線正常行車', Status: 1, UpdateTime: '2026-10-29T15:00:00+08:00' },
      ],
    },
    Date.parse('2026-10-30T04:00:00+08:00'),
  ).list.length,
  0,
  'not the day after: until then the page says for how long, by the trains still late from it',
);
assert.equal(
  parseAlerts({ Alerts: [{ Title: '正常營運', Description: '全線正常營運', Status: 1 }] }).list.length,
  0,
  'a quiet day is no notice',
);
// the same notice as the line comes back, in TRA's words: first one track, then both
const later = (Description: string) =>
  parseAlerts(
    { Alerts: [{ ...JSON.parse(JSON.stringify(realFatal)), Description, UpdateTime: '2026-12-17T01:20:00+08:00' }] },
    Date.parse('2026-12-17T01:25:00+08:00'),
  ).list[0];
const oneTrack = later(
  '隆田 <--> 善化 : 受隆田=善化間死傷事故影響，臺鐵自01:15起隆田=善化間東正線恢復通車，採單線雙向行車，列車仍有延誤。',
);
assert.equal(oneTrack.impact, 'single', 'one track back');
assert.equal(oneTrack.since, Date.parse('2026-12-17T01:15:00+08:00'));
const both = later('隆田 <--> 善化 : 受3187次平交道死傷事故影響，臺鐵自01:40起，隆田=善化間已恢復雙線正常行車。');
assert.equal(both.impact, 'restored', 'both tracks back');
assert.equal(both.since, Date.parse('2026-12-17T01:40:00+08:00'), 'when it came back');
assert.equal(later('隆田=善化間預計01:30恢復通車，目前仍路線不通。').impact, 'blocked', 'a promise is not a recovery');
assert.equal(one('颱風影響，東部幹線全線停駛。', { Scope: { Lines: [{ LineName: '東部幹線' }] } }).impact, 'blocked');
assert.equal(sinceOf('自0:45起不通', Date.parse('2026-12-17T01:10:00+08:00')), Date.parse('2026-12-17T00:45:00+08:00'));
assert.equal(
  sinceOf('自23:50起不通', Date.parse('2026-12-17T00:10:00+08:00')),
  Date.parse('2026-12-16T23:50:00+08:00'),
  'the night before',
);
assert.deepEqual(
  parseCancels({
    StationLiveBoards: [
      { StationID: '4150', TrainNo: '0149', RunningStatus: 2 },
      { StationID: '4170', TrainNo: '149', RunningStatus: 2 },
      { StationID: '4170', TrainNo: '3282', RunningStatus: 1 },
    ],
  }),
  { 149: ['4150', '4170'] },
);
// 2026-12-25, something on the line between 苗栗 and 銅鑼: what the boards marked at 20:28, and beside it what TRA's own page said of each train
{
  const run = (l: [string, string][]) => l.map(([c, t]) => ({ c, arr: +t.slice(0, 2) * 3600 + +t.slice(3) * 60 })),
    at = 20 * 3600 + 28 * 60,
    both = (
      calls: { c: string; arr: number }[],
      marks: string[],
      last: Parameters<typeof cutFrom>[2],
      sec: number | null = at,
    ) => [
      startFrom(calls, marks, last, sec),
      startFrom(calls, marks, last, sec) ? -1 : cutFrom(calls, marks, last, sec),
    ];
  const t1288 = run([
    ['苗栗', '21:28'],
    ['豐富', '21:32'],
    ['造橋', '21:37'],
    ['竹南', '21:43'],
    ['崎頂', '21:48'],
    ['新竹', '22:02'],
    ['臺北', '23:46'],
    ['基隆', '24:30'],
  ]);
  assert.deepEqual(both(t1288, ['苗栗', '豐富', '造橋'], null), [3, -1], '苗栗-竹南間停駛: runs from 竹南');
  assert.deepEqual(both(t1288, ['苗栗', '豐富', '造橋'], null, null), [3, -1], 'without the live board too');
  assert.deepEqual(both(t1288, ['造橋'], null, 21 * 3600 + 36 * 60), [3, -1], 'marks that are gone by then');
  assert.deepEqual(
    both(t1288, ['苗栗', '豐富', '造橋'], { station: '竹南', status: 2, quiet: 1 }, 21 * 3600 + 46 * 60),
    [3, -1],
    'on its way',
  );
  assert.deepEqual(both(t1288, ['苗栗', '豐富', '造橋'], { station: '新竹', status: 2, quiet: 1 }, 22 * 3600), [3, -1]);
  assert.deepEqual(
    both(
      t1288,
      t1288.map((c) => c.c),
      null,
    ),
    [0, 0],
    'every stop marked: off altogether',
  );
  assert.deepEqual(
    both(t1288, ['豐富', '造橋'], { station: '苗栗', status: 2, quiet: 1 }, 21 * 3600 + 30 * 60),
    [0, -1],
    'seen leaving its first stop: it runs, two stops are left out',
  );
  const t2270 = run([
    ['新烏日', '20:36'],
    ['臺中', '20:48'],
    ['豐原', '21:26'],
    ['銅鑼', '21:49'],
    ['苗栗', '22:00'],
  ]);
  assert.deepEqual(
    both(
      t2270,
      t2270.map((c) => c.c),
      null,
    ),
    [0, 0],
    '新烏日-苗栗間停駛',
  );
  assert.deepEqual(
    both(t2270, ['豐原', '銅鑼', '苗栗'], null, 21 * 3600),
    [0, 0],
    'the first marks gone, its last stop still marked',
  );
  const t1237 = run([
    ['新竹', '20:24'],
    ['香山', '20:34'],
    ['崎頂', '20:40'],
    ['竹南', '20:45'],
    ['造橋', '20:50'],
    ['苗栗', '21:01'],
  ]);
  assert.deepEqual(
    both(t1237, ['竹南', '造橋', '苗栗'], { station: '新竹', status: 2, quiet: 1 }),
    [0, 3],
    'ends before 竹南',
  );
  // twenty minutes later it is eleven minutes late and the mark at 竹南 is gone: opened now, the page cannot tell; opened before, it knows of 崎頂
  const late = { station: '香山', status: 2, quiet: 1 },
    m47 = 20 * 3600 + 47 * 60;
  assert.deepEqual(both(t1237, ['造橋', '苗栗'], late, m47), [0, 4]);
  assert.deepEqual(doubtful(t1237, 4, late, m47, m47), [2, 3]);
  assert.deepEqual(doubtful(t1237, 3, late, m47, at), [], 'marks kept since 20:28');
  assert.deepEqual(
    doubtful(t1237, 3, { station: '新竹', status: 2, quiet: 1 }, at, at),
    [],
    'still ahead: what has no mark is served',
  );
  const t1227 = run([
    ['新竹', '19:13'],
    ['香山', '19:24'],
    ['崎頂', '19:35'],
    ['竹南', '19:40'],
    ['造橋', '19:45'],
    ['苗栗', '19:56'],
  ]);
  assert.deepEqual(both(t1227, ['竹南'], { station: '香山', status: 2, quiet: 55 }), [0, 3], '崎頂-苗栗間停駛');
  assert.deepEqual(
    both(t1288, ['新竹'], null, 21 * 3600 + 30 * 60),
    [0, -1],
    'one stop left out in the middle, never seen',
  );
}
// the words for the same trouble as it goes on: the last state told stands, a promise is none, and a train that stops is not a line that closes
for (const [want, t] of [
  ['single', '受苗栗=銅鑼間外物入侵影響，自19:40起苗栗=銅鑼間以西正線單線雙向行車，上下行列車均有延誤，敬請見諒!'],
  ['restored', '苗栗=銅鑼間外物入侵，自21:10起恢復雙線行車，列車延誤陸續疏運中。'],
  ['restored', '受苗栗=銅鑼間外物入侵影響，自19:40起以西正線單線雙向行車，已於21:10恢復雙線行車。'],
  ['restored', '外物入侵已於21:10排除，恢復雙線行車，部分列車仍有延誤。'],
  ['restored', '號誌故障已修復，列車恢復正常運轉'],
  ['single', '自21:10起恢復單線雙向行車，雙線預計明日05:00恢復'],
  ['single', '西正線不通，東正線單線雙向行車'],
  ['single', '東正線單線雙向行車，西正線仍不通'],
  ['blocked', '苗栗=銅鑼間原單線雙向行車，自20:30起雙線不通'],
  ['blocked', '隆田=善化間仍不通，善化=新市間已搶通'],
  ['blocked', '花蓮-臺東間各級列車停駛，改以公路接駁'],
  ['blocked', '因地震影響，全線列車暫停行駛'],
  ['', '區間車1227次、1237次，苗栗-竹南間停駛'],
  ['', '部分列車停駛'],
  ['blocked', '隆田=善化間路線不通。105次已恢復行駛'],
  ['slow', '列車限速60公里行駛，各次車晚分'],
] as const)
  assert.equal(impactOf(t), want, t);
{
  const ref = Date.parse('2026-12-25T21:20:00+08:00'),
    at = (h: string) => Date.parse(`2026-12-25T${h}:00+08:00`);
  for (const [t, w] of [
    ['自19:40起以西正線單線雙向行車，已於21:10恢復雙線行車', at('21:10')],
    ['外物入侵已於21:10排除，恢復雙線行車', at('21:10')],
    ['自19:40起單線雙向行車，現已恢復雙線行車', null],
    ['19時40分起單線雙向行車', at('19:40')],
    ['自晚間7時40分起不通', at('19:40')],
    ['預計21:30起恢復', null],
  ] as const)
    assert.equal(sinceOf(t, ref), w, t);
}
assert.deepEqual(
  readNotice(
    '1288次苗栗=竹南間停駛，竹南=基隆間照常行駛。第105次停駛，其餘列車照常行駛。第107次原訂停駛，現恢復行駛。',
    [],
  ),
  { trains: ['1288', '105', '107'], cancelled: ['105'], partial: ['1288'] },
);
// TRA's board going back in time (20:28, 20:31 and 20:34 on 2026-12-25): the newest report stands, a train left out once keeps its own for a few minutes, and an old one is not kept for ever
{
  const at = (h: string) => Date.parse(`2026-12-25T${h}+08:00`),
    board = (t: string, trains: Board['trains']): Board => ({ at: at(t), trains, platforms: {} }),
    rep = (station: string, delay: number, seen: string) => ({ station, delay, status: 2, seen: at(seen) });
  const a = board('20:27:00', {
      477: rep('1250', 17, '20:26:27'),
      2253: rep('1250', 28, '20:26:27'),
      1278: rep('1250', 11, '20:26:27'),
      144: rep('3180', 11, '20:18:56'),
    }),
    b = keepNewer(
      a,
      board('20:30:00', {
        477: rep('1230', 3, '20:02:10'),
        2253: rep('1230', 6, '19:54:09'),
        144: rep('3180', 11, '20:18:56'),
        2: rep('3160', 27, '20:31:50'),
      }),
    );
  assert.deepEqual(
    [b.trains[477], b.trains[2253], b.trains[1278].delay, b.trains[2].delay],
    [a.trains[477], a.trains[2253], 11, 27],
  );
  assert.equal(keepNewer(b, board('20:34:00', { 477: rep('1250', 24, '20:33:26') })).trains[477].delay, 24);
  assert.equal(keepNewer(b, board('20:39:00', {})).trains[1278], undefined, 'gone for good');
  assert.equal(
    keepNewer(a, board('23:50:00', { 477: rep('1230', 3, '20:02:10') })).trains[477].delay,
    3,
    'too long ago to hold on to',
  );
  assert.deepEqual(keepNewer(null, a), a);
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) =>
    new Response(
      String(u).includes('token')
        ? '{"access_token":"x","expires_in":86400}'
        : JSON.stringify({
            SrcUpdateTime: '2026-12-25T20:30:00+08:00',
            TrainLiveBoards: [
              { TrainNo: '477', StationID: '1250', DelayTime: 17, UpdateTime: '2026-12-25T20:26:27+08:00' },
              { TrainNo: '477', StationID: '1230', DelayTime: 3, UpdateTime: '2026-12-25T20:02:10+08:00' },
            ],
          }),
    )) as typeof fetch;
  const got = await new Tdx('a', 'b', store()).board(false);
  globalThis.fetch = real;
  assert.equal(got.trains[477].station, '1250', 'two rows of one train');
}
// a run the boards end early. 2138 on 2026-12-20: left 嘉義, then 民雄 to 三義 (its last stop) marked cancelled
{
  const calls = ['新營', '嘉義', '溪口', '嘉北', '民雄', '大林', '三義'].map((c, i) => ({
      c,
      arr: i * 600,
      pass: c === '溪口',
    })),
    left = (quiet: number, station = '嘉義', status = 2) => ({ station, status, quiet });
  assert.equal(cutFrom(calls, ['民雄', '三義'], left(0), 700), 4, 'last stop cancelled: ends at once');
  assert.equal(cutFrom(calls, ['民雄'], left(154), 9000), 4, 'one mark left and silent: still ends there');
  assert.equal(cutFrom(calls, ['民雄'], left(2), 700), -1, 'one mark and still reporting: a skipped stop');
  assert.equal(cutFrom(calls, ['民雄'], left(1, '大林'), 3100), -1, 'reported beyond the mark: it runs');
  assert.equal(
    cutFrom(calls, ['新營', '嘉義', '民雄', '三義'], left(0, '嘉義', 1), 700),
    1,
    'standing at a station that is cancelled',
  );
  assert.equal(cutFrom(calls, ['新營', '三義'], null, 0), 0, 'cancelled where it starts: off altogether');
  assert.equal(
    cutFrom(calls, ['民雄', '三義'], null, 2000),
    0,
    'never seen and cancelled at the next stop: off altogether',
  );
  assert.equal(cutFrom(calls, ['民雄', '三義'], null, 700), 4, 'never seen, cancelled further on');
  assert.equal(cutFrom(calls, ['民雄'], null, null), 4, 'no live board');
  assert.equal(cutFrom(calls, [], left(99), 700), -1);
  assert.equal(cutFrom(calls, ['花蓮'], left(99), 700), -1, 'a station it does not serve');
  assert.equal(lastStop(calls, 4), 3);
  assert.equal(lastStop(calls, 3), 1, 'passed stations are no stops');
  assert.equal(lastStop(calls, 1), 0);
}
// TRA's news. On 2026-12-26 a train came off the rails at 柳營 at 15:08; the notices never had it, the news did from 16:00 on. All texts as published.
{
  const at = (t: string) => Date.parse(`2026-12-${t}:00+08:00`),
    item = (Title: string, Description: string, day: string, extra = {}) =>
      parseNews(
        {
          Newses: [
            {
              NewsID: 'n',
              Title,
              Description,
              PublishTime: `2026-12-${day}:00+08:00`,
              UpdateTime: `2026-12-${day}:00+08:00`,
              NewsURL: 'https://www.railway.gov.tw/',
              ...extra,
            },
          ],
        },
        at(day) + 60e3,
      );
  const [off] = item(
    '今（26）日 132次自強號柳營站內西線行車事故說明',
    '今（26）日15：08  132次(3000型自強號)於柳營站內西線(K322+700處)第9車(EM3275)轉向架出軌，目前以東線單線雙向行車，本次事故無旅客受傷，並引導車上旅客改乘3202次；本公司已通知機工電單位及路警至現場處理及進行搶修，並即時起成立公司一級應變小組。',
    '26T16:00',
  );
  assert.deepEqual([off.impact, off.closed, off.since, off.news], ['single', 'west', at('26T15:08'), true]);
  assert.deepEqual(off.cause, [{ no: '132', what: '出軌' }]);
  assert.deepEqual([off.cancelled, off.partial], [[], []], 'news never takes a train off the map');
  const [hit] = item(
    '今（16）日23:03 於隆田=善化間東正線(K334+350) 拔林站，一民眾侵入路線遭149次撞及，目前隆田=善化間東、西正線暫時不通。',
    '今（16）日23:03 於隆田=善化間東正線(K334+350) 拔林站，一民眾侵入路線遭149次撞及，目前隆田=善化間東、西正線暫時不通。已通知路警及119處理，即時起本公司成立二級應變小組，預計17日 00:30排除。',
    '16T23:57',
  );
  assert.deepEqual([hit.impact, hit.since, hit.expect], ['blocked', at('16T23:03'), at('17T00:30')]);
  const [wire] = item(
    '今(12/5)日上午新市=永康間東正線電車線脫落3處，經全力搶修，預估於明日04時30分搶通，恢復雙線行車',
    '一、發生時間：115年12月5日08時15分。\n二、發生地點：新市=永康間。\n三、最新搶修及運轉情形：\n(一) 經本公司電力單位動員全力搶修，新市=永康間西正線於11時30分搶通，即時起該區間恢復「單線雙向行車」。\n(四) 明日(12/6)(3122)次區間車屏東站表定05時00分開車，因應列車編組及車輛調度運用，屏東=嘉義間停駛。',
    '05T23:56',
  );
  assert.equal(wire.impact, 'single', 'hoped to be back by morning is not back');
  assert.deepEqual([wire.closed, wire.since, wire.expect], ['east', at('05T08:15'), at('06T04:30')]);
  assert.equal(
    item(
      '115年度營運人員甄試筆試試題及答案公告',
      '本公司115年度營運人員甄試筆試試題及參考答案，公告如附件。',
      '26T10:00',
    ).length,
    0,
    'other news is none of our business',
  );
  // the same evening: news about a breakdown the notices already had. It is about 中壢=內壢, so the page folds it into theirs
  const [engine] = item(
    '今（26）日128次自強號17：56於中壢=內壢間機車動力異常說明',
    '今（26）日128次(新PP)17：40(晚3分)到中壢站，17：56開車後，於中壢=內壢間機車因動力限制，經處理無效請求救援，已由樹調開出救援機車，目前中壢=內壢間以東線單線雙向行車。',
    '26T18:52',
  );
  assert.deepEqual(
    [engine.impact, engine.closed, engine.cause, engine.since, engine.cancelled],
    ['single', 'west', [{ no: '128', what: '故障' }], at('26T17:56'), []],
  );
  assert.equal(
    parseNews(
      {
        Newses: [
          { NewsID: 'n', Title: '今日 132次自強號出軌', Description: '', PublishTime: '2026-12-24T16:00:00+08:00' },
        ],
      },
      at('26T16:00'),
    ).length,
    0,
    'yesterday and before',
  );
  for (const quiet of [null, {}, { Newses: null }, { Newses: [{}] }]) assert.deepEqual(parseNews(quiet), []);
}
// which track is out of use, and which train is the trouble
for (const [t, want] of [
  ['受中壢=內壢間西正線128次車輛故障影響，臺鐵自18:17起中壢=內壢間以東正線單線雙向行車', 'west'],
  ['自19:40起苗栗=銅鑼間以西正線單線雙向行車', 'east'],
  ['西正線封鎖搶修中', 'west'],
  ['列車延誤約20分', ''],
] as const)
  assert.equal(closedTrack(t), want, t);
assert.deepEqual(causeOf('受中壢=內壢間西正線128次車輛故障影響，列車均有延誤情形'), [{ no: '128', what: '故障' }]);
assert.deepEqual(causeOf('電車線故障，1234次延誤20分'), [], 'a train that is late because of it');
assert.deepEqual(causeOf('1234次受號誌故障影響'), []);
// many trains very late in one place, whether or not anyone has said so: 2026-12-26 at 18:51, and what must not count
{
  const g = (...x: [number, number, number?][]) => x.map(([k, delay, line = 0]) => ({ k, delay, line })),
    south = g([0, 72], [2, 50], [5, 69], [5, 52], [6, 92], [6, 68], [8, 32], [9, 41]);
  assert.deepEqual(
    jams(south).map((j) => j.length),
    [8],
  );
  assert.equal(jams(g([1, 16], [2, 18], [2, 22], [3, 19])).length, 0, 'an evening when all run a little late');
  assert.equal(jams(g([1, 95], [9, 40], [20, 35], [31, 33])).length, 0, 'late here and there');
  assert.equal(jams(g([1, 40], [2, 40], [3, 40, 1], [4, 40, 1])).length, 0, 'two lines');
  const three = g([5, 28], [6, 25], [6, 18]);
  assert.equal(jams(three).length, 0);
  assert.equal(jams(three, () => true).length, 1, 'said before: until it is really over');
  assert.equal(jams(three.slice(1), () => true).length, 0);
}
assert.deepEqual(parseCancels({ StationLiveBoards: [] }), {});
assert.deepEqual(parseCancels(null), {});

// Pacing: spending in step with the calendar keeps the chosen interval; running ahead slows it.
const mid = Date.parse('2026-12-16T12:00:00+08:00'),
  use = (p: number) => ({ month: '2026-12', calls: p * 1500, bytes: 0 });
assert.equal(pace(use(1.4), 3, mid).factor, 1);
assert.equal(pace(use(2.0), 3, mid).factor, 2);
assert.equal(pace(use(2.8), 3, mid).factor, 4);

// Two tabs of one browser share answers: the second asks TDX nothing.
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => mem.set(k, v),
  removeItem: (k: string) => mem.delete(k),
};
const { OwnKey } = await import('../../web/src/live/live.ts');
const tab1 = new OwnKey({ id: 'a', secret: 'good' }, host),
  tab2 = new OwnKey({ id: 'a', secret: 'good' }, host);
const h0 = hits;
await tab1.board(60_000, false);
await tab2.board(60_000, false);
assert.equal(hits - h0, 1, 'one call for two tabs');
await tab2.notices(240_000);
await tab1.notices(240_000);
assert.equal(hits - h0, 4, 'notices (with cancellations and news) shared too');
assert.equal(JSON.parse(mem.get('tra-tdx-state')!).usage.dayCalls, 4, 'day counter');
srv.close();
console.log('live rules: ok');
