import { test, expect } from '@playwright/test';
import { openGame, start, step, stats, shot, noErrors } from './helpers';

test('page loads with zero console errors and renders the world', async ({ page }, info) => {
  const c = await openGame(page);
  await shot(page, info, '00-start-overlay');
  await start(page);
  await step(page, 60);
  await shot(page, info, '01-world');
  const s = await stats(page);
  expect(s.objs).toBeGreaterThan(12); // the town near the start (the rest of the street loads as you go)
  expect(s.creatures).toBeGreaterThan(3);
  expect(s.player.grounded).toBe(true);
  // canvas is not blank: sample pixel variety
  const variety = await page.evaluate(() => {
    const c = document.getElementById('game') as HTMLCanvasElement;
    const x = c.getContext('2d')!;
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const set = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) set.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
    return set.size;
  });
  expect(variety).toBeGreaterThan(20);
  await noErrors(page, c);
});

test('auto loop runs in real time without errors', async ({ page }, info) => {
  const c = await openGame(page, 'seed=777');
  await start(page);
  await page.waitForTimeout(2500);
  const s = await stats(page);
  expect(s.time).toBeGreaterThan(1.5);
  await shot(page, info, '02-autoloop');
  await noErrors(page, c);
});
