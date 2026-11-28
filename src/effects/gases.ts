/**
 * Gas clouds: spore clouds (puffballs, cordyceps husks, burst fungi) that drift and infect what they
 * touch, and hydrogen pockets (metal eaten by acid) that go FOOM when fire, sparks, a laser or an
 * explosion reaches them. Small fixed cap, no per-frame allocation.
 */
import { FIRE, ELEC, FX } from '../data/effects';
import { MATERIALS } from '../data/materials';
import type { Game } from '../game';
import type { Hashed } from '../entities/types';
import { color, P_SPORE, P_SMOKE } from '../fx/particles';
import { strainDef } from '../data/fungi';

export type GasKind = 'spore' | 'h2';

export interface Gas {
  kind: GasKind;
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
  /** spores: strain and infection strength */
  strain: number;
  amount: number;
  seed: number;
  active: boolean;
}

export const GAS_CAP = 18;

export class GasSystem {
  readonly list: Gas[] = [];
  private buf: Hashed[] = [];
  ignited = 0;

  constructor(private g: Game) {
    for (let i = 0; i < GAS_CAP; i++) this.list.push({ kind: 'spore', x: 0, y: 0, r: 0, life: 0, max: 1, strain: 0, amount: 0, seed: i, active: false });
  }

  get count(): number {
    let n = 0;
    for (const s of this.list) if (s.active) n++;
    return n;
  }

  add(kind: GasKind, x: number, y: number, r: number, life: number, strain = 0, amount = 0.2): void {
    // merge into a nearby cloud of the same kind instead of stacking dozens
    for (const s of this.list) {
      if (s.active && s.kind === kind && s.strain === strain && Math.hypot(s.x - x, s.y - y) < s.r * 0.8) {
        s.life = Math.max(s.life, life);
        s.max = Math.max(s.max, s.life);
        s.r = Math.min(3.2, Math.max(s.r, r) + 0.15);
        s.amount = Math.min(1, s.amount + amount * 0.5);
        return;
      }
    }
    let slot = this.list.find((s) => !s.active);
    if (!slot) slot = this.list.reduce((a, b) => (a.life < b.life ? a : b));
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.r = r;
    slot.life = life;
    slot.max = life;
    slot.strain = strain;
    slot.amount = amount;
    slot.seed = this.g.rng.int(0, 1e6);
    slot.active = true;
  }

  /** Something hot at (x, y) with radius r: hydrogen there explodes. */
  heatAt(x: number, y: number, r: number): void {
    for (const s of this.list) {
      if (!s.active || s.kind !== 'h2') continue;
      if (Math.hypot(s.x - x, s.y - y) < s.r + r) this.ignite(s);
    }
  }

  private ignite(s: Gas): void {
    s.active = false;
    this.ignited++;
    const g = this.g;
    g.queueExplosion(s.x, s.y, 0.02, 0.35 + s.amount * 0.4, 2.2 + s.r * 0.6, 1, 0);
    g.popups.add('FOOM!', s.x, s.y + 0.8, '#9be7ff', 0.9, 0.9);
    g.sound('foom', s.x, 0.9);
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g;
    for (const s of this.list) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      if (s.kind === 'h2') {
        // light gas: rises fast, thins out
        s.y += 1.3 * dt;
        s.r = Math.min(2.4, s.r + 0.08 * dt);
        // ignition: anything burning or sparking inside, embers on the ground below
        this.buf.length = 0;
        g.near(s.x, s.y, s.r + 0.5, this.buf);
        let hot = false;
        for (const h of this.buf) {
          if (Math.hypot(h.x - s.x, h.y - s.y) > s.r + 0.5) continue;
          if (h.fx.v[FIRE]! > 0.2 || h.fx.v[ELEC]! > 0.2) hot = true;
        }
        if (!hot && g.player.burning && Math.hypot(g.player.x - s.x, g.player.y - s.y) < s.r + 0.4) hot = true;
        const gc = g.ground.cell(s.x);
        if (!hot && s.y - g.terrain.groundAt(s.x) < s.r && g.ground.ember[gc]! > 0.3) hot = true;
        if (hot) this.ignite(s);
        continue;
      }
      // spores: drift with a slow wobble, spread out, infect everything inside
      s.x += Math.sin(g.time * 0.7 + s.seed) * 0.25 * dt;
      s.y += 0.25 * dt;
      s.r = Math.min(3.2, s.r + 0.12 * dt);
      const amt = s.amount * 0.12 * Math.min(1, s.life / 1.5);
      this.buf.length = 0;
      g.near(s.x, s.y, s.r + 0.6, this.buf);
      for (const h of this.buf) {
        if (Math.hypot(h.x - s.x, h.y - s.y) > s.r + 0.3) continue;
        g.fungi.infect(h.fx, h.kind === 'obj' ? h.mat : MATERIALS.flesh, s.strain, amt);
      }
      // the spores settle as mycelium on the ground under the cloud
      if (s.y - g.terrain.groundAt(s.x) < s.r + 0.5) g.ground.addMyc(s.x - s.r * 0.6, s.x + s.r * 0.6, s.strain, amt * 0.25);
      if (g.rng.chance(0.5)) {
        const sd = strainDef(s.strain);
        const a = g.rng.range(0, Math.PI * 2), rr = g.rng.range(0, s.r);
        g.particles.emit(P_SPORE, s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr * 0.7, g.rng.range(-0.2, 0.2), g.rng.range(-0.1, 0.3), 1.2, 0.05, color(sd.light), 0.1, 0.6);
      }
    }
    void FX;
    void P_SMOKE;
  }

  clear(): void {
    for (const s of this.list) s.active = false;
  }
}
