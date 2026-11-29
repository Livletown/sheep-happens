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

export type VehicleKind = 'car' | 'truck' | 'dozer';
/**
 * What each vehicle does when it hits things (speed m/s; strength = Material.strength):
 * it smashes through anything up to `crush`; hitting something of `boom` strength or more faster
 * than `boomSpeed` blows it up (the wizard is thrown out).
 */
export const VEHICLES: Record<VehicleKind, { name: string; speed: number; accel: number; crush: number; boom: number; boomSpeed: number; hurt: number; grip: number }> = {
  car: { name: 'car', speed: CAR_SPEED, accel: CAR_ACCEL, crush: 9, boom: 13, boomSpeed: 12.5, hurt: 6, grip: 0.03 },
  truck: { name: 'fire truck', speed: 13, accel: 13, crush: 16, boom: 22, boomSpeed: 12.5, hurt: 9, grip: 0.25 },
  dozer: { name: 'bulldozer', speed: 7.5, accel: 14, crush: 40, boom: 999, boomSpeed: 99, hurt: 12, grip: 0.9 },
};
/** below this speed a vehicle just pushes */
export const RAM_SPEED = 3.5;
/** a vehicle that moved less than PROGRESS_MIN (m) in PROGRESS_T (s) while driven is helped over the obstacle */
export const PROGRESS_T = 1;
export const PROGRESS_MIN = 0.5;

export function vehicleKind(o: Obj): VehicleKind | null {
  return o.tag === 'car' ? 'car' : o.tag === 'truck' ? 'truck' : o.tag === 'dozer' ? 'dozer' : null;
}

export class Vehicle {
  car: Obj | null = null;
  drives = 0;
  private engineT = 0;
  private progT = 0;
  private progX = 0;
  /** times a stuck vehicle was helped over something */
  climbs = 0;

  constructor(private g: Game) {}

  get driving(): boolean {
    return !!this.car;
  }

  /** A car the wizard can get into, next to him. */
  carHere(): Obj | null {
    const g = this.g, p = g.player;
    if (p.dead || roomAt(p.x) >= 0 || this.car) return null;
    for (const o of g.objs) {
      const k = o.alive ? vehicleKind(o) : null;
      if (!k || o.heldBy) continue;
      if (Math.abs(o.x - p.x) < o.radius * 0.7 + 0.6 && Math.abs(o.y - p.y) < 1.8 && Math.abs(o.angle) < 0.6) {
        if (k !== 'car' && !g.inv.keys.has(k)) {
          this.locked(k);
          continue;
        }
        return o;
      }
    }
    return null;
  }

  private lockedT = -99;
  private locked(k: VehicleKind): void {
    const g = this.g;
    if (g.time - this.lockedT < 20) return;
    this.lockedT = g.time;
    g.dialog.say('🔒 Locked', k === 'truck' ? 'The fire truck is locked. The firefighters keep the keys on them.' : 'The bulldozer is locked. The builder never lets go of his keys.');
  }

  /** The vehicle being driven (and its data). */
  get kind(): VehicleKind {
    return (this.car && vehicleKind(this.car)) || 'car';
  }

  enter(o: Obj): void {
    const g = this.g, p = g.player;
    this.car = o;
    this.drives++;
    p.col.setEnabled(false);
    p.body.setGravityScale(0, true);
    // it rolls on its wheels: little friction against the road while driven (the bulldozer's tracks grip)
    o.col.setFriction(VEHICLES[vehicleKind(o) ?? 'car'].grip);
    o.col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    this.addWheels(o);
    o.body.wakeUp();
    g.sound('engine', o.x, 1);
    g.popups.add('VROOM!', o.x, o.y + 1.4, '#ffd166', 0.9, 1);
  }

  exit(): void {
    const g = this.g, p = g.player, o = this.car;
    if (!o) return;
    this.car = null;
    this.removeWheels();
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

  private wheels: RAPIER.Collider[] = [];
  /**
   * While driven a vehicle rolls on two round wheels under its front and back corners: a rigid box
   * caught its nose on every bump of the road and stopped dead.
   */
  private addWheels(o: Obj): void {
    const g = this.g;
    const k = o.fx.scale / o.builtScale;
    const hw = Math.abs(o.poly[0]!) * k, hh = Math.abs(o.poly[1]!) * k;
    const r = Math.min(0.55, Math.max(0.3, hh * 0.55));
    for (const sx of [-1, 1]) {
      const d = RAPIER.ColliderDesc.ball(r).setTranslation(sx * (hw - r * 0.7), -hh + r * 0.55).setFriction(0.05).setRestitution(0.05)
        .setDensity(0.2).setCollisionGroups(o.col.collisionGroups()).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      const c = g.world.createCollider(d, o.body);
      g.owner.set(c.handle, o);
      this.wheels.push(c);
    }
  }
  private removeWheels(): void {
    const g = this.g;
    for (const c of this.wheels) {
      g.owner.delete(c.handle);
      if (g.world.getCollider(c.handle)) g.world.removeCollider(c, false);
    }
    this.wheels.length = 0;
  }

  /**
   * What is right in front of a moving vehicle: weak things are smashed, people run over, and a
   * strong thing hit too fast blows the car up (returns true then).
   */
  private ram(o: Obj, vx: number): boolean {
    const g = this.g, V = VEHICLES[this.kind];
    const sp = Math.abs(vx);
    if (sp < RAM_SPEED) return false;
    const dir = vx > 0 ? 1 : -1, reach = o.radius * 0.85 + 0.35;
    for (const q of g.objs) {
      if (!q.alive || q === o || q.heldBy) continue;
      const ahead = (q.x - o.x) * dir;
      if (ahead < 0 || ahead > reach + q.radius * 0.6 || Math.abs(q.y - o.y) > 0.6 + q.radius) continue;
      const st = q.mat.strength * q.strengthMul;
      // small stuff (debris, a cone, a can) is knocked out of the way: it never stops a vehicle
      if (q.area < 0.6 && !q.structure) {
        const m = q.body.mass();
        q.body.setLinvel({ x: vx * 1.15 + dir * 1.5, y: 2.5 + sp * 0.15 }, true);
        q.body.applyTorqueImpulse(-dir * m * 0.3, true);
        if (st <= V.crush && sp > 7) g.requestBreak(q, q.x - dir * q.radius * 0.5, q.y, 1.6 + sp / 6);
        continue;
      }
      if (st <= V.crush) {
        g.requestBreak(q, q.x - dir * q.radius * 0.5, q.y, 1.6 + sp / 6);
      } else if (st >= V.boom && sp > V.boomSpeed && q.area > 0.15) {
        this.blowUp(o);
        return true;
      }
    }
    for (const c of g.creatures.list) {
      if (!c.alive || c.dead || c.heldBy) continue;
      const ahead = (c.x - o.x) * dir;
      if (ahead < 0 || ahead > reach + 0.3 || Math.abs(c.y - o.y) > 1.4) continue;
      if (c.hitCd > 0) continue;
      c.hitCd = 0.5;
      g.creatures.damage(c, sp * V.hurt, 'impact');
      for (const p of c.parts) p.body.applyImpulse({ x: dir * sp * 0.5 * p.body.mass(), y: 4 * p.body.mass() }, true);
      g.sound('soft', c.x, 0.8);
    }
    return false;
  }

  /** Smashed into something solid too fast: KABOOM (the wizard is thrown clear, singed). */
  private blowUp(o: Obj): void {
    const g = this.g, p = g.player;
    const x = o.x, y = o.y;
    this.exit();
    g.teleportPlayer(x - Math.sign(o.body.linvel().x || 1) * 2.5, g.terrain.groundAt(x) + 2.5);
    p.hurt(20, 'blast');
    p.graceT = Math.max(p.graceT, 0.6);
    g.debrisFromObj(o, 8);
    g.removeObj(o);
    g.queueExplosion(x, y + 0.2, 0.01, 1.3, 4.5, 0, 0);
    g.popups.add('WRECKED!', x, y + 2, '#ff8a4a', 1.3, 1.5);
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
    // on its wheels / tracks (measured from its own height: the truck and the bulldozer are tall)
    const halfH = Math.abs(o.poly[1]!) * (o.fx.scale / o.builtScale);
    let low = -1e9;
    for (let k = -1; k <= 1; k++) low = Math.max(low, g.terrain.groundAt(o.x + k * o.radius * 0.6));
    const onGround = o.y - halfH - low < 1.3; // (resting on debris counts)
    let vx = v.x, vy = v.y;
    if (onGround && Math.abs(o.angle) < 1.2) {
      const V = VEHICLES[this.kind];
      const target = g.input.moveX * V.speed;
      vx += clamp(target - vx, -V.accel * dt, V.accel * dt);
      // follow the road over the bumps: the vertical speed goes with the slope ahead
      const slope = g.terrain.slopeAt(o.x + Math.sign(vx) * o.radius * 0.5);
      if (Math.abs(vx) > 0.5 && !g.input.jump && Math.abs(slope) < 0.8) {
        const want = vx * clamp(slope, -1.2, 1.2);
        if (vy < want + 2) vy += (want - vy) * 0.35;
      }
      // caught on a seam between two pieces of the road: a tiny hop frees it
      if (Math.abs(target) > 1 && Math.abs(v.x) < 0.3 && Math.abs(vy) < 0.3) vy = 1.2;
      // no real progress for a second (a step, a ledge, a slope too steep): it climbs onto the ground ahead
      if (Math.abs(target) > 1) {
        const dir = Math.sign(target);
        this.progT += dt;
        if (this.progT >= PROGRESS_T) {
          if ((o.x - this.progX) * dir < PROGRESS_MIN) {
            const nx = o.x + dir * 0.8;
            let ahead = -1e9;
            for (let k = -2; k <= 2; k++) ahead = Math.max(ahead, g.terrain.groundAt(nx + (k * o.radius) / 2.5));
            o.body.setTranslation({ x: nx, y: Math.max(o.y, ahead + halfH + 0.12) }, true);
            o.body.setRotation(clamp(Math.atan(g.terrain.slopeAt(nx)), -0.5, 0.5), true);
            o.body.setAngvel(0, true);
            vx = dir * 2;
            vy = 0;
            this.climbs++;
          }
          this.progT = 0;
          this.progX = o.x;
        }
      } else {
        this.progT = 0;
        this.progX = o.x;
      }
      if (g.input.jump && Math.abs(vy) < 0.5) vy = 6; // a hop
    }
    o.body.setLinvel({ x: vx, y: vy }, true);
    if (this.ram(o, v.x)) return;
    // keep it on its wheels: lean back towards the slope of the road
    const slope = clamp(Math.atan(g.terrain.slopeAt(o.x)), -0.6, 0.6);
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
