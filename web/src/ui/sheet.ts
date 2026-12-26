// On a phone the panel is a sheet that can be dragged by its heading: low to see the map, half, or nearly full.
export function makeSheet(panel: HTMLElement) {
  const phone = matchMedia('(max-width: 760px)'),
    room = () => innerHeight - parseFloat(getComputedStyle(document.body).getPropertyValue('--bar')) - 8,
    stops = () => [148, Math.round(innerHeight * 0.46), room()];
  let level = 1,
    from = 0,
    base = 0,
    drag = false,
    at = 0,
    speed = 0,
    stamp = 0;
  const apply = () => {
    panel.style.setProperty('--sheet-h', `${Math.min(stops()[level], room())}px`);
    panel.dataset.level = String(level);
  };
  const set = (n: number) => {
    level = Math.max(0, Math.min(2, n));
    apply();
  };
  panel.addEventListener('pointerdown', (e) => {
    const head = (e.target as HTMLElement).closest('header');
    if (!phone.matches || !head || head.parentElement !== panel || (e.target as HTMLElement).closest('button')) return;
    drag = true;
    from = at = e.clientY;
    base = panel.offsetHeight;
    speed = 0;
    stamp = e.timeStamp;
    panel.setPointerCapture(e.pointerId);
    panel.classList.add('dragging');
  });
  panel.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dt = e.timeStamp - stamp;
    if (dt > 0) speed = (at - e.clientY) / dt;
    at = e.clientY;
    stamp = e.timeStamp;
    panel.style.setProperty('--sheet-h', `${Math.max(72, Math.min(room(), base + from - e.clientY))}px`);
  });
  const end = () => {
    if (!drag) return;
    drag = false;
    panel.classList.remove('dragging');
    if (Math.abs(from - at) < 6) return set(level === 2 ? 1 : level + 1);
    const h = panel.offsetHeight + speed * 160,
      list = stops();
    set(list.reduce((best, s, i) => (Math.abs(s - h) < Math.abs(list[best] - h) ? i : best), 0));
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
  // typing needs the space: the keyboard covers the lower half
  panel.addEventListener('focusin', (e) => {
    if (
      phone.matches &&
      (e.target as HTMLElement).matches('input[type=text], input[type=search], input[type=password]')
    )
      set(2);
  });
  addEventListener('resize', apply);
  apply();
  return {
    fresh(reset: boolean) {
      if (reset) set(1);
    },
    set,
  };
}
