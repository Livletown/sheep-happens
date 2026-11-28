import { EFFECT_COUNT } from '../data/effects';

/** Per-object status-effect state: six independent intensities plus a few permanent flags. */
export class EffectState {
  v = new Float32Array(EFFECT_COUNT);
  charred = false;
  burnt = 0; // fuel consumed 0..1
  scale = 1; // acid shrink
  sporeBurstDone = false;
  exploded = false;
  /** fungus species (see data/fungi.ts); meaningful while v[FUNGUS] > 0 */
  strain = 0;
  /** charred -> ash progress 0..1 (smouldering) */
  ash = 0;
  // per-tick derived values set by interaction rules
  conductBoost = 1;
  acidDilution = 1;
  fungusPaused = false;

  copyFrom(o: EffectState): void {
    this.v.set(o.v);
    this.charred = o.charred;
    this.burnt = o.burnt;
    this.scale = o.scale;
    this.sporeBurstDone = o.sporeBurstDone;
    this.exploded = false;
    this.strain = o.strain;
    this.ash = o.ash;
  }
  reset(): void {
    this.v.fill(0);
    this.charred = false;
    this.burnt = 0;
    this.scale = 1;
    this.sporeBurstDone = false;
    this.exploded = false;
    this.strain = 0;
    this.ash = 0;
    this.conductBoost = 1;
    this.acidDilution = 1;
    this.fungusPaused = false;
  }
}

/** Events produced by one effect tick (reused object; read then reset). */
export class EffectEvents {
  steam = false;
  sporeBurst = false;
  rot = false;
  dissolve = false;
  explode = false;
  charred = false;
  melted = false;
  /** smouldered to ash */
  ashed = false;
  /** tinder fungus (amadouvier) caught fire: it blows up */
  tinder = false;
  reset(): void {
    this.steam = this.sporeBurst = this.rot = this.dissolve = this.explode = this.charred = this.melted = this.ashed = this.tinder = false;
  }
}
