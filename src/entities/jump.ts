import { COYOTE_TIME, JUMP_BUFFER } from '../core/config';

/** Coyote time + jump buffering, independent of physics (unit tested). */
export class JumpLogic {
  sinceGround = 999;
  sinceRequest = 999;
  jumpedRecently = 0;
  constructor(
    readonly coyote = COYOTE_TIME,
    readonly buffer = JUMP_BUFFER,
  ) {}
  /** Returns true if a jump should start this step. */
  update(dt: number, grounded: boolean, pressedEdge: boolean): boolean {
    if (this.jumpedRecently > 0) this.jumpedRecently -= dt;
    if (grounded && this.jumpedRecently <= 0) this.sinceGround = 0;
    else this.sinceGround += dt;
    if (pressedEdge) this.sinceRequest = 0;
    else this.sinceRequest += dt;
    if (this.sinceRequest <= this.buffer + 1e-9 && this.sinceGround <= this.coyote + 1e-9) {
      this.sinceRequest = 999;
      this.sinceGround = 999;
      this.jumpedRecently = 0.15;
      return true;
    }
    return false;
  }
}
