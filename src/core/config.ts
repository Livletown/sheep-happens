/** Global tunables. Physics units are metres / seconds / kg, y axis points up. */
export const DT = 1 / 60;
export const MAX_SUBSTEPS = 4;
/** Rapier solver iterations per step (Rapier integrates in this many internal substeps). */
export const SOLVER_ITERATIONS = 2;
/** Max device pixel ratio used for the canvas backing store (vector art stays crisp). */
export const MAX_DPR = 1.75;
export const EFFECT_EVERY = 6; // effects tick every 6 physics steps = 10 Hz
export const EFFECT_DT = DT * EFFECT_EVERY;
export const GRAVITY = -20;

/** the street: the town (asphalt, buildings) from 0 to TOWN_W, then farmland up to ARENA_W */
export const ARENA_W = 160;
export const TOWN_W = 100;
export const VIEW_H = 17; // metres visible vertically (zoomed out: more of the world on screen)
export const KILL_Y = -25;
export const WALL_H = 60;

export const BODY_CAP = 350;
export const CREATURE_CAP = 15;
export const CREATURE_TARGET = 9;

export const MAX_LINVEL = 55;
export const MAX_ANGVEL = 40;
export const MAX_DV = 32; // max velocity change from a single scripted impulse

export const MIN_PIECE_AREA = 0.025; // pieces below this become visual debris
export const MAX_BREAKS_PER_STEP = 6;

export const PLAYER_SPEED = 6.5;
export const PLAYER_BURN_SPEED = 9.5;
export const PLAYER_JUMP_V = 10;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.1;

export const THROW_GAIN = 4.2; // world-metres of drag -> m/s
export const THROW_MAX = 24;
export const BOMB_FUSE = 1.5;
export const BOMB_COOLDOWN = 0.4;
export const POTION_COOLDOWN = 0.35;
export const ZONE_RADIUS = 2;
export const ZONE_LIFE = 4;

export const FLING_MAX = 26;

// Collision groups (membership, filter)
export const G_GROUND = 0x0001;
export const G_OBJ = 0x0002;
export const G_CREATURE = 0x0004;
export const G_PLAYER = 0x0008;
export const G_PROJ = 0x0010;
export const G_DEBRISBODY = 0x0020;

export function groups(member: number, filter: number): number {
  return ((member & 0xffff) << 16) | (filter & 0xffff);
}
