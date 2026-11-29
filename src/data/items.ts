/**
 * Things the wizard can find. He starts with telekinesis only; everything else is somewhere in
 * town (see data/buildings.ts for what is inside which building, data/discover.ts for the outdoor
 * spots and the mushrooms that only grow when you create the right conditions).
 */
import { POTIONS, WEAPONS, TOOLS } from './tools';
import { STRAINS, type StrainId } from './fungi';

export type KeyId = 'truck' | 'dozer';
export type TrapKind = 'tnt' | 'c4' | 'bear';
export type Item =
  | { kind: 'tool'; id: 'bomb' | 'hammer' | 'grenade' | 'nuke' | 'trap' }
  | { kind: 'weapon'; i: number }
  | { kind: 'potion'; i: number }
  | { kind: 'key'; id: KeyId }
  | { kind: 'ammo'; w: number; n: number };
export const KEY_NAMES: Record<KeyId, string> = { truck: 'Fire truck keys', dozer: 'Bulldozer keys' };
export const TRAP_NAMES: Record<TrapKind, string> = { tnt: 'TNT', c4: 'C4', bear: 'Bear trap' };

export const FIRE_POTION = 0, MERULE_POTION = 1, ACID_POTION = 2, WATER_POTION = 3, FROST_POTION = 4, LIGHTNING_POTION = 5;
export const SWORD = 0, PISTOL = 1, AK47 = 2, ROCKET = 3, LASER = 4;

export function itemName(it: Item): string {
  if (it.kind === 'tool') return TOOLS.find((t) => t.id === it.id)?.label ?? it.id;
  if (it.kind === 'weapon') return WEAPONS[it.i]?.name ?? 'weapon';
  if (it.kind === 'key') return KEY_NAMES[it.id];
  if (it.kind === 'ammo') return it.n + ' ' + (WEAPONS[it.w]?.name ?? 'gun') + ' ammo';
  const p = POTIONS[it.i];
  return p ? p.name + (p.fungal ? ' spores' : ' potion') : 'potion';
}

export function itemKey(it: Item): string {
  if (it.kind === 'tool' || it.kind === 'key') return it.kind + ':' + it.id;
  if (it.kind === 'ammo') return 'ammo:' + it.w;
  return it.kind + ':' + it.i;
}

/** Potion index of a fungus strain's potion. */
export function strainPotion(strain: StrainId | number): number {
  if (strain === STRAINS[0]!.id) return MERULE_POTION;
  return POTIONS.findIndex((p) => p.fungal && p.strain === strain);
}
