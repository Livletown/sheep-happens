/**
 * Supplies: potions refill where they were found, mushroom power comes back (mycelium, lush
 * grass, the woods, the night, eating mushrooms), the pawn shop sells ammunition and traps, and
 * ammo boxes / policemen give ammunition now and then.
 */
import { roomAt, roomX0 } from '../core/world';
import { POTIONS, WEAPONS } from '../data/tools';
import { sectionAt } from '../data/sections';
import { TRAP_NAMES, type Item } from '../data/items';
import { AMMO, TRAP_KIT, THROWN, POTION_CHARGES, POWER_MAX } from './inventory';
import { color, P_SPORE } from '../fx/particles';
import type { Game } from '../game';

/** how close to where a potion was found the wizard must stand to refill it (m) */
export const REFILL_R = 4;
/** mushroom power per second on mycelium / lush grass, in the woods, at night; per eaten mushroom */
export const POWER_GROUND = 2;
export const POWER_WOODS = 0.3;
export const POWER_NIGHT = 0.15;
export const POWER_EAT = 15;
/** the pawn shop's counter (from the room's left wall) */
export const SHOP_DX = 7.5;

export class Supplies {
  bought = 0;
  eaten = 0;
  refills = 0;

  constructor(private g: Game) {}

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, p = g.player, inv = g.inv;
    if (p.dead) return;
    // potions refill where they were found
    for (let i = 0; i < POTIONS.length; i++) {
      const at = inv.foundAt[i];
      if (at === null || at === undefined || !inv.potions.has(i) || inv.charges[i]! >= POTION_CHARGES) continue;
      if (Math.abs(p.x - at) < REFILL_R && roomAt(p.x) === roomAt(at)) {
        inv.charges[i] = POTION_CHARGES;
        inv.version++;
        this.refills++;
        g.popups.add(POTIONS[i]!.name + ' potion refilled!', p.x, p.y + 1.8, POTIONS[i]!.light, 0.8, 1.6, 'refill');
        g.sound('splash', p.x, 0.5);
      }
    }
    // mushroom power
    if (inv.power < POWER_MAX && [...inv.potions].some((i) => POTIONS[i]?.fungal)) {
      const c = g.ground.cell(p.x);
      let gain = 0;
      if (roomAt(p.x) < 0 && (g.ground.myc[c]! > 0.15 || g.ground.lush[c]! > 0.3)) gain += POWER_GROUND;
      if (sectionAt(p.x).id === 'forest') gain += POWER_WOODS;
      if (g.daylight < 0.3) gain += POWER_NIGHT;
      if (gain > 0) {
        inv.addPower(gain * dt);
        if (g.rng.chance(0.3)) g.particles.emit(P_SPORE, p.x + g.rng.range(-0.4, 0.4), p.y - 0.6, 0, 0.8, 0.8, 0.05, color('#c9f27b'), 0.4, 0.4);
      }
    }
    // eat a mushroom by walking into it (any mushroom: the wild ones grown on things too)
    for (const o of g.objs) {
      if (!o.alive || o.tag !== 'mushroom' || Math.abs(o.x - p.x) > 0.9 || Math.abs(o.y - p.y) > 1.2) continue;
      g.removeObj(o);
      inv.addPower(POWER_EAT);
      this.eaten++;
      g.popups.add('Yum! +' + POWER_EAT + ' 🍄', p.x, p.y + 1.6, '#c9f27b', 0.8, 1.2, 'eat');
      g.sound('pop', p.x, 0.6);
      break;
    }
  }

  /** At the pawn shop's counter? */
  shopHere(): boolean {
    const g = this.g, p = g.player, r = roomAt(p.x);
    if (r < 0) return false;
    const b = g.rooms.building(r);
    return !!b && b.bid === 'pawnshop' && g.rooms.storey(r) === 0 && Math.abs(p.x - (roomX0(r) + SHOP_DX)) < 2.2;
  }

  /** What the BUY button would buy now, or null. */
  offer(): { what: string; price: number; give: () => void } | null {
    const g = this.g, inv = g.inv;
    if (g.tool === 'trap' && inv.tools.has('trap')) {
      const k = inv.trapKind, t = TRAP_KIT[k];
      return { what: t.pack + ' × ' + TRAP_NAMES[k], price: t.price, give: () => (inv.traps[k] += t.pack) };
    }
    if ((g.tool === 'bomb' || g.tool === 'grenade') && inv.tools.has(g.tool)) {
      const k = g.tool, t = THROWN[k];
      return { what: t.pack + (k === 'bomb' ? ' bombs' : ' grenades'), price: t.price, give: () => (k === 'bomb' ? (inv.bombs += t.pack) : (inv.grenades += t.pack)) };
    }
    const w = g.weapons.weapon;
    const a = AMMO[w];
    if (g.tool === 'weapon' && inv.weapons.has(w) && a && a.max > 0) {
      const item: Item = { kind: 'ammo', w, n: a.pack };
      return { what: a.pack + ' ' + WEAPONS[w]!.name + ' ammo', price: a.price, give: () => inv.give(item) };
    }
    return null;
  }

  buy(): void {
    const g = this.g, p = g.player;
    const o = this.offer();
    if (!o) {
      g.dialog.say('The pawnbroker', 'Ammunition for your guns, bombs, grenades, traps for your... hobbies. Hold up what you want (pick it in the tool bar), then BUY.');
      return;
    }
    if (g.things.money < o.price) {
      g.dialog.say('The pawnbroker', o.what + ' is $' + o.price + '. You have $' + g.things.money + '. No money, no bullets.');
      return;
    }
    g.things.money -= o.price;
    o.give();
    g.inv.version++;
    this.bought++;
    g.popups.add('Bought ' + o.what + ' (-$' + o.price + ')', p.x, p.y + 1.8, '#ffd166', 0.8, 1.6, 'buy');
    g.sound('kaching', p.x, 0.8);
  }

  private shopHintT = -99;
  /** Out of something the pawn shop sells: where to get more. */
  shopHint(what: string): void {
    const g = this.g;
    if (g.time - this.shopHintT < 30) return;
    this.shopHintT = g.time;
    g.dialog.say('🛒 Out of ' + what, 'The pawn shop in the Sleepy Suburbs sells more: walk to its counter, hold up what you want and press BUY. (Policemen and ammo boxes drop ammunition too.)');
  }

  /** Ammunition for one of the wizard's guns (or the pistol): a box, a dead policeman. */
  ammoDrop(prefer = 1): Item | null {
    const inv = this.g.inv;
    const guns = [1, 2, 3, 4].filter((w) => inv.weapons.has(w));
    if (guns.length === 0) return null;
    const w = guns.includes(prefer) ? prefer : guns[Math.floor(this.g.rng.range(0, guns.length))]!;
    return { kind: 'ammo', w, n: AMMO[w]!.pack };
  }
}
