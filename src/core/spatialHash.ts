/** Uniform-grid spatial hash for proximity queries. Rebuilt at 10 Hz; buckets are reused. */
export interface Hashable {
  hashStamp: number;
}

export class SpatialHash<T extends Hashable> {
  private cells = new Map<number, T[]>();
  private used: T[][] = [];
  private stamp = 1;
  constructor(readonly cell = 2) {}

  private key(cx: number, cy: number): number {
    return (cx + 4096) * 8192 + (cy + 4096);
  }
  clear(): void {
    for (let i = 0; i < this.used.length; i++) {
      const b = this.used[i];
      if (b) b.length = 0;
    }
    this.used.length = 0;
  }
  insert(item: T, x: number, y: number, r: number): void {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let b = this.cells.get(k);
        if (!b) {
          b = [];
          this.cells.set(k, b);
        }
        if (b.length === 0) this.used.push(b);
        b.push(item);
      }
  }
  /** Appends unique items whose cells overlap the circle to `out` (does not clear `out`). */
  query(x: number, y: number, r: number, out: T[]): T[] {
    const s = ++this.stamp;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const b = this.cells.get(this.key(cx, cy));
        if (!b) continue;
        for (let i = 0; i < b.length; i++) {
          const it = b[i]!;
          if (it.hashStamp !== s) {
            it.hashStamp = s;
            out.push(it);
          }
        }
      }
    return out;
  }
}
