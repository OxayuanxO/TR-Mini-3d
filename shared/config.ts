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
  /** Road reports of the police radio: level crossings that are blocked. */
  roads: 'https://rtr.pbs.gov.tw/pbsmgt/RoadAllServlet?ajaxAction=roadAllCache',
  tiles: 'https://tiles.openfreemap.org',
  hills: 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/',
} as const;

/** Files of the open data site: they keep these names for good. */
export const OPEN_FILES = {
  stations: '0518b833e8964d53bfea3f7691aea0ee',
  mileage: 'f0906cb8dcee4dfd9eb5f8a9a2bd0f5a',
  fares: 'b9acae0f5fbf4e689e6aaff2109241b0',
} as const;

/** Zoom levels of the map at which the picture changes. */
export const ZOOM = {
  /** The 3D view starts to load. */
  load: 13,
  /** Trains stand on their own tracks instead of being icons on the line. */
  near: 14,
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
  noticesEvery: 5 * MIN,
  noticesUrgent: 2 * MIN,
  /** No hand on the page for this long: it asks less often. */
  idle: 10 * MIN,
  /** A device clock this far off is put right. */
  skew: 30_000,
} as const;
