import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors } from './helpers';

test('busted: the prison cell, the key, the escape (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.teleportPlayer(30);
    g.prison.imprison();
  });
  await step(page, 40);
  await page.waitForTimeout(400);
  await shot(page, info, 'police-prison');
  const st = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    return { inside: g.prison.inside, gate: g.prison.gateOpen, label: g.doorLabel(), bombs: g.inv.toolAvailable('bomb'), hud: document.querySelectorAll('[data-tool="bomb"]').length };
  });
  expect(st.inside).toBe(true);
  expect(st.gate).toBe(false);
  expect(st.label).toBe('');
  expect(st.bombs).toBe(false);
  // open the gate with the key and walk out
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const gd = g.prison.guard;
    g.creatures.teleport(gd, g.prison.x0 + 16.5);
    gd.facing = 1;
    g.prison.key.body.setTranslation({ x: g.prison.x0 + 6.8, y: g.prison.floor + 0.3 }, true);
  });
  await step(page, 10);
  expect(await page.evaluate(() => (window as any).__sheep.game.prison.gateOpen)).toBe(true);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.teleportPlayer(g.prison.x0 + 16.6);
  });
  await step(page, 10);
  await page.waitForTimeout(300);
  await shot(page, info, 'police-prison-open');
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('ESCAPE');
  await page.evaluate(() => (window as any).__sheep.game.useDoor());
  await step(page, 10);
  expect(await page.evaluate(() => (window as any).__sheep.game.prison.escapes)).toBe(1);
  await noErrors(page, c);
});

test('hiding in a bin, a disguise, a bear trap (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  // a bin to hide in, a cop searching
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.sections.update(40, false);
    // a clear spot (no car, no other bin close by)
    let x = 20;
    while (x < 95 && g.objs.some((o: any) => o.alive && Math.abs(o.x - x) < 3.5)) x += 1;
    s.teleportPlayer(x);
  });
  await step(page, 20);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    g.createObj('plastic', [-0.3, -0.45, 0.3, -0.45, 0.3, 0.45, -0.3, 0.45], g.player.x + 1, g.terrain.groundAt(g.player.x + 1) + 0.46, 0, 'bin', { structure: true });
    s.step(20);
  });
  expect(await page.evaluate(() => (window as any).__sheep.game.doorLabel())).toBe('HIDE');
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.wanted.crime = 20;
    g.wanted.add(0);
    g.stealth.seen(g.player.x);
    g.useDoor();
    const c = g.creatures.spawn('police', g.player.x + 7, 0);
    if (c) c.enteringFrom = 0;
  });
  await step(page, 60);
  await page.waitForTimeout(300);
  await shot(page, info, 'police-bin');
  expect(await page.evaluate(() => (window as any).__sheep.game.stealth.concealed)).toBe(true);
  // out, and disguised as a villager
  await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    g.useDoor();
    g.stealth.toggleDisguise();
    g.prison.traps.push({ x: g.player.x + 2.5, armed: true });
    g.prison.traps.push({ x: g.player.x - 2.5, armed: false });
  });
  await step(page, 30);
  await page.waitForTimeout(300);
  await shot(page, info, 'police-disguise');
  expect(await page.evaluate(() => (window as any).__sheep.game.stealth.disguised)).toBe(true);
  // close up: he is drawn with the villager sprite, next to a real villager
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const v = g.creatures.spawn('villager', g.player.x + 1.6, 0);
    if (v) v.enteringFrom = 0;
    s.zoom(2.2);
  });
  await step(page, 20);
  await page.waitForTimeout(300);
  await shot(page, info, 'police-disguise-close');
  // the menu has a music switch
  expect(await page.evaluate(() => !!document.querySelector('[data-action="music"]'))).toBe(true);
  await noErrors(page, c);
});

test('the menu scrolls to its end with the scrollbar; the tiny nuke (screenshots)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=12345&manual=1');
  await start(page);
  // a small (landscape phone) screen: the menu does not fit
  await page.setViewportSize({ width: 740, height: 360 });
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.waitForTimeout(300);
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-tab="settings"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.waitForTimeout(300);
  const tr = await page.locator('.mscroll').boundingBox();
  expect(tr).not.toBe(null);
  await shot(page, info, 'menu-scroll-top');
  // drag the thumb to the bottom
  await page.mouse.move(tr!.x + tr!.width / 2, tr!.y + 10);
  await page.mouse.down();
  await page.mouse.move(tr!.x + tr!.width / 2, tr!.y + tr!.height - 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const st = await page.evaluate(() => {
    const m = document.querySelector('.card.menu') as HTMLElement;
    return { top: m.scrollTop, max: m.scrollHeight - m.clientHeight, paused: (window as any).__sheep.game !== null };
  });
  expect(st.max).toBeGreaterThan(20);
  expect(st.top).toBeGreaterThan(st.max - 4);
  await shot(page, info, 'menu-scroll-end');
  // the last button works
  await page.locator('.pbtn', { hasText: 'Chaos meter' }).click();
  await page.locator('.pbtn', { hasText: 'Resume' }).click();
  await page.setViewportSize({ width: 915, height: 412 });
  await page.waitForTimeout(300);
  // the tiny nuke
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.teleportPlayer(40);
    g.sections.update(40, false);
    g.throwNuke(g.player.x + 0.5, g.player.y + 1, 7, 4);
  });
  await step(page, 60 * 3);
  await page.waitForTimeout(200);
  await shot(page, info, 'nuke');
  expect(await page.evaluate(() => (window as any).__sheep.game.nukes)).toBe(1);
  await noErrors(page, c);
});
