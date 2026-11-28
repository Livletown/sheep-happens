import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors } from './helpers';

test('the seven places of the 800 m street load as you go (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  for (const [name, x] of [['town', 40], ['farm', 130], ['forest', 225], ['mine', 340], ['harbour', 455], ['suburbs', 585], ['downtown', 725]] as const) {
    await page.evaluate((x) => {
      const s = (window as any).__sheep;
      s.teleportPlayer(x);
      s.game.sections.update(x, false);
    }, x);
    await step(page, 30);
    await page.waitForTimeout(500);
    await shot(page, info, 'world-' + name);
  }
  const st = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    return { loaded: [...g.sections.loaded], generated: g.sections.generated.size, bodies: g.dynamicCount };
  });
  // only the places near the wizard exist; the far ones were saved away
  expect(st.generated).toBe(7);
  expect(st.loaded.length).toBeLessThanOrEqual(3);
  expect(st.bodies).toBeLessThan(350);
  await noErrors(page, c);
});

test('a cave, a car drive, night, and the menu (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  // the cave
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const d = g.backdrop.doors.find((k: any) => k.bid === 'cave');
    s.teleportPlayer(d.doorX);
    g.useDoor();
  });
  await step(page, 30);
  await page.waitForTimeout(500);
  await shot(page, info, 'world-cave');
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('EXIT');
  // a car in downtown: get in and drive
  const drove = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.useDoor();
    s.teleportPlayer(700);
    g.sections.update(700, false);
    const car = g.objs.find((o: any) => o.alive && o.tag === 'car' && o.x > 650);
    s.teleportPlayer(car.x + 1);
    return { x0: car.x, id: car.id };
  });
  await step(page, 20);
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('DRIVE');
  await page.evaluate(() => (window as any).__sheep.game.useDoor());
  // drive right (the keyboard: the touch input is rebuilt every frame)
  await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    await step(page, 10);
  }
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(300);
  await shot(page, info, 'world-driving');
  const car = await page.evaluate((id) => {
    const g = (window as any).__sheep.game;
    const o = g.objs.find((k: any) => k.id === id);
    return { driving: g.vehicle.driving, x: o ? o.x : -1 };
  }, drove.id);
  expect(car.driving).toBe(true);
  expect(car.x).toBeGreaterThan(drove.x0 + 3);
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.input.moveX = 0;
    g.useDoor();
  });
  await step(page, 10);
  expect(await page.evaluate(() => (window as any).__sheep.game.vehicle.driving)).toBe(false);
  // night in the town
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.teleportPlayer(40);
    g.sections.update(40, false);
    g.dayT = 0; // midnight
  });
  await step(page, 20);
  await page.waitForTimeout(400);
  await shot(page, info, 'world-night');
  // the menu, every tab
  await page.evaluate(() => ((window as any).__sheep.game.dayT = 108));
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  for (const tab of ['map', 'collection', 'stats', 'settings']) {
    await page.evaluate((t) => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-tab="' + t + '"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))), tab);
    await page.waitForTimeout(150);
    await shot(page, info, 'menu-' + tab);
  }
  await noErrors(page, c);
});
