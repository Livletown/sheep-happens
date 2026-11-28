import { ARENA_W } from '../../src/core/config';
import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { CREATURE_TYPES, CIVILIAN_TYPES } from '../../src/data/creatures';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC } from '../../src/data/effects';
import { CREATURE_CAP } from '../../src/core/config';
import type { Creature, CreatureType, DeathKind } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

function world(): Game {
  const g = new Game({ seed: 77, creatures: false, structures: false });
  g.creatures.spawnT = 1e9; // no reinforcements in these tests
  return g;
}
const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
// flat area right of the player
const X = 10;

describe('creature ragdolls', () => {
  it.each(CIVILIAN_TYPES)('%s: 3-6 bodies with joints, stands upright and walks', (type) => {
    const g = world();
    const c = g.creatures.spawn(type, X, 0)!;
    expect(c.parts.length).toBeGreaterThanOrEqual(3);
    expect(c.parts.length).toBeLessThanOrEqual(6);
    expect(c.parts.filter((p) => p.joint).length).toBe(c.parts.length - 1);
    steps(g, 60);
    const x0 = c.x;
    c.dir = 1;
    c.wanderT = 100;
    steps(g, 120);
    expect(Math.abs(c.torso.angle)).toBeLessThan(0.4);
    expect(c.x - x0).toBeGreaterThan(0.8);
    // stands at its standing height above the ground
    const h = c.y - g.terrain.groundAt(c.x);
    expect(h).toBeGreaterThan(c.standH * 0.75);
    expect(h).toBeLessThan(c.standH * 1.3);
    expect(g.checkFinite()).toBeNull();
    g.destroy();
  });

  it('turns around by mirroring the ragdoll (head leads the walk)', () => {
    const g = world();
    const c = g.creatures.spawn('sheep', X, 0)!;
    steps(g, 30);
    const f0 = c.facing;
    c.dir = -f0;
    c.wanderT = 100;
    steps(g, 90);
    expect(c.facing).toBe(-f0);
    expect(Math.sign(c.head.x - c.torso.x)).toBe(c.facing);
    expect(Math.abs(c.torso.angle)).toBeLessThan(0.5);
    g.destroy();
  });

  it('goes limp after a strong hit and gets back up within a few seconds', () => {
    const g = world();
    const c = g.creatures.spawn('villager', X, 0)!;
    steps(g, 30);
    c.torso.body.applyImpulse({ x: c.mass * 7, y: c.mass * 6 }, true);
    g.creatures.limp(c, 1.5);
    steps(g, 20);
    expect(c.state).toBe('limp');
    steps(g, 300);
    expect(['wander', 'flee']).toContain(c.state);
    expect(Math.abs(c.torso.angle)).toBeLessThan(0.6);
    g.destroy();
  });

  it('flees from an explosion', () => {
    const g = world();
    const c = g.creatures.spawn('chicken', X + 6, 0)!;
    steps(g, 30);
    g.explode(X, g.terrain.groundAt(X) + 0.5, 1, 4.2);
    steps(g, 6);
    expect(c.state === 'flee' || c.state === 'limp').toBe(true);
    steps(g, 60);
    expect(c.x).toBeGreaterThan(X + 6);
    g.destroy();
  });

  it('respects the population cap of 15 and walks in from the edges', () => {
    const g = new Game({ seed: 78, structures: false });
    for (let i = 0; i < 30; i++) g.creatures.spawn('sheep', 20 + i, 0);
    expect(g.creatures.list.length).toBe(CREATURE_CAP);
    g.destroy();
    const h = new Game({ seed: 79, structures: false, creatures: false });
    h.creatures.civiliansEnabled = true;
    h.creatures.spawnT = 0;
    steps(h, 12);
    expect(h.creatures.list.length).toBe(1);
    const c = h.creatures.list[0]!;
    // the locals walk in from just off screen (the street is 800 m long)
    const d0 = Math.abs(c.x - h.player.x);
    expect(d0).toBeGreaterThan(18);
    expect(d0).toBeLessThan(30);
    expect(c.enteringFrom).not.toBe(0);
    steps(h, 400);
    expect(Math.abs(c.x - h.player.x)).toBeLessThan(d0);
    h.destroy();
  });

  it('sheep flock together', () => {
    const g = world();
    // flat area near the player spawn (raised ledges elsewhere can block sheep)
    // the wizard stands out of the way (sheep bump into him)
    g.player.body.setTranslation({ x: 40, y: g.terrain.groundAt(40) + 1.2 }, true);
    const sheep = [g.creatures.spawn('sheep', 3.5, 0)!, g.creatures.spawn('sheep', 8, 0)!, g.creatures.spawn('sheep', 12.5, 0)!];
    const spread0 = Math.max(...sheep.map((s) => s.x)) - Math.min(...sheep.map((s) => s.x));
    steps(g, 60 * 25);
    const spread1 = Math.max(...sheep.map((s) => s.x)) - Math.min(...sheep.map((s) => s.x));
    expect(spread1).toBeLessThan(spread0);
    g.destroy();
  });
});

function expectDeath(g: Game, c: Creature, kind: DeathKind): void {
  const objs0 = g.objs.length;
  if (kind === 'frozen') {
    // turned into an ice statue that later shatters into ice cubes
    expect(c.alive).toBe(false);
    const statue = g.objs.find((o) => o.tag === 'statue');
    expect(statue).toBeTruthy();
    expect(statue!.statue!.type).toBe(c.type);
    g.breakObj(statue!, statue!.x, statue!.y, 3);
    expect(g.objs.filter((o) => o.tag === 'cube').length).toBeGreaterThanOrEqual(3);
    return;
  }
  if (kind === 'fungus') {
    // the default strain (mérule) leaves a crusted brown statue of the creature, made of rotten wood
    expect(c.alive).toBe(false);
    const st = g.objs.find((o) => o.tag === 'statue');
    expect(st?.statue?.kind).toBe('crust');
    expect(st?.mat.id).toBe('rotwood');
    void objs0;
    return;
  }
  if (kind === 'acid') {
    expect(c.state).toBe('acidPop');
    steps(g, 80);
    expect(c.alive).toBe(false);
    return;
  }
  if (kind === 'fire') {
    expect(c.state).toBe('burnRun');
    steps(g, 160);
    expect(c.dead).toBe(true);
    expect(c.fx.charred).toBe(true);
  }
  if (kind === 'elec') expect(c.skeletonT).toBeGreaterThan(0);
  expect(c.dead).toBe(true);
  expect(c.state).toBe('dead');
  steps(g, 200);
  expect(c.alive).toBe(false); // popped into a puff and despawned
}

describe('deaths (each type x each effect-specific death)', () => {
  const kinds: DeathKind[] = ['impact', 'elec', 'frozen', 'acid', 'fungus', 'fire'];
  for (const type of CREATURE_TYPES) {
    for (const kind of kinds) {
      it(`${type} - ${kind}`, () => {
        const g = world();
        const c = g.creatures.spawn(type as CreatureType, X, 0)!;
        steps(g, 30);
        const d0 = g.stats.deaths;
        g.creatures.forceKill(c, kind);
        steps(g, 1);
        expectDeath(g, c, kind);
        expect(g.stats.deaths).toBe(d0 + 1);
        expect(g.checkFinite()).toBeNull();
        expect(g.dynamicCount).toBe(g.rapierDynamicBodies());
        g.destroy();
      });
    }
  }
});

describe('deaths through real effects (potion zones)', () => {
  it('lightning zone electrocutes a chicken', () => {
    const g = world();
    const c = g.creatures.spawn('chicken', X, 0)!;
    steps(g, 30);
    g.spawnZone(ELEC, c.x, c.y);
    let skeleton = false;
    for (let i = 0; i < 240 && !c.dead; i++) {
      g.step();
      skeleton ||= c.skeletonT > 0;
    }
    expect(c.dead).toBe(true);
    expect(c.deathKind).toBe('elec');
    expect(skeleton).toBe(true);
    g.destroy();
  });

  it('fire zone: the sheep panics, runs around burning, then dies blackened', () => {
    const g = world();
    const c = g.creatures.spawn('sheep', X, 0)!;
    steps(g, 30);
    g.spawnZone(FIRE, c.x, c.y);
    let burnRun = false;
    for (let i = 0; i < 60 * 20 && c.alive; i++) {
      // (it may run out of the cloud: keep it alight for a few seconds whatever it does)
      if (i < 60 * 6 && !c.dead) c.fx.v[FIRE] = Math.max(c.fx.v[FIRE]!, 0.9);
      g.step();
      burnRun ||= c.state === 'burnRun';
    }
    expect(burnRun).toBe(true);
    expect(c.deathKind).toBe('fire');
    g.destroy();
  });

  it('acid zone dissolves a chicken (shrink and pop)', () => {
    const g = world();
    const c = g.creatures.spawn('chicken', X, 0)!;
    steps(g, 30);
    g.spawnZone(ACID, c.x, c.y);
    for (let i = 0; i < 60 * 15 && c.alive; i++) g.step();
    expect(c.deathKind).toBe('acid');
    g.destroy();
  });

  it('mérule zone: crusts over, slows down, then a crusted rotten-wood statue', () => {
    const g = world();
    const c = g.creatures.spawn('villager', X, 0)!;
    steps(g, 30);
    g.spawnZone(FUNGUS, c.x, c.y);
    let wobbly = false;
    for (let i = 0; i < 60 * 20 && c.alive; i++) {
      g.step();
      wobbly ||= c.fx.v[FUNGUS]! > 0.5 && !c.dead;
    }
    expect(wobbly).toBe(true);
    expect(c.deathKind).toBe('fungus');
    expect(g.objs.some((o) => o.tag === 'statue' && o.statue?.kind === 'crust')).toBe(true);
    g.destroy();
  });

  it('frost freezes a cow solid (cannot move); a hammer blow shatters it into an ice statue death', () => {
    const g = world();
    g.player.god = true; // he stands in the frost cloud too (tested in wizard tests)
    const c = g.creatures.spawn('cow', g.player.x + 1.6, 0)!;
    steps(g, 30);
    g.spawnZone(FROZEN, c.x, c.y);
    steps(g, 30);
    expect(c.fx.v[FROZEN]).toBeGreaterThan(0.5);
    const x0 = c.x;
    c.dir = 1;
    steps(g, 60);
    expect(Math.abs(c.x - x0)).toBeLessThan(0.3);
    for (let k = 0; k < 4 && !c.dead; k++) {
      g.hammer(c.x + 2, c.y);
      steps(g, 30);
    }
    expect(c.dead).toBe(true);
    expect(c.deathKind).toBe('frozen');
    expect(g.objs.some((o) => o.tag === 'statue' || o.tag === 'cube')).toBe(true);
    g.destroy();
  });
});
