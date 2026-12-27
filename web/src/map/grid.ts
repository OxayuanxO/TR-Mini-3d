// Which parts of the picture are taken already, so that no name or number is written over another.
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export class Grid {
  private cells = new Map<number, Box[]>();
  private *keys(b: Box) {
    for (let x = Math.floor(b.x0 / 48); x <= Math.floor(b.x1 / 48); x++)
      for (let y = Math.floor(b.y0 / 48); y <= Math.floor(b.y1 / 48); y++) yield x * 4096 + y;
  }
  clear() {
    this.cells.clear();
  }
  free(b: Box) {
    for (const k of this.keys(b))
      for (const o of this.cells.get(k) ?? [])
        if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return false;
    return true;
  }
  add(b: Box) {
    for (const k of this.keys(b)) {
      const c = this.cells.get(k);
      if (c) c.push(b);
      else this.cells.set(k, [b]);
    }
  }
}
