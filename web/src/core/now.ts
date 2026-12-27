// The time now. A device whose clock is three minutes fast would draw every train three minutes ahead, so the clock is held against the server's.
import { LIVE } from '../../../shared/config.ts';

let skew = 0;
/** Milliseconds, as Date.now(), put right if this device's clock is well off. */
export const nowMs = () => Date.now() + skew;
/** What to add to a clock that read `sent` and `got` around a moment the server calls `server` (whole seconds, cut off); 0 when it is good enough. */
export function skewOf(server: number, sent: number, got: number): number {
  const off = server + 500 - (sent + got) / 2;
  return got - sent > 10_000 || Math.abs(off) < LIVE.skew ? 0 : off;
}
/** Takes the time from an answer that was not kept anywhere on the way. */
export function setClock(server: number, sent: number, got: number) {
  if (Number.isFinite(server)) skew = skewOf(server, sent, got);
}
export async function askClock() {
  const sent = Date.now();
  try {
    const r = await fetch('./version.json', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    setClock(Date.parse(r.headers.get('date') ?? '') + Number(r.headers.get('age') ?? 0) * 1000, sent, Date.now());
  } catch {
    /* no network: the device's own clock has to do */
  }
}
