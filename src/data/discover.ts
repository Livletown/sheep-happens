/**
 * Where things are found, and the hints the menus show for what you have not found yet.
 * Mushroom potions are never lying around: each species only grows wild when you create its
 * conditions in the world, and you learn its potion by picking it.
 */
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU } from './fungi';
import { BUILDINGS, ENTERABLE } from './buildings';
import { itemKey, type Item, WATER_POTION, FROST_POTION } from './items';

/** Finds lying outside, in the street. */
export const OUTDOOR: readonly { item: Item; where: 'shed' | 'tower' | 'fountain' | 'icecart'; hint: string }[] = [
  { item: { kind: 'tool', id: 'hammer' }, where: 'shed', hint: 'Left behind by the builders, near the shed.' },
  { item: { kind: 'tool', id: 'bomb' }, where: 'tower', hint: 'The demolition crew keeps them by the old tower.' },
  { item: { kind: 'potion', i: WATER_POTION }, where: 'fountain', hint: 'Fill a flask at the fountain.' },
  { item: { kind: 'potion', i: FROST_POTION }, where: 'icecart', hint: 'The ice-cream cart is very, very cold.' },
];

/** How each wild mushroom shows up (the conditions are checked in entities/wild.ts). */
export const WILD_HINTS: Record<number, string> = {
  [MERULE]: 'Mérule: grows on wood that stays wet for a while.',
  [CORDYCEPS]: 'Cordyceps: sprouts from a body left to rot.',
  [PUFFBALL]: 'Vesse-de-loup: pops up in lush grass after rain.',
  [ARMILLAIRE]: 'Armillaire: fruits on a fallen tree.',
  [COPRIN]: 'Coprin: loves soil soaked with blood.',
  [AMADOU]: 'Amadouvier: grows on a tree scarred by fire or lightning.',
};

const BUILDING_NAMES: Record<string, string> = {
  police: 'the police station', bakery: 'the bakery', apothecary: 'the apothecary', museum: 'the museum',
  pawnshop: 'the pawn shop', fireworks: 'the fireworks shop', lab: 'the laboratory', powerhouse: 'the power station',
};

/** "Where do I find this?" (shown on locked buttons). */
export function hintFor(it: Item, strain?: number): string {
  if (strain !== undefined && WILD_HINTS[strain]) return WILD_HINTS[strain]!;
  const k = itemKey(it);
  for (const o of OUTDOOR) if (itemKey(o.item) === k) return o.hint;
  for (const id of ENTERABLE) {
    const r = BUILDINGS[id].room;
    if (r && itemKey(r.item) === k) return 'Somewhere inside ' + BUILDING_NAMES[id] + '.';
  }
  return 'Somewhere in town.';
}
