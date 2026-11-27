import RAPIER from '@dimforge/rapier2d-compat';
import { PLAYER_SPEED, PLAYER_BURN_SPEED, PLAYER_JUMP_V, G_PLAYER, G_GROUND, G_OBJ, G_CREATURE, groups, ARENA_W, KILL_Y, DT } from '../core/config';
import { clamp, finite } from '../core/math';
import { JumpLogic } from './jump';
import type { Game } from '../game';
import { color, P_FLAME, P_SMOKE, P_DOT } from '../fx/particles';

const HALF = 0.42, RADIUS = 0.33;

/** Invulnerable player: rotation-locked capsule with coyote time and jump buffering. */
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
    if (this.fireT <= 0) this.g.sound('scream', this.x, 0.5);
    this.fireT = 4;
  }
  extinguish(): void {
    if (this.fireT > 0) this.g.steam(this.x, this.y + 0.6);
    this.fireT = 0;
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
    if (this.jump.update(dt, this.grounded, pressed)) {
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
    const speed = this.burning ? PLAYER_BURN_SPEED : PLAYER_SPEED;
    let move = clamp(inp.moveX, -1, 1);
    // a burning player runs around a bit on their own
    if (this.burning && Math.abs(move) < 0.1) move = this.facing * 0.6;
    const target = move * speed;
    let accel = this.grounded ? 70 : 28;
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
    if (this.y < KILL_Y || this.x < -2 || this.x > ARENA_W + 2) this.respawn();
    if (this.grounded && !this.wasGrounded && v.y < -6) {
      this.squash = 0.3;
      this.dust(5);
    }
    this.wasGrounded = this.grounded;
    this.squash *= Math.pow(0.0005, dt);
    if (this.throwAnim > 0) this.throwAnim -= dt;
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

  respawn(): void {
    const x = clamp(Number.isFinite(this.x) ? this.x : this.g.terrain.spawnX, 3, ARENA_W - 3);
    const y = this.g.terrain.groundAt(x) + 3;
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
    if (f > 0.55) this.ignite();
  }

  /** Top of head, used for flames and UI. */
  headY(): number {
    return this.y + HALF + RADIUS * 0.6;
  }
  static readonly HALF = HALF;
  static readonly RADIUS = RADIUS;
  static readonly DT = DT;
}
