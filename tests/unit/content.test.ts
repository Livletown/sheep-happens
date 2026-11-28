import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { roomX0, MAX_ROOMS } from '../../src/core/world';
import { PRISON_ROOM } from '../../src/entities/prison';
import { SECRETS, ZOOM_T, GNOME_KING_AT } from '../../src/entities/fun';
import { CHAPTERS } from '../../src/entities/story';
import { DAY_LEN } from '../../src/game';
import { FIRE, WET } from '../../src/data/effects';
import { WANTED_AT } from '../../src/entities/police';
import { scatterThing } from '../../src/entities/sections';
import type { BuildingId } from '../../src/data/buildings';
import type { Obj } from '../../src/entities/types';

beforeAll(async () => {
  await initPhysics();
});

const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
function town(seed = 77): Game {
  const g = new Game({ seed, structures: false });
  g.creatures.spawnT = 1e9;
  g.creatures.copT = 1e9;
  for (const c of g.creatures.list.slice()) g.creatures.remove(c);
  g.creatures.list = [];
  return g;
}
/** Go into storey k of a building (room built, wizard standing at x in it). */
function into(g: Game, bid: BuildingId, k: number, x = 3): number {
  const d = g.backdrop.doors.find((b) => b.bid === bid)!;
  expect(d, bid).toBeDefined();
  const r = d.room + k;
  g.rooms.build(r);
  g.teleportPlayer(roomX0(r) + x, g.rooms.floorY(r) + 1);
  steps(g, 10);
  return r;
}
function tagged(g: Game, tag: string, r?: number): Obj[] {
  return g.objs.filter((o) => o.alive && o.tag === tag && (r === undefined || Math.abs(o.x - (roomX0(r) + 9)) < 10));
}
function thing(g: Game, kind: string, x: number): Obj {
  const sp = scatterThing(kind, x, g.terrain.groundAt(x))!;
  return g.createObj(sp.mat, sp.poly, sp.x, sp.y, 0, sp.tag, { structure: true })!;
}

describe('new places', () => {
  it('every enterable building has its rooms; the prison room stays free', () => {
    const g = town();
    for (const d of g.backdrop.doors) {
      expect(d.room, d.bid ?? '').toBeGreaterThanOrEqual(0);
      expect(d.room + d.floors - 1).toBeLessThan(PRISON_ROOM);
    }
    expect(PRISON_ROOM).toBe(MAX_ROOMS - 1);
    for (const b of ['townhall', 'library', 'arcade', 'haunted', 'lighthouse', 'outfall', 'bunker']) expect(g.backdrop.doors.some((d) => d.bid === b), b).toBe(true);
    g.destroy();
  });

  it('underground places say DEEPER / BACK UP; each level has its own room', () => {
    const g = town();
    const d = g.backdrop.doors.find((b) => b.bid === 'bunker')!;
    g.rooms.build(d.room);
    g.teleportPlayer(roomX0(d.room) + 16.4, g.rooms.floorY(d.room) + 1);
    steps(g, 5);
    expect(g.doorLabel()).toBe('DEEPER');
    g.useDoor();
    steps(g, 5);
    expect(g.rooms.storey(Math.round((g.player.x - roomX0(0)) / 24))).toBe(1);
    expect(g.rooms.def(d.room + 2)!.furniture.some((f) => f.tag === 'button')).toBe(true);
    g.destroy();
  });
});

describe('funny objects', () => {
  it('a punctured flamingo zooms around, then pops; a vending machine spits cans; the jukebox starts a disco', () => {
    const g = town();
    g.sections.loadAt(40);
    const fl = thing(g, 'flamingo', 40);
    steps(g, 10);
    g.breakObj(fl, fl.x, fl.y, 3);
    expect(fl.alive).toBe(true);
    expect(g.fun.zoomers.length).toBe(1);
    const y0 = fl.y;
    steps(g, 30);
    expect(fl.y).toBeGreaterThan(y0 + 0.3);
    steps(g, Math.ceil(60 * ZOOM_T) + 10);
    expect(fl.alive).toBe(false);

    const vm = thing(g, 'vending', 46);
    steps(g, 5);
    const cans = tagged(g, 'can').length;
    g.breakObj(vm, vm.x, vm.y, 3);
    expect(tagged(g, 'can').length).toBeGreaterThan(cans);

    const d = g.backdrop.doors.find((b) => b.bid === 'arcade')!;
    const r = into(g, 'arcade', 0);
    const jb = tagged(g, 'jukebox', r)[0]!;
    g.breakObj(jb, jb.x, jb.y, 3);
    expect(g.fun.discoT).toBeGreaterThan(10);
    void d;
    g.destroy();
  });

  it('an extinguisher zooming around sprays water', () => {
    const g = town();
    g.sections.loadAt(40);
    const ex = thing(g, 'extinguisher', 40);
    steps(g, 5);
    g.breakObj(ex, ex.x, ex.y, 3);
    steps(g, 60);
    expect(g.zones.some((z) => z.eff === WET)).toBe(true);
    g.destroy();
  });
});

describe('secrets', () => {
  it('there are nine, all different', () => {
    expect(SECRETS.length).toBe(9);
    expect(new Set(SECRETS.map((s) => s.id)).size).toBe(9);
  });

  it('the golden mushroom at the top of the lighthouse: a golden hat', () => {
    const g = town();
    const r = into(g, 'lighthouse', 2, 3);
    const gold = tagged(g, 'golden', r)[0]!;
    expect(gold).toBeDefined();
    g.teleportPlayer(gold.x, gold.y + 0.3);
    steps(g, 12);
    expect(g.fun.secrets.has('golden')).toBe(true);
    expect(g.player.golden).toBe(true);
    g.destroy();
  });

  it('the sewer gator is real (and it bites)', () => {
    const g = town();
    const r = into(g, 'outfall', 1, 7);
    expect(tagged(g, 'gator', r).length).toBe(1);
    const hp = g.player.hp;
    let bitten = false;
    for (let i = 0; i < 60 * 10 && !bitten; i++) {
      g.step();
      bitten = g.player.hp < hp || g.player.dead;
    }
    expect(g.fun.secrets.has('gator')).toBe(true);
    expect(bitten).toBe(true);
    g.destroy();
  });

  it('the big red button: a countdown, then fireworks', () => {
    const g = town();
    const r = into(g, 'bunker', 2, 7);
    const b = tagged(g, 'button', r)[0]!;
    g.breakObj(b, b.x, b.y, 3);
    expect(g.fun.alarmT).toBeGreaterThan(0);
    steps(g, 60 * 6);
    expect(g.fun.secrets.has('button')).toBe(true);
    expect(g.fun.showT).toBeGreaterThan(0);
    g.destroy();
  });

  it('the ghost in the haunted attic shows up only at night', () => {
    const g = town();
    g.dayT = DAY_LEN * 0.5; // noon
    into(g, 'haunted', 1, 6);
    steps(g, 12);
    expect(g.fun.ghostVisible).toBe(false);
    g.dayT = 0; // midnight
    steps(g, 12);
    expect(g.fun.ghostVisible).toBe(true);
    expect(g.fun.secrets.has('ghost')).toBe(true);
    g.destroy();
  });

  it('the gnome king, the flying sheep, game over, the red book, the mayor', () => {
    const g = town();
    g.sections.loadAt(40);
    g.teleportPlayer(40, g.terrain.groundAt(40) + 1.2);
    g.stats.brokenTags.gnome = GNOME_KING_AT;
    steps(g, 12);
    expect(g.fun.secrets.has('gnomeking')).toBe(true);
    expect(tagged(g, 'gnomeking').length).toBe(1);

    const sh = g.creatures.spawn('sheep', 44, 0)!;
    sh.enteringFrom = 0;
    for (const p of sh.parts) p.body.setTranslation({ x: 44, y: g.terrain.groundAt(44) + 25 }, true);
    steps(g, 6);
    expect(g.fun.secrets.has('sheep')).toBe(true);

    const ra = into(g, 'arcade', 0);
    for (const o of tagged(g, 'arcade', ra)) g.breakObj(o, o.x, o.y, 3);
    expect(g.fun.secrets.has('arcade')).toBe(true);

    const rl = into(g, 'library', 0);
    const book = tagged(g, 'redbook', rl)[0]!;
    const d0 = g.stealth.draughts;
    g.breakObj(book, book.x, book.y, 3);
    expect(g.stealth.draughts).toBe(d0 + 2);
    expect(g.fun.secrets.has('library')).toBe(true);

    const rt = into(g, 'townhall', 0, 6);
    const mayor = g.creatures.list.find((c) => c.talk?.name === 'Mayor Bumble')!;
    expect(mayor).toBeDefined();
    for (let k = 0; k < 6 && !g.fun.secrets.has('mayor'); k++) {
      g.teleportPlayer(mayor.x + 1, g.rooms.floorY(rt) + 1);
      for (let i = 0; i < 60 * 7; i++) {
        g.dialog.clear(); // the player taps each line away
        g.step();
      }
    }
    expect(g.fun.secrets.has('mayor')).toBe(true);
    g.destroy();
  });
});

describe('the story', () => {
  it('chapters unlock as things happen and stay in the journal', () => {
    const g = town();
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(10);
    steps(g, 60 * 4);
    expect(g.story.isUnlocked('spores')).toBe(true);
    g.wanted.crime = WANTED_AT[0] + 5;
    g.wanted.add(0);
    steps(g, 60 * 4);
    expect(g.story.isUnlocked('wanted')).toBe(true);
    into(g, 'outfall', 0, 9);
    steps(g, 60 * 3);
    expect(g.story.isUnlocked('deep')).toBe(true);
    g.destroy();
  });

  it('named characters say their lines one by one', () => {
    const g = town();
    into(g, 'lighthouse', 0, 9);
    const cap = g.creatures.list.find((c) => c.talk?.name === 'Captain Brine')!;
    expect(cap).toBeDefined();
    g.teleportPlayer(cap.x + 1, g.player.y);
    steps(g, 30);
    expect(cap.talk!.i).toBe(1);
    expect(g.story.talks).toBe(1);
    g.destroy();
  });
});

describe('weather', () => {
  it('rain wets things outdoors and beats fires down; a night storm throws lightning', () => {
    const g = town();
    g.sections.loadAt(40);
    g.teleportPlayer(40, g.terrain.groundAt(40) + 1.2);
    const box = thing(g, 'vending', 45);
    const crate = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 50, g.terrain.groundAt(50) + 0.41, 0, 'crate', { structure: true })!;
    g.dayT = 0;
    g.weather.set(1, true, 999);
    g.weather.rain = 1;
    crate.fx.v[FIRE] = 0.5;
    steps(g, 60 * 40);
    expect(box.fx.v[WET]).toBeGreaterThan(0.1);
    expect(!crate.alive || crate.fx.v[FIRE]! < 0.5).toBe(true);
    expect(g.weather.strikes).toBeGreaterThan(0);
    expect(g.player.fx.v[WET]).toBeGreaterThan(0.3);
    g.destroy();
  });
});
