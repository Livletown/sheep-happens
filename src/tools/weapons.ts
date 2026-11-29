/**
 * Weapons: sword (slices objects along the blade, shears sheep), pistol and AK-47 (hitscan with
 * tracers, recoil and brass casings that stay on the ground), rocket launcher, and a laser pistol
 * whose beam heats what it touches and bounces off glass, ice and metal. Police use the same guns.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { G_GROUND, G_OBJ, G_CREATURE, G_PLAYER, G_PROJ, groups, MAX_DV, ARENA_W } from '../core/config';
import { clamp } from '../core/math';
import { FIRE, FROZEN, WET, ELEC, FUNGUS } from '../data/effects';
import { PUFFBALL } from '../data/fungi';
import { MATERIALS } from '../data/materials';
import { WEAPONS, weaponDef, type WeaponDef } from '../data/tools';
import { addEffect } from '../effects/tick';
import { split, recenter, area as polyArea, type Poly } from '../fracture/geometry';
import { color, P_SPARK, P_DOT, P_CASING, P_SMOKE, P_FLAME, P_WOOL, P_RING } from '../fx/particles';
import { L_WOOL } from '../entities/ground';
import { CRIME } from '../entities/police';
import type { Game } from '../game';
import type { Obj, Creature, Ent } from '../entities/types';

export interface Tracer {
  x0: number; y0: number; x1: number; y1: number;
  life: number;
  kind: number; // 0 bullet, 1 police, 2 taser
}

const SCR = { x: 0, y: 0 };
/** Who fired: the player's shots never hit the player; police shots can. */
export type Shooter = 'player' | 'police';

export class WeaponSystem {
  weapon = 0;
  down = false;
  pressed = false;
  aimX = 0;
  aimY = 0;
  held = 0;
  cd = 0;
  readonly tracers: Tracer[] = [];
  /** laser beam polyline (x,y pairs), drawn by the renderer; n = number of points */
  readonly beam = new Float32Array(12);
  beamN = 0;
  beamHeat = 0;
  /** last shot direction (for drawing the gun) */
  dirX = 1;
  dirY = 0;
  flashT = 0;
  shots = 0;
  slices = 0;
  private ray: RAPIER.Ray;
  private gPlayerShot = groups(G_PROJ, G_GROUND | G_OBJ | G_CREATURE | G_PROJ);
  private gPoliceShot = groups(G_PROJ, G_GROUND | G_OBJ | G_CREATURE | G_PROJ | G_PLAYER);

  /** police bullets pass through other policemen (they never shoot each other) */
  private notPolice = (col: RAPIER.Collider): boolean => {
    const e = this.g.owner.get(col.handle);
    return !(e && e.kind === 'cpart' && e.creature.type === 'police');
  };

  constructor(private g: Game) {
    this.ray = new RAPIER.Ray({ x: 0, y: 0 }, { x: 1, y: 0 });
  }

  get def(): WeaponDef {
    return weaponDef(this.weapon);
  }

  triggerDown(wx: number, wy: number): void {
    this.down = true;
    this.pressed = true;
    this.held = 0;
    this.aimX = wx;
    this.aimY = wy;
  }
  triggerMove(wx: number, wy: number): void {
    this.aimX = wx;
    this.aimY = wy;
  }
  triggerUp(): void {
    this.down = false;
    this.beamN = 0;
  }

  /** Muzzle position for the current aim. */
  muzzle(out: { x: number; y: number }): { x: number; y: number } {
    const p = this.g.player;
    const sx = p.x + p.facing * 0.15, sy = p.y + 0.42;
    out.x = sx + this.dirX * 0.75;
    out.y = sy + this.dirY * 0.75;
    return out;
  }

  /** 60 Hz. */
  step(dt: number): void {
    const g = this.g;
    if (this.cd > 0) this.cd -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]!;
      t.life -= dt;
      if (t.life <= 0) this.tracers.splice(i, 1);
    }
    if (g.tool !== 'weapon' || !this.down || g.player.toolLock > 0) {
      this.beamN = 0;
      this.pressed = false;
      return;
    }
    const p = g.player;
    this.held += dt;
    const sx = p.x + p.facing * 0.15, sy = p.y + 0.42;
    let dx = this.aimX - sx, dy = this.aimY - sy;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    this.dirX = dx;
    this.dirY = dy;
    if (Math.abs(dx) > 0.15) p.facing = dx > 0 ? 1 : -1;
    const w = this.def;
    if (w.kind === 'melee') {
      if (this.pressed && this.cd <= 0) {
        g.slash(dx, dy);
        this.cd = w.rate;
      }
    } else if (w.kind === 'hitscan') {
      const auto = !w.semi || this.held > 0.45;
      if (this.cd <= 0 && (this.pressed || auto)) {
        if (!g.inv.useAmmo(this.weapon)) {
          this.empty();
          this.pressed = false;
          return;
        }
        const m = this.muzzle(SCR);
        this.fire(m.x, m.y, dx, dy, w, 'player', null);
        p.recoil(-dx * w.recoil);
        this.cd = w.semi && !this.pressed ? w.rate * 1.5 : w.rate;
        g.sound(w.id === 'ak47' ? 'rifle' : 'gunshot', p.x, w.id === 'ak47' ? 0.55 : 0.75);
      }
    } else if (w.kind === 'rocket') {
      if (this.pressed && this.cd <= 0) {
        if (!g.inv.useAmmo(this.weapon)) {
          this.empty();
          this.pressed = false;
          return;
        }
        const m = this.muzzle(SCR);
        g.launchRocket(m.x, m.y, dx * 23, dy * 23);
        p.recoil(-dx * w.recoil);
        this.cd = w.rate;
        g.sound('rocket', p.x, 0.9);
        g.shake.add(0.12);
      }
    } else {
      if (g.inv.ammo[4]! <= 0 && !g.inv.infinite) {
        this.beamN = 0;
        if (this.pressed) this.empty();
      } else this.laser(dx, dy, dt);
    }
    this.pressed = false;
  }

  private emptyT = -9;
  /** Click. Out of ammunition (the pawn shop sells it). */
  private empty(): void {
    const g = this.g;
    this.cd = 0.4;
    g.sound('clang', g.player.x, 0.3);
    if (g.time - this.emptyT > 3) {
      this.emptyT = g.time;
      g.popups.add('*click* OUT OF AMMO', g.player.x, g.player.y + 1.6, '#ff9a8a', 0.8, 1.4, 'ammo');
      g.supplies.shopHint('ammunition');
    }
  }

  /**
   * One hitscan bullet. `exclude` is a body the ray must ignore (the shooter). Returns true if it hit.
   */
  fire(x: number, y: number, dx: number, dy: number, w: WeaponDef, who: Shooter, exclude: RAPIER.RigidBody | null, taser = false): boolean {
    const g = this.g;
    const a = Math.atan2(dy, dx) + g.rng.range(-w.spread, w.spread);
    dx = Math.cos(a);
    dy = Math.sin(a);
    this.shots++;
    if (who === 'player') g.crime(CRIME.gunfire, x);
    const ray = this.ray;
    ray.origin.x = x;
    ray.origin.y = y;
    ray.dir.x = dx;
    ray.dir.y = dy;
    const pl = g.player;
    const hit = who === 'player'
      ? g.world.castRayAndGetNormal(ray, w.range, true, undefined, this.gPlayerShot, pl.col, pl.body)
      : g.world.castRayAndGetNormal(ray, w.range, true, undefined, this.gPoliceShot, undefined, exclude ?? undefined, this.notPolice);
    const toi = hit ? hit.timeOfImpact : w.range;
    const hx = x + dx * toi, hy = y + dy * toi;
    if (this.tracers.length < 40) this.tracers.push({ x0: x, y0: y, x1: hx, y1: hy, life: taser ? 0.12 : 0.06, kind: taser ? 2 : who === 'police' ? 1 : 0 });
    this.flashT = who === 'player' ? 0.05 : this.flashT;
    // muzzle flash + casing
    const P = g.particles, R = g.rng;
    P.emit(P_FLAME, x, y, dx * 3, dy * 3, 0.06, 0.14, color('#ffe27a'), 0, 3);
    if (w.casing) P.emit(P_CASING, x - dx * 0.5, y - dy * 0.5 + 0.05, -dx * R.range(1, 2.5) + R.range(-0.6, 0.6), R.range(2, 3.5), R.range(1.5, 2.5), 0.05, color('#d9a400'), -16, 0.3, R.range(0, 3), R.range(-20, 20));
    g.gases.heatAt(hx, hy, 0.2);
    if (!hit) return false;
    const e = g.owner.get(hit.collider.handle);
    if (!e) return false;
    this.impact(e, hx, hy, dx, dy, w, who, taser);
    return true;
  }

  private impact(e: Ent, hx: number, hy: number, dx: number, dy: number, w: WeaponDef, who: Shooter, taser: boolean): void {
    const g = this.g, P = g.particles, R = g.rng;
    if (e.kind === 'obj') {
      const o = e;
      const m = Math.max(0.03, o.body.mass());
      const dv = Math.min(MAX_DV, w.push / Math.pow(m, 0.4));
      o.body.applyImpulseAtPoint({ x: dx * dv * m, y: dy * dv * m }, { x: hx, y: hy }, true);
      // (a police taser that misses just sparks: it never electrifies things, water or crowds)
      if (taser && who !== 'police') {
        o.fx.v[ELEC] = Math.max(o.fx.v[ELEC]!, 0.7);
        g.elecSource(o);
      }
      const s = o.mat.strength * o.strengthMul;
      if ((o.tag === 'gas' || o.tag === 'fuel') && !o.fx.exploded) {
        g.things.onBreak(o); // a bullet in a gas cylinder / fuel drum
      } else if (o.mat.id === 'tnt' && !o.fx.exploded) {
        g.breakObj(o, hx, hy, 3);
      } else if (o.fx.strain === PUFFBALL && o.fx.v[FUNGUS]! > 0.7) {
        g.fungi.mature(o);
      } else if (w.damage > s) {
        g.requestBreak(o, hx, hy, w.damage / s);
      } else if (o.mat.id === 'metal' || o.mat.id === 'stone') {
        // ricochet sparks
        for (let i = 0; i < 4; i++) P.emit(P_SPARK, hx, hy, -dx * R.range(2, 6) + R.range(-2, 2), -dy * R.range(2, 6) + R.range(0, 3), 0.25, 0.04, color('#fff2a8'), -10, 1);
        g.sound('clang', hx, 0.35);
      }
      this.puff(hx, hy, o.mat.debris);
      return;
    }
    if (e.kind === 'cpart') {
      const c = e.creature;
      if (taser) {
        g.sound('taser', hx, 0.6);
        if (who === 'police') {
          // a police taser only jolts the one it hits: no current into the wet ground / the crowd
          c.policeHitT = 4;
          g.creatures.flee(c, hx - dx, 1.5);
          return;
        }
        c.fx.v[ELEC] = Math.max(c.fx.v[ELEC]!, 0.8);
        return;
      }
      for (const p of c.parts) {
        const m = p.body.mass();
        p.body.applyImpulse({ x: dx * 3 * m, y: (dy * 3 + 1) * m }, true);
      }
      // the hit part jerks, blood sprays (headshots hurt more)
      g.creatures.shot(c, w.hurt, who, e, hx, hy, dx, dy);
      return;
    }
    if (e.kind === 'player') {
      g.player.shot(dx, dy, taser);
      return;
    }
    if (e.kind === 'proj') {
      // shooting a flying bomb, rocket or potion sets it off right there
      if (e.type === 'potion') e.hit = true;
      else e.fuse = 0;
      if (e.type === 'rocket') e.hit = true;
      return;
    }
    // ground: a little crater, a dust puff
    g.ground.add('crater', hx - 0.12, hx + 0.12, 0.06);
    this.puff(hx, hy, '#9a6b43');
  }

  private puff(x: number, y: number, col: string): void {
    const g = this.g, R = g.rng, c = color(col);
    for (let i = 0; i < 4; i++) g.particles.emit(P_DOT, x, y, R.range(-2, 2), R.range(0.5, 3), R.range(0.2, 0.4), 0.05, c, -10, 1);
  }

  /** Laser: continuous beam, heats and melts, reflects off glass, ice and metal (up to 4 bounces). */
  private laser(dx: number, dy: number, dt: number): void {
    const g = this.g;
    const m = this.muzzle(SCR);
    let x = m.x, y = m.y;
    this.beam[0] = x;
    this.beam[1] = y;
    this.beamN = 1;
    this.beamHeat += dt;
    const heatNow = this.beamHeat >= 0.1;
    if (heatNow) {
      this.beamHeat = 0;
      g.inv.useAmmo(4);
    }
    let range = weaponDef(4).range;
    let exclude: RAPIER.Collider | undefined = g.player.col;
    const pl = g.player;
    for (let bounce = 0; bounce < 5 && range > 0.1; bounce++) {
      const ray = this.ray;
      ray.origin.x = x;
      ray.origin.y = y;
      ray.dir.x = dx;
      ray.dir.y = dy;
      // after a reflection the beam can come back and burn the wizard himself
      const hit = g.world.castRayAndGetNormal(ray, range, true, undefined, bounce === 0 ? this.gPlayerShot : this.gPoliceShot, exclude, bounce === 0 ? pl.body : undefined);
      const toi = hit ? hit.timeOfImpact : range;
      const hx = x + dx * toi, hy = y + dy * toi;
      this.beam[this.beamN * 2] = hx;
      this.beam[this.beamN * 2 + 1] = hy;
      this.beamN++;
      range -= toi;
      if (heatNow) g.gases.heatAt((x + hx) / 2, (y + hy) / 2, toi / 2);
      if (!hit) break;
      const e = g.owner.get(hit.collider.handle);
      const nx = hit.normal.x, ny = hit.normal.y;
      let mirror = false;
      if (e && e.kind === 'obj') {
        mirror = e.mat.id === 'glass' || e.mat.id === 'ice' || e.mat.id === 'metal' || e.fx.v[FROZEN]! > 0.5;
        if (heatNow) this.heat(e, hx, hy, mirror);
      } else if (e && e.kind === 'cpart') {
        if (heatNow) {
          addEffect(e.creature.fx, MATERIALS.flesh, FIRE, 0.12);
          g.creatures.shot(e.creature, weaponDef(4).hurt * 0.4, 'player', e, hx, hy, dx, dy, false); // the laser cauterises
        }
      } else if (e && e.kind === 'player') {
        if (heatNow) {
          pl.hurt(7, 'fire');
          if (g.rng.chance(0.35)) pl.ignite();
        }
      } else if (e && e.kind === 'proj') {
        if (heatNow) {
          if (e.type === 'potion') e.hit = true;
          else e.fuse = Math.min(e.fuse, 0.05);
        }
      } else if (e && e.kind === 'ground') {
        if (heatNow) {
          g.ground.add('ember', hx - 0.15, hx + 0.15, 0.18);
          g.ground.add('scorch', hx - 0.15, hx + 0.15, 0.1);
          g.ground.add('glass', hx - 0.1, hx + 0.1, 0.03);
        }
      }
      // sparks at the hit point
      if (g.rng.chance(0.5)) g.particles.emit(P_SPARK, hx, hy, nx * 3 + g.rng.range(-2, 2), ny * 3 + g.rng.range(0, 2), 0.2, 0.04, color('#ff5ad9'), -8, 1);
      if (!mirror) break;
      // reflect: d - 2 (d.n) n
      const dn = dx * nx + dy * ny;
      dx -= 2 * dn * nx;
      dy -= 2 * dn * ny;
      x = hx + nx * 0.02;
      y = hy + ny * 0.02;
      exclude = hit.collider;
    }
    if (heatNow) g.sound('laser', g.player.x, 0.25);
  }

  private heat(o: Obj, x: number, y: number, mirror: boolean): void {
    const g = this.g;
    const k = mirror ? 0.25 : 1;
    if (o.fx.v[FROZEN]! > 0.05) {
      // ice melts to water under the beam
      o.fx.v[FROZEN] = Math.max(0, o.fx.v[FROZEN]! - 0.12);
      o.fx.v[WET] = Math.min(1, o.fx.v[WET]! + 0.1);
      g.steam(x, y);
    } else addEffect(o.fx, o.mat, FIRE, 0.16 * k);
    if (o.mat.id === 'tnt' && o.fx.v[FIRE]! > 0.3) g.breakObj(o, x, y, 3);
    o.body.wakeUp();
    if (g.rng.chance(0.4)) g.particles.emit(P_SMOKE, x, y, 0, 0.8, 0.6, 0.12, color('#8a8380'), 0.5, 1);
  }

  /** Sword slice through an object along a line through (wx, wy) with world angle `ang`. */
  slice(o: Obj, wx: number, wy: number, ang: number, pushX: number, pushY: number): boolean {
    const g = this.g;
    if (o.keep) return false;
    const s = o.fx.scale / o.builtScale;
    const poly: Poly = [];
    for (let i = 0; i < o.poly.length; i++) poly.push(o.poly[i]! * s);
    const c = Math.cos(o.angle), sn = Math.sin(o.angle);
    const lx = (wx - o.x) * c + (wy - o.y) * sn, ly = -(wx - o.x) * sn + (wy - o.y) * c;
    const lim = o.radius * 0.5;
    const [a, b] = split(poly, clamp(lx, -lim, lim), clamp(ly, -lim, lim), ang - o.angle);
    const aa = polyArea(a), ab = polyArea(b), tot = polyArea(poly);
    if (aa < tot * 0.08 || ab < tot * 0.08 || a.length < 6 || b.length < 6) return false;
    const lv = o.body.linvel(SCR);
    const vx = lv.x, vy = lv.y, w0 = o.body.angvel();
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const fx = o.fx;
    const { fill, stroke, palette, tintKey, mat, tag } = o;
    g.spill(o);
    g.removeObj(o);
    let k = 0;
    for (const p of [a, b]) {
      const { poly: lp, cx, cy } = recenter(p);
      const px = o.x + cx * c - cy * sn, py = o.y + cx * sn + cy * c;
      const side = (px - o.x) * nx + (py - o.y) * ny > 0 ? 1 : -1;
      const child = g.createObj(mat.id, lp, px, py, o.angle, tag === 'crate' || tag === 'block' ? 'piece' : tag, {
        vx: vx + nx * side * 1.4 + pushX, vy: vy + ny * side * 1.4 + pushY, w: w0 + side * 1.5, fx, breakCd: 0.25,
      });
      if (child) {
        child.palette = palette;
        child.fill = fill;
        child.stroke = stroke;
        child.tintKey = tintKey;
        k++;
      }
    }
    this.slices++;
    g.stats.breaks++;
    g.chaos.add(1);
    return k > 0;
  }

  /** A sheep under the blade gets shorn: wool flies off and settles on the ground. */
  shear(c: Creature): void {
    const g = this.g, R = g.rng;
    if (c.type !== 'sheep' || c.shorn) return;
    c.shorn = true;
    const w = color('#f6f3ea');
    for (let i = 0; i < 18; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(1, 4);
      g.particles.emit(P_WOOL, c.x + Math.cos(a) * 0.3, c.y + 0.1, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 1, R.range(1, 2), R.range(0.1, 0.18), w, -6, 1.2);
    }
    g.ground.deposit(c.x, w, L_WOOL);
    g.popups.add('SHORN!', c.x, c.y + 1.2, '#ffffff', 0.9, 1);
  }

  clear(): void {
    this.tracers.length = 0;
    this.beamN = 0;
    this.down = false;
  }
}

void WEAPONS;
void ARENA_W;
