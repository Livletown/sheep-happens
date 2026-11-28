/**
 * Background houses and trees standing behind the play area. They are scenery (no physics bodies)
 * but they live with the world in front of them, at 10 Hz:
 * - fire in front (burning things, embers in the grass) sets them alight; they burn out into a
 *   charred ruin / a black trunk, drop embers in front and pass the fire to their neighbours;
 * - mérule / armillaire in the ground and in the things in front rot them: brown crusts, sagging
 *   roofs, then the house collapses into rubble and a rotten tree falls over;
 * - any other fungus fruits on them (its own mushrooms); frost frosts them, water darkens them,
 *   acid eats streaks into the walls (permanent), lightning makes their lights flicker;
 * - explosions blow out windows and leaves, crack walls and can flatten them (rubble on the ground);
 * - ash-fed lush grass makes the trees fuller and they blossom.
 * Nothing disappears: ruins leave rubble, burnt ones ash. Pure logic on top of the Game (headless).
 */
import { Rng } from '../core/rng';
import { ARENA_W } from '../core/config';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX } from '../data/effects';
import { BACK_TUNING, BACK_DECAY, BACK_SPREAD_DIST, type BackKind } from '../data/backdrop';
import { MERULE, ARMILLAIRE, STRAIN_COUNT } from '../data/fungi';
import { color, P_FLAME, P_SMOKE, P_SPARK, P_SHARD, P_CONFETTI, P_DOT } from '../fx/particles';
import type { Game } from '../game';
import type { Hashed } from './types';

export interface BackItem {
  kind: BackKind;
  x: number;
  /** width and height (m), ground line at its foot */
  w: number;
  h: number;
  base: number;
  seed: number;
  /** palette variant */
  variant: number;
  fire: number;
  /** burnt 0..1 (1: burnt out) */
  burnt: number;
  /** rot by mérule / armillaire 0..1 (1: collapses / falls) */
  rot: number;
  /** fungus fruiting on it, and which strain */
  shroom: number;
  strain: number;
  frost: number;
  wet: number;
  acid: number;
  /** acid etching (stays) */
  etched: number;
  /** explosion damage 0..1 (1: ruined) */
  damage: number;
  soot: number;
  elec: number;
  lush: number;
  /** leaves left (trees) / roof tiles left (houses) 0..1 */
  cover: number;
  /** broken windows (bit mask) */
  broken: number;
  /** collapse / fall animation 0..1 once ruined */
  ruin: number;
  ruined: boolean;
  fallDir: number;
}

/** Window positions (fractions of the house width / wall height) */
export const WINDOWS: readonly (readonly [number, number])[] = [[-0.28, 0.55], [0.28, 0.55]];

export class Backdrop {
  readonly items: BackItem[] = [];
  private buf: Hashed[] = [];
  private strainSum = new Float32Array(STRAIN_COUNT);
  /** events for tests / juice */
  collapses = 0;
  ignitions = 0;

  constructor(private g: Game, seed: number) {
    const R = new Rng((seed ^ 0x5bd1e995) >>> 0);
    const t = g.terrain;
    let x = 3 + R.range(0, 3);
    while (x < ARENA_W - 3) {
      const house = R.chance(0.4);
      const w = house ? R.range(3.6, 5) : R.range(2.4, 3.4);
      const h = house ? R.range(3.6, 4.6) : R.range(4.2, 6.2);
      let lo = Infinity, hi = -Infinity;
      for (let k = -2; k <= 2; k++) {
        const y = t.groundAt(x + (k / 2) * (w / 2));
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      // houses need fairly flat ground; trees grow anywhere
      if (!house || hi - lo < 1.2) {
        this.items.push({
          kind: house ? 'house' : 'tree', x, w, h, base: lo, seed: R.int(0, 1e6), variant: R.int(0, 2),
          fire: 0, burnt: 0, rot: 0, shroom: 0, strain: MERULE, frost: 0, wet: 0, acid: 0, etched: 0, damage: 0, soot: 0, elec: 0,
          lush: 0, cover: 1, broken: 0, ruin: 0, ruined: false, fallDir: R.sign(),
        });
      }
      x += w / 2 + R.range(2.5, 6.5) + (house ? 1 : 0);
    }
  }

  /** An explosion at (x, y): windows, leaves and walls suffer in proportion. */
  blast(x: number, y: number, radius: number, power: number): void {
    const g = this.g, R = g.rng;
    for (const it of this.items) {
      const d = Math.max(0, Math.abs(it.x - x) - it.w / 2);
      const reach = radius * 1.6;
      if (d > reach || y > it.base + it.h + radius) continue;
      const f = (1 - d / reach) * Math.min(1.5, power);
      const tu = BACK_TUNING[it.kind];
      it.damage = Math.min(1.2, it.damage + f * tu.blastDamage);
      const lost = Math.min(it.cover, f * tu.blastStrip);
      it.cover -= lost;
      it.soot = Math.min(1, it.soot + f * 0.3);
      if (f > 0.5) it.fire = Math.max(it.fire, f * 0.35);
      if (it.kind === 'house') {
        // windows blow out (glass on the ground in front)
        for (let k = 0; k < WINDOWS.length; k++) {
          if (it.broken & (1 << k) || !R.chance(Math.min(1, f * 1.3))) continue;
          it.broken |= 1 << k;
          const wx = it.x + WINDOWS[k]![0] * it.w, wy = it.base + WINDOWS[k]![1] * it.h * 0.6;
          for (let i = 0; i < 5; i++) g.particles.emit(P_SHARD, wx, wy, R.range(-2, 2), R.range(0, 3), R.range(0.8, 1.4), 0.06, color('#d7f4fa'), -18, 0.3, i, R.range(-10, 10));
        }
        if (lost > 0.05) for (let i = 0; i < Math.min(8, lost * 20); i++) g.particles.emit(P_SHARD, it.x + R.range(-it.w, it.w) * 0.4, it.base + it.h * 0.8, R.range(-3, 3), R.range(1, 4), R.range(0.8, 1.5), 0.08, color('#a5523a'), -18, 0.3, i, R.range(-10, 10));
      } else if (lost > 0.03) {
        // a burst of leaves (they settle as litter)
        for (let i = 0; i < Math.min(16, lost * 30); i++) g.particles.emit(P_CONFETTI, it.x + R.range(-it.w, it.w) * 0.4, it.base + it.h * 0.75, R.range(-3, 3), R.range(0, 3), R.range(1.2, 2.2), 0.07, color(R.chance(0.5) ? '#5f9e3a' : '#7cb84d'), -3, 1.5, i, R.range(-8, 8));
      }
      if (it.damage >= 1) this.ruin(it);
    }
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, gr = g.ground;
    const cam = g.player.x;
    for (let idx = 0; idx < this.items.length; idx++) {
      const it = this.items[idx]!;
      const tu = BACK_TUNING[it.kind];
      // ---- sample the foreground in front of it
      let heat = 0, rotIn = 0, frostIn = 0, wetIn = 0, acidIn = 0, elecIn = 0, smoke = 0;
      const ss = this.strainSum;
      ss.fill(0);
      const i0 = gr.cell(it.x - it.w / 2), i1 = gr.cell(it.x + it.w / 2);
      const nCells = i1 - i0 + 1;
      for (let i = i0; i <= i1; i++) {
        heat += gr.ember[i]! * 0.8;
        frostIn += gr.ice[i]!;
        wetIn += gr.wet[i]!;
        acidIn += gr.acid[i]!;
        const m = gr.myc[i]!;
        if (m > 0.1) ss[gr.mycStrain[i]!] = ss[gr.mycStrain[i]!]! + m;
        it.lush += (gr.lush[i]! - it.lush) * 0.02 * dt;
      }
      heat /= nCells; frostIn /= nCells; wetIn /= nCells; acidIn /= nCells;
      for (let s = 0; s < STRAIN_COUNT; s++) ss[s] = ss[s]! / nCells;
      this.buf.length = 0;
      g.near(it.x, it.base + 1, it.w / 2 + 1.5, this.buf);
      for (const h of this.buf) {
        if (Math.abs(h.x - it.x) > it.w / 2 + 1.2) continue;
        const v = h.fx.v;
        if (v[FIRE]! >= FX.fire.burningAt) {
          heat += v[FIRE]! * 0.5;
          smoke += 1;
        }
        if (v[FUNGUS]! > 0.3) ss[h.fx.strain] = ss[h.fx.strain]! + v[FUNGUS]! * 0.4;
        frostIn += v[FROZEN]! * 0.3;
        wetIn += v[WET]! * 0.2;
        acidIn += v[ACID]! * 0.3;
        if (v[ELEC]! > 0.3) elecIn = 1;
      }
      // ---- fire
      if (!it.ruined || it.burnt < 1) {
        if (it.burnt < 1) {
          if (it.fire < tu.igniteAt) it.fire = Math.max(0, it.fire + (heat * tu.heatGain - 0.04 - it.wet * 0.3 - it.frost * 0.3) * dt);
          else {
            if (it.fire < tu.igniteAt + 0.05 && heat > 0) this.ignitions++;
            it.fire = Math.min(1, it.fire + (0.08 - it.wet * 0.6 - it.frost * 0.4) * dt);
            it.burnt = Math.min(1, it.burnt + (it.fire * dt) / tu.burnTime);
            it.soot = Math.min(1, it.soot + it.fire * 0.05 * dt);
            if (it.kind === 'tree') it.cover = Math.max(0, it.cover - it.fire * dt / tu.burnTime * 1.6);
          }
        } else it.fire = Math.max(0, it.fire - BACK_DECAY.fireOut * dt);
      } else it.fire = Math.max(0, it.fire - BACK_DECAY.fireOut * dt);
      if (it.fire > 0.3) {
        // embers fall in front; neighbours catch
        if (g.rng.chance(0.15 * it.fire)) gr.add('ember', it.x - it.w * 0.4, it.x + it.w * 0.4, 0.05 * it.fire);
        for (const o of this.items) {
          if (o === it || o.burnt >= 1 || Math.abs(o.x - it.x) - (o.w + it.w) / 2 > BACK_SPREAD_DIST) continue;
          o.fire = Math.min(1, o.fire + 0.035 * it.fire * dt);
        }
        if (Math.abs(it.x - cam) < 20) this.flames(it);
      }
      if (it.burnt >= 1 && !it.ruined && it.kind === 'house') this.ruin(it);
      if (smoke > 0) it.soot = Math.min(1, it.soot + smoke * 0.004 * dt);
      // ---- fungi
      const rotIn2 = ss[MERULE]! + ss[ARMILLAIRE]!;
      rotIn = rotIn2;
      let best = it.strain, bv = 0;
      for (let s = 0; s < STRAIN_COUNT; s++) if (ss[s]! > bv) {
        bv = ss[s]!;
        best = s;
      }
      if (bv > 0.15) {
        it.strain = best;
        it.shroom = Math.min(1, it.shroom + bv * tu.shroomGain * dt);
      }
      if (rotIn > 0.1 && it.burnt < 1) {
        it.rot = Math.min(1, it.rot + rotIn * tu.rotGain * dt * (1 + it.wet));
        if (it.rot >= 1 && !it.ruined) this.ruin(it);
      }
      // ---- weather-like states
      it.frost = clamp01(it.frost + (frostIn * tu.frostGain - BACK_DECAY.frost - it.fire * 0.5) * dt);
      it.wet = clamp01(it.wet + (wetIn * tu.wetGain - BACK_DECAY.wet - it.fire * 0.2) * dt);
      it.acid = clamp01(it.acid + (acidIn * tu.acidGain - BACK_DECAY.acid) * dt);
      it.etched = Math.min(1, it.etched + it.acid * 0.08 * dt);
      it.elec = elecIn > 0 ? 1 : Math.max(0, it.elec - BACK_DECAY.elec * dt);
      if (it.elec > 0.5 && it.kind === 'tree' && g.rng.chance(0.05)) it.fire = Math.max(it.fire, 0.35); // struck
      it.soot = Math.max(0, it.soot - BACK_DECAY.soot * dt);
      // ---- collapse / fall animation
      if (it.ruined && it.ruin < 1) {
        it.ruin = Math.min(1, it.ruin + dt * 0.8);
        if (Math.abs(it.x - cam) < 25 && g.rng.chance(0.6)) {
          const R = g.rng;
          g.particles.emit(P_SMOKE, it.x + R.range(-it.w, it.w) * 0.4, it.base + R.range(0, it.h * 0.5), R.range(-1, 1), R.range(0.3, 1), R.range(1, 2), R.range(0.3, 0.6), color('#cbbca6'), 0.3, 1);
        }
      }
    }
  }

  private flames(it: BackItem): void {
    const g = this.g, R = g.rng, P = g.particles;
    const top = it.base + it.h * (it.kind === 'house' ? 0.75 - it.ruin * 0.45 : 0.7);
    if (R.chance(0.8)) P.emit(P_FLAME, it.x + R.range(-it.w, it.w) * 0.35, top + R.range(-0.5, 0.5), R.range(-0.4, 0.4), R.range(1.5, 3), R.range(0.3, 0.6), R.range(0.2, 0.4) * (0.5 + it.fire), color(R.chance(0.5) ? '#ffd166' : '#ff8c2a'), 2, 2);
    if (R.chance(0.6)) P.emit(P_SMOKE, it.x + R.range(-it.w, it.w) * 0.3, top + 0.8, R.range(-0.3, 0.3), R.range(1, 2), R.range(1.5, 2.5), R.range(0.4, 0.8), color('#5a5452'), 0.4, 0.8);
    if (R.chance(0.3)) P.emit(P_SPARK, it.x + R.range(-it.w, it.w) * 0.3, top, R.range(-1, 1), R.range(2, 4), 0.6, 0.04, color('#ffb347'), 1, 1);
  }

  /** The house collapses / the tree falls: a cloud of dust and rubble (or ash) on the ground in front. */
  ruin(it: BackItem): void {
    if (it.ruined) return;
    const g = this.g, R = g.rng;
    it.ruined = true;
    this.collapses++;
    const x0 = it.x - it.w * 0.5, x1 = it.x + it.w * 0.5;
    if (it.kind === 'house') {
      g.ground.add('rubble', x0, x1, it.burnt > 0.6 ? 0.25 : 0.4);
      if (it.burnt > 0.6) g.ground.add('ash', x0, x1, 0.3);
    } else {
      // a tree falls along the ground: its wood and leaves end up in the grass
      const fx0 = it.fallDir > 0 ? it.x : it.x - it.h * 0.8, fx1 = it.fallDir > 0 ? it.x + it.h * 0.8 : it.x;
      if (it.burnt > 0.6) g.ground.add('ash', fx0, fx1, 0.2);
      else {
        for (let i = 0; i < 6; i++) g.ground.deposit(R.range(fx0, fx1), color('#6b4a2e'), 0);
        g.ground.add('lush', fx0, fx1, 0.15);
      }
    }
    for (let i = 0; i < 10; i++) g.particles.emit(P_DOT, it.x + R.range(-it.w, it.w) * 0.5, it.base + R.range(0, 1.5), R.range(-2, 2), R.range(0.5, 2), R.range(0.5, 1), 0.07, color('#b8a58a'), -8, 1);
    if (Math.abs(it.x - g.player.x) < 25) {
      g.sound('crumble', it.x, 1);
      g.shake.add(0.15);
      g.popups.add(it.kind === 'house' ? 'HOUSE DOWN!' : 'TIMBER!', it.x, it.base + it.h + 0.5, '#f4e6d2', 1, 1.2, 'back-' + it.seed);
    }
    g.chaos.add(6);
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
