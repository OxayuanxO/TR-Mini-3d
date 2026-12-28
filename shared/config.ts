// Everything that may have to change over the years, in one place: addresses, how often things are asked for, thresholds and zoom levels.
// The rules about rolling stock are data, not code: data/formations.json, data/train-types.json and data/ticket-rules.json.

/** Addresses of others. TRA gives up its old ones (railway.gov.tw) on 2027-01-01; until then they are tried when the new ones fail. */
export const URLS = {
  /** TRA open data: timetables, stations, mileage, fares. */
  openData: ['https://ods.trc.com.tw', 'https://ods.railway.gov.tw'],
  openDataPath: '/tra-ods-web/ods/download/dataResource',
  /** TRA's web site: notices, news, the page of one train. */
  railway: 'https://www.trc.com.tw/tra-tip-web',
  tdx: 'https://tdx.transportdata.tw',
  tdxSignUp: 'https://tdx.transportdata.tw/register',
  /** Warnings of every authority: earthquakes, wind, rain. */
  warnings: 'https://alerts.ncdr.nat.gov.tw/JSONAtomFeed.ashx',
  tiles: 'https://tiles.openfreemap.org',
  hills: 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/',
} as const;

/** Where the site was until v2: settings may be brought along from there (web/src/core/moved.ts). */
export const OLD_SITE = 'https://oxayuanxo.github.io';

/** Files of the open data site: they keep these names for good. */
export const OPEN_FILES = {
  stations: '0518b833e8964d53bfea3f7691aea0ee',
  mileage: 'f0906cb8dcee4dfd9eb5f8a9a2bd0f5a',
  fares: 'b9acae0f5fbf4e689e6aaff2109241b0',
} as const;

/** What may go out at most. Cloudflare's free plan takes 20,000 files of 25 MiB each; the rest is room for years to come. */
export const LIMITS = { files: 15_000, file: 20 * 2 ** 20 } as const;

/** Zoom levels of the map at which the picture changes. */
export const ZOOM = {
  /** The 3D view starts to load. */
  load: 13,
  /** Trains stand on their own tracks instead of being icons on the line. */
  near: 14,
  /** A level crossing, and a platform, are wide enough to be meant by a tap. */
  gate: 15.5,
  edge: 16,
  /** Houses. */
  houses: 14.6,
  /** Station tracks with their platforms. */
  station: 15.4,
  /** Platform furniture, lamps, level crossings. */
  detail: 15.9,
  /** Overhead line, trees. */
  fine: 16.5,
  /** Rails and sleepers near the eye. */
  rails: 16.8,
  /** Rails, sleepers and turnouts in full. */
  close: 17.6,
} as const;

const MIN = 60_000;
/** Live data: how long an answer counts, and how often the page asks. Milliseconds. */
export const LIVE = {
  /** A board this young speaks about now; longer while it is asked for less often. */
  fresh: 5 * MIN,
  /** Up to here trains go on with the last delays known, and the page says from when they are. */
  held: 30 * MIN,
  /** After this long without news a train stopped by trouble is taken off the map. */
  stopped: 60 * MIN,
  /** The last board is kept in the browser this long, for when the page is loaded again. */
  remembered: 3 * 60 * MIN,
  /** Notices and cancelled trains stand this long when no newer ones come. */
  noticesHeld: 3 * 60 * MIN,
  /** The site's service has this long to answer. */
  patience: 8000,
  /** With a visitor's own key, while the site's service does not answer. */
  noticesEvery: 5 * MIN,
  noticesUrgent: 2 * MIN,
  /** No hand on the page for this long: it asks less often. */
  idle: 10 * MIN,
  /** A device clock this far off is put right. */
  skew: 30_000,
} as const;

/**
 * The service behind /api (worker/): how often each source is asked while somebody looks at the site; with nobody there, nothing is asked. Milliseconds.
 * calm: an ordinary day; trouble: a line is closed or many trains are late (see worker/mode.ts).
 */
export const HUB = {
  /** Days for which the service keeps what the boards said, for going back in time. */
  record: 8,
  /** Points of TDX a month that this site may use: 3 come with the free plan. Less if the same account serves something else. */
  points: 3,
  /** The board of delays; TDX itself has a new one every minute. */
  board: { calm: 5 * MIN, trouble: 2 * MIN, slowest: 30 * MIN, slowestTrouble: 5 * MIN },
  /** Trains cancelled by the station boards. */
  cancels: { calm: 10 * MIN, trouble: 6 * MIN, slowest: 40 * MIN },
  /** TDX's notices: TRA's own pages say the same without costing points, so these only add the codes of stations. */
  alerts: { calm: 30 * MIN, trouble: 6 * MIN, slowest: 120 * MIN, alone: 5 * MIN },
  /** TDX's copy of the news, only when TRA's own page cannot be read. */
  copy: 10 * MIN,
  highSpeed: 10 * MIN,
  /** TRA's page of closed lines, its news, warnings: none of them costs points. */
  lines: 2 * MIN,
  news: 5 * MIN,
  warnings: 5 * MIN,
  /** After this many failures in a row TDX is asked instead of TRA's pages, and the page again once an hour. */
  giveUp: 3,
  tryAgain: 60 * MIN,
  /** Waits after the first, second, third and every further failure. */
  waits: [1 * MIN, 2 * MIN, 5 * MIN, 10 * MIN],
  /** A key that TDX refused, or one without points left, is tried again after this long. */
  keyAgain: 6 * 60 * MIN,
  /** TDX takes five calls a minute from one key. */
  calls: 5,
  timeout: 8000,
  /** An older answer is given at once while the new one is fetched, unless it is this old; then the page waits, but no longer than `patience`. */
  stale: 30 * MIN,
  patience: 5000,
  /** The page of one train at TRA: shared for this long, and no more pages a minute than this from the whole site. */
  train: { keep: 3 * MIN, aMinute: 10, atOnce: 3, again: 15 * MIN },
  /** A notice that is no longer listed is kept this long, marked as such: gone is not the same as over. */
  gone: 3 * 60 * MIN,
  /** What is over is remembered this long, however its notice ended: trains may be late from it for the rest of the day. The page shows it only while they are. */
  after: 12 * 60 * MIN,
  /** Trouble: a notice younger than this, `near` trains `late` minutes behind within `km`, or this share of all trains `some` minutes behind. */
  trouble: { notice: 120 * MIN, near: 3, late: 15, km: 15, share: 0.2, some: 5, least: 20, heard: 25 * MIN },
  /** Calm again after this many boards without a sign of it, and no sooner than this. */
  calm: { boards: 3, after: 15 * MIN },
  /** Points: never above `most` of the month's; up to `keep` of what is left stays for days with trouble, `aDay` of it for each day still to come. */
  brake: { most: 0.95, keep: 0.35, aDay: 0.0158, trouble: 0.5, hours: 3 },
} as const;

/** How trains ran on past days, bought from TDX's history of the board (pipeline/src/fetch-ran.ts). */
export const HISTORY = {
  /** Points of a call, and of each day in it. */
  call: 0.1,
  day: 0.1,
  /** What part of the month's points may go there at most, how many days at once, and for how many it is worth a call. */
  most: 0.4,
  atOnce: 5,
  together: 3,
  /** Yesterday is not there yet in the small hours: it is asked for from this hour on. */
  ready: 12,
  /** How many days back it looks for missing ones, and for how many they stay on the site. */
  back: 8,
  keep: 30,
  /** With this part of a day taken down by the service nothing is bought. */
  enough: 0.8,
  /** A whole day has more rows than this. */
  rows: 20_000,
} as const;
