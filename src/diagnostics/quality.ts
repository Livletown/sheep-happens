/**
 * Adaptive quality ladder driven by measured frame time. Degrades in this order:
 * particle count -> fragments per break -> body cap -> render resolution scale (min 0.6).
 */
export interface QualityLevel {
  particles: number; // multiplier on particle budget
  maxFragments: number;
  bodyCap: number;
  resScale: number;
}

export const LADDER: readonly QualityLevel[] = [
  { particles: 1, maxFragments: 5, bodyCap: 350, resScale: 1 },
  { particles: 0.6, maxFragments: 5, bodyCap: 350, resScale: 1 },
  { particles: 0.35, maxFragments: 5, bodyCap: 350, resScale: 1 },
  { particles: 0.35, maxFragments: 4, bodyCap: 350, resScale: 1 },
  { particles: 0.35, maxFragments: 3, bodyCap: 350, resScale: 1 },
  { particles: 0.35, maxFragments: 3, bodyCap: 270, resScale: 1 },
  { particles: 0.35, maxFragments: 3, bodyCap: 210, resScale: 1 },
  { particles: 0.35, maxFragments: 3, bodyCap: 210, resScale: 0.85 },
  { particles: 0.35, maxFragments: 3, bodyCap: 210, resScale: 0.72 },
  { particles: 0.35, maxFragments: 3, bodyCap: 210, resScale: 0.6 },
];

export class Quality {
  level = 0;
  ema = 16.7;
  private over = 0;
  private under = 0;
  constructor(
    readonly degradeMs = 20,
    readonly recoverMs = 13.5,
    readonly degradeAfter = 0.75,
    readonly recoverAfter = 5,
  ) {}
  get q(): QualityLevel {
    return LADDER[this.level]!;
  }
  /** Feed one frame's duration (ms). Returns true if the level changed. */
  update(frameMs: number): boolean {
    if (!(frameMs > 0) || frameMs > 250) return false; // ignore pauses / tab switches
    this.ema += (frameMs - this.ema) * 0.05;
    const dt = frameMs / 1000;
    if (this.ema > this.degradeMs) {
      this.over += dt;
      this.under = 0;
    } else if (this.ema < this.recoverMs) {
      this.under += dt;
      this.over = 0;
    } else {
      this.over = 0;
      this.under = 0;
    }
    if (this.over > this.degradeAfter && this.level < LADDER.length - 1) {
      this.level++;
      this.over = 0;
      return true;
    }
    if (this.under > this.recoverAfter && this.level > 0) {
      this.level--;
      this.under = 0;
      return true;
    }
    return false;
  }
  /** Low frame rate: juice that costs time (hit-stop) is disabled. */
  get struggling(): boolean {
    return this.ema > 22;
  }
}
