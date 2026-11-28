import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { Wanted, WANTED_AT, CRIME } from '../../src/entities/police';
import { PRISON_ROOM, ARREST_COPS, GATE_DX, KEY_DX, PRISON_EXIT_DX } from '../../src/entities/prison';
import { INVISIBLE_T } from '../../src/entities/stealth';
import { STATION_RANGE } from '../../src/entities/creatures';
import { CUFF_SLOW, POLICE_BULLET } from '../../src/entities/player';
import { roomAt, roomX0, MAX_ROOMS } from '../../src/core/world';
import type { Obj } from '../../src/entities/types';
import { ELEC, FIRE, WET } from '../../src/data/effects';
import { weaponDef } from '../../src/data/tools';
import { NUKE_FUSE } from '../../src/game';

beforeAll(async () => {
  await initPhysics();
});

const steps = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) g.step();
};
/** A quiet town with nobody around (tests add who they need). */
function town(seed = 77): Game {
  const g = new Game({ seed, structures: false });
  g.creatures.spawnT = 1e9;
  g.creatures.copT = 1e9;
  for (const c of g.creatures.list.slice()) g.creatures.remove(c);
  g.creatures.list = [];
  return g;
}
function put(g: Game, x: number): void {
  g.sections.loadAt(x);
  // keep the test spot clear of shop doors (the door button would say ENTER)
  for (const d of g.backdrop.doors) if (Math.abs(d.doorX - x) < 4) d.doorX = x + (d.doorX < x ? -4 : 4);
  g.teleportPlayer(x, g.terrain.groundAt(x) + 1.2);
  steps(g, 20);
}
function cop(g: Game, x: number) {
  const c = g.creatures.spawn('police', x, 0)!;
  c.enteringFrom = 0;
  return c;
}
function bin(g: Game, x: number): Obj {
  return g.createObj('plastic', [-0.3, -0.45, 0.3, -0.45, 0.3, 0.45, -0.3, 0.45], x, g.terrain.groundAt(x) + 0.46, 0, 'bin')!;
}

describe('escalation is harder', () => {
  it('one star is easy, five stars needs a city on fire', () => {
    const w = new Wanted();
    w.add(CRIME.explosion * 4);
    expect(w.stars).toBeGreaterThanOrEqual(1);
    // a hundred broken things and a dozen bombs are still not 5 stars
    const w2 = new Wanted();
    w2.add(CRIME.breakObj * 100);
    for (let k = 0; k < 12; k++) w2.add(CRIME.explosion);
    expect(w2.stars).toBeLessThan(5);
    // burning down the town is
    const w3 = new Wanted();
    for (let k = 0; k < 10; k++) w3.add(CRIME.buildingFire + CRIME.buildingBurnt);
    for (let k = 0; k < 10; k++) w3.add(CRIME.explosion * 1.5);
    expect(w3.stars).toBe(5);
    expect(WANTED_AT[4]).toBeGreaterThan(WANTED_AT[0] * 50);
  });

  it('a crime nobody sees does not count; a witness calls the police', () => {
    const g = town();
    put(g, 40);
    g.crime(30, 40);
    expect(g.wanted.crime).toBe(0);
    expect(g.unseen).toBe(30);
    const v = g.creatures.spawn('villager', 48, 0)!;
    v.enteringFrom = 0;
    g.crime(30, 40);
    expect(g.wanted.crime).toBeGreaterThan(20);
    expect(g.stealth.sinceSeen).toBe(0);
    g.destroy();
  });
});

describe('police come out of the station', () => {
  it('near the station they walk out of its door; far away a squad car brings them', () => {
    const g = town();
    const st = g.backdrop.doors.find((d) => d.bid === 'police')!;
    expect(st).toBeDefined();
    put(g, st.doorX + 15);
    const e = g.creatures.policeEntry();
    expect(e.car).toBe(false);
    expect(e.x).toBe(st.doorX);
    put(g, st.doorX + STATION_RANGE + 40);
    expect(g.creatures.policeEntry().car).toBe(true);
    g.destroy();
  });
});

describe('hiding', () => {
  it('in a bin: hidden, the police search where they last saw him; out again', () => {
    const g = town();
    put(g, 30);
    const b = bin(g, 31);
    steps(g, 10);
    expect(g.doorLabel()).toBe('HIDE');
    g.wanted.add(WANTED_AT[0] + 5);
    g.stealth.seen(30);
    expect(g.useDoor()).toBe(true);
    expect(g.stealth.bin).toBe(b);
    expect(g.stealth.concealed).toBe(true);
    const c = cop(g, 42);
    steps(g, 60 * 7);
    expect(g.stealth.copSees()).toBe(false);
    expect(Math.abs(g.player.x - b.x)).toBeLessThan(0.3);
    // the alert drains while nobody sees him
    expect(g.wanted.hiding).toBe(true);
    expect(c.alive).toBe(true);
    expect(g.doorLabel()).toBe('GET OUT');
    g.useDoor();
    expect(g.stealth.bin).toBe(null);
    expect(g.player.col.isEnabled()).toBe(true);
    g.destroy();
  });

  it('a vanishing draught makes him invisible for a while', () => {
    const g = town();
    put(g, 30);
    g.wanted.add(WANTED_AT[0] + 5);
    g.stealth.draughts = 1;
    expect(g.doorLabel()).toBe('VANISH');
    g.useDoor();
    expect(g.stealth.invisibleT).toBe(INVISIBLE_T);
    cop(g, 36);
    steps(g, 12);
    expect(g.stealth.copSees()).toBe(false);
    g.destroy();
  });

  it("disguised as a villager: fine while he walks; running near a cop or a crime blows it", () => {
    const g = town();
    put(g, 30);
    const v = g.creatures.spawn('villager', 31, 0)!;
    v.enteringFrom = 0;
    g.creatures.forceKill(v, 'impact');
    steps(g, 10);
    expect(g.stealth.outfitHere()).toBe(true);
    expect(g.doorLabel()).toBe('DISGUISE');
    g.useDoor();
    expect(g.stealth.disguised).toBe(true);
    cop(g, 38);
    steps(g, 12);
    expect(g.stealth.copSees()).toBe(false);
    expect(g.stealth.disguised).toBe(true);
    // a crime: they know it's him
    g.crime(5, 30);
    expect(g.stealth.disguised).toBe(false);
    expect(g.stealth.blown).toBe(1);
    g.destroy();
  });
});

describe('the police get rough', () => {
  it('handcuffs slow him down and lock his tools; police bullets hurt', () => {
    const g = town();
    put(g, 30);
    g.player.cuffT = 3;
    g.input.moveX = 1;
    steps(g, 60);
    expect(g.player.vx).toBeLessThan(8 * CUFF_SLOW + 0.5);
    expect(g.player.toolLock).toBeGreaterThan(0);
    g.input.moveX = 0;
    const hp = g.player.hp;
    g.player.shot(1, 0, false);
    expect(g.player.hp).toBe(hp - POLICE_BULLET);
    g.destroy();
  });

  it('a policeman tackles from a few metres', () => {
    const g = town();
    put(g, 30);
    g.wanted.add(WANTED_AT[0] + 5);
    const c = cop(g, 33);
    c.tackleCd = 0;
    let leapt = false;
    for (let i = 0; i < 60 && !leapt; i++) {
      g.wanted.add(0.01);
      g.step();
      leapt = c.tackleCd > 1;
    }
    expect(leapt).toBe(true);
    g.destroy();
  });

  it('a police rocket hurts the wizard but its damage is not his crime', () => {
    const g = town();
    put(g, 30);
    const v = g.creatures.spawn('villager', 40, 0)!;
    v.enteringFrom = 0;
    steps(g, 5);
    const r = g.policeRocket(g.player.x + 4, g.player.y + 0.3, -20, 0)!;
    expect(r.police).toBe(true);
    const hp = g.player.hp;
    steps(g, 40);
    expect(g.player.hp).toBeLessThan(hp);
    expect(g.wanted.crime).toBe(0);
    g.destroy();
  });

  it('from 4 stars they lay bear traps in his way', () => {
    const g = town();
    put(g, 30);
    g.wanted.crime = WANTED_AT[3] + 5;
    g.wanted.add(0);
    for (let i = 0; i < 60 * 12; i++) {
      g.wanted.crime = WANTED_AT[3] + 5;
      g.wanted.add(0);
      g.step();
    }
    expect(g.prison.traps.length).toBeGreaterThan(0);
    const t = g.prison.traps[0]!;
    g.teleportPlayer(t.x, g.terrain.groundAt(t.x) + 1);
    steps(g, 30);
    expect(t.armed).toBe(false);
    expect(g.player.trapT).toBeGreaterThan(0);
    g.destroy();
  });
});

describe('prison', () => {
  it('the prison is a room of its own (no building uses it)', () => {
    const g = town();
    expect(PRISON_ROOM).toBe(MAX_ROOMS - 1);
    expect(g.backdrop.roomBuilding[PRISON_ROOM]).toBeUndefined();
    g.destroy();
  });

  it('surrounded by enough policemen: BUSTED, into a cell, tools confiscated', () => {
    const g = town();
    put(g, 30);
    g.wanted.crime = WANTED_AT[2] + 5;
    g.wanted.add(0);
    for (let k = 0; k < ARREST_COPS; k++) cop(g, 30 + (k % 2 ? 1 : -1) * (0.4 + k * 0.15));
    steps(g, 60 * 2);
    expect(g.prison.arrests).toBe(1);
    expect(g.prison.inside).toBe(true);
    expect(roomAt(g.player.x)).toBe(PRISON_ROOM);
    expect(g.wanted.stars).toBe(0);
    expect(g.inv.toolAvailable('bomb')).toBe(false);
    expect(g.inv.toolAvailable('hand')).toBe(true);
    expect(g.tool).toBe('hand');
    // the cell door is shut
    expect(g.prison.gateOpen).toBe(false);
    const x0 = roomX0(PRISON_ROOM);
    g.input.moveX = 1;
    steps(g, 120);
    g.input.moveX = 0;
    expect(g.player.x).toBeLessThan(x0 + GATE_DX);
    expect(g.doorLabel()).toBe('');
    g.destroy();
  });

  it('escape: fetch the key with telekinesis while the guard looks away, then out of the door (a crime)', () => {
    const g = town();
    put(g, 30);
    g.prison.imprison();
    steps(g, 30);
    const x0 = roomX0(PRISON_ROOM);
    const key = g.prison.key!;
    expect(Math.abs(key.x - (x0 + KEY_DX))).toBeLessThan(0.5);
    // the guard sees it move: he takes it back
    const gd = g.prison.guard!;
    gd.wanderT = 1e9;
    g.creatures.teleport(gd, key.x - 2);
    gd.facing = 1;
    steps(g, 2);
    g.grabStart(key.x, key.y);
    g.grabMove(key.x - 3, key.y + 0.5);
    steps(g, 20);
    expect(Math.abs(g.prison.key!.x - (x0 + KEY_DX))).toBeLessThan(0.6);
    expect(g.prison.gateOpen).toBe(false);
    // wait until he walks off and looks away, then the key goes to the lock
    g.creatures.teleport(gd, x0 + 16.5);
    gd.facing = 1;
    gd.dir = 0;
    steps(g, 5);
    g.player.toolLock = 0;
    expect(g.grabStart(g.prison.key!.x, g.prison.key!.y)).toBe(true);
    for (let i = 0; i < 90 && !g.prison.gateOpen; i++) {
      g.grabMove(x0 + GATE_DX + 0.1, g.prison.floor + 1);
      gd.facing = 1;
      g.step();
    }
    expect(g.prison.gateOpen).toBe(true);
    g.grabEnd(0, 0);
    g.teleportPlayer(x0 + PRISON_EXIT_DX, g.prison.floor + 1);
    steps(g, 5);
    expect(g.doorLabel()).toBe('ESCAPE');
    g.useDoor();
    expect(roomAt(g.player.x)).toBe(-1);
    expect(g.prison.escapes).toBe(1);
    expect(g.wanted.stars).toBeGreaterThanOrEqual(1);
    expect(g.inv.toolAvailable('bomb')).toBe(true);
    g.destroy();
  });
});

describe('after feedback: stars, fire, tasers, firefighters, the tiny nuke', () => {
  it('a witnessed killing is enough for the first star; so are a few gunshots', () => {
    expect(CRIME.death).toBeGreaterThanOrEqual(WANTED_AT[0]);
    expect(CRIME.gunfire * 7).toBeGreaterThanOrEqual(WANTED_AT[0]);
  });

  it('stars drain slowly: 2 stars still there after 30 s of calm', () => {
    const w = new Wanted();
    w.add(WANTED_AT[1] + 60);
    for (let t = 0; t < 30; t++) w.update(1);
    expect(w.stars).toBe(2);
  });

  it('caught by 5 policemen, or 3 when handcuffed', () => {
    expect(ARREST_COPS).toBe(5);
    const g = town();
    put(g, 30);
    g.wanted.crime = WANTED_AT[1] + 5;
    g.wanted.add(0);
    g.player.cuffT = 99;
    for (let k = 0; k < 3; k++) cop(g, 30 + (k - 1) * 0.6);
    steps(g, 60 * 2);
    expect(g.prison.arrests).toBe(1);
    g.destroy();
  });

  it('a police taser that hits a villager standing in water electrocutes nobody else', () => {
    const g = town();
    put(g, 30);
    g.ground.add('wet', 20, 40, 1);
    const v = g.creatures.spawn('villager', 34, 0)!;
    v.enteringFrom = 0;
    const c = cop(g, 35.2);
    steps(g, 10);
    g.weapons.fire(c.torso.x - 0.5, v.torso.y, -1, 0, { ...weaponDef(1), spread: 0 }, 'police', c.torso.body, true);
    steps(g, 30);
    expect(v.fx.v[ELEC]).toBeLessThan(0.1);
    expect(c.fx.v[ELEC]).toBeLessThan(0.1);
    g.destroy();
  });

  it('at 4 stars the police put out fires with extinguishers instead of running away', () => {
    const g = town();
    put(g, 30);
    g.wanted.crime = WANTED_AT[3] + 50;
    g.wanted.add(0);
    const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 36, g.terrain.groundAt(36) + 0.41, 0, 'crate', { structure: true })!;
    const c = cop(g, 40);
    c.sprayCd = 0;
    o.fx.v[FIRE] = 1;
    let sprayed = false;
    for (let i = 0; i < 60 * 3 && !sprayed; i++) {
      g.wanted.crime = WANTED_AT[3] + 50;
      if (o.alive) o.fx.v[FIRE] = Math.max(o.fx.v[FIRE]!, 0.8);
      g.step();
      sprayed = g.zones.some((z) => z.eff === WET);
    }
    expect(sprayed).toBe(true);
    expect(c.state).not.toBe('flee');
    g.destroy();
  });

  it('the tiny nuke: a 5-star policeman drops it; it sets everything around on fire, then recharges', () => {
    const g = new Game({ seed: 77, structures: false, explore: true });
    g.creatures.spawnT = 1e9;
    g.creatures.copT = 1e9;
    put(g, 40);
    g.wanted.crime = WANTED_AT[4] + 10;
    g.wanted.add(0);
    const c = cop(g, 44);
    steps(g, 5);
    g.creatures.forceKill(c, 'impact');
    const p = g.pickups.list.find((k) => !k.taken)!;
    expect(p.item).toEqual({ kind: 'tool', id: 'nuke' });
    g.destroy();

    const h = town();
    put(h, 50);
    const far = h.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 64, h.terrain.groundAt(64) + 0.41, 0, 'crate', { structure: true })!;
    const b = h.backdrop.items.find((i) => i.kind === 'building' && Math.abs(i.x - 50) < 12)!;
    h.setTool('nuke');
    expect(h.throwNuke(h.player.x, h.player.y + 1, 2, 3)).not.toBe(null);
    expect(h.throwNuke(h.player.x, h.player.y + 1, 2, 3)).toBe(null); // recharging
    steps(h, Math.ceil(60 * (NUKE_FUSE + 0.3)));
    expect(h.nukes).toBe(1);
    expect(!far.alive || far.fx.v[FIRE]! > 0.3).toBe(true);
    expect(b.fire).toBeGreaterThan(0.5);
    h.destroy();
  });
});
