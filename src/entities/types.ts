import type RAPIER from '@dimforge/rapier2d-compat';
import type { Material } from '../data/materials';
import type { EffectState } from '../effects/state';
import type { EffectId } from '../data/effects';

export type RB = RAPIER.RigidBody;
export type Col = RAPIER.Collider;

export type ObjTag = 'block' | 'piece' | 'crate' | 'tnt' | 'statue' | 'mushroom' | 'cube' | 'bracket' | 'car' | 'bin' | 'bush' | 'booth' | 'hydrant'
  | 'gas' | 'fuel' | 'gnome' | 'piano' | 'melon' | 'hive' | 'toilet' | 'atm' | 'bbq' | 'container' | 'log' | 'boulder' | 'minecart' | 'statue2'
  | 'duck' | 'flamingo' | 'cone' | 'vending' | 'jukebox' | 'extinguisher' | 'pinata' | 'cuckoo' | 'arcade' | 'gator' | 'button' | 'book' | 'redbook' | 'golden' | 'can' | 'gnomeking' | 'swordstone' | 'replica' | 'c4' | 'ammobox' | 'truck' | 'dozer';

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
  /** what a piece of furniture looks like (render/drawLooks.ts) */
  look?: string;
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
  /** gravity scale currently set on the body (puffballs make things float) */
  gscale: number;
  /** armillaire rhizomorph links attached to this object */
  links: number;
  /** potion index that spills out as a cloud when it breaks (jars, bottles) */
  payload?: number;
  /** something to find inside: released when it breaks (or, with `releaseOn`, when that happens to it) */
  holds?: import('../data/items').Item;
  releaseOn?: 'elec' | 'fire';
  /** can't be broken, sliced, burnt or dissolved (the prison key) */
  keep?: boolean;
}

export interface StatuePart {
  role: 'torso' | 'head' | 'leg' | 'arm';
  shape: 'box' | 'ball';
  w: number; h: number; r: number;
  lx: number; ly: number; la: number; // relative to the statue body
  side: number;
  /** sliced by the sword: which edge of the box is the cut (1 +y, 2 -y, 3 +x, 4 -x; 0 none) */
  cut?: number;
}
export interface StatueData {
  type: CreatureType;
  facing: number;
  parts: StatuePart[];
  /** ice statue (frozen), mérule crust, or fungal husk (cordyceps stalk / armillaire caps) */
  kind: 'ice' | 'crust' | 'husk' | 'corpse';
  strain: number;
  /** next spore puff (husks) */
  sporeT: number;
  /** corpses: decomposition 0..1 (it dries out; corpses never vanish) */
  decay?: number;
  /** only the bones are left (acid, ink caps) */
  bones?: boolean;
  /** corpses: seconds of bleeding left, and where the cut is (statue-local) */
  bleed?: number;
  cutX?: number;
  cutY?: number;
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

export type CreatureType = 'villager' | 'sheep' | 'chicken' | 'cow' | 'police' | 'firefighter' | 'exterminator' | 'builder' | 'undertaker';
export type CreatureState = 'wander' | 'flee' | 'limp' | 'burnRun' | 'dead' | 'acidPop' | 'held';
export type DeathKind = 'impact' | 'fire' | 'acid' | 'elec' | 'frozen' | 'fungus' | 'shot' | 'sliced';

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
  /** >0 while a zombie fungus controls the creature */
  zombie: number;
  /** sheared by a sword (sheep) */
  shorn: boolean;
  /** how slippery the ground under it is (ice, soap, ink) 0..1 */
  slip: number;
  /** gravity scale on the parts (puffball balloon) */
  gscale: number;
  /** armillaire rhizomorph holding it to the ground */
  root: RAPIER.ImpulseJoint | null;
  /** police: cooldowns */
  shootCd: number;
  /** police: time until the next tackle / rocket */
  tackleCd: number;
  /** police at 4-5 stars: time until the next extinguisher spray */
  sprayCd: number;
  batonCd: number;
  /** zombie / police target */
  targetX: number;
  /** >0 for a few seconds after a police bullet / taser hit: what happens to it is not your crime */
  policeHitT: number;
  /** lives in a building (furnished room): stays there */
  stationed: boolean;
  /** seconds waited at a building door (police follow you in) */
  doorT: number;
  /** game time of its last scream (throttle) */
  lastScream: number;
  /** something it carries (the baker's fire potion); police carry their weapons */
  carries?: import('../data/items').Item;
  /** a character with a name and things to say (story NPCs) */
  talk?: { name: string; lines: readonly string[]; i: number; cd: number };
  /** it has dropped what it carried */
  looted: boolean;
  /** police: the wanted level when he was sent (decides his kit) */
  armedAt: number;
}

export interface Projectile {
  kind: 'proj';
  type: 'bomb' | 'potion' | 'rocket' | 'grenade' | 'nuke';
  /** potion index (data/tools POTIONS) */
  potion: number;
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
  /** fired by the police (a police rocket can hit the wizard; its damage is not his crime) */
  police?: boolean;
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
  strain: number;
  /** potion index (data/tools POTIONS) */
  potion: number;
  life: number;
  max: number;
  pulseT: number;
  seed: number;
}


/** Things the heat / effect spatial hash can contain. */
export type Hashed = Obj | Creature;
