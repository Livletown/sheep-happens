import { test, expect } from '@playwright/test';
import { openGame, start, step, stats, shot, noErrors, pointer } from './helpers';

const SOUNDS = ['explosion', 'glass', 'wood', 'stone', 'metal', 'soft', 'bleat', 'cluck', 'moo', 'waaah', 'toot', 'sizzle', 'zap', 'splash', 'throw', 'hammer', 'whoosh', 'pop', 'bounce', 'grab', 'fling', 'spore', 'freeze', 'scream'];

test('synthesised audio: every sound plays without errors; mute works', async ({ page }) => {
  const c = await openGame(page);
  await start(page); // first gesture starts the AudioContext
  const res = await page.evaluate(async (names) => {
    const a = (window as any).__sheep.app.audio;
    a.start();
    const ctx = a.ctx as AudioContext | null;
    // CI machines may have no audio device: resume() can stay pending forever there
    if (ctx) await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
    const before = a.played;
    for (const n of names) a.play(n, 0.3, 0);
    return { ok: !!ctx, failed: a.failed, played: a.played - before, state: ctx?.state };
  }, SOUNDS);
  expect(res.failed).toBe(false);
  expect(res.ok).toBe(true);
  expect(res.played).toBe(SOUNDS.length);
  // mute via the pause panel
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  await page.locator('.pbtn', { hasText: 'Sound: on' }).dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Sound: on' }).dispatchEvent('pointerup');
  expect(await page.evaluate(() => (window as any).__sheep.app.audio.muted)).toBe(true);
  await page.waitForTimeout(600); // let scheduled voices finish
  await noErrors(page, c);
});

test('game keeps running if Web Audio is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).AudioContext = undefined;
    (window as any).webkitAudioContext = undefined;
  });
  const c = await openGame(page, 'seed=5');
  await start(page);
  await page.waitForTimeout(800);
  const s = await stats(page);
  expect(s.time).toBeGreaterThan(0.3);
  expect(await page.evaluate(() => (window as any).__sheep.app.audio.failed)).toBe(true);
  await noErrors(page, c);
});

test('portrait shows the rotate overlay; landscape hides it; resize keeps the canvas sharp', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.setViewportSize({ width: 412, height: 860 });
  await page.waitForTimeout(300);
  await expect(page.locator('.rotate')).toBeVisible();
  await shot(page, info, 'm5-portrait');
  await page.setViewportSize({ width: 800, height: 360 });
  await page.waitForTimeout(300);
  await expect(page.locator('.rotate')).toBeHidden();
  const dims = await page.evaluate(() => {
    const cv = document.getElementById('game') as HTMLCanvasElement;
    return { w: cv.width, h: cv.height, cw: cv.clientWidth, ch: cv.clientHeight, dpr: devicePixelRatio };
  });
  expect(dims.cw).toBe(800);
  expect(dims.ch).toBe(360);
  expect(dims.w).toBe(Math.round(800 * Math.min(dims.dpr, 1.75)));
  await step(page, 10);
  await shot(page, info, 'm5-resized');
  await noErrors(page, c);
});

test('pauses when the tab is hidden and does not simulate the elapsed time on return', async ({ page }) => {
  const c = await openGame(page, 'seed=9');
  await start(page);
  await page.waitForTimeout(500);
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  const t0 = (await stats(page)).time;
  await page.waitForTimeout(1500);
  const t1 = (await stats(page)).time;
  expect(t1 - t0).toBeLessThan(0.05);
  await hide(false);
  await page.waitForTimeout(100);
  const t2 = (await stats(page)).time;
  expect(t2 - t1).toBeLessThan(0.5); // no catch-up burst
  await page.waitForTimeout(600);
  expect((await stats(page)).time).toBeGreaterThan(t2 + 0.2);
  await noErrors(page, c);
});

test('pause panel stops the simulation; chaos meter toggles; combo pop-up renders', async ({ page }, info) => {
  const c = await openGame(page, 'seed=9');
  await start(page);
  await page.evaluate(() => ['pointerdown', 'pointerup'].forEach((ty) => (document.querySelector('.btn.pause') as HTMLElement).dispatchEvent(new PointerEvent(ty, { bubbles: true }))));
  const t0 = (await stats(page)).time;
  await page.waitForTimeout(600);
  expect((await stats(page)).time - t0).toBeLessThan(0.05);
  await expect(page.locator('.panel')).toBeVisible();
  await page.locator('.pbtn', { hasText: 'Chaos meter: on' }).dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Chaos meter: on' }).dispatchEvent('pointerup');
  expect(await page.evaluate(() => (window as any).__sheep.app.input.ui.chaosVisible)).toBe(false);
  await page.locator('.pbtn', { hasText: 'Resume' }).dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Resume' }).dispatchEvent('pointerup');
  await expect(page.locator('.panel')).toBeHidden();
  await page.locator('.btn.pause').dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Chaos meter: off' }).dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Chaos meter: off' }).dispatchEvent('pointerup');
  await page.locator('.pbtn', { hasText: 'Resume' }).dispatchEvent('pointerdown');
  await page.locator('.pbtn', { hasText: 'Resume' }).dispatchEvent('pointerup');
  // combo: kill three sheep at once
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.setManual(true);
    s.clearCreatures();
    const g = s.game;
    const x = g.player.x;
    const ids = [x + 3, x + 4.5, x + 6].map((xx: number) => s.spawnCreature('sheep', xx));
    s.step(30);
    for (const id of ids) s.killCreature(id, 'impact');
  });
  await step(page, 10);
  await shot(page, info, 'm5-combo');
  const popups = await page.evaluate(() => (window as any).__sheep.game.popups.list.filter((p: any) => p.active).map((p: any) => p.text));
  expect(popups).toContain('SHEEP ×3!');
  await noErrors(page, c);
});

test('PWA: manifest and service worker are served and valid', async ({ page, request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('fullscreen');
  expect(m.orientation).toBe('landscape');
  expect(m.icons.length).toBeGreaterThan(0);
  for (const ic of m.icons) expect((await request.get('/' + ic.src)).status()).toBe(200);
  const sw = await (await request.get('/sw.js')).text();
  expect(sw).toContain('caches.open');
  // the service worker script parses
  const c = await openGame(page);
  const ok = await page.evaluate((src) => {
    try {
      new Function(src);
      return true;
    } catch {
      return false;
    }
  }, sw);
  expect(ok).toBe(true);
  // no network requests at runtime besides the page itself (everything inlined)
  const reqs: string[] = [];
  page.on('request', (r) => reqs.push(r.url()));
  await start(page);
  await step(page, 30);
  expect(reqs.filter((u) => !u.startsWith('http://localhost:4173'))).toEqual([]);
  await noErrors(page, c);
});

test('multi-touch: run with the left thumb while aiming and throwing with the right', async ({ page }) => {
  const c = await openGame(page);
  await start(page);
  await pointer(page, 'pointerdown', 1, 150, 300);
  await pointer(page, 'pointermove', 1, 230, 300);
  const x0 = (await stats(page)).player.x;
  await pointer(page, 'pointerdown', 2, 600, 200);
  await pointer(page, 'pointermove', 2, 660, 150);
  await step(page, 20);
  expect(await page.evaluate(() => (window as any).__sheep.game.aimActive)).toBe(true);
  await pointer(page, 'pointerup', 2, 660, 150);
  await step(page, 20);
  const s = await stats(page);
  expect(s.player.x).toBeGreaterThan(x0 + 1);
  expect(s.projectiles + s.explosions).toBeGreaterThan(0);
  await pointer(page, 'pointerup', 1, 230, 300);
  await noErrors(page, c);
});
