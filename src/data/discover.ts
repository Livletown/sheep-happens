/**
 * How things are got, and the hints the menus show for what you have not got yet. Nothing lies
 * around: every find appears through a condition. A policeman you kill drops his gun; things hidden
 * in containers fall out when you break, burn or jolt them; mushroom potions grow wild only where
 * you created their conditions.
 */
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU } from './fungi';
import { itemKey, type Item, FIRE_POTION, ACID_POTION, WATER_POTION, FROST_POTION, LIGHTNING_POTION, SWORD, PISTOL, AK47, ROCKET, LASER } from './items';

/** The condition for every find (also the hint on its locked button). */
export const HOW: readonly { item: Item; hint: string }[] = [
  { item: { kind: 'weapon', i: PISTOL }, hint: 'Every policeman carries one. Take it from him.' },
  { item: { kind: 'tool', id: 'grenade' }, hint: 'Armed police (2 stars) carry grenades.' },
  { item: { kind: 'weapon', i: AK47 }, hint: 'SWAT-level police (3 stars) carry them. Or crack the pawn shop safe.' },
  { item: { kind: 'weapon', i: SWORD }, hint: "Behind the glass of the museum's display case." },
  { item: { kind: 'weapon', i: ROCKET }, hint: "Among the fireworks shop's boxes. They need a spark." },
  { item: { kind: 'weapon', i: LASER }, hint: "The laboratory's tesla coil hides it. Give it a jolt." },
  { item: { kind: 'tool', id: 'hammer' }, hint: "In the builders' toolbox, in the farm shed." },
  { item: { kind: 'tool', id: 'bomb' }, hint: 'In the dynamite crate at the farm quarry.' },
  { item: { kind: 'potion', i: FIRE_POTION }, hint: 'The baker always keeps one on him.' },
  { item: { kind: 'potion', i: WATER_POTION }, hint: 'Break a fire hydrant in the street.' },
  { item: { kind: 'potion', i: ACID_POTION }, hint: "In the apothecary's jars." },
  { item: { kind: 'potion', i: FROST_POTION }, hint: 'Inside the ice-cream cart, if it gets hot or smashed.' },
  { item: { kind: 'potion', i: LIGHTNING_POTION }, hint: "The power station's fuse box." },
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

/** "How do I get this?" (shown on locked buttons). */
export function hintFor(it: Item, strain?: number): string {
  if (strain !== undefined && WILD_HINTS[strain]) return WILD_HINTS[strain]!;
  const k = itemKey(it);
  for (const h of HOW) if (itemKey(h.item) === k) return h.hint;
  return 'Somewhere in town, or on the farm.';
}
