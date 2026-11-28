/**
 * What the wizard has found. Telekinesis is his own power; everything else must be found in town.
 * `version` changes on every find so the HUD can refresh without per-frame DOM work.
 * Pure logic (headless tests).
 */
import type { ToolId } from '../data/tools';
import { POTIONS, WEAPONS } from '../data/tools';
import type { Item } from '../data/items';

export class Inventory {
  readonly tools = new Set<ToolId>(['hand']);
  readonly weapons = new Set<number>();
  readonly potions = new Set<number>();
  version = 0;
  /** in prison: everything but telekinesis is confiscated */
  locked = false;

  constructor(all = false) {
    if (all) this.unlockAll();
  }

  unlockAll(): void {
    this.tools.add('bomb');
    this.tools.add('hammer');
    this.tools.add('grenade');
    this.tools.add('nuke');
    WEAPONS.forEach((_, i) => this.weapons.add(i));
    POTIONS.forEach((_, i) => this.potions.add(i));
    this.version++;
  }

  has(it: Item): boolean {
    if (it.kind === 'tool') return this.tools.has(it.id);
    if (it.kind === 'weapon') return this.weapons.has(it.i);
    return this.potions.has(it.i);
  }

  /** Returns true if it was new. */
  give(it: Item): boolean {
    if (this.has(it)) return false;
    if (it.kind === 'tool') this.tools.add(it.id);
    else if (it.kind === 'weapon') this.weapons.add(it.i);
    else this.potions.add(it.i);
    this.version++;
    return true;
  }

  /** Can this top-bar tool be used at all? (potion / weapons need at least one found) */
  toolAvailable(t: ToolId): boolean {
    if (this.locked && t !== 'hand') return false;
    if (t === 'potion') return this.potions.size > 0;
    if (t === 'weapon') return this.weapons.size > 0;
    return this.tools.has(t);
  }

  get count(): number {
    return this.tools.size - 1 + this.weapons.size + this.potions.size;
  }
}
