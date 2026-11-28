import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX } from '../data/effects';
import { INTERACTIONS } from '../data/interactions';
import type { Material } from '../data/materials';
import { strainDef } from '../data/fungi';
import type { EffectState, EffectEvents } from './state';

const clamp01 = (x: number) => (x < 0.004 ? 0 : x > 1 ? 1 : x);

/** Effective flammability (wet suppresses, charred cannot reignite). */
export function flammability(s: EffectState, m: Material): number {
  if (s.charred) return 0;
  let f = m.flammability;
  // tinder fungus (amadou) makes almost anything it grows on burn
  if (s.v[FUNGUS]! > 0.3) f = Math.min(1, f + strainDef(s.strain).flammability * s.v[FUNGUS]!);
  if (f <= 0) return 0;
  return f * (1 - FX.fire.wetSuppress * s.v[WET]!);
}

/** Smouldering of charred things: they keep glowing and crumble to ash (nothing just vanishes). */
export const ASH_RATE = 0.22;

/**
 * Pure effect tick for one object. Applies interaction rules, then each effect's own lifecycle.
 * `area` is the unscaled area of the object (for acid dissolve).
 */
export function tickEffects(s: EffectState, m: Material, area: number, dt: number, ev: EffectEvents): void {
  const v = s.v;
  s.conductBoost = 1;
  s.acidDilution = 1;
  s.fungusPaused = false;

  for (let i = 0; i < INTERACTIONS.length; i++) {
    const r = INTERACTIONS[i]!;
    if (v[r.a]! < (r.min ?? 0.01)) continue;
    if (r.b !== undefined && v[r.b]! < 0.01) continue;
    if (r.mat !== undefined && r.mat !== m.id) continue;
    r.apply(s, m, dt, ev);
  }

  // Fire: ignited -> burning -> charred
  let fire = v[FIRE]!;
  if (fire > 0) {
    const fl = flammability(s, m);
    if (fl > 0.05 && m.burnTime > 0 && fire < FX.fire.igniteAt) {
      // not yet caught: needs sustained heat, otherwise cools down
      fire -= FX.fire.cool * dt;
    } else if (fl > 0.05 && m.burnTime > 0) {
      fire += FX.fire.growth * fl * dt;
      s.burnt += (dt / m.burnTime) * fire;
      if (s.burnt >= 1) {
        s.burnt = 1;
        s.charred = true;
        ev.charred = true;
      }
    } else if (fl > 0.05) {
      // flammable but no fuel (creatures): fire holds, slowly dies down
      fire -= 0.12 * dt;
    } else if (s.charred && m.burnTime > 0) {
      // embers: a charred object smoulders down to ash
      fire -= 0.1 * dt * (1 + 2 * v[WET]!);
      if (fire > 0.04) {
        s.ash += ASH_RATE * dt * (0.5 + fire);
        if (s.ash >= 1) {
          s.ash = 1;
          ev.ashed = true;
        }
      }
    } else {
      fire -= (s.charred ? FX.fire.decayCharred : FX.fire.decayNonFlammable) * dt;
    }
    v[FIRE] = clamp01(fire);
  }

  // Fungus: spores -> infected -> overgrown -> rotten (organic only)
  // Fungus: spores -> infected -> overgrown -> mature. Growth rates come from the strain table.
  let fu = v[FUNGUS]!;
  if (fu > 0) {
    const sd = strainDef(s.strain);
    const cap = m.organic ? 1 : sd.capInorganic;
    if (!s.fungusPaused && fu >= 0.01) {
      const rate = m.id === 'flesh' ? sd.growthCreature : m.organic ? sd.growthOrganic : sd.growthInorganic;
      if (fu < cap) fu = Math.min(cap, fu + rate * dt);
    }
    if (fu >= 1) {
      fu = 1;
      ev.rot = true;
    }
    if (fu > cap) fu = cap;
    v[FUNGUS] = clamp01(fu);
  }

  // Acid: shrinks scale; glass immune
  let ac = v[ACID]!;
  if (ac > 0) {
    if (m.acidResist >= 1) ac = 0;
    else {
      s.scale -= ac * FX.acid.shrink * (1 - m.acidResist) * s.acidDilution * dt;
      if (s.scale < FX.acid.minScale || area * s.scale * s.scale < FX.acid.minArea) {
        s.scale = Math.max(s.scale, 0.05);
        ev.dissolve = true;
      }
      ac -= FX.acid.decay * dt;
    }
    v[ACID] = clamp01(ac);
  }

  if (v[WET]! > 0) v[WET] = clamp01(v[WET]! - FX.wet.decay * dt);
  if (v[FROZEN]! > 0) v[FROZEN] = clamp01(v[FROZEN]! - FX.frozen.decay * dt);
  if (v[ELEC]! > 0) v[ELEC] = clamp01(v[ELEC]! - FX.elec.decay * dt);
}

/** Add an effect amount respecting material rules (e.g. fire needs flammability, glass ignores acid). */
export function addEffect(s: EffectState, m: Material, eff: number, amount: number): void {
  const v = s.v;
  let a = amount;
  if (eff === FIRE) {
    const fl = flammability(s, m);
    // non-flammable objects still show brief surface flames, but much weaker
    a = fl > 0.05 ? amount * (0.35 + 0.65 * fl) : amount * 0.25;
    if (v[FROZEN]! > 0.05 || v[WET]! > 0.5) a *= 0.5;
  } else if (eff === ACID && m.acidResist >= 1) a = 0;
  else if (eff === FUNGUS && v[FROZEN]! > 0.2) a *= 0.3;
  const nv = v[eff]! + a;
  v[eff] = nv > 1 ? 1 : nv < 0 ? 0 : nv;
}

export type FireStage = 'none' | 'ignited' | 'burning' | 'charred';
export function fireStage(s: EffectState): FireStage {
  if (s.v[FIRE]! >= FX.fire.burningAt) return 'burning';
  if (s.v[FIRE]! > 0) return 'ignited';
  return s.charred ? 'charred' : 'none';
}
export type FungusStage = 'none' | 'spores' | 'infected' | 'overgrown' | 'rotten';
export function fungusStage(s: EffectState, m: Material): FungusStage {
  const f = s.v[FUNGUS]!;
  if (f <= 0) return 'none';
  if (f < FX.fungus.sporesBelow) return 'spores';
  if (m.organic && f >= 1) return 'rotten';
  if (m.organic && f >= FX.fungus.overgrownAt) return 'overgrown';
  return 'infected';
}

export interface PhysMul {
  strength: number;
  friction: number; // absolute friction coefficient
  massMul: number; // includes acid scale^2
}
/** Physics multipliers from effects on top of the material's base properties. */
export function physMultipliers(s: EffectState, m: Material, out: PhysMul): PhysMul {
  let strength = 1;
  if (s.charred) strength *= FX.fire.charredStrength * (1 - 0.7 * s.ash);
  const brittle = s.v[FROZEN]! >= FX.frozen.brittleAt;
  if (brittle) strength *= FX.frozen.strengthMul;
  const overgrown = s.v[FUNGUS]! >= FX.fungus.overgrownAt;
  const sd = strainDef(s.strain);
  let friction = m.friction;
  if (overgrown) {
    friction *= sd.frictionMul;
    if (m.organic) strength *= sd.strengthMul;
  }
  if (brittle) friction = FX.frozen.friction;
  out.strength = strength;
  out.friction = friction;
  out.massMul = (overgrown ? sd.massMul : 1) * s.scale * s.scale;
  return out;
}

/** Integer key that changes only when a physics-relevant threshold is crossed. */
export function physKey(s: EffectState, m: Material): number {
  const brittle = s.v[FROZEN]! >= FX.frozen.brittleAt ? 1 : 0;
  const over = s.v[FUNGUS]! >= FX.fungus.overgrownAt ? 1 : 0;
  const scaleStep = Math.floor((1 - s.scale) / FX.acid.rebuildStep + 1e-6);
  const ashStep = s.charred ? Math.floor(s.ash * 3) : 0;
  return (s.charred ? 1 : 0) | (brittle << 1) | (over << 2) | (ashStep << 3) | (scaleStep << 5);
}

/** Visual tint key (changes at coarse thresholds only, so colours can be cached). */
export function tintKey(s: EffectState): number {
  const q = (x: number) => (x < 0.15 ? 0 : x < 0.5 ? 1 : 2);
  // fire stages before charring: fresh -> toasted -> blackening (burnt fuel)
  const toast = s.charred ? 0 : Math.min(2, Math.floor(s.burnt * 3));
  return (s.charred ? 1 : 0) | (q(s.v[WET]!) << 1) | (q(s.v[FROZEN]!) << 3) | (q(s.v[FUNGUS]!) << 5) | (q(s.v[ACID]!) << 7) | (s.strain << 9) | ((s.charred ? Math.floor(s.ash * 3) : 0) << 12) | (toast << 14);
}
