import type { MaterialId, Material } from './materials';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX, type EffectId } from './effects';
import type { EffectState, EffectEvents } from '../effects/state';
import { AMADOU } from './fungi';

/**
 * Pairwise interaction rules. A rule fires on an object when effect `a` is present and
 * either effect `b` is present or the object's material is `mat`.
 * Combinations are never enumerated elsewhere: they emerge from these rules.
 */
export interface InteractionRule {
  id: string;
  a: EffectId;
  b?: EffectId;
  mat?: MaterialId;
  /** minimum intensity of `a` (default 0.01) */
  min?: number;
  apply(s: EffectState, m: Material, dt: number, ev: EffectEvents): void;
}

const v = (s: EffectState, i: number) => s.v[i]!;
const set = (s: EffectState, i: number, x: number) => {
  s.v[i] = x < 0 ? 0 : x > 1 ? 1 : x;
};

export const INTERACTIONS: readonly InteractionRule[] = [
  {
    id: 'fire+wet',
    a: FIRE,
    b: WET,
    apply(s, _m, dt, ev) {
      const f = v(s, FIRE), w = v(s, WET);
      set(s, FIRE, f - 1.4 * w * dt - 0.1 * dt);
      set(s, WET, w - 0.7 * f * dt);
      ev.steam = true;
    },
  },
  {
    id: 'fire+frozen',
    a: FIRE,
    b: FROZEN,
    apply(s, _m, dt, ev) {
      const f = v(s, FIRE);
      const melt = Math.min(v(s, FROZEN), 2.6 * f * dt + 0.05 * dt);
      set(s, FROZEN, v(s, FROZEN) - melt);
      set(s, WET, v(s, WET) + melt * 0.9);
      set(s, FIRE, f - 0.6 * melt);
      if (v(s, FROZEN) <= 0.001) ev.melted = true;
      ev.steam = true;
    },
  },
  {
    // amadouvier is tinder: fire does not burn it away, it makes it blow up
    id: 'fire+amadou',
    a: FIRE,
    b: FUNGUS,
    min: 0.12,
    apply(s, _m, _dt, ev) {
      if (s.strain !== AMADOU || v(s, FUNGUS) < 0.15 || s.exploded) return;
      s.exploded = true;
      ev.tinder = true;
    },
  },
  {
    id: 'fire+tinder-bracket',
    a: FIRE,
    mat: 'amadou',
    min: 0.12,
    apply(s, _m, _dt, ev) {
      if (s.exploded) return;
      s.exploded = true;
      ev.tinder = true;
    },
  },
  {
    id: 'fire+fungus',
    a: FIRE,
    b: FUNGUS,
    min: 0.15,
    apply(s, _m, dt, ev) {
      if (s.strain === AMADOU) return; // see fire+amadou
      const fu = v(s, FUNGUS);
      if (fu > 0.2 && !s.sporeBurstDone) {
        s.sporeBurstDone = true;
        ev.sporeBurst = true;
      }
      set(s, FUNGUS, fu - 2.5 * v(s, FIRE) * dt - 0.2 * dt);
    },
  },
  {
    id: 'wet+elec',
    a: ELEC,
    b: WET,
    apply(s) {
      s.conductBoost = 1 + 1.2 * v(s, WET);
    },
  },
  {
    id: 'wet+frozen',
    a: FROZEN,
    b: WET,
    min: 0.3, // only already-frozen objects pull in water (meltwater from a fire does not refreeze)
    apply(s, _m, dt) {
      if (v(s, FIRE) > 0.05) return; // meltwater on a burning object does not refreeze
      const x = Math.min(v(s, WET), 0.45 * dt);
      set(s, FROZEN, v(s, FROZEN) + x * 1.2);
      set(s, WET, v(s, WET) - x);
    },
  },
  {
    id: 'acid+wet',
    a: ACID,
    b: WET,
    apply(s, _m, dt) {
      s.acidDilution = 0.45;
      set(s, ACID, v(s, ACID) - 0.25 * v(s, WET) * dt);
    },
  },
  {
    id: 'frozen+fungus',
    a: FROZEN,
    b: FUNGUS,
    min: 0.2,
    apply(s) {
      s.fungusPaused = true;
    },
  },
  {
    id: 'elec+tnt',
    a: ELEC,
    mat: 'tnt',
    min: 0.15,
    apply(s, _m, _dt, ev) {
      if (!s.exploded) {
        s.exploded = true;
        ev.explode = true;
      }
    },
  },
  {
    id: 'fire+tnt',
    a: FIRE,
    mat: 'tnt',
    min: 0.35,
    apply(s, _m, _dt, ev) {
      if (!s.exploded) {
        s.exploded = true;
        ev.explode = true;
      }
    },
  },
  {
    id: 'elec+hay',
    a: ELEC,
    mat: 'hay',
    min: FX.elec.igniteAt,
    apply(s) {
      if (!s.charred) set(s, FIRE, Math.max(v(s, FIRE), 0.6));
    },
  },
];
