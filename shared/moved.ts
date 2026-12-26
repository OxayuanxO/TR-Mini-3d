// The settings that move with a visitor to the new address, and what each may look like. The visitor's key of TDX is not among them.
const one =
    (...of: string[]) =>
    (v: string) =>
      of.includes(v),
  json = (ok: (x: unknown) => boolean) => (v: string) => {
    try {
      return ok(JSON.parse(v));
    } catch {
      return false;
    }
  },
  dictionary = (ok: (x: unknown) => boolean) =>
    json((x) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every(ok)),
  list = (ok: (x: unknown) => boolean) => json((x) => Array.isArray(x) && x.length < 50 && x.every(ok));
export const SETTINGS: Record<string, (v: string) => boolean> = {
  'tra-theme': one('light', 'dark'),
  'tra-daylight': one('off'),
  'tra-houses': one('off'),
  'tra-late': one('off'),
  'tra-power': one('save', 'full'),
  'tra-pay': one('card', 'ticket'),
  /** Train sets chosen by hand. */
  'tra-stock': dictionary((x) => typeof x === 'string'),
  /** Station tracks put right by hand. */
  'tra-overrides': dictionary((x) => !!x && typeof x === 'object'),
  /** Places beside the line, and journeys asked for. */
  'tra-spots': list((x) => !!x && typeof (x as { a?: unknown }).a === 'string'),
  'tra-trips': list((x) => Array.isArray(x) && x.length === 2 && x.every((s) => typeof s === 'string')),
};
