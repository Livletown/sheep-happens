/**
 * Things the wizard can find. He starts with telekinesis only; everything else is somewhere in
 * town (see data/buildings.ts for what is inside which building, data/discover.ts for the outdoor
 * spots and the mushrooms that only grow when you create the right conditions).
 */
import { POTIONS, WEAPONS, TOOLS } from './tools';
import { STRAINS, type StrainId } from './fungi';

export type Item = { kind: 'tool'; id: 'bomb' | 'hammer' | 'grenade' | 'nuke' } | { kind: 'weapon'; i: number } | { kind: 'potion'; i: number };

export const FIRE_POTION = 0, MERULE_POTION = 1, ACID_POTION = 2, WATER_POTION = 3, FROST_POTION = 4, LIGHTNING_POTION = 5;
export const SWORD = 0, PISTOL = 1, AK47 = 2, ROCKET = 3, LASER = 4;

export function itemName(it: Item): string {
  if (it.kind === 'tool') return TOOLS.find((t) => t.id === it.id)?.label ?? it.id;
  if (it.kind === 'weapon') return WEAPONS[it.i]?.name ?? 'weapon';
  const p = POTIONS[it.i];
  return p ? p.name + ' potion' : 'potion';
}

export function itemKey(it: Item): string {
  return it.kind === 'tool' ? 'tool:' + it.id : it.kind + ':' + it.i;
}

/** Potion index of a fungus strain's potion. */
export function strainPotion(strain: StrainId | number): number {
  if (strain === STRAINS[0]!.id) return MERULE_POTION;
  return POTIONS.findIndex((p) => p.fungal && p.strain === strain);
}
