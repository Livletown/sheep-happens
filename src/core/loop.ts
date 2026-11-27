import { DT, MAX_SUBSTEPS } from './config';

/**
 * Fixed-timestep accumulator. Never runs more than MAX_SUBSTEPS per frame;
 * any remaining time is dropped (no spiral of death).
 */
export class FixedLoop {
  acc = 0;
  dropped = 0; // total seconds dropped (diagnostics)
  constructor(
    readonly dt = DT,
    readonly maxSteps = MAX_SUBSTEPS,
  ) {}
  /** Returns the number of fixed steps to run for a frame of `frameDt` seconds. */
  advance(frameDt: number): number {
    if (!(frameDt > 0) || !Number.isFinite(frameDt)) return 0;
    this.acc += Math.min(frameDt, 0.25);
    let n = Math.floor(this.acc / this.dt + 1e-9);
    if (n > this.maxSteps) {
      this.dropped += (n - this.maxSteps) * this.dt;
      n = this.maxSteps;
      this.acc = 0;
    } else {
      this.acc -= n * this.dt;
      if (this.acc < 0) this.acc = 0;
    }
    return n;
  }
  reset(): void {
    this.acc = 0;
  }
}
