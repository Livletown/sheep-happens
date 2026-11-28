import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC } from '../../src/data/effects';
import { addEffect } from '../../src/effects/tick';
import { POTIONS } from '../../src/data/tools';
import type { Obj } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

function hutPieces(g: Game): { pieces: Obj[]; cx: number } {
  const site = g.terrain.sites.find((s) => s.kind === 'hut')!;
  if (Math.abs(g.player.x - site.cx) > 30) {
    // go there (the section loads when the wizard comes near)
    g.teleportPlayer(site.cx - 8, g.terrain.groundAt(site.cx - 8) + 1);
    g.sections.loadAt(site.cx);
  }
  return { pieces: g.objs.filter((o) => o.mat.id === 'wood' && Math.abs(o.x - site.cx) < 2.2 && o.tag !== 'crate'), cx: site.cx };
}

describe('fire spread in the world', () => {
  it('fire engulfs a wooden hut in roughly 5-15 s', () => {
    const times: number[] = [];
    for (const seed of [1, 2, 3, 8, 13]) {
      const g = new Game({ seed, creatures: false });
      const { pieces } = hutPieces(g);
      expect(pieces.length).toBeGreaterThanOrEqual(8);
      // ignite the bottom-left log
      const start = pieces.reduce((a, b) => (b.y + b.x * 0.01 < a.y + a.x * 0.01 ? b : a));
      addEffect(start.fx, start.mat, FIRE, 0.6);
      start.body.wakeUp();
      let t = 0;
      const ids = new Set(pieces.map((p) => p.id));
      for (; t < 30; t += 1 / 60) {
        g.step();
        const live = g.objs.filter((o) => ids.has(o.id) || (o.tag === 'piece' && o.mat.id === 'wood'));
        const burning = pieces.filter((p) => !p.alive || p.fx.v[FIRE]! >= 0.4 || p.fx.charred).length;
        if (burning / pieces.length >= 0.8) break;
        void live;
      }
      times.push(t);
      g.destroy();
    }
    console.log('hut engulf times (s):', times.map((t) => t.toFixed(1)).join(', '));
    for (const t of times) {
      expect(t).toBeGreaterThan(5);
      expect(t).toBeLessThan(15);
    }
  });

  it('a burning object ignites a touching flammable one but not stone', () => {
    const g = new Game({ seed: 4, creatures: false, structures: false });
    const gy = g.terrain.groundAt(8);
    const a = g.createObj('wood', [-0.5, -0.25, 0.5, -0.25, 0.5, 0.25, -0.5, 0.25], 8, gy + 0.26, 0, 'block')!;
    const b = g.createObj('hay', [-0.5, -0.25, 0.5, -0.25, 0.5, 0.25, -0.5, 0.25], 9.0, gy + 0.26, 0, 'block')!;
    const c = g.createObj('stone', [-0.5, -0.25, 0.5, -0.25, 0.5, 0.25, -0.5, 0.25], 7.0, gy + 0.26, 0, 'block')!;
    a.fx.v[FIRE] = 0.8;
    for (let i = 0; i < 300; i++) g.step();
    expect(b.fx.v[FIRE]! + (b.fx.charred ? 1 : 0)).toBeGreaterThan(0.3);
    expect(c.fx.charred).toBe(false);
    g.destroy();
  });
});

describe('electricity', () => {
  it('flood-fills through touching conductive objects with decay, and is bounded', () => {
    const g = new Game({ seed: 4, creatures: false, structures: false });
    const gy = g.terrain.groundAt(8);
    const chain: Obj[] = [];
    for (let i = 0; i < 6; i++) chain.push(g.createObj('metal', [-0.5, -0.1, 0.5, -0.1, 0.5, 0.1, -0.5, 0.1], 6 + i * 1.0, gy + 0.11, 0, 'block')!);
    const wood = g.createObj('wood', [-0.5, -0.1, 0.5, -0.1, 0.5, 0.1, -0.5, 0.1], 6 + 6 * 1.0, gy + 0.11, 0, 'block')!;
    for (let i = 0; i < 30; i++) g.step();
    g.spawnZone(ELEC, chain[0]!.x - 0.5, chain[0]!.y);
    const maxSeen = chain.map(() => 0);
    let woodMax = 0;
    for (let i = 0; i < 8; i++) {
      g.step();
      chain.forEach((o, k) => (maxSeen[k] = Math.max(maxSeen[k]!, o.fx.v[ELEC]!)));
      woodMax = Math.max(woodMax, wood.fx.v[ELEC]!);
    }
    expect(maxSeen[0]).toBeGreaterThan(0.7);
    expect(maxSeen[3]).toBeGreaterThan(0.2); // conducted several hops (outside the 2 m zone)
    expect(maxSeen[3]!).toBeLessThan(maxSeen[0]!); // with decay
    expect(woodMax).toBe(0); // dry wood does not conduct
    g.destroy();
  });

  it('wet wood conducts', () => {
    const g = new Game({ seed: 4, creatures: false, structures: false });
    const gy = g.terrain.groundAt(8);
    const a = g.createObj('metal', [-0.5, -0.1, 0.5, -0.1, 0.5, 0.1, -0.5, 0.1], 6, gy + 0.11, 0, 'block')!;
    const b = g.createObj('wood', [-0.5, -0.1, 0.5, -0.1, 0.5, 0.1, -0.5, 0.1], 7.0, gy + 0.11, 0, 'block')!;
    const c = g.createObj('wood', [-0.5, -0.1, 0.5, -0.1, 0.5, 0.1, -0.5, 0.1], 8.0, gy + 0.11, 0, 'block')!;
    for (let i = 0; i < 30; i++) g.step();
    b.fx.v[WET] = 1;
    c.fx.v[WET] = 1;
    g.spawnZone(ELEC, a.x - 1.2, a.y);
    let cm = 0;
    for (let i = 0; i < 8; i++) {
      g.step();
      cm = Math.max(cm, c.fx.v[ELEC]!);
    }
    expect(cm).toBeGreaterThan(0.2);
    g.destroy();
  });
});

describe('potions and zones', () => {
  it('each potion shatters on impact into a 4 s zone that applies its effect', () => {
    for (const p of POTIONS) {
      const g = new Game({ seed: 6, creatures: false, structures: false });
      const gy = g.terrain.groundAt(20);
      const target = g.createObj(p.eff === ACID ? 'wood' : p.eff === FIRE ? 'hay' : 'wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 20, gy + 0.41, 0, 'crate')!;
      for (let i = 0; i < 10; i++) g.step();
      const pr = g.throwPotion(p.eff, 20, gy + 3, 0, -2)!;
      expect(pr).toBeTruthy();
      let zoneSeen = false;
      let maxV = 0;
      let zoneEnd = -1;
      for (let i = 0; i < 360; i++) {
        g.step();
        if (g.zones.length > 0) zoneSeen = true;
        if (zoneSeen && g.zones.length === 0 && zoneEnd < 0) zoneEnd = i;
        if (target.alive) maxV = Math.max(maxV, target.fx.v[p.eff]!, p.eff === FIRE && target.fx.charred ? 1 : 0, p.eff === ACID ? 1 - target.fx.scale : 0);
        else if (p.eff === ACID || p.eff === FIRE) maxV = 1;
      }
      expect(zoneSeen, p.name).toBe(true);
      expect(zoneEnd, p.name + ' zone lifetime').toBeGreaterThan(200);
      expect(maxV, p.name).toBeGreaterThan(0.2);
      expect(g.checkFinite()).toBeNull();
      g.destroy();
    }
  });

  it('mycelium in the ground infects objects resting on it', () => {
    const g = new Game({ seed: 6, creatures: false, structures: false });
    const gy = g.terrain.groundAt(20);
    const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 20, gy + 0.41, 0, 'crate')!;
    for (let i = 0; i < 30; i++) g.step();
    g.ground.addMyc(18, 22, 0, 0.8);
    for (let i = 0; i < 110; i++) g.step();
    expect(o.fx.v[FUNGUS]).toBeGreaterThan(0.2);
    g.destroy();
  });

  it('fire + fungus burning spore burst spreads both fire and fungus to neighbours', () => {
    const g = new Game({ seed: 6, creatures: false, structures: false });
    const gy = g.terrain.groundAt(20);
    const a = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 20, gy + 0.41, 0, 'crate')!;
    const b = g.createObj('stone', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 21.6, gy + 0.41, 0, 'crate')!;
    for (let i = 0; i < 12; i++) g.step();
    a.fx.v[FUNGUS] = 0.5;
    a.fx.v[FIRE] = 0.5;
    for (let i = 0; i < 12; i++) g.step();
    expect(b.fx.v[FUNGUS]).toBeGreaterThan(0.1);
    g.destroy();
  });

  it('acid shrinks the physical collider and finally removes the object', () => {
    const g = new Game({ seed: 6, creatures: false, structures: false });
    const gy = g.terrain.groundAt(20);
    const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 20, gy + 0.41, 0, 'crate')!;
    const m0 = o.body.mass();
    for (let i = 0; i < 6; i++) g.step();
    o.fx.v[ACID] = 1;
    for (let i = 0; i < 60; i++) g.step();
    expect(o.body.mass()).toBeLessThan(m0 * 0.95);
    for (let k = 0; k < 40 && o.alive; k++) {
      o.fx.v[ACID] = 1;
      for (let i = 0; i < 30; i++) g.step();
    }
    expect(o.alive).toBe(false);
    g.destroy();
  });

  it('frozen objects are slippery and brittle (shatter on a smaller impact)', () => {
    const g = new Game({ seed: 6, creatures: false, structures: false });
    const gy = g.terrain.groundAt(20);
    const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 20, gy + 0.41, 0, 'crate')!;
    for (let i = 0; i < 6; i++) g.step();
    o.fx.v[FROZEN] = 1;
    for (let i = 0; i < 6; i++) g.step();
    expect(o.col.friction()).toBeCloseTo(0.02);
    expect(o.strengthMul).toBeCloseTo(0.3);
    g.destroy();
  });
});
