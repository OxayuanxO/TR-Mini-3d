// The speedometer on the dashboard.
const TOP = 160;
const svg = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
/** Speedometer: a dial from 0 to 160 km/h. */
export function dial() {
  const turn = (v: number) => -120 + (Math.min(TOP, v) / TOP) * 240,
    at = (v: number, r: number) => {
      const a = ((turn(v) - 90) * Math.PI) / 180;
      return [60 + r * Math.cos(a), 60 + r * Math.sin(a)];
    },
    el = svg('svg', { viewBox: '0 0 120 106', class: 'dial', 'aria-hidden': 'true' });
  for (let v = 0; v <= TOP; v += 10) {
    const big = v % 40 === 0,
      [x1, y1] = at(v, 54),
      [x2, y2] = at(v, big ? 45 : 49);
    el.append(svg('line', { x1, y1, x2, y2, class: big ? 'big' : '' }));
    if (big) {
      const [x, y] = at(v, 35),
        t = svg('text', { x, y: y + 3.4 });
      t.textContent = String(v);
      el.append(t);
    }
  }
  const needle = svg('path', { d: 'M58.6 62 60 14 61.4 62Z', class: 'needle' });
  el.append(needle, svg('circle', { cx: 60, cy: 60, r: 4.5, class: 'hub' }));
  return {
    el,
    set(v: number) {
      needle.setAttribute('transform', `rotate(${turn(v)} 60 60)`);
    },
  };
}
