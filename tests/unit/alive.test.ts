import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { roomAt, roomX0 } from '../../src/core/world';
import { FUNGUS } from '../../src/data/effects';
import { CORDYCEPS } from '../../src/data/fungi';
import { KEY_DX, KEY_MAX_DX } from '../../src/entities/prison';
import { DOZE_DIST } from '../../src/entities/creatures';
import { DRESS_MIN } from '../../src/data/roomkits';

beforeAll(async () => {
  await initPhysics();
});

function steps(g: Game, n: number): void {
  for (let i = 0; i < n; i++) g.step();
}
function standAt(g: Game, x: number): void {
  g.teleportPlayer(x, g.terrain.groundAt(x) + 1);
  g.sections.update(x, false);
  steps(g, 20);
}

describe('pest control', () => {
  it('the exterminator is immune to fungi (zombie spores included)', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const c = g.creatures.spawn('exterminator', 8, 0)!;
    c.enteringFrom = 0;
    for (let i = 0; i < 60 * 6; i++) {
      if (i % 6 === 0) g.fungi.infect(c.fx, g.objs[0]?.mat ?? (undefined as never), CORDYCEPS, 0.4);
      c.fx.v[FUNGUS] = Math.max(c.fx.v[FUNGUS]!, 0.9);
      g.step();
    }
    steps(g, 12);
    expect(c.alive && !c.dead).toBe(true);
    expect(c.zombie).toBe(0);
    expect(c.fx.v[FUNGUS]).toBeLessThan(0.2);
    g.destroy();
  });
});

describe('the prison key', () => {
  function jailed(): Game {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    g.prison.imprison();
    steps(g, 30);
    return g;
  }
  it('cannot be broken, sliced, burnt or dissolved', () => {
    const g = jailed();
    const k = g.prison.key!;
    g.breakObj(k, k.x, k.y, 10);
    expect(k.alive).toBe(true);
    expect(g.weapons.slice(k, k.x, k.y, 1, 0, 0)).toBe(false);
    k.fx.v[0] = 1;
    k.fx.v[2] = 1;
    steps(g, 30);
    expect(k.alive).toBe(true);
    expect(k.fx.v[2]).toBe(0);
    g.destroy();
  });
  it('knocked out of reach (under the jump button), it is put back on the table', () => {
    const g = jailed();
    const k = g.prison.key!;
    // the guard looks away (else he grabs it back anyway)
    g.prison.guard!.alive && g.creatures.remove(g.prison.guard!);
    k.body.setTranslation({ x: g.prison.x0 + KEY_MAX_DX + 3, y: g.prison.floor + 0.3 }, true);
    steps(g, 60 * 3);
    expect(Math.abs(g.prison.key!.x - (g.prison.x0 + KEY_DX))).toBeLessThan(0.7);
    g.destroy();
  });
});

describe('rooms', () => {
  it('every room is furnished in full the first time, kept while away, and furnished anew once rebuilt', () => {
    const g = new Game({ seed: 4242, explore: true });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const d = g.backdrop.doors.find((b) => b.bid === 'powerhouse')!;
    for (const door of g.backdrop.doors) {
      g.rooms.build(door.room);
      const def = g.rooms.def(door.room)!;
      let own = 0;
      for (const f of def.furniture) own += f.n ?? 1;
      const n = g.objs.filter((o) => o.alive && roomAt(o.x) === door.room).length;
      // (a room whose own furniture already fills the floor gets what still fits)
      expect(n, door.bid!).toBeGreaterThanOrEqual(Math.min(own + DRESS_MIN, 7));
      // (the wizard is in the street: the room is stored)
      g.rooms.residents();
      expect(g.objs.some((o) => o.alive && roomAt(o.x) === door.room), door.bid!).toBe(false);
    }
    // back in: everything is there again
    g.teleportPlayer(roomX0(d.room) + 3, g.rooms.floorY(d.room) + 1);
    g.rooms.residents();
    const before = g.objs.filter((o) => o.alive && roomAt(o.x) === d.room).length;
    expect(before).toBeGreaterThan(5);
    // wreck it, then it is rebuilt: furnished as new
    for (const o of g.objs.slice()) if (o.alive && roomAt(o.x) === d.room) g.removeObj(o);
    g.compactObjs();
    g.rooms.refurnish(d);
    expect(g.objs.filter((o) => o.alive && roomAt(o.x) === d.room).length).toBe(before);
    g.destroy();
  });
});

describe('the alive area', () => {
  it('a fire far from the fire station: the firefighters arrive after the walk', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    const st = g.backdrop.items.find((i) => i.bid === 'firestation')!;
    standAt(g, 600);
    expect(g.sections.alive(600)).toBe(true);
    expect(g.sections.alive(st.doorX)).toBe(false);
    const b = g.backdrop.items.find((i) => i.layer === 'far' && g.sections.alive(i.x) && !g.backdrop.stony(i))!;
    b.fire = 1;
    steps(g, 60 * 5);
    expect(g.travel.coming('firefighter')).toBeGreaterThan(0);
    const trip = g.travel.trips.find((t) => t.type === 'firefighter')!;
    expect(trip.t).toBeGreaterThan(20); // hundreds of metres on foot
    expect(g.creatures.list.some((c) => c.type === 'firefighter')).toBe(false);
    for (let i = 0; i < 60 * 240 && !g.creatures.list.some((c) => c.type === 'firefighter'); i++) {
      b.fire = 1;
      g.step();
    }
    const ff = g.creatures.list.find((c) => c.type === 'firefighter')!;
    expect(ff).toBeDefined();
    // they come in at the edge of the alive area, on the station's side
    expect(Math.abs(ff.x - g.sections.aliveX0)).toBeLessThan(8);
    g.destroy();
  });

  it('the creature cap counts only the alive area; calm locals far off screen doze and come back', () => {
    const g = new Game({ seed: 77, structures: false, doze: true });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    standAt(g, 40);
    const vx = 40 + DOZE_DIST + 8;
    const v = g.creatures.spawn('villager', vx, 0)!;
    v.enteringFrom = 0;
    steps(g, 30);
    expect(v.alive).toBe(false);
    const d = g.creatures.dozers.find((k) => Math.abs(k.x - vx) < 2)!;
    expect(d).toBeDefined();
    expect(g.creatures.civilians).toBeGreaterThan(0);
    standAt(g, vx - 10);
    steps(g, 12);
    expect(g.creatures.dozers.includes(d)).toBe(false);
    expect(g.creatures.list.some((c) => c.alive && c.type === 'villager' && Math.abs(c.x - d.x) < 3)).toBe(true);
    g.destroy();
  });
});
