// What a journey costs with a stored-value card (臺鐵多卡通電子票證乘車營運規定 第三點). The rates are kept in data/ticket-rules.json.

/** `whole`: up to this many kilometres any train costs the local fare. `steps`: where the rate per kilometre changes. */
export interface CardRates {
  whole: number;
  steps: number[];
  local: number[];
  express: number[];
  /** The fare table no longer follows such rates: only the local fare can be told. */ unknown?: true;
}
/** Kilometres of one train of the journey, and whether it is a 自強. */
export interface Part {
  km: number;
  express: boolean;
}

const charge = (rate: number[], steps: number[], km: number) =>
  rate.reduce((sum, r, i) => sum + r * Math.max(0, Math.min(km, steps[i] ?? Infinity) - (steps[i - 1] ?? 0)), 0);

/** `local` is the local fare and `km` the distance of the shortest way between gate in and gate out, all changes included.
 *  Beyond `whole` kilometres the part ridden on a 自強 costs the difference between the two rates on top.
 *  `about`: 自強 and slower trains are mixed, where the rule does not say to the kilometre how the difference is counted. */
export function cardFare(r: CardRates, local: number, km: number, parts: Part[]): { price: number; about: boolean } {
  if (km <= r.whole || !parts.some((p) => p.express)) return { price: local, about: false };
  const all = parts.reduce((n, p) => n + p.km, 0) || 1,
    more = (x: number) => charge(r.express, r.steps, x) - charge(r.local, r.steps, x);
  let at = 0,
    extra = 0;
  for (const p of parts) {
    const from = Math.max(r.whole, (at / all) * km);
    at += p.km;
    const to = Math.max(r.whole, (at / all) * km);
    if (p.express) extra += more(to) - more(from);
  }
  const plain = charge(r.local, r.steps, km),
    base = Math.abs(plain - local) < 1 ? plain : local; // rounded only once, but branch lines have fares of their own
  return { price: Math.round(base + extra + 1e-9), about: parts.some((p) => !p.express) };
}

/** Finds the rates per kilometre behind a printed fare table, so that a change of fares needs nobody to type them in. `rows` are [km, fare]; null when they fit no such rates. */
export function fitRates(rows: [number, number][], steps: number[]): number[] | null {
  const out: number[] = [];
  for (let i = 0; i <= steps.length; i++) {
    const lo = steps[i - 1] ?? 0,
      base = charge(out, steps, lo),
      in_ = rows.filter(([km]) => km > Math.max(lo + 4, 15) && km <= (steps[i] ?? Infinity));
    if (in_.length < 20) return null; // the first ten kilometres have a lowest fare
    const guess = Math.round(in_.map(([km, p]) => (p - base) / (km - lo)).sort((a, b) => a - b)[in_.length >> 1] * 100);
    let best = 0,
      most = 0;
    for (let c = guess - 25; c <= guess + 25; c++) {
      const n = in_.filter(([km, p]) => Math.abs(base + (c / 100) * (km - lo) - p) <= 0.5 + 1e-6).length;
      if (n > most) {
        most = n;
        best = c;
      }
    }
    if (most < in_.length * 0.6) return null;
    out.push(best / 100); // fares by way of a branch line, about a quarter, are worked out differently
  }
  return out;
}
