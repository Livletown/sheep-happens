/** The Mushroomer update: vulnerable wizard, tinder blasts, acid powder, alert decay, backdrop, controls. */
import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { Wanted, WANTED_AT } from '../../src/entities/police';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC } from '../../src/data/effects';
import { AMADOU, MERULE } from '../../src/data/fungi';
import { POTIONS } from '../../src/data/tools';
import { PLAYER_HP, RESPAWN_T } from '../../src/entities/player';
import { computeLayout, zoneAt } from '../../src/input/gestures';
import { EFFECT_DT } from '../../src/core/config';
import { BACK_TUNING } from '../../src/data/backdrop';
import { TOWN_W } from '../../src/core/config';
import type { Obj } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
function world(seed = 6): Game {
  const g = new Game({ seed, creatures: false, structures: false });
  g.creatures.spawnT = 1e9;
  return g;
}
const box = (s: number) => [-s / 2, -s / 2, s / 2, -s / 2, s / 2, s / 2, -s / 2, s / 2];
function crate(g: Game, x: number, mat: Parameters<Game['createObj']>[0] = 'wood', s = 0.8): Obj {
  const gy = g.terrain.groundAt(x);
  return g.createObj(mat, box(s), x, gy + s / 2 + 0.01, 0, 'crate')!;
}
const potionIndex = (name: string) => POTIONS.findIndex((p) => p.name === name);

describe('the wizard is vulnerable to his own potions and weapons (not mushrooms)', () => {
  it('burning kills him unless he finds water, then a mushroom grows him back', () => {
    const g = world();
    steps(g, 20);
    g.player.ignite();
    let died = false;
    for (let i = 0; i < 60 * 14 && !died; i++) {
      g.player.ignite(); // keep him on fire
      g.step();
      died = g.player.dead;
    }
    expect(died).toBe(true);
    expect(g.player.deathKind).toBe('fire');
    expect(g.hammer(g.player.x + 1, g.player.y)).toBe(false); // no tools while dead
    steps(g, Math.ceil(60 * (RESPAWN_T + 0.3)));
    expect(g.player.dead).toBe(false);
    expect(g.player.hp).toBe(PLAYER_HP);
    // the old body left ash
    expect(g.ground.total('ash')).toBeGreaterThan(0.1);
    g.destroy();
  });

  it('water puts him out in time', () => {
    const g = world();
    steps(g, 20);
    g.player.ignite();
    steps(g, 60);
    g.spawnZone(3 /* WET */, g.player.x, g.player.y);
    steps(g, 60 * 6);
    expect(g.player.dead).toBe(false);
    expect(g.player.burning).toBe(false);
  });

  it('his own bomb at his feet kills him', () => {
    const g = world();
    steps(g, 20);
    g.explode(g.player.x, g.player.y - 0.3, 1.35, 5);
    steps(g, 2);
    expect(g.player.dead).toBe(true);
    expect(g.player.deathKind).toBe('blast');
    g.destroy();
  });

  it('acid, frost and lightning clouds hurt him; mushroom clouds never do', () => {
    for (const name of ['Acid', 'Frost', 'Lightning']) {
      const g = world();
      steps(g, 20);
      for (let i = 0; i < 6 && !g.player.dead; i++) {
        g.spawnZone(POTIONS[potionIndex(name)]!.eff, g.player.x, g.player.y, potionIndex(name));
        steps(g, 60);
      }
      expect(g.player.hp < PLAYER_HP || g.player.dead, name).toBe(true);
      g.destroy();
    }
    const g = world();
    steps(g, 20);
    for (let k = 1; k < POTIONS.length; k++) {
      if (POTIONS[k]!.eff !== FUNGUS) continue;
      g.spawnZone(FUNGUS, g.player.x, g.player.y, k);
      steps(g, 30);
    }
    expect(g.player.hp).toBe(PLAYER_HP);
    expect(g.player.dead).toBe(false);
    g.destroy();
  });

  it('health comes back after a while without damage', () => {
    const g = world();
    steps(g, 10);
    g.player.hurt(40, 'blast');
    expect(g.player.hp).toBe(60);
    steps(g, 60 * 8);
    expect(g.player.hp).toBe(PLAYER_HP);
    g.destroy();
  });

  it('a dead wizard makes the police lose interest', () => {
    const g = world();
    g.wanted.add(100);
    g.player.hurt(500, 'blast');
    expect(g.wanted.crime).toBeLessThan(60);
    g.destroy();
  });
});

describe('amadouvier: lasts, and blows up in fire', () => {
  it('fire does not burn the tinder fungus away: it explodes', () => {
    const g = world();
    const o = crate(g, 20, 'wood', 0.8);
    steps(g, 6);
    o.fx.strain = AMADOU;
    o.fx.v[FUNGUS] = 0.5;
    const e0 = g.stats.explosions;
    o.fx.v[FIRE] = 0.5;
    steps(g, 30);
    expect(g.stats.tinderBlasts).toBeGreaterThan(0);
    expect(g.stats.explosions).toBeGreaterThan(e0);
    g.destroy();
  });

  it('a loose tinder bracket in fire goes up and leaves ash and embers', () => {
    const g = world();
    const gy = g.terrain.groundAt(25);
    const b = g.createObj('amadou', box(0.4), 25, gy + 0.25, 0, 'bracket')!;
    steps(g, 6);
    b.fx.v[FIRE] = 0.4;
    steps(g, 20);
    expect(b.alive).toBe(false);
    expect(g.stats.tinderBlasts).toBe(1);
    expect(g.ground.total('ember') + g.ground.total('ash')).toBeGreaterThan(0.2);
    g.destroy();
  });

  it('the amadouvier potion cloud lingers longer than the others', () => {
    const g = world();
    const k = POTIONS.findIndex((p) => p.eff === FUNGUS && p.strain === AMADOU);
    g.spawnZone(FUNGUS, 40, 5, k);
    g.spawnZone(FUNGUS, 60, 5, POTIONS.findIndex((p) => p.eff === FUNGUS && p.strain === MERULE));
    expect(g.zones[0]!.life).toBeGreaterThan(g.zones[1]!.life * 2);
    g.destroy();
  });
});

describe('acid dissolves things into powder (nothing vanishes)', () => {
  it('a wooden crate eaten by acid leaves a heap of sawdust', () => {
    const g = world();
    const o = crate(g, 30, 'wood', 0.7);
    steps(g, 6);
    for (let i = 0; i < 60 * 40 && o.alive; i++) {
      o.fx.v[ACID] = 1;
      g.step();
    }
    expect(o.alive).toBe(false);
    steps(g, 90);
    expect(g.ground.total('powder')).toBeGreaterThan(0.3);
    g.destroy();
  });

  it('ice eaten by acid melts to water instead', () => {
    const g = world();
    const o = crate(g, 40, 'ice', 0.6);
    o.fx.v[FROZEN] = 1;
    steps(g, 6);
    const w0 = g.ground.total('wet');
    g.dissolveObj(o);
    expect(g.ground.total('wet')).toBeGreaterThan(w0 + 0.2);
    g.destroy();
  });
});

describe('police alert decays slowly when nothing chaotic happens', () => {
  it('small crimes do not keep the alert up; it drains star by star', () => {
    const w = new Wanted();
    w.add(WANTED_AT[3]! + 5); // 4 stars
    expect(w.stars).toBe(4);
    const levels: number[] = [];
    for (let t = 0; t < 240; t += 0.1) {
      if (Math.round(t * 10) % 10 === 0) w.add(0.35); // a plank breaking in a fire each second: not chaos
      w.update(0.1);
      levels.push(w.stars);
    }
    // not instantly...
    expect(levels[Math.round(10 / 0.1)]!).toBeGreaterThanOrEqual(3);
    // ...but it does come down
    expect(levels[levels.length - 1]!).toBeLessThanOrEqual(1);
  });

  it('real chaos (an explosion) restarts the calm timer', () => {
    const w = new Wanted();
    w.add(50);
    for (let t = 0; t < 5; t += 0.1) w.update(0.1);
    w.add(3);
    const c = w.crime;
    w.update(1);
    expect(w.crime).toBe(c);
  });
});

describe('the town reacts to the world in front of it', () => {
  it('a row of buildings hides the horizon; every enterable building once; trees, benches, lamps, fountain, ice-cream cart', () => {
    const g = world();
    const far = g.backdrop.items.filter((i) => i.layer === 'far' && i.x - i.w / 2 < TOWN_W).sort((a, b) => a.x - b.x);
    // edge to edge over the whole town (the farm's buildings stand apart)
    expect(far[0]!.x - far[0]!.w / 2).toBeLessThan(0);
    expect(far[far.length - 1]!.x + far[far.length - 1]!.w / 2).toBeGreaterThan(TOWN_W);
    for (let k = 1; k < far.length; k++) expect(far[k]!.x - far[k]!.w / 2 - (far[k - 1]!.x + far[k - 1]!.w / 2)).toBeLessThan(0.01);
    expect(far.every((b) => b.h >= 7)).toBe(true);
    const ids = g.backdrop.doors.map((d) => d.bid).sort();
    expect(ids).toEqual(['apothecary', 'arcade', 'bakery', 'bank', 'bunker', 'cabin', 'cafe', 'cave', 'fireworks', 'haunted', 'house', 'house', 'lab', 'library', 'lighthouse', 'minehead', 'museum', 'office', 'outfall', 'pawnshop', 'police', 'powerhouse', 'townhall', 'warehouse2']);
    const kinds = new Set(g.backdrop.items.map((i) => i.kind));
    for (const k of ['tree', 'fountain', 'icecart']) expect(kinds.has(k as never), k).toBe(true);
    g.destroy();
  });

  it('a big fire in front burns a building out, but it stays standing (a shell)', () => {
    const g = world();
    const h = g.backdrop.items.find((i) => i.kind === 'building' && i.x > 20)!;
    for (let i = 0; i < 60 * 150 && h.burnt < 1; i++) {
      if (i % 6 === 0) g.ground.add('ember', h.x - 4.5, h.x + 4.5, 0.25);
      g.step();
    }
    expect(h.burnt).toBeGreaterThan(0.9);
    expect(h.ruined).toBe(false);
    g.destroy();
  });

  it('a building fire spreads only if its one roll said so (rarely)', () => {
    const g = world();
    // (only the scenery near the wizard is simulated)
    const far = g.backdrop.items.filter((i) => i.layer === 'far' && Math.abs(i.x - g.player.x) < 60).sort((a, b) => a.x - b.x);
    // the roll: about one fire in ten spreads
    let spreads = 0;
    for (let k = 0; k < 200; k++) {
      const it = far[k % far.length]!;
      it.lit = false;
      it.fire = BACK_TUNING.building.igniteAt;
      it.burnt = 0;
      g.backdrop.tick(0.1);
      if (it.spreads) spreads++;
      it.fire = 0;
    }
    expect(spreads).toBeGreaterThan(5);
    expect(spreads).toBeLessThan(45);
    // a fire that did not roll it never reaches the neighbours
    const a = far[3]!;
    a.fire = 1;
    a.lit = true;
    a.spreads = false;
    for (let i = 0; i < 60 * 60; i++) {
      a.fire = 1;
      g.step();
    }
    expect(far[2]!.fire + far[4]!.fire).toBeLessThan(0.05);
    // one that did, does (slowly)
    const b = far[3]!;
    b.spreads = true;
    b.fire = 1;
    for (let i = 0; i < 60 * 60; i++) {
      b.fire = 1;
      g.step();
    }
    expect(far[2]!.fire + far[4]!.fire).toBeGreaterThan(0.3);
    g.destroy();
  });

  it('mérule in the ground rots a tree until it falls (and a building gets crusted, not felled)', () => {
    const g = world();
    const t = g.backdrop.items.find((i) => i.kind === 'tree')!;
    const r0 = g.ground.litterCount();
    for (let i = 0; i < 60 * 200 && !t.ruined; i++) {
      if (i % 60 === 0) g.ground.addMyc(t.x - 2, t.x + 2, MERULE, 0.5);
      g.step();
    }
    expect(t.ruined).toBe(true);
    expect(g.ground.litterCount()).toBeGreaterThan(r0);
    const b = g.backdrop.items.find((i) => i.kind === 'building')!;
    b.rot = 1;
    g.backdrop.tick(EFFECT_DT);
    expect(b.ruined).toBe(false);
    g.destroy();
  });

  it('one bomb cracks a building; it takes several to blow its windows out and gut it', () => {
    const g = world();
    const b = g.backdrop.items.find((i) => i.kind === 'building' && i.x > 10)!;
    const t = g.backdrop.items.find((i) => i.kind === 'tree')!;
    g.backdrop.blast(b.x, b.base + 2, 5, 1.35);
    expect(b.damage).toBeLessThan(0.35);
    expect(b.fire).toBeLessThan(BACK_TUNING.building.igniteAt);
    for (let k = 0; k < 9; k++) g.backdrop.blast(b.x, b.base + 2, 5, 1.35);
    expect(b.broken).not.toBe(0);
    expect(b.damage).toBeGreaterThan(0.9);
    expect(b.ruined).toBe(false);
    g.backdrop.blast(t.x, t.base + 0.5, 5, 1.35);
    expect(t.cover).toBeLessThan(1);
    g.destroy();
  });

  it('one fire potion in front of a building does not set it alight', () => {
    const g = world();
    const b = g.backdrop.items.find((i) => i.kind === 'building' && i.x > 20 && i.x < 80)!;
    g.spawnZone(FIRE, b.x, g.terrain.groundAt(b.x) + 0.3, 0);
    g.groundSplash(POTIONS[0]!, b.x - 1.6, b.x + 1.6);
    for (let i = 0; i < 60 * 20; i++) g.step();
    expect(b.fire).toBeLessThan(BACK_TUNING.building.igniteAt);
    expect(b.burnt).toBe(0);
    g.destroy();
  });

  it('a big blaze sets a building alight; its neighbours only catch after a long while', () => {
    const g = world();
    const far = g.backdrop.items.filter((i) => i.layer === 'far').sort((a, b) => a.x - b.x);
    const b = far[4]!;
    b.fire = 1;
    b.lit = true;
    b.spreads = true;
    for (let i = 0; i < 60 * 20; i++) {
      b.fire = 1;
      g.step();
    }
    expect(far[3]!.fire).toBeLessThan(BACK_TUNING.building.igniteAt);
    expect(far[5]!.fire).toBeLessThan(BACK_TUNING.building.igniteAt);
    for (let i = 0; i < 60 * 70; i++) {
      b.fire = 1;
      g.step();
    }
    expect(Math.max(far[3]!.fire, far[5]!.fire)).toBeGreaterThan(0.4);
    g.destroy();
  });

  it('lightning (a lightning cloud) makes the lights flicker; a taser hit in front does not', () => {
    const g = world();
    const b = g.backdrop.items.find((i) => i.kind === 'building' && i.x > 10 && i.x < 90)!;
    const o = crate(g, b.x, 'metal', 0.6);
    o.fx.v[ELEC] = 1; // what a police taser does to a thing it hits
    g.backdrop.tick(EFFECT_DT);
    expect(b.elec).toBe(0);
    g.spawnZone(ELEC, b.x, g.terrain.groundAt(b.x) + 1, 5);
    g.backdrop.tick(EFFECT_DT);
    expect(b.elec).toBe(1);
    g.destroy();
  });
});

describe('controls: hit on the left as well as on the right', () => {
  it('only the bottom-left corner is the joystick', () => {
    const L = computeLayout(915, 412);
    // where things to the wizard's left are (he is centred, a bit above the middle)
    expect(zoneAt(L, 200, 160)).toBe('action');
    expect(zoneAt(L, 120, 200)).toBe('action');
    expect(zoneAt(L, 120, 350)).toBe('joystick');
  });
});
