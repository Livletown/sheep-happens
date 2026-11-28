import { test, expect } from '@playwright/test';
import { openGame, start, step, shot, noErrors } from './helpers';

const TYPES = ['villager', 'sheep', 'chicken', 'cow'] as const;
const KINDS = [
  { kind: 'elec', at: 2 },
  { kind: 'frozen', at: 6 },
  { kind: 'acid', at: 40 },
  { kind: 'fungus', at: 30 },
  { kind: 'fire', at: 50 },
  { kind: 'impact', at: 45 },
] as const;

test('all creature types alive, with effects on them', async ({ page }, info) => {
  const c = await openGame(page, 'seed=2024&manual=1');
  await start(page);
  await page.evaluate(() => {
    const s = (window as any).__sheep;
    s.clearCreatures();
    s.teleportPlayer(6);
  });
  await step(page, 5);
  const ids = await page.evaluate(() => {
    const s = (window as any).__sheep;
    return ['villager', 'sheep', 'chicken', 'cow'].map((t, i) => s.spawnCreature(t, 9 + i * 2.4));
  });
  await step(page, 60);
  await shot(page, info, 'm4-creatures');
  // fungus on the villager, frost on the cow, water on the sheep, fire on the chicken
  await page.evaluate((ids) => {
    const s = (window as any).__sheep;
    const pos = (id: number) => s.creature(id);
    const a = pos(ids[0]);
    s.applyEffectNear(a.x, a.y, 0.6, 1, 0.55);
    const d = pos(ids[3]);
    s.applyEffectNear(d.x, d.y, 1, 4, 1);
    const b = pos(ids[1]);
    s.applyEffectNear(b.x, b.y, 0.6, 3, 1);
    const ch = pos(ids[2]);
    s.applyEffectNear(ch.x, ch.y, 0.4, 0, 0.6);
  }, ids);
  await step(page, 30);
  await shot(page, info, 'm4-creature-effects');
  await noErrors(page, c);
});

for (const type of TYPES) {
  test(`${type}: every effect-specific death`, async ({ page }, info) => {
    const c = await openGame(page, 'seed=2024&manual=1');
    await start(page);
    for (const k of KINDS) {
      await page.evaluate(() => {
        const s = (window as any).__sheep;
        s.clearCreatures();
        s.game.creatures.policeEnabled = false; // only this one creature dies here
        s.teleportPlayer(5);
      });
      await step(page, 5);
      const id = await page.evaluate((t) => (window as any).__sheep.spawnCreature(t, 9), type);
      expect(id).toBeGreaterThan(0);
      await step(page, 40);
      const d0 = (await page.evaluate(() => (window as any).__sheep.stats())).deaths;
      await page.evaluate(({ id, kind }) => (window as any).__sheep.killCreature(id, kind), { id, kind: k.kind });
      await step(page, k.at);
      await shot(page, info, `m4-${type}-${k.kind}`);
      const st = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
      if (st) expect(st.dead || st.state === 'burnRun').toBe(true);
      await step(page, 380);
      expect((await page.evaluate(() => (window as any).__sheep.stats())).deaths).toBe(d0 + 1);
      const gone = await page.evaluate((id) => (window as any).__sheep.creature(id), id);
      expect(gone === null || gone.alive === false).toBe(true);
      if (k.kind === 'frozen' || k.kind === 'fungus') await shot(page, info, `m4-${type}-${k.kind}-after`);
    }
    await noErrors(page, c);
  });
}
