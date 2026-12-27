// The emblem of the railway: a rail seen from its end, crossing a wheel that is open at the top and parted across the middle.
// Measured on the emblem as published (public domain), 461.5 wide and 460.5 high.
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const MID = 230.75,
  UP = 229.8,
  OUT = 230.7,
  IN = 188.9,
  WEB = 20.9,
  /** The two bars, from top to bottom. */ BARS = [159.2, 199.9, 229.8, 271.4];
/** Draws it `d` wide with its middle at x, y, in the present fill. */
export function crest(g: G, x: number, y: number, d: number) {
  const k = d / 461.5,
    right = (r: number, h: number) => Math.asin((h - UP) / r),
    top = (r: number) => -Math.acos(WEB / r);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(0, -UP);
  for (const s of [1, -1]) {
    // a quarter of the wheel with its half of the upper bar
    g.save();
    g.scale(s, 1);
    g.beginPath();
    g.moveTo(0, BARS[1]);
    g.arc(0, UP, OUT, right(OUT, BARS[1]), top(OUT), true);
    g.arc(0, UP, IN, top(IN), right(IN, BARS[0]));
    g.lineTo(0, BARS[0]);
    g.closePath();
    g.fill();
    g.restore();
  }
  const a = right(OUT, BARS[2]),
    b = right(IN, BARS[3]);
  g.beginPath();
  g.arc(0, UP, OUT, a, Math.PI - a);
  g.closePath();
  g.moveTo(IN * Math.cos(b), BARS[3]);
  g.arc(0, UP, IN, b, Math.PI - b);
  g.closePath();
  g.fill('evenodd');
  g.beginPath();
  g.moveTo(0, 54.5);
  for (const s of [1, -1]) {
    // the rail: head, web and foot, down one side and up the other
    const q: [number, number, number?, number?, number?, number?][] = [
      [55, 61.2],
      [68.8, 72.1, 67.6, 63.6, 68.8, 67],
      [68.8, 113.6],
      [32.7, 127.8],
      [WEB, 145, 25, 131.4, 21.3, 138],
      [WEB, 293.5],
      [33, 310.9, 21.5, 306],
      [124.9, 333],
      [132, 342.1, 129.4, 334.2, 132, 338],
      [132, 362.3],
    ];
    const at = (i: number) => q[i],
      n = q.length;
    if (s > 0) {
      g.quadraticCurveTo(28, 54.5, ...(at(0) as [number, number]));
      for (let i = 1; i < n; i++) {
        const [u, v, a1, b1, a2, b2] = at(i);
        if (a1 === undefined) g.lineTo(u, v);
        else g.bezierCurveTo(a1, b1!, a2 ?? a1, b2 ?? b1!, u, v);
      }
    } else {
      g.lineTo(-at(n - 1)[0], at(n - 1)[1]);
      for (let i = n - 1; i > 0; i--) {
        const [, , a1, b1, a2, b2] = at(i),
          [u, v] = at(i - 1);
        if (a1 === undefined) g.lineTo(-u, v);
        else g.bezierCurveTo(-(a2 ?? a1), b2 ?? b1!, -a1, b1!, -u, v);
      }
      g.quadraticCurveTo(-28, 54.5, 0, 54.5);
    }
  }
  g.closePath();
  g.fill();
  g.restore();
}
