/**
 * The simulation. Deterministic for a given seed + input sequence; never touches the DOM,
 * so it runs headless in unit/soak tests and in the browser.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import {
  DT, EFFECT_EVERY, EFFECT_DT, GRAVITY, ARENA_W, TOWN_W, KILL_Y, WALL_H, BODY_CAP, MAX_LINVEL, MAX_ANGVEL,
  MAX_DV, MIN_PIECE_AREA, MAX_BREAKS_PER_STEP, SOLVER_ITERATIONS, G_GROUND, G_OBJ, G_CREATURE, G_PLAYER, G_PROJ, groups,
  BOMB_FUSE, ZONE_RADIUS, ZONE_LIFE, FLING_MAX,
} from './core/config';
import { Rng, hash01 } from './core/rng';
import { clamp, finite, type V2 } from './core/math';
import { SpatialHash } from './core/spatialHash';
import { MATERIALS, type Material, type MaterialId } from './data/materials';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX, type EffectId } from './data/effects';
import { POTIONS, TOOLS, type ToolId, potionFor, toolDef, type PotionDef } from './data/tools';
import { strainDef, PUFFBALL, CORDYCEPS, MERULE } from './data/fungi';
import { Ground, L_CHIP, L_SHARD, L_WOOL, L_FEATHER, L_CASING, L_CONFETTI } from './entities/ground';
import { GasSystem } from './effects/gases';
import { FungusSystem, SPORE_CAP } from './effects/fungi';
import { WeaponSystem } from './tools/weapons';
import { Wanted, CRIME } from './entities/police';
import { EffectState, EffectEvents } from './effects/state';
import { tickEffects, addEffect, physMultipliers, physKey, tintKey, type PhysMul } from './effects/tick';
import { fracture, recenter, area as polyArea, radius as polyRadius, rectPoly, type Poly } from './fracture/geometry';
import { makeTerrain, RES, type Terrain } from './entities/terrain';
import { STRUCTURES, type PieceSpec } from './entities/structures';
import type { Obj, ObjTag, Ent, Projectile, Zone, Hashed, Creature, StatueData } from './entities/types';
import { Particles, color, COLORS, P_DOT, P_SHARD, P_SMOKE, P_SPARK, P_FLAME, P_BUBBLE, P_ICE, P_RING, P_DROP, P_SPORE, P_ASH, P_INK, P_CASING, P_WOOL, P_FEATHER, P_CONFETTI, P_BUBBLE_FLOAT, P_POWDER, P_BLOOD } from './fx/particles';
import { Shake, Popups, Combos, Chaos, SoundQueue, type SoundName } from './fx/juice';
import { Quality } from './diagnostics/quality';
import { Player } from './entities/player';
import { CreatureSystem } from './entities/creatures';
import { Backdrop, type BackItem } from './entities/backdrop';
import { Inventory } from './entities/inventory';
import { Pickups } from './entities/pickups';
import { RoomSystem } from './entities/rooms';
import { WildMushrooms } from './entities/wild';
import { SectionSystem } from './entities/sections';
import { Things } from './entities/things';
import { Jobs } from './entities/jobs';
import { Vehicle } from './entities/vehicle';
import { Stealth } from './entities/stealth';
import { Prison, PRISON_ROOM } from './entities/prison';
import { Fun } from './entities/fun';
import { Dialog } from './fx/dialog';
import { Supplies } from './entities/supplies';
import { isHuman } from './data/creatures';
import { Traps } from './entities/traps';
import { Workers } from './entities/workers';
import { Travel } from './entities/travel';
import { POTION_CHARGES } from './entities/inventory';
import { sectionAt } from './data/sections';
import { Story } from './entities/story';
import { Weather } from './entities/weather';
import { BUILDINGS, underground } from './data/buildings';
import { roomAt, sameRegion } from './core/world';
import { WORLD_W, MAX_ROOMS, ROOM_W, ROOM_H, ROOM_EXIT_DX, ROOM_STAIRS_DX, roomX0, regionX0, regionX1 } from './core/world';
import { throwVelocity } from './tools/trajectory';
import { tintColor } from './render/colors';

let rapierReady: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

/** a whole day and night (s) */
export const DAY_LEN = 360;
/** a crime is seen by people within this distance (m) */
export const WITNESS_R = 14;
/** grenade fuse (s) */
export const GRENADE_FUSE = 1.2;
/** a bomb's blast (the original was 1 / 4.2) */
export const BOMB_POWER = 1.3;
export const BOMB_RADIUS = 5;
/** the tiny nuke: fuse (s), recharge (s), and how far its fire reaches each way (about a screen) */
export const NUKE_FUSE = 2.5;
export const NUKE_RECHARGE = 60;
export const NUKE_R = 18;
/** seconds between two police shouts (all officers share it) */
export const HEY_COOLDOWN = 20;

export interface GameOptions {
  seed: number;
  quality?: Quality;
  creatures?: boolean;
  structures?: boolean;
  /** exploration mode: start with telekinesis only and find the rest (the app); tests get everything */
  explore?: boolean;
  /** where the wizard starts (the app: the middle of the map; tests: the old town) */
  spawnX?: number;
  /** showers and storms come on their own (the app, the soak test); off by default for tests */
  weather?: boolean;
  /** calm creatures far off screen doze off (no body) until the wizard comes back: the app, the soak test */
  doze?: boolean;
}

interface BreakReq {
  o: Obj;
  x: number;
  y: number;
  power: number; // ratio impulse / strength
}
interface PendingExplosion {
  x: number;
  y: number;
  t: number;
  power: number;
  radius: number;
  depth: number;
  chain: number;
}

export interface Bolt {
  x: number;
  y: number;
  life: number;
  seed: number;
}

export interface Stats {
  objsCreated: number;
  tinderBlasts: number;
  /** how many things of each kind (tag) were broken */
  brokenTags: Record<string, number>;
  objsRemoved: number;
  nanRemoved: number;
  fellCleaned: number;
  breaks: number;
  explosions: number;
  deaths: number;
  spinFixes: number;
  creaturesSpawned: number;
  creaturesRemoved: number;
  maxBodies: number;
}

const SCRATCH: V2 = { x: 0, y: 0 };
const SCRATCH2: V2 = { x: 0, y: 0 };
const WATER_DROP = color('#5aa9f0');

export class Game {
  readonly world: RAPIER.World;
  readonly events: RAPIER.EventQueue;
  readonly owner = new Map<number, Ent>();
  readonly rng: Rng;
  readonly seed: number;
  readonly terrain: Terrain;
  readonly quality: Quality;
  readonly particles = new Particles(1100);
  readonly shake = new Shake();
  readonly popups = new Popups(10);
  readonly combos = new Combos();
  readonly chaos = new Chaos();
  readonly sounds = new SoundQueue();
  readonly hash = new SpatialHash<Hashed>(2);
  readonly player: Player;
  readonly creatures: CreatureSystem;
  /** what the ground remembers (scorch, ash, craters, puddles, mycelium, litter...) */
  readonly ground: Ground;
  /** background houses and trees that react to what happens in front of them */
  readonly backdrop: Backdrop;
  /** what the wizard has found (exploration) */
  readonly inv: Inventory;
  readonly pickups: Pickups;
  readonly rooms: RoomSystem;
  readonly wild: WildMushrooms;
  /** the street's sections, loaded / saved as the wizard moves (entities/sections.ts) */
  readonly sections: SectionSystem;
  /** gas cylinders, fuel drums, beehives, cash machines... and the money */
  readonly things: Things;
  /** odd jobs, rampages, bribes */
  readonly jobs: Jobs;
  /** the car the wizard drives */
  readonly vehicle: Vehicle;
  /** hiding from the police (bins, cars, invisibility, disguise) */
  readonly stealth: Stealth;
  /** arrests, the cell, bear traps */
  readonly prison: Prison;
  /** funny objects and secrets */
  readonly fun: Fun;
  /** messages that stay until the player taps them (story, characters, secrets, finds) */
  readonly dialog = new Dialog();
  /** refills, mushroom power, the pawn shop */
  readonly supplies: Supplies;
  /** the wizard's TNT, C4 and bear traps */
  readonly traps: Traps;
  /** firefighters, pest control, the builder, the undertaker */
  readonly workers: Workers;
  readonly travel: Travel;
  /** the Mycelium's story and the talking characters */
  readonly story: Story;
  /** rain and storms */
  readonly weather: Weather;
  private policeBlastT = -9;
  buildsStructures = true;
  groundBody!: RAPIER.RigidBody;
  readonly gases: GasSystem;
  readonly fungi: FungusSystem;
  readonly weapons: WeaponSystem;
  readonly wanted = new Wanted();
  /** reusable effect state for spawning things */
  readonly scratchFx = new EffectState();

  objs: Obj[] = [];
  projs: Projectile[] = [];
  zones: Zone[] = [];
  bolts: Bolt[] = [];
  pendingExplosions: PendingExplosion[] = [];
  breakQueue: BreakReq[] = [];

  time = 0;
  stepCount = 0;
  dynamicCount = 0;
  nextId = 1;
  settling = false;
  flash = 0;
  /** seconds until the tiny nuke can be thrown again */
  nukeCd = 0;
  nukes = 0;
  hitStop = 0;
  elecStamp = 1;

  // tools
  tool: ToolId = 'bomb';
  /** potion index into POTIONS (the first six match the effect ids) */
  potion: number = FIRE;
  cooldown = 0;
  aimActive = false;
  aimX = 0;
  aimY = 0;
  swing = { active: false, t: 0, dx: 1, dy: 0, hit: false };
  /** sword slash animation */
  slashAnim = { t: 1, dx: 1, dy: 0 };
  grab: { body: RAPIER.RigidBody; ent: Obj | Creature | Projectile; tx: number; ty: number; id: number } | null = null;
  grabSerial = 1;

  // input
  input = { moveX: 0, jump: false };
  /** time of day: seconds into a DAY_LEN cycle (starts in the morning) */
  dayT = DAY_LEN * 0.3;
  /** 1 at noon, 0 at midnight (smooth) */
  get daylight(): number {
    const u = (this.dayT / DAY_LEN) * Math.PI * 2;
    return Math.max(0, Math.min(1, 0.5 - 0.62 * Math.cos(u)));
  }
  /** how much fire and acid there is around the wizard (0..1, for the ambient sounds) */
  readonly amb = { fire: 0, acid: 0 };

  stats: Stats = { objsCreated: 0, objsRemoved: 0, nanRemoved: 0, fellCleaned: 0, breaks: 0, explosions: 0, deaths: 0, spinFixes: 0, creaturesSpawned: 0, creaturesRemoved: 0, maxBodies: 0, tinderBlasts: 0, brokenTags: {} };

  private ev = new EffectEvents();
  private mul: PhysMul = { strength: 1, friction: 1, massMul: 1 };
  private qbuf: Hashed[] = [];
  private qbuf2: Hashed[] = [];
  private floodQ: Hashed[] = [];
  private floodV: number[] = [];
  private floodNb: Hashed[] = [];
  private spreadSrc: Hashed | null = null;
  private spreadEff = 0;
  private spreadAmt = 0;
  private spreadStrain = 0;
  private spreadCb: (c: RAPIER.Collider) => void;
  private floodCb: (c: RAPIER.Collider) => void;
  readonly ray: RAPIER.Ray;
  private lastStepBreaks = 0;

  constructor(opts: GameOptions) {
    this.seed = opts.seed;
    this.rng = new Rng(opts.seed);
    this.quality = opts.quality ?? new Quality();
    this.world = new RAPIER.World({ x: 0, y: GRAVITY });
    this.world.timestep = DT;
    this.world.numSolverIterations = SOLVER_ITERATIONS;
    this.events = new RAPIER.EventQueue(true);
    this.ray = new RAPIER.Ray({ x: 0, y: 0 }, { x: 0, y: -1 });
    this.terrain = makeTerrain(this.rng);
    this.ground = new Ground(this.terrain.heights.length - 1);
    this.backdrop = new Backdrop(this, opts.seed);
    this.inv = new Inventory(!opts.explore);
    this.pickups = new Pickups(this);
    this.rooms = new RoomSystem(this);
    this.wild = new WildMushrooms(this);
    this.sections = new SectionSystem(this);
    this.things = new Things(this);
    this.jobs = new Jobs(this);
    this.vehicle = new Vehicle(this);
    this.stealth = new Stealth(this);
    this.prison = new Prison(this);
    this.fun = new Fun(this);
    this.story = new Story(this);
    this.weather = new Weather(this);
    this.supplies = new Supplies(this);
    this.traps = new Traps(this);
    this.workers = new Workers(this);
    this.travel = new Travel(this);
    this.weather.auto = opts.weather === true;
    this.particles.collect = () => this.things.collect();
    this.buildGround();
    this.gases = new GasSystem(this);
    this.fungi = new FungusSystem(this);
    this.weapons = new WeaponSystem(this);
    this.particles.land = (t, x, col, size) => this.particleLanded(t, x, col, size);
    this.spreadCb = (c) => this.onSpreadContact(c);
    this.floodCb = (c) => {
      const e = this.owner.get(c.handle);
      if (!e) return;
      if (e.kind === 'obj') this.floodNb.push(e);
      else if (e.kind === 'cpart') this.floodNb.push(e.creature);
    };
    this.spawnX = this.findSpawn(opts.spawnX ?? this.terrain.spawnX);
    this.player = new Player(this, this.spawnX, this.terrain.groundAt(this.spawnX) + 1.2);
    this.creatures = new CreatureSystem(this);
    this.creatures.dozeEnabled = opts.doze === true;
    // the street is streamed: only the sections near the wizard exist (entities/sections.ts)
    this.buildsStructures = opts.structures !== false;
    if (opts.creatures === false) {
      this.creatures.civiliansEnabled = false;
      this.creatures.policeEnabled = false;
    }
    this.sections.init(this.player.x);
    if (opts.explore) this.tool = 'hand';
  }

  /** where the wizard starts (and comes back to if he falls out of the world) */
  spawnX = 7;

  /** A flat spot near x with nothing built on it. */
  private findSpawn(x: number): number {
    const t = this.terrain;
    for (let d = 0; d < 120; d++) {
      const cx = x + (d % 2 ? 1 : -1) * Math.ceil(d / 2) * 0.5;
      if (cx < 3 || cx > ARENA_W - 3) continue;
      if (t.sites.some((st) => cx > st.x0 - 2 && cx < st.x1 + 2)) continue;
      if (Math.abs(t.slopeAt(cx)) > 0.15 || Math.abs(t.groundAt(cx - 1.5) - t.groundAt(cx + 1.5)) > 0.4) continue;
      return cx;
    }
    return x;
  }

  // ---------------------------------------------------------------- doors, exploration

  /** The building door the wizard stands at in the street (or null). */
  doorHere(): BackItem | null {
    return this.rooms.doorAt(this.player.x, this.player.y);
  }
  /** Can the door button be used right now (at a street door, or at a room's exit)? */
  canUseDoor(): boolean {
    return this.doorLabel() !== '';
  }
  useDoor(): boolean {
    const label = this.doorLabel();
    if (!label) return false;
    this.aimActive = false;
    this.weapons.triggerUp();
    if (this.grab) this.grabEnd(0, 0);
    switch (label) {
      case 'ESCAPE':
        this.prison.escape();
        return true;
      case 'GET OUT':
        if (this.stealth.bin) this.stealth.leaveBin();
        else this.vehicle.exit();
        return true;
      case 'DRIVE': {
        const car = this.vehicle.carHere();
        if (car) this.vehicle.enter(car);
        return !!car;
      }
      case 'HIDE': {
        const bin = this.stealth.binHere();
        if (bin) this.stealth.enterBin(bin);
        return !!bin;
      }
      case 'DISGUISE':
        this.stealth.toggleDisguise();
        return true;
      case 'VANISH':
        this.stealth.vanish();
        return true;
      case 'BUY':
        this.supplies.buy();
        return true;
      case 'DETONATE':
        this.traps.detonate();
        return true;
    }
    return this.rooms.use();
  }
  /**
   * What the door button does here, or '': ENTER / EXIT / UP / DOWN (buildings), DRIVE / GET OUT
   * (cars, bins), HIDE (a bin), DISGUISE (by a knocked-out villager), VANISH (an invisibility
   * draught, when wanted), ESCAPE (the prison's door).
   */
  doorLabel(): string {
    if (this.player.dead || this.prison.bustT > 0) return '';
    if (this.stealth.bin) return 'GET OUT';
    if (roomAt(this.player.x) === PRISON_ROOM) return this.prison.atExit(this.player.x) ? 'ESCAPE' : '';
    if (this.vehicle.driving) return 'GET OUT';
    // standing at a building's door: going in wins over a car parked in front of it
    if (roomAt(this.player.x) < 0 && this.doorHere()) return 'ENTER';
    if (this.vehicle.carHere()) return 'DRIVE';
    if (this.supplies.shopHere()) return 'BUY';
    const base = this.roomLabel();
    if (base) return base;
    if (this.traps.hasC4 && this.tool === 'trap') return 'DETONATE';
    if (this.stealth.binHere()) return 'HIDE';
    if (this.stealth.outfitHere()) return 'DISGUISE';
    return this.stealth.draughts > 0 && this.stealth.invisibleT <= 0 && this.wanted.stars > 0 ? 'VANISH' : '';
  }
  private roomLabel(): string {
    if (roomAt(this.player.x) < 0) return this.doorHere() ? 'ENTER' : '';
    const s = this.rooms.spotAt(this.player.x);
    // in a cave or a mine, "up" goes deeper underground
    const b = this.rooms.building(roomAt(this.player.x));
    const cave = !!b && !!b.bid && underground(BUILDINGS[b.bid]);
    return s === 'exit' ? 'EXIT' : s === 'up' ? (cave ? 'DEEPER' : 'UP') : s === 'down' ? (cave ? 'BACK UP' : 'DOWN') : '';
  }

  /**
   * Where someone chasing the wizard should go: to him; to the street door of the building he is
   * in; inside that building, to the stairs towards his storey (or to its exit if he left).
   */
  chaseX(fromX: number): number {
    const pr = roomAt(this.player.x), fr = roomAt(fromX);
    if (fr >= 0) {
      const sameBuilding = pr >= 0 && this.rooms.building(pr) === this.rooms.building(fr);
      if (sameBuilding && pr > fr) return roomX0(fr) + ROOM_STAIRS_DX;
      return roomX0(fr) + ROOM_EXIT_DX;
    }
    if (pr < 0) return this.player.x;
    const d = this.rooms.building(pr);
    return d ? d.doorX : fromX;
  }
  teleportPlayer(x: number, y: number): void {
    const p = this.player;
    p.body.setTranslation({ x, y }, true);
    p.body.setLinvel({ x: 0, y: 0 }, true);
    p.x = x;
    p.y = y;
  }

  // ---------------------------------------------------------------- world building

  private buildGround(): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.groundBody = body;
    const h = this.terrain.heights;
    const ground: Ent = { kind: 'ground' };
    const grp = groups(G_GROUND, 0xffff);
    // the street's ground: ONE heightfield collider (it used to be one convex piece per 0.5 m:
    // ~1600 colliders that cost the broad phase every step, with seams that cars caught on)
    const n = Math.min(h.length, Math.floor((ARENA_W + 1) / RES) + 2);
    const hs = new Float32Array(n);
    for (let i = 0; i < n; i++) hs[i] = h[i]!;
    const width = (n - 1) * RES;
    const hf = RAPIER.ColliderDesc.heightfield(hs, { x: width, y: 1 }).setTranslation(width / 2, 0).setFriction(0.9).setRestitution(0.05).setCollisionGroups(grp);
    const hc = this.world.createCollider(hf, body);
    this.owner.set(hc.handle, ground);
    // invisible walls
    for (const wx of [-0.5, ARENA_W + 0.5]) {
      const d = RAPIER.ColliderDesc.cuboid(0.5, WALL_H).setTranslation(wx, WALL_H - 8).setCollisionGroups(grp).setFriction(0.2);
      const c = this.world.createCollider(d, body);
      this.owner.set(c.handle, ground);
    }
    // building interiors: floor, side walls and ceiling of each room
    const floorY = this.terrain.groundAt(roomX0(0) + 1);
    for (let r = 0; r < MAX_ROOMS; r++) {
      const x0 = roomX0(r), x1 = x0 + ROOM_W, cx = (x0 + x1) / 2;
      const boxes: [number, number, number, number, number][] = [
        [cx, floorY - 3, ROOM_W / 2 + 1.5, 3, 0.9], // floor
        [x0 - 0.75, floorY + ROOM_H / 2, 0.75, ROOM_H / 2 + 3, 0.2], // left wall
        [x1 + 0.75, floorY + ROOM_H / 2, 0.75, ROOM_H / 2 + 3, 0.2], // right wall
        [cx, floorY + ROOM_H + 0.75, ROOM_W / 2 + 1.5, 0.75, 0.4], // ceiling
      ];
      for (const [bx, by, hw, hh, fr] of boxes) {
        const d = RAPIER.ColliderDesc.cuboid(hw, hh).setTranslation(bx, by).setCollisionGroups(grp).setFriction(fr);
        const c = this.world.createCollider(d, body);
        this.owner.set(c.handle, ground);
      }
    }
  }

  /** Let freshly generated structures settle, then put everything to sleep. */
  settle(steps: number): void {
    this.settling = true;
    for (let i = 0; i < steps; i++) {
      this.world.step(this.events);
      this.events.drainContactForceEvents(() => {});
      this.events.drainCollisionEvents(() => {});
    }
    for (const o of this.objs) {
      o.body.setLinvel({ x: 0, y: 0 }, false);
      o.body.setAngvel(0, false);
      o.body.sleep();
      this.syncObj(o);
    }
    this.settling = false;
  }

  // ---------------------------------------------------------------- objects

  objectBudget(): number {
    return this.quality.q.bodyCap - 75;
  }

  createObj(
    matId: MaterialId, poly: Poly, x: number, y: number, angle: number, tag: ObjTag,
    o: { vx?: number; vy?: number; w?: number; fx?: EffectState; structure?: boolean; breakCd?: number; statue?: StatueData } = {},
  ): Obj | null {
    const mat = MATERIALS[matId];
    const a = polyArea(poly);
    if (!(a > 1e-4)) return null;
    if (this.dynamicCount >= this.quality.q.bodyCap - 2) return null;
    if (this.dynamicCount >= this.objectBudget() && !o.structure) return null;
    const small = a < 0.12;
    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .setRotation(angle)
      .setLinvel(o.vx ?? 0, o.vy ?? 0)
      .setAngvel(o.w ?? 0)
      .setLinearDamping(tag === 'piece' ? 0.2 : 0.05)
      .setAngularDamping(tag === 'piece' ? 0.8 : 0.35)
      .setCcdEnabled(small)
      .setCanSleep(true);
    const body = this.world.createRigidBody(bd);
    const pf = new Float32Array(poly);
    const cd = RAPIER.ColliderDesc.convexHull(pf);
    if (!cd) {
      this.world.removeRigidBody(body);
      return null;
    }
    cd.setDensity(mat.density).setFriction(mat.friction).setRestitution(mat.restitution)
      .setCollisionGroups(groups(G_OBJ, 0xffff))
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
    const col = this.world.createCollider(cd, body);
    const fx = new EffectState();
    if (o.fx) fx.copyFrom(o.fx);
    const pal = Math.floor(hash01(this.nextId, 7) * mat.palette.length);
    const obj: Obj = {
      kind: 'obj', id: this.nextId++, mat, body, col, poly: pf, area: a, baseArea: o.fx ? a / Math.max(0.05, fx.scale * fx.scale) : a,
      radius: polyRadius(poly), fx, physKey: -1, tintKey: -1, fill: mat.palette[pal]!, stroke: mat.outline, palette: pal,
      strengthMul: 1, builtScale: 1, tag, born: this.time, fade: -1, alive: true, hashStamp: 0, breakCd: o.breakCd ?? 0,
      structure: !!o.structure, spots: null, x, y, angle, sleeping: false, elecStamp: 0, heldBy: 0, statue: o.statue ?? null, pvx: 0, pvy: 0,
      gscale: 1, links: 0,
    };
    // poly passed in is already the physical shape; scale is carried in fx for pieces of shrunk objects
    obj.builtScale = fx.scale;
    this.owner.set(col.handle, obj);
    this.objs.push(obj);
    this.dynamicCount++;
    this.stats.objsCreated++;
    if (this.dynamicCount > this.stats.maxBodies) this.stats.maxBodies = this.dynamicCount;
    this.refreshObj(obj, true);
    return obj;
  }

  removeObj(o: Obj): void {
    if (!o.alive) return;
    this.release(o);
    o.alive = false;
    if (this.grab && this.grab.ent === o) this.grab = null;
    this.owner.delete(o.col.handle);
    this.world.removeRigidBody(o.body);
    this.dynamicCount--;
    this.stats.objsRemoved++;
  }

  /** Recompute physics multipliers / colours, only when a threshold was crossed. */
  refreshObj(o: Obj, force = false): void {
    const k = physKey(o.fx, o.mat);
    if (force || k !== o.physKey) {
      o.physKey = k;
      physMultipliers(o.fx, o.mat, this.mul);
      o.strengthMul = this.mul.strength;
      // acid: rebuild the collider with the new scale
      if (Math.abs(o.fx.scale - o.builtScale) > 0.01) this.rebuildCollider(o, o.fx.scale / o.builtScale);
      const overgrown = o.mat.organic && o.fx.v[FUNGUS]! >= FX.fungus.overgrownAt;
      o.col.setFriction(this.mul.friction);
      o.col.setDensity(o.mat.density * (overgrown ? FX.fungus.massMul : 1));
      const m = Math.max(0.01, o.body.mass());
      o.col.setContactForceEventThreshold((o.mat.strength * o.strengthMul * m * 0.6) / DT);
    }
    const t = tintKey(o.fx);
    if (force || t !== o.tintKey) {
      o.tintKey = t;
      o.fill = tintColor(o.mat.palette[o.palette]!, o.fx);
      o.stroke = tintColor(o.mat.outline, o.fx);
    }
  }

  private rebuildCollider(o: Obj, factor: number): void {
    const p = o.poly;
    const np = new Float32Array(p.length);
    for (let i = 0; i < p.length; i++) np[i] = p[i]! * factor;
    const cd = RAPIER.ColliderDesc.convexHull(np);
    if (!cd) return;
    cd.setDensity(o.mat.density).setFriction(o.col.friction()).setRestitution(o.mat.restitution)
      .setCollisionGroups(groups(G_OBJ, 0xffff)).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
    this.owner.delete(o.col.handle);
    this.world.removeCollider(o.col, true);
    o.col = this.world.createCollider(cd, o.body);
    this.owner.set(o.col.handle, o);
    o.poly = np;
    o.area = Math.abs(polyArea(Array.from(np)));
    o.radius *= factor;
    o.builtScale = o.fx.scale;
    o.spots = null;
  }

  syncObj(o: Obj): boolean {
    const b = o.body;
    o.sleeping = b.isSleeping();
    const t = b.translation(SCRATCH);
    const a = b.rotation();
    if (!finite(t.x) || !finite(t.y) || !finite(a)) return false;
    o.x = t.x;
    o.y = t.y;
    o.angle = a;
    return true;
  }

  /** Make room for n bodies (removes oldest small pieces immediately; last resort). */
  ensureRoom(n: number): boolean {
    const cap = this.quality.q.bodyCap;
    let guard = 0;
    while (this.dynamicCount + n > cap && guard++ < 50) {
      let best: Obj | null = null;
      for (const o of this.objs) {
        if (!o.alive || o.structure && o.tag !== 'piece') continue;
        if (!best || o.area < best.area * 0.5 || (o.area < best.area * 2 && o.born < best.born)) best = o;
      }
      if (!best) break;
      this.debrisFromObj(best, 4);
      this.removeObj(best);
    }
    this.compactObjs();
    return this.dynamicCount + n <= cap;
  }

  compactObjs(): void {
    let j = 0;
    for (let i = 0; i < this.objs.length; i++) {
      const o = this.objs[i]!;
      if (o.alive) this.objs[j++] = o;
    }
    this.objs.length = j;
  }

  // ---------------------------------------------------------------- fracture

  requestBreak(o: Obj, x: number, y: number, power: number): void {
    if (!o.alive || o.breakCd > 0 || this.settling) return;
    for (const b of this.breakQueue) if (b.o === o) {
      if (power > b.power) {
        b.power = power;
        b.x = x;
        b.y = y;
      }
      return;
    }
    this.breakQueue.push({ o, x, y, power });
  }

  private processBreaks(): void {
    if (this.breakQueue.length === 0) return;
    this.breakQueue.sort((a, b) => b.power - a.power);
    let n = 0;
    for (const b of this.breakQueue) {
      if (n >= MAX_BREAKS_PER_STEP) break;
      if (!b.o.alive) continue;
      this.breakObj(b.o, b.x, b.y, b.power);
      n++;
    }
    this.breakQueue.length = 0;
    this.lastStepBreaks = n;
  }

  breakObj(o: Obj, wx: number, wy: number, power: number, opts: { mat?: MaterialId; fungus?: number; resetAsh?: boolean } = {}): void {
    if (!o.alive || o.keep) return;
    this.spill(o);
    this.stats.brokenTags[o.tag] = (this.stats.brokenTags[o.tag] ?? 0) + 1;
    if (this.things.onBreak(o)) return; // it went off
    // charcoal that has started to turn to ash just crumbles to ash
    if (o.fx.charred && o.fx.ash > 0.3 && !opts.mat) {
      this.crumbleToAsh(o);
      return;
    }
    if (o.mat.id === 'tnt' && !o.fx.exploded) {
      o.fx.exploded = true;
      this.queueExplosion(o.x, o.y, 0.03, 1.35, 5, 0, 0);
      this.debrisFromObj(o, 6);
      this.removeObj(o);
      return;
    }
    this.stats.breaks++;
    this.chaos.add(1);
    this.crime(CRIME.breakObj, o.x);
    const mat = opts.mat ? MATERIALS[opts.mat] : o.mat;
    const brittle = o.fx.v[FROZEN]! >= FX.frozen.brittleAt || mat.id === 'ice';
    this.sound(brittle ? 'glass' : mat.sound, o.x, clamp(0.4 + power * 0.25, 0.3, 1));
    if ((o.tag === 'statue' && o.mat.id === 'ice') || (o.tag === 'cube' && o.area < 0.06)) {
      this.shatterIce(o);
      return;
    }
    const s = o.fx.scale / o.builtScale; // collider already built at builtScale
    const poly: Poly = [];
    for (let i = 0; i < o.poly.length; i++) poly.push(o.poly[i]! * s);
    const myArea = polyArea(poly);
    if (Math.abs(o.x - this.player.x) < 16) this.shake.add(clamp(myArea * 0.1 * power, 0.02, 0.14));
    if (myArea < MIN_PIECE_AREA * 2.2) {
      this.debrisFromObj(o, 6);
      if (mat.id === 'rotwood') this.humus(o.x, o.radius, o.fx.strain);
      this.removeObj(o);
      return;
    }
    // impact point to local space
    const c = Math.cos(o.angle), sn = Math.sin(o.angle);
    let lx = (wx - o.x) * c + (wy - o.y) * sn;
    let ly = -(wx - o.x) * sn + (wy - o.y) * c;
    const lim = o.radius * 0.8;
    lx = clamp(lx, -lim, lim);
    ly = clamp(ly, -lim, lim);
    const maxF = Math.min(mat.maxPieces + (brittle ? 1 : 0), this.quality.q.maxFragments);
    let count = this.rng.int(Math.min(mat.minPieces, maxF), maxF);
    if (power > 2.2 && count < maxF) count++;
    const pieces = fracture(poly, lx, ly, Math.max(2, count), this.rng);
    const lv = o.body.linvel(SCRATCH2);
    const vx = lv.x, vy = lv.y, w = o.body.angvel();
    const fxCopy = o.fx;
    if (opts.fungus !== undefined) {
      fxCopy.v[FUNGUS] = opts.fungus;
      fxCopy.sporeBurstDone = false;
    }
    if (opts.resetAsh) fxCopy.ash = 0;
    this.removeObj(o);
    for (const p of pieces) {
      const { poly: lp, cx, cy } = recenter(p);
      const pa = polyArea(lp);
      const px = o.x + cx * c - cy * sn, py = o.y + cx * sn + cy * c;
      const rvx = vx - w * (py - o.y), rvy = vy + w * (px - o.x);
      if (pa < MIN_PIECE_AREA || this.dynamicCount >= this.objectBudget()) {
        this.debrisPoly(mat, px, py, rvx, rvy, Math.sqrt(pa), fxCopy.charred);
        continue;
      }
      const child = this.createObj(mat.id, lp, px, py, o.angle, 'piece', { vx: rvx, vy: rvy, w, fx: fxCopy, breakCd: 0.2 });
      if (child && !opts.mat) {
        child.palette = o.palette;
        child.fill = o.fill;
        child.stroke = o.stroke;
        child.tintKey = o.tintKey;
        child.baseArea = Math.max(pa, o.baseArea * (pa / Math.max(1e-6, myArea)));
      }
      if (!child) this.debrisPoly(mat, px, py, rvx, rvy, Math.sqrt(pa), fxCopy.charred);
    }
    // dust / shards
    const dc = color(fxCopy.charred ? '#3b3330' : mat.debris);
    const nDust = Math.round(6 + power * 4);
    for (let i = 0; i < nDust; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(1, 5);
      this.particles.emit(P_SHARD, wx, wy, Math.cos(a) * sp + vx * 0.5, Math.sin(a) * sp + vy * 0.5 + 2, this.rng.range(0.6, 1.4), this.rng.range(0.05, 0.12), dc, -18, 0.3, a, this.rng.range(-10, 10));
    }
    if (brittle) this.iceBurst(wx, wy, 10);
  }

  private shatterIce(o: Obj): void {
    const x = o.x, y = o.y, r = o.radius;
    const lv = o.body.linvel(SCRATCH2);
    const vx = lv.x, vy = lv.y;
    this.removeObj(o);
    this.iceBurst(x, y, 24);
    this.sound('glass', x, 1);
    if (o.tag === 'statue' && o.statue) this.thawCorpse(o);
    if (o.tag === 'statue') {
      this.ground.add('ice', x - 0.6, x + 0.6, 0.2);
      const n = this.rng.int(4, 6);
      for (let i = 0; i < n; i++) {
        const s = this.rng.range(0.2, 0.28);
        const cx = x + this.rng.range(-r, r) * 0.5, cy = y + this.rng.range(-r, r) * 0.5;
        const fx = new EffectState();
        fx.v[FROZEN] = 1;
        this.createObj('ice', rectPoly(s, s), cx, cy, this.rng.range(0, 3), 'cube', {
          vx: vx + this.rng.range(-4, 4), vy: vy + this.rng.range(1, 6), w: this.rng.range(-8, 8), fx, breakCd: 1.2,
        });
      }
      this.chaos.add(4);
    }
  }

  iceBurst(x: number, y: number, n: number): void {
    const ci = color('#e8f8ff'), cw = color('#ffffff');
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(2, 7);
      this.particles.emit(P_ICE, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 3, this.rng.range(0.6, 1.3), this.rng.range(0.06, 0.14), i % 3 ? ci : cw, -16, 0.3, a, this.rng.range(-12, 12));
    }
  }

  /** Visual-only debris for a too-small piece. */
  debrisPoly(mat: Material, x: number, y: number, vx: number, vy: number, size: number, charred: boolean): void {
    const ci = color(charred ? '#3b3330' : mat.debris);
    const k = 2;
    for (let i = 0; i < k; i++) {
      this.particles.emit(P_SHARD, x + this.rng.range(-0.05, 0.05), y, vx + this.rng.range(-2, 2), vy + this.rng.range(0, 3), this.rng.range(1.2, 2.2), clamp(size * 0.7, 0.05, 0.16), ci, -18, 0.2, this.rng.range(0, 3), this.rng.range(-8, 8));
    }
  }

  debrisFromObj(o: Obj, n: number): void {
    const ci = color(o.fx.charred ? '#3b3330' : o.mat.debris);
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(0.5, 3);
      this.particles.emit(P_SHARD, o.x + Math.cos(a) * o.radius * 0.4, o.y + Math.sin(a) * o.radius * 0.4, Math.cos(a) * sp, Math.sin(a) * sp + 1.5, this.rng.range(0.7, 1.4), clamp(o.radius * 0.3, 0.05, 0.14), ci, -18, 0.3, a, this.rng.range(-8, 8));
    }
  }

  /**
   * Acid has eaten the object: it falls apart into a heap of its powder (ice: into water), with a
   * little slurry; metal also gives off hydrogen. Nothing just vanishes.
   */
  dissolveObj(o: Obj): void {
    const x = o.x, y = o.y, r = o.radius;
    this.bubblePuff(x, y, r);
    this.sound('sizzle', x, 0.5);
    this.chaos.add(2);
    const amount = 0.25 + o.baseArea * 0.8;
    if (o.mat.id === 'ice') this.ground.add('wet', x - r - 0.4, x + r + 0.4, amount);
    else {
      const c = color(o.mat.powder);
      const n = Math.min(26, 8 + Math.round(o.baseArea * 30));
      for (let i = 0; i < n; i++) {
        const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(0.3, 2);
        this.particles.emit(P_POWDER, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp, this.rng.range(0.6, 1.4), this.rng.range(0.03, 0.06), c, -10, 1);
      }
      if (y - r - this.terrain.groundAt(x) < 1.5) this.ground.addPowder(x - r - 0.2, x + r + 0.2, amount, c);
    }
    this.ground.add('acid', x - r - 0.3, x + r + 0.3, 0.1 + o.baseArea * 0.15);
    if (o.mat.conductive) this.gases.add('h2', x, y, 0.7, 7, 0, 0.6);
    this.removeObj(o);
  }

  /**
   * Corpses decompose (10 Hz): fresh -> pale -> rotten with flies, then they fall apart into bones
   * and humus that feeds the grass. Burnt ones crumble to ash sooner. Halves bleed from the cut
   * for a moment. Many corpses at once rot faster, so the body cap is never filled with them.
   */
  private corpseTick(dt: number): void {
    let n = 0;
    for (const o of this.objs) if (o.alive && o.statue && o.statue.kind === 'corpse') n++;
    if (n === 0) return;
    const rush = n > 8 ? 3 : n > 4 ? 1.6 : 1;
    const R = this.rng, P = this.particles;
    for (const o of this.objs) {
      const st = o.statue;
      if (!o.alive || !st || st.kind !== 'corpse') continue;
      const co = Math.cos(o.angle), si = Math.sin(o.angle);
      if ((st.bleed ?? 0) > 0) {
        st.bleed = st.bleed! - dt;
        const lx = st.cutX ?? 0, ly = st.cutY ?? 0;
        const bx = o.x + lx * co - ly * si, by = o.y + lx * si + ly * co;
        this.creatures.blood(bx, by, R.range(-0.5, 0.5), 0.3, 2, 1.5);
      }
      st.decay = (st.decay ?? 0) + (dt / (o.fx.charred ? 12 : 40)) * rush;
      if (st.decay > 0.45 && !o.fx.charred && R.chance(0.25)) {
        // flies
        P.emit(P_DOT, o.x + R.range(-0.4, 0.4), o.y + o.radius * 0.6, R.range(-1.5, 1.5), R.range(-0.5, 1.5), 0.8, 0.025, color('#1b1b22'), 0, 0.2);
      }
      // they never vanish: a dried-out corpse just stays where it fell
      if (st.decay > 1) st.decay = 1;
    }
  }

  /** An ice statue has melted: the body that was frozen inside stays, soaked. */
  private thawCorpse(o: Obj): void {
    const st = o.statue!;
    const fx = new EffectState();
    fx.v[WET] = 0.8;
    const statue: StatueData = { ...st, kind: 'corpse', decay: 0, bleed: 0 };
    const poly: number[] = Array.from(o.poly);
    this.createObj('flesh', poly, o.x, o.y, o.angle, 'statue', { fx, breakCd: 0.5, statue, structure: true });
  }

  /** A corpse is gone: bones on the ground, humus that greens the grass (or ash if it was burnt). */
  decompose(o: Obj): void {
    const x = o.x, r = o.radius;
    const near = o.y - r - this.terrain.groundAt(x) < 1.5;
    if (o.fx.charred) {
      const c1 = color('#3b3330'), c2 = color('#9a9590');
      for (let i = 0; i < 16; i++) this.particles.emit(P_ASH, x + this.rng.range(-r, r) * 0.5, o.y, this.rng.range(-1, 1), this.rng.range(0.2, 1.2), this.rng.range(1, 2), this.rng.range(0.04, 0.08), i % 2 ? c1 : c2, -5, 1.4);
      if (near) this.ground.add('ash', x - r, x + r, 0.25);
    } else if (near) {
      const bone = color('#efe6d6');
      for (let i = 0; i < 3; i++) this.ground.deposit(x + this.rng.range(-r, r) * 0.6, bone, L_CHIP);
      this.ground.add('lush', x - r - 0.3, x + r + 0.3, 0.35);
      this.ground.addPowder(x - r * 0.6, x + r * 0.6, 0.12, color('#5c4030'));
    }
    this.sound('crumble', x, 0.4);
    this.removeObj(o);
  }

  /** Measure the fire and acid around the wizard for the ambient roar / fizz (10 Hz). */
  private ambience(): void {
    const px = this.player.x, room = roomAt(px);
    let fire = 0, acid = 0;
    for (const o of this.objs) {
      if (!o.alive || Math.abs(o.x - px) > 14 || roomAt(o.x) !== room) continue;
      if (o.fx.v[FIRE]! >= FX.fire.burningAt) fire += o.fx.v[FIRE]! * 0.22;
      else if (o.fx.charred && o.fx.v[FIRE]! > 0.05) fire += 0.04;
      acid += o.fx.v[ACID]! * 0.35;
    }
    for (const c of this.creatures.list) {
      if (!c.alive || Math.abs(c.x - px) > 14) continue;
      if (c.fx.v[FIRE]! >= FX.fire.burningAt || c.state === 'burnRun') fire += 0.25;
      if (c.state === 'acidPop') acid += 0.6;
      acid += c.fx.v[ACID]! * 0.3;
    }
    if (this.player.burning) fire += 0.35;
    if (room < 0) {
      const gr = this.ground, i0 = gr.cell(px - 12), i1 = gr.cell(px + 12);
      for (let i = i0; i <= i1; i++) {
        fire += gr.ember[i]! * 0.02;
        acid += gr.acid[i]! * 0.012;
      }
      for (const it of this.backdrop.items) if (it.fire > 0.3 && Math.abs(it.x - px) < 20) fire += it.fire * (it.layer === 'far' ? 0.5 : 0.25);
    } else {
      const b = this.rooms.building(room);
      if (b && b.fire > 0.3) fire += b.fire * 0.8;
    }
    this.amb.fire = Math.min(1, fire);
    this.amb.acid = Math.min(1, acid);
  }

  /** What an object held falls out (it broke, burnt, dissolved... or got its jolt). */
  release(o: Obj): void {
    const it = o.holds;
    if (!it) return;
    o.holds = undefined;
    const y = Math.max(o.y, this.terrain.groundAt(o.x) + 0.5);
    this.pickups.add(it, o.x, y);
  }

  /** A jar / bottle with something in it breaks: its contents spill out as a cloud. */
  spill(o: Obj): void {
    if (o.payload === undefined || o.payload < 0) return;
    const p = o.payload;
    o.payload = -1;
    const def = potionFor(p);
    this.spawnZone(def.eff, o.x, Math.max(o.y, this.terrain.groundAt(o.x) + 0.3), p);
    this.groundSplash(def, o.x - 0.8, o.x + 0.8);
  }

  /** Charred wood cracks into charcoal chunks (still glowing), which smoulder on to ash. */
  crackToCharcoal(o: Obj): void {
    const x = o.x, y = o.y;
    o.fx.v[FIRE] = Math.max(o.fx.v[FIRE]!, 0.2);
    for (let i = 0; i < 8; i++) this.particles.emit(P_SPARK, x + this.rng.range(-o.radius, o.radius) * 0.5, y, this.rng.range(-2, 2), this.rng.range(1, 4), 0.5, 0.04, color('#ff9a3c'), -4, 1);
    this.sound('crumble', x, 0.5);
    this.breakObj(o, x, y + o.radius * 0.2, 1.4, { mat: 'charcoal', resetAsh: true });
  }

  /**
   * Amadouvier is tinder: when fire reaches it, it goes up in a burst of flame. A loose bracket is
   * used up (ash + embers on the ground); a thing it grew on loses its fungus and catches fire.
   */
  tinderBlast(h: Hashed): void {
    const x = h.x, y = h.y;
    const bracket = h.kind === 'obj' && h.mat.id === 'amadou';
    const power = bracket ? 0.65 : 0.45 + 0.35 * h.fx.v[FUNGUS]!;
    this.queueExplosion(x, y, 0.02, power, bracket ? 3.2 : 3.6, 0, 0);
    this.popups.add('FWOOMP!', x, y + 1, '#ffb347', 1, 1, 'tinder');
    this.stats.tinderBlasts++;
    const gy = this.terrain.groundAt(x);
    if (bracket) {
      const c1 = color('#3b3330'), c2 = color('#ff8c2a');
      for (let i = 0; i < 14; i++) {
        const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(1, 4);
        this.particles.emit(P_ASH, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 1, this.rng.range(1, 2), this.rng.range(0.04, 0.08), i % 3 ? c1 : c2, -5, 1.2);
      }
      if (y - gy < 2) {
        this.ground.add('ash', x - 0.4, x + 0.4, 0.15);
        this.ground.add('ember', x - 0.6, x + 0.6, 0.5);
      }
      if (h.kind === 'obj') this.removeObj(h);
      return;
    }
    h.fx.v[FUNGUS] = 0;
    h.fx.v[FIRE] = Math.max(h.fx.v[FIRE]!, 0.7);
    if (y - gy < 2) this.ground.add('ember', x - 0.8, x + 0.8, 0.4);
  }

  /** Charred wood and hay end up as ash on the ground (some floats off as flakes, then settles too). */
  crumbleToAsh(o: Obj): void {
    const R = this.rng;
    const area = o.area * o.fx.scale * o.fx.scale;
    const n = Math.min(24, 6 + Math.round(area * 25));
    const c1 = color('#9a9590'), c2 = color('#6d6864');
    for (let i = 0; i < n; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(0.3, 2);
      this.particles.emit(P_ASH, o.x + Math.cos(a) * o.radius * 0.5, o.y + Math.sin(a) * o.radius * 0.5, Math.cos(a) * sp, Math.sin(a) * sp + 0.6, R.range(1.2, 2.6), R.range(0.04, 0.09), i % 2 ? c1 : c2, -5, 1.4);
    }
    const gy = this.terrain.groundAt(o.x);
    if (o.y - o.radius - gy < 1.5) {
      this.ground.add('ash', o.x - o.radius, o.x + o.radius, 0.15 + area * 0.5);
      if (o.fx.v[FIRE]! > 0.1) this.ground.add('ember', o.x - o.radius * 0.6, o.x + o.radius * 0.6, 0.4);
    }
    this.sound('crumble', o.x, 0.5);
    this.chaos.add(1);
    this.removeObj(o);
  }

  /** Rotten wood that falls apart becomes humus: fertile, mycelium-rich ground. */
  humus(x: number, r: number, strain: number): void {
    this.ground.add('lush', x - r - 0.3, x + r + 0.3, 0.12);
    this.ground.addMyc(x - r, x + r, strain, 0.15);
  }

  /** What a settling particle turns into on the ground. */
  private particleLanded(t: number, x: number, col: number, size: number): void {
    const gr = this.ground;
    if (t === P_ASH) gr.add('ash', x - 0.1, x + 0.1, 0.012);
    else if (t === P_POWDER) gr.addPowder(x - 0.1, x + 0.1, 0.012, col);
    else if (t === P_BLOOD) gr.add('blood', x - 0.1, x + 0.1, 0.02);
    else if (t === P_INK) gr.add('ink', x - 0.12, x + 0.12, 0.03);
    else if (t === P_DROP) {
      if (col === WATER_DROP || COLORS[col] === '#8fc6ff') gr.add('wet', x - 0.1, x + 0.1, 0.012);
    } else if (t === P_ICE) gr.add('ice', x - 0.1, x + 0.1, 0.006);
    else if (t === P_SHARD) {
      if (size > 0.06 || this.rng.chance(0.35)) gr.deposit(x, col, size > 0.09 ? L_CHIP : L_SHARD);
    } else if (t === P_CASING) gr.deposit(x, col, L_CASING);
    else if (t === P_WOOL) gr.deposit(x, col, L_WOOL);
    else if (t === P_FEATHER) gr.deposit(x, col, L_FEATHER);
    else if (t === P_CONFETTI) {
      if (this.rng.chance(0.3)) gr.deposit(x, col, L_CONFETTI);
    }
  }

  // ---------------------------------------------------------------- explosions

  queueExplosion(x: number, y: number, delay: number, power: number, radius: number, depth: number, chain: number): void {
    this.pendingExplosions.push({ x, y, t: delay, power, radius, depth, chain });
  }

  /** false while a no-fire blast (grenade) is being applied */
  blastFire = true;
  private h2Acc = new WeakMap<Obj, number>();

  /** A little grenade: smaller, and it starts no fire (no flames, no embers). */
  grenadeBlast(x: number, y: number): void {
    this.blastFire = false;
    try {
      this.explode(x, y, 0.8, 3.2);
    } finally {
      this.blastFire = true;
    }
  }

  explode(x: number, y: number, power: number, radius: number, depth = 0, chain = 0): void {
    this.stats.explosions++;
    this.chaos.add(5);
    if (this.blame !== 'police') this.crime(CRIME.explosion * Math.min(1.5, power), x);
    this.gases.heatAt(x, y, radius * 0.6);
    const P = 17 * power; // push impulse (N s)
    const DMG = 38 * power; // equivalent breaking delta-v at the centre
    if (depth === 0) chain = ++this.combos.chainId;
    if (depth >= 2 && this.combos.chainShown !== chain) {
      this.combos.chainShown = chain;
      this.popups.add('CHAIN REACTION!', x, y + 2, '#ffd166', 1.4, 1.6, 'chain');
      this.chaos.add(15);
    }
    for (const o of this.objs) {
      if (!o.alive) continue;
      const dx = o.x - x, dy = o.y - y;
      const dist = Math.hypot(dx, dy);
      const d = Math.max(0, dist - o.radius * 0.6);
      if (d >= radius) continue;
      const f = 1 - d / radius;
      const nx = dist > 1e-3 ? dx / dist : 0, ny = dist > 1e-3 ? dy / dist : 1;
      const m = Math.max(0.02, o.body.mass());
      const dv = Math.min(MAX_DV, (P * f * f) / m);
      o.body.applyImpulse({ x: nx * dv * m, y: (ny * 0.8 + 0.35) * dv * m }, true);
      o.body.applyTorqueImpulse(this.rng.range(-1, 1) * dv * m * 0.05, true);
      if (this.blastFire) addEffect(o.fx, o.mat, FIRE, 0.45 * f);
      if (o.mat.id === 'tnt' && f > 0.25 && !o.fx.exploded) {
        o.fx.exploded = true;
        this.queueExplosion(o.x, o.y, 0.08 + this.rng.range(0, 0.12), 1.35, 5, depth + 1, chain);
        this.debrisFromObj(o, 6);
        this.removeObj(o);
        continue;
      }
      const dmg = DMG * f;
      if (dmg > o.mat.strength * o.strengthMul) this.requestBreak(o, x + dx * 0.4, y + dy * 0.4, dmg / (o.mat.strength * o.strengthMul));
    }
    for (const p of this.projs) {
      if (!p.alive) continue;
      const dx = p.x - x, dy = p.y - y, dist = Math.hypot(dx, dy);
      if (dist >= radius || dist < 1e-3) continue;
      const f = 1 - dist / radius;
      const m = p.body.mass();
      p.body.applyImpulse({ x: (dx / dist) * 12 * f * m, y: ((dy / dist) * 12 * f + 3) * m }, true);
    }
    if (this.blame === 'police') {
      // what a police rocket breaks or kills is on them
      this.policeBlastT = this.time;
      for (const c of this.creatures.list) if (c.alive && Math.hypot(c.x - x, c.y - y) < radius + 1) c.policeHitT = 4;
    }
    this.creatures.onExplosion(x, y, radius, power);
    this.player.onExplosion(x, y, radius, power);
    this.backdrop.blast(x, y, radius, power);
    // the ground keeps the trace: crater, scorch, embers; ash and litter are blown outwards
    const g = this.terrain.groundAt(x);
    if (y - g < radius * 0.5) {
      const k = 1 - Math.max(0, y - g) / (radius * 0.5);
      this.ground.blast(x, radius, power * k, this.blastFire);
      this.ground.kickLitter(x - radius * 0.4, x + radius * 0.4, (lx, col, kind) => {
        const R = this.rng, side = lx < x ? -1 : 1;
        const t = kind === L_WOOL ? P_WOOL : kind === L_FEATHER ? P_FEATHER : kind === L_CASING ? P_CASING : kind === L_CONFETTI ? P_CONFETTI : P_SHARD;
        this.particles.emit(t, lx, this.terrain.groundAt(lx) + 0.1, side * R.range(2, 7), R.range(3, 9), R.range(1, 2), 0.07, col, -16, 0.3, R.range(0, 3), R.range(-10, 10));
      });
    }
    const camDist = Math.abs(x - this.player.x);
    this.shake.add(clamp(0.55 * power * (1 - camDist / 30), 0.1, 0.9));
    if (camDist < 18 && power >= 1 && !this.quality.struggling) this.hitStop = Math.max(this.hitStop, 0.04);
    this.flash = Math.max(this.flash, clamp(0.7 - camDist / 40, 0.15, 0.7));
    this.sound('explosion', x, clamp(0.6 + power * 0.3, 0.5, 1));
    this.explosionParticles(x, y, radius, power);
  }

  private explosionParticles(x: number, y: number, radius: number, power: number): void {
    const R = this.rng;
    const cFire = [color('#fff3b0'), color('#ffd166'), color('#ff8c2a'), color('#f2542d')];
    const cSmoke = [color('#5b5552'), color('#77706c'), color('#8f8884')];
    const n = Math.round(26 * power);
    for (let i = 0; i < n; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(2, 10) * power;
      this.particles.emit(P_FLAME, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 2, R.range(0.25, 0.6), R.range(0.25, 0.6), R.pick(cFire), 2, 3.5);
    }
    for (let i = 0; i < 14 * power; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(0.5, 3);
      this.particles.emit(P_SMOKE, x + Math.cos(a) * 0.5, y + Math.sin(a) * 0.5, Math.cos(a) * sp, Math.sin(a) * sp + 1.5, R.range(0.9, 1.8), R.range(0.4, 0.9) * power, R.pick(cSmoke), 1.2, 1.2);
    }
    for (let i = 0; i < 16 * power; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(6, 16);
      this.particles.emit(P_SPARK, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 3, R.range(0.2, 0.5), 0.05, cFire[1]!, -12, 1);
    }
    this.particles.emit(P_RING, x, y, 0, 0, 0.35, radius, color('#fff7d6'), 0, 0);
  }

  // ---------------------------------------------------------------- tools

  setTool(t: ToolId): void {
    if (!this.inv.toolAvailable(t)) return;
    if (this.grab) this.grabEnd(0, 0);
    this.aimActive = false;
    this.weapons.triggerUp();
    this.tool = t;
  }

  // weapons (tool 'weapon')
  /**
   * While running, attacks go the way you run: a tap behind the wizard is mirrored in front of him
   * (same height and distance), so walking left and tapping anywhere hits / shoots / slashes left.
   */
  runAim(wx: number): number {
    const mx = this.input.moveX, px = this.player.x;
    if (Math.abs(mx) > 0.3 && (wx - px) * mx < 0) return 2 * px - wx;
    return wx;
  }
  triggerDown(wx: number, wy: number): void {
    if (this.player.toolLock > 0) return;
    this.weapons.triggerDown(this.runAim(wx), wy);
  }
  triggerMove(wx: number, wy: number): void {
    this.weapons.triggerMove(this.runAim(wx), wy);
  }
  triggerUp(): void {
    this.weapons.triggerUp();
  }

  /** Sword slash towards (dx, dy): slices objects in front, knocks creatures back, bats projectiles. */
  slash(dx: number, dy: number): void {
    const p = this.player;
    const sx = p.x + p.facing * 0.1, sy = p.y + 0.45;
    this.slashAnim.t = 0;
    this.slashAnim.dx = dx;
    this.slashAnim.dy = dy;
    p.facing = dx >= 0 ? 1 : -1;
    this.sound('slash', sx, 0.8);
    const R = 1.9;
    const bladeAng = Math.atan2(dy, dx);
    let cuts = 0, hits = 0;
    const list = this.objs.slice();
    for (const o of list) {
      if (!o.alive || o.heldBy) continue;
      const ox = o.x - sx, oy = o.y - sy, d = Math.hypot(ox, oy);
      if (d - o.radius > R) continue;
      if (d > 0.2 && (ox * dx + oy * dy) / d < 0.15) continue; // behind the swing
      const s = o.mat.strength * o.strengthMul;
      if (o.mat.id === 'tnt') {
        this.breakObj(o, o.x, o.y, 3);
        continue;
      }
      if (o.tag === 'statue' && o.mat.id === 'ice') {
        this.shatterIce(o);
        continue;
      }
      if (o.fx.charred && o.fx.ash > 0.2) {
        this.crumbleToAsh(o);
        continue;
      }
      if (s > 18 || cuts >= 4 || o.area < MIN_PIECE_AREA * 3) {
        // metal (and too-small bits): clang and a push
        const m = Math.max(0.03, o.body.mass());
        o.body.applyImpulse({ x: dx * 4 * m, y: (dy * 4 + 1) * m }, true);
        if (s > 18) {
          this.sound('clang', o.x, 0.7);
          for (let i = 0; i < 5; i++) this.particles.emit(P_SPARK, o.x - ox * 0.3, o.y - oy * 0.3, this.rng.range(-4, 4), this.rng.range(0, 5), 0.25, 0.04, color('#fff2a8'), -10, 1);
        }
        hits++;
        continue;
      }
      // cut perpendicular to the radial direction: the blade passes across the object
      const ang = Math.atan2(oy, ox) + Math.PI / 2 + this.rng.range(-0.25, 0.25);
      if (this.weapons.slice(o, o.x, o.y, ang, dx * 1.5, dy * 1.5 + 0.5)) {
        cuts++;
        this.sound(o.mat.sound === 'soft' ? 'soft' : o.mat.sound, o.x, 0.6);
        this.crime(CRIME.breakObj, o.x);
      }
    }
    for (const pr of this.projs) {
      if (!pr.alive || Math.hypot(pr.x - sx, pr.y - sy) > R + 0.3) continue;
      if (pr.type === 'potion') pr.hit = true;
      else pr.body.setLinvel({ x: dx * 20, y: dy * 20 + 2 }, true);
      hits++;
    }
    hits += this.creatures.swordHit(sx, sy, R, dx, dy);
    if (cuts > 0) {
      this.shake.add(0.15 + cuts * 0.05);
      if (cuts >= 3) this.popups.add('SLICED!', sx + dx * 1.5, sy + 1.3, '#ffffff', 1, 0.9);
    }
    if (cuts + hits > 0 && !this.quality.struggling) this.hitStop = Math.max(this.hitStop, 0.025);
    void bladeAng;
  }

  launchRocket(x: number, y: number, vx: number, vy: number): Projectile | null {
    return this.makeProjectile('rocket', x, y, vx, vy, 0);
  }
  /** A police rocket (4+ stars): it can hit the wizard. */
  policeRocket(x: number, y: number, vx: number, vy: number): Projectile | null {
    const p = this.makeProjectile('rocket', x, y, vx, vy, 0);
    if (p) p.police = true;
    return p;
  }

  /** Start an electric flood fill from this object (taser hit). */
  elecSource(o: Obj): void {
    this.floodQ.push(o);
    this.floodV.push(o.fx.v[ELEC]!);
  }

  /** Hand position the player throws from. */
  hand(out: V2): V2 {
    out.x = this.player.x + this.player.facing * 0.35;
    out.y = this.player.y + 0.45;
    return out;
  }

  aimStart(): void {
    if (toolDef(this.tool).mode !== 'throw' || this.player.toolLock > 0) return;
    this.aimActive = true;
    this.aimX = 0;
    this.aimY = 0;
  }
  /** drag vector in world metres */
  aimMove(dx: number, dy: number): void {
    if (!this.aimActive) return;
    this.aimX = dx;
    this.aimY = dy;
    if (Math.abs(dx) > 0.2) this.player.facing = dx > 0 ? 1 : -1;
  }
  aimCancel(): void {
    this.aimActive = false;
  }
  aimRelease(): boolean {
    if (!this.aimActive) return false;
    this.aimActive = false;
    if (Math.hypot(this.aimX, this.aimY) < 0.35 || this.cooldown > 0) return false;
    const v = throwVelocity(this.aimX, this.aimY, SCRATCH2);
    const h = this.hand(SCRATCH);
    if ((this.tool === 'bomb' || this.tool === 'grenade') && !this.inv.useThrown(this.tool)) {
      this.popups.add('No ' + this.tool + 's left!', this.player.x, this.player.y + 1.8, '#ff9a8a', 0.8, 1.4, 'empty');
      this.supplies.shopHint(this.tool + 's');
      return false;
    }
    if (this.tool === 'bomb') this.throwBomb(h.x, h.y, v.x, v.y);
    else if (this.tool === 'grenade') this.throwGrenade(h.x, h.y, v.x, v.y);
    else if (this.tool === 'nuke') this.throwNuke(h.x, h.y, v.x, v.y);
    else if (this.tool === 'potion' || this.tool === 'spore') {
      if (!this.inv.usePotion(this.potion)) {
        this.potionEmpty(this.potion);
        return false;
      }
      this.throwPotion(this.potion, h.x, h.y, v.x, v.y);
    }
    else return false;
    return true;
  }

  private makeProjectile(type: 'bomb' | 'potion' | 'rocket' | 'grenade' | 'nuke', x: number, y: number, vx: number, vy: number, potion: number): Projectile | null {
    if (!this.ensureRoom(1)) return null;
    const lob = type === 'bomb' || type === 'grenade' || type === 'nuke';
    const r = type === 'bomb' ? 0.2 : type === 'rocket' ? 0.12 : type === 'grenade' ? 0.13 : type === 'nuke' ? 0.18 : 0.15;
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).setLinvel(vx, vy).setCcdEnabled(true)
      .setAngvel(type === 'bomb' ? -vx * 0.8 : type === 'rocket' ? 0 : -vx * 1.5).setLinearDamping(0).setAngularDamping(0.2)
      .setRotation(type === 'rocket' ? Math.atan2(vy, vx) : 0).setGravityScale(type === 'rocket' ? 0.12 : 1);
    if (type === 'rocket') bd.lockRotations();
    const body = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.ball(r).setDensity(lob ? 4 : 2)
      .setRestitution(lob ? 0.45 : 0.1).setFriction(0.6)
      .setCollisionGroups(groups(G_PROJ, G_GROUND | G_OBJ | G_CREATURE | G_PROJ));
    if (!lob) cd.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const col = this.world.createCollider(cd, body);
    const p: Projectile = { kind: 'proj', type, potion, body, col, fuse: type === 'rocket' ? 4 : type === 'grenade' ? GRENADE_FUSE : type === 'nuke' ? NUKE_FUSE : BOMB_FUSE, age: 0, alive: true, hit: false, x, y, angle: type === 'rocket' ? Math.atan2(vy, vx) : 0, hashStamp: 0, heldBy: 0, pvx: vx, pvy: vy };
    this.owner.set(col.handle, p);
    this.projs.push(p);
    this.dynamicCount++;
    if (this.dynamicCount > this.stats.maxBodies) this.stats.maxBodies = this.dynamicCount;
    return p;
  }

  throwBomb(x: number, y: number, vx: number, vy: number): Projectile | null {
    const p = this.makeProjectile('bomb', x, y, vx, vy, FIRE);
    if (p) {
      this.cooldown = TOOLS[0]!.cooldown;
      this.sound('throw', x, 0.6);
      this.player.throwAnim = 0.25;
    }
    return p;
  }

  private emptyT = -9;
  /** An empty potion / not enough mushroom power: say where to get more. */
  potionEmpty(i: number): void {
    if (this.time - this.emptyT < 2.5) return;
    this.emptyT = this.time;
    const p = POTIONS[i], pl = this.player;
    if (!p) return;
    if (p.fungal) {
      this.popups.add('Not enough mushroom power!', pl.x, pl.y + 1.8, '#c9f27b', 0.8, 1.6, 'empty');
      this.dialog.say('🍄 Mushroom power', 'Spores need mushroom power. It comes back on mycelium and lush grass, in the woods, and when you eat a mushroom (walk into it).');
    } else {
      const at = this.inv.foundAt[i] ?? null;
      this.popups.add(p.name + ' potion: empty!', pl.x, pl.y + 1.8, '#ff9a8a', 0.8, 1.6, 'empty');
      this.dialog.say('🧪 Empty', 'Refill the ' + p.name.toLowerCase() + ' potion where you found it' + (at !== null ? ' (' + sectionAt(at).name + ', around ' + Math.round(at) + ' m)' : '') + ': ' + POTION_CHARGES + ' throws.');
    }
  }

  throwNuke(x: number, y: number, vx: number, vy: number): Projectile | null {
    if (this.nukeCd > 0) {
      this.popups.add('Recharging... ' + Math.ceil(this.nukeCd) + ' s', this.player.x, this.player.y + 1.8, '#c8f7c5', 0.7, 1, 'nuke-cd');
      return null;
    }
    const p = this.makeProjectile('nuke', x, y, vx, vy, 0);
    if (p) {
      this.nukeCd = NUKE_RECHARGE;
      this.cooldown = toolDef('nuke').cooldown;
      this.sound('throw', x, 0.6);
      this.player.throwAnim = 0.25;
      this.popups.add('RUN!', this.player.x, this.player.y + 1.8, '#c8f7c5', 1, 1.2, 'nuke-run');
    }
    return p;
  }

  /**
   * The tiny nuclear bomb: a huge blast, and everything within NUKE_R (about the screen) catches
   * fire: things, people, trees and buildings, the ground. A mushroom cloud rises.
   */
  nukeBlast(x: number, y: number): void {
    this.nukes++;
    this.explode(x, y, 2.2, 7.5);
    this.crime(CRIME.nuke, x);
    for (const o of this.objs) if (o.alive && Math.abs(o.x - x) < NUKE_R && sameRegion(o.x, x)) addEffect(o.fx, o.mat, FIRE, 0.9);
    for (const c of this.creatures.list) if (c.alive && !c.dead && Math.abs(c.x - x) < NUKE_R && sameRegion(c.x, x)) c.fx.v[FIRE] = Math.max(c.fx.v[FIRE]!, 0.9);
    if (roomAt(x) < 0) {
      for (const it of this.backdrop.items) if (Math.abs(it.x - x) < NUKE_R) it.fire = Math.max(it.fire, 1);
      this.ground.add('ember', x - NUKE_R, x + NUKE_R, 0.7);
      this.ground.add('scorch', x - NUKE_R * 0.6, x + NUKE_R * 0.6, 0.6);
    }
    this.flash = 1;
    this.shake.add(1);
    this.sound('foom', x, 1);
    this.popups.add('☢ NUKED ☢', x, y + 4, '#c8f7c5', 1.8, 2.2, 'nuke');
    // the mushroom cloud: a stem of smoke and fire, then a cap
    const R = this.rng, P = this.particles;
    const cFire = [color('#fff3b0'), color('#ffd166'), color('#ff8c2a')], cSmoke = [color('#6b625c'), color('#8f8884'), color('#a39b94')];
    for (let i = 0; i < 70; i++) {
      const h = R.range(0, 1);
      P.emit(i % 3 ? P_SMOKE : P_FLAME, x + R.range(-0.8, 0.8), y + h * 2, R.range(-0.5, 0.5), R.range(4, 9), R.range(1.2, 2.4), R.range(0.5, 1.1), i % 3 ? R.pick(cSmoke) : R.pick(cFire), -0.2, 0.6);
    }
    for (let i = 0; i < 60; i++) {
      const a = R.range(0, Math.PI * 2);
      P.emit(P_SMOKE, x + Math.cos(a) * 1.5, y + 9 + Math.sin(a) * 1.2, Math.cos(a) * R.range(1.5, 4), Math.sin(a) * 1.2 + 2.5, R.range(1.8, 3), R.range(0.9, 1.6), R.pick(cSmoke), -0.1, 0.4);
    }
    P.emit(P_RING, x, y, 0, 0, 0.6, NUKE_R, color('#fff7d6'), 0, 0);
  }

  throwGrenade(x: number, y: number, vx: number, vy: number): Projectile | null {
    const p = this.makeProjectile('grenade', x, y, vx, vy, 0);
    if (p) {
      this.cooldown = toolDef('grenade').cooldown;
      this.sound('throw', x, 0.6);
      this.player.throwAnim = 0.25;
    }
    return p;
  }

  throwPotion(potion: number, x: number, y: number, vx: number, vy: number): Projectile | null {
    const p = this.makeProjectile('potion', x, y, vx, vy, potion);
    if (p) {
      this.cooldown = TOOLS[1]!.cooldown;
      this.sound('throw', x, 0.5);
      this.player.throwAnim = 0.25;
    }
    return p;
  }

  removeProj(p: Projectile): void {
    if (!p.alive) return;
    p.alive = false;
    if (this.grab && this.grab.ent === p) this.grab = null;
    this.owner.delete(p.col.handle);
    this.world.removeRigidBody(p.body);
    this.dynamicCount--;
  }

  shatterPotion(p: Projectile): void {
    const x = p.x, y = p.y;
    this.removeProj(p);
    const def = potionFor(p.potion);
    this.spawnZone(def.eff, x, Math.max(y, this.terrain.groundAt(x) + 0.3), p.potion);
    const c1 = color(def.color), c2 = color(def.light), cg = color('#e8f6fb');
    for (let i = 0; i < 26; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(1, 6);
      this.particles.emit(P_DROP, x, y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 1, this.rng.range(0.4, 0.9), this.rng.range(0.06, 0.13), i % 2 ? c1 : c2, -14, 0.5);
    }
    for (let i = 0; i < 6; i++) this.particles.emit(P_SHARD, x, y, this.rng.range(-3, 3), this.rng.range(1, 5), 0.8, 0.06, cg, -18, 0.3, i, this.rng.range(-15, 15));
    this.sound('glass', x, 0.5);
    this.sound(def.eff === ELEC ? 'zap' : def.eff === FIRE ? 'sizzle' : def.eff === FROZEN ? 'freeze' : def.fungal ? 'spore' : 'splash', x, 0.8);
    const g = this.terrain.groundAt(x);
    if (y - g < 2.2) this.groundSplash(def, x - 1.6, x + 1.6);
    this.chaos.add(2);
  }

  /** What a potion splash leaves on the ground. */
  groundSplash(def: PotionDef, x0: number, x1: number): void {
    const gr = this.ground;
    switch (def.ground) {
      case 'scorch':
        gr.add('scorch', x0, x1, def.eff === ELEC ? 0.25 : 0.4);
        gr.add('ember', x0 + 0.4, x1 - 0.4, def.eff === ELEC ? 0.2 : 0.7);
        break;
      case 'wet':
        gr.add('wet', x0, x1, 0.8);
        gr.add('ember', x0, x1, -1);
        break;
      case 'acid':
        gr.add('acid', x0, x1, 0.7);
        break;
      case 'frost':
        // frost freezes the water that is already there into an ice sheet, and frosts the grass
        for (let i = gr.cell(x0); i <= gr.cell(x1); i++) {
          const w = gr.wet[i]!;
          gr.ice[i] = Math.min(1, gr.ice[i]! + 0.25 + w);
          gr.wet[i] = 0;
          gr.ember[i] = 0;
        }
        break;
      case 'myc':
        gr.addMyc(x0, x1, def.strain, 0.3);
        break;
    }
  }

  spawnZone(eff: EffectId, x: number, y: number, potion: number = eff): void {
    if (this.zones.length >= 14) this.zones.shift();
    const def = potionFor(potion);
    const life = ZONE_LIFE * (def.zoneLife ?? 1);
    this.zones.push({ x, y, r: ZONE_RADIUS, eff, strain: def.strain, potion, life, max: life, pulseT: 0, seed: this.rng.int(0, 1e6) });
  }

  /** Sledgehammer: tap towards (wx, wy). */
  hammer(wx: number, wy: number): boolean {
    if (this.cooldown > 0 || this.swing.active || this.player.toolLock > 0) return false;
    wx = this.runAim(wx);
    const px = this.player.x, py = this.player.y + 0.2;
    let dx = wx - px, dy = wy - py;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    this.swing.active = true;
    this.swing.t = 0;
    this.swing.dx = dx;
    this.swing.dy = dy;
    this.swing.hit = false;
    this.player.facing = dx >= 0 ? 1 : -1;
    this.cooldown = TOOLS[2]!.cooldown;
    this.sound('whoosh', px, 0.6);
    return true;
  }

  private hammerHit(): void {
    const px = this.player.x, py = this.player.y + 0.2;
    const dx = this.swing.dx, dy = this.swing.dy;
    const hx = px + dx * 1.25, hy = py + dy * 1.25;
    const R = 1.55;
    let hits = 0;
    const pushX = dx * 0.85, pushY = dy * 0.85 + 0.4;
    const pl = Math.hypot(pushX, pushY);
    const ux = pushX / pl, uy = pushY / pl;
    for (const o of this.objs) {
      if (!o.alive) continue;
      const d = Math.hypot(o.x - hx, o.y - hy) - o.radius * 0.7;
      if (d > R) continue;
      const m = Math.max(0.02, o.body.mass());
      const dv = Math.min(MAX_DV, 13 / Math.pow(m, 0.25));
      o.body.applyImpulse({ x: ux * dv * m, y: uy * dv * m }, true);
      o.body.applyTorqueImpulse(-dx * dv * m * 0.08, true);
      const dmg = 17;
      if (dmg > o.mat.strength * o.strengthMul) this.requestBreak(o, hx * 0.5 + o.x * 0.5, hy * 0.5 + o.y * 0.5, dmg / (o.mat.strength * o.strengthMul));
      else this.sound(o.mat.sound, o.x, 0.5);
      hits++;
      if (hits <= 4) this.dust(o.x - dx * o.radius * 0.6, o.y - dy * o.radius * 0.6, o.mat);
    }
    for (const p of this.projs) {
      if (!p.alive) continue;
      if (Math.hypot(p.x - hx, p.y - hy) > R + 0.2) continue;
      const m = p.body.mass();
      p.body.setLinvel({ x: ux * 18, y: uy * 18 }, true);
      void m;
      hits++;
    }
    hits += this.creatures.hammerHit(hx, hy, R, ux, uy);
    if (hits > 0) {
      this.shake.add(clamp(0.3 + hits * 0.05, 0.3, 0.6));
      if (!this.quality.struggling) this.hitStop = Math.max(this.hitStop, 0.04);
      this.sound('hammer', hx, 1);
      this.player.recoil(-dx * 1.5);
      if (hits >= 4) this.popups.add('SMASH!', hx, hy + 1.2, '#ffffff', 1, 0.9);
    } else {
      this.shake.add(0.08);
    }
  }

  private dust(x: number, y: number, mat: Material): void {
    const c = color(mat.debris), s = color('#d9d2c5');
    for (let i = 0; i < 6; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      this.particles.emit(P_DOT, x, y, Math.cos(a) * 3, Math.sin(a) * 3 + 1, this.rng.range(0.3, 0.6), 0.07, i % 2 ? c : s, -10, 1);
    }
    this.particles.emit(P_RING, x, y, 0, 0, 0.2, 0.8, color('#ffffff'), 0, 0);
  }

  /** Telekinesis: grab the nearest dynamic thing under the finger. */
  grabStart(wx: number, wy: number): boolean {
    if (this.grab) this.grabEnd(0, 0);
    if (this.player.toolLock > 0) return false;
    let best: { body: RAPIER.RigidBody; ent: Obj | Creature | Projectile; d: number } | null = null;
    for (const o of this.objs) {
      if (!o.alive) continue;
      const d = Math.hypot(o.x - wx, o.y - wy) - o.radius;
      if (d < 0.5 && (!best || d < best.d)) best = { body: o.body, ent: o, d };
    }
    const c = this.creatures.pick(wx, wy, 0.7);
    if (c && (!best || c.d < best.d)) best = { body: c.c.torso.body, ent: c.c, d: c.d };
    for (const p of this.projs) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - wx, p.y - wy) - 0.2;
      if (d < 0.5 && (!best || d < best.d)) best = { body: p.body, ent: p, d };
    }
    if (!best) return false;
    const id = this.grabSerial++;
    this.grab = { body: best.body, ent: best.ent, tx: wx, ty: wy, id };
    best.ent.heldBy = id;
    if (best.ent.kind === 'creature') this.creatures.onGrab(best.ent);
    best.body.wakeUp();
    this.sound('grab', wx, 0.5);
    return true;
  }
  grabMove(wx: number, wy: number): void {
    if (!this.grab) return;
    this.grab.tx = clamp(wx, regionX0(this.player.x) + 0.5, regionX1(this.player.x) - 0.5);
    this.grab.ty = Math.max(wy, this.terrain.groundAt(wx) + 0.2);
  }
  grabEnd(vx: number, vy: number): void {
    const g = this.grab;
    if (!g) return;
    this.grab = null;
    g.ent.heldBy = 0;
    if (!this.isGrabAlive(g.ent)) return;
    const s = Math.hypot(vx, vy);
    const k = s > FLING_MAX ? FLING_MAX / s : 1;
    if (g.ent.kind === 'creature') this.creatures.onRelease(g.ent, vx * k, vy * k);
    else g.body.setLinvel({ x: vx * k, y: vy * k }, true);
    if (s > 6) this.sound('fling', g.tx, 0.6);
  }
  private isGrabAlive(e: Obj | Creature | Projectile): boolean {
    return e.kind === 'creature' ? e.alive && e.state !== 'acidPop' : e.alive;
  }
  private stepGrab(): void {
    const g = this.grab;
    if (!g) return;
    if (!this.isGrabAlive(g.ent)) {
      this.grab = null;
      return;
    }
    const b = g.body;
    const t = b.translation(SCRATCH);
    const v = b.linvel(SCRATCH2);
    let dvx = (g.tx - t.x) * 14, dvy = (g.ty - t.y) * 14;
    const s = Math.hypot(dvx, dvy);
    if (s > 30) {
      dvx *= 30 / s;
      dvy *= 30 / s;
    }
    b.setLinvel({ x: v.x + (dvx - v.x) * 0.35, y: v.y + (dvy - v.y) * 0.35 }, true);
    b.setAngvel(b.angvel() * 0.9, true);
  }

  // ---------------------------------------------------------------- effects (10 Hz)

  private onSpreadContact(c: RAPIER.Collider): void {
    const e = this.owner.get(c.handle);
    if (!e) return;
    const src = this.spreadSrc;
    if (e.kind === 'obj') {
      if (e === src) return;
      if (this.spreadEff === FUNGUS) this.fungi.infect(e.fx, e.mat, this.spreadStrain, this.spreadAmt);
      else addEffect(e.fx, e.mat, this.spreadEff, this.spreadAmt);
    } else if (e.kind === 'cpart') {
      if (e.creature === src) return;
      if (this.spreadEff === FUNGUS) this.fungi.infect(e.creature.fx, MATERIALS.flesh, this.spreadStrain, this.spreadAmt * 0.6);
      else addEffect(e.creature.fx, MATERIALS.flesh, this.spreadEff, this.spreadAmt * 0.6);
    } else if (e.kind === 'player' && this.spreadEff === FIRE && this.spreadAmt > 0.02) {
      this.player.ignite();
    }
  }

  private spreadFrom(h: Hashed, eff: number, amt: number): void {
    this.spreadSrc = h;
    this.spreadStrain = h.fx.strain;
    this.spreadEff = eff;
    this.spreadAmt = amt;
    if (h.kind === 'obj') this.world.contactPairsWith(h.col, this.spreadCb);
    else for (const p of h.parts) this.world.contactPairsWith(p.col, this.spreadCb);
    this.spreadSrc = null;
  }

  private hashValid = false;
  burningCount = 0;
  /** Proximity query through the spatial hash (rebuilt at most once per effect tick, only if used). */
  near(x: number, y: number, r: number, out: Hashed[]): Hashed[] {
    if (!this.hashValid) {
      this.rebuildHash();
      this.hashValid = true;
    }
    return this.hash.query(x, y, r, out);
  }

  private rebuildHash(): void {
    this.hash.clear();
    for (const o of this.objs) if (o.alive) this.hash.insert(o, o.x, o.y, o.radius);
    for (const c of this.creatures.list) if (c.alive) this.hash.insert(c, c.x, c.y, 0.8);
  }

  private effectTick(): void {
    const dt = EFFECT_DT;
    this.hashValid = false; // rebuilt lazily on the first proximity query of this tick
    const flesh = MATERIALS.flesh;

    // zones
    for (let zi = this.zones.length - 1; zi >= 0; zi--) {
      const z = this.zones[zi]!;
      z.life -= dt;
      if (z.life <= 0) {
        this.zones.splice(zi, 1);
        continue;
      }
      const def = potionFor(z.potion);
      const pulse = z.eff === ELEC ? (z.pulseT -= dt) <= 0 : true;
      if (z.eff === ELEC && pulse) {
        z.pulseT = 0.5;
        const bx = z.x + this.rng.range(-0.8, 0.8);
        this.bolts.push({ x: bx, y: z.y, life: 0.18, seed: this.rng.int(0, 1e6) });
        this.sound('zap', z.x, 0.7);
        this.elecStamp++;
        this.gases.heatAt(bx, z.y, 1);
        // lightning into the ground fuses the soil into fulgurite glass
        if (z.y - this.terrain.groundAt(bx) < 1.2) {
          this.ground.add('glass', bx - 0.2, bx + 0.2, 0.35);
          this.ground.add('scorch', bx - 0.4, bx + 0.4, 0.2);
        }
      }
      if (!pulse) continue;
      this.qbuf.length = 0;
      this.near(z.x, z.y, z.r + 1, this.qbuf);
      for (const h of this.qbuf) {
        const d = Math.hypot(h.x - z.x, h.y - z.y) - (h.kind === 'obj' ? h.radius * 0.5 : 0.4);
        if (d > z.r) continue;
        const fx = h.fx, m = h.kind === 'obj' ? h.mat : flesh;
        if (z.eff === ELEC) {
          fx.v[ELEC] = 1;
          this.floodQ.push(h);
          this.floodV.push(1);
          if (h.kind === 'obj' && h.mat.id === 'hay') addEffect(fx, m, FIRE, 0.6);
        } else if (z.eff === FUNGUS) {
          // zones only seed spores; the fungus then grows through its stages on its own
          this.fungi.infect(fx, m, z.strain, def.perTick);
        } else addEffect(fx, m, z.eff, def.perTick);
        if (h.kind === 'obj') h.body.wakeUp();
      }
      const pd = Math.hypot(this.player.x - z.x, this.player.y - z.y);
      // the wizard is not immune to his own potions (only to mushrooms)
      if (pd < z.r + 0.3) this.player.zoneHit(z.eff, def.perTick);
    }

    // the ground acts on what rests on it, and lives its own life
    this.groundEffects();
    this.player.effectTick(dt);
    this.backdrop.tick(dt);
    this.wild.tick(dt);
    this.things.tick(dt);
    this.jobs.tick(dt);
    // out of sight of the police, the alert drains faster (entities/stealth.ts); bear traps
    this.stealth.tick(dt);
    this.prison.tick(dt);
    this.fun.tick(dt);
    this.supplies.tick(dt);
    this.traps.tick(dt);
    this.workers.tick(dt);
    this.travel.tick(dt);
    this.story.tick(dt);
    this.weather.tick(dt);
    this.rooms.tick(dt);
    this.ambience();
    this.ground.tick(dt);
    if (this.ground.ev.morels > 0) this.sound('pop', this.player.x, 0.2);
    this.groundBubbles();
    this.gases.tick(dt);
    this.fungi.linksTick(dt);

    // spreading (contacts + heat radius)
    this.burningCount = 0;
    for (const o of this.objs) if (o.alive) this.spreadOne(o, dt);
    for (const c of this.creatures.list) if (c.alive) this.spreadOne(c, dt);

    // electricity flood fill (bounded)
    this.floodFill();

    this.corpseTick(dt);

    // per-object lifecycle
    const ev = this.ev;
    for (let i = 0; i < this.objs.length; i++) {
      const o = this.objs[i]!;
      if (!o.alive) continue;
      if (o.breakCd > 0) o.breakCd -= dt;
      const v = o.fx.v;
      if (o.holds) {
        if (this.rng.chance(0.08)) this.particles.emit(P_SPARK, o.x + this.rng.range(-o.radius, o.radius) * 0.5, o.y + o.radius * 0.4, 0, 0.6, 0.35, 0.04, color('#fff6c2'), 0, 1);
        if ((o.releaseOn === 'elec' && v[ELEC]! > 0.4) || (o.releaseOn === 'fire' && v[FIRE]! > 0.4)) this.release(o);
      }
      if (v[0]! + v[1]! + v[2]! + v[3]! + v[4]! + v[5]! <= 0) continue;
      if (o.keep) {
        v.fill(0);
        continue;
      }
      ev.reset();
      tickEffects(o.fx, o.mat, o.baseArea, dt, ev);
      this.objEffectVisuals(o);
      if (ev.ashed) {
        this.crumbleToAsh(o);
        continue;
      }
      if (ev.tinder) {
        this.tinderBlast(o);
        if (!o.alive) continue;
      }
      // charcoal stage: charred wood cracks into glowing charcoal chunks before it ends as ash
      if (o.fx.charred && o.fx.ash >= 0.35 && o.mat.id !== 'charcoal' && o.mat.id !== 'hay' && !o.heldBy && o.area * o.fx.scale * o.fx.scale > 0.08) {
        this.crackToCharcoal(o);
        continue;
      }
      if (this.fungi.objTick(o, dt)) continue;
      // acid eating metal releases hydrogen
      if (o.mat.id === 'metal' && v[ACID]! > 0.15) {
        // a steady trickle: a puff of hydrogen for every bit of acid the metal soaks up
        const acc = (this.h2Acc.get(o) ?? 0) + v[ACID]! * dt;
        if (acc >= 0.25) this.gases.add('h2', o.x, o.y + o.radius * 0.6, 0.5, 7, 0, v[ACID]! * 0.6);
        this.h2Acc.set(o, acc >= 0.25 ? 0 : acc);
      }
      if (ev.steam) this.steam(o.x, o.y + o.radius * 0.5);
      if (ev.charred) this.chaos.add(1);
      if (ev.sporeBurst) this.sporeBurst(o.x, o.y, o);
      if (ev.explode) {
        this.queueExplosion(o.x, o.y, 0.05, 1.35, 5, 1, 0);
        this.debrisFromObj(o, 6);
        this.removeObj(o);
        continue;
      }
      if (v[ACID]! > 0.1 && this.rng.chance(0.5)) {
        // what the acid eats trickles down as powder (sawdust, lime, rust...)
        this.particles.emit(P_POWDER, o.x + this.rng.range(-o.radius, o.radius) * 0.6, o.y - o.radius * 0.3, this.rng.range(-0.3, 0.3), -0.3, 1.5, this.rng.range(0.025, 0.045), color(o.mat.powder), -10, 0.8);
      }
      if (ev.dissolve) {
        this.dissolveObj(o);
        continue;
      }
      if (ev.rot) {
        if (this.fungi.mature(o)) continue;
      }
      if ((o.tag === 'statue' && o.mat.id === 'ice' && v[FROZEN]! < 0.25) || (o.tag === 'cube' && v[FROZEN]! < 0.3)) {
        this.steam(o.x, o.y);
        if (o.tag === 'statue' && o.statue) this.thawCorpse(o);
        // melted ice is water on the ground
        this.ground.add('wet', o.x - o.radius - 0.4, o.x + o.radius + 0.4, o.tag === 'statue' ? 0.8 : 0.25);
        this.sound('splash', o.x, 0.5);
        this.removeObj(o);
        continue;
      }
      this.refreshObj(o);
    }
    this.creatures.effectTick(dt);
    this.cleanup(dt);
    this.compactObjs();
  }

  /** Ground layers act on whatever rests on them (puddles wet, acid eats, mycelium infects, embers burn). */
  private groundEffects(): void {
    const gr = this.ground, flesh = MATERIALS.flesh;
    const apply = (h: Hashed, bottom: number, r: number): void => {
      const gy = this.terrain.groundAt(h.x);
      if (bottom - gy > 0.35) return;
      const i = gr.cell(h.x);
      const m = h.kind === 'obj' ? h.mat : flesh;
      const w = gr.wet[i]!, a = gr.acid[i]!, my = gr.myc[i]!, e = gr.ember[i]!, ink = gr.ink[i]!;
      if (w > 0.1) addEffect(h.fx, m, WET, 0.05 * w);
      if (ink > 0.1) addEffect(h.fx, m, WET, 0.02 * ink);
      if (a > 0.05) addEffect(h.fx, m, ACID, 0.04 * a);
      if (e > 0.25) addEffect(h.fx, m, FIRE, 0.12 * e);
      if (my > 0.2) this.fungi.infect(h.fx, m, gr.mycStrain[i]!, 0.02 * my);
      void r;
    };
    for (const o of this.objs) {
      if (!o.alive) continue;
      apply(o, o.y - o.radius, o.radius);
    }
    for (const c of this.creatures.list) {
      if (!c.alive) continue;
      apply(c, c.y - c.standH - 0.1, 0.4);
      const i = gr.cell(c.x);
      c.slip = Math.min(1, gr.ice[i]! * 1.4 + gr.soap[i]! + gr.ink[i]! * 0.3);
    }
    const pi = gr.cell(this.player.x);
    this.player.slip = this.player.grounded ? Math.min(1, gr.ice[pi]! * 1.4 + gr.soap[pi]! + gr.ink[pi]! * 0.3) : 0;
    if (gr.ember[pi]! > 0.35 && this.player.grounded) this.player.ignite();
    if (gr.wet[pi]! > 0.4 && this.player.grounded) this.player.extinguish();
    // acid puddles eat his boots too
    if (gr.acid[pi]! > 0.1 && this.player.grounded) this.player.fx.v[ACID] = Math.min(1, this.player.fx.v[ACID]! + 0.03 * gr.acid[pi]!);
  }

  /** Soap bubbles from lye (ash + water) and embers glowing in the grass. */
  private groundBubbles(): void {
    const gr = this.ground, R = this.rng, P = this.particles;
    const cam = this.player.x;
    const i0 = gr.cell(cam - 16), i1 = gr.cell(cam + 16);
    for (let i = i0; i <= i1; i++) {
      const x = (i + R.next()) * RES;
      if (gr.soap[i]! > 0.15 && R.chance(gr.soap[i]! * 0.12)) {
        P.emit(P_BUBBLE_FLOAT, x, this.terrain.groundAt(x) + 0.1, R.range(-0.3, 0.3), R.range(0.3, 0.8), R.range(2, 4), R.range(0.06, 0.16), color('#f4fbff'), 0.05, 0.3);
      }
      if (gr.ember[i]! > 0.3 && R.chance(gr.ember[i]! * 0.25)) {
        P.emit(P_SPARK, x, this.terrain.groundAt(x), R.range(-0.5, 0.5), R.range(1, 2.5), 0.4, 0.035, color('#ffb347'), 1, 1);
        if (R.chance(0.3)) P.emit(P_FLAME, x, this.terrain.groundAt(x) + 0.05, 0, R.range(0.5, 1.2), 0.35, R.range(0.1, 0.2) * gr.ember[i]!, color('#ff8c2a'), 1.5, 2);
      }
    }
  }

  private spreadOne(h: Hashed, dt: number): void {
    const fire = h.fx.v[FIRE]!;
    if (fire >= FX.fire.burningAt) {
      this.burningCount++;
      this.spreadFrom(h, FIRE, FX.fire.contactSpread * dt * fire);
      const r = h.kind === 'obj' ? h.radius : 0.6;
      this.qbuf2.length = 0;
      this.near(h.x, h.y, r + FX.fire.heatRadius + 1.5, this.qbuf2);
      for (const n of this.qbuf2) {
        if (n === h) continue;
        const nr = n.kind === 'obj' ? n.radius : 0.6;
        const gap = Math.hypot(n.x - h.x, n.y - h.y) - r * 0.75 - nr * 0.75;
        if (gap > FX.fire.heatRadius) continue;
        // heat rises: things above burn faster
        const above = n.y > h.y + 0.2 ? 1.4 : 1;
        addEffect(n.fx, n.kind === 'obj' ? n.mat : MATERIALS.flesh, FIRE, FX.fire.heatSpread * dt * fire * above);
      }
      const pd = Math.hypot(this.player.x - h.x, this.player.y - h.y);
      if (pd < r + 0.6) this.player.ignite();
    }
    const fu = h.fx.v[FUNGUS]!;
    if (fu > 0.05) {
      const sd = strainDef(h.fx.strain);
      if (fu >= sd.spreadAt) this.spreadFrom(h, FUNGUS, sd.contactSpread * dt * fu);
    }
    // a burning thing on the ground sets the grass alight
    if (fire >= FX.fire.burningAt) {
      const r = h.kind === 'obj' ? h.radius : 0.4;
      const bottom = h.kind === 'obj' ? h.y - h.radius : h.y - h.standH;
      if (bottom - this.terrain.groundAt(h.x) < 0.35) this.ground.add('ember', h.x - r * 0.5, h.x + r * 0.5, 0.05 * fire);
    }
  }

  private floodFill(): void {
    const q = this.floodQ, qv = this.floodV;
    if (q.length === 0) return;
    const stamp = ++this.elecStamp;
    for (const h of q) h.elecStamp = stamp;
    let head = 0, nodes = 0;
    while (head < q.length && nodes < FX.elec.maxNodesPerTick) {
      const h = q[head]!, val = qv[head]!;
      head++;
      nodes++;
      this.floodNb.length = 0;
      if (h.kind === 'obj') {
        if (h.alive) this.world.contactPairsWith(h.col, this.floodCb);
      } else if (h.alive) for (const p of h.parts) this.world.contactPairsWith(p.col, this.floodCb);
      const boost = Math.min(1.6, h.fx.conductBoost * (h.fx.v[WET]! > 0.15 ? 1.25 : 1));
      const nv = val * FX.elec.hopDecay * boost;
      if (nv < 0.2) continue;
      this.fungi.partners(h, this.floodNb);
      for (const n of this.floodNb) {
        if (n.elecStamp === stamp) continue;
        const conductive = n.kind === 'creature' || n.mat.conductive || n.fx.v[WET]! >= FX.elec.conductiveWetAt;
        if (!conductive) continue;
        n.elecStamp = stamp;
        if (n.fx.v[ELEC]! < nv) n.fx.v[ELEC] = Math.min(1, nv);
        if (n.kind === 'obj') n.body.wakeUp();
        q.push(n);
        qv.push(nv);
      }
    }
    q.length = 0;
    qv.length = 0;
  }

  /** Emit effect particles for an object (10 Hz, budgeted). */
  private objEffectVisuals(o: Obj): void {
    const v = o.fx.v, R = this.rng, P = this.particles;
    if (v[FIRE]! > 0.25 && R.chance(0.3)) {
      P.emit(P_SMOKE, o.x + R.range(-o.radius, o.radius) * 0.5, o.y + o.radius * 0.6, R.range(-0.3, 0.3), R.range(0.8, 1.6), R.range(0.8, 1.5), R.range(0.2, 0.4), color('#6d6562'), 0.6, 0.8);
      if (R.chance(0.5)) P.emit(P_SPARK, o.x, o.y + o.radius * 0.5, R.range(-1, 1), R.range(2, 4), 0.5, 0.04, color('#ffd166'), 1, 1);
    }
    if (v[ACID]! > 0.1 && R.chance(0.7)) {
      P.emit(P_BUBBLE, o.x + R.range(-o.radius, o.radius) * 0.6, o.y + R.range(-0.2, 0.4) * o.radius, R.range(-0.2, 0.2), R.range(0.4, 1), R.range(0.4, 0.9), R.range(0.05, 0.12), color('#9be15d'), 0.4, 0.5);
    }
    if (v[WET]! > 0.3 && R.chance(0.25)) {
      P.emit(P_DROP, o.x + R.range(-o.radius, o.radius) * 0.5, o.y - o.radius * 0.5, 0, -0.5, 0.6, 0.05, color('#5aa9f0'), -12, 0.2);
    }
    if (v[FUNGUS]! > 0.5 && R.chance(0.15)) {
      P.emit(P_SPORE, o.x + R.range(-o.radius, o.radius) * 0.5, o.y + o.radius * 0.4, R.range(-0.3, 0.3), R.range(0.2, 0.6), R.range(1, 2), 0.05, color(strainDef(o.fx.strain).light), 0.3, 0.6);
    }
    if (o.fx.charred && v[FIRE]! > 0.05 && R.chance(0.4)) {
      // embers in the charcoal
      P.emit(P_SPARK, o.x + R.range(-o.radius, o.radius) * 0.6, o.y + R.range(-0.3, 0.5) * o.radius, R.range(-0.4, 0.4), R.range(0.6, 1.6), 0.5, 0.035, color('#ff9a3c'), 0.5, 1);
    }
    if (v[ELEC]! > 0.3 && R.chance(0.6)) {
      P.emit(P_SPARK, o.x + R.range(-o.radius, o.radius) * 0.6, o.y + R.range(-o.radius, o.radius) * 0.6, R.range(-4, 4), R.range(-1, 4), 0.2, 0.04, color('#fff27a'), -6, 1);
    }
  }

  steam(x: number, y: number): void {
    for (let i = 0; i < 3; i++) this.particles.emit(P_SMOKE, x + this.rng.range(-0.3, 0.3), y, this.rng.range(-0.3, 0.3), this.rng.range(1, 2), this.rng.range(0.6, 1.1), this.rng.range(0.2, 0.35), color('#e9eef0'), 1, 1);
    if (this.rng.chance(0.15)) this.sound('sizzle', x, 0.3);
  }

  bubblePuff(x: number, y: number, r: number): void {
    const c1 = color('#9be15d'), c2 = color('#d4ff7a');
    for (let i = 0; i < 18; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      this.particles.emit(P_BUBBLE, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, Math.cos(a) * 1.5, Math.sin(a) * 1.5 + 1, this.rng.range(0.5, 1.1), this.rng.range(0.06, 0.18), i % 2 ? c1 : c2, 0.5, 0.8);
    }
  }

  /** A harmless puff of spores (a wild mushroom just came up): no fire, no infection. */
  sporePuff(x: number, y: number, strain: number): void {
    const sd = strainDef(strain), c1 = color(sd.cap), c2 = color(sd.light);
    for (let i = 0; i < 16; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(0.5, 2);
      this.particles.emit(P_SPORE, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 0.8, this.rng.range(0.8, 1.5), this.rng.range(0.04, 0.08), i % 2 ? c1 : c2, 0.3, 1);
    }
    this.sound('spore', x, 0.5);
  }

  sporeBurst(x: number, y: number, src: Hashed | null): void {
    // burning spore burst: spreads both fire and fungus nearby
    this.qbuf2.length = 0;
    this.near(x, y, 2.6, this.qbuf2);
    const strain = src ? src.fx.strain : MERULE;
    for (const n of this.qbuf2) {
      if (n === src) continue;
      if (Math.hypot(n.x - x, n.y - y) > 2.6) continue;
      const m = n.kind === 'obj' ? n.mat : MATERIALS.flesh;
      addEffect(n.fx, m, FIRE, 0.35);
      this.fungi.infect(n.fx, m, strain, 0.2);
    }
    const c1 = color('#c9f27b'), c2 = color('#ff8c2a');
    for (let i = 0; i < 22; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(1, 4);
      this.particles.emit(P_SPORE, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 1, this.rng.range(0.8, 1.5), this.rng.range(0.05, 0.1), i % 2 ? c1 : c2, 0.5, 1);
    }
    this.sound('spore', x, 0.6);
  }

  /**
   * Rot (mérule, armillaire): the object falls apart into rotten-wood pieces that keep rotting,
   * then crumble to litter and humus. Spores puff out and infect the neighbours.
   */
  rotObj(o: Obj): void {
    const x = o.x, y = o.y, strain = o.fx.strain;
    this.qbuf2.length = 0;
    this.near(x, y, 2.2, this.qbuf2);
    for (const n of this.qbuf2) {
      if (n === o) continue;
      if (Math.hypot(n.x - x, n.y - y) > 2.2) continue;
      this.fungi.infect(n.fx, n.kind === 'obj' ? n.mat : MATERIALS.flesh, strain, 0.25);
    }
    const sd = strainDef(strain);
    const c1 = color(sd.cap), c2 = color(sd.light);
    for (let i = 0; i < 20; i++) {
      const a = this.rng.range(0, Math.PI * 2), sp = this.rng.range(0.5, 2.5);
      this.particles.emit(P_SPORE, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 0.8, this.rng.range(1, 2), this.rng.range(0.05, 0.1), i % 2 ? c1 : c2, 0.2, 0.8);
    }
    this.sound('crumble', x, 0.6);
    this.chaos.add(2);
    o.fx.sporeBurstDone = true;
    // the fragments are rotten wood that is still infected, so they keep rotting down
    this.breakObj(o, x, y + o.radius * 0.3, 2.5, { mat: 'rotwood', fungus: 0.3 });
  }

  /** Fading of old debris near the body cap; kill plane and out-of-world cleanup. */
  private cleanup(dt: number): void {
    const cap = this.quality.q.bodyCap;
    const soft = cap - 95;
    let over = this.dynamicCount - soft;
    if (over > 0) {
      // fade oldest small pieces first
      const cands: Obj[] = [];
      for (const o of this.objs) if (o.alive && o.fade < 0 && o.tag !== 'statue' && o.tag !== 'bracket' && !o.heldBy && (!o.structure || o.tag === 'piece') && o.area < 0.3) cands.push(o);
      cands.sort((a, b) => a.born - b.born);
      for (let i = 0; i < cands.length && over > 0; i++, over--) cands[i]!.fade = 0.6;
    }
    for (const o of this.objs) {
      if (!o.alive) continue;
      // tidy: tiny old asleep pieces fade out
      if (o.fade < 0 && o.tag === 'piece' && o.sleeping) {
        const age = this.time - o.born, low = this.quality.level >= 3;
        if ((o.area < 0.08 && age > (low ? 4 : 12)) || (o.area < 0.25 && age > (low ? 15 : 45))) o.fade = 0.6;
      }
      if (o.fade >= 0) {
        o.fade -= dt;
        if (o.fade <= 0) {
          // faded debris settles into the ground as litter (nothing disappears)
          const ci = color(o.fx.charred ? '#3b3330' : o.mat.debris);
          this.ground.deposit(o.x, ci, o.area > 0.06 ? L_CHIP : L_SHARD);
          if (o.fx.charred) this.ground.add('ash', o.x - 0.2, o.x + 0.2, 0.05);
          this.removeObj(o);
        }
      }
    }
  }

  // ---------------------------------------------------------------- step

  /** who caused the explosion being applied ('police' rockets are not your crime) */
  blame: 'wizard' | 'police' = 'wizard';
  private witnessT = 0;
  /** crimes nobody saw (tests / stats) */
  unseen = 0;

  /**
   * A crime at x counts only if someone sees it: a living person (villager or policeman) within
   * WITNESS_R in the same place, and the wizard must not be hidden or disguised... a disguised
   * wizard who misbehaves is recognised (the disguise is blown).
   */
  /** policemen the wizard killed */
  copsKilled = 0;

  /** A person or animal died by the wizard's hand: a crime (if seen), and the count. */
  killed(c: Creature): void {
    if (c.type === 'police') this.copsKilled++;
    this.crime(c.type === 'police' ? CRIME.killCop : CRIME.death, c.x);
  }

  crime(n: number, x: number): void {
    if (n <= 0 || this.time - this.policeBlastT < 0.2) return;
    const p = this.player;
    if (this.stealth.disguised) this.stealth.blow('misbehaving');
    let witness: Creature | null = null;
    for (const c of this.creatures.list) {
      if (!c.alive || c.dead || !isHuman(c.type)) continue;
      if (Math.abs(c.x - x) < WITNESS_R && Math.abs(c.y - p.y) < 6 && sameRegion(c.x, x)) {
        witness = c;
        break;
      }
    }
    if (!witness) {
      this.unseen += n;
      return;
    }
    this.wanted.add(n);
    this.stealth.seen(p.x);
    if (this.time - this.witnessT > 4) {
      this.witnessT = this.time;
      this.popups.add(witness.type === 'police' ? 'I SAW THAT!' : 'POLICE! HELP!', witness.x, witness.y + 1.5, '#ff9a8a', 0.7, 1.2, 'witness');
    }
  }

  /** game time of the last police "hey!" (shared by all officers) */
  private lastHey = -1e9;

  sound(name: SoundName, x: number, vol = 1): void {
    if (this.settling) return;
    if (name === 'hey') {
      // the police shout at most once every 20 s, all officers together
      if (this.time - this.lastHey < HEY_COOLDOWN) return;
      this.lastHey = this.time;
    }
    this.sounds.push(name, x, vol);
  }

  /** One fixed 60 Hz step. */
  step(): void {
    const dt = DT;
    this.time += dt;
    this.stepCount++;
    this.dayT = (this.dayT + dt) % DAY_LEN;
    if (this.cooldown > 0) this.cooldown -= dt;
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.nukeCd > 0) this.nukeCd -= dt;

    if (this.vehicle.driving) this.vehicle.step(dt);
    else if (this.stealth.bin) this.stealth.step();
    else this.player.preStep(dt);
    this.prison.step(dt);
    this.fun.step(dt);
    this.creatures.preStep(dt);
    this.stepGrab();
    this.weapons.step(dt);
    this.pickups.step(dt);
    this.sections.step(dt);
    if (this.slashAnim.t < 1) this.slashAnim.t += dt;
    this.wanted.update(dt);
    if (this.swing.active) {
      this.swing.t += dt;
      if (!this.swing.hit && this.swing.t >= 0.08) {
        this.swing.hit = true;
        this.hammerHit();
      }
      if (this.swing.t >= 0.3) this.swing.active = false;
    }

    this.recordVelocities();
    this.world.step(this.events);
    this.drainEvents();
    this.syncAll();

    // pending explosions
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const e = this.pendingExplosions[i]!;
      e.t -= dt;
      if (e.t <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.explode(e.x, e.y, e.power, e.radius, e.depth, e.chain);
      }
    }

    // projectiles (bomb fuses may queue breaks, so this runs before processBreaks)
    for (const p of this.projs) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.type === 'bomb') {
        p.fuse -= dt;
        if (p.fuse <= 0) {
          this.removeProj(p);
          this.explode(p.x, p.y, BOMB_POWER, BOMB_RADIUS);
        }
      } else if (p.type === 'grenade') {
        p.fuse -= dt;
        if (p.fuse <= 0) {
          this.removeProj(p);
          this.grenadeBlast(p.x, p.y);
        }
      } else if (p.type === 'nuke') {
        p.fuse -= dt;
        if (p.fuse <= 0) {
          this.removeProj(p);
          this.nukeBlast(p.x, p.y);
        }
      } else if (p.type === 'rocket') {
        p.fuse -= dt;
        const R = this.rng, v = p.body.linvel(SCRATCH2);
        const sp = Math.hypot(v.x, v.y) || 1;
        this.particles.emit(P_SMOKE, p.x - (v.x / sp) * 0.3, p.y - (v.y / sp) * 0.3, R.range(-0.4, 0.4), R.range(-0.2, 0.5), R.range(0.5, 0.9), R.range(0.12, 0.22), color('#d8d2cc'), 0.6, 1.5);
        if (R.chance(0.6)) this.particles.emit(P_FLAME, p.x - (v.x / sp) * 0.25, p.y - (v.y / sp) * 0.25, -v.x * 0.1, -v.y * 0.1, 0.12, 0.14, color('#ffb347'), 0, 3);
        // thrust keeps it flying straight
        if (sp < 24) p.body.applyImpulse({ x: (v.x / sp) * 0.5 * p.body.mass(), y: (v.y / sp) * 0.5 * p.body.mass() }, true);
        // a police rocket goes off on the wizard (he does not collide with projectiles)
        if (p.police && Math.hypot(p.x - this.player.x, p.y - this.player.y) < 0.75) p.hit = true;
        if (p.hit || p.fuse <= 0) {
          this.removeProj(p);
          if (p.police) this.blame = 'police';
          this.explode(p.x, p.y, p.police ? 0.9 : 1.25, p.police ? 3.6 : 4.6);
          this.blame = 'wizard';
        }
      } else if (p.hit || p.age > 5) this.shatterPotion(p);
    }
    if (this.projs.some((p) => !p.alive)) this.projs = this.projs.filter((p) => p.alive);
    this.processBreaks();

    this.player.postStep(dt);
    this.creatures.postStep(dt);

    if (this.stepCount % EFFECT_EVERY === 0) {
      this.effectTick();
      this.guardVelocities();
      // police shots and gas ignitions during the effect tick break things in this same step
      if (this.breakQueue.length > 0) {
        this.processBreaks();
        this.compactObjs();
      }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      b.life -= dt;
      if (b.life <= 0) this.bolts.splice(i, 1);
    }
    this.particles.magnetX = this.player.x;
    this.particles.magnetY = this.player.y + 0.3;
    this.particles.magnetOn = !this.player.dead;
    this.particles.update(dt, this.terrain.groundAt);
    this.shake.update(dt);
    this.popups.update(dt);
    this.combos.update(dt);
    this.chaos.update(dt);
    if (this.dynamicCount > this.stats.maxBodies) this.stats.maxBodies = this.dynamicCount;
  }

  private drainEvents(): void {
    this.events.drainContactForceEvents((e) => {
      const a = this.owner.get(e.collider1()), b = this.owner.get(e.collider2());
      if (!a || !b) return;
      // Solver impulses alone are noisy for resting/side contacts (large opposing impulses that
      // move nothing). Cap them by the momentum actually exchanged during this step.
      const Jsolver = e.totalForceMagnitude() * DT;
      const J = Math.min(Jsolver, this.momentumChange(a) + this.momentumChange(b));
      if (J <= 0.01) return;
      this.onImpact(a, b, J);
      this.onImpact(b, a, J);
    });
    this.events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.owner.get(h1), b = this.owner.get(h2);
      if (a && a.kind === 'proj' && a.type !== 'bomb' && a.type !== 'nuke' && a.type !== 'grenade' && a.age > 0.03) a.hit = true;
      if (b && b.kind === 'proj' && b.type !== 'bomb' && b.type !== 'nuke' && b.type !== 'grenade' && b.age > 0.03) b.hit = true;
    });
  }

  /** |m * (v_after - v_before)| for this step, minus the share due to gravity. */
  private momentumChange(e: Ent): number {
    let b: RAPIER.RigidBody, pvx: number, pvy: number;
    if (e.kind === 'obj') {
      if (!e.alive) return 0;
      b = e.body; pvx = e.pvx; pvy = e.pvy;
    } else if (e.kind === 'cpart') {
      if (!e.creature.alive) return 0;
      b = e.body; pvx = e.pvx; pvy = e.pvy;
    } else if (e.kind === 'proj') {
      if (!e.alive) return 0;
      b = e.body; pvx = e.pvx; pvy = e.pvy;
    } else return 0; // ground; and the player never breaks things by walking or landing on them
    const v = b.linvel(SCRATCH2);
    const dvx = v.x - pvx, dvy = v.y - (pvy + GRAVITY * DT);
    return b.mass() * Math.hypot(dvx, dvy);
  }

  /** Remember velocities before the physics step (for impact gating). */
  private recordVelocities(): void {
    for (const o of this.objs) {
      if (!o.alive) continue;
      if (o.body.isSleeping()) {
        o.pvx = 0;
        o.pvy = -GRAVITY * DT; // so that "no change" reads as zero
        continue;
      }
      const v = o.body.linvel(SCRATCH);
      o.pvx = v.x;
      o.pvy = v.y;
    }
    for (const p of this.projs) {
      if (!p.alive) continue;
      const v = p.body.linvel(SCRATCH);
      p.pvx = v.x;
      p.pvy = v.y;
    }
    for (const c of this.creatures.list) {
      if (!c.alive) continue;
      for (const p of c.parts) {
        const v = p.body.linvel(SCRATCH);
        p.pvx = v.x;
        p.pvy = v.y;
      }
    }
    const v = this.player.body.linvel(SCRATCH);
    this.player.pvx = v.x;
    this.player.pvy = v.y;
  }

  private onImpact(self: Ent, other: Ent, J: number): void {
    if (self.kind === 'obj') {
      if (!self.alive || self.breakCd > 0 || self.heldBy) return;
      const m = Math.max(0.02, self.body.mass());
      const dv = J / m;
      const s = self.mat.strength * self.strengthMul;
      if (dv > s) {
        let ox = self.x, oy = self.y;
        if (other.kind === 'obj') {
          ox = other.x;
          oy = other.y;
        } else if (other.kind === 'cpart') {
          ox = other.x;
          oy = other.y;
        } else if (other.kind === 'ground') oy = self.y - self.radius;
        const dx = ox - self.x, dy = oy - self.y, l = Math.hypot(dx, dy) || 1;
        const r = Math.min(self.radius * 0.6, l);
        this.requestBreak(self, self.x + (dx / l) * r, self.y + (dy / l) * r, dv / s);
      } else if (dv > 3 && J > 0.6 && this.rng.chance(0.3)) {
        this.sound(self.mat.sound === 'glass' ? 'glass' : 'bounce', self.x, clamp(dv / 20, 0.08, 0.35));
      }
    } else if (self.kind === 'cpart') {
      this.creatures.onImpact(self.creature, other, J);
    }
  }

  private syncAll(): void {
    for (const o of this.objs) {
      if (!o.alive) continue;
      if (!this.syncObj(o)) {
        this.stats.nanRemoved++;
        this.removeObj(o);
        continue;
      }
      if (o.y < KILL_Y || o.x < -3 || o.x > WORLD_W + 3) {
        this.stats.fellCleaned++;
        this.removeObj(o);
      }
    }
    for (const p of this.projs) {
      if (!p.alive) continue;
      const t = p.body.translation(SCRATCH);
      const a = p.body.rotation();
      if (!finite(t.x) || !finite(t.y) || !finite(a)) {
        this.stats.nanRemoved++;
        this.removeProj(p);
        continue;
      }
      p.x = t.x;
      p.y = t.y;
      p.angle = a;
      if (p.y < KILL_Y || p.x < -3 || p.x > WORLD_W + 3) {
        this.stats.fellCleaned++;
        this.removeProj(p);
      }
    }
  }

  /** Clamp velocities on awake bodies (10 Hz). */
  private guardVelocities(): void {
    const clampBody = (b: RAPIER.RigidBody) => {
      if (b.isSleeping()) return;
      const v = b.linvel(SCRATCH);
      const s = Math.hypot(v.x, v.y);
      if (s > MAX_LINVEL) b.setLinvel({ x: (v.x / s) * MAX_LINVEL, y: (v.y / s) * MAX_LINVEL }, false);
      const w = b.angvel();
      if (Math.abs(w) > MAX_ANGVEL) b.setAngvel(Math.sign(w) * MAX_ANGVEL, false);
    };
    for (const o of this.objs) if (o.alive) clampBody(o.body);
    for (const p of this.projs) if (p.alive) clampBody(p.body);
    for (const c of this.creatures.list) if (c.alive) for (const p of c.parts) clampBody(p.body);
  }

  // ---------------------------------------------------------------- queries for tests / diagnostics

  /** Count of live dynamic bodies according to Rapier (ground body excluded). */
  rapierDynamicBodies(): number {
    let n = 0;
    this.world.forEachRigidBody((b) => {
      if (b.isDynamic()) n++;
    });
    return n;
  }

  kineticEnergy(filter?: (o: Obj) => boolean): number {
    let e = 0;
    for (const o of this.objs) {
      if (!o.alive || (filter && !filter(o))) continue;
      const v = o.body.linvel(SCRATCH);
      const w = o.body.angvel();
      const m = o.body.mass();
      e += 0.5 * m * (v.x * v.x + v.y * v.y) + 0.5 * o.body.principalInertia() * w * w;
    }
    return e;
  }

  checkFinite(): string | null {
    const bad = (b: RAPIER.RigidBody, what: string): string | null => {
      const t = b.translation(SCRATCH);
      if (!finite(t.x) || !finite(t.y)) return what + ' position';
      const v = b.linvel(SCRATCH);
      if (!finite(v.x) || !finite(v.y)) return what + ' velocity';
      if (!finite(b.angvel()) || !finite(b.rotation())) return what + ' rotation';
      return null;
    };
    for (const o of this.objs) if (o.alive) { const r = bad(o.body, 'obj'); if (r) return r; }
    for (const p of this.projs) if (p.alive) { const r = bad(p.body, 'proj'); if (r) return r; }
    for (const c of this.creatures.list) if (c.alive) for (const p of c.parts) { const r = bad(p.body, 'creature'); if (r) return r; }
    return bad(this.player.body, 'player');
  }

  destroy(): void {
    this.grab = null;
    this.particles.land = null;
    this.world.free();
    this.events.free();
  }
}

// silence unused-import lints for re-exported table access
void POTIONS;
