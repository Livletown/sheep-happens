import { test, expect, type Page } from '@playwright/test';
import { openGame, start, step, stats, shot, noErrors, pointer, selectTool } from './helpers';

/** Drag in the action area so the projectile flies from the hand with velocity (vx, vy). */
async function throwAt(page: Page, tx: number, ty: number, id = 3): Promise<void> {
  const { drag, cam } = await page.evaluate(({ tx, ty }) => {
    const s = (window as any).__sheep;
    const g = s.game;
    const h = g.hand({ x: 0, y: 0 });
    const T = 0.75;
    const vx = (tx - h.x) / T, vy = (ty - h.y + 0.5 * 20 * T * T) / T;
    return { drag: { x: vx / 4.2, y: vy / 4.2 }, cam: s.camera() };
  }, { tx, ty });
  const sx = cam.w * 0.62, sy = cam.h * 0.55;
  await pointer(page, 'pointerdown', id, sx, sy);
  await pointer(page, 'pointermove', id, sx + (drag.x * cam.ppm) / 2, sy - (drag.y * cam.ppm) / 2);
  await pointer(page, 'pointermove', id, sx + drag.x * cam.ppm, sy - drag.y * cam.ppm);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  await pointer(page, 'pointerup', id, sx + drag.x * cam.ppm, sy - drag.y * cam.ppm);
}

test('walk and jump with the virtual joystick and jump button (multi-touch)', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await step(page, 30);
  const s0 = await stats(page);
  // left thumb: joystick to the right
  await pointer(page, 'pointerdown', 1, 140, 300);
  await pointer(page, 'pointermove', 1, 220, 300);
  await step(page, 45);
  const s1 = await stats(page);
  expect(s1.player.x).toBeGreaterThan(s0.player.x + 2);
  // right thumb: jump while still running
  const L = await page.evaluate(() => (window as any).__sheep.app.input.layout);
  await pointer(page, 'pointerdown', 2, L.jumpX, L.jumpY);
  await step(page, 8);
  const s2 = await stats(page);
  expect(s2.player.jumps).toBe(s0.player.jumps + 1);
  expect(s2.player.grounded).toBe(false);
  await shot(page, info, 'm1-jump');
  await pointer(page, 'pointerup', 2, L.jumpX, L.jumpY);
  // aim + throw while still holding the joystick
  await throwAt(page, s2.player.x - 9, s2.player.y, 3);
  await step(page, 2);
  const s3 = await stats(page);
  expect(s3.projectiles).toBe(1);
  await step(page, 60);
  const s4 = await stats(page);
  expect(s4.player.x).toBeGreaterThan(s2.player.x);
  await pointer(page, 'pointerup', 1, 220, 300);
  await step(page, 30);
  const s5 = await stats(page);
  await step(page, 20);
  const s6 = await stats(page);
  expect(Math.abs(s6.player.x - s5.player.x)).toBeLessThan(0.3); // stops when released
  await noErrors(page, c);
});

test('bomb every structure type', async ({ page }, info) => {
  const c = await openGame(page, 'seed=4242&manual=1');
  await start(page);
  await selectTool(page, 'bomb');
  await page.evaluate(() => (window as any).__sheep.clearCreatures());
  // this test teleports the wizard from one burning site to the next: keep him alive for it
  await page.evaluate(() => ((window as any).__sheep.game.player.god = true));
  const s0 = await stats(page);
  const kinds = new Set<string>();
  // the classic structures (on the farm)
  for (const site of s0.sites.filter((x: any) => ['hut', 'tower', 'greenhouse', 'shed', 'hay'].includes(x.kind))) {
    await page.evaluate((x) => {
      const s = (window as any).__sheep;
      s.teleportPlayer(x);
      s.game.sections.loadAt(x + 5);
    }, site.cx - 5);
    await step(page, 20);
    if (!kinds.has(site.kind)) await shot(page, info, `m1-before-${site.kind}`);
    const before = await stats(page);
    await throwAt(page, site.cx, site.y + 1.2);
    await step(page, 2);
    expect((await stats(page)).projectiles).toBe(1);
    await step(page, 91); // fuse 1.5 s
    if (!kinds.has(site.kind)) await shot(page, info, `m1-boom-${site.kind}`);
    await step(page, 60);
    const after = await stats(page);
    expect(after.explosions).toBeGreaterThan(before.explosions);
    expect(after.breaks, `breaks at ${site.kind}`).toBeGreaterThan(before.breaks);
    if (!kinds.has(site.kind)) await shot(page, info, `m1-after-${site.kind}`);
    kinds.add(site.kind);
    expect(after.bodies).toBeLessThanOrEqual(350);
  }
  for (const k of ['hut', 'tower', 'greenhouse', 'shed', 'hay']) expect(kinds.has(k)).toBe(true);
  await noErrors(page, c);
});

test('diagnostics overlay shows stats and survives a reset', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await shot(page, info, 'm1-pause-panel');
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-action="diag"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('[data-action="reset"]') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await step(page, 30);
  await page.waitForTimeout(400);
  const txt = await page.locator('.diag pre').textContent();
  expect(txt).toContain('bodies');
  expect(txt).toContain('FPS');
  await shot(page, info, 'm1-diagnostics');
  await noErrors(page, c);
});
