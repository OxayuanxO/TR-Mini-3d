// Which display hangs in which car. Small, so that the 3D view can ask without loading the displays themselves.
export type FaceId = 'E500' | 'E700' | 'E800' | 'E900' | 'E1000' | 'E2000' | 'E3000' | 'PP' | 'CK';
/** Width over height of each display with its case. */
const SHAPE: Record<FaceId, number> = {
  E500: 318 / 33,
  E700: 275 / 32,
  E800: 240 / 32,
  E900: 288 / 32,
  E1000: 264 / 32,
  E2000: 1.6,
  E3000: 288 / 32,
  PP: 148 / 54,
  CK: 168 / 68,
};
const OF: [RegExp, FaceId][] = [
  [/^emu3000/, 'E3000'],
  [/^temu1000/, 'E1000'],
  [/^temu2000/, 'E2000'],
  [/^pp/, 'PP'],
  [/^(chukuang|formosa)/, 'CK'],
  [/^emu900/, 'E900'],
  [/^emu800/, 'E800'],
  [/^emu700/, 'E700'],
  [/^emu[56]00/, 'E500'],
];
/** The display of a car. Where none is known to exist, that of EMU800 is borrowed for the panel on the screen (`own` is false) and none is hung in the car. */
export function faceOf(id: string): { face: FaceId; own: boolean } {
  const f = OF.find(([r]) => r.test(id))?.[1];
  return { face: f ?? 'E800', own: !!f };
}
export const shapeOf = (id: string) => {
  const { face, own } = faceOf(id);
  return own ? SHAPE[face] : 0;
};
/** What a passenger should know about the picture, if anything. */
export const noteOf = (id: string) => {
  const { face, own } = faceOf(id);
  return !own
    ? '這型車查不到車內顯示器的資料，借用 EMU800 的版面'
    : face === 'CK'
      ? '莒光號車廂的顯示器只報起訖與途經站，不報下一站'
      : '';
};
