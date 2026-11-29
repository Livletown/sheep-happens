import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, type EffectId } from './effects';
import { STRAINS, MERULE, type StrainId } from './fungi';

export type ToolId = 'bomb' | 'potion' | 'spore' | 'hammer' | 'hand' | 'weapon' | 'grenade' | 'nuke' | 'trap';

export interface ToolDef {
  id: ToolId;
  /** the word under its button */
  short: string;
  label: string;
  icon: string;
  /** throw: drag-release arc; tap: one action at the finger; grab: telekinesis; shoot: hold to fire at the finger */
  mode: 'throw' | 'tap' | 'grab' | 'shoot';
  cooldown: number;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'bomb', short: 'Bombs', label: 'Bombs', icon: '💣', mode: 'throw', cooldown: 0.4 },
  { id: 'potion', short: 'Potions', label: 'Potions', icon: '🧪', mode: 'throw', cooldown: 0.35 },
  // mushroom spores (they cost mushroom power)
  { id: 'spore', short: 'Spores', label: 'Spores', icon: '🍄', mode: 'throw', cooldown: 0.35 },
  { id: 'hammer', short: 'Hammer', label: 'Sledgehammer', icon: '🔨', mode: 'tap', cooldown: 0.42 },
  { id: 'hand', short: 'Grab', label: 'Telekinesis', icon: '✋', mode: 'grab', cooldown: 0 },
  { id: 'weapon', short: 'Weapons', label: 'Weapons', icon: '⚔️', mode: 'shoot', cooldown: 0 },
  // a little grenade: a sharp blast that breaks and throws things, but starts no fire
  { id: 'grenade', short: 'Grenade', label: 'Grenades', icon: '🍍', mode: 'throw', cooldown: 0.35 },
  // a tiny nuclear bomb: everything on screen goes up in flames (recharges for NUKE_RECHARGE s)
  { id: 'nuke', short: 'Nuke', label: 'Tiny nuke', icon: '☢️', mode: 'throw', cooldown: 0.5 },
  // traps: TNT, C4 (set off with the DETONATE button), bear traps. Tap the button again to switch.
  { id: 'trap', short: 'Traps', label: 'Traps', icon: '🪤', mode: 'tap', cooldown: 0.3 },
];

export function toolDef(id: ToolId): ToolDef {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0]!;
}

export type PotionDecal = 'scorch' | 'wet' | 'acid' | 'frost' | 'myc' | null;

export interface PotionDef {
  eff: EffectId;
  /** fungus species for FUNGUS potions */
  strain: StrainId;
  name: string;
  color: string;
  light: string;
  /** intensity added per 10 Hz tick to everything inside the zone */
  perTick: number;
  /** what the splash leaves on the ground */
  ground: PotionDecal;
  fungal: boolean;
  /** zone life multiplier (amadouvier lingers) */
  zoneLife?: number;
}

const fungal = (s: (typeof STRAINS)[number]): PotionDef => ({
  eff: FUNGUS, strain: s.id, name: s.name, color: s.color, light: s.light, perTick: 0.12, ground: 'myc', fungal: true, zoneLife: s.zoneLife,
});

/**
 * Potion index = position in this table. The first six keep the effect ids (index 1 is a fungus:
 * the mérule), so `game.potion = FIRE` etc. still means the matching potion.
 */
export const POTIONS: readonly PotionDef[] = [
  { eff: FIRE, strain: MERULE, name: 'Fire', color: '#ff6a1f', light: '#ffd166', perTick: 0.22, ground: 'scorch', fungal: false },
  fungal(STRAINS[0]!),
  { eff: ACID, strain: MERULE, name: 'Acid', color: '#6cd43a', light: '#d4ff7a', perTick: 0.25, ground: 'acid', fungal: false },
  { eff: WET, strain: MERULE, name: 'Water', color: '#2f8fe8', light: '#a8dcff', perTick: 0.35, ground: 'wet', fungal: false },
  { eff: FROZEN, strain: MERULE, name: 'Frost', color: '#7fd8ff', light: '#ffffff', perTick: 0.25, ground: 'frost', fungal: false },
  { eff: ELEC, strain: MERULE, name: 'Lightning', color: '#ffd400', light: '#fff7b0', perTick: 1, ground: 'scorch', fungal: false },
  ...STRAINS.slice(1).map(fungal),
];

export function potionFor(index: number): PotionDef {
  return POTIONS[index] ?? POTIONS[0]!;
}

// ------------------------------------------------------------------ weapons

export type WeaponId = 'sword' | 'pistol' | 'ak47' | 'rocket' | 'laser';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  kind: 'melee' | 'hitscan' | 'rocket' | 'beam';
  /** seconds between shots while the trigger is held */
  rate: number;
  /** only one shot per press (pistol fires again on a new tap, or slowly while held) */
  semi: boolean;
  /** breaking power, in the same units as material strength (velocity change) */
  damage: number;
  /** push on the hit body (m/s for a 1 kg body, scaled by mass^-0.4) */
  push: number;
  /** creature damage */
  hurt: number;
  spread: number;
  range: number;
  recoil: number;
  casing: boolean;
}

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'sword', name: 'Sword', icon: '🗡️', kind: 'melee', rate: 0.3, semi: true, damage: 0, push: 6, hurt: 30, spread: 0, range: 1.9, recoil: 0, casing: false },
  { id: 'pistol', name: 'Pistol', icon: '🔫', kind: 'hitscan', rate: 0.32, semi: true, damage: 10, push: 7, hurt: 34, spread: 0.015, range: 45, recoil: 0.4, casing: true },
  { id: 'ak47', name: 'AK-47', icon: 'AK', kind: 'hitscan', rate: 0.085, semi: false, damage: 9.5, push: 5, hurt: 26, spread: 0.07, range: 45, recoil: 0.35, casing: true },
  { id: 'rocket', name: 'Rocket launcher', icon: '🚀', kind: 'rocket', rate: 0.9, semi: true, damage: 0, push: 0, hurt: 0, spread: 0, range: 0, recoil: 3, casing: false },
  { id: 'laser', name: 'Laser pistol', icon: '✴️', kind: 'beam', rate: 0, semi: false, damage: 0, push: 0, hurt: 9, spread: 0, range: 40, recoil: 0, casing: false },
];

export function weaponDef(i: number): WeaponDef {
  return WEAPONS[i] ?? WEAPONS[0]!;
}
