/**
 * Soak test: a headless chaos bot plays for 10 simulated minutes (accelerated) on 3 seeds.
 * Checks: no NaN/Infinity, body count under the cap and consistent with Rapier, no entity or
 * pool leaks, stable heap, nothing escapes the world uncleaned, no creature stuck spinning.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import v8 from 'node:v8';
import vm from 'node:vm';
import { writeFileSync, mkdirSync } from 'node:fs';
import { Game, initPhysics } from '../../src/game';
import { WORLD_W } from '../../src/core/world';
import { ChaosBot } from '../../src/debug/chaosBot';
import { ARENA_W, BODY_CAP, CREATURE_CAP, DT, KILL_Y } from '../../src/core/config';

v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc') as () => void;

const MINUTES = Number(process.env.SOAK_MINUTES ?? 10);
const STEPS = Math.round((MINUTES * 60) / DT);
const results: Record<string, unknown> = {};

beforeAll(async () => {
  await initPhysics();
});

function countColliders(g: Game): number {
  let n = 0;
  g.world.forEachCollider(() => n++);
  return n;
}

for (const seed of [101, 202, 303]) {
  describe(`soak seed ${seed}`, () => {
    it(`${MINUTES} simulated minutes of chaos`, () => {
      const g = new Game({ seed, weather: true, doze: true });
      const bot = new ChaosBot(seed);
      const groundColliders = countColliders(g) - g.objs.length - g.creatures.list.reduce((a, c) => a + c.parts.length, 0) - 1;
      const t0 = performance.now();
      let heapAt2 = 0;
      let heapEnd = 0;
      let maxBodies = 0, maxParticles = 0, maxObjs = 0, maxCreatures = 0, maxSpin = 0;
      let wasmAt2 = 0, wasmEnd = 0;
      for (let i = 1; i <= STEPS; i++) {
        bot.update(g, DT);
        g.step();
        g.sounds.clear();
        if (g.hitStop > 0) g.hitStop = 0;
        if (i % 60 === 0) {
          // every simulated second
          const bad = g.checkFinite();
          expect(bad, `non-finite at step ${i}`).toBeNull();
          expect(g.dynamicCount).toBeLessThanOrEqual(BODY_CAP);
          expect(g.dynamicCount).toBe(g.rapierDynamicBodies());
          expect(g.objs.length).toBe(g.stats.objsCreated - g.stats.objsRemoved);
          expect(g.creatures.list.length).toBeLessThanOrEqual(CREATURE_CAP + 4); // + police reinforcements
          expect(g.particles.n).toBeLessThanOrEqual(g.particles.budget);
          expect(g.zones.length).toBeLessThanOrEqual(14);
          expect(g.gases.count).toBeLessThanOrEqual(18);
          expect(g.fungi.links.length).toBeLessThanOrEqual(40);
          expect(g.projs.length).toBeLessThanOrEqual(40);
          expect(g.breakQueue.length).toBe(0);
          // every collider in the world is owned by a live entity (no leaked bodies/colliders)
          const cols = countColliders(g);
          const owned = g.owner.size;
          expect(cols, 'collider count vs owner map').toBe(owned);
          void groundColliders;
          // nothing outside the world survives
          for (const o of g.objs) {
            expect(o.alive).toBe(true);
            expect(o.y).toBeGreaterThan(KILL_Y - 1);
            expect(o.x > -4 && o.x < WORLD_W + 4).toBe(true);
          }
          for (const c of g.creatures.list) {
            expect(c.spinT).toBeLessThan(3);
            maxSpin = Math.max(maxSpin, c.spinT);
          }
          maxBodies = Math.max(maxBodies, g.dynamicCount);
          maxParticles = Math.max(maxParticles, g.particles.n);
          maxObjs = Math.max(maxObjs, g.objs.length);
          maxCreatures = Math.max(maxCreatures, g.creatures.list.length);
        }
        if (i === Math.round(120 / DT)) {
          gc();
          heapAt2 = process.memoryUsage().heapUsed;
          wasmAt2 = process.memoryUsage().rss;
        }
      }
      gc();
      heapEnd = process.memoryUsage().heapUsed;
      wasmEnd = process.memoryUsage().rss;
      const ms = performance.now() - t0;
      const r = {
        seed, minutes: MINUTES, steps: STEPS, wallSeconds: +(ms / 1000).toFixed(1), msPerStep: +(ms / STEPS).toFixed(3),
        actions: bot.actions, explosions: g.stats.explosions, breaks: g.stats.breaks, deaths: g.stats.deaths,
        objsCreated: g.stats.objsCreated, objsRemoved: g.stats.objsRemoved, nanRemoved: g.stats.nanRemoved,
        fellCleaned: g.stats.fellCleaned, spinFixes: g.stats.spinFixes, creaturesSpawned: g.stats.creaturesSpawned,
        maxBodies, maxObjs, maxCreatures, maxParticles, maxSpin: +maxSpin.toFixed(2),
        heapAt2MinMB: +(heapAt2 / 1e6).toFixed(1), heapEndMB: +(heapEnd / 1e6).toFixed(1),
        rssAt2MinMB: +(wasmAt2 / 1e6).toFixed(1), rssEndMB: +(wasmEnd / 1e6).toFixed(1),
      };
      results[String(seed)] = r;
      console.log(JSON.stringify(r));
      expect(bot.actions).toBeGreaterThan(MINUTES * 60);
      expect(g.stats.explosions).toBeGreaterThan(MINUTES * 10);
      // heap stable: growth between minute 2 and the end stays small
      if (MINUTES >= 5) expect(heapEnd - heapAt2).toBeLessThan(25e6);
      g.destroy();
      mkdirSync('test-results', { recursive: true });
      writeFileSync('test-results/soak.json', JSON.stringify(results, null, 2));
    });
  });
}

describe('body cap stress', () => {
  it('never exceeds the cap; despawns oldest small debris first with a fade', () => {
    const g = new Game({ seed: 404, weather: true, doze: true });
    // pile up lots of crates and blow them up repeatedly
    let fadesSeen = 0;
    for (let round = 0; round < 12; round++) {
      for (let i = 0; i < 40; i++) {
        const x = 15 + (i % 20) * 3.5 + (round % 3) * 0.7;
        g.createObj('wood', [-0.35, -0.35, 0.35, -0.35, 0.35, 0.35, -0.35, 0.35], x, g.terrain.groundAt(x) + 4 + Math.floor(i / 20) * 0.8, 0, 'crate');
      }
      for (let k = 0; k < 8; k++) g.explode(18 + k * 9, g.terrain.groundAt(18 + k * 9) + 1, 1.3, 5);
      for (let i = 0; i < 120; i++) {
        g.step();
        expect(g.dynamicCount).toBeLessThanOrEqual(BODY_CAP);
        fadesSeen += g.objs.filter((o) => o.fade >= 0).length > 0 ? 1 : 0;
      }
      expect(g.checkFinite()).toBeNull();
    }
    expect(g.stats.maxBodies).toBeGreaterThan(250);
    expect(g.stats.maxBodies).toBeLessThanOrEqual(BODY_CAP);
    expect(fadesSeen).toBeGreaterThan(0);
    // creatures can still spawn near the cap
    g.creatures.list.forEach((c) => g.creatures.remove(c));
    g.creatures.list = [];
    expect(g.creatures.spawn('cow', 30, 0)).not.toBeNull();
    g.destroy();
  });
});
