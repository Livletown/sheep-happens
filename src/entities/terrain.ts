import { ARENA_W, TOWN_W } from '../core/config';
import { WORLD_W } from '../core/world';
import { Rng } from '../core/rng';
import { STRUCTURES, TOWN_KINDS, FARM_KINDS, FARM_EXTRAS, type StructureKind } from './structures';

/** Indestructible ground: a height profile sampled every RES metres. */
export const RES = 0.5;
export const GROUND_BASE = 3;

export interface Site {
  kind: StructureKind;
  x0: number; // flat region start
  x1: number; // flat region end
  cx: number; // structure centre x
  y: number; // ground height at the site
  raised: boolean;
}

export interface Terrain {
  heights: Float32Array;
  sites: Site[];
  spawnX: number;
  groundAt(x: number): number;
  slopeAt(x: number): number;
}

const PLAYER_ZONE = 13;

export function makeTerrain(rng: Rng): Terrain {
  // the street, then flat floor for the building interiors (see core/world.ts)
  const n = Math.round(WORLD_W / RES) + 1;
  const h = new Float32Array(n);

  // The town (0..TOWN_W): cars, bins, bushes, a phone booth. The farmland (TOWN_W..ARENA_W):
  // huts, an old tower, a greenhouse, the tool shed, hay, fences, a quarry. Raised ledges only on the farm.
  const shuffle = (arr: StructureKind[]): StructureKind[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const t = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = t;
    }
    return arr;
  };
  const town = shuffle([...TOWN_KINDS, 'car', rng.pick(TOWN_KINDS)]);
  const farmKinds: StructureKind[] = [...FARM_KINDS, 'quarry'];
  if (rng.chance(0.5)) farmKinds.push(rng.pick(FARM_EXTRAS.filter((k) => k !== 'quarry')));
  const farm = shuffle(farmKinds);
  const margin = 1.6;
  const ledgeExtra = 3; // a raised ledge is wider so the player can stand on it
  const sites: Site[] = [];
  const layout = (kinds: StructureKind[], start: number, end: number, ledges: number): void => {
    const widths = kinds.map((k) => STRUCTURES[k].width + margin * 2);
    const raisedIdx = new Set<number>();
    // never at the ends: creatures walk in from the edges and can't climb a ledge
    while (raisedIdx.size < ledges) raisedIdx.add(rng.int(1, kinds.length - 2));
    let total = 0;
    for (let i = 0; i < widths.length; i++) total += widths[i]! + (raisedIdx.has(i) ? ledgeExtra : 0);
    const free = Math.max(0, end - start - total);
    let x = start;
    for (let i = 0; i < kinds.length; i++) {
      x += (free / (kinds.length + 0.5)) * rng.range(0.7, 1.3);
      const raised = raisedIdx.has(i);
      const w = widths[i]! + (raised ? ledgeExtra : 0);
      if (x + w > end) x = end - w;
      const y = GROUND_BASE + (raised ? rng.range(1.8, 2.3) : rng.range(-0.2, 0.3));
      sites.push({ kind: kinds[i]!, x0: x, x1: x + w, cx: x + w / 2, y, raised });
      x += w;
    }
  };
  layout(town, PLAYER_ZONE + 2, TOWN_W - 3, 0);
  layout(farm, TOWN_W + 3, ARENA_W - 5, 2);

  // Build heights: flat sites, smooth hills between, steep ledge sides.
  const levelAt = (xx: number): number => {
    if (xx <= PLAYER_ZONE) return GROUND_BASE;
    for (const s of sites) if (xx >= s.x0 && xx <= s.x1) return s.y;
    // in a gap: find neighbours
    let prev: Site | null = null, next: Site | null = null;
    for (const s of sites) {
      if (s.x1 < xx) prev = s;
      else if (s.x0 > xx && !next) next = s;
    }
    const ax = prev ? prev.x1 : PLAYER_ZONE;
    const bx = next ? next.x0 : ARENA_W;
    const ay = prev ? prev.y : GROUND_BASE;
    const by = next ? next.y : GROUND_BASE + 1.2;
    const steep = 1.1;
    // ledge sides are steep: drop over `steep` metres, rest of gap is base level hills
    const baseA = prev && prev.raised ? GROUND_BASE + 0.1 : ay;
    const baseB = next && next.raised ? GROUND_BASE + 0.1 : by;
    let y: number;
    const gw = bx - ax;
    if (prev && prev.raised && xx - ax < steep) {
      const u = (xx - ax) / steep;
      y = ay + (baseA - ay) * (0.5 - 0.5 * Math.cos(Math.PI * u));
      return y;
    }
    if (next && next.raised && bx - xx < steep) {
      const u = (bx - xx) / steep;
      y = by + (baseB - by) * (0.5 - 0.5 * Math.cos(Math.PI * u));
      return y;
    }
    const tt = (xx - ax - (prev && prev.raised ? steep : 0)) / Math.max(0.001, gw - (prev && prev.raised ? steep : 0) - (next && next.raised ? steep : 0));
    const u = Math.min(1, Math.max(0, tt));
    y = baseA + (baseB - baseA) * (0.5 - 0.5 * Math.cos(Math.PI * u));
    return y;
  };
  // hill bumps per gap (deterministic amplitude)
  const bumps: { a: number; b: number; amp: number }[] = [];
  let prevEnd = PLAYER_ZONE;
  for (const s of sites) {
    bumps.push({ a: prevEnd, b: s.x0, amp: rng.range(-0.5, 1.4) });
    prevEnd = s.x1;
  }
  bumps.push({ a: prevEnd, b: ARENA_W, amp: rng.range(0.5, 1.5) });

  for (let i = 0; i < n; i++) {
    const xx = i * RES;
    let y = levelAt(xx);
    for (const b of bumps) {
      if (xx > b.a && xx < b.b) {
        const pad = 1.4;
        const a = b.a + pad, bb = b.b - pad;
        if (bb > a && xx > a && xx < bb) {
          const u = (xx - a) / (bb - a);
          // keep hills smooth: amplitude limited by the hill's width
          const town = xx < TOWN_W ? 0.35 : 1;
          const amp = Math.sign(b.amp) * Math.min(Math.abs(b.amp), (bb - a) * 0.12) * town;
          y += amp * Math.sin(Math.PI * u) ** 2;
        }
      }
    }
    h[i] = y;
  }
  // interiors: flat floor
  for (let i = 0; i < n; i++) if (i * RES > ARENA_W + 0.5) h[i] = GROUND_BASE;
  // left edge: gentle rise near the wall
  for (let i = 0; i < n; i++) {
    const xx = i * RES;
    if (xx < 2.5) h[i] = h[i]! + (2.5 - xx) * 0.5;
  }

  const groundAt = (xx: number): number => {
    const f = xx / RES;
    let i = Math.floor(f);
    if (i < 0) return h[0]!;
    if (i >= n - 1) return h[n - 1]!;
    const t = f - i;
    return h[i]! * (1 - t) + h[i + 1]! * t;
  };
  const slopeAt = (xx: number): number => {
    let i = Math.floor(xx / RES);
    if (i < 0) i = 0;
    if (i >= n - 1) i = n - 2;
    return (h[i + 1]! - h[i]!) / RES;
  };
  return { heights: h, sites, spawnX: 7, groundAt, slopeAt };
}
