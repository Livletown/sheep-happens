import type RAPIER from '@dimforge/rapier2d-compat';
import type { Material } from '../data/materials';
import type { EffectState } from '../effects/state';
import type { EffectId } from '../data/effects';

export type RB = RAPIER.RigidBody;
export type Col = RAPIER.Collider;

export type ObjTag = 'block' | 'piece' | 'crate' | 'tnt' | 'statue' | 'mushroom' | 'cube';

export interface Obj {
  kind: 'obj';
  id: number;
  mat: Material;
  body: RB;
  col: Col;
  /** local vertices (centroid at origin), current physical shape (already scaled by acid). */
  poly: Float32Array;
  /** area of `poly` at scale 1 (scale applies on top). */
  area: number;
  baseArea: number; // area when created (for acid dissolve threshold)
  radius: number;
  fx: EffectState;
  physKey: number;
  tintKey: number;
  fill: string;
  stroke: string;
  palette: number;
  strengthMul: number;
  /** scale the current collider was built with */
  builtScale: number;
  tag: ObjTag;
  born: number;
  fade: number; // <0: not fading, else seconds left
  alive: boolean;
  hashStamp: number;
  breakCd: number;
  structure: boolean;
  spots: Float32Array | null;
  x: number; y: number; angle: number; // cached each step for queries / render
  pvx: number; pvy: number; // velocity before the current physics step (impact gating)
  sleeping: boolean;
  elecStamp: number;
  heldBy: number; // >0 while grabbed
  statue: StatueData | null;
}

export interface StatuePart {
  role: 'torso' | 'head' | 'leg' | 'arm';
  shape: 'box' | 'ball';
  w: number; h: number; r: number;
  lx: number; ly: number; la: number; // relative to the statue body
  side: number;
}
export interface StatueData {
  type: CreatureType;
  facing: number;
  parts: StatuePart[];
}

export interface CreaturePart {
  kind: 'cpart';
  creature: Creature;
  body: RB;
  col: Col;
  role: 'torso' | 'head' | 'leg' | 'arm';
  idx: number;
  w: number; h: number; r: number; // shape size (box w/h or ball r)
  shape: 'box' | 'ball';
  joint: RAPIER.RevoluteImpulseJoint | null;
  side: number; // -1 / +1 for legs and arms
  x: number; y: number; angle: number;
  pvx: number; pvy: number;
}

export type CreatureType = 'villager' | 'sheep' | 'chicken' | 'cow';
export type CreatureState = 'wander' | 'flee' | 'limp' | 'burnRun' | 'dead' | 'acidPop' | 'held';
export type DeathKind = 'impact' | 'fire' | 'acid' | 'elec' | 'frozen' | 'fungus';

export interface Creature {
  kind: 'creature';
  id: number;
  type: CreatureType;
  parts: CreaturePart[];
  torso: CreaturePart;
  head: CreaturePart;
  fx: EffectState;
  hp: number;
  maxHp: number;
  state: CreatureState;
  stateT: number; // time in current state / remaining timer
  limpT: number;
  dir: number; // -1 / +1 desired walk direction (0 = idle)
  facing: number;
  wanderT: number;
  fleeT: number;
  fleeX: number;
  fearPlayerT: number;
  phase: number;
  alive: boolean; // false once removed from world
  dead: boolean;
  deathKind: DeathKind;
  lastSource: DeathKind;
  lastSourceT: number;
  skeletonT: number;
  panicT: number;
  stuckT: number;
  spinT: number;
  hashStamp: number;
  mass: number;
  standH: number;
  x: number; y: number;
  elecStamp: number;
  hitCd: number;
  born: number;
  voiceT: number;
  deathT: number;
  heldBy: number;
  enteringFrom: number; // walking in from an arena edge (sign of inward direction), 0 otherwise
  lastTurn: number;
  blockedT: number;
}

export interface Projectile {
  kind: 'proj';
  type: 'bomb' | 'potion';
  potion: EffectId;
  body: RB;
  col: Col;
  fuse: number;
  age: number;
  alive: boolean;
  hit: boolean;
  x: number; y: number; angle: number;
  pvx: number; pvy: number;
  hashStamp: number;
  heldBy: number;
}

export interface PlayerEnt {
  kind: 'player';
}
export interface GroundEnt {
  kind: 'ground';
}

export type Ent = Obj | CreaturePart | Projectile | PlayerEnt | GroundEnt;

export interface Zone {
  x: number; y: number; r: number;
  eff: EffectId;
  life: number;
  max: number;
  pulseT: number;
  seed: number;
}

export type DecalType = 'fungus' | 'puddle' | 'scorch' | 'acid';
export interface Decal {
  type: DecalType;
  x0: number;
  x1: number;
  life: number;
  max: number;
  seed: number;
}

/** Things the heat / effect spatial hash can contain. */
export type Hashed = Obj | Creature;
