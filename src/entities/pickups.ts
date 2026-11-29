/**
 * Things lying around to be found: tools, weapons and potions in the street and in the buildings,
 * and wild mushrooms that grew because of what you did (picking one teaches you its potion).
 * Walk into one to take it.
 */
import type { Item } from '../data/items';
import { itemName } from '../data/items';
import { color, P_SPORE, P_RING, P_SPARK } from '../fx/particles';
import type { Game } from '../game';

export interface Pickup {
  item: Item;
  x: number;
  y: number;
  taken: boolean;
  /** fungus strain for a wild mushroom, -1 otherwise */
  strain: number;
  /** age (bobbing, growing in) */
  t: number;
}

export class Pickups {
  readonly list: Pickup[] = [];
  /** last thing found (the app shows it in the HUD and selects it) */
  found: Item | null = null;
  total = 0;

  constructor(private g: Game) {}

  add(item: Item, x: number, y: number, strain = -1): Pickup | null {
    if (this.g.inv.has(item)) return null;
    if (this.list.some((p) => !p.taken && p.item.kind === item.kind && (p.item.kind === 'tool' ? p.item.id === (item as { id: string }).id : (p.item as { i: number }).i === (item as { i: number }).i))) return null;
    const p: Pickup = { item, x, y, taken: false, strain, t: 0 };
    this.list.push(p);
    return p;
  }

  /** Wild mushroom of a strain already waiting somewhere? */
  hasWild(strain: number): boolean {
    return this.list.some((p) => !p.taken && p.strain === strain);
  }

  /** Every step: the wizard takes what he walks into. */
  step(dt: number): void {
    const g = this.g, pl = g.player;
    if (this.list.length === 0) return;
    for (const p of this.list) {
      if (p.taken) continue;
      p.t += dt;
      if (pl.dead) continue;
      if (Math.abs(pl.x - p.x) < 0.85 && pl.y - 1.3 < p.y && p.y < pl.y + 1.9) this.take(p);
    }
    if (this.list.some((p) => p.taken)) {
      for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.taken) this.list.splice(i, 1);
    }
  }

  take(p: Pickup): void {
    const g = this.g, R = g.rng;
    p.taken = true;
    if (!g.inv.give(p.item, p.x)) return;
    this.found = p.item;
    this.total++;
    const wild = p.strain >= 0;
    g.popups.add((wild ? 'NEW POTION: ' : 'FOUND: ') + itemName(p.item).toUpperCase() + '!', p.x, p.y + 1.4, wild ? '#c9f27b' : '#ffe066', 1.1, 2.2, 'found');
    g.sound(wild ? 'spore' : 'tweet', p.x, 1);
    g.sound('pop', p.x, 0.7);
    const c1 = color(wild ? '#c9f27b' : '#ffe066'), c2 = color('#ffffff');
    for (let i = 0; i < 22; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(1, 4);
      g.particles.emit(wild ? P_SPORE : P_SPARK, p.x, p.y, Math.cos(a) * sp, Math.sin(a) * sp + 1, R.range(0.5, 1.1), wild ? R.range(0.05, 0.1) : 0.05, i % 2 ? c1 : c2, wild ? 0.3 : -4, 1);
    }
    g.particles.emit(P_RING, p.x, p.y, 0, 0, 0.35, 1.3, c1, 0, 0);
  }
}
