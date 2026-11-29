import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors } from './helpers';

test('the new places, inside (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  for (const [bid, k, name] of [
    ['townhall', 0, 'townhall'], ['library', 0, 'library'], ['arcade', 0, 'arcade'], ['haunted', 1, 'haunted-attic'],
    ['lighthouse', 2, 'lighthouse-top'], ['outfall', 1, 'sewer-deep'], ['bunker', 2, 'bunker-control'],
  ] as const) {
    await page.evaluate(([bid, k]) => {
      const s = (window as any).__sheep, g = s.game;
      if (bid === 'haunted') g.dayT = 0; // night: the ghost
      const d = g.backdrop.doors.find((b: any) => b.bid === bid);
      const r = d.room + k;
      g.rooms.build(r);
      g.teleportPlayer(g.rooms.arrival(r, 'street'), g.rooms.floorY(r) + 1);
    }, [bid, k] as const);
    await step(page, 30);
    await page.waitForTimeout(300);
    await shot(page, info, 'content-' + name);
    if (bid === 'haunted') expect(await page.evaluate(() => (window as any).__sheep.game.fun.ghostVisible)).toBe(true);
  }
  await noErrors(page, c);
});

test('funny things in the street, rain, a disco, the journal (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.dayT = 360 * 0.5;
    g.sections.update(40, false);
  });
  // (let the street settle: the fire truck gets parked)
  await step(page, 20);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    let x = 20;
    while (x < 95 && g.objs.some((o: any) => o.alive && Math.abs(o.x - x) < o.radius + 5)) x += 1;
    s.teleportPlayer(x);
  });
  await step(page, 20);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game, x = g.player.x;
    const things: [string, number][] = [['duck', -3], ['flamingo', -1.8], ['cone', 1.5], ['vending', 3], ['pinata', 4.6], ['extinguisher', 5.6], ['jukebox', -4.6]];
    for (const [k, dx] of things) {
      const gy = g.terrain.groundAt(x + dx);
      if (k === 'jukebox') g.createObj('wood', [-0.5, -0.75, 0.5, -0.75, 0.5, 0.75, -0.5, 0.75], x + dx, gy + 0.76, 0, 'jukebox', { structure: true });
      else {
        const sp = s.scatterThing(k, x + dx, gy);
        g.createObj(sp.mat, sp.poly, sp.x, sp.y, 0, sp.tag, { structure: true });
      }
    }
    const gy = g.terrain.groundAt(x + 7.5);
    g.createObj('stone', [-0.55, -0.95, 0.55, -0.95, 0.55, 0.95, -0.55, 0.95], x + 7.5, gy + 0.96, 0, 'gnomeking', { structure: true });
    s.zoom(1.6);
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'content-street-things');
  // rain, then a disco
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.weather.set(1, false, 999);
    g.weather.rain = 1;
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'content-rain');
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.weather.set(0, false, 999);
    g.weather.rain = 0;
    const jb = g.objs.find((o: any) => o.alive && o.tag === 'jukebox');
    g.breakObj(jb, jb.x, jb.y, 3);
    const fl = g.objs.find((o: any) => o.alive && o.tag === 'flamingo');
    g.breakObj(fl, fl.x, fl.y, 3);
  });
  await step(page, 40);
  await page.waitForTimeout(300);
  await shot(page, info, 'content-disco');
  expect(await page.evaluate(() => (window as any).__sheep.game.fun.discoT)).toBeGreaterThan(5);
  // the journal
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-tab="journal"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.waitForTimeout(300);
  await shot(page, info, 'content-journal');
  expect(await page.locator('.jentry').count()).toBeGreaterThanOrEqual(10);
  await noErrors(page, c);
});
