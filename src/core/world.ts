/**
 * World layout: the street (0..ARENA_W) and, past its right wall, the building interiors. Each
 * interior is a real room in the same physics world (flat floor, walls, ceiling), so fire, acid,
 * blood, fungi and physics all work inside exactly as outside. Pure constants and helpers.
 */
import { ARENA_W } from './config';

/** first room's left edge (a sealed gap separates it from the street) */
export const ROOMS_X0 = ARENA_W + 20;
/** inner width and height of a room, distance between rooms */
export const ROOM_W = 18;
export const ROOM_H = 6.5;
export const ROOM_PITCH = 24;
/** every storey of every enterable building is a room, plus the prison (the last one) */
export const MAX_ROOMS = 48;
/** total width of the physics world */
export const WORLD_W = ROOMS_X0 + MAX_ROOMS * ROOM_PITCH;
/** where the room exit door is, from the room's left edge */
export const ROOM_EXIT_DX = 1.4;
/** the stairs up are at the right end of a room; the stairs down of the storey above are at its left (where the street door is downstairs) */
export const ROOM_STAIRS_DX = ROOM_W - 1.6;

export function roomX0(i: number): number {
  return ROOMS_X0 + i * ROOM_PITCH;
}

/** Room index at x, or -1 on the street (or in the sealed gaps). */
export function roomAt(x: number): number {
  if (x < ROOMS_X0 - 1) return -1;
  const i = Math.floor((x - ROOMS_X0 + (ROOM_PITCH - ROOM_W) / 2) / ROOM_PITCH);
  return i >= 0 && i < MAX_ROOMS ? i : -1;
}

export function isIndoor(x: number): boolean {
  return x > ARENA_W + 2;
}

/** Walkable bounds of the region containing x (street or a room). */
export function regionX0(x: number): number {
  const i = roomAt(x);
  return i < 0 ? 0 : roomX0(i);
}
export function regionX1(x: number): number {
  const i = roomAt(x);
  return i < 0 ? ARENA_W : roomX0(i) + ROOM_W;
}

/** Same region (both on the street, or both in the same room)? */
export function sameRegion(a: number, b: number): boolean {
  return roomAt(a) === roomAt(b);
}
