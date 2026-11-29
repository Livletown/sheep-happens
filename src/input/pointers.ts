/** Multi-touch input via Pointer Events: floating joystick (left third), jump button, tool action area. */
import { computeLayout, zoneAt, joystickAxis, type Layout, type Zone } from './gestures';
import type { Game } from '../game';
import type { Camera } from '../render/camera';
import { TOOLS } from '../data/tools';

interface Ptr {
  id: number;
  zone: Zone;
  sx: number;
  sy: number;
  x: number;
  y: number;
  t0: number;
  wx: number; // last world position (grab velocity)
  wy: number;
  wt: number;
  vx: number;
  vy: number;
}

export class Input {
  layout: Layout;
  private ptrs = new Map<number, Ptr>();
  private pool: Ptr[] = [];
  joyId = -1;
  actionId = -1;
  jumpCount = 0;
  keys = new Set<string>();
  ui = {
    layout: computeLayout(800, 400),
    joy: { active: false, bx: 0, by: 0, x: 0, y: 0 },
    jumpDown: false,
    grabFinger: { active: false, x: 0, y: 0 },
    doorPressed: 0,
    chaosVisible: true,
  };
  /** last pointer event time, for diagnostics */
  events = 0;

  constructor(
    private el: HTMLElement,
    private cam: Camera,
    private game: () => Game | null,
    private onFirstGesture: () => void,
  ) {
    this.layout = this.ui.layout;
    el.addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    el.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    el.addEventListener('pointerup', (e) => this.up(e, false), { passive: false });
    el.addEventListener('pointercancel', (e) => this.up(e, true), { passive: false });
    el.addEventListener('lostpointercapture', (e) => {
      if (this.ptrs.has(e.pointerId)) this.up(e, true);
    });
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) this.game()?.useDoor();
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.releaseAll());
  }

  resize(w: number, h: number): void {
    this.layout = computeLayout(w, h);
    this.ui.layout = this.layout;
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    this.events++;
    this.onFirstGesture();
    const g = this.game();
    if (!g) return;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events can't be captured */
    }
    const { x, y } = this.local(e);
    const zone = zoneAt(this.layout, x, y, g.canUseDoor());
    const p = this.pool.pop() ?? ({} as Ptr);
    p.id = e.pointerId;
    p.zone = zone;
    p.sx = p.x = x;
    p.sy = p.y = y;
    p.t0 = performance.now();
    p.wx = this.cam.toWorldX(x);
    p.wy = this.cam.toWorldY(y);
    p.wt = p.t0;
    p.vx = 0;
    p.vy = 0;
    if (zone === 'joystick') {
      if (this.joyId !== -1) {
        p.zone = 'action'; // a second thumb on the left acts as action
      } else {
        this.joyId = e.pointerId;
        this.ui.joy.active = true;
        this.ui.joy.bx = x;
        this.ui.joy.by = y;
        this.ui.joy.x = x;
        this.ui.joy.y = y;
      }
    }
    if (p.zone === 'jump') {
      this.jumpCount++;
    }
    if (p.zone === 'door') {
      g.useDoor();
      this.ui.doorPressed = 0.2;
    }
    if (p.zone === 'action') {
      if (this.actionId !== -1) {
        // only one action pointer at a time; extra fingers are ignored
        this.pool.push(p);
        return;
      }
      this.actionId = e.pointerId;
      this.actionDown(g, p);
    }
    this.ptrs.set(e.pointerId, p);
  }

  private actionDown(g: Game, p: Ptr): void {
    const mode = TOOLS.find((t) => t.id === g.tool)?.mode;
    if (mode === 'throw') g.aimStart();
    else if (mode === 'tap') {
      if (g.tool === 'trap') g.traps.place(p.wx, p.wy);
      else g.hammer(p.wx, p.wy);
    }
    else if (mode === 'shoot') g.triggerDown(p.wx, p.wy);
    else if (mode === 'grab') {
      if (g.grabStart(p.wx, p.wy)) {
        this.ui.grabFinger.active = true;
        this.ui.grabFinger.x = p.x;
        this.ui.grabFinger.y = p.y;
      }
    }
  }

  private move(e: PointerEvent): void {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const { x, y } = this.local(e);
    p.x = x;
    p.y = y;
    if (p.zone === 'joystick' && e.pointerId === this.joyId) {
      this.ui.joy.x = x;
      this.ui.joy.y = y;
      // floating base follows if the thumb drags far
      const dx = x - this.ui.joy.bx, R = this.layout.joyR * 1.25;
      if (dx > R) this.ui.joy.bx = x - R;
      if (dx < -R) this.ui.joy.bx = x + R;
    }
    if (p.zone === 'jump') {
      // sliding off the button keeps it pressed (forgiving)
    }
  }

  private up(e: PointerEvent, cancel: boolean): void {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    e.preventDefault?.();
    const g = this.game();
    this.ptrs.delete(e.pointerId);
    if (e.pointerId === this.joyId) {
      this.joyId = -1;
      this.ui.joy.active = false;
    }
    if (p.zone === 'jump') this.jumpCount = Math.max(0, this.jumpCount - 1);
    if (e.pointerId === this.actionId) {
      this.actionId = -1;
      if (g) {
        const mode = TOOLS.find((t) => t.id === g.tool)?.mode;
        if (mode === 'throw') {
          this.updateAim(g, p);
          if (cancel) g.aimCancel();
          else g.aimRelease();
        } else if (mode === 'grab') {
          this.trackFinger(p);
          g.grabEnd(cancel ? 0 : p.vx, cancel ? 0 : p.vy);
          this.ui.grabFinger.active = false;
        } else if (mode === 'shoot') g.triggerUp();
      }
    }
    this.pool.push(p);
  }

  releaseAll(): void {
    const g = this.game();
    this.ptrs.clear();
    this.joyId = -1;
    this.actionId = -1;
    this.jumpCount = 0;
    this.ui.joy.active = false;
    this.ui.grabFinger.active = false;
    this.keys.clear();
    if (g) {
      g.aimCancel();
      g.grabEnd(0, 0);
      g.triggerUp();
      g.input.moveX = 0;
      g.input.jump = false;
    }
  }

  private updateAim(g: Game, p: Ptr): void {
    const ppm = this.cam.ppm;
    g.aimMove((p.x - p.sx) / ppm, -(p.y - p.sy) / ppm);
  }

  private trackFinger(p: Ptr): void {
    const now = performance.now();
    const wx = this.cam.toWorldX(p.x), wy = this.cam.toWorldY(p.y);
    const dt = (now - p.wt) / 1000;
    if (dt > 0.004) {
      const k = Math.min(1, dt / 0.06);
      p.vx += ((wx - p.wx) / dt - p.vx) * k;
      p.vy += ((wy - p.wy) / dt - p.vy) * k;
      p.wx = wx;
      p.wy = wy;
      p.wt = now;
    }
  }

  /** Called once per frame: map pointer state into game input. */
  update(): void {
    const g = this.game();
    if (!g) return;
    let mx = 0;
    if (this.joyId !== -1) mx = joystickAxis(this.ui.joy.bx, this.ui.joy.x, this.layout.joyR);
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) mx += 1;
    g.input.moveX = Math.max(-1, Math.min(1, mx));
    g.input.jump = this.jumpCount > 0 || this.keys.has('Space') || this.keys.has('ArrowUp') || this.keys.has('KeyW');
    this.ui.jumpDown = this.jumpCount > 0;
    if (this.actionId !== -1) {
      const p = this.ptrs.get(this.actionId);
      if (p) {
        const mode = TOOLS.find((t) => t.id === g.tool)?.mode;
        if (mode === 'throw') this.updateAim(g, p);
        else if (mode === 'shoot') g.triggerMove(this.cam.toWorldX(p.x), this.cam.toWorldY(p.y));
        else if (mode === 'grab') {
          this.trackFinger(p);
          g.grabMove(this.cam.toWorldX(p.x), this.cam.toWorldY(p.y));
          this.ui.grabFinger.x = p.x;
          this.ui.grabFinger.y = p.y;
          if (!g.grab) this.ui.grabFinger.active = false;
        }
      }
    }
  }

  get activePointers(): number {
    return this.ptrs.size;
  }
}
