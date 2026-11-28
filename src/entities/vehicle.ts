/**
 * Driving. Stand next to a parked car (upright, on the street) and the door button says DRIVE:
 * the wizard gets in (his body is switched off and rides along), the joystick drives (with a bit
 * of a hop on the jump button), the car rams through things and people with its real momentum,
 * and the button gets him out again. A wrecked car (broken into pieces) throws him out.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import type { Obj } from './types';
import type { Game } from '../game';
import { clamp } from '../core/math';
import { roomAt } from '../core/world';

export const CAR_SPEED = 15;
const CAR_ACCEL = 14;

export class Vehicle {
  car: Obj | null = null;
  drives = 0;
  private engineT = 0;

  constructor(private g: Game) {}

  get driving(): boolean {
    return !!this.car;
  }

  /** A car the wizard can get into, next to him. */
  carHere(): Obj | null {
    const g = this.g, p = g.player;
    if (p.dead || roomAt(p.x) >= 0 || this.car) return null;
    for (const o of g.objs) {
      if (!o.alive || o.tag !== 'car' || o.heldBy) continue;
      if (Math.abs(o.x - p.x) < 1.8 && Math.abs(o.y - p.y) < 1.6 && Math.abs(o.angle) < 0.6) return o;
    }
    return null;
  }

  enter(o: Obj): void {
    const g = this.g, p = g.player;
    this.car = o;
    this.drives++;
    p.col.setEnabled(false);
    p.body.setGravityScale(0, true);
    // it rolls on its wheels: almost no friction against the road while driven
    o.col.setFriction(0.03);
    o.col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    o.body.wakeUp();
    g.sound('engine', o.x, 1);
    g.popups.add('VROOM!', o.x, o.y + 1.4, '#ffd166', 0.9, 1);
  }

  exit(): void {
    const g = this.g, p = g.player, o = this.car;
    if (!o) return;
    this.car = null;
    if (o.alive) {
      o.col.setFriction(o.mat.friction);
      o.col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Average);
    }
    p.col.setEnabled(true);
    p.body.setGravityScale(1, true);
    const x = o.alive ? o.x : p.x;
    g.teleportPlayer(x, g.terrain.groundAt(x) + 1.6 + (o.alive ? 0.6 : 0));
    g.sound('wood', x, 0.6);
  }

  /** Every step, before the physics. */
  step(dt: number): void {
    const g = this.g, o = this.car;
    if (!o) return;
    if (!o.alive || g.player.dead) {
      // the car is a wreck (or he died): out he goes
      this.exit();
      return;
    }
    const v = o.body.linvel();
    const onGround = o.y - g.terrain.groundAt(o.x) < 1.3;
    let vx = v.x, vy = v.y;
    if (onGround && Math.abs(o.angle) < 1.2) {
      const target = g.input.moveX * CAR_SPEED;
      vx += clamp(target - vx, -CAR_ACCEL * dt, CAR_ACCEL * dt);
      // caught on a seam between two pieces of the road: a tiny hop frees it
      if (Math.abs(target) > 1 && Math.abs(v.x) < 0.3 && Math.abs(vy) < 0.3) vy = 1.2;
      if (g.input.jump && Math.abs(vy) < 0.5) vy = 6; // a hop
    }
    o.body.setLinvel({ x: vx, y: vy }, true);
    // keep it on its wheels: lean back towards the slope of the road
    const slope = Math.atan(g.terrain.slopeAt(o.x));
    o.body.setAngvel(clamp((slope - o.angle) * 5, -3, 3) * (onGround ? 1 : 0.3) + o.body.angvel() * (onGround ? 0 : 0.7), true);
    // the wizard rides along (hidden inside)
    const p = g.player;
    p.body.setTranslation({ x: o.x, y: o.y + 0.4 }, true);
    p.body.setLinvel({ x: vx, y: vy }, true);
    if (Math.abs(g.input.moveX) > 0.1) {
      p.facing = g.input.moveX > 0 ? 1 : -1;
      this.engineT -= dt;
      if (this.engineT <= 0) {
        this.engineT = 0.3;
        g.sound('engine', o.x, 0.5);
      }
    }
  }
}
