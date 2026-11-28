/**
 * Wild mushrooms: the special way of getting mushroom potions. None is lying around; each species
 * grows only where you created its conditions, and picking the specimen teaches you the potion:
 * - mérule on wood that stays wet (a soaked crate, bench or cart),
 * - cordyceps out of a body left to rot,
 * - vesse-de-loup (puffball) in lush grass that got rain,
 * - armillaire on a fallen tree,
 * - coprin (ink cap) in soil soaked with blood,
 * - amadouvier on a tree scarred by fire or lightning.
 * Checked once a second (10 Hz tick, staggered); one wild specimen per species at a time.
 */
import { WET } from '../data/effects';
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU, STRAIN_COUNT } from '../data/fungi';
import { strainPotion } from '../data/items';
import { RES } from './terrain';
import { isIndoor } from '../core/world';
import { ARENA_W } from '../core/config';
import type { Obj } from './types';
import type { Game } from '../game';

/** seconds a wooden thing must stay wet before mérule shows */
export const DAMP_TIME = 15;
/** even then it only shows now and then (it was showing up every single time) */
export const MERULE_CHANCE = 0.08;

export class WildMushrooms {
  private damp = new WeakMap<Obj, number>();
  private turn = 0;
  grown = 0;

  constructor(private g: Game) {}

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g;
    // wood stays wet: keep count (every tick, it is cheap)
    for (const o of g.objs) {
      if (!o.alive || (o.mat.id !== 'wood' && o.mat.id !== 'rotwood' && o.mat.id !== 'hay')) continue;
      if (o.fx.v[WET]! >= 0.3) this.damp.set(o, (this.damp.get(o) ?? 0) + dt);
      else if (this.damp.has(o)) this.damp.set(o, Math.max(0, this.damp.get(o)! - dt));
    }
    // one species per tick: each is checked about once every 0.6 s
    const s = this.turn++ % STRAIN_COUNT;
    const potion = strainPotion(s);
    if (potion < 0 || g.inv.potions.has(potion) || g.pickups.hasWild(s)) return;
    const spot = this.find(s);
    if (!spot) return;
    if (g.pickups.add({ kind: 'potion', i: potion }, spot[0], spot[1], s)) {
      this.grown++;
      g.sporePuff(spot[0], spot[1], s);
    }
  }

  /** Where this species can grow right now (x, y), or null. */
  private find(s: number): [number, number] | null {
    const g = this.g, gr = g.ground, t = g.terrain;
    switch (s) {
      case MERULE: {
        if (!g.rng.chance(MERULE_CHANCE)) return null;
        for (const o of g.objs) if (o.alive && (this.damp.get(o) ?? 0) >= DAMP_TIME) return [o.x, o.y + o.radius * 0.7 + 0.15];
        for (const it of g.backdrop.items) {
          if ((it.kind === 'bench' || it.kind === 'haycart') && it.wet > 0.6 && it.burnt < 0.8) return [it.x, t.groundAt(it.x) + 0.35];
        }
        return null;
      }
      case CORDYCEPS:
        for (const o of g.objs) if (o.alive && o.statue && o.statue.kind === 'corpse' && (o.statue.decay ?? 0) > 0.3 && !o.fx.charred) return [o.x, o.y + o.radius * 0.6 + 0.2];
        return null;
      case ARMILLAIRE:
        for (const it of g.backdrop.items) {
          if (it.kind === 'tree' && it.ruined && it.burnt < 0.6) {
            const x = Math.max(1, Math.min(ARENA_W - 1, it.x + it.fallDir * 1.6));
            return [x, t.groundAt(x) + 0.3];
          }
        }
        for (const o of g.objs) if (o.alive && o.mat.id === 'rotwood' && !isIndoor(o.x)) return [o.x, o.y + o.radius + 0.2];
        return null;
      case AMADOU:
        for (const it of g.backdrop.items) {
          if (it.kind === 'tree' && !it.ruined && (it.burnt > 0.05 || it.damage > 0.25)) return [it.x, t.groundAt(it.x) + 0.6];
        }
        return null;
      case PUFFBALL:
      case COPRIN: {
        // scan the street ground from a random place
        const n = Math.floor(ARENA_W / RES);
        const start = g.rng.int(0, n - 1);
        for (let k = 0; k < n; k++) {
          const i = (start + k) % n;
          const ok = s === PUFFBALL ? gr.lush[i]! >= 0.25 && gr.wet[i]! >= 0.2 : gr.blood[i]! >= 0.18;
          if (ok) {
            const x = (i + 0.5) * RES;
            return [x, t.groundAt(x) + 0.3];
          }
        }
        return null;
      }
    }
    return null;
  }
}
