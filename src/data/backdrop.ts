/**
 * Background houses and trees: how fast they react to what happens in front of them.
 * All rates per second; "exposure" values are 0..1 samples of the foreground (see entities/backdrop).
 */
export type BackKind = 'house' | 'tree';

export interface BackTuning {
  /** heat needed to catch fire, and seconds of full fire to burn out */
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
  /** explosion damage per unit of blast power at the centre (1 = ruined) */
  blastDamage: number;
  /** leaves / roof tiles lost per unit of blast */
  blastStrip: number;
}

export const BACK_TUNING: Record<BackKind, BackTuning> = {
  house: { igniteAt: 0.3, burnTime: 35, heatGain: 0.35, rotGain: 0.05, shroomGain: 0.06, frostGain: 0.25, wetGain: 0.3, acidGain: 0.2, blastDamage: 0.55, blastStrip: 0.5 },
  tree: { igniteAt: 0.25, burnTime: 22, heatGain: 0.5, rotGain: 0.06, shroomGain: 0.08, frostGain: 0.3, wetGain: 0.35, acidGain: 0.25, blastDamage: 0.45, blastStrip: 0.9 },
};

/** Decay of the passing states (per second). */
export const BACK_DECAY = { frost: 0.012, wet: 0.02, acid: 0.04, elec: 3, fireOut: 0.05, soot: 0.004 };
/** Fire jumps from one background building / tree to the next within this distance (m). */
export const BACK_SPREAD_DIST = 4.5;
