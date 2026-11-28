import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors, pointer } from './helpers';

test('exploring: start with telekinesis only, find the hammer in the street', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1&explore=1');
  await shot(page, info, 'city-start-overlay');
  await start(page);
  await step(page, 20);
  await page.waitForTimeout(800);
  await shot(page, info, 'city-street');
  const tools = await page.evaluate(() => [...document.querySelectorAll('.btn.tool')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => (b as HTMLElement).dataset.tool));
  expect(tools).toEqual(['hand']);
  // walk into the hammer
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const p = g.pickups.list.find((k: any) => k.item.kind === 'tool' && k.item.id === 'hammer');
    s.teleportPlayer(p.x - 2.5);
  });
  await step(page, 20);
  await page.waitForTimeout(600);
  await shot(page, info, 'city-hammer-lying');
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

test('a door: the ENTER button takes you into the police station; the pistol is on the desk', async ({ page }, info) => {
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
  // walk to the pistol
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const p = g.pickups.list.find((k: any) => k.item.kind === 'weapon');
    g.teleportPlayer(p.x, p.y - 0.4);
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
      const r = Math.floor((g.player.x - 120 + 3) / 24);
      g.teleportPlayer(120 + r * 24 + 1.4, g.rooms.floorY(r) + 1);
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
