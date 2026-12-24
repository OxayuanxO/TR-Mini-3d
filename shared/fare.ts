// What a journey costs with a stored-value card (臺鐵多卡通電子票證乘車營運規定 第三點). The rates are kept in data/ticket-rules.json.

/** `whole`: up to this many kilometres any train costs the local fare. `steps`: where the rate per kilometre changes. */
export interface CardRates { whole: number; steps: number[]; local: number[]; express: number[] }
/** Kilometres of one train of the journey, and whether it is a 自強. */
export interface Part { km: number; express: boolean }

const charge = (rate: number[], steps: number[], km: number) => rate.reduce((sum, r, i) => sum + r * Math.max(0, Math.min(km, steps[i] ?? Infinity) - (steps[i - 1] ?? 0)), 0);

/** `local` is the local fare and `km` the distance of the shortest way between gate in and gate out, all changes included.
 *  Beyond `whole` kilometres the part ridden on a 自強 costs the difference between the two rates on top.
 *  `about`: 自強 and slower trains are mixed, where the rule does not say to the kilometre how the difference is counted. */
export function cardFare(r: CardRates, local: number, km: number, parts: Part[]): { price: number; about: boolean } {
  if (km <= r.whole || !parts.some((p) => p.express)) return { price: local, about: false };
  const all = parts.reduce((n, p) => n + p.km, 0) || 1, more = (x: number) => charge(r.express, r.steps, x) - charge(r.local, r.steps, x); let at = 0, extra = 0;
  for (const p of parts) { const from = Math.max(r.whole, (at / all) * km); at += p.km; const to = Math.max(r.whole, (at / all) * km); if (p.express) extra += more(to) - more(from); }
  const plain = charge(r.local, r.steps, km), base = Math.abs(plain - local) < 1 ? plain : local; // rounded only once, but branch lines have fares of their own
  return { price: Math.round(base + extra + 1e-9), about: parts.some((p) => !p.express) };
}
