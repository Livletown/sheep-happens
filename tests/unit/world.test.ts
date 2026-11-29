import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { STRUCTURES, type StructureKind } from '../../src/entities/structures';
import { ARENA_W, TOWN_W } from '../../src/core/config';
import { SECTIONS } from '../../src/data/sections';
import { Rng } from '../../src/core/rng';
import { area } from '../../src/fracture/geometry';

beforeAll(async () => {
  await initPhysics();
});

describe('world generation', () => {
  it('every section lays out its own structures, non-overlapping, for many seeds', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const g = new Game({ seed, creatures: false, structures: false });
      const sites = g.terrain.sites;
      for (let i = 0; i < sites.length; i++) {
        const s = sites[i]!;
        expect(s.x0).toBeGreaterThan(10);
        expect(s.x1).toBeLessThan(ARENA_W);
        if (i > 0) expect(s.x0).toBeGreaterThanOrEqual(sites[i - 1]!.x1 - 0.01);
      }
      for (const sec of SECTIONS) {
        const mine = sites.filter((s) => s.cx >= sec.x0 && s.cx < sec.x1);
        expect(mine.length, sec.id).toBeGreaterThanOrEqual(sec.sites.length);
        for (const k of sec.sites) expect(mine.some((s) => s.kind === k), sec.id + ' ' + k).toBe(true);
        expect(mine.every((s) => s.x0 >= sec.x0 && s.x1 <= sec.x1), sec.id).toBe(true);
        if (sec.ledges === 0) expect(mine.some((s) => s.raised), sec.id).toBe(false);
      }
      g.destroy();
    }
  });

  it('structure pieces of one structure do not overlap each other', () => {
    for (const kind of Object.keys(STRUCTURES) as StructureKind[]) {
      const specs: { x: number; y: number; poly: number[] }[] = [];
      STRUCTURES[kind].build(0, 0, new Rng(1), specs as never);
      for (const p of specs) expect(area(p.poly)).toBeGreaterThan(0);
      // AABB overlap test (pieces are axis-aligned at spawn) with 1 mm tolerance
      const boxes = specs.map((p) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < p.poly.length; i += 2) {
          x0 = Math.min(x0, p.poly[i]! + p.x);
          x1 = Math.max(x1, p.poly[i]! + p.x);
          y0 = Math.min(y0, p.poly[i + 1]! + p.y);
          y1 = Math.max(y1, p.poly[i + 1]! + p.y);
        }
        return { x0, x1, y0, y1 };
      });
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!, b = boxes[j]!;
          const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          // triangles (roofs) are checked loosely by AABB; allow them to touch only
          expect(ox > 0.001 && oy > 0.001, `${kind}: pieces ${i} and ${j} overlap`).toBe(false);
        }
    }
  });

  it('spawn test: structures are settled and asleep; kinetic energy ~0 after 2 s', () => {
    for (const seed of [1, 2, 3, 4, 5, 99, 1234]) {
      const g = new Game({ seed, creatures: false });
      const start = new Map(g.objs.map((o) => [o.id, { x: o.x, y: o.y }]));
      for (let i = 0; i < 120; i++) g.step();
      const ke = g.kineticEnergy();
      expect(ke, `seed ${seed} KE`).toBeLessThan(1e-3);
      expect(g.stats.breaks, `seed ${seed} breaks at spawn`).toBe(0);
      let maxMove = 0;
      // (the parked fire truck / bulldozer appear after the start)
      for (const o of g.objs) {
        const s0 = start.get(o.id);
        if (s0) maxMove = Math.max(maxMove, Math.hypot(o.x - s0.x, o.y - s0.y));
      }
      expect(maxMove, `seed ${seed} drift`).toBeLessThan(0.01);
      expect(g.objs.every((o) => !start.has(o.id) || o.body.isSleeping())).toBe(true);
      g.destroy();
    }
  });

  it('with creatures walking around, nothing collapses on its own in 10 s', () => {
    const g = new Game({ seed: 7 });
    const n0 = g.objs.length;
    for (let i = 0; i < 600; i++) g.step();
    expect(g.stats.breaks).toBeLessThanOrEqual(2);
    expect(g.objs.length).toBeGreaterThanOrEqual(n0 - 2);
    expect(g.checkFinite()).toBeNull();
    g.destroy();
  });
});

describe('bombs and fracture in the world', () => {
  it('a bomb at each structure type breaks things and stays within the body cap', () => {
    const g = new Game({ seed: 11, creatures: false });
    const seen = new Set<string>();
    for (const s of g.terrain.sites) {
      if (seen.has(s.kind) || s.kind === 'firetruck' || s.kind === 'dozerpark') continue; // one of each kind (not the parked vehicles: built to last)
      seen.add(s.kind);
      g.teleportPlayer(s.cx - 9, g.terrain.groundAt(s.cx - 9) + 1);
      g.sections.loadAt(s.cx);
      const before = g.stats.breaks + g.stats.explosions;
      const b = g.throwBomb(s.cx, s.y + 1.2, 0, 0);
      expect(b).not.toBeNull();
      for (let i = 0; i < 150; i++) g.step();
      // things break (gas cylinders and fuel drums go off instead)
      expect(g.stats.breaks + g.stats.explosions, s.kind).toBeGreaterThan(before + 1);
      expect(g.dynamicCount).toBe(g.rapierDynamicBodies());
      expect(g.dynamicCount).toBeLessThanOrEqual(350);
    }
    expect(g.checkFinite()).toBeNull();
    g.destroy();
  });

  it('fragments inherit effects', () => {
    const g = new Game({ seed: 3, creatures: false });
    const gy = g.terrain.groundAt(30);
    const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 30, gy + 0.41, 0, 'crate')!;
    o.fx.v[3] = 0.8; // wet
    g.breakObj(o, o.x, o.y, 3);
    const pieces = g.objs.filter((x) => x.tag === 'piece');
    expect(pieces.length).toBeGreaterThan(0);
    for (const p of pieces) expect(p.fx.v[3]).toBeCloseTo(0.8, 5);
    g.destroy();
  });

  it('TNT chain reaction propagates', () => {
    const g = new Game({ seed: 5, creatures: false });
    // line up 4 extra TNT barrels near the player and set one off
    const x0 = 6;
    const gy = g.terrain.groundAt(x0);
    const created = [0, 1, 2, 3].map((i) => g.createObj('tnt', [-0.3, -0.4, 0.3, -0.4, 0.3, 0.4, -0.3, 0.4], x0 + i * 1.6, gy + 0.45 + 0.05, 0, 'tnt'));
    expect(created.every(Boolean)).toBe(true);
    const ex0 = g.stats.explosions;
    g.explode(x0 - 1, gy + 0.5, 1, 4.2);
    let chainPopup = false;
    for (let i = 0; i < 120; i++) {
      g.step();
      chainPopup ||= g.popups.list.some((p) => p.active && p.text === 'CHAIN REACTION!');
    }
    expect(g.stats.explosions - ex0).toBeGreaterThanOrEqual(4);
    expect(chainPopup).toBe(true);
    g.destroy();
  });

  it('kill plane removes things that fall out of the world', () => {
    const g = new Game({ seed: 2, creatures: false });
    const o = g.createObj('wood', [-0.2, -0.2, 0.2, -0.2, 0.2, 0.2, -0.2, 0.2], 50, -20, 0, 'crate', { vy: -30 })!;
    for (let i = 0; i < 60; i++) g.step();
    expect(o.alive).toBe(false);
    expect(g.stats.fellCleaned).toBeGreaterThan(0);
    g.destroy();
  });
});
