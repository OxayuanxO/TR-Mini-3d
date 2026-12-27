// TRA's open data site (no key needed). It fails now and then for a moment, and it is about to change its address: every address in the settings is tried, with a pause before the next round.
import { URLS } from '../../shared/config.ts';
/** `path` below the folder of files, or from the root of the site when it starts with that folder already. */
export async function openData(path: string, patience = 180_000): Promise<Buffer> {
  const full = path.startsWith('/tra-ods-web/') ? path : URLS.openDataPath + path;
  let last: unknown;
  for (let round = 0; round < 4; round++) {
    if (round) await new Promise((ok) => setTimeout(ok, 2000 * 2 ** round));
    for (const host of URLS.openData) {
      try {
        const r = await fetch(host + full, { signal: AbortSignal.timeout(patience) });
        if (r.ok) return Buffer.from(await r.arrayBuffer());
        last = `HTTP ${r.status}`;
      } catch (e) {
        last = e;
      }
    }
  }
  throw new Error(`${full}: ${last}`);
}
