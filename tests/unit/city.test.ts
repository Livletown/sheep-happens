/** The town update: exploration, doors and rooms, wild mushrooms, aiming while running, police friendly fire. */
import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { FIRE, FUNGUS, WET } from '../../src/data/effects';
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU, STRAINS } from '../../src/data/fungi';
import { BUILDINGS, ENTERABLE } from '../../src/data/buildings';
import { strainPotion, itemKey } from '../../src/data/items';
import { OUTDOOR, hintFor } from '../../src/data/discover';
import { roomAt, roomX0, ROOM_W, ROOM_EXIT_DX } from '../../src/core/world';
import { CRIME } from '../../src/entities/police';
import type { Obj } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
function town(seed = 6, explore = true): Game {
  const g = new Game({ seed, creatures: false, explore });
  g.creatures.spawnT = 1e9;
  return g;
}
const box = (s: number) => [-s / 2, -s / 2, s / 2, -s / 2, s / 2, s / 2, -s / 2, s / 2];
function crate(g: Game, x: number, mat: Parameters<Game['createObj']>[0] = 'wood', s = 0.8): Obj {
  const gy = g.terrain.groundAt(x);
  return g.createObj(mat, box(s), x, gy + s / 2 + 0.01, 0, 'crate')!;
}
/** Put the wizard on the ground at x and let him land. */
function standAt(g: Game, x: number): void {
  g.teleportPlayer(x, g.terrain.groundAt(x) + 1.0);
  steps(g, 20);
}

describe('exploration: you start with telekinesis only', () => {
  it('nothing but telekinesis at the start; locked tools cannot be selected', () => {
    const g = town();
    expect(g.tool).toBe('hand');
    expect(g.inv.toolAvailable('bomb')).toBe(false);
    expect(g.inv.toolAvailable('potion')).toBe(false);
    expect(g.inv.toolAvailable('weapon')).toBe(false);
    g.setTool('bomb');
    expect(g.tool).toBe('hand');
    g.destroy();
  });

  it('the hammer, bombs, water and frost lie in different places outside', () => {
    const g = town();
    const keys = g.pickups.list.map((p) => itemKey(p.item));
    for (const o of OUTDOOR) expect(keys).toContain(itemKey(o.item));
    const xs = g.pickups.list.map((p) => Math.round(p.x));
    expect(new Set(xs).size).toBe(xs.length);
    g.destroy();
  });

  it('walking into a find takes it (and it can then be used)', () => {
    const g = town();
    const p = g.pickups.list.find((k) => k.item.kind === 'tool' && k.item.id === 'hammer')!;
    standAt(g, p.x);
    steps(g, 10);
    expect(g.inv.toolAvailable('hammer')).toBe(true);
    expect(g.pickups.found).not.toBeNull();
    g.setTool('hammer');
    expect(g.tool).toBe('hammer');
    g.destroy();
  });

  it('each building holds one different find; every item has a hint', () => {
    const keys = ENTERABLE.map((id) => itemKey(BUILDINGS[id].room!.item));
    expect(new Set(keys).size).toBe(keys.length);
    const all = [...keys, ...OUTDOOR.map((o) => itemKey(o.item))];
    expect(new Set(all).size).toBe(all.length);
    expect(hintFor({ kind: 'weapon', i: 2 })).toMatch(/pawn shop/);
    for (const s of STRAINS) expect(hintFor({ kind: 'potion', i: strainPotion(s.id) }, s.id).length).toBeGreaterThan(10);
  });
});

describe('doors and rooms', () => {
  it('enter a building, find its item inside, come back out at its door', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'museum')!;
    standAt(g, d.doorX);
    expect(g.canUseDoor()).toBe(true);
    expect(g.useDoor()).toBe(true);
    expect(roomAt(g.player.x)).toBe(d.room);
    steps(g, 30);
    expect(g.player.y).toBeGreaterThan(g.rooms.floorY(d.room)); // on the floor, not through it
    // the room got furnished, with its find
    const x0 = roomX0(d.room);
    expect(g.objs.filter((o) => o.alive && o.x > x0 && o.x < x0 + ROOM_W).length).toBeGreaterThan(5);
    const p = g.pickups.list.find((k) => k.item.kind === 'weapon' && k.item.i === 0)!;
    expect(p).toBeDefined();
    g.teleportPlayer(p.x, p.y - 0.3);
    steps(g, 5);
    expect(g.inv.weapons.has(0)).toBe(true);
    // back to the exit and out
    standAt(g, x0 + ROOM_EXIT_DX);
    expect(g.canUseDoor()).toBe(true);
    expect(g.useDoor()).toBe(true);
    expect(roomAt(g.player.x)).toBe(-1);
    expect(Math.abs(g.player.x - d.doorX)).toBeLessThan(0.5);
    g.destroy();
  });

  it('every room can be entered and stays stable (no NaN, no tunnelling, nothing falls out)', () => {
    const g = new Game({ seed: 9, creatures: true, explore: true });
    for (const d of g.backdrop.doors) {
      standAt(g, d.doorX);
      expect(g.useDoor(), d.bid!).toBe(true);
      steps(g, 120);
      const x0 = roomX0(d.room);
      expect(g.player.x).toBeGreaterThan(x0);
      expect(g.player.x).toBeLessThan(x0 + ROOM_W);
      standAt(g, x0 + ROOM_EXIT_DX);
      expect(g.useDoor()).toBe(true);
    }
    steps(g, 60);
    expect(g.checkFinite()).toBeNull();
    for (const o of g.objs) if (o.alive && roomAt(o.x) >= 0) expect(o.y).toBeGreaterThan(g.rooms.floorY(roomAt(o.x)) - 0.3);
    g.destroy();
  });

  it('a fire inside a building sets the building outside alight', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'bakery')!;
    standAt(g, d.doorX);
    g.useDoor();
    steps(g, 10);
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 30 === 0) for (const o of g.objs) if (o.alive && roomAt(o.x) === d.room && o.mat.flammability > 0) o.fx.v[FIRE] = 1;
      g.step();
    }
    expect(d.fire + d.burnt).toBeGreaterThan(0.3);
    g.destroy();
  });

  it('acid jars in the apothecary spill acid when broken', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'apothecary')!;
    standAt(g, d.doorX);
    g.useDoor();
    steps(g, 10);
    const jar = g.objs.find((o) => o.alive && o.payload === 2)!;
    expect(jar).toBeDefined();
    g.breakObj(jar, jar.x, jar.y, 3);
    expect(g.zones.some((z) => z.potion === 2)).toBe(true);
    g.destroy();
  });

  it('police follow you into the building you are in, and leave it when the heat is off', () => {
    const g = new Game({ seed: 6, creatures: false, explore: true });
    g.creatures.policeEnabled = true;
    const d = g.backdrop.doors[0]!;
    standAt(g, d.doorX);
    g.useDoor();
    g.wanted.add(40);
    const cop = g.creatures.spawn('police', Math.min(95, d.doorX + 12), 0)!;
    cop.enteringFrom = 0;
    let inside = false;
    for (let i = 0; i < 60 * 25 && !inside; i++) {
      g.wanted.add(0.05);
      g.step();
      inside = roomAt(cop.x) === d.room;
    }
    expect(inside).toBe(true);
    // the heat goes off: he walks out of the room again
    g.wanted.crime = 0;
    g.wanted.add(0);
    let out = false;
    for (let i = 0; i < 60 * 30 && !out; i++) {
      g.step();
      out = !cop.alive || roomAt(cop.x) < 0;
    }
    expect(out).toBe(true);
    g.destroy();
  });
});

describe('mushroom potions grow wild where you make them grow', () => {
  const learned = (g: Game, s: number) => g.inv.potions.has(strainPotion(s));
  const growAndPick = (g: Game, s: number, setup: () => void, maxS = 15): boolean => {
    setup();
    for (let i = 0; i < 60 * maxS && !g.pickups.hasWild(s); i++) {
      setup();
      g.step();
    }
    const p = g.pickups.list.find((k) => k.strain === s && !k.taken);
    if (!p) return false;
    g.teleportPlayer(p.x, p.y + 0.2);
    steps(g, 5);
    return learned(g, s);
  };

  it('none at the start', () => {
    const g = town();
    for (const s of STRAINS) expect(learned(g, s.id)).toBe(false);
    g.destroy();
  });

  it('mérule on wood that stays wet', () => {
    const g = town();
    const o = crate(g, 30);
    expect(growAndPick(g, MERULE, () => (o.fx.v[WET] = 0.8))).toBe(true);
    g.destroy();
  });

  it('cordyceps out of a rotting body', () => {
    const g = town();
    const c = g.creatures.spawn('villager', 30, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    g.creatures.forceKill(c, 'impact');
    steps(g, 60 * 4);
    const corpse = g.objs.find((o) => o.alive && o.statue?.kind === 'corpse')!;
    expect(growAndPick(g, CORDYCEPS, () => (corpse.statue!.decay = Math.max(corpse.statue!.decay ?? 0, 0.4)))).toBe(true);
    g.destroy();
  });

  it('puffballs in lush wet grass, coprins in blood-soaked soil', () => {
    const g = town();
    expect(growAndPick(g, PUFFBALL, () => {
      g.ground.add('lush', 40, 41, 0.5);
      g.ground.add('wet', 40, 41, 0.5);
    })).toBe(true);
    expect(growAndPick(g, COPRIN, () => g.ground.add('blood', 50, 51, 0.4))).toBe(true);
    g.destroy();
  });

  it('armillaire on a fallen tree, amadouvier on a scorched one', () => {
    const g = town();
    const trees = g.backdrop.items.filter((i) => i.kind === 'tree');
    expect(trees.length).toBeGreaterThan(1);
    expect(growAndPick(g, AMADOU, () => (trees[0]!.burnt = Math.max(trees[0]!.burnt, 0.2)))).toBe(true);
    g.backdrop.ruin(trees[1]!);
    expect(growAndPick(g, ARMILLAIRE, () => {})).toBe(true);
    g.destroy();
  });

  it('once learned, the potion can be thrown', () => {
    const g = town();
    g.inv.give({ kind: 'potion', i: strainPotion(COPRIN) });
    g.setTool('potion');
    expect(g.tool).toBe('potion');
    void FUNGUS;
    g.destroy();
  });
});

describe('aiming follows the way you run', () => {
  it('running left, a tap on the right swings the hammer to the left', () => {
    const g = town(6, false);
    standAt(g, 30);
    g.input.moveX = -1;
    g.hammer(g.player.x + 2, g.player.y);
    expect(g.swing.dx).toBeLessThan(0);
    g.destroy();
  });
  it('standing still, a tap on the right hits right', () => {
    const g = town(6, false);
    standAt(g, 30);
    g.input.moveX = 0;
    g.hammer(g.player.x + 2, g.player.y);
    expect(g.swing.dx).toBeGreaterThan(0);
    g.destroy();
  });
});

describe('police shooting each other is not your crime', () => {
  it('a cop killed by a police bullet adds no crime', () => {
    const g = town(6, false);
    const c = g.creatures.spawn('police', 40, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    const before = g.wanted.crime;
    g.creatures.shot(c, 500, 'police', c.torso, c.x, c.y, 1, 0);
    expect(c.dead).toBe(true);
    expect(g.wanted.crime).toBeLessThan(before + 1);
    // but the same from you is a crime
    const c2 = g.creatures.spawn('police', 50, 0)!;
    c2.enteringFrom = 0;
    steps(g, 10);
    const b2 = g.wanted.crime;
    g.creatures.shot(c2, 500, 'player', c2.torso, c2.x, c2.y, 1, 0);
    expect(g.wanted.crime).toBeGreaterThan(b2 + CRIME.killCop * 0.5);
    g.destroy();
  });
});

describe('inside and outside belong together', () => {
  it('when the building burns, flames reach the furniture inside', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'bakery')!;
    standAt(g, d.doorX);
    g.useDoor();
    steps(g, 10);
    d.fire = 1;
    let caught = false;
    for (let i = 0; i < 60 * 20 && !caught; i++) {
      d.fire = 1;
      g.step();
      caught = g.objs.some((o) => o.alive && roomAt(o.x) === d.room && o.fx.v[FIRE]! >= 0.4);
    }
    expect(caught).toBe(true);
    g.destroy();
  });
});

describe('ambient sounds follow what is around you', () => {
  it('fire and acid around the wizard are measured (silence otherwise)', () => {
    const g = town(6, false);
    standAt(g, 30);
    steps(g, 12);
    expect(g.amb.fire).toBe(0);
    expect(g.amb.acid).toBe(0);
    const o = crate(g, 32);
    const m = crate(g, 28, 'metal');
    steps(g, 6);
    o.fx.v[FIRE] = 1;
    m.fx.v[2] = 1; // ACID
    steps(g, 12);
    expect(g.amb.fire).toBeGreaterThan(0.1);
    expect(g.amb.acid).toBeGreaterThan(0.1);
    g.destroy();
  });

  it('police shout, they never whistle', async () => {
    const { CREATURES } = await import('../../src/data/creatures');
    expect(CREATURES.police.voice).toBe('hey');
  });
});
