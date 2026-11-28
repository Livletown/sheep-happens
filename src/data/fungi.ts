/**
 * Fungus strains. The FUNGUS effect intensity is the growth stage (spores -> infected ->
 * overgrown -> mature); `EffectState.strain` says which species grows. Everything a species does
 * differently lives in this table: adding a species = adding a row (plus its look in the renderer).
 */
export const MERULE = 0, CORDYCEPS = 1, PUFFBALL = 2, ARMILLAIRE = 3, COPRIN = 4, AMADOU = 5;
export type StrainId = 0 | 1 | 2 | 3 | 4 | 5;
export const STRAIN_COUNT = 6;

/** What happens to an object when the fungus reaches maturity (intensity 1). */
export type ObjMature =
  | 'rot' // crumbles into rotten-wood pieces (cubic brown rot), which rot further into litter + humus
  | 'spire' // keeps fruiting: spore clouds every few seconds
  | 'burst' // the puffballs burst into a spore cloud; the object (buoyant until then) falls again
  | 'ink' // deliquesces completely into black ink on the ground
  | 'brackets'; // tinder brackets break off as separate objects

/** What the strain does to a creature. */
export type CreatureMode = 'crust' | 'zombie' | 'balloon' | 'rooted' | 'ink' | 'tinder';

export interface StrainDef {
  id: StrainId;
  name: string;
  latin: string;
  /** potion flask colours */
  color: string;
  light: string;
  /** mushroom look */
  cap: string;
  capDark: string;
  stem: string;
  /** body tint when overgrown */
  tint: string;
  /** growth per second on organic / inorganic materials, and max on inorganic */
  growthOrganic: number;
  growthInorganic: number;
  capInorganic: number;
  /** growth per second on creatures */
  growthCreature: number;
  /** from this intensity it spreads by contact, at this rate */
  spreadAt: number;
  contactSpread: number;
  /** physics once overgrown (>= 0.6) */
  strengthMul: number;
  massMul: number;
  frictionMul: number;
  /** extra flammability while infected (amadou is tinder) */
  flammability: number;
  /** damage per second to creatures at full intensity */
  damage: number;
  /** creature speed multiplier at full intensity */
  slow: number;
  /** mycelium it leaves in the ground under infected things (per 10 Hz tick) */
  groundSeed: number;
  mature: ObjMature;
  creature: CreatureMode;
  /** fungus left on the object after a non-destructive maturity event */
  afterMature: number;
  /** how long its potion cloud lingers, x the default zone life */
  zoneLife: number;
}

export const STRAINS: readonly StrainDef[] = [
  {
    id: MERULE, name: 'Dry rot', latin: 'Serpula lacrymans',
    color: '#c46a1f', light: '#ffd9a0', cap: '#b8611c', capDark: '#7a3a10', stem: '#fff4e2', tint: '#8a5a32',
    growthOrganic: 0.11, growthInorganic: 0.05, capInorganic: 0.5, growthCreature: 0.07,
    spreadAt: 0.25, contactSpread: 0.07, strengthMul: 0.25, massMul: 1.1, frictionMul: 1.3, flammability: 0,
    damage: 3, slow: 0.45, groundSeed: 0.02, mature: 'rot', creature: 'crust', afterMature: 0, zoneLife: 1,
  },
  {
    id: CORDYCEPS, name: 'Zombie fungus', latin: 'Ophiocordyceps unilateralis',
    color: '#ff8a1f', light: '#ffe066', cap: '#ff9a2e', capDark: '#b85a12', stem: '#f2c36b', tint: '#8f7a3a',
    growthOrganic: 0.05, growthInorganic: 0.03, capInorganic: 0.4, growthCreature: 0.045,
    spreadAt: 0.35, contactSpread: 0.04, strengthMul: 0.9, massMul: 1, frictionMul: 1, flammability: 0,
    damage: 0, slow: 0.75, groundSeed: 0.005, mature: 'spire', creature: 'zombie', afterMature: 0.55, zoneLife: 1,
  },
  {
    id: PUFFBALL, name: 'Puffball', latin: 'Lycoperdon perlatum',
    color: '#d8d2c2', light: '#fffdf6', cap: '#f4f0e6', capDark: '#b8ab8f', stem: '#e8e0cf', tint: '#e4dccb',
    growthOrganic: 0.09, growthInorganic: 0.08, capInorganic: 1, growthCreature: 0.09,
    spreadAt: 0.9, contactSpread: 0.03, strengthMul: 1, massMul: 1, frictionMul: 1, flammability: 0.1,
    damage: 0, slow: 0.8, groundSeed: 0.004, mature: 'burst', creature: 'balloon', afterMature: 0, zoneLife: 1,
  },
  {
    id: ARMILLAIRE, name: 'Honey fungus', latin: 'Armillaria mellea',
    color: '#d9a326', light: '#fff0a8', cap: '#d9a326', capDark: '#8a5f12', stem: '#f3e2b0', tint: '#7a6233',
    growthOrganic: 0.06, growthInorganic: 0.04, capInorganic: 0.6, growthCreature: 0.05,
    spreadAt: 0.3, contactSpread: 0.035, strengthMul: 0.5, massMul: 1.15, frictionMul: 1.4, flammability: 0,
    damage: 2, slow: 0.2, groundSeed: 0.03, mature: 'rot', creature: 'rooted', afterMature: 0, zoneLife: 1,
  },
  {
    id: COPRIN, name: 'Ink cap', latin: 'Coprinus comatus',
    color: '#2b2b33', light: '#f4f1ea', cap: '#f4f1ea', capDark: '#1b1b22', stem: '#ffffff', tint: '#3a3a44',
    growthOrganic: 0.09, growthInorganic: 0.06, capInorganic: 1, growthCreature: 0.07,
    spreadAt: 0.4, contactSpread: 0.03, strengthMul: 0.7, massMul: 1, frictionMul: 0.8, flammability: 0,
    damage: 2.5, slow: 0.7, groundSeed: 0.006, mature: 'ink', creature: 'ink', afterMature: 0, zoneLife: 1,
  },
  {
    id: AMADOU, name: 'Exploding tinder', latin: 'Fomes fomentarius',
    color: '#8c6a4a', light: '#e8c9a0', cap: '#9a7b5c', capDark: '#4d3826', stem: '#c9ad8a', tint: '#6e5640',
    growthOrganic: 0.06, growthInorganic: 0.02, capInorganic: 0.3, growthCreature: 0.05,
    spreadAt: 0.5, contactSpread: 0.02, strengthMul: 1, massMul: 1.2, frictionMul: 1.1, flammability: 0.9,
    damage: 0, slow: 0.85, groundSeed: 0.004, mature: 'brackets', creature: 'tinder', afterMature: 0.35, zoneLife: 2.5,
  },
];

export function strainDef(id: number): StrainDef {
  return STRAINS[id] ?? STRAINS[0]!;
}
