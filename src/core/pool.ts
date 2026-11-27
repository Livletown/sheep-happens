/** Generic object pool with live counters (used for leak checks). */
export class Pool<T> {
  private free: T[] = [];
  live = 0;
  created = 0;
  constructor(
    private make: () => T,
    private resetFn: (o: T) => void,
  ) {}
  acquire(): T {
    this.live++;
    const o = this.free.pop();
    if (o !== undefined) return o;
    this.created++;
    return this.make();
  }
  release(o: T): void {
    this.live--;
    this.resetFn(o);
    this.free.push(o);
  }
}
