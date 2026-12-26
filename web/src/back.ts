/** The back gesture or button of a phone, given to the page while something can be closed. Browsers without CloseWatcher keep their own meaning of it. */
interface Watcher {
  onclose: (() => void) | null;
  destroy(): void;
}
export function backGesture(open: () => boolean, back: () => void, watch: Element[]) {
  const Maker = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher,
    state = { on: false };
  let w: Watcher | null = null;
  if (!Maker || !matchMedia('(pointer: coarse)').matches) return state;
  const sync = () => {
    if (open() && !w && !document.querySelector('dialog[open]')) {
      w = new Maker();
      state.on = true;
      w.onclose = () => {
        w = null;
        state.on = false;
        back();
        sync();
      };
    } else if (!open() && w) {
      const x = w;
      w = null;
      state.on = false;
      x.onclose = null;
      x.destroy();
    }
  };
  const seen = new MutationObserver(sync);
  for (const el of watch) seen.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
  sync();
  return state;
}
