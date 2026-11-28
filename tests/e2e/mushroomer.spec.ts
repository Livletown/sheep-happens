import { test, expect, type Page } from '@playwright/test';
import { openGame, start, step, shot, noErrors, pointer, selectTool } from './helpers';

/** Clear a flat spot and put the wizard there; returns its x. */
async function flatSpot(page: Page): Promise<number> {
  return page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    let x = 40;
    for (let cx = 25; cx < 80; cx += 0.5) {
      if (Math.abs(g.terrain.groundAt(cx - 4) - g.terrain.groundAt(cx + 4)) < 0.15) {
        x = cx;
        break;
      }
    }
    for (const o of g.objs.slice()) if (Math.abs(o.x - x) < 9) g.removeObj(o);
    g.compactObjs();
    s.teleportPlayer(x);
    g.player.facing = 1;
    return x;
  });
}

test('the sword cuts a cop on the LEFT in half (blood, two halves)', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  const x = await flatSpot(page);
  await selectTool(page, 'weapon');
  const id = await page.evaluate((x) => {
    const s = (window as any).__sheep, g = s.game;
    g.weapons.weapon = 0; // sword
    g.creatures.policeEnabled = false;
    return s.spawnCreature('police', x - 1.3);
  }, x);
  await step(page, 30);
  await page.waitForTimeout(1200); // camera settles
  const t = await page.evaluate((id) => {
    const s = (window as any).__sheep, cr = s.creature(id);
    return { ...s.toScreen(cr.x, cr.y), w: s.camera().w, h: s.camera().h };
  }, id);
  expect(t.x).toBeLessThan(t.w / 2); // on his left
  await pointer(page, 'pointerdown', 5, t.x, t.y);
  await step(page, 2);
  await pointer(page, 'pointerup', 5, t.x, t.y);
  await step(page, 25);
  await shot(page, info, 'mush-sword-sliced');
  const r = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    return { halves: g.objs.filter((o: any) => o.alive && o.statue && o.statue.kind === 'corpse').length, facing: g.player.facing };
  });
  expect(r.halves).toBe(2);
  expect(r.facing).toBe(-1);
  await step(page, 120);
  await shot(page, info, 'mush-sword-blood');
  expect(await page.evaluate(() => (window as any).__sheep.game.ground.total('blood'))).toBeGreaterThan(0.1);
  await noErrors(page, c);
});

test('the AK-47 kills a cop; the wizard dies in his own fire and sprouts back', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  const x = await flatSpot(page);
  await selectTool(page, 'weapon');
  const id = await page.evaluate((x) => {
    const s = (window as any).__sheep, g = s.game;
    g.weapons.weapon = 2; // AK-47
    g.creatures.policeEnabled = false;
    const id = s.spawnCreature('police', x + 4);
    // no tackles / handcuffs in this test: it is about the rifle
    const cop = g.creatures.list.find((k: any) => k.id === id);
    if (cop) {
      cop.tackleCd = 1e9;
      cop.batonCd = 1e9;
    }
    return id;
  }, x);
  await step(page, 30);
  await page.waitForTimeout(1200);
  const t = await page.evaluate((id) => {
    const s = (window as any).__sheep, cr = s.creature(id);
    return s.toScreen(cr.x, cr.y);
  }, id);
  await pointer(page, 'pointerdown', 6, t.x, t.y);
  // keep the sights on him (a wounded cop staggers and runs)
  for (let k = 0; k < 10; k++) {
    await step(page, 12);
    const p = await page.evaluate((id) => {
      const s = (window as any).__sheep, cr = s.creature(id);
      return cr && !cr.dead ? s.toScreen(cr.x, cr.y) : null;
    }, id);
    if (!p) break;
    await pointer(page, 'pointermove', 6, p.x, p.y);
  }
  await pointer(page, 'pointerup', 6, t.x, t.y);
  await step(page, 10);
  await shot(page, info, 'mush-ak-cop');
  const cop = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
  expect(cop === null || cop.dead).toBe(true);
  // now set the wizard on fire and keep him burning
  for (let i = 0; i < 30; i++) {
    const gone = await page.evaluate(() => {
      const p = (window as any).__sheep.game.player;
      p.ignite();
      return p.dead;
    });
    if (gone) break;
    await step(page, 30);
  }
  const dead = await page.evaluate(() => {
    const p = (window as any).__sheep.game.player;
    return { dead: p.dead, kind: p.deathKind };
  });
  expect(dead.dead).toBe(true);
  expect(dead.kind).toBe('fire');
  await shot(page, info, 'mush-wizard-dead');
  await step(page, 200);
  await shot(page, info, 'mush-wizard-sprouted');
  expect(await page.evaluate(() => (window as any).__sheep.game.player.dead)).toBe(false);
  await noErrors(page, c);
});

test('the town reacts: fire, rot, frost; a blast guts a building but it stays up, and fells a tree', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => (window as any).__sheep.clearCreatures());
  const xs = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const houses = g.backdrop.items.filter((i: any) => i.kind === 'building' && i.x > 15 && i.x < 85);
    const h = houses[1] ?? houses[0];
    s.teleportPlayer(h.x + 1);
    // around it: one neighbour burning, the house rotting and fruiting, a tree frosted
    const near = g.backdrop.items.filter((i: any) => Math.abs(i.x - h.x) < 14);
    h.rot = 0.75;
    h.shroom = 0.8;
    h.strain = 0;
    for (const it of near) {
      if (it === h) continue;
      if (it.kind === 'tree') it.frost = 0.8;
      else it.fire = 0.9;
    }
    const tree = near.find((i: any) => i.kind === 'tree');
    if (tree) {
      tree.fire = 0.9;
      tree.burnt = 0.5;
    }
    const t = g.backdrop.items.find((i: any) => i.kind === 'tree' && !i.ruined);
    return { hx: h.x, base: h.base, tx: t.x, tb: t.base };
  });
  await step(page, 30);
  await page.waitForTimeout(1200);
  await shot(page, info, 'mush-backdrop-states');
  // two big bombs in front of the house flatten it
  await page.evaluate((p) => {
    const g = (window as any).__sheep.game;
    for (let k = 0; k < 12; k++) g.backdrop.blast(p.hx, p.base + 0.5, 5, 1.35); // buildings are tough
    for (let k = 0; k < 6; k++) g.backdrop.blast(p.tx, p.tb + 0.5, 5, 1.35);
  }, xs);
  await step(page, 90);
  await shot(page, info, 'mush-backdrop-blast');
  const h = await page.evaluate((p) => {
    const items = (window as any).__sheep.game.backdrop.items;
    const b = items.find((i: any) => i.x === p.hx), t = items.find((i: any) => i.x === p.tx);
    return { ruined: b.ruined, damage: b.damage, broken: b.broken, tree: t.ruined };
  }, xs);
  expect(h.damage).toBeGreaterThan(0.9);
  expect(h.ruined).toBe(false); // buildings never fall: they keep hiding the horizon
  expect(h.broken).not.toBe(0);
  expect(h.tree).toBe(true);
  await noErrors(page, c);
});

test('acid dissolves a crate into a heap of powder', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  const x = await flatSpot(page);
  await page.evaluate((x) => {
    const g = (window as any).__sheep.game;
    const gy = g.terrain.groundAt(x + 2);
    for (let k = 0; k < 3; k++) g.createObj('wood', [-0.35, -0.35, 0.35, -0.35, 0.35, 0.35, -0.35, 0.35], x + 2 + k * 0.8, gy + 0.37, 0, 'crate');
  }, x);
  for (let i = 0; i < 40; i++) {
    await page.evaluate((x) => {
      const g = (window as any).__sheep.game;
      for (const o of g.objs) if (o.alive && Math.abs(o.x - x - 2.8) < 3) o.fx.v[2] = 1; // ACID
    }, x);
    await step(page, 30);
  }
  await step(page, 90);
  await page.evaluate(() => (window as any).__sheep.zoom(2));
  await step(page, 5);
  await shot(page, info, 'mush-acid-powder');
  expect(await page.evaluate(() => (window as any).__sheep.game.ground.total('powder'))).toBeGreaterThan(0.3);
  await noErrors(page, c);
});
