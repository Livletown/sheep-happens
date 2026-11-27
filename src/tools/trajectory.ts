import { THROW_GAIN, THROW_MAX, SOLVER_ITERATIONS } from '../core/config';

/** Rapier integrates each step in SOLVER_ITERATIONS internal substeps (verified in tests/unit/input.test.ts). */
export const RAPIER_SUBSTEPS = SOLVER_ITERATIONS;

/**
 * Ballistic prediction matching Rapier's substepped semi-implicit Euler integration
 * (per substep: v += g*h; x += v*h), so the dotted arc lands where the projectile does.
 * Writes up to `n` points into `out` as [x0,y0,x1,y1,...]; returns the number of points.
 */
export function predictTrajectory(
  x0: number, y0: number, vx: number, vy: number, g: number,
  dt: number, stepsPerPoint: number, n: number, out: Float32Array,
  groundAt?: (x: number) => number,
): number {
  let x = x0, y = y0, v = vy;
  let count = 0;
  const sub = RAPIER_SUBSTEPS, h = dt / sub;
  for (let i = 0; i < n; i++) {
    out[i * 2] = x;
    out[i * 2 + 1] = y;
    count++;
    if (groundAt && i > 0 && y < groundAt(x)) break;
    for (let s = 0; s < stepsPerPoint * sub; s++) {
      v += g * h;
      x += vx * h;
      y += v * h;
    }
  }
  return count;
}

/** Throw velocity from a drag vector in world metres (drag points where you throw). */
export function throwVelocity(dragX: number, dragY: number, out: { x: number; y: number }): { x: number; y: number } {
  let vx = dragX * THROW_GAIN, vy = dragY * THROW_GAIN;
  const s = Math.hypot(vx, vy);
  if (s > THROW_MAX) {
    vx *= THROW_MAX / s;
    vy *= THROW_MAX / s;
  }
  out.x = vx;
  out.y = vy;
  return out;
}
