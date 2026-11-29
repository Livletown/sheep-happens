/**
 * What the wizard has found. Telekinesis is his own power; everything else must be found.
 * - guns use ammunition (found now and then, or bought at the pawn shop);
 * - each potion holds POTION_CHARGES throws and is refilled only where it was found;
 * - mushroom spores need mushroom power (POWER_MAX), which comes back on mycelium, in lush grass,
 *   in the woods, and by eating mushrooms;
 * - traps (TNT, C4, bear traps) come in kits;
 * - keys open the fire truck and the bulldozer.
 * `version` changes whenever something the HUD shows changes (no per-frame DOM work).
 * Pure logic (headless tests).
 */
import type { ToolId } from '../data/tools';
import { POTIONS, WEAPONS } from '../data/tools';
import type { Item, KeyId, TrapKind } from '../data/items';

/** throws per potion refill */
export const POTION_CHARGES = 10;
/** mushroom power: maximum, and what one spore throw costs */
export const POWER_MAX = 100;
export const SPORE_COST = 34;
/** bombs and grenades: how many come with the find, a pack at the pawn shop, its price */
export const THROWN = {
  bomb: { start: 4, pack: 3, price: 60 },
  grenade: { start: 5, pack: 4, price: 40 },
} as const;
/** ammunition: what a newly found gun comes with, what a pack holds, what it costs ($), the most you can carry */
export const AMMO = [
  { start: 0, pack: 0, price: 0, max: 0 }, // sword: none needed
  { start: 12, pack: 12, price: 20, max: 60 }, // pistol
  { start: 60, pack: 30, price: 40, max: 240 }, // AK-47
  { start: 3, pack: 2, price: 90, max: 10 }, // rocket launcher
  { start: 60, pack: 40, price: 50, max: 200 }, // laser pistol (charge)
] as const;
/** traps: a found kit, a bought pack, its price */
export const TRAP_KIT: Record<TrapKind, { start: number; pack: number; price: number }> = {
  tnt: { start: 3, pack: 2, price: 40 },
  c4: { start: 2, pack: 2, price: 80 },
  bear: { start: 3, pack: 3, price: 30 },
};

export class Inventory {
  readonly tools = new Set<ToolId>(['hand']);
  readonly weapons = new Set<number>();
  readonly potions = new Set<number>();
  readonly keys = new Set<KeyId>();
  /** ammunition per weapon index */
  readonly ammo: number[] = WEAPONS.map(() => 0);
  /** throws left per potion index (elemental potions) */
  readonly charges: number[] = POTIONS.map(() => 0);
  /** where each potion was found (refills there) */
  readonly foundAt: (number | null)[] = POTIONS.map(() => null);
  readonly traps: Record<TrapKind, number> = { tnt: 0, c4: 0, bear: 0 };
  trapKind: TrapKind = 'tnt';
  /** bombs and grenades left */
  bombs = 0;
  grenades = 0;
  /** mushroom power */
  power = 0;
  version = 0;
  /** in prison: everything but telekinesis is confiscated */
  locked = false;
  /** everything unlimited (tests, ?all=1) */
  infinite = false;

  constructor(all = false) {
    if (all) this.unlockAll();
  }

  unlockAll(): void {
    this.tools.add('bomb');
    this.tools.add('hammer');
    this.tools.add('grenade');
    this.tools.add('nuke');
    this.tools.add('trap');
    WEAPONS.forEach((_, i) => this.weapons.add(i));
    POTIONS.forEach((_, i) => this.potions.add(i));
    this.keys.add('truck');
    this.keys.add('dozer');
    this.ammo.forEach((_, i) => (this.ammo[i] = AMMO[i]?.max ?? 0));
    this.charges.fill(POTION_CHARGES);
    this.traps.tnt = this.traps.c4 = this.traps.bear = 9;
    this.bombs = this.grenades = 9;
    this.power = POWER_MAX;
    this.infinite = true;
    this.version++;
  }

  has(it: Item): boolean {
    if (it.kind === 'tool') return this.tools.has(it.id);
    if (it.kind === 'weapon') return this.weapons.has(it.i);
    if (it.kind === 'key') return this.keys.has(it.id);
    if (it.kind === 'ammo') return false;
    return this.potions.has(it.i);
  }

  /** Returns true if it was new (or worth announcing: ammunition). */
  give(it: Item, x = 0): boolean {
    if (it.kind === 'ammo') {
      const a = AMMO[it.w];
      if (!a) return false;
      this.ammo[it.w] = Math.min(a.max, this.ammo[it.w]! + it.n);
      this.version++;
      return true;
    }
    if (this.has(it)) return false;
    if (it.kind === 'tool') {
      this.tools.add(it.id);
      if (it.id === 'trap') for (const k of ['tnt', 'c4', 'bear'] as const) this.traps[k] += TRAP_KIT[k].start;
      if (it.id === 'bomb') this.bombs += THROWN.bomb.start;
      if (it.id === 'grenade') this.grenades += THROWN.grenade.start;
    } else if (it.kind === 'weapon') {
      this.weapons.add(it.i);
      this.ammo[it.i] = Math.max(this.ammo[it.i]!, AMMO[it.i]?.start ?? 0);
    } else if (it.kind === 'key') this.keys.add(it.id);
    else {
      this.potions.add(it.i);
      if (POTIONS[it.i]?.fungal) this.power = Math.max(this.power, POWER_MAX);
      else {
        this.charges[it.i] = POTION_CHARGES;
        this.foundAt[it.i] = x;
      }
    }
    this.version++;
    return true;
  }

  /** Can this top-bar tool be used at all? (potion / weapons need at least one found) */
  toolAvailable(t: ToolId): boolean {
    if (this.locked && t !== 'hand') return false;
    if (t === 'potion') return [...this.potions].some((i) => !POTIONS[i]?.fungal);
    if (t === 'spore') return [...this.potions].some((i) => POTIONS[i]?.fungal);
    if (t === 'weapon') return this.weapons.size > 0;
    return this.tools.has(t);
  }

  /** One shot of this weapon: false when the magazine is empty. */
  useAmmo(w: number): boolean {
    if (this.infinite || !AMMO[w] || AMMO[w].max === 0) return true;
    if (this.ammo[w]! <= 0) return false;
    this.ammo[w]!--;
    return true;
  }

  /** One throw of this potion: charges for elemental ones, mushroom power for spores. */
  usePotion(i: number): boolean {
    if (this.infinite) return true;
    const p = POTIONS[i];
    if (!p) return false;
    if (p.fungal) {
      if (this.power < SPORE_COST) return false;
      this.power -= SPORE_COST;
      return true;
    }
    if (this.charges[i]! <= 0) return false;
    this.charges[i]!--;
    return true;
  }

  /** One bomb / grenade thrown: false when there are none left. */
  useThrown(k: 'bomb' | 'grenade'): boolean {
    if (this.infinite) return true;
    if (k === 'bomb') {
      if (this.bombs <= 0) return false;
      this.bombs--;
    } else {
      if (this.grenades <= 0) return false;
      this.grenades--;
    }
    this.version++;
    return true;
  }

  useTrap(k: TrapKind): boolean {
    if (this.infinite) return true;
    if (this.traps[k] <= 0) return false;
    this.traps[k]--;
    return true;
  }

  /** Mushroom power comes back (capped). */
  addPower(n: number): void {
    this.power = Math.max(0, Math.min(POWER_MAX, this.power + n));
  }

  get count(): number {
    return this.tools.size - 1 + this.weapons.size + this.potions.size + this.keys.size;
  }
}
