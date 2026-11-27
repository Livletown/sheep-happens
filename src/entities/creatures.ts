/**
 * Creatures: articulated ragdolls (4-6 Rapier bodies, revolute joints with limits).
 * While alive, a controller hovers the torso at standing height, applies an uprighting
 * torque and walking forces, and animates the legs with joint motors.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { ARENA_W, CREATURE_CAP, CREATURE_TARGET, DT, G_CREATURE, G_GROUND, G_OBJ, G_PLAYER, G_PROJ, KILL_Y, groups, MAX_DV } from '../core/config';
import { clamp, finite, wrapAngle } from '../core/math';
import { CREATURES, CREATURE_TYPES, type CreatureDef } from '../data/creatures';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC, FX } from '../data/effects';
import { MATERIALS } from '../data/materials';
import { EffectState, EffectEvents } from '../effects/state';
import { tickEffects } from '../effects/tick';
import { convexHull, recenter } from '../fracture/geometry';
import { color, P_CONFETTI, P_FEATHER, P_WOOL, P_SMOKE, P_FLAME, P_BUBBLE, P_SPORE, P_RING } from '../fx/particles';
import type { Game } from '../game';
import type { Creature, CreaturePart, CreatureType, DeathKind, Ent, StatueData, StatuePart } from './types';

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

  spawnInitial(): void {
    const n = 9;
    const R = this.g.rng;
    let tries = 0;
    for (let i = 0; i < n && tries < 200; tries++) {
      const x = R.range(16, ARENA_W - 5);
      if (this.g.terrain.sites.some((s) => x > s.x0 - 0.3 && x < s.x1 + 0.3)) continue;
      if (this.list.some((c) => Math.abs(c.x - x) < 1.6)) continue;
      if (this.spawn(this.pickType(), x, 0)) i++;
    }
  }

  pickType(): CreatureType {
    const R = this.g.rng;
    let total = 0;
    for (const t of CREATURE_TYPES) total += CREATURES[t].weight;
    let r = R.range(0, total);
    for (const t of CREATURE_TYPES) {
      r -= CREATURES[t].weight;
      if (r <= 0) return t;
    }
    return 'sheep';
  }

  spawn(type: CreatureType, x: number, enteringFrom: number): Creature | null {
    const g = this.g;
    if (this.list.length >= CREATURE_CAP) return null;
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
      mass: 0, standH, x, y: ty, elecStamp: 0, hitCd: 0.5, born: g.time, voiceT: g.rng.range(2, 8), deathT: 0, heldBy: 0, enteringFrom, lastTurn: -10, blockedT: 0,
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
      if (!active) {
        this.motors(c, false, 0);
        continue;
      }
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
        const sp = c.state === 'flee' || c.state === 'burnRun' ? def.fleeSpeed * (c.state === 'burnRun' ? 1.25 : 1) : def.speed;
        speed = c.dir * sp * (c.fx.v[FUNGUS]! > 0.5 ? 0.6 : 1);
        const acc = supported ? 14 : 2.5;
        const dvx = clamp(speed - v.x, -acc * dt, acc * dt);
        t.applyImpulse({ x: m * dvx, y: 0 }, true);
        if (c.dir !== 0 && c.dir !== c.facing && supported && Math.abs(a) < 0.5 && g.time - c.lastTurn > 0.7) this.turn(c);
      }
      this.motors(c, !frozen, frozen ? 0 : Math.abs(v.x));
    }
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
        j.configureMotorPosition(0, 0, 0.02);
        continue;
      }
      if (p.role === 'leg') {
        const tgt = speed > 0.2 ? Math.sin(c.phase + (p.side > 0 ? Math.PI : 0)) * 0.55 : 0;
        j.configureMotorPosition(tgt, 6, 0.5);
      } else if (p.role === 'arm') {
        const tgt = panic ? Math.sin(g.time * 17 + p.side * 1.7 + c.id) * 2.2 : Math.sin(c.phase + (p.side > 0 ? 0 : Math.PI)) * 0.4 * Math.min(1, speed);
        j.configureMotorPosition(tgt, 2.5, 0.15);
      } else if (p.role === 'head') {
        const tgt = c.fx.v[FUNGUS]! > 0.5 ? Math.sin(g.time * 4 + c.id) * 0.35 : 0;
        j.configureMotorPosition(tgt, 4, 0.3);
      }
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
      if (c.y < KILL_Y || c.x < -3 || c.x > ARENA_W + 3) {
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
        if (g.rng.chance(dt * 1.5)) c.dir = -c.dir || 1;
        if (c.stateT <= 0) {
          c.fx.charred = true;
          this.finalDeath(c, 'fire', false);
        }
      } else if (c.state === 'acidPop') {
        c.stateT -= dt;
        if (c.stateT <= 0) {
          this.puff(c, 'acid');
          this.remove(c);
          anyRemoved = true;
          continue;
        }
      }
      if (c.dead && c.state !== 'acidPop') {
        c.deathT -= dt;
        if (c.deathT <= 0) {
          this.puff(c, c.deathKind);
          this.remove(c);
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
      if (v[0]! + v[1]! + v[2]! + v[3]! + v[4]! + v[5]! > 0) {
        const elecBefore = v[ELEC]!;
        ev.reset();
        tickEffects(c.fx, FLESH, 1, dt, ev);
        if (!c.dead) {
          if (v[FIRE]! > 0.05) this.damage(c, 11 * v[FIRE]! * dt, 'fire', false);
          if (v[ACID]! > 0.05) this.damage(c, 18 * v[ACID]! * dt, 'acid', false);
          if (v[FROZEN]! >= 0.8) this.damage(c, 12 * dt, 'frozen', false);
          if (v[FUNGUS]! > 0.05) this.damage(c, 2.5 * v[FUNGUS]! * dt, 'fungus', false);
          if (elecBefore >= 0.3 && c.hitCd <= 0) {
            c.hitCd = 0.45;
            c.skeletonT = 0.25;
            this.damage(c, 30 * elecBefore, 'elec', false);
            if (!c.dead) this.limp(c, 0.9);
            g.sound('zap', c.x, 0.6);
          }
          if (ev.rot && !c.dead) this.die(c, 'fungus');
          if (v[FIRE]! > 0.3 && c.state === 'wander') this.flee(c, c.x - c.facing, 2);
        }
        if (ev.steam) g.steam(c.x, c.y + 0.4);
        this.visuals(c);
      }
      if (c.dead) continue;
      // brain
      if (c.fearPlayerT > 0) c.fearPlayerT -= dt;
      if (c.voiceT > 0) c.voiceT -= dt;
      else {
        c.voiceT = g.rng.range(6, 16) * (c.state === 'flee' ? 0.35 : 1);
        g.sound(this.def(c).voice, c.x, c.state === 'flee' ? 0.7 : 0.35);
      }
      if (c.state === 'flee') {
        c.fleeT -= dt;
        c.dir = c.x > c.fleeX ? 1 : -1;
        if (c.x < 2.5) c.dir = 1;
        if (c.x > ARENA_W - 2.5) c.dir = -1;
        if (c.fleeT <= 0) c.state = 'wander';
      } else if (c.state === 'wander') {
        this.wander(c, dt);
        if (c.fearPlayerT > 0 && Math.abs(g.player.x - c.x) < 6) this.flee(c, g.player.x, 1.5);
        // fear fire nearby
        this.hbuf.length = 0;
        if (g.burningCount > 0) g.near(c.x, c.y, 3, this.hbuf);
        for (const h of this.hbuf) {
          if (h !== c && h.fx.v[FIRE]! >= FX.fire.burningAt && Math.abs(h.x - c.x) < 3) {
            this.flee(c, h.x, 2.5);
            break;
          }
        }
      }
    }
    // reinforcements walk in from the edges
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = g.rng.range(3.5, 7);
      // reinforcements only when there is room (never pop debris to make space for them)
      if (this.list.length < CREATURE_TARGET && g.dynamicCount + 6 <= g.quality.q.bodyCap - 20) {
        const left = g.rng.chance(0.5);
        this.spawn(this.pickType(), left ? 1.4 : ARENA_W - 1.4, left ? 1 : -1);
      }
    }
  }

  private wander(c: Creature, dt: number): void {
    const g = this.g;
    if (c.enteringFrom !== 0) {
      c.dir = c.enteringFrom;
      if (c.x > 7 && c.x < ARENA_W - 7) c.enteringFrom = 0;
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
    if (c.x < 3) c.dir = 1;
    if (c.x > ARENA_W - 3) c.dir = -1;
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
    if (c.state !== 'flee') this.g.sound(this.def(c).voice, c.x, 0.6);
    c.state = 'flee';
    c.fleeT = Math.max(c.fleeT, t);
    c.fleeX = fromX;
    c.panicT = Math.max(c.panicT, 1.2);
    c.enteringFrom = 0;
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
    if (src === 'impact' && c.fx.v[FROZEN]! >= FX.frozen.brittleAt) {
      amount *= 2;
      src = 'frozen';
    }
    c.hp -= amount;
    c.lastSource = src;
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

  private die(c: Creature, kind: DeathKind): void {
    if (c.dead) return;
    const g = this.g;
    g.stats.deaths++;
    g.chaos.add(10);
    const combo = g.combos.kill(c.type);
    if (combo) g.popups.add(combo, c.x, c.y + 1.6, '#ffd166', 1.2, 1.3, 'combo-' + c.type);
    if (kind === 'frozen') {
      c.dead = true;
      c.deathKind = 'frozen';
      this.makeStatue(c);
      return;
    }
    if (kind === 'fungus') {
      c.dead = true;
      c.deathKind = 'fungus';
      this.makeMushroom(c);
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
    c.dead = true;
    c.hp = 0;
    c.deathKind = kind;
    c.state = 'dead';
    c.deathT = 3;
    this.flop(c, 1);
    if (kind === 'elec') c.skeletonT = 0.9;
    if (!counted) {
      g.stats.deaths++;
      const combo = g.combos.kill(c.type);
      if (combo) g.popups.add(combo, c.x, c.y + 1.6, '#ffd166', 1.2, 1.3, 'combo-' + c.type);
      g.chaos.add(10);
    }
    g.sound('toot', c.x, 0.9);
  }

  private snapshotHull(c: Creature): { pts: number[]; parts: StatuePart[]; cx: number; cy: number; a: number } {
    const pts: number[] = [];
    for (const p of c.parts) {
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
    const parts: StatuePart[] = c.parts.map((p) => ({ role: p.role, shape: p.shape, w: p.w, h: p.h, r: p.r, lx: p.x - cx, ly: p.y - cy, la: p.angle, side: p.side }));
    return { pts: hull, parts, cx, cy, a: 0 };
  }

  private makeStatue(c: Creature): void {
    const g = this.g;
    const snap = this.snapshotHull(c);
    const { poly } = recenter(snap.pts);
    const statue: StatueData = { type: c.type, facing: c.facing, parts: snap.parts };
    const lv = c.torso.body.linvel();
    this.remove(c);
    const fx = new EffectState();
    fx.v[FROZEN] = 1;
    const o = g.createObj('ice', poly, snap.cx, snap.cy, 0, 'statue', { vx: lv.x * 0.5, vy: lv.y * 0.5, fx, breakCd: 0.6, statue });
    g.iceBurst(snap.cx, snap.cy, 12);
    g.sound('freeze', snap.cx, 1);
    if (!o) this.puff(c, 'frozen');
  }

  private makeMushroom(c: Creature): void {
    const g = this.g;
    const x = c.x, y = c.y;
    this.remove(c);
    // giant mushroom silhouette: a convex dome hull (stem drawn inside)
    const pts: number[] = [];
    const W = 0.85, H = 1.5;
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI;
      pts.push(Math.cos(a) * W, 0.75 + Math.sin(a) * 0.65);
    }
    pts.push(-0.3, 0, 0.3, 0);
    const hull = convexHull(pts);
    const { poly, cx, cy } = recenter(hull);
    const gy = g.terrain.groundAt(x);
    void H;
    g.createObj('mushroom', poly, x, Math.max(gy + 0.02, y - c.standH) + cy, 0, 'mushroom', { breakCd: 1 });
    void cx;
    const c1 = color('#b388eb'), c2 = color('#c9f27b');
    for (let i = 0; i < 24; i++) {
      const a = g.rng.range(0, Math.PI * 2), sp = g.rng.range(0.5, 3);
      g.particles.emit(P_SPORE, x, y + 0.5, Math.cos(a) * sp, Math.sin(a) * sp + 1, g.rng.range(1, 2), g.rng.range(0.05, 0.1), i % 2 ? c1 : c2, 0.3, 0.8);
    }
    g.sound('spore', x, 0.8);
    g.sound('toot', x, 0.6);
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
    if (c.fx.charred) cols = [color('#3b3330'), color('#5b5552')];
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
        if (f > 0.5) c.fx.v[FIRE] = Math.max(c.fx.v[FIRE]!, 0.35);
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
    this.damage(c, c.hp + 1, kind === 'impact' ? 'impact' : kind);
  }
}

void P_SMOKE;
