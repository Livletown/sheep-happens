import { test, expect, type Page } from '@playwright/test';
import { openGame, start, step, stats, shot, noErrors, pointer, selectTool, selectPotion } from './helpers';

export async function throwAt(page: Page, tx: number, ty: number, id = 3): Promise<void> {
  const { drag, cam } = await page.evaluate(({ tx, ty }) => {
    const s = (window as any).__sheep;
    const h = s.game.hand({ x: 0, y: 0 });
    const T = 0.7;
    const vx = (tx - h.x) / T, vy = (ty - h.y + 0.5 * 20 * T * T) / T;
    return { drag: { x: vx / 4.2, y: vy / 4.2 }, cam: s.camera() };
  }, { tx, ty });
  const sx = cam.w * 0.62, sy = cam.h * 0.55;
  await pointer(page, 'pointerdown', id, sx, sy);
  await pointer(page, 'pointermove', id, sx + drag.x * cam.ppm, sy - drag.y * cam.ppm);
  await pointer(page, 'pointerup', id, sx + drag.x * cam.ppm, sy - drag.y * cam.ppm);
}

const POTIONS = [
  { eff: 0, name: 'fire', after: 240 },
  { eff: 1, name: 'fungus', after: 330 },
  { eff: 2, name: 'acid', after: 180 },
  { eff: 3, name: 'water', after: 60 },
  { eff: 4, name: 'frost', after: 60 },
  { eff: 5, name: 'lightning', after: 6 },
];

test('potion selector opens and selects', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await selectTool(page, 'potion');
  await step(page, 2);
  await expect(page.locator('.potions:not(.weapons)')).toBeVisible();
  await shot(page, info, 'm2-potion-selector');
  await selectPotion(page, 4);
  expect((await stats(page)).potion).toBe(4);
  expect((await stats(page)).tool).toBe('potion');
  await expect(page.locator('.potions:not(.weapons)')).toBeHidden();
  await noErrors(page, c);
});

for (const p of POTIONS) {
  test(`throw ${p.name} potion at a hut`, async ({ page }, info) => {
    const c = await openGame(page, 'seed=31337&manual=1');
    await start(page);
    await page.evaluate(() => (window as any).__sheep.clearCreatures());
    const s0 = await stats(page);
    const hut = s0.sites.find((s: any) => s.kind === 'hut');
    expect(hut).toBeTruthy();
    await page.evaluate((x) => (window as any).__sheep.teleportPlayer(x), hut.cx - 5.5);
    await step(page, 10);
    await selectTool(page, 'potion');
    await selectPotion(page, p.eff);
    await throwAt(page, hut.cx - 0.4, hut.y + 1.6);
    let zone = false;
    for (let i = 0; i < 12 && !zone; i++) {
      await step(page, 5);
      zone = (await stats(page)).zones > 0;
    }
    expect(zone, 'zone created').toBe(true);
    await step(page, 12);
    await shot(page, info, `m2-${p.name}-zone`);
    await step(page, p.after);
    await shot(page, info, `m2-${p.name}-after`);
    const near = await page.evaluate((x) => (window as any).__sheep.objectsNear(x, 3), hut.cx);
    const affected = near.filter((o: any) => o.fx[p.eff] > 0.02 || (p.eff === 0 && o.charred) || (p.eff === 2 && o.scale < 0.99));
    // lightning only electrifies conductive or wet things; the hut is dry wood -> it may ignite the TNT/hay instead
    if (p.eff !== 5) expect(affected.length, `${p.name} affected objects`).toBeGreaterThan(0);
    await noErrors(page, c);
  });
}

test('lightning conducts through wet things and sets off TNT', async ({ page }, info) => {
  const c = await openGame(page, 'seed=31337&manual=1');
  await start(page);
  await page.evaluate(() => (window as any).__sheep.clearCreatures());
  const s0 = await stats(page);
  const site = s0.sites.find((s: any) => s.kind === 'shed');
  await page.evaluate((x) => (window as any).__sheep.teleportPlayer(x), site.cx - 5.5);
  // a TNT barrel in the metal shed (nothing explosive lies around any more: we bring it)
  await page.evaluate((site) => {
    const g = (window as any).__sheep.game;
    g.createObj('tnt', [-0.3, -0.4, 0.3, -0.4, 0.3, 0.4, -0.3, 0.4], site.cx + 0.45, site.y + 0.41, 0, 'tnt');
  }, site);
  await step(page, 10);
  const ex0 = (await stats(page)).explosions;
  await selectTool(page, 'potion');
  await selectPotion(page, 5);
  await throwAt(page, site.cx, site.y + 1.2);
  for (let i = 0; i < 8; i++) await step(page, 5);
  await shot(page, info, 'm2-lightning-shed');
  await step(page, 90);
  await shot(page, info, 'm2-lightning-shed-after');
  // the metal shed conducts to the TNT barrel inside
  expect((await stats(page)).explosions).toBeGreaterThan(ex0);
  await noErrors(page, c);
});
