import { ARENA_W, VIEW_H } from '../core/config';

export class Camera {
  x = 0;
  y = 5;
  ppm = 30; // CSS pixels per metre
  w = 800; // CSS px
  h = 400;
  sx = 0; // shake offset (m)
  sy = 0;
  /** close-up factor (test API / screenshots only) */
  zoom = 1;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.ppm = (h / VIEW_H) * this.zoom;
  }
  get halfW(): number {
    return this.w / 2 / this.ppm;
  }
  /** inside a building: the room's bounds and floor (the camera frames the room) */
  room: { x0: number; x1: number; floor: number } | null = null;

  follow(tx: number, ty: number, facing: number, dt: number, snap = false): void {
    const r = this.room;
    if (r) {
      const lx = tx + facing * Math.min(1.5, this.halfW * 0.2);
      const gx = r.x1 - r.x0 <= this.halfW * 2 ? (r.x0 + r.x1) / 2 : Math.max(r.x0 - 0.4 + this.halfW, Math.min(r.x1 + 0.4 - this.halfW, lx));
      const gy = r.floor + 2.4;
      const k = snap ? 1 : 1 - Math.exp(-dt * 5);
      this.x += (gx - this.x) * k;
      this.y += (gy - this.y) * k;
      return;
    }
    const lookX = tx + facing * Math.min(2.5, this.halfW * 0.25);
    const goalX = Math.max(this.halfW, Math.min(ARENA_W - this.halfW, lookX));
    // the wizard stands a bit below the middle: more sky (and city) than ground. The joystick is
    // only the bottom-left corner, under his feet, so things on his left are still in the tool area.
    const goalY = ty + (VIEW_H * 0.09) / this.zoom;
    const kx = snap ? 1 : 1 - Math.exp(-dt * 4.5);
    const ky = snap ? 1 : 1 - Math.exp(-dt * 3);
    this.x += (goalX - this.x) * kx;
    this.y += (goalY - this.y) * ky;
  }
  /** CSS px -> world */
  toWorldX(px: number): number {
    return (px - this.w / 2) / this.ppm + this.x + this.sx;
  }
  toWorldY(py: number): number {
    return (this.h / 2 - py) / this.ppm + this.y + this.sy;
  }
  toScreenX(wx: number): number {
    return (wx - this.x - this.sx) * this.ppm + this.w / 2;
  }
  toScreenY(wy: number): number {
    return this.h / 2 - (wy - this.y - this.sy) * this.ppm;
  }
}
