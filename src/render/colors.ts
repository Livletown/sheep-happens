import { WET, FROZEN, FUNGUS, ACID } from '../data/effects';
import type { EffectState } from '../effects/state';
import { tintKey } from '../effects/tick';
import { strainDef } from '../data/fungi';

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
export function mix(a: string, b: string, t: number): string {
  const A = parse(a), B = parse(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
export function shade(a: string, f: number): string {
  const A = parse(a);
  return toHex(A[0] * f, A[1] * f, A[2] * f);
}

const cache = new Map<string, string>();
const q = (x: number) => (x < 0.15 ? 0 : x < 0.5 ? 0.5 : 1);

/** Effect-tinted fill colour, cached per (base colour, coarse tint key). Only called on threshold changes. */
export function tintColor(base: string, fx: EffectState): string {
  const key = base + ':' + tintKey(fx);
  const hit = cache.get(key);
  if (hit) return hit;
  let c = base;
  // toasting: the wood browns as it burns, before it chars black
  if (!fx.charred && fx.burnt > 0.33) c = mix(c, '#4a2a16', fx.burnt > 0.66 ? 0.55 : 0.3);
  if (fx.charred) c = mix(mix(c, '#2b2420', 0.72), '#9a9590', 0.55 * Math.floor(fx.ash * 3) / 3);
  const f = q(fx.v[FUNGUS]!);
  if (f > 0) c = mix(c, strainDef(fx.strain).tint, 0.4 * f);
  const a = q(fx.v[ACID]!);
  if (a > 0) c = mix(c, '#7fcf3a', 0.3 * a);
  const w = q(fx.v[WET]!);
  if (w > 0) c = shade(mix(c, '#3d6f9e', 0.18 * w), 1 - 0.22 * w);
  const z = q(fx.v[FROZEN]!);
  if (z > 0) c = mix(c, '#cdeeff', 0.6 * z);
  if (cache.size > 4000) cache.clear();
  cache.set(key, c);
  return c;
}
