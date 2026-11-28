import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors, pointer } from './helpers';

test('exploring: start with telekinesis only; break the farm toolbox for the hammer', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1&explore=1');
  await shot(page, info, 'city-start-overlay');
  await start(page);
  await step(page, 20);
  await page.waitForTimeout(800);
  await shot(page, info, 'city-street');
  const tools = await page.evaluate(() => [...document.querySelectorAll('.btn.tool')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => (b as HTMLElement).dataset.tool));
  expect(tools).toEqual(['hand']);
  expect(await page.evaluate(() => (window as any).__sheep.game.pickups.list.length)).toBe(0);
  // go to the farm, break the builders' toolbox
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.sections.loadAt(130); // the farm
    const box = g.objs.find((o: any) => o.alive && o.holds && o.holds.id === 'hammer');
    s.teleportPlayer(box.x - 2.5);
  });
  await step(page, 20);
  await page.waitForTimeout(800);
  await shot(page, info, 'city-farm');
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const box = g.objs.find((o: any) => o.alive && o.holds && o.holds.id === 'hammer');
    g.breakObj(box, box.x, box.y, 3);
  });
  await step(page, 20);
  await shot(page, info, 'city-hammer-out');
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const p = g.pickups.list.find((k: any) => k.item.kind === 'tool' && k.item.id === 'hammer');
    s.teleportPlayer(p.x);
  });
  await step(page, 20);
  await shot(page, info, 'city-hammer-found');
  const after = await page.evaluate(() => [...document.querySelectorAll('.btn.tool')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => (b as HTMLElement).dataset.tool));
  expect(after).toContain('hammer');
  await noErrors(page, c);
});

test('a door: the ENTER button takes you into the police station; a dead cop drops his pistol', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1&explore=1');
  await start(page);
  const door = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    const d = g.backdrop.doors.find((k: any) => k.bid === 'police');
    s.teleportPlayer(d.doorX);
    return { x: d.doorX, room: d.room };
  });
  await step(page, 20);
  await page.waitForTimeout(800);
  await shot(page, info, 'city-at-door');
  const L = await page.evaluate(() => (window as any).__sheep.app.input.layout);
  await pointer(page, 'pointerdown', 3, L.doorX, L.doorY);
  await pointer(page, 'pointerup', 3, L.doorX, L.doorY);
  await step(page, 40);
  await page.waitForTimeout(600);
  await shot(page, info, 'city-police-room');
  const inside = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    return { x: g.player.x, cops: g.creatures.list.filter((k: any) => k.type === 'police').length };
  });
  expect(inside.x).toBeGreaterThan(110);
  expect(inside.cops).toBeGreaterThanOrEqual(2);
  // a policeman dies: his pistol falls; walk to it
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const cop = g.creatures.list.find((k: any) => k.type === 'police');
    g.creatures.forceKill(cop, 'impact');
    const p = g.pickups.list.find((k: any) => k.item.kind === 'weapon');
    g.teleportPlayer(p.x, p.y + 0.3);
  });
  await step(page, 30);
  await shot(page, info, 'city-pistol-found');
  expect(await page.evaluate(() => (window as any).__sheep.game.inv.weapons.has(1))).toBe(true);
  await noErrors(page, c);
});

test('rooms of every shop (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  const ids = await page.evaluate(() => (window as any).__sheep.game.backdrop.doors.map((d: any) => d.bid));
  for (const id of ids) {
    await page.evaluate((id) => {
      const s = (window as any).__sheep, g = s.game;
      const d = g.backdrop.doors.find((k: any) => k.bid === id);
      s.teleportPlayer(d.doorX);
      g.useDoor();
    }, id);
    await step(page, 40);
    await page.waitForTimeout(500);
    await shot(page, info, 'city-room-' + id);
    await page.evaluate(() => {
      const s = (window as any).__sheep, g = s.game;
      const d = g.backdrop.doors.find((k: any) => g.rooms.building(k.room) === k && Math.abs(g.player.x - g.rooms.arrival(k.room, 'street')) < 20);
      g.teleportPlayer(g.rooms.arrival(d.room, 'street') - 0.6, g.rooms.floorY(d.room) + 1);
    });
    await step(page, 10);
    await page.evaluate(() => (window as any).__sheep.game.useDoor());
    await step(page, 10);
  }
  await noErrors(page, c);
});

test('the town burns, rots and freezes (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    const far = g.backdrop.items.filter((i: any) => i.layer === 'far').sort((a: any, b: any) => a.x - b.x);
    const b = far[3];
    s.teleportPlayer(b.x);
    b.fire = 1;
    b.burnt = 0.4;
    far[4].burnt = 1;
    far[4].soot = 1;
    far[2].rot = 0.8;
    far[2].shroom = 0.8;
    for (const it of g.backdrop.items) if (it.layer === 'mid' && Math.abs(it.x - b.x) < 12) it.frost = 0.9;
  });
  await step(page, 60);
  await page.waitForTimeout(800);
  await shot(page, info, 'city-town-states');
  await noErrors(page, c);
});

test('fire looks like fire; a burning building burns inside too; police follow you in', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(30);
    const gy = g.terrain.groundAt(33);
    for (let k = 0; k < 3; k++) {
      const o = g.createObj('wood', [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4], 32.5 + k * 0.85, gy + 0.41, 0, 'crate');
      o.fx.v[0] = 1;
    }
  });
  await step(page, 50);
  await page.evaluate(() => (window as any).__sheep.zoom(2.2));
  await step(page, 4);
  await shot(page, info, 'fire-closeup');
  await page.evaluate(() => (window as any).__sheep.zoom(1));
  // the bakery burns: go in
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const d = g.backdrop.doors.find((k: any) => k.bid === 'bakery');
    d.fire = 1;
    d.burnt = 0.3;
    s.teleportPlayer(d.doorX);
    g.useDoor();
    g.creatures.policeEnabled = true;
    g.wanted.add(40);
    // they saw him go in
    g.stealth.seen(d.doorX);
    const cop = g.creatures.spawn('police', Math.min(95, d.doorX + 6), 0);
    cop.enteringFrom = 0;
  });
  await step(page, 60 * 6);
  await page.waitForTimeout(400);
  await shot(page, info, 'fire-inside-cop');
  const r = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    const d = g.backdrop.doors.find((k: any) => k.bid === 'bakery');
    const x0 = g.rooms.arrival(d.room, 'street') - 2;
    return { copsIn: g.creatures.list.filter((k: any) => k.type === 'police' && k.x > x0 && k.x < x0 + 18).length };
  });
  expect(r.copsIn).toBeGreaterThanOrEqual(1);
  await noErrors(page, c);
});

test('mérule looks like dry rot; a grenade blasts without fire (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(30);
    const gy = g.terrain.groundAt(32);
    for (let k = 0; k < 2; k++) {
      const o = g.createObj('wood', [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5], 32 + k * 1.1, gy + 0.51, 0, 'crate');
      o.fx.strain = 0;
      o.fx.v[1] = k === 0 ? 0.35 : 0.8;
    }
    const v = g.creatures.spawn('villager', 28, 0);
    v.enteringFrom = 0;
    v.fx.strain = 0;
    v.fx.v[1] = 0.7;
    const b = g.backdrop.items.find((i: any) => i.layer === 'far' && Math.abs(i.x - 32) < 8);
    b.rot = 0.8;
  });
  await step(page, 10);
  await page.evaluate(() => (window as any).__sheep.zoom(2));
  await step(page, 4);
  await shot(page, info, 'merule-closeup');
  await page.evaluate(() => (window as any).__sheep.zoom(1));
  await step(page, 4);
  await shot(page, info, 'merule-town');
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.grenadeBlast(34, g.terrain.groundAt(34) + 0.3);
  });
  await step(page, 6);
  await shot(page, info, 'grenade-blast');
  const fire = await page.evaluate(() => (window as any).__sheep.game.objs.some((o: any) => o.alive && o.fx.v[0] > 0.1));
  expect(fire).toBe(false);
  await noErrors(page, c);
});

test('the potion / weapon you see selected is the one you use, even after a reset', async ({ page }) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const tap = (sel: string) => document.querySelector(sel)!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 60 }));
    tap('[data-potion="3"]'); // water
    tap('[data-weapon="1"]'); // pistol
  });
  const before = await page.evaluate(() => ({ p: (window as any).__sheep.game.potion, w: (window as any).__sheep.game.weapons.weapon }));
  expect(before).toEqual({ p: 3, w: 1 });
  // reset the world (pause panel)
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-action="reset"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await step(page, 5);
  const after = await page.evaluate(() => ({ p: (window as any).__sheep.game.potion, w: (window as any).__sheep.game.weapons.weapon }));
  expect(after).toEqual({ p: 3, w: 1 });
  await noErrors(page, c);
});

test('upper storeys and a villager gossiping (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1&explore=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    const d = g.backdrop.doors.find((k: any) => k.bid === 'lab');
    s.teleportPlayer(d.doorX);
    g.useDoor();
    g.teleportPlayer(g.rooms.arrival(d.room, 'above'), g.rooms.floorY(d.room) + 1);
  });
  await step(page, 20);
  await page.waitForTimeout(600);
  await shot(page, info, 'storey-ground');
  await page.evaluate(() => (window as any).__sheep.game.useDoor());
  await step(page, 40);
  await page.waitForTimeout(600);
  await shot(page, info, 'storey-1');
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('DOWN');
  // back to the street: a villager has something to say
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.teleportPlayer(30);
    const v = g.creatures.spawn('villager', 32, 0);
    v.enteringFrom = 0;
    (g.creatures as any).gossipT = 0;
  });
  await step(page, 12);
  await page.waitForTimeout(500);
  await shot(page, info, 'gossip');
  await noErrors(page, c);
});
