import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { FLING_MAX } from '../../src/core/config';

beforeAll(async () => {
  await initPhysics();
});

function flatGame(): Game {
  const g = new Game({ seed: 21, creatures: false, structures: false });
  for (let i = 0; i < 30; i++) g.step();
  return g;
}

function box(g: Game, mat: 'wood' | 'metal' | 'glass', x: number, s = 0.6) {
  const gy = g.terrain.groundAt(x);
  const h = s / 2;
  return g.createObj(mat, [-h, -h, h, -h, h, h, -h, h], x, gy + h + 0.01, 0, 'crate')!;
}

describe('sledgehammer', () => {
  it('smashes wood and glass in front of the player, pushes metal, ignores things behind', () => {
    const g = flatGame();
    const px = g.player.x;
    const wood = box(g, 'wood', px + 1.3);
    const behind = box(g, 'wood', px - 3);
    for (let i = 0; i < 10; i++) g.step();
    expect(g.hammer(px + 3, g.player.y)).toBe(true);
    for (let i = 0; i < 20; i++) g.step();
    expect(wood.alive).toBe(false); // broke
    expect(behind.alive).toBe(true);
    expect(g.stats.breaks).toBeGreaterThan(0);

    const metal = box(g, 'metal', g.player.x + 1.3);
    for (let i = 0; i < 40; i++) g.step();
    const x0 = metal.x;
    g.hammer(g.player.x + 3, g.player.y);
    for (let i = 0; i < 30; i++) g.step();
    expect(metal.alive).toBe(true);
    expect(metal.x).toBeGreaterThan(x0 + 0.3);
    g.destroy();
  });

  it('has a cooldown and swing feedback (hit-stop + shake) when it connects', () => {
    const g = flatGame();
    box(g, 'glass', g.player.x + 1.2, 0.5);
    for (let i = 0; i < 10; i++) g.step();
    expect(g.hammer(g.player.x + 3, g.player.y)).toBe(true);
    expect(g.hammer(g.player.x + 3, g.player.y)).toBe(false); // cooldown
    let maxStop = 0, maxShake = 0;
    for (let i = 0; i < 10; i++) {
      g.step();
      maxStop = Math.max(maxStop, g.hitStop);
      maxShake = Math.max(maxShake, g.shake.trauma);
    }
    expect(maxStop).toBeGreaterThan(0.03);
    expect(maxShake).toBeGreaterThan(0.25);
    for (let i = 0; i < 30; i++) g.step();
    expect(g.hammer(g.player.x + 3, g.player.y)).toBe(true);
    g.destroy();
  });

  it('hammering a sheep hurts it, knocks it limp and makes it fear the player', () => {
    const g = flatGame();
    const s = g.creatures.spawn('sheep', g.player.x + 1.4, 0)!;
    for (let i = 0; i < 30; i++) g.step();
    const hp0 = s.hp;
    const x0 = s.x;
    g.hammer(s.x + 1, s.y);
    for (let i = 0; i < 12; i++) g.step();
    expect(s.hp).toBeLessThan(hp0 - 30);
    expect(s.state === 'limp' || s.dead).toBe(true);
    expect(s.x).toBeGreaterThan(x0 + 0.3);
    expect(s.fearPlayerT).toBeGreaterThan(0);
    // gets back up afterwards
    for (let i = 0; i < 200; i++) g.step();
    if (!s.dead) expect(['wander', 'flee']).toContain(s.state);
    g.destroy();
  });
});

describe('telekinesis', () => {
  it('grabs, drags and flings objects; fling speed is clamped', () => {
    const g = flatGame();
    const o = box(g, 'wood', g.player.x + 3);
    for (let i = 0; i < 10; i++) g.step();
    expect(g.grabStart(o.x + 0.1, o.y)).toBe(true);
    expect(g.grab?.ent).toBe(o);
    g.grabMove(o.x, o.y + 3);
    for (let i = 0; i < 60; i++) g.step();
    expect(o.y).toBeGreaterThan(g.terrain.groundAt(o.x) + 2.4);
    g.grabEnd(200, 50);
    const v = o.body.linvel();
    expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(FLING_MAX + 1e-3);
    expect(v.x).toBeGreaterThan(20);
    expect(g.grab).toBeNull();
    g.destroy();
  });

  it('grabbing empty air does nothing', () => {
    const g = flatGame();
    expect(g.grabStart(g.player.x + 8, g.player.y + 6)).toBe(false);
    expect(g.grab).toBeNull();
    g.destroy();
  });

  it('grabs a cow (goes limp while held) and flings it', () => {
    const g = flatGame();
    const cow = g.creatures.spawn('cow', g.player.x + 4, 0)!;
    for (let i = 0; i < 30; i++) g.step();
    expect(g.grabStart(cow.x, cow.y)).toBe(true);
    expect(cow.state).toBe('held');
    g.grabMove(cow.x, cow.y + 3);
    for (let i = 0; i < 60; i++) g.step();
    expect(cow.y).toBeGreaterThan(g.terrain.groundAt(cow.x) + 2);
    g.grabEnd(15, 10);
    expect(cow.state).toBe('limp');
    const v = cow.torso.body.linvel();
    expect(v.x).toBeGreaterThan(10);
    for (let i = 0; i < 180; i++) g.step();
    expect(g.checkFinite()).toBeNull();
    g.destroy();
  });

  it('releases the grab if the held object breaks', () => {
    const g = flatGame();
    const o = box(g, 'glass', g.player.x + 3, 0.5);
    for (let i = 0; i < 10; i++) g.step();
    g.grabStart(o.x, o.y);
    g.breakObj(o, o.x, o.y, 3);
    g.step();
    expect(g.grab).toBeNull();
    g.grabEnd(1, 1); // harmless
    g.destroy();
  });
});
