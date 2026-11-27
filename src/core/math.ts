export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const finite = (v: number): boolean => Number.isFinite(v);
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}
export function smoothstep(t: number): number {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}
/** Mutable 2D vector used as scratch (never allocate in hot loops: reuse these). */
export interface V2 {
  x: number;
  y: number;
}
export const v2 = (x = 0, y = 0): V2 => ({ x, y });
