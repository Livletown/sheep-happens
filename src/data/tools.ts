import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, type EffectId } from './effects';

export type ToolId = 'bomb' | 'potion' | 'hammer' | 'hand';

export interface ToolDef {
  id: ToolId;
  label: string;
  icon: string;
  mode: 'throw' | 'tap' | 'grab';
  cooldown: number;
}

export const TOOLS: readonly ToolDef[] = [
  { id: 'bomb', label: 'Bomb', icon: '💣', mode: 'throw', cooldown: 0.4 },
  { id: 'potion', label: 'Potion', icon: '🧪', mode: 'throw', cooldown: 0.35 },
  { id: 'hammer', label: 'Hammer', icon: '🔨', mode: 'tap', cooldown: 0.42 },
  { id: 'hand', label: 'Telekinesis', icon: '✋', mode: 'grab', cooldown: 0 },
];

export interface PotionDef {
  eff: EffectId;
  name: string;
  color: string;
  light: string;
  /** intensity added per 10 Hz tick to everything inside the zone */
  perTick: number;
  decal: 'fungus' | 'puddle' | 'acid' | 'scorch' | null;
}

export const POTIONS: readonly PotionDef[] = [
  { eff: FIRE, name: 'Fire', color: '#ff6a1f', light: '#ffd166', perTick: 0.22, decal: 'scorch' },
  { eff: FUNGUS, name: 'Fungus', color: '#9b5de5', light: '#c9f27b', perTick: 0.12, decal: 'fungus' },
  { eff: ACID, name: 'Acid', color: '#6cd43a', light: '#d4ff7a', perTick: 0.25, decal: 'acid' },
  { eff: WET, name: 'Water', color: '#2f8fe8', light: '#a8dcff', perTick: 0.35, decal: 'puddle' },
  { eff: FROZEN, name: 'Frost', color: '#7fd8ff', light: '#ffffff', perTick: 0.25, decal: null },
  { eff: ELEC, name: 'Lightning', color: '#ffd400', light: '#fff7b0', perTick: 1, decal: 'scorch' },
];

export function potionFor(eff: EffectId): PotionDef {
  return POTIONS.find((p) => p.eff === eff) ?? POTIONS[0]!;
}
