/**
 * Building interiors. Each enterable building of the town (entities/backdrop) has a room past the
 * street's right wall (core/world). A room is furnished the first time you go in (so rooms you
 * never visit cost nothing) and stays as you left it: what you burnt stays burnt.
 * The door is a button: stand at a building's door in the street, or at a room's exit.
 */
import { BUILDINGS } from '../data/buildings';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC, FX } from '../data/effects';
import { MERULE, ARMILLAIRE } from '../data/fungi';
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
        // placed exactly at rest: let it sleep until something hits it
        o?.body.sleep();
      }
    }
    for (const n of def.npcs) {
      const c = g.creatures.spawn(n.type, x0 + n.x, 0);
      if (c) c.enteringFrom = 0;
    }
    g.pickups.add(def.item, x0 + def.itemX, floor + def.itemY);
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
      if (rot > 0) b.rot = Math.min(1, b.rot + rot * 0.02 * dt);
      if (acid > 0) b.etched = Math.min(1, b.etched + acid * 0.01 * dt);
      if (frost > 1) b.frost = Math.min(1, b.frost + frost * 0.02 * dt);
      if (elec) b.elec = 1;
    }
  }
}
