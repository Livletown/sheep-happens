/**
 * Getting away from the police:
 * - they only chase what they see: a policeman sees the wizard within SIGHT (same place), unless
 *   he is hidden, invisible or disguised. When nobody sees him, they go to where he was last
 *   seen and search; meanwhile the alert drains as if he were lying low;
 * - hiding places: inside a building (if no policeman is in the room), inside a bin (HIDE),
 *   in a car that stands still with no policeman close by;
 * - the invisibility potion: a while of being nobody;
 * - the disguise: he looks like a villager... as long as he behaves like one. Running, jumping
 *   or using a tool near a policeman, or any crime, and "IT'S THE WIZARD!".
 */
import { roomAt, sameRegion } from '../core/world';
import type { Obj } from './types';
import type { Game } from '../game';

export const SIGHT = 18;
export const INVISIBLE_T = 20;
/** the police count him as lost (the alert drains faster) after this long unseen */
export const LOST_T = 6;
/** police who saw him within this many seconds follow him into a building; later, they search the street */
export const FOLLOW_MEMORY = 8;

export class Stealth {
  /** hiding inside this bin */
  bin: Obj | null = null;
  invisibleT = 0;
  disguised = false;
  /** where a policeman last saw the wizard, and how long ago */
  lastSeenX = 0;
  sinceSeen = 99;
  blown = 0;
  /** vanishing draughts carried (found in garden gnomes) */
  draughts = 0;

  constructor(private g: Game) {}

  /** Can the police see him at all right now (not counting distance)? */
  get concealed(): boolean {
    const g = this.g, p = g.player;
    if (this.bin || this.invisibleT > 0 || this.disguised) return true;
    const r = roomAt(p.x);
    if (r >= 0) {
      // indoors: hidden unless a policeman is in the same room
      return !g.creatures.list.some((c) => c.alive && !c.dead && c.type === 'police' && roomAt(c.x) === r);
    }
    if (g.vehicle.driving && g.vehicle.car) {
      const v = g.vehicle.car.body.linvel();
      if (Math.hypot(v.x, v.y) < 0.6 && !g.creatures.list.some((c) => c.alive && !c.dead && c.type === 'police' && Math.abs(c.x - p.x) < 8)) return true;
    }
    return false;
  }

  /** Does some policeman see him now? */
  copSees(): boolean {
    if (this.concealed) return false;
    const p = this.g.player;
    return this.g.creatures.list.some((c) => c.alive && !c.dead && c.type === 'police' && Math.abs(c.x - p.x) < SIGHT && sameRegion(c.x, p.x));
  }

  /** Somebody saw him do something (a crime): the police now know where he is. */
  seen(x: number): void {
    this.lastSeenX = x;
    this.sinceSeen = 0;
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, p = g.player;
    if (this.invisibleT > 0) this.invisibleT -= dt;
    if (this.copSees()) this.seen(p.x);
    else this.sinceSeen += dt;
    // nobody sees him: the alert drains (like hiding)
    g.wanted.hiding = this.sinceSeen > LOST_T;
    if (this.bin && !this.bin.alive) this.leaveBin();
    // a disguised wizard has to behave like a villager near the police
    if (this.disguised && !p.dead) {
      const near = g.creatures.list.some((c) => c.alive && !c.dead && c.type === 'police' && Math.abs(c.x - p.x) < 12 && sameRegion(c.x, p.x));
      if (near && (Math.abs(p.vx) > 4.2 || !p.grounded || g.aimActive || g.swing.active || g.weapons.down)) this.blow('acting strange');
    }
  }

  /** The disguise falls: they know it's him. */
  blow(why: string): void {
    if (!this.disguised) return;
    const g = this.g, p = g.player;
    this.disguised = false;
    this.blown++;
    g.popups.add("IT'S THE WIZARD!", p.x, p.y + 1.8, '#ff6b6b', 1, 1.6, 'blown');
    g.sound('hey', p.x, 1);
    this.seen(p.x);
    void why;
  }

  /** A knocked-out or dead villager whose clothes he can borrow (or he is disguised: take them off). */
  outfitHere(): boolean {
    const g = this.g, p = g.player;
    if (this.disguised) return false;
    for (const c of g.creatures.list) if (c.alive && c.type === 'villager' && (c.dead || c.state === 'limp') && Math.abs(c.x - p.x) < 1.4 && Math.abs(c.y - p.y) < 1.5) return true;
    for (const o of g.objs) if (o.alive && o.statue && o.statue.kind === 'corpse' && o.statue.type === 'villager' && !o.statue.bones && Math.abs(o.x - p.x) < 1.4 && Math.abs(o.y - p.y) < 1.5) return true;
    return false;
  }

  /** Drink a vanishing draught. */
  vanish(): void {
    const g = this.g, p = g.player;
    if (this.draughts <= 0) return;
    this.draughts--;
    this.invisibleT = INVISIBLE_T;
    g.popups.add('*poof*', p.x, p.y + 1.6, '#d6c8ff', 0.9, 1.2, 'vanish');
    g.sound('pop', p.x, 1);
  }

  toggleDisguise(): void {
    const g = this.g, p = g.player;
    this.disguised = !this.disguised;
    g.popups.add(this.disguised ? 'Just a villager...' : 'Back to wizard', p.x, p.y + 1.8, '#fff4c2', 0.7, 1, 'disguise');
    g.sound('soft', p.x, 0.6);
  }

  // ---- bins

  binHere(): Obj | null {
    const g = this.g, p = g.player;
    if (this.bin || p.dead || g.vehicle.driving || roomAt(p.x) >= 0) return null;
    for (const o of g.objs) if (o.alive && o.tag === 'bin' && Math.abs(o.x - p.x) < 1.2 && Math.abs(o.angle) < 0.5) return o;
    return null;
  }

  enterBin(o: Obj): void {
    const g = this.g, p = g.player;
    this.bin = o;
    p.col.setEnabled(false);
    p.body.setGravityScale(0, true);
    g.teleportPlayer(o.x, o.y);
    g.popups.add('(in the bin)', o.x, o.y + 1.2, '#cfe3ec', 0.6, 1, 'bin');
    g.sound('soft', o.x, 0.6);
  }

  leaveBin(): void {
    const g = this.g, p = g.player, o = this.bin;
    if (!o) return;
    this.bin = null;
    p.col.setEnabled(true);
    p.body.setGravityScale(1, true);
    g.teleportPlayer(o.alive ? o.x : p.x, g.terrain.groundAt(o.alive ? o.x : p.x) + 1.5);
    g.sound('soft', p.x, 0.6);
  }

  /** Every step while in a bin: stay inside it. */
  step(): void {
    const o = this.bin;
    if (!o) return;
    const p = this.g.player;
    p.body.setTranslation({ x: o.x, y: o.y }, true);
    p.body.setLinvel({ x: 0, y: 0 }, true);
  }
}
