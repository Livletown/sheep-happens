import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors, pointer, selectTool } from './helpers';

test('hammer a sheep with a tap', async ({ page }, info) => {
  const c = await openGame(page, 'seed=555&manual=1');
  await start(page);
  await page.evaluate(() => (window as any).__sheep.clearCreatures());
  await page.evaluate(() => (window as any).__sheep.teleportPlayer(7));
  await step(page, 10);
  const id = await page.evaluate(() => (window as any).__sheep.spawnCreature('sheep', 8.6));
  await step(page, 40);
  await selectTool(page, 'hammer');
  const before = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
  const scr0 = await page.evaluate(({ x, y }) => (window as any).__sheep.toScreen(x + 0.6, y), before);
  const scr = { x: Math.max(scr0.x, 520), y: scr0.y }; // the tap only gives the swing direction
  await pointer(page, 'pointerdown', 4, scr.x, scr.y);
  await step(page, 3);
  await shot(page, info, 'm3-hammer-windup');
  await step(page, 3);
  await shot(page, info, 'm3-hammer-hit');
  await pointer(page, 'pointerup', 4, scr.x, scr.y);
  await step(page, 20);
  await shot(page, info, 'm3-hammer-after');
  const after = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
  expect(after.hp).toBeLessThan(before.hp - 30);
  expect(after.x).toBeGreaterThan(before.x + 0.3);
  await noErrors(page, c);
});

test('grab a cow with telekinesis and fling it', async ({ page }, info) => {
  const c = await openGame(page, 'seed=555&manual=1');
  await start(page);
  await page.evaluate(() => (window as any).__sheep.clearCreatures());
  await page.evaluate(() => (window as any).__sheep.teleportPlayer(6));
  await step(page, 10);
  const id = await page.evaluate(() => (window as any).__sheep.spawnCreature('cow', 10));
  await step(page, 40);
  await selectTool(page, 'hand');
  const cow = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
  const p0 = await page.evaluate(({ x, y }) => (window as any).__sheep.toScreen(x, y), cow);
  await pointer(page, 'pointerdown', 5, p0.x, p0.y);
  expect((await page.evaluate(() => (window as any).__sheep.stats())).grab).toBe(true);
  // drag up slowly
  for (let k = 1; k <= 6; k++) {
    await pointer(page, 'pointermove', 5, p0.x, p0.y - k * 15);
    await step(page, 8);
  }
  await shot(page, info, 'm3-grab-cow');
  const held = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
  expect(held.y).toBeGreaterThan(cow.y + 1.5);
  expect(held.state).toBe('held');
  // flick to the right quickly (real time between moves gives the finger velocity)
  await pointer(page, 'pointermove', 5, p0.x + 40, p0.y - 100);
  await pointer(page, 'pointermove', 5, p0.x + 120, p0.y - 110);
  await pointer(page, 'pointerup', 5, p0.x + 120, p0.y - 110);
  const flung = await page.evaluate((id) => {
    const g = (window as any).__sheep.game;
    const c = g.creatures.list.find((k: any) => k.id === id);
    return c.torso.body.linvel();
  }, id);
  expect(flung.x).toBeGreaterThan(3);
  expect(Math.hypot(flung.x, flung.y)).toBeLessThanOrEqual(26.01);
  await step(page, 15);
  await shot(page, info, 'm3-fling-cow');
  await step(page, 90);
  await shot(page, info, 'm3-fling-cow-landed');
  await noErrors(page, c);
});
