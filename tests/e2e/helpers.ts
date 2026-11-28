import { expect, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';

export interface Collected {
  errors: string[];
}

/** Open the game, collect console errors / page errors. */
export async function openGame(page: Page, query = 'seed=12345&manual=1'): Promise<Collected> {
  const c: Collected = { errors: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') c.errors.push('console: ' + m.text());
  });
  page.on('pageerror', (e) => c.errors.push('pageerror: ' + e.message));
  // everything unlocked unless the test is about exploring
  const q = query.includes('explore') ? query : query + '&all=1';
  await page.goto('/index.html?' + q);
  await page.waitForFunction(() => document.body.classList.contains('ready') && !!(window as any).__sheep, null, { timeout: 30_000 });
  return c;
}

/** Synthetic pointer events (work identically on Chromium and Firefox, support multi-touch ids). */
export async function pointer(page: Page, type: 'pointerdown' | 'pointermove' | 'pointerup', id: number, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([type, id, x, y]) => {
      const el = document.getElementById('game')!;
      el.dispatchEvent(new PointerEvent(type as string, { pointerId: id as number, pointerType: 'touch', isPrimary: id === 1, clientX: x as number, clientY: y as number, bubbles: true, cancelable: true, pressure: type === 'pointerup' ? 0 : 0.5 }));
      // let one frame run so the input layer maps the pointer state (as in a real browser)
      return new Promise((r) => requestAnimationFrame(() => r(null)));
    },
    [type, id, x, y] as const,
  );
}

export async function step(page: Page, n: number): Promise<void> {
  // step in chunks and let the page render between them
  for (let done = 0; done < n; done += 30) {
    const k = Math.min(30, n - done);
    await page.evaluate((k) => (window as any).__sheep.step(k), k);
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export async function stats(page: Page): Promise<any> {
  return page.evaluate(() => (window as any).__sheep.stats());
}

export async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const dir = `test-results/screens/${info.project.name}`;
  mkdirSync(dir, { recursive: true });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: `${dir}/${name}.png` });
}

/** Tap to dismiss the start overlay without starting fullscreen (manual mode skips fullscreen). */
export async function start(page: Page): Promise<void> {
  await pointer(page, 'pointerdown', 9, 600, 200);
  await pointer(page, 'pointerup', 9, 600, 200);
}

export async function noErrors(page: Page, c: Collected): Promise<void> {
  const inGame = await page.evaluate(() => (window as any).__sheep.errors);
  expect(c.errors, 'console errors').toEqual([]);
  expect(inGame.count, 'window.onerror count: ' + inGame.last).toBe(0);
  const s = await stats(page);
  expect(s.finite).toBeNull();
  expect(s.bodies).toBe(s.rapierBodies);
}

/** Select a tool via the DOM top bar. */
export async function selectTool(page: Page, tool: string): Promise<void> {
  await page.evaluate((tool) => {
    const b = document.querySelector(`[data-tool="${tool}"]`)!;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 50 }));
  }, tool);
}
export async function selectPotion(page: Page, eff: number): Promise<void> {
  await page.evaluate((eff) => {
    const b = document.querySelector(`[data-potion="${eff}"]`)!;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 51 }));
  }, eff);
}
