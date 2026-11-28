/** Pooled particle system (struct-of-arrays, fixed capacity, zero allocation per frame). */
export const P_DOT = 0, P_SHARD = 1, P_SMOKE = 2, P_SPARK = 3, P_FLAME = 4, P_BUBBLE = 5,
  P_CONFETTI = 6, P_FEATHER = 7, P_WOOL = 8, P_ICE = 9, P_RING = 10, P_DROP = 11, P_SPORE = 12,
  P_ASH = 13, P_INK = 14, P_CASING = 15, P_BUBBLE_FLOAT = 16, P_POWDER = 17, P_BLOOD = 18,
  P_COIN = 19, P_BEE = 20, P_PULP = 21, P_LEAF = 22;

/** Particle types that settle on the ground (become litter / ash / ink / water) instead of vanishing. */
const SETTLES = new Uint8Array(23);
for (const t of [1, 6, 7, 8, 9, 11, 13, 14, 15, 17, 18, 21, 22]) SETTLES[t] = 1;
/** Types that bounce off the ground. */
const BOUNCES = new Uint8Array(23);
for (const t of [0, 1, 6, 9, 11, 15, 19]) BOUNCES[t] = 1;

const colorIndex = new Map<string, number>();
export const COLORS: string[] = [];
/** Register a colour string once; particles store the index. */
export function color(c: string): number {
  let i = colorIndex.get(c);
  if (i === undefined) {
    i = COLORS.length;
    COLORS.push(c);
    colorIndex.set(c, i);
  }
  return i;
}

export class Particles {
  readonly cap: number;
  n = 0;
  budget: number;
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array;
  life: Float32Array; max: Float32Array; size: Float32Array; rot: Float32Array; vrot: Float32Array;
  grav: Float32Array; drag: Float32Array;
  type: Uint8Array; col: Uint16Array;
  emitted = 0;
  /** called when a settling particle comes to rest on the ground (or dies just above it) */
  land: ((type: number, x: number, col: number, size: number) => void) | null = null;
  /** coins fly to this point (the wizard) and call `collect` when they reach it */
  magnetX = 0;
  magnetY = 0;
  magnetOn = false;
  collect: (() => void) | null = null;

  constructor(cap = 2400) {
    this.cap = cap;
    this.budget = cap;
    this.x = new Float32Array(cap); this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap); this.vy = new Float32Array(cap);
    this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.size = new Float32Array(cap); this.rot = new Float32Array(cap); this.vrot = new Float32Array(cap);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    this.type = new Uint8Array(cap); this.col = new Uint16Array(cap);
  }

  setBudget(mul: number): void {
    this.budget = Math.max(100, Math.floor(this.cap * mul));
  }

  emit(type: number, x: number, y: number, vx: number, vy: number, life: number, size: number,
    col: number, grav = -9, drag = 0.5, rot = 0, vrot = 0): void {
    if (this.n >= this.budget) return;
    const i = this.n++;
    this.type[i] = type; this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.col[i] = col;
    this.grav[i] = grav; this.drag[i] = drag; this.rot[i] = rot; this.vrot[i] = vrot;
    this.emitted++;
  }

  update(dt: number, groundAt: (x: number) => number): void {
    let i = 0;
    while (i < this.n) {
      const l = this.life[i]! - dt;
      if (l <= 0) {
        const t = this.type[i]!;
        // settling particles that run out of life close to the ground still land (nothing vanishes)
        if (SETTLES[t] && this.land && this.y[i]! - groundAt(this.x[i]!) < 0.6) this.land(t, this.x[i]!, this.col[i]!, this.size[i]!);
        this.kill(i);
        continue;
      }
      this.life[i] = l;
      const d = 1 - this.drag[i]! * dt;
      let vx = this.vx[i]! * d, vy = this.vy[i]! * d + this.grav[i]! * dt;
      if (this.type[i] === 19 && this.magnetOn && this.life[i]! < this.max[i]! - 0.5) {
        // a coin near the wizard flies to him
        const dx = this.magnetX - this.x[i]!, dy = this.magnetY - this.y[i]!, dd = dx * dx + dy * dy;
        if (dd < 0.36) {
          this.collect?.();
          this.kill(i);
          continue;
        }
        if (dd < 16) {
          const k = 30 / Math.sqrt(dd);
          vx += (dx * k - vx) * Math.min(1, dt * 6);
          vy += (dy * k - vy) * Math.min(1, dt * 6);
        }
      }
      let x = this.x[i]! + vx * dt, y = this.y[i]! + vy * dt;
      const t = this.type[i]!;
      if ((BOUNCES[t] || SETTLES[t]) && vy < 0) {
        const g = groundAt(x);
        if (y < g) {
          y = g;
          if (SETTLES[t] && (vy > -3.5 || !BOUNCES[t]) && this.land) {
            this.land(t, x, this.col[i]!, this.size[i]!);
            this.kill(i);
            continue;
          }
          vy = -vy * 0.3;
          vx *= 0.6;
          this.vrot[i] = this.vrot[i]! * 0.5;
        }
      }
      this.vx[i] = vx; this.vy[i] = vy; this.x[i] = x; this.y[i] = y;
      this.rot[i] = this.rot[i]! + this.vrot[i]! * dt;
      i++;
    }
  }

  private kill(i: number): void {
    const j = --this.n;
    if (i === j) return;
    this.type[i] = this.type[j]!; this.x[i] = this.x[j]!; this.y[i] = this.y[j]!;
    this.vx[i] = this.vx[j]!; this.vy[i] = this.vy[j]!; this.life[i] = this.life[j]!;
    this.max[i] = this.max[j]!; this.size[i] = this.size[j]!; this.col[i] = this.col[j]!;
    this.grav[i] = this.grav[j]!; this.drag[i] = this.drag[j]!; this.rot[i] = this.rot[j]!; this.vrot[i] = this.vrot[j]!;
  }

  clear(): void {
    this.n = 0;
  }
}
