/**
 * Creatures: articulated ragdolls (4-6 Rapier bodies, revolute joints with limits).
 * While alive, a controller hovers the torso at standing height, applies an uprighting
 * torque and walking forces, and animates the legs with joint motors.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { ARENA_W, TOWN_W, CREATURE_CAP, CREATURE_TARGET, DT, GRAVITY, G_CREATURE, G_GROUND, G_OBJ, G_PLAYER, G_PROJ, KILL_Y, groups, MAX_DV } from '../core/config';
import { clamp, finite, wrapAngle } from '../core/math';
import { CREATURES, CIVILIAN_TYPES, type CreatureDef } from '../data/creatures';
import { strainDef, CORDYCEPS, PUFFBALL, ARMILLAIRE, AMADOU, MERULE } from '../data/fungi';
import { weaponDef } from '../data/tools';
import { PISTOL as PISTOL_I, AK47 as AK_I, ROCKET as ROCKET_I } from '../data/items';
import { CRIME } from './police';
import { SIGHT, FOLLOW_MEMORY } from './stealth';
import { isHuman, isWorker } from '../data/creatures';
import { sectionAt, type SectionDef } from '../data/sections';
import { HOW, GOSSIP, WILD_GOSSIP, STEALTH_GOSSIP } from '../data/discover';
import { itemKey, strainPotion } from '../data/items';
import { STRAINS } from '../data/fungi';
import { WORLD_W, regionX0, regionX1, sameRegion, roomAt, roomX0, ROOM_EXIT_DX } from '../core/world';
import { L_CONFETTI, L_CHIP } from './ground';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC, WET, FX } from '../data/effects';
import { MATERIALS } from '../data/materials';
import { EffectState, EffectEvents } from '../effects/state';
import { tickEffects } from '../effects/tick';
import { convexHull, recenter } from '../fracture/geometry';
import { color, P_CONFETTI, P_FEATHER, P_WOOL, P_SMOKE, P_FLAME, P_BUBBLE, P_SPORE, P_RING, P_ASH, P_INK, P_DROP, P_BLOOD } from '../fx/particles';
import type { Game } from '../game';
import type { Creature, CreaturePart, CreatureType, DeathKind, Ent, StatueData, StatuePart } from './types';
import type { Shooter } from '../tools/weapons';

const FARM_ANIMALS: readonly CreatureType[] = ['sheep', 'sheep', 'cow', 'chicken'];
/** policemen walk out of the station when the wizard is this close to it (m), else a squad car */
export const STATION_RANGE = 60;
/** calm creatures further than this from the wizard (well off screen) doze: not simulated (m) */
export const DOZE_DIST = 30;
/** a dozing creature comes back when the wizard is this close (still off screen) */
export const WAKE_DIST = 26;

/** a calm creature far off screen, kept as a note instead of a body */
export interface Dozer {
  type: CreatureType;
  x: number;
  carries?: import('../data/items').Item;
}
/** tackles: a policeman leaps at the wizard from this range (m) */
export const TACKLE_R = 3.6;
/** handcuffs last (s) */
export const CUFF_T = 5;
/** police at this many stars and up carry extinguishers and ignore fire */
export const FIREFIGHT_STARS = 4;
/** extinguisher reach (m) */
export const SPRAY_R = 8;
const SPRAY_LINES = ['FIRE DEPARTMENT!', 'Put it out!', 'Extinguisher!', 'Not on my watch!'];
const SEARCH_LINES = ['Where did he go?', 'He was right here!', 'Check the bins!', 'Spread out!'];
const COP_LINES = ['STOP!', 'POLICE!', 'FREEZE!', 'HALT!', 'HANDS UP!'];

const SCR = { x: 0, y: 0 };
const FLESH = MATERIALS.flesh;

export class CreatureSystem {
  list: Creature[] = [];
  nextId = 1;
  spawnT = 3;
  private ev = new EffectEvents();
  private rayGroups = groups(G_CREATURE, G_GROUND | G_OBJ);
  private hbuf: import('./types').Hashed[] = [];

  constructor(private g: Game) {}

  get count(): number {
    return this.list.length;
  }

  // ------------------------------------------------------------------ spawning

  /** calm locals far off screen: no body, nothing simulated (they come back when you come near) */
  readonly dozers: Dozer[] = [];
  dozed = 0;

  /**
   * 10 Hz. A calm local well off screen dozes off (stored as a note, its body removed); it wakes
   * (comes back where it was) when the wizard comes near again, or is dropped when its section unloads.
   */
  dozeEnabled = false;
  private doze(): void {
    const g = this.g, px = g.player.x;
    if (!this.dozeEnabled || roomAt(px) >= 0) return;
    let gone = false;
    for (const c of this.list) {
      if (!c.alive || c.dead || c.stationed || c.type === 'police' || isWorker(c.type) || c.zombie > 0 || c.heldBy > 0 || c.state !== 'wander') continue;
      if (roomAt(c.x) >= 0 || Math.abs(c.x - px) < DOZE_DIST || c.talk) continue;
      const v = c.fx.v;
      if (v[0]! + v[1]! + v[2]! + v[3]! + v[4]! + v[5]! > 0) continue;
      this.dozers.push({ type: c.type, x: c.x, carries: c.carries });
      this.remove(c);
      this.dozed++;
      gone = true;
    }
    if (gone) this.list = this.list.filter((c) => c.alive);
    for (let i = 0; i < this.dozers.length; i++) {
      const d = this.dozers[i]!;
      if (!g.sections.alive(d.x)) {
        this.dozers.splice(i--, 1);
        continue;
      }
      if (Math.abs(d.x - px) > WAKE_DIST) continue;
      const c = this.spawn(d.type, d.x, 0);
      if (!c) break; // no room: later
      c.enteringFrom = 0;
      if (d.carries) c.carries = d.carries;
      this.dozers.splice(i--, 1);
    }
  }

  /** false in headless tests that want an empty world */
  civiliansEnabled = true;

  /** The people (or animals) who live in a section, created when it loads. */
  populate(sec: SectionDef): void {
    if (!this.civiliansEnabled) return;
    const R = this.g.rng;
    let tries = 0;
    for (let i = 0; i < sec.nPeople && tries < 120; tries++) {
      const x = R.range(Math.max(16, sec.x0 + 3), sec.x1 - 3);
      if (this.g.terrain.sites.some((s) => x > s.x0 - 0.3 && x < s.x1 + 0.3)) continue;
      if (this.list.some((c) => Math.abs(c.x - x) < 1.6)) continue;
      if (this.spawn(R.pick(sec.people), x, 0)) i++;
    }
  }

  /** Somewhere just off screen near the wizard (inside the street), and the way in. */
  offScreen(): { x: number; dir: number } {
    const g = this.g, px = g.player.x;
    let left = g.rng.chance(0.5);
    if (px < 25) left = false;
    if (px > ARENA_W - 25) left = true;
    const x = Math.max(1.4, Math.min(ARENA_W - 1.4, px + (left ? -1 : 1) * g.rng.range(21, 26)));
    return { x, dir: left ? 1 : -1 };
  }

  /**
   * Where a policeman comes from: out of the police station's door when the wizard is within
   * STATION_RANGE of it, otherwise a squad car drops him just off screen.
   */
  policeEntry(): { x: number; dir: number; car: boolean } {
    const g = this.g, px = g.player.x;
    const st = g.backdrop.doors.find((d) => d.bid === 'police');
    if (st && roomAt(px) < 0 && Math.abs(st.doorX - px) < STATION_RANGE && g.sections.alive(st.doorX)) return { x: st.doorX, dir: px >= st.doorX ? 1 : -1, car: false };
    const o = this.offScreen();
    return { x: o.x, dir: o.dir, car: true };
  }

  /** People live in the town, animals on the farm. */
  pickType(x = -1): CreatureType {
    const R = this.g.rng;
    if (x >= 0) {
      if (x < TOWN_W) return R.chance(0.85) ? 'villager' : 'chicken';
      return R.pick(FARM_ANIMALS);
    }
    let total = 0;
    for (const t of CIVILIAN_TYPES) total += CREATURES[t].weight;
    let r = R.range(0, total);
    for (const t of CIVILIAN_TYPES) {
      r -= CREATURES[t].weight;
      if (r <= 0) return t;
    }
    return 'sheep';
  }

  spawn(type: CreatureType, x: number, enteringFrom: number, extra = 0): Creature | null {
    const g = this.g;
    // police may exceed the civilian cap a little (they come for you); so may room residents (`extra`)
    if (this.aliveCount >= CREATURE_CAP + extra + (type === 'police' || isWorker(type) ? 4 : 0)) return null;
    const def = CREATURES[type];
    if (!g.ensureRoom(def.parts.length)) return null;
    let legH = 0, hipY = 0;
    for (const p of def.parts) if (p.role === 'leg') {
      legH = p.h;
      hipY = p.ay;
    }
    const standH = legH - hipY;
    const gy = Math.max(g.terrain.groundAt(x - 0.5), g.terrain.groundAt(x), g.terrain.groundAt(x + 0.5));
    const ty = gy + standH + 0.05;
    const c: Creature = {
      kind: 'creature', id: this.nextId++, type, parts: [], torso: null as unknown as CreaturePart, head: null as unknown as CreaturePart,
      fx: new EffectState(), hp: def.hp, maxHp: def.hp, state: 'wander', stateT: 0, limpT: 0, dir: enteringFrom || 0, facing: enteringFrom || (g.rng.chance(0.5) ? 1 : -1),
      wanderT: g.rng.range(0.5, 3), fleeT: 0, fleeX: 0, fearPlayerT: 0, phase: g.rng.range(0, 6), alive: true, dead: false,
      deathKind: 'impact', lastSource: 'impact', lastSourceT: 0, skeletonT: 0, panicT: 0, stuckT: 0, spinT: 0, hashStamp: 0,
      mass: 0, standH, x, y: ty, elecStamp: 0, hitCd: 0.5, born: g.time, voiceT: g.rng.range(2, 8), deathT: 0, heldBy: 0, enteringFrom, lastTurn: -10, blockedT: 0, zombie: 0,
      shorn: false, slip: 0, gscale: 1, root: null, shootCd: g.rng.range(1, 2), tackleCd: g.rng.range(1, 3), sprayCd: 0, batonCd: 0, armedAt: type === 'police' ? g.wanted.stars : 0, targetX: x, policeHitT: 0, stationed: false, doorT: 0, lastScream: -10, looted: false,
    };
    const grp = groups(G_CREATURE, G_GROUND | G_OBJ | G_PLAYER | G_PROJ);
    const f = c.facing;
    let idx = 0;
    for (const pd of def.parts) {
      const px = x + pd.x * f, py = ty + pd.y;
      const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(px, py).setLinearDamping(0.1).setAngularDamping(pd.role === 'torso' ? 1.5 : 0.8).setCanSleep(false);
      const body = g.world.createRigidBody(bd);
      const cd = pd.shape === 'ball' ? RAPIER.ColliderDesc.ball(pd.r) : RAPIER.ColliderDesc.cuboid(pd.w / 2, pd.h / 2);
      cd.setDensity(pd.role === 'torso' ? 1.6 : 1.0).setFriction(pd.role === 'leg' ? 0.25 : 0.5).setRestitution(0.1)
        .setCollisionGroups(grp).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      const col = g.world.createCollider(cd, body);
      const part: CreaturePart = { kind: 'cpart', creature: c, body, col, role: pd.role, idx: idx++, w: pd.w, h: pd.h, r: pd.r, shape: pd.shape, joint: null, side: pd.side * f, x: px, y: py, angle: 0, pvx: 0, pvy: 0 };
      g.owner.set(col.handle, part);
      g.dynamicCount++;
      c.parts.push(part);
      if (pd.role === 'torso') c.torso = part;
      if (pd.role === 'head') c.head = part;
    }
    // joints
    for (let i = 0; i < def.parts.length; i++) {
      const pd = def.parts[i]!, part = c.parts[i]!;
      if (pd.role === 'torso') continue;
      const a1 = { x: pd.ax * f, y: pd.ay };
      const a2 = { x: (pd.ax - pd.x) * f, y: pd.ay - pd.y };
      const jd = RAPIER.JointData.revolute(a1, a2);
      jd.limitsEnabled = true;
      jd.limits = [-pd.lim, pd.lim];
      const j = g.world.createImpulseJoint(jd, c.torso.body, part.body, true) as RAPIER.RevoluteImpulseJoint;
      j.setContactsEnabled(false);
      part.joint = j;
    }
    let m = 0;
    for (const p of c.parts) m += p.body.mass();
    c.mass = m;
    for (const p of c.parts) p.col.setContactForceEventThreshold((m * 3.5) / DT);
    this.list.push(c);
    g.stats.creaturesSpawned++;
    if (g.dynamicCount > g.stats.maxBodies) g.stats.maxBodies = g.dynamicCount;
    return c;
  }

  remove(c: Creature): void {
    if (!c.alive) return;
    c.alive = false;
    c.root = null; // removed by Rapier together with the torso body
    const g = this.g;
    if (g.grab && g.grab.ent === c) g.grab = null;
    for (const p of c.parts) {
      g.owner.delete(p.col.handle);
      g.world.removeRigidBody(p.body);
      g.dynamicCount--;
    }
    g.stats.creaturesRemoved++;
  }

  def(c: Creature): CreatureDef {
    return CREATURES[c.type];
  }

  pick(wx: number, wy: number, r: number): { c: Creature; d: number } | null {
    let best: { c: Creature; d: number } | null = null;
    for (const c of this.list) {
      if (!c.alive || c.state === 'acidPop') continue;
      for (const p of c.parts) {
        const d = Math.hypot(p.x - wx, p.y - wy) - Math.max(p.r, p.w * 0.5, p.h * 0.5);
        if (d < r && (!best || d < best.d)) best = { c, d };
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ control (60 Hz)

  preStep(dt: number): void {
    const g = this.g;
    for (const c of this.list) {
      if (!c.alive) continue;
      if (c.hitCd > 0) c.hitCd -= dt;
      if (c.skeletonT > 0) c.skeletonT -= dt;
      if (c.panicT > 0) c.panicT -= dt;
      const t = c.torso.body;
      const active = !c.dead && c.state !== 'limp' && c.state !== 'held' && c.state !== 'acidPop';
      const frozen = c.fx.v[FROZEN]! >= FX.frozen.brittleAt;
      this.softLimits(c);
      if (!active) {
        this.motors(c, false, 0);
        continue;
      }
      this.holdHead(c);
      // hover spring: keep torso at standing height
      const tp = t.translation(SCR);
      const tx = tp.x, ty = tp.y;
      const ray = g.ray;
      ray.origin.x = tx;
      ray.origin.y = ty;
      ray.dir.x = 0;
      ray.dir.y = -1;
      const maxToi = c.standH * 1.6;
      const hit = g.world.castRay(ray, maxToi, true, undefined, this.rayGroups);
      const v = t.linvel();
      const m = c.mass;
      let supported = false;
      if (hit && hit.timeOfImpact < maxToi) {
        supported = true;
        const err = c.standH - hit.timeOfImpact;
        const jy = m * (clamp(err * 140 - v.y * 16, -30, 60) + 20) * DT;
        t.applyImpulse({ x: 0, y: jy }, true);
      }
      // uprighting torque (with wobble for fungus)
      const ang = t.rotation(), w = t.angvel();
      const wobble = c.fx.v[FUNGUS]! > 0.5 ? Math.sin(g.time * 5 + c.id) * 0.35 : 0;
      const a = wrapAngle(ang - wobble);
      const I = t.principalInertia() + c.mass * 0.05;
      const torque = clamp(-a * 90 - w * 14, -120, 120) * I * DT;
      t.applyTorqueImpulse(torque, true);
      // stuck lying down? pop back up
      if (Math.abs(a) > 1.2) c.stuckT += dt;
      else c.stuckT = 0;
      if (c.stuckT > 2.5) {
        c.stuckT = 0;
        t.setRotation(0, true);
        t.setAngvel(0, true);
        t.applyImpulse({ x: 0, y: m * 4 }, true);
      }
      // walking
      let speed = 0;
      if (!frozen) {
        const def = this.def(c);
        const chasing = c.type === 'police' && this.g.wanted.stars > 0 && c.zombie <= 0;
        const sp = c.state === 'flee' || c.state === 'burnRun' || chasing ? def.fleeSpeed * (c.state === 'burnRun' ? 1.25 : 1) : def.speed;
        const fu = c.fx.v[FUNGUS]!;
        const slow = fu > 0.2 ? 1 - (1 - strainDef(c.fx.strain).slow) * fu : 1;
        speed = c.dir * sp * slow * (c.zombie > 0 ? 0.75 : 1);
        const acc = supported ? 14 * (1 - 0.88 * c.slip) : 2.5;
        const dvx = clamp(speed - v.x, -acc * dt, acc * dt);
        t.applyImpulse({ x: m * dvx, y: 0 }, true);
        if (c.dir !== 0 && c.dir !== c.facing && supported && Math.abs(a) < 0.5 && g.time - c.lastTurn > 0.7) this.turn(c);
      }
      this.motors(c, !frozen, frozen ? 0 : Math.abs(v.x));
    }
  }

  /**
   * Joint limits, enforced here as a stiff one-sided spring. Rapier's revolute limits are not usable:
   * JointData.limits is ignored and setLimits() measures the angle with an offset that depends on the
   * mirrored anchors, which pinned heads of right-facing creatures to the limit (the "falling heads").
   */
  private softLimits(c: Creature): void {
    const t = c.torso.body, tr = t.rotation(), tw = t.angvel();
    const def = this.def(c);
    for (let i = 0; i < c.parts.length; i++) {
      const p = c.parts[i]!;
      if (p.role === 'torso') continue;
      const lim = def.parts[i]!.lim;
      const b = p.body;
      const rel = wrapAngle(b.rotation() - tr);
      const ex = rel > lim ? rel - lim : rel < -lim ? rel + lim : 0;
      if (ex === 0) continue;
      const relW = b.angvel() - tw;
      const I = b.principalInertia() + b.mass() * 0.04;
      // only damp motion that pushes further past the limit
      const dampW = relW * ex > 0 ? relW : 0;
      const tau = clamp(-ex * 900 - dampW * 40, -900, 900) * I * DT;
      b.applyTorqueImpulse(tau, true);
      t.applyTorqueImpulse(-tau, true);
    }
  }

  /**
   * Conscious creatures hold their head up: gravity compensation plus a PD torque towards the
   * neutral pose (or a nod). Joint motors alone were far too weak, so heads sagged onto the limit.
   */
  private holdHead(c: Creature): void {
    const h = c.head.body, t = c.torso.body;
    const m = h.mass();
    h.applyImpulse({ x: 0, y: -GRAVITY * m * DT }, true);
    const zombie = c.zombie > 0;
    const nod = c.fx.v[FUNGUS]! > 0.5 || zombie ? Math.sin(this.g.time * (zombie ? 2.5 : 4) + c.id) * (zombie ? 0.3 : 0.35) : 0;
    const err = wrapAngle(h.rotation() - t.rotation() - nod);
    const relW = h.angvel() - t.angvel();
    const I = h.principalInertia() + m * 0.04;
    const tau = clamp(-err * 260 - relW * 26, -400, 400) * I * DT;
    h.applyTorqueImpulse(tau, true);
    t.applyTorqueImpulse(-tau, true);
  }

  /** Mirror the ragdoll so it faces the other way (parts + joints). */
  turn(c: Creature): void {
    const g = this.g;
    const def = this.def(c);
    c.facing = -c.facing;
    c.lastTurn = g.time;
    const tb = c.torso.body;
    const tp = tb.translation();
    const ta = tb.rotation();
    const lv = tb.linvel();
    const co = Math.cos(ta), si = Math.sin(ta);
    const f = c.facing;
    for (let i = 0; i < c.parts.length; i++) {
      const p = c.parts[i]!, pd = def.parts[i]!;
      if (p.role === 'torso') continue;
      const q = p.body.translation();
      const dx = q.x - tp.x, dy = q.y - tp.y;
      const lx = -(dx * co + dy * si), ly = -dx * si + dy * co;
      p.body.setTranslation({ x: tp.x + lx * co - ly * si, y: tp.y + lx * si + ly * co }, true);
      p.body.setRotation(ta - (p.body.rotation() - ta), true);
      p.body.setLinvel(lv, true);
      p.body.setAngvel(tb.angvel(), true);
      if (p.joint) g.world.removeImpulseJoint(p.joint, true);
      const jd = RAPIER.JointData.revolute({ x: pd.ax * f, y: pd.ay }, { x: (pd.ax - pd.x) * f, y: pd.ay - pd.y });
      jd.limitsEnabled = true;
      jd.limits = [-pd.lim, pd.lim];
      const j = g.world.createImpulseJoint(jd, tb, p.body, true) as RAPIER.RevoluteImpulseJoint;
      j.setContactsEnabled(false);
      p.joint = j;
      p.side = pd.side * f;
    }
  }

  private motors(c: Creature, on: boolean, speed: number): void {
    const g = this.g;
    if (on) c.phase += speed * DT * 6;
    const panic = c.panicT > 0 || c.state === 'flee' || c.state === 'burnRun';
    for (const p of c.parts) {
      const j = p.joint;
      if (!j) continue;
      if (!on) {
        if (p.role !== 'head') j.configureMotorPosition(0, 0, 0.02);
        continue;
      }
      if (p.role === 'leg') {
        const tgt = speed > 0.2 ? Math.sin(c.phase + (p.side > 0 ? Math.PI : 0)) * 0.55 : 0;
        j.configureMotorPosition(tgt, 6, 0.5);
      } else if (p.role === 'arm') {
        let tgt = panic ? Math.sin(g.time * 17 + p.side * 1.7 + c.id) * 2.2 : Math.sin(c.phase + (p.side > 0 ? 0 : Math.PI)) * 0.4 * Math.min(1, speed);
        // zombies shamble with their arms stretched forward; police point while chasing
        if (c.zombie > 0) tgt = c.facing * 1.45 + Math.sin(g.time * 3 + p.side) * 0.12;
        j.configureMotorPosition(tgt, c.zombie > 0 ? 6 : 2.5, 0.15);
      }
      // the head has no motor: holdHead() keeps it up (motors measure the angle with an offset)
    }
  }

  postStep(dt: number): void {
    const g = this.g;
    let anyRemoved = false;
    for (const c of this.list) {
      if (!c.alive) continue;
      // sync + NaN guard
      let bad = false;
      for (const p of c.parts) {
        const t = p.body.translation(SCR);
        const a = p.body.rotation();
        if (!finite(t.x) || !finite(t.y) || !finite(a)) {
          bad = true;
          break;
        }
        p.x = t.x;
        p.y = t.y;
        p.angle = a;
      }
      if (bad) {
        g.stats.nanRemoved++;
        this.remove(c);
        anyRemoved = true;
        continue;
      }
      c.x = c.torso.x;
      c.y = c.torso.y;
      if (c.y < KILL_Y || c.x < -3 || c.x > WORLD_W + 3) {
        g.stats.fellCleaned++;
        this.remove(c);
        anyRemoved = true;
        continue;
      }
      // spin guard
      const w = c.torso.body.angvel();
      if (Math.abs(w) > 14) {
        c.spinT += dt;
        if (c.spinT > 1.2) {
          for (const p of c.parts) p.body.setAngvel(0, true);
          c.spinT = 0;
          g.stats.spinFixes++;
        }
      } else c.spinT = Math.max(0, c.spinT - dt);

      // state timers
      if (c.state === 'limp') {
        c.limpT -= dt;
        if (c.limpT <= 0 && !c.dead) c.state = c.fleeT > 0 ? 'flee' : 'wander';
      } else if (c.state === 'burnRun') {
        c.stateT -= dt;
        if (g.rng.chance(dt * 2)) this.scream(c, 1);
        if (g.rng.chance(dt * 1.5)) c.dir = -c.dir || 1;
        if (c.stateT <= 0) {
          c.fx.charred = true;
          this.finalDeath(c, 'fire', false);
        }
      } else if (c.state === 'acidPop') {
        c.stateT -= dt;
        if (c.stateT <= 0) {
          // eaten down to the bones: the skeleton stays (and some bone meal)
          this.puff(c, 'acid');
          this.makeCorpse(c, true);
          anyRemoved = true;
          continue;
        }
      }
      if (c.dead && c.state !== 'acidPop') {
        c.deathT -= dt;
        // shot / smashed bodies keep bleeding a little where they lie
        if ((c.deathKind === 'shot' || c.deathKind === 'impact') && !c.fx.charred && g.rng.chance(dt * 6)) this.blood(c.x, c.y, 0, -0.5, 1, 1);
        if (c.deathT <= 0) {
          // the body stays as a corpse that decomposes (nothing just vanishes)
          this.makeCorpse(c);
          anyRemoved = true;
          continue;
        }
      }
    }
    if (anyRemoved) this.list = this.list.filter((c) => c.alive);
  }

  // ------------------------------------------------------------------ brain + effects (10 Hz)

  effectTick(dt: number): void {
    const g = this.g;
    const ev = this.ev;
    for (const c of this.list) {
      if (!c.alive) continue;
      // effects
      const v = c.fx.v;
      // pest control wear a mask and a sprayer: no fungus takes on them (else they would be useless)
      if (c.type === 'exterminator' && !c.dead && v[FUNGUS]! > 0) {
        v[FUNGUS] = 0;
        c.zombie = 0;
      }
      if (v[0]! + v[1]! + v[2]! + v[3]! + v[4]! + v[5]! > 0) {
        const elecBefore = v[ELEC]!;
        ev.reset();
        tickEffects(c.fx, FLESH, 1, dt, ev);
        if (!c.dead) {
          if (v[FIRE]! > 0.05) this.damage(c, 11 * v[FIRE]! * dt, 'fire', false);
          if (v[ACID]! > 0.05) this.damage(c, 18 * v[ACID]! * dt, 'acid', false);
          if (v[FROZEN]! >= 0.8) this.damage(c, 12 * dt, 'frozen', false);
          if (v[FUNGUS]! > 0.05) {
            const sd = strainDef(c.fx.strain);
            if (sd.damage > 0) this.damage(c, sd.damage * v[FUNGUS]! * dt, 'fungus', false);
          }
          // the damage above can have killed it into a statue (bodies removed)
          if (c.alive) this.strainTick(c, dt);
          if (elecBefore >= 0.3 && c.hitCd <= 0 && c.alive) {
            c.hitCd = 0.45;
            c.skeletonT = 0.25;
            this.damage(c, 30 * elecBefore, 'elec', false);
            if (!c.dead) this.limp(c, 0.9);
            g.sound('zap', c.x, 0.6);
          }
          if (ev.rot && !c.dead && c.alive) this.matureOn(c);
          if (v[FIRE]! > 0.3 && c.state === 'wander' && c.alive) this.flee(c, c.x - c.facing, 2);
        }
        if (ev.tinder && c.alive) g.tinderBlast(c);
        if (ev.steam) g.steam(c.x, c.y + 0.4);
        if (!c.alive) continue;
        this.visuals(c);
      } else if (c.gscale !== 1) this.setGravity(c, 1);
      if (c.dead || !c.alive) continue;
      // brain
      if (c.fearPlayerT > 0) c.fearPlayerT -= dt;
      if (c.policeHitT > 0) c.policeHitT -= dt;
      if (c.voiceT > 0) c.voiceT -= dt;
      else {
        c.voiceT = g.rng.range(6, 16) * (c.state === 'flee' ? 0.35 : 1);
        g.sound(this.def(c).voice, c.x, c.state === 'flee' ? 0.7 : 0.35);
      }
      if (c.zombie > 0) {
        this.zombieBrain(c, dt);
        continue;
      }
      if (isWorker(c.type) && c.state !== 'limp' && c.state !== 'held' && c.state !== 'burnRun') {
        if (g.workers.brain(c, dt)) continue;
      }
      if (c.type === 'police' && c.state !== 'limp' && c.state !== 'held' && c.state !== 'burnRun') {
        if (this.policeBrain(c, dt)) continue;
      }
      if (c.state === 'flee') {
        c.fleeT -= dt;
        c.dir = c.x > c.fleeX ? 1 : -1;
        if (c.x < regionX0(c.x) + 2.5) c.dir = 1;
        if (c.x > regionX1(c.x) - 2.5) c.dir = -1;
        if (c.fleeT <= 0) c.state = 'wander';
      } else if (c.state === 'wander') {
        this.wander(c, dt);
        if (c.fearPlayerT > 0 && Math.abs(g.player.x - c.x) < 6) this.flee(c, g.player.x, 1.5);
        // fear fire and zombies nearby
        this.hbuf.length = 0;
        g.near(c.x, c.y, 3.2, this.hbuf);
        for (const h of this.hbuf) {
          if (h === c || Math.abs(h.x - c.x) > 3) continue;
          if (h.fx.v[FIRE]! >= FX.fire.burningAt || (h.kind === 'creature' && h.zombie > 0 && !h.dead)) {
            this.flee(c, h.x, 2.5);
            break;
          }
        }
      }
    }
    this.gossip(dt);
    this.doze();
    // reinforcements walk in from the edges
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = g.rng.range(3.5, 7);
      // reinforcements only when there is room (never pop debris to make space for them)
      if (this.civiliansEnabled && this.civilians < CREATURE_TARGET && g.dynamicCount + 6 <= g.quality.q.bodyCap - 20 && regionX0(g.player.x) === 0) {
        // the locals of the section walk in from just off screen
        const o = this.offScreen();
        this.spawn(g.rng.pick(sectionAt(o.x).people), o.x, o.dir);
      }
    }
    if (this.list.some((c) => !c.alive)) this.list = this.list.filter((c) => c.alive);
    // the police come when you are wanted (from the edge closest to you)
    this.copT -= dt;
    if (this.copT <= 0 && this.policeEnabled) {
      this.copT = 2.2;
      const coming = g.travel.coming('police');
      if (this.cops + coming > g.wanted.copsWanted) g.travel.cancel('police', Math.max(0, g.wanted.copsWanted - this.cops));
      else if (this.cops + coming < g.wanted.copsWanted && g.dynamicCount + 6 <= g.quality.q.bodyCap - 10 && !g.prison.inside) {
        const o = this.policeEntry();
        if (o.car) {
          // the squad car drives all the way from the station (it takes the time it takes)
          const st = g.backdrop.doors.find((d) => d.bid === 'police');
          g.travel.send('police', st ? st.doorX : o.x, 'SQUAD CAR!', true);
        } else {
          const c = this.spawn('police', o.x, o.dir);
          if (c) {
            g.sound('hey', c.x, 0.9);
            g.popups.add(COP_LINES[g.rng.int(0, COP_LINES.length - 1)]!, c.x, c.y + 1.4, '#9fc3ff', 0.8, 1.1);
          }
        }
      }
    }
  }

  private gossipT = 25;
  gossips = 0;

  /**
   * Once in a while (every 30-55 s) a calm villager near the wizard says something that is really
   * a hint about a thing he hasn't got yet.
   */
  private gossip(dt: number): void {
    const g = this.g;
    this.gossipT -= dt;
    if (this.gossipT > 0) return;
    this.gossipT = g.rng.range(30, 55);
    const p = g.player;
    if (p.dead || g.wanted.stars > 1 || g.dialog.open) return;
    const who = this.list.find((c) => c.alive && !c.dead && c.type === 'villager' && c.state === 'wander' && c.zombie <= 0 && Math.abs(c.x - p.x) < 9 && sameRegion(c.x, p.x));
    if (!who) return;
    const lines: string[] = [];
    for (const h of HOW) if (!g.inv.has(h.item)) lines.push(...(GOSSIP[itemKey(h.item)] ?? []));
    for (const st of STRAINS) if (!g.inv.potions.has(strainPotion(st.id))) lines.push(WILD_GOSSIP[st.id]!);
    lines.push(g.rng.pick(STEALTH_GOSSIP));
    g.dialog.say('A villager', g.rng.pick(lines));
    g.sound('waaah', who.x, 0.25);
    this.gossips++;
  }

  /** Creatures in the alive area (the loaded street, and the rooms of the wizard's building): what the cap counts. */
  get aliveCount(): number {
    const g = this.g;
    let n = 0;
    for (const c of this.list) if (c.alive && (roomAt(c.x) >= 0 || g.sections.alive(c.x))) n++;
    return n;
  }

  get civilians(): number {
    let n = 0;
    // the street's people (not the police, the workers or the people who live in rooms)
    for (const c of this.list) if (c.alive && c.type !== 'police' && !isWorker(c.type) && !c.stationed) n++;
    // (dozing ones count: they are there, just not simulated)
    return n + this.dozers.length;
  }
  get cops(): number {
    let n = 0;
    for (const c of this.list) if (c.alive && c.type === 'police' && !c.dead && c.zombie <= 0 && c !== this.g.prison.guard) n++;
    return n;
  }
  copT = 2;
  /** off in headless tests that run without creatures */
  policeEnabled = true;

  // ------------------------------------------------------------------ fungus species on creatures

  setGravity(c: Creature, s: number): void {
    const q = Math.round(s * 10) / 10;
    if (q === c.gscale) return;
    c.gscale = q;
    for (const p of c.parts) p.body.setGravityScale(q, true);
  }

  private strainTick(c: Creature, dt: number): void {
    const g = this.g, fu = c.fx.v[FUNGUS]!, R = g.rng;
    const strain = c.fx.strain;
    if (c.gscale !== 1 && (strain !== PUFFBALL || fu < 0.5)) this.setGravity(c, 1);
    if (c.zombie > 0 && (strain !== CORDYCEPS || fu < 0.2)) {
      c.zombie = 0; // cured (fire burns the fungus out)
      c.state = 'wander';
    }
    if (c.root && (strain !== ARMILLAIRE || fu < 0.3)) this.unroot(c);
    if (fu < 0.05) return;
    switch (strain) {
      case CORDYCEPS:
        if (fu >= 0.3 && c.zombie <= 0) {
          c.zombie = 1;
          c.state = 'wander';
          c.enteringFrom = 0;
          g.sound('moan', c.x, 0.7);
          g.popups.add('BRAAAINS…', c.x, c.y + 1.3, '#ffb347', 0.7, 1.2);
        }
        break;
      case PUFFBALL:
        if (fu >= 0.5) {
          // swells up like a balloon and floats away, legs dangling
          this.setGravity(c, 1 - (fu - 0.5) * 2.9);
          if (c.gscale < 0.4) {
            if (c.state !== 'limp') g.sound(this.def(c).voice, c.x, 0.6);
            c.state = 'limp';
            c.limpT = Math.max(c.limpT, 0.6);
            c.panicT = 1;
          }
        }
        break;
      case ARMILLAIRE:
        if (fu >= 0.5 && !c.root && c.state !== 'held') this.rootDown(c);
        if (c.root && R.chance(0.15)) c.dir = R.sign(); // struggles against the roots
        break;
      case MERULE:
        if (fu > 0.4 && R.chance(0.3)) g.particles.emit(P_DROP, c.x + R.range(-0.3, 0.3), c.y, 0, -0.4, 0.8, 0.045, color('#8fc6ff'), -12, 0.2);
        break;
      default:
        break;
    }
  }

  /** The fungus on a creature reached maturity. */
  private matureOn(c: Creature): void {
    const g = this.g;
    const sd = strainDef(c.fx.strain);
    switch (sd.creature) {
      case 'crust':
      case 'zombie':
      case 'rooted':
        this.die(c, 'fungus');
        return;
      case 'ink':
        this.die(c, 'fungus');
        return;
      case 'balloon':
        // POP: a big spore cloud, and down it comes
        g.gases.add('spore', c.x, c.y, 1.8, 6, PUFFBALL, 0.7);
        g.popups.add('POP!', c.x, c.y + 1, '#f4f0e6', 1, 0.9);
        g.sound('pop', c.x, 1);
        g.sound('spore', c.x, 0.8);
        c.fx.v[FUNGUS] = 0;
        this.setGravity(c, 1);
        this.limp(c, 1.5);
        g.chaos.add(4);
        return;
      case 'tinder': {
        // the tinder brackets fall off its back
        const fx = g.scratchFx;
        fx.reset();
        fx.v[FUNGUS] = 0.2;
        fx.strain = AMADOU;
        const pts: number[] = [];
        for (let i = 0; i <= 6; i++) pts.push(Math.cos((i / 6) * Math.PI) * 0.22, Math.sin((i / 6) * Math.PI) * 0.15);
        const { poly } = recenter(convexHull(pts));
        g.createObj('amadou', poly, c.x - c.facing * 0.3, c.y + 0.3, 0, 'bracket', { vx: -c.facing * 1.5, vy: 1.5, fx });
        c.fx.v[FUNGUS] = sd.afterMature;
        return;
      }
    }
  }

  private rootDown(c: Creature): void {
    const g = this.g;
    const t = c.torso;
    const gx = t.x, gy = g.terrain.groundAt(gx);
    const len = Math.max(0.3, (t.y - gy) * 1.02);
    c.root = g.world.createImpulseJoint(RAPIER.JointData.rope(len, { x: 0, y: 0 }, { x: gx, y: gy }), t.body, g.groundBody, true);
    g.popups.add('ROOTED!', c.x, c.y + 1.2, '#d9a326', 0.7, 1);
    g.sound(this.def(c).voice, c.x, 0.7);
  }

  private unroot(c: Creature): void {
    if (!c.root) return;
    if (c.alive) this.g.world.removeImpulseJoint(c.root, true);
    c.root = null;
  }

  /** Cordyceps zombies: shamble after the nearest healthy creature and infect it; in the end, climb. */
  private zombieBrain(c: Creature, dt: number): void {
    const g = this.g;
    const fu = c.fx.v[FUNGUS]!;
    if (c.voiceT <= 0) {
      c.voiceT = g.rng.range(3, 7);
      g.sound('moan', c.x, 0.45);
    }
    if (fu > 0.85) {
      // "summit disease": walk to the highest ground nearby, then stay there
      let bx = c.x, by = -Infinity;
      for (let x = Math.max(regionX0(c.x) + 2, c.x - 10); x <= Math.min(regionX1(c.x) - 2, c.x + 10); x += 1) {
        const y = g.terrain.groundAt(x);
        if (y > by + 0.05) {
          by = y;
          bx = x;
        }
      }
      c.targetX = bx;
      c.dir = Math.abs(bx - c.x) < 0.5 ? 0 : bx > c.x ? 1 : -1;
      return;
    }
    let best: Creature | null = null, bd = 12;
    for (const o of this.list) {
      if (o === c || !o.alive || o.dead || o.zombie > 0) continue;
      const d = Math.abs(o.x - c.x);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    const tx = best ? best.x : Math.abs(g.player.x - c.x) < 9 && sameRegion(g.player.x, c.x) ? g.player.x : c.x + c.facing * 3;
    c.dir = Math.abs(tx - c.x) < 0.3 ? 0 : tx > c.x ? 1 : -1;
    if (best && bd < 0.95 && Math.abs(best.y - c.y) < 1.2) {
      g.fungi.infect(best.fx, FLESH, CORDYCEPS, 0.12);
      if (best.state !== 'flee') this.flee(best, c.x, 2);
      if (g.rng.chance(0.3)) g.sound('moan', c.x, 0.6);
    }
    if (!best && Math.abs(g.player.x - c.x) < 0.9 && Math.abs(g.player.y - c.y) < 1.4 && c.batonCd <= 0 && sameRegion(g.player.x, c.x)) {
      c.batonCd = 1.5;
      g.player.bonk(Math.sign(g.player.x - c.x) || 1);
      g.popups.add('SPORES…', c.x, c.y + 1.3, '#ffb347', 0.7, 1);
    }
    if (c.batonCd > 0) c.batonCd -= dt;
  }

  /**
   * Police: chase the player while you are wanted, baton at close range, shoot from 2 stars on
   * (tasers from 3 stars). When the heat is off they walk back to the edge and leave.
   * Returns true when it handled the creature this tick.
   */
  private policeBrain(c: Creature, dt: number): boolean {
    const g = this.g, R = g.rng;
    // the prison guard just keeps his corridor
    if (c === g.prison.guard) return false;
    if (c.batonCd > 0) c.batonCd -= dt;
    if (c.shootCd > 0) c.shootCd -= dt;
    if (c.tackleCd > 0) c.tackleCd -= dt;
    if (c.sprayCd > 0) c.sprayCd -= dt;
    // the heavy squad (4-5 stars) does not run from fire: it carries extinguishers
    if (g.wanted.stars >= FIREFIGHT_STARS && roomAt(c.x) < 0 === roomAt(g.player.x) < 0) {
      if (c.state === 'flee') {
        c.state = 'wander';
        c.fleeT = 0;
      }
      if (c.sprayCd <= 0) this.spray(c);
    }
    const stars = g.wanted.stars;
    if (stars === 0) {
      // officers stationed indoors (police station) just go about their business
      if (regionX0(c.x) > 0 && c.stationed) return false;
      // an officer who followed you inside walks back out through the door
      const r = roomAt(c.x);
      if (r >= 0) {
        const ex = roomX0(r) + ROOM_EXIT_DX;
        c.state = 'wander';
        c.dir = Math.abs(ex - c.x) < 0.8 ? 0 : Math.sign(ex - c.x);
        const d = g.rooms.building(r);
        if (c.dir === 0 && d) {
          // down the stairs storey by storey, then out of the door
          if (g.rooms.storey(r) > 0) this.teleport(c, g.rooms.arrival(r - 1, 'above'));
          else this.teleport(c, d.doorX);
        }
        return true;
      }
      // off duty: walk away and go back to the station once out of sight
      c.dir = c.x < g.player.x ? -1 : 1;
      if (c.x < 2) c.dir = 1;
      if (c.x > ARENA_W - 2) c.dir = -1;
      c.state = 'wander';
      if (Math.abs(c.x - g.player.x) > 24 || c.x < 1.6 || c.x > ARENA_W - 1.6) this.remove(c);
      return true;
    }
    // panicking (fire nearby, burning) overrides duty
    if (c.state === 'flee' && c.fleeT > 0) return false;
    const p = g.player, st = g.stealth;
    if (!sameRegion(p.x, c.x) && st.sinceSeen > FOLLOW_MEMORY && roomAt(c.x) < 0) {
      // they did not see where he went: search the street around where he was last seen
      this.search(c);
      return true;
    }
    if (!sameRegion(p.x, c.x)) {
      // the wizard went into a building: go to its door, then follow him in
      const door = g.chaseX(c.x);
      const ddx = door - c.x;
      c.state = 'wander';
      c.enteringFrom = 0;
      c.dir = Math.abs(ddx) < 1.2 ? 0 : Math.sign(ddx);
      if (c.dir !== 0 && c.dir !== c.facing && g.time - c.lastTurn > 0.5) this.turn(c);
      if (c.dir === 0) {
        c.doorT += dt;
        const r = roomAt(p.x), cr = roomAt(c.x);
        if (c.doorT > 1.2 && r < 0 && cr >= 0) {
          // the wizard went back out: down the stairs, then out through the street door
          c.doorT = 0;
          const b = g.rooms.building(cr);
          if (g.rooms.storey(cr) > 0) this.teleport(c, g.rooms.arrival(cr - 1, 'above'));
          else if (b) this.teleport(c, b.doorX + 0.8);
          return true;
        }
        if (c.doorT > 1.2 && r >= 0) {
          c.doorT = 0;
          // through the street door into the ground floor, or up / down one storey
          const b = g.rooms.building(r);
          const to = cr < 0 ? (b ? b.room : r) : r > cr ? cr + 1 : cr - 1;
          if (cr >= 0 && to > cr && b && b.burnt >= 0.5) return true; // the stairs have burnt
          g.rooms.build(to);
          this.teleport(c, g.rooms.arrival(to, cr < 0 ? 'street' : to > cr ? 'below' : 'above') + 0.6);
          g.sound('wood', c.x, 0.7);
          g.popups.add(COP_LINES[R.int(0, COP_LINES.length - 1)]!, c.x, c.y + 1.4, '#9fc3ff', 0.8, 1.1);
        }
      } else c.doorT = 0;
      return true;
    }
    const dx = p.x - c.x, dy = p.y - c.y;
    const adx = Math.abs(dx);
    c.state = 'wander';
    c.enteringFrom = 0;
    // he is hidden / out of sight: search where he was last seen
    if (st.concealed || adx > SIGHT) {
      this.search(c);
      return true;
    }
    if (adx < 0.95 && Math.abs(dy) < 1.6) {
      c.dir = 0;
      if (c.facing !== Math.sign(dx) && Math.abs(dx) > 0.1) this.turn(c);
      if (c.batonCd <= 0) {
        c.batonCd = 1.4;
        if (stars >= 2 && p.cuffT <= 0 && R.chance(0.5)) {
          p.cuffT = CUFF_T;
          p.stunT = Math.max(p.stunT, 0.5);
          g.popups.add('CUFFED!', p.x, p.y + 1.3, '#9fc3ff', 1, 1, 'cuffed');
          g.sound('clang', p.x, 0.7);
        } else {
          p.bonk(Math.sign(dx) || 1);
          g.popups.add('BONK!', p.x, p.y + 1.3, '#9fc3ff', 0.8, 0.7);
        }
      }
      return true;
    }
    // a flying tackle
    if (adx < TACKLE_R && adx > 1.2 && Math.abs(dy) < 1.5 && c.tackleCd <= 0 && Math.abs(c.torso.angle) < 0.5) {
      c.tackleCd = R.range(2.5, 4.5);
      if (c.facing !== Math.sign(dx)) this.turn(c);
      const vx = Math.sign(dx) * 8, vy = 3.5;
      for (const q of c.parts) q.body.setLinvel({ x: vx, y: vy }, true);
      g.popups.add(R.chance(0.5) ? 'GOTCHA!' : 'HYAAA!', c.x, c.y + 1.4, '#9fc3ff', 0.8, 0.8);
      return true;
    }
    // keep a little distance to shoot when armed (2+ stars), otherwise close in
    const want = stars >= 2 ? 5 : 0.6;
    c.dir = adx > want ? Math.sign(dx) : adx < want - 2 && stars >= 2 ? -Math.sign(dx) : 0;
    if (c.dir !== 0 && c.dir !== c.facing && g.time - c.lastTurn > 0.5) this.turn(c);
    if (stars >= 2 && adx < 16 && c.shootCd <= 0 && Math.abs(c.torso.angle) < 0.6) {
      c.shootCd = R.range(1.0, 1.8) / (1 + (stars - 2) * 0.25);
      const hx = c.torso.x + c.facing * 0.45, hy = c.torso.y + 0.25;
      const ax = p.x - hx, ay = p.y + 0.2 - hy, l = Math.hypot(ax, ay) || 1;
      if (stars >= 4 && adx > 6 && R.chance(0.22) && Math.sign(ax) === c.facing) {
        // the heavy stuff
        c.shootCd = R.range(3, 5);
        g.policeRocket(c.torso.x + c.facing * 1.1, hy + 0.1, (ax / l) * 20, (ay / l) * 20);
        g.sound('rocket', c.x, 0.9);
        g.popups.add('FIRE IN THE HOLE!', c.x, c.y + 1.4, '#9fc3ff', 0.8, 1);
        return true;
      }
      const w = weaponDef(1);
      const taser = stars >= 3 && R.chance(0.5);
      g.weapons.fire(hx, hy, ax / l, ay / l, { ...w, spread: 0.08, damage: 8 }, 'police', c.torso.body, taser);
      g.sound(taser ? 'taser' : 'gunshot', c.x, 0.6);
      if (R.chance(0.3)) g.popups.add(COP_LINES[R.int(0, COP_LINES.length - 1)]!, c.x, c.y + 1.4, '#9fc3ff', 0.7, 0.9);
    }
    return true;
  }

  /**
   * Extinguisher (police at 4-5 stars): the nearest fire within SPRAY_R (a burning thing, person,
   * the burning ground, a burning building or tree) gets a blast of water.
   */
  spray(c: Creature): void {
    const g = this.g, R = g.rng;
    let tx = 0, ty = 0, best = SPRAY_R;
    for (const o of g.objs) {
      if (!o.alive || o.fx.v[FIRE]! < FX.fire.burningAt) continue;
      const d = Math.abs(o.x - c.x);
      if (d < best && sameRegion(o.x, c.x)) {
        best = d;
        tx = o.x;
        ty = o.y;
      }
    }
    for (const k of this.list) {
      if (!k.alive || k.fx.v[FIRE]! < FX.fire.burningAt) continue;
      const d = Math.abs(k.x - c.x);
      if (d < best && sameRegion(k.x, c.x)) {
        best = d;
        tx = k.x;
        ty = k.y;
      }
    }
    if (g.player.burning && Math.abs(g.player.x - c.x) < best) {
      best = Math.abs(g.player.x - c.x);
      tx = g.player.x;
      ty = g.player.y;
    }
    if (roomAt(c.x) < 0) {
      for (const it of g.backdrop.items) {
        if (it.fire < 0.25) continue;
        const d = Math.abs(it.x - c.x);
        if (d < best) {
          best = d;
          tx = it.x;
          ty = g.terrain.groundAt(it.x) + 2;
        }
      }
      if (best >= SPRAY_R) {
        const gr = g.ground;
        for (let x = c.x - SPRAY_R; x <= c.x + SPRAY_R; x += 0.5) {
          const i = gr.cell(x);
          if (gr.ember[i]! > 0.2 && Math.abs(x - c.x) < best) {
            best = Math.abs(x - c.x);
            tx = x;
            ty = g.terrain.groundAt(x) + 0.4;
          }
        }
      }
    }
    if (best >= SPRAY_R) return;
    c.sprayCd = R.range(1.6, 2.4);
    if (Math.sign(tx - c.x) !== c.facing && Math.abs(tx - c.x) > 0.3) this.turn(c);
    // a water cloud on the fire, and it puts out burning scenery close by
    g.spawnZone(WET, tx, Math.max(ty, g.terrain.groundAt(tx) + 0.4), 3);
    for (const it of g.backdrop.items) {
      if (Math.abs(it.x - tx) > 4) continue;
      it.fire = Math.max(0, it.fire - 0.45);
      it.wet = Math.min(1, it.wet + 0.4);
    }
    const gr = g.ground;
    for (let x = tx - 2.5; x <= tx + 2.5; x += 0.25) gr.ember[gr.cell(x)] = 0;
    gr.add('wet', tx - 2.5, tx + 2.5, 0.4);
    const hx = c.torso.x + c.facing * 0.45, hy = c.torso.y + 0.2;
    const blue = color('#bfe3ff');
    for (let i = 0; i < 16; i++) {
      const k = R.range(0.6, 1.1);
      g.particles.emit(P_DROP, hx, hy, (tx - hx) * k * 1.4 + R.range(-0.6, 0.6), (ty - hy) * k * 1.4 + R.range(1, 3), R.range(0.5, 0.9), R.range(0.06, 0.11), blue, -10, 0.3);
    }
    g.sound('splash', tx, 0.6);
    if (R.chance(0.3)) g.popups.add(R.pick(SPRAY_LINES), c.x, c.y + 1.4, '#9fc3ff', 0.7, 1);
  }

  /** Not seeing the wizard: go to where he was last seen and look around there. */
  private search(c: Creature): void {
    const g = this.g, R = g.rng, st = g.stealth;
    if (Math.abs(c.targetX - st.lastSeenX) > 14) c.targetX = st.lastSeenX;
    const d = c.targetX - c.x;
    if (Math.abs(d) < 0.8) c.targetX = Math.max(1.5, Math.min(ARENA_W - 1.5, st.lastSeenX + R.range(-9, 9)));
    c.dir = Math.abs(d) < 0.8 ? 0 : Math.sign(d);
    if (c.dir !== 0 && c.dir !== c.facing && g.time - c.lastTurn > 0.5) this.turn(c);
    if (R.chance(0.004)) g.popups.add(R.pick(SEARCH_LINES), c.x, c.y + 1.4, '#9fc3ff', 0.6, 1);
  }

  /** Move a whole creature (all its parts) to stand at x (through a door). */
  teleport(c: Creature, x: number): void {
    const g = this.g;
    const gy = Math.max(g.terrain.groundAt(x - 0.5), g.terrain.groundAt(x), g.terrain.groundAt(x + 0.5));
    const dx = x - c.torso.x, dy = gy + c.standH + 0.05 - c.torso.y;
    for (const p of c.parts) {
      const t = p.body.translation();
      p.body.setTranslation({ x: t.x + dx, y: t.y + dy }, true);
      p.body.setLinvel({ x: 0, y: 0 }, true);
      p.body.setAngvel(0, true);
      p.x = t.x + dx;
      p.y = t.y + dy;
    }
    c.x = c.torso.x;
    c.y = c.torso.y;
  }

  /** Blood spray at (x, y) along (dx, dy). */
  blood(x: number, y: number, dx: number, dy: number, n: number, sp: number): void {
    const g = this.g, P = g.particles, R = g.rng, c = color('#b3121b'), c2 = color('#8a0d14');
    for (let i = 0; i < n; i++) {
      const s = R.range(0.3, 1) * sp;
      P.emit(P_BLOOD, x, y, dx * s + R.range(-1.2, 1.2), dy * s + R.range(-0.5, 1.8), R.range(0.6, 1.3), R.range(0.035, 0.075), i % 3 ? c : c2, -16, 0.3);
    }
  }

  /**
   * A bullet or laser hit at (hx, hy) travelling (dx, dy): the hit part jerks, blood sprays out,
   * headshots count two and a half times.
   */
  shot(c: Creature, hurt: number, who: Shooter, part: CreaturePart | null = null, hx = c.x, hy = c.y, dx = 0, dy = 0, bleed = true): void {
    if (!c.alive) return;
    c.hitCd = 0.1;
    if (who === 'police') c.policeHitT = 4;
    const frozen = c.fx.v[FROZEN]! >= 0.5;
    if (part) {
      const m = part.body.mass();
      part.body.applyImpulseAtPoint({ x: dx * 6 * m, y: (dy * 6 + 0.5) * m }, { x: hx, y: hy }, true);
      if (part.role === 'head') hurt *= 2.5;
    }
    if (bleed && !frozen) {
      this.blood(hx, hy, dx, dy, 7, 4);
      this.blood(hx, hy, -dx * 0.4, -dy * 0.4 + 0.3, 3, 2);
    }
    this.damage(c, hurt, 'shot');
    if (who === 'player') {
      g_addCrime(this.g, c, hurt);
      c.fearPlayerT = 6;
    }
    if (!c.dead && this.g.rng.chance(0.35)) this.limp(c, 0.8);
    if (!c.dead && c.type !== 'police') this.flee(c, this.g.player.x, 3);
  }

  /** Sword: cuts creatures in half (a frozen one shatters instead). */
  swordHit(sx: number, sy: number, R: number, dx: number, dy: number): number {
    let hits = 0;
    const g = this.g;
    for (const c of this.list.slice()) {
      if (!c.alive) continue;
      const ox = c.x - sx, oy = c.y - sy, d = Math.hypot(ox, oy);
      if (d > R + 0.4 || (d > 0.3 && (ox * dx + oy * dy) / d < 0.1)) continue;
      hits++;
      if (c.fx.v[FROZEN]! < FX.frozen.brittleAt) {
        g_addCrime(g, c, 60);
        this.sliceInHalf(c, dx, dy);
        continue;
      }
      for (const p of c.parts) {
        const m = p.body.mass();
        p.body.applyImpulse({ x: dx * 7 * m, y: (dy * 5 + 3) * m }, true);
      }
      c.hitCd = 0.25;
      g.weapons.shear(c);
      this.damage(c, 30, 'impact');
      g_addCrime(g, c, 30);
      if (!c.dead) {
        this.limp(c, 1.2);
        c.fleeT = 4;
        c.fleeX = g.player.x;
        c.panicT = 2;
      }
    }
    return hits;
  }

  private wander(c: Creature, dt: number): void {
    const g = this.g;
    if (c.enteringFrom !== 0) {
      c.dir = c.enteringFrom;
      if (Math.abs(c.x - this.g.player.x) < 16 || c.x < 3 || c.x > ARENA_W - 3) c.enteringFrom = 0;
      return;
    }
    c.wanderT -= dt;
    if (c.wanderT <= 0) {
      c.wanderT = g.rng.range(1.5, 4.5);
      const r = g.rng.next();
      c.dir = r < 0.4 ? -1 : r < 0.6 ? 0 : 1;
      if (this.def(c).flock) {
        // flocking: drift towards nearby sheep, keep a little space
        let sx = 0, n = 0, close = 0;
        for (const o of this.list) {
          if (o === c || o.type !== c.type || o.dead || !o.alive) continue;
          const d = o.x - c.x;
          if (Math.abs(d) < 10) {
            sx += o.x;
            n++;
            if (Math.abs(d) < 0.9) close += d > 0 ? -1 : 1;
          }
        }
        if (close !== 0) c.dir = close > 0 ? 1 : -1;
        else if (n > 0) {
          const cx = sx / n;
          if (Math.abs(cx - c.x) > 2.2) c.dir = cx > c.x ? 1 : -1;
        }
      }
    }
    if (c.x < regionX0(c.x) + 3) c.dir = 1;
    if (c.x > regionX1(c.x) - 3) c.dir = -1;
    // blocked? turn around
    const vx = c.torso.body.linvel().x;
    if (c.dir !== 0 && Math.abs(vx) < 0.15) {
      c.blockedT += dt;
      if (c.blockedT > 1.5) {
        c.dir = -c.dir;
        c.blockedT = 0;
        c.wanderT = Math.max(c.wanderT, 2);
      }
    } else c.blockedT = 0;
  }

  flee(c: Creature, fromX: number, t: number): void {
    if (c.dead || c.state === 'limp' || c.state === 'held' || c.state === 'burnRun') {
      c.fleeT = Math.max(c.fleeT, t);
      c.fleeX = fromX;
      return;
    }
    if (c.state !== 'flee') this.scream(c, 0.7);
    c.state = 'flee';
    c.fleeT = Math.max(c.fleeT, t);
    c.fleeX = fromX;
    c.panicT = Math.max(c.panicT, 1.2);
    c.enteringFrom = 0;
  }

  /** A cry of fear / pain: people shriek, animals use their voice (not too often per creature). */
  scream(c: Creature, vol: number): void {
    const g = this.g;
    if (g.time - c.lastScream < 1.1) return;
    c.lastScream = g.time;
    const human = isHuman(c.type);
    g.sound(human ? (g.rng.chance(0.6) ? 'shriek' : this.def(c).voice) : this.def(c).voice, c.x, vol);
  }

  limp(c: Creature, t: number): void {
    if (c.state === 'burnRun' || c.state === 'acidPop' || c.state === 'held') return;
    if (c.state !== 'limp') this.flop(c, 0.6);
    c.state = 'limp';
    c.limpT = Math.max(c.limpT, t);
  }

  /** A comic topple so a limp/dead ragdoll never stays balanced upright. */
  private flop(c: Creature, k: number): void {
    const t = c.torso.body;
    const dir = this.g.rng.sign();
    t.applyImpulse({ x: dir * c.mass * 1.2 * k, y: c.mass * 2.2 * k }, true);
    t.applyTorqueImpulse(-dir * (t.principalInertia() + c.mass * 0.05) * 9 * k, true);
  }

  private visuals(c: Creature): void {
    const g = this.g, P = g.particles, R = g.rng, v = c.fx.v;
    if (v[FIRE]! > 0.2 || c.state === 'burnRun') {
      for (let i = 0; i < 2; i++) P.emit(P_FLAME, c.x + R.range(-0.3, 0.3), c.y + 0.3, R.range(-0.4, 0.4), R.range(1.5, 2.5), R.range(0.25, 0.45), R.range(0.18, 0.3), color(R.chance(0.5) ? '#ffd166' : '#ff8c2a'), 2, 2);
      P.emit(P_SMOKE, c.x, c.y + 0.6, 0, 1, 1, 0.22, color('#6d6562'), 0.5, 1);
    }
    if (v[ACID]! > 0.1 && R.chance(0.7)) P.emit(P_BUBBLE, c.x + R.range(-0.4, 0.4), c.y, 0, 0.7, 0.7, R.range(0.05, 0.1), color('#9be15d'), 0.4, 0.5);
    if (v[FUNGUS]! > 0.4 && R.chance(0.2)) P.emit(P_SPORE, c.head.x, c.head.y + 0.3, R.range(-0.3, 0.3), 0.4, 1.5, 0.05, color('#c9f27b'), 0.3, 0.6);
  }

  // ------------------------------------------------------------------ damage & death

  damage(c: Creature, amount: number, src: DeathKind, scream = true): void {
    if (c.dead || amount <= 0) return;
    // a hit while frozen solid shatters the ice statue
    if ((src === 'impact' || src === 'shot') && c.fx.v[FROZEN]! >= FX.frozen.brittleAt) {
      // frozen solid: a real blow shatters it at once
      amount = amount >= 20 && c.fx.v[FROZEN]! >= 0.8 ? c.hp + 1 : amount * 2;
      src = 'frozen';
    }
    c.hp -= amount;
    c.lastSource = src;
    if (c.type === 'police' && src !== 'impact' && src !== 'shot' && c.policeHitT <= 0) this.g.crime(CRIME.hurtCop * Math.min(1, amount / 40), c.x);
    if (scream && amount > 8) this.g.sound(this.def(c).voice, c.x, 0.8);
    if (c.hp <= 0) {
      if (src === 'fire') {
        if (c.state !== 'burnRun') {
          c.hp = 1;
          c.state = 'burnRun';
          c.stateT = 2.4;
          c.dir = c.facing || 1;
          c.fx.charred = true;
          this.g.sound('scream', c.x, 1);
        }
      } else this.die(c, src);
    }
  }

  /**
   * What a dead creature leaves you: a policeman his pistol (armed police from 2 stars also have
   * grenades, SWAT-level ones from 3 stars an AK-47), the baker his fire potion...
   */
  dropLoot(c: Creature): void {
    if (c.looted) return;
    c.looted = true;
    const g = this.g, inv = g.inv;
    let it = c.carries ?? null;
    if (c.type === 'police') {
      const stars = Math.max(g.wanted.stars, c.armedAt);
      // the more destructive, the harder: pistol from any cop, grenades from armed police (2 stars),
      // the AK-47 from SWAT (3 stars), the rocket launcher only from the heavy squad (4 stars)
      if (stars >= 5 && !inv.tools.has('nuke')) it = { kind: 'tool', id: 'nuke' };
      else if (!inv.weapons.has(PISTOL_I)) it = { kind: 'weapon', i: PISTOL_I };
      else if (stars >= 4 && !inv.weapons.has(ROCKET_I)) it = { kind: 'weapon', i: ROCKET_I };
      else if (stars >= 3 && !inv.weapons.has(AK_I)) it = { kind: 'weapon', i: AK_I };
      else if (stars >= 2 && !inv.tools.has('grenade')) it = { kind: 'tool', id: 'grenade' };
      else if (!it && g.rng.chance(0.5)) it = g.supplies.ammoDrop(c.armedAt >= 3 ? AK_I : PISTOL_I);
      if (!it) return;
    }
    // the workers' keys: the fire truck, the bulldozer
    if (!it && c.type === 'firefighter' && !inv.keys.has('truck')) it = { kind: 'key', id: 'truck' };
    if (!it && c.type === 'builder' && !inv.keys.has('dozer')) it = { kind: 'key', id: 'dozer' };
    if (!it) return;
    g.pickups.add(it, c.x, Math.max(c.y, g.terrain.groundAt(c.x) + 0.5));
  }

  private die(c: Creature, kind: DeathKind): void {
    if (c.dead) return;
    const g = this.g;
    this.dropLoot(c);
    g.stats.deaths++;
    g.chaos.add(10);
    // police shooting each other (or a bystander) is not your crime
    if (c.policeHitT <= 0) g.killed(c);
    const combo = g.combos.kill(c.type);
    if (combo) g.popups.add(combo, c.x, c.y + 1.6, '#ffd166', 1.2, 1.3, 'combo-' + c.type);
    if (kind === 'frozen') {
      c.dead = true;
      c.deathKind = 'frozen';
      this.makeStatue(c, 'ice');
      return;
    }
    if (kind === 'fungus') {
      c.dead = true;
      c.deathKind = 'fungus';
      const mode = strainDef(c.fx.strain).creature;
      if (mode === 'ink') this.inkMelt(c);
      else if (mode === 'zombie' || mode === 'rooted') this.makeStatue(c, 'husk');
      else this.makeStatue(c, 'crust');
      return;
    }
    if (kind === 'acid') {
      c.dead = true;
      c.deathKind = 'acid';
      c.state = 'acidPop';
      c.stateT = 1.1;
      g.sound('sizzle', c.x, 0.7);
      return;
    }
    this.finalDeath(c, kind, true);
  }

  /** Limp ragdoll with X eyes for 3 s, then a puff. */
  private finalDeath(c: Creature, kind: DeathKind, counted: boolean): void {
    const g = this.g;
    this.dropLoot(c);
    c.dead = true;
    c.hp = 0;
    c.deathKind = kind;
    c.state = 'dead';
    c.deathT = 3;
    this.flop(c, 1);
    if (kind === 'elec') c.skeletonT = 0.9;
    if (!counted) {
      if (c.policeHitT <= 0) g.killed(c);
      g.stats.deaths++;
      const combo = g.combos.kill(c.type);
      if (combo) g.popups.add(combo, c.x, c.y + 1.6, '#ffd166', 1.2, 1.3, 'combo-' + c.type);
      g.chaos.add(10);
    }
    g.sound('toot', c.x, 0.9);
  }

  /** One ragdoll -> one corpse object (a single body) that decomposes into bones and humus. */
  private makeCorpse(c: Creature, bones = false): boolean {
    const g = this.g;
    if (!c.alive) return true;
    const snap = this.snapshotHull(c);
    const { poly } = recenter(snap.pts);
    const fx = new EffectState();
    fx.copyFrom(c.fx);
    fx.v[FIRE] = Math.min(fx.v[FIRE]!, 0.2);
    if (bones) {
      fx.reset();
      fx.charred = false;
    }
    const statue: StatueData = { type: c.type, facing: c.facing, parts: snap.parts, kind: 'corpse', strain: c.fx.strain, sporeT: 2, decay: bones ? 1 : 0, bleed: 0, bones };
    const lv = c.torso.body.linvel();
    this.remove(c);
    // a body never vanishes: it is created even when the world is crowded (it replaces 4-6 bodies with one)
    return !!g.createObj('flesh', poly, snap.cx, snap.cy, 0, 'statue', { vx: lv.x * 0.5, vy: lv.y * 0.5, fx, breakCd: 0.6, statue, structure: true });
  }

  /**
   * The sword cuts a creature in two across its body: two corpse halves fly apart, bleeding from
   * the cut. A human splits at the waist (head + arms / legs), an animal front / back.
   */
  sliceInHalf(c: Creature, dx: number, dy: number): void {
    const g = this.g;
    if (!c.alive) return;
    if (!c.dead) {
      g.stats.deaths++;
      g.chaos.add(10);
      g.killed(c);
      const combo = g.combos.kill(c.type);
      if (combo) g.popups.add(combo, c.x, c.y + 1.6, '#ffd166', 1.2, 1.3, 'combo-' + c.type);
    }
    this.dropLoot(c);
    c.dead = true;
    c.hp = 0;
    c.deathKind = 'sliced';
    const T = c.torso;
    const alongX = T.shape === 'box' && T.w > T.h;
    const ca = Math.cos(T.angle), sa = Math.sin(T.angle);
    // the torso's long axis in the world
    const ax = alongX ? ca : -sa, ay = alongX ? sa : ca;
    const L = alongX ? T.w : T.h;
    const tx = T.x, ty = T.y;
    const lv = T.body.linvel();
    const lvx = lv.x, lvy = lv.y;
    const halves: CreaturePart[][] = [[], []];
    for (const p of c.parts) if (p !== T) halves[(p.x - tx) * ax + (p.y - ty) * ay >= 0 ? 0 : 1]!.push(p);
    const descs: { poly: number[]; cx: number; cy: number; statue: StatueData; vx: number; vy: number; sign: number }[] = [];
    for (let k = 0; k < 2; k++) {
      const sign = k === 0 ? 1 : -1;
      // half of the torso box, centred a quarter of the way along the long axis
      const hx = tx + ax * sign * L * 0.25, hy = ty + ay * sign * L * 0.25;
      const wps: WorldPart[] = [{
        role: 'torso', shape: 'box', w: alongX ? T.w / 2 : T.w, h: alongX ? T.h : T.h / 2, r: T.r, x: hx, y: hy, angle: T.angle, side: T.side,
        cut: alongX ? (sign > 0 ? 4 : 3) : sign > 0 ? 2 : 1,
      }];
      for (const p of halves[k]!) wps.push({ role: p.role, shape: p.shape, w: p.w, h: p.h, r: p.r, x: p.x, y: p.y, angle: p.angle, side: p.side });
      const snap = hullOf(wps);
      const { poly } = recenter(snap.pts);
      // where it bleeds from: the middle of the cut, statue-local
      const statue: StatueData = { type: c.type, facing: c.facing, parts: snap.parts, kind: 'corpse', strain: c.fx.strain, sporeT: 2, decay: 0, bleed: 2.5, cutX: tx - snap.cx, cutY: ty - snap.cy };
      // the halves fly apart along the cut and with the blade
      descs.push({ poly, cx: snap.cx, cy: snap.cy, statue, sign, vx: lvx * 0.5 + dx * 2.5 + ax * sign * 1.6, vy: lvy * 0.5 + dy * 2.5 + ay * sign * 1.6 + 1.5 });
    }
    const fxSrc = c.fx;
    this.remove(c);
    let made = 0;
    for (const d of descs) {
      const fx = new EffectState();
      fx.copyFrom(fxSrc);
      if (g.createObj('flesh', d.poly, d.cx, d.cy, 0, 'statue', { vx: d.vx, vy: d.vy, w: d.sign * 3, fx, breakCd: 0.6, statue: d.statue, structure: true })) made++;
    }
    this.blood(tx, ty, dx, dy + 0.5, 22, 5);
    g.ground.add('blood', tx - 0.6, tx + 0.6, made === 0 ? 0.5 : 0.25);
    g.popups.add('SLICED IN HALF!', tx, ty + 1.4, '#ff6b6b', 1.1, 1.1, 'sliced');
    g.sound(this.def(c).voice, tx, 0.9);
    g.sound('soft', tx, 0.8);
    g.shake.add(0.2);
  }

  private snapshotHull(c: Creature): { pts: number[]; parts: StatuePart[]; cx: number; cy: number; a: number } {
    return hullOf(c.parts);
  }

  /**
   * The creature's pose kept as an object: an ice statue (frozen), a brown mérule crust, or a
   * papery fungal husk (cordyceps stalk / armillaire caps) that keeps fruiting and rotting.
   */
  private makeStatue(c: Creature, kind: 'ice' | 'crust' | 'husk'): void {
    const g = this.g;
    const snap = this.snapshotHull(c);
    const { poly } = recenter(snap.pts);
    const strain = c.fx.strain;
    const statue: StatueData = { type: c.type, facing: c.facing, parts: snap.parts, kind, strain, sporeT: 2 };
    const lv = c.torso.body.linvel();
    this.remove(c);
    const fx = new EffectState();
    if (kind === 'ice') fx.v[FROZEN] = 1;
    else {
      // still infected: it fruits (spores) and slowly rots into rotten wood, litter and humus
      fx.strain = strain;
      fx.v[FUNGUS] = kind === 'husk' ? 0.5 : 0.45;
    }
    const mat = kind === 'ice' ? 'ice' : kind === 'crust' ? 'rotwood' : 'husk';
    const o = g.createObj(mat, poly, snap.cx, snap.cy, 0, 'statue', { vx: lv.x * 0.5, vy: lv.y * 0.5, fx, breakCd: 0.6, statue, structure: true });
    if (kind === 'ice') {
      g.iceBurst(snap.cx, snap.cy, 12);
      g.sound('freeze', snap.cx, 1);
    } else {
      const sd = strainDef(strain);
      const c1 = color(sd.cap), c2 = color(sd.light);
      for (let i = 0; i < 20; i++) {
        const a = g.rng.range(0, Math.PI * 2), sp = g.rng.range(0.5, 2.5);
        g.particles.emit(P_SPORE, snap.cx, snap.cy + 0.4, Math.cos(a) * sp, Math.sin(a) * sp + 1, g.rng.range(1, 2), g.rng.range(0.05, 0.1), i % 2 ? c1 : c2, 0.3, 0.8);
      }
      if (strain === CORDYCEPS) g.gases.add('spore', snap.cx, snap.cy + 0.8, 1.2, 5, CORDYCEPS, 0.5);
      g.sound('spore', snap.cx, 0.8);
      g.sound('toot', snap.cx, 0.5);
    }
    if (!o) this.puff(c, kind === 'ice' ? 'frozen' : 'fungus');
  }

  /** Coprin: the creature deliquesces into a puddle of ink (goofy: a blub and the hat floats). */
  private inkMelt(c: Creature): void {
    const g = this.g, R = g.rng;
    const x = c.x, y = c.y;
    const ci = color('#1b1b22');
    for (let i = 0; i < 26; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(0.5, 3.5);
      g.particles.emit(P_INK, x + Math.cos(a) * 0.3, y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 0.5, R.range(0.5, 1.2), R.range(0.05, 0.1), ci, -14, 0.2);
    }
    g.ground.add('ink', x - 1, x + 1, 0.6);
    g.popups.add('BLUB', x, y + 1, '#f4f1ea', 0.8, 1);
    g.sound('blub', x, 0.9);
    this.makeCorpse(c, true);
  }

  /** Despawn puff: wool, feathers, confetti, smoke, bubbles... */
  private puff(c: Creature, kind: DeathKind): void {
    const g = this.g, P = g.particles, R = g.rng;
    const def = this.def(c);
    const x = c.x, y = c.y;
    let type = P_CONFETTI;
    let cols: number[] = [color('#ff595e'), color('#ffca3a'), color('#8ac926'), color('#1982c4'), color('#6a4c93')];
    if (kind === 'acid') {
      type = P_BUBBLE;
      cols = [color('#9be15d'), color('#d4ff7a')];
    } else if (def.puff === 'wool') {
      type = P_WOOL;
      cols = [color('#ffffff'), color('#f1ede2')];
    } else if (def.puff === 'feathers') {
      type = P_FEATHER;
      cols = [color('#ffffff'), color('#f3f0e6')];
    } else if (def.puff === 'smoke') {
      type = P_WOOL;
      cols = [color('#ffffff'), color('#2b2622')];
    }
    if (c.fx.charred) {
      // a burnt creature puffs into ash (which settles)
      type = P_ASH;
      cols = [color('#3b3330'), color('#9a9590')];
    }
    if (kind === 'acid') {
      // dissolved down to bone meal (and a few bones in it)
      g.ground.add('acid', x - 0.6, x + 0.6, 0.15);
      const bone = color('#efe6d6');
      g.ground.addPowder(x - 0.7, x + 0.7, 0.35 + c.mass * 0.01, bone);
      for (let i = 0; i < 3; i++) g.ground.deposit(x + R.range(-0.5, 0.5), bone, L_CHIP);
    }
    if (c.type === 'police' || c.type === 'villager') g.ground.deposit(x, color(this.def(c).colors.accent), L_CONFETTI);
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(1, 5);
      P.emit(type, x, y, Math.cos(a) * sp, Math.sin(a) * sp + 2, R.range(0.9, 1.8), type === P_WOOL ? R.range(0.12, 0.22) : R.range(0.06, 0.12), R.pick(cols), type === P_FEATHER ? -1.5 : type === P_CONFETTI ? -4 : -2, 1.5, a, R.range(-6, 6));
    }
    P.emit(P_RING, x, y, 0, 0, 0.3, 1.2, color('#ffffff'), 0, 0);
    g.sound('pop', x, 0.8);
  }

  // ------------------------------------------------------------------ external events

  onImpact(c: Creature, other: Ent, J: number): void {
    if (!c.alive || c.hitCd > 0) return;
    if (other.kind === 'cpart' && other.creature === c) return;
    const dv = J / c.mass;
    if (dv < 4.5) return;
    c.hitCd = 0.15;
    const dmg = (dv - 4.5) * 7;
    if (other.kind === 'player' && dv < 9) return; // bumping into the player is harmless
    this.damage(c, dmg, 'impact');
    if (!c.dead && dv > 8) {
      this.limp(c, 1 + this.g.rng.range(0, 1));
      c.panicT = 2;
    }
    if (!c.dead) this.flee(c, other.kind === 'obj' ? other.x : c.x - c.facing, 3);
    if (dv > 7) this.g.chaos.add(1);
  }

  onExplosion(x: number, y: number, radius: number, power: number): void {
    for (const c of this.list) {
      if (!c.alive) continue;
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
      if (d < radius * 1.2) {
        const f = 1 - d / (radius * 1.2);
        const nx = d > 1e-3 ? dx / d : 0, ny = d > 1e-3 ? dy / d : 1;
        const dv = Math.min(MAX_DV * 0.6, 16 * f * power);
        for (const p of c.parts) {
          const m = p.body.mass();
          p.body.applyImpulse({ x: nx * dv * m, y: (ny * 0.6 + 0.7) * dv * m }, true);
        }
        c.torso.body.applyTorqueImpulse(this.g.rng.range(-1, 1) * c.mass * 0.4 * f, true);
        c.hitCd = 0.25;
        this.damage(c, 75 * f * f * power + 10 * f, 'impact');
        if (f > 0.5 && this.g.blastFire) c.fx.v[FIRE] = Math.max(c.fx.v[FIRE]!, 0.35);
        if (!c.dead) {
          this.limp(c, 1 + f);
          c.fleeT = 4;
          c.fleeX = x;
        }
      } else if (d < 14 && !c.dead) this.flee(c, x, 3.5);
    }
  }

  hammerHit(hx: number, hy: number, R: number, ux: number, uy: number): number {
    let hits = 0;
    for (const c of this.list) {
      if (!c.alive) continue;
      let inside = false;
      for (const p of c.parts) if (Math.hypot(p.x - hx, p.y - hy) < R + 0.3) inside = true;
      if (!inside) continue;
      hits++;
      for (const p of c.parts) {
        const m = p.body.mass();
        p.body.applyImpulse({ x: ux * 11 * m, y: (uy * 11 + 2) * m }, true);
      }
      c.torso.body.applyTorqueImpulse(-ux * c.mass * 0.5, true);
      c.hitCd = 0.3;
      this.damage(c, 45, 'impact');
      c.fearPlayerT = 8;
      if (!c.dead) {
        this.limp(c, 1.6 + this.g.rng.range(0, 0.4));
        c.fleeT = 4;
        c.fleeX = this.g.player.x;
        c.panicT = 2.5;
      }
      this.g.popups.add('BONK!', c.x, c.y + 1, '#ffffff', 0.8, 0.7);
    }
    return hits;
  }

  onGrab(c: Creature): void {
    if (c.state === 'burnRun' || c.state === 'acidPop') return;
    if (!c.dead) c.state = 'held';
    c.panicT = 3;
    c.fearPlayerT = 10;
    this.g.sound(this.def(c).voice, c.x, 0.8);
  }

  onRelease(c: Creature, vx: number, vy: number): void {
    for (const p of c.parts) p.body.setLinvel({ x: vx, y: vy }, true);
    c.hitCd = 0.1;
    if (!c.dead && c.state === 'held') {
      c.state = 'limp';
      c.limpT = 1.2;
      c.fleeT = 4;
      c.fleeX = this.g.player.x;
    }
  }

  /** For tests: force an effect-specific death. */
  forceKill(c: Creature, kind: DeathKind): void {
    if (kind === 'fire') {
      this.damage(c, c.hp + 1, 'fire');
      return;
    }
    if (kind === 'frozen') c.fx.v[FROZEN] = 1;
    if (kind === 'fungus') {
      c.fx.v[FUNGUS] = 1;
      this.die(c, 'fungus');
      return;
    }
    void MERULE;
    this.damage(c, c.hp + 1, kind === 'impact' ? 'impact' : kind);
  }
}

void P_SMOKE;

/** A creature part in world space (live part or a sliced half). */
interface WorldPart {
  role: CreaturePart['role'];
  shape: 'box' | 'ball';
  w: number; h: number; r: number;
  x: number; y: number; angle: number;
  side: number;
  cut?: number;
}

/** Convex hull of some parts and their poses relative to the hull centre (statues, corpses). */
function hullOf(parts: readonly WorldPart[]): { pts: number[]; parts: StatuePart[]; cx: number; cy: number; a: number } {
  const pts: number[] = [];
  for (const p of parts) {
    const ca = Math.cos(p.angle), sa = Math.sin(p.angle);
    if (p.shape === 'ball') {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        pts.push(p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r);
      }
    } else {
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const lx = (sx * p.w) / 2, ly = (sy * p.h) / 2;
        pts.push(p.x + lx * ca - ly * sa, p.y + lx * sa + ly * ca);
      }
    }
  }
  const hull = convexHull(pts);
  const { cx, cy } = recenter(hull);
  const out: StatuePart[] = parts.map((p) => ({ role: p.role, shape: p.shape, w: p.w, h: p.h, r: p.r, lx: p.x - cx, ly: p.y - cy, la: p.angle, side: p.side, cut: p.cut ?? 0 }));
  return { pts: hull, parts: out, cx, cy, a: 0 };
}

function g_addCrime(g: Game, c: Creature, hurt: number): void {
  g.crime(c.type === 'police' ? CRIME.hurtCop * Math.min(1, hurt / 30) : CRIME.shot, c.x);
}
