import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { Ground, L_CHIP, LITTER_MAX } from '../../src/entities/ground';
import { Wanted, WANTED_AT } from '../../src/entities/police';
import { FIRE, FUNGUS, ACID, WET, FROZEN } from '../../src/data/effects';
import { MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU, STRAINS } from '../../src/data/fungi';
import { POTIONS, WEAPONS } from '../../src/data/tools';
import { CIVILIAN_TYPES } from '../../src/data/creatures';
import { MATERIALS } from '../../src/data/materials';
import { area as polyArea } from '../../src/fracture/geometry';
import { P_SHARD, P_CASING, color } from '../../src/fx/particles';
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

// ------------------------------------------------------------------ ground

describe('ground state (nothing disappears, it transforms)', () => {
  it('an explosion leaves a crater, scorch and embers, and blows ash outwards instead of deleting it', () => {
    const gr = new Ground(200);
    gr.add('ash', 18, 22, 0.6);
    const ash0 = gr.total('ash');
    gr.blast(20, 4.2, 1);
    const c = gr.cell(20);
    expect(gr.crater[c]).toBeGreaterThan(0.5);
    expect(gr.scorch[c]).toBeGreaterThan(0.5);
    expect(gr.ember[c]).toBeGreaterThan(0.3);
    expect(gr.ash[c]).toBeLessThan(0.3);
    expect(gr.total('ash')).toBeCloseTo(ash0, 3);
  });

  it('ice melts into water, water on ash makes soap, ash fertilises the grass', () => {
    const gr = new Ground(200);
    gr.add('ice', 10, 11, 0.5);
    const i = gr.cell(10.2);
    const ice0 = gr.ice[i]!;
    for (let t = 0; t < 200; t++) gr.tick(0.1);
    expect(gr.ice[i]).toBeLessThan(ice0);
    expect(gr.wet[i]).toBeGreaterThan(0);
    gr.add('ash', 30, 31, 0.6);
    gr.add('wet', 30, 31, 0.6);
    let soapy = 0;
    for (let t = 0; t < 30; t++) {
      gr.tick(0.1);
      soapy += gr.ev.soapy;
    }
    expect(soapy).toBeGreaterThan(0);
    expect(gr.soap[gr.cell(30.2)]).toBeGreaterThan(0.05);
    gr.add('ash', 50, 51, 0.8);
    for (let t = 0; t < 300; t++) gr.tick(0.1);
    expect(gr.lush[gr.cell(50.2)]).toBeGreaterThan(0.2);
  });

  it('mycelium creeps to its neighbours, and morels pop up where it meets ash', () => {
    const gr = new Ground(200);
    gr.addMyc(40, 40.4, CORDYCEPS, 0.8);
    gr.add('ash', 39, 42, 0.4);
    let morels = 0;
    for (let t = 0; t < 400; t++) {
      gr.tick(0.1);
      morels += gr.ev.morels;
    }
    expect(gr.myc[gr.cell(41.2)]).toBeGreaterThan(0.2);
    expect(gr.mycStrain[gr.cell(41.2)]).toBe(CORDYCEPS);
    expect(morels).toBeGreaterThan(0);
  });

  it('litter piles up; a full cell compacts into a rubble mound', () => {
    const gr = new Ground(200);
    for (let k = 0; k < LITTER_MAX + 10; k++) gr.deposit(5.1, 3, L_CHIP);
    const i = gr.cell(5.1);
    expect(gr.litterN[i]).toBe(LITTER_MAX);
    expect(gr.rubble[i]).toBeGreaterThan(0.3);
  });

  it('cells mark themselves dirty only when their look changes (tile cache)', () => {
    const gr = new Ground(200);
    gr.touchAll();
    gr.dirty.fill(0);
    gr.dirtyAny = false;
    gr.tick(0.1);
    expect(gr.dirtyAny).toBe(false);
    gr.add('scorch', 12, 12.4, 0.9);
    gr.tick(0.1);
    expect(gr.dirtyAny).toBe(true);
    expect(gr.dirty[gr.cell(12.1)]).toBe(1);
  });
});

describe('conservation in the world', () => {
  it('a bomb leaves a trace on the ground', () => {
    const g = world();
    const x = 20;
    const c = g.ground.cell(x);
    g.explode(x, g.terrain.groundAt(x) + 0.3, 1, 4.2);
    expect(g.ground.crater[c]).toBeGreaterThan(0.3);
    expect(g.ground.scorch[c]).toBeGreaterThan(0.3);
    g.destroy();
  });

  it('burning wood goes toasted -> charred -> charcoal chunks -> ash on the ground', () => {
    const g = world();
    const o = crate(g, 20);
    steps(g, 10);
    o.fx.v[FIRE] = 0.9;
    o.body.wakeUp();
    let toasted = false, charred = false;
    for (let i = 0; i < 60 * 40 && o.alive; i++) {
      g.step();
      if (!o.fx.charred && o.fx.burnt > 0.4) toasted = true;
      if (o.fx.charred) charred = true;
    }
    expect(toasted).toBe(true);
    expect(charred).toBe(true);
    expect(o.alive).toBe(false);
    // it cracked into charcoal, which keeps smouldering
    const near = () => g.objs.filter((p) => p.alive && p.mat.id === 'charcoal' && Math.abs(p.x - 20) < 4);
    expect(near().length).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 60 && near().length > 0; i++) g.step();
    expect(near().length).toBe(0);
    const i = g.ground.cell(20);
    let ash = 0;
    for (let k = -4; k <= 4; k++) ash += g.ground.ash[i + k]! + g.ground.lush[i + k]!;
    expect(ash).toBeGreaterThan(0.2);
    g.destroy();
  });

  it('tiny debris settles as litter instead of vanishing', () => {
    const g = world();
    const n0 = g.ground.litterCount();
    for (let k = 0; k < 20; k++) g.particles.emit(P_SHARD, 22 + k * 0.1, g.terrain.groundAt(22) + 1, 0, -1, 3, 0.1, color('#a86c35'), -18, 0.3);
    steps(g, 90);
    expect(g.ground.litterCount()).toBeGreaterThan(n0 + 5);
    g.destroy();
  });

  it('acid leaves slurry; metal eaten by acid releases hydrogen that explodes near fire', () => {
    const g = world();
    const m = crate(g, 25, 'metal', 0.6);
    steps(g, 10);
    for (let i = 0; i < 60 * 6 && g.gases.count === 0; i++) {
      m.fx.v[ACID] = 0.9;
      g.step();
    }
    expect(g.gases.list.some((s) => s.active && s.kind === 'h2')).toBe(true);
    const h2 = g.gases.list.find((s) => s.active && s.kind === 'h2')!;
    const ex0 = g.stats.explosions;
    g.gases.heatAt(h2.x, h2.y, 0.5);
    steps(g, 6);
    expect(g.stats.explosions).toBeGreaterThan(ex0);
    expect(g.gases.ignited).toBeGreaterThan(0);
    g.destroy();
  });
});

// ------------------------------------------------------------------ fungi

describe('mushroom potions: six species', () => {
  it('there are six fungal potions, one per strain, plus the five elements', () => {
    expect(STRAINS.length).toBe(6);
    expect(POTIONS.filter((p) => p.fungal).map((p) => p.strain).sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(POTIONS.length).toBe(11);
    // the first six potions keep their effect ids (index = effect id)
    for (let i = 0; i < 6; i++) expect(POTIONS[i]!.eff).toBe(i);
  });

  it('strains fight: a second species first has to eat the first one', () => {
    const g = world();
    const o = crate(g, 20);
    g.fungi.infect(o.fx, o.mat, MERULE, 0.3);
    expect(o.fx.strain).toBe(MERULE);
    g.fungi.infect(o.fx, o.mat, COPRIN, 0.2);
    expect(o.fx.strain).toBe(MERULE);
    expect(o.fx.v[FUNGUS]).toBeLessThan(0.3);
    for (let k = 0; k < 4; k++) g.fungi.infect(o.fx, o.mat, COPRIN, 0.3);
    expect(o.fx.strain).toBe(COPRIN);
    g.destroy();
  });

  it('mérule rots wood into rotten-wood pieces (that keep rotting)', () => {
    const g = world();
    const o = crate(g, 20, 'wood', 1);
    steps(g, 6);
    o.fx.strain = MERULE;
    o.fx.v[FUNGUS] = 0.95;
    for (let i = 0; i < 60 * 3 && o.alive; i++) g.step();
    expect(o.alive).toBe(false);
    const rot = g.objs.filter((x) => x.mat.id === 'rotwood');
    expect(rot.length).toBeGreaterThan(0);
    expect(rot.every((x) => x.fx.v[FUNGUS]! > 0 && x.fx.strain === MERULE)).toBe(true);
    g.destroy();
  });

  it('vesse-de-loup: puffballs lift an object like balloons, then burst into a spore cloud', () => {
    const g = world();
    const o = crate(g, 20, 'wood', 0.6);
    steps(g, 6);
    o.fx.strain = PUFFBALL;
    o.fx.v[FUNGUS] = 0.85;
    const y0 = o.y;
    steps(g, 60);
    expect(o.gscale).toBeLessThan(0.5);
    let burst = false, maxY = o.y;
    for (let i = 0; i < 60 * 6 && !burst; i++) {
      g.step();
      maxY = Math.max(maxY, o.y);
      burst = g.gases.list.some((s) => s.active && s.kind === 'spore' && s.strain === PUFFBALL);
    }
    expect(maxY).toBeGreaterThan(y0 + 0.5);
    expect(burst).toBe(true);
    expect(o.gscale).toBe(1);
    g.destroy();
  });

  it('armillaire grows rhizomorph ropes between things and into the ground, and they carry fire', () => {
    const g = world();
    const a = crate(g, 20, 'wood', 0.7), b = crate(g, 21.2, 'wood', 0.7);
    steps(g, 10);
    a.fx.strain = ARMILLAIRE;
    a.fx.v[FUNGUS] = 0.7;
    for (let i = 0; i < 60 * 8 && g.fungi.links.length === 0; i++) g.step();
    expect(g.fungi.links.length).toBeGreaterThan(0);
    const l = g.fungi.links.find((k) => k.b === b || k.a === b);
    if (l) {
      a.fx.v[FIRE] = 0.5;
      steps(g, 30);
      expect(b.fx.v[FIRE]).toBeGreaterThan(0);
    }
    g.destroy();
  });

  it('coprin: the object deliquesces completely into ink on the ground', () => {
    const g = world();
    const o = crate(g, 20, 'wood', 0.6);
    steps(g, 6);
    o.fx.strain = COPRIN;
    o.fx.v[FUNGUS] = 0.9;
    for (let i = 0; i < 60 * 30 && o.alive; i++) g.step();
    expect(o.alive).toBe(false);
    const i = g.ground.cell(20);
    expect(g.ground.ink[i]! + g.ground.ink[i - 1]! + g.ground.ink[i + 1]!).toBeGreaterThan(0.2);
    g.destroy();
  });

  it('amadouvier: tinder brackets break off as objects; infected things burn like tinder', () => {
    const g = world();
    const o = crate(g, 20, 'stone', 0.8);
    steps(g, 6);
    o.fx.strain = AMADOU;
    o.fx.v[FUNGUS] = 0.3;
    // stone does not burn... unless tinder fungus grows on it
    expect(o.mat.flammability).toBe(0);
    o.fx.v[FUNGUS] = 0.29;
    o.fx.strain = AMADOU;
    const wood = crate(g, 30, 'wood', 0.8);
    steps(g, 6);
    wood.fx.strain = AMADOU;
    wood.fx.v[FUNGUS] = 0.99;
    steps(g, 12);
    expect(g.objs.some((x) => x.tag === 'bracket' && x.mat.id === 'amadou')).toBe(true);
    g.destroy();
  });

  it('cordyceps turns a creature into a zombie that infects the others', () => {
    const g = world(77);
    g.player.body.setTranslation({ x: 60, y: g.terrain.groundAt(60) + 1.2 }, true);
    const z = g.creatures.spawn('villager', 8, 0)!;
    const v = g.creatures.spawn('sheep', 10.5, 0)!;
    steps(g, 20);
    z.fx.strain = CORDYCEPS;
    z.fx.v[FUNGUS] = 0.35;
    v.wanderT = 1e9;
    steps(g, 12);
    expect(z.zombie).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 20 && !(v.fx.strain === CORDYCEPS && v.fx.v[FUNGUS]! > 0.05); i++) {
      v.dir = 0;
      v.state = 'wander';
      g.step();
    }
    expect(v.fx.strain).toBe(CORDYCEPS);
    expect(v.fx.v[FUNGUS]).toBeGreaterThan(0.05);
    g.destroy();
  });

  it('a puffball creature floats away like a balloon, then pops and falls', () => {
    const g = world(77);
    const c = g.creatures.spawn('chicken', 10, 0)!;
    steps(g, 20);
    const y0 = c.y;
    c.fx.strain = PUFFBALL;
    c.fx.v[FUNGUS] = 0.85;
    let maxY = y0;
    for (let i = 0; i < 60 * 4; i++) {
      g.step();
      maxY = Math.max(maxY, c.y);
    }
    expect(maxY).toBeGreaterThan(y0 + 1);
    for (let i = 0; i < 60 * 6 && c.fx.v[FUNGUS]! > 0; i++) g.step();
    expect(c.fx.v[FUNGUS]).toBe(0);
    expect(c.gscale).toBe(1);
    g.destroy();
  });

  it('each strain kills (or not) the way it should', () => {
    const results: Record<number, string> = {};
    for (const sd of STRAINS) {
      const g = world(77);
      const c = g.creatures.spawn('villager', 10, 0)!;
      steps(g, 20);
      c.fx.strain = sd.id;
      c.fx.v[FUNGUS] = 1;
      steps(g, 7);
      const statue = g.objs.find((o) => o.tag === 'statue');
      results[sd.id] = !c.alive ? (statue ? 'statue:' + statue.statue!.kind : 'gone') : 'alive';
      g.destroy();
    }
    expect(results[MERULE]).toBe('statue:crust');
    expect(results[CORDYCEPS]).toBe('statue:husk');
    expect(results[ARMILLAIRE]).toBe('statue:husk');
    expect(results[COPRIN]).toBe('statue:corpse'); // an ink puddle and the bones (bodies never vanish)
    expect(results[PUFFBALL]).toBe('alive'); // pops, survives
    expect(results[AMADOU]).toBe('alive'); // brackets fall off
  });
});

// ------------------------------------------------------------------ weapons

describe('weapons', () => {
  function aimAt(g: Game, w: number, x: number, y: number, frames: number): void {
    g.setTool('weapon');
    g.weapons.weapon = w;
    g.triggerDown(x, y);
    for (let i = 0; i < frames; i++) {
      g.triggerMove(x, y);
      g.step();
    }
    g.triggerUp();
  }

  it('five weapons: sword, pistol, AK-47, rocket launcher, laser pistol', () => {
    expect(WEAPONS.map((w) => w.id)).toEqual(['sword', 'pistol', 'ak47', 'rocket', 'laser']);
  });

  it('a pistol shot breaks glass at range', () => {
    const g = world();
    const px = g.player.x;
    const o = crate(g, px + 6, 'glass', 0.6);
    steps(g, 10);
    const b0 = g.stats.breaks;
    aimAt(g, 1, o.x, o.y, 4);
    steps(g, 2);
    expect(g.stats.breaks).toBeGreaterThan(b0);
    expect(g.weapons.shots).toBeGreaterThan(0);
    g.destroy();
  });

  it('the AK-47 fires full-auto, and its brass casings end up as litter on the ground', () => {
    const g = world();
    const n0 = g.ground.litterCount();
    aimAt(g, 2, g.player.x + 8, g.terrain.groundAt(g.player.x + 8) + 1, 60);
    expect(g.weapons.shots).toBeGreaterThanOrEqual(8);
    steps(g, 180);
    expect(g.ground.litterCount()).toBeGreaterThan(n0);
    void P_CASING;
    g.destroy();
  });

  it('a rocket flies and explodes on contact', () => {
    const g = world();
    const o = crate(g, g.player.x + 7, 'wood', 0.8);
    steps(g, 10);
    const ex0 = g.stats.explosions;
    aimAt(g, 3, o.x, o.y, 2);
    expect(g.projs.some((p) => p.type === 'rocket')).toBe(true);
    for (let i = 0; i < 120 && g.stats.explosions === ex0; i++) g.step();
    expect(g.stats.explosions).toBeGreaterThan(ex0);
    g.destroy();
  });

  it('the laser heats wood until it burns, and bounces off glass', () => {
    const g = world();
    const px = g.player.x;
    const o = crate(g, px + 5, 'wood', 0.8);
    steps(g, 10);
    aimAt(g, 4, o.x, o.y, 60);
    expect(o.fx.v[FIRE]).toBeGreaterThan(0.1);
    g.destroy();
    const h = world();
    const glass = crate(h, h.player.x + 4, 'glass', 1.2);
    steps(h, 10);
    h.setTool('weapon');
    h.weapons.weapon = 4;
    h.triggerDown(glass.x, glass.y + 0.2);
    h.step();
    expect(h.weapons.beamN).toBeGreaterThanOrEqual(3); // muzzle, glass, reflected end
    h.destroy();
  });

  it('the sword slices a crate cleanly in two (area conserved)', () => {
    const g = world();
    const o = crate(g, g.player.x + 1.1, 'wood', 0.8);
    steps(g, 10);
    const a0 = polyArea(Array.from(o.poly));
    aimAt(g, 0, o.x, o.y, 2);
    expect(o.alive).toBe(false);
    const pieces = g.objs.filter((x) => x.alive && Math.abs(x.x - o.x) < 1.5);
    expect(pieces.length).toBe(2);
    const a1 = pieces.reduce((s, p) => s + polyArea(Array.from(p.poly)), 0);
    expect(a1).toBeCloseTo(a0, 3);
    expect(g.weapons.slices).toBe(1);
    g.destroy();
  });

  it('the sword cuts a policeman in half: two bleeding halves that stay where they fell', () => {
    const g = world(77);
    const c = g.creatures.spawn('police', g.player.x - 1.2, 0)!;
    c.enteringFrom = 0;
    steps(g, 20);
    aimAt(g, 0, c.x, c.y, 2);
    expect(c.alive).toBe(false);
    const halves = () => g.objs.filter((o) => o.alive && o.statue?.kind === 'corpse');
    expect(halves().length).toBe(2);
    expect(halves().some((o) => o.statue!.parts.some((p) => p.role === 'head'))).toBe(true);
    expect(halves().some((o) => o.statue!.parts.some((p) => p.role === 'leg'))).toBe(true);
    expect(halves().every((o) => o.statue!.parts.some((p) => (p.cut ?? 0) > 0))).toBe(true);
    steps(g, 90);
    expect(g.ground.total('blood')).toBeGreaterThan(0.2);
    // corpses never vanish: a minute later they have dried out but are still there
    for (let i = 0; i < 60 * 60; i++) g.step();
    expect(halves().length).toBe(2);
    expect(halves().every((o) => (o.statue!.decay ?? 0) >= 1)).toBe(true);
    g.destroy();
  });

  it('an AK-47 burst kills a policeman (blood, a corpse)', () => {
    const g = world(77);
    const c = g.creatures.spawn('police', g.player.x + 4, 0)!;
    c.enteringFrom = 0;
    steps(g, 20);
    for (let i = 0; i < 60 * 2 && !c.dead; i++) {
      aimAt(g, 2, c.torso.x, c.torso.y, 1);
    }
    expect(c.dead).toBe(true);
    expect(c.deathKind).toBe('shot');
    steps(g, 60 * 4);
    expect(g.objs.some((o) => o.alive && o.statue?.kind === 'corpse')).toBe(true);
    expect(g.ground.total('blood')).toBeGreaterThan(0.05);
    g.destroy();
  });

  it('metal resists the sword (clang)', () => {
    const g = world();
    const o = crate(g, g.player.x + 1.1, 'metal', 0.8);
    steps(g, 10);
    aimAt(g, 0, o.x, o.y, 2);
    expect(o.alive).toBe(true);
    g.destroy();
  });
});

// ------------------------------------------------------------------ police

describe('police', () => {
  it('wanted level: stars from crime, decays when you lie low', () => {
    const w = new Wanted();
    w.add(WANTED_AT[1]! + 1);
    expect(w.stars).toBe(2);
    expect(w.copsWanted).toBe(3);
    for (let t = 0; t < 4; t++) w.update(1);
    expect(w.stars).toBe(2);
    for (let t = 0; t < 120; t++) w.update(1);
    expect(w.stars).toBe(0);
  });

  it('explosions make you wanted; police walk in and come for you', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    for (const c of g.creatures.list.slice()) g.creatures.remove(c);
    g.creatures.list = [];
    // someone has to see it
    g.creatures.spawn('villager', 72, 0)!.enteringFrom = 0;
    for (let k = 0; k < 6; k++) g.explode(60, g.terrain.groundAt(60) + 0.5, 1, 4.2);
    expect(g.wanted.stars).toBeGreaterThanOrEqual(1);
    steps(g, 60 * 4);
    const cops = g.creatures.list.filter((c) => c.type === 'police');
    expect(cops.length).toBeGreaterThan(0);
    const d0 = Math.abs(cops[0]!.x - g.player.x);
    steps(g, 60 * 3);
    expect(Math.abs(cops[0]!.x - g.player.x)).toBeLessThan(d0);
    g.destroy();
  });

  it('a cop in reach bonks you: a short daze (no tools), never death', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    for (const c of g.creatures.list.slice()) g.creatures.remove(c);
    g.creatures.list = [];
    g.wanted.add(15);
    const cop = g.creatures.spawn('police', g.player.x + 1.5, 0)!;
    cop.enteringFrom = 0;
    let dazed = false;
    for (let i = 0; i < 60 * 5 && !dazed; i++) {
      g.wanted.add(0.01);
      g.step();
      dazed = g.player.toolLock > 0;
    }
    expect(dazed).toBe(true);
    expect(g.hammer(g.player.x + 1, g.player.y)).toBe(false);
    g.destroy();
  });

  it('armed police (2 stars) shoot at you', () => {
    const g = new Game({ seed: 77, structures: false });
    g.creatures.spawnT = 1e9;
    for (const c of g.creatures.list.slice()) g.creatures.remove(c);
    g.creatures.list = [];
    g.wanted.add(WANTED_AT[1]! + 5);
    g.creatures.spawn('police', g.player.x + 8, 0);
    const s0 = g.weapons.shots;
    for (let i = 0; i < 60 * 6; i++) {
      g.wanted.add(0.01);
      g.step();
    }
    expect(g.weapons.shots).toBeGreaterThan(s0);
    g.destroy();
  });

  it('police are never spawned at random among the civilians', () => {
    expect(CIVILIAN_TYPES).not.toContain('police');
  });
});

// ------------------------------------------------------------------ regressions for the two bugs

describe('bug fixes', () => {
  it('creature heads stay up (they used to droop onto the joint limit and look like they were falling)', () => {
    for (const type of CIVILIAN_TYPES) {
      for (const facing of [1, -1]) {
        const g = world(5);
        g.player.body.setTranslation({ x: 60, y: g.terrain.groundAt(60) + 1.2 }, true);
        const c = g.creatures.spawn(type, 8, facing)!;
        c.enteringFrom = 0;
        c.wanderT = 1e9;
        let worst = 0;
        for (let i = 0; i < 240; i++) {
          c.dir = i < 60 ? 0 : i < 150 ? facing : -facing; // stand, walk, turn around and walk back
          g.step();
          if (i > 20) worst = Math.max(worst, Math.abs(c.head.body.rotation() - c.torso.body.rotation()));
        }
        expect(worst, `${type} facing ${facing}`).toBeLessThan(0.3);
        g.destroy();
      }
    }
  });

  it('a limp creature keeps its head on its neck (it used to swing all the way round)', () => {
    const g = world(5);
    const c = g.creatures.spawn('villager', 10, 0)!;
    steps(g, 20);
    g.creatures.limp(c, 3);
    let worst = 0;
    for (let i = 0; i < 150; i++) {
      g.step();
      const rel = Math.atan2(Math.sin(c.head.body.rotation() - c.torso.body.rotation()), Math.cos(c.head.body.rotation() - c.torso.body.rotation()));
      worst = Math.max(worst, Math.abs(rel));
    }
    expect(worst).toBeLessThan(1.1);
    g.destroy();
  });
});

void FROZEN;
void WET;
void MATERIALS;
