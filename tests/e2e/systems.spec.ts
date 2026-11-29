import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors } from './helpers';

test('trees, the fire station and its truck, firefighters at work, the bulldozer (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  // the fire station with its truck, and a fire for the firefighters
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.dayT = 360 * 0.5;
    const st = g.backdrop.items.find((i: any) => i.bid === 'firestation');
    g.sections.update(st.x, false);
    s.teleportPlayer(st.x + 4);
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-firestation');
  expect(await page.evaluate(() => (window as any).__sheep.game.objs.some((o: any) => o.alive && o.tag === 'truck'))).toBe(true);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game, x = g.player.x;
    const sp = s.scatterThing('crate', x + 6, g.terrain.groundAt(x + 6));
    const o = g.createObj(sp.mat, sp.poly, sp.x, sp.y, 0, sp.tag, { structure: true });
    o.fx.v[0] = 1;
    g.ground.add('ember', x + 5, x + 8, 0.6);
    const ff = g.creatures.spawn('firefighter', x + 2, 0);
    ff.enteringFrom = 0;
    const ex = g.creatures.spawn('exterminator', x - 2, 0);
    ex.enteringFrom = 0;
    const un = g.creatures.spawn('undertaker', x - 4, 0);
    un.enteringFrom = 0;
  });
  await step(page, 90);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-workers');
  // the forest's trees
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.sections.update(225, false);
    s.teleportPlayer(225);
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-trees');
  // the builders' yard and the bulldozer
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const b = g.backdrop.items.find((i: any) => i.bid === 'builders');
    g.sections.update(b.x, false);
    s.teleportPlayer(b.x + 3);
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-dozer');
  expect(await page.evaluate(() => (window as any).__sheep.game.objs.some((o: any) => o.alive && o.tag === 'dozer'))).toBe(true);
  await noErrors(page, c);
});

test('furniture that looks like furniture; the HUD shows ammo and mushroom power (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1&explore=1');
  await start(page);
  for (const [bid, k] of [['bakery', 0], ['apothecary', 0], ['house', 1], ['pawnshop', 0]] as const) {
    await page.evaluate(([bid, k]) => {
      const s = (window as any).__sheep, g = s.game;
      const d = g.backdrop.doors.find((b: any) => b.bid === bid);
      const r = d.room + k;
      g.rooms.build(r);
      g.teleportPlayer(g.rooms.arrival(r, 'street') + 2, g.rooms.floorY(r) + 1);
    }, [bid, k] as const);
    await step(page, 30);
    await page.waitForTimeout(300);
    await shot(page, info, 'sys-room-' + bid + k);
  }
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.inv.give({ kind: 'weapon', i: 1 });
    g.inv.give({ kind: 'potion', i: 1 });
    g.setTool('weapon');
    g.weapons.weapon = 1;
    // at the pawnbroker's counter
    const d = g.backdrop.doors.find((b: any) => b.bid === 'pawnshop');
    g.teleportPlayer(g.rooms.arrival(d.room, 'street') + 5.5, g.rooms.floorY(d.room) + 1);
  });
  await step(page, 10);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-hud');
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('BUY');
  await noErrors(page, c);
});

test('worker buildings, the night filter, the spore bar (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  for (const bid of ['firestation', 'funeral', 'pestcontrol', 'builders']) {
    await page.evaluate((bid) => {
      const s = (window as any).__sheep, g = s.game;
      g.dayT = 360 * 0.5;
      const b = g.backdrop.items.find((i: any) => i.bid === bid);
      g.sections.update(b.x, false);
      s.teleportPlayer(b.x + 5);
    }, bid);
    await step(page, 30);
    await page.waitForTimeout(250);
    await shot(page, info, 'sys-bld-' + bid);
  }
  // night: a black filter with holes around the lights
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.dayT = 0;
    g.sections.update(40, false);
    s.teleportPlayer(40);
  });
  await step(page, 20);
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-night');
  // the spores have their own tool and bar
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-tool="spore"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.waitForTimeout(300);
  await shot(page, info, 'sys-spores');
  const shown = await page.evaluate(() => [...document.querySelectorAll('.potions:not(.hidden) .btn.potion:not(.hidden)')].map((b) => (b as HTMLElement).getAttribute('aria-label')));
  expect(shown.length).toBeGreaterThan(3);
  expect(shown.every((l) => (l ?? '').includes('spores'))).toBe(true);
  expect(await page.evaluate(() => (window as any).__sheep.game.tool)).toBe('spore');
  await noErrors(page, c);
});
