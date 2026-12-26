// Builds cars away from the page, so that zooming in never makes the map stutter.
import font from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2?url';
import { letterSheet, version } from './glyphs.ts';
import { raw } from './stock.ts';

const self_ = self as unknown as {
  postMessage(m: unknown, t: Transferable[]): void;
  onmessage: ((e: MessageEvent<string>) => void) | null;
  fonts?: FontFaceSet;
};
const ready = (async () => {
  try {
    const f = new FontFace('Barlow Semi Condensed', `url(${new URL(font, location.href).href})`, { weight: '600' });
    self_.fonts?.add(await f.load());
  } catch {
    /* the plain font will do */
  }
})();
let sent = 0;
self_.onmessage = async ({ data: key }) => {
  await ready;
  const r = raw(key),
    sheet = version !== sent ? letterSheet() : null;
  sent = version;
  const letters = sheet
    ? (sheet as OffscreenCanvas).transferToImageBitmap
      ? await createImageBitmap(sheet)
      : null
    : null;
  self_.postMessage({ key, r, letters }, [
    ...[r.position, r.normal, r.color, r.fx, r.uv, r.index].map((a) => a.buffer as ArrayBuffer),
    ...(letters ? [letters] : []),
  ]);
};
