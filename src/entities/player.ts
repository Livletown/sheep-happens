import RAPIER from '@dimforge/rapier2d-compat';
import { PLAYER_SPEED, PLAYER_BURN_SPEED, PLAYER_JUMP_V, G_PLAYER, G_GROUND, G_OBJ, G_CREATURE, groups, KILL_Y, DT } from '../core/config';
import { WORLD_W, regionX0, regionX1 } from '../core/world';
import { clamp, finite } from '../core/math';
import { JumpLogic } from './jump';
import type { Game } from '../game';
import { color, P_FLAME, P_SMOKE, P_DOT, P_ASH, P_POWDER, P_BLOOD, P_SPORE, P_RING, P_BUBBLE } from '../fx/particles';
import { EffectState } from '../effects/state';
import { FIRE, ACID, WET, FROZEN, ELEC } from '../data/effects';

const HALF = 0.42, RADIUS = 0.33;

export type PlayerDeath = 'fire' | 'acid' | 'frozen' | 'elec' | 'blast' | 'stung' | 'shot' | 'eaten';
export const PLAYER_HP = 100;
/** seconds lying there before a mushroom grows him back */
export const RESPAWN_T = 3;
/** burning: HP per second, and how long a fire on him lasts (refreshed by fire) */
export const FIRE_DPS = 11;
export const FIRE_T = 3;
/** speed while handcuffed */
export const CUFF_SLOW = 0.4;
/** a police bullet (they shoot to kill now; he sprouts back) */
export const POLICE_BULLET = 7;
const DEATH_TEXT: Record<PlayerDeath, string> = { fire: 'TOASTED!', acid: 'DISSOLVED!', frozen: 'FROZEN SOLID!', elec: 'FRIED!', blast: 'KABOOM!', stung: 'STUNG TO DEATH!', shot: 'SHOT DOWN!', eaten: 'EATEN BY THE SEWER GATOR!' };

/**
 * The mushroom wizard: rotation-locked capsule with coyote time and jump buffering. He is hurt by
 * his own fire, acid, frost, lightning and explosions (never by mushrooms), dies, and a mushroom
 * grows him back where he fell a few seconds later. Police only push, bonk and taze him.
 */
export class Player {
  readonly body: RAPIER.RigidBody;
  readonly col: RAPIER.Collider;
  readonly jump = new JumpLogic();
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  facing = 1;
  grounded = false;
  fireT = 0;
  stunT = 0;
  /** found the golden mushroom (a golden hat) */
  golden = false;
  /** handcuffed by a policeman: slow, no jumping, no tools */
  cuffT = 0;
  /** caught in a bear trap: can't move */
  trapT = 0;
  runPhase = 0;
  throwAnim = 0;
  squash = 0;
  private prevJump = false;
  private jumpCut = false;
  private wasGrounded = false;
  private rayFilter = groups(G_PLAYER, G_GROUND | G_OBJ | G_CREATURE);
  jumps = 0;
  pvx = 0;
  pvy = 0;
  /** tools unusable (baton hit, taser) */
  toolLock = 0;
  /** slipperiness of the ground underfoot (ice, soap, ink) */
  slip = 0;
  /** the bird nesting in the hat: >0 while it has flown off (seconds until it is back) */
  birdAway = 0;
  /** bird position while flying (world) */
  birdX = 0;
  birdY = 0;
  /** hat tip swing (drawing) */
  hatSwing = 0;
  hatSwingV = 0;
  /** shocked (taser) visual timer */
  shockT = 0;
  hp = PLAYER_HP;
  dead = false;
  deadT = 0;
  deathKind: PlayerDeath = 'blast';
  deaths = 0;
  /** seconds since the last damage (regeneration starts after a while) */
  hurtT = 99;
  /** red flash when hurt (drawing) */
  hurtFlash = 0;
  /** invulnerable right after sprouting back */
  graceT = 0;
  /** test hook: never dies */
  god = false;
  /** acid, frost, lightning and wetness on the wizard (fire is fireT; mushrooms never take) */
  readonly fx = new EffectState();

  constructor(private g: Game, x: number, y: number) {
    this.x = x;
    this.y = y;
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y).lockRotations().setCanSleep(false).setLinearDamping(0).setCcdEnabled(true);
    this.body = g.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.capsule(HALF, RADIUS).setFriction(0).setDensity(1.4).setRestitution(0)
      .setCollisionGroups(groups(G_PLAYER, G_GROUND | G_OBJ | G_CREATURE));
    this.col = g.world.createCollider(cd, this.body);
    g.owner.set(this.col.handle, { kind: 'player' });
    g.dynamicCount++;
  }

  get burning(): boolean {
    return this.fireT > 0;
  }
  ignite(): void {
    if (this.dead || this.graceT > 0 || this.fx.v[WET]! > 0.35) return;
    if (this.fireT <= 0) {
      this.g.sound('scream', this.x, 0.5);
      this.scareBird();
    }
    this.fireT = FIRE_T;
  }
  extinguish(): void {
    if (this.fireT > 0) this.g.steam(this.x, this.y + 0.6);
    this.fireT = 0;
    this.fx.v[WET] = Math.max(this.fx.v[WET]!, 0.5);
  }

  /** Standing in one of his own potion clouds (10 Hz). Mushroom clouds do nothing to him. */
  zoneHit(eff: number, perTick: number): void {
    if (this.dead) return;
    const v = this.fx.v;
    if (eff === FIRE) this.ignite();
    else if (eff === WET) this.extinguish();
    else if (eff === ACID) v[ACID] = Math.min(1, v[ACID]! + perTick * 0.8);
    else if (eff === FROZEN) {
      v[FROZEN] = Math.min(1, v[FROZEN]! + perTick * (this.burning ? 0.1 : 0.3));
      if (this.burning) this.extinguish();
    } else if (eff === ELEC) v[ELEC] = Math.min(1, Math.max(v[ELEC]!, v[WET]! > 0.2 ? 0.9 : 0.6));
  }

  hurt(amount: number, kind: PlayerDeath): void {
    if (this.dead || this.god || this.graceT > 0 || !(amount > 0)) return;
    this.hp -= amount;
    this.hurtT = 0;
    this.hurtFlash = Math.min(1, this.hurtFlash + amount / 25);
    if (this.hp <= 0) this.die(kind);
  }

  private die(kind: PlayerDeath): void {
    const g = this.g;
    this.hp = 0;
    this.dead = true;
    this.deadT = RESPAWN_T;
    this.deathKind = kind;
    this.deaths++;
    this.toolLock = RESPAWN_T + 0.3;
    g.aimCancel();
    g.weapons.triggerUp();
    if (g.grab) g.grabEnd(0, 0);
    // he keels over
    this.body.lockRotations(false, true);
    this.body.setAngvel(-this.facing * 5.5, true);
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + this.facing * 1.2, y: v.y + 1.5 }, true);
    g.popups.add(DEATH_TEXT[kind], this.x, this.y + 1.6, '#ff8a7a', 1.3, 1.6, 'player-death');
    g.sound('scream', this.x, 1);
    g.shake.add(0.3);
    g.chaos.add(8);
    // the police lose interest in a dead wizard
    g.wanted.forgive(0.5);
    this.scareBird();
    if (kind === 'blast') this.bleed(18, 0, 3);
    if (kind === 'frozen') g.iceBurst(this.x, this.y, 10);
  }

  /** Blood spray from the wizard. */
  bleed(n: number, dx: number, sp: number): void {
    const P = this.g.particles, R = this.g.rng, c = color('#b3121b');
    for (let i = 0; i < n; i++) P.emit(P_BLOOD, this.x + R.range(-0.2, 0.2), this.y + R.range(0, 0.5), dx * sp + R.range(-sp, sp), R.range(1, sp + 1), R.range(0.6, 1.2), R.range(0.04, 0.08), c, -16, 0.3);
  }

  /** What is left of the old body when he sprouts back: nothing vanishes. */
  private remains(): void {
    const g = this.g, P = g.particles, R = g.rng;
    const x = this.x, y = this.y;
    switch (this.deathKind) {
      case 'fire':
      case 'elec': {
        const c1 = color('#3b3330'), c2 = color('#9a9590');
        for (let i = 0; i < 26; i++) P.emit(P_ASH, x + R.range(-0.3, 0.3), y + R.range(-0.4, 0.6), R.range(-1, 1), R.range(0.2, 1.5), R.range(1, 2), R.range(0.04, 0.08), i % 2 ? c1 : c2, -5, 1.4);
        g.ground.add('ash', x - 0.5, x + 0.5, 0.35);
        break;
      }
      case 'acid': {
        const c = color('#efe6d6');
        for (let i = 0; i < 20; i++) P.emit(P_POWDER, x + R.range(-0.3, 0.3), y + R.range(-0.4, 0.4), R.range(-1, 1), R.range(0, 1), R.range(0.5, 1.2), R.range(0.03, 0.06), c, -10, 1);
        g.ground.addPowder(x - 0.5, x + 0.5, 0.3, c);
        g.ground.add('acid', x - 0.5, x + 0.5, 0.2);
        break;
      }
      case 'frozen':
        g.iceBurst(x, y, 18);
        g.ground.add('ice', x - 0.6, x + 0.6, 0.3);
        g.sound('glass', x, 1);
        break;
      case 'blast':
        g.ground.add('blood', x - 0.5, x + 0.5, 0.4);
        break;
    }
  }

  /** A mushroom grows the wizard back where he fell. */
  private revive(): void {
    const g = this.g, P = g.particles, R = g.rng;
    this.remains();
    this.body.setRotation(0, true);
    this.body.setAngvel(0, true);
    this.body.lockRotations(true, true);
    this.dead = false;
    this.hp = PLAYER_HP;
    this.fireT = 0;
    this.fx.reset();
    this.toolLock = 0;
    this.stunT = 0;
    this.cuffT = 0;
    this.trapT = 0;
    this.graceT = 1.5;
    this.hurtT = 99;
    this.respawn(this.x);
    const c1 = color('#e2453c'), c2 = color('#fff4e2');
    for (let i = 0; i < 24; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(0.5, 3);
      P.emit(P_SPORE, this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp + 1, R.range(0.8, 1.5), R.range(0.05, 0.1), i % 2 ? c1 : c2, 0.3, 0.8);
    }
    P.emit(P_RING, this.x, this.y, 0, 0, 0.35, 1.4, color('#fff4e2'), 0, 0);
    g.popups.add('SPROUTED BACK!', this.x, this.y + 1.6, '#ffd166', 0.9, 1.2, 'player-death');
    g.sound('spore', this.x, 0.9);
    g.sound('pop', this.x, 0.8);
  }

  /** 10 Hz: his own effects hurt him; health comes back when nothing has hurt him for a while. */
  effectTick(dt: number): void {
    const v = this.fx.v, g = this.g;
    if (this.dead) return;
    this.hurtT += dt;
    if (this.fireT > 0) {
      // burning is deadly: run to water!
      this.hurt(FIRE_DPS * dt, 'fire');
      if (v[WET]! > 0.35) this.extinguish();
    }
    if (v[ACID]! > 0.03) {
      this.hurt(34 * v[ACID]! * dt, 'acid');
      if (g.rng.chance(0.6)) g.particles.emit(P_BUBBLE, this.x + g.rng.range(-0.3, 0.3), this.y + g.rng.range(-0.4, 0.5), 0, 0.7, 0.7, g.rng.range(0.05, 0.1), color('#9be15d'), 0.4, 0.5);
      v[ACID] = Math.max(0, v[ACID]! - (0.12 + v[WET]! * 0.4) * dt);
    }
    if (v[FROZEN]! > 0.03) {
      if (this.burning) v[FROZEN] = Math.max(0, v[FROZEN]! - 0.6 * dt);
      if (v[FROZEN]! >= 0.95) this.hurt(PLAYER_HP * 2, 'frozen');
      else if (v[FROZEN]! > 0.6) this.hurt(6 * dt, 'frozen');
      v[FROZEN] = Math.max(0, v[FROZEN]! - 0.05 * dt);
    }
    if (v[ELEC]! >= 0.3) {
      this.hurt(40 * v[ELEC]! * (v[WET]! > 0.2 ? 1.6 : 1), 'elec');
      this.shockT = 0.5;
      this.toolLock = Math.max(this.toolLock, 0.5);
      g.sound('zap', this.x, 0.6);
      v[ELEC] = 0;
    }
    if (v[WET]! > 0) v[WET] = Math.max(0, v[WET]! - 0.04 * dt);
    if (this.hurtT > 3 && this.hp < PLAYER_HP) this.hp = Math.min(PLAYER_HP, this.hp + 10 * dt);
  }

  /** Frost slows him down. */
  get frozenSlow(): number {
    return 1 - Math.min(0.85, this.fx.v[FROZEN]! * 0.9);
  }
  recoil(dvx: number): void {
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + dvx, y: v.y }, true);
  }

  private groundCheck(): boolean {
    const w = this.g.world, ray = this.g.ray;
    const maxToi = HALF + RADIUS + 0.12;
    for (const ox of [-0.2, 0, 0.2]) {
      ray.origin.x = this.x + ox;
      ray.origin.y = this.y;
      ray.dir.x = 0;
      ray.dir.y = -1;
      const hit = w.castRay(ray, maxToi, true, undefined, this.rayFilter, this.col, this.body);
      if (hit && hit.timeOfImpact <= maxToi) return true;
    }
    return false;
  }

  preStep(dt: number): void {
    const g = this.g, inp = g.input;
    const v = this.body.linvel();
    this.grounded = this.groundCheck();
    const pressed = inp.jump && !this.prevJump;
    this.prevJump = inp.jump;
    let vx = v.x, vy = v.y;
    if (this.jump.update(dt, this.grounded, pressed && !this.dead && this.fx.v[FROZEN]! < 0.8 && this.cuffT <= 0 && this.trapT <= 0)) {
      vy = PLAYER_JUMP_V;
      this.jumpCut = false;
      this.jumps++;
      this.squash = -0.25;
      this.dust(4);
    }
    // variable jump height
    if (!inp.jump && vy > 3 && !this.jumpCut && !this.grounded) {
      vy *= 0.55;
      this.jumpCut = true;
    }
    if (this.dead) {
      // a limp body: no control, just friction on the ground
      if (this.grounded) vx *= 0.9;
      // make sure he ends up lying down, not balanced on his head
      const a = this.body.rotation();
      if (Math.abs(Math.sin(a)) < 0.9 && Math.abs(this.body.angvel()) < 1) this.body.setAngvel((Math.sin(a) >= 0 ? 1 : -1) * 3, true);
      this.body.setLinvel({ x: clamp(vx, -40, 40), y: clamp(vy, -45, 45) }, true);
      return;
    }
    const speed = (this.burning ? PLAYER_BURN_SPEED : PLAYER_SPEED) * this.frozenSlow;
    let move = clamp(inp.moveX, -1, 1);
    // a burning player runs around a bit on their own
    if (this.burning && Math.abs(move) < 0.1) move = this.facing * 0.6;
    const target = this.trapT > 0 ? 0 : move * speed * (this.cuffT > 0 ? CUFF_SLOW : 1);
    let accel = this.grounded ? 70 * (1 - 0.9 * this.slip) : 28;
    if (this.stunT > 0) {
      this.stunT -= dt;
      accel *= 0.12;
    }
    const dv = clamp(target - vx, -accel * dt, accel * dt);
    if (Math.abs(move) > 0.05 || this.grounded || this.stunT <= 0) vx += dv;
    if (Math.abs(move) > 0.1 && !g.aimActive && !g.swing.active) this.facing = move > 0 ? 1 : -1;
    this.body.setLinvel({ x: clamp(vx, -40, 40), y: clamp(vy, -45, 45) }, true);
  }

  postStep(dt: number): void {
    const t = this.body.translation();
    const v = this.body.linvel();
    if (!finite(t.x) || !finite(t.y) || !finite(v.x) || !finite(v.y)) {
      this.respawn();
      return;
    }
    this.x = t.x;
    this.y = t.y;
    this.vx = v.x;
    this.vy = v.y;
    if (this.y < KILL_Y || this.x < -2 || this.x > WORLD_W + 2) this.respawn();
    if (this.grounded && !this.wasGrounded && v.y < -6) {
      this.squash = 0.3;
      this.dust(5);
    }
    this.wasGrounded = this.grounded;
    this.squash *= Math.pow(0.0005, dt);
    if (this.throwAnim > 0) this.throwAnim -= dt;
    if (this.toolLock > 0) this.toolLock -= dt;
    if (this.shockT > 0) this.shockT -= dt;
    if (this.trapT > 0) this.trapT -= dt;
    if (this.cuffT > 0) {
      this.cuffT -= dt;
      this.toolLock = Math.max(this.toolLock, 0.1);
    }
    if (this.graceT > 0) this.graceT -= dt;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    if (this.dead) {
      this.deadT -= dt;
      const R = this.g.rng;
      if ((this.deathKind === 'fire' || this.deathKind === 'elec') && R.chance(0.3)) this.g.particles.emit(P_SMOKE, this.x, this.y + 0.3, 0, 1, 1, 0.2, color('#4a4442'), 0.5, 1);
      if (this.deathKind === 'acid' && R.chance(0.5)) this.g.particles.emit(P_BUBBLE, this.x + R.range(-0.4, 0.4), this.y, 0, 0.7, 0.7, R.range(0.05, 0.1), color('#9be15d'), 0.4, 0.5);
      if (this.deathKind === 'blast' && R.chance(0.15)) this.bleed(1, 0, 1);
      if (this.deadT <= 0) this.revive();
    }
    this.stepBird(dt);
    // floppy hat: a damped spring driven by acceleration
    this.hatSwingV += (-(this.vx - this.pvx) * 0.9 - this.hatSwing * 60 - this.hatSwingV * 7) * dt;
    this.hatSwing = Math.max(-0.9, Math.min(0.9, this.hatSwing + this.hatSwingV * dt));
    this.runPhase += Math.abs(this.vx) * dt * 2.2;
    if (this.fireT > 0) {
      this.fireT -= dt;
      const P = this.g.particles, R = this.g.rng;
      if (R.chance(0.5)) P.emit(P_FLAME, this.x + R.range(-0.15, 0.15), this.y + 0.75, R.range(-0.4, 0.4) - this.vx * 0.2, R.range(1.5, 3), R.range(0.2, 0.4), R.range(0.15, 0.25), color(R.chance(0.5) ? '#ffd166' : '#ff8c2a'), 2, 2);
      if (R.chance(0.1)) P.emit(P_SMOKE, this.x, this.y + 0.9, 0, 1.2, 1, 0.2, color('#6d6562'), 0.5, 1);
    }
  }

  private dust(n: number): void {
    const P = this.g.particles, R = this.g.rng, c = color('#d9cbb0');
    const fy = this.y - HALF - RADIUS;
    for (let i = 0; i < n; i++) P.emit(P_DOT, this.x + R.range(-0.2, 0.2), fy + 0.05, R.range(-2, 2), R.range(0.3, 1.2), R.range(0.25, 0.5), R.range(0.05, 0.09), c, -2, 2);
  }

  respawn(at?: number): void {
    const x0 = at ?? this.x;
    const fx0 = Number.isFinite(x0) ? x0 : this.g.terrain.spawnX;
    const x = clamp(fx0, regionX0(fx0) + 1.5, regionX1(fx0) - 1.5);
    const y = this.g.terrain.groundAt(x) + (at === undefined ? 3 : 1.3);
    this.body.setTranslation({ x, y }, true);
    this.body.setLinvel({ x: 0, y: 0 }, true);
    this.x = x;
    this.y = y;
  }

  onExplosion(x: number, y: number, radius: number, power: number): void {
    const dx = this.x - x, dy = this.y - y, d = Math.hypot(dx, dy);
    const R = radius * 1.5;
    if (d >= R) return;
    const f = 1 - d / R;
    const nx = d > 1e-3 ? dx / d : 0, ny = d > 1e-3 ? dy / d : 1;
    const dv = Math.min(17, 15 * f * power);
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + nx * dv, y: Math.max(v.y, 0) + (ny * 0.5 + 0.6) * dv }, true);
    this.stunT = 0.35 + f * 0.3;
    if (f > 0.55 && this.g.blastFire) this.ignite();
    // his own bombs hurt him too
    if (!this.dead) {
      // damage only inside the blast radius itself (the push reaches further)
      const fd = Math.max(0, 1 - d / radius);
      this.hurt(85 * fd * fd * power + 12 * fd, 'blast');
      if (f > 0.3) this.bleed(Math.round(4 + f * 8), nx, 3);
    }
    this.scareBird();
  }

  /** Hit by a police bullet or taser: knocked back; a taser locks the tools (longer when wet). */
  shot(dx: number, dy: number, taser: boolean): void {
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + dx * 4, y: v.y + Math.max(0, dy) * 2 + 1.5 }, true);
    this.stunT = Math.max(this.stunT, 0.3);
    if (taser) {
      this.toolLock = Math.max(this.toolLock, this.g.ground.wet[this.g.ground.cell(this.x)]! > 0.2 || this.burning ? 0.6 : 1.1);
      this.shockT = 0.6;
      this.g.sound('taser', this.x, 0.8);
    } else {
      this.g.sound('bounce', this.x, 0.4);
      this.hurt(POLICE_BULLET, 'shot');
    }
    this.scareBird();
  }

  /** Police baton: a bonk, a short stun and no tools for a moment. */
  bonk(dir: number): void {
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + dir * 6, y: Math.max(v.y, 0) + 4 }, true);
    this.stunT = 0.6;
    this.toolLock = Math.max(this.toolLock, 0.55);
    this.g.sound('hammer', this.x, 0.6);
    this.scareBird();
  }

  scareBird(): void {
    if (this.birdAway > 0) return;
    this.birdAway = 4 + this.g.rng.range(0, 3);
    this.birdX = this.x;
    this.birdY = this.headY() + 0.5;
    this.g.sound('tweet', this.x, 0.5);
  }

  private stepBird(dt: number): void {
    if (this.birdAway <= 0) return;
    this.birdAway -= dt;
    // flies up and away, then comes back to the hat
    const hx = this.x - this.facing * 0.1, hy = this.headY() + 0.55;
    if (this.birdAway > 1.6) {
      this.birdX += (this.facing > 0 ? -1 : 1) * 2.5 * dt + Math.sin(this.birdAway * 9) * 0.02;
      this.birdY += 2.2 * dt;
    } else {
      const k = Math.min(1, dt * 3.5);
      this.birdX += (hx - this.birdX) * k;
      this.birdY += (hy - this.birdY) * k;
    }
    if (this.birdAway <= 0) this.g.sound('tweet', this.x, 0.3);
  }

  /** Top of head, used for flames and UI. */
  headY(): number {
    return this.y + HALF + RADIUS * 0.6;
  }
  static readonly HALF = HALF;
  static readonly RADIUS = RADIUS;
  static readonly DT = DT;
}
