/**
 * The town behind the street: how fast each kind of scenery reacts to what happens in front of it.
 * All rates per second; "exposure" values are 0..1 samples of the foreground (see entities/backdrop).
 */
export type BackKind = 'building' | 'tree' | 'bench' | 'lamp' | 'fountain' | 'icecart' | 'haycart' | 'haystack' | 'scarecrow' | 'fence';

export interface BackTuning {
  /** heat needed to catch fire, and seconds of full fire to burn out (0: does not burn) */
  igniteAt: number;
  burnTime: number;
  /** fire picked up from burning things / embers in front */
  heatGain: number;
  /** rot (mérule / armillaire in the ground and in things in front) */
  rotGain: number;
  /** mushrooms of any strain fruiting on it */
  shroomGain: number;
  frostGain: number;
  wetGain: number;
  acidGain: number;
  /** explosion damage per unit of blast power at the centre (1 = ruined / gutted) */
  blastDamage: number;
  /** leaves / roof / glass lost per unit of blast */
  blastStrip: number;
  /** can it fall / collapse? (buildings never do: they stay a shell that hides the horizon) */
  canRuin: boolean;
  /** chance, rolled once when it catches fire, that this fire will pass to its neighbours */
  spreadChance: number;
}

const T = (o: Partial<BackTuning>): BackTuning => ({
  igniteAt: 0.3, burnTime: 30, heatGain: 0.35, rotGain: 0.05, shroomGain: 0.06, frostGain: 0.25, wetGain: 0.3, acidGain: 0.2,
  blastDamage: 0.5, blastStrip: 0.5, canRuin: true, spreadChance: 0.3, ...o,
});

export const BACK_TUNING: Record<BackKind, BackTuning> = {
  // buildings are tough: it takes a real blaze in front of them (a burning hut, a grass fire), not
  // one fire potion, to set them alight; several bombs to gut them; lots of mérule to rot them
  building: T({ igniteAt: 0.5, burnTime: 90, heatGain: 0.1, rotGain: 0.012, shroomGain: 0.03, frostGain: 0.06, wetGain: 0.1, acidGain: 0.05, blastDamage: 0.11, blastStrip: 0.2, canRuin: false, spreadChance: 0.2 }),
  tree: T({ igniteAt: 0.4, burnTime: 30, heatGain: 0.22, rotGain: 0.025, shroomGain: 0.05, frostGain: 0.15, wetGain: 0.2, acidGain: 0.1, blastDamage: 0.2, blastStrip: 0.45 }),
  bench: T({ igniteAt: 0.35, burnTime: 15, heatGain: 0.3, rotGain: 0.03, frostGain: 0.15, acidGain: 0.1, blastDamage: 0.35 }),
  lamp: T({ igniteAt: 9, burnTime: 0, heatGain: 0, rotGain: 0, frostGain: 0.15, acidGain: 0.1, blastDamage: 0.3 }),
  fountain: T({ igniteAt: 9, burnTime: 0, heatGain: 0, rotGain: 0.01, frostGain: 0.25, acidGain: 0.1, blastDamage: 0.15, canRuin: false }),
  icecart: T({ igniteAt: 0.45, burnTime: 18, heatGain: 0.2, frostGain: 0, acidGain: 0.1, blastDamage: 0.3, canRuin: false }),
  haystack: T({ igniteAt: 0.25, burnTime: 14, heatGain: 0.5, rotGain: 0.03, acidGain: 0.1, blastDamage: 0.35 }),
  scarecrow: T({ igniteAt: 0.3, burnTime: 10, heatGain: 0.4, rotGain: 0.03, acidGain: 0.1, blastDamage: 0.5 }),
  fence: T({ igniteAt: 0.4, burnTime: 15, heatGain: 0.25, rotGain: 0.03, acidGain: 0.1, blastDamage: 0.4 }),
  haycart: T({ igniteAt: 0.3, burnTime: 12, heatGain: 0.45, rotGain: 0.03, acidGain: 0.1, blastDamage: 0.35 }),
};

/** Decay of the passing states (per second). */
export const BACK_DECAY = { frost: 0.012, wet: 0.02, acid: 0.04, elec: 3, fireOut: 0.05, soot: 0.004 };
/** Fire and fungi spread more in the crowded town than in the countryside (x the spread chance). */
export const TOWN_SPREAD = 1, FARM_SPREAD = 0.2;
/** A fungus that has taken hold of a piece of scenery rolls once whether it creeps to the neighbours. */
export const FUNGUS_SPREAD_CHANCE = 0.12;
export const FUNGUS_SPREAD_RATE = 0.015;
/** Fire jumps from one piece of scenery to the next within this distance (m)... */
export const BACK_SPREAD_DIST = 2.5;
/** ...only from a big fire (above this), and slowly: a neighbour takes about a minute to catch */
export const BACK_SPREAD_FROM = 0.6;
export const BACK_SPREAD_RATE = 0.01;
/** cooling of scenery that is not burning yet (per second) */
export const BACK_COOL = 0.06;
/** A burnt-out / gutted building keeps at least this share of its height (it still hides the horizon). */
export const SHELL_MIN = 0.82;
