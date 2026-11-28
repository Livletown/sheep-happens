/**
 * The town behind the street: how fast each kind of scenery reacts to what happens in front of it.
 * All rates per second; "exposure" values are 0..1 samples of the foreground (see entities/backdrop).
 */
export type BackKind = 'building' | 'tree' | 'bench' | 'lamp' | 'fountain' | 'icecart' | 'haycart';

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
}

const T = (o: Partial<BackTuning>): BackTuning => ({
  igniteAt: 0.3, burnTime: 30, heatGain: 0.35, rotGain: 0.05, shroomGain: 0.06, frostGain: 0.25, wetGain: 0.3, acidGain: 0.2,
  blastDamage: 0.5, blastStrip: 0.5, canRuin: true, ...o,
});

export const BACK_TUNING: Record<BackKind, BackTuning> = {
  building: T({ burnTime: 60, heatGain: 0.3, rotGain: 0.03, blastDamage: 0.35, canRuin: false }),
  tree: T({ igniteAt: 0.25, burnTime: 22, heatGain: 0.5, rotGain: 0.06, shroomGain: 0.08, frostGain: 0.3, wetGain: 0.35, acidGain: 0.25, blastDamage: 0.45, blastStrip: 0.9 }),
  bench: T({ igniteAt: 0.25, burnTime: 12, heatGain: 0.6, rotGain: 0.08, blastDamage: 0.9 }),
  lamp: T({ igniteAt: 9, burnTime: 0, heatGain: 0, rotGain: 0, blastDamage: 0.7 }),
  fountain: T({ igniteAt: 9, burnTime: 0, heatGain: 0, rotGain: 0.02, frostGain: 0.5, blastDamage: 0.3, canRuin: false }),
  icecart: T({ igniteAt: 0.35, burnTime: 15, heatGain: 0.4, frostGain: 0, blastDamage: 0.8, canRuin: false }),
  haycart: T({ igniteAt: 0.15, burnTime: 10, heatGain: 0.9, rotGain: 0.07, blastDamage: 0.8 }),
};

/** Decay of the passing states (per second). */
export const BACK_DECAY = { frost: 0.012, wet: 0.02, acid: 0.04, elec: 3, fireOut: 0.05, soot: 0.004 };
/** Fire jumps from one piece of scenery to the next within this distance (m). */
export const BACK_SPREAD_DIST = 3.5;
/** A burnt-out / gutted building keeps at least this share of its height (it still hides the horizon). */
export const SHELL_MIN = 0.82;
