/**
 * Building interiors. Each enterable building of the town (entities/backdrop) has a room past the
 * street's right wall (core/world). A room is furnished the first time you go in (so rooms you
 * never visit cost nothing) and stays as you left it: what you burnt stays burnt.
 * The door is a button: stand at a building's door in the street, or at a room's exit.
 */
import { BUILDINGS } from '../data/buildings';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC, FX } from '../data/effects';
import { MERULE, ARMILLAIRE } from '../data/fungi';
import { MATERIALS } from '../data/materials';
import { addEffect } from '../effects/tick';
import { ROOM_W, ROOM_H } from '../core/world';
import { color, P_SPARK, P_SMOKE, P_DOT } from '../fx/particles';
import { ROOM_EXIT_DX, roomAt, roomX0 } from '../core/world';
import { rectPoly } from '../fracture/geometry';
import type { BackItem } from './backdrop';
import type { Game } from '../game';

export class RoomSystem {
  readonly built = new Set<number>();
  enters = 0;

  constructor(private g: Game) {}

  floorY(i: number): number {
    return this.g.terrain.groundAt(roomX0(i) + 1);
  }

  /** Furnish a room and put its people and its find in it (once). */
  build(i: number): void {
    if (this.built.has(i)) return;
    const g = this.g;
    const door = g.backdrop.doors[i];
    const def = door && door.bid ? BUILDINGS[door.bid].room : undefined;
    this.built.add(i);
    if (!def) return;
    const x0 = roomX0(i), floor = this.floorY(i);
    for (const f of def.furniture) {
      const n = f.n ?? 1;
      for (let k = 0; k < n; k++) {
        const x = x0 + f.x + k * (f.w + (f.gap ?? 0.05));
        const o = g.createObj(f.mat, rectPoly(f.w, f.h), x, floor + (f.y ?? 0) + f.h / 2 + 0.005, 0, f.tag ?? 'block', { structure: true });
        if (o && f.payload !== undefined) o.payload = f.payload;
        if (o && f.holds) {
          o.holds = f.holds;
          o.releaseOn = f.releaseOn;
        }
        // placed exactly at rest: let it sleep until something hits it
        o?.body.sleep();
      }
    }
    for (const n of def.npcs) {
      const c = g.creatures.spawn(n.type, x0 + n.x, 0);
      if (c) {
        c.enteringFrom = 0;
        c.stationed = true;
        if (n.carries) c.carries = n.carries;
      }
    }
  }

  /**
   * The building acts on its room: when it burns, flames come through the walls and ceiling and
   * catch what is inside (embers on the floor, burning bits falling); when it rots, the mérule
   * creeps onto the wooden furniture; a frozen building frosts the room; a blasted one sheds plaster.
   */
  private fromOutside(i: number, b: { fire: number; rot: number; strain: number; frost: number; damage: number }, dt: number): void {
    const g = this.g, R = g.rng;
    const x0 = roomX0(i), floor = this.floorY(i);
    const here = roomAt(g.player.x) === i;
    if (b.fire > 0.3) {
      if (R.chance(0.25 * b.fire)) g.ground.add('ember', x0 + R.range(0, ROOM_W), x0 + R.range(0, ROOM_W), 0.05 * b.fire);
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i || o.mat.flammability <= 0) continue;
        if (R.chance(0.04 * b.fire)) addEffect(o.fx, o.mat, 0, 0.25 * b.fire);
      }
      if (here) {
        // burning bits and smoke under the ceiling
        for (let k = 0; k < 2; k++) {
          const x = x0 + R.range(0.5, ROOM_W - 0.5);
          g.particles.emit(P_SPARK, x, floor + ROOM_H - 0.4, R.range(-0.5, 0.5), R.range(-1.5, -0.3), R.range(0.6, 1.1), 0.05, color('#ffb347'), -6, 0.5);
          g.particles.emit(P_SMOKE, x, floor + ROOM_H - 0.6, R.range(-0.6, 0.6), R.range(-0.2, 0.2), R.range(1.5, 2.5), R.range(0.4, 0.8), color('#3b3533'), 0, 0.8);
        }
      }
    }
    if (b.rot > 0.3 && b.strain !== undefined) {
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i || !o.mat.organic) continue;
        if (R.chance(0.01 * b.rot)) g.fungi.infect(o.fx, o.mat, b.strain === ARMILLAIRE ? ARMILLAIRE : MERULE, 0.05);
      }
    }
    if (b.frost > 0.4) {
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i) continue;
        if (R.chance(0.02)) addEffect(o.fx, o.mat, 4, 0.04 * b.frost);
      }
    }
    if (b.damage > 0.4 && here && R.chance(0.15 * b.damage)) {
      const x = x0 + R.range(0.5, ROOM_W - 0.5);
      for (let k = 0; k < 3; k++) g.particles.emit(P_DOT, x + R.range(-0.2, 0.2), floor + ROOM_H - 0.4, R.range(-0.5, 0.5), R.range(-1, 0), R.range(0.8, 1.4), R.range(0.04, 0.08), color('#d8d0c0'), -14, 0.2);
    }
    void MATERIALS;
  }

  /** The street door the wizard stands at, if any. */
  doorAt(x: number, y: number): BackItem | null {
    if (roomAt(x) >= 0) return null;
    for (const d of this.g.backdrop.doors) {
      if (Math.abs(x - d.doorX) < 0.9 && y - this.g.terrain.groundAt(d.doorX) < 2.4) return d;
    }
    return null;
  }

  /** Standing at the exit inside room i? */
  atExit(x: number): boolean {
    const i = roomAt(x);
    return i >= 0 && Math.abs(x - (roomX0(i) + ROOM_EXIT_DX)) < 1.0;
  }

  /** Go in / come out. Returns true if the wizard moved. */
  use(): boolean {
    const g = this.g, p = g.player;
    if (p.dead) return false;
    const inside = roomAt(p.x);
    if (inside >= 0) {
      if (!this.atExit(p.x)) return false;
      const d = g.backdrop.doors[inside];
      if (!d) return false;
      g.teleportPlayer(d.doorX, g.terrain.groundAt(d.doorX) + 1.0);
      g.sound('wood', d.doorX, 0.8);
      return true;
    }
    const d = this.doorAt(p.x, p.y);
    if (!d || d.room < 0) return false;
    this.build(d.room);
    const x = roomX0(d.room) + ROOM_EXIT_DX + 0.6;
    g.teleportPlayer(x, this.floorY(d.room) + 1.0);
    this.enters++;
    g.sound('wood', x, 0.8);
    return true;
  }

  /**
   * 10 Hz: what happens inside shows on the building outside (and its walls inside): a fire in
   * the bakery sets the bakery alight, mérule in the museum rots the museum, a frozen room frosts it.
   */
  tick(dt: number): void {
    const g = this.g;
    if (this.built.size === 0) return;
    for (const i of this.built) {
      const b = g.backdrop.doors[i];
      if (!b) continue;
      let fire = 0, rot = 0, acid = 0, frost = 0, elec = 0;
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i) continue;
        const v = o.fx.v;
        if (v[FIRE]! >= FX.fire.burningAt) fire += v[FIRE]!;
        if (v[FUNGUS]! > 0.3 && (o.fx.strain === MERULE || o.fx.strain === ARMILLAIRE)) rot += v[FUNGUS]!;
        acid += v[ACID]!;
        frost += v[FROZEN]!;
        if (v[ELEC]! > 0.3) elec = 1;
      }
      if (fire > 0 && b.burnt < 1) b.fire = Math.min(1, b.fire + fire * 0.06 * dt);
      this.fromOutside(i, b, dt);
      if (rot > 0) b.rot = Math.min(1, b.rot + rot * 0.02 * dt);
      if (acid > 0) b.etched = Math.min(1, b.etched + acid * 0.01 * dt);
      if (frost > 1) b.frost = Math.min(1, b.frost + frost * 0.02 * dt);
      if (elec) b.elec = 1;
    }
  }
}
