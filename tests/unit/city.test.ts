/** The town update: exploration, doors and rooms, wild mushrooms, aiming while running, police friendly fire. */
import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { FIRE, FUNGUS, WET } from '../../src/data/effects';
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU, STRAINS } from '../../src/data/fungi';
import { BUILDINGS, ENTERABLE } from '../../src/data/buildings';
import { strainPotion, itemKey } from '../../src/data/items';
import { HOW, hintFor } from '../../src/data/discover';
import { TOWN_W } from '../../src/core/config';
import { roomAt, roomX0, ROOM_W, ROOM_EXIT_DX, ROOM_STAIRS_DX } from '../../src/core/world';
import { WEAPONS } from '../../src/data/tools';
import { BACK_TUNING } from '../../src/data/backdrop';
import { CRIME, WANTED_AT } from '../../src/entities/police';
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
  it('nothing but telekinesis at the start; locked tools cannot be selected; nothing lies around', () => {
    const g = town();
    expect(g.tool).toBe('hand');
    expect(g.inv.toolAvailable('bomb')).toBe(false);
    expect(g.inv.toolAvailable('potion')).toBe(false);
    expect(g.inv.toolAvailable('weapon')).toBe(false);
    g.setTool('bomb');
    expect(g.tool).toBe('hand');
    expect(g.pickups.list.length).toBe(0);
    g.destroy();
  });

  it("break the farm shed's toolbox: the hammer falls out (and can be used)", () => {
    const g = town();
    g.sections.loadAt(130); // the farm (sections load when the wizard comes near)
    const box = g.objs.find((o) => o.alive && o.holds?.kind === 'tool' && o.holds.id === 'hammer')!;
    expect(box).toBeDefined();
    expect(box.x).toBeGreaterThan(TOWN_W);
    g.breakObj(box, box.x, box.y, 3);
    const p = g.pickups.list.find((k) => k.item.kind === 'tool' && k.item.id === 'hammer')!;
    expect(p).toBeDefined();
    standAt(g, p.x);
    steps(g, 10);
    expect(g.inv.toolAvailable('hammer')).toBe(true);
    g.setTool('hammer');
    expect(g.tool).toBe('hammer');
    g.destroy();
  });

  it('the dynamite locker at the mine quarry holds the bombs; a fire hydrant holds water (and gushes)', () => {
    const g = town();
    g.sections.loadAt(340);
    const crate = g.objs.find((o) => o.alive && o.holds?.kind === 'tool' && o.holds.id === 'bomb')!;
    expect(crate).toBeDefined();
    g.breakObj(crate, crate.x, crate.y, 3);
    expect(g.pickups.list.some((k) => k.item.kind === 'tool' && k.item.id === 'bomb')).toBe(true);
    expect(crate.x).toBeGreaterThan(290);
    g.sections.loadAt(40);
    const hyd = g.objs.find((o) => o.alive && o.tag === 'hydrant')!;
    expect(hyd).toBeDefined();
    expect(hyd.x).toBeLessThan(TOWN_W);
    g.breakObj(hyd, hyd.x, hyd.y, 3);
    expect(g.pickups.list.some((k) => k.item.kind === 'potion' && k.item.i === 3)).toBe(true);
    expect(g.zones.some((z) => z.potion === 3)).toBe(true);
    g.destroy();
  });

  it('kill a policeman: he drops his pistol; armed police drop grenades, SWAT an AK-47', () => {
    const g = town();
    const kill = (stars: number) => {
      g.wanted.crime = [0, WANTED_AT[0], WANTED_AT[1], WANTED_AT[2]][stars]!;
      g.wanted.add(0);
      const c = g.creatures.spawn('police', 20, 0)!;
      c.enteringFrom = 0;
      steps(g, 5);
      g.creatures.forceKill(c, 'impact');
      const p = g.pickups.list.find((k) => !k.taken)!;
      expect(p, 'drop at ' + stars).toBeDefined();
      g.pickups.take(p);
      return p.item;
    };
    expect(kill(0)).toEqual({ kind: 'weapon', i: 1 });
    expect(kill(3)).toEqual({ kind: 'weapon', i: 2 });
    expect(kill(2)).toEqual({ kind: 'tool', id: 'grenade' });
    g.destroy();
  });

  it('the farm freezer lets its frost potion out when it gets hot; the sword sits in a stone in the woods', () => {
    const g = town();
    g.sections.loadAt(130);
    const fr = g.objs.find((o) => o.alive && o.holds?.kind === 'potion' && o.holds.i === 4)!;
    expect(fr).toBeDefined();
    // (the farm must stay in the alive area: the wizard goes there)
    g.teleportPlayer(fr.x + 8, g.terrain.groundAt(fr.x + 8) + 1);
    expect(fr.x > 100 && fr.x < 160).toBe(true);
    for (let i = 0; i < 30 && !g.pickups.list.some((k) => k.item.kind === 'potion' && k.item.i === 4); i++) {
      if (fr.alive) fr.fx.v[0] = 1;
      g.step();
    }
    expect(g.pickups.list.some((k) => k.item.kind === 'potion' && k.item.i === 4)).toBe(true);
    g.sections.loadAt(225);
    const st = g.objs.find((o) => o.alive && o.tag === 'swordstone')!;
    expect(st).toBeDefined();
    expect(st.holds).toEqual({ kind: 'weapon', i: 0 });
    // a sledgehammer blow (17) beats the stone (13)
    expect(st.mat.strength).toBeLessThan(17);
    g.breakObj(st, st.x, st.y, 3);
    expect(g.pickups.list.some((k) => k.item.kind === 'weapon' && k.item.i === 0)).toBe(true);
    g.destroy();
  });

  it('every find has a different condition and a hint', () => {
    const keys = HOW.map((h) => itemKey(h.item));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(17);
    expect(hintFor({ kind: 'weapon', i: 2 })).toMatch(/pawn shop/);
    for (const s of STRAINS) expect(hintFor({ kind: 'potion', i: strainPotion(s.id) }, s.id).length).toBeGreaterThan(10);
  });
});

describe('doors and rooms', () => {
  it('enter the museum, break the glass case: the sword; come back out at its door', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'museum')!;
    standAt(g, d.doorX);
    expect(g.canUseDoor()).toBe(true);
    expect(g.useDoor()).toBe(true);
    expect(roomAt(g.player.x)).toBe(d.room);
    steps(g, 30);
    expect(g.player.y).toBeGreaterThan(g.rooms.floorY(d.room)); // on the floor, not through it
    const x0 = roomX0(d.room);
    expect(g.objs.filter((o) => o.alive && o.x > x0 && o.x < x0 + ROOM_W).length).toBeGreaterThan(5);
    expect(g.pickups.list.length).toBe(0); // nothing lying around
    // the museum's sword is a replica now: breaking its case gives nothing (but a hint)
    const pane = g.objs.find((o) => o.alive && o.tag === 'replica')!;
    g.breakObj(pane, pane.x, pane.y, 3);
    expect(g.pickups.list.some((k) => k.item.kind === 'weapon' && k.item.i === 0)).toBe(false);
    g.pickups.add({ kind: 'weapon', i: 0 }, pane.x, g.rooms.floorY(d.room) + 0.5);
    const p = g.pickups.list.find((k) => k.item.kind === 'weapon' && k.item.i === 0)!;
    expect(p).toBeDefined();
    g.teleportPlayer(p.x, p.y + 0.2);
    steps(g, 5);
    expect(g.inv.weapons.has(0)).toBe(true);
    standAt(g, x0 + ROOM_EXIT_DX);
    expect(g.canUseDoor()).toBe(true);
    expect(g.useDoor()).toBe(true);
    expect(roomAt(g.player.x)).toBe(-1);
    expect(Math.abs(g.player.x - d.doorX)).toBeLessThan(0.5);
    g.destroy();
  });

  it('the baker carries the fire potion; the tesla coil gives the laser when jolted', () => {
    const g = town();
    for (const id of ['bakery', 'lab'] as const) {
      const d = g.backdrop.doors.find((k) => k.bid === id)!;
      standAt(g, d.doorX);
      g.useDoor();
      steps(g, 5);
      standAt(g, roomX0(d.room) + ROOM_EXIT_DX);
      g.useDoor();
    }
    // (the baker is home while the wizard is in the bakery)
    const bk = g.backdrop.doors.find((k) => k.bid === 'bakery')!;
    g.teleportPlayer(roomX0(bk.room) + 3, g.rooms.floorY(bk.room) + 1);
    steps(g, 12);
    const baker = g.creatures.list.find((c) => c.carries?.kind === 'potion')!;
    expect(baker).toBeDefined();
    g.creatures.forceKill(baker, 'impact');
    expect(g.pickups.list.some((k) => k.item.kind === 'potion' && k.item.i === 0)).toBe(true);
    // (the lab's things exist while the wizard is in the lab)
    const lab = g.backdrop.doors.find((k) => k.bid === 'lab')!;
    g.teleportPlayer(roomX0(lab.room) + 3, g.rooms.floorY(lab.room) + 1);
    steps(g, 12);
    const coil = g.objs.find((o) => o.alive && o.holds?.kind === 'weapon' && o.holds.i === 4)!;
    coil.fx.v[5] = 1; // ELEC
    steps(g, 8);
    expect(coil.alive).toBe(true);
    expect(g.pickups.list.some((k) => k.item.kind === 'weapon' && k.item.i === 4)).toBe(true);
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
    g.stealth.seen(d.doorX); // they saw him go in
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
    // it takes a while (15 s of damp) and some luck: not every soaked crate grows it at once
    expect(growAndPick(g, MERULE, () => (o.fx.v[WET] = 0.8), 120)).toBe(true);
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
    g.setTool('spore');
    expect(g.tool).toBe('spore');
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
    const c = g.creatures.spawn('police', 20, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    const before = g.wanted.crime;
    g.creatures.shot(c, 500, 'police', c.torso, c.x, c.y, 1, 0);
    expect(c.dead).toBe(true);
    expect(g.wanted.crime).toBeLessThan(before + 1);
    // but the same from you is a crime
    const c2 = g.creatures.spawn('police', 24, 0)!;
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

describe('grenades, police shouts, bodies that stay', () => {
  it('a grenade breaks and throws things but starts no fire', () => {
    const g = town(6, false);
    standAt(g, 20);
    const o = crate(g, 30);
    steps(g, 6);
    const e0 = g.stats.explosions;
    g.setTool('grenade');
    expect(g.tool).toBe('grenade');
    const p = g.throwGrenade(29.5, g.terrain.groundAt(29.5) + 0.5, 0, 0)!;
    expect(p.type).toBe('grenade');
    steps(g, 90);
    expect(g.stats.explosions).toBe(e0 + 1);
    expect(o.alive && o.fx.v[FIRE]! > 0.05).toBe(false);
    expect(g.objs.some((k) => k.alive && k.fx.v[FIRE]! > 0.1)).toBe(false);
    expect(g.ground.total('ember')).toBeLessThan(0.05);
    g.destroy();
  });

  it('the police shout "hey!" at most once every 20 s, all of them together', () => {
    const g = town(6, false);
    let n = 0;
    const push = g.sounds.push.bind(g.sounds);
    g.sounds.push = (name, x, v) => {
      if (name === 'hey') n++;
      push(name, x, v);
    };
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 30 === 0) g.sound('hey', 30, 1);
      g.step();
    }
    expect(n).toBe(2);
    g.destroy();
  });

  it('a frozen body that melts stays as a (wet) corpse', () => {
    const g = town(6, false);
    const c = g.creatures.spawn('villager', 30, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    g.creatures.forceKill(c, 'frozen');
    steps(g, 5);
    const statue = g.objs.find((o) => o.alive && o.statue?.kind === 'ice')!;
    expect(statue).toBeDefined();
    statue.fx.v[4] = 0.1; // FROZEN: thawed
    steps(g, 12);
    expect(statue.alive).toBe(false);
    expect(g.objs.some((o) => o.alive && o.statue?.kind === 'corpse')).toBe(true);
    g.destroy();
  });
});

describe('bodies never vanish', () => {
  it('acid leaves a skeleton; a shattered ice statue leaves its body; even in a crowded world', () => {
    const g = town(6, false);
    const a = g.creatures.spawn('villager', 30, 0)!;
    a.enteringFrom = 0;
    steps(g, 10);
    g.creatures.forceKill(a, 'acid');
    steps(g, 90);
    expect(g.objs.some((o) => o.alive && o.statue?.kind === 'corpse' && o.statue.bones)).toBe(true);
    const b = g.creatures.spawn('villager', 40, 0)!;
    b.enteringFrom = 0;
    steps(g, 10);
    g.creatures.forceKill(b, 'frozen');
    steps(g, 5);
    const ice = g.objs.find((o) => o.alive && o.statue?.kind === 'ice')!;
    g.breakObj(ice, ice.x, ice.y, 3);
    expect(g.objs.filter((o) => o.alive && o.statue?.kind === 'corpse').length).toBe(2);
    // crowded: the body is still made
    const c = g.creatures.spawn('cow', 50, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    const budget = g.objectBudget;
    g.objectBudget = () => 0;
    g.creatures.forceKill(c, 'impact');
    steps(g, 60 * 4);
    g.objectBudget = budget;
    expect(g.objs.filter((o) => o.alive && o.statue?.kind === 'corpse').length).toBe(3);
    g.destroy();
  });

  it('a wild mushroom growing on a corpse sets nothing on fire', () => {
    const g = town();
    const c = g.creatures.spawn('cow', 120, 0)!;
    c.enteringFrom = 0;
    steps(g, 10);
    g.creatures.forceKill(c, 'impact');
    steps(g, 60 * 4);
    const corpse = g.objs.find((o) => o.alive && o.statue?.kind === 'corpse')!;
    corpse.statue!.decay = 0.5;
    for (let i = 0; i < 60 * 5 && !g.pickups.hasWild(CORDYCEPS); i++) g.step();
    expect(g.pickups.hasWild(CORDYCEPS)).toBe(true);
    steps(g, 30);
    expect(corpse.fx.v[FIRE]).toBe(0);
    expect(g.objs.some((o) => o.alive && o.fx.v[FIRE]! > 0.05)).toBe(false);
    g.destroy();
  });
});

describe('police never shoot each other', () => {
  it('a police bullet passes through another policeman', () => {
    const g = town(6, false);
    standAt(g, 40);
    const a = g.creatures.spawn('police', 30, 0)!, b = g.creatures.spawn('police', 35, 0)!;
    a.enteringFrom = b.enteringFrom = 0;
    steps(g, 20);
    const hp = b.hp;
    for (let k = 0; k < 10; k++) g.weapons.fire(a.torso.x + 0.5, b.torso.y, 1, 0, { ...WEAPONS[1]!, spread: 0 }, 'police', a.torso.body);
    expect(b.hp).toBe(hp);
    g.destroy();
  });
});

describe('storeys', () => {
  it('go up and down the stairs of the laboratory (3 storeys), then out', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.bid === 'lab')!;
    expect(d.floors).toBe(3);
    standAt(g, d.doorX);
    g.useDoor();
    expect(g.doorLabel()).toBe('EXIT');
    for (let k = 1; k <= 2; k++) {
      standAt(g, roomX0(d.room + k - 1) + ROOM_STAIRS_DX);
      expect(g.doorLabel()).toBe('UP');
      expect(g.useDoor()).toBe(true);
      expect(roomAt(g.player.x)).toBe(d.room + k);
      steps(g, 20);
      expect(g.player.y).toBeGreaterThan(g.rooms.floorY(d.room + k));
    }
    // the top storey has no stairs up
    standAt(g, roomX0(d.room + 2) + ROOM_STAIRS_DX);
    expect(g.doorLabel()).toBe('');
    // down, down, out
    for (let k = 2; k >= 1; k--) {
      standAt(g, roomX0(d.room + k) + ROOM_EXIT_DX);
      expect(g.doorLabel()).toBe('DOWN');
      g.useDoor();
      expect(roomAt(g.player.x)).toBe(d.room + k - 1);
    }
    standAt(g, roomX0(d.room) + ROOM_EXIT_DX);
    g.useDoor();
    expect(roomAt(g.player.x)).toBe(-1);
    g.destroy();
  });

  it('once the building has burnt, its upper storeys are out of reach', () => {
    const g = town();
    const d = g.backdrop.doors.find((k) => k.floors >= 2)!;
    standAt(g, d.doorX);
    g.useDoor();
    d.burnt = 0.8;
    standAt(g, roomX0(d.room) + ROOM_STAIRS_DX);
    expect(g.doorLabel()).toBe('');
    expect(g.useDoor()).toBe(false);
    g.destroy();
  });
});

describe('spreading in town and countryside, gossip', () => {
  it('fires spread more often in the town than on the farm; fungi rarely spread', () => {
    const g = town(6, false);
    const town_ = g.backdrop.items.filter((i) => i.layer === 'far' && i.x < TOWN_W);
    const farm = g.backdrop.items.filter((i) => i.x > TOWN_W && i.kind !== 'building' && BACK_TUNING[i.kind].burnTime > 0);
    const roll = (list: typeof town_, kind: 'fire' | 'fungus') => {
      let n = 0;
      for (let k = 0; k < 400; k++) {
        const it = list[k % list.length]!;
        if (kind === 'fire') {
          it.lit = false;
          it.burnt = 0;
          it.fire = BACK_TUNING[it.kind].igniteAt;
        } else {
          it.fungusTaken = false;
          it.rot = 0.6;
        }
        g.backdrop.tick(0.1);
        if (kind === 'fire' ? it.spreads : it.fungusSpreads) n++;
        it.fire = 0;
        it.rot = 0;
      }
      return n / 400;
    };
    const tf = roll(town_, 'fire'), ff = roll(farm, 'fire'), tg = roll(town_, 'fungus');
    expect(tf).toBeGreaterThan(ff * 2);
    expect(tf).toBeLessThan(0.4);
    expect(tg).toBeLessThan(0.25);
    g.destroy();
  });

  it('now and then a villager near the wizard gossips a hint', () => {
    const g = town();
    standAt(g, 30);
    const v = g.creatures.spawn('villager', 33, 0)!;
    v.enteringFrom = 0;
    let said = false;
    for (let i = 0; i < 60 * 70 && !said; i++) {
      v.state = 'wander';
      if (i % 120 === 0 && v.alive) g.creatures.teleport(v, 33);
      g.dialog.clear(); // the player taps the messages away
      g.step();
      said = g.creatures.gossips > 0;
    }
    expect(said).toBe(true);
    g.destroy();
  });
});
