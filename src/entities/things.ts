/**
 * What the special things of the town do (they are ordinary objects with a tag):
 * - gas cylinder ('gas'): a knock, a bullet or heat and it goes off: a big fiery blast (very destructive)
 * - fuel drum ('fuel'): a fireball that spills burning fuel on the ground
 * - beehive ('hive'): break it and an angry swarm chases whoever is nearest (you too)
 * - watermelon ('melon'): splat (red pulp, seeds; the ground gets fertile)
 * - garden gnome ('gnome'): squeaks and complains
 * - piano ('piano'): a last chord
 * - toilet ('toilet'): a gush of water ("FLUSH!")
 * - cash machine / bank vault ('atm'): a shower of coins that fly to you (money)
 * - barbecue ('bbq'): always lit: it sets fire to what is put on / next to it
 * Swarms are simulated at 10 Hz, coins are particles drawn to the wizard (Particles.magnet).
 */
import { FIRE } from '../data/effects';
import { color, P_SHARD, P_SPARK, P_BEE, P_PULP, P_COIN, P_DROP } from '../fx/particles';
import type { Obj } from './types';
import type { Game } from '../game';

export interface Swarm {
  x: number;
  y: number;
  life: number;
}

/** chance that a broken gnome hides a vanishing draught */
export const DRAUGHT_CHANCE = 0.35;
const GNOME_LINES = ['NOT THE GNOME!', 'MY GNOME!', 'GNOOOOO!', 'He had a family!'];

export class Things {
  readonly swarms: Swarm[] = [];
  /** coins picked up (the HUD shows it; the menu can spend it on bribes) */
  money = 0;
  moneyFlashT = 0;

  constructor(private g: Game) {}

  /** Called when a tagged object breaks. Returns true if the object is gone (exploded). */
  onBreak(o: Obj): boolean {
    const g = this.g, R = g.rng, P = g.particles;
    switch (o.tag) {
      case 'gas':
        if (o.fx.exploded) return false;
        o.fx.exploded = true;
        g.queueExplosion(o.x, o.y, 0.02, 1.9, 6.5, 0, 0);
        g.popups.add('KABOOOM!', o.x, o.y + 2, '#ff8a4a', 1.4, 1.3, 'gas');
        g.debrisFromObj(o, 8);
        g.removeObj(o);
        return true;
      case 'fuel': {
        if (o.fx.exploded) return false;
        o.fx.exploded = true;
        g.queueExplosion(o.x, o.y, 0.02, 1.3, 5, 0, 0);
        // the fuel spills and burns on the ground
        g.ground.add('ember', o.x - 2.5, o.x + 2.5, 0.9);
        g.spawnZone(FIRE, o.x, Math.max(o.y, g.terrain.groundAt(o.x) + 0.3), 0);
        g.debrisFromObj(o, 6);
        g.removeObj(o);
        return true;
      }
      case 'hive':
        this.swarms.push({ x: o.x, y: o.y + 0.3, life: 14 });
        g.popups.add('BZZZZZ!', o.x, o.y + 1.2, '#ffd166', 1.1, 1.2);
        g.sound('zap', o.x, 0.4);
        return false;
      case 'melon':
        for (let i = 0; i < 18; i++) {
          const a = R.range(0, Math.PI * 2), sp = R.range(1, 5);
          P.emit(P_PULP, o.x, o.y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 1, R.range(0.6, 1.2), R.range(0.05, 0.1), color(i % 4 ? '#e2483c' : '#2b2622'), -14, 0.3);
        }
        g.ground.add('lush', o.x - 0.6, o.x + 0.6, 0.15);
        g.popups.add('SPLAT', o.x, o.y + 0.8, '#ff6b6b', 0.7, 0.8);
        g.sound('soft', o.x, 0.8);
        return false;
      case 'gnome':
        g.popups.add(R.pick(GNOME_LINES), o.x, o.y + 1, '#ffffff', 0.8, 1.1);
        g.sound('squeak', o.x, 0.9);
        // gnomes are secretly magic: some hide a vanishing draught
        if (R.chance(DRAUGHT_CHANCE)) {
          g.stealth.draughts++;
          g.dialog.say('A gnome secret', 'A vanishing draught was hidden inside! Use VANISH (the door button) when the police are after you.');
          g.sound('pop', o.x, 0.8);
        }
        return false;
      case 'piano':
        g.popups.add('♪ PLONNNG ♪', o.x, o.y + 1.4, '#fffaf0', 1, 1.3);
        g.sound('piano', o.x, 1);
        return false;
      case 'toilet':
        g.spawnZone(3, o.x, Math.max(o.y, g.terrain.groundAt(o.x) + 0.3), 3);
        g.ground.add('wet', o.x - 1, o.x + 1, 0.6);
        for (let i = 0; i < 14; i++) P.emit(P_DROP, o.x, o.y + 0.3, R.range(-2, 2), R.range(3, 7), R.range(0.6, 1), 0.07, color('#5aa9f0'), -14, 0.3);
        g.popups.add('FLUSH!', o.x, o.y + 1, '#a8dcff', 0.9, 1);
        g.sound('splash', o.x, 0.9);
        return false;
      case 'atm':
        this.coins(o.x, o.y + 0.3, o.area > 3 ? 40 : 14);
        g.popups.add(o.area > 3 ? 'THE VAULT!' : 'JACKPOT!', o.x, o.y + 1.4, '#ffd166', 1.2, 1.3);
        return false;
    }
    return g.fun.onBreak(o);
  }

  /** A shower of coins (each is worth 5). */
  coins(x: number, y: number, n: number): void {
    const g = this.g, R = g.rng, c1 = color('#ffd34d'), c2 = color('#e8b020');
    for (let i = 0; i < n; i++) {
      const a = R.range(0.2, Math.PI - 0.2), sp = R.range(2, 7);
      g.particles.emit(P_COIN, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 25, 0.07, i % 2 ? c1 : c2, -14, 0.2, 0, R.range(-10, 10));
    }
    g.sound('kaching', x, 0.8);
  }

  /** A coin reached the wizard. */
  collect(): void {
    this.money += 5;
    this.moneyFlashT = 0.4;
    this.g.sound('kaching', this.g.player.x, 0.25);
  }

  /** 10 Hz: gas / fuel go off in the heat; the barbecue stays lit; swarms chase and sting. */
  tick(dt: number): void {
    const g = this.g, R = g.rng;
    for (const o of g.objs) {
      if (!o.alive) continue;
      if ((o.tag === 'gas' || o.tag === 'fuel') && o.fx.v[FIRE]! > 0.3) this.onBreak(o);
      else if (o.tag === 'bbq' && !o.fx.charred) o.fx.v[FIRE] = Math.max(o.fx.v[FIRE]!, 0.55);
    }
    if (this.moneyFlashT > 0) this.moneyFlashT -= dt;
    for (let i = this.swarms.length - 1; i >= 0; i--) {
      const s = this.swarms[i]!;
      s.life -= dt;
      if (s.life <= 0) {
        this.swarms.splice(i, 1);
        continue;
      }
      // chase the nearest living thing (the wizard counts)
      let tx = g.player.x, ty = g.player.y + 0.5, best = Math.hypot(tx - s.x, ty - s.y);
      for (const c of g.creatures.list) {
        if (!c.alive || c.dead) continue;
        const d = Math.hypot(c.x - s.x, c.y - s.y);
        if (d < best) {
          best = d;
          tx = c.x;
          ty = c.y + 0.3;
        }
      }
      if (best < 12) {
        const k = Math.min(1, (3.2 * dt) / Math.max(0.3, best));
        s.x += (tx - s.x) * k + R.range(-0.2, 0.2);
        s.y += (ty - s.y) * k + R.range(-0.2, 0.2);
      }
      for (const c of g.creatures.list) {
        if (!c.alive || c.dead || Math.hypot(c.x - s.x, c.y - s.y) > 1.3) continue;
        g.creatures.damage(c, 9 * dt, 'impact', false);
        if (!c.dead) {
          g.creatures.flee(c, s.x, 2);
          g.creatures.scream(c, 0.6);
        }
      }
      if (Math.hypot(g.player.x - s.x, g.player.y + 0.5 - s.y) < 1.1) g.player.hurt(6 * dt, 'stung');
      for (let k = 0; k < 6; k++) g.particles.emit(P_BEE, s.x + R.range(-0.6, 0.6), s.y + R.range(-0.5, 0.5), R.range(-3, 3), R.range(-2, 2), 0.25, 0.035, color('#2b2622'), 0, 2);
      if (R.chance(0.3)) g.sound('buzz', s.x, 0.4);
    }
    void P_SHARD;
    void P_SPARK;
  }
}
