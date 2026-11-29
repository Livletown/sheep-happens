/**
 * The wizard's traps (tool 'trap', tap the ground to set one; tap the tool button again to switch):
 * - TNT: a red box that goes off when hit, burnt or blasted (an ordinary 'tnt' object);
 * - C4: little charges that stick where you put them; DETONATE (the door button) sets them all off;
 * - bear trap: snaps on whoever walks over it (people, animals, policemen): hurt and stuck.
 */
import { rectPoly } from '../fracture/geometry';
import { roomAt, sameRegion } from '../core/world';
import { TRAP_NAMES, type TrapKind } from '../data/items';
import type { Obj } from './types';
import type { Game } from '../game';

/** how far from the wizard a trap can be set (m) */
export const TRAP_REACH = 7;
export const C4_MAX = 6;
/** a bear trap: damage, and how long the victim stays caught (s) */
export const BEAR_HURT = 25;
export const BEAR_HOLD = 5;

export interface BearTrap {
  x: number;
  armed: boolean;
}

export class Traps {
  readonly c4: Obj[] = [];
  readonly bears: BearTrap[] = [];
  caught = 0;
  private cd = 0;

  constructor(private g: Game) {}

  /** Switch to the next kind of trap. */
  cycle(): TrapKind {
    const inv = this.g.inv;
    const order: TrapKind[] = ['tnt', 'c4', 'bear'];
    inv.trapKind = order[(order.indexOf(inv.trapKind) + 1) % order.length]!;
    inv.version++;
    const p = this.g.player;
    this.g.popups.add(TRAP_NAMES[inv.trapKind] + ' (' + inv.traps[inv.trapKind] + ')', p.x, p.y + 1.8, '#ffd166', 0.7, 1, 'trapkind');
    return inv.trapKind;
  }

  /** Set a trap on the ground below (wx, wy). */
  place(wx: number, wy: number): boolean {
    const g = this.g, p = g.player, inv = g.inv;
    if (this.cd > 0 || p.toolLock > 0 || p.dead) return false;
    const k = inv.trapKind;
    let x = g.runAim(wx);
    if (!sameRegion(x, p.x)) return false;
    x = Math.max(p.x - TRAP_REACH, Math.min(p.x + TRAP_REACH, x));
    void wy;
    if (k === 'c4' && this.c4.filter((o) => o.alive).length >= C4_MAX) {
      g.popups.add('Detonate the C4 first!', p.x, p.y + 1.8, '#ff9a8a', 0.7, 1.2, 'trap');
      return false;
    }
    if (!inv.useTrap(k)) {
      g.popups.add('No ' + TRAP_NAMES[k] + ' left', p.x, p.y + 1.8, '#ff9a8a', 0.7, 1.6, 'trap');
      g.supplies.shopHint(TRAP_NAMES[k]);
      return false;
    }
    inv.version++;
    this.cd = 0.3;
    const gy = roomAt(x) >= 0 ? g.rooms.floorY(roomAt(x)) : g.terrain.groundAt(x);
    if (k === 'tnt') {
      g.createObj('tnt', rectPoly(0.55, 0.55), x, gy + 0.3, 0, 'tnt', { structure: true });
    } else if (k === 'c4') {
      const o = g.createObj('metal', rectPoly(0.34, 0.16), x, gy + 0.09, 0, 'c4', { structure: true });
      if (o) this.c4.push(o);
    } else this.bears.push({ x, armed: true });
    g.sound('clang', x, 0.4);
    return true;
  }

  get hasC4(): boolean {
    return this.c4.some((o) => o.alive);
  }

  /** BOOM: every C4 charge goes off. */
  detonate(): void {
    const g = this.g;
    let n = 0;
    for (const o of this.c4) {
      if (!o.alive) continue;
      g.queueExplosion(o.x, o.y, 0.05 + n * 0.08, 1.3, 4.5, 0, 0);
      g.removeObj(o);
      n++;
    }
    this.c4.length = 0;
    if (n > 0) g.popups.add('DETONATE!', g.player.x, g.player.y + 2, '#ff6b6b', 1.1, 1.2, 'c4');
  }

  /** 10 Hz: bear traps snap. */
  tick(dt: number): void {
    const g = this.g;
    if (this.cd > 0) this.cd -= dt;
    for (let i = this.bears.length - 1; i >= 0; i--) {
      const t = this.bears[i]!;
      if (!t.armed) continue;
      for (const c of g.creatures.list) {
        if (!c.alive || c.dead || Math.abs(c.x - t.x) > 0.45 || c.y - g.terrain.groundAt(c.x) > 1.6 && roomAt(c.x) < 0) continue;
        t.armed = false;
        this.caught++;
        g.creatures.damage(c, BEAR_HURT, 'impact');
        if (!c.dead) g.creatures.limp(c, BEAR_HOLD);
        g.popups.add('SNAP!', t.x, c.y + 1.2, '#ff9a8a', 0.9, 1);
        g.sound('clang', t.x, 1);
        break;
      }
    }
    if (this.bears.length > 12) this.bears.splice(0, this.bears.length - 12);
    if (this.c4.length > 0 && this.c4.some((o) => !o.alive)) {
      const alive = this.c4.filter((o) => o.alive);
      this.c4.length = 0;
      this.c4.push(...alive);
    }
  }
}
