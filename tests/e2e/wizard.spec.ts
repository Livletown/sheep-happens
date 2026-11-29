import { test, expect, type Page } from '@playwright/test';
import { openGame, start, step, stats, shot, noErrors, pointer, selectTool } from './helpers';

/** Read one canvas pixel at CSS coordinates (x, y). */
async function pixel(page: Page, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(([x, y]) => {
    const r = (window as any).__sheep.app.renderer;
    const d = r.ctx.getImageData(Math.round(x * r.k), Math.round(y * r.k), 1, 1).data;
    return [d[0], d[1], d[2]] as [number, number, number];
  }, [x, y] as const);
}

test('reset world: the ground you see is the ground you stand on (tiles redrawn)', async ({ page }, info) => {
  const c = await openGame(page, 'seed=111&manual=1');
  await start(page);
  // look at a hilly place in the first world so its tiles get cached
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.clearCreatures();
    s.teleportPlayer(45);
  });
  await step(page, 10);
  await page.evaluate(() => (window as any).__sheep.reset(222));
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.clearCreatures();
    s.teleportPlayer(45);
  });
  await step(page, 10);
  await shot(page, info, 'wiz-reset-ground');
  // sample columns away from objects: just above the real surface is sky, just below is ground
  const cols = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game, cam = s.camera();
    const out: { sx: number; above: number; below: number }[] = [];
    // (the right-hand side of the screen holds the round DOOR / DRIVE and jump buttons)
    for (let px = 60; px < cam.w - 260; px += 20) {
      const wx = (px - cam.w / 2) / cam.ppm + cam.x;
      if (g.objs.some((o: any) => Math.abs(o.x - wx) < o.radius + 0.6)) continue;
      if (Math.abs(g.player.x - wx) < 1) continue;
      // mid-plane props (trees, carts...) stand just behind the ground line
      if (g.backdrop.items.some((it: any) => it.layer === 'mid' && Math.abs(it.x - wx) < it.w / 2 + 0.6)) continue;
      // building doors (brown wood) and shop signs at street level
      if (g.backdrop.items.some((it: any) => it.layer === 'far' && Math.abs(it.doorX - wx) < 1.2)) continue;
      if (Math.abs(g.terrain.slopeAt(wx - 0.5)) > 0.4 || Math.abs(g.terrain.slopeAt(wx + 0.5)) > 0.4) continue; // steep ledge sides
      const gy = g.terrain.groundAt(wx);
      out.push({ sx: px, above: s.toScreen(wx, gy + 0.9).y, below: s.toScreen(wx, gy - 0.7).y });
    }
    return out;
  });
  expect(cols.length).toBeGreaterThanOrEqual(4);
  for (const col of cols) {
    if (col.above < 70 || col.below > 400) continue;
    const a = await pixel(page, col.sx, col.above);
    const b = await pixel(page, col.sx, col.below);
    // above the surface: the town behind (never the dirt colour); below: dirt
    const dirt = (p: [number, number, number]) => Math.abs(p[0] - 154) + Math.abs(p[1] - 107) + Math.abs(p[2] - 67);
    expect(dirt(a), `not dirt above the surface at x=${col.sx} rgb=${a.join(",")}`).toBeGreaterThan(12); // the dirt is one flat colour
    // below: earth (farm) or the road's gravel (town), never sky
    expect(b[2] - b[0], `ground below the surface at x=${col.sx}`).toBeLessThan(10);
    expect(b[0] + b[1] + b[2], `ground below the surface at x=${col.sx}`).toBeLessThan(560);
  }
  await noErrors(page, c);
});

test('the mushroom wizard and his tools', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.clearCreatures();
    s.teleportPlayer(8);
    s.zoom(3);
  });
  await step(page, 20);
  await shot(page, info, 'wiz-player');
  for (const w of [0, 1, 2, 3, 4]) {
    await page.evaluate((w) => {
      const g = (window as any).__sheep.game;
      g.setTool('weapon');
      g.weapons.weapon = w;
      g.triggerDown(g.player.x + 4, g.player.y + 0.5);
    }, w);
    await step(page, 3);
    await shot(page, info, `wiz-weapon-${w}`);
    await page.evaluate(() => (window as any).__sheep.game.triggerUp());
  }
  await page.evaluate(() => (window as any).__sheep.zoom(1));
  await noErrors(page, c);
});

test('weapon selector and shooting with the finger (pistol breaks glass)', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(6);
    const gy = g.terrain.groundAt(11);
    g.createObj('glass', [-0.45, -0.6, 0.45, -0.6, 0.45, 0.6, -0.45, 0.6], 11, gy + 0.62, 0, 'crate');
  });
  await step(page, 20);
  await selectTool(page, 'weapon');
  await step(page, 1);
  await expect(page.locator('.potions.weapons')).toBeVisible();
  await shot(page, info, 'wiz-weapon-selector');
  await page.evaluate(() => {
    const b = document.querySelector('[data-weapon="1"]')!;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 52 }));
  });
  expect((await stats(page)).tool).toBe('weapon');
  const b0 = (await stats(page)).breaks;
  // the camera eases towards the player in real time: let it settle before aiming on screen
  await page.waitForTimeout(1200);
  const target = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    const o = g.objs.find((x: any) => x.mat.id === 'glass' && Math.abs(x.x - 11) < 0.5);
    return s.toScreen(o.x, o.y);
  });
  await pointer(page, 'pointerdown', 4, target.x, target.y);
  await step(page, 4);
  await shot(page, info, 'wiz-pistol-shot');
  await pointer(page, 'pointerup', 4, target.x, target.y);
  await step(page, 4);
  expect((await stats(page)).breaks).toBeGreaterThan(b0);
  await noErrors(page, c);
});

test('six mushroom potions, each with its own look', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(5);
    const box = [-0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4];
    for (let i = 0; i < 6; i++) {
      const x = 7.5 + i * 1.3;
      const o = g.createObj('wood', box, x, g.terrain.groundAt(x) + 0.42, 0, 'crate', { structure: true });
      o.fx.strain = i;
      o.fx.v[1] = 0.8;
    }
    const kinds = ['villager', 'sheep', 'cow', 'chicken', 'villager', 'sheep'];
    for (let i = 0; i < 6; i++) {
      const cr = g.creatures.spawn(kinds[i], 15 + i * 1.6, 0);
      cr.fx.strain = i;
      cr.fx.v[1] = 0.55;
      cr.wanderT = 1e9;
    }
    s.zoom(1.6);
  });
  await step(page, 50);
  await shot(page, info, 'wiz-fungi-objects');
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.teleportPlayer(18);
    s.zoom(1.6);
  });
  await step(page, 10);
  await shot(page, info, 'wiz-fungi-creatures');
  await page.evaluate(() => (window as any).__sheep.zoom(1));
  await noErrors(page, c);
});

test('the ground keeps traces: crater, scorch, ash, puddle, ice, ink, litter', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  const r = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(4);
    g.explode(9, g.terrain.groundAt(9) + 0.3, 1, 4.2);
    g.ground.add('ash', 12, 13, 0.6);
    g.ground.add('wet', 13.2, 14, 0.8);
    g.ground.add('ice', 14.2, 15, 0.7);
    g.ground.add('ink', 15.2, 15.8, 0.6);
    g.ground.add('glass', 16, 16.4, 0.6);
    for (let k = 0; k < 6; k++) g.ground.deposit(10.6 + k * 0.1, 3, 0);
    s.zoom(1.8);
    return { crater: g.ground.crater[g.ground.cell(9)] };
  });
  expect(r.crater).toBeGreaterThan(0.3);
  await step(page, 40);
  await shot(page, info, 'wiz-ground-traces');
  await page.evaluate(() => (window as any).__sheep.zoom(1));
  await noErrors(page, c);
});

test('wanted: explosions bring the police (stars on screen), and they come for you', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    s.teleportPlayer(8);
    g.wanted.add(75);
    g.stealth.seen(8);
    const cop = g.creatures.spawn('police', 13, 0);
    cop.enteringFrom = 0;
  });
  await step(page, 120);
  const st = await page.evaluate(() => {
    const g = (window as any).__sheep.game;
    return { stars: g.wanted.stars, cops: g.creatures.list.filter((c: any) => c.type === 'police').length, shots: g.weapons.shots };
  });
  expect(st.stars).toBeGreaterThanOrEqual(2);
  expect(st.cops).toBeGreaterThan(0);
  await shot(page, info, 'wiz-police');
  await noErrors(page, c);
});

test('the hammer hits things on the left too (tap left of the wizard while facing right)', async ({ page }, info) => {
  const c = await openGame(page);
  await start(page);
  const setup = await page.evaluate(() => {
    const s = (window as any).__sheep, g = s.game;
    s.clearCreatures();
    // a flat spot away from the arena edges, cleared of everything within 7 m (no TNT nearby)
    let x = 40;
    for (let cx = 25; cx < 80; cx += 0.5) {
      if (Math.abs(g.terrain.groundAt(cx - 3) - g.terrain.groundAt(cx + 3)) < 0.15) { x = cx; break; }
    }
    for (const o of g.objs.slice()) if (Math.abs(o.x - x) < 7) g.removeObj(o);
    g.compactObjs();
    s.teleportPlayer(x);
    g.player.facing = 1;
    const gy = g.terrain.groundAt(x - 1.8);
    const o = g.createObj('wood', [-0.35, -0.35, 0.35, -0.35, 0.35, 0.35, -0.35, 0.35], x - 1.8, gy + 0.37, 0, 'crate', { structure: true });
    return { id: o.id };
  });
  await selectTool(page, 'hammer');
  await step(page, 20);
  // the camera eases in real time: let it settle before tapping on screen
  await page.waitForTimeout(1200);
  const t = await page.evaluate((id) => {
    const s = (window as any).__sheep, g = s.game;
    const o = g.objs.find((k: any) => k.id === id);
    return { ...s.toScreen(o.x, o.y), x0: o.x, w: s.camera().w };
  }, setup.id);
  expect(t.x, 'the crate must be outside the joystick zone').toBeGreaterThan(t.w / 3);
  await pointer(page, 'pointerdown', 5, t.x, t.y);
  await pointer(page, 'pointerup', 5, t.x, t.y);
  await step(page, 40);
  await shot(page, info, 'wiz-hammer-left');
  const after = await page.evaluate((id) => {
    const g = (window as any).__sheep.game;
    const o = g.objs.find((k: any) => k.id === id);
    return { alive: !!o, x: o ? o.x : 0, breaks: g.stats.breaks, swingDx: g.swing.dx, explosions: g.stats.explosions };
  }, setup.id);
  expect(after.swingDx).toBeLessThan(0);
  expect(after.explosions, 'nothing else should have moved it').toBe(0);
  // knocked away to the left, or smashed
  expect(!after.alive || after.x < t.x0 - 0.3).toBe(true);
  await noErrors(page, c);
});
