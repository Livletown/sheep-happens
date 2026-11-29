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
  { item: { kind: 'tool', id: 'trap' }, hint: 'A survivalist left a trap kit (TNT, C4, bear traps) in a crate, one level down in the forest bunker.' },
  { item: { kind: 'key', id: 'truck' }, hint: 'The firefighters keep the fire truck keys on them.' },
  { item: { kind: 'key', id: 'dozer' }, hint: 'The builder never lets go of his bulldozer keys.' },
  { item: { kind: 'tool', id: 'nuke' }, hint: 'Only the army-grade police (5 stars: the whole town on fire) carries one. Take it from him.' },
  { item: { kind: 'weapon', i: AK47 }, hint: "SWAT-level police (3 stars) carry them. Or crack the steel safe of the pawn shop, out in the suburbs." },
  { item: { kind: 'weapon', i: SWORD }, hint: 'Stuck in a stone in the Whispering Woods. A sledgehammer might help. (The museum only has a replica.)' },
  { item: { kind: 'weapon', i: ROCKET }, hint: 'Only the heavy police squad (4 stars) carries one.' },
  { item: { kind: 'weapon', i: LASER }, hint: "The harbour laboratory's tesla coil hides it. It takes a jolt of lightning." },
  { item: { kind: 'tool', id: 'hammer' }, hint: "In the builders' toolbox, in the farm shed." },
  { item: { kind: 'tool', id: 'bomb' }, hint: "In the steel explosives locker at the quarry of the Grumbling Mine. It takes a blast to crack it (gas cylinders?)." },
  { item: { kind: 'potion', i: FIRE_POTION }, hint: 'The baker always keeps one on him.' },
  { item: { kind: 'potion', i: WATER_POTION }, hint: 'Break a fire hydrant in the street.' },
  { item: { kind: 'potion', i: ACID_POTION }, hint: "In the apothecary's jars." },
  { item: { kind: 'potion', i: FROST_POTION }, hint: "In the farm dairy's chest freezer. Melt it, or smash it." },
  { item: { kind: 'potion', i: LIGHTNING_POTION }, hint: "The cast-iron fuse box of the power station, down at the harbour. Hit it hard." },
];

/** How each wild mushroom shows up (the conditions are checked in entities/wild.ts). */
export const WILD_HINTS: Record<number, string> = {
  [MERULE]: 'Dry rot: grows on wood that stays wet for a while.',
  [CORDYCEPS]: 'Zombie fungus: sprouts from a body left to rot.',
  [PUFFBALL]: 'Puffball: pops up in lush grass after rain.',
  [ARMILLAIRE]: 'Honey fungus: fruits on a fallen tree.',
  [COPRIN]: 'Ink cap: loves soil soaked with blood.',
  [AMADOU]: 'Exploding tinder: grows on a tree scarred by fire or lightning.',
};

/** "How do I get this?" (shown on locked buttons). */
export function hintFor(it: Item, strain?: number): string {
  if (strain !== undefined && WILD_HINTS[strain]) return WILD_HINTS[strain]!;
  const k = itemKey(it);
  for (const h of HOW) if (itemKey(h.item) === k) return h.hint;
  return 'Somewhere in town, or on the farm.';
}

/**
 * What villagers mutter now and then (only about things you haven't got yet). Keyed like itemKey().
 */
export const GOSSIP: Record<string, readonly string[]> = {
  'weapon:1': ['If a cop ever dropped his gun... I would NOT pick it up. Probably.', 'Those policemen sleep with their pistols, you know.'],
  'tool:nuke': ['They say at five stars the police bring a TINY NUCLEAR BOMB. Tiny! Nuclear!', 'Burn the whole town and the big guns come out. The very big guns.'],
  'tool:grenade': ['Since the alarms, the cops walk around with grenades. GRENADES!', 'Make the police nervous and they bring out the pineapples.'],
  'weapon:2': ["The pawnbroker moved to the suburbs. With his safe. And the rifle in it.", 'When it gets really bad, the SWAT shows up. With rifles.'],
  'weapon:0': ['The sword in the museum? A replica. The real one is stuck in a stone in the woods.', 'Nobody could pull the sword out of the stone. Nobody tried a sledgehammer, though.'],
  'weapon:3': ['My nephew is in the heavy squad. He carries a rocket launcher. To work!', 'If the whole town is after you, the big guns come out.'],
  'weapon:4': ['The professor moved his lab to the harbour. His tesla coil hides something shiny.', 'A good jolt of lightning, and that coil spits out its secret.'],
  'tool:hammer': ['The builders left their toolbox in the farm shed. Lazy lot.', "There's a sledgehammer in that toolbox at the farm. Don't tell anyone."],
  'tool:bomb': ["The miners keep their dynamite in a steel locker at the mine's quarry. You'd need a bang to open it.", 'Those gas cylinders at the mine... one bang, and the dynamite locker pops open.'],
  'potion:0': ['The baker never lets go of his fire potion. Says it keeps the oven happy.', "Ever wondered why the baker's bread is always so... flamy?"],
  'potion:3': ['Those fire hydrants are full of water. Shocking, I know.', 'Kids used to knock the hydrants over in summer. Splash!'],
  'potion:2': ['The apothecary keeps acid in glass jars. On a shelf. What could go wrong?', "Don't drop the apothecary's jars. That's how I lost my eyebrows."],
  'potion:4': ["The farm's freezer is colder than my mother-in-law. Something in there is VERY cold.", 'Melt the dairy freezer and grab what falls out.'],
  'potion:5': ['The fuse box at the harbour power station hums. Like it wants to get out.', 'Smack that fuse box and you get lightning in a bottle. Allegedly.'],
};

/** For wild mushrooms: what people say about where they grow. */
/** hints about getting away from the police */
export const STEALTH_GOSSIP: readonly string[] = [
  'My cousin hid from the police in a bin for a whole day. He smelled... different.',
  'Garden gnomes are magic, you know. Break one and maybe you vanish. Or maybe you just broke a gnome.',
  "The police only come if somebody sees you. That's why I never look.",
  "Take a knocked-out fellow's clothes and you're one of us. Just don't run around like a lunatic.",
  "In the police cells the key sits on the guard's table. He watches it like a hawk. When he looks.",
  'Five stars? You would have to burn the whole town down for that.',
];
export const WILD_GOSSIP: Record<number, string> = {
  [MERULE]: 'Leave wood wet long enough and the dry rot comes. Weird name, dry rot.',
  [CORDYCEPS]: 'Grandpa says the dead grow mushrooms. Grandpa is weird.',
  [PUFFBALL]: 'After a rain on a nice lawn: puffballs everywhere!',
  [ARMILLAIRE]: 'Honey mushrooms love a fallen tree.',
  [COPRIN]: 'Ink caps grow where blood was spilled. Lovely.',
  [AMADOU]: 'A tree struck by lightning grows tinder fungus. Handy for fires!',
};
