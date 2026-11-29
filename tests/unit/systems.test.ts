import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics, BOMB_POWER } from '../../src/game';
import { roomX0 } from '../../src/core/world';
import { WANTED_AT, ARMY_COPS } from '../../src/entities/police';
import { AMMO, POTION_CHARGES, SPORE_COST, POWER_MAX } from '../../src/entities/inventory';
import { POWER_EAT, SHOP_DX } from '../../src/entities/supplies';
import { BURY_T } from '../../src/entities/workers';
import { FIRE, FUNGUS } from '../../src/data/effects';
import { rectPoly } from '../../src/fracture/geometry';
import { POTIONS } from '../../src/data/tools';
import type { Obj } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
function town(explore = false): Game {
  const g = new Game({ seed: 77, structures: false, explore });
  g.creatures.spawnT = 1e9;
  g.creatures.copT = 1e9;
  for (const c of g.creatures.list.slice()) g.creatures.remove(c);
  g.creatures.list = [];
  return g;
}
/** A clear, flat-ish spot in the town, wizard standing there. */
function clearSpot(g: Game, from = 20): number {
  g.sections.loadAt(50);
  let x = from;
  while (x < 95 && (g.objs.some((o) => o.alive && Math.abs(o.x - x) < 9) || g.backdrop.doors.some((d) => Math.abs(d.doorX - x) < 3))) x += 1;
  g.teleportPlayer(x, g.terrain.groundAt(x) + 1.2);
  steps(g, 20);
  return x;
}
function block(g: Game, mat: Parameters<Game['createObj']>[0], x: number, w = 0.8, h = 0.8): Obj {
  return g.createObj(mat, rectPoly(w, h), x, g.terrain.groundAt(x) + h / 2 + 0.01, 0, 'block', { structure: true })!;
}

describe('quick fixes', () => {
  it('rock buildings (the mine) never burn; bombs hit harder', () => {
    const g = town();
    const mine = g.backdrop.items.find((i) => i.bid === 'minehead')!;
    g.sections.loadAt(mine.x);
    g.teleportPlayer(mine.x, g.terrain.groundAt(mine.x) + 1.2);
    for (let i = 0; i < 60 * 20; i++) {
      if (i % 6 === 0) g.ground.add('ember', mine.x - 5, mine.x + 5, 0.4);
      g.step();
    }
    expect(mine.fire).toBe(0);
    expect(BOMB_POWER).toBeGreaterThan(1);
    g.destroy();
  });

  it('the fifth star: the army comes after 15 dead policemen', () => {
    const g = town();
    g.copsKilled = ARMY_COPS;
    steps(g, 70);
    expect(g.wanted.crime).toBeGreaterThanOrEqual(WANTED_AT[4]);
    expect(g.wanted.stars).toBe(5);
    g.destroy();
  });
});

describe('vehicles', () => {
  it('a car smashes a wooden crate, and blows up against a stone block', () => {
    const g = town();
    const x = clearSpot(g);
    const car = g.createObj('carbody', rectPoly(2.9, 0.64), x + 1, g.terrain.groundAt(x + 1) + 0.4, 0, 'car', { structure: true })!;
    steps(g, 20);
    const crate = block(g, 'wood', x + 5);
    steps(g, 5);
    g.vehicle.enter(car);
    g.input.moveX = 1;
    for (let i = 0; i < 90 && crate.alive; i++) g.step();
    expect(crate.alive).toBe(false);
    // full speed, then a stone block right ahead
    for (let i = 0; i < 120 && car.alive; i++) g.step();
    const rock = block(g, 'stone', car.x + 3.5, 1, 1.2);
    for (let i = 0; i < 120 && car.alive; i++) g.step();
    g.input.moveX = 0;
    expect(car.alive).toBe(false);
    expect(g.vehicle.driving).toBe(false);
    void rock;
    g.destroy();
  });

  it('the fire truck is parked at the station and locked without its keys; a firefighter carries them', () => {
    const g = new Game({ seed: 77, explore: true, creatures: false });
    const st = g.backdrop.items.find((i) => i.bid === 'firestation')!;
    expect(st).toBeDefined();
    g.sections.loadAt(st.x);
    steps(g, 10);
    const truck = g.objs.find((o) => o.alive && o.tag === 'truck')!;
    expect(truck).toBeDefined();
    g.teleportPlayer(truck.x + 1, g.terrain.groundAt(truck.x) + 1.2);
    steps(g, 10);
    expect(g.vehicle.carHere()).toBe(null);
    const ff = g.creatures.spawn('firefighter', truck.x + 6, 0)!;
    ff.enteringFrom = 0;
    g.creatures.forceKill(ff, 'impact');
    const p = g.pickups.list.find((k) => k.item.kind === 'key')!;
    expect(p.item).toEqual({ kind: 'key', id: 'truck' });
    g.pickups.take(p);
    expect(g.vehicle.carHere()).toBe(truck);
    g.destroy();
  });
});

describe('supplies', () => {
  it('guns use ammunition; the pawn shop sells more', () => {
    const g = town(true);
    g.inv.give({ kind: 'weapon', i: 1 });
    expect(g.inv.ammo[1]).toBe(AMMO[1].start);
    for (let k = 0; k < AMMO[1].start; k++) expect(g.inv.useAmmo(1)).toBe(true);
    expect(g.inv.useAmmo(1)).toBe(false);
    const d = g.backdrop.doors.find((b) => b.bid === 'pawnshop')!;
    g.rooms.build(d.room);
    g.teleportPlayer(roomX0(d.room) + SHOP_DX, g.rooms.floorY(d.room) + 1);
    steps(g, 5);
    g.setTool('weapon');
    g.weapons.weapon = 1;
    expect(g.doorLabel()).toBe('BUY');
    g.things.money = 100;
    g.useDoor();
    expect(g.inv.ammo[1]).toBe(AMMO[1].pack);
    expect(g.things.money).toBe(100 - AMMO[1].price);
    g.destroy();
  });

  it('a potion holds 10 throws and is refilled only where it was found', () => {
    const g = town(true);
    const x = clearSpot(g);
    g.inv.give({ kind: 'potion', i: 3 }, x + 25);
    for (let k = 0; k < POTION_CHARGES; k++) expect(g.inv.usePotion(3)).toBe(true);
    expect(g.inv.usePotion(3)).toBe(false);
    steps(g, 12);
    expect(g.inv.charges[3]).toBe(0);
    g.teleportPlayer(x + 25, g.terrain.groundAt(x + 25) + 1.2);
    steps(g, 12);
    expect(g.inv.charges[3]).toBe(POTION_CHARGES);
    g.destroy();
  });

  it('spores need mushroom power; eating a mushroom gives some back', () => {
    const g = town(true);
    const x = clearSpot(g);
    const sp = POTIONS.findIndex((p) => p.fungal);
    g.inv.give({ kind: 'potion', i: sp });
    expect(g.inv.power).toBe(POWER_MAX);
    for (let k = 0; k < Math.floor(POWER_MAX / SPORE_COST); k++) expect(g.inv.usePotion(sp)).toBe(true);
    expect(g.inv.usePotion(sp)).toBe(false);
    g.createObj('mushroom', rectPoly(0.4, 0.4), x, g.terrain.groundAt(x) + 0.21, 0, 'mushroom', { structure: true });
    steps(g, 12);
    expect(g.inv.power).toBeGreaterThanOrEqual(POWER_EAT);
    g.destroy();
  });
});

describe('traps', () => {
  it('TNT, C4 (DETONATE) and a bear trap that catches a villager', () => {
    const g = town();
    const x = clearSpot(g);
    g.setTool('trap');
    g.inv.trapKind = 'tnt';
    expect(g.traps.place(x + 3, 0)).toBe(true);
    steps(g, 20);
    expect(g.objs.some((o) => o.alive && o.mat.id === 'tnt')).toBe(true);
    g.inv.trapKind = 'c4';
    g.traps.place(x - 4, 0);
    steps(g, 20);
    expect(g.doorLabel()).toBe('DETONATE');
    const ex = g.stats.explosions;
    g.useDoor();
    steps(g, 30);
    expect(g.stats.explosions).toBeGreaterThan(ex);
    g.inv.trapKind = 'bear';
    g.traps.place(x + 6, 0);
    const v = g.creatures.spawn('villager', x + 6, 0)!;
    v.enteringFrom = 0;
    steps(g, 20);
    expect(g.traps.caught).toBe(1);
    g.destroy();
  });
});

describe('the workers', () => {
  it('firefighters come and hose down a fire near the wizard', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const x = clearSpot(g);
    const crate = block(g, 'wood', x + 4);
    let sprayed = false;
    for (let i = 0; i < 60 * 40 && !sprayed; i++) {
      if (crate.alive) crate.fx.v[FIRE] = 1;
      g.step();
      sprayed = g.workers.sprays > 0;
    }
    expect(g.creatures.list.some((c) => c.type === 'firefighter')).toBe(true);
    expect(sprayed).toBe(true);
    g.destroy();
  });

  it('pest control comes when the mushrooms get out of hand', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const x = clearSpot(g);
    const crates: Obj[] = [];
    for (let k = 0; k < 9; k++) crates.push(block(g, 'wood', x - 8 + k * 1.2, 0.6, 0.6));
    let done = false;
    // (pest control walk all the way from the suburbs: entities/travel.ts)
    for (let i = 0; i < 60 * 240 && !done; i++) {
      if (i < 60 * 5) for (const c of crates) if (c.alive) c.fx.v[FUNGUS] = Math.max(c.fx.v[FUNGUS]!, 0.8);
      g.step();
      done = g.workers.sprays > 0 && g.creatures.list.some((c) => c.type === 'exterminator');
    }
    expect(done).toBe(true);
    g.destroy();
  });

  it('the undertaker slowly takes a body away', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const x = clearSpot(g);
    const v = g.creatures.spawn('villager', x + 4, 0)!;
    v.enteringFrom = 0;
    g.creatures.forceKill(v, 'impact');
    let gone = false;
    for (let i = 0; i < 60 * 90 && !gone; i++) {
      g.step();
      gone = g.workers.buried > 0;
    }
    expect(gone).toBe(true);
    expect(BURY_T).toBeGreaterThan(2);
    g.destroy();
  });

  it('the builder repairs a burnt building (his own yard first), and its people come back', () => {
    const g = town();
    const bakery = g.backdrop.doors.find((b) => b.bid === 'bakery')!;
    g.rooms.build(bakery.room);
    for (const c of g.creatures.list.slice()) if (c.stationed) g.creatures.remove(c);
    g.creatures.list = g.creatures.list.filter((c) => c.alive);
    bakery.burnt = 0.3;
    for (let i = 0; i < 60 * 240 && bakery.burnt > 0; i++) g.step();
    expect(bakery.burnt).toBe(0);
    steps(g, 20);
    expect(g.workers.repairs).toBeGreaterThan(0);
    // (the people of a building are there while the wizard is in it)
    g.teleportPlayer(roomX0(bakery.room) + 3, g.rooms.floorY(bakery.room) + 1);
    steps(g, 20);
    expect(g.creatures.list.some((c) => c.alive && c.stationed)).toBe(true);
    g.destroy();
  });
});

describe('furniture looks like furniture', () => {
  it('rooms are furnished with chairs, tables, vials...', () => {
    const g = town();
    const looks = new Set<string>();
    for (const d of g.backdrop.doors) {
      for (let k = 0; k < d.floors; k++) g.rooms.build(d.room + k);
      for (const o of g.objs) if (o.look) looks.add(o.look);
      // (rooms the wizard is not in are stored)
      g.rooms.residents();
    }
    for (const l of ['chair', 'table', 'vial', 'bed', 'wardrobe', 'bookcase', 'safe', 'locker']) expect(looks.has(l), l).toBe(true);
    g.destroy();
  });
});

describe('the workers need their building', () => {
  it('no firefighter, exterminator or undertaker once their building is destroyed; the builder rebuilds his own yard first', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const x = clearSpot(g);
    for (const id of ['firestation', 'pestcontrol', 'funeral', 'builders']) {
      const b = g.backdrop.items.find((i) => i.bid === id)!;
      expect(b, id).toBeDefined();
      b.burnt = 1;
    }
    // a fire, a lot of mushrooms, a body: work for everybody
    const crate = block(g, 'wood', x + 4);
    const crates: Obj[] = [];
    for (let k = 0; k < 9; k++) crates.push(block(g, 'wood', x - 8 + k * 1.2, 0.6, 0.6));
    const v = g.creatures.spawn('villager', x + 7, 0)!;
    v.enteringFrom = 0;
    g.creatures.forceKill(v, 'impact');
    // one already out when it happens goes home too
    const ff = g.creatures.spawn('firefighter', x + 1, 0)!;
    ff.enteringFrom = 0;
    const fx0 = ff.x;
    for (let i = 0; i < 60 * 30; i++) {
      if (crate.alive) crate.fx.v[FIRE] = 1;
      for (const c of crates) if (c.alive) c.fx.v[FUNGUS] = Math.max(c.fx.v[FUNGUS]!, 0.8);
      g.step();
    }
    expect(g.workers.sprays).toBe(0);
    expect(g.workers.buried).toBe(0);
    expect(g.creatures.list.filter((c) => c.type === 'exterminator' || c.type === 'undertaker').length).toBe(0);
    expect(!ff.alive || Math.abs(ff.x - fx0) > 3).toBe(true);
    // the builder works on his own yard first
    expect(g.workers.target?.bid).toBe('builders');
    g.destroy();
  });
});

describe('the big vehicles drive over rough ground', () => {
  for (const kind of ['truck', 'dozer'] as const) {
    for (const dir of [1, -1]) {
      it(kind + ' drives ' + (dir > 0 ? 'right' : 'left') + ' from where it is parked without getting stuck', () => {
        const g = new Game({ seed: 77, creatures: false });
        const home = g.backdrop.items.find((i) => i.bid === (kind === 'truck' ? 'firestation' : 'builders'))!;
        g.sections.loadAt(home.x);
        g.teleportPlayer(home.x, g.terrain.groundAt(home.x) + 2);
        steps(g, 20);
        const v = g.objs.find((o) => o.alive && o.tag === kind)!;
        expect(v).toBeDefined();
        g.vehicle.enter(v);
        g.input.moveX = dir;
        const x0 = v.x;
        for (let i = 0; i < 60 * 25 && v.alive; i++) {
          g.step();
          if (i % 300 === 0) g.sections.update(v.x, false);
        }
        expect(v.alive, kind + ' wrecked').toBe(true);
        // (unless the end of the street comes first)
        const room = Math.min(dir < 0 ? x0 - v.radius - 1.5 : 15, kind === 'dozer' ? 10 : 15);
        expect((v.x - x0) * dir, kind + ' progress from ' + x0.toFixed(1)).toBeGreaterThan(Math.min(15, room));
        expect(Math.abs(v.angle)).toBeLessThan(1);
        g.destroy();
      });
    }
  }
});

describe('dead workers are replaced', () => {
  it('a firefighter killed at a fire: another one comes (his station still stands)', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const x = clearSpot(g);
    const crate = block(g, 'wood', x + 4);
    let first: ReturnType<typeof g.creatures.spawn> = null;
    for (let i = 0; i < 60 * 30 && !first; i++) {
      if (crate.alive) crate.fx.v[FIRE] = 1;
      g.step();
      first = g.creatures.list.find((c) => c.alive && !c.dead && c.type === 'firefighter') ?? null;
    }
    expect(first).not.toBe(null);
    g.creatures.forceKill(first!, 'impact');
    let again = false;
    for (let i = 0; i < 60 * 30 && !again; i++) {
      if (crate.alive) crate.fx.v[FIRE] = 1;
      g.step();
      again = g.creatures.list.some((c) => c.alive && !c.dead && c.type === 'firefighter' && c !== first);
    }
    expect(again).toBe(true);
    g.destroy();
  });
});
