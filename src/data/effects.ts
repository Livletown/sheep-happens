/** Effect ids and per-effect tuning (all rates per second). */
export const FIRE = 0, FUNGUS = 1, ACID = 2, WET = 3, FROZEN = 4, ELEC = 5;
export type EffectId = 0 | 1 | 2 | 3 | 4 | 5;
export const EFFECT_COUNT = 6;
export const EFFECT_NAMES = ['fire', 'fungus', 'acid', 'wet', 'frozen', 'elec'] as const;
export type EffectName = (typeof EFFECT_NAMES)[number];

export const FX = {
  fire: {
    growth: 0.4, // * flammability (self-sustained once above igniteAt)
    igniteAt: 0.15, // below this, flammable objects cool down instead of catching
    cool: 0.06,
    decayNonFlammable: 0.7,
    decayCharred: 0.9,
    burningAt: 0.4, // "burning" stage (spreads)
    contactSpread: 0.12, // per second to touching flammable objects
    heatSpread: 0.06, // per second to nearby objects within heatRadius
    heatRadius: 0.9, // gap between bounding circles
    wetSuppress: 0.9, // flammability *= 1 - wet*wetSuppress
    charredStrength: 0.4,
  },
  fungus: {
    sporesBelow: 0.05,
    overgrownAt: 0.6,
    growthOrganic: 0.075,
    growthInorganic: 0.035,
    capInorganic: 0.4,
    spreadAt: 0.3,
    contactSpread: 0.03,
    massMul: 1.3,
    frictionMul: 1.6,
  },
  acid: { decay: 0.09, shrink: 0.13, minArea: 0.03, minScale: 0.28, rebuildStep: 0.07 },
  wet: { decay: 0.03 },
  frozen: { decay: 0.035, brittleAt: 0.5, friction: 0.02, strengthMul: 0.3 },
  elec: { decay: 2.2, hopDecay: 0.72, maxNodesPerTick: 80, conductiveWetAt: 0.15, igniteAt: 0.3 },
} as const;
